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

import { describe, it, expect } from "vitest";
import { get } from "svelte/store";
import { createListGroupingStore, groupScope, readGroupingPrefs } from "./listGroupingStore";

function memoryStorage(initial: Record<string, string> = {}): Storage {
	const data = new Map(Object.entries(initial));
	return {
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => void data.set(key, value),
		removeItem: (key) => void data.delete(key),
		clear: () => data.clear(),
		key: (index) => [...data.keys()][index] ?? null,
		get length() {
			return data.size;
		},
	};
}

describe("listGroupingStore", () => {
	it("holds the grouping setting of the view on screen, off until a view says otherwise", () => {
		const storage = memoryStorage({ "octobud:list:grouping": JSON.stringify({ enabled: true }) });
		const store = createListGroupingStore(storage);
		// The old global on/off is not carried over: grouping is each view's setting now
		expect(store.isEnabled()).toBe(false);

		store.setViewGrouping(true);
		expect(store.isEnabled()).toBe(true);
		expect(get(store.enabled)).toBe(true);
	});

	it("prefers a view's grouping changed here over the views as last loaded, until cleared", () => {
		const store = createListGroupingStore(null);
		expect(store.groupingFor("inbox", false)).toBe(false);

		store.setPendingGrouping("inbox", true);
		expect(store.groupingFor("inbox", false)).toBe(true);
		expect(store.groupingFor("archive", false)).toBe(false);

		store.setPendingGrouping("inbox", null);
		expect(store.groupingFor("inbox", false)).toBe(false);
	});

	it("records explicit collapse and expand choices per repository, the latest one winning", () => {
		const store = createListGroupingStore(memoryStorage());

		store.setCollapsed([7, 8], true, "inbox");
		store.setCollapsed([9], false, "inbox");
		expect(store.requestOptions("inbox")).toMatchObject({ collapsedIds: [7, 8], expandedIds: [9] });

		store.setCollapsed([7], false, "inbox");
		expect(store.requestOptions("inbox")).toMatchObject({
			collapsedIds: [8],
			expandedIds: [9, 7],
		});
	});

	it("keeps each view's collapsed sections apart, and remembers them", () => {
		const storage = memoryStorage();
		const store = createListGroupingStore(storage);

		// Done with a repository's issues in one view; its pull requests still need a look
		store.setCollapsed([7], true, "issues-view");

		expect(store.requestOptions("issues-view").collapsedIds).toEqual([7]);
		expect(store.requestOptions("prs-view").collapsedIds).toEqual([]);
		// Survives a reload.
		expect(createListGroupingStore(storage).requestOptions("issues-view").collapsedIds).toEqual([
			7,
		]);
	});

	it("applies to the view on screen when no view is given", () => {
		const store = createListGroupingStore(null);
		store.setGroups([], "starred", "scope");

		store.setCollapsed([3], true);
		store.setGroupLimit(4, 15);

		expect(store.currentViewKey()).toBe("starred");
		expect(store.requestOptions("starred")).toMatchObject({ collapsedIds: [3], limits: { 4: 15 } });
		expect(store.requestOptions("inbox")).toMatchObject({ collapsedIds: [], limits: {} });
	});

	it("forgets the least recently changed views beyond its limit", () => {
		const store = createListGroupingStore(null);
		for (let view = 0; view < 101; view++) {
			store.setCollapsed([1], true, `view-${view}`);
		}
		expect(store.requestOptions("view-0").collapsedIds).toEqual([]);
		expect(store.requestOptions("view-1").collapsedIds).toEqual([1]);

		// Changing a view again keeps it among the most recent
		store.setCollapsed([2], true, "view-1");
		store.setCollapsed([1], true, "view-101");
		expect(store.requestOptions("view-1").collapsedIds).toEqual([1, 2]);
		expect(store.requestOptions("view-2").collapsedIds).toEqual([]);
	});

	it("keeps show-more limits per view, for the session only", () => {
		const storage = memoryStorage();
		const store = createListGroupingStore(storage);
		store.setGroupLimit(7, 15, "inbox");

		expect(store.requestOptions("inbox").limits).toEqual({ 7: 15 });
		expect(store.requestOptions("starred").limits).toEqual({});
		expect(createListGroupingStore(storage).requestOptions("inbox").limits).toEqual({});
	});

	it("forgets a group's show-more limit when it is collapsed, not when expanded", () => {
		const store = createListGroupingStore(null);
		store.setGroupLimit(7, 15, "inbox");
		store.setGroupLimit(8, 25, "inbox");
		store.setGroupLimit(9, 15, "inbox");
		store.setGroupLimit(7, 15, "starred");

		store.setCollapsed([9], false, "inbox");
		store.setCollapsed([7, 8], true, "inbox");

		expect(store.requestOptions("inbox").limits).toEqual({ 9: 15 });
		expect(store.groupLimit(7, "inbox")).toBeUndefined();
		expect(store.groupLimit(7, "starred")).toBe(15);
	});

	it("ignores malformed stored preferences", () => {
		const read = (value: string) =>
			readGroupingPrefs(memoryStorage({ "octobud:list:grouping": value }));
		expect(
			read(
				JSON.stringify({
					enabled: true,
					views: { inbox: { collapsed: [3, "x"], expanded: [4] }, broken: "nope" },
				})
			)
		).toEqual({ views: { inbox: { collapsed: [], expanded: [4] } } });
		// Choices from before they were kept per view, and the old global toggle, are dropped
		expect(read(JSON.stringify({ enabled: true, collapsed: [3], expanded: [] }))).toEqual({
			views: {},
		});
		// Garbage falls back to the defaults.
		expect(read("not json")).toEqual({ views: {} });
		expect(read("null")).toEqual({ views: {} });
	});

	it("drops header focus when its group goes away", () => {
		const store = createListGroupingStore(null);
		const group = (id: number) =>
			({ repository: { id }, total: 1, unread: 0, collapsed: false, shown: 1 }) as never;
		store.setGroups([group(1), group(2)], "inbox", "scope");
		store.focusGroupHeader(2);

		store.setGroups([group(1)], "inbox", "scope");

		expect(get(store.focusedGroupId)).toBeNull();

		store.focusShowMore(1);
		store.setGroups([group(2)], "inbox", "scope");
		expect(get(store.focusedShowMoreId)).toBeNull();
	});

	it("gives focus to one header or one Show more at a time", () => {
		const store = createListGroupingStore(null);

		store.focusGroupHeader(1);
		store.focusShowMore(2);
		expect(get(store.focusedGroupId)).toBeNull();
		expect(get(store.focusedShowMoreId)).toBe(2);

		store.focusGroupHeader(3);
		expect(get(store.focusedShowMoreId)).toBeNull();
		expect(get(store.focusedGroupId)).toBe(3);

		// No header (a row took focus): neither keeps it.
		store.focusShowMore(4);
		store.focusGroupHeader(null);
		expect(get(store.focusedGroupId)).toBeNull();
		expect(get(store.focusedShowMoreId)).toBeNull();
	});
});

describe("onScreenOrder", () => {
	it("returns the on-screen group order only for the view it belongs to", () => {
		const store = createListGroupingStore(null);
		const group = (id: number) =>
			({ repository: { id }, total: 1, unread: 0, collapsed: false, shown: 1 }) as never;
		const scope = groupScope("in:inbox", [2, 1]);
		store.setGroups([group(3), group(1)], "inbox", scope);

		expect(store.onScreenOrder("inbox", groupScope("in:inbox", [1, 2]))).toEqual([3, 1]);
		expect(store.onScreenOrder("starred", scope)).toBeNull();
		// A new query or repository filter starts from the server's order.
		expect(store.onScreenOrder("inbox", groupScope("in:inbox is:unread", [1, 2]))).toBeNull();
		expect(store.onScreenOrder("inbox", groupScope("in:inbox", [1]))).toBeNull();

		store.setGroups(null);
		expect(store.onScreenOrder("inbox", scope)).toBeNull();
	});

	it("leaves out groups that were pinned, so an unpinned one is placed by activity", () => {
		const store = createListGroupingStore(null);
		const group = (id: number, pinned = false) =>
			({ repository: { id }, total: 1, unread: 0, collapsed: false, shown: 1, pinned }) as never;
		const scope = groupScope("in:inbox", []);
		store.setGroups([group(5, true), group(3), group(1)], "inbox", scope);

		expect(store.onScreenOrder("inbox", scope)).toEqual([3, 1]);
	});
});
