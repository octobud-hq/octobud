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

import {
	fetchWithAuth,
	buildApiUrl,
	ApiError,
	ApiUnreachableError,
	apiErrorFromResponse,
	isNetworkError,
	isProxyConnectionError,
} from "./fetch";
import { DEFAULT_VIEW_ICON } from "$lib/utils/viewIcons";
import type { NotificationView, NotificationViewInput, ViewSettings } from "./types";

/**
 * Thrown when attempting to delete a view that still has rules attached to it.
 * Carries the linked rule count so callers can surface a confirmation prompt.
 */
export class ViewLinkedRulesError extends ApiError {
	readonly linkedRuleCount: number;

	constructor(message: string, linkedRuleCount: number) {
		super(message, 409, null);
		this.name = "ViewLinkedRulesError";
		this.linkedRuleCount = linkedRuleCount;
	}
}

const cloneView = (view: NotificationView): NotificationView => ({
	...view,
	slug: view.slug,
	query: view.query || "",
});

const ensureQuery = (query: string): string => {
	const trimmed = query.trim();
	if (!trimmed) {
		throw new Error("A view must include a query");
	}
	return trimmed;
};

export async function fetchViews(fetchImpl?: typeof fetch): Promise<NotificationView[]> {
	try {
		const response = await fetchWithAuth("/api/views", {}, fetchImpl);
		if (!response.ok) {
			// Check if this is a proxy connection error
			let responseText = "";
			let isValidJson = false;
			try {
				responseText = await response.text();
				JSON.parse(responseText);
				isValidJson = true;
			} catch {
				// Ignore parse errors
			}
			// Proxy errors: empty response, non-JSON response, or response with connection error keywords
			const isProxyError =
				(response.status === 500 || response.status === 502 || response.status === 503) &&
				(!responseText || !isValidJson || isProxyConnectionError(responseText));
			if (isProxyError) {
				throw new ApiUnreachableError();
			}
			throw new Error(`Failed to load views (${response.status})`);
		}
		const payload: { views: NotificationView[] } = await response.json();
		const data = (payload?.views ?? []).map(cloneView);
		return data.map(cloneView);
	} catch (error) {
		// Re-throw network errors so they can be detected at the layout level
		if (error instanceof ApiUnreachableError || isNetworkError(error)) {
			throw error;
		}
		// Return empty array if API is not available for other reasons
		console.error("Failed to fetch views:", error);
		return [];
	}
}

export async function createView(
	input: NotificationViewInput,
	fetchImpl?: typeof fetch
): Promise<NotificationView> {
	const query = ensureQuery(input.query);
	const response = await fetchWithAuth(
		"/api/views",
		{
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ ...input, query }),
		},
		fetchImpl
	);

	if (!response.ok) {
		throw await apiErrorFromResponse(response, `Failed to create view (${response.status})`);
	}

	const payload: { view: NotificationView } = await response.json();
	const created = cloneView(payload.view);
	return cloneView(created);
}

export interface UpdateViewInput extends NotificationViewInput {
	id: string;
}

export async function updateView(
	id: string,
	input: NotificationViewInput,
	fetchImpl?: typeof fetch
): Promise<NotificationView> {
	const query = ensureQuery(input.query);
	const response = await fetchWithAuth(
		`/api/views/${encodeURIComponent(id)}`,
		{
			method: "PUT",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ ...input, query }),
		},
		fetchImpl
	);

	if (!response.ok) {
		throw await apiErrorFromResponse(response, `Failed to update view (${response.status})`);
	}

	const payload: { view: NotificationView } = await response.json();
	const updated = cloneView(payload.view);
	return cloneView(updated);
}

export async function deleteView(
	id: string,
	force: boolean = false,
	fetchImpl?: typeof fetch
): Promise<void> {
	const url = `/api/views/${encodeURIComponent(id)}${force ? "?force=true" : ""}`;
	const response = await fetchWithAuth(
		url,
		{
			method: "DELETE",
		},
		fetchImpl
	);
	if (!response.ok) {
		if (response.status === 409) {
			// Conflict - view has linked rules
			const errorData: { linkedRuleCount?: number } = await response.json();
			throw new ViewLinkedRulesError(
				"This view has linked rules that will also be deleted",
				errorData.linkedRuleCount ?? 0
			);
		}
		throw await apiErrorFromResponse(response, `Failed to delete view (${response.status})`);
	}
}

export async function reorderViews(
	viewIds: string[],
	fetchImpl?: typeof fetch
): Promise<NotificationView[]> {
	const response = await fetchWithAuth(
		"/api/views/reorder",
		{
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ viewIds }),
		},
		fetchImpl
	);

	if (!response.ok) {
		throw new Error(`Failed to reorder views (${response.status})`);
	}

	const payload: { views: NotificationView[] } = await response.json();
	const data = (payload?.views ?? []).map(cloneView);
	return data.map(cloneView);
}

/**
 * Store the default repository selection for a view key (custom view id, system view
 * slug, or "tag-<slug>"). An empty list clears it. Returns the normalized stored ids.
 */
export async function updateViewRepositoryDefault(
	viewKey: string,
	repositoryIds: readonly number[],
	fetchImpl?: typeof fetch
): Promise<number[]> {
	const response = await fetchWithAuth(
		`/api/views/${encodeURIComponent(viewKey)}/repository-defaults`,
		{
			method: "PUT",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ repositoryIds }),
		},
		fetchImpl
	);

	if (!response.ok) {
		throw await apiErrorFromResponse(
			response,
			`Failed to save repository default (${response.status})`
		);
	}

	const payload: { repositoryIds?: number[] } = await response.json();
	return payload.repositoryIds ?? [];
}

/**
 * Change a view's display settings (keyed like repository defaults: a custom view id, a
 * built-in view slug, or "tag-<tag id>"). Settings left out keep their value. Returns the
 * settings now stored.
 */
export async function updateViewSettings(
	viewKey: string,
	update: Partial<ViewSettings>,
	fetchImpl?: typeof fetch
): Promise<ViewSettings> {
	const response = await fetchWithAuth(
		`/api/views/${encodeURIComponent(viewKey)}/settings`,
		{
			method: "PATCH",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify(update),
		},
		fetchImpl
	);

	if (!response.ok) {
		throw await apiErrorFromResponse(response, `Failed to save view settings (${response.status})`);
	}

	const payload: { settings?: ViewSettings } = await response.json();
	return { groupByRepository: payload.settings?.groupByRepository ?? false };
}
