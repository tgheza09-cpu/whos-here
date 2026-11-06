-- Whos Here — schéma initial Supabase / PostgreSQL

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  invite_code text not null unique check (invite_code ~ '^M[0-9]{3}-[0-9]{3}$'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.members (
  id uuid primary key references auth.users(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  first_name text not null check (char_length(trim(first_name)) between 1 and 40),
  color text not null default '#7d9e91' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now()
);
create index if not exists members_household_idx on public.members(household_id);

create table if not exists public.meal_presence (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  meal_date date not null,
  meal text not null check (meal in ('lunch', 'dinner')),
  status text not null check (status in ('present', 'absent')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (member_id, meal_date, meal)
);
create index if not exists meal_presence_household_date_idx on public.meal_presence(household_id, meal_date);

create table if not exists public.meal_guests (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  meal_date date not null,
  meal text not null check (meal in ('lunch', 'dinner')),
  name text not null check (char_length(trim(name)) between 1 and 80),
  created_by uuid not null references public.members(id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now(),
  check (meal in ('lunch', 'dinner'))
);
create index if not exists meal_guests_household_date_idx on public.meal_guests(household_id, meal_date, meal);

create table if not exists public.shopping_categories (
  id smallint primary key,
  name text not null unique,
  sort_order smallint not null unique
);
insert into public.shopping_categories (id, name, sort_order) values
  (1, 'Fruits et légumes', 1), (2, 'Produits laitiers', 2), (3, 'Viande et poisson', 3),
  (4, 'Boulangerie', 4), (5, 'Épicerie', 5), (6, 'Boissons', 6), (7, 'Surgelés', 7),
  (8, 'Hygiène et entretien', 8), (9, 'Autres', 9)
on conflict (id) do nothing;
create table if not exists public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  quantity text not null default '1' check (char_length(trim(quantity)) between 1 and 40),
  category_id smallint references public.shopping_categories(id) on delete set null default 9,
  is_purchased boolean not null default false,
  created_by uuid not null references public.members(id) on delete cascade default auth.uid(),
  updated_by uuid references public.members(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shopping_items_household_idx on public.shopping_items(household_id, is_purchased, created_at desc);

create table if not exists public.invite_attempts (
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index if not exists invite_attempts_user_time_idx on public.invite_attempts(user_id, attempted_at desc);

create or replace function public.is_household_member(p_household_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m where m.household_id = p_household_id and m.id = (select auth.uid()));
$$;

create or replace function public.create_household(p_first_name text, p_household_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_code text;
  v_digits text;
  v_household_id uuid;
  v_try integer := 0;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if exists (select 1 from public.members where id = v_user) then raise exception 'ALREADY_MEMBER'; end if;
  if char_length(trim(coalesce(p_first_name, ''))) not between 1 and 40 then raise exception 'INVALID_FIRST_NAME'; end if;
  if char_length(trim(coalesce(p_household_name, ''))) not between 1 and 80 then raise exception 'INVALID_HOUSEHOLD_NAME'; end if;
  loop
    select string_agg((get_byte(uuid_send(gen_random_uuid()), 0) % 10)::text, '' order by n)
      into v_digits from generate_series(1, 6) n;
    v_code := 'M' || left(v_digits, 3) || '-' || right(v_digits, 3);
    exit when not exists (select 1 from public.households where invite_code = v_code);
    v_try := v_try + 1;
    if v_try > 20 then raise exception 'INVITE_CODE_UNAVAILABLE'; end if;
  end loop;
  insert into public.households (name, invite_code, created_by)
    values (trim(p_household_name), v_code, v_user) returning id into v_household_id;
  insert into public.members (id, household_id, first_name)
    values (v_user, v_household_id, trim(p_first_name));
  return v_household_id;
end;
$$;

create or replace function public.join_household(p_first_name text, p_invite_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_household_id uuid;
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_color text;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if exists (select 1 from public.members where id = v_user) then raise exception 'ALREADY_MEMBER'; end if;
  if char_length(trim(coalesce(p_first_name, ''))) not between 1 and 40 then raise exception 'INVALID_FIRST_NAME'; end if;
  if (select count(*) from public.invite_attempts where user_id = v_user and attempted_at > now() - interval '15 minutes') >= 5 then
    raise exception 'RATE_LIMITED';
  end if;
  select id into v_household_id from public.households where invite_code = v_code;
  if v_household_id is null then
    insert into public.invite_attempts (user_id) values (v_user);
    return null;
  end if;
  select color into v_color from (values
    (1, '#78958b'), (2, '#d79d76'), (3, '#8798c4'), (4, '#b783a1'), (5, '#8d9a62'), (6, '#d07c73')
  ) as palette(idx, color)
  where idx = (select count(*) % 6 + 1 from public.members where household_id = v_household_id);
  insert into public.members (id, household_id, first_name, color)
    values (v_user, v_household_id, trim(p_first_name), coalesce(v_color, '#78958b'));
  delete from public.invite_attempts where user_id = v_user;
  return v_household_id;
end;
$$;

create or replace function public.rotate_invite_code()
returns text language plpgsql security definer set search_path = public as $$
declare
  v_household_id uuid;
  v_code text;
  v_digits text;
begin
  select household_id into v_household_id from public.members where id = auth.uid();
  if v_household_id is null then raise exception 'NOT_A_MEMBER'; end if;
  if not exists (select 1 from public.households where id = v_household_id and created_by = auth.uid()) then raise exception 'OWNER_REQUIRED'; end if;
  loop
    select string_agg((get_byte(uuid_send(gen_random_uuid()), 0) % 10)::text, '' order by n)
      into v_digits from generate_series(1, 6) n;
    v_code := 'M' || left(v_digits, 3) || '-' || right(v_digits, 3);
    exit when not exists (select 1 from public.households where invite_code = v_code);
  end loop;
  update public.households set invite_code = v_code where id = v_household_id;
  return v_code;
end;
$$;

create or replace function public.leave_household()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_household_id uuid;
  v_owner uuid;
  v_next_owner uuid;
begin
  select household_id into v_household_id from public.members where id = v_user for update;
  if v_household_id is null then return; end if;
  select created_by into v_owner from public.households where id = v_household_id for update;
  if v_owner = v_user then
    select id into v_next_owner from public.members
      where household_id = v_household_id and id <> v_user order by created_at, id limit 1;
    if v_next_owner is null then delete from public.households where id = v_household_id; return; end if;
    update public.households set created_by = v_next_owner where id = v_household_id;
  end if;
  delete from public.members where id = v_user;
end;
$$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end;
$$;
drop trigger if exists meal_presence_touch_updated_at on public.meal_presence;
create trigger meal_presence_touch_updated_at before update on public.meal_presence for each row execute function public.touch_updated_at();
drop trigger if exists shopping_items_touch_updated_at on public.shopping_items;
create trigger shopping_items_touch_updated_at before update on public.shopping_items for each row execute function public.touch_updated_at();

create or replace function public.protect_shopping_item()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.created_by := auth.uid(); new.updated_by := auth.uid();
  else
    new.household_id := old.household_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.updated_by := auth.uid();
  end if;
  return new;
end;
$$;
drop trigger if exists shopping_items_protect on public.shopping_items;
create trigger shopping_items_protect before insert or update on public.shopping_items for each row execute function public.protect_shopping_item();

alter table public.households enable row level security;
alter table public.members enable row level security;
alter table public.meal_presence enable row level security;
alter table public.meal_guests enable row level security;
alter table public.shopping_categories enable row level security;
alter table public.shopping_items enable row level security;
alter table public.invite_attempts enable row level security;

create policy households_select_member on public.households for select to authenticated using (public.is_household_member(id));
create policy households_update_owner on public.households for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));
create policy members_select_household on public.members for select to authenticated using (public.is_household_member(household_id));
create policy members_update_self on public.members for update to authenticated
  using (id = (select auth.uid()) and public.is_household_member(household_id))
  with check (id = (select auth.uid()) and public.is_household_member(household_id));
drop policy if exists members_delete_self on public.members;

create policy presence_select_household on public.meal_presence for select to authenticated using (public.is_household_member(household_id));
create policy presence_insert_self on public.meal_presence for insert to authenticated
  with check (member_id = (select auth.uid()) and public.is_household_member(household_id));
create policy presence_update_self on public.meal_presence for update to authenticated
  using (member_id = (select auth.uid()) and public.is_household_member(household_id))
  with check (member_id = (select auth.uid()) and public.is_household_member(household_id));
create policy presence_delete_self on public.meal_presence for delete to authenticated
  using (member_id = (select auth.uid()) and public.is_household_member(household_id));

create policy guests_select_household on public.meal_guests for select to authenticated using (public.is_household_member(household_id));
create policy guests_insert_member on public.meal_guests for insert to authenticated
  with check (created_by = (select auth.uid()) and public.is_household_member(household_id));
create policy guests_delete_member on public.meal_guests for delete to authenticated using (public.is_household_member(household_id));
create policy categories_select_all on public.shopping_categories for select to authenticated using (true);
create policy shopping_select_household on public.shopping_items for select to authenticated using (public.is_household_member(household_id));
create policy shopping_insert_member on public.shopping_items for insert to authenticated
  with check (created_by = (select auth.uid()) and updated_by = (select auth.uid()) and public.is_household_member(household_id));
create policy shopping_update_household on public.shopping_items for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id) and updated_by = (select auth.uid()));
create policy shopping_delete_household on public.shopping_items for delete to authenticated using (public.is_household_member(household_id));

grant select, update on public.households to authenticated;
grant select on public.members to authenticated;
grant update (first_name, color) on public.members to authenticated;
grant select, insert, update, delete on public.meal_presence to authenticated;
grant select, insert, delete on public.meal_guests to authenticated;
grant select on public.shopping_categories to authenticated;
grant select, insert, update, delete on public.shopping_items to authenticated;
revoke all on public.invite_attempts from anon, authenticated;

revoke all on function public.is_household_member(uuid) from public, anon;
grant execute on function public.is_household_member(uuid) to authenticated;
revoke all on function public.create_household(text, text) from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
revoke all on function public.join_household(text, text) from public, anon;
grant execute on function public.join_household(text, text) to authenticated;
revoke all on function public.rotate_invite_code() from public, anon;
grant execute on function public.rotate_invite_code() to authenticated;
revoke all on function public.leave_household() from public, anon;
grant execute on function public.leave_household() to authenticated;

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['members', 'households', 'meal_presence', 'meal_guests', 'shopping_items'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;
