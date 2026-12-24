use serde::{Deserialize, Serialize};

pub(crate) const PATCH_LIMIT: usize = 400 * 1024;
pub(crate) const PATCHES_LIMIT: usize = 4 * 1024 * 1024;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    Github,
    Gitlab,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiError {
    pub(crate) code: String,
    pub(crate) retry_after: Option<u64>,
    pub(crate) reason: Option<String>,
}

impl ApiError {
    pub(crate) fn new(code: &str) -> Self {
        Self {
            code: code.into(),
            retry_after: None,
            reason: None,
        }
    }
}

pub(crate) type Result<T> = std::result::Result<T, ApiError>;

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct User {
    pub name: String,
    pub username: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Project {
    pub(crate) id: u64,
    pub(crate) name: String,
    pub(crate) path_with_namespace: String,
    pub(crate) web_url: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct MergeRequest {
    pub(crate) iid: u64,
    pub(crate) title: String,
    pub(crate) source_branch: String,
    pub(crate) target_branch: String,
    pub(crate) source_project_id: u64,
    pub(crate) target_project_id: u64,
    pub(crate) author: Option<User>,
    pub(crate) web_url: String,
    #[serde(default)]
    pub(crate) draft: bool,
    pub(crate) updated_at: Option<String>,
    pub(crate) created_at: Option<String>,
    pub(crate) description: Option<String>,
    pub(crate) state: Option<String>,
    pub(crate) sha: Option<String>,
    #[serde(default)]
    pub(crate) has_conflicts: bool,
    pub(crate) merge_status: Option<String>,
    #[serde(default)]
    pub(crate) user_notes_count: u64,
    pub(crate) changes_count: Option<String>,
    pub(crate) diff_refs: Option<DiffRefs>,
    pub(crate) detailed_merge_status: Option<String>,
    #[serde(default)]
    pub(crate) squash: bool,
    pub(crate) force_remove_source_branch: Option<bool>,
    pub(crate) user: Option<MergeRights>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct MergeRights {
    #[serde(default)]
    pub(crate) can_merge: bool,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct DiffRefs {
    pub(crate) base_sha: String,
    pub(crate) head_sha: String,
    pub(crate) start_sha: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Pipeline {
    pub(crate) id: u64,
    pub(crate) iid: Option<u64>,
    pub(crate) name: Option<String>,
    pub(crate) status: String,
    #[serde(rename = "ref")]
    pub(crate) reference: String,
    pub(crate) sha: String,
    pub(crate) source: Option<String>,
    pub(crate) created_at: String,
    pub(crate) web_url: String,
    pub(crate) duration: Option<f64>,
    pub(crate) user: Option<User>,
    // Subject of the triggering commit, read from the local repository when it has that commit.
    #[serde(default, skip_deserializing)]
    pub(crate) title: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct InboxItem {
    #[serde(flatten)]
    pub(crate) request: MergeRequest,
    pub(crate) unresolved: Option<usize>,
    pub(crate) pipeline: Option<Pipeline>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Position {
    pub(crate) position_type: Option<String>,
    pub(crate) head_sha: Option<String>,
    pub(crate) old_path: Option<String>,
    pub(crate) new_path: Option<String>,
    pub(crate) old_line: Option<u32>,
    pub(crate) new_line: Option<u32>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Note {
    pub(crate) id: u64,
    pub(crate) body: String,
    pub(crate) author: Option<User>,
    pub(crate) created_at: String,
    #[serde(default)]
    pub(crate) system: bool,
    #[serde(default)]
    pub(crate) resolvable: bool,
    #[serde(default)]
    pub(crate) resolved: bool,
    pub(crate) position: Option<Position>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Discussion {
    pub(crate) id: String,
    pub(crate) notes: Vec<Note>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) replyable: Option<bool>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Commit {
    pub(crate) id: String,
    pub(crate) title: String,
    pub(crate) author_name: String,
    pub(crate) created_at: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Approver {
    pub(crate) user: User,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Approvals {
    #[serde(default)]
    pub(crate) approved_by: Vec<Approver>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub(crate) changes_requested_by: Vec<Approver>,
    pub(crate) approvals_left: Option<u32>,
    pub(crate) user_can_approve: Option<bool>,
    pub(crate) user_has_approved: Option<bool>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct NewPosition {
    pub(crate) base_sha: String,
    pub(crate) start_sha: String,
    pub(crate) head_sha: String,
    pub(crate) old_path: String,
    pub(crate) new_path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) old_line: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) new_line: Option<u32>,
}

#[derive(Debug, Serialize)]
pub struct MergeOptions {
    pub(crate) methods: Vec<String>,
    pub(crate) preferred: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Detail {
    pub(crate) request: MergeRequest,
    pub(crate) commits: Vec<Commit>,
    pub(crate) discussions: Vec<Discussion>,
    pub(crate) pipelines: Option<Vec<Pipeline>>,
    pub(crate) approvals: Option<Approvals>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) merge: Option<MergeOptions>,
}

#[derive(Debug, Serialize)]
pub struct Branch {
    pub(crate) name: String,
    pub(crate) sha: String,
    pub(crate) default: bool,
    pub(crate) protected: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewFile {
    pub(crate) path: String,
    pub(crate) original_path: Option<String>,
    pub(crate) status: &'static str,
    pub(crate) added: Option<usize>,
    pub(crate) removed: Option<usize>,
    pub(crate) binary: bool,
    pub(crate) limited: bool,
    pub(crate) patch: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Comparison {
    pub(crate) base: String,
    pub(crate) commits: Vec<Commit>,
    pub(crate) target_only: Vec<Commit>,
    pub(crate) files: Vec<PreviewFile>,
    pub(crate) partial: bool,
    pub(crate) identical: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    pub(crate) project: Project,
    pub(crate) source: Branch,
    pub(crate) target: Branch,
    pub(crate) existing: Vec<MergeRequest>,
    pub(crate) comparison: Option<Comparison>,
    pub(crate) comparison_error: Option<ApiError>,
    pub(crate) pipeline: Option<Pipeline>,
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
    pub(crate) source_branch: String,
    pub(crate) target_branch: String,
    pub(crate) source_sha: String,
    pub(crate) target_sha: String,
    pub(crate) title: String,
    pub(crate) description: String,
    pub(crate) draft: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PushedBranch {
    pub(crate) project_url: String,
    pub(crate) default: bool,
    pub(crate) fork: bool,
    pub(crate) requests: Vec<MergeRequest>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn keys(value: &Value) -> Vec<&str> {
        value
            .as_object()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect()
    }

    fn detail(replyable: Option<bool>, asked: Vec<Approver>, merge: Option<MergeOptions>) -> Value {
        let request = json!({
            "iid": 7,
            "title": "Add login",
            "source_branch": "feature/login",
            "target_branch": "main",
            "source_project_id": 1,
            "target_project_id": 1,
            "web_url": "https://git.acme.test/acme/app/7",
        });
        json!(Detail {
            request: serde_json::from_value(request).unwrap(),
            commits: Vec::new(),
            discussions: vec![Discussion {
                id: "1".into(),
                notes: Vec::new(),
                replyable,
            }],
            pipelines: None,
            approvals: Some(Approvals {
                approved_by: Vec::new(),
                changes_requested_by: asked,
                approvals_left: None,
                user_can_approve: None,
                user_has_approved: None,
            }),
            merge,
        })
    }

    #[test]
    fn what_only_one_host_knows_is_left_out_for_the_other() {
        let plain = detail(None, Vec::new(), None);
        assert_eq!(
            keys(&plain),
            [
                "approvals",
                "commits",
                "discussions",
                "pipelines",
                "request"
            ]
        );
        assert_eq!(keys(&plain["discussions"][0]), ["id", "notes"]);
        assert!(!keys(&plain["approvals"]).contains(&"changes_requested_by"));

        let user = User {
            name: "Bob".into(),
            username: "bob".into(),
        };
        let options = MergeOptions {
            methods: vec!["merge".into(), "squash".into()],
            preferred: "squash".into(),
        };
        let full = detail(Some(false), vec![Approver { user }], Some(options));
        assert_eq!(full["discussions"][0]["replyable"], false);
        assert_eq!(
            full["approvals"]["changes_requested_by"][0]["user"]["username"],
            "bob"
        );
        assert_eq!(
            full["merge"],
            json!({"methods": ["merge", "squash"], "preferred": "squash"})
        );
    }

    #[test]
    fn the_provider_is_named_the_way_the_app_names_it() {
        let provider = |name: &str| serde_json::from_value::<Provider>(json!(name));
        assert_eq!(provider("github").unwrap(), Provider::Github);
        assert_eq!(provider("gitlab").unwrap(), Provider::Gitlab);
        assert!(provider("Github").is_err());
    }
}
