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

import { writable, derived, get, type Readable } from "svelte/store";
import { browser } from "$app/environment";
import type { RepositoryGroupSummary } from "$lib/api/types";

const GROUPING_KEY = "octobud:list:grouping";

/** How many more notifications "Show more" loads into a group. */
export const GROUP_SHOW_MORE_STEP = 10;
/** Most notifications a group loads (the API's per-group maximum). */
export const MAX_GROUP_ITEMS = 200;
/** Most explicit collapse/expand choices kept; the oldest are dropped beyond this. */
const MAX_REMEMBERED_CHOICES = 300;

/** The grouping preference: on or off, plus the repositories the user collapsed or expanded. */
export interface GroupingPrefs {
	enabled: boolean;
	collapsed: number[];
	expanded: number[];
}

export interface GroupRequestOptions {
	collapsedIds: number[];
	expandedIds: number[];
	limits: Record<number, number>;
}

const DEFAULT_PREFS: GroupingPrefs = { enabled: false, collapsed: [], expanded: [] };

function isIdList(value: unknown): value is number[] {
	return Array.isArray(value) && value.every((id) => Number.isInteger(id) && id > 0);
}

/** Read stored preferences, falling back to the defaults for anything malformed. */
export function readGroupingPrefs(storage: Pick<Storage, "getItem">): GroupingPrefs {
	try {
		const raw = storage.getItem(GROUPING_KEY);
		if (!raw) return { ...DEFAULT_PREFS };
		const parsed = JSON.parse(raw) as Partial<GroupingPrefs> | null;
		if (!parsed || typeof parsed !== "object" || typeof parsed.enabled !== "boolean") {
			return { ...DEFAULT_PREFS };
		}
		return {
			enabled: parsed.enabled,
			collapsed: isIdList(parsed.collapsed) ? parsed.collapsed : [],
			expanded: isIdList(parsed.expanded) ? parsed.expanded : [],
		};
	} catch {
		return { ...DEFAULT_PREFS };
	}
}

/**
 * "Group by repository" preferences. Like split view, grouping is a global, per-browser
 * display preference: it follows you across views, while the view and the repository
 * selection decide what the list contains. A repository you collapse stays collapsed in every
 * view; how far a group was expanded with "Show more" lasts until it is collapsed, for the
 * session only.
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
	const limits = new Map<number, number>();

	if (storage) {
		prefs.subscribe((value) => {
			try {
				storage.setItem(GROUPING_KEY, JSON.stringify(value));
			} catch {
				// Storage may be unavailable (private mode, quota); preferences then last for the session
			}
		});
	}

	function isEnabled(): boolean {
		return get(prefs).enabled;
	}

	function setEnabled(enabled: boolean): void {
		prefs.update((current) => ({ ...current, enabled }));
	}

	/**
	 * Record explicit collapse or expand choices, which override the server's default.
	 * Collapsing also forgets how far "Show more" expanded the group, so it comes back with its
	 * newest few: collapse and expand is how a long section gets short again.
	 */
	function setCollapsed(repositoryIds: readonly number[], collapsed: boolean): void {
		const changed = new Set(repositoryIds);
		if (collapsed) {
			for (const id of changed) limits.delete(id);
		}
		prefs.update((current) => {
			const without = (ids: number[]) => ids.filter((id) => !changed.has(id));
			// Keep only the most recent choices, so the lists (sent with every grouped request)
			// stay bounded however many repositories get collapsed or expanded over time.
			const recent = (ids: number[]) => ids.slice(-MAX_REMEMBERED_CHOICES);
			return {
				...current,
				collapsed: recent(
					collapsed ? [...without(current.collapsed), ...changed] : without(current.collapsed)
				),
				expanded: recent(
					collapsed ? without(current.expanded) : [...without(current.expanded), ...changed]
				),
			};
		});
	}

	/** Load `count` notifications into a group from now on (this session). */
	function setGroupLimit(repositoryId: number, count: number): void {
		limits.set(repositoryId, count);
	}

	/** The limit requested for a group with "Show more", if any. */
	function groupLimit(repositoryId: number): number | undefined {
		return limits.get(repositoryId);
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

	function requestOptions(): GroupRequestOptions {
		const current = get(prefs);
		return {
			collapsedIds: current.collapsed,
			expandedIds: current.expanded,
			limits: Object.fromEntries(limits),
		};
	}

	return {
		groups: groups as Readable<RepositoryGroupSummary[] | null>,
		/** The saved preference, which the toolbar toggle reflects. */
		enabled: derived(prefs, ($prefs) => $prefs.enabled) as Readable<boolean>,
		focusedGroupId: focusedGroupId as Readable<number | null>,
		focusedShowMoreId: focusedShowMoreId as Readable<number | null>,
		focusGroupHeader,
		focusShowMore,
		setGroups,
		onScreenOrder,
		isEnabled,
		setEnabled,
		setCollapsed,
		setGroupLimit,
		groupLimit,
		requestOptions,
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
