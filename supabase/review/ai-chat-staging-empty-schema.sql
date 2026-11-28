-- REVIEW ONLY: excluded from the automatic migration directory.
-- Empty-schema staging candidate, not an upgrade for existing AI workloads.
-- Must be applied in a single transaction after target/project verification.
-- No feature entitlement, provider access, test account, credit or storage grant is seeded.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM unnest(ARRAY['ai_documents','document_chunks','conversation_sessions','chat_history']) AS t(name)
    WHERE to_regclass('public.' || t.name) IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'AI schema is not empty; reconcile existing relations instead';
  END IF;
END $$;

CREATE TABLE public.ai_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  file_name varchar(255) NOT NULL,
  storage_path varchar(255) NOT NULL,
  file_size integer,
  file_type varchar(50) NOT NULL,
  mime_type varchar(100),
  status varchar(50) NOT NULL DEFAULT 'uploaded',
  error_message text,
  extracted_text text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id,user_id),
  CHECK (status IN ('uploaded','processing','ready','failed'))
);
-- Lexical chat lookup only. Vector extension/embedding and document ingestion
-- are a separate compatibility gate; do not deploy process-document yet.
CREATE TABLE public.document_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.ai_documents(id) ON DELETE CASCADE,
  content text NOT NULL,
  chunk_index integer NOT NULL CHECK (chunk_index >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id,chunk_index)
);
CREATE TABLE public.conversation_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  document_id uuid,
  title varchar(255),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id,user_id),
  FOREIGN KEY (document_id,user_id) REFERENCES public.ai_documents(id,user_id) ON DELETE SET NULL (document_id)
);
CREATE TABLE public.chat_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id uuid NOT NULL,
  document_id uuid,
  role varchar(10) NOT NULL CHECK (role IN ('user','assistant')),
  content text NOT NULL CHECK (length(content)>0),
  tokens_used integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (session_id,user_id) REFERENCES public.conversation_sessions(id,user_id) ON DELETE CASCADE,
  FOREIGN KEY (document_id,user_id) REFERENCES public.ai_documents(id,user_id) ON DELETE SET NULL (document_id)
);
CREATE INDEX ai_chat_review_sessions_owner_idx ON public.conversation_sessions(user_id,created_at DESC);
CREATE INDEX ai_chat_review_history_owner_idx ON public.chat_history(user_id,session_id,created_at);
CREATE INDEX ai_chat_review_docs_owner_idx ON public.ai_documents(user_id,created_at DESC);
ALTER TABLE public.ai_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ai_documents, public.document_chunks, public.conversation_sessions, public.chat_history FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.ai_documents, public.document_chunks, public.conversation_sessions, public.chat_history TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.ai_documents, public.document_chunks, public.conversation_sessions, public.chat_history TO service_role;
CREATE POLICY ai_chat_review_documents_read ON public.ai_documents FOR SELECT TO authenticated USING (user_id=(SELECT auth.uid()));
CREATE POLICY ai_chat_review_chunks_read ON public.document_chunks FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.ai_documents d WHERE d.id=document_chunks.document_id AND d.user_id=(SELECT auth.uid()))
);
CREATE POLICY ai_chat_review_sessions_read ON public.conversation_sessions FOR SELECT TO authenticated USING (user_id=(SELECT auth.uid()));
CREATE POLICY ai_chat_review_history_read ON public.chat_history FOR SELECT TO authenticated USING (user_id=(SELECT auth.uid()));
-- No browser inserts, updates or deletes: server-issued history cannot be forged.
