use crate::repository::{git_command, inspect_repository};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs::{self, DirBuilder, File},
    io::{BufRead, BufReader, Write},
    path::{Path, PathBuf},
    process::{Child, Command, ExitStatus, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

/// AI runs started from the commit form, keyed by repository, so a second
/// request or the cancel button can stop the one already running.
#[derive(Default)]
pub struct CommitMessages {
    running: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

/// The AI provider, model and reasoning effort chosen in Forktail's settings.
/// Empty model and reasoning keep the provider's own configuration.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChoice {
    #[serde(default)]
    pub provider: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub reasoning: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiModel {
    slug: String,
    name: String,
    description: String,
    default_reasoning: String,
    reasoning: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct GeneratedMessage {
    pub summary: String,
    pub description: String,
}

const DIFF_LIMIT: usize = 60_000;
const TIMEOUT: Duration = Duration::from_secs(180);
const CLAUDE_SYSTEM_PROMPT: &str = "You write texts for a Git client. Follow the instructions in the message and reply with only the text they ask for.";
const EMPTY_TREE: &str = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
// Appended after the editable instructions so the reply can always be parsed.
const OUTPUT_RULES: &str = "Your whole reply is used verbatim as the commit message: the summary on the first line, then a blank line and the description. Do not add code fences, quotes, notes about what you checked or skipped, risks or next steps. Do not run commands or edit files; everything you need is below.";

impl CommitMessages {
    pub fn cancel(&self, path: &str) {
        if let Some(flag) = self.running.lock().unwrap().remove(path) {
            flag.store(true, Ordering::SeqCst);
        }
    }

    pub fn generate(
        &self,
        path: &str,
        instructions: &str,
        amend: bool,
        choice: &AiChoice,
    ) -> Result<GeneratedMessage, String> {
        let cancelled = Arc::new(AtomicBool::new(false));
        if let Some(previous) = self
            .running
            .lock()
            .unwrap()
            .insert(path.to_owned(), cancelled.clone())
        {
            previous.store(true, Ordering::SeqCst);
        }
        let result = generate(Path::new(path), instructions, amend, choice, &cancelled);
        let mut running = self.running.lock().unwrap();
        if running
            .get(path)
            .is_some_and(|flag| Arc::ptr_eq(flag, &cancelled))
        {
            running.remove(path);
        }
        result
    }
}

/// Refuses a provider, model or reasoning value that could reach a command line or a
/// configuration override. Shared with the commit explanation, which runs the same providers.
pub(crate) fn validate_choice(choice: &AiChoice) -> Result<(), String> {
    for value in [&choice.provider, &choice.reasoning] {
        if !value.is_empty() && !valid_name(value) {
            return Err(app_error!("commitMessage.error.invalidModel"));
        }
    }
    // OpenRouter slugs are `vendor/model`, so the slash is allowed only for that provider.
    if !choice.model.is_empty()
        && !if choice.provider == "openrouter" {
            valid_model_slug(&choice.model)
        } else {
            valid_name(&choice.model)
        }
    {
        return Err(app_error!("commitMessage.error.invalidModel"));
    }
    Ok(())
}

fn generate(
    path: &Path,
    instructions: &str,
    amend: bool,
    choice: &AiChoice,
    cancelled: &AtomicBool,
) -> Result<GeneratedMessage, String> {
    validate_choice(choice)?;
    let repository = inspect_repository(path)?;
    if repository.bare {
        return Err(app_error!("commitMessage.error.bare"));
    }
    let root = Path::new(&repository.path);
    let changes = read_changes(root, amend)?;
    let subjects =
        read_git(root, &["log", "-10", "--no-merges", "--format=%s"]).unwrap_or_default();
    let mut prompt = String::new();
    prompt.push_str(instructions.trim());
    prompt.push_str("\n\n");
    prompt.push_str(OUTPUT_RULES);
    if let Some(branch) = &repository.branch {
        prompt.push_str(&format!("\n\nBranch: {branch}"));
    }
    if !subjects.trim().is_empty() {
        prompt.push_str(&format!(
            "\n\nRecent commit subjects:\n{}",
            subjects.trim_end()
        ));
    }
    prompt.push_str(&format!(
        "\n\n{}:\n<diff>\n{}\n</diff>\n",
        changes.label, changes.text
    ));
    let reply = run_provider(&prompt, choice, cancelled)?;
    parse_message(&reply).ok_or_else(|| {
        app_error!("commitMessage.error.providerEmptyReply", provider = provider_name(&choice.provider))
    })
}

pub(crate) fn provider_name(provider: &str) -> &'static str {
    match provider {
        "openrouter" => "OpenRouter",
        "antigravity" => "Antigravity",
        "claude" => "Claude Code",
        _ => "Codex",
    }
}

struct Changes {
    label: &'static str,
    text: String,
}

fn read_git(root: &Path, args: &[&str]) -> Result<String, String> {
    let output = git_command(root)
        .args(args)
        .output()
        .map_err(|error| app_error!("stash.error.gitRunFailed", error = error))?;
    if !output.status.success() {
        return Err(app_error!("commitMessage.error.readChanges", detail = String::from_utf8_lossy(&output.stderr).trim()));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

/// Describe what the commit form would commit: the staged changes (on top of
/// HEAD's parent when amending), or every change when nothing is staged, since
/// the form then offers to stage all.
fn read_changes(root: &Path, amend: bool) -> Result<Changes, String> {
    let diff = [
        "diff",
        "--no-color",
        "--no-ext-diff",
        "--find-renames",
        "--stat",
        "--patch",
    ];
    let parent;
    let mut staged: Vec<&str> = diff.to_vec();
    staged.push("--cached");
    if amend {
        parent = read_git(root, &["rev-parse", "--verify", "--quiet", "HEAD^"])
            .map(|id| id.trim().to_owned())
            .ok()
            .filter(|id| !id.is_empty())
            .unwrap_or_else(|| EMPTY_TREE.to_owned());
        staged.push(&parent);
    }
    let text = read_git(root, &staged)?;
    if !text.trim().is_empty() {
        return Ok(Changes {
            label: if amend {
                "Changes in the amended commit"
            } else {
                "Staged changes"
            },
            text: truncate(text),
        });
    }
    let mut text = read_git(root, &diff)?;
    let untracked = read_git(root, &["ls-files", "--others", "--exclude-standard"])?;
    if !untracked.trim().is_empty() {
        text.push_str("\nNew untracked files:\n");
        text.push_str(&untracked);
    }
    if text.trim().is_empty() {
        return Err(app_error!("commitMessage.error.noChanges"));
    }
    Ok(Changes {
        label: "Unstaged changes (all of them will be committed)",
        text: truncate(text),
    })
}

fn truncate(mut text: String) -> String {
    if text.len() > DIFF_LIMIT {
        let mut end = DIFF_LIMIT;
        while !text.is_char_boundary(end) {
            end -= 1;
        }
        text.truncate(end);
        text.push_str("\n[diff truncated]");
    }
    text
}

/// Apps opened from the Finder get a minimal PATH, so also check install directories
/// and finally ask the login shell.
fn cli_executable(name: &str, extra: &[PathBuf]) -> Option<PathBuf> {
    let filename = format!("{name}{}", std::env::consts::EXE_SUFFIX);
    let found = std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default())
        .chain(extra.iter().cloned())
        .filter(|dir| dir.is_absolute())
        .map(|dir| dir.join(&filename))
        .find(|candidate| candidate.is_file());
    if found.is_some() || cfg!(windows) {
        return found;
    }
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    let output = Command::new(shell)
        .args(["-lc", "command -v \"$1\"", "--", name])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    let line = String::from_utf8_lossy(&output.stdout)
        .lines()
        .last()?
        .trim()
        .to_owned();
    let candidate = PathBuf::from(line);
    (candidate.is_absolute() && candidate.is_file()).then_some(candidate)
}

fn search_dirs() -> Vec<PathBuf> {
    let mut dirs = vec![
        PathBuf::from("/opt/homebrew/bin"),
        PathBuf::from("/usr/local/bin"),
    ];
    // Windows installs put the CLI in the npm prefix instead of a Unix bin directory.
    if cfg!(windows) {
        if let Some(app_data) = std::env::var_os("APPDATA").map(PathBuf::from) {
            dirs.push(app_data.join("npm"));
        }
    }
    if let Some(home) = std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
    {
        for dir in [
            ".local/bin",
            ".codex/bin",
            ".gemini/bin",
            ".npm-global/bin",
            ".volta/bin",
            ".bun/bin",
        ] {
            dirs.push(home.join(dir));
        }
    }
    dirs
}

fn codex_missing() -> String {
    app_error!("commitMessage.error.codexMissing")
}

fn valid_name(value: &str) -> bool {
    value.len() <= 64
        && value
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"-_.:".contains(&c))
}

/// OpenRouter model ids look like `anthropic/claude-sonnet-4.5`: one slash, no spaces, and
/// neither segment may be empty.
fn valid_model_slug(value: &str) -> bool {
    value.len() <= 128
        && value.split('/').count() == 2
        && value.split('/').all(|segment| !segment.is_empty())
        && value
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"-_.:/".contains(&c))
}

fn cli_command(name: &str) -> Option<Command> {
    let extra = search_dirs();
    let executable = cli_executable(name, &extra)?;
    // Node-based installs need node, which usually sits next to codex.
    let mut dirs: Vec<PathBuf> = executable
        .parent()
        .map(Path::to_path_buf)
        .into_iter()
        .collect();
    dirs.extend(std::env::split_paths(
        &std::env::var_os("PATH").unwrap_or_default(),
    ));
    dirs.extend(extra);
    let mut command = Command::new(executable);
    crate::repository::hide_console_window(&mut command);
    command
        .env("PATH", std::env::join_paths(dirs).unwrap_or_default())
        .env("NO_COLOR", "1");
    Some(command)
}

fn codex_command() -> Result<Command, String> {
    cli_command("codex").ok_or_else(codex_missing)
}

fn antigravity_command() -> Result<Command, String> {
    cli_command("agy").ok_or_else(|| app_error!("commitMessage.error.antigravityMissing"))
}

fn claude_command() -> Result<Command, String> {
    cli_command("claude").ok_or_else(|| app_error!("commitMessage.error.claudeMissing"))
}

fn unsupported(provider: &str) -> String {
    app_error!("commitMessage.error.unsupportedProvider", provider = provider)
}

pub(crate) fn run_provider(
    prompt: &str,
    choice: &AiChoice,
    cancelled: &AtomicBool,
) -> Result<String, String> {
    match choice.provider.as_str() {
        "" | "codex" => run_codex(prompt, choice, cancelled),
        "claude" => run_claude(prompt, choice, cancelled),
        "openrouter" => run_openrouter(prompt, choice, cancelled, TIMEOUT),
        "antigravity" => run_antigravity(prompt, choice, cancelled, TIMEOUT),
        other => Err(unsupported(other)),
    }
}

pub(crate) struct Ask<'a> {
    pub system: &'a str,
    pub prompt: &'a str,
    pub timeout: Duration,
}

pub(crate) fn refuse_codex(choice: &AiChoice) -> Result<(), String> {
    if matches!(choice.provider.as_str(), "" | "codex") {
        return Err(app_error!("review.error.codex"));
    }
    Ok(())
}

pub(crate) fn ask_provider(
    ask: &Ask,
    choice: &AiChoice,
    cancelled: &AtomicBool,
    on_text: &mut dyn FnMut(&str),
) -> Result<String, String> {
    refuse_codex(choice)?;
    let whole = || format!("{}\n\n{}", ask.system, ask.prompt);
    let reply = match choice.provider.as_str() {
        "claude" => return ask_claude(claude_command()?, ask, choice, cancelled, on_text),
        "openrouter" => run_openrouter(&whole(), choice, cancelled, ask.timeout),
        "antigravity" => run_antigravity(&whole(), choice, cancelled, ask.timeout),
        other => return Err(unsupported(other)),
    }?;
    on_text(&reply);
    Ok(reply)
}

/// The models a provider offers in its own picker, for the settings menu.
pub fn list_models(provider: &str) -> Result<Vec<AiModel>, String> {
    match provider {
        "" | "codex" => list_codex_models(),
        "claude" => list_claude_models(),
        "openrouter" => list_openrouter_models(),
        "antigravity" => list_antigravity_models(),
        other => Err(unsupported(other)),
    }
}

fn list_codex_models() -> Result<Vec<AiModel>, String> {
    let output = codex_command()?
        .args(["debug", "models"])
        .current_dir(std::env::temp_dir())
        .stdin(Stdio::null())
        .output()
        .map_err(|error| cli_start_error("Codex", error))?;
    if !output.status.success() {
        return Err(app_error!(
            "commitMessage.error.modelsFailed",
            detail = String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    parse_models(&output.stdout)
        .ok_or_else(|| app_error!("commitMessage.error.codexModelsUnrecognized"))
}

fn parse_models(json: &[u8]) -> Option<Vec<AiModel>> {
    let catalog: serde_json::Value = serde_json::from_slice(json).ok()?;
    let text =
        |value: &serde_json::Value, key: &str| value[key].as_str().unwrap_or_default().to_owned();
    Some(
        catalog["models"]
            .as_array()?
            .iter()
            .filter(|model| model["visibility"].as_str() != Some("hide"))
            .filter(|model| model["slug"].as_str().is_some_and(valid_name))
            .map(|model| AiModel {
                slug: text(model, "slug"),
                name: model["display_name"]
                    .as_str()
                    .map(str::to_owned)
                    .unwrap_or_else(|| text(model, "slug")),
                description: text(model, "description"),
                default_reasoning: text(model, "default_reasoning_level"),
                reasoning: model["supported_reasoning_levels"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|level| level["effort"].as_str())
                    .filter(|effort| valid_name(effort))
                    .map(str::to_owned)
                    .collect(),
            })
            .collect(),
    )
}

fn cli_start_error(provider: &str, error: std::io::Error) -> String {
    app_error!(
        "commitMessage.error.startFailed",
        provider = provider,
        error = error
    )
}

fn with_cli_workspace<T>(
    provider: &str,
    run: impl FnOnce(&Path) -> Result<T, String>,
) -> Result<T, String> {
    static RUNS: AtomicU64 = AtomicU64::new(0);
    // The diff is passed in the prompt. Run outside the repository in a private directory.
    let workspace = std::env::temp_dir().join(format!(
        "forktail-commit-message-{}-{}",
        std::process::id(),
        RUNS.fetch_add(1, Ordering::Relaxed)
    ));
    let builder = DirBuilder::new();
    #[cfg(unix)]
    let builder = {
        let mut builder = builder;
        std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
        builder
    };
    builder
        .create(&workspace)
        .map_err(|error| cli_start_error(provider, error))?;
    let result = run(&workspace);
    let _ = fs::remove_dir_all(&workspace);
    result
}

fn run_codex(prompt: &str, choice: &AiChoice, cancelled: &AtomicBool) -> Result<String, String> {
    let command = codex_command()?;
    with_cli_workspace("Codex", |workspace| {
        run_codex_in(command, workspace, prompt, choice, cancelled)
    })
}

fn run_codex_in(
    mut command: Command,
    workspace: &Path,
    prompt: &str,
    choice: &AiChoice,
    cancelled: &AtomicBool,
) -> Result<String, String> {
    let reply = workspace.join("message.txt");
    let log = File::create(workspace.join("codex.log"))
        .map_err(|error| cli_start_error("Codex", error))?;
    command
        .args([
            "exec",
            "--ephemeral",
            "--skip-git-repo-check",
            "--sandbox",
            "read-only",
            "--color",
            "never",
            "--output-last-message",
        ])
        .arg(&reply);
    if !choice.model.is_empty() {
        command.args(["--model", &choice.model]);
    }
    if !choice.reasoning.is_empty() {
        command
            .arg("--config")
            .arg(format!("model_reasoning_effort=\"{}\"", choice.reasoning));
    }
    command
        .arg("-")
        .current_dir(workspace)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(log);
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut command, 0);
    let mut child = command.spawn().map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            codex_missing()
        } else {
            cli_start_error("Codex", error)
        }
    })?;
    let written = child
        .stdin
        .take()
        .map(|mut stdin| stdin.write_all(prompt.as_bytes()));
    let status = wait_for_cli(&mut child, "Codex", cancelled, TIMEOUT, &mut || {})?;
    if !status.success() {
        let log = fs::read_to_string(workspace.join("codex.log")).unwrap_or_default();
        let detail = log
            .lines()
            .rev()
            .map(str::trim)
            .find(|line| line.to_lowercase().contains("error"))
            .or_else(|| {
                log.lines()
                    .rev()
                    .map(str::trim)
                    .find(|line| !line.is_empty())
            })
            .map(|line| line.chars().take(400).collect::<String>())
            .unwrap_or_else(|| app_error!("commitMessage.error.codexExecFailed"));
        return Err(app_error!("commitMessage.error.failed", detail = detail));
    }
    if let Some(Err(error)) = written {
        return Err(app_error!("commitMessage.error.sendFailed", error = error));
    }
    fs::read_to_string(&reply).map_err(|_| app_error!("commitMessage.error.emptyReply"))
}

fn wait_for_cli(
    child: &mut Child,
    provider: &str,
    cancelled: &AtomicBool,
    timeout: Duration,
    tick: &mut dyn FnMut(),
) -> Result<ExitStatus, String> {
    let started = Instant::now();
    loop {
        tick();
        match child.try_wait() {
            Ok(Some(status)) => return Ok(status),
            Ok(None) => {}
            Err(error) => {
                stop(child);
                return Err(app_error!(
                    "commitMessage.error.waitFailed",
                    provider = provider,
                    error = error
                ));
            }
        }
        let timed_out = started.elapsed() >= timeout;
        if cancelled.load(Ordering::SeqCst) || timed_out {
            stop(child);
            return Err(if timed_out {
                app_error!("commitMessage.error.timeout", provider = provider)
            } else {
                app_error!("commitMessage.error.cancelled")
            });
        }
        std::thread::sleep(Duration::from_millis(100));
    }
}

fn run_claude(prompt: &str, choice: &AiChoice, cancelled: &AtomicBool) -> Result<String, String> {
    run_claude_with(claude_command()?, prompt, choice, cancelled)
}

fn claude_arguments(command: &mut Command, choice: &AiChoice) {
    command.args([
        "--print",
        "--safe-mode",
        "--tools",
        "",
        "--no-session-persistence",
    ]);
    if !choice.model.is_empty() {
        command.args(["--model", &choice.model]);
    }
    if !choice.reasoning.is_empty() {
        command.args(["--effort", &choice.reasoning]);
    }
}

fn run_claude_with(
    mut command: Command,
    prompt: &str,
    choice: &AiChoice,
    cancelled: &AtomicBool,
) -> Result<String, String> {
    claude_arguments(&mut command, choice);
    command.args([
        "--output-format",
        "json",
        "--system-prompt",
        CLAUDE_SYSTEM_PROMPT,
    ]);
    let output = cli_output(
        provider_name("claude"),
        command,
        Some(prompt.as_bytes()),
        cancelled,
        TIMEOUT,
    )?;
    let reply = output.stdout.as_deref().unwrap_or_default();
    claude_reply(&output, reply)
}

pub(crate) fn ask_claude(
    mut command: Command,
    ask: &Ask,
    choice: &AiChoice,
    cancelled: &AtomicBool,
    on_text: &mut dyn FnMut(&str),
) -> Result<String, String> {
    let provider = provider_name("claude");
    claude_arguments(&mut command, choice);
    command.args([
        "--output-format",
        "stream-json",
        "--verbose",
        "--include-partial-messages",
    ]);
    let mut streamed = false;
    let mut result = String::new();
    let output = with_cli_workspace(provider, |workspace| {
        let system = workspace.join("system");
        fs::write(&system, ask.system).map_err(|error| cli_start_error(provider, error))?;
        command.arg("--system-prompt-file").arg(system);
        let mut on_line = |line: &str| {
            let Ok(event) = serde_json::from_str::<serde_json::Value>(line) else {
                return;
            };
            if event["type"].as_str() == Some("result") {
                result = line.to_owned();
            } else if let Some(text) = event["event"]["delta"]["text"].as_str() {
                streamed = true;
                on_text(text);
            }
        };
        let prompt = Some(ask.prompt.as_bytes());
        cli_output_in(workspace, provider, command, prompt, cancelled, ask.timeout, &mut on_line)
    })?;
    let reply = claude_reply(&output, &result)?;
    if !streamed {
        on_text(&reply);
    }
    Ok(reply)
}

fn claude_reply(output: &CliOutput, reply: &str) -> Result<String, String> {
    if reply.trim().is_empty() && !output.status.success() {
        return Err(app_error!(
            "commitMessage.error.claudeFailed",
            detail = output.failure()
        ));
    }
    parse_claude_reply(reply)
}

fn parse_claude_reply(output: &str) -> Result<String, String> {
    let unrecognized = || app_error!("commitMessage.error.claudeReplyUnrecognized");
    let reply: serde_json::Value = serde_json::from_str(output).map_err(|_| unrecognized())?;
    let result = match &reply {
        serde_json::Value::Array(events) => events
            .iter()
            .rfind(|event| event["type"].as_str() == Some("result"))
            .ok_or_else(unrecognized)?,
        result => result,
    };
    let text = result["result"].as_str();
    let failed = result["is_error"].as_bool().ok_or_else(unrecognized)?;
    if !failed {
        return text.map(str::to_owned).ok_or_else(unrecognized);
    }
    if result["api_error"].as_str() == Some("no_credential")
        || result["api_error_status"].as_u64() == Some(401)
    {
        return Err(app_error!("commitMessage.error.claudeSignedOut"));
    }
    let detail = text.or(result["subtype"].as_str()).unwrap_or_default();
    Err(app_error!(
        "commitMessage.error.claudeFailed",
        detail = detail.chars().take(400).collect::<String>()
    ))
}

fn list_claude_models() -> Result<Vec<AiModel>, String> {
    claude_command()?;
    Ok(claude_models())
}

fn claude_models() -> Vec<AiModel> {
    [
        ("haiku", "Haiku"),
        ("sonnet", "Sonnet"),
        ("opus", "Opus"),
        ("fable", "Fable"),
    ]
    .map(|(slug, name)| AiModel {
        slug: slug.to_owned(),
        name: name.to_owned(),
        description: String::new(),
        default_reasoning: String::new(),
        reasoning: ["low", "medium", "high", "xhigh", "max"]
            .map(str::to_owned)
            .into(),
    })
    .into()
}

fn run_antigravity(
    prompt: &str,
    choice: &AiChoice,
    cancelled: &AtomicBool,
    timeout: Duration,
) -> Result<String, String> {
    let mut command = antigravity_command()?;
    command.args([
        "--sandbox",
        "--disable-slash-commands",
        "--settings",
        r#"{"permissions":{"deny":["*"]},"toolPermission":"strict"}"#,
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--print",
        "",
    ]);
    if !choice.model.is_empty() {
        command.args(["--model", &choice.model]);
    }

    // Stream the diff through stdin so it stays out of argv and fits on Windows.
    let input = format!(
        "{}\n",
        serde_json::json!({"event": "user", "message": {"role": "user", "content": prompt}})
    );
    let output = antigravity_output(command, Some(input.as_bytes()), cancelled, timeout)?;
    parse_antigravity_reply(&output)
        .ok_or_else(|| app_error!("commitMessage.error.antigravityReplyUnrecognized"))
}

fn parse_antigravity_reply(output: &str) -> Option<String> {
    let event = output
        .lines()
        .rev()
        .filter_map(|line| serde_json::from_str::<serde_json::Value>(line).ok())
        .find(|event| event["event"].as_str() == Some("result"))?;
    let result = &event["result"];
    if result["status"].as_str()? != "SUCCESS" {
        return None;
    }
    Some(result["response"].as_str()?.to_owned())
}

fn list_antigravity_models() -> Result<Vec<AiModel>, String> {
    let mut command = antigravity_command()?;
    command.arg("models");
    let output = antigravity_output(
        command,
        None,
        &AtomicBool::new(false),
        Duration::from_secs(30),
    )?;
    Ok(parse_antigravity_models(&output))
}

fn parse_antigravity_models(output: &str) -> Vec<AiModel> {
    output
        .lines()
        .filter_map(|line| line.split_once('\t'))
        .filter(|(id, name)| !id.is_empty() && valid_name(id) && !name.trim().is_empty())
        .map(|(id, name)| AiModel {
            slug: id.to_owned(),
            name: name.trim().to_owned(),
            description: String::new(),
            // The CLI lists each effort variant as a separate model ID.
            default_reasoning: String::new(),
            reasoning: Vec::new(),
        })
        .collect()
}

fn antigravity_output(
    command: Command,
    input: Option<&[u8]>,
    cancelled: &AtomicBool,
    timeout: Duration,
) -> Result<String, String> {
    let output = cli_output(
        provider_name("antigravity"),
        command,
        input,
        cancelled,
        timeout,
    )?;
    if !output.status.success() {
        return Err(app_error!(
            "commitMessage.error.antigravityFailed",
            detail = output.failure()
        ));
    }
    output
        .stdout
        .ok_or_else(|| app_error!("commitMessage.error.antigravityReplyUnrecognized"))
}

struct CliOutput {
    status: ExitStatus,
    stdout: Option<String>,
    stderr: String,
}

impl CliOutput {
    fn failure(&self) -> String {
        self.stderr
            .lines()
            .rev()
            .map(str::trim)
            .find(|line| !line.is_empty())
            .map(|line| line.chars().take(400).collect::<String>())
            .unwrap_or_else(|| self.status.to_string())
    }
}

fn cli_output(
    provider: &str,
    command: Command,
    input: Option<&[u8]>,
    cancelled: &AtomicBool,
    timeout: Duration,
) -> Result<CliOutput, String> {
    with_cli_workspace(provider, |workspace| {
        cli_output_in(workspace, provider, command, input, cancelled, timeout, &mut |_| {})
    })
}

fn cli_output_in(
    workspace: &Path,
    provider: &str,
    mut command: Command,
    input: Option<&[u8]>,
    cancelled: &AtomicBool,
    timeout: Duration,
    on_line: &mut dyn FnMut(&str),
) -> Result<CliOutput, String> {
    let output = workspace.join("output");
    let log = workspace.join("stderr");
    let start_error = |error| cli_start_error(provider, error);
    command
        .current_dir(workspace)
        .stdout(File::create(&output).map_err(start_error)?)
        .stderr(File::create(&log).map_err(start_error)?);
    if let Some(input) = input {
        // File-backed stdin keeps timeout and cancellation responsive during CLI startup.
        let path = workspace.join("input");
        fs::write(&path, input).map_err(start_error)?;
        command.stdin(File::open(path).map_err(start_error)?);
    } else {
        command.stdin(Stdio::null());
    }
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut command, 0);
    let mut lines = BufReader::new(File::open(&output).map_err(start_error)?);
    let mut line = Vec::new();
    let mut read_lines = || {
        while lines.read_until(b'\n', &mut line).is_ok_and(|read| read > 0) && line.ends_with(b"\n") {
            on_line(String::from_utf8_lossy(&line).trim_end());
            line.clear();
        }
    };
    let mut child = command.spawn().map_err(start_error)?;
    drop(command);
    let status = wait_for_cli(&mut child, provider, cancelled, timeout, &mut read_lines)?;
    read_lines();
    if !line.is_empty() {
        on_line(String::from_utf8_lossy(&line).trim_end());
    }
    Ok(CliOutput {
        status,
        stdout: fs::read_to_string(output).ok(),
        stderr: fs::read_to_string(log).unwrap_or_default(),
    })
}

fn openrouter_missing() -> String {
    app_error!("commitMessage.error.openrouterMissingKey")
}
const OPENROUTER_URL: &str = "https://openrouter.ai/api/v1/chat/completions";
const OPENROUTER_MODELS_URL: &str = "https://openrouter.ai/api/v1/models";
const OPENROUTER_DEFAULT_MODEL: &str = "openrouter/auto";

fn openrouter_agent(timeout: Duration) -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(timeout))
        .max_redirects(0)
        .http_status_as_error(false)
        .tls_config(
            ureq::tls::TlsConfig::builder()
                .root_certs(ureq::tls::RootCerts::PlatformVerifier)
                .build(),
        )
        .build()
        .into()
}

/// Only the status and a short reason leave this function: the request body carries the
/// diff and the key travels in a header, so neither may end up in an error message.
fn openrouter_error(status: u16) -> String {
    match status {
        401 | 403 => app_error!("commitMessage.error.openrouterUnauthorized"),
        402 => app_error!("commitMessage.error.openrouterCredit"),
        429 => app_error!("commitMessage.error.openrouterRateLimited"),
        404 => app_error!("commitMessage.error.openrouterUnknownModel"),
        _ => app_error!("commitMessage.error.openrouterStatus", status = status),
    }
}

/// Runs a blocking HTTP call on a helper thread so the cancel button is honoured while the
/// request is in flight: `ureq` cannot be interrupted, but the caller stops waiting at once and
/// the detached thread ends on its own timeout.
fn with_cancellation<T, F>(cancelled: &AtomicBool, call: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    let (sender, receiver) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let _ = sender.send(call());
    });
    loop {
        if cancelled.load(Ordering::SeqCst) {
            return Err(app_error!("commitMessage.error.cancelled"));
        }
        match receiver.recv_timeout(Duration::from_millis(100)) {
            Ok(result) => return result,
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                return Err(app_error!("commitMessage.error.openrouterNetwork"));
            }
        }
    }
}

fn run_openrouter(
    prompt: &str,
    choice: &AiChoice,
    cancelled: &AtomicBool,
    timeout: Duration,
) -> Result<String, String> {
    let key = crate::ai_secrets::openrouter_key()?.ok_or_else(|| openrouter_missing())?;
    if cancelled.load(Ordering::SeqCst) {
        return Err(app_error!("commitMessage.error.cancelled"));
    }
    let model = if choice.model.is_empty() {
        OPENROUTER_DEFAULT_MODEL
    } else {
        choice.model.as_str()
    };
    let body = serde_json::json!({
        "model": model,
        "messages": [{ "role": "user", "content": prompt }],
        "temperature": 0.2,
    });
    let payload =
        serde_json::to_vec(&body).map_err(|_| app_error!("commitMessage.error.openrouterInvalidRequest"))?;
    let text = with_cancellation(cancelled, move || {
        let response = openrouter_agent(timeout)
            .post(OPENROUTER_URL)
            .header("Authorization", &format!("Bearer {key}"))
            .header("Content-Type", "application/json")
            .header("X-Title", "Forktail")
            .send(&payload[..])
            .map_err(|_| app_error!("commitMessage.error.openrouterNetwork"))?;
        let status = response.status().as_u16();
        let text = response
            .into_body()
            .read_to_string()
            .map_err(|_| app_error!("commitMessage.error.openrouterRead"))?;
        if status != 200 {
            return Err(openrouter_error(status));
        }
        Ok(text)
    })?;
    let reply: serde_json::Value = serde_json::from_str(&text)
        .map_err(|_| app_error!("commitMessage.error.openrouterUnrecognized"))?;
    reply["choices"][0]["message"]["content"]
        .as_str()
        .map(str::to_owned)
        .ok_or_else(|| app_error!("commitMessage.error.openrouterEmptyReply"))
}

fn list_openrouter_models() -> Result<Vec<AiModel>, String> {
    let key = crate::ai_secrets::openrouter_key()?.ok_or_else(|| openrouter_missing())?;
    let response = openrouter_agent(TIMEOUT)
        .get(OPENROUTER_MODELS_URL)
        .header("Authorization", &format!("Bearer {key}"))
        .call()
        .map_err(|_| app_error!("commitMessage.error.openrouterNetwork"))?;
    let status = response.status().as_u16();
    let text = response
        .into_body()
        .read_to_string()
        .map_err(|_| app_error!("commitMessage.error.openrouterRead"))?;
    if status != 200 {
        return Err(openrouter_error(status));
    }
    parse_openrouter_models(text.as_bytes()).ok_or_else(|| {
        app_error!("commitMessage.error.openrouterModelsFailed")
    })
}

fn parse_openrouter_models(json: &[u8]) -> Option<Vec<AiModel>> {
    let catalog: serde_json::Value = serde_json::from_slice(json).ok()?;
    let text =
        |value: &serde_json::Value, key: &str| value[key].as_str().unwrap_or_default().to_owned();
    let mut models: Vec<AiModel> = catalog["data"]
        .as_array()?
        .iter()
        .filter(|model| model["id"].as_str().is_some_and(valid_model_slug))
        .map(|model| AiModel {
            slug: text(model, "id"),
            name: model["name"]
                .as_str()
                .map(str::to_owned)
                .unwrap_or_else(|| text(model, "id")),
            description: text(model, "description"),
            // OpenRouter has no reasoning-effort parameter, so the picker stays empty.
            default_reasoning: String::new(),
            reasoning: Vec::new(),
        })
        .collect();
    models.sort_by(|a, b| a.slug.cmp(&b.slug));
    Some(models)
}

fn stop(child: &mut Child) {
    #[cfg(unix)]
    {
        // The CLI can start helper processes. Stop its process group.
        let _ = Command::new("kill")
            .arg("-TERM")
            .arg(format!("-{}", child.id()))
            .status();
        std::thread::sleep(Duration::from_millis(200));
    }
    let _ = child.kill();
    let _ = child.wait();
}

fn parse_message(reply: &str) -> Option<GeneratedMessage> {
    let lines: Vec<&str> = reply
        .trim()
        .lines()
        .filter(|line| !line.trim_start().starts_with("```"))
        .collect();
    let first = lines.iter().position(|line| !line.trim().is_empty())?;
    let summary = lines[first].trim().trim_matches('`').trim();
    let summary = summary
        .strip_prefix("Summary:")
        .or_else(|| summary.strip_prefix("summary:"))
        .unwrap_or(summary)
        .trim();
    if summary.is_empty() {
        return None;
    }
    let description = lines[first + 1..].join("\n");
    let description = description.trim();
    let description = description
        .strip_prefix("Description:")
        .unwrap_or(description)
        .trim();
    Some(GeneratedMessage {
        summary: summary.to_owned(),
        description: description.to_owned(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_summary_and_description() {
        let message = parse_message("```\nAdd commit message generation\n\nRun Codex on the staged diff.\n- Fill both fields\n```\n").unwrap();
        assert_eq!(message.summary, "Add commit message generation");
        assert_eq!(
            message.description,
            "Run Codex on the staged diff.\n- Fill both fields"
        );
    }

    #[test]
    fn parses_summary_only_and_rejects_empty() {
        let message = parse_message("  Summary: Fix typo  \n").unwrap();
        assert_eq!(message.summary, "Fix typo");
        assert_eq!(message.description, "");
        assert!(parse_message("\n```\n```\n").is_none());
    }

    #[test]
    fn lists_visible_models_with_their_reasoning_levels() {
        let models = parse_models(br#"{"models":[
            {"slug":"gpt-a","display_name":"GPT A","description":"Fast","default_reasoning_level":"medium","supported_reasoning_levels":[{"effort":"low"},{"effort":"high"}],"visibility":"list"},
            {"slug":"internal","visibility":"hide"},
            {"slug":"bad slug","visibility":"list"}
        ]}"#).unwrap();
        assert_eq!(models.len(), 1);
        assert_eq!(
            (
                models[0].slug.as_str(),
                models[0].name.as_str(),
                models[0].default_reasoning.as_str()
            ),
            ("gpt-a", "GPT A", "medium")
        );
        assert_eq!(models[0].reasoning, ["low", "high"]);
        assert!(parse_models(b"not json").is_none());
    }

    #[test]
    fn antigravity_reads_model_variants_and_only_the_final_reply() {
        let models = parse_antigravity_models(
            "Fetching available models...\ngemini-4-neon-low\tGemini 4 Neon (Low)\n\tMissing ID\n",
        );
        assert_eq!(models.len(), 1);
        assert_eq!(models[0].slug, "gemini-4-neon-low");
        assert_eq!(models[0].name, "Gemini 4 Neon (Low)");
        assert!(models[0].reasoning.is_empty());

        let output = r#"{"event":"step_update","step_update":{"text_delta":"Partial reply"}}
{"event":"result","result":{"status":"SUCCESS","response":"Add a feature\n\nExplain the change."}}"#;
        assert_eq!(
            parse_antigravity_reply(output).as_deref(),
            Some("Add a feature\n\nExplain the change.")
        );
        assert!(
            parse_antigravity_reply(
                r#"{"event":"result","result":{"status":"ERROR","response":"Partial reply"}}"#
            )
            .is_none()
        );
    }

    #[test]
    fn rejects_choices_that_could_change_other_settings() {
        assert!(valid_name("gpt-6.1-sol"));
        assert!(!valid_name("low\" sandbox_mode=\"danger-full-access"));
        assert!(!valid_name("a b"));
    }

    #[test]
    fn openrouter_slugs_allow_one_vendor_slash() {
        assert!(valid_model_slug("anthropic/claude-sonnet-4.5"));
        assert!(valid_model_slug("openrouter/auto"));
        assert!(valid_model_slug("deepseek/deepseek-v4-pro"));
        assert!(!valid_model_slug("no-slash"));
        assert!(!valid_model_slug("a/b/c"));
        assert!(!valid_model_slug("/model"));
        assert!(!valid_model_slug("model/"));
        assert!(!valid_model_slug("vendor/model name"));
        assert!(!valid_model_slug("vendor/model\""));
        assert!(!valid_model_slug(&format!("v/{}", "a".repeat(200))));
    }

    #[test]
    fn lists_openrouter_models_sorted_and_skips_invalid_ids() {
        let models = parse_openrouter_models(br#"{"data":[
            {"id":"openrouter/auto","name":"Auto","description":"Picks a model"},
            {"id":"anthropic/claude-sonnet-4.5","name":"Claude Sonnet 4.5","description":"Balanced"},
            {"id":"no-slash","name":"Broken"},
            {"id":"a/b/c","name":"Too many slashes"}
        ]}"#)
        .unwrap();
        assert_eq!(
            models.iter().map(|m| m.slug.as_str()).collect::<Vec<_>>(),
            ["anthropic/claude-sonnet-4.5", "openrouter/auto"]
        );
        assert_eq!(models[0].name, "Claude Sonnet 4.5");
        assert_eq!(models[0].description, "Balanced");
        // OpenRouter has no reasoning-effort parameter.
        assert!(models[0].reasoning.is_empty());
        assert!(models[0].default_reasoning.is_empty());
        assert!(parse_openrouter_models(b"not json").is_none());
    }

    #[test]
    fn openrouter_without_a_key_explains_how_to_configure_it() {
        let _guard = crate::ai_secrets::ENV_LOCK
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        // SAFETY: the lock keeps other tests from reading the variable concurrently.
        unsafe { std::env::remove_var("OPENROUTER_API_KEY") };
        // Only the key lookup is exercised: a real request would need the network and a key.
        let error = match crate::ai_secrets::openrouter_key() {
            Ok(Some(_)) => return,
            Ok(None) => openrouter_missing(),
            Err(error) => error,
        };
        assert!(error.contains("commitMessage.error.openrouterMissingKey"), "{error}");
    }

    #[test]
    fn openrouter_errors_never_echo_the_key_or_the_body() {
        for status in [401, 402, 403, 404, 429, 500] {
            let message = openrouter_error(status);
            assert!(!message.contains("sk-or"), "{message}");
            assert!(!message.contains("Bearer"), "{message}");
        }
        assert!(openrouter_error(401).contains("commitMessage.error.openrouterUnauthorized"));
        assert!(openrouter_error(429).contains("commitMessage.error.openrouterRateLimited"));
    }

    #[test]
    fn cancellation_stops_waiting_for_a_slow_call() {
        let cancelled = std::sync::Arc::new(AtomicBool::new(false));
        let flag = cancelled.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(150));
            flag.store(true, Ordering::SeqCst);
        });
        let started = Instant::now();
        let error = with_cancellation(&cancelled, || {
            std::thread::sleep(Duration::from_secs(30));
            Ok(String::from("too late"))
        })
        .unwrap_err();
        assert_eq!(error, app_error!("commitMessage.error.cancelled"));
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn claude_offers_the_newest_models_with_their_effort_levels() {
        let models = claude_models();
        assert_eq!(
            models.iter().map(|m| m.slug.as_str()).collect::<Vec<_>>(),
            ["haiku", "sonnet", "opus", "fable"]
        );
        for model in &models {
            assert!(valid_name(&model.slug));
            assert_eq!(model.reasoning, ["low", "medium", "high", "xhigh", "max"]);
        }
        assert_eq!(provider_name("claude"), "Claude Code");
    }

    #[test]
    fn claude_replies_are_read_and_failures_are_named() {
        let read = |reply: serde_json::Value| parse_claude_reply(&reply.to_string());
        let reply = serde_json::json!({"type": "result", "is_error": false, "result": "Add a feature\n\nExplain it."});
        assert_eq!(read(reply.clone()).unwrap(), "Add a feature\n\nExplain it.");
        assert_eq!(
            read(serde_json::json!([{"type": "system"}, {"type": "assistant"}, reply])).unwrap(),
            "Add a feature\n\nExplain it."
        );
        for signed_out in [
            serde_json::json!({"type": "result", "is_error": true, "api_error": "no_credential", "result": "Not logged in"}),
            serde_json::json!({"type": "result", "is_error": true, "api_error_status": 401, "result": "Invalid key"}),
        ] {
            assert_eq!(
                read(signed_out).unwrap_err(),
                app_error!("commitMessage.error.claudeSignedOut")
            );
        }
        assert_eq!(
            read(serde_json::json!({"type": "result", "is_error": true, "api_error_status": 429, "result": "You've hit your session limit"}))
                .unwrap_err(),
            app_error!("commitMessage.error.claudeFailed", detail = "You've hit your session limit")
        );
        assert_eq!(
            read(serde_json::json!({"type": "result", "is_error": true, "subtype": "error_during_execution"}))
                .unwrap_err(),
            app_error!("commitMessage.error.claudeFailed", detail = "error_during_execution")
        );
        for unknown in ["", "not json", "{}", "[]"] {
            assert_eq!(
                parse_claude_reply(unknown).unwrap_err(),
                app_error!("commitMessage.error.claudeReplyUnrecognized")
            );
        }
    }

    #[cfg(unix)]
    #[test]
    fn claude_gets_the_prompt_on_stdin_and_runs_without_tools_or_saved_conversations() {
        let dir = std::env::temp_dir().join(format!("forktail-fake-claude-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let script = dir.join("claude");
        let fake = |body: &str| {
            fs::write(&script, body).unwrap();
            let mut command = Command::new("sh");
            command.arg(&script);
            command
        };
        let choice = AiChoice {
            provider: "claude".into(),
            model: "haiku".into(),
            reasoning: "low".into(),
        };
        let running = AtomicBool::new(false);
        let command = fake(
            r#"printf '[%s]' "$@" > "$0.arguments"
cat > "$0.input"
echo '{"type":"result","is_error":false,"result":"Round the tax"}'
"#,
        );
        let reply = run_claude_with(command, "the prompt", &choice, &running);
        let arguments = fs::read_to_string(dir.join("claude.arguments")).unwrap();
        let input = fs::read_to_string(dir.join("claude.input")).unwrap();
        let outdated = fake("echo \"error: unknown option '--safe-mode'\" >&2\nexit 1\n");
        let refused = run_claude_with(outdated, "the prompt", &choice, &running);
        fs::remove_dir_all(&dir).unwrap();

        assert_eq!(reply.unwrap(), "Round the tax");
        assert_eq!(input, "the prompt");
        assert!(!arguments.contains("the prompt"), "{arguments}");
        for expected in [
            "[--print]",
            "[--safe-mode]",
            "[--tools][]",
            "[--no-session-persistence]",
            "[--model][haiku]",
            "[--effort][low]",
        ] {
            assert!(arguments.contains(expected), "{expected} in {arguments}");
        }
        assert_eq!(
            refused.unwrap_err(),
            app_error!(
                "commitMessage.error.claudeFailed",
                detail = "error: unknown option '--safe-mode'"
            )
        );
    }

    #[cfg(unix)]
    #[test]
    fn claude_streams_its_reply_while_it_runs_and_reads_the_system_prompt_from_a_file() {
        let dir = std::env::temp_dir().join(format!("forktail-stream-claude-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let script = dir.join("claude");
        let fake = |body: &str| {
            fs::write(&script, body).unwrap();
            let mut command = Command::new("sh");
            command.arg(&script);
            command
        };
        let choice = AiChoice {
            provider: "claude".into(),
            model: "sonnet".into(),
            reasoning: "low".into(),
        };
        let ask = |timeout| Ask {
            system: "the rules",
            prompt: "the code",
            timeout,
        };
        let minute = Duration::from_secs(60);
        let running = AtomicBool::new(false);
        let delta = |text: &str| {
            serde_json::json!({"type": "stream_event", "event": {"type": "content_block_delta", "delta": {"type": "text_delta", "text": text}}})
        };
        let streaming = format!(
            r#"printf '[%s]' "$@" > "$0.arguments"
cat > "$0.input"
while [ "$1" != "--system-prompt-file" ]; do shift; done
cat "$2" > "$0.system"
echo '{{"type":"system","subtype":"init"}}'
echo '{}'
while [ ! -e "$0.seen" ]; do sleep 0.05; done
echo '{}'
echo '{}'
"#,
            delta("first "),
            delta("second"),
            r#"{"type":"result","is_error":false,"result":"first second"}"#
        );
        let mut pieces = Vec::new();
        let reply = ask_claude(fake(&streaming), &ask(minute), &choice, &running, &mut |text| {
            pieces.push(text.to_owned());
            fs::write(dir.join("claude.seen"), "").unwrap();
        });
        let read = |name: &str| fs::read_to_string(dir.join(name)).unwrap();
        let (arguments, input, system) = (read("claude.arguments"), read("claude.input"), read("claude.system"));
        let mut silent = Vec::new();
        let whole = ask_claude(
            fake("echo '{\"type\":\"result\",\"is_error\":false,\"result\":\"all at once\"}'\n"),
            &ask(minute),
            &choice,
            &running,
            &mut |text| silent.push(text.to_owned()),
        );
        let signed_out = ask_claude(
            fake("echo '{\"type\":\"result\",\"is_error\":true,\"api_error\":\"no_credential\"}'\nexit 1\n"),
            &ask(minute),
            &choice,
            &running,
            &mut |_| {},
        );
        let slow = ask_claude(fake("sleep 30\n"), &ask(Duration::from_millis(200)), &choice, &running, &mut |_| {});
        let stopped = ask_claude(fake("sleep 30\n"), &ask(minute), &choice, &AtomicBool::new(true), &mut |_| {});
        fs::remove_dir_all(&dir).unwrap();

        assert_eq!(reply.unwrap(), "first second");
        assert_eq!(pieces, ["first ", "second"]);
        assert_eq!((input.as_str(), system.as_str()), ("the code", "the rules"));
        assert!(!arguments.contains("the code") && !arguments.contains("the rules"), "{arguments}");
        for expected in ["[--safe-mode]", "[--tools][]", "[--output-format][stream-json]", "[--effort][low]"] {
            assert!(arguments.contains(expected), "{expected} in {arguments}");
        }
        assert_eq!(whole.unwrap(), "all at once");
        assert_eq!(silent, ["all at once"]);
        assert_eq!(signed_out.unwrap_err(), app_error!("commitMessage.error.claudeSignedOut"));
        assert_eq!(slow.unwrap_err(), app_error!("commitMessage.error.timeout", provider = "Claude Code"));
        assert_eq!(stopped.unwrap_err(), app_error!("commitMessage.error.cancelled"));
    }

    #[test]
    fn a_review_is_never_sent_to_codex_or_an_unknown_provider() {
        let ask = Ask {
            system: "",
            prompt: "",
            timeout: TIMEOUT,
        };
        let refused = |provider: &str| {
            let choice = AiChoice {
                provider: provider.into(),
                ..AiChoice::default()
            };
            ask_provider(&ask, &choice, &AtomicBool::new(false), &mut |_| {}).unwrap_err()
        };
        for codex in ["", "codex"] {
            assert_eq!(refused(codex), app_error!("review.error.codex"));
        }
        assert_eq!(
            refused("other"),
            app_error!("commitMessage.error.unsupportedProvider", provider = "other")
        );
    }

    #[test]
    fn unknown_providers_are_refused() {
        assert_eq!(
            list_models("other").unwrap_err(),
            app_error!("commitMessage.error.unsupportedProvider", provider = "other")
        );
    }

    #[test]
    fn truncates_on_char_boundary() {
        let text = truncate("è".repeat(DIFF_LIMIT));
        assert!(text.ends_with("[diff truncated]"));
    }
}
