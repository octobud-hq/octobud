# Changelog

All notable changes to Octobud will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.4.0]

### Added

- **Group by repository**: the new toolbar button next to the reading-pane toggle splits the list into one section per repository, so a view spanning many repositories (e.g. all your open PRs) can be scanned repo by repo.
  - Pinned repositories come first, then the most recently active, with ordering preserved until a view change or page reload. 
  - Pin or unpin a repository from its section header (or press `p`), and a section you unpin drops back to its place by activity. Like split view, grouping is a display preference that applies to every view, and a repository you collapse stays collapsed everywhere. 
  - New keyboard controls: `Shift+L` turns grouping on and off, `j`/`k` move through section headers and each section's **Show more** as well as notifications, `←`/`→` collapse and expand (`←` on a notification collapses its section), `[`/`]` jump between sections, `Enter` toggles the focused header (on **Show more**, it loads more and moves on to the first new notification), `+` shows more of the focused section, and `p` pins or unpins it. 
  - Each section starts with its 5 newest notifications; **Show more** loads 10 more at a time, and collapsing a section takes it back to 5.
  - Grouped sections always use compact rows. 
- **Compact notification rows** (`Settings → Preferences`): show each notification on a single line in the regular list, so many more fit on screen.

### Changed

- **The repository selector lists repositories by most recent activity** instead of by unread count, below your pinned repositories: the same order the list uses when grouped by repository. Unread counts still show on each row, and typing still filters by name.
- **Pagination moved into the list header**: the previous/next page buttons now sit beside the "1-30 of N" count above the notification list.

### Fixed

- When two list refreshes overlapped (for example a background sync and an action, or toggling grouping during a sync), or a refresh was still running when you switched views, a slower, older response could replace the newer list, briefly showing stale notifications. Only the newest list is applied now.
- Acting on a notification other than the open one (for example archiving it from its hover actions) no longer scrolls the list back to the open notification. Starring, tagging or marking the open notification read from the reading pane no longer scrolls the list either.
- Undoing an archive, or any other action that removed a notification from the list, no longer leaves two notifications highlighted with keyboard shortcuts acting on the wrong one. Keyboard focus now belongs to a notification rather than to a position in the list, so it stays put when rows are added or removed above it.
- Moving to another notification while the list refreshes after an action no longer pulls focus back to the previous one.
- Notification lists load faster on large databases, especially with many tag assignments.
- Opening a notification's tag menu while its snooze menu was open left both open (with the snooze menu's number keys still active while typing in the tag search). Opening either menu now closes the other.

### Security

- **Octobud now only accepts connections from your own machine.** It previously listened on every network interface, so other devices on the same network could reach it and, since Octobud has no login, read and change your notifications. It now listens on `127.0.0.1` and `::1` only. You can start it with `--host 0.0.0.0` to allow access from other devices again.
- **Requests for unknown hostnames are rejected**, which stops websites from reaching Octobud through DNS rebinding. `localhost`, IP addresses, `*.localhost` names (such as `octobud.localhost`) and names mapped in your hosts file still work, and you can add others with the new `--allowed-hosts` flag.
- **Requests that change data are rejected when they come from another website**, so a page you visit can no longer archive, mute or otherwise change notifications by quietly posting to Octobud in the background.

## [0.3.4]

### Added

- **Notification hover actions setting**: Option to hide quick-action controls when hovering over notification rows, preventing accidental actions
- **Repository selector**: A new repo selector now sits above the notification list. Open it (or press `f`) to see every repository with notifications in the current view, with unread and total counts, and check one or more to scope the list. `Shift+F` clears the selection. Pin repositories to keep them at the top of the selector across all views. Bulk "select all" actions respect the selection, and it is carried in the URL (`?repos=`), so it survives reloads and can be shared.
  - The repo selector is applied on top of the currently selected view. A selection can be saved as the view's default repositories (see below); otherwise it lasts for the session and travels in the URL.
  - The repos included in the selector are limited to those that appear in notifications returned for the current view. That is, if you are on a view that only has notifications for a single repo, that is is the only repo that will show in the selector for that view.
  - Example use case: open a view you have for PR reviews, select one repo you want to focus on, and you will see only notifications for that repo.
- **Per-view default repositories**: Views can remember a repository selection. Set one from the repository selector ("Set as default for this view"), or save the current selection along with the query via the search bar's Save menu. Opening the view applies the default; `?repos=` links still override it, and "Reset to default" brings it back. The selector shows how many unread notifications sit in repositories hidden by the current selection, and the "All repositories" row shows the view's total unread, so a narrowed view never hides that there is more out there. Sidebar badges keep counting the whole view.
- API: `GET /api/notifications/repositories?query=` returns per-repository totals for a query; list, poll, and bulk endpoints accept repository IDs (`repos=` / `repositoryIds`) to scope results. `PUT /api/views/{key}/repository-defaults` stores a default selection for a custom view id, a system view slug, or `tag-<tag id>`; views and tags include `repositoryIds`; view create/update accept `repositoryIds`.

### Changed

- **Re-sync notification data** (`Settings → Data`): the "Sync additional history" section is now just a plain re-sync. It fetches notifications going back the selected number of days, looking back from today, which fixes a common case of a first sync that runs before the user's token had the right permissions or SSO authorization. Read, archived, starred, snoozed, and muted state is preserved, and notifications that have not changed since they were last synced are skipped rather than re-fetched. The advanced options can end the window at an earlier date to pull in older history only.
- Notifications that skipped the inbox now show a compact inbox-with-slash icon badge in the list instead of the "Skipped Inbox" text pill, so the title gets the space back. Hover the badge for the label.
- **Faster view switching**: Switching views no longer waits for the sidebar's per-view and per-tag unread counts before loading the notification list. The counts are refreshed in the background after the list appears, so on large databases a view switch drops from several hundred milliseconds to the cost of the list request alone.

### Fixed

- Security advisory notifications (`RepositoryAdvisory`, `AdvisoryCredit`) now get a shield icon, a proper type label, an "Open security advisories" link that resolves to the advisory (or the repository's advisories page when GitHub provides no thread URL), and an explanatory reading pane instead of a generic empty thread.
- Notification titles containing long unbroken strings (UUIDs, URLs) now wrap instead of pushing the row wider than the list, and titles are clamped to three lines with the full title available on hover. The reading pane title wraps the same way.
- Sidebar view and tag badges now refresh when a new notification skips the inbox (for example a rule routed it straight into a view), or when activity lands on a muted or archived thread. The service worker previously only watched the inbox, so those arrivals never triggered a refresh until the next inbox notification or a user action. Tag badges were also missing from the refresh that did run.
- Dismissing a notification above the keyboard-focused row (for example via its hover actions) now keeps keyboard focus on the same notification. Previously the focus index stayed put while the rows shifted up, leaving two rows highlighted with keyboard focus on the wrong one.

## [0.3.3]

### Added

- **Debugging section** (`Settings → Debugging`): in-app diagnostic tools for troubleshooting and bug reporting
  - Log viewer with level/search filters and auto-refresh
  - App info panel showing version, platform, paths, and uptime
  - GitHub connection status with token health and per-bucket rate-limit usage
  - "Copy diagnostics" — paste-safe bundle (version, paths, token health) for public bug reports
  - "Download logs (zip)" — full log files for private channel sharing

### Fixed

- Notification list scroll position is preserved when dismissing a notification instead of jumping back to the top
- General tweaks and improvements to notification list navigation and scroll behavior
- Fix a reactivity issue that was causing re-calls to several endpoints every time a notification was opened

## [0.3.2]

### Added

- **New query filters**: `label:`, `assignee:`, `reviewer:`, `team_reviewer:`, `draft:`, `merged:`, `state_reason:` for filtering notifications by PR/issue metadata
- **Assignee and reviewer display**: Detail view shows avatar stacks for assignees and reviewers with hover popovers listing logins and review statuses
- **Reviewer status tracking**: PR reviewer statuses (approved, changes requested, commented, dismissed, pending) are fetched from the GitHub Reviews API and displayed as colored status dots on reviewer avatars
- **GitHub label chips**: Labels from PRs/issues are displayed as colored chips in the detail view metadata row, matching their GitHub colors
- **Enrichment pipeline**: Background enrichment system with versioned processing for re-enriching existing notifications when new data sources are added
- **Query input auto-space**: Focusing the query input appends a trailing space so you can immediately start typing a new filter token and see the base suggestion list
- **Token expiry checks/warnings**: Show warning banner when a token is expring in the next 7 days, and an error banner if it is invalid or expired.

### Changed

- **BREAKING**: `Space` now scrolls the detail view (with `Shift+Space` to scroll up) when the detail is open, instead of closing it. Open the detail with `Enter` or `Space` (while closed); close it with `Escape`. Previously `Space` toggled the detail open/closed.
- Timeline "Changes requested" review badge now uses a diff icon instead of a warning emoji
- GitHub label chip text contrast improved in both light and dark mode using `color-mix`

### Fixed

- `merged:` and `state_reason:` query fields were handled in the SQL builder but rejected by the validator, so they never worked

## [0.3.0]

### Added

Major timeline updates: 

- **PR review comments**: Inline review comments are fetched and displayed alongside their corresponding review event in the timeline
- **Discussion comment replies**: Discussion timelines now show threaded replies beneath each comment
- **Cross-reference sources**: Cross-referenced events now display the linked issue or PR with title, number, and state
- **Event grouping**: Consecutive events of the same type (labels, assignments, review requests) are grouped into a single compact row
- **Live timeline refresh**: When viewing a notification's timeline, new activity from polling is automatically appended without requiring a page refresh
- **"New activity" indicator**: A divider line and floating button appear when unseen timeline items arrive, with smooth scroll-to and auto-dismiss on scroll
- **Timeline last-seen tracking**: Tracks the last-seen timeline timestamp per notification so the "New activity" indicator persists across sessions
- **Auto-mark-read on new activity**: Notifications marked unread by incoming activity are automatically marked read when the user views the new items
- **Auto-scroll to new timeline activity**: Optional setting to automatically scroll to unseen timeline activity when opening the detail view (disabled by default)

Rule improvements:

- **Duplicate rule**: Duplicate an existing rule from the expanded rule card to quickly create variations with pre-filled settings
- **Re-apply rule to existing notifications**: The "Apply to existing notifications" toggle is now available when editing rules, not just when creating them

### Changed

- Rule, tag, and view dialogs no longer close when clicking outside, preventing accidental loss of in-progress edits
- Fixed and improved backend timeline fetching
- Discussion timelines now report `hasMore` when there are more than 100 comments
- Service worker `NEW_NOTIFICATIONS` messages now include `githubIds` so the frontend can target refreshes to the currently-open notification
- Timeline deduplication uses composite keys (`type-timestamp` fallback) to handle events with null IDs (e.g., commits, merges)
- Multiselect is redesigned to be much easier to use:
  - No jarring layout movements - bulk action bar replaces the query input
  - Enter multiselect just by clicking the select area for a notification
  - Much bigger/easier click targets for checkboxes

## [0.2.1]

### Added
### Changed

- Less aggressive retrying when syncing, now respecting rate limit headers if present.

### Deprecated
### Removed
### Fixed

## [0.2.0]

### Added

- **Undo System**: Full undo support for notification actions
  - Undo individual actions: archive, star, mute, snooze, read/unread, tag/untag
  - Undo bulk actions performed on selected notifications (by ID)
  - Toast notifications with inline undo button and `Cmd+Z` / `Ctrl+Z` keyboard shortcut
  - Recent actions history dropdown (`Shift+H`) showing up to 20 undoable actions
  - Actions persist across page refreshes via local storage
  - Intelligent inverse cancellation: rapid toggling (e.g., star then unstar) cancels out in history
- **History Dropdown Keyboard Navigation**: Full vim-style navigation when history is open
  - `J` / `K` to navigate between items
  - `Enter` to undo the focused action
  - `Space` to open the notification in detail view
  - `Escape` or `H` to close
  - All other shortcuts blocked while history is open (modal focus trap)
- **Unread badge on favicon (optional)** - show unread count in a badge on favicon. Off by default but can be enabled in settings -> notifications.
- **Timeline improvements** - some filtered timeline items have been reintroduced with richer context (review request, mention, label)

### Changed

- Bulk actions on "select all" (query-based) now always show a confirmation dialog with a warning that the action cannot be undone
- Toast notifications moved to bottom-right corner of the screen
- Improved detail/icon/title handling for CI and release notifications

### Deprecated
### Removed
### Fixed

## [0.1.6]

### Added

- Add progressive page size shrinking when syncing notifications to address an issue where
some users randomly can't fetch more than 10-15 notifications without getting 502/504 errors.

### Changed
### Deprecated
### Removed
### Fixed

## [0.1.5]

### Added

### Changed

- Cleaned up CI to remove redundant lint step, and unify with local dev flow.

### Deprecated
### Removed
### Fixed

- Fix restart handling after new version install.

## [0.1.4]

### Added

- Added "title:" support in query syntax to filter against the subject title
- Add new version installation detection and refresh prompt + restart.
- Re-apply rules if subject is refreshed and wasn't present before.

### Changed

- Make PAT auth more prominent in onboarding/settings.

### Deprecated
### Removed
### Fixed

- Fix log filing.
- Fix unread count in tray.
- Fix bug that would periodically allow notifications to be synced without processing/rule application.

### Security

## [0.1.3] - 2025-12-09

- Small big fixes around subject urls
- Fix discussion timeline fetching (working now!)

## [0.1.2] - 2025-12-09

- Fix update check version resolution when doing manual checks
- Improve avatar fetching
- Add a first attempt at Discussion timeline fetching

## [0.1.1] - 2025-12-09

- Bug fixes and in-app doc improvements around OAuth/PAT
- Improved handling of certain action-related events
- In-app handling of situations where a PAT gives access to notifications but can't access repos (due to org policy or weird SSO situations)
- Remove VERSION file and checks on it
- Always show current version in the frontend

## [0.1.0] - 2025-12-08

### Added

- Initial release of Octobud
- Gmail-inspired notification inbox interface
- Split pane mode for viewing notifications and details side-by-side
- Full notification lifecycle management: Star, Snooze, Archive, Tag, and Mute
- Inline Issue and PR details with status, comments, and timeline
- Custom Views with rich query language for filtering notifications
- Keyboard-first navigation with comprehensive keyboard shortcuts
- Automation Rules to automatically archive, filter, or tag notifications based on criteria
- Custom Tags with colors for organizing notifications
- Real-time background sync to keep notifications up to date
- Desktop notifications for review requests and issue replies
- Local-first architecture with SQLite storage for fast performance
- macOS menu bar integration with unread count and quick actions
- macOS auto-start capability
- Secure GitHub token storage via macOS Keychain
- GitHub OAuth device flow authentication
- Personal Access Token authentication option
- Background job scheduler for async operations
- Privacy-first design - all data stored locally on your machine

### Platform Support

- **macOS**: Full support with menu bar integration, auto-start, and Keychain storage
- **Linux & Windows**: Core functionality available, with encrypted token storage (Keychain support planned)
