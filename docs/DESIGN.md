# Forktail design guidelines

Use the Forktail palette and the existing component patterns when extending the desktop interface.

## 1. Principles

1. **The commit graph comes first.** Forktail is read mostly through the graph. Any change that costs graph clarity (lanes, colors, labels, row height, horizontal space) needs a strong reason.
2. **Behave like VS Code.** When in doubt about a pattern (command palette, activity bar with switchable side views, context menus, settings layout, shortcuts), do what VS Code does. Users already know it.
3. **Native controls.** Use the system font, restrained contrast and color to guide attention.
4. **Anything that might be unwelcome is a setting.** If a new behavior could annoy someone, ship it behind a toggle (see §8). Things that are the foundation of readability stay fixed.
5. **Minimal changes.** Reuse existing components, tokens and helpers. Smallest diff that fully solves the task. No new dependency for a few lines. Don't refactor neighbors.
6. **Show, don't hide.** Unavailable actions stay visible and disabled, with a tooltip saying why.

## 2. Color

### Tokens
All colors are CSS custom properties. Never hard-code a hex value in a component stylesheet.

- Base tokens per theme are set from `src/core/theme/themes.ts`: `--bg`, `--panel`, `--raised`, `--border`, `--text`, `--muted`, `--accent`, `--purple`, `--blue`, `--red`, `--green`, `--yellow`, `--cyan`, `--orange`, plus `--on-accent`.
- Derived tokens live in `src/core/theme/themes.css` and are computed with `color-mix`: `--chrome`, `--selected`, `--hover`, `--accent-hover`, `--accent-border`, `--red-bg`, `--red-border`, `--green-bg`, `--green-border`, `--yellow-bg`, `--purple-bg`, `--blue-bg`, `--danger`, `--divider` (in `App.css`). If you need a new tint, add one derived token there; don't mix colors inline.
- **Colored text uses the `-text` tokens**: `--accent-text`, `--purple-text`, `--blue-text`, `--red-text`, `--green-text`, `--yellow-text`, `--cyan-text`, `--orange-text`. `applyTheme` derives them, and `--muted`, with `readableTone`: the theme's color, moved toward black or white only as far as it takes to reach 4.5:1 on every surface text sits on. The plain tokens are for fills, borders, icons and dots. Never write `color: var(--accent)` for words.
- **Don't fade text with `opacity`** to make it secondary; use `--muted`. Opacity is for disabled controls and for rows the graph filter dims.
- A new theme only adds an entry to `themes` in `themes.ts`. Every derived token must keep working from the base ones. The theme test checks text contrast ≥ 4.5:1; keep it passing.

### The Forktail theme
- Use deep navy for the workspace (`#101d24`), panels (`#14252d`) and raised surfaces (`#1c323b`).
- Use mint (`#45e6c2`) on dark surfaces and deep ink (`#061e28`) on mint. Use `public/forktail-dark.svg` on dark backgrounds and `public/forktail-light.svg` on light backgrounds. Use `BrandMark` for compact icons.
- "Automatic" theme follows the OS: Forktail in dark mode, GitHub Light in light mode.

### Where color is allowed
Color must carry meaning. Allowed uses:

| Meaning | Token |
|---|---|
| Selection, focus ring, primary button, active tab marker, caret | `--accent` (and `--selected`, `--accent-border`) |
| Branch identity in the graph and its labels | `--lane-*` |
| Added / ahead / success, the per-file Stage arrow | `--green` (`--green-bg`, `--green-border`) |
| Removed / destructive / error | `--red`, `--danger`, `--red-bg`, `--red-border` |
| Warning / diverged / over-length | `--yellow` |
| Pull/Push side with pending commits | `--accent` icon and count badge (mint by default), yellow when diverged |

Everything else is neutral (`--text`, `--muted`, `--border`). No tinted pills for every state, no decorative gradients, no colored section headers.

## 3. Commit graph

These are fixed rules, not settings:

- **HEAD's branch is always in the first lane** (leftmost). `layoutGraph` must not let a newer branch push it to lane 2.
- **Branch color comes from the branch name** (`branchColorIndex` in `src/core/git/graph.ts`): `main`/`master`/`trunk` get `--lane-0`, other names hash into `--lane-1…6`. A branch keeps its color across reloads, filters and panels. Never assign colors by discovery order.
- **Unnamed strands are grey** (`--lane-muted`): merged history with no ref on it.
- Forktail graph lanes use mint, amber, violet, coral, olive, sky and pink. Keep the lane colors consistent across graph labels and paths.
- **Branch labels take their lane's color**; only the current branch's label is filled, others are outlined.
- **Outside the graph the lane color is on the branch icon, not on the name.** The header, the sidebar groups, the Workspace and the dialogs write the name in a neutral color, so it reads the same whatever lane it falls in.
- **Narrow lanes**: 20 px without avatars, 34 px with author photos. Row height 36 px, 30 px compact. Graph column 112 px by default, enough for three photo lanes.
- **Merge commits always show the `git-merge` glyph** on a filled lane-colored node, also when author photos are on, so merges are easy to spot.
- **Automatic merges are quiet** (smaller/dimmer merge nodes) and **off-screen branch tips** are listed at the top of the graph with their name (or tag, or short SHA if unnamed). Both always on.
- The **Branch / Tag column stays**. Labels are connected to their node with a short line in the lane color, inside that column.
- **Columns fit the panel** (`fitGraphColumns` in `src/pages/history/utils/graph-columns.ts`): saved widths are preferences, Commit takes the spare room, and when room runs out the columns give way in a fixed order (Commit and Branch/Tag shrink, SHA hides, Author keeps only the avatar, Graph drops unused lane space, the date gets shorter) before the table scrolls. A column hidden for space says so in the column menu.
- **The refresh and options buttons take no column from the rows.** Their end column exists only in the heading; the last cell of every row runs under it. When the last column is Author, SHA or When, it gives that width back to Commit (`lent`), and its heading never gets narrower than 56 px.
- **Labels in the Branch / Tag column are never clipped mid-word** (`src/pages/history/utils/ref-labels.ts`). A name longer than 14 characters is cut in the middle and keeps its last words (`feat/stash-…menu-style`), because the end is what tells similar branches apart. A shorter name with a `/` gives way before its last segment, so `origin/main` keeps `main`. Labels keep their full width from left to right; the last visible one may shrink, and the rest go behind a muted `+N` chip that opens a popover listing every ref on that commit (same labels, same double-click checkout and drag). The current branch comes first and always stays. Every label has the full name in its tooltip. Widths are computed from the mono font (0.6em per glyph), not measured per row, so it stays cheap with virtualized rows.
- The column is resizable like the others; **double-clicking its border fits it to the busiest row** (capped at 640 px) instead of resetting it. "Reset columns" still restores the default.
- The graph is virtualized (only visible rows ±20 are rendered). Any new per-row feature must work with spacer rows and must not measure off-screen rows.

Optional graph aids live in the **right-click menu on the graph header** (native Tauri `Menu`) **and in Settings › Graph**, all on by default and persisted: time separators (`forktail.graphTimeSeparators`), hover-highlight of a branch, label-to-node links, merged local+remote labels (`forktail.graphAids`). Both places read and write the one store in `src/core/preferences/graph-preferences.ts`, so a change in either shows at once in the other. New app-wide graph toggles go in both. Per-repository graph options (column visibility and order, author photos in nodes) stay only in the header menu.

## 4. Typography

- UI text: system font, `var(--sans)` (`-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui`). Don't add Inter or any web UI font.
- Data: `var(--mono)` (JetBrains Mono, bundled at weight 400 only) for SHAs, branch and tag names, file paths, dates in the graph, the status bar, diffs and code.
- Sizes: 12 px is the default UI size; 11 px for secondary/metadata; 13 px for primary content and inputs; larger sizes only for page headings in Settings and the start screen. Avoid new in-between sizes.
- Weights: 400 and 600 (500 only where it already exists). Bold marks the active tab and headings, not random emphasis.
- No uppercase "eyebrow" labels or marketing copy: section headings (Local branches, Remotes, Tags), table headers and month separators are sentence case, written that way in the catalogs, never with `text-transform: uppercase`.

## 5. Shape, elevation, motion

- **Two radii**: `--radius-s` (4 px) for controls, rows, inputs, menus items, kbd; `--radius-l` (8 px) for dialogs, popovers and panels. `50%` only for avatars and dots. Don't introduce other values.
- **One shadow**: `--shadow-pop` for anything that floats (dialogs, menus, palette, toasts). Inset box-shadows are fine for selection bars and dividers; no other drop shadows.
- Borders are 1 px `--border` or `--divider`.
- Motion: `--motion-fast` (140 ms) for hover/state, `--motion-panel` (200 ms) for panels, easing `--motion-ease`. Every animation must stop under `prefers-reduced-motion: reduce`.
- Scrollbars are thin. Focus is always visible: `outline: 2px solid var(--accent)` with offset, via `:focus-visible` (never show hover-only affordances on mouse focus; use `:has(:focus-visible)` instead of `:focus-within` for those).

## 6. Icons

- Use the sprite: `<Icon name="…" size={…} />` from `WorkspaceControls.tsx`, backed by `src/assets/icons.svg`. Add new symbols to that sprite in the same stroke style (thin line, round caps). No emoji or Unicode glyphs (⌨ ▱ ⑂) as icons.
- Stage/unstage in file lists: arrow down to stage, arrow up to unstage, shown on row hover and keyboard focus.
- Repository panel rows (branches, remotes, tags): copy and rename are shown only on row hover and keyboard focus (`:has(:focus-visible)`), and take no room while hidden so names keep the full width.
- Icon-only buttons need `aria-label` and a tooltip.
- Two entries that lead to different places never share a glyph: the review inbox of all projects is `inbox`, the merge or pull requests of the open repository are `git-pull-request`.

## 7. Layout and chrome

- Default layout: activity bar on the left, repository panel, graph in the center, commit/changes panel on the right.
- Optional "Commit panel as a menu entry" (Settings › Layout): Repository and Commit become activity-bar entries sharing **one** side slot of the same width, one at a time, like Explorer/Search in VS Code. Clicking the active entry collapses it. Selecting Working directory never switches view by itself.
- Window header: by default tabs and actions on a single row next to the macOS traffic lights (title bar hidden, the row drags the window). No app logo in the header (it is in the Dock already); the traffic lights are centered on the row (`trafficLightPosition` in `tauri.conf.json`) with 16px before the flat, borderless group switcher. Setting "Tabs and actions on one row" off puts search, Pull/Push, Stash and avatar on a second row, with the search **centered on the window**.
- Tabs must read as real tabs: icon, name, close button; the active one has a filled background, bold name and the branch switcher attached (`repo / branch ▾`). Inactive tabs are grey.
- **Repository groups** (`src/pages/repositories/utils/repo-groups.ts`, `src/pages/repositories/components/RepoGroupViews.tsx`): related repositories (e.g. microservices) open together without a workspace file. A group is only a name and a list of paths, saved in `forktail.repoGroups`; nothing is written into the repositories. The **group switcher** sits before the tabs (`shop 5 ▾`): the bar shows only the active group's tabs, in the group's order, or the ungrouped tabs under "Ungrouped", so it never grows with the number of groups. Other groups' tabs stay loaded. Switching group opens its repositories that aren't open yet; activating a repository of another group (palette, Ctrl+Tab, closing a tab) switches group with it. ⌃1…⌃9 pick groups in the switcher's order. Groups are created from the open tabs or from a folder (its direct child repositories) in a `.git-dialog`.
- The **group view** is an activity-bar entry (layers icon) sharing the repository panel's slot: each repository's branch (icon in the lane color), ↑/↓ against its upstream and local changes, from one `git status --porcelain=v2` per repository (`repository_group_status`). Fetch runs on every repository; Pull is fast-forward only and runs on the ones behind, with one toast for the successes and one error toast per failure. Deleting a group only forgets it, with Undo in the toast.
- **Workspace** (`src/pages/dashboard/`, joined to the app in `src/app/components/WorkspacePanel.tsx`): a page, not a dialog, that lists the repositories of every group plus the open ungrouped ones. The house button is the first one in the header (⌘⇧H / Ctrl+Shift+H, pressed again it goes back to the open repository). It is what the app shows first once there are at least two repositories, unless "When Forktail opens" says otherwise.
  - One row per repository: branch (icon in the lane color), changes, sync against the upstream as of the last fetch, pipeline, reviews waiting for you, last fetch. The columns **Changes**, **Sync**, **Pipeline** and **Reviews** always stay; Fetched goes below 1240 px and Branch below 960 px, where it moves under the name. The table never scrolls sideways. A hidden column keeps its zero-width cells, because detail rows span the whole table.
  - The filters (All, Needs attention, Uncommitted, To pull, Failed pipelines, To review) show their count; `…` means it is still being read, `?` that some repositories could not be read (the tooltip says how many) and `–` that no account is connected, never 0. A filter with nothing to show says so only when everything was read; otherwise it offers Retry. "Needs attention" is one list with the most urgent first.
  - Rows load on their own, four at a time. Fetch, Pull and reading again act on the rows shown, and the button says so when that is not all of them. Fetch reports once, with one toast.
  - **Pull** opens a `.git-dialog` that fetches, then lists what can move forward and why each other repository stays as it is. It only fast-forwards to the commits listed: `repository_fast_forward` takes the commits that were shown and refuses when either moved. Nothing is merged, rebased, stashed or overwritten, ignored files included. Bare repositories and mirrors (a remote that fetches straight into the local branches), worktrees of a mirror included, are never fetched from here, because pruning them deletes their own branches.
  - **Why a repository needs attention** (`utils/health.ts`, `HealthDetails.tsx`): an icon button after the name opens the reasons below the row, most serious first, each with one action. A repository counts once in "Needs attention" however many reasons it has. A branch without upstream is information. Diverged branches get Compare, never Pull. Reasons use what the last read already knows; opening them starts no request. The most serious one also puts its action on the row itself (`.dashboard-next`, `nextStep` in `health.ts`), with the reason in its tooltip and the repository in its accessible name; both places run the same `runHealthAction`.
  - A folder that is gone keeps its row, with Locate… (moves the group entry and the settings saved for that path) and Remove (with Undo). Removing only takes it off the list.
  - Editor and terminal buttons appear on hover and on keyboard focus; the same actions are in the row's context menu and in the palette. An editor that is not installed stays in the menu, disabled, with the reason.
  - Reviews and pipelines cover GitLab and GitHub. "To review" is open, not a draft and not your own; pipelines are those of the current branch and of the branches of the project profile.
- **Branches in the sidebar** (`src/app/components/BranchRow.tsx`): one row component for the tree and for the **Pinned** group, which is above the tree and only there when something is pinned. A pin is a full ref (`refs/heads/x`) stored per repository in `forktail.pinnedBranches`, newest first; the worktrees of one repository share it. Renaming in Forktail moves the pin. A pin whose ref is gone stays as "Unavailable" with a button to remove it and is never matched to another branch by its commit. On the right is the age of the last commit (committer date, read with the refs in one `for-each-ref`), "–" when unknown; the tooltip has the full date and short SHA. It gives way to the row's buttons on hover. Sorting by last commit lists full names without folders, so the newest is really on top.
- **Comparing branches** (`src/pages/compare/`, `src-tauri/src/branch_compare.rs`): one `.git-dialog` for the branch menu, the palette and the Workspace. A is the current branch, B the chosen one. "Changes introduced by B" starts at the common commit, "Tip to tip" at A. Without a common commit the first is disabled and a note says whether the clone is shallow or the branches are unrelated. It reads refs only, never the working directory, and compares the commits it shows: when a branch moves, a row offers Refresh. File lists with a diff beside them use `FileBrowser` and `DiffTable` from `src/core/components/`.
- **Environments** (`src/pages/environments/`, `src-tauri/src/environments.rs`): a wide `.git-dialog` opened from its own button beside the group switcher (icon only below 1360px), the group menu and the palette, with one row per repository of the active group, or per ungrouped tab. It counts the commits waiting between `dev` (or `develop`), `staging` and production (`main` or `master`) on the remote, as of the last fetch. Merge commits and commits with the same content on both sides are left out (`--no-merges --cherry-pick`). A count above zero is a button that lists its commits below the row; "Not in dev" is yellow because it usually means a hotfix that was never merged back. A missing branch shows a dash with the reason, never 0. When `main` and `master` both exist the row asks which one is production and keeps the choice in `forktail.projectProfiles`; nothing is written into the repositories. Rows load on their own, four at a time, so one slow or unavailable repository never blocks the others. Errors stay in the row, because toasts sit behind a modal dialog. A pair with waiting commits has **Promote**, which opens the merge request dialog with that pair, or **View MR** (**View PR** on GitHub) when one is already open. A project that cherry-picks to staging has to choose a prepared release branch instead. "Not in dev" has no action: nothing is ever merged back by itself. A pair with more than four open requests lists the first three and a **Show all** button. A request from a fork never replaces **Promote**, even when its branch has the same name.
- Pull and Push are one icon-only group with the ahead/behind counts in a small chip right beside each icon (never on top of it, so the arrow stays readable); only the side with work is colored, yellow when diverged. No upstream → "Publish branch". Choosing a push destination or a pull upstream opens a small form (`.sync-setup`, same popover look as `.pull-menu`) below the group; the header row never turns into a form, because it has a fixed height.
- **Counters and hints next to a name leave whole, never half cut.** Their row wraps (`flex-wrap: wrap`) at the height of one line with the overflow hidden, so what does not fit drops out: the count after "Changes", the staged and unstaged numbers of the working directory, the keyboard hints of the conflict tool, the sync state of a branch label.
- **The header row never runs past the window.** The toolbar has a minimum width (`.header-toolbar-slot`) and the tabs give way to it. Up to 1000 px of window width, Undo/Redo and the workflow menu leave the row; they stay in the palette, in the shortcuts and in the rail. Changing what the toolbar holds means measuring that minimum again.
- The author is shown as an avatar only; name and email in tooltip and menu.
- Don't repeat information already visible elsewhere (e.g. no "Current branch: main" in the graph header).
- Panel widths are resizable and persisted per repository (`forktail.layout:<path>`).
- Up to 1150 px the repository panel floats over the graph: it starts closed whatever the saved layout says, a veil (`--scrim`) covers the rest, and a click outside, a commit or Esc closes it.
- Inactive tabs do not reserve room for the hidden close button; tabs keep readable widths (capped per tab, with room in the active tab for both repository and branch) and scroll horizontally once the actions reach their minimum width, via trackpad, vertical mouse wheel or a 3 px hover scrollbar, with edge fades marking overflow.
- **Changes panel** (`WorktreePanel.tsx`, `CommitForm.tsx`): one 36px title row ("Changes" + count) with icon-only actions (create, stash selection, discard all, sort, list/tree), muted and red only on hover for discard. Unstaged / Staged are flat sections, not boxes: 28px header with chevron, name, count pill and a neutral stage/unstage-all arrow; 26px rows with the file name then its folder in muted 11px. The S/U hint lives only in the empty Staged list. The composer has no heading (branch is in the tab): summary field with the counter only while typing and the generate button inside, an Options button that opens a menu with Amend, Skip hooks and Signed (`CommitOptions.tsx`; ↑↓, Home and End move, Escape returns to the button) with every option that is on shown next to it as a chip that turns it off, and a primary button that names the action (`Commit`, `Stage all and commit` when nothing is staged, `Amend last commit`) with ⌘↵ inside. Disabled primary is grey, not faded accent: `.primary:disabled` in `App.css` applies everywhere. Group actions (Stage all / Unstage all) are the same neutral pill. The AI buttons in the summary field are muted icons, not colored. The keyboard focus ring wraps the whole file row, stage arrow included. The bottom status line appears only for conflicts, errors or bare repositories.
- **Commit checklist** (`CommitChecklist.tsx`, `CommitReviewDialog.tsx`, `utils/checklist.ts`, `src-tauri/src/commit_check.rs`): a collapsed row above the commit button. It looks only at what the commit will contain: the index, the whole commit when amending, or the working directory before "Stage all and commit" touches the index. Path rules are shared through `src/core/git/path-kinds.ts`. Environment files and private keys are "Review required" and open a dialog with Back focused; everything else is information. It shows paths and reasons, never values. The check runs again when Commit is pressed, and its snapshot goes to the backend, which refuses to commit anything else. A check that could not finish says "Check incomplete" and never "Nothing to point out".

## 8. Settings

Reference: `ThemeSettings.tsx`. Follows VS Code's settings layout so every preference lives in a predictable section rather than mixed catch-all tabs.

- **Layout**: left sidebar with **Search settings** on top (focused on open, ⌘/Ctrl+F refocuses it, Esc clears it before closing) and the sections below; the page on the right shows one section: heading 17px/600, one muted line, then a `.settings-group` (bordered `--radius-l` box on `--bg`) of rows.
- **Sections and what goes where** are declared once in `settingsSections` (`ThemeSettings.tsx`), grouped in the sidebar under muted 11px headings and ordered from the whole app, to the repository window (top to bottom), to Git:
  - *Whole app* › **Interface** (`general`): what the app shows when it opens, language, theme, zoom, extended logging and the error and performance log, external editor and terminal commands.
  - *Repository* › **Layout** (`layout`): bars and panels of the window (tabs and actions on one row, group worktree tabs, commit panel as a menu entry).
  - *Repository* › **Graph** (`graph`): compact graph and the graph aids (also in the graph header menu, §3).
  - *Repository* › **Editor and diff** (`editor`): syntax highlighting, line numbers, font, font size, tab width, word wrap.
  - *Git* › **Commit and push** (`git`): background fetch and prune, skip hooks, AI provider, model and reasoning, OpenRouter key, commit message and explanation prompts, explanation cache.
  - *Git* › **Pipelines** (`gitlab`): `PipelineSettings`, the accounts of GitHub (`gh`) and GitLab (`glab`) that pipelines and reviews use. A button that asks to connect opens the tab of the server it names (`connectHost` in `App.tsx`).
  - *Git* › **Git accounts** (`accounts`): `GitAccountSettings`.
  - *Git* › **HTTPS credentials** (`credentials`): `GitCredentialSettings` (saved credentials: show, edit, remove).
  Sections with their own manager (GitLab, accounts, credentials) also appear as one row in the search results with a button that opens the section.
  Rows inside a section go from the broadest effect to the most specific (graph: row height, then time separators, hover, label links, merged labels). A new section or row must fit this order rather than being appended at the end.
  A new preference goes in the section that answers "what does it change", never in a new catch-all.
- **Setting rows** (`.setting-row`): title 13px/500 and one muted 12px sentence on the left, the control right-aligned. Every row is declared once in the `rows` list in `ThemeSettings.tsx` (`id`, `section`, `title`, `description`, `keywords`, `control`, optional `modified` / `onReset`), so section pages and search results always show the same row. `wide` rows (theme) put the control under the text.
- **Controls by kind**: on/off → native checkbox (accent), the only boolean control in Settings; a few exclusive values → `.dialog-segments` (start page, language, tab width); numeric steps → stepper (zoom, font size); longer lists of values → `.settings-select` (background fetch interval, font, AI provider and reasoning) or `SearchSelect` when the list is long enough to need a filter (AI model); free text → `.settings-command-input` / `.settings-textarea` (external commands, prompts); visual choices → preview cards (themes); lists of things → their own manager (GitLab, accounts, credentials). No `<select>` for two or three options.
- **Modified rows** (value differs from its default) get the 2px accent marker on the left, like VS Code, and an undo icon to restore the default.
- **Search** (`src/pages/settings/utils/settings-search.ts`): every word must appear in the row's title, description, keywords or section name, ignoring case and accents; matches are highlighted with `--yellow-bg`/`--yellow`. Results are grouped by section with its icon; the sidebar shows a count per section and dims sections without results; clicking a section clears the search. Give every row a `keywords` key (e.g. `settings.zoom.keywords`, `settings.git.autoFetchKeywords`) whose text in both catalogs lists the words people might type that aren't in the title.
- Defaults keep the current look. A new opt-in behavior defaults to off unless the owner said otherwise; a new graph aid defaults to on.
- Persist in `localStorage` under a `forktail.*` key, always inside `try/catch`, and the UI must work when storage throws. App-wide panel options go in `forktail.panelPreferences` (`src/app/utils/panel-preferences.ts`); validate each field when reading. A preference that is also toggled outside Settings uses a shared store (like `src/core/preferences/graph-preferences.ts`, `useSyncExternalStore`) so both places stay in sync.
- If you change a default for existing users, rename the key rather than writing a migration.
- Changes apply immediately, no restart, no Save button.
- **Zoom** scales the whole interface like browser zoom (native webview zoom via `setZoom`, CSS `zoom` outside Tauri), in fixed steps from 50% to 200% (`src/core/utils/zoom.ts`), saved in `forktail.zoom`. ⌘/Ctrl + `+` / `-` / `0` work everywhere, text fields included, and the same actions are palette commands.

## 9. Interaction patterns

### Popups and dialogs
- Centered popups are native `<dialog>` opened with `showModal()`.
- **Open them through the shared hooks** (`src/core/components/dialog/use-modal-dialog.ts`): `useModalDialog(focus?)` for a dialog that is mounted when it opens (it focuses the given selector, `[data-autofocus]` by default, and gives the focus back on close), `useToggledDialog(open)` for one that stays in the page. Don't write the `showModal` effect again.
- **Clicking outside closes them** (`src/core/components/dialog/dialog-backdrop.ts`, global): it fires `cancel` like Escape, so each dialog's `onCancel` guard still applies (busy operations, unsaved conflict choices). A drag that starts inside never closes it.
- Esc closes, focus returns to the control that opened it.

### Dialog style (`.git-dialog`, `src/core/components/dialog/RepositoryDialogs.css`)
Reference: `BranchDialog.tsx` (Checkout / Create / Rename / Tag / Reset).
- **Shell**: 440px wide, `--radius-l`, `--shadow-pop`, `::backdrop` `var(--backdrop)`, 16px padding. Same density as the rest of the app, not a web form.
- **Header**: 26px glyph tile (`.dialog-glyph`, icon on `--raised`) + title 13px/600 + one muted 11px line of context (`On main`, `From feature/x`, `at commit a1b2c3d4`). Branch names in the header are neutral mono text (§3).
- **Sizes**: labels 11px muted, inputs 30px high at 13px, footer buttons 28px high at 12px. No 18px titles, no 11×20 buttons inside dialogs.
- **Pick from a list, not a `<select>`**: references, branches and tags go in a filterable list (`.ref-picker`): search field with fuzzy highlight, groups (Local / Remote / Tags) with small sentence-case headings, 28px rows with lane dot, mono name and a muted right-side detail (`current`, `create local`, `detached HEAD`). ↑↓ moves, Enter confirms, double-click confirms. A sensible row is preselected (e.g. not the current branch).
- **Related operations are segments**, not a select: `.dialog-segments` with `aria-pressed` buttons (Checkout | Create branch | Rename).
- **Modes are radios with a one-line explanation** (`.reset-modes`), the risky one marked `.is-danger`.
- **Reset from the graph**: the commit context menu has a *Reset current branch to this commit* submenu (Soft, Mixed, Hard…). Soft and Mixed keep every change and run at once, with a toast and Undo; Hard opens this dialog with Hard preselected and the number of files whose local changes will be discarded. The backend refuses a hard reset without `confirmed`.
- **Notes by severity** (`.dialog-note`): neutral info on `--raised`, `.is-warning` yellow (e.g. detached HEAD), `.is-danger` red (data loss). One short sentence, with the info icon.
- **Footer**: bar with top divider; optional keyboard hint on the left (`.dialog-hint`, `<kbd>`), Cancel then the primary action on the right. **The primary button names the action only** (`Checkout`, `Create branch`, `Merge`), never a generic "OK"/"Confirm" and never the target: the target lives in the header or the fields.
- **Danger**: when the chosen option loses data, the primary becomes red (`.dialog-danger`) with an explicit label (`Reset hard`) and a `.is-danger` note says what is lost and that it can't be undone.

### Merge and pull request page (`src/pages/merge-requests`)
- **One interface for GitLab and GitHub.** Both backends answer with the types of `src-tauri/src/hosting.rs`. What only one of them has is an optional field (`merge` with the ways to merge, `replyable`, `changes_requested_by`): components ask for the field, and for the provider only where the rule itself differs (taking an approval back, the branch of a fork). "Merge request" below means both.
- **Words follow the server** (`src/core/hosting/wording.tsx`). Components use the `mergeRequests.*` and `gitlab.error.*` keys. Inside `<HostScope wording="github">` they become `pullRequests.*` and `github.error.*` when that key exists, and on a page over both servers `reviewRequests.*`. A single label outside a scope (toast, native menu, palette) uses `wordingKey`. A new text that names the server, "merge request", "MR" or `!{iid}` needs its GitHub version, and `wording.test.mjs` fails without it.
- **What the server does not say is named.** A pull request from a fork carries the label "From a fork", and its branch is never deleted. Checks that cannot be read say so on the page and in the merge dialog; they are never shown as "not checked".
- **The merge dialog keeps its buttons in view**: in a small window the content scrolls under a sticky footer, and an error scrolls into view.
- **A repository belongs to one project**, found in one place (`hostTargetOf` in `src/core/hosting/remotes.ts`): of the remotes with a connected account, the one chosen on the Pipelines page, then the saved one, `origin`, or the only one.
- A page, not a dialog (`MergeRequestPage.tsx`), with two levels: the inbox (Waiting for me | Mine | All) and one merge request (Overview | Changes). Back returns focus to the row it came from. The header button (`inbox`) shows the number waiting, is hidden without a connected account and is a toggle: pressed again it goes back to where the page was opened from. The page stays mounted after the first visit, so the open merge request, the file and unsent text are still there; while it is hidden nothing is polled.
- **Reviewing file by file**: J is the next file, K the previous one, V marks the file as viewed (`use-review-keys.ts`; not in text fields, dialogs or with a modifier). The same three actions are buttons above the diff, next to "x of y viewed". The marks are local (`forktail.viewedFiles`) and belong to one version of the merge request: new commits clear them.
- **Comments sit under their line** in both layouts. Every line has a `+` button, shown on hover or focus; the table is a single Tab stop and ↑↓ moves between lines. ⌘↵ sends. Unsent text is kept while the app is open, so Esc never loses it.
- **Merging always goes through `MergeRequestMergeDialog`**: Cancel is focused, and the dialog names project, branches, commit count, open risks and what the target branch deploys. There is no one-click, batch or automatic merge. Deleting the source branch is off by default. A GitHub repository that allows several ways to merge shows them as radios, starting from the one it prefers; the branch of a fork is never deleted. When the merge went through but the branch stayed, the toast says both.
- **Approve and merge act on the reviewed commit**: its SHA is sent along, so the server refuses when someone pushed in the meantime. The page then shows a notice and holds both actions until the new version was opened.
- When a merge is not possible, the reason is readable in the footer, not only in a tooltip.
- A write that the server did not confirm is never repeated automatically; the message says it may have arrived.
- **Creating a merge request** has one dialog, `MergeRequestComposer`, for every entry point: branch menu, push toast, inbox, Environments and palette. It opens on top of the dialog it came from, so Escape returns there. Project and branches sit at the top, Overview | Commits | Files changed in the header, status and actions in the footer. It never checks out or pushes; "Push branch…" leads to the existing push form.
- **After a push** the toast first waits (`showToast({ waiting })`), then `settleToast` replaces it with the next step: Create MR, View MR, Choose MR or Open in GitLab when the lookup failed (PR and Open on GitHub for a GitHub remote). The lookup belongs to the project, remote and branch that were pushed, whatever tab is open by then. No suggestion for the default branch, for environment branches or when nothing was pushed. `forktail.pushSuggestions` turns it off, and then nothing is looked up.
- **The comparison comes from the server, not from the local clone** (`gitlab/new_merge_request.rs`, `github/new_pull_request.rs`). Commits are those the source has and the target lacks; files are compared from their common ancestor. Equal content is "Up to date" even when the commits differ. Anything the server leaves out is "Partial diff" or "Comparison unavailable", never 0.
- **Create is tied to the two commits that were shown.** The backend reads both branches and the open requests of the pair again right before sending. A moved branch shows the changes again and keeps the written text. An answer that stays unclear is looked up and never sent twice; "Check status" is the only way on.
- Reasons that block are rows above the form with the button that solves them. Warnings never block and name paths only, never file contents. A production target asks once more through `ComposerConfirm`, with Cancel focused.

### Command palette (⌘P / Ctrl+P)
- Every user-facing action should also be a palette command, registered in `RepositoryWorkspace.tsx` (or in `App.tsx` when it concerns the whole app, like the Workspace commands in `src/app/utils/workspace-commands.ts`) with `id`, `label`, `group`, `icon`, optional `shortcut`, `disabled`, `danger`.
- Fuzzy matching with highlighted letters (`src/core/utils/fuzzy.ts`); results ordered by usage count (`forktail.commandUsage`), then base order. With an empty query the most used commands come first, then navigation (Go to) and branch commands; file actions such as Create file are never the preselected first row.
- `@` searches branches, `#` searches commits.
- **The palette is the only search box.** There is no second magnifier elsewhere. `#` also searches the whole history through git (`repository_search_commits`), not only the loaded commits. ⌘↵ or "Filter graph…" hands the query to the graph filter, a closable strip above the graph that dims non-matching rows and steps through hits (↵ / ⇧↵). ⌘F opens the palette on commits, or goes back to the strip while it is open.
- Graph refresh and options sit at the right of the line above the column headings, not in a toolbar row of their own. The current repo / branch context is shown next to the input.
- Groups with icons, shortcut shown on the right, list height grows with results up to the window.

Branch labels in the graph switch branches on double-click; Enter/Space provide the keyboard equivalent. Single-click selection and merge dragging keep their existing behavior. Checkout uses the shared backend protections and is disabled during Git operations; the current branch is a no-op.

### Context menus
- **Copied commands** show the command in the menu item. When a name needs quotes, a submenu asks for the shell; never guess it from the operating system. When no safe command exists, a disabled item says why. "Copied" appears only after the clipboard accepted it.
- Graph rows and graph header: native Tauri `Menu` (`showMenu` in `HistoryGraph.tsx`). File lists: the in-app `role="menu"` popover pattern (`file-stash-menu`) with keyboard support (Shift+F10, arrows, Esc).
- **Merge choices:** branch context menus and drops offer "Fast-forward Y to X" (pointer only, `--ff-only`) when HEAD is an ancestor of X, plus "Merge X into Y" (always a merge commit, `--no-ff`); these run at once. The palette and toolbar Merge dialog keep fast-forward-when-possible.
- Branches (graph labels and repository-panel rows) can be dragged onto the current branch, in the graph or the panel, to merge them: `src/pages/history/utils/branch-drag.ts`, pointer events with a 6 px threshold and drop targets marked `data-merge-target` (WebView HTML5 drag-and-drop is unreliable).
- **Branch folders:** Local branches and Remotes are grouped into collapsible folders by their `/` segments (`feat` › `settings-layout`, `origin` › `HEAD`, `main`); rows show only the last segment, with the full name in the tooltip. Each folder has its own eye toggle (shown on hover/focus, always shown when off) that hides or shows every branch inside it in the graph; a fully hidden folder is dimmed. The flat/folder switch is "Group into folders" in the right-click menu of the section headers and folder rows (native `Menu`), on by default and persisted per repository (`refTree` in `forktail.layout:<path>`); folder open state is persisted like other sections (`refs:<kind>:<path>`). Grouping is `buildRefTree` in `src/app/utils/ref-tree.ts`.
- **Commit explanation:** the commit context menu has *Explain commit with AI* — *Explain N commits with AI* when several are selected with ⌘/Ctrl or Shift, the same selection cherry-pick and squash use. The same action is in the palette and as a sparkles button in the commit details header. The reply opens in a 620 px `.git-dialog` (loading, error with Retry, Markdown with Copy / Regenerate / Close). Read-only: it never touches the working tree, so it is never disabled during Git operations and needs no confirmation.
- Stashes: right-click a stash row in the graph for Apply (keeps the stash), Pop and Delete; the toolbar Pop has a chevron with Apply/Pop of the latest stash.
- **Old stashes** (`src/core/git/stale-stashes.ts`): "N old" beside the section title, and a notice inside it with Review, which filters the list, and "Remind me in 7 days". One stash can be silenced from its menu. Choices are stored per repository and stash commit in `forktail.stashReminders`. A stash without a readable date is never counted. No system notifications, and nothing is applied or deleted by itself.
- **Toolbar dropdowns** (Pull mode, Stash Apply/Pop) are the in-app `.pull-menu` popover: 6px padding on `--raised`, `--shadow-pop`, one muted line of context on top, rows with label and a muted detail on the right, arrow keys/Home/End, Esc returns focus to the chevron. Don't use a native `Menu` there; native menus are for right-click on the graph.
- **Unimplemented or unavailable items are shown disabled, never hidden**, with a tooltip/title explaining why (e.g. "Open on GitHub" without a GitHub remote, "Restore file" on a deleted file). Existing "WIP" buttons stay as they are until the action exists; Fetch in the repository menu now runs.
- **File panel tabs** (Diff, Code, Preview, History, Blame) all live in the same `DiffPanel`, in the center where the graph is: switching tab keeps the tab bar and the file header and only swaps the body, never opening a separate or full-screen view. Full screen is only the maximize button. Blame of a local file reads HEAD and says local changes are not included. **History** has one header only (the file panel's): the revision list on the left (count and anchor SHA on top, one-line subject, then short SHA · author · relative date) and the chosen revision on the right without its own file header, maximize or close; "Show commit in graph" is an icon at the end of its toolbar.

### Merge conflict tool
Reference: `ConflictResolution.tsx`, rendered by `DiffPanel` in place of the diff. Selecting a conflicted text file (also one already selected) opens it in the center, where the graph is, like any diff, never as a modal or full screen. Closing or saving deselects the file and the graph comes back; binary and image conflicts keep the diff notice. Picking between the two sides should be obvious and the tool should match the visual language of the rest of the app.
- **Layout**: header (glyph, title, path; conflict navigator in the middle; search, undo, redo, maximize and close on the right). Maximize is the diff panel's full-window toggle, so both sides get room for long lines, A | B panes, the output, and a footer (shortcut hints left, state and Reload / Close / Save and mark resolved right). Esc closes. Leaving with unsaved choices asks with the shared `ConfirmDialog` (Cancel / red "Discard and close"), never with inline text replacing the editor.
- **A and B panes**: A is current (`ours`), B incoming (`theirs`). Each pane header has the A/B tag, the title and the branch Git wrote after the markers (muted mono name, no lane color: A/B already carry the side colors), a tri-state checkbox for all blocks of that side and a ghost "Use whole file". Both sides are one CSS grid in one scroll container, so rows align and scroll together. Rows are 22 px, numbers sit in a `--chrome` gutter like the diff panel, and text is syntax-highlighted with the diff panel's token colors.
- **Conflict bar**: one bar across both panes per conflict. The A half has "Take block A" (toggle, label and line count) and "Conflict N" with its state (Unresolved in yellow, Resolved in green). The B half has "Take block B", the order toggle "A then B" / "B then A" (shown only when both sides are picked), and "Neither" (an explicit empty result).
- **Pick toggles, not form checkboxes**: a real `<input type="checkbox">` (keyboard and screen readers) laid transparent over an 18 px mark in the side color: a faint "+" when not taken, filled with a check when taken, a dash when partly taken. On lines the empty mark has no border, so the gutter reads as code, not as a form; block and pane toggles keep a thin side-colored border.
- **Lines**: each changed line has its toggle in the left gutter and the whole row toggles it. Unpicked lines get a light side tint; picked lines get a stronger tint and a 3 px side marker. Once a block is resolved, unpicked lines fade. Paired lines that are edits of each other mark the changed words. The shorter side of a block shows the hatched gap of the split diff.
- **Unticking every line of a block makes it unresolved again** (markers come back in the output). Only "Neither" resolves a block to nothing.
- **Side colors carry the origin**: A is `--blue`, B is `--purple`, unresolved is `--yellow`, always paired with the A/B letter.
- **Output**: an editable textarea with transparent text over a mirror that draws syntax colors, the origin tint per line and a fixed line-number gutter, plus a legend next to "Output". Typing switches to manual mode: tints and checkboxes turn off and "Discard manual edits and return to line picks" brings back the line choices.
- **Navigation**: ↑/↓ (outside text fields) and the header arrows move between conflicts, and the output scrolls to the same block. A ruler right of the panes marks every conflict (yellow open, green resolved), and you can click a mark to jump there. ⌘F searches both panes (Enter / ⇧Enter step through matches), ⌘Z / ⇧⌘Z undo and redo line choices, and ⌘S saves.
- Save stays disabled while any marker remains.

### Undo and redo
Reference: `UndoControls.tsx` (toolbar, palette, ⌘Z / ⇧⌘Z) and `src-tauri/src/undo.rs` (journal).
- **Undo** and **Redo** sit in the toolbar before Pull/Push as icon-only buttons (the tooltip names the action). ⌘/Ctrl+Z undoes, ⇧⌘/Ctrl+Shift+Z (and Ctrl+Y) redoes, outside text fields and dialogs; the conflict editor keeps ⌘Z for its own line choices. Both are palette commands too.
- The tooltip names the operation and lists what will change (`main: a1b2c3d4 → 9f8e7d6c`, "Delete branch feature"); unavailable steps stay visible and disabled with the reason.
- Supported, only when started from Forktail in this app session: commit, amend, checkout, branch create/rename/delete (local part), tag, reset, merge and fast-forward, rebase, cherry-pick, revert, pull, stash creation and stash deletion. Operations stopped on conflicts are recorded when Continue completes them. Apply/Pop stash, discard, restore, hunk staging, fetch and push are not undoable.
- The backend records HEAD, local branches, tags and stashes before and after each operation. A step runs only if every ref it touches is still where the operation left it; otherwise it is disabled ("Repository has changed…"). It never discards local changes: the checked-out branch goes back with `reset --soft` (commit, amend), `--mixed`, or `--keep` (merge, pull, rebase, hard reset), which refuses to overwrite local edits.
- **Hard reset keeps what it discards**: before resetting, the staged and unstaged changes to tracked files are saved with `git stash create` (no stash entry is added). Undo moves the branch back and reapplies them with `stash apply --index`, and is disabled while there are new tracked changes; Redo saves the current changes again and resets hard. A hard reset to HEAD, which only discards changes, is recorded too. Untracked files are never touched.
- **Pushed commits are never undone silently**: when a step removes commits that a remote-tracking ref already contains, a `ConfirmDialog` names the remotes and says the remote stays unchanged. Forktail never force-pushes for an undo.
- Result is a toast ("Undone: Commit \"…\"") with the opposite action; failures are error toasts with the Git text.

### Destructive actions
- Red (`danger: true` in the palette, `--danger`/`--red` buttons), and always behind a confirmation dialog that says what will be lost and that it can't be undone (e.g. Discard all changes, hard reset, drop stash, restore file over local changes).
- Disable them during conflicts, merges/rebases, running operations, or when there is nothing to act on.
- The backend must refuse the destructive path without the explicit confirmation flag.
- **Force push only after confirmation**: a push the remote rejects as non-fast-forward opens a `.git-dialog` (red `Force push`, Cancel focused) that counts the remote commits that would be lost. The force push uses `--force-with-lease` with the remote-tracking commit shown in the dialog, so newer remote work is never overwritten; without a fetched remote-tracking branch the rejection stays an error toast.

### Working directory file editor
- Create, edit and delete are available in the file list context menu and command palette; the file toolbar also has a Create file button. A compact `.git-dialog` asks for a repository-relative path. Creating uses an existing parent directory and never overwrites an existing file.
- Text editing opens in the center in place of the graph, using the diff header, `--mono` and a plain editable textarea. The header identifies the working directory version and unsaved changes; the footer offers Cancel and Save/Create file. Cmd/Ctrl+S saves and Escape closes. Unsaved edits use the shared `ConfirmDialog` before closing.
- Opening the editor reserves app mutations and repository/window closure until it is saved or closed. Switching repository tabs preserves the draft. Saving closes the editor and refreshes file status and diff; it never stages changes. External edits prevent saving over a stale version, retaining the draft for copying.
- Delete uses the red primary action in a confirmation dialog, explicitly explaining that deletion is permanent and Git cannot recover untracked files or uncommitted changes. The backend requires `confirmed`; the index is unchanged.
- The editor supports UTF-8 text up to 4 MiB and 10,000 newline characters, preserves uniform CRLF endings and existing file permissions, and rejects symlinks, special files, Git metadata and nested repositories. File mutations are unavailable during Git operations and conflicts.

### Links to GitLab and GitHub

- Open web pages only with `openLink()` (`src/core/links/open-link.ts`). It checks that the address is on the connected instance and belongs to the project, and never adds credentials. If it can't open, `LinkProblem` explains the reason with one main action. It is a dialog, not a toast, because links are often inside modal dialogs. A link that can't work is never silently disabled.

### Keyboard shortcuts window

- `src/app/utils/shortcuts.ts` lists every shortcut once, for the platform in use. Add new ones there. The group of the panel that had focus comes first. Search covers names, groups and keys ("cmd+p", "⌘P"). The first Escape clears the search, the second closes.

### Text selection
- Text people read is selectable; controls are not. `body { user-select: none }` keeps buttons, tabs, menus, list options and graph rows from highlighting on Cmd/Ctrl+A or a stray drag. Selection is re-enabled (`App.css`) for inputs, the commit details panel, diff and file preview content (line numbers and +/− stay unselectable), the terminal, and every message: alerts, statuses, toasts, errors, notes, hints and dialog text. New messages get it by using `role="alert"`/`role="status"` or those classes so readable text stays selectable.

### Feedback
- **No full-width message banners** (grey text across the window with a Close button) — they are hard to notice and out of style. Pick by what the message is:
  - **Result of an operation** (done, failed): `showToast()` in `src/core/components/feedback/Toasts.tsx`. Success is one line; a failure has a `title` (`Push failed`, `Merge failed`) and the Git text as detail, red border, and stays until closed. Never hand-roll a toast element: Push, Pull, Stash, Diff, account and commit operations all use `showToast()`. Toasts render in `ToastSlot`, so they **stack bottom-left**; max 3 visible; 3 s by default, 8 s with an action (e.g. "Undo commit", "Show conflicted files").
  - **A precondition the user can fix** (e.g. local changes blocking a merge): a `.git-dialog` with an `.is-warning` note saying why, a secondary way to look (`Show changes`) and the fix as primary action (`Stash and merge`).
  - **A state that lasts** (merge, rebase, cherry-pick or revert in progress): the `.operation-bar` under the toolbar: glyph tile, title, one muted line, actions on the right with the safe next step as primary. Accent marker, yellow when there are conflicts. When the primary is disabled, the muted line says why (never only a `title`). "Show changes" is hidden while the Changes panel is already visible. "Abort merge" asks for confirmation with `ConfirmDialog`.
  - **A panel that can't load its own content**: an inline `.error` inside that panel, with Retry when it can be retried.
- **A form that can't be sent yet says why**: the submit button is `aria-disabled` with the reason in its `title`, and the submit handler checks again. `disabled` is only for work in progress, because WebKit shows no tooltip on a disabled button.
- **Expandable details** use `DisclosureSummary` (`WorkspaceControls.tsx`): the chevron that turns, never the browser's own triangle.
- Loading states use `Skeleton` rows, not spinners over the graph.
- Commit message: length bar turns yellow past 50 chars, red past 72.

## 10. Copy and i18n

- Every visible string goes through `t()` from `src/core/i18n/i18n.tsx`. **Keys are semantic English identifiers** grouped by area (`changes.stageAll`, `merge.notStarted`, `settings.git.autoFetch`), never the displayed text. Add the key to **both** catalogs, `en.json` and `vi.json` in `src/core/i18n/locales/`, in the same change; the saved choice comes first, then the system language, then English (`resolveLanguage`). The languages are listed once, in `languages` in `i18n.tsx`; Settings and the date formats read that list. Native dialog titles built in Rust (`src-tauri/src/lib.rs`) have their own small `match`.
- Shared words live under `common.*` (`common.repository`, `common.graph`); reuse them instead of adding a near-duplicate key.
- **Plurals**: a key with `{count}` holds the general (`other`) form; `<key>_one` (and the other CLDR categories) override it where the language needs it (`pluralForm` in `i18n.tsx`, checked by `plurals.test.mjs`). Vietnamese has one form only, so `vi.json` has no `_one` keys. Don't build plurals by hand in components.
- **Backend messages are coded**: Rust returns `app_error!("<key>", …)` (`src-tauri/src/app_error.rs`), a key plus parameters, and the frontend shows it with `message()` / `localizeMessage`. Nested errors travel as the `error` / `detail` parameter and are translated too; Git output, paths and other parameters stay as they are. Every key used by the backend must exist in every catalog (`backend-messages.test.mjs`). Never match on translated text to recognize an error.
- Tone: short, plain, sentence case, no exclamation marks, no marketing. Buttons say the action ("Discard all changes", "Restore file from this commit"), mirroring VS Code wording where an equivalent exists.
- Paths, Git output and repository content are never translated.
- Dates in the graph are relative ("2 hours ago"), then absolute with the year only when it differs.

## 11. Accessibility

- Keyboard reachable everything; visible focus; `aria-label` on icon buttons; menus use `role="menu"`/`menuitem`; dialogs use `aria-labelledby`.
- Don't rely on color alone: pair it with an icon, label, count or tooltip (ahead/behind numbers, "Coauthor" label, danger text).
- Keep text contrast ≥ 4.5:1 in every theme.
- **Click targets are at least 24 × 24 px**, also when the glyph or the text is smaller.

## 12. Before you hand off

- `npx tsc --noEmit`, `npm test`, and for Rust changes `cargo test` in `src-tauri`.
- For visual changes, attach a screenshot (the `tests/graph-preview.html` harness renders the graph with sample data).
- Update or add tests when you change graph layout, colors, row sizes or parsing.
- Don't commit unless asked. Commits never include `Co-Authored-By` or Claude/session attribution lines.
- If you add a pattern not covered here, add it to this file in the same change.

## 13. Test mode

- `npm run sandbox` (`scripts/sandbox.mjs`) builds throwaway repositories in a temporary folder, with a local bare `origin` and a teammate clone, prints what to try in each tab, then starts `tauri dev` on them and deletes the folder when the app exits. `npm run sandbox -- --no-app` only builds them.
- Each sample repository has its own file in `scripts/sandbox/`: `recipe-book.mjs` (main tab and conflict tab), `many-branches.mjs`, `fork.mjs`, `private-remote.mjs` and `acme-projects.mjs`. Shared Git helpers are in `workspace.mjs`.
- Sample commits follow Conventional Commits with the feature as scope, such as `feat(cart): add the shopping cart`. `commit()` in `workspace.mjs` rejects any other format. Branches are named `feature/<scope>`, `fix/<scope>` or `release/<env>-x.y.z`; a branch made to show one case is named after it, such as `feature/conflicts-with-main`.
- The **acme** group fills the Workspace with six projects: `storefront` needs nothing, `orders-api` is two commits behind, `payments-api` has uncommitted changes, `inventory` has diverged, `notifications` has a stopped merge with a conflict and `reports` is missing from the disk. Pull must move `orders-api` only.
- Before every fetch or pull, `remote.origin.uploadpack` runs a hook that pushes a new teammate commit on `main` and on the checked-out branch, so a pull always brings something.
- A second tab, `recipe-book-conflict`, is a linked worktree stopped in a conflicted merge, to try the conflict editor: `README.md` (one line), `src/recipes.js` (one block of different lengths), `src/cart.js` (four conflicts: adjacent constants, a function deleted on one side, rewritten bodies with word-level edits, different functions added at the end) and `src/i18n.js` (modified here, deleted there). The main tab has local changes, which block merges.
- Layout edge cases: the main tab has a staged rename (`src/details.js → src/recipe-page.js`). `many-branches-and-files` has six unmerged branches with long names (a wide graph that must still fit the panel), 200 untracked files against 3 staged ones with a rename (the list split by file count), and its long name tests tab growth. `empty-project` has no commits.
- Force push: `feature/force-push-accepted` was pushed and rewritten locally, so Push opens the force push confirmation (two remote commits lost) and confirming it succeeds. `feature/force-push-refused` is rewritten too, but the teammate pushed on it after the last fetch: the confirmation opens and the lease then refuses the force push.
- Multiple remotes: `fork-with-remotes` is a clone of your fork (`origin`) with `upstream` (the original project) and two colleagues' forks. `main` is three commits behind `upstream/main`, `upstream` has `release/pro-1.0.1` and tag `v1.0.1`, `origin` has `feature/photos` (remote only) and `feature/vegan-menu` (one local commit to push), `feature/review-allergens` tracks `sara/feature/allergens`, `sara/main` has a commit of its own (checking it out creates `sara-main`, since `main` tracks `origin`), and `luca` is not fetched yet.
- Checking out a remote branch reuses the local branch of the same name only when it tracks that remote branch or nothing; otherwise it creates `<remote>-<branch>`.
- The app side is `src/app/sandbox.ts`, loaded only when `VITE_FORKTAIL_SANDBOX` is set: settings stay in memory and only the fake repositories open. Keep test-mode logic there, not in components.

## 14. Repository tools and activity

- Terminal and Activity Log share the bottom tools panel, with the existing horizontal resize handle and height saved per repository. Opening the Activity Log does not start a shell. Hiding either view preserves terminal sessions. Nothing opens automatically on startup.
- Terminal colors and ANSI palette follow the selected theme, and the terminal font follows `--mono`. New/select/terminate/terminate-all/expand actions are available in the command palette. New unavailable actions include `disabledReason`, so they remain visible with an explanation.
- Explicit terminal termination, closing a repository with live terminals, and closing its window require a confirmation describing interruption and lost output. The native termination command requires `confirmed`. Automatic cleanup after a confirmed close, failed initialization, or forced application shutdown still releases the processes.
- The close-request listener cancels closure while confirmation is pending; after confirmation, close with `Window.destroy()`. Tauri’s listener also uses `destroy()` for an allowed ordinary close, so the main window capability must include `core:window:allow-destroy`.
- Activity Log keeps the latest 500 app-started Git operations in memory for the current app session, separated by repository. It shows status, timing, hook outcomes from Git Trace2, and bounded stderr diagnostics. It does not record terminal keystrokes, stdin, Git configuration values, diffs, or argument lists. Temporary traces live in private temporary directories and are removed after the operation.
- Hook data is refreshed only while the Activity Log is visible. Lack of Trace2 data is reported as unavailable, never as proof that no hook ran. The activity viewer does not change hooks or repository configuration.

Unavailable palette commands stay visible. Use `disabledReason` for a specific explanation; the palette supplies a localized repository-state explanation for older commands without one.
