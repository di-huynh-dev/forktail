#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Kind {
    Context,
    Added,
    Removed,
}

#[derive(Debug, PartialEq)]
pub(crate) struct Line {
    pub kind: Kind,
    pub old: Option<u32>,
    pub new: Option<u32>,
    pub text: String,
}

pub(crate) type Hunk = Vec<Line>;

fn starts(header: &str) -> Option<(u32, u32)> {
    let mut ranges = header.strip_prefix("@@ -")?.split(' ');
    let start = |range: &str| range.split(',').next()?.parse().ok();
    Some((start(ranges.next()?)?, start(ranges.next()?.strip_prefix('+')?)?))
}

pub(crate) fn parse(patch: &str) -> Vec<Hunk> {
    let mut hunks: Vec<Hunk> = Vec::new();
    let (mut old, mut new) = (0, 0);
    for raw in patch.lines() {
        if let Some(start) = starts(raw) {
            (old, new) = start;
            hunks.push(Vec::new());
            continue;
        }
        let Some(hunk) = hunks.last_mut() else { continue };
        let kind = match raw.as_bytes().first() {
            Some(b'+') => Kind::Added,
            Some(b'-') => Kind::Removed,
            Some(b' ') => Kind::Context,
            _ => continue,
        };
        hunk.push(Line {
            kind,
            old: (kind != Kind::Added).then_some(old),
            new: (kind != Kind::Removed).then_some(new),
            text: raw[1..].into(),
        });
        old += u32::from(kind != Kind::Added);
        new += u32::from(kind != Kind::Removed);
    }
    hunks
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_both_sides_of_every_hunk() {
        let patch = "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1,3 +1,3 @@ function a()\n same\n--- old\n+++ new\n tail\n@@ -20 +20,2 @@\n-last\n\\ No newline at end of file\n+last\n+more\r\n";
        let hunks = parse(patch);
        let line = |kind, old, new, text: &str| Line { kind, old, new, text: text.into() };
        assert_eq!(
            hunks,
            [
                vec![
                    line(Kind::Context, Some(1), Some(1), "same"),
                    line(Kind::Removed, Some(2), None, "-- old"),
                    line(Kind::Added, None, Some(2), "++ new"),
                    line(Kind::Context, Some(3), Some(3), "tail"),
                ],
                vec![
                    line(Kind::Removed, Some(20), None, "last"),
                    line(Kind::Added, None, Some(20), "last"),
                    line(Kind::Added, None, Some(21), "more"),
                ],
            ]
        );
        assert!(parse("").is_empty());
        assert!(parse("diff --git a/a b/b\nsimilarity index 100%\n").is_empty());
    }
}
