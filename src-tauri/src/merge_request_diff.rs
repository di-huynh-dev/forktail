use crate::{
    commit_details::{changed_file_diff, changed_files, is_commit_id},
    diff::FileDiff,
    hosting::Provider,
    pull::{fetch_one, remote_has_ref},
    repository::{git, inspect_repository},
    worktree::ChangedFile,
};
use std::path::{Path, PathBuf};

pub(crate) fn root_of(path: &Path, commits: [&str; 2]) -> Result<PathBuf, String> {
    if !commits.into_iter().all(is_commit_id) {
        return Err(app_error!("commitDetails.error.invalidSha"));
    }
    Ok(inspect_repository(path)?.path.into())
}

fn has_commits(root: &Path, commits: [&str; 2]) -> Result<bool, String> {
    for commit in commits {
        if !git(root, &["cat-file", "-e", &format!("{commit}^{{commit}}")])?.status.success() {
            return Ok(false);
        }
    }
    Ok(true)
}

fn fetch_request(root: &Path, provider: Provider, remote: &str, iid: u64, commits: [&str; 2]) -> Result<(), String> {
    let (published, kept) = match provider {
        Provider::Github => ("pull", "pull-requests"),
        Provider::Gitlab => ("merge-requests", "merge-requests"),
    };
    let published = format!("refs/{published}/{iid}/head");
    let fetch = |from: &str| {
        let refspec = format!("+{from}:refs/forktail/{kept}/{remote}/{iid}");
        fetch_one(root, remote, &["--no-tags", "--no-prune", "--no-write-fetch-head"], Some(&refspec))
    };
    let newest = fetch(&published);
    if let Err(detail) = &newest {
        if detail.contains("credentials.error.") {
            return Err(detail.clone());
        }
        if remote_has_ref(root, remote, &published)? {
            return Err(app_error!("fetch.error.failedWithDetail", detail = detail));
        }
    }
    if has_commits(root, commits)? || (fetch(commits[1]).is_ok() && has_commits(root, commits)?) {
        return Ok(());
    }
    Err(match (provider, newest.is_ok()) {
        (Provider::Github, true) => app_error!("pullRequests.error.versionMissing"),
        (Provider::Gitlab, true) => app_error!("mergeRequests.error.versionMissing"),
        (Provider::Github, false) => app_error!("pullRequests.error.codeGone"),
        (Provider::Gitlab, false) => app_error!("mergeRequests.error.codeGone"),
    })
}

pub fn read_files(
    path: &Path,
    provider: Provider,
    remote: &str,
    iid: u64,
    base: &str,
    head: &str,
) -> Result<Vec<ChangedFile>, String> {
    let root = root_of(path, [base, head])?;
    let remotes = git(&root, &["remote"])?.stdout;
    if !String::from_utf8_lossy(&remotes).lines().any(|name| name == remote) {
        return Err(app_error!("pull.error.unknownRemote"));
    }
    if !has_commits(&root, [base, head])? {
        fetch_request(&root, provider, remote, iid, [base, head])?;
    }
    changed_files(&root, Some(base), head)
}

pub fn read_file_diff(
    path: &Path,
    base: &str,
    head: &str,
    file_path: &str,
    ignore_whitespace: bool,
) -> Result<FileDiff, String> {
    let root = root_of(path, [base, head])?;
    let file = changed_files(&root, Some(base), head)?
        .into_iter()
        .find(|file| file.path == file_path)
        .ok_or_else(|| app_error!("commitDetails.error.fileNotInCommit"))?;
    changed_file_diff(&root, Some(base), head, file, ignore_whitespace)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::Fixture;

    struct Project {
        server: Fixture,
        local: Fixture,
        base: String,
        head: String,
    }

    fn project() -> Project {
        let server = Fixture::new("mr-server");
        server.write("a.txt", "one\ntwo\nthree\n");
        server.write("old name.txt", "same content\nkept as is\nthird\n");
        let base = server.commit("base");
        let local = Fixture::new("mr-local");
        local.run(&["remote", "add", "origin", server.0.to_str().unwrap()]);
        local.run(&["fetch", "origin"]);
        local.run(&["reset", "--hard", "origin/main"]);
        server.run(&["switch", "-c", "feature"]);
        server.write("a.txt", "one\n2\nthree\n");
        server.run(&["mv", "old name.txt", "new name.txt"]);
        server.write("added.txt", "new\n");
        let head = server.commit("change");
        server.run(&["switch", "main"]);
        server.run(&["update-ref", "refs/merge-requests/7/head", &head]);
        server.run(&["branch", "-D", "feature"]);
        Project { server, local, base, head }
    }

    #[test]
    fn fetches_the_merge_request_into_its_own_ref_and_leaves_the_working_copy_alone() {
        let p = project();
        let state = |p: &Project| {
            (
                p.local.run(&["status", "--porcelain=v2", "--branch"]),
                p.local.run(&["for-each-ref", "refs/heads", "refs/remotes", "refs/tags"]),
                std::fs::metadata(p.local.0.join(".git/FETCH_HEAD")).unwrap().modified().unwrap(),
            )
        };
        let before = state(&p);
        let files = read_files(&p.local.0, Provider::Gitlab, "origin", 7, &p.base, &p.head).unwrap();
        assert_eq!(
            files.iter().map(|f| (f.path.as_str(), f.status.as_str())).collect::<Vec<_>>(),
            [("a.txt", "modified"), ("added.txt", "added"), ("new name.txt", "renamed")]
        );
        assert_eq!(files[2].original_path.as_deref(), Some("old name.txt"));
        assert_eq!(state(&p), before);
        assert_eq!(p.local.run(&["rev-parse", "refs/forktail/merge-requests/origin/7"]), p.head);
    }

    #[test]
    fn reads_one_file_between_the_two_ends_of_the_merge_request() {
        let p = project();
        read_files(&p.local.0, Provider::Gitlab, "origin", 7, &p.base, &p.head).unwrap();
        let diff = read_file_diff(&p.local.0, &p.base, &p.head, "a.txt", false).unwrap();
        assert!(diff.patch.contains("\n-two\n+2\n"), "{}", diff.patch);
        assert_eq!((diff.status.as_str(), diff.group.as_str()), ("modified", "commit"));
        let renamed = read_file_diff(&p.local.0, &p.base, &p.head, "new name.txt", false).unwrap();
        assert_eq!(renamed.original_path.as_deref(), Some("old name.txt"));
        assert!(read_file_diff(&p.local.0, &p.base, &p.head, "missing.txt", false).is_err());
    }

    #[test]
    fn does_not_contact_the_remote_when_the_commits_are_already_here() {
        let p = project();
        read_files(&p.local.0, Provider::Gitlab, "origin", 7, &p.base, &p.head).unwrap();
        p.local.run(&["remote", "set-url", "origin", "/nowhere"]);
        assert_eq!(read_files(&p.local.0, Provider::Gitlab, "origin", 7, &p.base, &p.head).unwrap().len(), 3);
    }

    #[test]
    fn follows_a_force_push_and_reports_a_version_that_is_gone() {
        let p = project();
        read_files(&p.local.0, Provider::Gitlab, "origin", 7, &p.base, &p.head).unwrap();
        p.server.run(&["switch", "--detach", &p.base]);
        p.server.write("other.txt", "x\n");
        let rewritten = p.server.commit("rewritten");
        p.server.run(&["update-ref", "refs/merge-requests/7/head", &rewritten]);
        let files = read_files(&p.local.0, Provider::Gitlab, "origin", 7, &p.base, &rewritten).unwrap();
        assert_eq!(files.iter().map(|f| f.path.as_str()).collect::<Vec<_>>(), ["other.txt"]);
        let gone = read_files(&p.local.0, Provider::Gitlab, "origin", 7, &p.base, &"a".repeat(40)).unwrap_err();
        assert!(gone.contains("mergeRequests.error.versionMissing"), "{gone}");
    }

    #[test]
    fn reads_a_github_pull_request_from_its_own_ref_and_reports_a_version_that_is_gone() {
        let p = project();
        p.server.run(&["update-ref", "refs/pull/7/head", &p.head]);
        p.server.run(&["update-ref", "-d", "refs/merge-requests/7/head"]);
        let read = |head: &str| read_files(&p.local.0, Provider::Github, "origin", 7, &p.base, head);
        assert_eq!(read(&p.head).unwrap().len(), 3);
        assert_eq!(p.local.run(&["rev-parse", "refs/forktail/pull-requests/origin/7"]), p.head);
        assert_eq!(p.local.run(&["for-each-ref", "refs/forktail/merge-requests", "refs/pull"]), "");
        let gone = read(&"a".repeat(40)).unwrap_err();
        assert!(gone.contains("pullRequests.error.versionMissing"), "{gone}");
    }

    #[test]
    fn rejects_unknown_remotes_and_anything_that_is_not_a_commit_id() {
        let p = project();
        for (remote, base, head) in [
            ("--upload-pack=x", p.base.as_str(), p.head.as_str()),
            ("missing", p.base.as_str(), p.head.as_str()),
            ("origin", "HEAD", p.head.as_str()),
            ("origin", p.base.as_str(), "--all"),
        ] {
            assert!(read_files(&p.local.0, Provider::Gitlab, remote, 7, base, head).is_err(), "{remote} {base} {head}");
        }
        assert!(read_file_diff(&p.local.0, "HEAD", &p.head, "a.txt", false).is_err());
        let nowhere = format!("{}/nowhere", p.server.0.display());
        p.local.run(&["remote", "set-url", "origin", &nowhere]);
        let failed = read_files(&p.local.0, Provider::Gitlab, "origin", 7, &p.base, &p.head).unwrap_err();
        assert!(failed.contains("fetch.error.failedWithDetail"), "{failed}");
        assert!(!failed.contains(&nowhere), "{failed}");
    }

    #[test]
    fn opens_a_merged_request_whose_ref_is_gone() {
        let p = project();
        p.server.run(&["update-ref", "-d", "refs/merge-requests/7/head"]);
        let files = read_files(&p.local.0, Provider::Gitlab, "origin", 7, &p.base, &p.head).unwrap();
        assert_eq!(files.len(), 3);
        assert_eq!(p.local.run(&["rev-parse", "refs/forktail/merge-requests/origin/7"]), p.head);
    }

    #[test]
    fn says_when_the_server_no_longer_has_the_code() {
        let p = project();
        p.server.run(&["update-ref", "-d", "refs/merge-requests/7/head"]);
        p.local.run(&["config", "protocol.version", "0"]);
        let read = |provider| read_files(&p.local.0, provider, "origin", 7, &p.base, &p.head).unwrap_err();
        let gone = read(Provider::Gitlab);
        assert!(gone.contains("mergeRequests.error.codeGone"), "{gone}");
        let gone = read(Provider::Github);
        assert!(gone.contains("pullRequests.error.codeGone"), "{gone}");
    }
}
