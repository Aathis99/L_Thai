import type { Db } from '../database.js';

export const sessionPermissions = {
  'sessions.manage': 'จัดการนโยบายและเซสชันผู้ใช้งาน',
};

export const DEFAULT_SESSION_POLICY = {
  idle_timeout_minutes: 120,
  absolute_timeout_hours: 12,
  remember_me_enabled: true,
  remember_me_days: 7,
  remember_me_idle_hours: 24,
  max_sessions_per_user: 3,
  warning_before_minutes: 5,
} as const;

export async function migrateSessions(db: Db): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS session_policies (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      idle_timeout_minutes INTEGER NOT NULL DEFAULT 120 CHECK (idle_timeout_minutes BETWEEN 15 AND 480),
      absolute_timeout_hours INTEGER NOT NULL DEFAULT 12 CHECK (absolute_timeout_hours BETWEEN 1 AND 72),
      remember_me_enabled BOOLEAN NOT NULL DEFAULT true,
      remember_me_days INTEGER NOT NULL DEFAULT 7 CHECK (remember_me_days BETWEEN 1 AND 30),
      remember_me_idle_hours INTEGER NOT NULL DEFAULT 24 CHECK (remember_me_idle_hours BETWEEN 1 AND 168),
      max_sessions_per_user INTEGER NOT NULL DEFAULT 3 CHECK (max_sessions_per_user BETWEEN 0 AND 20),
      warning_before_minutes INTEGER NOT NULL DEFAULT 5 CHECK (warning_before_minutes BETWEEN 1 AND 30),
      updated_by TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    INSERT INTO session_policies (
      id,
      idle_timeout_minutes,
      absolute_timeout_hours,
      remember_me_enabled,
      remember_me_days,
      remember_me_idle_hours,
      max_sessions_per_user,
      warning_before_minutes,
      updated_by
    ) VALUES (1, 120, 12, true, 7, 24, 3, 5, 'system')
    ON CONFLICT (id) DO NOTHING;

    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS id BIGSERIAL;
    CREATE UNIQUE INDEX IF NOT EXISTS sessions_id_unique ON sessions(id);
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now();
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS absolute_expires BIGINT;
    UPDATE sessions SET absolute_expires = expires WHERE absolute_expires IS NULL;
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS remember_me BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_agent TEXT NOT NULL DEFAULT '';
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS device_label TEXT NOT NULL DEFAULT '';
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip_address TEXT NOT NULL DEFAULT '';
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ;
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS revoked_reason TEXT NOT NULL DEFAULT '';

    CREATE INDEX IF NOT EXISTS sessions_user_active_idx
      ON sessions(user_id, last_seen_at DESC)
      WHERE revoked_at IS NULL;
  `);
}
