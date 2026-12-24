use super::{
    files::Held,
    patch::{Hunk, Kind},
    secrets::mask,
};
use std::fmt::Write;

pub(crate) const FILE_LIMIT: usize = 80_000;
const SERVER_CONTEXT: usize = 3;

#[derive(Debug, PartialEq)]
pub(crate) struct Shown {
    pub new: u32,
    pub text: String,
    pub commentable: bool,
}

#[derive(Debug, PartialEq)]
pub(crate) struct FileText {
    pub path: String,
    pub text: String,
    pub lines: Vec<Shown>,
    pub masked: usize,
}

pub(crate) fn file_text(
    path: &str,
    original: Option<&str>,
    status: &str,
    hunks: &[Hunk],
) -> Result<FileText, Held> {
    if hunks.is_empty() {
        return Err(Held::Unchanged);
    }
    let quoted = |text: &str| serde_json::Value::from(text).to_string();
    let mut text = format!("<file path={}", quoted(path));
    if let Some(original) = original {
        let _ = write!(text, " from={}", quoted(original));
    }
    let _ = writeln!(text, " status={}>", quoted(status));
    let mut lines = Vec::new();
    let mut masked = 0;
    for hunk in hunks {
        let raw: Vec<&str> = hunk.iter().map(|line| line.text.as_str()).collect();
        let (clean, hits) = mask(&raw.join("\n"));
        masked += hits.len();
        text.push_str("@@\n");
        for (index, (line, clean)) in hunk.iter().zip(clean.split('\n')).enumerate() {
            let sign = match line.kind {
                Kind::Added => '+',
                Kind::Removed => '-',
                Kind::Context => ' ',
            };
            let number = line.new.map(|number| number.to_string()).unwrap_or_default();
            let _ = writeln!(text, "{number:>5} {sign} {clean}");
            let near = &hunk[index.saturating_sub(SERVER_CONTEXT)..hunk.len().min(index + SERVER_CONTEXT + 1)];
            if let Some(new) = line.new {
                let commentable = near.iter().any(|line| line.kind != Kind::Context);
                lines.push(Shown { new, text: clean.trim().to_owned(), commentable });
            }
        }
    }
    text.push_str("</file>\n");
    if text.chars().count() > FILE_LIMIT {
        return Err(Held::TooLarge);
    }
    Ok(FileText { path: path.to_owned(), text, lines, masked })
}

pub(crate) fn parts(files: &[(&str, usize)], limit: usize) -> Vec<Vec<usize>> {
    let mut folders: Vec<(&str, Vec<usize>)> = Vec::new();
    for (index, (path, _)) in files.iter().enumerate() {
        let folder = path.rsplit_once('/').map_or("", |(folder, _)| folder);
        match folders.iter_mut().find(|(known, _)| *known == folder) {
            Some((_, group)) => group.push(index),
            None => folders.push((folder, vec![index])),
        }
    }
    let size = |group: &[usize]| group.iter().map(|&index| files[index].1).sum::<usize>();
    let mut parts: Vec<Vec<usize>> = Vec::new();
    let mut add = |group: &[usize]| match parts.last_mut().filter(|part| size(part) + size(group) <= limit) {
        Some(part) => part.extend(group),
        None => parts.push(group.to_vec()),
    };
    for (_, group) in folders {
        if size(&group) <= limit {
            add(&group);
        } else {
            group.iter().for_each(|&index| add(&[index]));
        }
    }
    parts
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::review::patch::parse;

    fn text(patch: &str) -> FileText {
        file_text("src/a.ts", None, "modified", &parse(patch)).unwrap()
    }

    #[test]
    fn every_new_line_carries_its_number_and_removed_lines_carry_none() {
        let file = text("@@ -10,3 +10,3 @@\n const a = 1;\n-const c = 3;\n+const b: any = 2;\n }\n@@ -90,0 +91 @@\n+last\n");
        assert_eq!(
            file.text,
            "<file path=\"src/a.ts\" status=\"modified\">\n@@\n   10   const a = 1;\n      - const c = 3;\n   11 + const b: any = 2;\n   12   }\n@@\n   91 + last\n</file>\n"
        );
        assert_eq!(file.lines.iter().map(|line| line.new).collect::<Vec<_>>(), [10, 11, 12, 91]);
        assert_eq!(file.lines[1].text, "const b: any = 2;");
        assert_eq!(file.masked, 0);
    }

    #[test]
    fn secrets_are_masked_on_every_kind_of_line_without_moving_the_numbers() {
        let key = |end: &str| ["ghp_", "abcdefghijklmnopqrstuvwxyz01234567", end].concat();
        let (old, new, near) = (key("aa"), key("bb"), key("cc"));
        let begin = ["-----BEGIN RSA ", "PRIVATE KEY-----"].concat();
        let end = ["-----END RSA ", "PRIVATE KEY-----"].concat();
        let file = text(&format!(
            "@@ -1,3 +1,6 @@\n const near = \"{near}\";\n-const a = \"{old}\";\n+const a = \"{new}\";\n+{begin}\n+MIIEpAIBAAKCAQEA\n+{end}\n after\n"
        ));
        for secret in [&old, &new, &near, &"MIIEpAIBAAKCAQEA".to_owned()] {
            assert!(!file.text.contains(secret.as_str()), "{}", file.text);
        }
        assert!(file.lines.iter().all(|line| !line.text.contains(&new)));
        assert_eq!(file.masked, 4);
        assert_eq!(file.lines.last().map(|line| (line.new, line.text.as_str())), Some((6, "after")));
    }

    #[test]
    fn only_lines_the_server_shows_can_carry_a_comment() {
        let context = |from: u32, to: u32| (from..=to).map(|line| format!(" line {line}\n")).collect::<String>();
        let file = text(&format!("@@ -1,16 +1,17 @@\n{}+new\n{}", context(1, 8), context(9, 16)));
        let commentable: Vec<_> = file.lines.iter().filter(|line| line.commentable).map(|line| line.new).collect();
        assert_eq!(commentable, [6, 7, 8, 9, 10, 11, 12]);
    }

    #[test]
    fn a_file_without_lines_or_with_too_many_is_held_back() {
        assert_eq!(file_text("a.ts", Some("b.ts"), "renamed", &[]), Err(Held::Unchanged));
        let long = parse(&format!("@@ -0,0 +1 @@\n+{}\n", "a".repeat(FILE_LIMIT)));
        assert_eq!(file_text("a.ts", None, "added", &long), Err(Held::TooLarge));
        let renamed = file_text("a\"b.ts", Some("old.ts"), "renamed", &parse("@@ -1 +1 @@\n-a\n+b\n")).unwrap();
        assert!(renamed.text.starts_with("<file path=\"a\\\"b.ts\" from=\"old.ts\" status=\"renamed\">\n"));
    }

    #[test]
    fn files_of_one_folder_travel_together_while_they_fit() {
        let split = |files: &[(&str, usize)]| parts(files, 100);
        assert_eq!(split(&[("a/1", 40), ("a/2", 40), ("b/1", 30), ("b/2", 30)]), [vec![0, 1], vec![2, 3]]);
        assert_eq!(split(&[("a/1", 40), ("b/1", 30), ("a/2", 30)]), [vec![0, 2, 1]]);
        assert_eq!(split(&[("a/1", 60), ("a/2", 60), ("b/1", 20)]), [vec![0], vec![1, 2]]);
        assert_eq!(split(&[("a/1", 10), ("b/1", 100), ("c/1", 10)]), [vec![0], vec![1], vec![2]]);
        assert!(split(&[]).is_empty());
    }
}
