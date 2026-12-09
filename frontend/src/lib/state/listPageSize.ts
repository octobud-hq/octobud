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

import { get } from "svelte/store";
import { getNotificationSettingsStore } from "$lib/stores/notificationSettings";

/** Notifications per page with comfortable (two-line) rows. */
export const COMFORTABLE_PAGE_SIZE = 30;
/** Notifications per page with compact rows: about the same height as a comfortable page. */
export const COMPACT_PAGE_SIZE = 50;

/** Page size for the (ungrouped) list, which follows the row density setting. */
export function listPageSize(
	compactRows: boolean = get(getNotificationSettingsStore().compactRows)
) {
	return compactRows ? COMPACT_PAGE_SIZE : COMFORTABLE_PAGE_SIZE;
}
