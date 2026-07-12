CREATE EXTENSION IF NOT EXISTS "pgcrypto";

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ChatSessionStatus') THEN
    CREATE TYPE "ChatSessionStatus" AS ENUM ('ACTIVE', 'ARCHIVED', 'CLOSED');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ChatMessageRole') THEN
    CREATE TYPE "ChatMessageRole" AS ENUM ('SYSTEM', 'USER', 'ASSISTANT', 'TOOL');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "chat_sessions" (
  "id" SERIAL NOT NULL,
  "public_id" VARCHAR(50) NOT NULL DEFAULT gen_random_uuid()::text,
  "customer_id" INTEGER,
  "title" VARCHAR(200),
  "status" "ChatSessionStatus" NOT NULL DEFAULT 'ACTIVE',
  "locale" VARCHAR(20),
  "metadata" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "chat_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chat_sessions_customer_id_fkey"
    FOREIGN KEY ("customer_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "chat_sessions_public_id_key"
  ON "chat_sessions"("public_id");

CREATE INDEX IF NOT EXISTS "idx_chat_sessions_customer_date"
  ON "chat_sessions"("customer_id", "created_at");

CREATE INDEX IF NOT EXISTS "idx_chat_sessions_status_updated"
  ON "chat_sessions"("status", "updated_at");

CREATE TABLE IF NOT EXISTS "chat_messages" (
  "id" SERIAL NOT NULL,
  "public_id" VARCHAR(50) NOT NULL DEFAULT gen_random_uuid()::text,
  "session_id" INTEGER NOT NULL,
  "role" "ChatMessageRole" NOT NULL,
  "content" TEXT NOT NULL,
  "intent" VARCHAR(80),
  "actions" JSONB,
  "sources" JSONB,
  "tool_calls" JSONB,
  "metadata" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chat_messages_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "chat_sessions"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "chat_messages_public_id_key"
  ON "chat_messages"("public_id");

CREATE INDEX IF NOT EXISTS "idx_chat_messages_session_date"
  ON "chat_messages"("session_id", "created_at");
