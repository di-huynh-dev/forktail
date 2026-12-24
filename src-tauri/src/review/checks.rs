use super::{
    files::{extension, is_generated, is_test},
    patch::{Hunk, Kind, Line},
    secrets::mask,
};
use serde::Serialize;

const CODE_LIMIT: usize = 240;
const AXIOS_CALLS: [&str; 8] = ["get", "post", "put", "patch", "delete", "request", "head", "options"];
const COMMIT_TYPES: [&str; 11] =
    ["feat", "fix", "docs", "style", "refactor", "perf", "test", "build", "ci", "chore", "revert"];

#[derive(Debug, PartialEq, Serialize)]
pub struct MachineFinding {
    pub check: &'static str,
    pub path: String,
    pub line: u32,
    pub code: String,
}

pub(crate) fn check_file(path: &str, hunks: &[Hunk]) -> Vec<MachineFinding> {
    let mut found = Vec::new();
    for hunk in hunks {
        let lines: Vec<&Line> = hunk.iter().filter(|line| line.kind != Kind::Removed).collect();
        let text = lines.iter().map(|line| line.text.as_str()).collect::<Vec<_>>().join("\n");
        let (masked, hits) = mask(&text);
        let shown: Vec<&str> = masked.split('\n').collect();
        let keys: Vec<usize> = hits
            .iter()
            .filter_map(|hit| (hit.first..=hit.last).find(|index| lines[*index].kind == Kind::Added))
            .collect();
        for (index, line) in lines.iter().enumerate().filter(|(_, line)| line.kind == Kind::Added) {
            let checks = code_checks(path, &line.text).into_iter().chain(keys.contains(&index).then_some("secret"));
            found.extend(checks.map(|check| MachineFinding {
                check,
                path: path.to_owned(),
                line: line.new.unwrap_or_default(),
                code: shown[index].trim().chars().take(CODE_LIMIT).collect(),
            }));
        }
    }
    found
}

fn code_checks(path: &str, line: &str) -> Vec<&'static str> {
    let kind = extension(path);
    if !matches!(kind, "js" | "jsx" | "ts" | "tsx") || is_test(path) || is_generated(path) {
        return Vec::new();
    }
    let typed = matches!(kind, "ts" | "tsx");
    let code = code_only(line);
    [
        ("any", typed && has_any_type(&code)),
        ("tsIgnore", typed && ignores_types(line)),
        ("console", tokens(&code, "console.log").next().is_some()),
        ("axios", matches!(kind, "jsx" | "tsx") && calls_axios(&code)),
    ]
    .into_iter()
    .filter_map(|(check, reported)| reported.then_some(check))
    .collect()
}

fn code_only(line: &str) -> String {
    let trimmed = line.trim_start();
    if trimmed == "*" || trimmed.starts_with("* ") || trimmed.starts_with("*/") {
        return String::new();
    }
    let mut code = String::new();
    let mut rest = line;
    while let Some(next) = rest.chars().next() {
        if rest.starts_with("//") {
            break;
        }
        if let Some(comment) = rest.strip_prefix("/*") {
            let Some(end) = comment.find("*/") else { break };
            rest = &comment[end + 2..];
            continue;
        }
        let after = &rest[next.len_utf8()..];
        code.push(next);
        rest = match "\"'`".contains(next).then(|| closing_quote(after, next)).flatten() {
            Some(end) => {
                code.push(next);
                &after[end + 1..]
            }
            None => after,
        };
    }
    code
}

fn closing_quote(text: &str, quote: char) -> Option<usize> {
    let mut escaped = false;
    text.char_indices().find_map(|(at, c)| {
        let closes = c == quote && !escaped;
        escaped = c == '\\' && !escaped;
        closes.then_some(at)
    })
}

fn is_name(c: char) -> bool {
    c.is_alphanumeric() || c == '_' || c == '$'
}

fn tokens<'a>(code: &'a str, word: &'a str) -> impl Iterator<Item = (&'a str, &'a str)> {
    code.match_indices(word).filter_map(move |(at, _)| {
        let (before, after) = (&code[..at], &code[at + word.len()..]);
        let member = before.ends_with('.') && !before.ends_with("...");
        let whole = !member && !before.ends_with(is_name) && !after.starts_with(is_name);
        whole.then_some((before, after))
    })
}

fn has_any_type(code: &str) -> bool {
    let start = code.trim_start();
    if start.starts_with("import ") || start.starts_with("export {") {
        return false;
    }
    tokens(code, "any").any(|(before, after)| {
        let (before, after) = (before.trim_end(), after.trim_start());
        let word: &str = before.rsplit(|c| !is_name(c)).next().unwrap_or_default();
        let ends = after.is_empty()
            || after.starts_with(['[', ']', '>', ';', ',', ')', '=', '|', '&', '{', '}', '?'])
            || after.starts_with("as ");
        let alias = ["type ", "export type "].iter().any(|alias| start.starts_with(alias));
        ends && match before.chars().next_back() {
            Some(':' | '<' | '|' | '&') => true,
            Some(',' | '[') => after.starts_with(['>', ']']) || (before.ends_with('[') && after.starts_with(',')),
            Some('.') => before.ends_with("..."),
            Some('>') => before.ends_with("=>"),
            Some('=') => alias || after.starts_with(['>', ',']),
            _ => matches!(word, "as" | "extends" | "keyof"),
        }
    })
}

fn ignores_types(line: &str) -> bool {
    let start = line.trim_start().trim_start_matches('{').trim_start();
    let comment = start.strip_prefix("//").or_else(|| start.strip_prefix("/*")).or_else(|| start.strip_prefix('*'));
    comment
        .map(|text| text.trim_start_matches(['/', '*', ' ', '\t']))
        .and_then(|text| text.strip_prefix("@ts-ignore"))
        .is_some_and(|after| !after.starts_with(is_name))
}

fn calls_axios(code: &str) -> bool {
    tokens(code, "axios").any(|(_, after)| {
        let method = after.strip_prefix('.').map(|rest| rest.split(|c| !is_name(c)).next().unwrap_or_default());
        after.starts_with(['(', '<']) || method.is_some_and(|method| AXIOS_CALLS.contains(&method))
    })
}

pub(crate) fn is_conventional(subject: &str) -> bool {
    let Some((head, text)) = subject.split_once(": ") else { return false };
    let head = head.strip_suffix('!').unwrap_or(head);
    let kind = match head.split_once('(') {
        Some((kind, scope)) => match scope.strip_suffix(')') {
            Some(scope) if !scope.is_empty() && !scope.contains(['(', ')']) => kind,
            _ => return false,
        },
        None => head,
    };
    COMMIT_TYPES.contains(&kind) && !text.trim().is_empty()
}

pub(crate) fn is_version_commit(subject: &str) -> bool {
    let Some((name, text)) = subject.split_once(':') else { return false };
    let mut words = text.split_whitespace();
    let version = words.next().unwrap_or_default();
    let numbers: Vec<&str> = version.strip_prefix('v').unwrap_or(version).split('.').collect();
    let number = |text: &str| !text.is_empty() && text.bytes().all(|byte| byte.is_ascii_digit());
    let date = words.next().unwrap_or("20000101").replace(['-', '/', '.'], "");
    !name.is_empty()
        && !name.contains(char::is_whitespace)
        && numbers.len() >= 2
        && numbers.into_iter().all(number)
        && matches!(date.len(), 6 | 8)
        && number(&date)
        && words.next().is_none()
}

pub(crate) fn follows_convention(subjects: &[String]) -> bool {
    let recent = subjects.iter().filter(|subject| !is_version_commit(subject)).take(10);
    recent.filter(|subject| is_conventional(subject)).count() >= 8
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::review::patch::parse;

    fn added(path: &str, lines: &[&str]) -> Vec<(&'static str, u32)> {
        let body: String = lines.iter().map(|line| format!("+{line}\n")).collect();
        let hunks = parse(&format!("@@ -0,0 +1,{} @@\n{body}", lines.len()));
        check_file(path, &hunks).into_iter().map(|found| (found.check, found.line)).collect()
    }

    fn assert_each(check: &'static str, path: &str, reported: &[&str], ignored: &[&str]) {
        for line in reported {
            assert_eq!(added(path, &["", line]), [(check, 2)], "{line}");
        }
        for line in ignored {
            assert_eq!(added(path, &[line]), [], "{line}");
        }
    }

    #[test]
    fn finds_any_only_where_it_is_a_type() {
        assert_each(
            "any",
            "src/a.tsx",
            &[
                "const a: any = 1;",
                "const [rows, setRows] = useState<any[]>([]);",
                "return x as any;",
                "type A = Record<string, any>;",
                "onChange={(e: any) => save(e)}",
                "let b: string | any;",
                "type B = any;",
                "function f(): any {",
                "const c = <any>value;",
                "type C<T = any> = T;",
                "const d = new Map<any, string>();",
                "const text = \"any\"; const e: any = text;",
                "const f = x as any as string;",
                "values?: any,",
                "let g: Promise<any>;",
                "const h: any",
                "  data: any // from the server",
                "type D = (value: string) => any;",
                "const g = (get: () => any) => get();",
                "type E = [any, ...any[]];",
                "type F = [name: string, value: any];",
                "type G<T> = T extends any ? T : never;",
            ],
            &[
                "// const a: any = 1;",
                " * x: any",
                "/* a: any */",
                "{/* a: any */}",
                "const a = \"Note: any size\";",
                "const a = 'x as any';",
                "<p>Note: any size</p>",
                "<p>Pick any</p>",
                "company.any();",
                "anyOf: many,",
                "const a = { any: 1 };",
                "Promise.any(list);",
                "const a = any(1);",
                "const a = 1; // was: any",
                "if (values.any > 1) return;",
                "export { anyType as any, stringType as string };",
                "import { any as anything } from \"zod\";",
            ],
        );
        assert_eq!(added("src/a.jsx", &["const a: any = 1;"]), []);
    }

    #[test]
    fn ts_ignore_counts_only_as_a_comment() {
        assert_each(
            "tsIgnore",
            "src/a.ts",
            &["// @ts-ignore", "  {/* @ts-ignore */}", "/* @ts-ignore: old types */", "//@ts-ignore"],
            &["const a = \"@ts-ignore\";", "// @ts-expect-error old types", "// @ts-ignored"],
        );
        assert_eq!(added("src/a.js", &["// @ts-ignore"]), []);
    }

    #[test]
    fn finds_console_log_and_direct_axios_calls() {
        assert_each(
            "console",
            "src/a.js",
            &["console.log(x);", "load().catch(console.log);", "  if (a) console.log(\"don't\", a);"],
            &[
                "// console.log(x);",
                "console.logger(x);",
                "console.error(x);",
                "my.console.log(x);",
                "const a = \"console.log(x)\";",
                "<p>Don't use it</p>",
                "const a = 1; // console.log(a)",
            ],
        );
        assert_each(
            "axios",
            "src/a.tsx",
            &["axios.get(url)", "await axios.post<Order>(url, body);", "axios({ url });", "axios.request(config);"],
            &[
                "axiosClient.get(url)",
                "import axios from \"axios\";",
                "// axios.get(url)",
                "axios.isAxiosError(error)",
                "const a = \"axios.get(url)\";",
            ],
        );
        assert_eq!(added("src/a.ts", &["axios.get(url)"]), []);
        assert_eq!(added("src/a.py", &["console.log(x)"]), []);
    }

    #[test]
    fn test_and_generated_files_are_skipped_except_for_keys() {
        let key = format!("const key = \"AKIA{}\"; console.log(key);", "IOSFODNN7EXAMPLE");
        for path in [
            "src/a.test.ts",
            "src/a.spec.jsx",
            "src/__tests__/a.ts",
            "tests/a.js",
            "e2e/login.ts",
            "dist/a.js",
            "packages/web/build/a.js",
            "vendor/a.js",
            "src/generated/a.ts",
            "public/a.min.js",
            "README.md",
            ".env",
        ] {
            assert_eq!(added(path, &[&key]), [("secret", 1)], "{path}");
        }
        assert_eq!(added("src/latest/a.ts", &[&key]), [("console", 1), ("secret", 1)]);
    }

    #[test]
    fn only_added_lines_count_and_a_key_is_never_shown() {
        let key = format!("AKIA{}", "IOSFODNN7EXAMPLE");
        let hunks = parse(&format!(
            "@@ -7,3 +7,3 @@\n const a: any = \"{key}\";\n-console.log(\"{key}\");\n+    console.log(\"{key}\");\n tail\n"
        ));
        let found = check_file("src/a.ts", &hunks);
        assert_eq!(found.iter().map(|item| (item.check, item.line)).collect::<Vec<_>>(), [("console", 8), ("secret", 8)]);
        assert!(found.iter().all(|item| item.code == "console.log(\"[masked]\");"), "{found:?}");
        let long = check_file("src/a.ts", &parse(&format!("@@ -0,0 +1 @@\n+console.log(\"{}\")\n", "é".repeat(500))));
        assert_eq!(long[0].code.chars().count(), 240);
    }

    #[test]
    fn a_private_key_is_one_finding_on_its_first_added_line() {
        let begin = format!("-----BEGIN {} KEY-----", "PRIVATE");
        let hunks = parse(&format!("@@ -1 +1,4 @@\n {begin}\n+MIIEabc\n+MIIEabd\n+-----END KEY-----\n"));
        let found = check_file("id.txt", &hunks);
        assert_eq!(found.iter().map(|item| (item.check, item.line)).collect::<Vec<_>>(), [("secret", 2)]);
        assert_eq!(found[0].code, "[masked]");
    }

    #[test]
    fn commit_names() {
        for good in ["feat(orders): add a filter", "fix!: stop", "chore(release): 1.2.0", "docs: x", "refactor(a/b)!: x"] {
            assert!(is_conventional(good), "{good}");
        }
        for bad in ["update code", "Feat: x", "feat:x", "feat(: x", "feat(): x", "feat: ", "note: x", "feat x: y", ""] {
            assert!(!is_conventional(bad), "{bad}");
        }
        for version in ["dev: v1.21.6 20261218", "prod: v2.0.0", "staging: 1.21", "dev-2: v1.2.3 2026-12-18"] {
            assert!(is_version_commit(version), "{version}");
        }
        for other in ["dev: add v1.2.3", "v1.2.3", "dev: v1", "dev: v1.2.3 fix login", "fix login: v1.2.3", "dev: v1.a"] {
            assert!(!is_version_commit(other), "{other}");
        }
    }

    #[test]
    fn a_branch_follows_the_convention_from_eight_of_ten() {
        let names = |good: usize, bad: usize| -> Vec<String> {
            let version = std::iter::repeat_n("dev: v1.2.3 20261218", 5);
            version.chain(std::iter::repeat_n("update", bad)).chain(std::iter::repeat_n("fix: x", good)).map(str::to_owned).collect()
        };
        assert!(follows_convention(&names(8, 2)));
        assert!(!follows_convention(&names(20, 3)));
        assert!(!follows_convention(&names(7, 0)));
        assert!(follows_convention(&names(8, 0)));
    }
}
