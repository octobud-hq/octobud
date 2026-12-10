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
import { tick } from "svelte";
import { fetchNotifications, fetchRepositoryCounts } from "$lib/api/notifications";
import type { NotificationStore } from "../../stores/notificationStore";
import type { PaginationStore } from "../../stores/paginationStore";
import type { QueryStore } from "../../stores/queryStore";
import type { RepositoryFilterStore } from "../../stores/repositoryFilterStore";
import type { RepositoryPinsStore } from "../../stores/repositoryPinsStore";
import type { ControllerOptions } from "../interfaces/common";
import type { DebounceManager } from "./debounceManager";
import { getListGroupingStore } from "$lib/stores/listGroupingStore";
import {
	focusesOneRepository,
	loadGroupedPage,
	rememberRevealedSection,
	showsRepositorySections,
} from "../groupedList";
import { COMPACT_PAGE_SIZE, listPageSize } from "../listPageSize";

export interface SharedHelpers {
	/** Reload the list; `reveal` opens the section of a notification being opened (grouped). */
	refresh: (options?: { reveal?: string }) => Promise<void>;
	/**
	 * Record that the list was just replaced another way (a route load after an action or a
	 * navigation), so any refresh already in flight drops its now-older result.
	 */
	markListReplaced: () => void;
	/** Refetch per-repository counts for the current query (ignores the repository filter). */
	refreshRepositoryCounts: () => Promise<void>;
	syncQueryToUrl: () => Promise<void>;
	scheduleDebouncedRefresh: () => void;
	updateUrlWithDetailId: (notificationId: string) => Promise<void>;
	updateUrlWithoutDetailId: () => Promise<void>;
}

/**
 * Create shared action helpers used by multiple controllers
 */
export function createSharedHelpers(
	notificationStore: NotificationStore,
	paginationStore: PaginationStore,
	queryStore: QueryStore,
	options: ControllerOptions,
	debounceManager: DebounceManager,
	repositoryFilterStore?: RepositoryFilterStore,
	repositoryPinsStore?: RepositoryPinsStore
): SharedHelpers {
	// Sequence number so an older counts response never overwrites a newer one.
	let repositoryCountsRequest = 0;
	// Same for the list: refreshes overlap with each other and with route loads (a background
	// sync and an action, or toggling grouping mid-sync), and a slower, older response must not
	// replace a newer one. Each refresh or replacement bumps the generation; a refresh applies
	// its result only if nothing newer started or landed meanwhile.
	let listGeneration = 0;

	function markListReplaced(): void {
		listGeneration++;
	}
	/**
	 * Refresh notifications from API
	 */
	async function refresh(refreshOptions: { reveal?: string } = {}): Promise<void> {
		const generation = ++listGeneration;
		const isLatest = () => generation === listGeneration;
		paginationStore.setLoading(true);
		try {
			const currentPage = get(paginationStore.page);
			const currentQuery = get(queryStore.quickQuery);
			const repositoryIds = repositoryFilterStore
				? get(repositoryFilterStore.selectedRepositoryIds)
				: [];

			// A view grouped by repository refreshes its groups instead of the current page.
			const grouping = getListGroupingStore();
			const viewKey = repositoryFilterStore ? get(repositoryFilterStore.viewKey) : null;
			if (showsRepositorySections(grouping.isEnabled(), repositoryIds)) {
				const { page, groups, scope, revealed } = await loadGroupedPage(
					currentQuery ?? "",
					repositoryIds,
					viewKey ?? "",
					undefined,
					refreshOptions.reveal ?? null
				);
				if (!isLatest()) return;
				rememberRevealedSection(revealed, viewKey ?? "");
				notificationStore.setPageData(page);
				paginationStore.setTotal(page.total);
				paginationStore.setPageSize(page.pageSize);
				grouping.setGroups(groups, viewKey, scope);
				repositoryFilterStore?.setAppliedRepositoryIds(repositoryIds);
				options.onAfterRefresh?.();
				return;
			}

			const response = await fetchNotifications({
				page: currentPage,
				// Focused on one repository, rows are always compact: compact-sized pages
				pageSize: focusesOneRepository(grouping.isEnabled(), repositoryIds)
					? COMPACT_PAGE_SIZE
					: listPageSize(),
				...(repositoryIds.length > 0 ? { repositoryIds } : {}),
				filters: {
					query: currentQuery || undefined,
					filters: [],
				},
			});
			if (!isLatest()) return;

			notificationStore.setPageData(response);
			paginationStore.setTotal(response.total);
			paginationStore.setPageSize(response.pageSize);
			grouping.setGroups(null);
			repositoryFilterStore?.setAppliedRepositoryIds(repositoryIds);
			options.onAfterRefresh?.();
		} catch (error) {
			console.error("Failed to refresh notifications", error);
		} finally {
			if (isLatest()) {
				paginationStore.setLoading(false);
			}
		}
	}

	/**
	 * Refresh the per-repository counts that back the repository selector. Uses the
	 * current query without the repository filter so every candidate repository is
	 * listed. Failures are logged and leave the previous counts in place.
	 */
	async function refreshRepositoryCounts(): Promise<void> {
		if (!repositoryFilterStore || typeof window === "undefined") {
			return;
		}
		const requestId = ++repositoryCountsRequest;
		const query = get(queryStore.quickQuery) ?? "";
		const includeIds = [
			...get(repositoryFilterStore.selectedRepositoryIds),
			...(repositoryPinsStore ? get(repositoryPinsStore.pinnedRepositoryIds) : []),
		];
		repositoryFilterStore.countsLoading.set(true);
		try {
			const counts = await fetchRepositoryCounts(query, includeIds);
			if (requestId === repositoryCountsRequest) {
				repositoryFilterStore.setRepositoryCounts(counts, query);
			}
		} catch (error) {
			console.error("Failed to refresh repository counts", error);
		} finally {
			if (requestId === repositoryCountsRequest) {
				repositoryFilterStore.countsLoading.set(false);
			}
		}
	}

	/**
	 * Sync query to URL
	 */
	async function syncQueryToUrl(): Promise<void> {
		if (!options.navigateToUrl || typeof window === "undefined") {
			return;
		}

		const url = new URL(window.location.href);
		const currentQuery = get(queryStore.quickQuery);
		const viewQueryValue = get(queryStore.viewQuery);

		// Only add query param if it differs from the view's base query
		if (currentQuery && currentQuery !== viewQueryValue) {
			url.searchParams.set("query", currentQuery);
		} else {
			// If query matches view query, remove the query param (use view default)
			url.searchParams.delete("query");
		}

		// Preserve page number
		const currentPage = get(paginationStore.page);
		if (currentPage > 1) {
			url.searchParams.set("page", String(currentPage));
		} else {
			url.searchParams.delete("page");
		}

		// Query sync replaces state (doesn't create new history entry)
		await options.navigateToUrl(url.pathname + url.search, { replace: true });
	}

	/**
	 * Schedule debounced refresh
	 */
	function scheduleDebouncedRefresh(): void {
		debounceManager.setSearchDebounce(() => {
			void refresh();
		});
	}

	/**
	 * Update URL with detail ID parameter (for optimistic updates, replaces state)
	 */
	async function updateUrlWithDetailId(notificationId: string): Promise<void> {
		await tick();
		if (options.navigateToUrl && typeof window !== "undefined") {
			const url = new URL(window.location.href);
			url.searchParams.set("id", notificationId);
			await options.navigateToUrl(url.pathname + url.search, { replace: true });
		}
	}

	/**
	 * Update URL without detail ID parameter (for optimistic updates, replaces state)
	 */
	async function updateUrlWithoutDetailId(): Promise<void> {
		await tick();
		if (options.navigateToUrl && typeof window !== "undefined") {
			const url = new URL(window.location.href);
			url.searchParams.delete("id");
			await options.navigateToUrl(url.pathname + url.search, { replace: true });
		}
	}

	return {
		refresh,
		markListReplaced,
		refreshRepositoryCounts,
		syncQueryToUrl,
		scheduleDebouncedRefresh,
		updateUrlWithDetailId,
		updateUrlWithoutDetailId,
	};
}
