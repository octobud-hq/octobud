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
import { compactReasonLabel } from "./notificationHelpers";

describe("compactReasonLabel", () => {
	it("labels reasons that ask something of the user", () => {
		expect(compactReasonLabel("review_requested")).toBe("Review");
		expect(compactReasonLabel("mention")).toBe("Mention");
		expect(compactReasonLabel("team_mention")).toBe("Mention");
		expect(compactReasonLabel("assign")).toBe("Assigned");
		expect(compactReasonLabel("approval_requested")).toBe("Approval");
		expect(compactReasonLabel("security_alert")).toBe("Security");
	});

	it("leaves out the rest", () => {
		for (const reason of [
			"subscribed",
			"comment",
			"author",
			"state_change",
			"ci_activity",
			"manual",
		]) {
			expect(compactReasonLabel(reason)).toBeNull();
		}
		expect(compactReasonLabel(null)).toBeNull();
		expect(compactReasonLabel("")).toBeNull();
	});
});
