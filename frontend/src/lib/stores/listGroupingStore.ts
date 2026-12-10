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

import { writable, get, type Readable } from "svelte/store";
import { browser } from "$app/environment";
import type { RepositoryGroupSummary } from "$lib/api/types";

const GROUPING_KEY = "octobud:list:grouping";

/** How many notifications a group shows before "Show more" (the API's default perGroup). */
export const DEFAULT_GROUP_ITEMS = 5;
/** How many more notifications "Show more" loads into a group. */
export const GROUP_SHOW_MORE_STEP = 10;
/** Most notifications a group loads (the API's per-group maximum). */
export const MAX_GROUP_ITEMS = 200;
/** Most explicit collapse/expand choices kept per view; the oldest are dropped beyond this. */
const MAX_REMEMBERED_CHOICES = 300;
/** Most views whose choices are kept; the least recently changed are dropped beyond this. */
const MAX_REMEMBERED_VIEWS = 100;

/** The repositories the user collapsed or expanded in one view. */
export interface ViewSectionChoices {
	collapsed: number[];
	expanded: number[];
}

/**
 * For each view, the repositories the user collapsed or expanded there. Views are keyed like
 * the view repository defaults: a custom view by id, a tag view by "tag-<id>", a built-in view
 * by slug. (Whether a view is grouped at all is one of its settings, stored on the server.)
 */
export interface GroupingPrefs {
	views: Record<string, ViewSectionChoices>;
}

export interface GroupRequestOptions {
	collapsedIds: number[];
	expandedIds: number[];
	limits: Record<number, number>;
}

const DEFAULT_PREFS: GroupingPrefs = { views: {} };
const NO_CHOICES: ViewSectionChoices = { collapsed: [], expanded: [] };

function isIdList(value: unknown): value is number[] {
	return Array.isArray(value) && value.every((id) => Number.isInteger(id) && id > 0);
}

function readViews(value: unknown): Record<string, ViewSectionChoices> {
	if (!value || typeof value !== "object" || Array.isArray(value)) return {};
	const views: Record<string, ViewSectionChoices> = {};
	for (const [key, choices] of Object.entries(value as Record<string, unknown>)) {
		if (!choices || typeof choices !== "object") continue;
		const { collapsed, expanded } = choices as Partial<ViewSectionChoices>;
		views[key] = {
			collapsed: isIdList(collapsed) ? collapsed : [],
			expanded: isIdList(expanded) ? expanded : [],
		};
	}
	return views;
}

/** Read stored preferences, falling back to the defaults for anything malformed. */
export function readGroupingPrefs(storage: Pick<Storage, "getItem">): GroupingPrefs {
	try {
		const raw = storage.getItem(GROUPING_KEY);
		if (!raw) return { ...DEFAULT_PREFS };
		const parsed = JSON.parse(raw) as Partial<GroupingPrefs> | null;
		if (!parsed || typeof parsed !== "object") {
			return { ...DEFAULT_PREFS };
		}
		// Choices from before they were kept per view (top-level collapsed/expanded) are dropped,
		// and so is the global on/off from before grouping was a per-view setting
		return { views: readViews(parsed.views) };
	} catch {
		return { ...DEFAULT_PREFS };
	}
}

/**
 * "Group by repository" state. Whether a view is grouped is one of the view's settings, stored
 * on the server with the view (a PR view grouped, the inbox a flat list); `enabled` is the
 * setting of the view on screen. What a section shows is progress through one list, so it is
 * kept per view in this browser: a repository collapsed in one view stays expanded in another,
 * and how far a group was expanded with "Show more" lasts until it is collapsed, for the session
 * only. A view opened with an ad-hoc query shares its view's setting and choices. (Pins say
 * which repositories matter, not where you are in a list, and are global: see
 * repositoryPinsStore.)
 *
 * `groups` holds the section headers of the list on screen (null when it is not grouped).
 * In grouped mode j/k move through each section's header, its rows and its "Show more"
 * button; `focusedGroupId` is the section whose header has keyboard focus, and
 * `focusedShowMoreId` the section whose "Show more" has it. At most one of them is set, and
 * neither while a row has focus.
 */
export function createListGroupingStore(storage: Storage | null = browser ? localStorage : null) {
	const prefs = writable<GroupingPrefs>(
		storage ? readGroupingPrefs(storage) : { ...DEFAULT_PREFS }
	);
	const groups = writable<RepositoryGroupSummary[] | null>(null);
	const focusedGroupId = writable<number | null>(null);
	const focusedShowMoreId = writable<number | null>(null);
	let groupsViewKey: string | null = null;
	let groupsScope: string | null = null;
	// Show-more limits by view, then by repository (this session only)
	const limits = new Map<string, Map<number, number>>();

	/** The view whose groups are on screen: what collapse and Show more apply to by default. */
	function currentViewKey(): string {
		return groupsViewKey ?? "";
	}

	function viewLimits(viewKey: string): Map<number, number> {
		let forView = limits.get(viewKey);
		if (!forView) {
			forView = new Map();
			limits.set(viewKey, forView);
		}
		return forView;
	}

	if (storage) {
		prefs.subscribe((value) => {
			try {
				storage.setItem(GROUPING_KEY, JSON.stringify(value));
			} catch {
				// Storage may be unavailable (private mode, quota); preferences then last for the session
			}
		});
	}

	// The grouping setting of the view on screen, and settings changed here that the views the
	// route loader reads (the server's copy) may not show yet
	const enabled = writable(false);
	const pendingGrouping = new Map<string, boolean>();

	/** Whether the view on screen is grouped by repository. */
	function isEnabled(): boolean {
		return get(enabled);
	}

	/** Record the grouping setting of the view now on screen. */
	function setViewGrouping(grouped: boolean): void {
		enabled.set(grouped);
	}

	/**
	 * A view's grouping setting: `stored` (from the view, as loaded), unless it was just changed
	 * here and the views haven't been reloaded since.
	 */
	function groupingFor(viewKey: string, stored: boolean): boolean {
		return pendingGrouping.get(viewKey) ?? stored;
	}

	/** Mark a view's grouping as changed here (null: the views loaded since show it). */
	function setPendingGrouping(viewKey: string, grouped: boolean | null): void {
		if (grouped === null) pendingGrouping.delete(viewKey);
		else pendingGrouping.set(viewKey, grouped);
	}

	/**
	 * Record explicit collapse or expand choices in a view (by default the one on screen), which
	 * override the server's default there. Collapsing also forgets how far "Show more" expanded
	 * the group, so it comes back with its newest few: collapse and expand is how a long section
	 * gets short again.
	 */
	function setCollapsed(
		repositoryIds: readonly number[],
		collapsed: boolean,
		viewKey: string = currentViewKey()
	): void {
		const changed = new Set(repositoryIds);
		if (collapsed) {
			const forView = limits.get(viewKey);
			for (const id of changed) forView?.delete(id);
		}
		prefs.update((current) => {
			const choices = current.views[viewKey] ?? NO_CHOICES;
			const without = (ids: number[]) => ids.filter((id) => !changed.has(id));
			// Keep only the most recent choices, so the lists (sent with every grouped request)
			// stay bounded however many repositories get collapsed or expanded over time.
			const recent = (ids: number[]) => ids.slice(-MAX_REMEMBERED_CHOICES);
			const updated: ViewSectionChoices = {
				collapsed: recent(
					collapsed ? [...without(choices.collapsed), ...changed] : without(choices.collapsed)
				),
				expanded: recent(
					collapsed ? without(choices.expanded) : [...without(choices.expanded), ...changed]
				),
			};
			// The view just changed moves to the end; the least recently changed views beyond
			// the limit are forgotten (views get deleted, and tags renamed into new keys).
			const views = Object.entries(current.views).filter(([key]) => key !== viewKey);
			views.push([viewKey, updated]);
			return {
				...current,
				views: Object.fromEntries(views.slice(-MAX_REMEMBERED_VIEWS)),
			};
		});
	}

	/** Load `count` notifications into a group from now on (this session), in a view. */
	function setGroupLimit(
		repositoryId: number,
		count: number,
		viewKey: string = currentViewKey()
	): void {
		viewLimits(viewKey).set(repositoryId, count);
	}

	/** The limit requested for a group with "Show more" in a view, if any. */
	function groupLimit(
		repositoryId: number,
		viewKey: string = currentViewKey()
	): number | undefined {
		return limits.get(viewKey)?.get(repositoryId);
	}

	/**
	 * Record the groups now on screen, with the view and the scope (query and repository
	 * filter, see groupScope) they were loaded for. Null groups: the list is not grouped.
	 */
	function setGroups(
		value: RepositoryGroupSummary[] | null,
		viewKey: string | null = null,
		scope: string | null = null
	): void {
		groupsViewKey = value === null ? null : viewKey;
		groupsScope = value === null ? null : scope;
		groups.set(value);
		// A focused header or "Show more" whose group is gone (or grouping turned off) loses focus.
		for (const focus of [focusedGroupId, focusedShowMoreId]) {
			const focused = get(focus);
			if (focused !== null && !value?.some((group) => group.repository.id === focused)) {
				focus.set(null);
			}
		}
	}

	/** Give a section header keyboard focus; null takes focus off headers and "Show more". */
	function focusGroupHeader(repositoryId: number | null): void {
		focusedShowMoreId.set(null);
		focusedGroupId.set(repositoryId);
	}

	/** Give a section's "Show more" keyboard focus (null clears it). */
	function focusShowMore(repositoryId: number | null): void {
		if (repositoryId !== null) focusedGroupId.set(null);
		focusedShowMoreId.set(repositoryId);
	}

	/**
	 * Repository IDs of the unpinned groups on screen, in order, if they were loaded for this
	 * view and scope. Pinned groups are left out: they lead the list in pin order anyway, and a
	 * group unpinned since then should drop back to its place by activity rather than keep its
	 * spot at the top.
	 */
	function onScreenOrder(viewKey: string, scope: string): number[] | null {
		const current = get(groups);
		if (current === null || groupsViewKey !== viewKey || groupsScope !== scope) return null;
		return current.filter((group) => !group.pinned).map((group) => group.repository.id);
	}

	/** What a grouped request for a view sends: its collapse choices and Show-more limits. */
	function requestOptions(viewKey: string = currentViewKey()): GroupRequestOptions {
		const choices = get(prefs).views[viewKey] ?? NO_CHOICES;
		return {
			collapsedIds: choices.collapsed,
			expandedIds: choices.expanded,
			limits: Object.fromEntries(limits.get(viewKey) ?? []),
		};
	}

	return {
		groups: groups as Readable<RepositoryGroupSummary[] | null>,
		/** The grouping setting of the view on screen, which the toolbar toggle reflects. */
		enabled: enabled as Readable<boolean>,
		focusedGroupId: focusedGroupId as Readable<number | null>,
		focusedShowMoreId: focusedShowMoreId as Readable<number | null>,
		focusGroupHeader,
		focusShowMore,
		setGroups,
		onScreenOrder,
		isEnabled,
		setViewGrouping,
		groupingFor,
		setPendingGrouping,
		setCollapsed,
		setGroupLimit,
		groupLimit,
		requestOptions,
		currentViewKey,
	};
}

export type ListGroupingStore = ReturnType<typeof createListGroupingStore>;

/** Identifies what a grouped list shows: its query and repository filter. */
export function groupScope(query: string, repositoryIds: readonly number[]): string {
	return `${query}\u0000${[...repositoryIds].sort((a, b) => a - b).join(",")}`;
}

let instance: ListGroupingStore | null = null;

/** Shared singleton: the route loader, refreshes and the list all read the same preferences. */
export function getListGroupingStore(): ListGroupingStore {
	if (!instance) {
		instance = createListGroupingStore();
	}
	return instance;
}
