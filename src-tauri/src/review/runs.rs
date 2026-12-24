use super::{
    answer::{AiFinding, Outcome, Reader, Rejected},
    prepare::{Part, Plan, Reviews},
};
use crate::commit_message::{AiChoice, Ask, ask_provider};
use serde::Serialize;
use std::{
    collections::hash_map::Entry,
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicUsize, Ordering},
    },
    thread,
    time::Duration,
};

const AT_ONCE: usize = 3;
const PART_TIMEOUT: Duration = Duration::from_secs(300);

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Event {
    Started { part: usize },
    Findings { part: usize, findings: Vec<AiFinding> },
    Done { part: usize, rejected: Vec<Rejected> },
    Failed { part: usize, reason: String, rejected: Vec<Rejected> },
}

type Asker<'a> = dyn Fn(&Ask, &AiChoice, &AtomicBool, &mut dyn FnMut(&str)) -> Result<String, String> + Sync + 'a;

impl Reviews {
    pub fn run(&self, id: &str, parts: Option<&[usize]>, on_event: &(dyn Fn(Event) + Sync)) -> Result<(), String> {
        self.run_with(id, parts, on_event, &ask_provider)
    }

    fn run_with(
        &self,
        id: &str,
        parts: Option<&[usize]>,
        on_event: &(dyn Fn(Event) + Sync),
        ask: &Asker,
    ) -> Result<(), String> {
        let plan = self.plan(id)?;
        let mut wanted = parts.map_or_else(|| (0..plan.parts.len()).collect(), <[usize]>::to_vec);
        wanted.sort_unstable();
        wanted.dedup();
        if wanted.last().is_none_or(|&part| part >= plan.parts.len()) {
            return Err(app_error!("review.error.planGone"));
        }
        let cancelled = Arc::new(AtomicBool::new(false));
        match self.running.lock().unwrap().entry(id.to_owned()) {
            Entry::Occupied(_) => return Err(app_error!("review.error.running")),
            Entry::Vacant(free) => free.insert(cancelled.clone()),
        };
        plan.start();
        let next = AtomicUsize::new(0);
        let work = || {
            while let Some(&part) = wanted.get(next.fetch_add(1, Ordering::Relaxed)) {
                if cancelled.load(Ordering::SeqCst) {
                    return;
                }
                on_event(Event::Started { part });
                let result = run_part(&plan, part, &cancelled, on_event, ask);
                if !cancelled.load(Ordering::SeqCst) {
                    on_event(result);
                }
            }
        };
        let finished = thread::scope(|scope| {
            let workers: Vec<_> = (0..AT_ONCE.min(wanted.len())).map(|_| scope.spawn(work)).collect();
            let ended: Vec<_> = workers.into_iter().map(|worker| worker.join()).collect();
            ended.iter().all(Result::is_ok)
        });
        self.running.lock().unwrap().remove(id);
        if cancelled.load(Ordering::SeqCst) {
            return Err(app_error!("commitMessage.error.cancelled"));
        }
        if finished { Ok(()) } else { Err(app_error!("review.error.unreadable")) }
    }

    pub fn cancel(&self, id: &str) {
        if let Some(flag) = self.running.lock().unwrap().get(id) {
            flag.store(true, Ordering::SeqCst);
        }
    }
}

fn run_part(plan: &Plan, part: usize, cancelled: &AtomicBool, on_event: &(dyn Fn(Event) + Sync), ask: &Asker) -> Event {
    let Part { files, sets, text } = &plan.parts[part];
    let files = files.iter().map(|&index| &plan.files[index]).collect();
    let mut reader = Reader::new(files, sets.iter().map(|&index| &plan.sets[index]).collect());
    let question = Ask { system: &text.system, prompt: &text.message, timeout: PART_TIMEOUT };
    let reply = ask(&question, &plan.ai, cancelled, &mut |piece| {
        let findings = reader.push(piece);
        if !findings.is_empty() {
            on_event(Event::Findings { part, findings });
        }
    });
    let Outcome { rejected, understood } = reader.finish();
    match reply {
        Ok(_) if understood => Event::Done { part, rejected },
        Ok(_) => Event::Failed { part, reason: app_error!("review.error.unreadable"), rejected },
        Err(reason) => Event::Failed { part, reason, rejected },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        hosting::Provider,
        review::{
            prepare::Request,
            rules::{RuleInput, RuleSource},
        },
        test_support::Fixture,
    };
    use std::{sync::Mutex, time::Instant};

    const NONE: &str = "{\"none\":true}\n";

    fn plan(reviews: &Reviews, folders: usize) -> (Fixture, String) {
        let f = Fixture::new("review-run");
        f.run(&["remote", "add", "origin", "/nowhere"]);
        f.write("start.txt", "a\n");
        let base = f.commit("feat: start");
        for index in 0..folders {
            f.write(&format!("d{index}/a.ts"), &"const a = 1;\n".repeat(3_000));
        }
        let head = f.commit("feat: change");
        let request = Request {
            path: f.0.clone(),
            provider: Provider::Gitlab,
            remote: "origin".into(),
            iid: 7,
            base,
            head,
            source_branch: "feat/a".into(),
            target_branch: "main".into(),
            title: "Đơn hàng".into(),
            language: "vi".into(),
            ai: AiChoice { provider: "claude".into(), ..AiChoice::default() },
            rules: vec![RuleInput {
                id: "1".into(),
                name: "Team".into(),
                files: String::new(),
                source: RuleSource::Text { text: "Không dùng any.".into() },
            }],
            checks_off: Vec::new(),
            excluded: Vec::new(),
        };
        let prepared = reviews.prepare(&request).unwrap();
        assert_eq!(prepared.parts.len(), folders);
        (f, prepared.id.unwrap())
    }

    fn finding(prompt: &str) -> String {
        let path = prompt.split("<file path=\"").nth(1).unwrap().split('"').next().unwrap();
        format!("{{\"file\":\"{path}\",\"line\":1,\"code\":\"const a = 1;\",\"set\":1,\"rule\":\"1\",\"level\":\"must\",\"comment\":\"c\"}}\n")
    }

    fn finished(events: &[Event]) -> Vec<(usize, bool)> {
        let mut parts: Vec<_> = events
            .iter()
            .filter_map(|event| match event {
                Event::Done { part, .. } => Some((*part, true)),
                Event::Failed { part, .. } => Some((*part, false)),
                _ => None,
            })
            .collect();
        parts.sort_unstable();
        parts
    }

    #[test]
    fn three_parts_run_at_once_and_a_failed_one_can_run_again_alone() {
        let reviews = Reviews::default();
        let (_f, id) = plan(&reviews, 7);
        let (now, most, broken) = (AtomicUsize::new(0), AtomicUsize::new(0), AtomicBool::new(true));
        let ask = |ask: &Ask, _: &AiChoice, _: &AtomicBool, on_text: &mut dyn FnMut(&str)| {
            most.fetch_max(now.fetch_add(1, Ordering::SeqCst) + 1, Ordering::SeqCst);
            thread::sleep(Duration::from_millis(60));
            now.fetch_sub(1, Ordering::SeqCst);
            if ask.prompt.contains("<file path=\"d2/a.ts\"") && broken.load(Ordering::SeqCst) {
                return Err("limit".into());
            }
            let reply = finding(ask.prompt);
            let (first, second) = reply.split_at(20);
            on_text(first);
            on_text(second);
            Ok(reply)
        };
        let events = Mutex::new(Vec::new());
        let keep = |event| events.lock().unwrap().push(event);
        reviews.run_with(&id, None, &keep, &ask).unwrap();
        let first = std::mem::take(&mut *events.lock().unwrap());
        assert_eq!(most.load(Ordering::SeqCst), 3);
        assert_eq!(finished(&first), [(0, true), (1, true), (2, false), (3, true), (4, true), (5, true), (6, true)]);
        assert!(first.contains(&Event::Failed { part: 2, reason: "limit".into(), rejected: Vec::new() }));
        let found = first.iter().filter_map(|event| match event {
            Event::Findings { part, findings } => Some((*part, findings[0].path.clone(), findings[0].line)),
            _ => None,
        });
        let mut found: Vec<_> = found.collect();
        found.sort_unstable();
        assert_eq!(found.len(), 6);
        assert_eq!(found[2], (3, "d3/a.ts".into(), Some(1)));
        broken.store(false, Ordering::SeqCst);
        reviews.run_with(&id, Some(&[2, 2]), &keep, &ask).unwrap();
        assert_eq!(finished(&events.lock().unwrap()), [(2, true)]);
        assert!(matches!(events.lock().unwrap()[0], Event::Started { part: 2 }));
    }

    #[test]
    fn a_reply_that_cannot_be_read_is_a_failure_and_never_a_clean_result() {
        let reviews = Reviews::default();
        let (_f, id) = plan(&reviews, 1);
        for (reply, clean) in [(NONE, true), ("", false), ("Looks good to me!", false), ("{\"file\":\"a.ts\"", false)] {
            let events = Mutex::new(Vec::new());
            let ask = |_: &Ask, _: &AiChoice, _: &AtomicBool, on_text: &mut dyn FnMut(&str)| {
                on_text(reply);
                Ok(reply.to_owned())
            };
            reviews.run_with(&id, None, &|event| events.lock().unwrap().push(event), &ask).unwrap();
            let events = events.into_inner().unwrap();
            assert_eq!(finished(&events), [(0, clean)], "{reply}");
            let named = |event: &Event| matches!(event, Event::Failed { reason, .. } if reason.contains("review.error.unreadable"));
            assert_eq!(events.iter().any(named), !clean);
        }
    }

    #[test]
    fn stopping_one_review_keeps_its_findings_and_leaves_the_other_running() {
        let reviews = Reviews::default();
        let (_f, first) = plan(&reviews, 4);
        let (_g, second) = plan(&reviews, 1);
        let ask = |ask: &Ask, _: &AiChoice, cancelled: &AtomicBool, on_text: &mut dyn FnMut(&str)| {
            on_text(&finding(ask.prompt));
            let start = Instant::now();
            while start.elapsed() < Duration::from_millis(600) {
                if cancelled.load(Ordering::SeqCst) {
                    return Err("stopped".into());
                }
                thread::sleep(Duration::from_millis(5));
            }
            Ok(String::new())
        };
        let (one, two) = (Mutex::new(Vec::new()), Mutex::new(Vec::new()));
        thread::scope(|scope| {
            let stopped = scope.spawn(|| reviews.run_with(&first, None, &|event| one.lock().unwrap().push(event), &ask));
            let kept = scope.spawn(|| reviews.run_with(&second, None, &|event| two.lock().unwrap().push(event), &ask));
            thread::sleep(Duration::from_millis(200));
            let again = reviews.run_with(&second, None, &|_| {}, &ask).unwrap_err();
            assert!(again.contains("review.error.running"), "{again}");
            reviews.cancel(&first);
            assert!(stopped.join().unwrap().unwrap_err().contains("commitMessage.error.cancelled"));
            kept.join().unwrap().unwrap();
        });
        let one = one.into_inner().unwrap();
        assert_eq!(one.iter().filter(|event| matches!(event, Event::Findings { .. })).count(), 3);
        assert_eq!(one.iter().filter(|event| matches!(event, Event::Started { .. })).count(), 3);
        assert_eq!(finished(&one), []);
        assert_eq!(finished(&two.into_inner().unwrap()), [(0, true)]);
        reviews.cancel("unknown");
    }

    #[test]
    fn an_unknown_plan_or_part_sends_nothing() {
        let reviews = Reviews::default();
        let (_f, id) = plan(&reviews, 1);
        let asked = AtomicUsize::new(0);
        let ask = |_: &Ask, _: &AiChoice, _: &AtomicBool, _: &mut dyn FnMut(&str)| {
            asked.fetch_add(1, Ordering::SeqCst);
            Ok(String::new())
        };
        for (id, parts) in [("unknown", None), (id.as_str(), Some(&[1][..]))] {
            let error = reviews.run_with(id, parts, &|_| {}, &ask).unwrap_err();
            assert!(error.contains("review.error.planGone"), "{error}");
        }
        assert_eq!(asked.load(Ordering::SeqCst), 0);
    }

    #[cfg(unix)]
    #[test]
    fn claude_gets_exactly_the_text_that_was_shown() {
        use crate::commit_message::ask_claude;
        use std::{fs, process::Command};
        let reviews = Reviews::default();
        let (f, id) = plan(&reviews, 1);
        let script = f.0.join("claude");
        let body = "cat > \"$0.input\"\nwhile [ \"$1\" != \"--system-prompt-file\" ]; do shift; done\ncat \"$2\" > \"$0.system\"\necho '{\"type\":\"result\",\"is_error\":false,\"result\":\"{\\\"none\\\":true}\"}'\n";
        fs::write(&script, body).unwrap();
        let ask = |ask: &Ask, choice: &AiChoice, cancelled: &AtomicBool, on_text: &mut dyn FnMut(&str)| {
            let mut command = Command::new("sh");
            command.arg(&script);
            ask_claude(command, ask, choice, cancelled, on_text)
        };
        let events = Mutex::new(Vec::new());
        reviews.run_with(&id, None, &|event| events.lock().unwrap().push(event), &ask).unwrap();
        let shown = reviews.part(&id, 0).unwrap();
        assert_eq!(fs::read(f.0.join("claude.input")).unwrap(), shown.message.as_bytes());
        assert_eq!(fs::read(f.0.join("claude.system")).unwrap(), shown.system.as_bytes());
        assert_eq!(finished(&events.into_inner().unwrap()), [(0, true)]);
    }
}
