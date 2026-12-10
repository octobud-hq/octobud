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
	A notification author's avatar in a list row: GitHub's avatar URL for the author when the
	list has it (bots get their app's avatar, which nothing built from their login or user ID
	gives: the github.com/<login>.png redirect 404s, and the user-ID avatar is a generated
	placeholder), else the redirect by login; the login's initial when there is neither or the
	image fails to load.
-->
<script lang="ts">
	import { getRedirectAvatarUrl, sizedAvatarUrl } from "$lib/utils/avatar";

	export let login: string;
	/** GitHub's avatar URL for the author, if known. */
	export let avatarUrl: string | null = null;
	/** Extra classes, such as the dimming of read rows. */
	export let extraClass = "";

	// Shown at 16px; requested at 40px so it's sharp on 2x screens
	$: source = avatarUrl || getRedirectAvatarUrl(login);
	$: url = source ? sizedAvatarUrl(source, 40) : null;
	let failedFor: string | null = null;
	$: failed = failedFor !== null && failedFor === url;
</script>

<span
	class="flex h-4 w-4 flex-shrink-0 items-center justify-center overflow-hidden rounded-full text-[9px] font-semibold uppercase {extraClass} {!url ||
	failed
		? 'bg-gray-300 text-gray-700 dark:bg-gray-700 dark:text-gray-200'
		: ''}"
	title={`by ${login}`}
>
	{#if url && !failed}
		<img src={url} alt="" class="h-full w-full" loading="lazy" on:error={() => (failedFor = url)} />
	{:else}
		{login.charAt(0)}
	{/if}
</span>
