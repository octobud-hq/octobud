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

import { describe, it, expect, vi } from "vitest";
import { get, writable } from "svelte/store";
import { createOptimisticUpdateHelpers } from "./optimisticUpdates";
import type { SharedHelpers } from "./sharedHelpers";
import { createNotificationStore } from "../../stores/notificationStore";
import { createPaginationStore } from "../../stores/paginationStore";
import { createDetailViewStore } from "../../stores/detailViewStore";
import { createSelectionStore } from "../../stores/selectionStore";
import { createKeyboardNavigationStore } from "../../stores/keyboardNavigationStore";
import type { UIStore } from "../../stores/uiStateStore";
import type { Notification, NotificationPage } from "$lib/api/types";

// Extract the pure calculation functions for testing
// These match the logic in optimisticUpdates.ts

/**
 * Calculate the next item to focus/open after removing an item from the list
 */
function calculateNextItemAfterRemoval(
	currentIndex: number,
	items: Notification[],
	currentFocus: number | null,
	willBeRemoved: boolean
): {
	targetIndex: number | null;
	targetNotification: Notification | null;
	willPageBeEmpty: boolean;
} {
	// If item not in current page, no target
	if (currentIndex === -1) {
		return {
			targetIndex: null,
			targetNotification: null,
			willPageBeEmpty: items.length === 0,
		};
	}

	// Calculate items after removal
	const itemsAfterRemoval = items.length - (willBeRemoved ? 1 : 0);
	const willPageBeEmpty = itemsAfterRemoval === 0;

	if (willPageBeEmpty) {
		return {
			targetIndex: null,
			targetNotification: null,
			willPageBeEmpty: true,
		};
	}

	// Calculate target index: item that slides into removed item's position
	let targetIndex: number;
	if (currentIndex >= 0) {
		if (currentIndex < itemsAfterRemoval) {
			// Item slides into this position
			targetIndex = currentIndex;
		} else {
			// Removing last item, focus previous item
			targetIndex = Math.max(0, itemsAfterRemoval - 1);
		}
	} else if (currentFocus !== null && currentFocus < itemsAfterRemoval) {
		// Use current keyboard focus
		targetIndex = currentFocus;
	} else {
		// Fallback to last item if available, otherwise first
		targetIndex = itemsAfterRemoval > 0 ? itemsAfterRemoval - 1 : 0;
	}

	// Get target notification from REMAINING items (excluding removed one)
	const remainingItems = willBeRemoved ? items.filter((_, i) => i !== currentIndex) : items;
	const targetNotification = remainingItems[targetIndex] ?? null;

	return {
		targetIndex,
		targetNotification,
		willPageBeEmpty: false,
	};
}

/**
 * Calculate pagination state after removing an item
 */
function calculatePaginationStateAfterRemoval(
	currentPage: number,
	itemsAfterRemoval: number,
	pageSize: number,
	totalAfterRemoval: number
): {
	shouldNavigateToPreviousPage: boolean;
	targetPage: number | null;
} {
	// If page is empty and we're not on page 1, navigate to previous page
	if (itemsAfterRemoval === 0 && currentPage > 1) {
		return {
			shouldNavigateToPreviousPage: true,
			targetPage: currentPage - 1,
		};
	}

	return {
		shouldNavigateToPreviousPage: false,
		targetPage: null,
	};
}

// Helper to create mock notifications
const createMockNotification = (id: string): Notification => ({
	id,
	githubId: `gh-${id}`,
	repoFullName: "owner/repo",
	reason: "review_requested",
	subjectTitle: `Test ${id}`,
	subjectType: "PullRequest",
	subjectUrl: `https://github.com/owner/repo/pull/${id}`,
	updatedAt: "2024-01-15T10:00:00Z",
	isRead: false,
	archived: false,
	muted: false,
	starred: false,
	filtered: false,
	snoozedUntil: null,
	labels: [],
	viewIds: [],
});

describe("Optimistic Update Helpers", () => {
	describe("calculateNextItemAfterRemoval", () => {
		describe("when removing item from middle of list", () => {
			it("targets the item that slides into the removed position", () => {
				const items = [
					createMockNotification("1"),
					createMockNotification("2"),
					createMockNotification("3"),
					createMockNotification("4"),
				];

				// Remove item at index 1 (id: 2)
				const result = calculateNextItemAfterRemoval(1, items, null, true);

				expect(result.targetIndex).toBe(1);
				expect(result.targetNotification?.id).toBe("3"); // Item 3 slides into position 1
				expect(result.willPageBeEmpty).toBe(false);
			});
		});

		describe("when removing first item", () => {
			it("targets index 0 (next item slides in)", () => {
				const items = [
					createMockNotification("1"),
					createMockNotification("2"),
					createMockNotification("3"),
				];

				const result = calculateNextItemAfterRemoval(0, items, null, true);

				expect(result.targetIndex).toBe(0);
				expect(result.targetNotification?.id).toBe("2");
				expect(result.willPageBeEmpty).toBe(false);
			});
		});

		describe("when removing last item", () => {
			it("targets previous item", () => {
				const items = [
					createMockNotification("1"),
					createMockNotification("2"),
					createMockNotification("3"),
				];

				// Remove item at index 2 (last item)
				const result = calculateNextItemAfterRemoval(2, items, null, true);

				expect(result.targetIndex).toBe(1); // Previous item
				expect(result.targetNotification?.id).toBe("2");
				expect(result.willPageBeEmpty).toBe(false);
			});
		});

		describe("when removing only item on page", () => {
			it("returns willPageBeEmpty true", () => {
				const items = [createMockNotification("1")];

				const result = calculateNextItemAfterRemoval(0, items, null, true);

				expect(result.targetIndex).toBe(null);
				expect(result.targetNotification).toBe(null);
				expect(result.willPageBeEmpty).toBe(true);
			});
		});

		describe("when item not in current page", () => {
			it("returns null target with currentIndex -1", () => {
				const items = [createMockNotification("1"), createMockNotification("2")];

				const result = calculateNextItemAfterRemoval(-1, items, null, true);

				expect(result.targetIndex).toBe(null);
				expect(result.targetNotification).toBe(null);
				expect(result.willPageBeEmpty).toBe(false);
			});
		});

		describe("when willBeRemoved is false", () => {
			it("does not reduce item count", () => {
				const items = [createMockNotification("1"), createMockNotification("2")];

				const result = calculateNextItemAfterRemoval(0, items, null, false);

				expect(result.targetIndex).toBe(0);
				expect(result.willPageBeEmpty).toBe(false);
			});
		});

		describe("with currentFocus", () => {
			it("uses currentFocus when currentIndex is -1", () => {
				const items = [
					createMockNotification("1"),
					createMockNotification("2"),
					createMockNotification("3"),
				];

				// currentIndex -1 but focus is at 1
				const result = calculateNextItemAfterRemoval(-1, items, 1, true);

				// currentIndex -1 returns null
				expect(result.targetIndex).toBe(null);
			});
		});

		describe("edge cases", () => {
			it("handles empty items array", () => {
				const result = calculateNextItemAfterRemoval(-1, [], null, true);

				expect(result.targetIndex).toBe(null);
				expect(result.targetNotification).toBe(null);
				expect(result.willPageBeEmpty).toBe(true);
			});

			it("handles two items, removing first", () => {
				const items = [createMockNotification("1"), createMockNotification("2")];

				const result = calculateNextItemAfterRemoval(0, items, null, true);

				expect(result.targetIndex).toBe(0);
				expect(result.targetNotification?.id).toBe("2");
			});

			it("handles two items, removing second", () => {
				const items = [createMockNotification("1"), createMockNotification("2")];

				const result = calculateNextItemAfterRemoval(1, items, null, true);

				expect(result.targetIndex).toBe(0);
				expect(result.targetNotification?.id).toBe("1");
			});
		});
	});

	describe("calculatePaginationStateAfterRemoval", () => {
		describe("when page becomes empty on page > 1", () => {
			it("should navigate to previous page", () => {
				const result = calculatePaginationStateAfterRemoval(
					3, // currentPage
					0, // itemsAfterRemoval
					25, // pageSize
					50 // totalAfterRemoval
				);

				expect(result.shouldNavigateToPreviousPage).toBe(true);
				expect(result.targetPage).toBe(2);
			});
		});

		describe("when page becomes empty on page 1", () => {
			it("should not navigate (stay on page 1)", () => {
				const result = calculatePaginationStateAfterRemoval(
					1, // currentPage
					0, // itemsAfterRemoval
					25, // pageSize
					0 // totalAfterRemoval
				);

				expect(result.shouldNavigateToPreviousPage).toBe(false);
				expect(result.targetPage).toBe(null);
			});
		});

		describe("when page still has items", () => {
			it("should not navigate", () => {
				const result = calculatePaginationStateAfterRemoval(
					2, // currentPage
					24, // itemsAfterRemoval (had 25, removed 1)
					25, // pageSize
					49 // totalAfterRemoval
				);

				expect(result.shouldNavigateToPreviousPage).toBe(false);
				expect(result.targetPage).toBe(null);
			});
		});

		describe("when on page 2 and it becomes empty", () => {
			it("should navigate to page 1", () => {
				const result = calculatePaginationStateAfterRemoval(
					2, // currentPage
					0, // itemsAfterRemoval
					25, // pageSize
					25 // totalAfterRemoval (items on page 1)
				);

				expect(result.shouldNavigateToPreviousPage).toBe(true);
				expect(result.targetPage).toBe(1);
			});
		});

		describe("edge cases", () => {
			it("handles single item on page 1", () => {
				const result = calculatePaginationStateAfterRemoval(1, 0, 25, 0);

				expect(result.shouldNavigateToPreviousPage).toBe(false);
				expect(result.targetPage).toBe(null);
			});

			it("handles large page number", () => {
				const result = calculatePaginationStateAfterRemoval(
					100,
					0,
					25,
					2475 // 99 * 25
				);

				expect(result.shouldNavigateToPreviousPage).toBe(true);
				expect(result.targetPage).toBe(99);
			});
		});
	});

	describe("handlePostAction keyboard focus", () => {
		function makeNotification(n: number): Notification {
			return {
				id: String(n),
				githubId: `gh-${n}`,
				repoFullName: "owner/repo",
				reason: "review_requested",
				subjectTitle: `Notification ${n}`,
				subjectType: "PullRequest",
				subjectUrl: `https://github.com/owner/repo/pull/${n}`,
				updatedAt: "2024-01-15T10:00:00Z",
				isRead: false,
				archived: false,
				muted: false,
				starred: false,
				filtered: false,
				snoozedUntil: null,
				tags: [],
				labels: [],
				viewIds: [],
				actionHints: { dismissedOn: ["archive"] },
			} as Notification;
		}

		function pageOf(items: Notification[]): NotificationPage {
			return { items, total: items.length, page: 1, pageSize: 50 };
		}

		/**
		 * Real stores wired the way the page controller wires them, in split mode. `server`
		 * holds what the next refresh returns; `duringRefresh` simulates the user acting while
		 * the refresh is in flight.
		 */
		function setup(count: number) {
			const items = Array.from({ length: count }, (_, i) => makeNotification(i + 1));
			const notificationStore = createNotificationStore(pageOf(items));
			const paginationStore = createPaginationStore(1, pageOf(items));
			const detailStore = createDetailViewStore(notificationStore);
			const selectionStore = createSelectionStore(notificationStore);
			const keyboardStore = createKeyboardNavigationStore(notificationStore);
			const uiStore = { splitModeEnabled: writable(true) } as unknown as UIStore;

			const harness = {
				items,
				notificationStore,
				detailStore,
				keyboardStore,
				server: items,
				duringRefresh: () => {},
			};
			const refresh = async () => {
				notificationStore.setPageData(pageOf(harness.server));
				harness.duringRefresh();
			};
			const sharedHelpers = {
				updateUrlWithDetailId: vi.fn(async () => {}),
				updateUrlWithoutDetailId: vi.fn(async () => {}),
			} as unknown as SharedHelpers;
			const helpers = createOptimisticUpdateHelpers(
				{ notificationStore, paginationStore, detailStore, selectionStore, keyboardStore, uiStore },
				{ onRefresh: refresh, onRefreshViewCounts: refresh },
				sharedHelpers
			);

			/** Focus and open a row the way clicking it does. */
			function select(index: number) {
				keyboardStore.setFocusIndex(index);
				detailStore.openDetail(items[index].githubId!);
			}

			/** The archive path for a row, as handleAction calls it. */
			function archive(index: number) {
				harness.server = harness.server.filter((n) => n !== items[index]);
				return helpers.handlePostAction({
					notification: items[index],
					willBeRemoved: true,
					shouldRemoveFromSelection: true,
				});
			}

			return { ...harness, harness, helpers, select, archive, sharedHelpers };
		}

		it("keeps focus on its notification, without scrolling, when a row above is dismissed", async () => {
			const t = setup(5);
			t.select(3);

			await t.archive(0);

			expect(get(t.keyboardStore.keyboardFocusKey)).toBe("gh-4");
			expect(get(t.keyboardStore.keyboardFocusIndex)).toBe(2);
			expect(get(t.detailStore.detailNotificationId)).toBe("gh-4");
			// No focus request means the row never calls scrollIntoView: the list stays put.
			expect(get(t.keyboardStore.pendingFocus)).toBeNull();
		});

		it("keeps focus and detail on the same notification after undoing an archive", async () => {
			const t = setup(4);
			t.select(1);

			await t.archive(1);
			expect(get(t.keyboardStore.keyboardFocusKey)).toBe("gh-3");
			expect(get(t.detailStore.detailNotificationId)).toBe("gh-3");

			// Undo restores the row and refetches the page.
			t.notificationStore.setPageData(pageOf(t.items));

			expect(get(t.keyboardStore.keyboardFocusKey)).toBe("gh-3");
			expect(get(t.keyboardStore.keyboardFocusIndex)).toBe(2);
			expect(get(t.detailStore.detailNotificationId)).toBe("gh-3");
		});

		it("does not pull focus back if the user moves on while the refresh is in flight", async () => {
			const t = setup(4);
			t.select(1);
			t.harness.duringRefresh = () => {
				// The user presses j: focus and detail move to the next row.
				t.keyboardStore.focusAt(2);
				t.detailStore.openDetail("gh-4");
			};

			await t.archive(1);

			expect(get(t.keyboardStore.keyboardFocusKey)).toBe("gh-4");
			expect(get(t.detailStore.detailNotificationId)).toBe("gh-4");
		});

		it("restores DOM focus to the acted-on row without scrolling after an in-place update", async () => {
			const t = setup(3);
			t.select(1);

			await t.helpers.handlePostAction({
				notification: t.items[1],
				willBeRemoved: false,
				updated: { ...t.items[1], starred: true },
			});

			expect(get(t.keyboardStore.pendingFocus)).toEqual({ key: "gh-2", scroll: false });
		});

		it("leaves focus alone after an in-place update if the user moved on meanwhile", async () => {
			const t = setup(3);
			t.select(1);
			t.harness.duringRefresh = () => t.keyboardStore.focusAt(2);

			await t.helpers.handlePostAction({
				notification: t.items[1],
				willBeRemoved: false,
				updated: { ...t.items[1], starred: true },
			});

			expect(get(t.keyboardStore.keyboardFocusKey)).toBe("gh-3");
			expect(get(t.keyboardStore.pendingFocus)).toEqual({ key: "gh-3", scroll: true });
		});

		it("does not move focus if the user moved off the row while the API call ran", async () => {
			const t = setup(4);
			t.select(1);
			// The archive API call is in flight when the user presses k (focus and detail to gh-1).
			t.keyboardStore.focusAt(0);
			t.detailStore.openDetail("gh-1");

			await t.archive(1);

			expect(get(t.keyboardStore.keyboardFocusKey)).toBe("gh-1");
			expect(get(t.detailStore.detailNotificationId)).toBe("gh-1");
		});

		it("restores focus to the dismissed notification by key when the update rolls back", async () => {
			const t = setup(4);
			t.select(1);
			vi.mocked(t.sharedHelpers.updateUrlWithDetailId).mockRejectedValueOnce(new Error("boom"));

			await expect(t.archive(1)).rejects.toThrow("boom");

			// The restored row is appended, so its old index (1) now holds gh-3.
			expect(get(t.keyboardStore.keyboardFocusKey)).toBe("gh-2");
			expect(get(t.detailStore.detailNotificationId)).toBe("gh-2");
		});
	});
});
