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

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { writable, get } from "svelte/store";
import { tick } from "svelte";
import { createViewActionController } from "./viewActionController";
import { createSharedHelpers } from "./sharedHelpers";
import { createDebounceManager } from "./debounceManager";
import { fetchViews } from "$lib/api/views";
import { fetchTags } from "$lib/api/tags";
import { fetchNotificationDetail } from "$lib/api/notifications";
import type { NotificationStore } from "../../stores/notificationStore";
import type { PaginationStore } from "../../stores/paginationStore";
import type { DetailStore } from "../../stores/detailViewStore";
import type { SelectionStore } from "../../stores/selectionStore";
import type { KeyboardStore } from "../../stores/keyboardNavigationStore";
import type { UIStore } from "../../stores/uiStateStore";
import type { QueryStore } from "../../stores/queryStore";
import type { ViewStore } from "../../stores/viewStore";
import type { ControllerOptions } from "../interfaces/common";
import { getListGroupingStore } from "../../stores/listGroupingStore";

// Mock fetchViews
vi.mock("$lib/api/views", () => ({
	fetchViews: vi.fn(),
}));

vi.mock("$lib/api/tags", () => ({
	fetchTags: vi.fn(),
}));

vi.mock("$lib/api/notifications", () => ({
	fetchNotificationDetail: vi.fn(),
}));

describe("ViewActionController", () => {
	let notificationStore: NotificationStore;
	let paginationStore: PaginationStore;
	let detailStore: DetailStore;
	let selectionStore: SelectionStore;
	let keyboardStore: KeyboardStore;
	let uiStore: UIStore;
	let queryStore: QueryStore;
	let viewStore: ViewStore;
	let options: ControllerOptions;
	let sharedHelpers: ReturnType<typeof createSharedHelpers>;
	let debounceManager: ReturnType<typeof createDebounceManager>;
	let controller: ReturnType<typeof createViewActionController>;

	beforeEach(() => {
		vi.clearAllMocks();

		global.window = {
			location: {
				href: "http://localhost:3000/views/inbox",
			},
		} as any;

		notificationStore = {
			pageData: writable({
				items: [{ id: "1", githubId: "gh-1" }],
				total: 1,
				page: 1,
				pageSize: 50,
			}),
			setPageData: vi.fn((data: any) => {
				notificationStore.pageData.set(data);
			}),
			updateNotification: vi.fn(),
			hasPendingMarkRead: vi.fn().mockReturnValue(false),
		} as any;

		paginationStore = {
			page: writable(1),
			isLoading: writable(false),
			total: writable(1),
			pageSize: writable(50),
			setPage: vi.fn((page: number) => {
				paginationStore.page.set(page);
			}),
			setTotal: vi.fn((total: number) => {
				paginationStore.total.set(total);
			}),
			setPageSize: vi.fn((size: number) => {
				paginationStore.pageSize.set(size);
			}),
			setLoading: vi.fn((loading: boolean) => {
				paginationStore.isLoading.set(loading);
			}),
		} as any;

		detailStore = {
			detailOpen: writable(false),
			detailNotificationId: writable(null),
		} as any;

		selectionStore = {
			clearSelection: vi.fn(),
			exitMultiselectMode: vi.fn(),
		} as any;

		keyboardStore = {
			keyboardFocusIndex: writable(0),
			setFocusIndex: vi.fn((index: number) => {
				keyboardStore.keyboardFocusIndex.set(index);
				return true;
			}),
			resetFocus: vi.fn(() => {
				keyboardStore.keyboardFocusIndex.set(null);
				return true;
			}),
			focusAt: vi.fn((index: number) => {
				keyboardStore.keyboardFocusIndex.set(index);
				return true;
			}),
		} as any;

		const splitModeEnabled = writable(false);
		const savedListScrollPosition = writable(0);
		uiStore = {
			splitModeEnabled,
			savedListScrollPosition,
		} as any;

		queryStore = {
			quickQuery: writable(""),
			viewQuery: writable(""),
			searchTerm: writable(""),
			setQuickQuery: vi.fn((query: string) => {
				queryStore.quickQuery.set(query);
			}),
			setViewQuery: vi.fn((query: string) => {
				queryStore.viewQuery.set(query);
			}),
			setSearchTerm: vi.fn((term: string) => {
				queryStore.searchTerm.set(term);
			}),
		} as any;

		viewStore = {
			views: writable([]),
			tags: writable([]),
			selectedViewId: writable("inbox"),
			selectedViewSlug: writable("inbox"),
			builtInViewList: writable([
				{ id: "inbox", slug: "inbox", name: "Inbox" },
				{ id: "archive", slug: "archive", name: "Archive" },
			]),
			selectView: vi.fn((id: string) => {
				viewStore.selectedViewId.set(id);
			}),
			setViews: vi.fn((views: any[]) => {
				viewStore.views.set(views);
			}),
			setTags: vi.fn((tags: any[]) => {
				viewStore.tags.set(tags);
			}),
		} as any;

		options = {
			navigateToUrl: vi.fn(async (url: string, opts?: any) => {}),
		};

		debounceManager = createDebounceManager();
		sharedHelpers = createSharedHelpers(
			notificationStore,
			paginationStore,
			queryStore,
			options,
			debounceManager
		);

		controller = createViewActionController(
			{
				notificationStore,
				paginationStore,
				detailStore,
				selectionStore,
				keyboardStore,
				uiStore,
				queryStore,
				viewStore,
			},
			options,
			sharedHelpers,
			debounceManager
		);
	});

	describe("selectViewBySlug", () => {
		it("selects built-in view by slug", async () => {
			await controller.selectViewBySlug("archive");

			expect(selectionStore.clearSelection).toHaveBeenCalled();
			expect(selectionStore.exitMultiselectMode).toHaveBeenCalled();
			expect(viewStore.selectView).toHaveBeenCalled();
			expect(options.navigateToUrl).toHaveBeenCalled();
		});

		it("clears selection when switching views", async () => {
			await controller.selectViewBySlug("archive");

			expect(selectionStore.clearSelection).toHaveBeenCalled();
			expect(selectionStore.exitMultiselectMode).toHaveBeenCalled();
		});

		it("navigates to view URL", async () => {
			await controller.selectViewBySlug("archive");

			expect(options.navigateToUrl).toHaveBeenCalled();
			const call = vi.mocked(options.navigateToUrl).mock.calls[0];
			expect(call[0]).toContain("/views/archive");
			expect(call[1]?.replace).toBe(false);
		});
	});

	describe("refreshViewCounts", () => {
		it("fetches and updates views", async () => {
			const mockViews = [
				{ id: "1", slug: "custom", name: "Custom", query: "repo:cli", unreadCount: 5 },
			];
			vi.mocked(fetchViews).mockResolvedValue(mockViews);

			await controller.refreshViewCounts();

			expect(fetchViews).toHaveBeenCalled();
			expect(viewStore.setViews).toHaveBeenCalledWith(mockViews);
		});

		it("handles errors gracefully", async () => {
			vi.mocked(fetchViews).mockRejectedValue(new Error("Network error"));

			await controller.refreshViewCounts();

			// Should not throw, just log error
			expect(viewStore.setViews).not.toHaveBeenCalled();
		});
	});

	describe("handleSyncNewNotifications", () => {
		it("refreshes view counts", async () => {
			vi.mocked(fetchViews).mockResolvedValue([]);
			paginationStore.page.set(1);
			(uiStore.splitModeEnabled as any).set(false);
			(detailStore.detailOpen as any).set(false);

			await controller.handleSyncNewNotifications();

			expect(fetchViews).toHaveBeenCalled();
		});

		it("refreshes notifications when on page 1 and not in detail view", async () => {
			vi.mocked(fetchViews).mockResolvedValue([]);
			paginationStore.page.set(1);
			(uiStore.splitModeEnabled as any).set(false);
			(detailStore.detailOpen as any).set(false);
			const refreshSpy = vi.spyOn(sharedHelpers, "refresh");

			await controller.handleSyncNewNotifications();

			expect(refreshSpy).toHaveBeenCalled();
		});

		it("does not refresh notifications when not on page 1", async () => {
			vi.mocked(fetchViews).mockResolvedValue([]);
			paginationStore.page.set(2);
			const refreshSpy = vi.spyOn(sharedHelpers, "refresh");

			await controller.handleSyncNewNotifications();

			expect(refreshSpy).not.toHaveBeenCalled();
		});

		it("fetches only the detail notification when list refresh is skipped but detail was updated", async () => {
			vi.mocked(fetchViews).mockResolvedValue([]);
			// Page 2 + non-split + detail open = list refresh skipped
			paginationStore.page.set(2);
			(uiStore.splitModeEnabled as any).set(false);
			(detailStore.detailOpen as any).set(true);
			(detailStore.detailNotificationId as any).set("gh-1");
			const refreshSpy = vi.spyOn(sharedHelpers, "refresh");

			const updatedNotification = { id: "1", githubId: "gh-1", title: "Updated" };
			vi.mocked(fetchNotificationDetail).mockResolvedValue({
				notification: updatedNotification,
				subject: {},
			} as any);

			await controller.handleSyncNewNotifications(["gh-1"]);

			expect(refreshSpy).not.toHaveBeenCalled();
			expect(fetchNotificationDetail).toHaveBeenCalledWith("gh-1", { query: "" });
			expect(notificationStore.updateNotification).toHaveBeenCalledWith(updatedNotification, {
				preserveOptimisticRead: false,
			});
		});

		it("preserves optimistic read when mark-read is in-flight during poll refresh", async () => {
			vi.mocked(fetchViews).mockResolvedValue([]);
			paginationStore.page.set(2);
			(uiStore.splitModeEnabled as any).set(false);
			(detailStore.detailOpen as any).set(true);
			(detailStore.detailNotificationId as any).set("gh-1");

			const updatedNotification = { id: "1", githubId: "gh-1", title: "Updated" };
			vi.mocked(fetchNotificationDetail).mockResolvedValue({
				notification: updatedNotification,
				subject: {},
			} as any);

			// Simulate an in-flight mark-read request
			vi.mocked(notificationStore.hasPendingMarkRead).mockReturnValue(true);

			await controller.handleSyncNewNotifications(["gh-1"]);

			expect(notificationStore.updateNotification).toHaveBeenCalledWith(updatedNotification, {
				preserveOptimisticRead: true,
			});
		});

		it("does not fetch detail when list refresh is skipped and detail was not in updatedGithubIds", async () => {
			vi.mocked(fetchViews).mockResolvedValue([]);
			paginationStore.page.set(2);
			(uiStore.splitModeEnabled as any).set(false);
			(detailStore.detailOpen as any).set(true);
			(detailStore.detailNotificationId as any).set("gh-1");
			const refreshSpy = vi.spyOn(sharedHelpers, "refresh");

			await controller.handleSyncNewNotifications(["gh-other"]);

			expect(refreshSpy).not.toHaveBeenCalled();
			expect(fetchNotificationDetail).not.toHaveBeenCalled();
		});

		it("fetches detail AND refreshes list in split mode when detail was updated", async () => {
			vi.mocked(fetchViews).mockResolvedValue([]);
			// Split mode + page 1 + detail open = list refresh AND detail fetch
			paginationStore.page.set(1);
			(uiStore.splitModeEnabled as any).set(true);
			(detailStore.detailOpen as any).set(true);
			(detailStore.detailNotificationId as any).set("gh-1");
			const refreshSpy = vi.spyOn(sharedHelpers, "refresh");

			const updatedNotification = { id: "1", githubId: "gh-1", title: "Updated" };
			vi.mocked(fetchNotificationDetail).mockResolvedValue({
				notification: updatedNotification,
				subject: {},
			} as any);

			await controller.handleSyncNewNotifications(["gh-1"]);

			// Both detail fetch and list refresh should happen
			expect(fetchNotificationDetail).toHaveBeenCalledWith("gh-1", { query: "" });
			expect(notificationStore.updateNotification).toHaveBeenCalledWith(updatedNotification, {
				preserveOptimisticRead: false,
			});
			expect(refreshSpy).toHaveBeenCalled();
		});

		it("calls registered timeline refresh handler when detail is updated", async () => {
			vi.mocked(fetchViews).mockResolvedValue([]);
			paginationStore.page.set(2);
			(uiStore.splitModeEnabled as any).set(false);
			(detailStore.detailOpen as any).set(true);
			(detailStore.detailNotificationId as any).set("gh-1");

			const updatedNotification = { id: "1", githubId: "gh-1", title: "Updated" };
			vi.mocked(fetchNotificationDetail).mockResolvedValue({
				notification: updatedNotification,
				subject: {},
			} as any);

			const timelineHandler = vi.fn();
			controller.registerTimelineRefreshHandler(timelineHandler);

			await controller.handleSyncNewNotifications(["gh-1"]);

			expect(timelineHandler).toHaveBeenCalledWith("gh-1");
		});

		it("does not call timeline refresh handler on fetch failure", async () => {
			vi.mocked(fetchViews).mockResolvedValue([]);
			paginationStore.page.set(2);
			(uiStore.splitModeEnabled as any).set(false);
			(detailStore.detailOpen as any).set(true);
			(detailStore.detailNotificationId as any).set("gh-1");

			vi.mocked(fetchNotificationDetail).mockRejectedValue(new Error("Network error"));

			const timelineHandler = vi.fn();
			controller.registerTimelineRefreshHandler(timelineHandler);

			await controller.handleSyncNewNotifications(["gh-1"]);

			expect(timelineHandler).not.toHaveBeenCalled();
		});

		it("handles detail fetch failure gracefully", async () => {
			vi.mocked(fetchViews).mockResolvedValue([]);
			paginationStore.page.set(2);
			(uiStore.splitModeEnabled as any).set(false);
			(detailStore.detailOpen as any).set(true);
			(detailStore.detailNotificationId as any).set("gh-1");

			vi.mocked(fetchNotificationDetail).mockRejectedValue(new Error("Network error"));

			// Should not throw
			await controller.handleSyncNewNotifications(["gh-1"]);

			expect(fetchNotificationDetail).toHaveBeenCalled();
			expect(notificationStore.updateNotification).not.toHaveBeenCalled();
		});

		it("restores keyboard focus after refresh", async () => {
			vi.mocked(fetchViews).mockResolvedValue([]);
			paginationStore.page.set(1);
			(uiStore.splitModeEnabled as any).set(false);
			(detailStore.detailOpen as any).set(false);
			keyboardStore.keyboardFocusIndex.set(0);

			await controller.handleSyncNewNotifications();
			await tick();

			// Focus should be restored if notification still exists
			expect(keyboardStore.setFocusIndex).toHaveBeenCalled();
		});

		it("does not pull focus back when it moved during the refresh", async () => {
			vi.mocked(fetchViews).mockResolvedValue([]);
			paginationStore.page.set(1);
			(uiStore.splitModeEnabled as any).set(false);
			(detailStore.detailOpen as any).set(false);
			notificationStore.pageData.set({
				items: [
					{ id: "1", githubId: "gh-1" },
					{ id: "2", githubId: "gh-2" },
				],
				total: 2,
				page: 1,
				pageSize: 50,
			} as any);
			keyboardStore.keyboardFocusIndex.set(0);
			// The user presses j while the refresh is in flight.
			vi.spyOn(sharedHelpers, "refresh").mockImplementation(async () => {
				keyboardStore.focusAt(1);
			});

			await controller.handleSyncNewNotifications();
			await tick();

			expect(get(keyboardStore.keyboardFocusIndex)).toBe(1);
			expect(keyboardStore.setFocusIndex).not.toHaveBeenCalled();
		});

		it("focuses the new detail when detail changed during refresh (desktop-notif mid-sync)", async () => {
			// Simulates: handleSyncNewNotifications starts with detail open on
			// gh-A in SplitMode (so the refresh path runs on page 1), then
			// during the awaited refresh the user clicks a desktop notification
			// for gh-B (changing detailNotificationId). After the refresh,
			// focus should follow the new detail rather than snap back to the
			// previously focused gh-A row — otherwise the list shows two focus
			// indicators (the bug we shipped a fix for).
			vi.mocked(fetchViews).mockResolvedValue([]);
			paginationStore.page.set(1);
			(uiStore.splitModeEnabled as any).set(true);
			(detailStore.detailOpen as any).set(true);
			(detailStore.detailNotificationId as any).set("gh-A");
			// Pre-refresh: list has gh-A at index 0, focused there.
			notificationStore.pageData.set({
				items: [{ id: "1", githubId: "gh-A" }],
				total: 1,
				page: 1,
				pageSize: 50,
			} as any);
			keyboardStore.keyboardFocusIndex.set(0);

			// Mid-refresh: swap detail to gh-B and prepend gh-B to the list.
			vi.spyOn(sharedHelpers, "refresh").mockImplementation(async () => {
				(detailStore.detailNotificationId as any).set("gh-B");
				notificationStore.pageData.set({
					items: [
						{ id: "2", githubId: "gh-B" },
						{ id: "1", githubId: "gh-A" },
					],
					total: 2,
					page: 1,
					pageSize: 50,
				} as any);
			});

			await controller.handleSyncNewNotifications();
			await tick();

			// Focus should follow the new detail (gh-B at index 0), not snap
			// back to gh-A (now at index 1).
			expect(keyboardStore.setFocusIndex).toHaveBeenLastCalledWith(0);
		});
	});

	describe("refreshTagCounts", () => {
		it("fetches and updates tags", async () => {
			const mockTags = [{ id: "t1", slug: "bug", name: "Bug", unreadCount: 3 }];
			vi.mocked(fetchTags).mockResolvedValue(mockTags as any);

			await controller.refreshTagCounts();

			expect(fetchTags).toHaveBeenCalled();
			expect(viewStore.setTags).toHaveBeenCalledWith(mockTags);
		});

		it("handles errors gracefully without updating the store", async () => {
			vi.mocked(fetchTags).mockRejectedValue(new Error("Network error"));

			await controller.refreshTagCounts();

			expect(viewStore.setTags).not.toHaveBeenCalled();
		});
	});

	describe("scrollListToTop", () => {
		it("resets savedListScrollPosition and invokes the registered scroll handler", () => {
			(uiStore.savedListScrollPosition as any).set(420);
			const scrollHandler = vi.fn();
			controller.registerListScrollHandler(scrollHandler);

			controller.scrollListToTop();

			expect(get(uiStore.savedListScrollPosition)).toBe(0);
			expect(scrollHandler).toHaveBeenCalledWith(0);
		});

		it("is a no-op for the scroll handler when none is registered (but still resets saved position)", () => {
			(uiStore.savedListScrollPosition as any).set(120);

			// Should not throw despite no handler
			controller.scrollListToTop();

			expect(get(uiStore.savedListScrollPosition)).toBe(0);
		});
	});

	// The grouping store is a shared singleton: leave it as the next test expects to find it
	afterEach(() => {
		const grouping = getListGroupingStore();
		grouping.setViewGrouping(false);
		grouping.setPendingGrouping("sync-view", null);
		grouping.setGroups(null);
		vi.restoreAllMocks();
	});

	describe("syncFromData: per-view grouping", () => {
		const data = (extra: Record<string, unknown>) =>
			({
				selectedViewId: "inbox",
				initialPage: { items: [], total: 0, page: 1, pageSize: 50 },
				initialRepositoryIds: [],
				viewRepositoryDefaultKey: "sync-view",
				...extra,
			}) as any;

		it("takes the view's grouping setting from the loaded data", () => {
			const grouping = getListGroupingStore();

			controller.syncFromData(data({ viewGroupByRepository: true, initialGroups: [] }));
			expect(grouping.isEnabled()).toBe(true);

			controller.syncFromData(data({ viewGroupByRepository: false, initialGroups: null }));
			expect(grouping.isEnabled()).toBe(false);
		});

		it("remembers the section a load revealed once that load is applied", () => {
			const grouping = getListGroupingStore();

			controller.syncFromData(
				data({
					viewGroupByRepository: true,
					initialGroups: [],
					initialRevealedSection: { repositoryId: 5, shown: 12 },
				})
			);

			expect(grouping.requestOptions("sync-view").expandedIds).toContain(5);
			expect(grouping.groupLimit(5, "sync-view")).toBe(12);
		});

		it("keeps a grouping just changed here over a load from before, and reloads in that mode", () => {
			const grouping = getListGroupingStore();
			const refresh = vi.spyOn(sharedHelpers, "refresh").mockResolvedValue();
			grouping.setPendingGrouping("sync-view", true);

			controller.syncFromData(data({ viewGroupByRepository: false, initialGroups: null }));

			expect(grouping.isEnabled()).toBe(true);
			expect(refresh).toHaveBeenCalled();
		});
	});

	describe("ensureNotificationVisible", () => {
		it("grouped, reloads with the notification revealed when it isn't loaded, then focuses it", async () => {
			getListGroupingStore().setGroups(
				[{ repository: { id: 1 }, total: 9, unread: 9, collapsed: true, shown: 0 }] as never,
				"inbox",
				"scope"
			);
			notificationStore.pageData.set({ items: [], total: 0, page: 1, pageSize: 50 } as any);
			(uiStore.splitModeEnabled as any).set(true);
			const refresh = vi.spyOn(sharedHelpers, "refresh").mockImplementation(async () => {
				notificationStore.pageData.set({
					items: [
						{ id: "1", githubId: "gh-1" },
						{ id: "9", githubId: "gh-9" },
					],
					total: 2,
					page: 1,
					pageSize: 50,
				} as any);
			});

			controller.ensureNotificationVisible("gh-9");

			expect(refresh).toHaveBeenCalledWith({ reveal: "gh-9" });
			await vi.waitFor(() => expect(keyboardStore.focusAt).toHaveBeenCalledWith(1));
		});

		it("does nothing when the notification is not on the current page", () => {
			notificationStore.pageData.set({
				items: [{ id: "1", githubId: "gh-1" }],
				total: 1,
				page: 1,
				pageSize: 50,
			} as any);
			(uiStore.splitModeEnabled as any).set(true);

			controller.ensureNotificationVisible("gh-not-here");

			expect(keyboardStore.focusAt).not.toHaveBeenCalled();
		});

		it("does nothing in SingleMode even when the notification is on the page", () => {
			// Preserves the user's prior list scroll when they close the detail.
			notificationStore.pageData.set({
				items: [{ id: "1", githubId: "gh-1" }],
				total: 1,
				page: 1,
				pageSize: 50,
			} as any);
			(uiStore.splitModeEnabled as any).set(false);

			controller.ensureNotificationVisible("gh-1");

			expect(keyboardStore.focusAt).not.toHaveBeenCalled();
		});

		it("calls focusAt with the matched index in SplitMode", () => {
			// focusAt routes through pendingFocus → row scrollIntoViewMinimal.
			notificationStore.pageData.set({
				items: [
					{ id: "1", githubId: "gh-1" },
					{ id: "2", githubId: "gh-2" },
					{ id: "3", githubId: "gh-3" },
				],
				total: 3,
				page: 1,
				pageSize: 50,
			} as any);
			(uiStore.splitModeEnabled as any).set(true);

			controller.ensureNotificationVisible("gh-2");

			expect(keyboardStore.focusAt).toHaveBeenCalledWith(1);
		});

		it("does not touch savedListScrollPosition (preserves prior scroll)", () => {
			notificationStore.pageData.set({
				items: [{ id: "1", githubId: "gh-1" }],
				total: 1,
				page: 1,
				pageSize: 50,
			} as any);
			(uiStore.splitModeEnabled as any).set(true);
			(uiStore.savedListScrollPosition as any).set(250);

			controller.ensureNotificationVisible("gh-1");

			expect(get(uiStore.savedListScrollPosition)).toBe(250);
		});
	});

	describe("syncFromData", () => {
		it("syncs all state from page data", () => {
			const pageData = {
				items: [],
				total: 10,
				page: 2,
				pageSize: 50,
			};
			const viewData = {
				selectedViewId: "archive",
				initialPage: pageData,
				initialPageNumber: 2,
				initialSearchTerm: "test",
			} as any;

			controller.syncFromData(viewData);

			expect(viewStore.selectView).toHaveBeenCalled();
			expect(notificationStore.setPageData).toHaveBeenCalledWith(pageData);
			expect(paginationStore.setPage).toHaveBeenCalledWith(2);
			expect(paginationStore.setTotal).toHaveBeenCalledWith(10);
			expect(queryStore.setSearchTerm).toHaveBeenCalledWith("test");
		});
	});
});
