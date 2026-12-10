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

	import type { RepositoryGroupSummary } from "$lib/api/types";
	import RepositoryAvatar from "./RepositoryAvatar.svelte";
	import { NAME_UNREAD_BADGE } from "./repositoryCounts";

	export let group: RepositoryGroupSummary;
	/** Live unread count for the header (default: the group's count as last loaded). */
	export let unread: number = group.unread;
	/** Whether this header has keyboard focus (j/k move through headers in grouped mode). */
	export let focused = false;
	/** Whether the repository is pinned now (the section moves once the list refreshes). */
	export let pinned = false;
	export let onToggleCollapsed: () => void;
	export let onTogglePin: () => void;
	/** Focus the list on this repository (the same as choosing only it in the selector). */
	export let onFocus: () => void;

	$: name = group.repository.fullName || group.repository.name;

	const PIN_FILLED =
		"M4.456.734a1.75 1.75 0 0 1 2.826.504l.613 1.327a3.08 3.08 0 0 0 2.084 1.707l2.454.584c1.332.317 1.8 1.972.832 2.94L11.06 10l3.72 3.72a.75.75 0 1 1-1.06 1.06L10 11.06l-2.204 2.205c-.968.968-2.623.5-2.94-.832l-.584-2.454a3.08 3.08 0 0 0-1.707-2.084l-1.327-.613a1.75 1.75 0 0 1-.504-2.826z";
	const PIN_OUTLINE =
		"M4.456.734a1.75 1.75 0 0 1 2.826.504l.613 1.327a3.08 3.08 0 0 0 2.084 1.707l2.454.584c1.332.317 1.8 1.972.832 2.94L11.06 10l3.72 3.72a.75.75 0 1 1-1.06 1.06L10 11.06l-2.204 2.205c-.968.968-2.623.5-2.94-.832l-.584-2.454a3.08 3.08 0 0 0-1.707-2.084l-1.327-.613a1.75 1.75 0 0 1-.504-2.826ZM5.92 1.866a.25.25 0 0 0-.404-.072L1.794 5.516a.25.25 0 0 0 .072.404l1.328.613A4.582 4.582 0 0 1 5.73 9.63l.584 2.454a.25.25 0 0 0 .42.12l5.47-5.47a.25.25 0 0 0-.12-.42L9.63 5.73a4.581 4.581 0 0 1-3.098-2.537z";
</script>

<!-- Two targets, like a tree view's disclosure arrow and label: the repository's name focuses
     the list on it, everywhere else collapses or expands the section. -->
<div
	class={`group/header relative flex min-w-0 items-center gap-2 rounded-md border py-1 pl-1 pr-10 text-[13px] font-medium transition ${
		focused
			? "border-blue-600 text-gray-900 dark:text-gray-100"
			: "border-transparent text-gray-700 hover:text-gray-900 dark:text-gray-300 dark:hover:text-gray-100"
	}`}
>
	<!-- Collapse or expand: the whole header, beneath the name and the pin. It's the header's
	     keyboard stop (j/k), where Enter collapses and Shift+Enter focuses. -->
	<button
		type="button"
		data-group-header={group.repository.id}
		class="absolute inset-0 rounded-md cursor-pointer focus-visible:outline-none"
		aria-expanded={!group.collapsed}
		aria-label={`${group.collapsed ? "Expand" : "Collapse"} ${name}`}
		title={group.collapsed ? `Expand ${name}` : `Collapse ${name}`}
		on:click={onToggleCollapsed}
	></button>
	<!-- The chevron and the badge let clicks through to that button: the chevron's rotation (a
	     transform) would otherwise paint it above the button, and swallow clicks while collapsed -->
	<svg
		class={`pointer-events-none h-3.5 w-3.5 flex-shrink-0 text-gray-500 transition-transform ${group.collapsed ? "-rotate-90" : ""}`}
		viewBox="0 0 12 12"
		fill="none"
		aria-hidden="true"
	>
		<path
			d="M2.5 4.5L6 8l3.5-3.5"
			stroke="currentColor"
			stroke-width="1.75"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</svg>
	<button
		type="button"
		tabindex="-1"
		class="group/name relative flex min-w-0 items-center gap-2 rounded cursor-pointer focus-visible:outline-none"
		title={`Focus on ${name} (Shift+Enter)`}
		aria-label={`Focus on ${name}`}
		on:click={onFocus}
	>
		<RepositoryAvatar fullName={name} url={group.repository.ownerAvatarUrl} />
		<span class="truncate underline-offset-2 group-hover/name:underline">{name}</span>
	</button>
	<!-- The unread count sits with the name (the section's size is on its "Show more"); clicks
	     on it collapse, like the rest of the header -->
	{#if unread > 0}
		<span class={`pointer-events-none ${NAME_UNREAD_BADGE}`}>{unread}</span>
	{/if}
	<!-- Shown on hover or keyboard focus, and always while pinned; the keyboard equivalent is p. -->
	<div class="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center">
		<button
			type="button"
			tabindex="-1"
			class={`rounded-md p-1 transition cursor-pointer ${
				pinned
					? "text-indigo-500 hover:bg-gray-200 dark:hover:bg-gray-700"
					: `text-gray-400 hover:bg-gray-200 hover:text-gray-700 dark:hover:bg-gray-700 dark:hover:text-gray-200 ${
							focused ? "opacity-100" : "opacity-0 group-hover/header:opacity-100"
						}`
			}`}
			title={pinned ? "Unpin repository" : "Pin repository to the top"}
			aria-label={`${pinned ? "Unpin" : "Pin"} ${name}`}
			on:click={onTogglePin}
		>
			<svg class="h-3.5 w-3.5" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
				<path d={pinned ? PIN_FILLED : PIN_OUTLINE} />
			</svg>
		</button>
	</div>
</div>
