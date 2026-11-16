ALTER TABLE "users"
  ADD COLUMN "email_verified_at" TIMESTAMP(3),
  ADD COLUMN "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "mfa_secret_encrypted" TEXT,
  ADD COLUMN "mfa_pending_secret_encrypted" TEXT,
  ADD COLUMN "mfa_recovery_codes" JSONB;

UPDATE "users" SET "email_verified_at" = CURRENT_TIMESTAMP WHERE "email_verified_at" IS NULL;

CREATE TABLE "email_tokens" (
  "id" VARCHAR(64) NOT NULL,
  "user_id" BIGINT NOT NULL,
  "type" VARCHAR(32) NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "used_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "email_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "webauthn_credentials" (
  "id" TEXT NOT NULL,
  "user_id" BIGINT NOT NULL,
  "public_key" BYTEA NOT NULL,
  "counter" BIGINT NOT NULL DEFAULT 0,
  "transports" TEXT[],
  "device_type" TEXT NOT NULL,
  "backed_up" BOOLEAN NOT NULL DEFAULT false,
  "name" TEXT NOT NULL DEFAULT 'Passkey',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_used_at" TIMESTAMP(3),
  CONSTRAINT "webauthn_credentials_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "webauthn_challenges" (
  "id" TEXT NOT NULL,
  "user_id" BIGINT,
  "type" VARCHAR(32) NOT NULL,
  "challenge" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "webauthn_challenges_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "auth_grants" (
  "id" VARCHAR(64) NOT NULL,
  "user_id" BIGINT NOT NULL,
  "purpose" VARCHAR(32) NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "auth_grants_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "security_events" (
  "id" BIGSERIAL NOT NULL,
  "business_id" BIGINT,
  "user_id" BIGINT,
  "severity" VARCHAR(16) NOT NULL,
  "category" VARCHAR(32) NOT NULL,
  "action" TEXT NOT NULL,
  "ip_hash" VARCHAR(64),
  "metadata" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "delivered_at" TIMESTAMP(3),
  CONSTRAINT "security_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_email_tokens_user_type" ON "email_tokens"("user_id", "type");
CREATE INDEX "idx_email_tokens_expires" ON "email_tokens"("expires_at");
CREATE INDEX "idx_webauthn_credentials_user" ON "webauthn_credentials"("user_id");
CREATE INDEX "idx_webauthn_challenges_expires" ON "webauthn_challenges"("expires_at");
CREATE INDEX "idx_auth_grants_expires" ON "auth_grants"("expires_at");
CREATE INDEX "idx_security_events_business_date" ON "security_events"("business_id", "created_at");
CREATE INDEX "idx_security_events_severity_date" ON "security_events"("severity", "created_at");

ALTER TABLE "email_tokens" ADD CONSTRAINT "email_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "webauthn_credentials" ADD CONSTRAINT "webauthn_credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "webauthn_challenges" ADD CONSTRAINT "webauthn_challenges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "auth_grants" ADD CONSTRAINT "auth_grants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
