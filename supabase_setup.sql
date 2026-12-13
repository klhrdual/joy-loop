-- ============================================================================
-- Stranger Card Exchange — Supabase setup v2 (one script, everything included)
--
-- HOW TO USE
--   1. Create a free project at https://supabase.com
--   2. Dashboard → SQL Editor → paste this whole file → Run
--   3. Copy your Project URL + publishable key into js/config.js
--
-- WHAT'S NEW IN V2
--   • cards.sender_tags  — the writer's own vibe tags (Step 1), shown on the card
--   • cards.language     — "en" / "zh-TW", detected in the browser
--   • claim_count renamed to received_count
--   • receive_random_card upgraded to WEIGHTED matching:
--       tag precision + message-length similarity + exposure fairness,
--       language preference, top-5 candidates with a random final pick.
--     A backward-compatible 2-argument signature is kept for old callers.
--
-- The script is IDEMPOTENT: safe to (re-)run on both fresh and v1 databases —
-- it migrates old tables in place and never duplicates seed cards.
--
-- Tag keys are language-independent English codes. Keep this list in sync
-- with AVAILABLE_TAGS in js/config.js.
-- ============================================================================

-- 0) Extension used by gen_random_uuid()
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1) Allowed tags (single source of truth for the database layer)
--    ⚠ Keep in sync with AVAILABLE_TAGS in js/config.js.
--    Two dimensions: Group A · Role/Stage, Group B · Current State.
-- ----------------------------------------------------------------------------
create or replace function public.allowed_tags()
returns text[]
language sql
immutable
as $$
  select array[
    -- Group A · Role (short: 0–1)
    'student',
    'worker',
    'freelancer',
    'job_seeker',
    'caregiver',
    'on_break',
    -- Group B · State (short: 0–2)
    'big_day_ahead',
    'just_made_it',
    'just_failed',
    'heartbroken',
    'craving_warmth',
    'late_night',
    'anyone'
  ]::text[];
$$;

create or replace function public.is_valid_tag_set(tags text[])
returns boolean
language sql
immutable
as $$
  select
    tags is not null
    and cardinality(tags) between 1 and 5
    and tags <@ public.allowed_tags();
$$;

-- ----------------------------------------------------------------------------
-- 2) Cards table (fresh installs get the full v2 schema right away)
-- ----------------------------------------------------------------------------
create table if not exists public.cards (
  id             uuid primary key default gen_random_uuid(),
  message        text not null
                 check (char_length(btrim(message)) between 1 and 250),
  signature      text
                 check (signature is null or char_length(btrim(signature)) <= 60),
  target_tags    text[] not null default '{}'
                 check (public.is_valid_tag_set(target_tags)),
  sender_tags    text[] not null default '{}'
                 check (sender_tags = '{}' or public.is_valid_tag_set(sender_tags)),
  language       text not null default 'en'
                 check (char_length(language) between 2 and 10),
  font_size      text not null default 'auto'
                 check (font_size in ('auto', 'sm', 'md', 'lg')),
  template_id    text not null default 'minimal-paper'
                 check (char_length(template_id) between 1 and 80),
  warmth_count   integer not null default 0
                 check (warmth_count >= 0),
  received_count integer not null default 0
                 check (received_count >= 0),
  created_at     timestamptz not null default now()
);

comment on table public.cards is
  'Cards written by strangers. Tags are language-independent English codes (see js/config.js).';

-- ----------------------------------------------------------------------------
-- 2b) In-place migration for databases created with v1 of this script
--     (adds the new columns, renames claim_count → received_count)
-- ----------------------------------------------------------------------------
alter table public.cards add column if not exists sender_tags text[] not null default '{}';
alter table public.cards add column if not exists language text not null default 'en';
alter table public.cards add column if not exists font_size text not null default 'auto';

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'cards' and column_name = 'claim_count'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'cards' and column_name = 'received_count'
  ) then
    alter table public.cards rename column claim_count to received_count;
  end if;
end $$;

-- Constraints for the new columns (guarded so re-running stays quiet)
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'cards_sender_tags_check' and conrelid = 'public.cards'::regclass
  ) then
    alter table public.cards
      add constraint cards_sender_tags_check
      check (sender_tags = '{}' or public.is_valid_tag_set(sender_tags));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'cards_language_check' and conrelid = 'public.cards'::regclass
  ) then
    alter table public.cards
      add constraint cards_language_check
      check (char_length(language) between 2 and 10);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'cards_font_size_check' and conrelid = 'public.cards'::regclass
  ) then
    alter table public.cards
      add constraint cards_font_size_check
      check (font_size in ('auto', 'sm', 'md', 'lg'));
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2c) Tag-system migration (all historical generations → v3 short tags)
--     Idempotent: after the first run no legacy codes remain, so re-running
--     is a no-op. Mapping highlights:
--       exam_prep / high_school_exam / college_life / university_grad → student
--       entry_worker / working_pro → worker          job_seeking_pivot → job_seeker
--       caregiver_parent → caregiver                 taking_break → on_break
--       late_night_study / late_night_up → late_night
--       future_anxiety / anxious_unsure / burned_out / need_courage → craving_warmth
--       friendship_crush / relationship_tangle → heartbroken
--       just_human / small_joy → anyone
--     Duplicates created by the merge are collapsed.
-- ----------------------------------------------------------------------------
update public.cards
   set target_tags = (
     select coalesce(array_agg(distinct x), '{}')
     from unnest(
       array_replace(
         array_replace(
           array_replace(
             array_replace(
               array_replace(
                 array_replace(
                   array_replace(
                     array_replace(
                       array_replace(
                         array_replace(
                           array_replace(
                             array_replace(
                               array_replace(
                                 array_replace(
                                   array_replace(
                                     array_replace(
                                       array_replace(
                                         array_replace(target_tags,
                                           'exam_prep', 'student'),
                                         'late_night_study', 'late_night'),
                                       'college_life', 'student'),
                                     'future_anxiety', 'craving_warmth'),
                                   'friendship_crush', 'heartbroken'),
                                 'high_school_exam', 'student'),
                               'university_grad', 'student'),
                             'entry_worker', 'worker'),
                           'working_pro', 'worker'),
                         'job_seeking_pivot', 'job_seeker'),
                       'caregiver_parent', 'caregiver'),
                     'taking_break', 'on_break'),
                   'just_human', 'anyone'),
                 'burned_out', 'craving_warmth'),
               'anxious_unsure', 'craving_warmth'),
             'need_courage', 'craving_warmth'),
           'late_night_up', 'late_night'),
         'relationship_tangle', 'heartbroken'),
       'small_joy', 'anyone'
     ) x
   )
 where target_tags && array[
   'exam_prep', 'late_night_study', 'college_life', 'future_anxiety', 'friendship_crush',
   'high_school_exam', 'university_grad', 'entry_worker', 'working_pro',
   'job_seeking_pivot', 'caregiver_parent', 'taking_break', 'just_human',
   'burned_out', 'anxious_unsure', 'need_courage', 'late_night_up',
   'relationship_tangle', 'small_joy'
 ]::text[];

-- ----------------------------------------------------------------------------
-- 3) Indexes
-- ----------------------------------------------------------------------------
drop index if exists public.cards_claim_count_idx;
create index if not exists cards_target_tags_gin on public.cards using gin (target_tags);
create index if not exists cards_received_count_idx on public.cards (received_count);

-- ----------------------------------------------------------------------------
-- 4) Row Level Security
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
    and (sender_tags = '{}' or public.is_valid_tag_set(sender_tags))
    and char_length(language) between 2 and 10
    and font_size in ('auto', 'sm', 'md', 'lg')
    and char_length(template_id) between 1 and 80
  );

-- Table privileges for the browser roles. Required when tables are created
-- via raw SQL and/or when using the new sb_publishable_… API keys (they map
-- to the anon role). Without this, requests fail with
-- "permission denied for table cards".
grant select, insert on table public.cards to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5) RPC · receive_random_card  (v2.2 · two-dimension tiered matching)
--
--    Parameters
--      user_roles        — the seeker's Group A tags (Role / Stage, 0–1)
--      user_states       — the seeker's Group B tags (Current State, 0–2)
--      exclude_ids       — uuid[]; the FIRST element must be the card the
--                          seeker just wrote, the rest are cards this browser
--                          already received (localStorage)
--      writer_length     — character length of the message just written
--      preferred_lang    — reader's language, e.g. 'en' or 'zh-TW'
--      allow_other_langs — when true and no same-language card is available,
--                          cards in other languages are still matched
--
--    Tiered matching — the first tier that has candidates wins:
--      1. matches BOTH a role and a state tag
--      2. matches at least one state tag
--      3. matches at least one role tag
--      4. anything else (universal 'anyone' cards or other existing cards)
--    Within the winning tier, candidates are scored by tag precision,
--    message-length similarity and exposure fairness; the 5 highest-scoring
--    enter a random final draw. The winner's received_count is incremented.
--
--    ⚠ v_max_receives must stay in sync with MAX_RECEIVES_PER_CARD in js/config.js.
-- ----------------------------------------------------------------------------
create or replace function public.receive_random_card(
  user_roles        text[],
  user_states       text[],
  exclude_ids       uuid[] default null,
  writer_length     int default 0,
  preferred_lang    text default 'en',
  allow_other_langs boolean default true
)
returns setof public.cards
language plpgsql
security definer
set search_path = public
as $$
declare
  v_card         public.cards;
  v_relax        boolean := false;
  v_max_receives integer := 10;
begin
  if user_roles is not null and not (user_roles <@ public.allowed_tags()) then
    raise exception 'receive_random_card: invalid role tags';
  end if;
  if user_states is not null and not (user_states <@ public.allowed_tags()) then
    raise exception 'receive_random_card: invalid state tags';
  end if;

  loop
    with excl as (
      select case
               when v_relax and exclude_ids is not null then
                 array[exclude_ids[1]]::uuid[]   -- relaxed: only the fresh card
               else exclude_ids
             end as ids
    ),
    base as (
      select
        c.id as card_id,
        c.language,
        c.received_count,
        (
          select count(*)
          from unnest(c.target_tags) t
          where t = any(user_roles) and t <> 'anyone'
        ) as role_overlap,
        (
          select count(*)
          from unnest(c.target_tags) t
          where t = any(user_states) and t <> 'anyone'
        ) as state_overlap,
        abs(char_length(c.message) - greatest(coalesce(writer_length, 0), 0)) as len_gap,
        random() as jitter
      from excl e
      join lateral (
        select *
        from public.cards cc
        where cc.received_count < v_max_receives
          and (e.ids is null or not (cc.id = any(e.ids)))
      ) c on true
    ),
    scored as (
      select
        b.*,
        case
          when b.role_overlap > 0 and b.state_overlap > 0 then 1
          when b.state_overlap > 0 then 2
          when b.role_overlap > 0 then 3
          else 4
        end as tier,
        (
          (case when b.role_overlap + b.state_overlap > 0
                then (b.role_overlap + b.state_overlap) * 100
                else 30 end)
          + greatest(0, 120 - (b.len_gap / 2))
          + greatest(0, 50 - (b.received_count * 5))
        ) as score,
        (b.language = preferred_lang) as is_pref
      from base b
    ),
    tiers as (
      select s.*, min(s.tier) over () as best_tier
      from scored s
    ),
    pool as (
      select t.card_id, t.score, t.jitter
      from tiers t
      where t.tier = t.best_tier
        and case
          when preferred_lang is null then true
          when allow_other_langs then
            (t.is_pref or not exists (
              select 1 from tiers x
              where x.tier = t.best_tier and x.is_pref
            ))
          else t.is_pref
        end
    ),
    ranked as (
      select card_id, row_number() over (order by score desc, jitter) as rn
      from pool
    )
    select c.*
    into v_card
    from (
      select card_id from ranked where rn <= 5 order by random() limit 1
    ) pick
    join public.cards c on c.id = pick.card_id
    for update of c skip locked;

    exit when v_card.id is not null or v_relax;
    v_relax := true;  -- nothing left after the full exclusion → relax
  end loop;

  if v_card.id is not null then
    update public.cards
       set received_count = received_count + 1
     where id = v_card.id;
    return next v_card;
  end if;
  -- No match → returns an empty set; the frontend shows a friendly empty state.
end;
$$;

-- Backward-compatible v2 signature (a single user_tags list → treated as states).
create or replace function public.receive_random_card(
  user_tags         text[],
  exclude_ids       uuid[] default null,
  writer_length     int default 0,
  preferred_lang    text default 'en',
  allow_other_langs boolean default true
)
returns setof public.cards
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
    select *
    from public.receive_random_card(
      '{}'::text[],
      user_tags,
      exclude_ids,
      writer_length,
      preferred_lang,
      allow_other_langs
    );
end;
$$;

-- Backward-compatible v1 signature (p_tags + a single excluded card).
create or replace function public.receive_random_card(
  p_tags       text[],
  p_exclude_id uuid default null
)
returns setof public.cards
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
    select *
    from public.receive_random_card(
      p_tags,
      case when p_exclude_id is null then null else array[p_exclude_id] end,
      0,
      'en',
      true
    );
end;
$$;

grant execute on function public.receive_random_card(text[], text[], uuid[], int, text, boolean) to anon, authenticated;
grant execute on function public.receive_random_card(text[], uuid[], int, text, boolean) to anon, authenticated;
grant execute on function public.receive_random_card(text[], uuid) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6) RPC · send_warmth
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
-- 7) Cold-start seed cards (student-themed, English, v2 columns included)
--    Inserted only if the exact message is not already present, so
--    re-running is safe. Existing v1 rows receive language = 'en'
--    through the column default above.
-- ----------------------------------------------------------------------------
insert into public.cards (message, signature, target_tags, sender_tags, language, font_size, template_id, warmth_count, received_count)
select v.message, v.signature, v.tags, '{}'::text[], 'en', 'auto', v.template_id, v.warmth, 0
from (values
  (
    'To everyone staring at flashcards right now: your worth was never a grade. Breathe, drink some water, and trust the hours you already put in. You are closer than you think.',
    'A Kind Stranger',
    array['student','late_night']::text[],
    'minimal-paper',
    3
  ),
  (
    'It''s 2 a.m. and your desk lamp is still on. I''ve been there too. The paragraphs will forgive you for sleeping — close the laptop, rest, and come back gentler tomorrow.',
    'A Fellow Night Owl',
    array['late_night','anyone']::text[],
    'midnight-stars',
    5
  ),
  (
    'Nobody has college life figured out — the ones who look like they do are just better at pretending. Eat something warm today, and call the friend who laughs at your jokes.',
    'A Senior Who Made It',
    array['student','craving_warmth']::text[],
    'minimal-paper',
    2
  ),
  (
    'You don''t need to see the whole staircase. Everyone you admire once stood exactly where you are — unsure — and simply took one small step. That is all it ever takes.',
    'A Kind Stranger',
    array['big_day_ahead','craving_warmth']::text[],
    'midnight-stars',
    4
  ),
  (
    'Courage isn''t the absence of shaky hands. Send the message. Raise your hand. Ask the question. Worst case: an awkward minute. Best case: everything changes.',
    'A Formerly Shy Kid',
    array['craving_warmth','anyone']::text[],
    'minimal-paper',
    6
  )
) as v(message, signature, tags, template_id, warmth)
where not exists (
  select 1 from public.cards c where c.message = v.message
);

-- ----------------------------------------------------------------------------
-- 8) Optional reset (uncomment to start from scratch, then re-run the file)
-- ----------------------------------------------------------------------------
-- drop function if exists public.send_warmth(uuid);
-- drop function if exists public.receive_random_card(text[], uuid[], int, text, boolean);
-- drop function if exists public.receive_random_card(text[], uuid);
-- drop table if exists public.cards;
