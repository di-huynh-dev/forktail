mod answer;
mod checks;
mod files;
mod globs;
mod material;
mod patch;
mod prepare;
mod prompt;
mod rules;
mod runs;
pub(crate) mod secrets;

use crate::{
    commit_details::changed_file_diff,
    hosting::Provider,
    merge_request_diff::{read_files, root_of},
    repository::git,
    worktree::ChangedFile,
};
pub use prepare::{PartText, Place, Prepared, Request, Reviews};
pub use runs::Event;
use checks::{MachineFinding, check_file, follows_convention, is_conventional, is_version_commit};
use serde::Serialize;
use std::{
    path::Path,
    sync::atomic::{AtomicUsize, Ordering},
    thread,
};

const READERS: usize = 4;
const COMMITS_LIMIT: &str = "--max-count=500";
const TARGET_COMMITS_LIMIT: &str = "--max-count=60";

#[derive(Debug, PartialEq, Serialize)]
pub struct CommitTitle {
    pub id: String,
    pub title: String,
}

#[derive(Debug, Default, Serialize)]
pub struct MachineReport {
    pub files: usize,
    pub findings: Vec<MachineFinding>,
    pub commits: Vec<CommitTitle>,
    pub unread: Vec<String>,
}

enum FileCheck {
    Read(Vec<MachineFinding>),
    TooLarge(String),
}

fn check_diff(root: &Path, base: &str, head: &str, file: ChangedFile) -> Result<FileCheck, String> {
    if file.status == "deleted" {
        return Ok(FileCheck::Read(Vec::new()));
    }
    let path = file.path.clone();
    let diff = changed_file_diff(root, Some(base), head, file, false)?;
    Ok(if diff.truncated {
        FileCheck::TooLarge(path)
    } else {
        FileCheck::Read(check_file(&path, &patch::parse(&diff.patch)))
    })
}

fn each_file<T: Send>(
    files: &[ChangedFile],
    work: impl Fn(ChangedFile) -> Result<T, String> + Sync,
) -> Result<Vec<T>, String> {
    let next = AtomicUsize::new(0);
    let read = || {
        let mut done = Vec::new();
        while let Some((index, file)) = Some(next.fetch_add(1, Ordering::Relaxed)).and_then(|at| Some((at, files.get(at)?)))
        {
            done.push((index, work(file.clone())));
        }
        done
    };
    let mut done = thread::scope(|scope| {
        let readers: Vec<_> = (0..READERS.min(files.len())).map(|_| scope.spawn(read)).collect();
        readers.into_iter().flat_map(|reader| reader.join().unwrap_or_default()).collect::<Vec<_>>()
    });
    if done.len() != files.len() {
        return Err(app_error!("diff.error.readRefresh"));
    }
    done.sort_unstable_by_key(|(index, _)| *index);
    done.into_iter().map(|(_, result)| result).collect()
}

fn titles(root: &Path, limit: &str, range: &str) -> Result<Option<Vec<CommitTitle>>, String> {
    let output = git(root, &["log", "--no-merges", "--format=%H%x00%s", limit, "--end-of-options", range, "--"])?;
    let text = String::from_utf8_lossy(&output.stdout);
    let titles = text
        .lines()
        .filter_map(|line| line.split_once('\0'))
        .map(|(id, title)| CommitTitle { id: id.into(), title: title.into() });
    Ok(output.status.success().then(|| titles.collect()))
}

fn unconventional(root: &Path, base: &str, head: &str, target: &str) -> Result<Vec<CommitTitle>, String> {
    let recent = match titles(root, TARGET_COMMITS_LIMIT, target)? {
        Some(found) => Some(found),
        None => titles(root, TARGET_COMMITS_LIMIT, base)?,
    };
    let recent: Vec<String> = recent.unwrap_or_default().into_iter().map(|commit| commit.title).collect();
    if !follows_convention(&recent) {
        return Ok(Vec::new());
    }
    let mut found = titles(root, COMMITS_LIMIT, &format!("{base}..{head}"))?.unwrap_or_default();
    found.retain(|CommitTitle { title, .. }| {
        !is_conventional(title) && !is_version_commit(title) && !title.starts_with("Revert \"")
    });
    Ok(found)
}

pub fn check(
    path: &Path,
    provider: Provider,
    remote: &str,
    iid: u64,
    base: &str,
    head: &str,
    target_branch: &str,
) -> Result<MachineReport, String> {
    let files = read_files(path, provider, remote, iid, base, head)?;
    let root = root_of(path, [base, head])?;
    let mut report = MachineReport {
        files: files.len(),
        commits: unconventional(&root, base, head, &format!("refs/remotes/{remote}/{target_branch}"))?,
        ..MachineReport::default()
    };
    for result in each_file(&files, |file| check_diff(&root, base, head, file))? {
        match result {
            FileCheck::Read(findings) => report.findings.extend(findings),
            FileCheck::TooLarge(path) => report.unread.push(path),
        }
    }
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::Fixture;

    fn commits(f: &Fixture, titles: &[&str]) {
        for title in titles {
            f.run(&["commit", "--allow-empty", "-m", title]);
        }
    }

    fn read(f: &Fixture, base: &str, head: &str, target: &str) -> MachineReport {
        check(&f.0, Provider::Gitlab, "origin", 7, base, head, target).unwrap()
    }

    #[test]
    fn reports_every_finding_of_a_request() {
        let f = Fixture::new("review");
        f.run(&["remote", "add", "origin", "/nowhere"]);
        f.write("old.ts", "const a: any = 1;\nconst b = 2;\n");
        f.write("gone.ts", "const a: any = 1;\n");
        let base = f.commit("feat: start");
        let key = format!("AKIA{}", "IOSFODNN7EXAMPLE");
        f.write("old.ts", "const a: any = 1;\nconst b = 2;\nconst c: any = 3;\n");
        f.write(".env", &format!("AWS_KEY={key}\n"));
        f.write("big.ts", &"console.log(1);\n".repeat(80_000));
        f.write("image.png", "\u{0}\u{1}");
        std::fs::remove_file(f.0.join("gone.ts")).unwrap();
        let head = f.commit("update code");
        let report = read(&f, &base, &head, "main");
        assert_eq!(report.files, 5);
        assert_eq!(
            report.findings.iter().map(|found| (found.path.as_str(), found.line, found.check)).collect::<Vec<_>>(),
            [(".env", 1, "secret"), ("old.ts", 3, "any")]
        );
        assert_eq!(report.findings[0].code, "AWS_KEY=[masked]");
        assert_eq!(report.unread, ["big.ts"]);
        assert!(report.commits.is_empty());
    }

    #[test]
    fn commit_names_are_checked_against_the_newest_commits_of_the_target_branch() {
        let f = Fixture::new("review-commits");
        f.run(&["remote", "add", "origin", "/nowhere"]);
        commits(&f, &["start", "feat: a", "feat: b", "fix: c", "docs: d", "dev: v1.0.1 20261201"]);
        let base = f.run(&["rev-parse", "HEAD"]);
        f.run(&["switch", "-c", "feature"]);
        commits(&f, &["feat: login", "update code", "dev: v1.0.2 20261202", "Revert \"feat: login\""]);
        f.run(&["merge", "--no-ff", "-m", "Merge branch main", "main"]);
        let head = f.run(&["rev-parse", "HEAD"]);
        assert!(read(&f, &base, &head, "main").commits.is_empty());
        f.run(&["switch", "main"]);
        commits(&f, &["feat: e", "feat: f", "feat: g", "feat: h"]);
        f.run(&["update-ref", "refs/remotes/origin/main", "main"]);
        let found = read(&f, &base, &head, "main").commits;
        assert_eq!(found.iter().map(|commit| commit.title.as_str()).collect::<Vec<_>>(), ["update code"]);
        assert_eq!(found[0].id, f.run(&["rev-parse", ":/^update code"]));
        assert!(read(&f, &base, &head, "--output=x").commits.is_empty());
    }
}
