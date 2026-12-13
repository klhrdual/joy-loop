-- ============================================================================
-- Stranger Card Exchange — Supabase setup (one script, everything included)
--
-- HOW TO USE
--   1. Create a free project at https://supabase.com
--   2. Dashboard → SQL Editor → paste this whole file → Run
--   3. Copy your Project URL + anon public key into js/config.js
--
-- The script is idempotent: safe to run more than once.
-- Seed cards are only inserted when their exact message is not present yet.
--
-- Tag keys are language-independent English codes. Keep this list in sync
-- with AVAILABLE_TAGS in js/config.js.
-- ============================================================================

-- 0) Extension used by gen_random_uuid()
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1) Allowed tags (single source of truth for the database layer)
--    ⚠ Keep in sync with AVAILABLE_TAGS in js/config.js.
-- ----------------------------------------------------------------------------
create or replace function public.is_valid_tag_set(tags text[])
returns boolean
language sql
immutable
as $$
  select
    tags is not null
    and cardinality(tags) between 1 and 5
    and tags <@ array[
      'exam_prep',
      'late_night_study',
      'college_life',
      'future_anxiety',
      'friendship_crush',
      'need_courage',
      'anyone'
    ]::text[];
$$;

-- ----------------------------------------------------------------------------
-- 2) Cards table
-- ----------------------------------------------------------------------------
create table if not exists public.cards (
  id            uuid primary key default gen_random_uuid(),
  message       text not null
                check (char_length(btrim(message)) between 1 and 250),
  signature     text
                check (signature is null or char_length(btrim(signature)) <= 60),
  target_tags   text[] not null default '{}'
                check (public.is_valid_tag_set(target_tags)),
  template_id   text not null default 'minimal-paper'
                check (char_length(template_id) between 1 and 80),
  warmth_count  integer not null default 0
                check (warmth_count >= 0),
  claim_count   integer not null default 0
                check (claim_count >= 0),
  created_at    timestamptz not null default now()
);

comment on table public.cards is
  'Cards written by strangers. Tags are language-independent English codes (see js/config.js).';

create index if not exists cards_target_tags_gin on public.cards using gin (target_tags);
create index if not exists cards_claim_count_idx on public.cards (claim_count);

-- ----------------------------------------------------------------------------
-- 3) Row Level Security
--    The public API may SELECT and INSERT only. UPDATE/DELETE have no policies,
--    so counters can only change through the security definer RPCs below.
-- ----------------------------------------------------------------------------
alter table public.cards enable row level security;

drop policy if exists "cards_select_public" on public.cards;
create policy "cards_select_public"
  on public.cards
  for select
  to anon, authenticated
  using (true);

drop policy if exists "cards_insert_public" on public.cards;
create policy "cards_insert_public"
  on public.cards
  for insert
  to anon, authenticated
  with check (
    char_length(btrim(message)) between 1 and 250
    and (signature is null or char_length(btrim(signature)) <= 60)
    and public.is_valid_tag_set(target_tags)
    and char_length(template_id) between 1 and 80
  );

-- Table privileges for the browser roles. Required when tables are created
-- via raw SQL and/or when using the new sb_publishable_… API keys (they map
-- to the anon role). Without this, requests fail with
-- "permission denied for table cards".
grant select, insert on table public.cards to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4) RPC · receive_random_card
--    Atomically picks ONE card that matches the seeker's vibe tags
--    (direct tag hit, or the special 'anyone' tag), skips fully claimed
--    cards, prefers the least-claimed ones (random among ties), and
--    increments its claim_count. p_exclude_id lets the seeker skip the
--    card they just wrote.
--
--    ⚠ v_max_claims must stay in sync with MAX_CLAIMS_PER_CARD in js/config.js.
-- ----------------------------------------------------------------------------
create or replace function public.receive_random_card(
  p_tags       text[],
  p_exclude_id uuid default null
)
returns setof public.cards
language plpgsql
security definer
set search_path = public
as $$
declare
  v_card       public.cards;
  v_max_claims integer := 10;
begin
  if not public.is_valid_tag_set(p_tags) then
    raise exception 'receive_random_card: invalid tags';
  end if;

  select c.*
    into v_card
    from public.cards c
   where c.id is distinct from p_exclude_id
     and c.claim_count < v_max_claims
     and ('anyone' = any(c.target_tags) or c.target_tags && p_tags)
   order by c.claim_count asc, random()
   limit 1
   for update skip locked;

  if v_card.id is not null then
    update public.cards
       set claim_count = claim_count + 1
     where id = v_card.id;
    return next v_card;
  end if;
  -- No match → returns an empty set; the frontend shows a friendly empty state.
end;
$$;

grant execute on function public.receive_random_card(text[], uuid) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5) RPC · send_warmth
--    Safely bumps warmth_count + 1 for a card. Duplicate clicks are blocked
--    client-side (localStorage remembers liked card ids per browser).
-- ----------------------------------------------------------------------------
create or replace function public.send_warmth(p_card_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_warmth integer;
begin
  update public.cards
     set warmth_count = warmth_count + 1
   where id = p_card_id
     and warmth_count < 1000000
  returning warmth_count into v_warmth;

  if v_warmth is null then
    raise exception 'send_warmth: card not found';
  end if;
  return v_warmth;
end;
$$;

grant execute on function public.send_warmth(uuid) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6) Cold-start seed cards (student-themed, English)
--    The very first visitor gets a card to receive. Inserted only if the
--    exact message is not already present, so re-running is safe.
-- ----------------------------------------------------------------------------
insert into public.cards (message, signature, target_tags, template_id, warmth_count, claim_count)
select v.message, v.signature, v.tags, v.template_id, v.warmth, 0
from (values
  (
    'To everyone staring at flashcards right now: your worth was never a grade. Breathe, drink some water, and trust the hours you already put in. You are closer than you think.',
    'A Kind Stranger',
    array['exam_prep','late_night_study']::text[],
    'minimal-paper',
    3
  ),
  (
    'It''s 2 a.m. and your desk lamp is still on. I''ve been there too. The paragraphs will forgive you for sleeping — close the laptop, rest, and come back gentler tomorrow.',
    'A Fellow Night Owl',
    array['late_night_study','anyone']::text[],
    'midnight-stars',
    5
  ),
  (
    'Nobody has college life figured out — the ones who look like they do are just better at pretending. Eat something warm today, and call the friend who laughs at your jokes.',
    'A Senior Who Made It',
    array['college_life','friendship_crush']::text[],
    'minimal-paper',
    2
  ),
  (
    'You don''t need to see the whole staircase. Everyone you admire once stood exactly where you are — unsure — and simply took one small step. That is all it ever takes.',
    'A Kind Stranger',
    array['future_anxiety','need_courage']::text[],
    'midnight-stars',
    4
  ),
  (
    'Courage isn''t the absence of shaky hands. Send the message. Raise your hand. Ask the question. Worst case: an awkward minute. Best case: everything changes.',
    'A Formerly Shy Kid',
    array['need_courage','anyone']::text[],
    'minimal-paper',
    6
  )
) as v(message, signature, tags, template_id, warmth)
where not exists (
  select 1 from public.cards c where c.message = v.message
);

-- ----------------------------------------------------------------------------
-- 7) Optional reset (uncomment to start from scratch, then re-run the file)
-- ----------------------------------------------------------------------------
-- drop function if exists public.send_warmth(uuid);
-- drop function if exists public.receive_random_card(text[], uuid);
-- drop table if exists public.cards;
