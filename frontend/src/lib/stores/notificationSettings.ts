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

import { writable, get, type Writable } from "svelte/store";
import { browser } from "$app/environment";

const NOTIFICATIONS_ENABLED_KEY = "octobud:notifications:enabled";
const FAVICON_BADGE_ENABLED_KEY = "octobud:notifications:faviconBadge";
const TIMELINE_AUTO_SCROLL_KEY = "octobud:timeline:autoScroll";
const HOVER_ACTIONS_ENABLED_KEY = "octobud:notifications:hoverActions";
const COMPACT_ROWS_KEY = "octobud:list:compactRows";

/**
 * Notification Settings Store
 * Manages notification preferences persisted to localStorage
 */
export function createNotificationSettingsStore() {
	// Load from localStorage, default to true (enabled)
	const storedEnabled =
		typeof window !== "undefined"
			? localStorage.getItem(NOTIFICATIONS_ENABLED_KEY) !== "false" // Default to true
			: true;

	const storedFaviconBadgeEnabled =
		typeof window !== "undefined"
			? localStorage.getItem(FAVICON_BADGE_ENABLED_KEY) !== "false" // Default to true
			: true;

	// Auto-scroll defaults to false (opt-in feature)
	const storedTimelineAutoScroll =
		typeof window !== "undefined"
			? localStorage.getItem(TIMELINE_AUTO_SCROLL_KEY) === "true"
			: false;

	const storedHoverActionsEnabled =
		typeof window !== "undefined"
			? localStorage.getItem(HOVER_ACTIONS_ENABLED_KEY) !== "false"
			: true;

	// Compact (single-line) notification rows; off by default.
	const storedCompactRows =
		typeof window !== "undefined" ? localStorage.getItem(COMPACT_ROWS_KEY) === "true" : false;

	const notificationsEnabled = writable<boolean>(storedEnabled);
	const compactRows = writable<boolean>(storedCompactRows);
	const faviconBadgeEnabled = writable<boolean>(storedFaviconBadgeEnabled);
	const timelineAutoScroll = writable<boolean>(storedTimelineAutoScroll);
	const hoverActionsEnabled = writable<boolean>(storedHoverActionsEnabled);

	// Persist to localStorage and notify service worker
	if (browser) {
		notificationsEnabled.subscribe((value) => {
			localStorage.setItem(NOTIFICATIONS_ENABLED_KEY, value.toString());

			// Notify service worker of setting change
			if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
				navigator.serviceWorker.controller.postMessage({
					type: "NOTIFICATION_SETTING_CHANGED",
					enabled: value,
				});
			}
		});

		faviconBadgeEnabled.subscribe((value) => {
			localStorage.setItem(FAVICON_BADGE_ENABLED_KEY, value.toString());
		});

		timelineAutoScroll.subscribe((value) => {
			localStorage.setItem(TIMELINE_AUTO_SCROLL_KEY, value.toString());
		});
		hoverActionsEnabled.subscribe((value) => {
			localStorage.setItem(HOVER_ACTIONS_ENABLED_KEY, value.toString());
		});
		compactRows.subscribe((value) => {
			localStorage.setItem(COMPACT_ROWS_KEY, value.toString());
		});
	}

	return {
		notificationsEnabled: notificationsEnabled as Writable<boolean>,
		faviconBadgeEnabled: faviconBadgeEnabled as Writable<boolean>,
		timelineAutoScroll: timelineAutoScroll as Writable<boolean>,
		hoverActionsEnabled: hoverActionsEnabled as Writable<boolean>,
		compactRows: compactRows as Writable<boolean>,
		syncFromStorage: () => {
			if (typeof window === "undefined") return;
			const newEnabled = localStorage.getItem(NOTIFICATIONS_ENABLED_KEY) !== "false";
			const newFaviconBadge = localStorage.getItem(FAVICON_BADGE_ENABLED_KEY) !== "false";
			const newAutoScroll = localStorage.getItem(TIMELINE_AUTO_SCROLL_KEY) === "true";
			const newHoverActions = localStorage.getItem(HOVER_ACTIONS_ENABLED_KEY) !== "false";
			if (newEnabled !== get(notificationsEnabled)) notificationsEnabled.set(newEnabled);
			if (newFaviconBadge !== get(faviconBadgeEnabled)) faviconBadgeEnabled.set(newFaviconBadge);
			if (newAutoScroll !== get(timelineAutoScroll)) timelineAutoScroll.set(newAutoScroll);
			if (newHoverActions !== get(hoverActionsEnabled)) {
				hoverActionsEnabled.set(newHoverActions);
			}
			const newCompactRows = localStorage.getItem(COMPACT_ROWS_KEY) === "true";
			if (newCompactRows !== get(compactRows)) compactRows.set(newCompactRows);
		},
		setEnabled: (enabled: boolean) => {
			notificationsEnabled.set(enabled);
		},
		setFaviconBadgeEnabled: (enabled: boolean) => {
			faviconBadgeEnabled.set(enabled);
		},
		setTimelineAutoScroll: (enabled: boolean) => {
			timelineAutoScroll.set(enabled);
		},
		setCompactRows: (enabled: boolean) => {
			compactRows.set(enabled);
		},
		setHoverActionsEnabled: (enabled: boolean) => {
			hoverActionsEnabled.set(enabled);
		},
		toggle: () => {
			notificationsEnabled.update((enabled) => !enabled);
		},
		toggleFaviconBadge: () => {
			faviconBadgeEnabled.update((enabled) => !enabled);
		},
		toggleTimelineAutoScroll: () => {
			timelineAutoScroll.update((enabled) => !enabled);
		},
		toggleHoverActions: () => {
			hoverActionsEnabled.update((enabled) => !enabled);
		},
	};
}

// Singleton instance
let notificationSettingsStoreInstance: ReturnType<typeof createNotificationSettingsStore> | null =
	null;

export function getNotificationSettingsStore() {
	if (!notificationSettingsStoreInstance) {
		notificationSettingsStoreInstance = createNotificationSettingsStore();
	}
	return notificationSettingsStoreInstance;
}

// Helper to check if notifications are enabled (for service worker)
export function isNotificationEnabled(): boolean {
	if (!browser) return true; // Default to enabled on server
	const stored = localStorage.getItem(NOTIFICATIONS_ENABLED_KEY);
	return stored !== "false"; // Default to true
}

// Helper to check if favicon badge is enabled
export function isFaviconBadgeEnabled(): boolean {
	if (!browser) return true; // Default to enabled on server
	const stored = localStorage.getItem(FAVICON_BADGE_ENABLED_KEY);
	return stored !== "false"; // Default to true
}

// Helper to check if timeline auto-scroll is enabled
export function isTimelineAutoScrollEnabled(): boolean {
	if (!browser) return false; // Default to disabled on server
	const stored = localStorage.getItem(TIMELINE_AUTO_SCROLL_KEY);
	return stored === "true"; // Default to false
}
