ALTER TABLE "users"
ADD COLUMN "password_changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "session_version" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "auth_rate_limits" (
    "id" VARCHAR(64) NOT NULL,
    "scope" VARCHAR(32) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "window_started_at" TIMESTAMP(3) NOT NULL,
    "blocked_until" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "auth_rate_limits_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_auth_rate_limits_scope" ON "auth_rate_limits"("scope", "updated_at");
