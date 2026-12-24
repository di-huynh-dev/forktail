use super::pull_requests::{CheckedCommit, PullAnswer, call, read, run};
use super::{RepoApi, Target, decode, next_page_from_link};
use crate::hosting::{
    ApiError, Branch, Commit, Comparison, MergeRequest, NewRequest, Outcome, PATCH_LIMIT,
    PATCHES_LIMIT, Pipeline, Preview, PreviewFile, Project, PushedBranch, Result,
};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::json;
use std::thread;

const FILES_LIMIT: usize = 300;
const PAGE: usize = 100;
const PAGES_AT_ONCE: usize = 6;
const EMPTY_BLOB: &str = "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391";
const LAST_CHECKS: &str = "query($owner: String!, $repo: String!, $oid: GitObjectID!) {
  repository(owner: $owner, name: $repo) {
    object(oid: $oid) { ... on Commit { committedDate statusCheckRollup { state } } }
  }
}";

#[derive(Debug, Deserialize)]
struct ParentAnswer {
    full_name: String,
}

#[derive(Debug, Deserialize)]
struct RepositoryAnswer {
    id: u64,
    name: String,
    full_name: String,
    html_url: String,
    default_branch: Option<String>,
    #[serde(default)]
    fork: bool,
    #[serde(default)]
    parent: Option<ParentAnswer>,
}

#[derive(Debug, Deserialize)]
struct Revision {
    sha: String,
}

#[derive(Debug, Deserialize)]
struct BranchAnswer {
    name: String,
    commit: Revision,
    #[serde(default)]
    protected: bool,
}

impl BranchAnswer {
    fn into_branch(self, repository: &RepositoryAnswer) -> Branch {
        Branch {
            default: repository.default_branch.as_deref() == Some(&self.name),
            name: self.name,
            sha: self.commit.sha,
            protected: self.protected,
        }
    }
}

#[derive(Debug, Default, Deserialize)]
struct Signature {
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    date: Option<String>,
}

#[derive(Debug, Deserialize)]
struct CommitText {
    message: String,
    author: Option<Signature>,
    committer: Option<Signature>,
    tree: Revision,
}

#[derive(Debug, Deserialize)]
struct Account {
    #[serde(default)]
    login: Option<String>,
}

#[derive(Debug, Deserialize)]
struct CommitAnswer {
    sha: String,
    commit: CommitText,
    #[serde(default)]
    author: Option<Account>,
}

impl From<CommitAnswer> for Commit {
    fn from(answer: CommitAnswer) -> Self {
        let author = answer.commit.author.unwrap_or_default();
        let name = author.name.filter(|name| !name.trim().is_empty());
        let login = answer.author.and_then(|account| account.login);
        let committed = answer.commit.committer.and_then(|signature| signature.date);
        Self {
            id: answer.sha,
            title: answer
                .commit
                .message
                .lines()
                .next()
                .unwrap_or_default()
                .into(),
            author_name: name.or(login).unwrap_or_default(),
            created_at: committed.or(author.date).unwrap_or_default(),
        }
    }
}

#[derive(Debug, Deserialize)]
struct FileAnswer {
    filename: String,
    status: String,
    #[serde(default)]
    sha: Option<String>,
    #[serde(default)]
    previous_filename: Option<String>,
    #[serde(default)]
    additions: usize,
    #[serde(default)]
    deletions: usize,
    #[serde(default)]
    changes: usize,
    #[serde(default)]
    patch: Option<String>,
}

#[derive(Debug, Deserialize)]
struct CompareAnswer {
    behind_by: u64,
    total_commits: usize,
    base_commit: CommitAnswer,
    merge_base_commit: Revision,
    commits: Vec<CommitAnswer>,
    #[serde(default)]
    files: Option<Vec<FileAnswer>>,
}

impl CompareAnswer {
    fn is_short(&self) -> bool {
        self.commits.len() < self.total_commits
    }
}

fn all_pages<T: DeserializeOwned>(
    api: &RepoApi,
    tail: &[&str],
    query: &[(&str, &str)],
) -> Result<Vec<T>> {
    let mut items = Vec::new();
    let mut current = 1;
    loop {
        let mut query: Vec<_> = query
            .iter()
            .map(|(key, value)| (*key, (*value).to_owned()))
            .collect();
        query.extend([
            ("per_page", PAGE.to_string()),
            ("page", current.to_string()),
        ]);
        let response = call(api, "GET", tail, &query, None)?;
        let next = next_page_from_link(response.headers.get("link").map(String::as_str));
        items.extend(decode::<Vec<T>>(response)?);
        match next {
            Some(next) if next > current => current = next,
            _ => return Ok(items),
        }
    }
}

fn repository(api: &RepoApi) -> Result<RepositoryAnswer> {
    decode(call(api, "GET", &[], &[], None)?)
}

fn joined<T>(work: thread::ScopedJoinHandle<Result<T>>) -> Result<T> {
    work.join()
        .unwrap_or_else(|_| Err(ApiError::new("internal")))
}

fn branches(api: &RepoApi) -> Result<Vec<Branch>> {
    let (repository, found) = thread::scope(|scope| {
        let repository = scope.spawn(|| repository(api));
        let found = all_pages::<BranchAnswer>(api, &["branches"], &[]);
        (joined(repository), found)
    });
    let repository = repository?;
    Ok(found?
        .into_iter()
        .map(|branch| branch.into_branch(&repository))
        .collect())
}

fn branch(api: &RepoApi, name: &str, missing: &str) -> Result<BranchAnswer> {
    if name.is_empty() || name.chars().any(char::is_control) {
        return Err(ApiError::new("invalid_request"));
    }
    call(api, "GET", &["branches", name], &[], None)
        .and_then(decode)
        .map_err(|error| {
            if error.code == "not_found" {
                ApiError::new(missing)
            } else {
                error
            }
        })
}

fn open_pulls(
    api: &RepoApi,
    owner: &str,
    source: &str,
    target: Option<&str>,
) -> Result<Vec<PullAnswer>> {
    let head = format!("{owner}:{source}");
    let mut query = vec![("state", "open"), ("head", head.as_str())];
    query.extend(target.map(|target| ("base", target)));
    let mut found: Vec<PullAnswer> = all_pages(api, &["pulls"], &query)?;
    found.retain(|pull| pull.joins(source, target));
    Ok(found)
}

fn find_open(api: &RepoApi, source: &str, target: Option<&str>) -> Result<Vec<MergeRequest>> {
    Ok(open_pulls(api, &api.owner, source, target)?
        .into_iter()
        .filter(PullAnswer::stays_inside)
        .map(MergeRequest::from)
        .collect())
}

pub(super) fn pushed_branch(api: &RepoApi, source: &str) -> Result<PushedBranch> {
    let repository = repository(api)?;
    let mut requests = find_open(api, source, None)?;
    let parent = repository.parent.as_ref();
    if let Some((owner, repo)) = parent.and_then(|parent| parent.full_name.split_once('/')) {
        let upstream = RepoApi {
            state: api.state,
            instance: api.instance.clone(),
            owner: owner.into(),
            repo: repo.into(),
        };
        match open_pulls(&upstream, &api.owner, source, None) {
            Ok(found) => requests.extend(
                found
                    .into_iter()
                    .filter(|pull| pull.comes_from(repository.id))
                    .map(MergeRequest::from),
            ),
            Err(error) if error.code == "not_found" => {}
            Err(error) => return Err(error),
        }
    }
    Ok(PushedBranch {
        project_url: repository.html_url,
        default: repository.default_branch.as_deref() == Some(source),
        fork: repository.fork,
        requests,
    })
}

fn compare(api: &RepoApi, base: &str, head: &str) -> Result<CompareAnswer> {
    let range = format!("{base}...{head}");
    let read = |page: usize| -> Result<CompareAnswer> {
        let query = [("per_page", PAGE.to_string()), ("page", page.to_string())];
        decode(call(api, "GET", &["compare", &range], &query, None)?)
    };
    let mut found = read(1).map_err(|error| {
        if error.code == "not_found" {
            ApiError::new("unrelated_branches")
        } else {
            error
        }
    })?;
    let pages: Vec<_> = (2..=found.total_commits.div_ceil(PAGE)).collect();
    for pages in pages.chunks(PAGES_AT_ONCE) {
        let answers = thread::scope(|scope| {
            let reads: Vec<_> = pages
                .iter()
                .map(|page| scope.spawn(|| read(*page)))
                .collect();
            reads.into_iter().map(joined).collect::<Result<Vec<_>>>()
        })?;
        found
            .commits
            .extend(answers.into_iter().flat_map(|answer| answer.commits));
    }
    Ok(found)
}

fn preview_file(answer: FileAnswer, room: &mut usize) -> PreviewFile {
    let explained = matches!(answer.status.as_str(), "renamed" | "copied" | "changed")
        || answer.sha.as_deref() == Some(EMPTY_BLOB);
    let untouched = answer.patch.is_none() && answer.changes == 0;
    let binary = untouched && !explained;
    let patch = if untouched {
        explained.then(String::new)
    } else {
        answer.patch
    };
    let patch = patch.filter(|patch| patch.len() <= PATCH_LIMIT && patch.len() <= *room);
    *room -= patch.as_ref().map_or(0, String::len);
    PreviewFile {
        status: match answer.status.as_str() {
            "added" | "copied" => "added",
            "removed" => "deleted",
            "renamed" => "renamed",
            _ => "modified",
        },
        original_path: answer.previous_filename,
        path: answer.filename,
        added: (!binary).then_some(answer.additions),
        removed: (!binary).then_some(answer.deletions),
        binary,
        limited: !binary && patch.is_none(),
        patch,
    }
}

fn comparison(api: &RepoApi, source: &str, target: &str) -> Result<Comparison> {
    let forward = compare(api, target, source)?;
    let backward = match forward.behind_by {
        0 => None,
        _ => Some(compare(api, source, target)?),
    };
    let short = forward.is_short() || backward.as_ref().is_some_and(CompareAnswer::is_short);
    let tip = forward.commits.iter().rfind(|commit| commit.sha == source);
    let same_tree =
        tip.is_some_and(|tip| tip.commit.tree.sha == forward.base_commit.commit.tree.sha);
    let unlisted = forward.files.is_none();
    let mut room = PATCHES_LIMIT;
    let files: Vec<_> = forward
        .files
        .into_iter()
        .flatten()
        .map(|file| preview_file(file, &mut room))
        .collect();
    Ok(Comparison {
        base: forward.merge_base_commit.sha,
        identical: forward.commits.is_empty() || same_tree || files.is_empty() && !unlisted,
        commits: forward.commits.into_iter().map(Commit::from).collect(),
        target_only: backward
            .into_iter()
            .flat_map(|answer| answer.commits)
            .map(Commit::from)
            .collect(),
        partial: short
            || unlisted
            || files.len() >= FILES_LIMIT
            || files.iter().any(|file| file.limited),
        files,
    })
}

fn last_checks(api: &RepoApi, page: &str, source: &BranchAnswer) -> Option<Pipeline> {
    let sha = source.commit.sha.as_str();
    let variables = json!({ "owner": api.owner, "repo": api.repo, "oid": sha });
    let (commit, _) =
        read::<CheckedCommit>(api, LAST_CHECKS, &variables, "/repository/object").ok()?;
    commit.checks(&source.name, sha, format!("{page}/commit/{sha}/checks"))
}

fn prepare(api: &RepoApi, source: &str, target: &str) -> Result<Preview> {
    if source == target {
        return Err(ApiError::new("same_branch"));
    }
    let (repository, source, target, existing) = thread::scope(|scope| {
        let repository = scope.spawn(|| repository(api));
        let head = scope.spawn(|| branch(api, source, "source_missing"));
        let existing = scope.spawn(|| find_open(api, source, Some(target)));
        let target = branch(api, target, "target_missing");
        (joined(repository), joined(head), target, joined(existing))
    });
    let (repository, source, target, existing) = (repository?, source?, target?, existing?);
    let (compared, pipeline) = if existing.is_empty() {
        thread::scope(|scope| {
            let pipeline = scope.spawn(|| last_checks(api, &repository.html_url, &source));
            let compared = comparison(api, &source.commit.sha, &target.commit.sha).map(Some);
            (compared, pipeline.join().unwrap_or_default())
        })
    } else {
        (Ok(None), None)
    };
    let (comparison, comparison_error) = match compared {
        Ok(comparison) => (comparison, None),
        Err(error) => (None, Some(error)),
    };
    Ok(Preview {
        source: source.into_branch(&repository),
        target: target.into_branch(&repository),
        project: Project {
            id: repository.id,
            name: repository.name,
            path_with_namespace: repository.full_name,
            web_url: repository.html_url,
        },
        existing,
        comparison,
        comparison_error,
        pipeline,
    })
}

fn undecided(code: &str) -> bool {
    matches!(
        code,
        "network"
            | "server"
            | "changed"
            | "invalid_response"
            | "internal"
            | "redirect"
            | "gh_failed"
            | "gh_timeout"
    )
}

fn create(api: &RepoApi, request: &NewRequest) -> Result<Outcome> {
    let title = request.title.trim();
    if title.is_empty() || request.source_branch == request.target_branch {
        return Err(ApiError::new("invalid_request"));
    }
    let source = branch(api, &request.source_branch, "source_missing")?;
    let target = branch(api, &request.target_branch, "target_missing")?;
    let find = || find_open(api, &request.source_branch, Some(&request.target_branch));
    let existing = find()?;
    if !existing.is_empty() {
        return Ok(Outcome::Existing { requests: existing });
    }
    if source.commit.sha != request.source_sha || target.commit.sha != request.target_sha {
        return Ok(Outcome::Stale);
    }
    let body = json!({
        "title": title,
        "head": request.source_branch,
        "base": request.target_branch,
        "body": request.description,
        "draft": request.draft,
    });
    let error = match call(api, "POST", &["pulls"], &[], Some(&body)).and_then(decode::<PullAnswer>)
    {
        Ok(pull) => {
            return Ok(Outcome::Created {
                request: Box::new(pull.into()),
            });
        }
        Err(error) => error,
    };
    let refused = error.code == "refused";
    if !refused && !undecided(&error.code) {
        return Err(error);
    }
    let mut found = find().unwrap_or_default();
    let ours = |found: &MergeRequest| found.title == title && !refused && error.code != "changed";
    Ok(match found.len() {
        0 if refused => return Err(error),
        0 => Outcome::Unknown,
        1 if ours(&found[0]) => Outcome::Created {
            request: Box::new(found.remove(0)),
        },
        _ => Outcome::Existing { requests: found },
    })
}

#[tauri::command]
pub async fn github_branches(app: tauri::AppHandle, target: Target) -> Result<Vec<Branch>> {
    run(app, target, branches).await
}

#[tauri::command]
pub async fn github_open_requests_of_branch(
    app: tauri::AppHandle,
    target: Target,
    source_branch: String,
    target_branch: Option<String>,
) -> Result<Vec<MergeRequest>> {
    run(app, target, move |api| {
        find_open(api, &source_branch, target_branch.as_deref())
    })
    .await
}

#[tauri::command]
pub async fn github_pushed_branch(
    app: tauri::AppHandle,
    target: Target,
    source_branch: String,
) -> Result<PushedBranch> {
    run(app, target, move |api| pushed_branch(api, &source_branch)).await
}

#[tauri::command]
pub async fn github_pull_request_prepare(
    app: tauri::AppHandle,
    target: Target,
    source_branch: String,
    target_branch: String,
) -> Result<Preview> {
    run(app, target, move |api| {
        prepare(api, &source_branch, &target_branch)
    })
    .await
}

#[tauri::command]
pub async fn github_pull_request_create(
    app: tauri::AppHandle,
    target: Target,
    request: NewRequest,
) -> Result<Outcome> {
    run(app, target, move |api| create(api, &request)).await
}

#[cfg(all(test, unix))]
mod tests {
    use super::super::tests::{api, calls, mock_routes};
    use super::*;
    use serde_json::Value;

    type Route = (&'static str, u16, &'static str, String);

    const FORWARD: &str = "compare/t1...s1?per_page=100&page=1 ";
    const BACKWARD: &str = "compare/s1...t1?per_page=100&page=1 ";
    const OPEN: &str =
        "app/pulls?state=open&head=acme%3Afeature%2Flogin&base=dev&per_page=100&page=1 ";
    const POST: &str = "app/pulls ";

    fn head(name: &str, sha: &str) -> Value {
        json!({"name": name, "commit": {"sha": sha}, "protected": name != "feature/login"})
    }
    fn home() -> Value {
        json!({"id": 42, "name": "app", "full_name": "acme/app", "html_url": "https://github.com/acme/app", "default_branch": "dev", "fork": false})
    }
    fn commit(sha: &str) -> Value {
        json!({
            "sha": sha,
            "commit": {
                "message": format!("feat: {sha}\n\nMore words"),
                "author": {"name": "Alice", "date": "2026-12-19T08:00:00Z"},
                "committer": {"name": "GitHub", "date": "2026-12-20T08:00:00Z"},
                "tree": {"sha": format!("tree-{sha}")},
            },
            "author": {},
        })
    }
    fn file(path: &str, patch: Option<&str>, added: usize, removed: usize) -> Value {
        let mut value = json!({"sha": "5bf1fd9", "filename": path, "status": "modified", "additions": added, "deletions": removed, "changes": added + removed});
        if let Some(patch) = patch {
            value["patch"] = json!(patch);
        }
        value
    }
    fn small(path: &str) -> Value {
        file(path, Some("@@ -1 +1 @@\n-a\n+b"), 1, 1)
    }
    fn compared(commits: &[&str], files: Vec<Value>) -> Value {
        json!({
            "ahead_by": commits.len(),
            "behind_by": 0,
            "total_commits": commits.len(),
            "base_commit": commit("t1"),
            "merge_base_commit": commit("b0"),
            "commits": commits.iter().map(|sha| commit(sha)).collect::<Vec<_>>(),
            "files": files,
        })
    }
    fn opened(iid: u64, title: &str, fork: u64) -> Value {
        json!({
            "number": iid,
            "title": title,
            "html_url": format!("https://github.com/acme/app/pull/{iid}"),
            "body": "",
            "state": "open",
            "draft": false,
            "user": {"login": "bob"},
            "head": {"ref": "feature/login", "sha": "s1", "repo": {"id": fork}},
            "base": {"ref": "dev", "sha": "t1", "repo": {"id": 42}},
        })
    }
    fn places() -> Vec<Route> {
        vec![
            (
                "branches/feature%2Flogin ",
                200,
                "",
                head("feature/login", "s1").to_string(),
            ),
            ("branches/dev ", 200, "", head("dev", "t1").to_string()),
            ("repos/acme/app ", 200, "", home().to_string()),
        ]
    }
    fn prepared(compares: Vec<Route>) -> Preview {
        let mut routes = places();
        routes.push((OPEN, 200, "", "[]".into()));
        routes.extend(compares);
        let (_fixture, state) = mock_routes(routes);
        prepare(&api(&state), "feature/login", "dev").unwrap()
    }
    fn comparison_of(compares: Vec<Route>) -> Comparison {
        let (_fixture, state) = mock_routes(compares);
        comparison(&api(&state), "s1", "t1").unwrap()
    }

    #[test]
    fn branches_come_from_every_page_with_the_default_one_marked() {
        let next = "Link: <https://api.github.com/repositories/42/branches?per_page=100&page=2>; rel=\"next\"\r\n";
        let (_fixture, state) = mock_routes(vec![
            (
                "branches?per_page=100&page=1 ",
                200,
                next,
                json!([head("dev", "t1")]).to_string(),
            ),
            (
                "branches?per_page=100&page=2 ",
                200,
                "",
                json!([head("feature/login", "s1")]).to_string(),
            ),
            ("repos/acme/app ", 200, "", home().to_string()),
        ]);
        let found = branches(&api(&state)).unwrap();
        assert_eq!(
            serde_json::to_value(found).unwrap(),
            json!([
                {"name": "dev", "sha": "t1", "default": true, "protected": true},
                {"name": "feature/login", "sha": "s1", "default": false, "protected": false},
            ])
        );
    }

    #[test]
    fn open_requests_of_a_branch_leave_out_those_of_a_fork_with_the_same_name() {
        let answer = json!([opened(8, "From a fork", 99), opened(7, "Add login", 42)]).to_string();
        let (_fixture, state) = mock_routes(vec![
            (OPEN, 200, "", answer.clone()),
            (
                "app/pulls?state=open&head=acme%3Afeature%2Flogin&per_page=100&page=1 ",
                200,
                "",
                answer,
            ),
        ]);
        let api = api(&state);
        for target in [None, Some("dev")] {
            let found = find_open(&api, "feature/login", target).unwrap();
            assert_eq!(
                found.iter().map(|request| request.iid).collect::<Vec<_>>(),
                [7]
            );
        }
    }

    fn pushed(home: Value, own: Value, upstream: Option<(u16, Value)>) -> Result<PushedBranch> {
        let mut routes = vec![
            ("repos/acme/app ", 200, "", home.to_string()),
            (
                "repos/acme/app/pulls?state=open&head=acme%3Afeature%2Flogin&per_page=100&page=1 ",
                200,
                "",
                own.to_string(),
            ),
        ];
        if let Some((status, body)) = upstream {
            routes.push((
                "repos/upstream/app/pulls?state=open&head=acme%3Afeature%2Flogin&per_page=100&page=1 ",
                status,
                "",
                body.to_string(),
            ));
        }
        let (_fixture, state) = mock_routes(routes);
        pushed_branch(&api(&state), "feature/login")
    }

    #[test]
    fn a_pushed_branch_finds_its_own_requests_and_not_those_of_other_forks() {
        let own = json!([opened(4, "Login", 42), opened(5, "Login", 77)]);
        let found = pushed(home(), own, None).unwrap();
        assert_eq!(
            found
                .requests
                .iter()
                .map(|item| item.iid)
                .collect::<Vec<_>>(),
            [4]
        );
        assert!(!found.default && !found.fork);
        assert_eq!(found.project_url, "https://github.com/acme/app");
    }

    #[test]
    fn a_push_to_a_fork_also_looks_in_the_original_repository() {
        let mut fork = home();
        fork["fork"] = json!(true);
        fork["default_branch"] = json!("feature/login");
        fork["parent"] = json!({"full_name": "upstream/app"});
        let mut ours = opened(8, "Login", 42);
        ours["base"]["repo"]["id"] = json!(9);
        let theirs = opened(9, "Login", 77);
        let found = pushed(fork.clone(), json!([]), Some((200, json!([ours, theirs])))).unwrap();
        assert_eq!(
            found
                .requests
                .iter()
                .map(|item| item.iid)
                .collect::<Vec<_>>(),
            [8]
        );
        assert_ne!(
            found.requests[0].source_project_id,
            found.requests[0].target_project_id
        );
        assert!(found.default && found.fork);
        let hidden = pushed(fork.clone(), json!([]), Some((404, json!({})))).unwrap();
        assert!(hidden.requests.is_empty());
        assert!(pushed(fork, json!([]), Some((500, json!({})))).is_err());
    }

    #[test]
    fn a_preview_names_both_heads_and_shows_commits_files_and_the_last_checks() {
        let checks = json!({"data": {"repository": {"object": {"committedDate": "2026-12-20T08:00:00Z", "statusCheckRollup": {"state": "PENDING"}}}}});
        let patch = "@@ -1,2 +1,3 @@\n one\n-two\n+2\n+three";
        let answer = compared(&["c1", "s1"], vec![file("a.ts", Some(patch), 2, 1)]);
        let found = prepared(vec![
            (FORWARD, 200, "", answer.to_string()),
            ("graphql ", 200, "", checks.to_string()),
        ]);
        assert_eq!(
            serde_json::to_value(found).unwrap(),
            json!({
                "project": {"id": 42, "name": "app", "path_with_namespace": "acme/app", "web_url": "https://github.com/acme/app"},
                "source": {"name": "feature/login", "sha": "s1", "default": false, "protected": false},
                "target": {"name": "dev", "sha": "t1", "default": true, "protected": true},
                "existing": [],
                "comparison": {
                    "base": "b0",
                    "commits": [
                        {"id": "c1", "title": "feat: c1", "author_name": "Alice", "created_at": "2026-12-20T08:00:00Z"},
                        {"id": "s1", "title": "feat: s1", "author_name": "Alice", "created_at": "2026-12-20T08:00:00Z"},
                    ],
                    "targetOnly": [],
                    "files": [{"path": "a.ts", "originalPath": null, "status": "modified", "added": 2, "removed": 1, "binary": false, "limited": false, "patch": patch}],
                    "partial": false,
                    "identical": false,
                },
                "comparisonError": null,
                "pipeline": {
                    "id": 0,
                    "iid": null,
                    "name": null,
                    "status": "running",
                    "ref": "feature/login",
                    "sha": "s1",
                    "source": null,
                    "created_at": "2026-12-20T08:00:00Z",
                    "web_url": "https://github.com/acme/app/commit/s1/checks",
                    "duration": null,
                    "user": null,
                    "title": null,
                },
            })
        );
    }

    #[test]
    fn commits_beyond_the_first_page_are_read_and_files_only_once() {
        let ids: Vec<_> = (1..=250)
            .map(|index| format!("c{index}"))
            .chain(["s1".into()])
            .collect();
        let page = |range: std::ops::Range<usize>, files: Vec<Value>| {
            let part: Vec<_> = ids[range].iter().map(String::as_str).collect();
            let mut answer = compared(&part, files);
            answer["total_commits"] = json!(ids.len());
            answer
        };
        let more = |range: std::ops::Range<usize>| {
            let mut answer = page(range, vec![]);
            answer.as_object_mut().unwrap().remove("files");
            answer.to_string()
        };
        let first = (
            FORWARD,
            200,
            "",
            page(0..100, vec![small("a.ts")]).to_string(),
        );
        let second = (
            "compare/t1...s1?per_page=100&page=2 ",
            200,
            "",
            more(100..200),
        );
        let third = "compare/t1...s1?per_page=100&page=3 ";
        let routes = vec![
            first.clone(),
            second.clone(),
            (third, 200, "", more(200..251)),
        ];
        let found = comparison_of(routes);
        assert!(found.commits.iter().map(|commit| &commit.id).eq(&ids));
        assert_eq!(found.files.len(), 1);
        assert!(!found.identical && !found.partial);
        let short = comparison_of(vec![
            first.clone(),
            second.clone(),
            (third, 200, "", more(0..0)),
        ]);
        assert!(short.partial && short.commits.len() == 200);
        let failed = prepared(vec![first, second, (third, 502, "", "{}".into())]);
        assert_eq!(failed.comparison_error.unwrap().code, "server");
    }

    #[test]
    fn a_commit_without_a_name_shows_the_login_instead() {
        let mut answer = compared(&["c1", "s1"], vec![small("a.ts")]);
        answer["commits"][0]["commit"]["author"] = Value::Null;
        answer["commits"][0]["author"] = json!({"login": "helper-bot"});
        answer["commits"][1]["commit"]["author"]["name"] = json!("");
        answer["commits"][1]["author"] = Value::Null;
        let found = comparison_of(vec![(FORWARD, 200, "", answer.to_string())]);
        let names: Vec<_> = found
            .commits
            .iter()
            .map(|commit| commit.author_name.as_str())
            .collect();
        assert_eq!(names, ["helper-bot", ""]);
    }

    #[test]
    fn commits_only_on_the_target_are_reported_apart() {
        let mut forward = compared(&["s1"], vec![small("a.ts")]);
        forward["behind_by"] = json!(1);
        let found = comparison_of(vec![
            (FORWARD, 200, "", forward.to_string()),
            (
                BACKWARD,
                200,
                "",
                compared(&["hotfix"], vec![small("b.ts")]).to_string(),
            ),
        ]);
        let ids: Vec<_> = found
            .target_only
            .iter()
            .map(|commit| commit.id.as_str())
            .collect();
        assert_eq!(ids, ["hotfix"]);
        assert!(!found.identical);
    }

    #[test]
    fn equal_content_is_recognised_even_with_different_commits() {
        let identical =
            |answer: Value| comparison_of(vec![(FORWARD, 200, "", answer.to_string())]).identical;
        assert!(identical(compared(&[], vec![])));
        assert!(identical(compared(&["c1", "s1"], vec![])));
        let mut squashed = compared(&["c1", "s1"], vec![small("a.ts")]);
        assert!(!identical(squashed.clone()));
        squashed["commits"][1]["commit"]["tree"]["sha"] = json!("tree-t1");
        assert!(identical(squashed.clone()));
        squashed["commits"][1]["sha"] = json!("somewhere-else");
        assert!(!identical(squashed));
        let mut silent = compared(&["s1"], vec![]);
        silent.as_object_mut().unwrap().remove("files");
        let found = comparison_of(vec![(FORWARD, 200, "", silent.to_string())]);
        assert!(found.partial && !found.identical);
    }

    #[test]
    fn a_file_without_a_patch_says_whether_it_is_binary_too_large_or_unchanged() {
        let with = |mut value: Value, change: Value| {
            value
                .as_object_mut()
                .unwrap()
                .extend(change.as_object().unwrap().clone());
            value
        };
        let huge = format!("@@ -0,0 +1 @@\n+{}", "x".repeat(PATCH_LIMIT));
        let files = vec![
            file("large.json", None, 9000, 12),
            file("logo.png", None, 0, 0),
            with(
                file("new.ts", None, 0, 0),
                json!({"status": "renamed", "previous_filename": "old.ts"}),
            ),
            with(file("run.sh", None, 0, 0), json!({"status": "changed"})),
            with(
                file("empty", None, 0, 0),
                json!({"status": "added", "sha": EMPTY_BLOB}),
            ),
            with(
                file("gone.ts", Some("@@ -1 +0,0 @@\n-a"), 0, 1),
                json!({"status": "removed"}),
            ),
            file("huge.txt", Some(&huge), 1, 0),
        ];
        let found = comparison_of(vec![(
            FORWARD,
            200,
            "",
            compared(&["s1"], files).to_string(),
        )]);
        let seen: Vec<_> = found
            .files
            .iter()
            .map(|item| {
                (
                    item.path.as_str(),
                    item.status,
                    item.added,
                    item.binary,
                    item.limited,
                )
            })
            .collect();
        assert_eq!(
            seen,
            [
                ("large.json", "modified", Some(9000), false, true),
                ("logo.png", "modified", None, true, false),
                ("new.ts", "renamed", Some(0), false, false),
                ("run.sh", "modified", Some(0), false, false),
                ("empty", "added", Some(0), false, false),
                ("gone.ts", "deleted", Some(0), false, false),
                ("huge.txt", "modified", Some(1), false, true),
            ]
        );
        assert_eq!(found.files[2].original_path.as_deref(), Some("old.ts"));
        assert_eq!(found.files[0].removed, Some(12));
        assert!(found.partial && found.files[6].patch.is_none());
    }

    #[test]
    fn a_list_of_three_hundred_files_is_marked_as_partial() {
        for (count, partial) in [(299, false), (300, true)] {
            let files = (0..count)
                .map(|index| small(&format!("{index}.ts")))
                .collect();
            let found = comparison_of(vec![(
                FORWARD,
                200,
                "",
                compared(&["s1"], files).to_string(),
            )]);
            assert_eq!((found.files.len(), found.partial), (count, partial));
        }
    }

    #[test]
    fn a_comparison_that_fails_is_unavailable_and_not_up_to_date() {
        for (status, code) in [
            (404, "unrelated_branches"),
            (500, "server"),
            (403, "not_allowed"),
        ] {
            let found = prepared(vec![(FORWARD, status, "", "{}".into())]);
            assert!(found.comparison.is_none() && found.pipeline.is_none());
            assert_eq!(found.comparison_error.unwrap().code, code);
        }
    }

    #[test]
    fn an_open_request_of_the_same_pair_is_shown_instead_of_a_comparison() {
        let mut routes = places();
        routes.push((
            OPEN,
            200,
            "",
            json!([opened(7, "Add login", 42)]).to_string(),
        ));
        let (fixture, state) = mock_routes(routes);
        let found = prepare(&api(&state), "feature/login", "dev").unwrap();
        assert_eq!(found.existing[0].iid, 7);
        assert!(found.comparison.is_none() && found.comparison_error.is_none());
        assert_eq!(calls(&fixture).len(), 4);
    }

    #[test]
    fn missing_or_equal_branches_are_named() {
        let gone = |pattern: &'static str| {
            let mut routes = vec![(pattern, 404, "", "{}".to_owned())];
            routes.extend(places());
            routes.push((OPEN, 200, "", "[]".into()));
            let (_fixture, state) = mock_routes(routes);
            prepare(&api(&state), "feature/login", "dev")
                .unwrap_err()
                .code
        };
        assert_eq!(gone("branches/feature%2Flogin "), "source_missing");
        assert_eq!(gone("branches/dev "), "target_missing");
        assert_eq!(gone("repos/acme/app "), "not_found");
        let (fixture, state) = mock_routes(vec![]);
        assert_eq!(
            prepare(&api(&state), "dev", "dev").unwrap_err().code,
            "same_branch"
        );
        assert!(calls(&fixture).is_empty());
    }

    #[test]
    fn a_failed_search_for_open_requests_is_an_error_and_not_an_empty_list() {
        let mut routes = places();
        routes.push((
            OPEN,
            403,
            "",
            json!({"message": "Resource not accessible"}).to_string(),
        ));
        let (_fixture, state) = mock_routes(routes);
        let error = prepare(&api(&state), "feature/login", "dev").unwrap_err();
        assert_eq!(error.code, "not_allowed");
        assert_eq!(error.reason.as_deref(), Some("Resource not accessible"));
    }

    fn new_request(draft: bool) -> NewRequest {
        NewRequest {
            source_branch: "feature/login".into(),
            target_branch: "dev".into(),
            source_sha: "s1".into(),
            target_sha: "t1".into(),
            title: " Add login ".into(),
            description: "## Summary".into(),
            draft,
        }
    }
    fn creating(routes: Vec<Route>, draft: bool) -> (Result<Outcome>, Vec<(String, Value)>) {
        let mut all = places();
        all.extend(routes);
        let (fixture, state) = mock_routes(all);
        let outcome = create(&api(&state), &new_request(draft));
        (outcome, calls(&fixture))
    }
    fn posts(calls: &[(String, Value)]) -> Vec<&Value> {
        calls
            .iter()
            .filter(|(call, _)| call == "POST repos/acme/app/pulls")
            .map(|(_, body)| body)
            .collect()
    }
    fn none() -> Route {
        (OPEN, 200, "", "[]".into())
    }

    #[test]
    fn a_request_is_created_once_with_the_checked_branches() {
        for draft in [true, false] {
            let answer = opened(7, "Add login", 42).to_string();
            let (outcome, calls) = creating(vec![none(), (POST, 201, "", answer)], draft);
            assert!(matches!(outcome.unwrap(), Outcome::Created { request } if request.iid == 7));
            let body = json!({"title": "Add login", "head": "feature/login", "base": "dev", "body": "## Summary", "draft": draft});
            assert_eq!(posts(&calls), [&body]);
        }
    }

    #[test]
    fn nothing_is_sent_when_a_request_exists_or_a_branch_moved() {
        let found = json!([opened(7, "WIP", 42)]).to_string();
        let (outcome, sent) = creating(vec![(OPEN, 200, "", found)], false);
        assert!(matches!(outcome.unwrap(), Outcome::Existing { requests } if requests[0].iid == 7));
        assert!(posts(&sent).is_empty());
        for (branch, sha) in [("branches/feature%2Flogin ", "s2"), ("branches/dev ", "t2")] {
            let mut routes = vec![(branch, 200, "", head("moved", sha).to_string()), none()];
            routes.extend(places());
            let (fixture, state) = mock_routes(routes);
            let outcome = create(&api(&state), &new_request(false)).unwrap();
            assert!(matches!(outcome, Outcome::Stale));
            assert!(posts(&calls(&fixture)).is_empty());
        }
        let (fixture, state) = mock_routes(vec![]);
        for wrong in [
            NewRequest {
                title: "  ".into(),
                ..new_request(true)
            },
            NewRequest {
                target_branch: "feature/login".into(),
                ..new_request(true)
            },
        ] {
            assert_eq!(
                create(&api(&state), &wrong).unwrap_err().code,
                "invalid_request"
            );
        }
        assert!(calls(&fixture).is_empty());
    }

    #[test]
    fn an_unclear_answer_is_looked_up_and_never_sent_again() {
        let ours = json!([opened(7, "Add login", 42)]).to_string();
        for (status, answer) in [(502, "{}"), (201, "not json"), (500, "")] {
            let routes = vec![
                none(),
                (POST, status, "", answer.into()),
                (OPEN, 200, "", ours.clone()),
            ];
            let (outcome, calls) = creating(routes, false);
            assert!(matches!(outcome.unwrap(), Outcome::Created { request } if request.iid == 7));
            assert_eq!(posts(&calls).len(), 1);
        }
        let theirs = json!([opened(9, "Login", 42)]).to_string();
        for (status, found) in [(502, theirs), (409, ours)] {
            let routes = vec![
                none(),
                (POST, status, "", "{}".into()),
                (OPEN, 200, "", found),
            ];
            let (outcome, calls) = creating(routes, false);
            assert!(matches!(outcome.unwrap(), Outcome::Existing { .. }));
            assert_eq!(posts(&calls).len(), 1);
        }
        for (status, body) in [(200, "[]"), (503, "{}")] {
            let routes = vec![
                none(),
                (POST, 502, "", "{}".into()),
                (OPEN, status, "", body.into()),
            ];
            let (outcome, calls) = creating(routes, false);
            assert!(matches!(outcome.unwrap(), Outcome::Unknown));
            assert_eq!(posts(&calls).len(), 1);
        }
    }

    #[test]
    fn a_refusal_first_looks_for_an_open_request_and_otherwise_keeps_its_reason() {
        let reason = json!({"message": "Validation Failed", "errors": [{"message": "A pull request already exists for acme:feature/login."}]}).to_string();
        let ours = json!([opened(7, "Add login", 42)]).to_string();
        let routes = vec![
            none(),
            (POST, 422, "", reason.clone()),
            (OPEN, 200, "", ours),
        ];
        let (outcome, calls) = creating(routes, false);
        assert!(matches!(outcome.unwrap(), Outcome::Existing { requests } if requests[0].iid == 7));
        assert_eq!(posts(&calls).len(), 1);
        for (status, code, looked_up) in [(422, "refused", 1), (403, "not_allowed", 0)] {
            let routes = vec![none(), (POST, status, "", reason.clone()), none()];
            let (outcome, calls) = creating(routes, false);
            let error = outcome.unwrap_err();
            assert_eq!(error.code, code);
            assert!(error.reason.unwrap().contains("already exists"));
            assert_eq!((posts(&calls).len(), calls.len()), (1, 4 + looked_up));
        }
    }
}
