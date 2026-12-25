import { REPO_URL } from "../lib/site";
import type { Copy } from "./copy";

const plural = (total: number, one: string, many = `${one}s`) => `${total} ${total === 1 ? one : many}`;

export const en: Copy = {
  skip: "Skip to content",
  close: "Close",
  enlarge: (what) => `Enlarge: ${what}`,
  nav: {
    home: "Home",
    primary: "Primary",
    footer: "Footer",
    features: "Features",
    compare: "Compare",
    faq: "FAQ",
    download: "Download",
  },
  darkMode: "Dark mode",
  toLight: "Switch to light mode",
  toDark: "Switch to dark mode",
  headline: "See which repos need you today.",
  lead: "Forktail is a desktop Git client that puts local changes, unsynced branches, failed pipelines and pull or merge requests from all your repositories in one list.",
  tour: {
    watch: "Watch the tour",
    video: "Forktail tour",
    title: "Nine features in 39 seconds",
    text: "Follow one release across a group of sample repositories. There’s only music, so you can watch it on mute.",
  },
  freeOpen: "Free and open source.",
  get: {
    any: "Download Forktail",
    phone: "See desktop downloads",
    macos: "Install on macOS",
    windows: "Download for Windows",
    linux: "Download for Linux",
  },
  meta: {
    any: "macOS, Windows and Linux",
    macos: "One command in Terminal, for Apple Silicon and Intel",
    windows: "Windows 64-bit",
    linux: "Linux 64-bit: .deb, .rpm or AppImage",
  },
  workspace: {
    sample: "Sample repositories.",
    tryIt: "Try the filters, or pull one.",
    show: "Show repositories",
    filters: {
      all: "All",
      attention: "Needs attention",
      changes: "Uncommitted",
      behind: "To pull",
      failed: "Failed pipelines",
      review: "To review",
    },
    columns: ["Repository", "Branch", "Changes", "Sync", "Pipeline", "Reviews"],
    changes: (count) => plural(count, "change"),
    noChanges: "No changes",
    toPull: (count) => `${count} to pull`,
    toPush: (count) => `${count} to push`,
    toReview: (count) => `${count} to review`,
    upToDate: "Up to date",
    pipeline: { failed: "Failed", running: "Running", passed: "Passed" },
    none: "None",
    pull: "Pull",
    pullNamed: (name) => `Pull ${name}`,
    pulling: "Pulling",
    pullingNamed: (name) => `Pulling ${name}`,
    moved: (name, count) => `${name} moved forward ${plural(count, "commit")}.`,
    undone: (name) => `${name} is back where it was.`,
    undo: "Undo pull",
    shown: (count) => plural(count, "repository", "repositories"),
    empty: "Nothing left to pull. You’re up to date.",
  },
  day: {
    title: "From the morning pull to the last review",
    pull: {
      title: "Update every repo at once",
      text: "Fetch the whole group, then see which branches can move forward before you pull. Forktail skips the rest and says why. Nothing gets merged, rebased or stashed behind your back.",
      alt: "Pull dialog listing two repositories that can move forward and seven that are up to date",
    },
    graph: {
      title: "See how the branches fit together",
      text: (
        <>
          Follow every branch, merge and tag in one graph. Press <kbd>⌘P</kbd> or <kbd>Ctrl+P</kbd> to find a commit, or
          drag a branch onto the current one to merge it.
        </>
      ),
      alt: "Commit graph with colored lanes and branch labels beside the commits",
    },
    commit: {
      title: "Commit only the lines you mean",
      text: "Pick lines straight from the diff and leave the rest for later. Before you commit, a checklist points out environment files, private keys, migrations and large files.",
      alt: "Split diff of a tax calculation with three lines selected and buttons to stage or discard them",
    },
    review: {
      title: "Review pull and merge requests next to your code",
      text: "Read the diff, reply on a line, approve and merge on GitHub or GitLab without opening a browser. Forktail always asks before it merges, and tells you if new commits arrived while you were reading.",
      alt: "GitLab merge request open in Forktail with a discussion under a changed line and buttons to approve and merge",
    },
    ai: {
      title: "Get an AI review by your team’s rules",
      text: "The first checks run on your computer and look for console.log, keys and passwords left in the code. Turn AI on for a project, and Claude Code, OpenRouter or Antigravity can review the changes against the rules you give it. You can read the exact text first, nothing is sent until you confirm, and only the findings you choose are posted.",
      alt: "AI review of a GitHub pull request with findings marked must fix, should fix and hint, two of them selected to send as comments",
    },
  },
  trouble: {
    title: "When something breaks",
    pipeline: {
      title: "Go straight to the failing job",
      text: "Follow GitHub Actions and GitLab CI runs, open the log of the job that failed, and run it again.",
      alt: "Failed pipeline with the integration test job selected and its log showing the failing assertion",
    },
    conflict: {
      title: "Settle conflicts side by side",
      text: "Take a block or a single line from either version, then edit the result before you continue.",
      alt: "Conflict resolver with the current and incoming versions side by side above the combined output",
    },
  },
  undo: {
    title: "Made the wrong move?",
    text: "Undo works on local commits, merges, resets and checkouts. Forktail warns you first if the commits were already pushed, and never force-pushes on its own.",
    reset: "Reset 2 commits",
    undo: "Undo",
    before: "5 commits on main.",
    after: "Reset: main is 2 commits back.",
    back: "Undone. Both commits are back.",
  },
  extras: {
    title: "Also in the app",
    items: [
      {
        title: "Command palette",
        text: (
          <>
            Press <kbd>⌘P</kbd> or <kbd>Ctrl+P</kbd> to find any branch, commit or action.
          </>
        ),
      },
      {
        id: "workflows",
        title: "Release workflows",
        text: "Save the steps of a release and preview each one before it runs.",
      },
      {
        title: "Branch comparison",
        text: "See what one branch has that another doesn’t, even after a squash merge.",
      },
      { title: "Worktrees and terminal", text: "Keep several branches checked out, each with its own terminal." },
      {
        title: "12 themes, 2 languages",
        text: "Follow your system’s light or dark mode, in English or Vietnamese.",
      },
      {
        title: "AI, only when you ask",
        text: "Press a button to draft a commit message or explain a commit. Nothing runs by itself.",
      },
    ],
  },
  data: {
    title: "Your code stays on your computer",
    text: "There’s no Forktail account, server or telemetry. The app runs the Git you already have, and connects only for the tasks that need it.",
    when: "When you…",
    talksTo: "Forktail talks to",
    rows: [
      ["Stage or commit", "Nothing. It’s all local."],
      ["Browse history", "GitHub or Gravatar, to load author photos"],
      ["Fetch, pull or push", "Your own Git remote"],
      [
        "Follow GitHub Actions or review pull requests",
        <>
          GitHub, through your <code>gh</code> sign-in
        </>,
      ],
      [
        "Use GitLab pipelines or merge requests",
        <>
          Your GitLab, through your <code>glab</code> sign-in
        </>,
      ],
      ["Ask AI for help", "The provider you choose, which may receive code and diffs"],
    ],
  },
  fit: {
    title: "Is it the right client for you?",
    lists: [
      {
        title: "Choose Forktail if",
        items: [
          "you work across several repositories every day",
          "your team reviews code on GitHub or GitLab",
          "you want the same free app on macOS, Windows and Linux",
        ],
      },
      {
        title: "Choose something else if",
        items: [
          "your team reviews code on Bitbucket or Azure DevOps",
          "your company only allows signed installers",
          "you need a support contract",
        ],
      },
    ],
    compare: "Compare with GitKraken, Fork, Sourcetree and others",
  },
  download: {
    title: "Download Forktail",
    text: "Free for macOS, Windows and Linux. You need Git installed.",
    system: "Operating system",
    version: "Version",
    notes: "Release notes",
    terminal: "Install from the terminal",
    script: "Read the script",
    copy: { idle: "Copy", copied: "Copied", failed: "Copy failed" },
    installMac: (
      <>
        Detects Apple Silicon or Intel automatically and installs <code>Forktail.app</code> into{" "}
        <code>/Applications</code> (or <code>~/Applications</code>).
      </>
    ),
    installLinux: (
      <>
        Downloads the latest x86_64 AppImage into <code>~/.local/bin/forktail</code>.
      </>
    ),
    assets: {
      windowsExe: {
        title: "Windows installer (.exe)",
        text: "For Windows 10 and 11, 64-bit. Choose this one if you’re not sure.",
      },
      windowsMsi: { title: "Windows package (.msi)", text: "For managed Windows 10 and 11 computers, 64-bit." },
      linuxDeb: { title: "Debian / Ubuntu (.deb)", text: "For Debian, Ubuntu, Pop!_OS and Mint, 64-bit." },
      linuxRpm: { title: "Fedora / RHEL (.rpm)", text: "For Fedora, RHEL, Rocky and openSUSE, 64-bit." },
      linuxAppImage: { title: "AppImage", text: "Runs on most 64-bit distributions without installing." },
    },
    get: "Download",
    view: "View on GitHub Releases",
    noteWindows: {
      title: "The first time you open it",
      text: (
        <>
          Windows may show “Unknown publisher” because the installer isn’t signed. Choose <strong>More info</strong>,
          then <strong>Run anyway</strong>.
        </>
      ),
    },
    all: "All versions and checksums",
    source: "Build from source",
    whatsNew: (tag) => `What’s new in ${tag}`,
    notesLanguage: "",
    changelog: "Full changelog",
  },
  start: {
    title: "Start in three steps",
    steps: [
      {
        title: "Add your projects",
        text: "Open a repository or drag its folder into the window. You can also choose the folder you keep all your projects in.",
      },
      {
        title: "Put them in groups",
        text: "Keep the repositories that belong together in one group, then fetch or pull them in one go.",
      },
      {
        title: "Connect GitHub or GitLab",
        text: (
          <>
            Only if you use them. Install GitHub CLI (<code>gh</code>) or GitLab CLI (<code>glab</code>) and sign in once to follow pipelines and review pull or
            merge requests.
          </>
        ),
      },
    ],
  },
  open: {
    title: "Open source, built in public",
    text: "Forktail is released under GPL-3.0. Every installer is built by GitHub Actions from the code you can read.",
    links: [
      { title: "Read the code", text: "Look inside, change it, or build it yourself.", path: "" },
      {
        title: "Report a bug",
        text: "Tell us what happened and which version you use.",
        path: "/issues/new?template=bug_report.yml",
      },
      {
        title: "Suggest a feature",
        text: "Describe the problem you want to solve.",
        path: "/issues/new?template=feature_request.yml",
      },
      {
        title: "Report a security problem",
        text: "Send it privately, not as a public issue.",
        path: "/security/advisories/new",
      },
    ],
  },
  questions: {
    title: "Questions",
    items: [
      [
        "How do I update Forktail?",
        "Forktail doesn’t update itself yet. On macOS, or if you installed it with the terminal command, run that command again. Otherwise, download the new version from this page and install it over the old one.",
      ],
      [
        "Why do I install it with a command on macOS?",
        "Forktail isn’t verified by Apple yet, because that needs a paid developer account. macOS blocks unverified apps that you download in a browser, so there’s no file to download here. The command installs the app without that block.",
      ],
      [
        "Why does Windows warn me the first time I open it?",
        <>
          The Windows installers aren’t signed with a paid certificate. Every release is built in public by{" "}
          <a className="prose-link" href={`${REPO_URL}/actions/workflows/release.yml`} rel="noopener">
            GitHub Actions
          </a>{" "}
          from the tagged source. The steps to open it are next to the download.
        </>,
      ],
      [
        "Do I need an account?",
        "No. Forktail uses the Git and the credentials already on your computer, and it has no telemetry. Pipelines and reviews use your own GitHub or GitLab sign-in. AI needs your own Claude Code, Codex or Antigravity sign-in, or an OpenRouter key.",
      ],
      [
        "Which Git hosts does it work with?",
        "Any remote your Git can reach, including self-hosted ones. Pipelines work with GitHub Actions and GitLab CI. You can create, review and merge GitHub pull requests and GitLab merge requests.",
      ],
      [
        "Is it built on Electron?",
        "No. It uses Tauri 2 and Rust with the web view that comes with your operating system, so most downloads stay under 10 MB. The Linux AppImage is larger because it carries its own libraries.",
      ],
    ],
  },
  footer: {
    links: [
      ["GitHub", REPO_URL],
      ["Contribute", `${REPO_URL}/blob/main/CONTRIBUTING.md`],
      ["Security", `${REPO_URL}/blob/main/SECURITY.md`],
      ["GPL-3.0 license", `${REPO_URL}/blob/main/LICENSE`],
    ],
  },
  compare: {
    breadcrumb: "Breadcrumb",
    title: "How Forktail compares to other desktop Git GUI clients",
    lead: (
      <>
        A factual overview comparing <strong>Forktail</strong> (free, open-source GPL-3.0, Tauri 2 + Rust) with
        GitKraken, Fork, Sourcetree, GitHub Desktop, and Sublime Merge across licensing, architecture, platform
        coverage, and daily Git workflows.
      </>
    ),
    table: "Comparison of desktop Git clients",
    criteria: "Criteria",
    rows: [
      [
        "Price & License",
        <>
          <span className="font-semibold">Free &amp; open source</span> (GPL-3.0)
        </>,
        "Freemium / subscription (proprietary)",
        "Paid one-time license (proprietary)",
        "Free (proprietary)",
        <>Free &amp; open source (MIT)</>,
        "Paid / unlimited eval (proprietary)",
      ],
      [
        "Runtime / Engine",
        "Tauri 2 + Rust (native OS webview)",
        "Electron",
        <>Native (Swift/Obj-C &amp; C#)</>,
        "Native (macOS / .NET)",
        "Electron",
        "Native C++",
      ],
      [
        "Platforms",
        <>
          <span className="font-semibold">macOS, Windows, Linux</span>
        </>,
        "macOS, Windows, Linux",
        "macOS, Windows (no Linux)",
        "macOS, Windows (no Linux)",
        "macOS, Windows (community Linux fork)",
        "macOS, Windows, Linux",
      ],
      [
        "Account / Telemetry",
        <>
          <span className="font-semibold">No account, zero telemetry</span>
        </>,
        "Account required for most features",
        "No account",
        "Atlassian account prompt",
        "Optional (GitHub-centric)",
        "No account",
      ],
      [
        "Multi-lane commit graph",
        <>
          <span className="font-semibold">Yes</span> (deterministic lane colors)
        </>,
        "Yes",
        "Yes",
        "Yes",
        "Basic history list",
        "Yes",
      ],
      [
        "Line-level staging & discard",
        <>
          <span className="font-semibold">Yes</span> (inline, split, hunk)
        </>,
        "Yes",
        "Yes",
        "Yes",
        "Yes",
        "Yes",
      ],
      [
        "Built-in merge conflict resolver",
        <>
          <span className="font-semibold">Yes</span> (A/B + live editable output)
        </>,
        "Yes (advanced features paid)",
        "Yes",
        "External merge tool",
        "External editor",
        "Yes (3-way)",
      ],
      [
        "Reusable multi-step Git workflows",
        <>
          <span className="font-semibold">Yes</span> (dry-run + <code>.forktail/workflows.json</code>)
        </>,
        "No",
        "Custom commands",
        "Custom actions",
        "No",
        "Custom commands",
      ],
      [
        "GitHub Actions & GitLab CI pipelines",
        <>
          <span className="font-semibold">Yes</span> (job graphs, logs, GitLab OS alerts)
        </>,
        "Partial (via integrations)",
        "No",
        "No",
        <>
          <a
            className="prose-link"
            href="https://docs.github.com/en/desktop/working-with-your-remote-repository-on-github-or-github-enterprise/viewing-and-re-running-checks-in-github-desktop"
          >
            View and re-run GitHub checks
          </a>
        </>,
        "No",
      ],
      [
        "Session Undo / Redo",
        <>
          <span className="font-semibold">Yes</span> (with pushed-history guard)
        </>,
        "Yes",
        "Partial",
        "No",
        "Undo last commit",
        "Limited",
      ],
      [
        "OS code signing (Apple / Windows)",
        <>
          <span className="font-semibold">Not yet configured</span> (public CI builds)
        </>,
        "Yes",
        "Yes",
        "Yes",
        "Yes",
        "Yes",
      ],
    ],
    note: "Information reflects publicly documented characteristics of each client and is kept factual. Spotted an inaccuracy? Open an issue or PR on",
    when: "When to choose Forktail — and when another tool fits better",
    honest: "Every Git workflow has different priorities. Here is our honest take.",
    fits: "Forktail is a strong fit if you want…",
    fitItems: [
      <>
        <strong>A free, GPL-3.0 Git GUI</strong> across macOS, Windows, and Linux with no subscription, no account, and
        zero telemetry.
      </>,
      <>
        <strong>Native footprint without Electron:</strong> Forktail uses Tauri 2 and the system webview.
      </>,
      <>
        <strong>Commit-graph-first ergonomics:</strong> line-level staging/discard, built-in side-by-side conflict
        resolver, Session Undo/Redo, linked worktrees, and a fuzzy command palette.
      </>,
      <>
        <strong>Repeatable release workflows:</strong> dry-run branch promotions (
        <code>dev → staging → main + Tag</code>) shared via <code>.forktail/workflows.json</code>.
      </>,
      <>
        <strong>Code review in the app:</strong> create GitHub pull requests and GitLab merge requests, comment on a line,
        approve and merge. An optional AI review follows your team’s rules, and you choose which findings to post.
      </>,
      <>
        <strong>GitHub Actions &amp; GitLab CI visibility:</strong> job and stage flow graphs, live steps and ANSI logs,
        workflow triggers/reruns, GitLab merge request checkout, and desktop alerts for GitLab pipelines.
      </>,
    ],
    others: "Another client may fit better right now if you need…",
    otherItems: [
      <>
        <strong>Enterprise-notarized installers immediately:</strong> Forktail does not yet have paid Apple Developer ID
        / Windows Authenticode certificates.
      </>,
      <>
        <strong>Pure terminal TUI workflow:</strong> if you never leave the terminal, tools like <code>lazygit</code> or{" "}
        <code>tig</code> are purpose-built for SSH/tmux environments.
      </>,
      <>
        <strong>Commercial SLA / vendor support:</strong> paid clients such as Fork, Sublime Merge, or GitKraken offer
        commercial licensing and dedicated support contracts.
      </>,
    ],
    cta: { download: "Download Forktail", features: "Explore all features", source: "Inspect source on GitHub" },
    links: [
      ["GitHub", REPO_URL],
      ["Releases", `${REPO_URL}/releases`],
      ["Changelog", `${REPO_URL}/blob/main/CHANGELOG.md`],
    ],
  },
};
