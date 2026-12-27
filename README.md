<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/forktail-dark.svg" />
    <img src="public/forktail-light.svg" width="290" alt="Forktail" />
  </picture>
</p>

<p align="center"><strong>Git in flight.</strong></p>

<p align="center">
  A local-first desktop Git client for working across repositories, reviewing changes and following CI.
</p>

<p align="center">
  <strong>English</strong> · <a href="README.vi.md">Tiếng Việt</a>
</p>

<p align="center">
  <a href="https://github.com/di-huynh-dev/forktail/actions/workflows/ci.yml"><img src="https://github.com/di-huynh-dev/forktail/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI on main" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--only-087769" alt="GPL-3.0-only" /></a>
  <a href="#build-from-source"><img src="https://img.shields.io/badge/desktop-macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-164353" alt="Desktop targets: macOS, Windows and Linux" /></a>
</p>

<p align="center">
  <a href="https://di-huynh-dev.github.io/forktail/">Website</a> · <a href="#product-tour">Product tour</a> ·
  <a href="https://di-huynh-dev.github.io/forktail/#download">Download</a> ·
  <a href="#build-from-source">Build from source</a> ·
  <a href="#local-data-and-integrations">Privacy</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/assets/screenshots/workspace-dark.png" />
  <img width="100%" src="website/assets/screenshots/workspace-light.png" alt="Forktail Workspace with nine repositories grouped under Commerce and Platform, one failed pipeline and three reviews" />
</picture>

**Which repositories need attention?** Open Workspace to see uncommitted changes, branches waiting to sync, failed pipelines and the pull or merge requests waiting for review in one place. Filter the list, then open the repository, your editor or a terminal directly from its row.

## Product tour

[![Slideshow of nine features: Workspace, bulk pull, environments, commit graph, line staging, conflict resolution, GitLab review, CI pipelines and workflows](docs/media/forktail-tour.gif)](https://di-huynh-dev.github.io/forktail/#tour)

[Watch the 39-second tour](https://di-huynh-dev.github.io/forktail/#tour) · [Open the MP4](website/assets/forktail-tour.mp4) · [Explore the sample data](tests/showcase-preview.tsx)

### Update a group of repositories

Group the storefront, payments API and inventory service together. In Workspace, use **Fetch all** to refresh their remote branches. Choose **Pull…** to review which repositories can fast-forward, why others will be skipped and which ones you want to update.

### Compare environments

In the example below, three commits are waiting for staging in the commerce app. The payments service has a production change missing from development. Select a count to inspect the commits behind it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/assets/screenshots/environments-dark.png" />
  <img width="100%" src="website/assets/screenshots/environments-light.png" alt="Environments showing three commits from dev to staging for acme-commerce and one payment service change missing from dev" />
</picture>

Select the settings icon next to a repository's name to map its remote and branches to development, staging and production. You can also save version keys and deployment preferences locally.

> Comparisons use remote-tracking branches from your last fetch. They cannot confirm what is running on a server. Squash counts are estimates, and shallow clones need full history before counts are available.

### Review a pull or merge request

Open GitHub pull requests and GitLab merge requests next to your code. Read the diff, reply on a line, approve and merge without opening a browser, or create a new one from a branch. Forktail asks before every merge and tells you if new commits arrived while you were reading.

The **AI review** tab starts with checks that run on your computer, for things such as a leftover `console.log`, the `any` type, `@ts-ignore`, keys and passwords. If you turn AI on for a project, Claude Code, OpenRouter or Antigravity can review the changes against your team's rules. Before a review is sent, a preview lists the files and lets you open the exact text. Nothing goes out until you confirm, and only the findings you choose are posted as comments.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/assets/screenshots/ai-review-dark.webp" />
  <img width="100%" src="website/assets/screenshots/ai-review-light.webp" alt="AI review of a GitHub pull request with four findings, two of them selected to send as comments" />
</picture>

### Work through a change

<details>
<summary>Trace a change through the commit graph</summary>

Follow branches and tags, inspect a commit and switch between related repositories without losing your place.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/assets/screenshots/graph-dark.png" />
  <img width="100%" src="website/assets/screenshots/graph-light.png" alt="Commit graph with branch labels, repository tabs and local changes" />
</picture>

</details>

<details>
<summary>Stage individual lines</summary>

Select the lines that fix the checkout calculation. Leave unrelated edits in your working tree for a separate commit.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/assets/screenshots/staging-dark.png" />
  <img width="100%" src="website/assets/screenshots/staging-light.png" alt="Split diff with selected lines in the checkout tax calculation" />
</picture>

</details>

<details>
<summary>Resolve a merge conflict</summary>

Compare both sides of a conflict and edit the combined result before continuing the merge.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/assets/screenshots/conflict-dark.png" />
  <img width="100%" src="website/assets/screenshots/conflict-light.png" alt="Merge editor with current, incoming and combined versions" />
</picture>

</details>

<details>
<summary>Investigate a failed pipeline</summary>

Follow GitHub Actions runs or GitLab pipelines. In this example, the integration job log points to a failing VAT test.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/assets/screenshots/gitlab-dark.png" />
  <img width="100%" src="website/assets/screenshots/gitlab-light.png" alt="GitLab pipeline stages and a failed checkout integration test" />
</picture>

</details>

<details>
<summary>Preview a repeatable Git workflow</summary>

Check the source and target branches, commits and proposed tag before running a workflow. Review shell commands in `.forktail/workflows.json` before approving them.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/assets/screenshots/workflows-dark.png" />
  <img width="100%" src="website/assets/screenshots/workflows-light.png" alt="Workflow preview with branch promotion steps and a proposed release tag" />
</picture>

</details>

## Build from source

Install Git, Node.js 22.12 or newer, npm, Rust 1.90 or newer and the [Tauri 2 prerequisites for your operating system](https://v2.tauri.app/start/prerequisites/).

```sh
git clone https://github.com/di-huynh-dev/forktail.git
cd forktail
npm ci
npm run tauri dev
```

**First run.** Open two local repositories to explore Workspace. To try the app with disposable repositories instead, quit it and run `npm run sandbox`. You can change the startup view under **Settings → Interface**.

Run `npm run tauri build` to package the desktop application. Use `npm run build` for the frontend alone. Forktail does not update itself yet. Install a new release over the old one.

## Local data and integrations

Forktail uses your installed Git and requires no Forktail account. Repository groups and project profiles are stored on your device.

| Task | Connection |
| --- | --- |
| Browse local history, review diffs, stage and commit | Local Git |
| Fetch, pull or push | Your configured Git remote |
| Review GitHub pull requests and follow GitHub Actions | Sign in with `gh auth login`, then connect the account in **Settings → Pipelines** |
| Review GitLab merge requests and follow pipelines | Sign in with `glab auth login` for your GitLab host, then connect it in **Settings → Pipelines** |
| Generate commit messages or explanations | Optional AI providers may receive code and diffs. Check the provider settings before using private code. |
| Review a pull or merge request with AI | Off for every project until you turn it on. You can open the exact text in a preview, and nothing goes to the provider you chose until you confirm. Checks that need no AI run on your computer. |
| Check a repository for known security issues | Runs the tools you installed, such as npm, Yarn, Semgrep and Gitleaks. Results stay on your device. Before each scan that can use the network, Forktail names what is sent and lets you scan offline. Your source is not sent. |

## Security review with Forktail Doctor

[Forktail Doctor](https://github.com/di-huynh-dev/forktail-doctor) is a companion CLI, SDK and dashboard for reviewing security reports, tracking coverage and verifying changes after a follow-up check. You can use Doctor independently of the desktop app.

## Contributing

Forktail uses Tauri 2, Rust, React and TypeScript. See the [contribution guide](CONTRIBUTING.md) for project structure, test commands and development conventions.

[Changelog](CHANGELOG.md) · [Security policy](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md)

Copyright © 2026 Huynh Tien Di. Distributed under [GPL-3.0-only](LICENSE).
