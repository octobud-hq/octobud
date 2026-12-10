-- name: ListViewSettings :many
SELECT * FROM view_settings WHERE user_id = ?;

-- name: GetViewSettings :one
SELECT * FROM view_settings WHERE user_id = ? AND view_key = ?;

-- name: UpsertViewSettings :exec
INSERT INTO view_settings (user_id, view_key, settings, updated_at)
VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
ON CONFLICT(user_id, view_key) DO UPDATE SET
    settings = excluded.settings,
    updated_at = excluded.updated_at;

-- name: DeleteViewSettings :exec
DELETE FROM view_settings WHERE user_id = ? AND view_key = ?;
