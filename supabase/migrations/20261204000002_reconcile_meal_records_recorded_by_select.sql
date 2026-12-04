-- Issue #59 (Sección B — `20260826000002_monitor_read_access`):
-- En la convención vigente (`20260826000003` y `20260826000004`),
-- `meal_records.recorded_by` guarda siempre `public.current_user_id()`
-- (`users.id` / `auth.uid()`), nunca `monitors.id`.
--
-- Esta migración reconcilia hacia delante:
-- 1) Reafirma `meal_records_select_monitor` sobre `private.current_user_can_access_child(child_id)`.
-- 2) Si `meal_records_select_tenant` todavía referencia `monitors` o
--    `worker_classrooms` (como en producción antes del purge), la recrea
--    usando `meal_records.recorded_by = public.current_user_id()`, sin tocar
--    el caso local ya sano que protege las pruebas cross-school de
--    `fase_2_auth_security.sql`.
-- 3) Emite NOTICE si detecta cualquier otra política SELECT de `meal_records`
--    con el patrón obsoleto `monitors` + `recorded_by`.
--
-- Idempotente y sin referencias a `public.current_school_id()` ni `users.school_id`.

drop policy if exists meal_records_select_monitor on public.meal_records;
create policy meal_records_select_monitor on public.meal_records
  for select to authenticated
  using (
    public.current_user_active()
    and public.current_user_role() = 'monitor'
    and private.current_user_can_access_child(child_id)
  );

do $$
declare
  v_tenant_qual text;
  v_rec record;
begin
  select qual
    into v_tenant_qual
    from pg_policies
   where schemaname = 'public'
     and tablename = 'meal_records'
     and policyname = 'meal_records_select_tenant'
     and cmd = 'SELECT';

  if v_tenant_qual is not null
     and (
       v_tenant_qual ilike '%worker_classrooms%'
       or v_tenant_qual ilike '%monitors%'
     ) then
    execute 'drop policy if exists meal_records_select_tenant on public.meal_records';
    execute $policy$
      create policy meal_records_select_tenant on public.meal_records
        for select to authenticated
        using (
          public.current_user_active()
          and (
            public.current_user_role() = 'admin'
            or meal_records.recorded_by = public.current_user_id()
          )
        )
    $policy$;
  end if;

  for v_rec in
    select policyname, qual
      from pg_policies
     where schemaname = 'public'
       and tablename = 'meal_records'
       and cmd = 'SELECT'
       and coalesce(qual, '') ilike '%recorded_by%'
       and coalesce(qual, '') ilike '%monitors%'
  loop
    raise notice 'meal_records SELECT policy still references monitors for recorded_by: % (%)',
      v_rec.policyname, v_rec.qual;
  end loop;
end
$$;
