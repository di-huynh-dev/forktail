# Forktail changelog

## [Unreleased]

### Added

- **Security** view in the activity bar and the command palette. It scans a repository for known issues in npm, pnpm, Yarn and Bun packages, risky code and secrets with the tools installed on your computer, and says what to do first.
- Every area shows whether it was checked. Forktail does not call a repository safe while an area was not checked.
- Before a scan uses the network, Forktail names what is sent. You can also scan offline, and stop a running scan.
- An issue that two tools report is listed and counted once, and names both tools.
  Setting it aside or reopening it covers both reports.
- Set an issue aside with a reason, or accept its risk for a limited time. The decision stays on your computer.

## [1.1.0] - 2026-12-24

### Added

- Review GitHub pull requests in Forktail, the same way as GitLab merge requests. Read the changes file by file, comment on a line, reply, resolve and approve without opening a browser. It uses the same `gh` sign-in as GitHub Actions.
- **AI review** in every merge and pull request. Forktail first checks the added lines on your computer and sends nothing. It looks for things like a leftover `console.log`, the `any` type and `@ts-ignore` in JavaScript and TypeScript, and for keys and passwords in every file.
- Ask Claude Code, OpenRouter or Antigravity to review the changes. This is off for every project until you turn it on. Before each review you see which files are sent and can open the exact text, with the keys that Forktail recognizes masked. Nothing is sent until you confirm.
- Merge a pull request with the methods its repository allows: merge commit, squash or rebase. Forktail always asks first, and merges nothing if new commits arrived after you read it.
- Create a GitHub pull request from a branch's context menu, after a push, from the Pull requests page, from the command palette or with Promote in the Environments view. You see the commits and the changed files before anything is sent. After a push to a fork, Forktail offers GitHub's own page in the browser instead.
- The Workspace also counts GitHub pull requests: every open one by someone else that is not a draft.
- Let the AI review against your own rules: a rule file of your team, or rules you type, for all projects, a group or one project. **Do not report this again** adds a rule from an AI finding. On a finding of the local checks, it turns that check off for the project.
- Change the text of a finding, choose the ones you want and post them as comments. Nothing is chosen for you, you confirm the whole list first, and sending stops at the first error.
- Findings, changed texts and what you skipped stay on your computer, also when new commits arrive. Forktail keeps them for up to 50 requests, then drops the oldest. Delete them in Settings › AI review.
- Open any merge or pull request of a repository in your Workspace by its number or link, also a merged or closed one.
- Claude Code can write commit messages and explain commits.

### Changed

- Repositories on GitHub use GitHub's words, such as pull request and checks. Pages that show both GitHub and GitLab say merge and pull requests, and the Workspace column is now called Reviews.
- When the pipeline or the checks of a request can't be read, Forktail says so.
- When Forktail opens, the bird flies in and lands beside the name. Click or press a key to skip it.

### Fixed

- On Linux systems with an older `kill` command, such as Ubuntu 22.04, canceling a clone or an AI request could close Forktail.

## [1.0.0] - 2026-12-24

### Changed

- Colored and secondary text is easier to read in every theme, most of all in the light ones.
- Branch names are written in a neutral color outside the graph. The branch icon keeps the color.
- Small buttons, such as the arrows next to Pull and Push, have a larger click area.
- In the Environments view the numbers line up under each other, and the profile of a project opens from an icon.
- The merge request inbox in the header has its own icon.
- The conflict tool shows the file name first, with its folder below it, and more of each branch name.
- Buttons that can't be used yet in the clone, group, account, credential and pipeline forms say what is missing.
- The website is rebuilt in English and Vietnamese, with light and dark mode, a sample workspace you can try and a guide to getting started. On macOS it gives the install command instead of a file to download.

### Fixed

- Fetch in the repository menu works.
- Short remote names in the graph, such as `origin/main`, keep the branch name instead of being cut at the end.
- The number of staged and unstaged files in the graph is no longer cut in a narrow window.
- The last stage of a pipeline with four stages is no longer cut off.
- A merge stopped by local changes offers Stash and merge instead of only showing an error.

### Removed

- The Italian interface and the Italian pages of the website. Forktail speaks English and Vietnamese; if it was set to Italian, it now follows your system language, or English.

## [0.10.0] - 2026-12-23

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
- Forktail speaks Vietnamese. Choose it in Settings › Interface; on a system in Vietnamese it is picked by itself.
- Mark files as viewed while you review a merge request, and see how many are left. J and K go to the next and the previous file, V marks the file. New commits clear the marks.
- Each repository in the Workspace shows its next step on the row, so you can fetch, pull or compare without opening the reasons first.

### Changed

- A push that had nothing new to send says so.
- Merge requests open as a page instead of a window on top of the repository. Go back to your code and return: the merge request, the file and the comment you were writing are still there.
- Amend, Skip hooks and Signed are in one Options menu next to the commit button. The options that are on stay visible beside it.
- The graph gives the empty space at its right edge to the commit messages, so more of each one can be read.
- The smallest texts are easier to read.

### Fixed

- The copy and rename buttons of a branch in the sidebar can be reached with the keyboard.
- One commit with a damaged date no longer keeps the whole graph from opening.
- On Windows, repositories with about 800 branches and tags or more open again: the graph no longer hits the length limit of a command.
- The last header buttons no longer run past the window edge with a repository group and several tabs open. In a narrow window Undo, Redo and the workflow menu leave the header and stay in the command palette.
- The keys in the hint below the conflict editor are no longer squeezed.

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
