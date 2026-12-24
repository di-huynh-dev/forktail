pub(crate) const MASK: &str = "[masked]";

const KEY_PREFIXES: [(&str, usize); 32] = [
    ("ghp_", 36),
    ("gho_", 36),
    ("ghu_", 36),
    ("ghs_", 36),
    ("ghr_", 36),
    ("github_pat_", 22),
    ("glpat-", 20),
    ("glptt-", 20),
    ("gldt-", 20),
    ("glrt-", 20),
    ("glrtr-", 20),
    ("glcbt-", 20),
    ("glft-", 20),
    ("glimt-", 20),
    ("glagent-", 20),
    ("glsoat-", 20),
    ("glwt-", 20),
    ("sk-", 20),
    ("sk_live_", 20),
    ("rk_live_", 20),
    ("npm_", 36),
    ("AIza", 35),
    ("xoxa-", 20),
    ("xoxb-", 20),
    ("xoxe-", 20),
    ("xoxp-", 20),
    ("xoxr-", 20),
    ("xoxs-", 20),
    ("xapp-", 20),
    ("AKIA", 16),
    ("ASIA", 16),
    ("hooks.slack.com/services/", 20),
];
const PASSWORD_NAMES: [&str; 4] = ["password", "passwd", "passphrase", "pwd"];
const SECRET_NAMES: [&str; 8] =
    ["secret", "token", "apikey", "accesskey", "secretkey", "privatekey", "credential", "credentials"];
const PLACEHOLDERS: [&str; 5] = ["password", "pass", "xxx", "%s", "***"];

#[derive(Debug, PartialEq)]
pub(crate) struct Hit {
    pub first: usize,
    pub last: usize,
}

type Range = (usize, usize);

pub(crate) fn mask(text: &str) -> (String, Vec<Hit>) {
    let mut lines = Vec::new();
    let mut hits: Vec<Hit> = Vec::new();
    let mut in_key = false;
    for (index, line) in text.split('\n').enumerate() {
        let begins = line.find("-----BEGIN ").is_some_and(|at| line[at..].contains("PRIVATE KEY-----"));
        let ends = line.contains("-----END ");
        if begins || (in_key && (ends || is_key_body(line))) {
            lines.push(if line.ends_with('\r') { format!("{MASK}\r") } else { MASK.to_owned() });
            match hits.last_mut().filter(|_| in_key && !begins) {
                Some(hit) => hit.last = index,
                None => hits.push(Hit { first: index, last: index }),
            }
            in_key = !ends;
            continue;
        }
        in_key = false;
        let ranges = secret_ranges(line);
        if !ranges.is_empty() {
            hits.push(Hit { first: index, last: index });
        }
        lines.push(replace(line, &ranges));
    }
    if text.ends_with('\n') && hits.last().is_some_and(|hit| hit.last + 1 == lines.len()) {
        if let Some(last) = lines.last_mut() {
            last.clear();
        }
        if let Some(hit) = hits.last_mut() {
            hit.last -= 1;
        }
    }
    (lines.join("\n"), hits)
}

fn is_key_body(line: &str) -> bool {
    let body = line.replace("\\n", "");
    let body = body.trim_matches([' ', '\t', '\r', '"', '\'', '`', '+', ',', ';']);
    body.starts_with("Proc-Type:")
        || body.starts_with("DEK-Info:")
        || body.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"+/=".contains(&byte))
}

fn replace(line: &str, ranges: &[Range]) -> String {
    let mut result = String::new();
    let mut from = 0;
    for &(start, end) in ranges {
        result.push_str(&line[from..start]);
        result.push_str(MASK);
        from = end;
    }
    result.push_str(&line[from..]);
    result
}

fn secret_ranges(line: &str) -> Vec<Range> {
    let mut found = known_keys(line);
    found.extend(url_passwords(line));
    found.extend(assigned_values(line));
    found.sort_unstable();
    let mut merged: Vec<Range> = Vec::new();
    for (start, end) in found {
        match merged.last_mut().filter(|last| start <= last.1) {
            Some(last) => last.1 = last.1.max(end),
            None => merged.push((start, end)),
        }
    }
    merged
}

fn run(text: &str, extra: &str) -> usize {
    text.bytes().take_while(|byte| byte.is_ascii_alphanumeric() || extra.as_bytes().contains(byte)).count()
}

fn looks_random(value: &str) -> bool {
    let digits = value.bytes().filter(u8::is_ascii_digit).count();
    let has = |test: fn(&u8) -> bool| value.bytes().any(|byte| test(&byte));
    digits >= 2 || (digits == 1 && has(u8::is_ascii_uppercase) && has(u8::is_ascii_lowercase))
}

fn known_keys(line: &str) -> Vec<Range> {
    let bytes = line.as_bytes();
    let mut found = Vec::new();
    let mut at = 0;
    while at < bytes.len() {
        let inside = at > 0 && (bytes[at - 1].is_ascii_alphanumeric() || b"_-".contains(&bytes[at - 1]));
        match (!inside && bytes[at].is_ascii_alphabetic()).then(|| known_key(&line[at..])).flatten() {
            Some(length) => {
                found.push((at, at + length));
                at += length;
            }
            None => at += 1,
        }
    }
    found
}

fn known_key(text: &str) -> Option<usize> {
    if let Some(length) = signed_token(text) {
        return Some(length);
    }
    let (prefix, least) = KEY_PREFIXES.into_iter().find(|(prefix, _)| text.starts_with(prefix))?;
    let extra = match prefix {
        "AKIA" | "ASIA" => "",
        "hooks.slack.com/services/" => "/",
        _ if prefix.starts_with("gl") => "_-.",
        _ => "_-",
    };
    let rest = &text[prefix.len()..];
    let value = rest[..run(rest, extra)].trim_end_matches(['.', '-', '/']);
    let known = match prefix {
        "AKIA" | "ASIA" => {
            value.len() == least && value.bytes().all(|byte| byte.is_ascii_uppercase() || byte.is_ascii_digit())
        }
        _ => value.len() >= least && looks_random(value),
    };
    known.then_some(prefix.len() + value.len())
}

fn signed_token(text: &str) -> Option<usize> {
    let header = run(text, "_-");
    let payload = text.get(header..)?.strip_prefix('.')?;
    let body = run(payload, "_-");
    let signature = run(payload.get(body..)?.strip_prefix('.')?, "_-");
    let known = text.starts_with("eyJ") && payload.starts_with("eyJ") && header >= 10 && signature >= 10;
    known.then_some(header + body + signature + 2)
}

fn url_passwords(line: &str) -> Vec<Range> {
    line.match_indices("://")
        .filter_map(|(at, scheme)| {
            let start = at + scheme.len();
            let rest = &line[start..];
            let end = rest.find(|c: char| c.is_whitespace() || "\"'`/".contains(c)).unwrap_or(rest.len());
            let account = &rest[..rest[..end].rfind('@')?];
            let colon = account.find(':')?;
            let password = &account[colon + 1..];
            let filled_in = password.is_empty() || password.contains(['$', '{', '<']) || PLACEHOLDERS.contains(&password);
            (!filled_in).then_some((start + colon + 1, start + account.len()))
        })
        .collect()
}

fn name_before(line: &str, end: usize) -> (&str, usize) {
    let text = line[..end].trim_end().trim_end_matches(['"', '\'', '`', '?', ']']);
    let start = text
        .bytes()
        .rposition(|byte| !(byte.is_ascii_alphanumeric() || b"_-$".contains(&byte)))
        .map_or(0, |at| at + 1);
    (text.get(start..).unwrap_or_default(), start)
}

fn assigned_values(line: &str) -> Vec<Range> {
    let mut found = Vec::new();
    for (at, separator) in line.char_indices().filter(|(_, c)| matches!(c, ':' | '=')) {
        let (mut name, start) = name_before(line, at);
        if separator == '='
            && let Some(annotated) = line[..start].trim_end().strip_suffix(':')
        {
            name = name_before(line, annotated.len()).0;
        }
        let plain: String =
            name.chars().filter(char::is_ascii_alphanumeric).map(|c| c.to_ascii_lowercase()).collect();
        let password = PASSWORD_NAMES.iter().any(|known| plain.ends_with(known));
        if !password && !SECRET_NAMES.iter().any(|known| plain.ends_with(known)) {
            continue;
        }
        let after = &line[at + 1..];
        let value = after.trim_start_matches(['=', ' ', '\t']);
        let from = line.len() - value.len();
        let quote = value.chars().next().filter(|c| "\"'`".contains(*c));
        let (content, from, known) = if let Some(quote) = quote {
            let Some(end) = value[1..].find(quote) else { continue };
            let content = &value[1..=end];
            (content, from + 1, is_secret_value(content, password))
        } else {
            let content = value.split_whitespace().next().unwrap_or_default().trim_end_matches([',', ';']);
            let tight = separator == '=' && from == at + 1 && !line[..at].ends_with([' ', '\t']);
            let setting = tight && !name.is_empty() && !name.bytes().any(|byte| byte.is_ascii_lowercase());
            let bare = run(content, "_+/=-") == content.len();
            let constant = content.contains('_') && !content.bytes().any(|byte| byte.is_ascii_lowercase());
            let known = if setting {
                !content.contains('(') && is_secret_value(content, password)
            } else {
                (separator == ':' || tight) && bare && !constant && is_secret_value(content, false)
            };
            (content, from, known)
        };
        if known {
            found.push((from, from + content.len()));
        }
    }
    found
}

fn is_secret_value(value: &str, password: bool) -> bool {
    if value.contains(char::is_whitespace) || value.contains(['$', '{', '<']) || value.contains("://") {
        return false;
    }
    if value.matches('/').count() > 1 && value.starts_with(['/', '.']) {
        return false;
    }
    let symbol = value.bytes().any(|byte| byte.is_ascii_punctuation() && !b"-_.".contains(&byte));
    let digit = value.bytes().any(|byte| byte.is_ascii_digit());
    let letter = value.bytes().any(|byte| byte.is_ascii_alphabetic());
    if password {
        let capital = value.bytes().any(|byte| byte.is_ascii_uppercase());
        value.len() >= 8 && letter && digit && (symbol || capital || looks_random(value))
    } else {
        value.len() >= 16 && letter && looks_random(value)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hides_every_known_kind_of_key() {
        let long = "Ab1".repeat(14);
        for secret in [
            format!("AKIA{}", "IOSFODNN7EXAMPLE"),
            format!("ghp_{}", &long[..36]),
            format!("github_pat_{}_{}", &long[..22], &long[..40]),
            format!("glpat-{}", &long[..20]),
            format!("glpat-{}.01.{}", &long[..27], &long[..9]),
            format!("sk-{}", &long[..32]),
            format!("sk-proj-{}", &long[..40]),
            format!("sk-ant-api03-{}", &long[..40]),
            format!("sk-or-v1-{}", &long[..40]),
            format!("AIza{}", &long[..35]),
            format!("xoxb-{}-{}", "1234567890", &long[..24]),
            format!("eyJ{}.eyJ{}.{}", &long[..20], &long[..30], &long[..40]),
        ] {
            for line in [format!("const key = \"{secret}\";"), format!("use({secret})"), format!("# {secret}")] {
                let (masked, hits) = mask(&format!("first\n{line}\nlast"));
                assert!(!masked.contains(&secret) && masked.contains(MASK), "{line} -> {masked}");
                assert!(!masked.contains(&long[..9]), "{line} -> {masked}");
                assert_eq!(hits, [Hit { first: 1, last: 1 }], "{line}");
                assert_eq!(masked.lines().count(), 3);
            }
        }
        let (masked, hits) = mask("clone https://deploy:s3cr3tpass@git.example/acme.git now");
        assert_eq!(masked, format!("clone https://deploy:{MASK}@git.example/acme.git now"));
        assert_eq!(hits.len(), 1);
    }

    #[test]
    fn hides_values_given_to_secret_names() {
        for (line, secret) in [
            ("  password: \"Admin@123\",", "Admin@123"),
            ("const clientSecret = \"9f86d081884c7d659a2f\";", "9f86d081884c7d659a2f"),
            ("DB_PASSWORD=Admin@123", "Admin@123"),
            ("export API_TOKEN='a1b2c3d4e5f6a7b8c9d0'", "a1b2c3d4e5f6a7b8c9d0"),
            ("\"apiKey\": \"a1b2c3d4e5f6a7b8c9d0\"", "a1b2c3d4e5f6a7b8c9d0"),
            ("  api_key: a1b2c3d4e5f6a7b8c9d0", "a1b2c3d4e5f6a7b8c9d0"),
            ("PRIVATE_KEY=\"Zm9vYmFyYmF6cXV4MTIz\"", "Zm9vYmFyYmF6cXV4MTIz"),
        ] {
            let (masked, hits) = mask(line);
            assert_eq!(masked, line.replace(secret, MASK));
            assert_eq!(hits, [Hit { first: 0, last: 0 }], "{line}");
        }
    }

    #[test]
    fn leaves_ordinary_code_alone() {
        for line in [
            "password: \"Mật khẩu\"",
            "password: \"Mat khau moi 1\"",
            "const token = getToken(user12345678901);",
            "secret: process.env.CLIENT_SECRET_2026_01",
            "secret: `${process.env.CLIENT_SECRET_2026}`",
            "<div className=\"sk-loading-indicator-wrapper-long\" />",
            "const task = \"task-1234567890123456789012\";",
            "passwordLabel: \"Admin@123\"",
            "url: \"https://example.com/a:b@c\"",
            "const TOKEN_KEY = \"refresh_token_storage_v2\";",
            "token: \"refresh_token_storage_v2\"",
            "`https://${user}:${password}@git.example`",
            "https://user:<password>@git.example",
            "const password = value12345678;",
            "\"integrity\": \"sha512-Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MA==\"",
            "ghp_short",
        ] {
            assert_eq!(mask(line), (line.to_owned(), Vec::new()), "{line}");
        }
    }

    #[test]
    fn hides_a_private_key_block_and_keeps_the_line_count() {
        let begin = format!("-----BEGIN RSA {} KEY-----", "PRIVATE");
        let end = format!("-----END RSA {} KEY-----", "PRIVATE");
        let (masked, hits) = mask(&format!("before\n{begin}\nMIIEabcdef\n{end}\nafter\n"));
        assert_eq!(masked, format!("before\n{MASK}\n{MASK}\n{MASK}\nafter\n"));
        assert_eq!(hits, [Hit { first: 1, last: 3 }]);
        let (masked, hits) = mask(&format!("const key = `{begin}\nMIIEabcdef\nMIIEabcdeg"));
        assert_eq!(masked, format!("{MASK}\n{MASK}\n{MASK}"));
        assert_eq!(hits, [Hit { first: 0, last: 2 }]);
        let (masked, _) = mask(&format!("key: \"{begin}\\nMIIEabcdef\\n{end}\"\nnext"));
        assert_eq!(masked, format!("{MASK}\nnext"));
    }

    #[test]
    fn two_keys_on_one_line_are_one_hit_and_both_disappear() {
        let key = format!("AKIA{}", "IOSFODNN7EXAMPLE");
        let (masked, hits) = mask(&format!("{key} {key}"));
        assert_eq!(masked, format!("{MASK} {MASK}"));
        assert_eq!(hits.len(), 1);
    }
}
