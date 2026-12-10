<script lang="ts">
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

	import NotificationRow from "./NotificationRow.svelte";
	import RepositoryFilterBar from "./RepositoryFilterBar.svelte";
	import RepositoryGroupHeader from "./RepositoryGroupHeader.svelte";
	import RepositoryFocusBar from "./RepositoryFocusBar.svelte";
	import { MAX_GROUP_ITEMS } from "$lib/stores/listGroupingStore";
	import { hasMoreToShow, pendingRefills } from "$lib/state/groupedList";
	import { getNotificationSettingsStore } from "$lib/stores/notificationSettings";
	import { getContext, tick } from "svelte";
	import { scrollIntoViewMinimal } from "$lib/utils/scrollIntoViewMinimal";
	import type { NotificationPageController } from "$lib/state/types";
	import type { Notification } from "$lib/api/types";

	import { onMount } from "svelte";

	export let hasActiveFilters: boolean;
	export let totalCount: number;
	export let pageRangeStart: number;
	export let pageRangeEnd: number;

	export let items: Notification[];
	export let selectionEnabled: boolean;
	export let individualSelectionDisabled: boolean = false;
	export let detailNotificationId: string | null = null; // ID of notification currently open in detail view
	export let isSplitView: boolean = false; // Whether we're in split view mode
	export let selectionMap: Map<string, boolean>;
	export let initialScrollPosition: number = 0; // Scroll position to restore on mount
	export let apiError: string | null = null; // Inline error message (for query validation errors)
	export let apiErrorCode: string | null = null; // Machine-readable backend error code, when present

	const pageController = getContext<NotificationPageController>("notificationPageController");
	const { hasRepositoryFilter, repositoryFocus } = pageController.derived;
	const {
		repositoryGroups,
		focusedRepositoryGroupId,
		focusedRepositoryShowMoreId,
		pinnedRepositoryIds,
		keyboardFocusKey,
	} = pageController.stores;
	const { compactRows } = getNotificationSettingsStore();
	// Compact rows sit closer together.
	$: rowGap = $compactRows ? "space-y-1" : "space-y-2.5";
	// Focused on one repository: only once the list on screen is the plain one (while switching,
	// the sections are still showing)
	$: focusedRepository = $repositoryGroups === null ? $repositoryFocus : null;

	// A section header or "Show more" with keyboard focus takes DOM focus and scrolls into view,
	// like a row. Enter on a focused "Show more" is then the browser's click on it.
	$: if ($focusedRepositoryGroupId !== null)
		focusSectionControl(headerSelector($focusedRepositoryGroupId));
	$: if ($focusedRepositoryShowMoreId !== null)
		focusSectionControl(showMoreSelector($focusedRepositoryShowMoreId));

	const headerSelector = (repositoryId: number) => `[data-group-header="${repositoryId}"]`;
	const showMoreSelector = (repositoryId: number) => `[data-group-show-more="${repositoryId}"]`;

	function focusSectionControl(selector: string) {
		void tick().then(() => {
			const control = scrollContainer?.querySelector<HTMLElement>(selector);
			if (control) {
				scrollIntoViewMinimal(control);
				control.focus({ preventScroll: true });
			}
		});
	}

	// Moving a section (pinning or unpinning it) re-inserts its elements, and the browser drops
	// DOM focus from a header or row that moves. When the order changes and focus was lost,
	// hand it back to whatever has keyboard focus, without scrolling.
	let groupOrder = "";
	$: {
		const order = ($repositoryGroups ?? []).map((group) => group.repository.id).join(",");
		if (order !== groupOrder) {
			const moved = groupOrder !== "" && order !== "";
			groupOrder = order;
			if (moved) void tick().then(restoreLostFocus);
		}
	}

	function restoreLostFocus() {
		const active = document.activeElement;
		if (!scrollContainer || (active && active !== document.body)) return;
		const headerId = $focusedRepositoryGroupId;
		const showMoreId = $focusedRepositoryShowMoreId;
		const key = $keyboardFocusKey;
		const selector =
			headerId !== null
				? headerSelector(headerId)
				: showMoreId !== null
					? showMoreSelector(showMoreId)
					: key
						? `[data-notification-key="${CSS.escape(key)}"]`
						: null;
		if (selector)
			scrollContainer.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
	}

	function toggleGroup(repositoryId: number, collapsed: boolean) {
		pageController.actions.focusRepositoryGroupHeader(repositoryId);
		void pageController.actions.setRepositoryGroupCollapsed(repositoryId, !collapsed);
	}

	// Grouped by repository: the page's items are in group order, so each section is the run
	// of items from its repository.
	function itemsInGroup(repositoryId: number, all: Notification[]): Notification[] {
		return all.filter((item) => item.repositoryId === repositoryId);
	}

	// Scroll position management
	let scrollContainer: HTMLDivElement | null = null;

	// Restore scroll position when component mounts
	onMount(() => {
		if (initialScrollPosition > 0 && scrollContainer) {
			scrollContainer.scrollTop = initialScrollPosition;
		}
	});

	// Export methods for parent to control scroll position
	export function getScrollPosition(): number {
		return scrollContainer ? scrollContainer.scrollTop : 0;
	}

	export function setScrollPosition(scrollTop: number) {
		if (scrollContainer) {
			scrollContainer.scrollTop = scrollTop;
		}
	}

	export function saveScrollPosition() {
		// This is now just an alias for getScrollPosition for backward compatibility
		return getScrollPosition();
	}

	export function restoreScrollPosition() {
		// Deprecated - parent should use setScrollPosition instead
	}

	export function resetScrollPosition() {
		setScrollPosition(0);
	}
</script>

<section
	class="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden pl-2 pr-2 bg-transparent dark:bg-transparent {isSplitView
		? 'border-t border-gray-200 dark:border-gray-800 pt-4'
		: ''}"
>
	{#if !apiError || $hasRepositoryFilter}
		<!-- Repository selector + page range. Lives outside the scroll container so it (and its
		     dropdown) stay put while the list scrolls. Stays visible under an inline query error
		     while a repository filter is active, so the scope is never invisible. -->
		<div class="flex-shrink-0 pl-2 pr-3">
			<RepositoryFilterBar
				{totalCount}
				{pageRangeStart}
				{pageRangeEnd}
				hasQueryFilter={hasActiveFilters}
			/>
		</div>
	{/if}

	<div
		bind:this={scrollContainer}
		class="flex-1 overflow-y-auto pr-3"
		style="scrollbar-gutter: stable; overflow-anchor: none;"
	>
		{#if apiError}
			<!-- Inline error message (for query validation errors) -->
			<div class="mb-2 pl-2">
				<div
					class="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-4"
				>
					<div class="flex items-start gap-3">
						<svg
							class="h-5 w-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
							stroke-width="2"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
							/>
						</svg>
						<div class="flex-1">
							<p class="text-sm font-semibold text-amber-800 dark:text-amber-200">Invalid Query</p>
							<p class="mt-1 text-sm text-amber-700 dark:text-amber-300">{apiError}</p>
							{#if apiErrorCode === "not_connected"}
								<p class="mt-2 text-sm text-amber-700 dark:text-amber-300">
									<a
										href="/settings#account"
										class="font-medium underline underline-offset-2 hover:text-amber-900 dark:hover:text-amber-100"
									>
										Open Settings to reconnect
									</a>
								</p>
							{/if}
						</div>
					</div>
				</div>
			</div>
		{/if}

		<!-- Grouped by repository and focused on one (exactly one selected): which one, and the
		     way back to all of them, even when it has nothing to show. Lined up with the repository
		     picker above (its pl-2 + the bar's pl-1), not indented like a section header, since it
		     scopes the whole list. -->
		{#if !apiError && focusedRepository}
			<div class="pb-2 pl-3">
				<RepositoryFocusBar
					focus={focusedRepository}
					onShowAll={() => void pageController.actions.clearRepositoryFilter()}
				/>
			</div>
		{/if}

		<!-- Grouped, collapsed sections have no rows but still need their headers, so the empty
		     state is about groups there, and about rows in the flat list. -->
		{#if !apiError && ($repositoryGroups ? $repositoryGroups.length === 0 : items.length === 0)}
			<!-- Empty state with vertical centering -->
			<div class="flex flex-col h-full">
				<!-- Centered empty state message -->
				<div class="flex flex-1 items-center justify-center">
					<div class="flex flex-col items-center justify-center gap-2 text-center">
						<p class="text-lg font-semibold text-gray-700 dark:text-gray-200">Nothing here yet</p>
						<p class="max-w-sm text-sm text-gray-600 dark:text-gray-400">
							Try adjusting the filters or pick a different view to see more notifications.
						</p>
					</div>
				</div>
			</div>
		{:else if !apiError && $repositoryGroups}
			<div class="space-y-4 pb-4">
				{#each $repositoryGroups as group (group.repository.id)}
					{@const groupItems = itemsInGroup(group.repository.id, items)}
					{@const placeholders = pendingRefills(group, groupItems.length)}
					<!-- Counted against what the section last loaded, so it does not jump while a
					     dismissed row is being refilled -->
					{@const remaining = Math.min(group.total, MAX_GROUP_ITEMS) - group.shown}
					<!-- Counts follow what happened to the loaded rows since the last refresh (read,
					     unread, dismissed), so they stay right while you work through them -->
					{@const liveTotal = group.total - group.shown + groupItems.length}
					{@const liveUnread =
						group.unread - group.loadedUnread + groupItems.filter((n) => !n.isRead).length}
					<section aria-label={group.repository.fullName} class="space-y-2">
						<div class="pl-5">
							<RepositoryGroupHeader
								{group}
								unread={Math.max(0, liveUnread)}
								focused={$focusedRepositoryGroupId === group.repository.id}
								pinned={$pinnedRepositoryIds.includes(group.repository.id)}
								onToggleCollapsed={() => toggleGroup(group.repository.id, group.collapsed)}
								onTogglePin={() => pageController.actions.toggleRepositoryPin(group.repository.id)}
								onFocus={() =>
									void pageController.actions.selectOnlyRepository(group.repository.id)}
							/>
						</div>
						{#if !group.collapsed}
							<div class="space-y-1">
								{#each groupItems as notification (notification.id)}
									{@const notificationKey = notification.githubId || notification.id}
									{@const selected =
										selectionMap.has(notificationKey) && selectionMap.get(notificationKey) === true}
									{@const isDetailOpen =
										detailNotificationId !== null &&
										detailNotificationId === (notification.githubId ?? notification.id)}
									<NotificationRow
										{notification}
										{selectionEnabled}
										selectionDisabled={individualSelectionDisabled}
										{selected}
										{isDetailOpen}
										hideRepository
										alwaysCompact
									/>
								{/each}
								{#each Array.from({ length: placeholders }) as _, index (index)}
									<div
										class="ml-6 h-[38px] animate-pulse rounded-md border border-gray-200 bg-gray-100/70 dark:border-gray-800 dark:bg-gray-900/40"
										aria-hidden="true"
									></div>
								{/each}
							</div>
							{#if hasMoreToShow(group)}
								<!-- A stop in j/k like the header (Enter or + loads more, then focus moves on
								     to the first row it loaded). As wide as the rows, for an easy target. -->
								{@const showMoreFocused = $focusedRepositoryShowMoreId === group.repository.id}
								<div class="pl-6">
									<button
										type="button"
										data-group-show-more={group.repository.id}
										class="flex w-full items-center rounded-md border px-2 py-1.5 text-left text-xs transition hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-gray-800/60 dark:hover:text-gray-200 cursor-pointer focus-visible:outline-none {showMoreFocused
											? 'border-blue-600 text-gray-800 dark:text-gray-200'
											: 'border-transparent text-gray-500 focus-visible:ring-2 focus-visible:ring-blue-600/40'}"
										title={`${remaining} more`}
										on:click={() =>
											void pageController.actions.showMoreInRepositoryGroup(group.repository.id)}
									>
										Show more
										<span
											class="mx-1.5 h-[3px] w-[3px] rounded-full bg-current opacity-60"
											aria-hidden="true"
										></span>
										{Math.max(0, liveTotal)} total
									</button>
								</div>
							{/if}
						{/if}
					</section>
				{/each}
			</div>
		{:else if !apiError}
			<!-- Focused on one repository, rows look like a section's: compact, without the
			     repository name the bar above already shows -->
			<div class="{focusedRepository ? 'space-y-1' : rowGap} pb-4">
				{#each items as notification (notification.id)}
					{@const notificationKey = notification.githubId || notification.id}
					{@const selected =
						selectionMap.has(notificationKey) && selectionMap.get(notificationKey) === true}
					{@const isDetailOpen =
						detailNotificationId !== null &&
						detailNotificationId === (notification.githubId ?? notification.id)}
					<NotificationRow
						{notification}
						{selectionEnabled}
						selectionDisabled={individualSelectionDisabled}
						{selected}
						{isDetailOpen}
						hideRepository={focusedRepository !== null}
						alwaysCompact={focusedRepository !== null}
					/>
				{/each}
			</div>
		{/if}
	</div>
</section>
