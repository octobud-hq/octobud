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
import type { Notification, RepositoryGroupSummary } from "$lib/api/types";
import {
	GROUP_SHOW_MORE_STEP,
	MAX_GROUP_ITEMS,
	type ListGroupingStore,
} from "../../stores/listGroupingStore";
import { hasMoreToShow } from "../groupedList";
import { updateViewSettings } from "$lib/api/views";
import { toastStore } from "$lib/stores/toastStore";

interface StoreCollection {
	notificationStore: NotificationStore;
	keyboardStore: KeyboardStore;
	uiStore: UIStore;
	detailStore: DetailStore;
}

/**
 * One focusable entry of the grouped list: a section header, a row (index into items), or a
 * section's "Show more" button, after its rows.
 */
type OutlineEntry =
	| { kind: "header"; repositoryId: number }
	| { kind: "row"; index: number }
	| { kind: "more"; repositoryId: number };

const keyOf = (notification: Notification) => notification.githubId ?? notification.id;

/**
 * Grouping Action Controller
 *
 * Grouped, the list is one page holding each expanded section's newest notifications in group
 * order (see loadGroupedPage), so changing what a section shows is a refresh with new group
 * options. Keyboard focus is on one of a row (the keyboard store), a section header or a
 * section's "Show more" (the grouping store), never more than one.
 */
export function createGroupingActionController(
	stores: StoreCollection,
	grouping: ListGroupingStore,
	options: ControllerOptions,
	sharedHelpers: SharedHelpers,
	detailActions: Pick<DetailActions, "handleOpenInlineDetail">,
	/** The key the view on screen's settings are stored under (null before a view loads). */
	currentViewKey: () => string | null = () => null
): GroupingActions {
	const { notificationStore, keyboardStore, uiStore, detailStore } = stores;

	// Focusing a row (j/k, a click, auto-advance after an action) takes focus off any header or
	// "Show more".
	keyboardStore.keyboardFocusKey.subscribe((key) => {
		if (key !== null) {
			grouping.focusGroupHeader(null);
		}
	});

	// Sections whose "Show more" was activated from the keyboard and is still loading; focus
	// moves on to what it loads once it lands (see showMoreInRepositoryGroup).
	const showMoreLoading = new Set<number>();

	// A focused "Show more" can go away under the focus: a refresh found nothing more to show,
	// or the section was collapsed. Focus then moves to the end of the section, so it stays
	// visible and j/k carry on from there.
	grouping.groups.subscribe((groups) => {
		const repositoryId = get(grouping.focusedShowMoreId);
		if (repositoryId === null || showMoreLoading.has(repositoryId)) return;
		const group = groups?.find((g) => g.repository.id === repositoryId);
		if (group && !hasMoreToShow(group)) {
			void focusEntry(lastEntryOfSection(outline(), repositoryId), { openDetail: false });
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
			if (hasMoreToShow(group)) {
				entries.push({ kind: "more", repositoryId: group.repository.id });
			}
		}
		return entries;
	}

	/** A section's last row in the outline, or its header if it shows none. */
	function lastEntryOfSection(entries: OutlineEntry[], repositoryId: number): OutlineEntry {
		const items = get(notificationStore.pageData).items;
		const rows = entries.filter(
			(entry) => entry.kind === "row" && items[entry.index]?.repositoryId === repositoryId
		);
		return rows[rows.length - 1] ?? { kind: "header", repositoryId };
	}

	/** Position of the focused header, row or "Show more" in the outline, or -1. */
	function focusPosition(entries: OutlineEntry[]): number {
		const header = get(grouping.focusedGroupId);
		if (header !== null) {
			return entries.findIndex((entry) => entry.kind === "header" && entry.repositoryId === header);
		}
		const showMore = get(grouping.focusedShowMoreId);
		if (showMore !== null) {
			return entries.findIndex((entry) => entry.kind === "more" && entry.repositoryId === showMore);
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

	/**
	 * Give an outline entry keyboard focus. Landing on a row opens it when the reading pane is
	 * showing (as j/k do), unless `openDetail` is false: focus moved for the user rather than
	 * by them shouldn't change what they are reading.
	 */
	async function focusEntry(entry: OutlineEntry, { openDetail = true } = {}): Promise<void> {
		if (entry.kind === "header") {
			keyboardStore.resetFocus();
			grouping.focusGroupHeader(entry.repositoryId);
			return;
		}
		if (entry.kind === "more") {
			keyboardStore.resetFocus();
			grouping.focusShowMore(entry.repositoryId);
			return;
		}
		grouping.focusGroupHeader(null);
		keyboardStore.focusAt(entry.index);
		if (openDetail && (get(uiStore.splitModeEnabled) || get(detailStore.detailOpen))) {
			const notification = get(notificationStore.pageData).items[entry.index];
			if (notification) {
				await detailActions.handleOpenInlineDetail(notification);
			}
		}
	}

	// How many times each view's grouping was toggled: only the latest toggle of a view settles
	// what it left pending, so a quick second toggle isn't undone by the first one finishing.
	const toggleCounts = new Map<string, number>();

	/**
	 * Group the view on screen by repository, or stop. It's the view's own setting, saved with
	 * the view: the toggle answers at once, and the list follows once it is saved.
	 */
	async function toggleRepositoryGrouping(): Promise<void> {
		const grouped = !grouping.isEnabled();
		grouping.setViewGrouping(grouped);
		const viewKey = currentViewKey();
		if (!viewKey) {
			await sharedHelpers.refresh();
			return;
		}

		const toggle = (toggleCounts.get(viewKey) ?? 0) + 1;
		toggleCounts.set(viewKey, toggle);
		const isLatestToggle = () => toggleCounts.get(viewKey) === toggle;
		// The user may move to another view while the setting saves
		const stillOnView = () => currentViewKey() === viewKey;

		// Until the views are reloaded, loads of this view use the new setting (see groupingFor)
		grouping.setPendingGrouping(viewKey, grouped);
		try {
			await updateViewSettings(viewKey, { groupByRepository: grouped });
		} catch (error) {
			console.error("Failed to save the view's grouping", error);
			toastStore.error("Couldn't save grouping for this view");
			if (isLatestToggle()) {
				grouping.setPendingGrouping(viewKey, null);
				if (stillOnView()) {
					grouping.setViewGrouping(!grouped);
					// A refresh while the save was in flight may have shown the list in the new mode
					void sharedHelpers.refresh();
				}
			}
			return;
		}

		try {
			await reloadWithViews(stillOnView());
		} catch (error) {
			// The setting is saved; the pending value keeps this view's loads right meanwhile
			console.error("Failed to reload after saving the view's grouping", error);
			return;
		}
		if (isLatestToggle()) grouping.setPendingGrouping(viewKey, null);
	}

	/**
	 * Reload the views (which carry the saved setting) and with them the list, in its new mode.
	 * Grouping has no pages, and a list focused on one repository changes page size with it
	 * (always compact rows while grouped), so coming from page 2+ the reload starts at the top.
	 * When the user has moved to another view meanwhile, only the views are reloaded: that view
	 * keeps its page.
	 */
	async function reloadWithViews(onToggledView: boolean): Promise<void> {
		if (!onToggledView) {
			await options.invalidateViews?.();
			return;
		}
		if (typeof window !== "undefined" && options.navigateToUrl) {
			const url = new URL(window.location.href);
			if (url.searchParams.has("page")) {
				url.searchParams.delete("page");
				await options.navigateToUrl(url.pathname + url.search, {
					replace: true,
					invalidateViews: true,
				});
				return;
			}
		}
		if (options.invalidateViews) {
			await options.invalidateViews();
			return;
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
			// Keep focus in the outline: the section header of a focused row or "Show more" takes
			// it over.
			const section = focusedSectionBelowHeader();
			if (section !== null) {
				await focusEntry({ kind: "header", repositoryId: section });
			}
		}
		grouping.setCollapsed(
			groups.map((group) => group.repository.id),
			collapsed
		);
		await sharedHelpers.refresh();
	}

	async function showMoreInRepositoryGroup(repositoryId: number): Promise<void> {
		const sectionRows = () =>
			get(notificationStore.pageData).items.filter((item) => item.repositoryId === repositoryId);
		const before = sectionRows();
		// Step from what was last requested, so pressing + again before the refresh lands
		// still loads another step.
		const base = Math.max(before.length, grouping.groupLimit(repositoryId) ?? 0);
		grouping.setGroupLimit(repositoryId, Math.min(base + GROUP_SHOW_MORE_STEP, MAX_GROUP_ITEMS));

		// Activated on the section's "Show more" (Enter, or +): once the rows land, focus moves
		// on to the first one it loaded, as if j had stepped past the button into them.
		const fromShowMore = get(grouping.focusedShowMoreId) === repositoryId;
		if (fromShowMore) showMoreLoading.add(repositoryId);
		try {
			await sharedHelpers.refresh();
		} finally {
			if (fromShowMore) showMoreLoading.delete(repositoryId);
		}
		// Focus the user moved while it loaded stays where they put it.
		if (!fromShowMore || get(grouping.focusedShowMoreId) !== repositoryId) return;

		const after = sectionRows();
		const last = before[before.length - 1];
		const lastIndex = last ? after.findIndex((n) => keyOf(n) === keyOf(last)) : -1;
		const next = after[lastIndex === -1 ? before.length : lastIndex + 1];
		if (next) {
			await focusEntry({ kind: "row", index: get(notificationStore.pageData).items.indexOf(next) });
			return;
		}
		// Nothing new arrived (the section shrank meanwhile, or a newer refresh replaced this
		// one): focus stays on "Show more" if it is still there, else moves to the section's end.
		const entries = outline();
		if (!entries.some((entry) => entry.kind === "more" && entry.repositoryId === repositoryId)) {
			await focusEntry(lastEntryOfSection(entries, repositoryId), { openDetail: false });
		}
	}

	/** The section of a focused row or "Show more", or null (a header or nothing is focused). */
	function focusedSectionBelowHeader(): number | null {
		return (
			get(grouping.focusedShowMoreId) ??
			get(keyboardStore.focusedNotification)?.repositoryId ??
			null
		);
	}

	function focusedRepositoryGroup(): RepositoryGroupSummary | null {
		const groups = get(grouping.groups);
		if (!groups) return null;
		const repositoryId = get(grouping.focusedGroupId) ?? focusedSectionBelowHeader();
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
		// On a row or "Show more": collapse its section and move to the header.
		const section = focusedSectionBelowHeader();
		if (section === null) return false;
		await focusEntry({ kind: "header", repositoryId: section });
		await setRepositoryGroupCollapsed(section, true);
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
