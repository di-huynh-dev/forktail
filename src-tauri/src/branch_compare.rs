use crate::{
    commit_details::{changed_files, is_commit_id},
    merge_request_diff::root_of,
    repository::{common_dir, git, inspect_repository},
    worktree::ChangedFile,
};
use serde::Serialize;
use std::path::Path;

const MAX_COMMITS: &str = "500";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ComparedCommit {
    pub id: String,
    pub subject: String,
    pub author: String,
    pub timestamp: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchComparison {
    pub base: String,
    pub compare: String,
    pub merge_base: Option<String>,
    pub shallow: bool,
    pub identical: bool,
    pub base_only: u32,
    pub compare_only: u32,
    pub base_commits: Vec<ComparedCommit>,
    pub compare_commits: Vec<ComparedCommit>,
}

fn commit_of(root: &Path, reference: &str) -> Result<String, String> {
    if reference != "HEAD" && !reference.starts_with("refs/heads/") && !reference.starts_with("refs/remotes/") {
        return Err(app_error!("compare.error.missingBranch", branch = reference));
    }
    let output = git(
        root,
        &["rev-parse", "--verify", "--quiet", "--end-of-options", &format!("{reference}^{{commit}}")],
    )?;
    let id = String::from_utf8_lossy(&output.stdout).trim().to_owned();
    if !output.status.success() || !is_commit_id(&id) {
        let branch = reference
            .strip_prefix("refs/heads/")
            .or(reference.strip_prefix("refs/remotes/"))
            .unwrap_or(reference);
        return Err(app_error!("compare.error.missingBranch", branch = branch));
    }
    Ok(id)
}

fn read(root: &Path, args: &[&str]) -> Result<String, String> {
    let output = git(root, args)?;
    if !output.status.success() {
        return Err(app_error!(
            "compare.error.failed",
            detail = String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

fn commits(root: &Path, from: &str, to: &str) -> Result<Vec<ComparedCommit>, String> {
    let range = format!("{from}..{to}");
    let raw = read(
        root,
        &["log", "-z", "--no-show-signature", "--format=%H%x1f%s%x1f%an%x1f%ct", "-n", MAX_COMMITS, &range, "--"],
    )?;
    Ok(raw
        .split('\0')
        .filter_map(|line| {
            let mut fields = line.trim_start_matches('\n').split('\x1f');
            Some(ComparedCommit {
                id: fields.next().filter(|id| !id.is_empty())?.to_owned(),
                subject: fields.next()?.to_owned(),
                author: fields.next()?.to_owned(),
                timestamp: fields.next()?.trim().parse().unwrap_or(0),
            })
        })
        .collect())
}

pub fn compare(path: &Path, base: &str, compare: &str) -> Result<BranchComparison, String> {
    let repository = inspect_repository(path)?;
    let root = Path::new(&repository.path);
    let (base, compare) = (commit_of(root, base)?, commit_of(root, compare)?);
    let found = git(root, &["merge-base", &base, &compare])?;
    if !matches!(found.status.code(), Some(0 | 1)) {
        return Err(app_error!(
            "compare.error.failed",
            detail = String::from_utf8_lossy(&found.stderr).trim()
        ));
    }
    let merge_base = Some(String::from_utf8_lossy(&found.stdout).trim().to_owned()).filter(|id| is_commit_id(id));
    let counts = read(root, &["rev-list", "--left-right", "--count", &format!("{base}...{compare}"), "--"])?;
    let mut counts = counts.split_whitespace().map(|count| count.parse().unwrap_or(0));
    let trees = read(root, &["rev-parse", &format!("{base}^{{tree}}"), &format!("{compare}^{{tree}}")])?;
    let mut trees = trees.lines();
    Ok(BranchComparison {
        merge_base,
        shallow: common_dir(Path::new(&repository.git_dir)).join("shallow").exists(),
        identical: trees.next() == trees.next(),
        base_only: counts.next().unwrap_or(0),
        compare_only: counts.next().unwrap_or(0),
        base_commits: commits(root, &compare, &base)?,
        compare_commits: commits(root, &base, &compare)?,
        base,
        compare,
    })
}

pub fn files(path: &Path, from: &str, to: &str) -> Result<Vec<ChangedFile>, String> {
    changed_files(&root_of(path, [from, to])?, Some(from), to)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{merge_request_diff::read_file_diff, test_support::Fixture};

    fn names(files: &[ChangedFile]) -> Vec<(&str, &str)> {
        files.iter().map(|file| (file.path.as_str(), file.status.as_str())).collect()
    }

    fn diverged(label: &str) -> Fixture {
        let f = Fixture::new(label);
        f.write("shared.txt", "one\ntwo\n");
        f.commit("base");
        f.run(&["switch", "-c", "feature"]);
        f.write("feature.txt", "new\n");
        f.commit("feature: add");
        f.write("shared.txt", "one\n2\n");
        f.commit("feature: edit");
        f.run(&["switch", "main"]);
        f.write("main.txt", "main\n");
        f.commit("main: add");
        f
    }

    #[test]
    fn counts_both_sides_and_separates_what_a_branch_brought_from_what_differs() {
        let f = diverged("compare");
        f.write("shared.txt", "work in progress\n");
        let state = |f: &Fixture| f.run(&["status", "--porcelain=v2", "--branch"]) + &f.run(&["for-each-ref"]);
        let before = state(&f);
        let found = compare(&f.0, "refs/heads/main", "refs/heads/feature").unwrap();
        assert_eq!((found.base_only, found.compare_only), (1, 2));
        assert_eq!(
            found.compare_commits.iter().map(|commit| commit.subject.as_str()).collect::<Vec<_>>(),
            ["feature: edit", "feature: add"]
        );
        assert_eq!(found.base_commits[0].subject, "main: add");
        assert!(!found.identical && !found.shallow);
        let merge_base = found.merge_base.unwrap();
        assert_eq!(merge_base, f.run(&["rev-parse", "main~1"]));
        let introduced = files(&f.0, &merge_base, &found.compare).unwrap();
        assert_eq!(names(&introduced), [("feature.txt", "added"), ("shared.txt", "modified")]);
        let tips = files(&f.0, &found.base, &found.compare).unwrap();
        assert_eq!(names(&tips), [("feature.txt", "added"), ("main.txt", "deleted"), ("shared.txt", "modified")]);
        let diff = read_file_diff(&f.0, &merge_base, &found.compare, "shared.txt", false).unwrap();
        assert!(diff.patch.contains("+2") && !diff.patch.contains("progress"), "{}", diff.patch);
        let swapped = compare(&f.0, "refs/heads/feature", "refs/heads/main").unwrap();
        assert_eq!((swapped.base_only, swapped.compare_only), (2, 1));
        assert_eq!(state(&f), before);
    }

    #[test]
    fn a_squash_merge_leaves_the_commits_but_no_difference() {
        let f = diverged("compare-squash");
        f.run(&["switch", "feature"]);
        f.run(&["merge", "-q", "--no-edit", "main"]);
        f.run(&["switch", "main"]);
        f.run(&["merge", "-q", "--squash", "feature"]);
        f.commit("squashed");
        let found = compare(&f.0, "refs/heads/main", "refs/heads/feature").unwrap();
        assert!(found.identical);
        assert_eq!(found.compare_only, 3);
        assert!(files(&f.0, &found.base, &found.compare).unwrap().is_empty());
    }

    #[test]
    fn branches_without_a_common_commit_can_still_be_compared_tip_to_tip() {
        let f = diverged("compare-unrelated");
        f.run(&["switch", "--orphan", "pages"]);
        f.write("index.html", "page\n");
        f.commit("pages");
        let found = compare(&f.0, "refs/heads/main", "refs/heads/pages").unwrap();
        assert_eq!(found.merge_base, None);
        assert_eq!((found.base_only, found.compare_only), (2, 1));
        let tips = files(&f.0, &found.base, &found.compare).unwrap();
        assert!(names(&tips).contains(&("index.html", "added")));
    }

    #[test]
    fn a_shallow_clone_says_so_when_the_common_commit_is_missing() {
        let f = diverged("compare-shallow");
        let clone = Fixture::new("compare-shallow-clone");
        clone.run(&["remote", "add", "origin", &format!("file://{}", f.0.to_string_lossy())]);
        clone.run(&["fetch", "-q", "--depth=1", "origin", "main", "feature:refs/remotes/origin/feature"]);
        clone.run(&["fetch", "-q", "--depth=1", "origin", "main:refs/remotes/origin/main"]);
        let found = compare(&clone.0, "refs/remotes/origin/main", "refs/remotes/origin/feature").unwrap();
        assert!(found.shallow);
        assert_eq!(found.merge_base, None);
        assert!(!files(&clone.0, &found.base, &found.compare).unwrap().is_empty());
    }

    #[test]
    fn only_branches_are_compared_and_a_missing_one_is_named() {
        let f = diverged("compare-refs");
        f.run(&["branch", "-D", "feature"]);
        let gone = compare(&f.0, "refs/heads/main", "refs/heads/feature").unwrap_err();
        assert!(gone.contains("compare.error.missingBranch") && gone.contains("feature"), "{gone}");
        for reference in ["--all", "main", "refs/heads/main~1^{tree}", ""] {
            assert!(compare(&f.0, "HEAD", reference).is_err(), "{reference}");
        }
        assert!(files(&f.0, "HEAD", "main").is_err());
    }
}
