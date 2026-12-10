// Copyright (C) 2025 Austin Beattie
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as
// published by the Free Software Foundation, either version 3 of the
// License, or (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.

/**
 * Keyboard Shortcut Handler using Command Registry Pattern
 *
 * Maps keyboard combinations to command names, which are executed via the command registry.
 */

import { executeCommand, type CommandContext } from "./commandRegistry";
import { undoStore } from "$lib/stores/undoStore";

function isFormFieldActive(active: Element | null): boolean {
	if (!active) {
		return false;
	}

	if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
		return true;
	}

	return active instanceof HTMLElement && active.isContentEditable;
}

function isInteractiveElement(active: Element | null): boolean {
	if (!active) {
		return false;
	}
	if (isFormFieldActive(active)) {
		return true;
	}
	return (
		active instanceof HTMLButtonElement ||
		active instanceof HTMLAnchorElement ||
		active instanceof HTMLSelectElement ||
		active instanceof HTMLLabelElement
	);
}

function consumeEvent(event: KeyboardEvent) {
	event.preventDefault();
	event.stopPropagation();
	event.stopImmediatePropagation();
}

/**
 * Register keyboard shortcuts that map to commands in the command registry.
 * The context provides state getters that commands can use.
 */
export function registerListShortcuts(context: CommandContext): () => void {
	let lastGPressTime = 0;
	const DOUBLE_TAP_DELAY_MS = 500; // Time window for double-tap detection

	const handleKeydown = (event: KeyboardEvent) => {
		const active = document.activeElement;

		if (event.metaKey || event.ctrlKey) {
			const lowerKey = event.key.toLowerCase();
			if (lowerKey === "k") {
				// Cmd+K: Open palette with >view prepopulated
				// Cmd+Shift+K: Open palette empty
				const command = event.shiftKey ? "openPaletteEmpty" : "openPaletteView";
				const handled = executeCommand(command, context);
				if (handled) {
					consumeEvent(event);
				}
				return;
			}

			if (lowerKey === "b") {
				// Cmd/Ctrl+B: Toggle sidebar collapse (if in multiselect mode, use bulk palette)
				const multiselectActive = context.getMultiselectActive?.() ?? false;
				const command = multiselectActive ? "openPaletteBulk" : "toggleSidebar";
				const handled = executeCommand(command, context);
				if (handled) {
					consumeEvent(event);
				}
				return;
			}

			if (lowerKey === "z" && !event.shiftKey) {
				// Cmd/Ctrl+Z: Undo last action (only when toast is visible)
				if (undoStore.canUndoViaKeyboard()) {
					consumeEvent(event);
					void undoStore.undoActiveToast();
				}
				return;
			}

			return;
		}

		if (event.altKey) {
			return;
		}

		// ============================================================================
		// REPOSITORY FILTER DROPDOWN
		// While open it owns the keyboard: Escape closes it here (this listener runs in the
		// capture phase, before the dropdown's own handler) and every other key is left to
		// the dropdown, so list/detail actions cannot fire behind it.
		// ============================================================================
		if (context.isFilterDropdownOpen()) {
			if (event.key === "Escape") {
				if (executeCommand("closeRepositoryFilter", context)) {
					consumeEvent(event);
				}
			}
			return;
		}

		// ============================================================================
		// HISTORY DROPDOWN MODAL HANDLING
		// When history dropdown is open, it captures most keyboard input
		// ============================================================================
		const historyDropdownOpen = context.getHistoryDropdownOpen?.() ?? false;
		if (historyDropdownOpen) {
			const key = event.key.toLowerCase();

			// J/K for navigation within history
			if (key === "j") {
				if (executeCommand("historyNavigateDown", context)) {
					consumeEvent(event);
				}
				return;
			}
			if (key === "k") {
				if (executeCommand("historyNavigateUp", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Enter to undo focused action
			if (event.key === "Enter") {
				if (executeCommand("historyUndoFocused", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Space to open focused notification
			if (event.key === " " || event.key === "spacebar") {
				event.preventDefault(); // Prevent page scroll
				if (executeCommand("historyOpenFocusedNotification", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Escape to close history (handled below in existing Escape handler)
			if (event.key === "Escape") {
				if (executeCommand("closeHistoryDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			// H or Shift+H to toggle/close history
			if (key === "h") {
				if (executeCommand("closeHistoryDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Block all other keys while history is open
			// (except modifier keys which naturally don't trigger actions)
			if (!event.metaKey && !event.ctrlKey && !event.altKey) {
				consumeEvent(event);
			}
			return;
		}

		const detailOpen = context.getDetailOpen();

		// Handle Escape in detail view to close it
		if (detailOpen && event.key === "Escape") {
			if (isFormFieldActive(active)) {
				return;
			}
			if (event.repeat) {
				return;
			}

			// Check if snooze dropdown is open - close it first
			const snoozeDropdownOpen = context.getSnoozeDropdownOpen?.() ?? false;
			if (snoozeDropdownOpen) {
				if (executeCommand("closeSnoozeDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Check if tag dropdown is open - close it first
			const tagDropdownOpen = context.getTagDropdownOpen?.() ?? false;
			if (tagDropdownOpen) {
				if (executeCommand("closeTagDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Check if bulk tag dropdown is open - close it first
			const bulkTagDropdownOpen = context.getBulkTagDropdownOpen?.() ?? false;
			if (bulkTagDropdownOpen) {
				if (executeCommand("closeBulkTagDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Close detail view with Escape
			if (executeCommand("toggleFocused", context)) {
				consumeEvent(event);
			}
			return;
		}

		// Handle Space/Shift+Space in detail view to scroll detail content.
		// Each keydown (including auto-repeat) fires one jump; the animator cancels
		// any in-flight animation to avoid queuing. To close detail, use Escape.
		if (detailOpen && (event.key === " " || event.key === "spacebar")) {
			if (isFormFieldActive(active)) {
				return;
			}
			if (isInteractiveElement(active)) {
				return;
			}
			const command = event.shiftKey ? "scrollDetailUp" : "scrollDetailDown";
			if (executeCommand(command, context)) {
				consumeEvent(event);
			}
			return;
		}

		// Handle action shortcuts when detail is open (e, r, m, s, z, t, i, o)
		// Note: Detail can be open in two scenarios:
		// 1. Split mode: detail is always open, list is visible - check multiselect first
		// 2. Single mode: user manually opened detail, list is hidden - always use focused notification
		if (detailOpen && !isFormFieldActive(active) && !event.repeat) {
			const key = event.key.toLowerCase();
			const splitViewMode = context.getSplitViewMode?.() ?? false;
			// Only check multiselect in split mode (where list is visible)
			// In single mode, list is hidden so multiselect selections shouldn't be acted upon
			const multiselectActive = splitViewMode ? (context.getMultiselectActive?.() ?? false) : false;
			const hasSelection = splitViewMode ? (context.getHasSelection?.() ?? false) : false;

			if (key === "e") {
				// Archive/unarchive
				// Check if Shift is pressed for unarchive
				if (event.shiftKey) {
					// Shift+E: Unarchive
					if (multiselectActive && hasSelection) {
						if (executeCommand("bulkUnarchive", context)) {
							consumeEvent(event);
						}
					}
					// No single item unarchive action currently
				} else {
					// E: Archive
					// In multiselect mode with selections, use bulk action
					if (multiselectActive && hasSelection) {
						if (executeCommand("bulkArchive", context)) {
							consumeEvent(event);
						}
					} else {
						// Otherwise, use single item action
						if (executeCommand("markFocusedArchive", context)) {
							consumeEvent(event);
						}
					}
				}
				return;
			}

			if (key === "r") {
				// Mark read/unread
				if (event.shiftKey) {
					// Shift+R: Mark unread (bulk, multiselect only)
					if (multiselectActive && hasSelection) {
						if (executeCommand("bulkMarkUnread", context)) {
							consumeEvent(event);
						}
					}
				} else {
					// R: Mark read
					// In multiselect mode with selections, use bulk action
					if (multiselectActive && hasSelection) {
						if (executeCommand("bulkMarkRead", context)) {
							consumeEvent(event);
						}
					} else {
						// Otherwise, use single item action
						if (executeCommand("markFocusedRead", context)) {
							consumeEvent(event);
						}
					}
				}
				return;
			}

			if (key === "m") {
				// Mute/unmute
				// In multiselect mode with selections, use bulk action
				if (multiselectActive && hasSelection) {
					if (event.shiftKey) {
						// Shift+M: bulk unmute
						if (executeCommand("bulkUnmute", context)) {
							consumeEvent(event);
						}
					} else {
						// M: bulk mute
						if (executeCommand("bulkMute", context)) {
							consumeEvent(event);
						}
					}
				} else {
					// Otherwise, use single item action
					if (executeCommand("markFocusedMute", context)) {
						consumeEvent(event);
					}
				}
				return;
			}

			if (key === "s") {
				// Star/unstar
				// In multiselect mode with selections, use bulk action
				if (multiselectActive && hasSelection) {
					if (event.shiftKey) {
						// Shift+S: bulk unstar
						if (executeCommand("bulkUnstar", context)) {
							consumeEvent(event);
						}
					} else {
						// S: bulk star
						if (executeCommand("bulkStar", context)) {
							consumeEvent(event);
						}
					}
				} else {
					// Otherwise, use single item action (toggle star)
					if (executeCommand("markFocusedStar", context)) {
						consumeEvent(event);
					}
				}
				return;
			}

			if (key === "z") {
				// Snooze - check if dropdowns are already open
				const snoozeDropdownOpen = context.getSnoozeDropdownOpen?.() ?? false;
				const bulkSnoozeDropdownOpen = context.getBulkSnoozeDropdownOpen?.() ?? false;

				if (snoozeDropdownOpen) {
					// If individual snooze dropdown is open, close it
					if (executeCommand("closeSnoozeDropdown", context)) {
						consumeEvent(event);
					}
					return;
				}

				if (bulkSnoozeDropdownOpen) {
					// If bulk snooze dropdown is open, close it
					if (executeCommand("closeBulkSnoozeDropdown", context)) {
						consumeEvent(event);
					}
					return;
				}

				// Check if we're in multiselect mode with selections
				if (multiselectActive && hasSelection) {
					// Open bulk snooze dropdown
					if (executeCommand("openBulkSnoozeDropdown", context)) {
						consumeEvent(event);
					}
					return;
				}

				// Otherwise, open individual snooze for focused notification
				if (executeCommand("openFocusedSnoozeDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			if (key === "t") {
				// Tags - handle tag dropdown for focused notification or bulk tag in multiselect
				// Check if tag dropdown is already open
				const tagDropdownOpen = context.getTagDropdownOpen?.() ?? false;
				const bulkTagDropdownOpen = context.getBulkTagDropdownOpen?.() ?? false;

				if (tagDropdownOpen) {
					// If individual tag dropdown is open, close it
					if (executeCommand("closeTagDropdown", context)) {
						consumeEvent(event);
					}
					return;
				}

				if (bulkTagDropdownOpen) {
					// If bulk tag dropdown is open, close it
					if (executeCommand("closeBulkTagDropdown", context)) {
						consumeEvent(event);
					}
					return;
				}

				// Check if we're in multiselect mode with selections
				if (multiselectActive && hasSelection) {
					// Open bulk tag dropdown
					if (executeCommand("openBulkTagDropdown", context)) {
						consumeEvent(event);
					}
					return;
				}

				// Otherwise, open individual tag for focused notification
				if (executeCommand("openFocusedTagDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			if (key === "i") {
				// Move to inbox (unfilter)
				// In multiselect mode with selections, use bulk action
				if (multiselectActive && hasSelection) {
					if (executeCommand("bulkUnfilter", context)) {
						consumeEvent(event);
					}
				} else {
					// Otherwise, use single item action
					if (executeCommand("markFocusedUnfilter", context)) {
						consumeEvent(event);
					}
				}
				return;
			}

			if (key === "o") {
				// Open in GitHub - always use focused notification (no bulk action for this)
				if (executeCommand("openFocusedInGithub", context)) {
					consumeEvent(event);
				}
				return;
			}
		}

		// J/K navigation works the same whether detail is open or not
		// The handler will decide whether to auto-open based on reading pane state

		if (event.key === "Escape") {
			// Check if snooze dropdown is open - close it first
			const snoozeDropdownOpen = context.getSnoozeDropdownOpen?.() ?? false;
			if (snoozeDropdownOpen) {
				if (executeCommand("closeSnoozeDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Check if tag dropdown is open - close it first
			const tagDropdownOpen = context.getTagDropdownOpen?.() ?? false;
			if (tagDropdownOpen) {
				if (executeCommand("closeTagDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Check if bulk snooze dropdown is open - close it first
			const bulkSnoozeDropdownOpen = context.getBulkSnoozeDropdownOpen?.() ?? false;
			if (bulkSnoozeDropdownOpen) {
				if (executeCommand("closeBulkSnoozeDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Check if bulk tag dropdown is open - close it first
			const bulkTagDropdownOpen = context.getBulkTagDropdownOpen?.() ?? false;
			if (bulkTagDropdownOpen) {
				if (executeCommand("closeBulkTagDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Check if any dialogs/modals are open - they should handle Escape first
			if (context.isAnyDialogOpen()) {
				return;
			}

			// Check if focus is in a form field - inputs should handle Escape first
			if (isFormFieldActive(active)) {
				return;
			}

			// In multiselect mode: first clear selection, second press exits multiselect
			const multiselectActive = context.getMultiselectActive?.() ?? false;
			const hasSelection = context.getHasSelection?.() ?? false;

			if (multiselectActive && hasSelection) {
				// First Escape: clear selection
				if (executeCommand("clearSelection", context)) {
					consumeEvent(event);
					return;
				}
			}

			if (multiselectActive && !hasSelection) {
				// Second Escape: exit multiselect mode
				if (executeCommand("toggleMultiselectMode", context)) {
					consumeEvent(event);
					return;
				}
			}

			// Reset keyboard focus if it's set
			if (executeCommand("resetFocus", context)) {
				consumeEvent(event);
			}
			return;
		}

		// Block all other shortcuts if any dialog/modal is open (except Escape handled above)
		if (context.isAnyDialogOpen()) {
			return;
		}

		if (isFormFieldActive(active)) {
			return;
		}

		if (event.key === "/") {
			consumeEvent(event);
			executeCommand("focusViewSearch", context);
			return;
		}

		// Handle F key to toggle filter dropdown
		const key = event.key.toLowerCase();

		// Handle P key for display/reading pane toggle
		if (key === "p" && event.shiftKey) {
			// Shift+P: toggle reading pane (display mode)
			if (executeCommand("toggleSplitMode", context)) {
				consumeEvent(event);
			}
			return;
		}

		// Shift+L: toggle grouping the list by repository (a display preference, like Shift+P)
		if (key === "l" && event.shiftKey) {
			if (executeCommand("toggleRepositoryGrouping", context)) {
				consumeEvent(event);
			}
			return;
		}

		// P: pin or unpin the focused repository section when grouped. Declined (key left
		// alone) when the list is not grouped or no section has focus.
		if (key === "p" && !event.altKey && !isFormFieldActive(active)) {
			if (executeCommand("toggleRepositoryGroupPin", context)) {
				consumeEvent(event);
			}
			return;
		}

		// + (or = without Shift): show more of the focused repository section when grouped.
		// Declined (key left alone) when there is nothing to show more of.
		if ((event.key === "+" || event.key === "=") && !isFormFieldActive(active)) {
			if (executeCommand("showMoreInRepositoryGroup", context)) {
				consumeEvent(event);
			}
			return;
		}

		// Handle F key - F opens the repository filter, Shift+F clears it.
		// Like V, opening is not available when the detail is open in list mode (the list,
		// and with it the selector, is not rendered). Clearing is a navigation and is fine.
		if (key === "f") {
			const splitViewMode = context.getSplitViewMode?.() ?? false;
			if (!event.shiftKey && detailOpen && !splitViewMode) {
				return;
			}
			const command = event.shiftKey ? "clearRepositoryFilter" : "openRepositoryFilter";
			if (executeCommand(command, context)) {
				consumeEvent(event);
			}
			return;
		}

		// Handle H key - Shift+H for history dropdown, H for shortcuts modal
		if (key === "h") {
			if (event.shiftKey) {
				// Shift+H: Toggle history dropdown
				if (executeCommand("toggleHistoryDropdown", context)) {
					consumeEvent(event);
				}
			} else {
				// H: Toggle shortcuts modal
				if (executeCommand("toggleShortcutsModal", context)) {
					consumeEvent(event);
				}
			}
			return;
		}

		// Handle V key to toggle multiselect mode or open bulk palette
		if (key === "v") {
			// Don't activate multiselect mode if detail is open in list mode (not split view)
			const splitViewMode = context.getSplitViewMode?.() ?? false;
			if (detailOpen && !splitViewMode && !event.shiftKey) {
				return;
			}

			if (event.shiftKey) {
				// Shift+V: Open bulk command palette
				if (executeCommand("openPaletteBulk", context)) {
					consumeEvent(event);
				}
			} else {
				// V: Toggle multiselect mode
				if (executeCommand("toggleMultiselectMode", context)) {
					consumeEvent(event);
				}
			}
			return;
		}

		// Handle Z key to toggle snooze dropdown for focused notification or bulk snooze in multiselect
		if (key === "z") {
			// Check if snooze dropdown is already open
			const snoozeDropdownOpen = context.getSnoozeDropdownOpen?.() ?? false;
			const bulkSnoozeDropdownOpen = context.getBulkSnoozeDropdownOpen?.() ?? false;
			const multiselectActive = context.getMultiselectActive?.() ?? false;
			const hasSelection = context.getHasSelection?.() ?? false;

			if (snoozeDropdownOpen) {
				// If individual snooze dropdown is open, close it
				if (executeCommand("closeSnoozeDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			if (bulkSnoozeDropdownOpen) {
				// If bulk snooze dropdown is open, close it
				if (executeCommand("closeBulkSnoozeDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Check if we're in multiselect mode with selections
			if (multiselectActive && hasSelection) {
				// Open bulk snooze dropdown
				if (executeCommand("openBulkSnoozeDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Otherwise, open individual snooze for focused notification
			if (executeCommand("openFocusedSnoozeDropdown", context)) {
				consumeEvent(event);
			}
			return;
		}

		// Handle number keys 1-5 when snooze dropdown is open
		// Let the dropdown handle these keys itself
		const snoozeDropdownOpen = context.getSnoozeDropdownOpen?.() ?? false;
		const bulkSnoozeDropdownOpen = context.getBulkSnoozeDropdownOpen?.() ?? false;
		if ((snoozeDropdownOpen || bulkSnoozeDropdownOpen) && key >= "1" && key <= "5") {
			// Don't consume the event - let the SnoozeDropdown component handle it
			return;
		}

		// Multiselect-specific shortcuts
		const multiselectActive = context.getMultiselectActive?.() ?? false;
		const hasSelection = context.getHasSelection?.() ?? false;

		// Handle X key to toggle selection of focused item (multiselect mode only)
		if (key === "x" && multiselectActive) {
			if (executeCommand("toggleFocusedSelection", context)) {
				consumeEvent(event);
			}
			return;
		}

		// Handle A key to cycle select all modes (multiselect mode only)
		if (key === "a" && multiselectActive) {
			if (executeCommand("cycleSelectAll", context)) {
				consumeEvent(event);
			}
			return;
		}

		// Handle G key (vim-style navigation to last item)
		if (key === "g") {
			if (event.shiftKey) {
				// Shift+G: jump to last notification (last page)
				if (executeCommand("focusLast", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Check for double-tap 'g' (gg)
			const now = Date.now();
			const timeSinceLastG = now - lastGPressTime;

			if (timeSinceLastG < DOUBLE_TAP_DELAY_MS) {
				// Second 'g' within the time window - jump to first notification
				lastGPressTime = 0; // Reset to avoid triple-tap
				if (executeCommand("focusFirst", context)) {
					consumeEvent(event);
				}
				return;
			} else {
				// First 'g' press - start timer
				lastGPressTime = now;
				consumeEvent(event);
				return;
			}
		}

		// Handle [ and ] for page navigation
		// Don't allow page navigation if detail is open in list mode (not split view)
		const splitViewMode = context.getSplitViewMode?.() ?? false;
		if (key === "[") {
			// Skip in list mode with detail open
			if (detailOpen && !splitViewMode) {
				return;
			}
			// [: jump to previous page (focus last item)
			if (executeCommand("goToPreviousPage", context)) {
				consumeEvent(event);
			}
			return;
		}

		if (key === "]") {
			// Skip in list mode with detail open
			if (detailOpen && !splitViewMode) {
				return;
			}
			// ]: jump to next page (focus first item)
			if (executeCommand("goToNextPage", context)) {
				consumeEvent(event);
			}
			return;
		}

		// Left/Right collapse and expand repository sections in grouped mode (tree-view keys).
		// The commands decline when the list is not grouped, leaving the keys alone.
		if (
			(event.key === "ArrowLeft" || event.key === "ArrowRight") &&
			!event.shiftKey &&
			!event.altKey &&
			!isFormFieldActive(active) &&
			!(active instanceof HTMLElement && active.closest("[data-detail-scroll-container]"))
		) {
			const command =
				event.key === "ArrowLeft" ? "collapseRepositoryGroup" : "expandRepositoryGroup";
			if (executeCommand(command, context)) {
				consumeEvent(event);
			}
			return;
		}

		if (key === "j") {
			if (event.shiftKey) {
				// Shift+J: navigate to next view (down the view list)
				if (executeCommand("navigateNextView", context)) {
					consumeEvent(event);
				}
			} else {
				// J: navigate to next notification
				// Close snooze dropdown if open
				const snoozeDropdownOpen = context.getSnoozeDropdownOpen?.() ?? false;
				if (snoozeDropdownOpen) {
					// This will be handled by clicking outside
					return;
				}
				if (executeCommand("focusNext", context)) {
					consumeEvent(event);
				}
			}
		} else if (key === "k") {
			if (event.shiftKey) {
				// Shift+K: navigate to previous view (up the view list)
				if (executeCommand("navigatePreviousView", context)) {
					consumeEvent(event);
				}
			} else {
				// K: navigate to previous notification
				// Close snooze dropdown if open
				const snoozeDropdownOpen = context.getSnoozeDropdownOpen?.() ?? false;
				if (snoozeDropdownOpen) {
					// This will be handled by clicking outside
					return;
				}
				if (executeCommand("focusPrevious", context)) {
					consumeEvent(event);
				}
			}
		} else if (event.key === "Enter" || key === " " || key === "spacebar") {
			// Shift+Enter focuses the list on the focused section's repository when grouped;
			// declined otherwise, and then it's Enter as before. A section header or "Show more"
			// j/k moved to has DOM focus (they're buttons), and buttons don't act on Shift+Enter
			// themselves.
			const onSectionControl =
				(active?.hasAttribute("data-group-header") ||
					active?.hasAttribute("data-group-show-more")) ??
				false;
			if (
				event.key === "Enter" &&
				event.shiftKey &&
				!event.repeat &&
				(onSectionControl || !isInteractiveElement(active)) &&
				executeCommand("focusRepositoryGroup", context)
			) {
				consumeEvent(event);
				return;
			}
			// When detail is open, Enter/Space must not close it — use Escape.
			// Space is also intercepted earlier (line 220) for detail scrolling.
			if (detailOpen) {
				return;
			}
			if (event.repeat) {
				return;
			}
			if (isInteractiveElement(active)) {
				return;
			}
			if (executeCommand("toggleFocused", context)) {
				consumeEvent(event);
			}
		} else if (key === "e") {
			// Check if Shift is pressed for unarchive
			if (event.shiftKey) {
				// Shift+E: Unarchive
				if (multiselectActive && hasSelection) {
					if (executeCommand("bulkUnarchive", context)) {
						consumeEvent(event);
					}
				}
				// No single item unarchive action currently
			} else {
				// E: Archive
				// In multiselect mode with selections, use bulk action
				if (multiselectActive && hasSelection) {
					if (executeCommand("bulkArchive", context)) {
						consumeEvent(event);
					}
				} else {
					// Otherwise, use single item action
					if (executeCommand("markFocusedArchive", context)) {
						consumeEvent(event);
					}
				}
			}
		} else if (key === "r") {
			// Mark read/unread
			if (event.shiftKey) {
				// Shift+R: Mark unread (bulk, multiselect only)
				if (multiselectActive && hasSelection) {
					if (executeCommand("bulkMarkUnread", context)) {
						consumeEvent(event);
					}
				}
			} else {
				// R: Mark read
				// In multiselect mode with selections, use bulk action
				if (multiselectActive && hasSelection) {
					if (executeCommand("bulkMarkRead", context)) {
						consumeEvent(event);
					}
				} else {
					// Otherwise, use single item action
					if (executeCommand("markFocusedRead", context)) {
						consumeEvent(event);
					}
				}
			}
		} else if (key === "m") {
			// Mute/unmute
			// In multiselect mode with selections, use bulk action
			if (multiselectActive && hasSelection) {
				if (event.shiftKey) {
					// Shift+M: bulk unmute
					if (executeCommand("bulkUnmute", context)) {
						consumeEvent(event);
					}
				} else {
					// M: bulk mute
					if (executeCommand("bulkMute", context)) {
						consumeEvent(event);
					}
				}
			} else {
				// Otherwise, use single item action
				if (executeCommand("markFocusedMute", context)) {
					consumeEvent(event);
				}
			}
		} else if (key === "o") {
			if (executeCommand("openFocusedInGithub", context)) {
				consumeEvent(event);
			}
		} else if (key === "s") {
			// Star/unstar shortcut
			// In multiselect mode with selections, use bulk action
			if (multiselectActive && hasSelection) {
				if (event.shiftKey) {
					// Shift+S: bulk unstar
					if (executeCommand("bulkUnstar", context)) {
						consumeEvent(event);
					}
				} else {
					// S: bulk star
					if (executeCommand("bulkStar", context)) {
						consumeEvent(event);
					}
				}
			} else {
				// Otherwise, use single item action (toggle star)
				if (executeCommand("markFocusedStar", context)) {
					consumeEvent(event);
				}
			}
		} else if (key === "z") {
			// Snooze - open snooze dropdown for focused notification
			if (executeCommand("openFocusedSnoozeDropdown", context)) {
				consumeEvent(event);
			}
		} else if (key === "t") {
			// Tags - handle tag dropdown for focused notification or bulk tag in multiselect
			// Check if tag dropdown is already open
			const tagDropdownOpen = context.getTagDropdownOpen?.() ?? false;
			const bulkTagDropdownOpen = context.getBulkTagDropdownOpen?.() ?? false;
			const multiselectActive = context.getMultiselectActive?.() ?? false;
			const hasSelection = context.getHasSelection?.() ?? false;

			if (tagDropdownOpen) {
				// If individual tag dropdown is open, close it
				if (executeCommand("closeTagDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			if (bulkTagDropdownOpen) {
				// If bulk tag dropdown is open, close it
				if (executeCommand("closeBulkTagDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Check if we're in multiselect mode with selections
			if (multiselectActive && hasSelection) {
				// Open bulk tag dropdown
				if (executeCommand("openBulkTagDropdown", context)) {
					consumeEvent(event);
				}
				return;
			}

			// Otherwise, open individual tag for focused notification
			if (executeCommand("openFocusedTagDropdown", context)) {
				consumeEvent(event);
			}
		} else if (key === "i") {
			// Move to inbox (unfilter)
			// In multiselect mode with selections, use bulk action
			if (multiselectActive && hasSelection) {
				if (executeCommand("bulkUnfilter", context)) {
					consumeEvent(event);
				}
			} else {
				// Otherwise, use single item action
				if (executeCommand("markFocusedUnfilter", context)) {
					consumeEvent(event);
				}
			}
		}
	};

	const listenerOptions = { capture: true } as const;
	window.addEventListener("keydown", handleKeydown, listenerOptions);
	return () => {
		window.removeEventListener("keydown", handleKeydown, listenerOptions);
	};
}
