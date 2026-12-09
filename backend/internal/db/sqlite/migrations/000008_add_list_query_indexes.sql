-- +goose Up
-- Indexes for the notification list's hot paths. Without table statistics SQLite picked
-- broader indexes for both queries below, so their cost grew with the size of the database.

-- The grouped list's per-repository queries (WHERE user_id = ? AND repository_id = ?
-- ORDER BY effective_sort_date DESC LIMIT n) read straight from this index; before, SQLite
-- walked every notification in date order looking for the repository's newest few, which for
-- a quiet repository means most of the table. idx_notifications_user_repository stays: the
-- repository counts read every matching row, and its narrower entries make that over twice as
-- fast, so SQLite keeps using it there.
CREATE INDEX IF NOT EXISTS idx_notifications_user_repository_sort
    ON notifications(user_id, repository_id, effective_sort_date);

-- Every listed notification looks up its tags (WHERE user_id = ? AND entity_type = ? AND
-- entity_id = ?). SQLite answered that from the UNIQUE(user_id, tag_id, ...) index, scanning
-- all of the user's tag assignments for each row. A covering index led by the entity serves
-- it, and the tag-name lookup that used idx_tag_assignments_entity, so it replaces that index.
CREATE INDEX IF NOT EXISTS idx_tag_assignments_entity_user
    ON tag_assignments(entity_type, entity_id, user_id, tag_id);
DROP INDEX IF EXISTS idx_tag_assignments_entity;

-- +goose Down
CREATE INDEX IF NOT EXISTS idx_tag_assignments_entity ON tag_assignments(entity_type, entity_id);
DROP INDEX IF EXISTS idx_tag_assignments_entity_user;
DROP INDEX IF EXISTS idx_notifications_user_repository_sort;
