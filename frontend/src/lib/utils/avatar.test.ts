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
import { getRedirectAvatarUrl, sizedAvatarUrl } from "./avatar";

describe("sizedAvatarUrl", () => {
	it("sets s= on GitHub avatar URLs, keeping their other parameters", () => {
		expect(sizedAvatarUrl("https://avatars.githubusercontent.com/in/29110?v=4", 40)).toBe(
			"https://avatars.githubusercontent.com/in/29110?v=4&s=40"
		);
		expect(sizedAvatarUrl("https://avatars.githubusercontent.com/u/1?v=4&s=460", 40)).toBe(
			"https://avatars.githubusercontent.com/u/1?v=4&s=40"
		);
	});

	it("sets size= on the github.com/<login>.png redirect", () => {
		expect(sizedAvatarUrl("https://github.com/octocat.png", 40)).toBe(
			"https://github.com/octocat.png?size=40"
		);
	});

	it("leaves a URL it can't parse alone", () => {
		expect(sizedAvatarUrl("not a url", 40)).toBe("not a url");
	});
});

describe("getRedirectAvatarUrl", () => {
	it("skips bots, whose github.com/<login>.png does not exist", () => {
		expect(getRedirectAvatarUrl("dependabot[bot]")).toBeNull();
		expect(getRedirectAvatarUrl("octocat")).toBe("https://github.com/octocat.png");
	});
});
