use crate::{
    pull::{LastFetch, fetch_time, overwrites_branches},
    repository::{common_dir, git, inspect_repository},
    sequencer::unfinished_operation,
    stash::{StashTime, stash_times},
};
use serde::Serialize;
use std::path::Path;

/// Summary status of a repository in the group view and the workspace.
#[derive(Debug, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GroupRepositoryStatus {
    pub path: String,
    pub root: Option<String>,
    pub common_dir: Option<String>,
    pub bare: bool,
    pub mirror: bool,
    pub branch: Option<String>,
    pub head: Option<String>,
    pub upstream: Option<String>,
    pub upstream_head: Option<String>,
    pub upstream_gone: bool,
    pub ahead: u32,
    pub behind: u32,
    pub changes: u32,
    pub untracked: u32,
    pub conflicts: u32,
    pub operation: Option<String>,
    pub last_fetch: Option<LastFetch>,
    pub shallow: bool,
    pub stashes: Vec<StashTime>,
    pub problem: Option<Problem>,
    pub error: Option<String>,
}

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Problem {
    Missing,
    NotRepository,
    Unreadable,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FoundRepository {
    pub name: String,
    pub path: String,
}

fn parse_status(path: &str, text: &str) -> GroupRepositoryStatus {
    let mut status = GroupRepositoryStatus {
        path: path.to_owned(),
        ..Default::default()
    };
    let mut compared = false;
    let mut fields = text.split('\0');
    while let Some(line) = fields.next() {
        if let Some(oid) = line.strip_prefix("# branch.oid ") {
            status.head = (oid != "(initial)").then(|| oid.to_owned());
        } else if let Some(head) = line.strip_prefix("# branch.head ") {
            status.branch = (head != "(detached)").then(|| head.to_owned());
        } else if let Some(upstream) = line.strip_prefix("# branch.upstream ") {
            status.upstream = Some(upstream.to_owned());
        } else if let Some(counts) = line.strip_prefix("# branch.ab ") {
            compared = true;
            for count in counts.split_whitespace() {
                if let Some(value) = count.strip_prefix('+') {
                    status.ahead = value.parse().unwrap_or(0);
                } else if let Some(value) = count.strip_prefix('-') {
                    status.behind = value.parse().unwrap_or(0);
                }
            }
        } else if line.starts_with("u ") {
            status.conflicts += 1;
            status.changes += 1;
        } else if line.starts_with("? ") {
            status.untracked += 1;
            status.changes += 1;
        } else if line.starts_with("1 ") {
            status.changes += 1;
        } else if line.starts_with("2 ") {
            fields.next();
            status.changes += 1;
        }
    }
    status.upstream_gone = status.upstream.is_some() && status.head.is_some() && !compared;
    status
}

fn same_folder(path: &str, root: &str) -> bool {
    match (Path::new(path).canonicalize(), Path::new(root).canonicalize()) {
        (Ok(path), Ok(root)) => path == root,
        _ => true,
    }
}

fn unreadable(path: &str, error: String) -> GroupRepositoryStatus {
    let folder = Path::new(path);
    let problem = match folder.try_exists() {
        Ok(false) => Problem::Missing,
        Ok(true) if !folder.is_dir() => Problem::NotRepository,
        Ok(true) if !folder.ancestors().any(|parent| parent.join(".git").exists()) => {
            Problem::NotRepository
        }
        _ => Problem::Unreadable,
    };
    GroupRepositoryStatus {
        path: path.to_owned(),
        problem: Some(problem),
        error: Some(error),
        ..Default::default()
    }
}

pub fn read_group_status(path: &str) -> GroupRepositoryStatus {
    let repository = match inspect_repository(Path::new(path)) {
        Ok(repository) => repository,
        Err(error) => return unreadable(path, error),
    };
    if !repository.bare && !same_folder(path, &repository.path) {
        return GroupRepositoryStatus {
            path: path.to_owned(),
            problem: Some(Problem::NotRepository),
            error: Some(app_error!("repository.error.insideAnother", path = repository.path)),
            ..Default::default()
        };
    }
    let git_dir = Path::new(&repository.git_dir);
    let common = common_dir(git_dir).to_string_lossy().into_owned();
    if repository.bare {
        return GroupRepositoryStatus {
            path: path.to_owned(),
            common_dir: Some(common),
            bare: true,
            branch: repository.branch,
            head: repository.head,
            last_fetch: fetch_time(git_dir),
            root: Some(repository.path),
            ..Default::default()
        };
    }
    let root = Path::new(&repository.path);
    let output = match git(
        root,
        &[
            "status",
            "--porcelain=v2",
            "--branch",
            "-z",
            "--untracked-files=all",
        ],
    ) {
        Ok(output) if output.status.success() => output,
        Ok(output) => return unreadable(path, String::from_utf8_lossy(&output.stderr).trim().to_owned()),
        Err(error) => return unreadable(path, error),
    };
    let mut status = parse_status(path, &String::from_utf8_lossy(&output.stdout));
    if status.behind > 0 {
        status.upstream_head = git(root, &["rev-parse", "--verify", "--quiet", "@{upstream}^{commit}"])
            .ok()
            .filter(|output| output.status.success())
            .map(|output| String::from_utf8_lossy(&output.stdout).trim().to_owned());
    }
    status.mirror = overwrites_branches(root);
    status.operation = unfinished_operation(git_dir).map(str::to_owned);
    status.last_fetch = fetch_time(git_dir);
    status.root = Some(repository.path.clone());
    status.shallow = Path::new(&common).join("shallow").exists();
    status.stashes = stash_times(root, Path::new(&common));
    status.common_dir = Some(common);
    status
}

/// Repositories directly inside a folder (the folder itself included), sorted by name.
/// Does not descend past the first level, so a folder of microservices is read in no time.
pub fn find_repositories(folder: &Path) -> Result<Vec<FoundRepository>, String> {
    let folder = crate::repository::canonical(folder)
        .map_err(|error| app_error!("groups.error.folderInaccessible", path = folder.display(), error = error))?;
    let mut found = Vec::new();
    let mut add = |path: &Path| {
        if path.join(".git").exists() {
            found.push(FoundRepository {
                name: path
                    .file_name()
                    .map(|name| name.to_string_lossy().into_owned())
                    .unwrap_or_else(|| path.to_string_lossy().into_owned()),
                path: path.to_string_lossy().into_owned(),
            });
        }
    };
    add(&folder);
    let entries = std::fs::read_dir(&folder).map_err(|error| {
        app_error!("groups.error.folderReadFailed", path = folder.display(), error = error)
    })?;
    let mut children: Vec<_> = entries
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.is_dir()
                && !path
                    .file_name()
                    .is_some_and(|name| name.to_string_lossy().starts_with('.'))
        })
        .collect();
    children.sort_by_key(|path| {
        path.file_name()
            .map(|name| name.to_string_lossy().to_lowercase())
    });
    for child in children {
        add(&child);
    }
    Ok(found)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::Fixture;
    use std::{fs, path::PathBuf};

    #[test]
    fn parses_branch_counts_and_changes() {
        let text = "# branch.oid abc\0# branch.head feat/x\0# branch.upstream origin/feat/x\0# branch.ab +2 -3\01 .M N... 100644 100644 100644 a b src/a.ts\0? nuovo.txt\0u UU N... 1 2 3 4 a b c conflitto.txt\0";
        let status = parse_status("/r", text);
        assert_eq!(status.branch.as_deref(), Some("feat/x"));
        assert_eq!(status.upstream.as_deref(), Some("origin/feat/x"));
        assert_eq!((status.ahead, status.behind), (2, 3));
        assert_eq!((status.changes, status.conflicts), (3, 1));
        let detached = parse_status("/r", "# branch.oid abc\0# branch.head (detached)\0");
        assert_eq!(detached.branch, None);
        assert_eq!(detached.upstream, None);
    }

    #[test]
    fn the_old_name_of_a_renamed_file_is_not_another_change() {
        for old in ["1 Intro.md", "u notes.md", "? open.md", "2 Plan.md"] {
            let text = format!("# branch.oid abc\02 R. N... 100644 100644 100644 a a R100 new.md\0{old}\0? other.md\0");
            let status = parse_status("/r", &text);
            assert_eq!((status.changes, status.conflicts, status.untracked), (2, 0, 1), "{old}");
        }
    }

    #[test]
    fn tells_a_deleted_upstream_from_an_up_to_date_one() {
        let tracked = parse_status(
            "/r",
            "# branch.oid abc\0# branch.head dev\0# branch.upstream origin/dev\0# branch.ab +0 -0\0? new.txt\0",
        );
        assert_eq!(tracked.upstream.as_deref(), Some("origin/dev"));
        assert!(!tracked.upstream_gone);
        assert_eq!(tracked.head.as_deref(), Some("abc"));
        assert_eq!((tracked.changes, tracked.untracked), (1, 1));
        let gone = parse_status(
            "/r",
            "# branch.oid abc\0# branch.head dev\0# branch.upstream origin/dev\0",
        );
        assert_eq!(gone.upstream.as_deref(), Some("origin/dev"));
        assert!(gone.upstream_gone);
        let unborn = parse_status("/r", "# branch.oid (initial)\0# branch.head main\0");
        assert_eq!(unborn.head, None);
        assert!(!unborn.upstream_gone);
    }

    #[test]
    fn a_repository_without_commits_does_not_report_a_deleted_upstream() {
        let status = parse_status(
            "/r",
            "# branch.oid (initial)\0# branch.head main\0# branch.upstream origin/main\0",
        );
        assert_eq!(status.upstream.as_deref(), Some("origin/main"));
        assert!(!status.upstream_gone);
    }

    #[test]
    fn names_the_operation_left_unfinished_and_the_real_folder() {
        let f = Fixture::new("workspace");
        f.write("file.txt", "base\n");
        f.commit("Base");
        f.run(&["checkout", "-b", "other"]);
        f.write("file.txt", "other\n");
        f.commit("Other");
        f.run(&["checkout", "main"]);
        f.write("file.txt", "main\n");
        f.commit("Main");
        let path = f.0.to_string_lossy().into_owned();
        let idle = read_group_status(&path);
        assert_eq!((idle.operation, idle.conflicts), (None, 0));
        assert!(!git(&f.0, &["merge", "other"]).unwrap().status.success());
        let merging = read_group_status(&path);
        assert_eq!(merging.operation.as_deref(), Some("merge"));
        assert_eq!(merging.conflicts, 1);
        let linked = f.0.with_extension("tree");
        f.run(&["merge", "--abort"]);
        f.run(&["worktree", "add", linked.to_str().unwrap(), "other"]);
        let tree = read_group_status(&linked.to_string_lossy());
        let main = read_group_status(&path);
        assert_eq!(tree.branch.as_deref(), Some("other"));
        assert_ne!(tree.root, main.root);
        assert_eq!(
            main.root.as_deref().map(Path::new),
            Some(Path::new(&f.run(&["rev-parse", "--show-toplevel"])))
        );
        fs::remove_dir_all(&linked).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn the_same_folder_through_a_link_has_the_same_root() {
        let f = Fixture::new("workspace-link");
        f.commit("Base");
        let link = f.0.with_extension("link");
        std::os::unix::fs::symlink(&f.0, &link).unwrap();
        let direct = read_group_status(&f.0.to_string_lossy());
        let linked = read_group_status(&link.to_string_lossy());
        fs::remove_file(&link).unwrap();
        assert!(direct.root.is_some());
        assert_eq!(direct.root, linked.root);
        assert_ne!(direct.path, linked.path);
    }

    #[test]
    fn a_folder_inside_another_repository_is_not_that_repository() {
        let f = Fixture::new("workspace-nested");
        f.commit("Base");
        let nested = f.0.join("packages/lost");
        fs::create_dir_all(&nested).unwrap();
        let status = read_group_status(&nested.to_string_lossy());
        assert_eq!(status.problem, Some(Problem::NotRepository));
        assert_eq!((status.branch, status.root), (None, None));
        assert!(status.error.is_some());
    }

    #[test]
    fn counts_new_files_like_the_repository_view() {
        let f = Fixture::new("workspace-untracked");
        f.commit("Base");
        fs::create_dir_all(f.0.join("new/deep")).unwrap();
        for name in ["new/one.txt", "new/two.txt", "new/deep/three.txt"] {
            fs::write(f.0.join(name), "x").unwrap();
        }
        let status = read_group_status(&f.0.to_string_lossy());
        assert_eq!((status.changes, status.untracked), (3, 3));
    }

    #[test]
    fn explains_why_a_repository_cannot_be_read() {
        let f = Fixture::new("workspace-problems");
        let missing = read_group_status(&f.0.join("moved").to_string_lossy());
        assert_eq!(missing.problem, Some(Problem::Missing));
        assert!(missing.error.is_some());
        let plain = std::env::temp_dir().join(format!("forktail-plain-{}", std::process::id()));
        fs::create_dir_all(&plain).unwrap();
        let folder = read_group_status(&plain.to_string_lossy());
        fs::remove_dir_all(&plain).unwrap();
        assert_eq!(folder.problem, Some(Problem::NotRepository));
        let file = f.0.join("file.txt");
        fs::write(&file, "x").unwrap();
        assert_eq!(read_group_status(&file.to_string_lossy()).problem, Some(Problem::NotRepository));
        let bare = f.0.join("bare.git");
        crate::repository::git(&f.0, &["init", "--bare", "--initial-branch=main", bare.to_str().unwrap()]).unwrap();
        let status = read_group_status(&bare.to_string_lossy());
        assert!(status.bare);
        assert_eq!((status.problem, status.error), (None, None));
        assert_eq!(status.branch.as_deref(), Some("main"));
    }

    #[cfg(unix)]
    #[test]
    fn a_folder_that_may_not_be_read_is_not_reported_as_moved() {
        use std::os::unix::fs::PermissionsExt;
        let f = Fixture::new("workspace-locked");
        let locked = f.0.join("locked");
        fs::create_dir_all(locked.join("project")).unwrap();
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o000)).unwrap();
        let status = read_group_status(&locked.join("project").to_string_lossy());
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
        assert_eq!(status.problem, Some(Problem::Unreadable));
    }

    #[test]
    fn a_shallow_clone_and_its_stashes_are_reported_for_every_worktree() {
        let f = Fixture::new("health");
        f.write("a.txt", "one");
        f.commit("base");
        assert!(!read_group_status(&f.0.to_string_lossy()).shallow);
        f.write("a.txt", "two");
        f.run(&["stash", "push", "-qm", "work"]);
        fs::write(f.0.join(".git/shallow"), f.run(&["rev-parse", "HEAD"])).unwrap();
        let status = read_group_status(&f.0.to_string_lossy());
        assert!(status.shallow);
        assert_eq!(status.stashes.len(), 1);
        assert!(status.stashes[0].created_at.is_some());
    }

    #[test]
    fn worktrees_of_one_repository_share_the_common_folder_and_the_last_fetch() {
        let f = Fixture::new("workspace-shared");
        f.commit("Base");
        let linked = f.0.with_extension("tree");
        f.run(&["worktree", "add", "-b", "other", linked.to_str().unwrap()]);
        let read = |folder: &Path| read_group_status(&folder.to_string_lossy());
        assert_eq!((read(&f.0).last_fetch, read(&linked).last_fetch), (None, None));
        fs::write(f.0.join(".git/FETCH_HEAD"), "abc\t\tbranch 'main' of example\n").unwrap();
        let (main, tree) = (read(&f.0), read(&linked));
        let alone = Fixture::new("workspace-alone");
        alone.commit("Base");
        let separate = read(&alone.0);
        let tree_git_dir = PathBuf::from(inspect_repository(&linked).unwrap().git_dir);
        fs::write(tree_git_dir.join("FETCH_HEAD"), "").unwrap();
        let later = fs::File::options().write(true).open(tree_git_dir.join("FETCH_HEAD")).unwrap();
        later.set_modified(std::time::SystemTime::now() + std::time::Duration::from_secs(60)).unwrap();
        let (after_main, after_tree) = (read(&f.0), read(&linked));
        fs::remove_dir_all(&linked).unwrap();
        assert!(main.common_dir.is_some());
        assert_eq!(main.common_dir, tree.common_dir);
        assert_ne!(main.common_dir, separate.common_dir);
        assert!(main.last_fetch.is_some_and(|fetch| !fetch.failed));
        assert_eq!(main.last_fetch, tree.last_fetch);
        assert!(after_main.last_fetch.is_some_and(|fetch| fetch.failed));
        assert_eq!(after_main.last_fetch, after_tree.last_fetch);
    }

    #[test]
    fn a_failed_fetch_is_not_a_recent_fetch() {
        let f = Fixture::new("workspace-fetch");
        f.commit("Base");
        let path = f.0.to_string_lossy().into_owned();
        assert_eq!(read_group_status(&path).last_fetch, None);
        f.run(&["remote", "add", "origin", f.0.join("nowhere").to_str().unwrap()]);
        assert!(crate::pull::fetch_remotes(&f.0, None, false).is_err());
        let failed = read_group_status(&path).last_fetch.unwrap();
        assert!(failed.failed);
        fs::write(f.0.join(".git/FETCH_HEAD"), "abc\t\tbranch 'main' of example\n").unwrap();
        assert!(!read_group_status(&path).last_fetch.unwrap().failed);
    }

    #[test]
    fn reads_status_and_finds_child_repositories() {
        let parent = Fixture::new("groups");
        let child = parent.0.join("servizio-b");
        std::fs::create_dir(&child).unwrap();
        crate::repository::git(&child, &["init", "--initial-branch=main"]).unwrap();
        std::fs::create_dir(parent.0.join("non-repo")).unwrap();
        std::fs::create_dir(parent.0.join(".nascosta")).unwrap();
        std::fs::write(parent.0.join("file.txt"), "x").unwrap();
        let found = find_repositories(&parent.0).unwrap();
        assert_eq!(
            found
                .iter()
                .map(|repo| repo.name.as_str())
                .collect::<Vec<_>>()[1..],
            ["servizio-b"]
        );
        let status = read_group_status(&parent.0.to_string_lossy());
        assert_eq!(status.branch.as_deref(), Some("main"));
        assert_eq!(status.error, None);
        assert!(status.changes >= 1);
        assert!(read_group_status("/percorso/inesistente").error.is_some());
    }
}
