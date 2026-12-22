# Forktail release checklist

1. Confirm ownership of `di-huynh-dev/forktail` and review the release workflow before creating tags.
2. Run `npm ci` and `npm run check`. Verify the desktop bundle on each supported platform.
3. Add a dated release section to `CHANGELOG.md` and match the version in npm, Cargo and Tauri.
4. Review signing settings. Automatic updates remain off until a Forktail signing key, a matching public key, an update endpoint and signed artifacts are configured.
5. After publishing, fetch the GitHub release JSON and run `node scripts/sync-website-release.mjs --release-json /path/to/release.json`. Verify all asset links before deploying `website/`.
6. Confirm the Pages URL and update canonical links if the project is hosted elsewhere.
