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
	it("is off by default and remembered globally", () => {
		const storage = memoryStorage();
		const store = createListGroupingStore(storage);
		expect(store.isEnabled()).toBe(false);

		store.setEnabled(true);

		expect(store.isEnabled()).toBe(true);
		// Survives a reload.
		expect(createListGroupingStore(storage).isEnabled()).toBe(true);
	});

	it("records explicit collapse and expand choices per repository, the latest one winning", () => {
		const store = createListGroupingStore(memoryStorage());

		store.setCollapsed([7, 8], true);
		store.setCollapsed([9], false);
		expect(store.requestOptions()).toMatchObject({ collapsedIds: [7, 8], expandedIds: [9] });

		store.setCollapsed([7], false);
		expect(store.requestOptions()).toMatchObject({ collapsedIds: [8], expandedIds: [9, 7] });
	});

	it("keeps show-more limits for the session only", () => {
		const storage = memoryStorage();
		const store = createListGroupingStore(storage);
		store.setGroupLimit(7, 15);

		expect(store.requestOptions().limits).toEqual({ 7: 15 });
		expect(createListGroupingStore(storage).requestOptions().limits).toEqual({});
	});

	it("forgets a group's show-more limit when it is collapsed, not when expanded", () => {
		const store = createListGroupingStore(null);
		store.setGroupLimit(7, 15);
		store.setGroupLimit(8, 25);
		store.setGroupLimit(9, 15);

		store.setCollapsed([9], false);
		store.setCollapsed([7, 8], true);

		expect(store.requestOptions().limits).toEqual({ 9: 15 });
		expect(store.groupLimit(7)).toBeUndefined();
	});

	it("ignores malformed stored preferences", () => {
		const read = (value: string) =>
			readGroupingPrefs(memoryStorage({ "octobud:list:grouping": value }));
		expect(read(JSON.stringify({ enabled: true, collapsed: [3, "x"], expanded: [4] }))).toEqual({
			enabled: true,
			collapsed: [],
			expanded: [4],
		});
		// The earlier per-view shape and garbage fall back to the defaults.
		expect(read(JSON.stringify({ inbox: { enabled: true } })).enabled).toBe(false);
		expect(read("not json").enabled).toBe(false);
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
