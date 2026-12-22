use super::{ApiError, GitLab, MergeRequest, Page, Pipeline, ProjectApi, Result, Target, User, decode, page};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::thread;

#[derive(Debug, Serialize)]
pub struct InboxItem {
    #[serde(flatten)]
    request: MergeRequest,
    unresolved: Option<usize>,
    pipeline: Option<Pipeline>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Position {
    position_type: Option<String>,
    head_sha: Option<String>,
    old_path: Option<String>,
    new_path: Option<String>,
    old_line: Option<u32>,
    new_line: Option<u32>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Note {
    id: u64,
    body: String,
    author: Option<User>,
    created_at: String,
    #[serde(default)]
    system: bool,
    #[serde(default)]
    resolvable: bool,
    #[serde(default)]
    resolved: bool,
    position: Option<Position>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Discussion {
    id: String,
    notes: Vec<Note>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Commit {
    id: String,
    title: String,
    author_name: String,
    created_at: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Approver {
    user: User,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Approvals {
    #[serde(default)]
    approved_by: Vec<Approver>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Detail {
    request: MergeRequest,
    commits: Vec<Commit>,
    discussions: Vec<Discussion>,
    pipelines: Option<Vec<Pipeline>>,
    approvals: Option<Approvals>,
}

fn all_pages<T: DeserializeOwned>(api: &ProjectApi, tail: &[&str], query: &[(&str, &str)]) -> Result<Vec<T>> {
    let mut items = Vec::new();
    let mut current = 1;
    loop {
        let mut query: Vec<_> = query.iter().map(|(key, value)| (*key, (*value).to_owned())).collect();
        query.extend([("per_page", "100".to_owned()), ("page", current.to_string())]);
        let result: Page<T> = page(api.request("GET", tail, &query, None)?)?;
        items.extend(result.items);
        match result.next_page {
            Some(next) if next > current => current = next,
            _ => return Ok(items),
        }
    }
}

fn discussions(api: &ProjectApi, iid: u64) -> Result<Vec<Discussion>> {
    all_pages(api, &["merge_requests", &iid.to_string(), "discussions"], &[])
}

fn unresolved(discussions: &[Discussion]) -> usize {
    discussions
        .iter()
        .filter(|discussion| discussion.notes.iter().any(|note| note.resolvable && !note.resolved))
        .count()
}

fn inbox(api: &ProjectApi) -> Result<Vec<InboxItem>> {
    let query = [("state", "opened"), ("scope", "all"), ("with_merge_status_recheck", "true")];
    let requests: Vec<MergeRequest> = all_pages(api, &["merge_requests"], &query)?;
    if requests.is_empty() {
        return Ok(Vec::new());
    }
    let pipelines: Vec<Pipeline> = api
        .request("GET", &["pipelines"], &[("per_page", "100".into())], None)
        .and_then(decode)
        .unwrap_or_default();
    Ok(requests
        .into_iter()
        .map(|request| InboxItem {
            unresolved: match request.user_notes_count {
                0 => Some(0),
                _ => discussions(api, request.iid).ok().map(|found| unresolved(&found)),
            },
            pipeline: pipelines
                .iter()
                .find(|pipeline| request.sha.as_deref() == Some(&pipeline.sha))
                .cloned(),
            request,
        })
        .collect())
}

fn detail(api: &ProjectApi, iid: u64) -> Result<Detail> {
    let id = iid.to_string();
    let read = |tail: &[&str]| api.request("GET", &[&["merge_requests", id.as_str()], tail].concat(), &[], None);
    thread::scope(|scope| {
        let talk = scope.spawn(|| {
            (
                discussions(api, iid),
                read(&["pipelines"]).and_then(decode).ok(),
                read(&["approvals"]).and_then(decode).ok(),
            )
        });
        let request = read(&[]).and_then(decode);
        let commits = all_pages(api, &["merge_requests", &id, "commits"], &[]);
        let (discussions, pipelines, approvals) = talk.join().map_err(|_| ApiError::new("internal"))?;
        Ok(Detail {
            request: request?,
            commits: commits?,
            discussions: discussions?,
            pipelines,
            approvals,
        })
    })
}

#[tauri::command]
pub async fn gitlab_merge_request_inbox(app: tauri::AppHandle, target: Target) -> Result<Vec<InboxItem>> {
    tauri::async_runtime::spawn_blocking(move || {
        use tauri::Manager;
        let state = app.state::<GitLab>();
        inbox(&ProjectApi::new(&state, &target)?)
    })
    .await
    .map_err(|_| ApiError::new("internal"))?
}

#[tauri::command]
pub async fn gitlab_merge_request_detail(app: tauri::AppHandle, target: Target, iid: u64) -> Result<Detail> {
    tauri::async_runtime::spawn_blocking(move || {
        use tauri::Manager;
        let state = app.state::<GitLab>();
        detail(&ProjectApi::new(&state, &target)?, iid)
    })
    .await
    .map_err(|_| ApiError::new("internal"))?
}

#[cfg(all(test, unix))]
mod tests {
    use super::super::tests::{api, mock_routes, pipeline};
    use super::*;
    use serde_json::{Value, json};

    fn request(iid: u64, notes: u64) -> Value {
        json!({"iid":iid,"title":"Add login","description":"Adds **login**","state":"opened","source_branch":"feature/login","target_branch":"staging","source_project_id":1,"target_project_id":1,"author":{"name":"Alice","username":"alice"},"web_url":"https://gitlab.example/team/sub/project/-/merge_requests/7","draft":false,"created_at":"2026-12-20T08:00:00Z","updated_at":"2026-12-21T08:00:00Z","sha":"abcd1234","has_conflicts":true,"merge_status":"cannot_be_merged","user_notes_count":notes,"diff_refs":{"base_sha":"b","head_sha":"abcd1234","start_sha":"s"}})
    }
    fn discussions() -> Value {
        let note = |id: u64, resolvable: bool, resolved: bool| json!({"id":id,"body":"Why?","author":{"name":"Bob","username":"bob"},"created_at":"2026-12-21T08:00:00Z","system":false,"resolvable":resolvable,"resolved":resolved,"position":{"position_type":"text","base_sha":"b","start_sha":"s","head_sha":"abcd1234","old_path":"src/a.ts","new_path":"src/a.ts","old_line":null,"new_line":4}});
        json!([
            {"id":"open","notes":[note(1, true, false), note(2, true, false)]},
            {"id":"closed","notes":[note(3, true, true)]},
            {"id":"plain","notes":[{"id":4,"body":"Thanks","created_at":"2026-12-21T08:00:00Z","system":false,"resolvable":false}]}
        ])
    }

    #[test]
    fn inbox_reads_every_page_and_adds_open_discussions_and_the_pipeline_of_the_last_commit() {
        let (_fixture, state) = mock_routes(vec![
            ("merge_requests/8/discussions", 200, "", discussions().to_string()),
            ("merge_requests?state=opened&scope=all&with_merge_status_recheck=true&per_page=100&page=1 ", 200, "X-Next-Page: 2\r\n", json!([request(8, 3)]).to_string()),
            ("merge_requests?state=opened&scope=all&with_merge_status_recheck=true&per_page=100&page=2 ", 200, "X-Next-Page: \r\n", json!([request(7, 0)]).to_string()),
            ("project/pipelines?", 200, "", json!([pipeline()]).to_string()),
        ]);
        let items = inbox(&api(&state)).unwrap();
        assert_eq!(items.iter().map(|item| item.request.iid).collect::<Vec<_>>(), [8, 7]);
        assert_eq!(items.iter().map(|item| item.unresolved).collect::<Vec<_>>(), [Some(1), Some(0)]);
        assert_eq!(items[0].pipeline.as_ref().unwrap().status, "running");
        let sent = serde_json::to_value(&items[0]).unwrap();
        assert_eq!((sent["iid"].as_u64(), sent["has_conflicts"].as_bool(), sent["created_at"].as_str()), (Some(8), Some(true), Some("2026-12-20T08:00:00Z")));
    }

    #[test]
    fn inbox_gives_every_request_of_a_commit_its_newest_pipeline() {
        let run = |id: u64, sha: &str, status: &str| {
            let mut value = pipeline();
            value["id"] = json!(id);
            value["sha"] = json!(sha);
            value["status"] = json!(status);
            value
        };
        let (_fixture, state) = mock_routes(vec![
            ("merge_requests?state=opened", 200, "", json!([request(8, 0), request(7, 0)]).to_string()),
            ("project/pipelines?", 200, "", json!([run(44, "other", "success"), run(43, "abcd1234", "failed"), run(42, "abcd1234", "success")]).to_string()),
        ]);
        let items = inbox(&api(&state)).unwrap();
        let found: Vec<_> = items.iter().map(|item| item.pipeline.as_ref().map(|run| (run.id, run.status.as_str()))).collect();
        assert_eq!(found, [Some((43, "failed")), Some((43, "failed"))]);
    }

    #[test]
    fn inbox_still_lists_requests_when_pipelines_and_discussions_cannot_be_read() {
        let (_fixture, state) = mock_routes(vec![
            ("merge_requests/8/discussions", 403, "", "{}".into()),
            ("merge_requests?state=opened", 200, "", json!([request(8, 3)]).to_string()),
            ("project/pipelines?", 403, "", "{}".into()),
        ]);
        let items = inbox(&api(&state)).unwrap();
        assert_eq!(items[0].unresolved, None);
        assert!(items[0].pipeline.is_none());
        let (_fixture, state) = mock_routes(vec![("merge_requests?state=opened", 404, "", "{}".into())]);
        assert_eq!(inbox(&api(&state)).unwrap_err().code, "not_found");
    }

    #[test]
    fn detail_collects_the_request_with_its_commits_discussions_pipelines_and_approvals() {
        let commit = json!({"id":"abcd1234","title":"feat: add login","author_name":"Alice","created_at":"2026-12-20T08:00:00Z"});
        let (_fixture, state) = mock_routes(vec![
            ("merge_requests/7/commits?", 200, "", json!([commit]).to_string()),
            ("merge_requests/7/discussions?", 200, "", discussions().to_string()),
            ("merge_requests/7/pipelines ", 200, "", json!([pipeline()]).to_string()),
            ("merge_requests/7/approvals ", 200, "", json!({"approved":true,"approved_by":[{"user":{"name":"Bob","username":"bob"}}]}).to_string()),
            ("merge_requests/7 ", 200, "", request(7, 3).to_string()),
        ]);
        let result = detail(&api(&state), 7).unwrap();
        assert_eq!(result.request.diff_refs.as_ref().unwrap().base_sha, "b");
        assert_eq!(result.commits[0].title, "feat: add login");
        assert_eq!(result.discussions.len(), 3);
        assert_eq!(result.discussions[0].notes[0].position.as_ref().unwrap().new_line, Some(4));
        assert_eq!(result.pipelines.as_ref().unwrap()[0].id, 42);
        assert_eq!(result.approvals.as_ref().unwrap().approved_by[0].user.username, "bob");
    }

    #[test]
    fn detail_keeps_working_without_pipelines_and_approvals_but_not_without_the_request() {
        let (_fixture, state) = mock_routes(vec![
            ("merge_requests/7/commits?", 200, "", "[]".into()),
            ("merge_requests/7/discussions?", 200, "", "[]".into()),
            ("merge_requests/7/pipelines ", 403, "", "{}".into()),
            ("merge_requests/7/approvals ", 404, "", "{}".into()),
            ("merge_requests/7 ", 200, "", request(7, 0).to_string()),
        ]);
        let result = detail(&api(&state), 7).unwrap();
        assert!(result.pipelines.is_none() && result.approvals.is_none());
        let (_fixture, state) = mock_routes(vec![("merge_requests/7", 404, "", "{}".into())]);
        assert_eq!(detail(&api(&state), 7).unwrap_err().code, "not_found");
    }
}
