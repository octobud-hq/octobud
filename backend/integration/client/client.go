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

//go:build integration

// Package client provides a typed HTTP client for integration tests.
package client

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"testing"
	"time"
)

// Client is a typed HTTP client for the Octobud API.
// No authentication needed - trusts localhost.
type Client struct {
	BaseURL    string
	HTTPClient *http.Client
}

// New creates a new test client for the given base URL.
func New(baseURL string) *Client {
	return &Client{
		BaseURL:    baseURL,
		HTTPClient: &http.Client{Timeout: 10 * time.Second},
	}
}

// Notification represents a notification in API responses.
type Notification struct {
	ID                int64      `json:"id"`
	GithubID          string     `json:"githubId"`
	RepositoryID      int64      `json:"repositoryId"`
	SubjectType       string     `json:"subjectType"`
	SubjectTitle      string     `json:"subjectTitle"`
	Reason            *string    `json:"reason,omitempty"`
	Archived          bool       `json:"archived"`
	IsRead            bool       `json:"isRead"`
	Muted             bool       `json:"muted"`
	Starred           bool       `json:"starred"`
	Filtered          bool       `json:"filtered"`
	SnoozedUntil      *time.Time `json:"snoozedUntil,omitempty"`
	SnoozedAt         *time.Time `json:"snoozedAt,omitempty"`
	EffectiveSortDate time.Time  `json:"effectiveSortDate"`
	GithubUpdatedAt   *time.Time `json:"githubUpdatedAt,omitempty"`
	ImportedAt        time.Time  `json:"importedAt"`
	AuthorLogin       *string    `json:"authorLogin,omitempty"`
	AuthorAvatarURL   *string    `json:"authorAvatarUrl,omitempty"`
}

// ListNotificationsResponse represents the response from listing notifications.
type ListNotificationsResponse struct {
	Notifications []Notification `json:"notifications"`
	Total         int64          `json:"total"`
	Page          int            `json:"page"`
	PageSize      int            `json:"pageSize"`
}

// NotificationResponse represents a single notification response.
type NotificationResponse struct {
	Notification Notification `json:"notification"`
}

// BulkResponse represents the response from bulk operations.
type BulkResponse struct {
	Count int `json:"count"`
}

// RepositoryCount represents a repository with notification counts.
type RepositoryCount struct {
	Repository struct {
		ID       int64  `json:"id"`
		FullName string `json:"fullName"`
	} `json:"repository"`
	Total            int64  `json:"total"`
	Unread           int64  `json:"unread"`
	LatestActivityAt string `json:"latestActivityAt"`
}

// RepositoryGroup is one repository's section in a grouped list.
type RepositoryGroup struct {
	RepositoryCount
	Collapsed     bool           `json:"collapsed"`
	Notifications []Notification `json:"notifications"`
}

// GroupedNotificationsResponse is the response of the grouped list endpoint.
type GroupedNotificationsResponse struct {
	Groups               []RepositoryGroup `json:"groups"`
	Total                int64             `json:"total"`
	RevealedRepositoryID *int64            `json:"revealedRepositoryId,omitempty"`
}

// ListGroupedNotifications calls GET /api/notifications/grouped with the given parameters.
func (c *Client) ListGroupedNotifications(
	t *testing.T,
	params url.Values,
) *GroupedNotificationsResponse {
	t.Helper()

	resp, err := c.doRequest(t, "GET", "/api/notifications/grouped?"+params.Encode(), nil)
	if err != nil {
		t.Fatalf("ListGroupedNotifications request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		bodyBytes, _ := io.ReadAll(resp.Body)
		t.Fatalf(
			"ListGroupedNotifications failed with status %d: %s",
			resp.StatusCode,
			string(bodyBytes),
		)
	}

	var result GroupedNotificationsResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode ListGroupedNotifications response: %v", err)
	}
	return &result
}

// ListRepositoryCountsResponse represents the response from the repository counts endpoint.
type ListRepositoryCountsResponse struct {
	Repositories []RepositoryCount `json:"repositories"`
}

// ListRepositoryCounts retrieves the repositories matching a query with their counts.
// includeIDs are returned even when they have no matches.
func (c *Client) ListRepositoryCounts(
	t *testing.T,
	query string,
	includeIDs ...int64,
) *ListRepositoryCountsResponse {
	t.Helper()

	params := url.Values{}
	if query != "" {
		params.Set("query", query)
	}
	if len(includeIDs) > 0 {
		ids := make([]string, 0, len(includeIDs))
		for _, id := range includeIDs {
			ids = append(ids, strconv.FormatInt(id, 10))
		}
		params.Set("include", strings.Join(ids, ","))
	}

	path := "/api/notifications/repositories"
	if len(params) > 0 {
		path += "?" + params.Encode()
	}

	resp, err := c.doRequest(t, "GET", path, nil)
	if err != nil {
		t.Fatalf("ListRepositoryCounts request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		bodyBytes, _ := io.ReadAll(resp.Body)
		t.Fatalf(
			"ListRepositoryCounts failed with status %d: %s",
			resp.StatusCode,
			string(bodyBytes),
		)
	}

	var result ListRepositoryCountsResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode ListRepositoryCounts response: %v", err)
	}

	return &result
}

// ListNotificationsInRepositories retrieves notifications scoped to the given repository IDs.
func (c *Client) ListNotificationsInRepositories(
	t *testing.T,
	query string,
	repositoryIDs []int64,
	page, pageSize int,
) *ListNotificationsResponse {
	t.Helper()

	params := url.Values{}
	if query != "" {
		params.Set("query", query)
	}
	if len(repositoryIDs) > 0 {
		ids := make([]string, 0, len(repositoryIDs))
		for _, id := range repositoryIDs {
			ids = append(ids, strconv.FormatInt(id, 10))
		}
		params.Set("repos", strings.Join(ids, ","))
	}
	if page > 0 {
		params.Set("page", strconv.Itoa(page))
	}
	if pageSize > 0 {
		params.Set("pageSize", strconv.Itoa(pageSize))
	}

	resp, err := c.doRequest(t, "GET", "/api/notifications?"+params.Encode(), nil)
	if err != nil {
		t.Fatalf("ListNotificationsInRepositories request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		bodyBytes, _ := io.ReadAll(resp.Body)
		t.Fatalf(
			"ListNotificationsInRepositories failed with status %d: %s",
			resp.StatusCode,
			string(bodyBytes),
		)
	}

	var result ListNotificationsResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode ListNotificationsInRepositories response: %v", err)
	}

	return &result
}

// BulkArchiveInRepositories archives notifications matching a query within the given repositories.
func (c *Client) BulkArchiveInRepositories(
	t *testing.T,
	query string,
	repositoryIDs []int64,
) *BulkResponse {
	t.Helper()

	body := map[string]interface{}{
		"query":         query,
		"repositoryIds": repositoryIDs,
	}

	resp, err := c.doRequest(t, "POST", "/api/notifications/bulk/archive", body)
	if err != nil {
		t.Fatalf("BulkArchiveInRepositories request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		bodyBytes, _ := io.ReadAll(resp.Body)
		t.Fatalf(
			"BulkArchiveInRepositories failed with status %d: %s",
			resp.StatusCode,
			string(bodyBytes),
		)
	}

	var result BulkResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode BulkArchiveInRepositories response: %v", err)
	}

	return &result
}

// ListNotifications retrieves a list of notifications.
func (c *Client) ListNotifications(
	t *testing.T,
	query string,
	page, pageSize int,
) *ListNotificationsResponse {
	t.Helper()

	params := url.Values{}
	if query != "" {
		params.Set("query", query)
	}
	if page > 0 {
		params.Set("page", strconv.Itoa(page))
	}
	if pageSize > 0 {
		params.Set("pageSize", strconv.Itoa(pageSize))
	}

	path := "/api/notifications"
	if len(params) > 0 {
		path += "?" + params.Encode()
	}

	resp, err := c.doRequest(t, "GET", path, nil)
	if err != nil {
		t.Fatalf("ListNotifications request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		t.Fatalf("ListNotifications failed with status %d: %s", resp.StatusCode, string(body))
	}

	var result ListNotificationsResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode ListNotifications response: %v", err)
	}

	return &result
}

// GetNotification retrieves a single notification by GitHub ID.
func (c *Client) GetNotification(t *testing.T, githubID string) *NotificationResponse {
	t.Helper()

	resp, err := c.doRequest(t, "GET", "/api/notifications/"+url.PathEscape(githubID), nil)
	if err != nil {
		t.Fatalf("GetNotification request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		t.Fatalf("GetNotification failed with status %d: %s", resp.StatusCode, string(body))
	}

	var result NotificationResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode GetNotification response: %v", err)
	}

	return &result
}

// SnoozeNotification snoozes a notification until the specified time.
func (c *Client) SnoozeNotification(
	t *testing.T,
	githubID string,
	until time.Time,
) *NotificationResponse {
	t.Helper()

	body := map[string]interface{}{
		"snoozedUntil": until.Format(time.RFC3339),
	}

	resp, err := c.doRequest(
		t,
		"POST",
		"/api/notifications/"+url.PathEscape(githubID)+"/snooze",
		body,
	)
	if err != nil {
		t.Fatalf("SnoozeNotification request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		bodyBytes, _ := io.ReadAll(resp.Body)
		t.Fatalf("SnoozeNotification failed with status %d: %s", resp.StatusCode, string(bodyBytes))
	}

	var result NotificationResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode SnoozeNotification response: %v", err)
	}

	return &result
}

// UnsnoozeNotification unsnoozes a notification.
func (c *Client) UnsnoozeNotification(t *testing.T, githubID string) *NotificationResponse {
	t.Helper()

	resp, err := c.doRequest(
		t,
		"POST",
		"/api/notifications/"+url.PathEscape(githubID)+"/unsnooze",
		nil,
	)
	if err != nil {
		t.Fatalf("UnsnoozeNotification request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		t.Fatalf("UnsnoozeNotification failed with status %d: %s", resp.StatusCode, string(body))
	}

	var result NotificationResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode UnsnoozeNotification response: %v", err)
	}

	return &result
}

// ArchiveNotification archives a notification.
func (c *Client) ArchiveNotification(t *testing.T, githubID string) *NotificationResponse {
	t.Helper()

	resp, err := c.doRequest(
		t,
		"POST",
		"/api/notifications/"+url.PathEscape(githubID)+"/archive",
		nil,
	)
	if err != nil {
		t.Fatalf("ArchiveNotification request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		t.Fatalf("ArchiveNotification failed with status %d: %s", resp.StatusCode, string(body))
	}

	var result NotificationResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode ArchiveNotification response: %v", err)
	}

	return &result
}

// UnarchiveNotification unarchives a notification.
func (c *Client) UnarchiveNotification(t *testing.T, githubID string) *NotificationResponse {
	t.Helper()

	resp, err := c.doRequest(
		t,
		"POST",
		"/api/notifications/"+url.PathEscape(githubID)+"/unarchive",
		nil,
	)
	if err != nil {
		t.Fatalf("UnarchiveNotification request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		t.Fatalf("UnarchiveNotification failed with status %d: %s", resp.StatusCode, string(body))
	}

	var result NotificationResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode UnarchiveNotification response: %v", err)
	}

	return &result
}

// MuteNotification mutes a notification.
func (c *Client) MuteNotification(t *testing.T, githubID string) *NotificationResponse {
	t.Helper()

	resp, err := c.doRequest(t, "POST", "/api/notifications/"+url.PathEscape(githubID)+"/mute", nil)
	if err != nil {
		t.Fatalf("MuteNotification request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		t.Fatalf("MuteNotification failed with status %d: %s", resp.StatusCode, string(body))
	}

	var result NotificationResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode MuteNotification response: %v", err)
	}

	return &result
}

// BulkSnoozeRequest represents a bulk snooze request.
type BulkSnoozeRequest struct {
	GithubIDs    []string  `json:"github_ids,omitempty"`
	Query        string    `json:"query,omitempty"`
	SnoozedUntil time.Time `json:"snoozed_until"`
}

// BulkSnooze snoozes multiple notifications.
func (c *Client) BulkSnooze(t *testing.T, req BulkSnoozeRequest) *BulkResponse {
	t.Helper()

	body := map[string]interface{}{
		"snoozedUntil": req.SnoozedUntil.Format(time.RFC3339),
	}
	if len(req.GithubIDs) > 0 {
		body["githubIDs"] = req.GithubIDs
	}
	if req.Query != "" {
		body["query"] = req.Query
	}

	resp, err := c.doRequest(t, "POST", "/api/notifications/bulk/snooze", body)
	if err != nil {
		t.Fatalf("BulkSnooze request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		bodyBytes, _ := io.ReadAll(resp.Body)
		t.Fatalf("BulkSnooze failed with status %d: %s", resp.StatusCode, string(bodyBytes))
	}

	var result BulkResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode BulkSnooze response: %v", err)
	}

	return &result
}

// BulkArchive archives multiple notifications.
func (c *Client) BulkArchive(t *testing.T, githubIDs []string, query string) *BulkResponse {
	t.Helper()

	body := make(map[string]interface{})
	if len(githubIDs) > 0 {
		body["githubIDs"] = githubIDs
	}
	if query != "" {
		body["query"] = query
	}

	resp, err := c.doRequest(t, "POST", "/api/notifications/bulk/archive", body)
	if err != nil {
		t.Fatalf("BulkArchive request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		bodyBytes, _ := io.ReadAll(resp.Body)
		t.Fatalf("BulkArchive failed with status %d: %s", resp.StatusCode, string(bodyBytes))
	}

	var result BulkResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode BulkArchive response: %v", err)
	}

	return &result
}

// BulkUnsnooze unsnoozes multiple notifications.
func (c *Client) BulkUnsnooze(t *testing.T, githubIDs []string, query string) *BulkResponse {
	t.Helper()

	body := make(map[string]interface{})
	if len(githubIDs) > 0 {
		body["githubIDs"] = githubIDs
	}
	if query != "" {
		body["query"] = query
	}

	resp, err := c.doRequest(t, "POST", "/api/notifications/bulk/unsnooze", body)
	if err != nil {
		t.Fatalf("BulkUnsnooze request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		bodyBytes, _ := io.ReadAll(resp.Body)
		t.Fatalf("BulkUnsnooze failed with status %d: %s", resp.StatusCode, string(bodyBytes))
	}

	var result BulkResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode BulkUnsnooze response: %v", err)
	}

	return &result
}

// doRequest performs an HTTP request.
// No authentication needed - trusts localhost.
func (c *Client) doRequest(
	t *testing.T,
	method, path string,
	body interface{},
) (*http.Response, error) {
	t.Helper()

	var bodyReader io.Reader
	if body != nil {
		jsonBody, err := json.Marshal(body)
		if err != nil {
			return nil, fmt.Errorf("failed to marshal request body: %w", err)
		}
		bodyReader = bytes.NewReader(jsonBody)
	}

	fullURL := c.BaseURL + path
	req, err := http.NewRequest(method, fullURL, bodyReader)
	if err != nil {
		return nil, fmt.Errorf("failed to create request: %w", err)
	}

	req.Header.Set("Content-Type", "application/json")

	return c.HTTPClient.Do(req)
}

// ViewResponse is the subset of a view used by integration tests.
type ViewResponse struct {
	ID            string       `json:"id"`
	Slug          string       `json:"slug"`
	RepositoryIDs []int64      `json:"repositoryIds"`
	Settings      ViewSettings `json:"settings"`
}

// ViewSettings are a view's display settings.
type ViewSettings struct {
	GroupByRepository bool `json:"groupByRepository"`
}

// UpdateViewSettings changes a view's display settings (omitted fields keep their value) and
// returns the HTTP status and the settings now stored.
func (c *Client) UpdateViewSettings(
	t *testing.T,
	viewKey string,
	update map[string]interface{},
) (int, ViewSettings) {
	t.Helper()

	resp, err := c.doRequest(t, "PATCH", "/api/views/"+viewKey+"/settings", update)
	if err != nil {
		t.Fatalf("UpdateViewSettings request failed: %v", err)
	}
	defer resp.Body.Close()

	var result struct {
		Settings ViewSettings `json:"settings"`
	}
	if resp.StatusCode == http.StatusOK {
		if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
			t.Fatalf("Failed to decode UpdateViewSettings response: %v", err)
		}
	}
	return resp.StatusCode, result.Settings
}

// ListViews retrieves all views (custom and system).
func (c *Client) ListViews(t *testing.T) []ViewResponse {
	t.Helper()

	resp, err := c.doRequest(t, "GET", "/api/views", nil)
	if err != nil {
		t.Fatalf("ListViews request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		bodyBytes, _ := io.ReadAll(resp.Body)
		t.Fatalf("ListViews failed with status %d: %s", resp.StatusCode, string(bodyBytes))
	}

	var result struct {
		Views []ViewResponse `json:"views"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode ListViews response: %v", err)
	}
	return result.Views
}

// SetViewRepositoryDefault stores the default repository selection for a view key.
func (c *Client) SetViewRepositoryDefault(
	t *testing.T,
	viewKey string,
	repositoryIDs []int64,
) []int64 {
	t.Helper()

	resp, err := c.doRequest(t, "PUT", "/api/views/"+viewKey+"/repository-defaults",
		map[string]interface{}{"repositoryIds": repositoryIDs})
	if err != nil {
		t.Fatalf("SetViewRepositoryDefault request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		bodyBytes, _ := io.ReadAll(resp.Body)
		t.Fatalf(
			"SetViewRepositoryDefault failed with status %d: %s",
			resp.StatusCode,
			string(bodyBytes),
		)
	}

	var result struct {
		RepositoryIDs []int64 `json:"repositoryIds"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode SetViewRepositoryDefault response: %v", err)
	}
	return result.RepositoryIDs
}

// TagResponse is the subset of a tag used by integration tests.
type TagResponse struct {
	ID            string       `json:"id"`
	Slug          string       `json:"slug"`
	RepositoryIDs []int64      `json:"repositoryIds"`
	Settings      ViewSettings `json:"settings"`
}

// ListTags retrieves all tags.
func (c *Client) ListTags(t *testing.T) []TagResponse {
	t.Helper()

	resp, err := c.doRequest(t, "GET", "/api/tags", nil)
	if err != nil {
		t.Fatalf("ListTags request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		bodyBytes, _ := io.ReadAll(resp.Body)
		t.Fatalf("ListTags failed with status %d: %s", resp.StatusCode, string(bodyBytes))
	}

	var result struct {
		Tags []TagResponse `json:"tags"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("Failed to decode ListTags response: %v", err)
	}
	return result.Tags
}
