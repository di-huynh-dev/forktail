use crate::repository::{git, inspect_repository};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalBranch {
    pub name: String,
    pub remote_branch: String,
    pub ahead: Option<usize>,
    pub behind: Option<usize>,
}

fn read(root: &Path, args: &[&str]) -> Result<Option<String>, String> {
    let output = git(root, args)?;
    Ok(output
        .status
        .success()
        .then(|| String::from_utf8_lossy(&output.stdout).trim().to_owned()))
}

pub fn read_local_branch(
    path: &Path,
    remote: &str,
    branch: Option<&str>,
    remote_sha: Option<&str>,
) -> Result<Option<LocalBranch>, String> {
    let repository = inspect_repository(path)?;
    let root = Path::new(&repository.path);
    let Some(name) = branch.map(str::to_owned).or(repository.branch) else {
        return Ok(None);
    };
    let local = format!("refs/heads/{name}");
    if read(
        root,
        &[
            "rev-parse",
            "--verify",
            "--quiet",
            &format!("{local}^{{commit}}"),
        ],
    )?
    .is_none()
    {
        return Ok(None);
    }
    let upstream = read(root, &["config", "--get", &format!("branch.{name}.merge")])?
        .and_then(|value| value.strip_prefix("refs/heads/").map(str::to_owned));
    let same_remote = read(root, &["config", "--get", &format!("branch.{name}.remote")])?
        .as_deref()
        == Some(remote);
    let remote_branch = upstream
        .filter(|_| same_remote)
        .unwrap_or_else(|| name.clone());
    let mut found = LocalBranch {
        name,
        remote_branch,
        ahead: None,
        behind: None,
    };
    let Some(sha) = remote_sha.filter(|sha| crate::commit_details::is_commit_id(sha)) else {
        return Ok(Some(found));
    };
    let range = format!("{local}...{sha}");
    if let Some(counts) = read(root, &["rev-list", "--left-right", "--count", &range])? {
        let mut counts = counts.split_whitespace().map(|value| value.parse().ok());
        found.ahead = counts.next().flatten();
        found.behind = counts.next().flatten();
    } else {
        let known = format!("--remotes={remote}");
        found.ahead = read(root, &["rev-list", "--count", &local, "--not", &known])?
            .and_then(|value| value.parse().ok());
    }
    Ok(Some(found))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::Fixture;

    fn sync(
        fixture: &Fixture,
        branch: Option<&str>,
        sha: Option<&str>,
    ) -> Option<(String, String, Option<usize>, Option<usize>)> {
        read_local_branch(&fixture.0, "origin", branch, sha)
            .unwrap()
            .map(|found| (found.name, found.remote_branch, found.ahead, found.behind))
    }

    #[test]
    fn the_checked_out_branch_is_used_unless_one_is_named_and_a_detached_head_has_none() {
        let fixture = Fixture::new("local-branch");
        fixture.commit("base");
        fixture.run(&["branch", "feature/login"]);
        let named = |name: &str| Some((name.to_owned(), name.to_owned(), None, None));
        assert_eq!(sync(&fixture, None, None), named("main"));
        assert_eq!(
            sync(&fixture, Some("feature/login"), None),
            named("feature/login")
        );
        assert_eq!(sync(&fixture, Some("missing"), None), None);
        fixture.run(&["switch", "--detach"]);
        assert_eq!(sync(&fixture, None, None), None);
    }

    #[test]
    fn the_upstream_name_counts_only_on_the_same_remote() {
        let fixture = Fixture::new("local-upstream");
        fixture.commit("base");
        fixture.run(&["config", "branch.main.remote", "origin"]);
        fixture.run(&["config", "branch.main.merge", "refs/heads/trunk"]);
        assert_eq!(sync(&fixture, None, None).unwrap().1, "trunk");
        fixture.run(&["config", "branch.main.remote", "fork"]);
        assert_eq!(sync(&fixture, None, None).unwrap().1, "main");
    }

    #[test]
    fn unpushed_and_diverged_work_is_counted_against_the_commit_on_gitlab() {
        let fixture = Fixture::new("local-sync");
        let base = fixture.commit("base");
        fixture.run(&["switch", "-c", "server"]);
        let server = fixture.commit("on gitlab");
        fixture.run(&["switch", "main"]);
        assert_eq!(sync(&fixture, None, Some(&base)).unwrap().2, Some(0));
        fixture.commit("mine");
        let counts = |sha: &str| {
            sync(&fixture, None, Some(sha))
                .map(|found| (found.2, found.3))
                .unwrap()
        };
        assert_eq!(counts(&base), (Some(1), Some(0)));
        assert_eq!(counts(&server), (Some(1), Some(1)));
        fixture.run(&["update-ref", "refs/remotes/origin/main", &base]);
        assert_eq!(counts(&"a".repeat(40)), (Some(1), None));
        assert_eq!(counts("--all"), (None, None));
    }
}
