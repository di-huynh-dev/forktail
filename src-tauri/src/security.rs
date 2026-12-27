use forktail_doctor_sdk::{
    Choice, Disposition, Doctor, Error, Offer, Progress, Report, ScanCheck, ScanOptions, Watch,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    env,
    ffi::OsString,
    io::{BufRead, BufReader},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{
        Arc, Mutex, OnceLock, PoisonError,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    thread,
    time::{Duration, Instant, SystemTime},
};

const SHELL_LIMIT: Duration = Duration::from_secs(5);
const QUIT_LIMIT: Duration = Duration::from_secs(2);
const PATH_MARK: &str = "__forktail_path__";
const MAX_DAYS: u64 = 365;

#[derive(Default)]
pub struct Scans {
    running: Mutex<HashMap<PathBuf, Arc<AtomicBool>>>,
}

struct Running<'a> {
    scans: &'a Scans,
    key: PathBuf,
    is_cancelled: Arc<AtomicBool>,
}

impl Drop for Running<'_> {
    fn drop(&mut self) {
        self.scans.lock().remove(&self.key);
    }
}

fn key_of(path: &Path) -> PathBuf {
    path.canonicalize().unwrap_or_else(|_| path.to_path_buf())
}

impl Scans {
    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<PathBuf, Arc<AtomicBool>>> {
        self.running.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn start(&self, path: &Path) -> Result<Running<'_>, String> {
        let key = key_of(path);
        let mut running = self.lock();
        if running.contains_key(&key) {
            return Err(app_error!("security.error.alreadyRunning"));
        }
        let is_cancelled = Arc::new(AtomicBool::new(false));
        running.insert(key.clone(), is_cancelled.clone());
        Ok(Running {
            scans: self,
            key,
            is_cancelled,
        })
    }

    pub fn cancel(&self, path: &Path) {
        if let Some(is_cancelled) = self.lock().get(&key_of(path)) {
            is_cancelled.store(true, Ordering::Relaxed);
        }
    }

    pub fn stop_all(&self) {
        for is_cancelled in self.lock().values() {
            is_cancelled.store(true, Ordering::Relaxed);
        }
        let started = Instant::now();
        while !self.lock().is_empty() && started.elapsed() < QUIT_LIMIT {
            thread::sleep(Duration::from_millis(20));
        }
    }
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case", tag = "kind")]
pub enum Request {
    Packages { tool: String, names: usize },
    SourceRules { tool: String },
    Other { text: String },
}

impl From<&Offer> for Request {
    fn from(offer: &Offer) -> Self {
        match offer {
            Offer::Packages { tool, names } => Self::Packages {
                tool: (*tool).into(),
                names: *names,
            },
            Offer::SourceRules { tool } => Self::SourceRules {
                tool: (*tool).into(),
            },
            other => Self::Other {
                text: other.to_string(),
            },
        }
    }
}

#[derive(Serialize)]
pub struct Preview {
    requests: Vec<Request>,
    tools: Vec<&'static str>,
    gaps: Vec<ScanCheck>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "snake_case", tag = "kind", content = "tool")]
pub enum Event {
    Started(String),
    Finished(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Decision {
    Open,
    AcceptedRisk,
    FalsePositive,
}

#[derive(Deserialize)]
pub struct Verdict {
    finding: String,
    decision: Decision,
    reason: String,
    days: Option<u64>,
}

fn text_of(error: Error) -> String {
    match error {
        Error::Cancelled => app_error!("security.error.cancelled"),
        Error::NewerDatabase { .. } => app_error!("security.error.newerData"),
        Error::Storage(detail) => app_error!("security.error.storage", detail = detail),
        other => app_error!("security.error.failed", detail = other),
    }
}

fn reports_of_issue(report: &Report, finding: &str, decision: Decision) -> Vec<String> {
    let rows = &report.findings;
    let key = rows
        .iter()
        .find(|row| row.id.as_str() == finding)
        .map(|row| &row.review_key);
    let others = rows.iter().filter(|row| {
        Some(&row.review_key) == key
            && row.id.as_str() != finding
            && row.is_open == (decision != Decision::Open)
    });
    std::iter::once(finding.to_owned())
        .chain(others.map(|row| row.id.as_str().to_owned()))
        .collect()
}

struct Desk {
    data: PathBuf,
    options: ScanOptions,
}

impl Desk {
    fn of_this_computer() -> Result<Self, String> {
        let data =
            Doctor::default_data_dir().ok_or_else(|| app_error!("security.error.noDataFolder"))?;
        Ok(Self {
            data,
            options: ScanOptions::default(),
        })
    }

    fn with_tools() -> Result<Self, String> {
        let mut desk = Self::of_this_computer()?;
        desk.options = ScanOptions {
            search_path: Some(search_path()),
            is_embedded: true,
            ..ScanOptions::default()
        };
        Ok(desk)
    }

    fn doctor(&self) -> Result<Doctor, String> {
        Doctor::open(&self.data).map_err(text_of)
    }

    fn report(&self, path: &Path) -> Result<Option<Report>, String> {
        if !self.data.is_dir() {
            return Ok(None);
        }
        match self.doctor()?.report_for_path(path) {
            Ok(report) => Ok(Some(report)),
            Err(Error::NotFound(_)) => Ok(None),
            Err(error) => Err(text_of(error)),
        }
    }

    fn preview(&self, path: &Path) -> Result<Preview, String> {
        let preview = self
            .doctor()?
            .preview_scan(path, &self.options)
            .map_err(text_of)?;
        Ok(Preview {
            requests: preview.offers.iter().map(Request::from).collect(),
            tools: preview.tools,
            gaps: preview.gaps,
        })
    }

    fn scan(
        &self,
        scans: &Scans,
        path: &Path,
        is_online: bool,
        send: &(dyn Fn(Event) + Sync),
    ) -> Result<Report, String> {
        let running = scans.start(path)?;
        let watch = Watch {
            is_cancelled: &running.is_cancelled,
            on_progress: &|progress| match progress {
                Progress::Started(tool) => send(Event::Started(tool.into())),
                Progress::Finished(tool) => send(Event::Finished(tool.into())),
                _ => {}
            },
        };
        self.doctor()?
            .scan(path, &self.options, is_online, &watch)
            .map_err(text_of)
    }

    fn decide(&self, path: &Path, verdict: &Verdict) -> Result<Report, String> {
        let reason = verdict.reason.trim();
        if reason.is_empty() && verdict.decision != Decision::Open {
            return Err(app_error!("security.error.reasonMissing"));
        }
        let (disposition, expires_at) = match verdict.decision {
            Decision::Open => (Disposition::Open, None),
            Decision::FalsePositive => (Disposition::FalsePositive, None),
            Decision::AcceptedRisk => {
                let days = verdict.days.unwrap_or_default();
                if !(1..=MAX_DAYS).contains(&days) {
                    return Err(app_error!("security.error.daysMissing", max = MAX_DAYS));
                }
                let end = SystemTime::now() + Duration::from_secs(days * 86_400);
                (Disposition::AcceptedRisk, end.try_into().ok())
            }
        };
        let actor = env::var("USER")
            .or_else(|_| env::var("USERNAME"))
            .unwrap_or_else(|_| "unknown".into());
        let choice = Choice {
            disposition,
            reason,
            actor: &actor,
            expires_at,
        };
        let project = Doctor::project_id(path).map_err(text_of)?;
        let mut doctor = self.doctor()?;
        let report = doctor.report(&project).map_err(text_of)?;
        for finding in reports_of_issue(&report, &verdict.finding, verdict.decision) {
            doctor
                .decide(&project, &finding, &choice)
                .map_err(text_of)?;
        }
        doctor.report(&project).map_err(text_of)
    }
}

fn search_path() -> OsString {
    let own = env::var_os("PATH").unwrap_or_default();
    let shell = login_path().unwrap_or_default();
    let folders = env::split_paths(&shell)
        .chain(env::split_paths(&own))
        .chain(crate::commit_message::search_dirs())
        .filter(|folder| folder.is_absolute());
    env::join_paths(folders).unwrap_or(own)
}

fn login_path() -> Option<OsString> {
    static FOUND: OnceLock<Option<OsString>> = OnceLock::new();
    FOUND
        .get_or_init(|| {
            if cfg!(windows) {
                return None;
            }
            shell_path(env::var_os("SHELL")?, SHELL_LIMIT)
        })
        .clone()
}

fn shell_path(shell: OsString, limit: Duration) -> Option<OsString> {
    let mut command = Command::new(shell);
    command
        .args(["-ilc", &format!("echo {PATH_MARK}; printenv PATH")])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    let mut child = command.spawn().ok()?;
    let output = child.stdout.take()?;
    let (sender, receiver) = mpsc::channel();
    thread::spawn(move || {
        let mut lines = BufReader::new(output).lines().map_while(Result::ok);
        if lines.any(|line| line.trim_end().ends_with(PATH_MARK)) {
            let _ = sender.send(lines.next());
        }
    });
    let found = receiver.recv_timeout(limit).ok().flatten();
    let _ = child.kill();
    let _ = child.wait();
    found.filter(|path| !path.is_empty()).map(OsString::from)
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| app_error!("security.error.failed", detail = error))?
}

#[tauri::command]
pub async fn security_report(path: PathBuf) -> Result<Option<Report>, String> {
    blocking(move || Desk::of_this_computer()?.report(&path)).await
}

#[tauri::command]
pub async fn security_preview(path: PathBuf) -> Result<Preview, String> {
    blocking(move || Desk::with_tools()?.preview(&path)).await
}

#[tauri::command]
pub async fn security_scan(
    scans: tauri::State<'_, Arc<Scans>>,
    path: PathBuf,
    online: bool,
    on_event: tauri::ipc::Channel<Event>,
) -> Result<Report, String> {
    let scans = scans.inner().clone();
    blocking(move || {
        Desk::with_tools()?.scan(&scans, &path, online, &|event| {
            let _ = on_event.send(event);
        })
    })
    .await
}

#[tauri::command]
pub fn security_cancel(scans: tauri::State<'_, Arc<Scans>>, path: PathBuf) {
    scans.cancel(&path);
}

#[tauri::command]
pub async fn security_decide(path: PathBuf, verdict: Verdict) -> Result<Report, String> {
    blocking(move || Desk::of_this_computer()?.decide(&path, &verdict)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_error::param;
    use crate::test_support;
    use forktail_doctor_sdk::Freshness;
    use std::fs;

    const RESULT: &str = r#"{"version":"2.1.0","runs":[{"tool":{"driver":{"name":"gitleaks"}},"results":[{"ruleId":"api-key","partialFingerprints":{"place":"a"},"locations":[{"physicalLocation":{"artifactLocation":{"uri":"a.env"},"region":{"startLine":1}}}]}]}]}"#;

    const NO_RESULT: &str =
        r#"{"version":"2.1.0","runs":[{"tool":{"driver":{"name":"gitleaks"}},"results":[]}]}"#;
    const PRINT_RESULT: &str = if cfg!(windows) {
        "type \"%~dp0result.json\""
    } else {
        "cat \"$(dirname \"$0\")/result.json\""
    };
    const WAIT: &str = if cfg!(windows) {
        "\"%SystemRoot%\\System32\\ping.exe\" -n 61 127.0.0.1 >nul"
    } else {
        "sleep 60"
    };

    #[cfg(windows)]
    fn tool(folder: &Path, name: &str, script: &str) -> PathBuf {
        let path = folder.join(format!("{name}.cmd"));
        fs::write(&path, format!("@echo off\r\n{script}\r\n")).unwrap();
        path
    }

    #[cfg(unix)]
    fn tool(folder: &Path, name: &str, script: &str) -> PathBuf {
        use std::os::unix::fs::PermissionsExt;
        let path = folder.join(name);
        fs::write(&path, format!("#!/bin/sh\n{script}\n")).unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
        path
    }

    fn system_folders() -> Vec<PathBuf> {
        if !cfg!(windows) {
            return vec!["/bin".into(), "/usr/bin".into()];
        }
        let path = env::var_os("PATH").unwrap();
        env::split_paths(&path)
            .find(|folder| folder.join("git.exe").is_file())
            .into_iter()
            .collect()
    }

    fn desk(root: &Path, script: &str, result: &str) -> Desk {
        let tools = root.join("tools");
        fs::create_dir_all(&tools).unwrap();
        fs::create_dir_all(root.join("app")).unwrap();
        fs::write(root.join("app/a.env"), "KEY=synthetic\n").unwrap();
        fs::write(tools.join("result.json"), result).unwrap();
        tool(&tools, "gitleaks", script);
        let folders = [vec![tools], system_folders()].concat();
        Desk {
            data: root.join("data"),
            options: ScanOptions {
                search_path: Some(env::join_paths(folders).unwrap()),
                is_embedded: true,
                ..ScanOptions::default()
            },
        }
    }

    fn verdict(finding: &str, decision: Decision, reason: &str, days: Option<u64>) -> Verdict {
        Verdict {
            finding: finding.into(),
            decision,
            reason: reason.into(),
            days,
        }
    }

    fn is_message(message: &str, key: &str) -> bool {
        message.contains(&format!("\"{key}\""))
    }

    #[test]
    fn reading_results_of_an_unchecked_repository_creates_nothing() {
        let root = test_support::Fixture::folder("security-unchecked");
        let desk = desk(&root.0, "exit 0", NO_RESULT);
        assert!(desk.report(&root.0.join("app")).unwrap().is_none());
        assert!(!desk.data.exists());
        desk.doctor().unwrap();
        assert!(desk.report(&root.0.join("app")).unwrap().is_none());
    }

    #[test]
    fn a_check_without_findings_counts_zero_and_an_area_without_a_check_has_no_count() {
        let root = test_support::Fixture::folder("security-zero");
        let desk = desk(&root.0, PRINT_RESULT, NO_RESULT);
        let app = root.0.join("app");
        assert!(desk.report(&app).unwrap().is_none());
        desk.scan(&Scans::default(), &app, false, &|_| {}).unwrap();
        let shown = serde_json::to_value(desk.report(&app).unwrap().unwrap()).unwrap();
        let zero = serde_json::json!({"critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0, "unknown": 0});
        assert_eq!(shown["summary"]["secrets"], zero);
        let areas = shown["summary"].as_object().unwrap();
        assert!(areas["dependencies"].is_null());
        assert!(shown["findings"].as_array().unwrap().is_empty());
        assert!(shown["steps"].as_array().unwrap().is_empty());
        assert!(shown["checked_at"].is_string());
    }

    #[test]
    fn the_age_of_advisory_data_has_the_names_the_interface_knows() {
        let ages = [Freshness::Current, Freshness::Stale, Freshness::Unknown];
        let expected = serde_json::json!(["current", "stale", "unknown"]);
        assert_eq!(serde_json::to_value(ages).unwrap(), expected);
    }

    #[test]
    fn a_scan_reports_its_progress_and_keeps_decisions() {
        let root = test_support::Fixture::folder("security-scan");
        let desk = desk(&root.0, PRINT_RESULT, RESULT);
        let app = root.0.join("app");
        let preview = desk.preview(&app).unwrap();
        assert_eq!(preview.tools, ["Gitleaks"]);
        assert!(preview.requests.is_empty());
        assert!(!preview.gaps.is_empty());

        let scans = Scans::default();
        let seen = Mutex::new(Vec::new());
        let send = |event| seen.lock().unwrap().push(event);
        let report = desk.scan(&scans, &app, false, &send).unwrap();
        let expected = [
            Event::Started("Gitleaks".into()),
            Event::Finished("Gitleaks".into()),
        ];
        assert_eq!(*seen.lock().unwrap(), expected);
        assert!(scans.lock().is_empty());
        assert_eq!(report.findings.len(), 1);

        let shown = serde_json::to_value(&report).unwrap();
        let has = |part: &serde_json::Value, names: &str| {
            for name in names.split(' ') {
                assert!(part.get(name).is_some(), "the interface reads {name}");
            }
        };
        has(
            &shown,
            "checked_at revision has_uncommitted_changes summary steps coverage findings",
        );
        has(
            &shown["coverage"][0],
            "category tool scope state scope_state data_freshness detail at is_old",
        );
        has(
            &shown["findings"][0],
            "id review_key category tool severity rule title package installed affected fixes advisories use brought_in_by place reference is_open status reason expires_at",
        );
        has(
            &shown["steps"][0],
            "kind category severity dependency_use subject installed brought_in_by exposed_at target without_target places findings",
        );

        let finding = report.findings[0].id.as_str().to_owned();
        let decide =
            |decision, reason, days| desk.decide(&app, &verdict(&finding, decision, reason, days));
        let missing = decide(Decision::FalsePositive, "  ", None).unwrap_err();
        assert!(is_message(&missing, "security.error.reasonMissing"));
        for days in [None, Some(0), Some(MAX_DAYS + 1), Some(u64::MAX)] {
            let refused = decide(Decision::AcceptedRisk, "Synthetic", days).unwrap_err();
            let max = param(&refused, "security.error.daysMissing", "max");
            assert_eq!(max.as_deref(), Some("365"));
        }
        let report = decide(Decision::AcceptedRisk, "Synthetic", Some(30)).unwrap();
        assert!(!report.findings[0].is_open);
        assert!(report.findings[0].expires_at.is_some());
        let report = decide(Decision::Open, "", None).unwrap();
        assert!(report.findings[0].is_open);
        let saved = desk.report(&app).unwrap().unwrap();
        assert!(saved.findings[0].is_open);
    }

    #[test]
    fn a_decision_covers_every_report_of_the_same_issue() {
        let root = test_support::Fixture::folder("security-shared");
        let result = RESULT.replace(
            r#"{"ruleId":"api-key""#,
            r#"{"ruleId":"other","partialFingerprints":{"place":"b"},"locations":[{"physicalLocation":{"artifactLocation":{"uri":"b.env"},"region":{"startLine":1}}}]},{"ruleId":"third","partialFingerprints":{"place":"c"},"locations":[{"physicalLocation":{"artifactLocation":{"uri":"c.env"},"region":{"startLine":1}}}]},{"ruleId":"api-key""#,
        );
        let desk = desk(&root.0, PRINT_RESULT, &result);
        let app = root.0.join("app");
        let mut report = desk.scan(&Scans::default(), &app, false, &|_| {}).unwrap();
        assert_eq!(report.findings.len(), 3);
        let ids: Vec<_> = report
            .findings
            .iter()
            .map(|row| row.id.as_str().to_owned())
            .collect();
        report.findings[1].review_key = report.findings[0].review_key.clone();
        let of =
            |report: &Report, at: usize, decision| reports_of_issue(report, &ids[at], decision);

        assert_eq!(of(&report, 0, Decision::FalsePositive), ids[..2]);
        assert_eq!(of(&report, 2, Decision::FalsePositive), ids[2..]);
        report.findings[1].is_open = false;
        assert_eq!(of(&report, 0, Decision::AcceptedRisk), ids[..1]);
        report.findings[0].is_open = false;
        assert_eq!(of(&report, 0, Decision::Open), ids[..2]);
        assert_eq!(reports_of_issue(&report, "gone", Decision::Open), ["gone"]);
    }

    #[test]
    fn a_running_scan_can_be_stopped_and_is_the_only_one_of_its_repository() {
        let root = test_support::Fixture::folder("security-stop");
        let desk = desk(&root.0, WAIT, NO_RESULT);
        let app = root.0.join("app");
        let scans = Scans::default();
        let (sender, receiver) = mpsc::channel();
        let sender = Mutex::new(sender);
        let started = Instant::now();
        let result = thread::scope(|scope| {
            let scan = scope.spawn(|| {
                let send = |event| {
                    let _ = sender.lock().unwrap().send(event);
                };
                desk.scan(&scans, &app, false, &send).map(drop)
            });
            receiver.recv_timeout(Duration::from_secs(20)).unwrap();
            let second = desk.scan(&scans, &app, false, &|_| {}).map(drop);
            let second = second.unwrap_err();
            assert!(is_message(&second, "security.error.alreadyRunning"));
            scans.cancel(&root.0);
            assert!(
                !scans
                    .lock()
                    .values()
                    .any(|flag| flag.load(Ordering::Relaxed))
            );
            scans.stop_all();
            assert!(scans.lock().is_empty());
            scan.join().unwrap()
        });
        let stopped = result.unwrap_err();
        assert!(is_message(&stopped, "security.error.cancelled"));
        assert!(started.elapsed() < Duration::from_secs(30));
        assert!(desk.report(&app).unwrap().is_none());
    }

    #[test]
    fn requests_name_what_leaves_the_computer() {
        let request = Request::from(&Offer::Packages {
            tool: "yarn audit",
            names: 3,
        });
        let sent = serde_json::to_value(request).unwrap();
        let expected = serde_json::json!({"kind": "packages", "tool": "yarn audit", "names": 3});
        assert_eq!(sent, expected);
        let event = serde_json::to_value(Event::Started("Gitleaks".into())).unwrap();
        let expected = serde_json::json!({"kind": "started", "tool": "Gitleaks"});
        assert_eq!(event, expected);
    }

    #[cfg(unix)]
    #[test]
    fn the_login_shell_gives_its_path_despite_other_output() {
        let root = test_support::Fixture::folder("security-shell");
        let script = "echo Welcome\nPATH=/synthetic/bin:$PATH\nexport PATH\neval \"$2\"";
        let shell = tool(&root.0, "shell", script);
        let path = shell_path(shell.into(), Duration::from_secs(20)).unwrap();
        let first = env::split_paths(&path).next();
        assert_eq!(first, Some("/synthetic/bin".into()));
        let slow = tool(&root.0, "slow", "sleep 60");
        let started = Instant::now();
        assert!(shell_path(slow.into(), Duration::from_millis(300)).is_none());
        assert!(started.elapsed() < Duration::from_secs(20));
    }
}
