-- iHAVEM2 POS: optional database hardening.
-- NOT applied automatically. Run it once in Supabase > SQL Editor. It is safe to run twice.
-- The app works without it; with it, stock stays right when two people sell at the same moment,
-- and nobody can make themselves an admin from the browser.

-- 1. Atomic stock changes. Runs with the caller's own rights, so your access rules still apply.
create or replace function public.adjust_stock(p_id text, p_delta int)
returns int language plpgsql security invoker set search_path = '' as $$
declare v int;
begin
  insert into public.docs as d (coll, id, data, updated_at)
  values ('stock', p_id,
    jsonb_build_object('n', greatest(0, p_delta + coalesce(
      (select (p.data->>'stock')::numeric::int from public.docs p where p.coll = 'products' and p.id = p_id), 0))),
    now())
  on conflict (coll, id) do update
    set data = jsonb_build_object('n', greatest(0, coalesce((d.data->>'n')::numeric::int, 0) + p_delta)),
        updated_at = now()
  returning (d.data->>'n')::int into v;
  return v;
end $$;
revoke all on function public.adjust_stock(text, int) from public, anon;
grant execute on function public.adjust_stock(text, int) to authenticated;

-- 2. Only an existing admin can give out roles. Everyone else always signs up as 'pending'.
--    Requests without a signed-in user (SQL editor, the admin-set-password function) are not affected.
create or replace function public.guard_profile_role()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null
     or exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    return new;
  end if;
  if tg_op = 'INSERT' then new.role := 'pending'; else new.role := old.role; end if;
  return new;
end $$;
drop trigger if exists guard_profile_role on public.profiles;
create trigger guard_profile_role before insert or update on public.profiles
  for each row execute function public.guard_profile_role();

-- 3. Read-only check. Both tables must show rowsecurity = true, and the policies must not let
--    'anon' read anything except the shop settings (coll = 'config').
select tablename, rowsecurity from pg_tables where schemaname = 'public' and tablename in ('docs', 'profiles');
select tablename, policyname, cmd, roles, qual, with_check from pg_policies where schemaname = 'public';
