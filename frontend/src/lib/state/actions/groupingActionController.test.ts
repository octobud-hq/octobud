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
import { createGroupingActionController } from "./groupingActionController";
import type { SharedHelpers } from "./sharedHelpers";
import { createNotificationStore } from "../../stores/notificationStore";
import { createKeyboardNavigationStore } from "../../stores/keyboardNavigationStore";
import { createDetailViewStore } from "../../stores/detailViewStore";
import { createListGroupingStore } from "../../stores/listGroupingStore";
import type { UIStore } from "../../stores/uiStateStore";
import type { Notification, RepositoryGroupSummary } from "$lib/api/types";
import type { ControllerOptions } from "../interfaces/common";
import { updateViewSettings } from "$lib/api/views";
import { toastStore } from "$lib/stores/toastStore";

vi.mock("$lib/api/views", () => ({ updateViewSettings: vi.fn() }));
vi.mock("$lib/stores/toastStore", () => ({ toastStore: { error: vi.fn() } }));

function notification(id: string, repositoryId: number): Notification {
	return {
		id,
		githubId: `gh-${id}`,
		repositoryId,
		repoFullName: `org/repo-${repositoryId}`,
		reason: "subscribed",
		subjectTitle: id,
		subjectType: "PullRequest",
		subjectUrl: "",
		updatedAt: "2026-01-01T00:00:00Z",
		isRead: false,
		archived: false,
		muted: false,
		starred: false,
		filtered: false,
		snoozedUntil: null,
		tags: [],
		labels: [],
		viewIds: [],
	} as Notification;
}

function group(id: number, total: number, collapsed = false): RepositoryGroupSummary {
	return {
		repository: { id, name: `repo-${id}`, fullName: `org/repo-${id}` },
		total,
		unread: total,
		collapsed,
		shown: collapsed ? 0 : total,
	} as RepositoryGroupSummary;
}

/**
 * Outline: header 1, a1, a2, header 2 (collapsed, no rows), header 3, c1. With group1Total
 * above 2, section 1 has more to show: its "Show more" follows a2.
 * `refresh` re-derives the groups' collapsed flags from the store's choices and loads as many
 * of section 1's notifications (a1, a2, a3, ...) as its limit asks for, like the server.
 */
function setup({
	splitMode = false,
	detailOpen = false,
	group1Total = 2,
	options = {} as ControllerOptions,
	viewKey = null as string | null | (() => string | null),
} = {}) {
	const sectionOne = (count: number) =>
		Array.from({ length: count }, (_, i) => notification(`a${i + 1}`, 1));
	const items = [...sectionOne(2), notification("c1", 3)];
	const notificationStore = createNotificationStore({ items, total: 4, page: 1, pageSize: 4 });
	const keyboardStore = createKeyboardNavigationStore(notificationStore);
	const detailStore = createDetailViewStore(notificationStore);
	if (detailOpen) detailStore.openDetail("gh-a1");
	const grouping = createListGroupingStore(null);
	const initial = [{ ...group(1, group1Total), shown: 2 }, group(2, 1, true), group(3, 1)];
	grouping.setGroups(initial, "inbox", "scope");
	const applyRefresh = () => {
		const { collapsedIds, expandedIds, limits } = grouping.requestOptions();
		const shownInOne = Math.min(limits[1] ?? 2, group1Total);
		const loaded = [...sectionOne(shownInOne), notification("c1", 3)];
		notificationStore.setPageData({ items: loaded, total: loaded.length, page: 1, pageSize: 50 });
		grouping.setGroups(
			initial.map((g) => ({
				...g,
				shown: g.repository.id === 1 ? shownInOne : g.shown,
				collapsed: collapsedIds.includes(g.repository.id)
					? true
					: expandedIds.includes(g.repository.id)
						? false
						: g.collapsed,
			})),
			"inbox",
			"scope"
		);
	};
	const sharedHelpers = {
		refresh: vi.fn(async () => applyRefresh()),
	} as unknown as SharedHelpers;
	const detailActions = { handleOpenInlineDetail: vi.fn(async () => {}) };
	const controller = createGroupingActionController(
		{
			notificationStore,
			keyboardStore,
			uiStore: { splitModeEnabled: writable(splitMode) } as unknown as UIStore,
			detailStore,
		},
		grouping,
		options,
		sharedHelpers,
		detailActions,
		typeof viewKey === "function" ? viewKey : () => viewKey
	);
	const focus = () => {
		const header = get(grouping.focusedGroupId);
		const showMore = get(grouping.focusedShowMoreId);
		if (header !== null) return `header ${header}`;
		if (showMore !== null) return `more ${showMore}`;
		return get(keyboardStore.keyboardFocusKey);
	};
	return {
		items,
		keyboardStore,
		grouping,
		sharedHelpers,
		applyRefresh,
		detailActions,
		controller,
		focus,
	};
}

describe("groupingActionController", () => {
	it("without a view to save it for, toggles grouping on screen and refreshes", async () => {
		const t = setup();

		await t.controller.toggleRepositoryGrouping();

		expect(t.grouping.isEnabled()).toBe(true);
		expect(t.sharedHelpers.refresh).toHaveBeenCalled();
	});

	describe("per-view grouping", () => {
		it("saves it for the view on screen, then reloads the views and the list", async () => {
			let finishSave: () => void = () => {};
			vi.mocked(updateViewSettings).mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						finishSave = () => resolve({ groupByRepository: true });
					})
			);
			const invalidateViews = vi.fn(async () => {});
			const t = setup({ options: { invalidateViews }, viewKey: "tag-7" });

			const toggling = t.controller.toggleRepositoryGrouping();
			// The toggle answers at once, and loads of the view use the new setting meanwhile
			expect(t.grouping.isEnabled()).toBe(true);
			expect(t.grouping.groupingFor("tag-7", false)).toBe(true);
			expect(updateViewSettings).toHaveBeenCalledWith("tag-7", { groupByRepository: true });
			expect(invalidateViews).not.toHaveBeenCalled();

			finishSave();
			await toggling;
			expect(invalidateViews).toHaveBeenCalledTimes(1);
			// The reloaded views carry the setting now
			expect(t.grouping.groupingFor("tag-7", false)).toBe(false);
			expect(t.sharedHelpers.refresh).not.toHaveBeenCalled();
		});

		it("puts it back when the save fails, and refreshes the list in case it already changed", async () => {
			vi.mocked(updateViewSettings).mockRejectedValueOnce(new Error("offline"));
			const invalidateViews = vi.fn(async () => {});
			const t = setup({ options: { invalidateViews }, viewKey: "inbox" });

			await t.controller.toggleRepositoryGrouping();

			expect(t.grouping.isEnabled()).toBe(false);
			expect(t.grouping.groupingFor("inbox", false)).toBe(false);
			expect(toastStore.error).toHaveBeenCalled();
			expect(invalidateViews).not.toHaveBeenCalled();
			expect(t.sharedHelpers.refresh).toHaveBeenCalled();
		});

		it("only reloads the views when the user moved to another view while it saved", async () => {
			let finishSave: () => void = () => {};
			vi.mocked(updateViewSettings).mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						finishSave = () => resolve({ groupByRepository: true });
					})
			);
			let onScreen = "inbox";
			const invalidateViews = vi.fn(async () => {});
			const navigateToUrl = vi.fn(async () => {});
			const t = setup({ options: { invalidateViews, navigateToUrl }, viewKey: () => onScreen });

			const toggling = t.controller.toggleRepositoryGrouping();
			onScreen = "archive";
			finishSave();
			await toggling;

			expect(invalidateViews).toHaveBeenCalledTimes(1);
			expect(navigateToUrl).not.toHaveBeenCalled();
			expect(t.grouping.groupingFor("inbox", false)).toBe(false);
		});

		it("doesn't let a first toggle finishing undo what a second one left pending", async () => {
			const saves: Array<() => void> = [];
			vi.mocked(updateViewSettings).mockImplementation(
				(_key, update) =>
					new Promise((resolve) => {
						saves.push(() => resolve({ groupByRepository: update.groupByRepository ?? false }));
					})
			);
			const invalidateViews = vi.fn(async () => {});
			const t = setup({ options: { invalidateViews }, viewKey: "inbox" });

			const first = t.controller.toggleRepositoryGrouping(); // on
			const second = t.controller.toggleRepositoryGrouping(); // off again
			saves[0]();
			await first;
			// The second toggle's choice still wins for loads of the view
			expect(t.grouping.groupingFor("inbox", true)).toBe(false);

			saves[1]();
			await second;
			expect(t.grouping.groupingFor("inbox", true)).toBe(true);
			vi.mocked(updateViewSettings).mockReset();
		});
	});

	it("walks headers and rows with j/k, skipping the rows of collapsed sections", async () => {
		const t = setup();
		const visited: Array<string | null> = [];
		while (await t.controller.moveRepositoryOutlineFocus(1)) {
			visited.push(t.focus());
		}
		expect(visited).toEqual(["header 1", "gh-a1", "gh-a2", "header 2", "header 3", "gh-c1"]);

		await t.controller.moveRepositoryOutlineFocus(-1);
		expect(t.focus()).toBe("header 3");
	});

	it("keeps a header and a row from both having focus", async () => {
		const t = setup();
		t.controller.focusRepositoryGroupHeader(1);
		expect(get(t.keyboardStore.keyboardFocusKey)).toBeNull();

		t.keyboardStore.focusAt(0); // e.g. a click on a row
		expect(get(t.grouping.focusedGroupId)).toBeNull();
	});

	it("jumps header to header with [ and ]", async () => {
		const t = setup();
		t.keyboardStore.setFocusIndex(1); // a2

		await t.controller.focusAdjacentRepositoryGroup(1);
		expect(t.focus()).toBe("header 2");
		await t.controller.focusAdjacentRepositoryGroup(1);
		expect(t.focus()).toBe("header 3");
		expect(await t.controller.focusAdjacentRepositoryGroup(1)).toBe(false);

		await t.controller.focusAdjacentRepositoryGroup(-1);
		expect(t.focus()).toBe("header 2");
	});

	it("collapses a row's section and moves focus to its header", async () => {
		const t = setup();
		t.keyboardStore.setFocusIndex(1); // a2

		expect(await t.controller.collapseFocusedRepositoryGroup()).toBe(true);

		expect(t.focus()).toBe("header 1");
		expect(t.grouping.requestOptions().collapsedIds).toEqual([1]);
	});

	it("expands a collapsed header, then steps into the section", async () => {
		const t = setup();
		t.controller.focusRepositoryGroupHeader(3);
		await t.controller.collapseFocusedRepositoryGroup();
		expect(t.grouping.requestOptions().collapsedIds).toEqual([3]);

		await t.controller.expandFocusedRepositoryGroup();
		expect(t.grouping.requestOptions().expandedIds).toEqual([3]);
		expect(t.focus()).toBe("header 3");

		await t.controller.expandFocusedRepositoryGroup();
		expect(t.focus()).toBe("gh-c1");
	});

	it("opens the reading pane when j/k land on a row in split mode, not on a header", async () => {
		const t = setup({ splitMode: true });

		await t.controller.moveRepositoryOutlineFocus(1); // header 1
		expect(t.detailActions.handleOpenInlineDetail).not.toHaveBeenCalled();
		await t.controller.moveRepositoryOutlineFocus(1); // a1
		expect(t.detailActions.handleOpenInlineDetail).toHaveBeenCalledWith(t.items[0]);
	});

	it("does not navigate the outline while a single-mode detail hides the list", () => {
		const t = setup({ detailOpen: true });
		expect(t.controller.canNavigateRepositoryOutline()).toBe(false);
	});

	it("collapses all sections, keeping focus on the focused row's header", async () => {
		const t = setup();
		t.keyboardStore.setFocusIndex(2); // c1

		await t.controller.setAllRepositoryGroupsCollapsed(true);

		expect(t.grouping.requestOptions().collapsedIds).toEqual([1, 2, 3]);
		expect(t.focus()).toBe("header 3");
	});

	it("reports the focused section, from a focused header or a focused row", () => {
		const t = setup();
		expect(t.controller.focusedRepositoryGroup()).toBeNull();

		t.keyboardStore.setFocusIndex(2); // c1
		expect(t.controller.focusedRepositoryGroup()?.repository.id).toBe(3);

		t.controller.focusRepositoryGroupHeader(2);
		expect(t.controller.focusedRepositoryGroup()?.repository.id).toBe(2);
	});

	it("shows more of a group by raising its limit past what is loaded", async () => {
		const t = setup();

		await t.controller.showMoreInRepositoryGroup(1);

		expect(t.grouping.requestOptions().limits).toEqual({ 1: 12 });
	});

	describe("Show more", () => {
		/** Walk j/k until focus is on section 1's "Show more" (header 1, a1, a2, more 1). */
		async function focusShowMore(t: ReturnType<typeof setup>) {
			for (let i = 0; i < 4; i++) await t.controller.moveRepositoryOutlineFocus(1);
			expect(t.focus()).toBe("more 1");
		}

		it("is a j/k stop after the rows of a section with more to show", async () => {
			const t = setup({ group1Total: 4 });
			const visited: Array<string | null> = [];
			while (await t.controller.moveRepositoryOutlineFocus(1)) {
				visited.push(t.focus());
			}
			expect(visited).toEqual([
				"header 1",
				"gh-a1",
				"gh-a2",
				"more 1",
				"header 2",
				"header 3",
				"gh-c1",
			]);

			await t.controller.moveRepositoryOutlineFocus(-1); // header 3
			await t.controller.moveRepositoryOutlineFocus(-1); // header 2
			await t.controller.moveRepositoryOutlineFocus(-1);
			expect(t.focus()).toBe("more 1");
		});

		it("moves focus to the first row it loaded when activated from the keyboard", async () => {
			const t = setup({ group1Total: 4 });
			await focusShowMore(t);

			await t.controller.showMoreInRepositoryGroup(1);

			expect(t.grouping.requestOptions().limits).toEqual({ 1: 12 });
			expect(t.focus()).toBe("gh-a3");
		});

		it("opens the row it moves to in split mode, as j does", async () => {
			const t = setup({ group1Total: 4, splitMode: true });
			await focusShowMore(t);
			t.detailActions.handleOpenInlineDetail.mockClear();

			await t.controller.showMoreInRepositoryGroup(1);

			expect(t.detailActions.handleOpenInlineDetail).toHaveBeenCalledWith(
				expect.objectContaining({ id: "a3" })
			);
		});

		it("leaves focus alone when used with focus elsewhere (a click)", async () => {
			const t = setup({ group1Total: 4 });
			t.keyboardStore.focusAt(0); // a1

			await t.controller.showMoreInRepositoryGroup(1);

			expect(t.focus()).toBe("gh-a1");
		});

		it("keeps focus where the user moved it while loading", async () => {
			const t = setup({ group1Total: 4 });
			await focusShowMore(t);
			vi.mocked(t.sharedHelpers.refresh).mockImplementationOnce(async () => {
				await t.controller.moveRepositoryOutlineFocus(-1); // k, back to a2
				t.applyRefresh();
			});

			await t.controller.showMoreInRepositoryGroup(1);

			expect(t.focus()).toBe("gh-a2");
		});

		it("stays focused when nothing new arrived and there is still more", async () => {
			const t = setup({ group1Total: 4 });
			await focusShowMore(t);
			vi.mocked(t.sharedHelpers.refresh).mockImplementationOnce(async () => {});

			await t.controller.showMoreInRepositoryGroup(1);

			expect(t.focus()).toBe("more 1");
		});

		it("hands focus to the section's last row when it goes away, without opening it", async () => {
			const t = setup({ group1Total: 4, splitMode: true });
			t.grouping.focusShowMore(1);

			// A background refresh finds the section now shows everything it has.
			t.grouping.setGroups(
				[group(1, 2), group(2, 1, true), group(3, 1)].map((g) => ({ ...g })),
				"inbox",
				"scope"
			);

			expect(t.focus()).toBe("gh-a2");
			expect(t.detailActions.handleOpenInlineDetail).not.toHaveBeenCalled();
		});

		it("collapses its section with ← and moves focus to the header", async () => {
			const t = setup({ group1Total: 4 });
			await focusShowMore(t);

			expect(await t.controller.collapseFocusedRepositoryGroup()).toBe(true);

			expect(t.focus()).toBe("header 1");
			expect(t.grouping.requestOptions().collapsedIds).toEqual([1]);
		});

		it("is undone by collapsing: the section comes back with its newest few", async () => {
			const t = setup({ group1Total: 4 });
			await t.controller.showMoreInRepositoryGroup(1);
			expect(t.grouping.requestOptions().limits).toEqual({ 1: 12 });

			await t.controller.setRepositoryGroupCollapsed(1, true);
			await t.controller.setRepositoryGroupCollapsed(1, false);

			expect(t.grouping.requestOptions().limits).toEqual({});
			expect(t.controller.focusedRepositoryGroup()).toBeNull();
			t.controller.focusRepositoryGroupHeader(1);
			expect(t.controller.focusedRepositoryGroup()?.shown).toBe(2);
		});

		it("is undone for every section by collapsing all", async () => {
			const t = setup({ group1Total: 4 });
			await t.controller.showMoreInRepositoryGroup(1);

			await t.controller.setAllRepositoryGroupsCollapsed(true);

			expect(t.grouping.requestOptions().limits).toEqual({});
		});

		it("counts as focus in its section (for + and p)", async () => {
			const t = setup({ group1Total: 4 });
			await focusShowMore(t);

			expect(t.controller.focusedRepositoryGroup()?.repository.id).toBe(1);
		});
	});
});
