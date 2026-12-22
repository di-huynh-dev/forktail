# Contributing to Forktail

Start with the [desktop setup](README.md#build-from-source). For changes to Git operations, use `npm run sandbox` to exercise branches, merges, worktrees and remotes on disposable data.

## Find the right layer

| Change | Location |
| --- | --- |
| React views and desktop state | `src/` |
| Text and translations | `src/core/i18n/locales/en.json` and `src/core/i18n/locales/it.json` |
| Git operations and native commands | `src-tauri/src/` |
| Window configuration and permissions | `src-tauri/tauri.conf.json` and `src-tauri/capabilities/` |
| Website and release tooling | `website/` and `scripts/` |

## Verify the change

```sh
npm test
npm run build
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

Some native tests need an accessible OS credential store or a loopback port. Report any blocked tests alongside the results. For UI changes, check keyboard navigation, light and dark themes, reduced motion and both interface languages.

Describe the user-visible change and how to reproduce it. Use sample repositories for screenshots. Follow the [design guide](docs/DESIGN.md) and [security policy](SECURITY.md).
