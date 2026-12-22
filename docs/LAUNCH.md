# Forktail on GitHub

## Repository profile

**Proposed repository** · `di-huynh-dev/forktail`

**About**

A local-first desktop Git client for managing multiple repositories, reviewing changes and following GitHub Actions and GitLab CI.

**Topics**

`git` `git-client` `git-gui` `desktop-app` `multi-repo` `git-worktree` `github-actions` `gitlab-ci` `tauri` `rust` `react` `typescript`

**Social preview** · [1200 × 630 artwork](../website/assets/og-image.png)

## Before making the repository public

- [ ] Confirm the owner and repository name. Leave the website field empty until the site is online.
- [ ] Inspect staged files and history for private notes, credentials, internal hostnames and personal paths. Ignore rules do not remove prior commits.
- [ ] Preview the README in light and dark mode. Keep screenshots on sample data.
- [ ] Confirm the license, attribution, reporting channel and workflow permissions.
- [ ] Run `npm ci` and `npm run check`. Record any failures and the operating systems actually tested.

## Before publishing binaries

- [ ] Match versions in npm, Cargo and Tauri. Add a dated changelog entry.
- [ ] Verify installation and upgrade on each advertised platform. Publish checksums and document signing status.
- [ ] Keep automatic updates disabled until a Forktail signing key, public key, endpoint and signed artifacts are tested together.
- [ ] After publication run `node scripts/sync-website-release.mjs --release-json /path/to/release.json` with the GitHub release data. Verify download links and canonical URLs before deploying the site.
