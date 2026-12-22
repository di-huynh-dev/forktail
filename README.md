<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/forktail-dark.svg" />
    <img src="public/forktail-light.svg" width="290" alt="Forktail" />
  </picture>
</p>

<p align="center"><strong>Git in flight.</strong></p>

[Tiếng Việt](docs/README.vi.md) · [Build from source](#build-from-source) · [Contribute](CONTRIBUTING.md)

Forktail is a desktop Git client for developers who work across repositories. Keep related projects in a group, follow a change through the commit graph and review exactly what will go into your next commit.

## Your first change

1. Open a local repository or run `npm run sandbox` to create disposable repositories for exploration.
2. Pick a branch in the sidebar. Select a commit to inspect the files it changed.
3. Open **Changes**, select lines in the diff and stage them. Read the staged diff before committing.
4. When you need to switch projects, open another repository in a tab. Group repositories that belong to the same service or release.

For a merge conflict, review both sides and edit the result before continuing. For repeatable work, preview the branch operations in **Workflows**. Review shell commands in `.forktail/workflows.json` before approving them.

## Build from source

Forktail is currently distributed here as source. The version in the manifest identifies the build. Automatic updates are disabled.

### Prerequisites

Install Git, Node.js 22.12 or newer, npm, stable Rust 1.90 or newer and the Tauri 2 build dependencies for your operating system. Run these commands from the project root.

```sh
npm ci
npm run tauri dev
```

For a desktop bundle, run `npm run tauri build`. On macOS the application is under `src-tauri/target/release/bundle/macos/`. The command `npm run build` builds only the web interface.

## Connect CI

| Workspace | Local setup |
| --- | --- |
| GitHub Actions | Sign in with `gh auth login` and select the host under Settings → Pipeline. |
| GitLab CI | Sign in with `glab auth login` for the GitLab host used by your remote. |

Local Git work does not require either integration. Forktail uses separate settings and credential entries. Reconnect any accounts you want to use.

## Project guide


- [Development and testing](CONTRIBUTING.md)
- [Visual identity](docs/BRAND.md) · [Interface guidelines](docs/DESIGN.md) · [Themes](docs/themes.md)
- [Release checklist](docs/LAUNCH.md) · [Changes](CHANGELOG.md)
- [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md)

Forktail is distributed under [GPL-3.0-only](LICENSE). See [source credits](NOTICE.md).
