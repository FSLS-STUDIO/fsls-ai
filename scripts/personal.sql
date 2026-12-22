BEGIN;
CREATE TABLE IF NOT EXISTS fsls2.memories (
  owner_id text NOT NULL,
  key text NOT NULL,
  category text NOT NULL,
  value text NOT NULL CHECK (char_length(value) BETWEEN 1 AND 240),
  source uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id,key)
);
REVOKE ALL ON fsls2.memories FROM PUBLIC;
ALTER TABLE fsls2.memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fsls_conversations ADD COLUMN IF NOT EXISTS title_state text NOT NULL DEFAULT 'preserved';
CREATE INDEX IF NOT EXISTS fsls_chat_recent_owner_idx ON public.fsls_conversations (owner_id,updated_at DESC,id DESC);
COMMIT;
