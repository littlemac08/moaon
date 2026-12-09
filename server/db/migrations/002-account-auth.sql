-- Passwords belong to Moaon. A login email is an identifier, never evidence
-- that its owner controls an account at an external provider.
CREATE TABLE account_passwords (
    user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    salt BLOB NOT NULL CHECK (length(salt) = 16),
    password_hash BLOB NOT NULL CHECK (length(password_hash) = 64)
) STRICT;

CREATE TABLE account_sessions (
    token_hash TEXT PRIMARY KEY NOT NULL CHECK (length(token_hash) = 64),
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at_ms INTEGER NOT NULL
) STRICT;
CREATE INDEX account_sessions_by_expiry ON account_sessions(expires_at_ms);
CREATE INDEX account_sessions_by_user ON account_sessions(user_id);

CREATE TABLE account_auth_limits (
    bucket TEXT PRIMARY KEY NOT NULL,
    attempts INTEGER NOT NULL,
    expires_at_ms INTEGER NOT NULL
) STRICT;
CREATE INDEX account_auth_limits_by_expiry ON account_auth_limits(expires_at_ms);
