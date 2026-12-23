# Contributing to Forktail

Describe the problem you encountered and how to reproduce it. For changes involving several repositories, include the state of each repository before and after the operation.

Start with the [desktop setup](README.md#build-from-source). For changes to Git operations, use `npm run sandbox` to exercise branches, merges, worktrees and remotes on disposable data.

## Find the right layer

| Change | Location |
| --- | --- |
| App shell, repository workspace and settings screen | `src/app/` |
| One feature: views, hooks, backend calls, types | `src/pages/<feature>/` |
| Code used by two or more features | `src/core/` |
| Bridge to the Tauri API | `src/libs/tauri/` |
| Text and translations | `src/core/i18n/locales/en.json` and `src/core/i18n/locales/vi.json` |
| Git operations and native commands | `src-tauri/src/` |
| Window configuration and permissions | `src-tauri/tauri.conf.json` and `src-tauri/capabilities/` |
| Website and release tooling | `website/` and `scripts/` |

Imports go one way: `app` → `pages` → `core` → `libs`. A feature never imports another feature; move the shared part to `core`, or combine the two in `app`. Call the backend through the feature's `services/api.ts`, not from a component. Use `@/` across folders and relative paths inside a feature. Components are named in PascalCase, other files in kebab-case, and a unit test sits next to the file it covers.

## Verify the change

```sh
npm run lint
npm run lint:arch
npm test
npm run build
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

The website in `website/` is a separate project with its own packages:

```sh
npm ci --prefix website
npm run dev --prefix website
npm run build --prefix website
npm test --prefix website
```

`npm run format` formats the frontend code with Prettier, and CI rejects unformatted files (`npm run format:check`). Some native tests need an accessible OS credential store or a loopback port. Report any blocked tests alongside the results. For UI changes, check keyboard navigation, light and dark themes, reduced motion and both interface languages.

Describe the user-visible change and how to reproduce it. Use sample repositories for screenshots. Follow the [design guide](docs/DESIGN.md) and [security policy](SECURITY.md).
