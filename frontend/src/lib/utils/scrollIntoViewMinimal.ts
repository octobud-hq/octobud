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

/** The nearest ancestor that scrolls vertically, or null. */
export function findScrollParent(element: HTMLElement): HTMLElement | null {
	let current = element.parentElement;
	while (current) {
		const overflowY = window.getComputedStyle(current).overflowY;
		if (overflowY === "auto" || overflowY === "scroll") {
			return current;
		}
		current = current.parentElement;
	}
	return null;
}

/**
 * Scroll the element's scroll container just enough to show the element: nothing if it is
 * already fully visible, otherwise the minimum distance in the needed direction.
 */
export function scrollIntoViewMinimal(element: HTMLElement): void {
	const scrollParent = findScrollParent(element);
	if (!scrollParent) return;

	const elementRect = element.getBoundingClientRect();
	const parentRect = scrollParent.getBoundingClientRect();

	const overflowTop = parentRect.top - elementRect.top;
	const overflowBottom = elementRect.bottom - parentRect.bottom;

	if (overflowTop > 0) {
		scrollParent.scrollTop -= overflowTop;
	} else if (overflowBottom > 0) {
		scrollParent.scrollTop += overflowBottom;
	}
}
