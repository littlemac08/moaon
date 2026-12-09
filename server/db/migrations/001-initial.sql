-- Instants use Unix milliseconds. Life calendar dates use the user's local date.
CREATE TABLE users (
    id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
    timezone TEXT NOT NULL DEFAULT 'Asia/Seoul' CHECK (length(trim(timezone)) > 0),
    created_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;

-- A verified login subject identifies a Moaon user. It is independent of the
-- user's Work providers and of any email or display name that might change.
CREATE TABLE auth_identities (
    issuer TEXT NOT NULL CHECK (length(trim(issuer)) > 0),
    subject TEXT NOT NULL CHECK (length(trim(subject)) > 0),
    user_id TEXT NOT NULL REFERENCES users(id),
    PRIMARY KEY (issuer, subject)
) STRICT;
CREATE INDEX auth_identities_by_user ON auth_identities(user_id);

CREATE TABLE routines (
    user_id TEXT NOT NULL REFERENCES users(id),
    id TEXT NOT NULL CHECK (length(trim(id)) > 0),
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    weekly_goal_minutes REAL CHECK (weekly_goal_minutes > 0),
    icon INTEGER,
    color TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
    archived_at_ms INTEGER CHECK (archived_at_ms >= 0),
    PRIMARY KEY (user_id, id),
    -- Old backups may retain only a deleted routine's ID and name on a log.
    CHECK (archived_at_ms IS NOT NULL OR
        (weekly_goal_minutes IS NOT NULL AND icon IS NOT NULL AND color IS NOT NULL))
) STRICT;

-- morrow-v1.pastGoals is one combined target per Monday across all routines.
CREATE TABLE weekly_goal_snapshots (
    user_id TEXT NOT NULL REFERENCES users(id),
    week_start TEXT NOT NULL CHECK (
        length(week_start) = 10 AND date(week_start, '+0 days') IS week_start
        AND strftime('%w', week_start) = '1'
    ),
    goal_minutes REAL NOT NULL CHECK (goal_minutes >= 0),
    PRIMARY KEY (user_id, week_start)
) STRICT;

CREATE TABLE routine_logs (
    user_id TEXT NOT NULL,
    id TEXT NOT NULL CHECK (length(trim(id)) > 0),
    routine_id TEXT NOT NULL,
    routine_name TEXT NOT NULL,
    seconds REAL NOT NULL CHECK (seconds >= 0),
    record_date TEXT NOT NULL CHECK (
        length(record_date) = 10 AND date(record_date, '+0 days') IS record_date
    ),
    mode TEXT NOT NULL,
    PRIMARY KEY (user_id, id),
    FOREIGN KEY (user_id, routine_id) REFERENCES routines(user_id, id)
) STRICT;
CREATE INDEX routine_logs_by_date ON routine_logs(user_id, record_date);
CREATE INDEX routine_logs_by_routine ON routine_logs(user_id, routine_id, record_date);

CREATE TABLE active_timers (
    user_id TEXT PRIMARY KEY NOT NULL,
    routine_id TEXT NOT NULL,
    elapsed_seconds REAL NOT NULL DEFAULT 0 CHECK (elapsed_seconds >= 0),
    started_at_ms INTEGER CHECK (started_at_ms >= 0),
    first_started_at_ms INTEGER CHECK (first_started_at_ms >= 0),
    FOREIGN KEY (user_id, routine_id) REFERENCES routines(user_id, id)
) STRICT;

-- A local bridge can register an agent without knowing its upstream account ID.
-- Revoke the link by setting revoked_at_ms. Linked history keeps its original owner.
CREATE TABLE agent_connections (
    user_id TEXT NOT NULL REFERENCES users(id),
    id TEXT NOT NULL CHECK (length(trim(id)) > 0),
    provider TEXT NOT NULL CHECK (provider IN ('chatgpt-desktop', 'chatgpt', 'gemini', 'claude', 'codex')),
    method TEXT NOT NULL CHECK (method IN ('desktop-bridge', 'browser-extension', 'cli-hook')),
    display_name TEXT,
    external_account_id TEXT,
    include_titles INTEGER NOT NULL DEFAULT 0 CHECK (include_titles IN (0, 1)),
    include_models INTEGER NOT NULL DEFAULT 0 CHECK (include_models IN (0, 1)),
    include_tokens INTEGER NOT NULL DEFAULT 0 CHECK (include_tokens IN (0, 1)),
    created_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
    last_synced_at_ms INTEGER CHECK (last_synced_at_ms >= 0),
    revoked_at_ms INTEGER CHECK (revoked_at_ms >= 0),
    PRIMARY KEY (user_id, id)
) STRICT;
CREATE INDEX agent_connections_by_provider ON agent_connections(user_id, provider);

CREATE TABLE work_conversations (
    user_id TEXT NOT NULL,
    connection_id TEXT NOT NULL,
    id TEXT NOT NULL CHECK (length(id) BETWEEN 1 AND 256),
    title TEXT CHECK (length(title) BETWEEN 1 AND 160),
    PRIMARY KEY (user_id, connection_id, id),
    FOREIGN KEY (user_id, connection_id) REFERENCES agent_connections(user_id, id)
) STRICT;

-- A request is the start and/or terminal event sharing a connection and run_id.
-- Keep both events' metadata. The reported models can differ between phases.
-- A missing conversation, unknown duration or unavailable token count stays NULL.
CREATE TABLE work_events (
    user_id TEXT NOT NULL,
    connection_id TEXT NOT NULL,
    run_id TEXT NOT NULL CHECK (length(run_id) BETWEEN 1 AND 256),
    phase TEXT NOT NULL CHECK (phase IN ('start', 'complete', 'failed', 'cancelled')),
    at_ms INTEGER NOT NULL CHECK (at_ms BETWEEN 0 AND 8640000000000000),
    conversation_id TEXT,
    title TEXT CHECK (length(title) BETWEEN 1 AND 160),
    model TEXT CHECK (length(model) BETWEEN 1 AND 128),
    tokens INTEGER CHECK (tokens BETWEEN 0 AND 9007199254740991),
    duration_known INTEGER CHECK (duration_known IN (0, 1)),
    PRIMARY KEY (user_id, connection_id, run_id, phase),
    FOREIGN KEY (user_id, connection_id) REFERENCES agent_connections(user_id, id),
    FOREIGN KEY (user_id, connection_id, conversation_id)
        REFERENCES work_conversations(user_id, connection_id, id),
    CHECK (phase <> 'start' OR duration_known IS NULL)
) STRICT;
CREATE UNIQUE INDEX work_events_one_terminal
    ON work_events(user_id, connection_id, run_id) WHERE phase <> 'start';
CREATE INDEX work_events_by_time ON work_events(user_id, at_ms);
CREATE INDEX work_events_by_chat ON work_events(user_id, connection_id, conversation_id, at_ms);
