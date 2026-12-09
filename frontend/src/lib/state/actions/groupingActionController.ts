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

import { get } from "svelte/store";
import type { GroupingActions } from "../interfaces/groupingActions";
import type { DetailActions } from "../interfaces/detailActions";
import type { ControllerOptions } from "../interfaces/common";
import type { SharedHelpers } from "./sharedHelpers";
import type { NotificationStore } from "../../stores/notificationStore";
import type { KeyboardStore } from "../../stores/keyboardNavigationStore";
import type { UIStore } from "../../stores/uiStateStore";
import type { DetailStore } from "../../stores/detailViewStore";
import type { RepositoryGroupSummary } from "$lib/api/types";
import {
	GROUP_SHOW_MORE_STEP,
	MAX_GROUP_ITEMS,
	type ListGroupingStore,
} from "../../stores/listGroupingStore";

interface StoreCollection {
	notificationStore: NotificationStore;
	keyboardStore: KeyboardStore;
	uiStore: UIStore;
	detailStore: DetailStore;
}

/** One focusable entry of the grouped list: a section header, or a row (index into items). */
type OutlineEntry = { kind: "header"; repositoryId: number } | { kind: "row"; index: number };

/**
 * Grouping Action Controller
 *
 * Grouped, the list is one page holding each expanded section's newest notifications in group
 * order (see loadGroupedPage), so changing what a section shows is a refresh with new group
 * options. Keyboard focus is either a row (the keyboard store) or a section header (the
 * grouping store), never both.
 */
export function createGroupingActionController(
	stores: StoreCollection,
	grouping: ListGroupingStore,
	options: ControllerOptions,
	sharedHelpers: SharedHelpers,
	detailActions: Pick<DetailActions, "handleOpenInlineDetail">
): GroupingActions {
	const { notificationStore, keyboardStore, uiStore, detailStore } = stores;

	// Focusing a row (j/k, a click, auto-advance after an action) takes focus off any header.
	keyboardStore.keyboardFocusKey.subscribe((key) => {
		if (key !== null) {
			grouping.focusGroupHeader(null);
		}
	});

	function isRepositoryGroupingActive(): boolean {
		return get(grouping.groups) !== null;
	}

	function canNavigateRepositoryOutline(): boolean {
		// In single mode with a detail open the list is not on screen; j/k then move between
		// notifications as usual.
		const listVisible = get(uiStore.splitModeEnabled) || !get(detailStore.detailOpen);
		return isRepositoryGroupingActive() && listVisible;
	}

	function outline(): OutlineEntry[] {
		const groups = get(grouping.groups) ?? [];
		const items = get(notificationStore.pageData).items;
		const entries: OutlineEntry[] = [];
		for (const group of groups) {
			entries.push({ kind: "header", repositoryId: group.repository.id });
			if (group.collapsed) continue;
			items.forEach((item, index) => {
				if (item.repositoryId === group.repository.id) {
					entries.push({ kind: "row", index });
				}
			});
		}
		return entries;
	}

	/** Position of the focused header or row in the outline, or -1. */
	function focusPosition(entries: OutlineEntry[]): number {
		const header = get(grouping.focusedGroupId);
		if (header !== null) {
			return entries.findIndex((entry) => entry.kind === "header" && entry.repositoryId === header);
		}
		let index = get(keyboardStore.keyboardFocusIndex);
		if (index === null) {
			// Nothing focused but a notification is open (split view): continue from it.
			const detailId = get(detailStore.detailNotificationId);
			const items = get(notificationStore.pageData).items;
			const detailIndex = items.findIndex((item) => (item.githubId ?? item.id) === detailId);
			index = detailIndex === -1 ? null : detailIndex;
		}
		return index === null
			? -1
			: entries.findIndex((entry) => entry.kind === "row" && entry.index === index);
	}

	async function focusEntry(entry: OutlineEntry): Promise<void> {
		if (entry.kind === "header") {
			keyboardStore.resetFocus();
			grouping.focusGroupHeader(entry.repositoryId);
			return;
		}
		grouping.focusGroupHeader(null);
		keyboardStore.focusAt(entry.index);
		if (get(uiStore.splitModeEnabled) || get(detailStore.detailOpen)) {
			const notification = get(notificationStore.pageData).items[entry.index];
			if (notification) {
				await detailActions.handleOpenInlineDetail(notification);
			}
		}
	}

	async function toggleRepositoryGrouping(): Promise<void> {
		grouping.setEnabled(!grouping.isEnabled());

		// Grouping has no pages. Coming from page 2+, drop ?page= so the reload starts at the
		// top (the route loader picks the mode); otherwise a refresh is enough.
		if (typeof window !== "undefined" && options.navigateToUrl) {
			const url = new URL(window.location.href);
			if (url.searchParams.has("page")) {
				url.searchParams.delete("page");
				await options.navigateToUrl(url.pathname + url.search, { replace: true });
				return;
			}
		}
		await sharedHelpers.refresh();
	}

	async function setRepositoryGroupCollapsed(
		repositoryId: number,
		collapsed: boolean
	): Promise<void> {
		grouping.setCollapsed([repositoryId], collapsed);
		await sharedHelpers.refresh();
	}

	async function setAllRepositoryGroupsCollapsed(collapsed: boolean): Promise<void> {
		const groups = get(grouping.groups);
		if (!groups || groups.length === 0) return;
		if (collapsed) {
			// Keep focus in the outline: a focused row's section header takes it over.
			const focused = get(keyboardStore.focusedNotification);
			if (focused?.repositoryId !== undefined) {
				await focusEntry({ kind: "header", repositoryId: focused.repositoryId });
			}
		}
		grouping.setCollapsed(
			groups.map((group) => group.repository.id),
			collapsed
		);
		await sharedHelpers.refresh();
	}

	async function showMoreInRepositoryGroup(repositoryId: number): Promise<void> {
		const shown = get(notificationStore.pageData).items.filter(
			(item) => item.repositoryId === repositoryId
		).length;
		// Step from what was last requested, so pressing + again before the refresh lands
		// still loads another step.
		const base = Math.max(shown, grouping.groupLimit(repositoryId) ?? 0);
		grouping.setGroupLimit(repositoryId, Math.min(base + GROUP_SHOW_MORE_STEP, MAX_GROUP_ITEMS));
		await sharedHelpers.refresh();
	}

	function focusedRepositoryGroup(): RepositoryGroupSummary | null {
		const groups = get(grouping.groups);
		if (!groups) return null;
		const repositoryId =
			get(grouping.focusedGroupId) ?? get(keyboardStore.focusedNotification)?.repositoryId;
		return groups.find((group) => group.repository.id === repositoryId) ?? null;
	}

	function focusRepositoryGroupHeader(repositoryId: number | null): void {
		if (repositoryId !== null) {
			keyboardStore.resetFocus();
		}
		grouping.focusGroupHeader(repositoryId);
	}

	async function moveRepositoryOutlineFocus(direction: 1 | -1): Promise<boolean> {
		const entries = outline();
		if (entries.length === 0) return false;
		const position = focusPosition(entries);
		const target =
			position === -1
				? direction > 0
					? entries[0]
					: entries[entries.length - 1]
				: entries[position + direction];
		if (!target) return false;
		await focusEntry(target);
		return true;
	}

	async function focusAdjacentRepositoryGroup(direction: 1 | -1): Promise<boolean> {
		const entries = outline();
		const position = focusPosition(entries);
		const headers = entries
			.map((entry, index) => ({ entry, index }))
			.filter(({ entry }) => entry.kind === "header");
		const target =
			direction > 0
				? headers.find(({ index }) => index > position)
				: [...headers].reverse().find(({ index }) => position === -1 || index < position);
		if (!target) return false;
		await focusEntry(target.entry);
		return true;
	}

	async function collapseFocusedRepositoryGroup(): Promise<boolean> {
		if (!canNavigateRepositoryOutline()) return false;
		const header = get(grouping.focusedGroupId);
		if (header !== null) {
			const group = get(grouping.groups)?.find((g) => g.repository.id === header);
			if (group && !group.collapsed) {
				await setRepositoryGroupCollapsed(header, true);
			}
			return true;
		}
		const focused = get(keyboardStore.focusedNotification);
		if (focused?.repositoryId === undefined) return false;
		await focusEntry({ kind: "header", repositoryId: focused.repositoryId });
		await setRepositoryGroupCollapsed(focused.repositoryId, true);
		return true;
	}

	async function expandFocusedRepositoryGroup(): Promise<boolean> {
		if (!canNavigateRepositoryOutline()) return false;
		const header = get(grouping.focusedGroupId);
		if (header === null) return false;
		const group = get(grouping.groups)?.find((g) => g.repository.id === header);
		if (!group) return false;
		if (group.collapsed) {
			await setRepositoryGroupCollapsed(header, false);
			return true;
		}
		// Already expanded: step into the section, like a tree view.
		const entries = outline();
		const next = entries[focusPosition(entries) + 1];
		if (next?.kind === "row") {
			await focusEntry(next);
		}
		return true;
	}

	return {
		isRepositoryGroupingActive,
		canNavigateRepositoryOutline,
		toggleRepositoryGrouping,
		setRepositoryGroupCollapsed,
		setAllRepositoryGroupsCollapsed,
		showMoreInRepositoryGroup,
		focusedRepositoryGroup,
		focusRepositoryGroupHeader,
		moveRepositoryOutlineFocus,
		focusAdjacentRepositoryGroup,
		collapseFocusedRepositoryGroup,
		expandFocusedRepositoryGroup,
	};
}
