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

import { writable, derived, get } from "svelte/store";
import type { Writable, Readable } from "svelte/store";
import type { Notification } from "$lib/api/types";
import type { NotificationRowComponent } from "$lib/state/types";
import type { NotificationStore } from "./notificationStore";

/**
 * A request for the row showing `key` to take DOM focus. `scroll` also scrolls the row into
 * view; only navigation the user drives (j/k, first/last, opening from a desktop
 * notification) asks for that, so actions never pull a list the user scrolled away from.
 */
export interface PendingFocus {
	key: string;
	scroll: boolean;
}

function notificationKey(notification: Notification): string {
	return notification.githubId ?? notification.id;
}

/**
 * Keyboard Navigation Store
 * Manages keyboard focus and navigation.
 *
 * Focus belongs to a notification, not to a list position. Callers mostly read the index,
 * but whenever the page's items change (an optimistic removal, the refetch after an undo, a
 * sync that inserts new rows above) the index is re-derived from the focused notification's
 * key, so focus stays on the same row instead of landing on whatever row now sits at the old
 * index while the detail pane highlights the original. Only when the focused notification
 * leaves the page does the index stay put, letting the row that slid into its place take over.
 */
export function createKeyboardNavigationStore(notificationStore: NotificationStore) {
	const focusIndex = writable<number | null>(null);
	const focusedKey = writable<string | null>(null);
	const notificationRowComponents = writable<Array<NotificationRowComponent>>([]);
	const pendingFocusAction = writable<"first" | "last" | null>(null);
	const pendingFocus = writable<PendingFocus | null>(null);

	function currentItems(): Notification[] {
		return get(notificationStore.pageData).items;
	}

	/**
	 * The only writer of focusIndex and focusedKey, so the two always describe the same row.
	 * An index past the end of the list is kept as-is with no key; clearFocusIfNeeded clears it.
	 */
	function writeFocus(index: number | null, items: Notification[] = currentItems()): void {
		const item = index === null ? undefined : items[index];
		// Key first: subscribers react to the index and may read the key synchronously.
		focusedKey.set(item ? notificationKey(item) : null);
		focusIndex.set(index);
	}

	notificationStore.pageData.subscribe(($pageData) => {
		const index = get(focusIndex);
		if (index === null) {
			return;
		}
		const key = get(focusedKey);
		const keyIndex =
			key === null ? -1 : $pageData.items.findIndex((item) => notificationKey(item) === key);
		writeFocus(keyIndex === -1 ? index : keyIndex, $pageData.items);
	});

	// Writable facade over the index: direct set() callers (view changes, history restore)
	// keep the key in sync with the row at the index they set.
	const keyboardFocusIndex: Writable<number | null> = {
		subscribe: focusIndex.subscribe,
		set: (index) => writeFocus(index),
		update: (updater) => writeFocus(updater(get(focusIndex))),
	};

	// Derived: focused notification
	const focusedNotification = derived(
		[focusIndex, notificationStore.pageData],
		([$focusIndex, $pageData]) => {
			if ($focusIndex === null) return null;
			return $pageData.items[$focusIndex] ?? null;
		}
	);

	/**
	 * Clear a served focus request. With a key, only that request is cleared, so a row that
	 * focuses itself late cannot drop a newer request meant for another row.
	 */
	function consumePendingFocus(key?: string): void {
		if (key === undefined || get(pendingFocus)?.key === key) {
			pendingFocus.set(null);
		}
	}

	function clampToItems(index: number, items: Notification[]): number {
		return Math.max(0, Math.min(index, items.length - 1));
	}

	/**
	 * Set keyboard focus to a specific index AND focus the DOM element, scrolling it into view.
	 * Use this for keyboard/button navigation.
	 */
	function focusAt(index: number): boolean {
		const items = currentItems();

		if (items.length === 0) {
			writeFocus(null, items);
			return false;
		}

		const clamped = clampToItems(index, items);
		writeFocus(clamped, items);
		pendingFocus.set({ key: notificationKey(items[clamped]), scroll: true });
		return true;
	}

	/**
	 * Update the keyboard focus index WITHOUT focusing the DOM element.
	 * Use this for click selection where the browser handles focus.
	 */
	function setFocusIndex(index: number): boolean {
		const items = currentItems();

		if (items.length === 0) {
			writeFocus(null, items);
			return false;
		}

		writeFocus(clampToItems(index, items), items);
		return true;
	}

	/**
	 * Give the focused row DOM focus again without scrolling the list, for example after a
	 * reading-pane button took it. Does nothing unless `key` is still the focused notification,
	 * so a restore that runs after an await never overrides where the user has moved since.
	 */
	function restoreRowFocus(key: string): boolean {
		if (get(focusedKey) !== key) {
			return false;
		}
		pendingFocus.set({ key, scroll: false });
		return true;
	}

	/**
	 * Reset keyboard focus
	 */
	function resetFocus(): boolean {
		const currentFocusIndex = get(focusIndex);

		// Blur the currently focused row component if any
		if (currentFocusIndex !== null) {
			const components = get(notificationRowComponents);
			const rowComponent = components[currentFocusIndex];
			// Note: blur is not part of the interface, but may exist on DOM elements
			if (
				rowComponent &&
				"blur" in rowComponent &&
				typeof (rowComponent as any).blur === "function"
			) {
				(rowComponent as any).blur();
			}
		}

		writeFocus(null);
		// Drop any unserved request so a row mounting later does not take focus or scroll.
		pendingFocus.set(null);
		return true;
	}

	/**
	 * Clear focus if index is out of bounds
	 */
	function clearFocusIfNeeded(): void {
		const currentFocusIndex = get(focusIndex);
		const items = currentItems();

		if (
			currentFocusIndex !== null &&
			(currentFocusIndex < 0 || currentFocusIndex >= items.length)
		) {
			writeFocus(null, items);
		}
	}

	/**
	 * Execute pending focus action after page load
	 */
	function executePendingFocusAction(): void {
		const action = get(pendingFocusAction);
		if (!action) return;

		const items = currentItems();
		if (items.length === 0) return;

		if (action === "first") {
			focusAt(0);
		} else if (action === "last") {
			focusAt(items.length - 1);
		}

		// Clear the pending action
		pendingFocusAction.set(null);
	}

	return {
		// Expose stores
		keyboardFocusIndex,
		/** Key (githubId ?? id) of the focused notification; null when nothing is focused. */
		keyboardFocusKey: focusedKey as Readable<string | null>,
		notificationRowComponents: notificationRowComponents as Writable<
			Array<NotificationRowComponent>
		>,
		pendingFocusAction: pendingFocusAction as Writable<"first" | "last" | null>,
		pendingFocus: pendingFocus as Readable<PendingFocus | null>,

		// Derived stores
		focusedNotification: focusedNotification as Readable<Notification | null>,

		// Actions
		focusAt,
		setFocusIndex,
		restoreRowFocus,
		resetFocus,
		clearFocusIfNeeded,
		executePendingFocusAction,
		consumePendingFocus,
		setPendingFocusAction: (action: "first" | "last" | null) => {
			pendingFocusAction.set(action);
		},
	};
}

export type KeyboardStore = ReturnType<typeof createKeyboardNavigationStore>;
