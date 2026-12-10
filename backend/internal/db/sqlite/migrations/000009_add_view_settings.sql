-- +goose Up
-- Per-view display settings (for now, whether the list is grouped by repository).
-- view_key is the custom view's id, a system view slug (inbox, archive, ...),
-- or "tag-<tag id>" for tag views, like view_repository_defaults. settings is a JSON
-- object, so new settings need no migration; a view without a row uses the defaults.
CREATE TABLE view_settings (
    user_id TEXT NOT NULL,
    view_key TEXT NOT NULL,
    settings TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, view_key)
);

-- +goose Down
DROP TABLE IF EXISTS view_settings;
