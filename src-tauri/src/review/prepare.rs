use super::{
    answer::{place, plain},
    checks::check_file,
    each_file,
    files::{Held, held_back},
    globs,
    material::{FILE_LIMIT, FileText, file_text, parts},
    patch,
    prompt::{self, Material, Subject},
    rules::{self, RuleInput, RuleSet},
};
use crate::{
    commit_details::changed_file_diff_around,
    commit_message::{AiChoice, refuse_codex, validate_choice},
    hosting::Provider,
    merge_request_diff::{read_files, root_of},
    worktree::ChangedFile,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    hash::{BuildHasher, Hasher, RandomState},
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
};

const LINES_AROUND: usize = 8;
const PARTS_LIMIT: usize = 12;
const RULES_LIMIT: usize = 100_000;
const PLANS_LIMIT: usize = 8;
const WAITING_LIMIT: usize = 2;

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub path: PathBuf,
    pub provider: Provider,
    pub remote: String,
    pub iid: u64,
    pub base: String,
    pub head: String,
    pub source_branch: String,
    pub target_branch: String,
    pub title: String,
    pub language: String,
    pub ai: AiChoice,
    pub rules: Vec<RuleInput>,
    pub checks_off: Vec<String>,
    pub excluded: Vec<String>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct PreparedFile {
    pub path: String,
    pub status: String,
    pub size: usize,
    pub masked: usize,
    pub held: Option<Held>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct PreparedPart {
    pub files: Vec<String>,
    pub rules: usize,
    pub size: usize,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct PreparedRules {
    pub id: String,
    pub name: String,
    pub used: bool,
    pub error: Option<String>,
}

#[derive(Debug, Default, Serialize)]
pub struct Prepared {
    pub id: Option<String>,
    pub files: Vec<PreparedFile>,
    pub parts: Vec<PreparedPart>,
    pub rules: Vec<PreparedRules>,
    pub problem: Option<&'static str>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PartText {
    pub system: String,
    pub message: String,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Place {
    pub path: String,
    pub line: Option<u32>,
    pub code: String,
}

pub(crate) struct Part {
    pub files: Vec<usize>,
    pub sets: Vec<usize>,
    pub text: PartText,
}

pub(crate) struct Plan {
    pub id: String,
    pub ai: AiChoice,
    pub files: Vec<FileText>,
    pub sets: Vec<RuleSet>,
    pub parts: Vec<Part>,
    request: (PathBuf, String, u64),
    order: u64,
    started: AtomicBool,
}

#[derive(Default)]
pub struct Reviews {
    plans: Mutex<Vec<Arc<Plan>>>,
    order: AtomicU64,
    pub(super) running: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

enum Read {
    Held(Held),
    Text(FileText, Vec<String>),
}

fn read_file(root: &Path, request: &Request, file: ChangedFile) -> Result<Read, String> {
    let ChangedFile { path, original_path, status, .. } = file.clone();
    if let Some(held) = held_back(&path).or_else(|| original_path.as_deref().and_then(held_back)) {
        return Ok(Read::Held(held));
    }
    if status == "deleted" {
        return Ok(Read::Held(Held::Deleted));
    }
    if request.excluded.contains(&path) {
        return Ok(Read::Held(Held::Excluded));
    }
    let diff = changed_file_diff_around(root, Some(&request.base), &request.head, file, false, LINES_AROUND)?;
    if diff.binary || diff.truncated {
        return Ok(Read::Held(if diff.binary { Held::Binary } else { Held::TooLarge }));
    }
    let hunks = patch::parse(&diff.patch);
    Ok(match file_text(&path, original_path.as_deref(), &status, &hunks) {
        Err(held) => Read::Held(held),
        Ok(text) => {
            let found = check_file(&path, &hunks);
            let kept = found.iter().filter(|found| !request.checks_off.iter().any(|off| off == found.check));
            Read::Text(text, kept.map(|found| format!("{path}:{} {}", found.line, found.check)).collect())
        }
    })
}

fn random_code() -> String {
    format!("{:016x}", RandomState::new().build_hasher().finish())
}

fn build_part(request: &Request, files: &[(FileText, Vec<String>)], sets: &[RuleSet], deleted: &[&str], part: Vec<usize>) -> Part {
    let mine: Vec<&FileText> = part.iter().map(|&index| &files[index].0).collect();
    let fits = |set: &RuleSet| mine.iter().any(|file| globs::matches(&set.files, &file.path));
    let chosen: Vec<usize> = (0..sets.len()).filter(|&index| fits(&sets[index])).collect();
    let used: Vec<&RuleSet> = chosen.iter().map(|&index| &sets[index]).collect();
    let others = files.iter().enumerate().filter(|(index, _)| !part.contains(index));
    let material = Material {
        reported: part.iter().flat_map(|&index| files[index].1.clone()).collect(),
        others: others.map(|(_, (file, _))| file.path.as_str()).collect(),
        deleted: deleted.to_vec(),
        files: mine,
    };
    let subject =
        Subject { title: &request.title, source_branch: &request.source_branch, target_branch: &request.target_branch };
    let text = PartText {
        system: prompt::system(&used, &request.language),
        message: prompt::message(&subject, &material, &random_code()),
    };
    Part { files: part, sets: chosen, text }
}

fn describe(part: &Part, files: &[(FileText, Vec<String>)], sets: &[RuleSet]) -> PreparedPart {
    PreparedPart {
        files: part.files.iter().map(|&index| files[index].0.path.clone()).collect(),
        rules: part.sets.iter().map(|&index| sets[index].text.chars().count()).sum(),
        size: part.text.system.chars().count() + part.text.message.chars().count(),
    }
}

fn prepare(request: &Request) -> Result<(Prepared, Option<Plan>), String> {
    refuse_codex(&request.ai)?;
    validate_choice(&request.ai)?;
    let Request { path, provider, remote, iid, base, head, .. } = request;
    let changed = read_files(path, *provider, remote, *iid, base, head)?;
    let root = root_of(path, [base, head])?;
    let mut prepared = Prepared::default();
    let mut files = Vec::new();
    for (file, read) in changed.iter().zip(each_file(&changed, |file| read_file(&root, request, file))?) {
        let mut row = PreparedFile { path: file.path.clone(), status: file.status.clone(), size: 0, masked: 0, held: None };
        match read {
            Read::Held(held) => row.held = Some(held),
            Read::Text(text, reported) => {
                (row.size, row.masked) = (text.text.chars().count(), text.masked);
                files.push((text, reported));
            }
        }
        prepared.files.push(row);
    }
    let mut sets = Vec::new();
    let mut owners = Vec::new();
    for (index, input) in request.rules.iter().enumerate() {
        let read = rules::read(input);
        prepared.rules.push(PreparedRules {
            id: input.id.clone(),
            name: input.name.clone(),
            used: false,
            error: read.as_ref().err().cloned(),
        });
        if let Ok(set) = read {
            sets.push(set);
            owners.push(index);
        }
    }
    let sizes: Vec<(&str, usize)> =
        files.iter().map(|(file, _)| (file.path.as_str(), file.text.chars().count())).collect();
    let deleted = prepared.files.iter().filter(|file| file.held == Some(Held::Deleted));
    let deleted: Vec<&str> = deleted.map(|file| file.path.as_str()).collect();
    let split = parts(&sizes, FILE_LIMIT).into_iter();
    let built: Vec<Part> = split.map(|part| build_part(request, &files, &sets, &deleted, part)).collect();
    for &set in built.iter().flat_map(|part| &part.sets) {
        prepared.rules[owners[set]].used = true;
    }
    prepared.parts = built.iter().map(|part| describe(part, &files, &sets)).collect();
    prepared.problem = if prepared.rules.iter().any(|set| set.error.is_some()) {
        Some("rulesUnread")
    } else if built.is_empty() {
        Some("noFiles")
    } else if built.len() > PARTS_LIMIT {
        Some("tooManyParts")
    } else if prepared.parts.iter().any(|part| part.rules > RULES_LIMIT) {
        Some("rulesTooLong")
    } else {
        None
    };
    if prepared.problem.is_some() {
        return Ok((prepared, None));
    }
    let id = random_code();
    prepared.id = Some(id.clone());
    let plan = Plan {
        id,
        ai: request.ai.clone(),
        files: files.into_iter().map(|(file, _)| file).collect(),
        sets,
        parts: built,
        request: (root, remote.clone(), *iid),
        order: 0,
        started: AtomicBool::new(false),
    };
    Ok((prepared, Some(plan)))
}

impl Plan {
    pub fn start(&self) {
        self.started.store(true, Ordering::SeqCst);
    }
}

impl Reviews {
    pub fn prepare(&self, request: &Request) -> Result<Prepared, String> {
        let order = self.order.fetch_add(1, Ordering::SeqCst);
        let (prepared, plan) = prepare(request)?;
        if let Some(plan) = plan {
            self.keep(Plan { order, ..plan });
        }
        Ok(prepared)
    }

    fn keep(&self, plan: Plan) {
        let request = plan.request.clone();
        let mut plans = self.plans.lock().unwrap();
        plans.push(Arc::new(plan));
        let waiting = |known: &Plan| known.request == request && !known.started.load(Ordering::SeqCst);
        let mut orders: Vec<u64> = plans.iter().filter(|known| waiting(known)).map(|known| known.order).collect();
        orders.sort_unstable_by(|a, b| b.cmp(a));
        let oldest = orders.get(WAITING_LIMIT - 1).copied().unwrap_or(0);
        plans.retain(|known| !waiting(known) || known.order >= oldest);
        let extra = plans.len().saturating_sub(PLANS_LIMIT);
        plans.drain(..extra);
    }

    pub(crate) fn plan(&self, id: &str) -> Result<Arc<Plan>, String> {
        let plans = self.plans.lock().unwrap();
        plans.iter().find(|plan| plan.id == id).cloned().ok_or_else(|| app_error!("review.error.planGone"))
    }

    pub fn part(&self, id: &str, part: usize) -> Result<PartText, String> {
        let plan = self.plan(id)?;
        plan.parts.get(part).map(|part| part.text.clone()).ok_or_else(|| app_error!("review.error.planGone"))
    }

    pub fn locate(&self, id: &str, places: &[Place]) -> Result<Vec<Option<u32>>, String> {
        let plan = self.plan(id)?;
        let find = |Place { path, line, code }: &Place| {
            let code = plain(code);
            let file = plan.files.iter().find(|file| file.path == *path && !code.is_empty())?;
            place(&file.lines, *line, &code).filter(|line| line.commentable).map(|line| line.new)
        };
        Ok(places.iter().map(find).collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{review::rules::RuleSource, test_support::Fixture};

    fn typed(id: &str, files: &str, text: &str) -> RuleInput {
        RuleInput {
            id: id.into(),
            name: format!("Set {id}"),
            files: files.into(),
            source: RuleSource::Text { text: text.into() },
        }
    }

    fn request(f: &Fixture, base: &str, head: &str) -> Request {
        Request {
            path: f.0.clone(),
            provider: Provider::Gitlab,
            remote: "origin".into(),
            iid: 7,
            base: base.into(),
            head: head.into(),
            source_branch: "feat/orders".into(),
            target_branch: "main".into(),
            title: "List the orders".into(),
            language: "en".into(),
            ai: AiChoice { provider: "claude".into(), ..AiChoice::default() },
            rules: vec![typed("1", "", "No any.")],
            checks_off: Vec::new(),
            excluded: Vec::new(),
        }
    }

    fn project(label: &str) -> Fixture {
        let f = Fixture::new(label);
        f.run(&["remote", "add", "origin", "/nowhere"]);
        f
    }

    fn sample() -> (Fixture, Request, String) {
        let f = project("review-prepare");
        let lines: Vec<String> = (1..=40).map(|line| format!("const line{line} = {line};")).collect();
        f.write("src/old.ts", &(lines.join("\n") + "\n"));
        f.write("src/gone.ts", "const a = 1;\n");
        f.write("src/name.ts", "const kept = true;\nconst same = true;\n");
        let base = f.commit("feat: start");
        let key = format!("AKIA{}", "IOSFODNN7EXAMPLE");
        let mut lines = lines;
        lines[19] = format!("const line20: any = \"{key}\";");
        f.write("src/old.ts", &(lines.join("\n") + "\n"));
        f.write(".env", "PLAIN_NAME=1\n");
        f.write("package-lock.json", "{}\n");
        f.write("logo.png", "\u{0}\u{1}");
        f.write("data.txt", "a\u{0}b\n");
        f.write("skip.ts", "const skip = 1;\n");
        f.write("huge.ts", &format!("const text = \"{}\";\n", "a".repeat(FILE_LIMIT)));
        std::fs::remove_file(f.0.join("src/gone.ts")).unwrap();
        std::fs::rename(f.0.join("src/name.ts"), f.0.join("src/renamed.ts")).unwrap();
        let head = f.commit("feat: change");
        let mut wanted = request(&f, &base, &head);
        wanted.excluded = vec!["skip.ts".into()];
        (f, wanted, key)
    }

    #[test]
    fn lists_every_file_and_why_some_are_not_sent() {
        let (_f, wanted, _) = sample();
        let prepared = Reviews::default().prepare(&wanted).unwrap();
        let held: Vec<_> = prepared.files.iter().map(|file| (file.path.as_str(), file.held)).collect();
        assert_eq!(
            held,
            [
                (".env", Some(Held::Env)),
                ("data.txt", Some(Held::Binary)),
                ("huge.ts", Some(Held::TooLarge)),
                ("logo.png", Some(Held::Binary)),
                ("package-lock.json", Some(Held::Lock)),
                ("skip.ts", Some(Held::Excluded)),
                ("src/gone.ts", Some(Held::Deleted)),
                ("src/old.ts", None),
                ("src/renamed.ts", Some(Held::Unchanged)),
            ]
        );
        let sent = &prepared.files[7];
        assert_eq!((sent.status.as_str(), sent.masked), ("modified", 1));
        assert!(sent.size > 100);
        assert!(prepared.files.iter().all(|file| file.held.is_none() || (file.size, file.masked) == (0, 0)));
        assert_eq!(prepared.problem, None);
        assert_eq!(prepared.rules, [PreparedRules { id: "1".into(), name: "Set 1".into(), used: true, error: None }]);
    }

    #[test]
    fn the_text_of_a_part_holds_the_change_and_nothing_held_back() {
        let (_f, mut wanted, key) = sample();
        let reviews = Reviews::default();
        let prepared = reviews.prepare(&wanted).unwrap();
        let text = reviews.part(prepared.id.as_deref().unwrap(), 0).unwrap();
        assert_eq!(prepared.parts.len(), 1);
        assert_eq!(prepared.parts[0].files, ["src/old.ts"]);
        assert_eq!(prepared.parts[0].rules, "1. No any.".len());
        assert_eq!(prepared.parts[0].size, text.system.chars().count() + text.message.chars().count());
        assert!(text.system.contains("1. No any.") && text.system.contains("in English"));
        assert!(text.message.contains("   20 + const line20: any = \"[masked]\";"));
        assert!(text.message.contains("   12   const line12 = 12;") && !text.message.contains("line11 "));
        assert!(text.message.contains("src/old.ts:20 any\nsrc/old.ts:20 secret"));
        assert!(text.message.contains("<deleted_files>\nsrc/gone.ts\n</deleted_files>"));
        for hidden in [key.as_str(), ".env", "PLAIN_NAME", "skip.ts", "huge.ts", "package-lock", "data.txt"] {
            assert!(!text.message.contains(hidden) && !text.system.contains(hidden), "{hidden}");
        }
        wanted.checks_off = vec!["any".into()];
        let id = reviews.prepare(&wanted).unwrap().id.unwrap();
        assert!(!reviews.part(&id, 0).unwrap().message.contains("src/old.ts:20 any"));
        assert!(reviews.part(&id, 1).is_err());
    }

    #[test]
    fn older_findings_are_found_again_by_their_code() {
        let (_f, wanted, _) = sample();
        let reviews = Reviews::default();
        let id = reviews.prepare(&wanted).unwrap().id.unwrap();
        let at = |path: &str, line, code: &str| Place { path: path.into(), line, code: code.into() };
        let places = [
            at("src/old.ts", Some(3), "  const line20: any =  \"[masked]\";"),
            at("src/old.ts", Some(20), "const line20 = 20;"),
            at("src/other.ts", Some(20), "const line20: any = \"[masked]\";"),
            at("src/old.ts", Some(20), ""),
        ];
        assert_eq!(reviews.locate(&id, &places).unwrap(), [Some(20), None, None, None]);
        assert!(reviews.locate("gone", &places).is_err());
    }

    #[test]
    fn preparing_twice_changes_only_the_random_tag() {
        let (_f, wanted, _) = sample();
        let reviews = Reviews::default();
        let read = || {
            let id = reviews.prepare(&wanted).unwrap().id.unwrap();
            reviews.part(&id, 0).unwrap()
        };
        let (first, second) = (read(), read());
        assert_eq!(first.system, second.system);
        let tag = |text: &str| text.lines().next().unwrap().trim_matches(['<', '>']).to_owned();
        let (one, two) = (tag(&first.message), tag(&second.message));
        assert_ne!(one, two);
        assert_eq!(one.len(), "material-".len() + 16);
        assert_eq!(first.message.replace(&one, &two), second.message);
        assert!(!first.system.contains(&one));
    }

    #[test]
    fn a_problem_is_named_and_leaves_nothing_to_send() {
        let f = project("review-problems");
        f.write("start.txt", "a\n");
        let base = f.commit("feat: start");
        for index in 0..13 {
            f.write(&format!("d{index}/a.ts"), &"const a = 1;\n".repeat(3_000));
        }
        let head = f.commit("feat: change");
        let all = request(&f, &base, &head);
        let few = Request { excluded: (2..13).map(|index| format!("d{index}/a.ts")).collect(), ..all.clone() };
        let gone = RuleSource::File { path: f.0.join("gone.md") };
        let cases = [
            ("tooManyParts", all.clone()),
            ("noFiles", Request { excluded: (0..13).map(|index| format!("d{index}/a.ts")).collect(), ..all }),
            ("rulesTooLong", Request { rules: vec![typed("1", "", &"a".repeat(RULES_LIMIT))], ..few.clone() }),
            ("rulesUnread", Request { rules: vec![RuleInput { source: gone, ..typed("1", "", "") }], ..few.clone() }),
        ];
        let reviews = Reviews::default();
        for (problem, wanted) in cases {
            let prepared = reviews.prepare(&wanted).unwrap();
            assert_eq!((prepared.problem, prepared.id.clone()), (Some(problem), None));
            assert_eq!(prepared.files.len(), 13);
            assert_eq!(prepared.rules[0].error.is_some(), problem == "rulesUnread");
        }
        assert_eq!(reviews.prepare(&few).unwrap().problem, None);
    }

    #[test]
    fn a_rule_set_goes_only_with_the_files_it_is_for() {
        let f = project("review-scopes");
        f.write("start.txt", "a\n");
        let base = f.commit("feat: start");
        f.write("styles/a.css", &"a { color: red; }\n".repeat(2_500));
        f.write("src/a.ts", &"const a = 1;\n".repeat(3_000));
        let head = f.commit("feat: change");
        let rules = vec![typed("css", "*.css", "Use tokens."), typed("ts", "", "No any."), typed("go", "*.go", "Wrap errors.")];
        let reviews = Reviews::default();
        let prepared = reviews.prepare(&Request { rules, ..request(&f, &base, &head) }).unwrap();
        let id = prepared.id.unwrap();
        assert_eq!(prepared.parts.iter().map(|part| part.files[0].as_str()).collect::<Vec<_>>(), ["src/a.ts", "styles/a.css"]);
        assert_eq!(prepared.rules.iter().map(|set| set.used).collect::<Vec<_>>(), [true, true, false]);
        let (script, style) = (reviews.part(&id, 0).unwrap(), reviews.part(&id, 1).unwrap());
        assert!(!script.system.contains("Use tokens.") && script.system.contains("<rules set=\"1\" name=\"Set ts\">"));
        assert!(style.system.contains("Use tokens.") && style.system.contains("No any."));
        assert!(script.message.contains("<other_files>\nstyles/a.css\n</other_files>"));
        assert!(!style.system.contains("Wrap errors."));
        let plan = reviews.plan(&id).unwrap();
        assert_eq!((plan.parts[0].sets.clone(), plan.parts[1].sets.clone()), (vec![1], vec![0, 1]));
    }

    #[test]
    fn codex_is_refused_before_anything_is_read() {
        let f = project("review-codex");
        for provider in ["", "codex"] {
            let ai = AiChoice { provider: provider.into(), ..AiChoice::default() };
            let error = Reviews::default().prepare(&Request { ai, ..request(&f, "x", "y") }).unwrap_err();
            assert!(error.contains("review.error.codex"), "{error}");
        }
    }

    #[test]
    fn new_preparations_replace_those_that_were_never_sent() {
        let (_f, wanted, _) = sample();
        let reviews = Reviews::default();
        let prepare = |iid| reviews.prepare(&Request { iid, ..wanted.clone() }).unwrap().id.unwrap();
        let known = |id: &String| reviews.plan(id).is_ok();
        let [first, second, third] = [1, 1, 1].map(prepare);
        assert!(!known(&first) && known(&second) && known(&third));
        reviews.plan(&third).unwrap().start();
        let [fourth, fifth] = [1, 1].map(prepare);
        assert!(!known(&second) && known(&third) && known(&fourth) && known(&fifth));
        let others: Vec<String> = (2..8).map(prepare).collect();
        assert!(!known(&third) && known(&fourth) && others.iter().all(known));
    }

    #[test]
    fn two_preparations_started_together_are_both_kept_and_a_slow_older_one_is_not() {
        let (_f, wanted, _) = sample();
        let reviews = Reviews::default();
        let plans = [3, 2, 1].map(|order| Plan { order, ..prepare(&wanted).unwrap().1.unwrap() });
        let ids = [0, 1, 2].map(|index: usize| plans[index].id.clone());
        plans.into_iter().for_each(|plan| reviews.keep(plan));
        assert_eq!(ids.map(|id| reviews.plan(&id).is_ok()), [true, true, false]);
    }
}
