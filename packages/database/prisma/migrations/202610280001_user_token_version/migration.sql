-- Session revocation: every access/refresh JWT carries the user's token_version; bumping it (password reset,
-- account lock, role change, refresh-token reuse) invalidates all sessions of that user. Existing tokens have
-- no version and are treated as version 0, so nobody is logged out by this migration.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "token_version" INTEGER NOT NULL DEFAULT 0;
