-- Proposed SQL for B3: pgvector policy_chunks table and RRF hybrid_search RPC.
-- Apply in Supabase SQL Editor after owner approval.

create extension if not exists vector;

create table if not exists public.policy_chunks (
  id uuid primary key default gen_random_uuid(),
  chunk_key text not null unique,
  doc text not null,
  section text not null,
  content text not null,
  fts tsvector generated always as (
    to_tsvector('simple', coalesce(doc, '') || ' ' || coalesce(section, '') || ' ' || content)
  ) stored,
  embedding vector(1024) not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_policy_chunks_fts
  on public.policy_chunks using gin (fts);

create index if not exists idx_policy_chunks_embedding_hnsw
  on public.policy_chunks using hnsw (embedding vector_cosine_ops);

create or replace function public.hybrid_search(
  query_text text,
  query_embedding vector(1024),
  match_count int default 5,
  full_text_weight float default 1.5,
  semantic_weight float default 1.0,
  rrf_k int default 50
)
returns table (
  id uuid,
  doc text,
  section text,
  content text,
  score float
)
language sql
as $$
with full_text as (
  select
    p.id,
    row_number() over (
      order by ts_rank_cd(p.fts, websearch_to_tsquery('simple', query_text)) desc
    ) as rank_ix
  from public.policy_chunks p
  where
    nullif(trim(query_text), '') is not null
    and p.fts @@ websearch_to_tsquery('simple', query_text)
  order by rank_ix
  limit least(match_count, 30) * 2
),
semantic as (
  select
    p.id,
    row_number() over (order by p.embedding <=> query_embedding asc) as rank_ix
  from public.policy_chunks p
  order by rank_ix
  limit least(match_count, 30) * 2
)
select
  p.id,
  p.doc,
  p.section,
  p.content,
  (
    coalesce(1.0 / (rrf_k + full_text.rank_ix), 0.0) * full_text_weight +
    coalesce(1.0 / (rrf_k + semantic.rank_ix), 0.0) * semantic_weight
  )::float as score
from full_text
full outer join semantic
  on full_text.id = semantic.id
join public.policy_chunks p
  on coalesce(full_text.id, semantic.id) = p.id
order by score desc
limit least(match_count, 30);
$$;
