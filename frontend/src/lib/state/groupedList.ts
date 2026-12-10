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
import { browser } from "$app/environment";
import { fetchGroupedNotifications } from "$lib/api/notifications";
import type { Notification, NotificationPage, RepositoryGroupSummary } from "$lib/api/types";
import {
	DEFAULT_GROUP_ITEMS,
	getListGroupingStore,
	groupScope,
	MAX_GROUP_ITEMS,
} from "$lib/stores/listGroupingStore";
import { getRepositoryPinsStore } from "$lib/stores/repositoryPinsStore";

/**
 * Rows a section is waiting to get back. Dismissing a row removes it at once, and the refresh
 * that follows loads the section's next notification into the freed slot. While that is in
 * flight the list holds the slot with a placeholder, so the sections below don't jump up and
 * back down. Only sections with more notifications than they show get refilled.
 */
export function pendingRefills(
	group: Pick<RepositoryGroupSummary, "collapsed" | "total" | "shown">,
	shownNow: number
): number {
	if (group.collapsed || group.total <= group.shown) return 0;
	return Math.max(0, group.shown - shownNow);
}

/**
 * Whether a section offers "Show more": it is expanded and has more notifications than it
 * last loaded, up to the per-section maximum. Counted against what the section last loaded,
 * so it does not flicker while a dismissed row is being refilled.
 */
export function hasMoreToShow(
	group: Pick<RepositoryGroupSummary, "collapsed" | "total" | "shown">
): boolean {
	return !group.collapsed && Math.min(group.total, MAX_GROUP_ITEMS) > group.shown;
}

/** A place in one section of a grouped list: the section's repository and a row index in it. */
export interface SectionSlot {
	repositoryId: number;
	position: number;
}

/**
 * Where the refresh will put a replacement for a notification about to be dismissed, if it is
 * the last row its section shows and the section has more. Without this, the next row of the
 * list, the first row of the following section, would take its place. Null when the section
 * has nothing more to load or the row is not its last one (the next row of the section then
 * takes its place at once), and when the list is not grouped.
 */
export function sectionRefillSlot(
	groups: readonly RepositoryGroupSummary[] | null,
	items: readonly Notification[],
	key: string
): SectionSlot | null {
	if (!groups) return null;
	const item = items.find((n) => (n.githubId ?? n.id) === key);
	if (!item) return null;
	const group = groups.find((g) => g.repository.id === item.repositoryId);
	if (!group || pendingRefills(group, 0) === 0) return null;
	const sectionItems = items.filter((n) => n.repositoryId === item.repositoryId);
	const position = sectionItems.indexOf(item);
	return position === sectionItems.length - 1
		? { repositoryId: item.repositoryId, position }
		: null;
}

/** The notification at a slot of a grouped list, or null when that section has no such row. */
export function notificationInSlot(
	items: readonly Notification[],
	slot: SectionSlot
): Notification | null {
	return items.filter((n) => n.repositoryId === slot.repositoryId)[slot.position] ?? null;
}

export interface GroupedPage {
	page: NotificationPage;
	groups: RepositoryGroupSummary[];
	/** What the groups were loaded for; pass it to setGroups with them. */
	scope: string;
	/** The section opened to show `reveal`, if any; pass it to rememberRevealedSection. */
	revealed: RevealedSection | null;
}

/** A section the server opened to show a notification being opened, and how far. */
export interface RevealedSection {
	repositoryId: number;
	shown: number;
}

/**
 * Keep a revealed section that way in its view: open, and showing down to the notification,
 * so the next refresh doesn't take the row away again. Call it once the list it came with is
 * the one on screen (a superseded load must not change what is remembered).
 */
export function rememberRevealedSection(revealed: RevealedSection | null, viewKey: string): void {
	if (!revealed) return;
	const grouping = getListGroupingStore();
	grouping.setCollapsed([revealed.repositoryId], false, viewKey);
	// Only a reveal past the section's usual rows needs a limit; a small section must not get
	// one below the default, or it would stay that short as it grows.
	const usual = Math.max(
		DEFAULT_GROUP_ITEMS,
		grouping.groupLimit(revealed.repositoryId, viewKey) ?? 0
	);
	if (revealed.shown > usual) {
		grouping.setGroupLimit(revealed.repositoryId, revealed.shown, viewKey);
	}
}

// The page loader reveals the notification in the URL only on the first load in this window
// (a link, a reload). Later loads keep ?id= for the open notification while the repository
// filter, the query or the views change, and revealing it again would reopen a section the
// user has since collapsed. Opening a notification in the app needs no reveal (its row was on
// screen), and a desktop-notification click reveals through ensureNotificationVisible.
let initialRevealTaken = false;

/** The notification for the page loader to reveal: `id` the first time, then null. */
export function takeInitialReveal(id: string | null): string | null {
	if (initialRevealTaken) return null;
	initialRevealTaken = true;
	return id;
}

/**
 * Whether a list grouped by repository shows repository sections. With exactly one repository
 * selected it is focused on that repository instead: its notifications as a plain, paged list
 * (still in compact rows, under a bar saying which repository it is focused on), rather than a
 * single section of a few rows.
 */
export function showsRepositorySections(
	groupingEnabled: boolean,
	repositoryIds: readonly number[]
): boolean {
	return groupingEnabled && repositoryIds.length !== 1;
}

/** Grouped by repository and focused on one: a paged list that always uses compact rows. */
export function focusesOneRepository(
	groupingEnabled: boolean,
	repositoryIds: readonly number[]
): boolean {
	return groupingEnabled && repositoryIds.length === 1;
}

/**
 * Load a view's list grouped by repository, as one flat page plus group headers. `reveal` is a
 * notification being opened: its section is opened down to it (see fetchGroupedNotifications).
 *
 * The page's items are the loaded notifications in group order, so everything built on a
 * single list (j/k, auto-advance after archive, selection, the reading pane) works unchanged.
 * The page size covers the whole result, so it is always a single page: there is nothing to
 * page through, and moving past the last row never tries to load page 2.
 */
export async function loadGroupedPage(
	query: string,
	repositoryIds: readonly number[],
	viewKey: string,
	fetchImpl?: typeof fetch,
	reveal: string | null = null
): Promise<GroupedPage> {
	const grouping = getListGroupingStore();
	const { collapsedIds, expandedIds, limits } = grouping.requestOptions(viewKey);
	const pinnedIds = browser ? get(getRepositoryPinsStore().pinnedRepositoryIds) : [];
	const scope = groupScope(query, repositoryIds);
	// Sections keep their places across refreshes, so the section being worked in never moves;
	// the server places other sections by activity, and a new query or filter starts from
	// activity order.
	const previousOrder = grouping.onScreenOrder(viewKey, scope) ?? [];
	const result = await fetchGroupedNotifications(
		{ query, repositoryIds, pinnedIds, previousOrder, collapsedIds, expandedIds, limits, reveal },
		fetchImpl
	);
	const groups = result.groups;
	const revealedGroup = groups.find((group) => group.repository.id === result.revealedRepositoryId);
	const items = groups.flatMap((group) => group.notifications);
	return {
		page: { items, total: result.total, page: 1, pageSize: Math.max(result.total, 1) },
		groups: groups.map(({ notifications, ...summary }) => ({
			...summary,
			shown: notifications.length,
			loadedUnread: notifications.filter((notification) => !notification.isRead).length,
			pinned: pinnedIds.includes(summary.repository.id),
		})),
		scope,
		revealed: revealedGroup
			? {
					repositoryId: revealedGroup.repository.id,
					shown: revealedGroup.notifications.length,
				}
			: null,
	};
}
