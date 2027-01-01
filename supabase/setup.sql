-- Live games for Lay Low. Paste all of this into the SQL editor of a Supabase
-- project and press Run. It's safe to run again after an update.
--
-- The site's key is public, so it can't be what keeps a game private. Instead:
--   * the tables sit in their own schema, which the API can't see
--   * the site can only call the two functions at the bottom
--   * reading or writing a game needs its 8-character code, which is random
--   * there's no way to list games, and each one is deleted after 7 days

create schema if not exists lay_low;
revoke all on schema lay_low from public;

create table if not exists lay_low.games (
  code text primary key,
  last integer not null default 0, -- number of the newest message
  created_at timestamptz not null default now()
);

create table if not exists lay_low.messages (
  code text not null references lay_low.games on delete cascade,
  n integer not null,  -- 1, 2, 3... within a game, so every phone sees the same order
  id text not null,    -- made by the phone, so sending twice is harmless
  body text not null,  -- the same link text the site puts in chat messages
  sent_at timestamptz not null default now(),
  primary key (code, n),
  unique (code, id)
);

-- With row security on and no policies, only the functions below get in.
alter table lay_low.games enable row level security;
alter table lay_low.messages enable row level security;
revoke all on all tables in schema lay_low from public;

-- Starts a game and returns its code.
create or replace function public.lay_low_create() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  letters constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  bytes bytea;
  new_code text;
begin
  delete from lay_low.games where created_at < now() - interval '7 days';
  if (select count(*) from lay_low.games where created_at > now() - interval '1 day') >= 50 then
    raise exception 'Too many games started today';
  end if;
  loop
    bytes := uuid_send(gen_random_uuid());
    -- Bytes 6 to 8 of a uuid aren't fully random, so they're skipped.
    select string_agg(substr(letters, get_byte(bytes, i) % length(letters) + 1, 1), '')
      into new_code from unnest(array[0, 1, 2, 3, 4, 5, 9, 10]) as i;
    insert into lay_low.games (code) values (new_code) on conflict do nothing;
    exit when found;
  end loop;
  return new_code;
end $$;

-- Saves what a phone has to send, then returns everything after message `since`.
-- Returns null if there's no such game. Unreadable messages are dropped.
create or replace function public.lay_low_sync(game text, since integer default 0, outbox jsonb default '[]')
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  item jsonb;
  newest integer;
begin
  if jsonb_typeof(outbox) is distinct from 'array' or jsonb_array_length(outbox) > 20 then
    raise exception 'The outbox has to be a list of up to 20 messages';
  end if;

  if jsonb_array_length(outbox) = 0 then
    perform 1 from lay_low.games where code = game;
    if not found then return null; end if;
  else
    -- The lock makes phones take turns, so numbers are never skipped or shared.
    select last into newest from lay_low.games where code = game for update;
    if not found then return null; end if;
    for item in select value from jsonb_array_elements(outbox) loop
      continue when coalesce(item->>'id', '') !~ '^[a-z]{3,5}:[a-z0-9]{6}$'
        or coalesce(item->>'body', '') !~ '^#[a-z]{3,5}=[^[:space:]#]+$'
        or length(item->>'body') > 300
        or exists (select 1 from lay_low.messages where code = game and id = item->>'id');
      if newest >= 600 then raise exception 'This game is full'; end if;
      newest := newest + 1;
      insert into lay_low.messages (code, n, id, body) values (game, newest, item->>'id', item->>'body');
    end loop;
    update lay_low.games set last = newest where code = game;
  end if;

  return jsonb_build_object(
    'now', floor(extract(epoch from clock_timestamp()) * 1000),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'n', n, 'id', id, 'body', body, 'at', floor(extract(epoch from sent_at) * 1000)) order by n)
      from lay_low.messages where code = game and n > since), '[]'::jsonb));
end $$;

revoke all on function public.lay_low_create() from public;
revoke all on function public.lay_low_sync(text, integer, jsonb) from public;
grant usage on schema public to anon;
grant execute on function public.lay_low_create() to anon;
grant execute on function public.lay_low_sync(text, integer, jsonb) to anon;
