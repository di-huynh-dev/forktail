// Read only selected remote commits. Never send CI text or environment values to the UI.
use super::{Environments, PRODUCTION, ProjectProfile, output};
use crate::repository::git;
use serde::Serialize;
use std::path::Path;

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hints {
    production: Option<String>,
    staging_mode: Option<&'static str>,
    development: Option<BranchHint>,
    staging: Option<BranchHint>,
    live: Option<BranchHint>,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct BranchHint {
    version_key: Option<String>,
    deployment: Option<&'static str>,
}

// Recognize simple, local GitLab deploy job rules only. Includes, regexes and
// ambiguous expressions must never become a decision to deploy.
fn deployment(ci: &str, branch: &str) -> Option<&'static str> {
    let mut by_branch = false;
    let mut by_tag = false;
    let mut in_job = false;
    let mut only = false;
    for raw in ci.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if !raw.starts_with(char::is_whitespace) {
            in_job = line.ends_with(':')
                && !line.starts_with('.')
                && line.to_ascii_lowercase().contains("deploy");
            only = false;
            continue;
        }
        if !in_job {
            continue;
        }
        if line.starts_with("only:") {
            only = true;
            let val = line.trim_start_matches("only:").trim();
            if let Some(items) = val.strip_prefix('[').and_then(|v| v.strip_suffix(']')) {
                for item in items.split(',') {
                    let item = item.trim().trim_matches(['\'', '"']);
                    by_branch |= item == branch;
                    by_tag |= item == "tags";
                }
            }
            continue;
        }
        if !line.starts_with("- ") {
            only = false;
        }
        if only {
            let item = line.trim_start_matches("- ").trim_matches(['\'', '"']);
            by_branch |= item == branch;
            by_tag |= item == "tags";
        }
        if let Some(cond) = line.strip_prefix("- if:") {
            let expr = cond.trim().trim_matches('\'');
            by_tag |= expr == "$CI_COMMIT_TAG" || expr.starts_with("$CI_COMMIT_TAG =~");
            if let Some((var, value)) = expr.split_once("==") {
                by_branch |= matches!(var.trim(), "$CI_COMMIT_BRANCH" | "$CI_COMMIT_REF_NAME")
                    && value.trim().trim_matches(['\'', '"']) == branch;
            }
        }
    }
    match (by_branch, by_tag) {
        (true, false) => Some("branch"),
        (false, true) => Some("tag"),
        _ => None,
    }
}

fn deploy_hint(root: &Path, id: &str, branch: &str) -> Option<&'static str> {
    let file = format!("{id}:.gitlab-ci.yml");
    let size = git(root, &["cat-file", "-s", &file]).ok()?;
    if !size.status.success()
        || std::str::from_utf8(&size.stdout)
            .ok()?
            .trim()
            .parse::<usize>()
            .ok()?
            > 262144
    {
        return None;
    }
    let text = output(root, &["cat-file", "blob", &file]).ok()?;
    deployment(&text, branch)
}

fn version_key(root: &Path, id: &str, branch: &str) -> Option<String> {
    // The match stops at the assignment operator. No values are read into the app.
    let result = git(
        root,
        &[
            "grep",
            "--no-color",
            "-I",
            "-h",
            "-o",
            "-E",
            "-e",
            "^[[:space:]]*(export[[:space:]]+)?[A-Za-z_][A-Za-z0-9_]*[[:space:]]*=",
            id,
            "--",
            ".env",
            &format!(":(literal).env.{branch}"),
            &format!(":(literal)env-{branch}"),
            &format!(":(literal).env-{branch}"),
        ],
    )
    .ok()?;
    if !result.status.success() {
        return None;
    }
    let names = std::str::from_utf8(&result.stdout)
        .ok()?
        .lines()
        .filter_map(|line| line.strip_suffix('=')?.split_whitespace().last())
        .filter(|key| key.ends_with("_VERSION") || key.ends_with("_BUILD") || *key == "VERSION")
        .collect::<std::collections::BTreeSet<_>>();
    (names.len() == 1).then(|| names.first().unwrap().to_string())
}

pub fn read(path: &Path, profile: Option<&ProjectProfile>) -> Result<Hints, String> {
    let repo = super::inspect_repository(path)?;
    let root = Path::new(&repo.path);
    let env = Environments::read(root, profile)?;
    let mut production = env.production.clone();
    if production.is_none() {
        let matches = PRODUCTION
            .into_iter()
            .filter(|name| {
                env.tips
                    .get(*name)
                    .is_some_and(|tip| deploy_hint(root, &tip.id, name) == Some("branch"))
            })
            .collect::<Vec<_>>();
        if let [one] = matches.as_slice() {
            production = Some(one.to_string());
        }
    }
    let hint = |name: &Option<String>| {
        let branch = name.as_ref()?;
        let id = &env.tips.get(branch)?.id;
        Some(BranchHint {
            version_key: version_key(root, id, branch),
            deployment: deploy_hint(root, id, branch),
        })
    };
    let mut staging_mode = None;
    if let (Some(staging), Some(dev)) = (&env.staging, &env.development) {
        let log = output(
            root,
            &[
                "log",
                "--no-show-signature",
                "--first-parent",
                "-n",
                "30",
                "--format=%s%n%b",
                &env.tips[staging].id,
                "--",
            ],
        )?;
        let picked = log.contains("(cherry picked from commit ");
        let merged = log
            .lines()
            .any(|line| line.starts_with(&format!("Merge branch '{dev}'")));
        staging_mode = match (merged, picked) {
            (true, false) => Some("merge"),
            (false, true) => Some("pick"),
            _ => None,
        };
    }
    Ok(Hints {
        development: hint(&env.development),
        staging: hint(&env.staging),
        live: hint(&production),
        production,
        staging_mode,
    })
}
