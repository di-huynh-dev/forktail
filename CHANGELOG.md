# Forktail changelog

## [Unreleased]

### Added

- Added an Environments view that shows, for each repository of a group, the commits waiting between dev, staging and production.
- Introduced the Forktail desktop identity, app icons and dark theme.
- Separated app preferences, credential storage and repository workflows under `.forktail/workflows.json`.
- Disabled automatic updates for source builds.

### Fixed

- Choosing a push destination or a pull upstream opens a panel below the button instead of a form that was cut off in the window header.
- The band with the branches scrolled out of view no longer lets the commit below show through.
- The ahead/behind tooltip uses the singular for one commit.
- The last header buttons no longer run past the window edge when the tabs need the room.
