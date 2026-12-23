use super::merge_requests::{Commit, all_pages, run};
use super::{ApiError, MergeRequest, Pipeline, Project, ProjectApi, Result, Target, decode};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::thread;

const PATCH_LIMIT: usize = 400 * 1024;
const PATCHES_LIMIT: usize = 4 * 1024 * 1024;

#[derive(Debug, Deserialize)]
struct BranchCommit {
    id: String,
}

#[derive(Debug, Deserialize)]
struct BranchAnswer {
    name: String,
    #[serde(default)]
    default: bool,
    #[serde(default)]
    protected: bool,
    commit: BranchCommit,
}

#[derive(Debug, Serialize)]
pub struct Branch {
    name: String,
    sha: String,
    default: bool,
    protected: bool,
}

impl From<BranchAnswer> for Branch {
    fn from(answer: BranchAnswer) -> Self {
        Self {
            name: answer.name,
            sha: answer.commit.id,
            default: answer.default,
            protected: answer.protected,
        }
    }
}

#[derive(Debug, Deserialize)]
struct DiffAnswer {
    old_path: String,
    new_path: String,
    #[serde(default)]
    a_mode: Option<String>,
    #[serde(default)]
    b_mode: Option<String>,
    #[serde(default)]
    new_file: bool,
    #[serde(default)]
    renamed_file: bool,
    #[serde(default)]
    deleted_file: bool,
    #[serde(default)]
    diff: Option<String>,
    #[serde(default)]
    collapsed: Option<bool>,
    #[serde(default)]
    too_large: Option<bool>,
}

#[derive(Debug, Deserialize)]
struct CompareAnswer {
    #[serde(default)]
    commits: Vec<Commit>,
    #[serde(default)]
    diffs: Vec<DiffAnswer>,
    #[serde(default)]
    compare_timeout: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewFile {
    path: String,
    original_path: Option<String>,
    status: &'static str,
    added: Option<usize>,
    removed: Option<usize>,
    binary: bool,
    limited: bool,
    patch: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Comparison {
    base: String,
    commits: Vec<Commit>,
    target_only: Vec<Commit>,
    files: Vec<PreviewFile>,
    partial: bool,
    identical: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    project: Project,
    source: Branch,
    target: Branch,
    existing: Vec<MergeRequest>,
    comparison: Option<Comparison>,
    comparison_error: Option<ApiError>,
    pipeline: Option<Pipeline>,
}

#[derive(Debug, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum Outcome {
    Created { request: Box<MergeRequest> },
    Existing { requests: Vec<MergeRequest> },
    Stale,
    Unknown,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewRequest {
    source_branch: String,
    target_branch: String,
    source_sha: String,
    target_sha: String,
    title: String,
    description: String,
    draft: bool,
}

#[derive(Debug, Deserialize)]
struct ParentProject {
    id: u64,
}

#[derive(Debug, Deserialize)]
struct PushedProject {
    id: u64,
    web_url: String,
    #[serde(default)]
    default_branch: Option<String>,
    #[serde(default)]
    forked_from_project: Option<ParentProject>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PushedBranch {
    project_url: String,
    default: bool,
    fork: bool,
    requests: Vec<MergeRequest>,
}

fn branches(api: &ProjectApi) -> Result<Vec<Branch>> {
    let found: Vec<BranchAnswer> = all_pages(api, &["repository", "branches"], &[])?;
    Ok(found.into_iter().map(Branch::from).collect())
}

fn branch(api: &ProjectApi, name: &str, missing: &str) -> Result<Branch> {
    if name.is_empty() || name.chars().any(char::is_control) {
        return Err(ApiError::new("invalid_request"));
    }
    let answer: BranchAnswer = api
        .request("GET", &["repository", "branches", name], &[], None)
        .and_then(decode)
        .map_err(|error| {
            if error.code == "not_found" {
                ApiError::new(missing)
            } else {
                error
            }
        })?;
    Ok(answer.into())
}

fn find_open(api: &ProjectApi, source: &str, target: Option<&str>) -> Result<Vec<MergeRequest>> {
    let mut query = vec![
        ("state", "opened"),
        ("scope", "all"),
        ("source_branch", source),
    ];
    query.extend(target.map(|target| ("target_branch", target)));
    let found: Vec<MergeRequest> = all_pages(api, &["merge_requests"], &query)?;
    Ok(found
        .into_iter()
        .filter(|request| {
            request.source_project_id == request.target_project_id
                && request.source_branch == source
                && target.is_none_or(|target| request.target_branch == target)
        })
        .collect())
}

fn requests_from(api: &ProjectApi, source: &str, source_project: u64) -> Result<Vec<MergeRequest>> {
    let query = [
        ("state", "opened"),
        ("scope", "all"),
        ("source_branch", source),
    ];
    let found: Vec<MergeRequest> = all_pages(api, &["merge_requests"], &query)?;
    Ok(found
        .into_iter()
        .filter(|request| {
            request.source_project_id == source_project && request.source_branch == source
        })
        .collect())
}

fn pushed_branch(api: &ProjectApi, source: &str) -> Result<PushedBranch> {
    let project: PushedProject = decode(api.request("GET", &[], &[], None)?)?;
    let mut requests = requests_from(api, source, project.id)?;
    if let Some(parent) = &project.forked_from_project {
        let upstream = ProjectApi {
            state: api.state,
            instance: api.instance.clone(),
            project: parent.id.to_string(),
        };
        match requests_from(&upstream, source, project.id) {
            Ok(found) => requests.extend(found),
            Err(error) if error.code == "not_found" => {}
            Err(error) => return Err(error),
        }
    }
    Ok(PushedBranch {
        project_url: project.web_url,
        default: project.default_branch.as_deref() == Some(source),
        fork: project.forked_from_project.is_some(),
        requests,
    })
}

fn merge_base(api: &ProjectApi, source: &str, target: &str) -> Result<String> {
    let refs = [("refs[]", target.to_owned()), ("refs[]", source.to_owned())];
    let found: BranchCommit = api
        .request("GET", &["repository", "merge_base"], &refs, None)
        .and_then(decode)
        .map_err(|error| {
            if error.code == "not_found" {
                ApiError::new("unrelated_branches")
            } else {
                error
            }
        })?;
    Ok(found.id)
}

fn compare(api: &ProjectApi, from: &str, to: &str, straight: bool) -> Result<CompareAnswer> {
    let query = [
        ("from", from.to_owned()),
        ("to", to.to_owned()),
        ("straight", straight.to_string()),
    ];
    decode(api.request("GET", &["repository", "compare"], &query, None)?)
}

fn count_lines(patch: &str) -> (usize, usize) {
    patch
        .lines()
        .skip_while(|line| !line.starts_with("@@"))
        .fold((0, 0), |(added, removed), line| {
            match line.as_bytes().first() {
                Some(b'+') => (added + 1, removed),
                Some(b'-') => (added, removed + 1),
                _ => (added, removed),
            }
        })
}

fn preview_file(answer: DiffAnswer, room: &mut usize) -> PreviewFile {
    let patch = answer.diff.unwrap_or_default();
    let binary = patch.starts_with("Binary files ");
    let explained = answer.renamed_file
        || answer.a_mode != answer.b_mode && !answer.new_file && !answer.deleted_file;
    let measured = answer.too_large == Some(false) || answer.collapsed == Some(false);
    let withheld = answer.too_large == Some(true) || answer.collapsed == Some(true);
    let limited = withheld || patch.is_empty() && !explained && !measured;
    let (added, removed) = if binary || limited {
        (None, None)
    } else {
        let (added, removed) = count_lines(&patch);
        (Some(added), Some(removed))
    };
    let shown = !binary && !limited && patch.len() <= PATCH_LIMIT && patch.len() <= *room;
    if shown {
        *room -= patch.len();
    }
    PreviewFile {
        status: match (answer.new_file, answer.deleted_file, answer.renamed_file) {
            (true, _, _) => "added",
            (_, true, _) => "deleted",
            (_, _, true) => "renamed",
            _ => "modified",
        },
        original_path: (answer.old_path != answer.new_path).then_some(answer.old_path),
        path: answer.new_path,
        added,
        removed,
        binary,
        limited: limited || !binary && !shown,
        patch: shown.then_some(patch),
    }
}

fn paths(answer: &CompareAnswer) -> Vec<&str> {
    let mut paths: Vec<_> = answer
        .diffs
        .iter()
        .map(|file| file.new_path.as_str())
        .collect();
    paths.sort_unstable();
    paths
}

fn comparison(api: &ProjectApi, source: &str, target: &str) -> Result<Comparison> {
    let (base, forward) = thread::scope(|scope| {
        let forward = scope.spawn(|| compare(api, target, source, false));
        let base = merge_base(api, source, target);
        (
            base,
            forward
                .join()
                .unwrap_or_else(|_| Err(ApiError::new("internal"))),
        )
    });
    let (base, forward) = (base?, forward?);
    let mut target_only = Vec::new();
    let mut identical = forward.commits.is_empty();
    if base != target && base != source {
        let backward = compare(api, source, target, false)?;
        if !identical && paths(&backward) == paths(&forward) {
            let direct = compare(api, target, source, true)?;
            identical = direct.diffs.is_empty() && !direct.compare_timeout;
        }
        target_only = backward.commits;
    }
    identical = identical || forward.diffs.is_empty() && !forward.compare_timeout;
    let mut room = PATCHES_LIMIT;
    let files: Vec<_> = forward
        .diffs
        .into_iter()
        .map(|file| preview_file(file, &mut room))
        .collect();
    Ok(Comparison {
        base,
        commits: forward.commits,
        target_only,
        partial: forward.compare_timeout || files.iter().any(|file| file.limited),
        files,
        identical,
    })
}

fn last_pipeline(api: &ProjectApi, sha: &str) -> Option<Pipeline> {
    let query = [("sha", sha.to_owned()), ("per_page", "1".into())];
    let found: Vec<Pipeline> = api
        .request("GET", &["pipelines"], &query, None)
        .and_then(decode)
        .ok()?;
    found.into_iter().next()
}

fn prepare(api: &ProjectApi, source: &str, target: &str) -> Result<Preview> {
    if source == target {
        return Err(ApiError::new("same_branch"));
    }
    let (project, source, target, existing) = thread::scope(|scope| {
        let project = scope.spawn(|| {
            api.request("GET", &[], &[], None)
                .and_then(decode::<Project>)
        });
        let head = scope.spawn(|| branch(api, source, "source_missing"));
        let existing = scope.spawn(|| find_open(api, source, Some(target)));
        let target = branch(api, target, "target_missing");
        let failed = || ApiError::new("internal");
        (
            project.join().unwrap_or_else(|_| Err(failed())),
            head.join().unwrap_or_else(|_| Err(failed())),
            target,
            existing.join().unwrap_or_else(|_| Err(failed())),
        )
    });
    let (project, source, target, existing) = (project?, source?, target?, existing?);
    let (compared, pipeline) = if existing.is_empty() {
        thread::scope(|scope| {
            let pipeline = scope.spawn(|| last_pipeline(api, &source.sha));
            let compared = comparison(api, &source.sha, &target.sha).map(Some);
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
        project,
        source,
        target,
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
            | "conflict"
            | "invalid_response"
            | "internal"
            | "redirect"
            | "glab_failed"
            | "glab_timeout"
    )
}

fn create(api: &ProjectApi, request: &NewRequest) -> Result<Outcome> {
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
    if source.sha != request.source_sha || target.sha != request.target_sha {
        return Ok(Outcome::Stale);
    }
    let title = if request.draft {
        format!("Draft: {title}")
    } else {
        title.to_owned()
    };
    let body = json!({
        "source_branch": request.source_branch,
        "target_branch": request.target_branch,
        "title": title,
        "description": request.description,
    });
    let error = match api
        .request("POST", &["merge_requests"], &[], Some(&body))
        .and_then(decode::<MergeRequest>)
    {
        Ok(request) => {
            return Ok(Outcome::Created {
                request: Box::new(request),
            });
        }
        Err(error) => error,
    };
    if !undecided(&error.code) {
        let code = if error.code == "workflow_rules" {
            "invalid_request".into()
        } else {
            error.code
        };
        return Err(ApiError { code, ..error });
    }
    let mut found = find().unwrap_or_default();
    Ok(match found.len() {
        0 => Outcome::Unknown,
        1 if found[0].title == title && error.code != "conflict" => Outcome::Created {
            request: Box::new(found.remove(0)),
        },
        _ => Outcome::Existing { requests: found },
    })
}

#[tauri::command]
pub async fn gitlab_branches(app: tauri::AppHandle, target: Target) -> Result<Vec<Branch>> {
    run(app, target, branches).await
}

#[tauri::command]
pub async fn gitlab_open_requests_of_branch(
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
pub async fn gitlab_pushed_branch(
    app: tauri::AppHandle,
    target: Target,
    source_branch: String,
) -> Result<PushedBranch> {
    run(app, target, move |api| pushed_branch(api, &source_branch)).await
}

#[tauri::command]
pub async fn gitlab_merge_request_prepare(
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
pub async fn gitlab_merge_request_create(
    app: tauri::AppHandle,
    target: Target,
    request: NewRequest,
) -> Result<Outcome> {
    run(app, target, move |api| create(api, &request)).await
}

#[cfg(all(test, unix))]
mod tests {
    use super::super::tests::{api, mock_cli, mock_routes, pipeline};
    use super::*;
    use serde_json::Value;

    type Route = (&'static str, u16, &'static str, String);

    const FORWARD: &str = "compare?from=t1&to=s1&straight=false";
    const BACKWARD: &str = "compare?from=s1&to=t1&straight=false";
    const DIRECT: &str = "compare?from=t1&to=s1&straight=true";

    fn head(name: &str, sha: &str) -> String {
        json!({"name":name,"default":name == "dev","protected":name != "feature/login","commit":{"id":sha}}).to_string()
    }
    fn commit(id: &str) -> Value {
        json!({"id":id,"title":format!("feat: {id}"),"author_name":"Alice","created_at":"2026-12-20T08:00:00Z"})
    }
    fn file(path: &str, diff: &str) -> Value {
        json!({"old_path":path,"new_path":path,"a_mode":"100644","b_mode":"100644","new_file":false,"renamed_file":false,"deleted_file":false,"diff":diff})
    }
    fn answer(commits: &[&str], files: Vec<Value>) -> Value {
        json!({"commits":commits.iter().map(|id| commit(id)).collect::<Vec<_>>(),"diffs":files,"compare_timeout":false,"compare_same_ref":false})
    }
    fn opened(iid: u64, title: &str, source_project: u64) -> Value {
        json!({"iid":iid,"title":title,"source_branch":"feature/login","target_branch":"dev","source_project_id":source_project,"target_project_id":1,"author":{"name":"Bob","username":"bob"},"web_url":"https://gitlab.example/team/sub/project/-/merge_requests/7","draft":title.starts_with("Draft:"),"sha":"s1"})
    }
    fn project() -> Vec<Route> {
        vec![
            ("branches/feature%2Flogin ", 200, "", head("feature/login", "s1")),
            ("branches/dev ", 200, "", head("dev", "t1")),
            ("projects/team%2Fsub%2Fproject ", 200, "", json!({"id":1,"name":"project","path_with_namespace":"team/sub/project","web_url":"https://gitlab.example/team/sub/project"}).to_string()),
        ]
    }
    fn prepared(base: &str, compares: Vec<(&'static str, u16, Value)>) -> Preview {
        let mut routes = project();
        routes.push(("merge_requests?state=opened", 200, "", "[]".into()));
        routes.push((
            "merge_base?refs%5B%5D=t1&refs%5B%5D=s1",
            200,
            "",
            json!({"id":base}).to_string(),
        ));
        routes.extend(
            compares
                .into_iter()
                .map(|(pattern, status, body)| (pattern, status, "", body.to_string())),
        );
        let (_fixture, state) = mock_routes(routes);
        prepare(&api(&state), "feature/login", "dev").unwrap()
    }

    fn pushed(project: Value, own: &str, upstream: Option<(u16, &str)>) -> Result<PushedBranch> {
        let mut routes = vec![
            (
                "projects/team%2Fsub%2Fproject ",
                200,
                "",
                project.to_string(),
            ),
            (
                "projects/team%2Fsub%2Fproject/merge_requests?state=opened&scope=all&source_branch=review%2Flogin",
                200,
                "",
                own.to_owned(),
            ),
        ];
        if let Some((status, body)) = upstream {
            routes.push((
                "projects/9/merge_requests?state=opened&scope=all&source_branch=review%2Flogin",
                status,
                "",
                body.to_owned(),
            ));
        }
        let (_fixture, state) = mock_routes(routes);
        pushed_branch(&api(&state), "review/login")
    }
    fn from_review(iid: u64, source_project: u64) -> Value {
        let mut request = opened(iid, "Draft: Login", source_project);
        request["source_branch"] = json!("review/login");
        request
    }

    #[test]
    fn a_pushed_branch_finds_its_own_requests_and_not_those_of_other_forks() {
        let project = json!({"id":1,"web_url":"https://gitlab.example/team/sub/project","default_branch":"main"});
        let own = json!([from_review(4, 1), from_review(5, 77)]).to_string();
        let found = pushed(project, &own, None).unwrap();
        assert_eq!(
            found
                .requests
                .iter()
                .map(|item| item.iid)
                .collect::<Vec<_>>(),
            [4]
        );
        assert!(!found.default && !found.fork);
    }

    #[test]
    fn a_push_to_a_fork_also_looks_in_the_original_project() {
        let project = json!({"id":1,"web_url":"https://gitlab.example/me/project","default_branch":"review/login","forked_from_project":{"id":9}});
        let upstream = json!([from_review(8, 1), from_review(9, 9)]).to_string();
        let found = pushed(project.clone(), "[]", Some((200, &upstream))).unwrap();
        assert_eq!(
            found
                .requests
                .iter()
                .map(|item| item.iid)
                .collect::<Vec<_>>(),
            [8]
        );
        assert!(found.default && found.fork);
        assert!(
            pushed(project.clone(), "[]", Some((404, "{}")))
                .unwrap()
                .requests
                .is_empty()
        );
        assert!(pushed(project, "[]", Some((500, "{}"))).is_err());
    }

    #[test]
    fn a_preview_names_both_heads_and_counts_commits_files_and_lines() {
        let patch = "--- a/a.ts\n+++ b/a.ts\n@@ -1,2 +1,3 @@\n one\n-two\n+2\n+++ three\n";
        let found = prepared(
            "t1",
            vec![(
                FORWARD,
                200,
                answer(&["c1", "c2", "c3"], vec![file("a.ts", patch)]),
            )],
        );
        assert_eq!(
            (found.source.sha.as_str(), found.target.sha.as_str()),
            ("s1", "t1")
        );
        assert!(found.target.protected && !found.source.protected);
        assert_eq!((found.project.id, found.existing.len()), (1, 0));
        let comparison = found.comparison.unwrap();
        assert_eq!(comparison.commits.len(), 3);
        assert_eq!(
            (comparison.files[0].added, comparison.files[0].removed),
            (Some(2), Some(1))
        );
        assert_eq!(comparison.files[0].patch.as_deref(), Some(patch));
        assert!(!comparison.identical && !comparison.partial && comparison.target_only.is_empty());
    }

    #[test]
    fn commits_only_on_the_target_are_reported_apart() {
        let found = prepared(
            "b0",
            vec![
                (
                    FORWARD,
                    200,
                    answer(&["c1"], vec![file("a.ts", "@@ -1 +1 @@\n-a\n+b\n")]),
                ),
                (
                    BACKWARD,
                    200,
                    answer(&["hotfix"], vec![file("b.ts", "@@ -1 +1 @@\n-a\n+b\n")]),
                ),
            ],
        );
        let comparison = found.comparison.unwrap();
        assert_eq!(
            comparison
                .target_only
                .iter()
                .map(|item| item.id.as_str())
                .collect::<Vec<_>>(),
            ["hotfix"]
        );
        assert!(!comparison.identical);
    }

    #[test]
    fn equal_content_is_recognised_after_a_squash_even_with_different_commits() {
        let change = || vec![file("a.ts", "@@ -1 +1 @@\n-a\n+b\n")];
        let sides = |direct: Vec<Value>| {
            vec![
                (FORWARD, 200, answer(&["c1", "c2"], change())),
                (BACKWARD, 200, answer(&["squashed"], change())),
                (DIRECT, 200, answer(&["c1", "c2"], direct)),
            ]
        };
        assert!(prepared("b0", sides(vec![])).comparison.unwrap().identical);
        assert!(
            !prepared("b0", sides(change()))
                .comparison
                .unwrap()
                .identical
        );
    }

    #[test]
    fn a_source_that_is_already_in_the_target_or_changes_nothing_is_identical() {
        assert!(
            prepared("s1", vec![(FORWARD, 200, answer(&[], vec![]))])
                .comparison
                .unwrap()
                .identical
        );
        assert!(
            prepared(
                "t1",
                vec![(FORWARD, 200, answer(&["c1", "revert"], vec![]))]
            )
            .comparison
            .unwrap()
            .identical
        );
    }

    #[test]
    fn a_diff_that_gitlab_cut_short_is_partial_and_never_counted_as_zero() {
        let mut cut = answer(&["c1"], vec![]);
        cut["compare_timeout"] = json!(true);
        let comparison = prepared("t1", vec![(FORWARD, 200, cut)])
            .comparison
            .unwrap();
        assert!(comparison.partial && !comparison.identical);
        let mut large = file("large.json", "");
        large["too_large"] = json!(true);
        let mut renamed = file("new.ts", "");
        renamed["renamed_file"] = json!(true);
        renamed["old_path"] = json!("old.ts");
        let mut empty = file("empty", "");
        empty["new_file"] = json!(true);
        empty["too_large"] = json!(false);
        let huge = format!("@@ -0,0 +1 @@\n+{}\n", "x".repeat(PATCH_LIMIT));
        let files = vec![
            large,
            file(
                "logo.png",
                "Binary files a/logo.png and b/logo.png differ\n",
            ),
            renamed,
            empty,
            file("unknown.ts", ""),
            file("huge.txt", &huge),
        ];
        let comparison = prepared("t1", vec![(FORWARD, 200, answer(&["c1"], files))])
            .comparison
            .unwrap();
        let seen: Vec<_> = comparison
            .files
            .iter()
            .map(|item| (item.path.as_str(), item.added, item.binary, item.limited))
            .collect();
        assert_eq!(
            seen,
            [
                ("large.json", None, false, true),
                ("logo.png", None, true, false),
                ("new.ts", Some(0), false, false),
                ("empty", Some(0), false, false),
                ("unknown.ts", None, false, true),
                ("huge.txt", Some(1), false, true),
            ]
        );
        assert_eq!(comparison.files[2].original_path.as_deref(), Some("old.ts"));
        assert!(comparison.partial && comparison.files[5].patch.is_none());
    }

    #[test]
    fn a_comparison_that_fails_is_unavailable_and_not_up_to_date() {
        let found = prepared("t1", vec![(FORWARD, 500, json!({}))]);
        assert!(found.comparison.is_none());
        assert_eq!(found.comparison_error.unwrap().code, "server");
        let mut routes = project();
        routes.push(("merge_requests?state=opened", 200, "", "[]".into()));
        routes.push(("merge_base?", 404, "", "{}".into()));
        routes.push((FORWARD, 200, "", answer(&["c1"], vec![]).to_string()));
        let (_fixture, state) = mock_routes(routes);
        let found = prepare(&api(&state), "feature/login", "dev").unwrap();
        assert_eq!(found.comparison_error.unwrap().code, "unrelated_branches");
    }

    #[test]
    fn an_open_request_of_the_same_pair_is_found_even_as_a_draft_of_someone_else() {
        let mut routes = project();
        let answers = json!([
            opened(8, "From a fork", 9),
            opened(7, "Draft: Add login", 1)
        ])
        .to_string();
        routes.push(("merge_requests?state=opened&scope=all&source_branch=feature%2Flogin&target_branch=dev&", 200, "", answers));
        let (_fixture, state) = mock_routes(routes);
        let found = prepare(&api(&state), "feature/login", "dev").unwrap();
        assert_eq!(
            found
                .existing
                .iter()
                .map(|request| request.iid)
                .collect::<Vec<_>>(),
            [7]
        );
        assert!(found.comparison.is_none() && found.comparison_error.is_none());
    }

    #[test]
    fn the_last_pipeline_of_the_source_is_added_when_it_can_be_read() {
        assert!(
            prepared("t1", vec![(FORWARD, 200, answer(&[], vec![]))])
                .pipeline
                .is_none()
        );
        let found = prepared(
            "t1",
            vec![
                (FORWARD, 200, answer(&["c1"], vec![])),
                ("project/pipelines?sha=s1&", 200, json!([pipeline()])),
            ],
        );
        assert_eq!(found.pipeline.unwrap().id, 42);
    }

    #[test]
    fn a_failed_search_for_open_requests_is_an_error_and_not_an_empty_list() {
        let mut routes = project();
        routes.push(("merge_requests?state=opened", 403, "", "{}".into()));
        let (_fixture, state) = mock_routes(routes);
        assert_eq!(
            prepare(&api(&state), "feature/login", "dev")
                .unwrap_err()
                .code,
            "forbidden"
        );
    }

    #[test]
    fn missing_or_equal_branches_are_named() {
        let gone = |pattern: &'static str| {
            let mut routes = vec![(pattern, 404, "", "{}".to_owned())];
            routes.extend(project());
            routes.push(("merge_requests?state=opened", 200, "", "[]".into()));
            let (_fixture, state) = mock_routes(routes);
            prepare(&api(&state), "feature/login", "dev")
                .unwrap_err()
                .code
        };
        assert_eq!(gone("branches/feature%2Flogin "), "source_missing");
        assert_eq!(gone("branches/dev "), "target_missing");
        let (_fixture, state) = mock_routes(vec![]);
        assert_eq!(
            prepare(&api(&state), "dev", "dev").unwrap_err().code,
            "same_branch"
        );
    }

    #[test]
    fn the_same_project_path_on_another_instance_is_asked_there() {
        let answer = json!([{"name":"dev","default":true,"commit":{"id":"t1"}}]).to_string();
        for (instance, expected) in [
            (
                "https://gitlab.com",
                "https://gitlab.com/api/v4/projects/team%2Fsub%2Fproject/repository/branches",
            ),
            (
                "https://git.acme.test:8443/gitlab",
                "https://git.acme.test:8443/gitlab/api/v4/projects/team%2Fsub%2Fproject/repository/branches",
            ),
        ] {
            let (fixture, state) = mock_cli(vec![(200, "", answer.clone())]);
            let mut api = api(&state);
            api.instance = super::super::instance_url(instance).unwrap();
            assert!(branches(&api).unwrap()[0].default);
            let args = std::fs::read_to_string(fixture.0.join("args-1")).unwrap();
            assert!(args.contains(expected), "{args}");
        }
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
    fn creating(
        responses: Vec<(u16, String)>,
        draft: bool,
    ) -> (Result<Outcome>, Vec<String>, Value) {
        let mut all = vec![
            (200, "", head("feature/login", "s1")),
            (200, "", head("dev", "t1")),
        ];
        all.extend(
            responses
                .into_iter()
                .map(|(status, body)| (status, "", body)),
        );
        let (fixture, state) = mock_cli(all);
        let outcome = create(&api(&state), &new_request(draft));
        let read = |name: String| std::fs::read_to_string(fixture.0.join(name)).unwrap_or_default();
        let count: usize = read("count".into()).parse().unwrap();
        let calls = (1..=count)
            .map(|call| read(format!("args-{call}")))
            .collect();
        (
            outcome,
            calls,
            serde_json::from_str(&read("input-4".into())).unwrap_or(Value::Null),
        )
    }
    fn posts(calls: &[String]) -> usize {
        calls
            .iter()
            .filter(|args| args.contains("--method\nPOST"))
            .count()
    }

    #[test]
    fn a_request_is_created_once_with_the_checked_branches() {
        let (outcome, calls, body) = creating(
            vec![
                (200, "[]".into()),
                (201, opened(7, "Draft: Add login", 1).to_string()),
            ],
            true,
        );
        assert!(matches!(outcome.unwrap(), Outcome::Created { request } if request.iid == 7));
        assert_eq!(posts(&calls), 1);
        assert_eq!(
            body,
            json!({"source_branch":"feature/login","target_branch":"dev","title":"Draft: Add login","description":"## Summary"})
        );
        let (_, _, body) = creating(
            vec![
                (200, "[]".into()),
                (201, opened(7, "Add login", 1).to_string()),
            ],
            false,
        );
        assert_eq!(body["title"], "Add login");
    }

    #[test]
    fn nothing_is_sent_when_a_request_exists_or_a_branch_moved() {
        let (outcome, calls, _) = creating(
            vec![(200, json!([opened(7, "Draft: WIP", 1)]).to_string())],
            false,
        );
        assert!(matches!(outcome.unwrap(), Outcome::Existing { requests } if requests[0].iid == 7));
        assert_eq!(posts(&calls), 0);
        for (source, target) in [("s2", "t1"), ("s1", "t2")] {
            let (fixture, state) = mock_cli(vec![
                (200, "", head("feature/login", source)),
                (200, "", head("dev", target)),
                (200, "", "[]".into()),
            ]);
            assert!(matches!(
                create(&api(&state), &new_request(false)).unwrap(),
                Outcome::Stale
            ));
            assert_eq!(
                std::fs::read_to_string(fixture.0.join("count")).unwrap(),
                "3"
            );
        }
        let (fixture, state) = mock_cli(vec![]);
        let empty = NewRequest {
            title: "  ".into(),
            ..new_request(true)
        };
        assert_eq!(
            create(&api(&state), &empty).unwrap_err().code,
            "invalid_request"
        );
        assert_eq!(
            std::fs::read_to_string(fixture.0.join("count")).unwrap(),
            "0"
        );
    }

    #[test]
    fn an_unclear_answer_is_looked_up_and_never_sent_again() {
        let ours = json!([opened(7, "Add login", 1)]).to_string();
        let theirs = json!([opened(9, "Login", 1)]).to_string();
        for (status, answer) in [(502, "{}"), (201, "not json")] {
            let (outcome, calls, _) = creating(
                vec![
                    (200, "[]".into()),
                    (status, answer.into()),
                    (200, ours.clone()),
                ],
                false,
            );
            assert!(matches!(outcome.unwrap(), Outcome::Created { request } if request.iid == 7));
            assert_eq!(posts(&calls), 1);
        }
        let (outcome, calls, _) = creating(
            vec![(200, "[]".into()), (409, "{}".into()), (200, theirs)],
            false,
        );
        assert!(matches!(outcome.unwrap(), Outcome::Existing { requests } if requests[0].iid == 9));
        assert_eq!(posts(&calls), 1);
        for lookup in [(200, "[]"), (503, "{}")] {
            let (outcome, calls, _) = creating(
                vec![
                    (200, "[]".into()),
                    (502, "{}".into()),
                    (lookup.0, lookup.1.into()),
                ],
                false,
            );
            assert!(matches!(outcome.unwrap(), Outcome::Unknown));
            assert_eq!(posts(&calls), 1);
        }
    }

    #[test]
    fn a_clear_refusal_keeps_its_reason() {
        let reason = json!({"message":["Source branch workflow is not allowed"]}).to_string();
        for (status, code) in [
            (400, "invalid_request"),
            (403, "forbidden"),
            (422, "invalid_request"),
            (429, "rate_limit"),
        ] {
            let (outcome, calls, _) =
                creating(vec![(200, "[]".into()), (status, reason.clone())], false);
            let error = outcome.unwrap_err();
            assert_eq!(error.code, code);
            assert_eq!(error.reason.is_some(), code == "invalid_request");
            assert_eq!((posts(&calls), calls.len()), (1, 4));
        }
    }
}
