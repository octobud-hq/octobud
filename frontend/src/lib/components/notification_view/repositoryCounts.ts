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

// Unread in one repository (section headers, the focused-repository bar, the repository
// picker's rows): a small blue-tinted pill, set apart from the sidebar's gray badges, which
// count a whole view.
export const REPOSITORY_UNREAD_BADGE =
	"flex-shrink-0 rounded-full bg-blue-500/15 px-1.5 py-px text-[10px] font-semibold leading-4 tabular-nums text-blue-600 dark:text-blue-300";

/** After a repository's name, with a little more room than the row's gap-2 to float. */
export const NAME_UNREAD_BADGE = `ml-0.5 ${REPOSITORY_UNREAD_BADGE}`;
