-- Client comments (docs/plan.md, phase 19): what a client writes on an online share, sealed in the browser with the
-- link's key (AES-GCM, src/online.ts), read from here by the Buildplan that shared it and by the page; kept 90 days.
-- Applied to the Supabase project in src/supabase.ts (academy-demo, shared with a live demo: nothing outside the schema
-- `buildplan` and the functions public.bp_* is touched). Supabase only ever holds ciphertext, a random share id, an
-- opaque item ref and hashes: no name, no title, no text in clear, no key.
--
-- The tables are in their own schema, which the project's API does not expose: anon and authenticated have no right on
-- them, and RLS is on with no policy, so even a grant made by mistake reads nothing. The only door is four SECURITY
-- DEFINER functions in public (the one schema the API serves, so the live demo's API settings stay as they are):
--   bp_register(publisher, share, token_hash): ONLY A PUBLISHER, a Buildplan install whose secret's sha256 is in
--     buildplan.publishers, says which write token a share takes (sha256 of HKDF(link key, "bp-write"), src/online.ts
--     writeToken). Anyone else is answered false and stores nothing. A publisher's registration replaces what was there.
--   bp_unregister(publisher, share): stop sharing: the registration and its messages go. Only a publisher.
--   bp_post(share, token, item, kind, sealed): add one message to a REGISTERED share, with its token; anything else is
--     refused and stores nothing. Capped per share (below): whoever fills a share fills only that one.
--   bp_read(share, token, after, kind, limit): the messages of ONE share, with its token, after a cursor, of one kind
--     or all. No call lists shares or reads another share's rows.
-- The three that write take the same lock on the share first, so they run one at a time on it, and each checks the
-- registration after the lock: a message never lands on a share that was unregistered a moment before.
-- A publisher is enrolled once, by the database's owner, with one INSERT (npm run shares:enrol runs it through the
-- signed-in Supabase CLI): no function adds one. Nobody but the owner can update a row, or delete one otherwise.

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

create table if not exists buildplan.shares (
  share_id text primary key check (share_id ~ '^[0-9a-f]{32}$'),
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'), -- sha256 of the write token anyone with the link works out
  registered_at timestamptz not null default now()                -- when a publisher last registered it
);
-- As it was while anyone could register: a secret per share to stop it, and a date to let a registration lapse. What was
-- registered then goes with them, messages included: no publisher stands behind it. Once: with the column gone, applying
-- this file again deletes nothing, and each install registers its shares again at its next minute.
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'buildplan' and table_name = 'shares' and column_name = 'admin_hash') then
    truncate buildplan.shares, buildplan.messages;
    alter table buildplan.shares drop column admin_hash, drop column if exists renewed_at;
  end if;
end $$;
alter table buildplan.shares enable row level security;
revoke all on buildplan.shares from public, anon, authenticated;

create table if not exists buildplan.publishers (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'),          -- sha256 of a Buildplan install's publisher secret; the secret never leaves its computer but to be checked here
  added_at timestamptz not null default now()
);
-- Never the hash of nothing: an install whose key file is empty is no publisher (bp_register and bp_unregister refuse '' too).
delete from buildplan.publishers where hash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
alter table buildplan.publishers drop constraint if exists publishers_not_empty;
alter table buildplan.publishers add constraint publishers_not_empty check (hash <> 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
alter table buildplan.publishers enable row level security;
revoke all on buildplan.publishers from public, anon, authenticated;

-- The functions as they were before: without a write token, then open to anyone. Dropped (the two that change their
-- parameters cannot be replaced in place), so no older call is answered.
drop function if exists public.bp_post(text, text, text, jsonb);
drop function if exists public.bp_read(text, bigint);
drop function if exists public.bp_register(text, text, text);
drop function if exists public.bp_unregister(text, text);

create function public.bp_register(p_publisher text, p_share text, p_token_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_publisher is null or length(p_publisher) < 43 -- a secret is 43 characters: null or '' is nobody's, whatever buildplan.publishers holds
      or not exists (select 1 from buildplan.publishers p where p.hash = encode(sha256(convert_to(p_publisher, 'UTF8')), 'hex')) then
    return false; -- not a publisher: nothing stored, whatever the id
  end if;
  perform pg_advisory_xact_lock(hashtextextended('bp:' || coalesce(p_share, ''), 0)); -- one writer at a time on a share
  insert into buildplan.shares (share_id, token_hash) values (p_share, p_token_hash) -- the checks refuse a bad id or hash
    on conflict (share_id) do update set token_hash = excluded.token_hash, registered_at = now();
  return true;
end $$;

create function public.bp_unregister(p_publisher text, p_share text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_publisher is null or length(p_publisher) < 43
      or not exists (select 1 from buildplan.publishers p where p.hash = encode(sha256(convert_to(p_publisher, 'UTF8')), 'hex')) then
    return false;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('bp:' || coalesce(p_share, ''), 0)); -- after any post already running on it
  delete from buildplan.shares s where s.share_id = p_share;
  delete from buildplan.messages m where m.share_id = p_share;
  return true; -- also when there was nothing left of it: asked again, the answer is the same
end $$;

create or replace function public.bp_post(p_share text, p_token text, p_item text, p_kind text, p_sealed jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare made uuid; over bigint;
begin
  -- One writer at a time on a share, and the lock comes first: its rows' numbers come in the order they commit (a
  -- reader's cursor never passes one that is still to commit), the caps below are exact, and the registration is
  -- checked as it is once any unregistration already running has ended.
  perform pg_advisory_xact_lock(hashtextextended('bp:' || coalesce(p_share, ''), 0));
  -- Only a registered share, only with its token: a stranger with the public key stores nothing, on any id.
  if not exists (select 1 from buildplan.shares s where s.share_id = p_share
      and s.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')) then
    raise exception 'not registered' using errcode = 'P0001';
  end if;
  -- Rows older than 90 days go first: by then the Buildplan that shared them has long taken them onto its cards.
  delete from buildplan.messages m where m.at < now() - interval '90 days';
  -- Caps, all per share: whoever has the link can fill that share and no other. 30 an hour per kind; 200 rows in all.
  if (select count(*) from buildplan.messages m where m.share_id = p_share and m.kind = p_kind and m.at > now() - interval '1 hour') >= 30 then
    raise exception 'too many messages' using errcode = 'P0001';
  end if;
  select count(*) - 199 into over from buildplan.messages m where m.share_id = p_share;
  if over > 0 then -- full: its oldest openings make room (they only ever move "Opened by"); comments are never dropped
    delete from buildplan.messages m where m.n in
      (select o.n from buildplan.messages o where o.share_id = p_share and o.kind = 'opened' order by o.n limit over);
    if (select count(*) from buildplan.messages m where m.share_id = p_share) >= 200 then
      raise exception 'too many messages' using errcode = 'P0001';
    end if;
  end if;
  -- The table's checks refuse anything else: a ref, kind or sealed shape that is not one.
  insert into buildplan.messages (share_id, item_ref, kind, sealed) values (p_share, p_item, p_kind, p_sealed) returning id into made;
  return made;
end $$;

create or replace function public.bp_read(p_share text, p_token text, p_after bigint default 0, p_kind text default null, p_limit int default 1000)
returns table (n bigint, id uuid, item text, kind text, sealed jsonb, at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from buildplan.shares s where s.share_id = p_share
      and s.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')) then
    raise exception 'not registered' using errcode = 'P0001';
  end if;
  return query select m.n, m.id, m.item_ref, m.kind, m.sealed, m.at from buildplan.messages m
    where m.share_id = p_share and m.n > coalesce(p_after, 0) and (p_kind is null or m.kind = p_kind)
    order by m.n limit least(greatest(coalesce(p_limit, 1000), 1), 1000);
end $$;

revoke all on function public.bp_register(text, text, text) from public;
revoke all on function public.bp_unregister(text, text) from public;
revoke all on function public.bp_post(text, text, text, text, jsonb) from public;
revoke all on function public.bp_read(text, text, bigint, text, int) from public;
grant execute on function public.bp_register(text, text, text) to anon, authenticated;
grant execute on function public.bp_unregister(text, text) to anon, authenticated;
grant execute on function public.bp_post(text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.bp_read(text, text, bigint, text, int) to anon, authenticated;

commit;
