use super::{
    material::{FileText, Shown},
    rules::RuleSet,
};
use serde::Serialize;
use serde_json::Value;

const CODE_LIMIT: usize = 240;
const REJECTED_LIMIT: usize = 300;
const PARTIAL_CODE: usize = 8;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct AiFinding {
    pub path: String,
    pub line: Option<u32>,
    pub code: String,
    pub set: String,
    pub rule: Option<String>,
    pub level: &'static str,
    pub comment: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Rejected {
    pub reason: &'static str,
    pub text: String,
}

pub(crate) struct Reader<'a> {
    files: Vec<&'a FileText>,
    sets: Vec<&'a RuleSet>,
    object: Object,
    rejected: Vec<Rejected>,
    understood: bool,
}

pub(crate) struct Outcome {
    pub rejected: Vec<Rejected>,
    pub understood: bool,
}

impl<'a> Reader<'a> {
    pub fn new(files: Vec<&'a FileText>, sets: Vec<&'a RuleSet>) -> Self {
        Self { files, sets, object: Object::default(), rejected: Vec::new(), understood: false }
    }

    pub fn push(&mut self, text: &str) -> Vec<AiFinding> {
        let mut found = Vec::new();
        for char in text.chars() {
            match self.object.add(char) {
                Step::More => {}
                Step::Broken(text) => self.reject("unreadable", &text),
                Step::Whole(text) => match serde_json::from_str::<Value>(&text) {
                    Ok(reply) if reply["none"].as_bool() == Some(true) => self.understood = true,
                    Ok(reply) => match self.finding(&reply) {
                        Ok(finding) => {
                            self.understood = true;
                            found.push(finding);
                        }
                        Err(reason) => self.reject(reason, &text),
                    },
                    Err(_) => self.reject("unreadable", &text),
                },
            }
        }
        found
    }

    fn reject(&mut self, reason: &'static str, text: &str) {
        self.rejected.push(Rejected { reason, text: text.chars().take(REJECTED_LIMIT).collect() });
    }

    fn finding(&self, reply: &Value) -> Result<AiFinding, &'static str> {
        let comment = reply["comment"].as_str().map(str::trim).filter(|comment| !comment.is_empty());
        let (Some(path), Some(comment)) = (reply["file"].as_str(), comment) else { return Err("unreadable") };
        let path = path.trim().trim_start_matches("./");
        let file = self.files.iter().find(|file| file.path == path).ok_or("file")?;
        let (set, rule) = self.rule(&reply["set"], &reply["rule"])?;
        let code = plain(reply["code"].as_str().unwrap_or_default().trim_start().trim_start_matches("+ "));
        let line = place(&file.lines, number(&reply["line"]), &code);
        let level = reply["level"].as_str().unwrap_or_default().to_ascii_lowercase();
        Ok(AiFinding {
            path: path.to_owned(),
            line: line.filter(|line| line.commentable).map(|line| line.new),
            code: line.map_or(code.as_str(), |line| line.text.as_str()).chars().take(CODE_LIMIT).collect(),
            set,
            rule,
            level: ["must", "should"].into_iter().find(|known| *known == level).unwrap_or("hint"),
            comment: harmless(comment),
        })
    }

    fn rule(&self, set: &Value, rule: &Value) -> Result<(String, Option<String>), &'static str> {
        let set = number(set).and_then(|index| self.sets.get((index as usize).checked_sub(1)?));
        let text = rule.as_str().map_or_else(|| number(rule).map(|code| code.to_string()).unwrap_or_default(), str::to_owned);
        let words: Vec<&str> = text
            .split(|char: char| !char.is_ascii_alphanumeric() && !"-_.".contains(char))
            .map(|word| word.trim_matches('.'))
            .filter(|word| !word.is_empty())
            .collect();
        for set in set.into_iter().chain(&self.sets) {
            let code = words.iter().find_map(|word| set.codes.iter().find(|code| code.eq_ignore_ascii_case(word)));
            if let Some(code) = code {
                return Ok((set.name.clone(), Some(code.clone())));
            }
        }
        if text.trim().is_empty() || set.is_some_and(|set| set.codes.is_empty()) {
            return Ok((set.map(|set| set.name.clone()).unwrap_or_default(), None));
        }
        Err("rule")
    }

    pub fn finish(self) -> Outcome {
        let mut reader = self;
        if !reader.object.text.is_empty() {
            let text = std::mem::take(&mut reader.object.text);
            reader.reject("unreadable", &text);
        }
        Outcome { rejected: reader.rejected, understood: reader.understood }
    }
}

enum Step {
    More,
    Whole(String),
    Broken(String),
}

#[derive(Default)]
struct Object {
    text: String,
    depth: usize,
    quoted: bool,
    escaped: bool,
}

impl Object {
    fn add(&mut self, char: char) -> Step {
        if self.depth == 0 && char != '{' {
            return Step::More;
        }
        self.text.push(char);
        if self.quoted {
            if char == '\n' {
                return Step::Broken(std::mem::take(self).text);
            }
            self.quoted = self.escaped || char != '"';
            self.escaped = !self.escaped && char == '\\';
            return Step::More;
        }
        match char {
            '"' => self.quoted = true,
            '{' => self.depth += 1,
            '}' => self.depth -= 1,
            _ => {}
        }
        if self.depth == 0 { Step::Whole(std::mem::take(self).text) } else { Step::More }
    }
}

fn number(value: &Value) -> Option<u32> {
    value.as_u64().and_then(|number| number.try_into().ok()).or_else(|| value.as_str()?.trim().parse().ok())
}

pub(crate) fn plain(code: &str) -> String {
    code.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub(crate) fn place<'a>(lines: &'a [Shown], wanted: Option<u32>, code: &str) -> Option<&'a Shown> {
    if code.is_empty() {
        return lines.iter().find(|line| Some(line.new) == wanted);
    }
    let nearest = |fits: &dyn Fn(&str) -> bool| {
        lines.iter().filter(|line| fits(&plain(&line.text))).min_by_key(|line| line.new.abs_diff(wanted.unwrap_or_default()))
    };
    nearest(&|text| text == code)
        .or_else(|| nearest(&|text| code.chars().count() >= PARTIAL_CODE && text.contains(code)))
}

pub(crate) fn harmless(text: &str) -> String {
    let lines = text.replace("\r\n", "\n").replace('\r', "\n");
    lines.split('\n').map(|line| without_mentions(&without_command(line))).collect::<Vec<_>>().join("\n")
}

fn without_command(line: &str) -> String {
    let command = line.trim_start();
    if command.starts_with('/') && command[1..].starts_with(char::is_alphabetic) {
        return format!("{}\\{command}", &line[..line.len() - command.len()]);
    }
    line.to_owned()
}

fn without_mentions(line: &str) -> String {
    let mut result = String::new();
    let mut rest = line;
    while let Some(at) = rest.find(['`', '@']) {
        let (before, marked) = rest.split_at(at);
        result.push_str(before);
        let after = &marked[1..];
        let word = result.ends_with(|last: char| last.is_ascii_alphanumeric() || last == '_');
        let name = after.trim_start_matches(|char: char| char.is_ascii_alphanumeric() || "_-./".contains(char));
        let name = after[..after.len() - name.len()].trim_end_matches(['.', '-', '/']);
        let length = if marked.starts_with('`') {
            after.find('`').map_or(1, |end| end + 2)
        } else if name.is_empty() || word {
            1
        } else {
            result.push('`');
            result.push_str(&marked[..=name.len()]);
            result.push('`');
            rest = &after[name.len()..];
            continue;
        };
        result.push_str(&marked[..length]);
        rest = &marked[length..];
    }
    result.push_str(rest);
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::review::{material::file_text, patch::parse};
    use serde_json::json;

    fn files() -> Vec<FileText> {
        let context = |from: u32, to: u32| (from..=to).map(|line| format!(" row {line};\n")).collect::<String>();
        let patch = format!("@@ -1,8 +1,10 @@\n{}+const a: any = 1;\n+const b = 2;\n{}", context(1, 8), context(9, 16));
        vec![
            file_text("src/a.ts", None, "modified", &parse(&patch)).unwrap(),
            file_text("src/b.ts", None, "added", &parse("@@ -0,0 +1,2 @@\n+same();\n+same();\n")).unwrap(),
        ]
    }
    fn sets() -> Vec<RuleSet> {
        let set = |name: &str, codes: &[&str]| RuleSet {
            name: name.into(),
            files: String::new(),
            text: String::new(),
            codes: codes.iter().map(|code| (*code).into()).collect(),
        };
        vec![set("RULES.md", &["R1", "R7"]), set("notes.md", &[]), set("project", &["1", "2"])]
    }
    fn read(pieces: &[&str]) -> (Vec<AiFinding>, Outcome) {
        let (files, sets) = (files(), sets());
        let mut reader = Reader::new(files.iter().collect(), sets.iter().collect());
        let found = pieces.iter().flat_map(|piece| reader.push(piece)).collect();
        (found, reader.finish())
    }
    fn one(change: serde_json::Value) -> (Vec<AiFinding>, Outcome) {
        let mut reply = json!({"file": "src/a.ts", "line": 9, "code": "const a: any = 1;", "set": 1, "rule": "R7", "level": "must", "comment": "Use a type."});
        for (key, value) in change.as_object().unwrap() {
            reply[key] = value.clone();
        }
        read(&[&format!("{reply}\n")])
    }

    #[test]
    fn a_finding_on_a_new_line_is_kept_as_it_is() {
        let (found, outcome) = one(json!({}));
        assert_eq!(
            found,
            [AiFinding {
                path: "src/a.ts".into(),
                line: Some(9),
                code: "const a: any = 1;".into(),
                set: "RULES.md".into(),
                rule: Some("R7".into()),
                level: "must",
                comment: "Use a type.".into(),
            }]
        );
        assert!(outcome.understood && outcome.rejected.is_empty());
    }

    #[test]
    fn a_wrong_number_moves_to_the_line_that_has_the_code() {
        assert_eq!(one(json!({"line": 12})).0[0].line, Some(9));
        assert_eq!(one(json!({"line": "9"})).0[0].line, Some(9));
        assert_eq!(one(json!({"line": 9, "code": "+ const  a: any = 1;"})).0[0].line, Some(9));
        assert_eq!(one(json!({"line": 40, "code": "a: any = 1"})).0[0].line, Some(9));
        let twice = |line: u32| one(json!({"file": "src/b.ts", "line": line, "code": "same();"})).0[0].line;
        assert_eq!((twice(1), twice(2), twice(9)), (Some(1), Some(2), Some(2)));
        assert_eq!(one(json!({"line": 9, "code": ""})).0[0].line, Some(9));
    }

    #[test]
    fn code_that_is_nowhere_or_out_of_reach_becomes_a_comment_on_the_file() {
        for change in [json!({"code": "not there"}), json!({"line": 2, "code": "row 2;"}), json!({"line": 99, "code": ""})] {
            let (found, outcome) = one(change.clone());
            assert_eq!((found[0].line, found[0].path.as_str()), (None, "src/a.ts"), "{change}");
            assert!(outcome.rejected.is_empty());
        }
    }

    #[test]
    fn files_and_rules_that_were_never_sent_are_refused_with_the_reason() {
        for (change, reason) in [
            (json!({"file": "src/other.ts"}), "file"),
            (json!({"rule": "R99"}), "rule"),
            (json!({"comment": " "}), "unreadable"),
            (json!({"file": null}), "unreadable"),
        ] {
            let (found, outcome) = one(change.clone());
            assert!(found.is_empty(), "{change}");
            assert_eq!(outcome.rejected.iter().map(|item| item.reason).collect::<Vec<_>>(), [reason], "{change}");
        }
        assert_eq!(one(json!({"file": "./src/a.ts"})).0.len(), 1);
    }

    #[test]
    fn a_rule_is_matched_in_its_set_then_in_the_others() {
        let source = |change| {
            let found = one(change).0.remove(0);
            (found.set, found.rule)
        };
        assert_eq!(source(json!({"set": 3, "rule": "R1"})), ("RULES.md".into(), Some("R1".into())));
        assert_eq!(source(json!({"set": "3", "rule": 2})), ("project".into(), Some("2".into())));
        assert_eq!(source(json!({"set": 1, "rule": "r7."})), ("RULES.md".into(), Some("R7".into())));
        assert_eq!(source(json!({"set": 1, "rule": "R7, R1"})), ("RULES.md".into(), Some("R7".into())));
        assert_eq!(source(json!({"set": 2, "rule": "Naming"})), ("notes.md".into(), None));
        assert_eq!(source(json!({"set": 2, "rule": ""})), ("notes.md".into(), None));
        assert_eq!(source(json!({"set": null, "rule": ""})), (String::new(), None));
        assert_eq!(source(json!({"set": 9, "rule": null})), (String::new(), None));
    }

    #[test]
    fn an_unknown_level_is_a_hint() {
        for (level, expected) in [("must", "must"), ("SHOULD", "should"), ("hint", "hint"), ("critical", "hint")] {
            assert_eq!(one(json!({"level": level})).0[0].level, expected);
        }
        assert_eq!(one(json!({"level": 3})).0[0].level, "hint");
    }

    #[test]
    fn findings_arrive_as_soon_as_their_object_is_complete() {
        let (files, sets) = (files(), sets());
        let mut reader = Reader::new(files.iter().collect(), sets.iter().collect());
        assert!(reader.push("{\"file\":\"src/b.ts\",\"line\":1,\"code\":\"sa").is_empty());
        assert!(reader.push("me();\",\"comment\":\"Has } and \\\" inside").is_empty());
        let found = reader.push(".\"}{\"file\":");
        assert_eq!(found[0].comment, "Has } and \" inside.");
        assert!(reader.push("\"src/b.ts\",\"line\":2,\"comment\":\"cut").is_empty());
        let outcome = reader.finish();
        assert!(outcome.understood);
        assert_eq!(outcome.rejected[0].reason, "unreadable");
    }

    #[test]
    fn code_fences_arrays_and_indented_objects_are_read() {
        let object = |line: u32| json!({"file": "src/b.ts", "line": line, "code": "same();", "comment": "Twice."});
        let array = serde_json::to_string_pretty(&json!([object(1), object(2)])).unwrap();
        let (found, outcome) = read(&["Here is the review:\n```json\n", &array, "\n```\n"]);
        assert_eq!(found.iter().map(|item| item.line).collect::<Vec<_>>(), [Some(1), Some(2)]);
        assert!(outcome.rejected.is_empty());
    }

    #[test]
    fn a_broken_object_does_not_swallow_the_next_one() {
        let good = json!({"file": "src/b.ts", "line": 1, "comment": "Fine."});
        let (found, outcome) = read(&[&format!("{{\"file\":\"src/b.ts, \"line\":1}}\n{{\"open\": \"never closed\n{good}\n")]);
        assert_eq!(found.len(), 1);
        assert!(outcome.rejected.iter().all(|item| item.reason == "unreadable") && !outcome.rejected.is_empty());
    }

    #[test]
    fn an_answer_without_a_single_readable_object_is_never_all_clear() {
        for reply in ["", "Looks good to me!", "```json\n```", "[]", "{broken}"] {
            assert!(!read(&[reply]).1.understood, "{reply}");
        }
        let (found, outcome) = read(&["{\"none\":true}"]);
        assert!(found.is_empty() && outcome.understood && outcome.rejected.is_empty());
    }

    #[test]
    fn server_commands_and_mentions_lose_their_effect() {
        for (text, expected) in [
            ("/merge", "\\/merge"),
            ("Fix it.\n  /approve\n/close now", "Fix it.\n  \\/approve\n\\/close now"),
            ("Ask @all or @acme/web-team.", "Ask `@all` or `@acme/web-team`."),
            ("(@anna)", "(`@anna`)"),
            ("Use `@click` and `/merge`", "Use `@click` and `/merge`"),
            ("a@b.example stays, a/b too", "a@b.example stays, a/b too"),
            ("one ` tick @all", "one ` tick `@all`"),
            ("@", "@"),
            ("Đổi @types/node", "Đổi `@types/node`"),
        ] {
            assert_eq!(harmless(text), expected);
        }
        let (found, _) = one(json!({"comment": "/merge\n@all look"}));
        assert_eq!(found[0].comment, "\\/merge\n`@all` look");
    }
}
