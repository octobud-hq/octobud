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

export type NotificationState = "open" | "closed" | "merged" | "draft";

export type NotificationTargetType = "issue" | "pull_request" | string;

export interface Tag {
	id: string;
	name: string;
	color?: string;
	description?: string;
	slug: string;
	unreadCount?: number;
}

export interface BackendRepositoryResponse {
	id: number;
	githubId?: number | null;
	nodeId?: string | null;
	name: string;
	fullName: string;
	ownerLogin?: string | null;
	ownerId?: number | null;
	private?: boolean | null;
	description?: string | null;
	htmlUrl?: string | null;
	fork?: boolean | null;
	visibility?: string | null;
	defaultBranch?: string | null;
	archived?: boolean | null;
	disabled?: boolean | null;
	pushedAt?: string | null;
	createdAt?: string | null;
	updatedAt?: string | null;
	raw?: unknown;
	ownerAvatarUrl?: string | null;
	ownerHtmlUrl?: string | null;
}

export interface BackendNotificationResponse {
	id: number;
	githubId: string;
	repositoryId: number;
	pullRequestId?: number | null;
	subjectType: string;
	subjectTitle: string;
	subjectUrl?: string | null;
	subjectLatestCommentUrl?: string | null;
	reason?: string | null;
	archived: boolean;
	isRead: boolean;
	muted: boolean;
	starred: boolean;
	filtered: boolean;
	snoozedUntil?: string | null;
	snoozedAt?: string | null;
	effectiveSortDate: string;
	githubUnread?: boolean | null;
	githubUpdatedAt?: string | null;
	githubLastReadAt?: string | null;
	githubUrl?: string | null;
	githubSubscriptionUrl?: string | null;
	importedAt: string;
	payload?: unknown;
	repository?: BackendRepositoryResponse | null;
	subjectRaw?: unknown;
	subjectFetchedAt?: string | null;
	subjectNumber?: number | null;
	subjectState?: string | null;
	subjectMerged?: boolean | null;
	subjectDraft?: boolean | null;
	subjectStateReason?: string | null;
	actionHints?: ActionHints;
	tags?: Tag[];
	labels?: BackendLabel[];
	assignees?: BackendUserRef[];
	reviewers?: BackendUserRef[];
	teamReviewers?: BackendTeamRef[];
	authorLogin?: string | null;
	/** GitHub's avatar URL for the subject's author (for bots, their app's avatar). */
	authorAvatarUrl?: string | null;
	timelineLastSeenAt?: string | null;
}

export interface BackendLabel {
	name: string;
	color?: string;
}

export interface BackendUserRef {
	login: string;
	avatarUrl?: string;
	reviewStatus?: string; // pending, approved, changes_requested, commented, dismissed
}

export interface BackendTeamRef {
	slug: string;
}

export interface ActionHints {
	dismissedOn: string[];
}

export interface Notification {
	id: string;
	githubId?: string;
	repoFullName: string;
	subjectTitle: string;
	subjectType: NotificationTargetType;
	reason: string;
	archived: boolean;
	isRead: boolean;
	muted: boolean;
	starred: boolean;
	filtered?: boolean;
	snoozedUntil?: string;
	snoozedAt?: string;
	updatedAt: string;
	labels: string[];
	viewIds: string[];
	repositoryId?: number;
	state?: NotificationState;
	authorLogin?: string;
	authorAvatarUrl?: string;
	githubUrl?: string;
	htmlUrl?: string;
	subjectUrl?: string;
	subjectLatestCommentUrl?: string;
	importedAt?: string;
	repository?: BackendRepositoryResponse | null;
	subjectRaw?: unknown;
	subjectFetchedAt?: string;
	subjectNumber?: number;
	subjectState?: string;
	subjectMerged?: boolean;
	subjectDraft?: boolean;
	subjectStateReason?: string;
	actionHints?: ActionHints;
	tags?: Tag[];
	githubLabels?: BackendLabel[];
	githubAssignees?: BackendUserRef[];
	githubReviewers?: BackendUserRef[];
	githubTeamReviewers?: BackendTeamRef[];
	effectiveSortDate?: string;
	timelineLastSeenAt?: string;
}

export type ViewFilterOperator = "equals" | "contains" | "does not equal" | "does not contain";

export interface NotificationViewFilter {
	field: string;
	operator: ViewFilterOperator;
	value: string;
}

export interface NotificationView {
	id: string;
	name: string;
	slug: string;
	description?: string;
	icon?: string;
	isDefault?: boolean;
	systemView?: boolean;
	query: string; // New: query string instead of filters array
	unreadCount: number;
	displayOrder?: number;
	/** Default repository selection applied when the view opens (absent/empty = all). */
	repositoryIds?: number[];
	/** Display settings (absent: the defaults). */
	settings?: ViewSettings;
}

/** A view's display settings, stored with the view (custom, built-in, and tag views alike). */
export interface ViewSettings {
	/** Show the list in one section per repository. */
	groupByRepository: boolean;
}

export interface NotificationViewInput {
	name: string;
	description?: string;
	icon?: string;
	query: string; // New: query string instead of filters array
	/** Default repository selection: omit to leave unchanged, [] to clear. */
	repositoryIds?: number[];
}

export interface NotificationViewDraft {
	id?: string;
	name: string;
	description: string;
	icon?: string;
	query: string; // New: query string instead of filters array
	/** Repository selection captured from the list when saving from the Save menu. */
	repositoryIds?: number[];
}

export interface NotificationFilters {
	query?: string; // Combined query string with key-value pairs and free text (including status filtering)
	filters?: NotificationViewFilter[]; // Deprecated: kept for backward compatibility
	repoName?: string;
	reason?: string;
}

export interface NotificationPage {
	items: Notification[];
	total: number;
	pageSize: number;
	page: number;
}

/** A repository with the number of notifications matching a query. */
export interface RepositoryCount {
	repository: BackendRepositoryResponse;
	total: number;
	unread: number;
	/** Newest activity among the matching notifications (absent for zero-match entries). */
	latestActivityAt?: string;
}

/** One repository's section in the list's "group by repository" mode. */
export interface RepositoryGroup extends RepositoryCount {
	/** Collapsed groups carry counts only. */
	collapsed: boolean;
	notifications: Notification[];
}

/**
 * A group's header data. Its notifications live in the page's flattened items (in group
 * order), so focus, selection and actions keep working on one list; `shown` is how many
 * were loaded.
 */
export interface RepositoryGroupSummary extends RepositoryCount {
	collapsed: boolean;
	shown: number;
	/** Unread among the loaded notifications when loaded; lets the header count stay live. */
	loadedUnread: number;
	/** Whether the repository was pinned when the group was loaded (pinned groups lead the list). */
	pinned: boolean;
}

export interface NotificationTarget {
	type: NotificationTargetType;
	title: string;
	state: NotificationState;
	url: string;
	lastActivity: string;
}

export interface NotificationSubjectSummary {
	title?: string;
	url?: string; // html_url from GitHub API
	state?: string;
	author?: string;
	authorAvatarUrl?: string;
	body?: string;
	createdAt?: string;
	updatedAt?: string;
	number?: number;
	labels?: string[];
	draft?: boolean;
	merged?: boolean;
	mergedAt?: string;
	comments?: number;
	reviewComments?: number; // For PRs: number of review comments
	assignees?: string[];
	milestone?: string;
	reviewDecision?: string;
	closedAt?: string;
}

export interface NotificationDetail {
	notification: Notification;
	subject: NotificationSubjectSummary | null;
}

export interface BackendNotificationDetailResponse {
	notification: BackendNotificationResponse;
}

export interface ViewCountsResponse {
	viewId: string;
	slug?: string;
	systemView?: boolean;
	counts: Record<string, number>;
}

export interface AllViewCountsResponse {
	views: ViewCountsResponse[];
}

export interface NotificationComment {
	type: "comment";
	id: number;
	body: string;
	author: {
		login: string;
		avatarUrl: string;
	};
	createdAt: string;
	updatedAt: string;
	htmlUrl: string;
}

export interface NotificationReview {
	type: "review";
	id: number;
	state: "APPROVED" | "CHANGES_REQUESTED" | "COMMENTED" | "DISMISSED" | "PENDING";
	body: string;
	author: {
		login: string;
		avatarUrl: string;
	};
	submittedAt: string;
	htmlUrl: string;
}

export type TimelineEventType =
	| "comment" // Issue comment (also called "commented" in timeline)
	| "reviewed" // PR review
	| "committed" // Commit
	| "merged" // PR merged
	| "closed" // Issue/PR closed
	| "reopened" // Issue/PR reopened
	| "assigned" // Assignee added
	| "unassigned" // Assignee removed
	| "review_requested" // Review requested
	| "review_request_removed" // Review request removed
	| "ready_for_review" // Draft PR marked ready
	| "convert_to_draft" // PR converted to draft
	| "deployed" // Deployment
	| "referenced" // Referenced from another issue/PR
	| "cross-referenced" // Cross-referenced
	| "labeled" // Label added
	| "unlabeled" // Label removed
	| "milestoned" // Milestone added
	| "demilestoned" // Milestone removed
	| "renamed" // Title changed
	| "locked" // Conversation locked
	| "unlocked" // Conversation unlocked
	| "head_ref_deleted" // PR head branch deleted
	| "head_ref_restored" // PR head branch restored
	| "head_ref_force_pushed" // PR head branch force pushed
	| "base_ref_force_pushed" // PR base branch force pushed
	| "base_ref_changed" // PR base branch changed
	| "auto_merge_enabled" // Auto-merge enabled
	| "auto_merge_disabled" // Auto-merge disabled
	| "added_to_merge_queue" // Added to merge queue
	| "removed_from_merge_queue" // Removed from merge queue
	| "review_dismissed" // Review dismissed
	| "connected" // Connected to another issue
	| "disconnected" // Disconnected from another issue
	| "added_to_project_v2" // Added to project
	| "removed_from_project_v2" // Removed from project
	| "project_v2_item_status_changed" // Project status changed
	| "converted_to_draft" // Issue converted to draft
	| "converted_from_draft" // Issue converted from draft
	| "parent_issue_removed" // Parent issue link removed
	| "issue_field_added" // Issue field added
	| "issue_field_removed" // Issue field removed
	| string; // Fallback for unknown events

// Inline review comment on a PR diff, fetched separately and merged into timeline items.
export interface TimelineReviewComment {
	id: string;
	body: string;
	path: string;
	diffHunk?: string;
	outdated?: boolean;
	author: { login: string; avatarUrl: string };
	createdAt?: string;
	htmlUrl?: string;
	replies?: TimelineReviewComment[];
}

export interface NotificationTimelineItem {
	type: TimelineEventType;
	id: number | string;
	timestamp?: string;
	actor?: {
		login: string;
		avatarUrl: string;
	};
	// For comments and reviews
	body?: string;
	author?: {
		login: string;
		avatarUrl: string;
	};
	// For reviews
	state?: "APPROVED" | "CHANGES_REQUESTED" | "COMMENTED" | "DISMISSED" | "PENDING";
	// For commits
	message?: string;
	sha?: string;
	// Common fields
	htmlUrl?: string;
	createdAt?: string;
	updatedAt?: string;
	submittedAt?: string;
	// Event-specific metadata
	assignee?: string; // For assigned/unassigned
	requestedReviewer?: string; // For review_requested
	label?: {
		name: string;
		color: string;
	};
	milestone?: string; // For milestoned/demilestoned
	rename?: {
		from: string;
		to: string;
	};
	// Cross-reference source
	source?: {
		type: string; // "Issue" or "PullRequest"
		number: number;
		title: string;
		htmlUrl: string;
	};
	// Review comments (fetched separately, merged by timeline controller)
	reviewComments?: TimelineReviewComment[];
	reviewCommentCount?: number;
	// Discussion replies
	replies?: {
		id: string;
		body: string;
		author: { login: string; avatarUrl: string };
		createdAt?: string;
		updatedAt?: string;
		htmlUrl?: string;
	}[];
	replyCount?: number;
	hasMoreReplies?: boolean;
}

export type NotificationThreadItem =
	| NotificationComment
	| NotificationReview
	| NotificationTimelineItem;

export interface NotificationCommentsResponse {
	items: NotificationThreadItem[];
	total: number;
	page: number;
	perPage: number;
	hasMore: boolean;
}

export interface NotificationTimelineResponse {
	items: NotificationTimelineItem[];
	total: number;
	page: number;
	perPage: number;
	hasMore: boolean;
}
