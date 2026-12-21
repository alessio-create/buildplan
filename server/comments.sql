-- Client comments (docs/plan.md, phase 19): what a client writes on an online share, sealed in the browser with the
-- link's key (AES-GCM, src/online.ts), read from here by the Buildplan that shared it and by the page; kept 90 days.
-- Applied once to the Supabase project in src/supabase.ts (academy-demo, shared with a live demo: nothing outside the schema
-- `buildplan` and the two functions public.bp_post and public.bp_read is touched). Supabase only ever holds ciphertext,
-- a random share id and an opaque item ref: no name, no title, no text in clear.
--
-- The table is in its own schema, which the project's API does not expose: anon and authenticated have no right on it,
-- and RLS is on with no policy, so even a grant made by mistake reads nothing. The only door is two SECURITY DEFINER
-- functions in public (the one schema the API serves, so the live demo's API settings stay as they are):
--   bp_post(share, item, kind, sealed): add one message, checked and capped (below); returns its id.
--   bp_read(share, after): the messages of ONE share, after a cursor. No call lists shares or reads another share's rows.
-- Nobody but the database owner can update or delete a row.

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
alter table buildplan.messages enable row level security;
revoke all on buildplan.messages from public, anon, authenticated;

create or replace function public.bp_post(p_share text, p_item text, p_kind text, p_sealed jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare made uuid;
begin
  -- Rows older than 90 days go first: by then the Buildplan that shared them has long taken them onto its cards.
  delete from buildplan.messages m where m.at < now() - interval '90 days';
  -- Caps, cheap and approximate (two posts at the same instant can pass one over): per share and kind 30 an hour; for
  -- the whole project 600 an hour and 10,000 rows in all, so a flood can never fill the live demo's free database.
  if (select count(*) from buildplan.messages m where m.share_id = p_share and m.kind = p_kind and m.at > now() - interval '1 hour') >= 30 then
    raise exception 'too many messages' using errcode = 'P0001';
  end if;
  if (select count(*) from buildplan.messages m where m.at > now() - interval '1 hour') >= 600
    or (select count(*) from buildplan.messages) >= 10000 then
    raise exception 'busy' using errcode = 'P0001';
  end if;
  -- The table's checks refuse anything else: a share id, ref, kind or sealed shape that is not one.
  insert into buildplan.messages (share_id, item_ref, kind, sealed) values (p_share, p_item, p_kind, p_sealed) returning id into made;
  return made;
end $$;

create or replace function public.bp_read(p_share text, p_after bigint default 0)
returns table (n bigint, id uuid, item text, kind text, sealed jsonb, at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.n, m.id, m.item_ref, m.kind, m.sealed, m.at from buildplan.messages m
  where m.share_id = p_share and m.n > p_after order by m.n limit 1000
$$;

revoke all on function public.bp_post(text, text, text, jsonb) from public;
revoke all on function public.bp_read(text, bigint) from public;
grant execute on function public.bp_post(text, text, text, jsonb) to anon, authenticated;
grant execute on function public.bp_read(text, bigint) to anon, authenticated;

commit;
