use super::new_pull_request::pushed_branch;
use super::{GitHub, GraphError, RepoApi, Response, Target, decode, graph_error, graphql};
use crate::hosting::{
    ApiError, Approvals, Approver, Commit, Detail, DiffRefs, Discussion, InboxItem, MergeOptions,
    MergeRequest, MergeRights, NewPosition, Note, Pipeline, Position, Result, User,
};
use serde::{Deserialize, Deserializer, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use std::thread;

const NEXT: &str = ", after: $after";
const PULL: &str = "number title url state isDraft createdAt updatedAt headRefName baseRefName headRefOid isCrossRepository mergeable
author { login ... on User { name } }
last: commits(last: 1) { nodes { commit { oid committedDate statusCheckRollup { state } } } }";
const REVIEWED_PULL: &str = "body baseRefOid mergeStateStatus reviewDecision changedFiles viewerDidAuthor
latestOpinionatedReviews(first: 100) { nodes { state viewerDidAuthor author { login ... on User { name } } commit { oid } } }";
const COMMIT: &str = "commit { oid messageHeadline committedDate author { name user { login } } }";
const COMMENT: &str = "fullDatabaseId body createdAt author { login ... on User { name } }";
const REVIEW: &str =
    "fullDatabaseId body state createdAt submittedAt author { login ... on User { name } }";
const REPLY: &str = "fullDatabaseId body state createdAt author { login ... on User { name } } originalCommit { oid }";
const THREAD: &str =
    "id isResolved isOutdated viewerCanReply path line originalLine diffSide subjectType";
const RESOLVE: &str = "mutation($thread: ID!) { changed: resolveReviewThread(input: {threadId: $thread}) { thread { isResolved } } }";
const UNRESOLVE: &str = "mutation($thread: ID!) { changed: unresolveReviewThread(input: {threadId: $thread}) { thread { isResolved } } }";

fn connection(name: &str, after: &str, fields: &str) -> String {
    format!(
        "{name}(first: 50{after}) {{ pageInfo {{ hasNextPage endCursor }} nodes {{ {fields} }} }}"
    )
}

fn inbox_query() -> String {
    let threads = connection("reviewThreads", "", "isResolved");
    format!(
        "query($owner: String!, $repo: String!, $after: String) {{
  repository(owner: $owner, name: $repo) {{
    databaseId viewerPermission deleteBranchOnMerge
    pullRequests(states: OPEN, first: 50{NEXT}, orderBy: {{field: CREATED_AT, direction: ASC}}) {{
      pageInfo {{ hasNextPage endCursor }}
      nodes {{ {PULL} {threads} }}
    }}
  }}
}}"
    )
}

fn detail_query(lists: &str) -> String {
    format!(
        "query($owner: String!, $repo: String!, $number: Int!, $after: String) {{
  repository(owner: $owner, name: $repo) {{
    databaseId viewerPermission deleteBranchOnMerge
    mergeCommitAllowed squashMergeAllowed rebaseMergeAllowed viewerDefaultMergeMethod
    pullRequest(number: $number) {{ {PULL} {REVIEWED_PULL} {lists} }}
  }}
}}"
    )
}

fn list_query(list: &str) -> String {
    format!(
        "query($owner: String!, $repo: String!, $number: Int!, $after: String) {{
  repository(owner: $owner, name: $repo) {{ pullRequest(number: $number) {{ {list} }} }}
}}"
    )
}

fn replies_query() -> String {
    let replies = connection("comments", NEXT, REPLY);
    format!(
        "query($id: ID!, $after: String) {{ node(id: $id) {{ ... on PullRequestReviewThread {{ {replies} }} }} }}"
    )
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PageInfo {
    has_next_page: bool,
    end_cursor: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Connection<T> {
    nodes: Option<Vec<Option<T>>>,
    #[serde(default)]
    page_info: PageInfo,
}

impl<T> Connection<T> {
    fn items(self) -> Result<Vec<T>> {
        self.nodes
            .and_then(|nodes| nodes.into_iter().collect())
            .ok_or_else(|| ApiError::new("server"))
    }
}

#[derive(Debug, Deserialize)]
struct Actor {
    login: String,
    #[serde(default)]
    name: Option<String>,
}

impl From<Actor> for User {
    fn from(actor: Actor) -> Self {
        let name = actor.name.filter(|name| !name.trim().is_empty());
        Self {
            name: name.unwrap_or_else(|| actor.login.clone()),
            username: actor.login,
        }
    }
}

#[derive(Debug, Deserialize)]
struct Oid {
    oid: String,
}

#[derive(Debug, Deserialize)]
struct Rollup {
    state: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct CheckedCommit {
    #[serde(default)]
    oid: String,
    committed_date: String,
    status_check_rollup: Option<Rollup>,
}

impl CheckedCommit {
    pub(super) fn checks(&self, branch: &str, sha: &str, url: String) -> Option<Pipeline> {
        let status = match self.status_check_rollup.as_ref()?.state.as_str() {
            "SUCCESS" => "success",
            "FAILURE" | "ERROR" => "failed",
            _ => "running",
        };
        Some(Pipeline {
            id: 0,
            iid: None,
            name: None,
            status: status.into(),
            reference: branch.into(),
            sha: sha.into(),
            source: None,
            created_at: self.committed_date.clone(),
            web_url: url,
            duration: None,
            user: None,
            title: None,
        })
    }
}

#[derive(Debug, Deserialize)]
struct OfPull<T> {
    commit: T,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RepositoryNode {
    database_id: Option<u64>,
    viewer_permission: Option<String>,
    delete_branch_on_merge: bool,
    #[serde(default)]
    merge_commit_allowed: bool,
    #[serde(default)]
    squash_merge_allowed: bool,
    #[serde(default)]
    rebase_merge_allowed: bool,
    #[serde(default)]
    viewer_default_merge_method: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PullNode {
    number: u64,
    title: String,
    url: String,
    state: String,
    is_draft: bool,
    created_at: String,
    updated_at: String,
    head_ref_name: String,
    base_ref_name: String,
    head_ref_oid: String,
    is_cross_repository: bool,
    mergeable: String,
    author: Option<Actor>,
    last: Connection<OfPull<CheckedCommit>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ThreadState {
    is_resolved: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WaitingPull {
    #[serde(flatten)]
    pull: PullNode,
    review_threads: Connection<ThreadState>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct InboxAnswer {
    #[serde(flatten)]
    repository: RepositoryNode,
    pull_requests: Connection<WaitingPull>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OpinionNode {
    state: String,
    viewer_did_author: bool,
    author: Option<Actor>,
    commit: Option<Oid>,
}

#[derive(Debug, Deserialize)]
struct CommitAuthor {
    name: Option<String>,
    user: Option<Actor>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CommitNode {
    oid: String,
    message_headline: String,
    committed_date: String,
    author: Option<CommitAuthor>,
}

fn big_int<'de, D: Deserializer<'de>>(deserializer: D) -> std::result::Result<u64, D::Error> {
    let value = Value::deserialize(deserializer)?;
    let id = value.as_u64().or_else(|| value.as_str()?.parse().ok());
    Ok(id.unwrap_or_default())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CommentNode {
    #[serde(deserialize_with = "big_int")]
    full_database_id: u64,
    body: String,
    created_at: String,
    author: Option<Actor>,
    #[serde(default)]
    state: String,
    #[serde(default)]
    submitted_at: Option<String>,
    #[serde(default)]
    original_commit: Option<Oid>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ThreadNode {
    id: String,
    is_resolved: bool,
    is_outdated: bool,
    viewer_can_reply: bool,
    path: String,
    line: Option<u32>,
    original_line: Option<u32>,
    diff_side: String,
    subject_type: String,
    comments: Connection<CommentNode>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReviewedPull {
    #[serde(flatten)]
    pull: PullNode,
    body: String,
    base_ref_oid: String,
    merge_state_status: String,
    review_decision: Option<String>,
    changed_files: u64,
    viewer_did_author: bool,
    latest_opinionated_reviews: Option<Connection<OpinionNode>>,
    #[serde(flatten)]
    lists: Lists,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Lists {
    commits: Connection<OfPull<CommitNode>>,
    comments: Connection<CommentNode>,
    reviews: Option<Connection<CommentNode>>,
    review_threads: Connection<ThreadNode>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DetailAnswer {
    #[serde(flatten)]
    repository: RepositoryNode,
    pull_request: Option<ReviewedPull>,
}

#[derive(Debug, Deserialize)]
struct Revision {
    sha: String,
}

#[derive(Debug, Deserialize)]
struct MergeBase {
    merge_base_commit: Revision,
}

#[derive(Debug, Deserialize)]
struct RefAnswer {
    object: Revision,
}

#[derive(Debug, Deserialize)]
struct PullRepository {
    id: u64,
    #[serde(default)]
    default_branch: Option<String>,
}

#[derive(Debug, Deserialize)]
struct PullSide {
    #[serde(rename = "ref")]
    name: String,
    sha: String,
    repo: Option<PullRepository>,
}

#[derive(Debug, Deserialize)]
pub(super) struct PullAnswer {
    number: u64,
    title: String,
    html_url: String,
    body: Option<String>,
    state: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    merged_at: Option<String>,
    created_at: Option<String>,
    updated_at: Option<String>,
    user: Option<Actor>,
    head: PullSide,
    base: PullSide,
}

impl PullAnswer {
    pub(super) fn joins(&self, source: &str, target: Option<&str>) -> bool {
        self.head.name == source && target.is_none_or(|target| self.base.name == target)
    }

    pub(super) fn comes_from(&self, repository: u64) -> bool {
        self.head
            .repo
            .as_ref()
            .is_some_and(|repo| repo.id == repository)
    }

    pub(super) fn stays_inside(&self) -> bool {
        self.base
            .repo
            .as_ref()
            .is_some_and(|repo| self.comes_from(repo.id))
    }
}

fn project_ids(target: Option<u64>, inside: bool) -> (u64, u64) {
    let target = target.unwrap_or(1);
    (if inside { target } else { 0 }, target)
}

impl From<PullAnswer> for MergeRequest {
    fn from(pull: PullAnswer) -> Self {
        let inside = pull.stays_inside();
        let (source, target) = project_ids(pull.base.repo.map(|repo| repo.id), inside);
        let state = match (pull.merged_at, pull.state.as_str()) {
            (Some(_), _) => "merged",
            (None, "open") => "opened",
            _ => "closed",
        };
        Self {
            iid: pull.number,
            title: pull.title,
            source_branch: pull.head.name,
            target_branch: pull.base.name,
            source_project_id: source,
            target_project_id: target,
            author: pull.user.map(User::from),
            web_url: pull.html_url,
            draft: pull.draft,
            updated_at: pull.updated_at,
            created_at: pull.created_at,
            description: pull.body,
            state: Some(state.into()),
            sha: Some(pull.head.sha),
            has_conflicts: false,
            merge_status: None,
            user_notes_count: 0,
            changes_count: None,
            diff_refs: None,
            detailed_merge_status: None,
            squash: false,
            force_remove_source_branch: None,
            user: None,
        }
    }
}

impl PullNode {
    fn head_commit(&self) -> Option<&CheckedCommit> {
        let last = self.last.nodes.as_ref()?.first()?.as_ref()?;
        (last.commit.oid == self.head_ref_oid).then_some(&last.commit)
    }

    fn checks(&self) -> Option<Pipeline> {
        let url = format!("{}/checks", self.url);
        self.head_commit()?
            .checks(&self.head_ref_name, &self.head_ref_oid, url)
    }

    fn into_request(self, repository: &RepositoryNode) -> MergeRequest {
        let inside = !self.is_cross_repository;
        let (source, target) = project_ids(repository.database_id, inside);
        let state = match self.state.as_str() {
            "OPEN" => "opened",
            "MERGED" => "merged",
            _ => "closed",
        };
        let merge_status = match self.mergeable.as_str() {
            "MERGEABLE" => "can_be_merged",
            "CONFLICTING" => "cannot_be_merged",
            _ => "checking",
        };
        let role = repository.viewer_permission.as_deref();
        MergeRequest {
            iid: self.number,
            title: self.title,
            source_branch: self.head_ref_name,
            target_branch: self.base_ref_name,
            source_project_id: source,
            target_project_id: target,
            author: self.author.map(User::from),
            web_url: self.url,
            draft: self.is_draft,
            updated_at: Some(self.updated_at),
            created_at: Some(self.created_at),
            description: None,
            state: Some(state.into()),
            sha: Some(self.head_ref_oid),
            has_conflicts: self.mergeable == "CONFLICTING",
            merge_status: Some(merge_status.into()),
            user_notes_count: 0,
            changes_count: None,
            diff_refs: None,
            detailed_merge_status: None,
            squash: false,
            force_remove_source_branch: Some(repository.delete_branch_on_merge && inside),
            user: role.map(|role| MergeRights {
                can_merge: matches!(role, "WRITE" | "MAINTAIN" | "ADMIN"),
            }),
        }
    }
}

impl ReviewedPull {
    fn merge_status(&self) -> &'static str {
        let pull = &self.pull;
        let checks = pull.checks().map(|checks| checks.status);
        let state = self.merge_state_status.as_str();
        if pull.state != "OPEN" {
            return "not_open";
        }
        if pull.mergeable == "CONFLICTING" || state == "DIRTY" {
            return "conflict";
        }
        if pull.mergeable == "UNKNOWN" || state == "UNKNOWN" {
            return "checking";
        }
        if pull.is_draft || state == "DRAFT" {
            return "draft_status";
        }
        match (state, self.review_decision.as_deref(), checks.as_deref()) {
            ("CLEAN" | "HAS_HOOKS" | "UNSTABLE", ..) => "mergeable",
            ("BEHIND", ..) => "need_rebase",
            (_, Some("CHANGES_REQUESTED"), _) => "requested_changes",
            (_, Some("REVIEW_REQUIRED"), _) => "not_approved",
            (_, _, Some("failed")) => "ci_must_pass",
            (_, _, Some("running")) => "ci_still_running",
            _ => "blocked",
        }
    }

    fn into_parts(self, repository: &RepositoryNode) -> (MergeRequest, Option<Approvals>, Lists) {
        let merge_status = self.merge_status();
        let approvals = self.latest_opinionated_reviews.and_then(|reviews| {
            approvals(reviews, &self.pull.head_ref_oid, self.viewer_did_author)
        });
        let mut request = self.pull.into_request(repository);
        request.description = Some(self.body);
        request.changes_count = Some(self.changed_files.to_string());
        request.detailed_merge_status = Some(merge_status.into());
        if merge_status == "conflict" {
            request.has_conflicts = true;
            request.merge_status = Some("cannot_be_merged".into());
        }
        (request, approvals, self.lists)
    }
}

impl From<CommitNode> for Commit {
    fn from(commit: CommitNode) -> Self {
        let (name, user) = commit
            .author
            .map(|author| (author.name, author.user))
            .unwrap_or_default();
        let name = name.filter(|name| !name.trim().is_empty());
        Self {
            id: commit.oid,
            title: commit.message_headline,
            author_name: name.or(user.map(|user| user.login)).unwrap_or_default(),
            created_at: commit.committed_date,
        }
    }
}

pub(super) fn named(mut error: ApiError) -> ApiError {
    let code = match error.code.as_str() {
        "forbidden" => "not_allowed",
        "conflict" => "changed",
        "invalid_request" => "refused",
        _ => return error,
    };
    error.code = code.into();
    error
}

pub(super) fn call(
    api: &RepoApi,
    method: &str,
    tail: &[&str],
    query: &[(&str, String)],
    body: Option<&Value>,
) -> Result<Response> {
    api.request(method, tail, query, body).map_err(named)
}

pub(super) fn read<T: DeserializeOwned>(
    api: &RepoApi,
    query: &str,
    variables: &Value,
    part: &str,
) -> Result<(T, Vec<GraphError>)> {
    let (mut data, errors) = graphql(api, query, variables).map_err(named)?;
    let found = data
        .pointer_mut(part)
        .map(Value::take)
        .filter(|value| !value.is_null())
        .ok_or_else(|| named(graph_error(&errors)))?;
    let found = serde_json::from_value(found).map_err(|_| ApiError::new("invalid_response"))?;
    Ok((found, errors))
}

fn all<T: DeserializeOwned>(
    api: &RepoApi,
    first: Connection<T>,
    query: &str,
    mut variables: Value,
    part: &str,
) -> Result<Vec<T>> {
    let mut items = Vec::new();
    let mut current = first;
    loop {
        let PageInfo {
            has_next_page,
            end_cursor,
        } = std::mem::take(&mut current.page_info);
        items.extend(current.items()?);
        if !has_next_page {
            return Ok(items);
        }
        let next = json!(end_cursor);
        if variables["after"] == next {
            return Err(ApiError::new("invalid_response"));
        }
        variables["after"] = next;
        current = read(api, query, &variables, part)?.0;
    }
}

fn numbered(api: &RepoApi, iid: u64) -> Value {
    json!({ "owner": api.owner, "repo": api.repo, "number": iid })
}

fn all_of_pull<T: DeserializeOwned>(
    api: &RepoApi,
    iid: u64,
    first: Connection<T>,
    (name, fields): (&str, &str),
) -> Result<Vec<T>> {
    let query = list_query(&connection(name, NEXT, fields));
    let part = format!("/repository/pullRequest/{name}");
    all(api, first, &query, numbered(api, iid), &part)
}

fn inbox(api: &RepoApi) -> Result<Vec<InboxItem>> {
    let query = inbox_query();
    let variables = json!({ "owner": api.owner, "repo": api.repo });
    let (found, _) = read::<InboxAnswer>(api, &query, &variables, "/repository")?;
    let part = "/repository/pullRequests";
    let pulls = all(api, found.pull_requests, &query, variables, part)?;
    Ok(pulls
        .into_iter()
        .map(
            |WaitingPull {
                 pull,
                 review_threads,
             }| {
                let threads = ("reviewThreads", "isResolved");
                let threads = all_of_pull(api, pull.number, review_threads, threads).ok();
                InboxItem {
                    unresolved: threads
                        .map(|threads| threads.iter().filter(|thread| !thread.is_resolved).count()),
                    pipeline: pull.checks(),
                    request: pull.into_request(&found.repository),
                }
            },
        )
        .collect())
}

fn merge_base(api: &RepoApi, base: &str, head: &str) -> Result<String> {
    let range = format!("{base}...{head}");
    let query = [("per_page", "1".to_owned()), ("page", "2".to_owned())];
    let found: MergeBase = decode(call(api, "GET", &["compare", &range], &query, None)?)?;
    Ok(found.merge_base_commit.sha)
}

fn note(comment: CommentNode, resolved: Option<bool>) -> Note {
    Note {
        id: comment.full_database_id,
        body: comment.body,
        author: comment.author.map(User::from),
        created_at: comment.submitted_at.unwrap_or(comment.created_at),
        system: false,
        resolvable: resolved.is_some(),
        resolved: resolved == Some(true),
        position: None,
    }
}

fn remark(kind: &str, comment: CommentNode) -> Discussion {
    Discussion {
        id: format!("{kind}-{}", comment.full_database_id),
        notes: vec![note(comment, None)],
        replyable: Some(false),
    }
}

fn position(thread: &ThreadNode, first: &CommentNode, head: &str) -> Position {
    let file = thread.subject_type == "FILE";
    let current = !thread.is_outdated && (file || thread.line.is_some());
    let (sha, line) = if current {
        (Some(head.to_owned()), thread.line)
    } else {
        let commit = first.original_commit.as_ref();
        (
            commit.map(|commit| commit.oid.clone()),
            thread.original_line,
        )
    };
    let line = line.filter(|_| !file);
    let left = thread.diff_side == "LEFT";
    Position {
        position_type: Some(if file { "file" } else { "text" }.into()),
        head_sha: sha,
        old_path: Some(thread.path.clone()),
        new_path: Some(thread.path.clone()),
        old_line: line.filter(|_| left),
        new_line: line.filter(|_| !left),
    }
}

fn discussion(api: &RepoApi, mut thread: ThreadNode, head: &str) -> Result<Option<Discussion>> {
    let empty = Connection {
        nodes: None,
        page_info: PageInfo::default(),
    };
    let first = std::mem::replace(&mut thread.comments, empty);
    let variables = json!({ "id": thread.id });
    let comments = all(api, first, &replies_query(), variables, "/node/comments")?;
    let comments: Vec<_> = comments
        .into_iter()
        .filter(|comment| comment.state != "PENDING")
        .collect();
    let Some(first) = comments.first() else {
        return Ok(None);
    };
    let id = format!("{}:{}", thread.id, first.full_database_id);
    let position = position(&thread, first, head);
    let mut notes: Vec<_> = comments
        .into_iter()
        .map(|comment| note(comment, Some(thread.is_resolved)))
        .collect();
    notes[0].position = Some(position);
    Ok(Some(Discussion {
        id,
        notes,
        replyable: Some(thread.viewer_can_reply),
    }))
}

fn approvals(reviews: Connection<OpinionNode>, head: &str, own: bool) -> Option<Approvals> {
    let (mut approved_by, mut changes_requested_by) = (Vec::new(), Vec::new());
    let mut mine = false;
    for review in reviews.items().ok()? {
        let list = match review.state.as_str() {
            "APPROVED" => &mut approved_by,
            "CHANGES_REQUESTED" => &mut changes_requested_by,
            _ => continue,
        };
        let current = review.commit.is_some_and(|commit| commit.oid == head);
        mine |= review.viewer_did_author && review.state == "APPROVED" && current;
        let author = review.author.unwrap_or(Actor {
            login: "ghost".into(),
            name: None,
        });
        list.push(Approver {
            user: author.into(),
        });
    }
    Some(Approvals {
        approved_by,
        changes_requested_by,
        approvals_left: None,
        user_can_approve: Some(!own),
        user_has_approved: Some(mine),
    })
}

fn merge_options(repository: &RepositoryNode) -> Option<MergeOptions> {
    let methods: Vec<String> = [
        ("merge", repository.merge_commit_allowed),
        ("squash", repository.squash_merge_allowed),
        ("rebase", repository.rebase_merge_allowed),
    ]
    .into_iter()
    .filter(|(_, allowed)| *allowed)
    .map(|(method, _)| method.to_owned())
    .collect();
    let default = repository.viewer_default_merge_method.to_lowercase();
    let preferred = methods
        .iter()
        .find(|method| **method == default)
        .or(methods.first())?
        .clone();
    Some(MergeOptions { methods, preferred })
}

fn hides(errors: &[GraphError], part: &str) -> bool {
    errors.iter().any(|error| {
        let path = error.path.as_ref();
        path.is_none_or(|path| path.iter().any(|step| step == part))
    })
}

fn talk(
    api: &RepoApi,
    comments: Vec<CommentNode>,
    reviews: Vec<CommentNode>,
    threads: Vec<ThreadNode>,
    head: &str,
) -> Result<Vec<Discussion>> {
    let reviews = reviews
        .into_iter()
        .filter(|review| review.state != "PENDING" && !review.body.trim().is_empty());
    let mut found: Vec<_> = comments
        .into_iter()
        .map(|comment| remark("comment", comment))
        .chain(reviews.map(|review| remark("review", review)))
        .collect();
    for thread in threads {
        found.extend(discussion(api, thread, head)?);
    }
    found.sort_by(|a, b| a.notes[0].created_at.cmp(&b.notes[0].created_at));
    Ok(found)
}

fn detail(api: &RepoApi, iid: u64) -> Result<Detail> {
    let threads = format!("{THREAD} {}", connection("comments", "", REPLY));
    let parts = [
        ("commits", COMMIT),
        ("comments", COMMENT),
        ("reviews", REVIEW),
        ("reviewThreads", threads.as_str()),
    ];
    let lists = parts.map(|(name, fields)| connection(name, NEXT, fields));
    let query = detail_query(&lists.join(" "));
    let (found, errors) = read::<DetailAnswer>(api, &query, &numbered(api, iid), "/repository")?;
    let review = found
        .pull_request
        .ok_or_else(|| named(graph_error(&errors)))?;
    let checks = review.pull.checks();
    let readable = checks.is_some()
        || review.pull.head_commit().is_some() && !hides(&errors, "statusCheckRollup");
    let (base, head) = (
        review.base_ref_oid.clone(),
        review.pull.head_ref_oid.clone(),
    );
    let (mut request, approvals, lists) = review.into_parts(&found.repository);
    thread::scope(|scope| {
        let merge_base = scope.spawn(|| merge_base(api, &base, &head).ok());
        let commits = all_of_pull(api, iid, lists.commits, parts[0])?;
        let comments = all_of_pull(api, iid, lists.comments, parts[1])?;
        let reviews = match lists.reviews {
            Some(reviews) => all_of_pull(api, iid, reviews, parts[2])?,
            None if !errors.is_empty() => return Err(named(graph_error(&errors))),
            None => Vec::new(),
        };
        let threads = all_of_pull(api, iid, lists.review_threads, parts[3])?;
        let discussions = talk(api, comments, reviews, threads, &head)?;
        let merge_base = merge_base.join().map_err(|_| ApiError::new("internal"))?;
        request.diff_refs = merge_base.map(|merge_base| DiffRefs {
            base_sha: merge_base,
            head_sha: head.clone(),
            start_sha: base.clone(),
        });
        Ok(Detail {
            request,
            commits: commits
                .into_iter()
                .map(|found| Commit::from(found.commit))
                .collect(),
            discussions,
            pipelines: readable.then(|| checks.into_iter().collect()),
            approvals,
            merge: merge_options(&found.repository),
        })
    })
}

fn text(body: &str) -> Result<&str> {
    if body.trim().is_empty() {
        return Err(ApiError::new("invalid_request"));
    }
    Ok(body)
}

fn thread_of(discussion: &str) -> Result<(&str, &str)> {
    discussion
        .rsplit_once(':')
        .filter(|(thread, comment)| {
            let digits = comment.bytes().all(|digit| digit.is_ascii_digit());
            !thread.is_empty() && !comment.is_empty() && digits
        })
        .ok_or_else(|| ApiError::new("invalid_request"))
}

fn comment(api: &RepoApi, iid: u64, body: &str, position: Option<NewPosition>) -> Result<()> {
    let mut value = json!({ "body": text(body)? });
    let mut kind = "issues";
    if let Some(position) = position {
        let (line, side) = match (position.new_line, position.old_line) {
            (Some(line), _) => (line, "RIGHT"),
            (None, Some(line)) => (line, "LEFT"),
            (None, None) => return Err(ApiError::new("invalid_request")),
        };
        kind = "pulls";
        value["commit_id"] = json!(position.head_sha);
        value["path"] = json!(position.new_path);
        value["line"] = json!(line);
        value["side"] = json!(side);
    }
    let tail = [kind, &iid.to_string(), "comments"];
    call(api, "POST", &tail, &[], Some(&value)).map(|_| ())
}

fn reply(api: &RepoApi, iid: u64, discussion: &str, body: &str) -> Result<()> {
    let (_, comment) = thread_of(discussion)?;
    let value = json!({ "body": text(body)? });
    let tail = ["pulls", &iid.to_string(), "comments", comment, "replies"];
    call(api, "POST", &tail, &[], Some(&value)).map(|_| ())
}

fn resolve(api: &RepoApi, discussion: &str, resolved: bool) -> Result<()> {
    let (thread, _) = thread_of(discussion)?;
    let query = if resolved { RESOLVE } else { UNRESOLVE };
    let variables = json!({ "thread": thread });
    read::<ThreadState>(api, query, &variables, "/changed/thread").map(|_| ())
}

fn reviewed(api: &RepoApi, iid: u64, sha: &str) -> Result<PullAnswer> {
    let sha = text(sha)?;
    let tail = ["pulls", &iid.to_string()];
    let pull: PullAnswer = decode(call(api, "GET", &tail, &[], None)?)?;
    if pull.head.sha != sha {
        return Err(ApiError::new("changed"));
    }
    Ok(pull)
}

fn approve(api: &RepoApi, iid: u64, sha: &str) -> Result<()> {
    reviewed(api, iid, sha)?;
    let value = json!({ "commit_id": sha, "event": "APPROVE" });
    let tail = ["pulls", &iid.to_string(), "reviews"];
    call(api, "POST", &tail, &[], Some(&value)).map(|_| ())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Merged {
    source_kept: bool,
}

fn others_need(api: &RepoApi, pull: &PullAnswer) -> Result<bool> {
    let branch = pull.head.name.as_str();
    let query = [
        ("state", "open".to_owned()),
        ("base", branch.to_owned()),
        ("per_page", "1".to_owned()),
    ];
    let onto: Vec<Value> = decode(call(api, "GET", &["pulls"], &query, None)?)?;
    let from = pushed_branch(api, branch)?.requests;
    Ok(!onto.is_empty() || from.iter().any(|other| other.web_url != pull.html_url))
}

fn delete_source(api: &RepoApi, pull: &PullAnswer, sha: &str) -> bool {
    let branch = pull.head.name.as_str();
    let default = pull
        .base
        .repo
        .as_ref()
        .and_then(|repo| repo.default_branch.as_deref());
    let needed = default.is_none_or(|default| default == branch) || pull.base.name == branch;
    if needed || !pull.stays_inside() {
        return false;
    }
    let send = |method: &str, kind: &str| {
        let tail: Vec<_> = ["git", kind, "heads"]
            .into_iter()
            .chain(branch.split('/'))
            .collect();
        call(api, method, &tail, &[], None)
    };
    let gone = |error: ApiError| error.code == "not_found";
    match send("GET", "ref").and_then(decode::<RefAnswer>) {
        Ok(found) if found.object.sha != sha => false,
        Ok(_) if others_need(api, pull).unwrap_or(true) => false,
        Ok(_) => send("DELETE", "refs").is_ok() || send("GET", "ref").is_err_and(gone),
        Err(error) => gone(error),
    }
}

fn merge(api: &RepoApi, iid: u64, sha: &str, remove_source: bool, method: &str) -> Result<Merged> {
    if !matches!(method, "merge" | "squash" | "rebase") {
        return Err(ApiError::new("invalid_request"));
    }
    let pull = reviewed(api, iid, sha)?;
    let value = json!({ "sha": sha, "merge_method": method });
    let tail = ["pulls", &iid.to_string(), "merge"];
    call(api, "PUT", &tail, &[], Some(&value))?;
    Ok(Merged {
        source_kept: remove_source && !delete_source(api, &pull, sha),
    })
}

pub(super) async fn run<T: Send + 'static>(
    app: tauri::AppHandle,
    target: Target,
    work: impl FnOnce(&RepoApi) -> Result<T> + Send + 'static,
) -> Result<T> {
    tauri::async_runtime::spawn_blocking(move || {
        use tauri::Manager;
        let state = app.state::<GitHub>();
        work(&RepoApi::new(&state, &target)?)
    })
    .await
    .map_err(|_| ApiError::new("internal"))?
}

#[tauri::command]
pub async fn github_pull_request_inbox(
    app: tauri::AppHandle,
    target: Target,
) -> Result<Vec<InboxItem>> {
    run(app, target, inbox).await
}

#[tauri::command]
pub async fn github_pull_request_detail(
    app: tauri::AppHandle,
    target: Target,
    iid: u64,
) -> Result<Detail> {
    run(app, target, move |api| detail(api, iid)).await
}

#[tauri::command]
pub async fn github_pull_request_comment(
    app: tauri::AppHandle,
    target: Target,
    iid: u64,
    body: String,
    position: Option<NewPosition>,
) -> Result<()> {
    run(app, target, move |api| comment(api, iid, &body, position)).await
}

#[tauri::command]
pub async fn github_pull_request_reply(
    app: tauri::AppHandle,
    target: Target,
    iid: u64,
    discussion: String,
    body: String,
) -> Result<()> {
    run(app, target, move |api| reply(api, iid, &discussion, &body)).await
}

#[tauri::command]
pub async fn github_pull_request_resolve(
    app: tauri::AppHandle,
    target: Target,
    discussion: String,
    resolved: bool,
) -> Result<()> {
    run(app, target, move |api| resolve(api, &discussion, resolved)).await
}

#[tauri::command]
pub async fn github_pull_request_approve(
    app: tauri::AppHandle,
    target: Target,
    iid: u64,
    sha: String,
) -> Result<()> {
    run(app, target, move |api| approve(api, iid, &sha)).await
}

#[tauri::command]
pub async fn github_pull_request_merge(
    app: tauri::AppHandle,
    target: Target,
    iid: u64,
    sha: String,
    remove_source: bool,
    method: String,
) -> Result<Merged> {
    run(app, target, move |api| {
        merge(api, iid, &sha, remove_source, &method)
    })
    .await
}

#[cfg(all(test, unix))]
mod tests {
    use super::super::tests::{api, calls, mock_routes};
    use super::*;

    type Route = (&'static str, u16, &'static str, String);

    fn list(nodes: Value, next: Option<&str>) -> Value {
        json!({"nodes": nodes, "pageInfo": {"hasNextPage": next.is_some(), "endCursor": next}})
    }
    fn pull(number: u64) -> Value {
        json!({
            "number": number,
            "title": "Add login",
            "url": format!("https://github.com/acme/app/pull/{number}"),
            "state": "OPEN",
            "isDraft": false,
            "createdAt": "2026-12-20T08:00:00Z",
            "updatedAt": "2026-12-21T08:00:00Z",
            "headRefName": "feature/login",
            "baseRefName": "main",
            "headRefOid": "h1",
            "isCrossRepository": false,
            "mergeable": "MERGEABLE",
            "author": {"login": "alice", "name": "Alice"},
            "last": {"nodes": [{"commit": {"oid": "h1", "committedDate": "2026-12-21T07:00:00Z", "statusCheckRollup": {"state": "SUCCESS"}}}]},
        })
    }
    fn waiting(number: u64, threads: Value) -> Value {
        let mut value = pull(number);
        value["reviewThreads"] = threads;
        value
    }
    fn states(resolved: &[bool]) -> Value {
        resolved
            .iter()
            .map(|resolved| json!({"isResolved": resolved}))
            .collect()
    }
    fn repository(part: &str, value: Value) -> Value {
        let mut repository = json!({
            "databaseId": 42,
            "viewerPermission": "WRITE",
            "deleteBranchOnMerge": true,
            "mergeCommitAllowed": true,
            "squashMergeAllowed": true,
            "rebaseMergeAllowed": false,
            "viewerDefaultMergeMethod": "SQUASH",
        });
        repository[part] = value;
        json!({"data": {"repository": repository}})
    }
    fn page(part: &str, nodes: Value, next: Option<&str>) -> String {
        repository("pullRequest", json!({ part: list(nodes, next) })).to_string()
    }
    fn forbidden(path: Value) -> Value {
        json!([{"type": "FORBIDDEN", "message": "Resource not accessible by personal access token", "path": path}])
    }
    fn comment_node(id: &str, body: &str, time: &str) -> Value {
        json!({"fullDatabaseId": id, "body": body, "createdAt": time, "author": {"login": "bob", "name": "Bob"}, "state": "SUBMITTED", "originalCommit": {"oid": "h0"}})
    }
    fn review_node(id: &str, body: &str, state: &str, time: &str) -> Value {
        json!({"fullDatabaseId": id, "body": body, "state": state, "createdAt": "2026-12-01T00:00:00Z", "submittedAt": time, "author": {"login": "bob", "name": "Bob"}})
    }
    fn thread_node(id: &str, comments: Value) -> Value {
        json!({
            "id": id,
            "isResolved": false,
            "isOutdated": false,
            "viewerCanReply": true,
            "path": "src/a.ts",
            "line": 4,
            "originalLine": 3,
            "diffSide": "RIGHT",
            "subjectType": "LINE",
            "comments": comments,
        })
    }
    fn detailed() -> Value {
        let mut value = pull(7);
        let more = json!({
            "body": "Adds **login**",
            "baseRefOid": "t1",
            "mergeStateStatus": "CLEAN",
            "reviewDecision": null,
            "changedFiles": 3,
            "viewerDidAuthor": false,
            "latestOpinionatedReviews": {"nodes": []},
            "commits": list(json!([]), None),
            "comments": list(json!([]), None),
            "reviews": list(json!([]), None),
            "reviewThreads": list(json!([]), None),
        });
        value
            .as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        value
    }
    fn read_detail(pull: Value, errors: Value, mut routes: Vec<Route>) -> Result<Detail> {
        let mut answer = repository("pullRequest", pull);
        answer["errors"] = errors;
        routes.push(("mergeStateStatus", 200, "", answer.to_string()));
        routes.push((
            "compare/t1...h1?per_page=1&page=2 ",
            200,
            "",
            json!({"merge_base_commit": {"sha": "b1"}, "commits": []}).to_string(),
        ));
        let (_fixture, state) = mock_routes(routes);
        detail(&api(&state), 7)
    }

    #[test]
    fn inbox_reads_every_page_and_translates_what_github_says() {
        let mut fork = waiting(8, list(states(&[]), None));
        fork["isCrossRepository"] = json!(true);
        fork["isDraft"] = json!(true);
        fork["mergeable"] = json!("CONFLICTING");
        fork["author"] = json!({"login": "helper-bot"});
        fork["last"]["nodes"][0]["commit"]["statusCheckRollup"] = Value::Null;
        let mut ghost = waiting(9, list(states(&[]), None));
        ghost["author"] = Value::Null;
        ghost["mergeable"] = json!("UNKNOWN");
        ghost["last"]["nodes"][0]["commit"]["oid"] = json!("older");
        let first = waiting(7, list(states(&[false, true, false]), None));
        let (fixture, state) = mock_routes(vec![
            (
                r#""after":"page-1""#,
                200,
                "",
                repository("pullRequests", list(json!([fork, ghost]), None)).to_string(),
            ),
            (
                "pullRequests(",
                200,
                "",
                repository("pullRequests", list(json!([first]), Some("page-1"))).to_string(),
            ),
        ]);
        let items = inbox(&api(&state)).unwrap();
        assert_eq!(calls(&fixture).len(), 2);
        let sent = serde_json::to_value(&items).unwrap();
        assert_eq!(
            sent[0],
            json!({
                "iid": 7,
                "title": "Add login",
                "source_branch": "feature/login",
                "target_branch": "main",
                "source_project_id": 42,
                "target_project_id": 42,
                "author": {"name": "Alice", "username": "alice"},
                "web_url": "https://github.com/acme/app/pull/7",
                "draft": false,
                "updated_at": "2026-12-21T08:00:00Z",
                "created_at": "2026-12-20T08:00:00Z",
                "description": null,
                "state": "opened",
                "sha": "h1",
                "has_conflicts": false,
                "merge_status": "can_be_merged",
                "user_notes_count": 0,
                "changes_count": null,
                "diff_refs": null,
                "detailed_merge_status": null,
                "squash": false,
                "force_remove_source_branch": true,
                "user": {"can_merge": true},
                "unresolved": 2,
                "pipeline": {
                    "id": 0,
                    "iid": null,
                    "name": null,
                    "status": "success",
                    "ref": "feature/login",
                    "sha": "h1",
                    "source": null,
                    "created_at": "2026-12-21T07:00:00Z",
                    "web_url": "https://github.com/acme/app/pull/7/checks",
                    "duration": null,
                    "user": null,
                    "title": null,
                },
            })
        );
        let fork = &items[1].request;
        assert_ne!(fork.source_project_id, fork.target_project_id);
        assert!(fork.draft && fork.has_conflicts && items[1].pipeline.is_none());
        assert_eq!(fork.author.as_ref().unwrap().name, "helper-bot");
        assert_eq!(fork.merge_status.as_deref(), Some("cannot_be_merged"));
        assert_eq!(fork.force_remove_source_branch, Some(false));
        let ghost = &items[2];
        assert!(ghost.request.author.is_none() && ghost.pipeline.is_none());
        assert_eq!(ghost.request.merge_status.as_deref(), Some("checking"));
    }

    #[test]
    fn inbox_counts_open_threads_beyond_the_first_hundred() {
        let request = waiting(7, list(states(&[false, true]), Some("threads-1")));
        let answer = repository("pullRequests", list(json!([request]), None)).to_string();
        let more = page("reviewThreads", states(&[false, false]), None);
        let unresolved = |routes: Vec<Route>| {
            let (_fixture, state) = mock_routes(routes);
            inbox(&api(&state)).unwrap()[0].unresolved
        };
        let list = ("pullRequests(", 200, "", answer);
        let next = r#""after":"threads-1""#;
        assert_eq!(
            unresolved(vec![(next, 200, "", more), list.clone()]),
            Some(3)
        );
        assert_eq!(unresolved(vec![(next, 502, "", "{}".into()), list]), None);
    }

    #[test]
    fn inbox_keeps_every_request_when_its_checks_cannot_be_read() {
        let mut request = waiting(7, list(states(&[]), None));
        request["last"]["nodes"][0]["commit"]["statusCheckRollup"] = Value::Null;
        let mut answer = repository("pullRequests", list(json!([request]), None));
        answer["errors"] = forbidden(json!([
            "repository",
            "pullRequests",
            "nodes",
            0,
            "last",
            "nodes",
            0,
            "commit",
            "statusCheckRollup"
        ]));
        let (_fixture, state) = mock_routes(vec![("graphql ", 200, "", answer.to_string())]);
        let items = inbox(&api(&state)).unwrap();
        assert_eq!((items.len(), items[0].request.iid), (1, 7));
        assert!(items[0].pipeline.is_none());
    }

    #[test]
    fn a_repository_that_cannot_be_read_is_an_error_and_not_an_empty_inbox() {
        for (kind, code, reason) in [
            ("NOT_FOUND", "not_found", None),
            ("FORBIDDEN", "not_allowed", Some("Grant access")),
            ("INSUFFICIENT_SCOPES", "not_allowed", Some("Grant access")),
        ] {
            let error = json!({"type": kind, "message": "Grant access", "path": ["repository"]});
            for data in [json!({"repository": null}), Value::Null] {
                let answer = json!({"data": data, "errors": [error]}).to_string();
                let (_fixture, state) = mock_routes(vec![("graphql ", 200, "", answer)]);
                let failed = inbox(&api(&state)).unwrap_err();
                assert_eq!(
                    (failed.code.as_str(), failed.reason.as_deref()),
                    (code, reason)
                );
            }
        }
        let (_fixture, state) = mock_routes(vec![("graphql ", 502, "", "{}".into())]);
        assert_eq!(inbox(&api(&state)).unwrap_err().code, "server");
    }

    #[test]
    fn detail_collects_everything_a_review_needs() {
        let mut value = detailed();
        value["last"]["nodes"][0]["commit"]["statusCheckRollup"] = json!({"state": "FAILURE"});
        value["mergeStateStatus"] = json!("UNSTABLE");
        value["latestOpinionatedReviews"] = json!({"nodes": [
            {"state": "APPROVED", "viewerDidAuthor": true, "author": {"login": "me", "name": ""}, "commit": {"oid": "h1"}},
            {"state": "CHANGES_REQUESTED", "viewerDidAuthor": false, "author": null, "commit": null},
            {"state": "DISMISSED", "viewerDidAuthor": false, "author": {"login": "eve"}, "commit": {"oid": "h1"}},
        ]});
        value["commits"] = list(
            json!([
                {"commit": {"oid": "c1", "messageHeadline": "feat: add login", "committedDate": "2026-12-20T08:00:00Z", "author": {"name": "Alice", "user": {"login": "alice"}}}},
                {"commit": {"oid": "h1", "messageHeadline": "fix: typo", "committedDate": "2026-12-21T07:00:00Z", "author": {"name": "", "user": {"login": "alice"}}}},
            ]),
            None,
        );
        value["comments"] = list(
            json!([comment_node("11", "Nice", "2026-12-21T10:00:00Z")]),
            None,
        );
        value["reviews"] = list(
            json!([review_node(
                "21",
                "One question",
                "COMMENTED",
                "2026-12-21T08:30:00Z"
            )]),
            None,
        );
        let comments = json!([
            comment_node("9007199254740993", "Why?", "2026-12-21T09:00:00Z"),
            comment_node("32", "Because", "2026-12-21T11:00:00Z"),
        ]);
        value["reviewThreads"] = list(json!([thread_node("PRRT_1", list(comments, None))]), None);
        let found = read_detail(value, json!([]), vec![]).unwrap();
        let note = |id: u64, body: &str, time: &str, thread: bool, position: Value| json!({"id": id, "body": body, "author": {"name": "Bob", "username": "bob"}, "created_at": time, "system": false, "resolvable": thread, "resolved": false, "position": position});
        let position = json!({"position_type": "text", "head_sha": "h1", "old_path": "src/a.ts", "new_path": "src/a.ts", "old_line": null, "new_line": 4});
        assert_eq!(
            serde_json::to_value(&found).unwrap(),
            json!({
                "request": {
                    "iid": 7,
                    "title": "Add login",
                    "source_branch": "feature/login",
                    "target_branch": "main",
                    "source_project_id": 42,
                    "target_project_id": 42,
                    "author": {"name": "Alice", "username": "alice"},
                    "web_url": "https://github.com/acme/app/pull/7",
                    "draft": false,
                    "updated_at": "2026-12-21T08:00:00Z",
                    "created_at": "2026-12-20T08:00:00Z",
                    "description": "Adds **login**",
                    "state": "opened",
                    "sha": "h1",
                    "has_conflicts": false,
                    "merge_status": "can_be_merged",
                    "user_notes_count": 0,
                    "changes_count": "3",
                    "diff_refs": {"base_sha": "b1", "head_sha": "h1", "start_sha": "t1"},
                    "detailed_merge_status": "mergeable",
                    "squash": false,
                    "force_remove_source_branch": true,
                    "user": {"can_merge": true},
                },
                "commits": [
                    {"id": "c1", "title": "feat: add login", "author_name": "Alice", "created_at": "2026-12-20T08:00:00Z"},
                    {"id": "h1", "title": "fix: typo", "author_name": "alice", "created_at": "2026-12-21T07:00:00Z"},
                ],
                "discussions": [
                    {"id": "review-21", "notes": [note(21, "One question", "2026-12-21T08:30:00Z", false, Value::Null)], "replyable": false},
                    {"id": "PRRT_1:9007199254740993", "notes": [
                        note(9007199254740993, "Why?", "2026-12-21T09:00:00Z", true, position),
                        note(32, "Because", "2026-12-21T11:00:00Z", true, Value::Null),
                    ], "replyable": true},
                    {"id": "comment-11", "notes": [note(11, "Nice", "2026-12-21T10:00:00Z", false, Value::Null)], "replyable": false},
                ],
                "pipelines": [{
                    "id": 0,
                    "iid": null,
                    "name": null,
                    "status": "failed",
                    "ref": "feature/login",
                    "sha": "h1",
                    "source": null,
                    "created_at": "2026-12-21T07:00:00Z",
                    "web_url": "https://github.com/acme/app/pull/7/checks",
                    "duration": null,
                    "user": null,
                    "title": null,
                }],
                "approvals": {
                    "approved_by": [{"user": {"name": "me", "username": "me"}}],
                    "changes_requested_by": [{"user": {"name": "ghost", "username": "ghost"}}],
                    "approvals_left": null,
                    "user_can_approve": true,
                    "user_has_approved": true,
                },
                "merge": {"methods": ["merge", "squash"], "preferred": "squash"},
            })
        );
    }

    #[test]
    fn detail_follows_every_page_of_every_list() {
        let commit = |oid: &str| json!([{"commit": {"oid": oid, "messageHeadline": oid, "committedDate": "2026-12-20T08:00:00Z", "author": null}}]);
        let comment = |id: &str| json!([comment_node(id, id, "2026-12-21T08:00:00Z")]);
        let mut value = detailed();
        value["commits"] = list(commit("c1"), Some("commits-1"));
        value["comments"] = list(comment("11"), Some("comments-1"));
        value["reviews"] = list(
            json!([review_node("21", "a", "COMMENTED", "2026-12-21T08:00:00Z")]),
            Some("reviews-1"),
        );
        value["reviewThreads"] = list(
            json!([thread_node(
                "PRRT_1",
                list(comment("31"), Some("replies-1"))
            )]),
            Some("threads-1"),
        );
        let replies = |id: &str, next: Option<&str>| {
            json!({"data": {"node": {"comments": list(comment(id), next)}}}).to_string()
        };
        let found = read_detail(
            value,
            json!([]),
            vec![
                (
                    r#""after":"commits-1""#,
                    200,
                    "",
                    page("commits", commit("c2"), None),
                ),
                (
                    r#""after":"comments-1""#,
                    200,
                    "",
                    page("comments", comment("12"), None),
                ),
                (
                    r#""after":"reviews-1""#,
                    200,
                    "",
                    page(
                        "reviews",
                        json!([review_node("22", "b", "APPROVED", "2026-12-21T08:00:00Z")]),
                        None,
                    ),
                ),
                (
                    r#""after":"threads-1""#,
                    200,
                    "",
                    page(
                        "reviewThreads",
                        json!([thread_node("PRRT_2", list(comment("41"), None))]),
                        None,
                    ),
                ),
                (
                    r#""after":"replies-1","id":"PRRT_1""#,
                    200,
                    "",
                    replies("32", Some("replies-2")),
                ),
                (
                    r#""after":"replies-2","id":"PRRT_1""#,
                    200,
                    "",
                    replies("33", None),
                ),
            ],
        )
        .unwrap();
        let ids: Vec<_> = found
            .commits
            .iter()
            .map(|commit| commit.id.as_str())
            .collect();
        assert_eq!(ids, ["c1", "c2"]);
        let mut talk: Vec<_> = found
            .discussions
            .iter()
            .map(|item| {
                (
                    item.id.as_str(),
                    item.notes.iter().map(|note| note.id).collect::<Vec<_>>(),
                )
            })
            .collect();
        talk.sort();
        assert_eq!(
            talk,
            [
                ("PRRT_1:31", vec![31, 32, 33]),
                ("PRRT_2:41", vec![41]),
                ("comment-11", vec![11]),
                ("comment-12", vec![12]),
                ("review-21", vec![21]),
                ("review-22", vec![22]),
            ]
        );
    }

    #[test]
    fn a_list_that_github_cut_short_is_an_error_and_not_a_shorter_list() {
        let limits = json!([{"message": "Resource limits for this query exceeded."}]);
        for part in ["commits", "comments", "reviews", "reviewThreads"] {
            for nodes in [json!([null]), Value::Null] {
                let mut value = detailed();
                value[part] = list(nodes, None);
                let failed = read_detail(value, limits.clone(), vec![]);
                assert_eq!(failed.unwrap_err().code, "server", "{part}");
            }
        }
        let mut value = detailed();
        value["reviews"] = Value::Null;
        let hidden = forbidden(json!(["repository", "pullRequest", "reviews"]));
        for (errors, code) in [(limits.clone(), "server"), (hidden, "not_allowed")] {
            let failed = read_detail(value.clone(), errors, vec![]);
            assert_eq!(failed.unwrap_err().code, code);
        }
        assert!(read_detail(value, json!([]), vec![]).is_ok());
        let mut value = detailed();
        value["latestOpinionatedReviews"] = json!({"nodes": [null]});
        let found = read_detail(value, limits.clone(), vec![]).unwrap();
        assert!(found.approvals.is_none());
        let mut answer = repository(
            "pullRequests",
            list(json!([waiting(7, list(json!([null]), None))]), None),
        );
        answer["errors"] = limits.clone();
        let (_fixture, state) = mock_routes(vec![("graphql ", 200, "", answer.to_string())]);
        assert_eq!(inbox(&api(&state)).unwrap()[0].unresolved, None);
        answer["data"]["repository"]["pullRequests"] = list(json!([null]), None);
        let (_fixture, state) = mock_routes(vec![("graphql ", 200, "", answer.to_string())]);
        assert_eq!(inbox(&api(&state)).unwrap_err().code, "server");
    }

    #[test]
    fn a_page_that_is_missing_or_repeats_itself_is_an_error_and_not_a_shorter_list() {
        let mut value = detailed();
        value["comments"] = list(json!([]), Some("comments-1"));
        let next = r#""after":"comments-1""#;
        let failed = read_detail(value.clone(), json!([]), vec![(next, 502, "", "{}".into())]);
        assert_eq!(failed.unwrap_err().code, "server");
        let again = page("comments", json!([]), Some("comments-1"));
        let failed = read_detail(value, json!([]), vec![(next, 200, "", again)]);
        assert_eq!(failed.unwrap_err().code, "invalid_response");
    }

    #[test]
    fn checks_that_cannot_be_read_are_not_the_same_as_no_checks() {
        let mut value = detailed();
        value["last"]["nodes"][0]["commit"]["statusCheckRollup"] = Value::Null;
        value["comments"] = list(
            json!([comment_node("11", "Nice", "2026-12-21T10:00:00Z")]),
            None,
        );
        let none = read_detail(value.clone(), json!([]), vec![]).unwrap();
        assert!(none.pipelines.unwrap().is_empty());
        let path = json!([
            "repository",
            "pullRequest",
            "last",
            "nodes",
            0,
            "commit",
            "statusCheckRollup"
        ]);
        let hidden = read_detail(value.clone(), forbidden(path), vec![]).unwrap();
        assert!(hidden.pipelines.is_none());
        let limits = json!([{"message": "Resource limits for this query exceeded."}]);
        let cut = read_detail(value.clone(), limits.clone(), vec![]).unwrap();
        assert!(cut.pipelines.is_none());
        let known = read_detail(detailed(), limits, vec![]).unwrap();
        assert_eq!(known.pipelines.unwrap()[0].status, "success");
        assert_eq!((hidden.request.iid, hidden.discussions.len()), (7, 1));
        value["last"]["nodes"][0]["commit"]["oid"] = json!("older");
        assert!(
            read_detail(value, json!([]), vec![])
                .unwrap()
                .pipelines
                .is_none()
        );
    }

    #[test]
    fn a_request_that_does_not_exist_is_an_error_but_a_missing_merge_base_is_not() {
        let error = json!([{"type": "NOT_FOUND", "message": "Could not resolve to a PullRequest", "path": ["repository", "pullRequest"]}]);
        assert_eq!(
            read_detail(Value::Null, error, vec![]).unwrap_err().code,
            "not_found"
        );
        let missing = vec![("compare/", 404, "", "{}".to_owned())];
        let found = read_detail(detailed(), json!([]), missing).unwrap();
        assert!(found.request.diff_refs.is_none());
        assert_eq!(found.request.changes_count.as_deref(), Some("3"));
    }

    fn parsed<T: DeserializeOwned>(value: Value) -> T {
        serde_json::from_value(value).unwrap()
    }
    fn rights(change: Value) -> RepositoryNode {
        let mut value = repository("name", Value::Null)["data"]["repository"].take();
        value
            .as_object_mut()
            .unwrap()
            .extend(change.as_object().unwrap().clone());
        parsed(value)
    }

    #[test]
    fn the_merge_state_is_explained_in_the_words_the_app_knows() {
        let status = |change: Value| {
            let mut value = detailed();
            let change = change.as_object().unwrap().clone();
            if let Some(checks) = change.get("checks") {
                value["last"]["nodes"][0]["commit"]["statusCheckRollup"] = json!({"state": checks});
            }
            value.as_object_mut().unwrap().extend(change);
            let request = parsed::<ReviewedPull>(value)
                .into_parts(&rights(json!({})))
                .0;
            (
                request.detailed_merge_status.unwrap(),
                request.merge_status.unwrap(),
                request.has_conflicts,
            )
        };
        let open = |state: &str| status(json!({"mergeStateStatus": state})).0;
        for (state, word) in [
            ("CLEAN", "mergeable"),
            ("HAS_HOOKS", "mergeable"),
            ("UNSTABLE", "mergeable"),
            ("BEHIND", "need_rebase"),
            ("UNKNOWN", "checking"),
            ("DRAFT", "draft_status"),
            ("BLOCKED", "blocked"),
        ] {
            assert_eq!(open(state), word);
        }
        assert_eq!(status(json!({"isDraft": true})).0, "draft_status");
        let conflict = ("conflict".into(), "cannot_be_merged".into(), true);
        assert_eq!(status(json!({"mergeStateStatus": "DIRTY"})), conflict);
        assert_eq!(
            status(
                json!({"mergeable": "CONFLICTING", "mergeStateStatus": "BLOCKED", "isDraft": true})
            ),
            conflict
        );
        assert_eq!(
            status(json!({"mergeable": "UNKNOWN", "mergeStateStatus": "BLOCKED"})),
            ("checking".into(), "checking".into(), false)
        );
        for (decision, checks, expected) in [
            (json!("CHANGES_REQUESTED"), "SUCCESS", "requested_changes"),
            (json!("REVIEW_REQUIRED"), "FAILURE", "not_approved"),
            (json!("APPROVED"), "ERROR", "ci_must_pass"),
            (Value::Null, "FAILURE", "ci_must_pass"),
            (Value::Null, "PENDING", "ci_still_running"),
            (Value::Null, "EXPECTED", "ci_still_running"),
            (json!("APPROVED"), "SUCCESS", "blocked"),
        ] {
            let blocked = json!({"mergeStateStatus": "BLOCKED", "reviewDecision": decision, "checks": checks});
            assert_eq!(status(blocked).0, expected);
        }
    }

    #[test]
    fn a_request_that_is_no_longer_open_never_waits_for_a_merge_check() {
        for (state, word) in [("MERGED", "merged"), ("CLOSED", "closed")] {
            let mut value = detailed();
            value["state"] = json!(state);
            value["mergeable"] = json!("UNKNOWN");
            value["mergeStateStatus"] = json!("UNKNOWN");
            let request = parsed::<ReviewedPull>(value)
                .into_parts(&rights(json!({})))
                .0;
            assert_eq!(request.state.as_deref(), Some(word));
            assert_eq!(request.detailed_merge_status.as_deref(), Some("not_open"));
        }
    }

    #[test]
    fn only_people_who_can_write_may_merge_and_an_unknown_role_stays_unknown() {
        for (role, expected) in [
            (json!("ADMIN"), Some(true)),
            (json!("MAINTAIN"), Some(true)),
            (json!("WRITE"), Some(true)),
            (json!("TRIAGE"), Some(false)),
            (json!("READ"), Some(false)),
            (Value::Null, None),
        ] {
            let rights = rights(json!({"viewerPermission": role}));
            let request = parsed::<PullNode>(pull(7)).into_request(&rights);
            assert_eq!(request.user.map(|rights| rights.can_merge), expected);
        }
    }

    #[test]
    fn the_offered_merge_methods_are_those_the_repository_allows() {
        for (allowed, default, expected) in [
            (
                [true, true, true],
                "REBASE",
                Some((vec!["merge", "squash", "rebase"], "rebase")),
            ),
            (
                [false, true, true],
                "MERGE",
                Some((vec!["squash", "rebase"], "squash")),
            ),
            ([false, false, false], "MERGE", None),
        ] {
            let offered = merge_options(&rights(json!({
                "mergeCommitAllowed": allowed[0],
                "squashMergeAllowed": allowed[1],
                "rebaseMergeAllowed": allowed[2],
                "viewerDefaultMergeMethod": default,
            })));
            let offered = offered.as_ref().map(|merge| {
                let methods = merge.methods.iter().map(String::as_str).collect();
                (methods, merge.preferred.as_str())
            });
            assert_eq!(offered, expected);
        }
    }

    #[test]
    fn an_approval_counts_as_mine_only_for_the_version_shown() {
        let mine = |mine: bool, oid: Value, own: bool| {
            let review = json!({"state": "APPROVED", "viewerDidAuthor": mine, "author": {"login": "bob"}, "commit": oid});
            let found = approvals(parsed(json!({"nodes": [review]})), "h1", own).unwrap();
            assert_eq!(found.approved_by.len(), 1);
            (
                found.user_has_approved.unwrap(),
                found.user_can_approve.unwrap(),
            )
        };
        assert_eq!(mine(true, json!({"oid": "h1"}), false), (true, true));
        assert_eq!(mine(true, json!({"oid": "h0"}), false), (false, true));
        assert_eq!(mine(true, Value::Null, false), (false, true));
        assert_eq!(mine(false, json!({"oid": "h1"}), true), (false, false));
    }

    #[test]
    fn a_thread_points_at_the_line_and_version_it_was_written_for() {
        let state = GitHub::default();
        let place = |change: Value| {
            let comments = json!([comment_node("31", "Why?", "2026-12-21T09:00:00Z")]);
            let mut thread = thread_node("PRRT_1", list(comments, None));
            thread
                .as_object_mut()
                .unwrap()
                .extend(change.as_object().unwrap().clone());
            let thread = discussion(&api(&state), parsed(thread), "h1")
                .unwrap()
                .unwrap();
            assert_eq!(thread.id, "PRRT_1:31");
            let note = &thread.notes[0];
            let position = note.position.as_ref().unwrap();
            assert_eq!(position.old_path.as_deref(), position.new_path.as_deref());
            (
                position.position_type.clone().unwrap(),
                position.head_sha.clone().unwrap(),
                (position.old_line, position.new_line),
                (note.resolvable, note.resolved, thread.replyable.unwrap()),
            )
        };
        let open = (true, false, true);
        assert_eq!(
            place(json!({})),
            ("text".into(), "h1".into(), (None, Some(4)), open)
        );
        assert_eq!(
            place(json!({"diffSide": "LEFT", "isResolved": true, "viewerCanReply": false})),
            (
                "text".into(),
                "h1".into(),
                (Some(4), None),
                (true, true, false)
            )
        );
        for moved in [
            json!({"isOutdated": true, "line": null}),
            json!({"line": null}),
        ] {
            assert_eq!(
                place(moved),
                ("text".into(), "h0".into(), (None, Some(3)), open)
            );
        }
        let file = json!({"subjectType": "FILE", "line": null, "originalLine": null});
        assert_eq!(
            place(file.clone()),
            ("file".into(), "h1".into(), (None, None), open)
        );
        let mut old = file;
        old["isOutdated"] = json!(true);
        assert_eq!(place(old), ("file".into(), "h0".into(), (None, None), open));
    }

    #[test]
    fn unsent_reviews_and_reviews_without_words_are_left_out() {
        let mut value = detailed();
        value["reviews"] = list(
            json!([
                review_node("21", "Not sent yet", "PENDING", "2026-12-21T08:00:00Z"),
                review_node("22", " \n", "APPROVED", "2026-12-21T08:00:00Z"),
                review_node("23", "Looks good", "APPROVED", "2026-12-21T08:00:00Z"),
            ]),
            None,
        );
        let mut draft = comment_node("31", "Not sent yet", "2026-12-21T09:00:00Z");
        draft["state"] = json!("PENDING");
        let sent = comment_node("32", "Sent", "2026-12-21T09:00:00Z");
        value["reviewThreads"] = list(
            json!([
                thread_node("PRRT_1", list(json!([draft]), None)),
                thread_node("PRRT_2", list(json!([sent, draft]), None)),
            ]),
            None,
        );
        let found = read_detail(value, json!([]), vec![]).unwrap().discussions;
        let seen: Vec<_> = found
            .iter()
            .map(|item| (item.id.as_str(), item.notes.len()))
            .collect();
        assert_eq!(seen, [("review-23", 1), ("PRRT_2:32", 1)]);
    }

    fn answer(head: &str) -> Value {
        json!({
            "number": 7,
            "title": "Add login",
            "html_url": "https://github.com/acme/app/pull/7",
            "body": null,
            "state": "open",
            "draft": false,
            "merged_at": null,
            "created_at": "2026-12-20T08:00:00Z",
            "updated_at": "2026-12-21T08:00:00Z",
            "user": {"login": "alice"},
            "head": {"ref": "feature/login", "sha": head, "repo": {"id": 42, "default_branch": "main"}},
            "base": {"ref": "dev", "sha": "t1", "repo": {"id": 42, "default_branch": "main"}},
        })
    }
    fn position(old_line: Option<u32>, new_line: Option<u32>) -> NewPosition {
        NewPosition {
            base_sha: "b1".into(),
            start_sha: "t1".into(),
            head_sha: "h1".into(),
            old_path: "old.ts".into(),
            new_path: "new.ts".into(),
            old_line,
            new_line,
        }
    }

    #[test]
    fn a_comment_goes_to_the_conversation_or_to_one_line_of_the_reviewed_version() {
        let (fixture, state) = mock_routes(vec![("comments ", 201, "", "{}".into())]);
        let api = api(&state);
        comment(&api, 7, "Looks good", None).unwrap();
        comment(&api, 7, "Why?", Some(position(Some(3), Some(4)))).unwrap();
        comment(&api, 7, "Gone?", Some(position(Some(3), None))).unwrap();
        let line = |body: &str, line: u32, side: &str| json!({"body": body, "commit_id": "h1", "path": "new.ts", "line": line, "side": side});
        assert_eq!(
            calls(&fixture),
            [
                (
                    "POST repos/acme/app/issues/7/comments".to_owned(),
                    json!({"body": "Looks good"})
                ),
                (
                    "POST repos/acme/app/pulls/7/comments".to_owned(),
                    line("Why?", 4, "RIGHT")
                ),
                (
                    "POST repos/acme/app/pulls/7/comments".to_owned(),
                    line("Gone?", 3, "LEFT")
                ),
            ]
        );
    }

    #[test]
    fn a_reply_and_a_resolution_go_to_their_own_thread() {
        let changed = json!({"data": {"changed": {"thread": {"isResolved": true}}}}).to_string();
        let (fixture, state) = mock_routes(vec![
            ("pulls/7/comments/31/replies ", 201, "", "{}".into()),
            ("graphql ", 200, "", changed),
        ]);
        let api = api(&state);
        reply(&api, 7, "PRRT_1:31", "Done").unwrap();
        resolve(&api, "PRRT_1:31", true).unwrap();
        resolve(&api, "PRRT_1:31", false).unwrap();
        let sent = calls(&fixture);
        assert_eq!(
            sent[0],
            (
                "POST repos/acme/app/pulls/7/comments/31/replies".to_owned(),
                json!({"body": "Done"})
            )
        );
        for ((call, body), operation) in sent[1..]
            .iter()
            .zip([" resolveReviewThread(", " unresolveReviewThread("])
        {
            assert_eq!(call, "POST graphql");
            assert!(
                body["query"].as_str().unwrap().contains(operation),
                "{body}"
            );
            assert_eq!(body["variables"], json!({"thread": "PRRT_1"}));
        }
    }

    #[test]
    fn nothing_is_sent_without_words_a_line_a_thread_or_a_version() {
        let (fixture, state) = mock_routes(vec![]);
        let api = api(&state);
        let refused = |result: Result<()>| assert_eq!(result.unwrap_err().code, "invalid_request");
        refused(comment(&api, 7, " \n", None));
        refused(comment(&api, 7, "Why?", Some(position(None, None))));
        refused(reply(&api, 7, "PRRT_1:31", " "));
        for discussion in ["comment-11", "PRRT_1", "PRRT_1:", "PRRT_1:../31", ":31"] {
            refused(reply(&api, 7, discussion, "Done"));
            refused(resolve(&api, discussion, true));
        }
        refused(approve(&api, 7, ""));
        refused(merge(&api, 7, "", false, "merge").map(|_| ()));
        refused(merge(&api, 7, "h1", false, "octopus").map(|_| ()));
        assert!(calls(&fixture).is_empty());
    }

    #[test]
    fn a_resolution_that_github_refuses_is_an_error_although_the_status_is_200() {
        let answer = json!({"data": {"changed": null}, "errors": forbidden(json!(["changed"]))});
        let (_fixture, state) = mock_routes(vec![("graphql ", 200, "", answer.to_string())]);
        let error = resolve(&api(&state), "PRRT_1:31", true).unwrap_err();
        assert_eq!(error.code, "not_allowed");
        assert_eq!(
            error.reason.as_deref(),
            Some("Resource not accessible by personal access token")
        );
    }

    #[test]
    fn an_approval_names_the_reviewed_commit() {
        let (fixture, state) = mock_routes(vec![
            ("pulls/7/reviews ", 200, "", "{}".into()),
            ("pulls/7 ", 200, "", answer("h1").to_string()),
        ]);
        approve(&api(&state), 7, "h1").unwrap();
        assert_eq!(
            calls(&fixture),
            [
                ("GET repos/acme/app/pulls/7".to_owned(), Value::Null),
                (
                    "POST repos/acme/app/pulls/7/reviews".to_owned(),
                    json!({"commit_id": "h1", "event": "APPROVE"})
                ),
            ]
        );
        let reason = json!({"message": "Unprocessable Entity", "errors": ["Can not approve your own pull request"]});
        let (_fixture, state) = mock_routes(vec![
            ("pulls/7/reviews ", 422, "", reason.to_string()),
            ("pulls/7 ", 200, "", answer("h1").to_string()),
        ]);
        let error = approve(&api(&state), 7, "h1").unwrap_err();
        assert_eq!(error.code, "refused");
        assert!(error.reason.unwrap().contains("your own pull request"));
    }

    #[test]
    fn a_push_after_the_review_stops_the_approval_and_the_merge() {
        let (fixture, state) = mock_routes(vec![("pulls/7", 200, "", answer("h2").to_string())]);
        let api = api(&state);
        assert_eq!(approve(&api, 7, "h1").unwrap_err().code, "changed");
        assert_eq!(
            merge(&api, 7, "h1", true, "merge").unwrap_err().code,
            "changed"
        );
        let sent: Vec<_> = calls(&fixture).into_iter().map(|(call, _)| call).collect();
        assert_eq!(sent, ["GET repos/acme/app/pulls/7"; 2]);
    }

    fn merged(pull: Value, remove_source: bool, mut routes: Vec<Route>) -> (bool, Vec<String>) {
        routes.push((
            "pulls/7/merge ",
            200,
            "",
            json!({"merged": true}).to_string(),
        ));
        routes.push(("pulls/7 ", 200, "", pull.to_string()));
        routes.push(("pulls?state=open", 200, "", "[]".into()));
        let home = json!({"id": 42, "name": "app", "full_name": "acme/app", "html_url": "https://github.com/acme/app"});
        routes.push(("repos/acme/app ", 200, "", home.to_string()));
        let (fixture, state) = mock_routes(routes);
        let done = merge(&api(&state), 7, "h1", remove_source, "squash").unwrap();
        assert_eq!(json!(done), json!({"sourceKept": done.source_kept}));
        let mut sent = calls(&fixture);
        assert_eq!(sent[0].0, "GET repos/acme/app/pulls/7");
        assert_eq!(sent[1].0, "PUT repos/acme/app/pulls/7/merge");
        assert_eq!(sent[1].1, json!({"sha": "h1", "merge_method": "squash"}));
        (
            done.source_kept,
            sent.drain(2..).map(|(call, _)| call).collect(),
        )
    }
    fn at(sha: &str) -> String {
        json!({"object": {"sha": sha}}).to_string()
    }
    const REF: &str = "git/ref/heads/feature/login ";
    const REFS: &str = "git/refs/heads/feature/login ";
    const LOOK: &str = "GET repos/acme/app/git/ref/heads/feature/login";
    const DELETE: &str = "DELETE repos/acme/app/git/refs/heads/feature/login";
    const ONTO: &str = "GET repos/acme/app/pulls?state=open&base=feature%2Flogin&per_page=1";
    const HOME: &str = "GET repos/acme/app";
    const FROM: &str =
        "GET repos/acme/app/pulls?state=open&head=acme%3Afeature%2Flogin&per_page=100&page=1";

    #[test]
    fn the_source_branch_is_deleted_only_when_asked_and_still_at_the_merged_commit() {
        let (kept, sent) = merged(answer("h1"), false, vec![]);
        assert!(!kept && sent.is_empty());
        let routes = vec![(REF, 200, "", at("h1")), (REFS, 204, "", "".into())];
        let (kept, sent) = merged(answer("h1"), true, routes);
        assert!(!kept);
        assert_eq!(sent, [LOOK, ONTO, HOME, FROM, DELETE]);
        let (kept, sent) = merged(answer("h1"), true, vec![(REF, 200, "", at("h2"))]);
        assert!(kept);
        assert_eq!(sent, [LOOK]);
    }

    #[test]
    fn a_branch_that_other_open_requests_need_is_kept() {
        let numbered = |number: u64| {
            let mut other = answer("h1");
            other["number"] = json!(number);
            other["html_url"] = json!(format!("https://github.com/acme/app/pull/{number}"));
            other
        };
        let open = |others: &[u64]| {
            let others: Vec<_> = others.iter().map(|number| numbered(*number)).collect();
            json!(others).to_string()
        };
        let try_with = |pattern: &'static str, status: u16, body: String| {
            let routes = vec![
                (REF, 200, "", at("h1")),
                (REFS, 204, "", "".into()),
                (pattern, status, "", body),
            ];
            let (kept, sent) = merged(answer("h1"), true, routes);
            assert_eq!(kept, !sent.iter().any(|call| call == DELETE), "{sent:?}");
            kept
        };
        assert!(try_with("&base=", 200, open(&[8])));
        assert!(try_with("&head=", 200, open(&[7, 9])));
        assert!(!try_with("&head=", 200, open(&[7])));
        assert!(try_with("&base=", 502, "{}".into()));
        assert!(try_with("&head=", 502, "{}".into()));
    }

    #[test]
    fn a_branch_that_a_request_in_the_parent_repository_needs_is_kept() {
        let home = json!({"id": 42, "name": "app", "full_name": "acme/app", "html_url": "https://github.com/acme/app", "fork": true, "parent": {"full_name": "upstream/app"}});
        let mut other = answer("h1");
        other["html_url"] = json!("https://github.com/upstream/app/pull/7");
        other["base"]["repo"]["id"] = json!(1);
        for (found, needed) in [(json!([other]), true), (json!([]), false)] {
            let routes = vec![
                (REF, 200, "", at("h1")),
                (REFS, 204, "", "".into()),
                ("repos/acme/app ", 200, "", home.to_string()),
                (
                    "repos/upstream/app/pulls?state=open",
                    200,
                    "",
                    found.to_string(),
                ),
            ];
            let (kept, sent) = merged(answer("h1"), true, routes);
            assert_eq!(kept, needed);
            assert_eq!(sent.iter().any(|call| call == DELETE), !needed, "{sent:?}");
        }
    }

    #[test]
    fn a_branch_that_github_already_deleted_is_not_reported_as_kept() {
        let (kept, _) = merged(answer("h1"), true, vec![(REF, 404, "", "{}".into())]);
        assert!(!kept);
        let gone = vec![
            (REF, 200, "", at("h1")),
            (
                REFS,
                422,
                "",
                json!({"message": "Reference does not exist"}).to_string(),
            ),
            (REF, 404, "", "{}".into()),
        ];
        let (kept, sent) = merged(answer("h1"), true, gone);
        assert!(!kept);
        assert_eq!(sent, [LOOK, ONTO, HOME, FROM, DELETE, LOOK]);
    }

    #[test]
    fn a_merge_stays_a_success_when_the_branch_cannot_be_deleted() {
        for routes in [
            vec![(REF, 200, "", at("h1")), (REFS, 403, "", "{}".into())],
            vec![(REF, 502, "", "{}".into())],
            vec![(REF, 200, "", "not json".into())],
        ] {
            assert!(merged(answer("h1"), true, routes).0);
        }
    }

    #[test]
    fn a_branch_of_the_base_repository_is_never_deleted_for_a_fork_or_when_others_need_it() {
        let change = |edit: &dyn Fn(&mut Value)| {
            let mut value = answer("h1");
            edit(&mut value);
            value
        };
        let fork = |branch: &str, repo: Value| {
            change(&|value| {
                value["head"]["ref"] = json!(branch);
                value["head"]["repo"] = repo.clone();
            })
        };
        for pull in [
            fork("main", json!({"id": 99, "default_branch": "main"})),
            fork("feature/login", json!({"id": 99, "default_branch": "main"})),
            fork("feature/login", Value::Null),
            change(&|value| value["head"]["ref"] = json!("main")),
            change(&|value| value["head"]["ref"] = json!("dev")),
            change(&|value| value["base"]["repo"]["default_branch"] = Value::Null),
        ] {
            let (kept, sent) = merged(pull, true, vec![("git/ref", 200, "", at("h1"))]);
            assert!(kept);
            assert!(sent.is_empty(), "{sent:?}");
        }
    }

    #[test]
    fn a_refused_merge_says_why_and_does_not_touch_the_branch() {
        for (status, code, explained) in [
            (403, "not_allowed", true),
            (404, "not_found", false),
            (405, "not_mergeable", true),
            (409, "changed", false),
            (422, "refused", true),
        ] {
            let body = json!({"message": "Required status check is failing"}).to_string();
            let (fixture, state) = mock_routes(vec![
                ("pulls/7/merge ", status, "", body),
                ("pulls/7 ", 200, "", answer("h1").to_string()),
            ]);
            let error = merge(&api(&state), 7, "h1", true, "merge").unwrap_err();
            assert_eq!(
                (error.code.as_str(), error.reason.is_some()),
                (code, explained)
            );
            assert_eq!(calls(&fixture).len(), 2);
        }
    }

    #[test]
    fn a_rest_answer_becomes_the_same_kind_of_request() {
        let read =
            |value: Value| MergeRequest::from(serde_json::from_value::<PullAnswer>(value).unwrap());
        let open = read(answer("h1"));
        assert_eq!((open.iid, open.state.as_deref()), (7, Some("opened")));
        assert_eq!(open.source_project_id, open.target_project_id);
        assert_eq!(open.author.unwrap().name, "alice");
        assert_eq!(open.sha.as_deref(), Some("h1"));
        let mut gone = answer("h1");
        gone["head"]["repo"] = Value::Null;
        gone["user"] = Value::Null;
        gone["state"] = json!("closed");
        let closed = read(gone.clone());
        assert_ne!(closed.source_project_id, closed.target_project_id);
        assert!(closed.author.is_none());
        assert_eq!(closed.state.as_deref(), Some("closed"));
        gone["merged_at"] = json!("2026-12-22T08:00:00Z");
        assert_eq!(read(gone).state.as_deref(), Some("merged"));
    }
}
