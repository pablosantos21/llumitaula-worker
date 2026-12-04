-- Issue #59 (Sección A.3): reemplazo quirúrgico de
-- `20260917000001_fix_menus_schools_policy_recursion.sql` adaptado al modelo
-- multi-colegio sin `public.current_school_id()` ni `public.users.school_id`.
--
-- En producción `fix_menus_schools_insert_recursion` relajó
-- `menus_schools_admin_insert` a solo `current_user_role() = 'admin'` y no
-- existe `private.menu_school_binding_conflicts`. Aquí portamos ambos helpers
-- (`menu_school_binding_conflicts` y `menu_is_tenant_private`) y recreamos
-- `menus_schools_admin_insert` y `menus_schools_admin_update` usando el
-- `school_id` de la fila y `private.user_is_valid_in_school(...)`, sin
-- subconsultas autoreferenciales sobre `public.menus_schools` (evita 42P17).
--
-- Idempotente y compatible con producción y local (`supabase db reset`).

create schema if not exists private;

create or replace function private.menu_school_binding_conflicts(
  p_menu_id uuid,
  p_school_id uuid
)
returns boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(2147483647, 42042);

  return exists (
    select 1
      from public.menus_schools ms
     where ms.menu_id = p_menu_id
       and ms.school_id is distinct from p_school_id
  );
end
$$;

revoke execute on function private.menu_school_binding_conflicts(uuid, uuid) from public, anon;
grant execute on function private.menu_school_binding_conflicts(uuid, uuid) to authenticated, service_role;

create or replace function private.menu_is_tenant_private(
  p_menu_id uuid,
  p_school_id uuid
)
returns boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(2147483647, 42042);

  return exists (
    select 1
      from public.menus_schools ms
     where ms.menu_id = p_menu_id
  ) and not exists (
    select 1
      from public.menus_schools ms
     where ms.menu_id = p_menu_id
       and (ms.school_id is null or p_school_id is null or ms.school_id <> p_school_id)
  );
end
$$;

revoke execute on function private.menu_is_tenant_private(uuid, uuid) from public, anon;
grant execute on function private.menu_is_tenant_private(uuid, uuid) to authenticated, service_role;

drop policy if exists menus_schools_admin_insert on public.menus_schools;
create policy menus_schools_admin_insert on public.menus_schools
  for insert to authenticated
  with check (
    public.current_user_active()
    and public.current_user_role() = 'admin'
    and school_id is not null
    and private.user_is_valid_in_school(public.current_user_id(), school_id)
    and not private.menu_school_binding_conflicts(menu_id, school_id)
  );

drop policy if exists menus_schools_admin_update on public.menus_schools;
create policy menus_schools_admin_update on public.menus_schools
  for update to authenticated
  using (
    public.current_user_active()
    and public.current_user_role() = 'admin'
    and private.user_is_valid_in_school(public.current_user_id(), school_id)
    and private.menu_is_tenant_private(menu_id, school_id)
  )
  with check (
    public.current_user_active()
    and public.current_user_role() = 'admin'
    and school_id is not null
    and private.user_is_valid_in_school(public.current_user_id(), school_id)
    and not private.menu_school_binding_conflicts(menu_id, school_id)
  );
