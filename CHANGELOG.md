# Forktail changelog

## [Unreleased]

## [0.9.0] - 2026-12-23

### Added

- Added a merge request page. The button in the window header counts the GitLab merge requests waiting for you across all your projects. Inside, you can read the description, commits, pipeline and discussions, look at all changes in one diff, comment on a line, reply, resolve, approve and merge without leaving Forktail.
- Merging always asks first, and names the project, both branches, the number of commits, what is still open and whether the target branch deploys. If new commits arrive while you review, Forktail asks you to look at them before you approve or merge.
- The Environments view shows the merge requests waiting for staging and production next to each project.

### Changed

- Merge requests in the Workspace open inside Forktail. "Open in GitLab" is still there on each one.

## [0.8.0] - 2026-12-23

### Added

- Added the Workspace, a page that shows the state of all your projects at once: uncommitted changes, commits to push and pull, failed pipelines and GitLab merge requests to review. From it you can fetch every repository, pull the ones that can move forward safely, and open a project in VS Code, Cursor or a terminal. Forktail opens on it once there are two repositories; Settings › Interface can bring back the last repository instead.
- Added an Environments view that shows, for each repository of a group, the commits waiting between dev, staging and production.
- Introduced the Forktail desktop identity, app icons and dark theme.
- Separated app preferences, credential storage and repository workflows under `.forktail/workflows.json`.
- Disabled automatic updates for source builds.

### Changed

- The number of changes in the group view counts every new file, not only the folder they are in, so it matches the Changes panel.

### Fixed

- Choosing a push destination or a pull upstream opens a panel below the button instead of a form that was cut off in the window header.
- The band with the branches scrolled out of view no longer lets the commit below show through.
- The ahead/behind tooltip uses the singular for one commit.
- The last header buttons no longer run past the window edge when the tabs need the room.
