# Forktail changelog

## [Unreleased]

### Added

- Create GitLab merge requests in Forktail. Start from a branch's context menu in the graph or the sidebar, from the message shown after a push, from the Merge requests page or from the command palette. Your checked-out branch and local files are never touched.
- Before anything is sent you see the commits, the changed files and the diff as GitLab has them, with warnings for environment files, migrations, lock files, CI configuration, version changes, protected branches and commits that only the target has.
- Promote in the Environments view opens a merge request from dev to staging or from staging to production. A merge request into production asks for confirmation and names the project and the branch. Creating a merge request never merges or deploys anything.
- If a merge request for the same two branches is already open, Forktail shows that one instead of creating a second. If a branch changed after you looked at it, nothing is created and what you wrote is kept.
- After a push, Forktail looks up the merge requests of that branch and offers the next step: create one, view the open one or choose between several. Settings › Git can turn this off.
- When a link to GitLab or GitHub can't be opened, a dialog says why and offers what helps: copy the link, try again, open the project or go to the settings.
- Pin the branches you use most from their context menu or with the star next to them. They stay in a Pinned group at the top of the sidebar.
- Branches show when their last commit was made, and can be sorted by it.
- Copy checkout command, in a branch's context menu, copies the `git switch` command for that branch.
- The keyboard shortcuts window has a search field and shows the shortcuts of the panel you were in first.
- Compare two branches from a branch's context menu or the command palette. See what one branch changed since it split from the other, or every difference between their last commits, with the files, the diffs and the commits only one side has. It explains commits that stay listed after a squash merge.
- The Workspace says why a repository needs attention and offers the next step, such as Fetch, Pull, Set upstream or Compare.
- Old stashes are pointed out in the sidebar and in the Workspace after 14 days. You can review them, be reminded in 7 days or silence one stash. Settings › Git changes the number of days or turns it off. Stashes are never applied or deleted by themselves.
- A checklist next to the commit button lists environment files, private keys, pipeline files, migrations, lockfiles and large files in what you are about to commit. Environment files and private keys ask for a confirmation, and if the content changes after you looked at it nothing is committed until you look again.

### Changed

- A push that had nothing new to send says so.

### Fixed

- The copy and rename buttons of a branch in the sidebar can be reached with the keyboard.
- One commit with a damaged date no longer keeps the whole graph from opening.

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
