<!-- Copyright (C) 2025 Austin Beattie

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program.  If not, see <https://www.gnu.org/licenses/>. -->

<!--
	Above a list grouped by repository that is focused on one repository (exactly one selected):
	which repository, with its unread count like a section header (the list header above has
	the total), and the way back to all of them.
-->
<script lang="ts">
	import type { RepositoryFocus } from "$lib/state/types";
	import RepositoryAvatar from "./RepositoryAvatar.svelte";
	import { NAME_UNREAD_BADGE } from "./repositoryCounts";

	export let focus: RepositoryFocus;
	export let onShowAll: () => void;

	$: name = focus.repository.fullName;
</script>

<div
	class="flex min-w-0 items-center gap-2 rounded-md border border-gray-200 bg-gray-50 py-1 pl-1 pr-2 text-[13px] font-medium text-gray-800 dark:border-gray-800 dark:bg-gray-900/60 dark:text-gray-200"
>
	<button
		type="button"
		class="flex flex-shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs font-normal text-gray-500 transition cursor-pointer hover:bg-gray-200 hover:text-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
		title="Back to all repositories (Shift+F)"
		on:click={onShowAll}
	>
		<svg class="h-3 w-3" viewBox="0 0 12 12" fill="none" aria-hidden="true">
			<path
				d="M7.5 2.5L4 6l3.5 3.5"
				stroke="currentColor"
				stroke-width="1.75"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		</svg>
		All repositories
	</button>
	<span class="h-4 w-px flex-shrink-0 bg-gray-300 dark:bg-gray-700" aria-hidden="true"></span>
	<RepositoryAvatar fullName={name} url={focus.repository.ownerAvatarUrl} />
	<span class="truncate">{name}</span>
	{#if focus.unread > 0}
		<span class={NAME_UNREAD_BADGE} title={`${focus.unread} unread`}>{focus.unread}</span>
	{/if}
</div>
