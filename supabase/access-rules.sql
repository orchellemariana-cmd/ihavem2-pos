-- iHAVEM2 POS: only approved users (admin or staff) can reach shop data.
-- Without this, anyone who creates an account can read and change bills, products and stock
-- through the API, even while the account is still waiting for approval.
-- Adds to the existing rules (restrictive policies); removes nothing. Safe to run twice.
begin;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'staff'));
$$;
revoke all on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['docs', 'products', 'sales', 'sale_items', 'payments', 'expenses', 'settings'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists "approved users only" on public.%I', t);
      execute format('create policy "approved users only" on public.%I as restrictive for all to authenticated
        using ((select public.is_staff())) with check ((select public.is_staff()))', t);
    end if;
  end loop;
end $$;

-- A waiting user may see only their own profile (the app needs it to say "waiting for approval").
drop policy if exists "own profile or approved" on public.profiles;
create policy "own profile or approved" on public.profiles as restrictive for select to authenticated
  using (id = (select auth.uid()) or (select public.is_staff()));

commit;
