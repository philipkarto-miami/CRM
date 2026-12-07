-- Code d'acces aux sections sensibles : Catalogue produits, Commandes,
-- Fournisseurs, Clients Pro (tout le monde, admin compris).
--
-- - section_lock : une seule ligne, le code est stocke HACHE (bcrypt), jamais en clair.
--   Code initial : 4321 (a changer dans Reglages > Code d'acces).
-- - section_unlocks : un jeton par deverrouillage reussi. Le navigateur n'en garde que
--   l'identifiant (cookie de session) ; le middleware le controle a chaque page.
--   Changer le code, ou verrouiller, invalide les jetons.
-- - section_pin_attempts : 5 codes faux de suite = 15 minutes de blocage (par utilisateur).
-- - Les tables ne sont lisibles par personne via l'API (RLS sans politique) : tout passe
--   par les fonctions ci-dessous (SECURITY DEFINER).
--
-- A lancer dans l'editeur SQL de Supabase (peut etre relance sans risque : relancer ne
-- remet PAS le code a 4321 s'il a deja ete change).

set search_path = public, extensions;

do $$
begin
  if to_regclass('public.profiles') is null then
    raise exception 'Table profiles introuvable : lance d''abord les migrations precedentes.';
  end if;
end $$;

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists section_lock (
  id boolean primary key default true check (id),
  pin_hash text not null,
  changed_at timestamptz not null default now(),
  changed_by uuid references profiles (id) on delete set null
);

insert into section_lock (pin_hash)
values (crypt('4321', gen_salt('bf')))
on conflict (id) do nothing;

create table if not exists section_unlocks (
  token uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists section_unlocks_user_idx on section_unlocks (user_id);

create table if not exists section_pin_attempts (
  user_id uuid primary key references profiles (id) on delete cascade,
  failed int not null default 0,
  locked_until timestamptz
);

alter table section_lock enable row level security;
alter table section_unlocks enable row level security;
alter table section_pin_attempts enable row level security;
revoke all on section_lock, section_unlocks, section_pin_attempts from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Verification d'un code avec limitation des essais (interne, non appelable par l'API)
--   -> {status: 'ok'} | {status: 'bad', attempts_left} | {status: 'locked', retry_seconds}
-- ---------------------------------------------------------------------------
create or replace function section_pin_attempt(p_uid uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  att section_pin_attempts%rowtype;
  good boolean;
  new_failed int;
  max_failed constant int := 5;
begin
  insert into section_pin_attempts (user_id) values (p_uid) on conflict do nothing;
  select * into att from section_pin_attempts where user_id = p_uid for update;

  if att.locked_until is not null and att.locked_until > now() then
    return jsonb_build_object(
      'status', 'locked',
      'retry_seconds', greatest(1, ceil(extract(epoch from (att.locked_until - now())))::int)
    );
  end if;

  select (pin_hash = crypt(coalesce(p_pin, ''), pin_hash)) into good from section_lock where id;

  if coalesce(good, false) then
    update section_pin_attempts set failed = 0, locked_until = null where user_id = p_uid;
    return jsonb_build_object('status', 'ok');
  end if;

  new_failed := att.failed + 1;
  if new_failed >= max_failed then
    update section_pin_attempts
      set failed = 0, locked_until = now() + interval '15 minutes'
      where user_id = p_uid;
    return jsonb_build_object('status', 'locked', 'retry_seconds', 900);
  end if;

  update section_pin_attempts set failed = new_failed where user_id = p_uid;
  return jsonb_build_object('status', 'bad', 'attempts_left', max_failed - new_failed);
end;
$$;

revoke all on function section_pin_attempt(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Deverrouiller : code bon -> jeton (a poser dans un cookie de session)
--   -> {status: 'ok', token} | {status: 'bad', attempts_left} | {status: 'locked', retry_seconds}
-- ---------------------------------------------------------------------------
create or replace function section_pin_unlock(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  uid uuid := auth.uid();
  res jsonb;
  tok uuid;
begin
  if uid is null then
    return jsonb_build_object('status', 'denied');
  end if;

  res := section_pin_attempt(uid, p_pin);
  if res ->> 'status' <> 'ok' then
    return res;
  end if;

  delete from section_unlocks where created_at < now() - interval '2 days';
  insert into section_unlocks (user_id) values (uid) returning token into tok;
  return jsonb_build_object('status', 'ok', 'token', tok);
end;
$$;

-- ---------------------------------------------------------------------------
-- Le jeton est-il valable ? (meme utilisateur, moins de 24 h, emis apres le dernier
-- changement de code). Appelee par le middleware a chaque page protegee.
-- ---------------------------------------------------------------------------
create or replace function section_unlock_valid(p_token uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select exists (
    select 1
    from section_unlocks u
    join section_lock l on l.id
    where u.token = p_token
      and u.user_id = auth.uid()
      and u.created_at > now() - interval '24 hours'
      and u.created_at >= l.changed_at
  );
$$;

-- ---------------------------------------------------------------------------
-- Verrouiller : supprime le jeton
-- ---------------------------------------------------------------------------
create or replace function section_unlock_revoke(p_token uuid)
returns void
language sql
security definer
set search_path = public, extensions
as $$
  delete from section_unlocks where token = p_token and user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Changer le code (admin uniquement, ancien code requis). Les autres appareils sont
-- reverrouilles ; l'admin qui change le code reste deverrouille (nouveau jeton).
--   -> {status: 'ok', token} | {status: 'bad'|'locked', ...} | {status: 'forbidden'} | {status: 'invalid'}
-- ---------------------------------------------------------------------------
create or replace function section_pin_change(p_current text, p_new text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  uid uuid := auth.uid();
  res jsonb;
  tok uuid;
begin
  if uid is null
     or not exists (select 1 from profiles where id = uid and role = 'admin') then
    return jsonb_build_object('status', 'forbidden');
  end if;

  if p_new is null or p_new !~ '^[0-9]{4,8}$' then
    return jsonb_build_object('status', 'invalid');
  end if;

  res := section_pin_attempt(uid, p_current);
  if res ->> 'status' <> 'ok' then
    return res;
  end if;

  update section_lock
    set pin_hash = crypt(p_new, gen_salt('bf')), changed_at = now(), changed_by = uid
    where id;

  delete from section_unlocks where true;
  insert into section_unlocks (user_id) values (uid) returning token into tok;
  return jsonb_build_object('status', 'ok', 'token', tok);
end;
$$;

revoke all on function section_pin_unlock(text) from public, anon;
revoke all on function section_unlock_valid(uuid) from public, anon;
revoke all on function section_unlock_revoke(uuid) from public, anon;
revoke all on function section_pin_change(text, text) from public, anon;
grant execute on function section_pin_unlock(text) to authenticated;
grant execute on function section_unlock_valid(uuid) to authenticated;
grant execute on function section_unlock_revoke(uuid) to authenticated;
grant execute on function section_pin_change(text, text) to authenticated;
