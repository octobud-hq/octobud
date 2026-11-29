<script lang="ts">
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

	// Previous/next page chevrons for the list header. Styled like the reading pane's
	// previous/next notification buttons (DetailActionBar) so the two read as one control family.
	export let page: number;
	export let totalPages: number;
	export let onPrevious: () => void = () => {};
	export let onNext: () => void = () => {};

	const buttonClass =
		"flex h-8 w-8 items-center justify-center rounded-md text-gray-600 dark:text-gray-400 transition cursor-pointer hover:text-gray-800 dark:hover:text-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40 disabled:cursor-default disabled:opacity-30 disabled:hover:text-gray-600 dark:disabled:hover:text-gray-400";
</script>

<div class="flex items-center gap-1" role="group" aria-label="Pagination">
	<button
		class={buttonClass}
		type="button"
		on:click={onPrevious}
		disabled={page <= 1}
		aria-label="Previous page"
		title="Previous page ([)"
	>
		<svg
			class="h-4 w-4"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<polyline points="15 18 9 12 15 6"></polyline>
		</svg>
	</button>

	<button
		class={buttonClass}
		type="button"
		on:click={onNext}
		disabled={page >= totalPages}
		aria-label="Next page"
		title="Next page (])"
	>
		<svg
			class="h-4 w-4"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<polyline points="9 18 15 12 9 6"></polyline>
		</svg>
	</button>
</div>
