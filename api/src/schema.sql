CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);

CREATE TABLE IF NOT EXISTS documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  name text NOT NULL,
  active_version_id uuid,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS documents_user ON documents (user_id);

CREATE TABLE IF NOT EXISTS versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES documents ON DELETE CASCADE,
  number int NOT NULL,
  status text NOT NULL DEFAULT 'queued',  -- queued|processing|ready|failed
  file bytea NOT NULL,
  error text,
  attempts int NOT NULL DEFAULT 0,
  locked_at timestamptz,
  created_at timestamptz DEFAULT now(),
  UNIQUE (document_id, number)
);
CREATE INDEX IF NOT EXISTS versions_document ON versions (document_id);

CREATE TABLE IF NOT EXISTS chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES versions ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  page int NOT NULL,
  content text NOT NULL,
  embedding vector(768) NOT NULL,
  tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED
);
CREATE INDEX IF NOT EXISTS chunks_user ON chunks (user_id);
CREATE INDEX IF NOT EXISTS chunks_version ON chunks (version_id);
CREATE INDEX IF NOT EXISTS chunks_tsv ON chunks USING gin (tsv);

CREATE TABLE IF NOT EXISTS chats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'New conversation',
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chats_user ON chats (user_id);

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id uuid NOT NULL REFERENCES chats ON DELETE CASCADE,
  role text NOT NULL,
  content text NOT NULL,
  outdated boolean NOT NULL DEFAULT false,
  incomplete boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_chat ON messages (chat_id);

CREATE TABLE IF NOT EXISTS citations (
  id bigserial PRIMARY KEY,
  message_id uuid NOT NULL REFERENCES messages ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES documents ON DELETE CASCADE,
  version_number int NOT NULL,
  page int NOT NULL,
  quote text NOT NULL
);
CREATE INDEX IF NOT EXISTS citations_message ON citations (message_id);
CREATE INDEX IF NOT EXISTS citations_document ON citations (document_id);
