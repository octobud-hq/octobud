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
import { COMFORTABLE_PAGE_SIZE, COMPACT_PAGE_SIZE, listPageSize } from "./listPageSize";

describe("listPageSize", () => {
	it("shows more per page with compact rows", () => {
		expect(listPageSize(false)).toBe(COMFORTABLE_PAGE_SIZE);
		expect(listPageSize(true)).toBe(COMPACT_PAGE_SIZE);
		expect(COMPACT_PAGE_SIZE).toBeGreaterThan(COMFORTABLE_PAGE_SIZE);
	});
});
