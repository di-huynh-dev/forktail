<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/forktail-dark.svg" />
    <img src="public/forktail-light.svg" width="290" alt="Forktail" />
  </picture>
</p>

<p align="center"><strong>Git in flight.</strong></p>

[Quick start](#build-from-source) · [Contribute](CONTRIBUTING.md)

**Forktail is an open-source desktop Git client for work that spans several repositories.** Group the repositories behind a feature, see which branches have moved and follow a change from a local diff to its CI run.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/assets/screenshots/graph-dark.png" />
  <img width="100%" src="website/assets/screenshots/graph-light.png" alt="Forktail showing a repository group, commit graph and staged changes" />
</picture>

*Sample workspace with a storefront, payments service and shared application. All screenshots use [demo data](tests/showcase-preview.tsx).*

## One change across three repositories

Imagine a checkout fix that touches the storefront, API and payment service.

1. **Find the starting point.** Open the repository group, fetch its remotes and see which branches are behind. Use fast-forward pull for eligible repositories.
2. **Keep commits focused.** Open the diff in each tab. Stage the checkout fix line by line and leave unrelated edits in the working tree.
3. **Check the result.** After pushing, follow GitHub Actions or GitLab CI in the relevant repository. Open the failing job to read its log.
4. **Repeat a known sequence.** Preview a repository workflow before promoting branches or creating a tag. Review commands in `.forktail/workflows.json` before approving them.

## See the workspace

<details>
<summary>Stage individual lines</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/assets/screenshots/staging-dark.png" />
  <img width="100%" src="website/assets/screenshots/staging-light.png" alt="Stage individual lines" />
</picture>

</details>

<details>
<summary>Resolve a merge conflict side by side</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/assets/screenshots/conflict-dark.png" />
  <img width="100%" src="website/assets/screenshots/conflict-light.png" alt="Resolve a merge conflict side by side" />
</picture>

</details>

<details>
<summary>Preview branch promotions and tags</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/assets/screenshots/workflows-dark.png" />
  <img width="100%" src="website/assets/screenshots/workflows-light.png" alt="Preview branch promotions and tags" />
</picture>

</details>

<details>
<summary>Inspect a failed GitLab job</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/assets/screenshots/gitlab-dark.png" />
  <img width="100%" src="website/assets/screenshots/gitlab-light.png" alt="Inspect a failed GitLab job" />
</picture>

</details>

## Build from source

Forktail is in active development. This checkout builds from source with automatic updates disabled. The desktop targets are macOS, Windows and Linux.

### Prerequisites

Install Git, Node.js 22.12+, npm, Rust 1.90+ and the [Tauri 2 prerequisites for your OS](https://v2.tauri.app/start/prerequisites/). From the project root run

```sh
npm ci
npm run tauri dev
```

Open a local repository, or use `npm run sandbox` to create disposable repositories for testing. Run `npm run tauri build` to package the desktop app. `npm run build` builds the frontend only.

## What stays local?

Browsing history, staging and committing use your local Git installation. No Forktail account is required. Fetch and push contact your configured remotes. For CI, authenticate with `gh auth login` or `glab auth login` on the relevant host. Optional AI features may send code to your configured provider.

[Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md)

Built with Tauri 2, Rust, React and TypeScript.

Copyright © 2026 Huynh Tien Di. Distributed under [GPL-3.0-only](LICENSE).
