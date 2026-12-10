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
import type { Notification, RepositoryGroupSummary } from "$lib/api/types";
import {
	focusesOneRepository,
	hasMoreToShow,
	notificationInSlot,
	pendingRefills,
	rememberRevealedSection,
	sectionRefillSlot,
	showsRepositorySections,
	takeInitialReveal,
} from "./groupedList";
import { getListGroupingStore } from "$lib/stores/listGroupingStore";

describe("showsRepositorySections", () => {
	it("shows sections when grouped, unless exactly one repository is selected", () => {
		expect(showsRepositorySections(true, [])).toBe(true);
		expect(showsRepositorySections(true, [1, 2])).toBe(true);
		// Focused on one repository: a plain list of its notifications
		expect(showsRepositorySections(true, [1])).toBe(false);
		expect(showsRepositorySections(false, [])).toBe(false);
	});
});

describe("focusesOneRepository", () => {
	it("is the other side of showsRepositorySections while grouped", () => {
		expect(focusesOneRepository(true, [3])).toBe(true);
		expect(focusesOneRepository(true, [])).toBe(false);
		expect(focusesOneRepository(true, [3, 4])).toBe(false);
		expect(focusesOneRepository(false, [3])).toBe(false);
	});
});

describe("rememberRevealedSection", () => {
	it("keeps the section open and, past its usual rows, showing down to the notification", () => {
		const grouping = getListGroupingStore();
		grouping.setCollapsed([11], true, "reveal-deep");

		rememberRevealedSection({ repositoryId: 11, shown: 12 }, "reveal-deep");

		expect(grouping.requestOptions("reveal-deep")).toMatchObject({ expandedIds: [11] });
		expect(grouping.groupLimit(11, "reveal-deep")).toBe(12);
	});

	it("gives a small section no limit, so it still shows the usual rows as it grows", () => {
		const grouping = getListGroupingStore();

		rememberRevealedSection({ repositoryId: 12, shown: 2 }, "reveal-small");

		expect(grouping.requestOptions("reveal-small")).toMatchObject({ expandedIds: [12] });
		expect(grouping.groupLimit(12, "reveal-small")).toBeUndefined();
	});

	it("never lowers a limit Show more already raised", () => {
		const grouping = getListGroupingStore();
		grouping.setGroupLimit(13, 25, "reveal-more");

		rememberRevealedSection({ repositoryId: 13, shown: 9 }, "reveal-more");

		expect(grouping.groupLimit(13, "reveal-more")).toBe(25);
	});

	it("does nothing when nothing was revealed", () => {
		rememberRevealedSection(null, "reveal-none");
		expect(getListGroupingStore().requestOptions("reveal-none")).toMatchObject({
			collapsedIds: [],
			expandedIds: [],
		});
	});
});

describe("takeInitialReveal", () => {
	it("hands the page loader the opened notification once, then nothing", () => {
		expect(takeInitialReveal("abc")).toBe("abc");
		expect(takeInitialReveal("abc")).toBeNull();
		expect(takeInitialReveal("def")).toBeNull();
	});
});

describe("hasMoreToShow", () => {
	it("is true for an expanded section with more than it loaded", () => {
		expect(hasMoreToShow({ collapsed: false, total: 12, shown: 8 })).toBe(true);
		expect(hasMoreToShow({ collapsed: false, total: 8, shown: 8 })).toBe(false);
	});

	it("is false for a collapsed section and past the per-section maximum", () => {
		expect(hasMoreToShow({ collapsed: true, total: 12, shown: 0 })).toBe(false);
		expect(hasMoreToShow({ collapsed: false, total: 500, shown: 200 })).toBe(false);
	});
});

describe("pendingRefills", () => {
	it("holds dismissed slots of a section that has more to show", () => {
		// Showed 5 of 8; one dismissed and the refresh has not landed yet.
		expect(pendingRefills({ collapsed: false, total: 8, shown: 5 }, 4)).toBe(1);
		expect(pendingRefills({ collapsed: false, total: 8, shown: 5 }, 5)).toBe(0);
	});

	it("lets a section that is showing everything shrink", () => {
		expect(pendingRefills({ collapsed: false, total: 5, shown: 5 }, 4)).toBe(0);
	});

	it("never holds slots in a collapsed section", () => {
		expect(pendingRefills({ collapsed: true, total: 8, shown: 0 }, 0)).toBe(0);
	});
});

function row(id: string, repositoryId: number): Notification {
	return { id, githubId: id, repositoryId } as Notification;
}

function section(
	repositoryId: number,
	counts: { total: number; shown: number; collapsed?: boolean }
): RepositoryGroupSummary {
	return {
		repository: { id: repositoryId },
		unread: 0,
		loadedUnread: 0,
		pinned: false,
		collapsed: false,
		...counts,
	} as RepositoryGroupSummary;
}

describe("sectionRefillSlot", () => {
	// Repository 1 shows 2 of 5, repository 2 shows both of its 2.
	const items = [row("a1", 1), row("a2", 1), row("b1", 2), row("b2", 2)];
	const groups = [section(1, { total: 5, shown: 2 }), section(2, { total: 2, shown: 2 })];

	it("points at the slot the refill will take when the last row of a section with more goes", () => {
		expect(sectionRefillSlot(groups, items, "a2")).toEqual({ repositoryId: 1, position: 1 });
	});

	it("leaves other rows to the normal auto-advance", () => {
		// The next row of the same section slides up at once.
		expect(sectionRefillSlot(groups, items, "a1")).toBeNull();
		// The section has nothing more to load.
		expect(sectionRefillSlot(groups, items, "b2")).toBeNull();
	});

	it("finds the slot after earlier dismissals shrank the section", () => {
		const afterOneDismissed = [row("a1", 1), row("b1", 2), row("b2", 2)];
		expect(sectionRefillSlot(groups, afterOneDismissed, "a1")).toEqual({
			repositoryId: 1,
			position: 0,
		});
	});

	it("does nothing for an ungrouped list or a notification that is not in it", () => {
		expect(sectionRefillSlot(null, items, "a2")).toBeNull();
		expect(sectionRefillSlot(groups, items, "zz")).toBeNull();
	});
});

describe("notificationInSlot", () => {
	const items = [row("a1", 1), row("a3", 1), row("b1", 2)];

	it("returns the row at that place in the section", () => {
		expect(notificationInSlot(items, { repositoryId: 1, position: 1 })?.id).toBe("a3");
	});

	it("returns null when the section has no such row", () => {
		expect(notificationInSlot(items, { repositoryId: 1, position: 2 })).toBeNull();
		expect(notificationInSlot(items, { repositoryId: 3, position: 0 })).toBeNull();
	});
});
