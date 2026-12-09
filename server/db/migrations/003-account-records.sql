CREATE TABLE account_record_state (
    user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id),
    life_revision INTEGER NOT NULL DEFAULT 0 CHECK (life_revision >= 0),
    selected_routine_id TEXT,
    work_synced_at_ms INTEGER NOT NULL DEFAULT 0 CHECK (work_synced_at_ms >= 0),
    FOREIGN KEY (user_id, selected_routine_id) REFERENCES routines(user_id, id)
        DEFERRABLE INITIALLY DEFERRED
) STRICT;

-- Life backups carry newest-first order even when several logs share a local date.
ALTER TABLE routine_logs ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
