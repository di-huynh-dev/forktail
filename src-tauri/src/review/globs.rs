fn wildcard<P, T>(pattern: &[P], items: &[T], many: impl Fn(&P) -> bool, one: impl Fn(&P, &T) -> bool) -> bool {
    let (mut at, mut item) = (0, 0);
    let mut last: Option<(usize, usize)> = None;
    while item < items.len() {
        if pattern.get(at).is_some_and(&many) {
            last = Some((at, item));
            at += 1;
        } else if pattern.get(at).is_some_and(|part| one(part, &items[item])) {
            (at, item) = (at + 1, item + 1);
        } else if let Some((star, taken)) = last {
            last = Some((star, taken + 1));
            (at, item) = (star + 1, taken + 1);
        } else {
            return false;
        }
    }
    pattern[at..].iter().all(many)
}

fn name_matches(pattern: &str, name: &str) -> bool {
    let (pattern, name): (Vec<char>, Vec<char>) = (pattern.chars().collect(), name.chars().collect());
    wildcard(&pattern, &name, |part| *part == '*', |part, item| *part == '?' || part == item)
}

fn split(patterns: &str) -> Vec<String> {
    let mut found = vec![String::new()];
    let mut inside = false;
    for char in patterns.chars() {
        match char {
            '{' => inside = true,
            '}' => inside = false,
            _ if !inside && (char.is_whitespace() || char == ',' || char == ';') => {
                found.push(String::new());
                continue;
            }
            _ => {}
        }
        if let Some(last) = found.last_mut() {
            last.push(char);
        }
    }
    found.retain(|pattern| !pattern.is_empty());
    found
}

fn choices(pattern: &str) -> Vec<String> {
    let Some((before, rest)) = pattern.split_once('{') else { return vec![pattern.to_owned()] };
    let Some((names, after)) = rest.split_once('}') else { return vec![pattern.to_owned()] };
    let after = choices(after);
    let each = |name: &str| after.iter().map(|end| format!("{before}{}{end}", name.trim())).collect::<Vec<_>>();
    names.split(',').flat_map(each).collect()
}

pub(crate) fn matches(patterns: &str, path: &str) -> bool {
    let patterns = split(patterns);
    let folders: Vec<&str> = path.split('/').collect();
    let fits = |pattern: &String| {
        let pattern = pattern.trim_start_matches("./").trim_start_matches('/');
        let parts: Vec<&str> = pattern.split('/').collect();
        match parts[..] {
            [name] if name != "**" => folders.last().is_some_and(|last| name_matches(name, last)),
            _ => wildcard(&parts, &folders, |part| *part == "**", |part, item| name_matches(part, item)),
        }
    };
    patterns.is_empty() || patterns.iter().flat_map(|pattern| choices(pattern)).any(|pattern| fits(&pattern))
}

#[cfg(test)]
mod tests {
    use super::matches;

    #[test]
    fn a_rule_set_reaches_the_files_its_patterns_name() {
        let path = "src/pages/orders/List.tsx";
        for patterns in [
            "",
            "  ",
            "*.tsx",
            "*.ts *.tsx",
            "*.ts,*.tsx",
            "src/**/*.tsx",
            "src/**",
            "**/*.tsx",
            "**/orders/**",
            "./src/**/*.tsx",
            "/src/**/List.tsx",
            "src/pages/*/List.tsx",
            "src/**/*.{ts,tsx}",
            "*.{js,jsx} List.???",
            "src/pages/orders/List.tsx",
        ] {
            assert!(matches(patterns, path), "{patterns:?}");
        }
        for patterns in ["*.ts", "src/*.tsx", "pages/**", "src/**/*.{js,jsx}", "list.tsx", "src/pages/orders", "List"] {
            assert!(!matches(patterns, path), "{patterns:?}");
        }
        assert!(matches("src/**/*.ts", "src/a.ts"));
        assert!(!matches(&format!("{}b", "*a".repeat(40)), &"a".repeat(5_000)));
        assert!(!matches(&format!("{}b", "**/a/".repeat(40)), &"a/".repeat(2_000)));
    }
}
