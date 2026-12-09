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

/**
 * Grouping Actions
 *
 * The list's "group by repository" mode. Grouped, the list is an outline: each repository's
 * section header followed by the rows of its expanded section. Keyboard focus moves through
 * headers and rows alike (j/k), jumps header to header ([ ]), and collapses or expands
 * sections (left/right).
 */
export interface GroupingActions {
	/** Whether the list on screen is grouped by repository. */
	isRepositoryGroupingActive: () => boolean;
	/** Whether outline navigation applies: grouped, with the list on screen. */
	canNavigateRepositoryOutline: () => boolean;
	/** Turn grouping on or off (a global display preference, like split view). */
	toggleRepositoryGrouping: () => Promise<void>;
	setRepositoryGroupCollapsed: (repositoryId: number, collapsed: boolean) => Promise<void>;
	setAllRepositoryGroupsCollapsed: (collapsed: boolean) => Promise<void>;
	/** Load more of a group's notifications. */
	showMoreInRepositoryGroup: (repositoryId: number) => Promise<void>;
	/**
	 * The section that has keyboard focus: the focused header's, or the focused row's.
	 * Null when not grouped or nothing in the list is focused.
	 */
	focusedRepositoryGroup: () => import("$lib/api/types").RepositoryGroupSummary | null;
	/** Give a section header keyboard focus (null clears it). */
	focusRepositoryGroupHeader: (repositoryId: number | null) => void;
	/** Move keyboard focus to the next (1) or previous (-1) header or row; false at the end. */
	moveRepositoryOutlineFocus: (direction: 1 | -1) => Promise<boolean>;
	/** Focus the next (1) or previous (-1) section header; false if there is none. */
	focusAdjacentRepositoryGroup: (direction: 1 | -1) => Promise<boolean>;
	/**
	 * Collapse the focused section. On a row, collapse its section and focus its header.
	 * False when there is nothing to collapse (not grouped, nothing focused).
	 */
	collapseFocusedRepositoryGroup: () => Promise<boolean>;
	/**
	 * Expand the focused section header, or, if it is already expanded, move into its first
	 * row. False when no header is focused.
	 */
	expandFocusedRepositoryGroup: () => Promise<boolean>;
}
