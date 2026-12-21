-- Client comments (docs/plan.md, phase 19): what a client writes on an online share, sealed in the browser with the
-- link's key (AES-GCM, src/online.ts), read from here by the Buildplan that shared it and by the page; kept 90 days.
-- Applied to the Supabase project in src/supabase.ts (academy-demo, shared with a live demo: nothing outside the schema
-- `buildplan` and the functions public.bp_* is touched). Supabase only ever holds ciphertext, a random share id, an
-- opaque item ref: no name, no title, no text in clear, no key.
--
-- The table is in its own schema, which the project's API does not expose: anon and authenticated have no right on it,
-- and RLS is on with no policy, so even a grant made by mistake reads nothing. The only door is two SECURITY DEFINER
-- functions in public (the one schema the API serves, so the live demo's API settings stay as they are):
--   bp_post(share, item, kind, sealed): add one message to a share id. Capped per share and in all (below).
--   bp_read(share, after, kind, limit): the messages of ONE share id, after a cursor, of one kind or all. No call lists
--     shares or reads another share's rows.
-- Nothing says which share ids exist, on purpose: no registration, no secret on any computer, nothing to keep in step.
-- What protects a message is its seal: only the link's key opens it, and one sealed with another key, or for another
-- share, item or kind, is passed over by every reader. What this leaves open: whoever has the project's public key (it is
-- in the page) can store junk under any id until a cap is reached, and comments are then refused, on that share (200) or
-- on all of them (20,000), until the junk is a week old (a full share) or 90 days old, or the owner deletes it:
--   delete from buildplan.messages where share_id = '<id>';
-- Junk is never read as a comment and never reaches a card. Also open: a share's ids are public (the shares repo), so
-- anyone can see WHEN its rows arrived and how many, never what they say. A share that stops leaves its rows here until they are 90
-- days old: sealed, and its key is nowhere but in the link its client holds.

begin;

create schema if not exists buildplan;
revoke all on schema buildplan from public, anon, authenticated;

create table if not exists buildplan.messages (
  n bigint generated always as identity primary key,             -- the order rows came in: the reader's cursor
  id uuid not null default gen_random_uuid() unique,             -- what a card keeps, so a message is never taken twice
  share_id text not null check (share_id ~ '^[0-9a-f]{32}$'),    -- the share's random id (s/<id>.json)
  item_ref text not null check (item_ref ~ '^([A-Za-z0-9_-]{22})?$'), -- sha256(key:card id), cut: '' for an opening
  kind text not null check (kind in ('comment', 'opened')),
  sealed jsonb not null check (coalesce(                         -- a missing iv or data is refused, never let through as null
    jsonb_typeof(sealed) = 'object' and sealed - 'iv' - 'data' = '{}'::jsonb
    and sealed ->> 'iv' ~ '^[A-Za-z0-9_-]{16}$'
    and sealed ->> 'data' ~ '^[A-Za-z0-9_-]+$'
    and length(sealed ->> 'data') between 24 and 6000, false)),   -- base64url AES-GCM: at most 6,000 characters
  at timestamptz not null default now(),                         -- the database's clock, never the browser's
  check ((kind = 'comment') = (item_ref <> ''))
);
create index if not exists messages_share on buildplan.messages (share_id, n);
create index if not exists messages_at on buildplan.messages (at);
-- A seal is taken once per share: the same sealed message sent again (anyone can read a share's rows and post them back)
-- is refused, so a client's comment cannot be multiplied by someone without the link.
create unique index if not exists messages_seal on buildplan.messages (share_id, (sealed ->> 'iv'));
alter table buildplan.messages enable row level security;
revoke all on buildplan.messages from public, anon, authenticated;

-- What earlier versions of this file made, while shares were registered by a publisher: gone, with every older shape of
-- the functions, so no older call is answered. The messages stay.
drop function if exists public.bp_register(text, text, text);
drop function if exists public.bp_unregister(text, text);
drop function if exists public.bp_post(text, text, text, text, jsonb);
drop function if exists public.bp_read(text, text, bigint, text, int);
drop function if exists public.bp_read(text, bigint);
drop table if exists buildplan.shares;
drop table if exists buildplan.publishers;

create or replace function public.bp_post(p_share text, p_item text, p_kind text, p_sealed jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare made uuid; over bigint;
begin
  -- One writer at a time on a share, and the lock comes first: its rows' numbers come in the order they commit (a
  -- reader's cursor never passes one that is still to commit), and the per-share caps below are exact.
  perform pg_advisory_xact_lock(hashtextextended('bp:' || coalesce(p_share, ''), 0));
  -- Rows older than 90 days go first: by then the Buildplan that shared them has long taken them onto its cards.
  delete from buildplan.messages m where m.at < now() - interval '90 days';
  -- In all: 20,000 rows, about 120 MB at their largest, so this never fills the project it shares.
  if (select count(*) from buildplan.messages) >= 20000 then
    raise exception 'too many messages' using errcode = 'P0001';
  end if;
  -- Per share: 30 an hour per kind; 200 rows in all, the oldest making room once they are a week old.
  if (select count(*) from buildplan.messages m where m.share_id = p_share and m.kind = p_kind and m.at > now() - interval '1 hour') >= 30 then
    raise exception 'too many messages' using errcode = 'P0001';
  end if;
  select count(*) - 199 into over from buildplan.messages m where m.share_id = p_share;
  if over > 0 then -- full: its oldest openings make room (they only ever move "Opened by"), and its comments older than a
    -- week, on their cards since long; a newer comment is never dropped, so a flood cannot push out one still to be read
    delete from buildplan.messages m where m.n in
      (select o.n from buildplan.messages o where o.share_id = p_share and (o.kind = 'opened' or o.at < now() - interval '7 days')
        order by (o.kind = 'opened') desc, o.n limit over);
    if (select count(*) from buildplan.messages m where m.share_id = p_share) >= 200 then
      raise exception 'too many messages' using errcode = 'P0001';
    end if;
  end if;
  -- The table's checks refuse anything else: an id, ref, kind or sealed shape that is not one.
  insert into buildplan.messages (share_id, item_ref, kind, sealed) values (p_share, p_item, p_kind, p_sealed) returning id into made;
  return made;
end $$;

create or replace function public.bp_read(p_share text, p_after bigint default 0, p_kind text default null, p_limit int default 1000)
returns table (n bigint, id uuid, item text, kind text, sealed jsonb, at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.n, m.id, m.item_ref, m.kind, m.sealed, m.at from buildplan.messages m
    where m.share_id = p_share and m.n > coalesce(p_after, 0) and (p_kind is null or m.kind = p_kind)
    order by m.n limit least(greatest(coalesce(p_limit, 1000), 1), 1000);
$$;

revoke all on function public.bp_post(text, text, text, jsonb) from public;
revoke all on function public.bp_read(text, bigint, text, int) from public;
grant execute on function public.bp_post(text, text, text, jsonb) to anon, authenticated;
grant execute on function public.bp_read(text, bigint, text, int) to anon, authenticated;

commit;
