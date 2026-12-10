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

import { rememberRevealedSection, showsRepositorySections } from "../groupedList";
import { get } from "svelte/store";
import { tick } from "svelte";
import { page } from "$app/stores";
import type { NotificationView } from "$lib/api/types";
import type { Tag } from "$lib/api/tags";
import type { PageData as ViewPageData } from "../../../routes/views/[slug]/$types";
import type { ViewActions } from "../interfaces/viewActions";
import { fetchViews } from "$lib/api/views";
import { fetchTags } from "$lib/api/tags";
import { fetchNotificationDetail } from "$lib/api/notifications";
import {
	getAllViewsInOrder,
	getCurrentViewIndex,
	findNextView,
	findPreviousView,
} from "$lib/utils/viewNavigation";
import { BUILT_IN_VIEWS, normalizeViewId, normalizeViewSlug } from "../types";
import type { NotificationStore } from "../../stores/notificationStore";
import type { PaginationStore } from "../../stores/paginationStore";
import type { DetailStore } from "../../stores/detailViewStore";
import type { SelectionStore } from "../../stores/selectionStore";
import type { KeyboardStore } from "../../stores/keyboardNavigationStore";
import type { UIStore } from "../../stores/uiStateStore";
import type { QueryStore } from "../../stores/queryStore";
import type { ViewStore } from "../../stores/viewStore";
import type { RepositoryFilterStore } from "../../stores/repositoryFilterStore";
import type { ControllerOptions } from "../interfaces/common";
import type { SharedHelpers } from "./sharedHelpers";
import type { DebounceManager } from "./debounceManager";
import { getListGroupingStore } from "$lib/stores/listGroupingStore";

interface StoreCollection {
	notificationStore: NotificationStore;
	paginationStore: PaginationStore;
	detailStore: DetailStore;
	selectionStore: SelectionStore;
	keyboardStore: KeyboardStore;
	uiStore: UIStore;
	queryStore: QueryStore;
	viewStore: ViewStore;
	repositoryFilterStore?: RepositoryFilterStore;
}

/**
 * View Action Controller
 * Manages view navigation and synchronization
 */
export function createViewActionController(
	stores: StoreCollection,
	options: ControllerOptions,
	sharedHelpers: SharedHelpers,
	debounceManager: DebounceManager
): ViewActions {
	const {
		notificationStore,
		paginationStore,
		detailStore,
		selectionStore,
		keyboardStore,
		queryStore,
		viewStore,
		uiStore,
		repositoryFilterStore,
	} = stores;

	let timelineRefreshHandler: ((githubId: string) => void) | null = null;

	function registerTimelineRefreshHandler(handler: (githubId: string) => void): void {
		timelineRefreshHandler = handler;
	}

	let listScrollHandler: ((scrollTop: number) => void) | null = null;

	function registerListScrollHandler(handler: (scrollTop: number) => void): void {
		listScrollHandler = handler;
	}

	function scrollListToTop(): void {
		// Reset saved scroll position so SingleMode returns to the top of the list
		// when the detail is closed, and actively scroll the visible list (SplitMode).
		uiStore.savedListScrollPosition.set(0);
		listScrollHandler?.(0);
	}

	function ensureNotificationVisible(notificationId: string): void {
		// Scroll the list just enough to show this notification — used for the
		// desktop-notification-click flow where the target may be anywhere on
		// page 1 (or not on the current page at all). Unlike scrollListToTop,
		// we deliberately do NOT touch savedListScrollPosition: if the user is
		// in SingleMode and closes the detail, they should return to wherever
		// they were rather than have the list jump.
		const pageData = get(notificationStore.pageData);
		const index = pageData.items.findIndex((n) => (n.githubId ?? n.id) === notificationId);

		if (index === -1) {
			// Grouped by repository, it may be in a collapsed section or past a section's
			// first rows: reload with its section opened down to it, then show it.
			if (get(getListGroupingStore().groups) !== null) {
				void sharedHelpers.refresh({ reveal: notificationId }).then(() => {
					const items = get(notificationStore.pageData).items;
					const revealedAt = items.findIndex((n) => (n.githubId ?? n.id) === notificationId);
					if (revealedAt !== -1 && get(uiStore.splitModeEnabled)) {
						keyboardStore.focusAt(revealedAt);
					}
				});
				return;
			}
			// Notification isn't on the current page (e.g., on another page or
			// filtered out). The detail still opens, but the list shows other
			// items — leave its scroll alone.
			return;
		}

		const isSplitMode = get(uiStore.splitModeEnabled);
		if (!isSplitMode) {
			// SingleMode: list is hidden behind the open detail, so scrolling
			// it has no visible effect. Preserving savedListScrollPosition is
			// already handled by us not setting it.
			return;
		}

		// SplitMode: list is visible. focusAt triggers the row's existing
		// scrollIntoViewMinimal via pendingFocus (and DOM-focuses the
		// row, mirroring click-to-open behavior).
		keyboardStore.focusAt(index);
	}

	async function refresh(): Promise<void> {
		return sharedHelpers.refresh();
	}

	async function refreshViewCounts(): Promise<void> {
		if (typeof window === "undefined") {
			return;
		}

		try {
			const updatedViews = await fetchViews();
			viewStore.setViews(updatedViews);
		} catch (error) {
			console.error("Failed to refresh view counts:", error);
		}
	}

	async function refreshTagCounts(): Promise<void> {
		if (typeof window === "undefined") {
			return;
		}

		try {
			const updatedTags = await fetchTags();
			viewStore.setTags(updatedTags);
		} catch (error) {
			console.error("Failed to refresh tag counts:", error);
		}
	}

	function setViews(views: NotificationView[]): void {
		viewStore.setViews(views);
	}

	function setTags(tags: Tag[]): void {
		viewStore.setTags(tags);
	}

	function syncFromData(data: ViewPageData): void {
		viewStore.selectView(normalizeViewId(data.selectedViewId ?? "inbox"));
		// The view's grouping setting, as the loader resolved it, unless it was changed here since
		// (absent from the partial data the layout seeds the controller with). A load that started
		// before grouping was toggled comes back in the other mode; showing it would undo the
		// toggle, so fetch the list again in the current mode instead.
		const grouping = getListGroupingStore();
		const viewGrouped =
			data.viewGroupByRepository === undefined
				? grouping.isEnabled()
				: grouping.groupingFor(data.viewRepositoryDefaultKey ?? "", data.viewGroupByRepository);
		grouping.setViewGrouping(viewGrouped);
		const loadedGrouped = data.initialGroups !== undefined && data.initialGroups !== null;
		const expectGrouped = showsRepositorySections(viewGrouped, data.initialRepositoryIds ?? []);
		const staleMode = data.initialGroups !== undefined && loadedGrouped !== expectGrouped;
		// This load replaces the list, so a refresh already in flight must not overwrite it.
		sharedHelpers.markListReplaced();
		if (!staleMode) {
			notificationStore.setPageData(data.initialPage);
			// Group headers for a view grouped by repository; null for a flat list (and for the
			// partial data the layout seeds the controller with).
			grouping.setGroups(
				data.initialGroups ?? null,
				data.viewRepositoryDefaultKey ?? null,
				data.initialGroupsScope ?? null
			);
			rememberRevealedSection(
				data.initialRevealedSection ?? null,
				data.viewRepositoryDefaultKey ?? ""
			);
			repositoryFilterStore?.setAppliedRepositoryIds(data.initialRepositoryIds ?? []);
		}
		paginationStore.setPage(data.initialPageNumber ?? data.initialPage.page);
		if (!staleMode) {
			paginationStore.setTotal(data.initialPage.total);
			paginationStore.setPageSize(data.initialPage.pageSize);
		}
		queryStore.setSearchTerm(data.initialSearchTerm ?? "");

		const nextQuery = (data as any).initialQuery ?? "";
		const nextViewQuery = (data as any).viewQuery ?? "";
		queryStore.setQuickQuery(nextQuery || nextViewQuery);
		queryStore.setViewQuery(nextViewQuery);

		if (repositoryFilterStore) {
			// The layout seeds the controller with partial data before any route loads, so
			// these can be absent even though the route loader always returns them.
			repositoryFilterStore.setViewDefault(
				data.viewRepositoryDefaultKey ?? null,
				data.viewRepositoryDefaultIds ?? []
			);
			repositoryFilterStore.setSelectedRepositoryIds(data.initialRepositoryIds ?? []);
			if (data.initialRepositoryCounts) {
				repositoryFilterStore.setRepositoryCounts(
					data.initialRepositoryCounts,
					nextQuery || nextViewQuery
				);
			}
		}

		// Clear debounce timeouts
		debounceManager.clearAll();

		paginationStore.setLoading(false);

		// Refetch a stale-mode load last, once the query and repository filter above are applied.
		if (staleMode) {
			void sharedHelpers.refresh();
		}
	}

	async function selectViewBySlug(slug: string, shouldInvalidate?: boolean): Promise<void> {
		const targetSlug = normalizeViewSlug(slug) || BUILT_IN_VIEWS.inbox.slug;

		// Exit multiselect mode and clear selections when switching views
		selectionStore.clearSelection();
		selectionStore.exitMultiselectMode();

		// Immediately update selectedViewId in the store to keep state consistent
		// This is especially important for newly created views
		const currentViews = get(viewStore.views);
		const builtInViews = get(viewStore.builtInViewList);

		// Check if it's a built-in view
		const builtInView = builtInViews.find((v) => v.slug === targetSlug);
		if (builtInView) {
			viewStore.selectView(normalizeViewId(builtInView.id));
		} else {
			// Check if it's a custom view
			const customView = currentViews.find((v) => v.slug === targetSlug);
			if (customView) {
				viewStore.selectView(normalizeViewId(customView.id));
			} else {
				// Fallback to slug if view not found (shouldn't happen, but be safe)
				viewStore.selectView(normalizeViewId(targetSlug));
			}
		}

		// View navigation creates a new history entry
		if (options.navigateToUrl && typeof window !== "undefined") {
			const url = new URL(window.location.href);
			url.pathname = `/views/${encodeURIComponent(targetSlug)}`;
			url.search = "";
			await options.navigateToUrl(url.pathname + url.search, {
				replace: false,
				invalidateViews: shouldInvalidate === true,
			});
		}
	}

	function getCurrentSlug(): string {
		// Get current slug from URL pathname to handle tag views
		// Tag views use format: /views/tag-{slug}
		const currentPath = get(page).url.pathname;
		if (currentPath.startsWith("/views/")) {
			const slug = currentPath.replace("/views/", "");
			return slug;
		}
		// Fallback to viewStore selectedViewSlug
		return get(viewStore.selectedViewSlug);
	}

	function navigateToNextView(): boolean {
		const tags = options.getTags?.() ?? [];
		const allViews = getAllViewsInOrder(get(viewStore.builtInViewList), get(viewStore.views), tags);
		const currentSlug = getCurrentSlug();
		const currentIndex = getCurrentViewIndex(allViews, currentSlug);
		const nextView = findNextView(allViews, currentIndex);
		if (nextView) {
			void selectViewBySlug(nextView.slug);
			return true;
		}
		return false;
	}

	function navigateToPreviousView(): boolean {
		const tags = options.getTags?.() ?? [];
		const allViews = getAllViewsInOrder(get(viewStore.builtInViewList), get(viewStore.views), tags);
		const currentSlug = getCurrentSlug();
		const currentIndex = getCurrentViewIndex(allViews, currentSlug);
		const previousView = findPreviousView(allViews, currentIndex);
		if (previousView) {
			void selectViewBySlug(previousView.slug);
			return true;
		}
		return false;
	}

	async function handleSyncNewNotifications(updatedGithubIds?: string[]): Promise<void> {
		const currentPage = get(paginationStore.page);
		const isSplitMode = get(uiStore.splitModeEnabled);
		const isDetailOpen = get(detailStore.detailOpen);
		const currentFocusIndex = get(keyboardStore.keyboardFocusIndex);
		const currentDetailId = get(detailStore.detailNotificationId);
		const currentPageData = get(notificationStore.pageData);

		// Determine if we should refresh notifications
		// Always refresh if page data is empty (fresh load)
		const hasEmptyPageData = currentPageData.items.length === 0;
		const shouldRefreshNotifications =
			hasEmptyPageData || (currentPage === 1 && ((!isSplitMode && !isDetailOpen) || isSplitMode));

		// Always refresh view AND tag badges (both carry unread counts). The repository selector's
		// counts (and the bar's hidden-unread badge) refresh when the list itself refreshes
		// or the dropdown is open; on other pages the badge may lag until the next list
		// refresh, which is cheaper than a grouped count on every sync for every defaulted view.
		const repositoryDropdownOpen = repositoryFilterStore
			? get(repositoryFilterStore.dropdownOpen)
			: false;
		await Promise.all([
			refreshViewCounts(),
			refreshTagCounts(),
			shouldRefreshNotifications || repositoryDropdownOpen
				? sharedHelpers.refreshRepositoryCounts()
				: Promise.resolve(),
		]);

		// Check if the currently-open notification was updated (for timeline refresh)
		const currentDetailUpdated =
			isDetailOpen &&
			currentDetailId &&
			updatedGithubIds &&
			updatedGithubIds.includes(currentDetailId);

		if (!shouldRefreshNotifications && !currentDetailUpdated) {
			return;
		}

		// If the currently-open detail notification was updated, fetch its latest data
		// so the timeline reflects new activity. This runs regardless of whether the
		// full list is also being refreshed (e.g. split mode on page 1).
		if (currentDetailUpdated) {
			try {
				const currentQuery = get(queryStore.quickQuery);
				const detail = await fetchNotificationDetail(currentDetailId, {
					query: currentQuery,
				});
				// Bypass optimistic read protection unless a mark-read API call is
				// still in-flight — in that case the server state is stale and we
				// must preserve the optimistic read to avoid a read→unread flicker.
				notificationStore.updateNotification(detail.notification, {
					preserveOptimisticRead: notificationStore.hasPendingMarkRead(currentDetailId),
				});
				// Directly trigger timeline refresh via registered handler.
				// This bypasses the reactive effectiveSortDate detection which can
				// miss updates due to Svelte batching / timing edge cases.
				timelineRefreshHandler?.(currentDetailId);
			} catch (err) {
				// Silent failure — detail will still show cached data
				console.error("Failed to refresh detail notification on poll:", err);
			}

			// If we're not also refreshing the full list, we're done
			if (!shouldRefreshNotifications) {
				return;
			}
		}

		// Capture current state before refresh
		const focusedNotification =
			currentFocusIndex !== null &&
			currentFocusIndex >= 0 &&
			currentFocusIndex < currentPageData.items.length
				? currentPageData.items[currentFocusIndex]
				: null;
		const focusedNotificationId = focusedNotification
			? (focusedNotification.githubId ?? focusedNotification.id)
			: null;

		const detailNotification =
			currentDetailId && currentPageData.items.length > 0
				? currentPageData.items.find((n) => (n.githubId ?? n.id) === currentDetailId)
				: null;
		const capturedDetailNotificationId = detailNotification
			? (detailNotification.githubId ?? detailNotification.id)
			: null;

		// Capture current notification IDs to detect new ones
		const currentNotificationIds = new Set(currentPageData.items.map((n) => n.githubId ?? n.id));

		// Refresh notifications
		await sharedHelpers.refresh();
		await tick();

		const refreshedItems = get(notificationStore.pageData).items;
		const refreshedFocusIndex =
			focusedNotificationId !== null
				? refreshedItems.findIndex((n) => (n.githubId ?? n.id) === focusedNotificationId)
				: -1;

		// If a desktop-notification click landed mid-refresh, the detail will have
		// switched to a different notification while we were awaiting. In that case
		// the keyboard focus should follow the detail rather than snap back to the
		// previously focused row — otherwise the list shows two focus indicators
		// (detail-open on the new row, keyboard-focus on the old row).
		const latestDetailId = get(detailStore.detailNotificationId);
		const detailChangedDuringRefresh =
			latestDetailId !== null && latestDetailId !== currentDetailId;
		// If focus moved while the refresh ran (the user pressed j/k, or the keyboard store
		// followed the focused notification to its new row), it is already where it should be;
		// restoring the pre-refresh row would undo the user's move.
		const focusMovedDuringRefresh = get(keyboardStore.keyboardFocusIndex) !== currentFocusIndex;

		if (detailChangedDuringRefresh) {
			const newDetailIndex = refreshedItems.findIndex(
				(n) => (n.githubId ?? n.id) === latestDetailId
			);
			if (newDetailIndex !== -1) {
				keyboardStore.setFocusIndex(newDetailIndex);
			} else {
				keyboardStore.resetFocus();
			}
		} else if (focusMovedDuringRefresh) {
			// Leave it.
		} else if (refreshedFocusIndex !== -1) {
			keyboardStore.setFocusIndex(refreshedFocusIndex);
		} else if (focusedNotificationId !== null) {
			keyboardStore.resetFocus();
		}

		// In split mode, preserve the detail notification even if its list card is pushed off
		if (isSplitMode && capturedDetailNotificationId !== null) {
			const detailStillOnPage = refreshedItems.some(
				(n) => (n.githubId ?? n.id) === capturedDetailNotificationId
			);
			// If detail is still on page, it will remain open automatically
			// If not, detail view will show stale data (acceptable)
		}
	}

	return {
		refresh,
		refreshViewCounts,
		refreshTagCounts,
		setViews,
		setTags,
		syncFromData,
		selectViewBySlug,
		navigateToNextView,
		navigateToPreviousView,
		handleSyncNewNotifications,
		registerTimelineRefreshHandler,
		registerListScrollHandler,
		scrollListToTop,
		ensureNotificationVisible,
	};
}
