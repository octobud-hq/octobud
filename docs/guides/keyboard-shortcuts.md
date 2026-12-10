# Keyboard Shortcuts

Octobud is designed for keyboard-first navigation. Press `h` at any time to see available shortcuts.

## Navigation

| Shortcut | Action |
|----------|--------|
| `j` / `k` | Navigate notification list |
| `Enter` / `Space` | Open notification detail |
| `Escape` | Close notification detail |
| `Space` | Scroll detail down (when detail is open) |
| `Shift + Space` | Scroll detail up (when detail is open) |
| `Shift + p` | Toggle split view |
| `Shift + l` | Toggle group by repository for the current view |
| `gg` | Jump to first notification |
| `Shift + g` | Jump to last notification |
| `[` / `]` | Navigate pages |
| `Shift + j` / `Shift + k` | Navigate views |
| `f` | Open the repository filter |
| `Shift + f` | Clear the repository filter |
| `/` | Focus query input |
| `Cmd + b` | Toggle sidebar |

**Conditional Behaviors:**
- **`[` / `]` (Navigate pages)**: Disabled when detail view is open in list mode (not split view)
- **`f` (Repository filter)**: Disabled when detail view is open in list mode (not split view)
- **`Cmd + b`**: In multiselect mode, opens bulk command palette instead of toggling sidebar

**Repository filter** (opened with `f`): `↑` / `↓` move, `Space` toggles the highlighted repository, `Enter` selects only that repository and closes, `Esc` closes. Type to filter the list; the highlight jumps to the first match. Pin a repository with the pin button on its row to keep it at the top of every repository filter and of the list when it is grouped by repository.

**Grouped by repository** (`Shift + l`): `j` / `k` move through section headers and each section's **Show more** as well as notifications, `←` / `→` collapse and expand the focused section (`←` on a notification or **Show more** collapses its section), `[` / `]` jump between sections instead of pages, `Enter` toggles the focused header (on **Show more**, it loads more and moves focus to the first new notification), `+` shows more of the focused section, `Shift + Enter` focuses the list on its repository (on a header, a notification, or **Show more**), and `p` pins or unpins it.

## Recent action history

| Shortcut | Action |
|----------|--------|
| `Shift + h` | Open recent actions history |
| `j` / `k` | Navigate history items (when history open) |
| `Enter` | Undo focused action (when history open) |
| `Space` | Open notification detail (when history open) |
| `Escape` | Close history (when history open) |


## Command Palette

| Shortcut | Action |
|----------|--------|
| `Shift + Cmd + k` | Open command palette (empty) |
| `Cmd + k` | Open command palette (prepopulated with view switcher) |
| `Shift + v` | Open bulk actions command palette |

## Actions

These shortcuts work on the currently focused notification and toggle the action state.

| Shortcut | Action |
|----------|--------|
| `s` | Toggle star/unstar notification |
| `r` | Toggle read/unread notification |
| `e` | Archive/unarchive notification |
| `z` | Snooze/unsnooze notification (opens dropdown if not snoozed, unsnoozes if already snoozed) |
| `m` | Toggle mute/unmute notification |
| `t` | Open tag dropdown (or close if already open) |
| `i` | Allow back into inbox (if skipped by rule) |
| `o` | Open in GitHub |
| `Cmd + z` | Undo last action (only when undo toast is visible) |
| `h` | Toggle keyboard shortcuts |
| `Escape` | Close dropdowns, clear selection, or exit multiselect |

## Multiselect Mode

In multiselect mode, actions are explicit rather than toggles. Use the base key for the primary action and `Shift + key` for the reverse action.

| Shortcut | Action |
|----------|--------|
| `v` | Toggle multiselect mode |
| `x` | Toggle selection of focused item |
| `a` | Cycle select all (page → all → none) |
| `s` | Star selected |
| `Shift + s` | Unstar selected |
| `r` | Mark selected as read |
| `Shift + r` | Mark selected as unread |
| `e` | Archive selected |
| `Shift + e` | Unarchive selected |
| `m` | Mute selected |
| `z` | Open bulk snooze dropdown |
| `t` | Open bulk tag dropdown |
| `i` | Allow selected back into inbox (if skipped by rule) |

**Conditional Behaviors:**
- **`v`**: Cannot activate multiselect mode if detail view is open in list mode (not split view). Use `Shift + v` to open bulk actions palette instead.
- **All action shortcuts** in multiselect mode only work when items are selected (use `x` to select items first)

## Tips

1. **Vim-style Navigation** - Use `j`/`k` for up/down navigation just like in Vim
2. **Quick Jump** - Use `gg` to jump to the top and `Shift + g` to jump to the bottom
3. **Bulk Actions** - Press `v` to enter multiselect mode, select with `x`, then apply actions
4. **View Switching** - Use `Cmd + k` for quick view switching or `Shift + j/k` to cycle through views
5. **Stay in Keyboard** - Most workflows don't require the mouse at all
6. **Single vs. Bulk Actions** - Actions toggle states on single notifications, while multiselect mode uses explicit actions (base key for action, Shift+key for reverse)
7. **Escape Key** - Press Escape multiple times to exit multiselect mode: first clears selection, second exits multiselect
8. **Undo Actions** - When you perform an action, a toast appears briefly with an undo option. Press `Cmd + z` while the toast is visible to undo. Use `Shift + h` to open the recent actions history and undo older actions

