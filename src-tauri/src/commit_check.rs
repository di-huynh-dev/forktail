use crate::{
    repository::{git, git_command, inspect_repository},
    worktree::read_worktree_changes,
};
use serde::Serialize;
use std::{
    collections::{hash_map::DefaultHasher, HashMap, HashSet},
    fs,
    hash::{Hash, Hasher},
    io::{Read, Write},
    path::Path,
    process::Stdio,
    time::UNIX_EPOCH,
};

const KEY_FILE_LIMIT: u64 = 64 * 1024;
const READ_LIMIT: u64 = 64 * 1024 * 1024;
const LFS_CANDIDATE: u64 = 1024 * 1024;

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CheckedFile {
    pub path: String,
    pub original_path: Option<String>,
    pub status: String,
    pub size: Option<u64>,
    pub private_key: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitCheck {
    pub snapshot: String,
    pub complete: bool,
    pub files: Vec<CheckedFile>,
}

struct StagedFile {
    path: String,
    original_path: Option<String>,
    status: &'static str,
    blob: Option<String>,
}

fn failed(detail: impl std::fmt::Display) -> String {
    app_error!("commitCheck.error.failed", detail = detail)
}

fn fingerprint(value: impl Hash) -> String {
    let mut hasher = DefaultHasher::new();
    value.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

fn read(root: &Path, args: &[&str]) -> Result<Vec<u8>, String> {
    let output = git(root, args)?;
    if !output.status.success() {
        return Err(failed(String::from_utf8_lossy(&output.stderr).trim()));
    }
    Ok(output.stdout)
}

fn read_with_input(root: &Path, args: &[&str], input: String) -> Result<Vec<u8>, String> {
    let mut child = git_command(root)
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(failed)?;
    let mut stdin = child.stdin.take().ok_or_else(|| failed("stdin"))?;
    let writer = std::thread::spawn(move || stdin.write_all(input.as_bytes()));
    let output = child.wait_with_output().map_err(failed)?;
    let written = writer.join().map_err(|_| failed("stdin"))?;
    if !output.status.success() {
        return Err(failed(output.status));
    }
    written.map_err(failed)?;
    Ok(output.stdout)
}

fn is_private_key(bytes: &[u8]) -> bool {
    bytes
        .split(|byte| *byte == b'\n')
        .map(|line| line.trim_ascii())
        .any(|line| line.starts_with(b"-----BEGIN ") && line.ends_with(b"PRIVATE KEY-----"))
}

fn staged_diff(root: &Path, amend: bool) -> Result<Vec<u8>, String> {
    let mut args = vec!["diff", "--cached", "--raw", "-z", "--no-abbrev", "-M", "--no-ext-diff"];
    let base = if amend {
        let parent = git(root, &["rev-parse", "--verify", "--quiet", "HEAD^"])?;
        if parent.status.success() {
            parent.stdout
        } else {
            read_with_input(root, &["hash-object", "-t", "tree", "--stdin"], String::new())?
        }
    } else {
        Vec::new()
    };
    let base = String::from_utf8_lossy(&base).trim().to_owned();
    if !base.is_empty() {
        args.push(&base);
    }
    args.push("--");
    read(root, &args)
}

pub(crate) fn staged_snapshot(root: &Path, amend: bool) -> Result<String, String> {
    let head = inspect_repository(root)?.head;
    Ok(fingerprint((head, staged_diff(root, amend)?)))
}

fn staged_files(raw: &[u8]) -> Result<Vec<StagedFile>, String> {
    let text = std::str::from_utf8(raw).map_err(failed)?;
    let mut fields = text.split('\0');
    let mut files = Vec::new();
    while let Some(header) = fields.next().filter(|header| !header.is_empty()) {
        let columns: Vec<&str> = header.trim_start_matches(':').split(' ').collect();
        let [_, mode, _, blob, code] = columns[..] else {
            return Err(failed("diff --raw"));
        };
        let mut next = || fields.next().map(str::to_owned).ok_or_else(|| failed("diff --raw"));
        let first = next()?;
        let (path, original_path) = if code.starts_with(['R', 'C']) {
            (next()?, Some(first))
        } else {
            (first, None)
        };
        let status = match code.as_bytes().first() {
            Some(b'A' | b'C') => "added",
            Some(b'D') => "deleted",
            Some(b'R') => "renamed",
            _ => "modified",
        };
        files.push(StagedFile {
            path,
            original_path,
            status,
            blob: (status != "deleted" && mode != "160000").then(|| blob.to_owned()),
        });
    }
    Ok(files)
}

fn within_limit(sizes: impl Iterator<Item = (String, u64)>) -> (Vec<String>, bool) {
    let mut total = 0;
    let mut complete = true;
    let mut kept = Vec::new();
    for (item, size) in sizes.filter(|(_, size)| *size <= KEY_FILE_LIMIT) {
        total += size;
        if total > READ_LIMIT {
            complete = false;
            break;
        }
        kept.push(item);
    }
    (kept, complete)
}

fn blob_sizes(root: &Path, blobs: &[&str]) -> Result<HashMap<String, u64>, String> {
    if blobs.is_empty() {
        return Ok(HashMap::new());
    }
    let output = read_with_input(root, &["cat-file", "--batch-check"], blobs.join("\n") + "\n")?;
    Ok(String::from_utf8_lossy(&output)
        .lines()
        .filter_map(|line| {
            let mut columns = line.split(' ');
            let id = columns.next()?.to_owned();
            let size = columns.nth(1)?.parse().ok()?;
            Some((id, size))
        })
        .collect())
}

fn key_blobs(root: &Path, blobs: Vec<String>) -> Result<HashSet<String>, String> {
    if blobs.is_empty() {
        return Ok(HashSet::new());
    }
    let output = read_with_input(root, &["cat-file", "--batch"], blobs.join("\n") + "\n")?;
    let mut rest = output.as_slice();
    let mut keys = HashSet::new();
    while let Some(end) = rest.iter().position(|byte| *byte == b'\n') {
        let header = String::from_utf8_lossy(&rest[..end]).into_owned();
        rest = &rest[end + 1..];
        let mut columns = header.split(' ');
        let id = columns.next().unwrap_or_default();
        let Some(size) = columns.nth(1).and_then(|size| size.parse::<usize>().ok()) else {
            continue;
        };
        let content = rest.get(..size).ok_or_else(|| failed("cat-file"))?;
        if is_private_key(content) {
            keys.insert(id.to_owned());
        }
        rest = rest.get(size + 1..).unwrap_or_default();
    }
    Ok(keys)
}

fn check_staged(root: &Path, amend: bool) -> Result<CommitCheck, String> {
    let head = inspect_repository(root)?.head;
    let raw = staged_diff(root, amend)?;
    let files = staged_files(&raw)?;
    let mut seen = HashSet::new();
    let blobs: Vec<&str> = files
        .iter()
        .filter_map(|file| file.blob.as_deref())
        .filter(|blob| seen.insert(*blob))
        .collect();
    let sizes = blob_sizes(root, &blobs)?;
    let (small, within) =
        within_limit(blobs.iter().filter_map(|blob| Some(((*blob).to_owned(), *sizes.get(*blob)?))));
    let keys = key_blobs(root, small)?;
    Ok(CommitCheck {
        snapshot: fingerprint((head, &raw)),
        complete: within && sizes.len() == blobs.len(),
        files: files
            .into_iter()
            .map(|file| CheckedFile {
                size: file.blob.as_ref().and_then(|blob| sizes.get(blob).copied()),
                private_key: file.blob.as_ref().is_some_and(|blob| keys.contains(blob)),
                path: file.path,
                original_path: file.original_path,
                status: file.status.to_owned(),
            })
            .collect(),
    })
}

fn lfs_paths(root: &Path, paths: &[&str]) -> HashSet<String> {
    if paths.is_empty() {
        return HashSet::new();
    }
    let input = paths.join("\0") + "\0";
    let output = read_with_input(root, &["check-attr", "-z", "--stdin", "filter"], input).unwrap_or_default();
    let text = String::from_utf8_lossy(&output).into_owned();
    let fields: Vec<&str> = text.split('\0').collect();
    fields
        .chunks_exact(3)
        .filter(|record| record[2] == "lfs")
        .map(|record| record[0].to_owned())
        .collect()
}

fn check_all(root: &Path) -> Result<CommitCheck, String> {
    let head = inspect_repository(root)?.head;
    let changes = read_worktree_changes(root)?;
    let mut seen = HashSet::new();
    let changed: Vec<_> = changes
        .unstaged
        .into_iter()
        .chain(changes.staged)
        .filter(|file| seen.insert(file.path.clone()))
        .collect();
    let mut complete = true;
    let mut state = Vec::new();
    let mut files = Vec::new();
    for file in changed {
        let mut size = None;
        let mut modified = None;
        if file.status != "deleted" {
            match fs::symlink_metadata(root.join(&file.path)) {
                Ok(details) if details.is_file() => {
                    size = Some(details.len());
                    modified = details
                        .modified()
                        .ok()
                        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
                        .map(|time| time.as_nanos());
                }
                Ok(_) => (),
                Err(_) => complete = false,
            }
        }
        state.push((file.path.clone(), file.status.clone(), size, modified));
        files.push(CheckedFile {
            path: file.path,
            original_path: file.original_path,
            status: match file.status.as_str() {
                "untracked" | "copied" => "added".into(),
                "typechanged" => "modified".into(),
                _ => file.status,
            },
            size,
            private_key: false,
        });
    }
    let (small, within) = within_limit(files.iter().filter_map(|file| Some((file.path.clone(), file.size?))));
    let small: HashSet<String> = small.into_iter().collect();
    for file in files.iter_mut().filter(|file| small.contains(&file.path)) {
        let mut content = Vec::new();
        match fs::File::open(root.join(&file.path))
            .and_then(|opened| opened.take(KEY_FILE_LIMIT).read_to_end(&mut content))
        {
            Ok(_) => file.private_key = is_private_key(&content),
            Err(_) => complete = false,
        }
    }
    let large: Vec<&str> = files
        .iter()
        .filter(|file| file.size.is_some_and(|size| size >= LFS_CANDIDATE))
        .map(|file| file.path.as_str())
        .collect();
    let stored_elsewhere = lfs_paths(root, &large);
    for file in files.iter_mut().filter(|file| stored_elsewhere.contains(&file.path)) {
        file.size = None;
    }
    Ok(CommitCheck {
        snapshot: fingerprint((head, state)),
        complete: complete && within,
        files,
    })
}

pub fn check(path: &Path, amend_head: Option<&str>, stage_all: bool) -> Result<CommitCheck, String> {
    let repository = inspect_repository(path)?;
    if repository.bare {
        return Err(app_error!("commit.error.bareNoChanges"));
    }
    let root = Path::new(&repository.path);
    if amend_head.is_some() && repository.head.as_deref() != amend_head {
        return Err(app_error!("commitForm.error.headChanged"));
    }
    if stage_all {
        check_all(root)
    } else {
        check_staged(root, amend_head.is_some())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{commit, test_support::Fixture};

    const KEY: &str = concat!("-----BEGIN OPENSSH PRIVATE ", "KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----\n");

    fn listed(check: &CommitCheck) -> Vec<(&str, &str)> {
        let mut files: Vec<_> = check
            .files
            .iter()
            .map(|file| (file.path.as_str(), file.status.as_str()))
            .collect();
        files.sort_unstable();
        files
    }

    #[test]
    fn only_staged_content_is_checked_and_statuses_are_told_apart() {
        let f = Fixture::new("commit-check-staged");
        f.write("kept", "one\n");
        f.write("gone", "gone\n");
        f.write("old name", "a long enough text to be found again\n");
        f.commit("base");
        f.write("kept", "two\n");
        f.write("deploy", KEY);
        f.run(&["mv", "old name", "new name"]);
        f.run(&["rm", "-q", "gone"]);
        f.run(&["add", "kept", "deploy"]);
        f.write(".env", "TOKEN=not staged\n");
        f.write("kept", "three, not staged\n");
        let found = check(&f.0, None, false).unwrap();
        assert!(found.complete);
        assert_eq!(
            listed(&found),
            [("deploy", "added"), ("gone", "deleted"), ("kept", "modified"), ("new name", "renamed")]
        );
        let file = |path: &str| found.files.iter().find(|file| file.path == path).unwrap();
        assert!(file("deploy").private_key);
        assert!(!file("kept").private_key);
        assert_eq!(file("kept").size, Some(4));
        assert_eq!(file("gone").size, None);
        assert_eq!(file("new name").original_path.as_deref(), Some("old name"));
    }

    #[test]
    fn everything_is_checked_before_stage_all_and_the_index_stays_as_it_was() {
        let f = Fixture::new("commit-check-all");
        f.write("kept", "one\n");
        f.write("gone", "gone\n");
        f.commit("base");
        f.write("kept", "two\n");
        fs::create_dir(f.0.join("nested")).unwrap();
        f.write("nested/id", KEY);
        fs::remove_file(f.0.join("gone")).unwrap();
        let index = fs::read(f.0.join(".git/index")).unwrap();
        let found = check(&f.0, None, true).unwrap();
        assert_eq!(listed(&found), [("gone", "deleted"), ("kept", "modified"), ("nested/id", "added")]);
        assert!(found.files.iter().any(|file| file.path == "nested/id" && file.private_key));
        assert_eq!(fs::read(f.0.join(".git/index")).unwrap(), index);
        assert_eq!(check(&f.0, None, true).unwrap().snapshot, found.snapshot);
        f.write("kept", "three\n");
        assert_ne!(check(&f.0, None, true).unwrap().snapshot, found.snapshot);
    }

    #[test]
    fn amending_checks_the_whole_commit_even_the_first_one() {
        let f = Fixture::new("commit-check-amend");
        f.write("first", "one\n");
        let root = f.commit("first");
        assert_eq!(listed(&check(&f.0, Some(&root), false).unwrap()), [("first", "added")]);
        f.write("second", "two\n");
        let head = f.commit("second");
        f.write("third", "three\n");
        f.run(&["add", "third"]);
        assert_eq!(listed(&check(&f.0, None, false).unwrap()), [("third", "added")]);
        assert_eq!(
            listed(&check(&f.0, Some(&head), false).unwrap()),
            [("second", "added"), ("third", "added")]
        );
        assert!(check(&f.0, Some(&root), false).is_err());
    }

    #[test]
    fn a_commit_stops_when_the_staged_content_is_not_the_checked_one() {
        let f = Fixture::new("commit-check-snapshot");
        f.write("file", "one\n");
        f.run(&["add", "file"]);
        let seen = check(&f.0, None, false).unwrap().snapshot;
        f.write("file", "two\n");
        f.run(&["add", "file"]);
        let error = commit::create_commit(&f.0, "first", "", false, Some(&seen)).unwrap_err();
        assert!(error.contains("commit.error.changedSinceCheck"));
        assert!(inspect_repository(&f.0).unwrap().head.is_none());
        let seen = check(&f.0, None, false).unwrap().snapshot;
        commit::create_commit(&f.0, "first", "", false, Some(&seen)).unwrap();
        assert_eq!(f.run(&["show", "HEAD:file"]), "two");
    }

    #[test]
    fn a_certificate_or_a_mention_of_a_key_is_not_a_private_key() {
        assert!(is_private_key(KEY.as_bytes()));
        assert!(is_private_key(KEY.replace('\n', "\r\n").as_bytes()));
        assert!(!is_private_key(b"-----BEGIN CERTIFICATE-----\nabc\n"));
        assert!(!is_private_key(b"const marker = \"-----BEGIN PRIVATE KEY-----\";\n"));
    }

    #[test]
    fn files_kept_in_lfs_have_no_size_of_their_own() {
        let f = Fixture::new("commit-check-lfs");
        f.write(".gitattributes", "*.bin filter=lfs\n");
        f.write("a.bin", &"x".repeat(LFS_CANDIDATE as usize));
        f.write("b.dat", &"x".repeat(LFS_CANDIDATE as usize));
        let found = check(&f.0, None, true).unwrap();
        let size = |path: &str| found.files.iter().find(|file| file.path == path).unwrap().size;
        assert_eq!(size("a.bin"), None);
        assert_eq!(size("b.dat"), Some(LFS_CANDIDATE));
    }
}
