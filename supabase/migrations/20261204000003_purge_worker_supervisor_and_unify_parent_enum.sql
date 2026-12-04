-- Issue #59 (Sección A.1 + Sección C): purga quirúrgica de los roles
-- 'worker' y 'supervisor', retirada de `public.worker_classrooms` y
-- consolidación definitiva de `public.user_role` a `('admin', 'monitor', 'parent')`.
--
-- Reemplaza a `20260917000000_purge_worker_supervisor_roles.sql` en producción:
-- - No usa `public.current_school_id()` ni `public.users.school_id`.
-- - No sobreescribe políticas evolucionadas en `20261007`–`20261016` ni
--   políticas exclusivas de producción (salvo limpiar `'supervisor'` en
--   `allergens_select_tenant` y `child_allergens_select_tenant` conservando el
--   gate de `monitor_daily_summary_enabled_for_child`).
-- - Realiza el swap del enum `public.user_role` guardando y restaurando
--   dinámicamente todas las políticas existentes sobre `public.users`.
--
-- Idempotente y compatible tanto con producción como con `supabase db reset`.

-- ---------------------------------------------------------------------------
-- 1. Guard de seguridad: aborta si aún existen perfiles worker/supervisor.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1
      from public.users
     where role::text in ('worker', 'supervisor')
  ) then
    raise exception
      'cannot purge worker/supervisor: % profiles still use one of those roles',
      (select count(*) from public.users where role::text in ('worker', 'supervisor'))
      using errcode = '23514';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 2. Retirar políticas worker-only y trigger obsoleto de users.
-- ---------------------------------------------------------------------------
drop policy if exists meal_records_worker_insert on public.meal_records;
drop policy if exists meal_records_worker_update on public.meal_records;
drop policy if exists meal_types_select_worker on public.meal_types;

drop policy if exists worker_classrooms_select_tenant on public.worker_classrooms;
drop policy if exists worker_classrooms_admin_insert on public.worker_classrooms;
drop policy if exists worker_classrooms_admin_update on public.worker_classrooms;
drop policy if exists worker_classrooms_admin_delete on public.worker_classrooms;

drop trigger if exists users_same_school_relations on public.users;

-- ---------------------------------------------------------------------------
-- 3. Actualizar helpers y funciones de negocio sin worker/supervisor ni
--    `current_school_id()` / `users.school_id`, consolidando `'parent'`.
-- ---------------------------------------------------------------------------
create or replace function private.current_user_can_access_child(p_child_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select public.current_user_active()
     and exists (
       select 1
         from public.children ch
         join public.classes cl on cl.id = ch.class_id
        where ch.id = p_child_id
          and (
            public.current_user_role() = 'admin'
            or (
              public.current_user_role() = 'monitor'
              and cl.school_id in (select private.current_user_monitor_school_ids())
            )
            or exists (
              select 1 from public.parents_children pc
               where pc.child_id = ch.id
                 and pc.parent_id = public.current_user_id()
            )
          )
     )
$$;

create or replace function private.current_user_can_access_class(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select public.current_user_active()
     and exists (
       select 1
         from public.classes cl
        where cl.id = p_class_id
          and public.current_user_role()::text = 'admin'
          and private.user_is_valid_in_school(public.current_user_id(), cl.school_id)
     )
$$;

create or replace function private.user_is_valid_in_school(p_user_id uuid, p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1
      from public.users u
     where u.id = p_user_id
       and u.active
       and (
         u.role::text = 'admin'
         or exists (
           select 1
             from public.parents_children pc
             join public.children ch on ch.id = pc.child_id
             left join public.classes c on c.id = ch.class_id
            where pc.parent_id = u.id
              and c.school_id = p_school_id
         )
         or exists (
           select 1
             from public.monitors m
            where m.user_id = u.id
              and m.school_id = p_school_id
         )
         or exists (
           select 1
             from public.monitors_schools ms
             join public.monitors m on m.id = ms.monitor_id
            where m.user_id = u.id
              and ms.school_id = p_school_id
         )
       )
  )
$function$;

create or replace function private.user_role_change_is_safe(
  p_user_id uuid,
  p_new_role text
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select exists (
    select 1
      from public.users u
     where u.id = p_user_id
       and case u.role::text
             when 'admin' then 3
             when 'monitor' then 2
             when 'parent' then 1
             else 0
           end >= case p_new_role
             when 'admin' then 3
             when 'monitor' then 2
             when 'parent' then 1
             else 0
           end
  )
$$;

create or replace function public.record_meal_incident(
  p_child_id uuid,
  p_meal_type_id uuid,
  p_status meal_status,
  p_notes text,
  p_recorded_date date,
  p_recorded_at timestamp with time zone,
  p_monitor_id uuid,
  p_description text
)
returns meal_records
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  child_school_id uuid;
  meal_type_school_id uuid;
  monitor_school_id uuid;
  saved_meal public.meal_records;
begin
  select u.role::text
    into v_role
    from public.users u
   where u.id = v_user_id
     and u.active;

  if v_user_id is null
     or v_role not in ('admin', 'monitor') then
    raise exception 'only active administrators and monitors may record incidents'
      using errcode = '42501';
  end if;

  if p_recorded_date < current_date - 1
     or p_recorded_date > current_date + 1
     or p_recorded_at is null
     or p_recorded_at > now() then
    raise exception 'meal incident date is outside the local date envelope or recorded_at is in the future'
      using errcode = '22023';
  end if;

  select cl.school_id
    into child_school_id
    from public.children ch
    join public.classes cl on cl.id = ch.class_id
   where ch.id = p_child_id;

  select mt.school_id
    into meal_type_school_id
    from public.meal_types mt
   where mt.id = p_meal_type_id;

  select m.school_id
    into monitor_school_id
    from public.monitors m
   where m.id = p_monitor_id;

  if child_school_id is null
     or meal_type_school_id is distinct from child_school_id
     or monitor_school_id is distinct from child_school_id then
    raise exception 'child, meal type and monitor must belong to the same school'
      using errcode = '42501';
  end if;

  insert into public.meal_records (
    child_id, meal_type_id, recorded_by, recorded_date, recorded_at, status, notes
  ) values (
    p_child_id, p_meal_type_id, v_user_id, p_recorded_date,
    p_recorded_at, p_status, p_notes
  )
  on conflict (child_id, meal_type_id, recorded_date) do update
    set recorded_at = excluded.recorded_at,
        status = excluded.status,
        notes = excluded.notes
  returning * into saved_meal;

  insert into public.incidents (child_id, monitor_id, description, date)
  values (p_child_id, p_monitor_id, p_description, p_recorded_date);

  return saved_meal;
end;
$function$;

create or replace function public.enforce_same_school_relations()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $function$
declare
  class_school uuid;
  child_school uuid;
  meal_type_school uuid;
begin
  perform pg_advisory_xact_lock(2147483647, 42042);

  if tg_table_name = 'classes' then
    if exists (
      select 1
        from public.children ch
        join public.meal_records mr on mr.child_id = ch.id
        join public.meal_types mt on mt.id = mr.meal_type_id
       where ch.class_id = new.id
         and (mt.school_id is distinct from new.school_id
           or not private.user_is_valid_in_school(mr.recorded_by, new.school_id))
    ) or exists (
      select 1
        from public.children ch
        join public.parents_children pc on pc.child_id = ch.id
       where ch.class_id = new.id
         and exists (
           select 1
             from public.parents_children pc_other
             join public.children ch_other on ch_other.id = pc_other.child_id
             left join public.classes c_other on c_other.id = ch_other.class_id
            where pc_other.parent_id = pc.parent_id
              and pc_other.child_id is distinct from ch.id
              and c_other.school_id is distinct from new.school_id
         )
    ) or exists (
      select 1
        from public.children ch
        join public.incidents i on i.child_id = ch.id
        join public.monitors m on m.id = i.monitor_id
       where ch.class_id = new.id
         and m.school_id is distinct from new.school_id
    ) or exists (
      select 1
        from public.children ch
        join public.child_allergens ca on ca.child_id = ch.id
       where ch.class_id = new.id
         and (
           new.school_id is null
           or exists (
             select 1
               from public.child_allergens ca_other
               join public.children ch_other on ch_other.id = ca_other.child_id
               left join public.classes cl_other on cl_other.id = ch_other.class_id
              where ca_other.allergen_id = ca.allergen_id
                and (cl_other.school_id is null or cl_other.school_id <> new.school_id)
           )
         )
    ) then
      raise exception 'classes.school_id update would invalidate tenant relations'
        using errcode = '23514';
    end if;
  elsif tg_table_name = 'children' then
    select c.school_id
      into child_school
      from public.classes c
     where c.id = new.class_id;

    if exists (
      select 1
        from public.meal_records mr
        join public.meal_types mt on mt.id = mr.meal_type_id
        left join public.classes c on c.id = new.class_id
       where mr.child_id = new.id
         and (c.school_id is distinct from mt.school_id
           or not private.user_is_valid_in_school(mr.recorded_by, child_school))
    ) then
      raise exception 'children.class_id update would invalidate meal_records'
        using errcode = '23514';
    end if;

    if exists (
      select 1
        from public.parents_children pc
       where pc.child_id = new.id
         and exists (
           select 1
             from public.parents_children pc_other
             join public.children ch_other on ch_other.id = pc_other.child_id
             left join public.classes c_other on c_other.id = ch_other.class_id
            where pc_other.parent_id = pc.parent_id
              and pc_other.child_id is distinct from new.id
              and c_other.school_id is distinct from child_school
         )
    ) then
      raise exception 'children.class_id update would invalidate parents_children'
        using errcode = '23514';
    end if;

    if exists (
      select 1
        from public.child_allergens ca
       where ca.child_id = new.id
         and (
           child_school is null
           or exists (
             select 1
               from public.child_allergens ca_other
               join public.children ch_other on ch_other.id = ca_other.child_id
               left join public.classes cl_other on cl_other.id = ch_other.class_id
              where ca_other.allergen_id = ca.allergen_id
                and (cl_other.school_id is null or cl_other.school_id <> child_school)
           )
         )
    ) then
      raise exception 'children.class_id update would invalidate child_allergens'
        using errcode = '23514';
    end if;

    if exists (
      select 1
        from public.incidents i
        join public.monitors m on m.id = i.monitor_id
       where i.child_id = new.id
         and m.school_id is distinct from child_school
    ) then
      raise exception 'children.class_id update would invalidate incidents'
        using errcode = '23514';
    end if;
  elsif tg_table_name = 'meal_types' then
    if exists (
      select 1
        from public.meal_records mr
        join public.children ch on ch.id = mr.child_id
        join public.classes c on c.id = ch.class_id
       where mr.meal_type_id = new.id
         and (c.school_id is distinct from new.school_id
           or not private.user_is_valid_in_school(mr.recorded_by, new.school_id))
    ) then
      raise exception 'meal_types.school_id update would invalidate meal_records'
        using errcode = '23514';
    end if;
  elsif tg_table_name = 'parents_children' then
    select c.school_id
      into child_school
      from public.children ch
      left join public.classes c on c.id = ch.class_id
     where ch.id = new.child_id;

    if exists (
      select 1
        from public.parents_children pc_other
        join public.children ch_other on ch_other.id = pc_other.child_id
        left join public.classes c_other on c_other.id = ch_other.class_id
       where pc_other.parent_id = new.parent_id
         and pc_other.child_id is distinct from new.child_id
         and c_other.school_id is distinct from child_school
    ) then
      raise exception 'parents_children cannot relate different schools'
        using errcode = '23514';
    end if;
  elsif tg_table_name = 'meal_records' then
    if new.recorded_date < (new.recorded_at at time zone 'UTC')::date - 1
       or new.recorded_date > (new.recorded_at at time zone 'UTC')::date + 1 then
      raise exception 'meal_records.recorded_date is outside the local date envelope'
        using errcode = '23514';
    end if;

    if new.recorded_at > now() then
      raise exception 'meal_records.recorded_at cannot be in the future'
        using errcode = '23514';
    end if;

    if tg_op = 'UPDATE' and old.recorded_date is distinct from new.recorded_date then
      raise exception 'meal_records.recorded_date cannot be changed'
        using errcode = '23514';
    end if;

    select cl.school_id
      into child_school
      from public.children c
      join public.classes cl on cl.id = c.class_id
     where c.id = new.child_id;

    select mt.school_id
      into meal_type_school
      from public.meal_types mt
     where mt.id = new.meal_type_id;

    if child_school is distinct from meal_type_school then
      raise exception 'meal_records cannot relate different schools'
        using errcode = '23514';
    end if;
  end if;

  return new;
end
$function$;

-- ---------------------------------------------------------------------------
-- 4. Retirar `public.worker_classrooms` y `current_user_has_assigned_child`.
-- ---------------------------------------------------------------------------
drop policy if exists users_select_tenant on public.users;
create policy users_select_tenant on public.users
  for select to authenticated
  using (
    public.current_user_active()
    and (
      id = public.current_user_id()
      or public.current_user_role() = 'admin'
      or exists (
        select 1
          from public.parents_children pc
          join public.children ch on ch.id = pc.child_id
          join public.classes cl on cl.id = ch.class_id
         where pc.parent_id = users.id
      )
    )
  );

drop table if exists public.worker_classrooms;

drop function if exists private.current_user_has_assigned_child(uuid);
drop function if exists public.current_user_has_assigned_child(uuid);

-- ---------------------------------------------------------------------------
-- 5. Retirar 'supervisor' de `child_allergens_select_tenant` y
--    `allergens_select_tenant`, conservando el gate #53 y la rama `'parent'`.
-- ---------------------------------------------------------------------------
drop policy if exists child_allergens_select_tenant on public.child_allergens;
create policy child_allergens_select_tenant on public.child_allergens
  for select to authenticated
  using (
    public.current_user_active()
    and (
      public.current_user_role() = 'admin'
      or private.current_user_can_access_child(child_id)
    )
    and (
      public.current_user_role() <> 'monitor'
      or private.monitor_daily_summary_enabled_for_child(child_id)
    )
  );

drop policy if exists allergens_select_tenant on public.allergens;
create policy allergens_select_tenant on public.allergens
  for select to authenticated
  using (
    (
      public.current_user_active()
      and public.current_user_role() = 'admin'
    )
    or (
      public.current_user_active()
      and public.current_user_role() = 'parent'
      and exists (
        select 1
          from public.child_allergens ca
          join public.children ch on ch.id = ca.child_id
         where ca.allergen_id = allergens.id
           and private.current_user_can_access_child(ch.id)
      )
    )
    or (
      public.current_user_active()
      and public.current_user_role() = 'monitor'
      and exists (
        select 1
          from public.child_allergens ca
          join public.children ch on ch.id = ca.child_id
         where ca.allergen_id = allergens.id
           and private.current_user_can_access_child(ch.id)
           and private.monitor_daily_summary_enabled_for_child(ch.id)
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 6. Swap de `public.user_role` a `('admin', 'monitor', 'parent')` preservando
--    dinámicamente todas las políticas activas sobre `public.users`.
-- ---------------------------------------------------------------------------
do $$
declare
  v_current_enum text[];
  v_other_cols text;
  v_pol record;
  v_roles_sql text;
  v_perm_sql text;
  v_create_sql text;
  v_qual text;
  v_with_check text;
begin
  select enum_range(null::public.user_role)::text[]
    into v_current_enum;

  if v_current_enum = array['admin', 'monitor', 'parent'] then
    return;
  end if;

  select string_agg(n.nspname || '.' || c.relname || '.' || a.attname, ', ')
    into v_other_cols
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
   where a.attnum > 0
     and not a.attisdropped
     and a.atttypid = 'public.user_role'::regtype
     and not (n.nspname = 'public' and c.relname = 'users' and a.attname = 'role');

  if v_other_cols is not null then
    raise exception 'unexpected columns using public.user_role: %', v_other_cols
      using errcode = '23514';
  end if;

  create temp table _saved_users_policies on commit drop as
  select p.schemaname, p.tablename, p.policyname, p.permissive, p.roles, p.cmd, p.qual, p.with_check
    from pg_policies p
    join pg_namespace n on n.nspname = p.schemaname
    join pg_class c on c.relnamespace = n.oid and c.relname = p.tablename
    join pg_policy pol on pol.polrelid = c.oid and pol.polname = p.policyname
   where (p.schemaname = 'public' and p.tablename = 'users')
      or exists (
        select 1
          from pg_depend d
          join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
         where d.classid = 'pg_policy'::regclass
           and d.objid = pol.oid
           and d.refobjid = 'public.users'::regclass
           and a.attname = 'role'
      )
   order by p.schemaname, p.tablename, p.policyname;

  for v_pol in
    select schemaname, tablename, policyname from pg_temp._saved_users_policies
  loop
    execute format('drop policy if exists %I on %I.%I', v_pol.policyname, v_pol.schemaname, v_pol.tablename);
  end loop;

  create type public.user_role_new as enum ('admin', 'monitor', 'parent');

  alter table public.users
    alter column role type public.user_role_new
    using (
      case role::text
        when 'padre' then 'parent'
        else role::text
      end
    )::public.user_role_new;

  drop type public.user_role;

  alter type public.user_role_new rename to user_role;

  for v_pol in
    select * from pg_temp._saved_users_policies
  loop
    select string_agg(
             case
               when r = 'public' then 'PUBLIC'
               else quote_ident(r)
             end,
             ', '
           )
      into v_roles_sql
      from unnest(v_pol.roles) as r;

    v_perm_sql := case
      when upper(v_pol.permissive) = 'RESTRICTIVE' then 'AS RESTRICTIVE'
      else 'AS PERMISSIVE'
    end;

    v_create_sql := format(
      'CREATE POLICY %I ON %I.%I %s FOR %s TO %s',
      v_pol.policyname,
      v_pol.schemaname,
      v_pol.tablename,
      v_perm_sql,
      v_pol.cmd,
      coalesce(v_roles_sql, 'PUBLIC')
    );

    if v_pol.qual is not null then
      v_qual := replace(v_pol.qual, '''padre''', '''parent''');
      v_create_sql := v_create_sql || ' USING (' || v_qual || ')';
    end if;

    if v_pol.with_check is not null then
      v_with_check := replace(v_pol.with_check, '''padre''', '''parent''');
      v_create_sql := v_create_sql || ' WITH CHECK (' || v_with_check || ')';
    end if;

    execute v_create_sql;
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- 7. Refrescar `custom_access_token_hook` para re-enlazar el OID de `user_role`.
-- ---------------------------------------------------------------------------
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  claims jsonb := coalesce(event->'claims', '{}'::jsonb);
  profile_role public.user_role;
  profile_active boolean;
begin
  select u.role, u.active
    into profile_role, profile_active
    from public.users u
   where u.id = (event->>'user_id')::uuid;

  claims := jsonb_set(claims, '{role}', coalesce(to_jsonb(profile_role), 'null'::jsonb), true);
  claims := jsonb_set(claims, '{school_id}', 'null'::jsonb, true);
  claims := jsonb_set(claims, '{active}', coalesce(to_jsonb(profile_active), 'false'::jsonb), true);
  return jsonb_set(event, '{claims}', claims, true);
end;
$function$;

-- ---------------------------------------------------------------------------
-- 8. Limpiar cualquier otra política en `public` con `'padre'` residual y
--    reportar políticas remanentes que aún citen `'worker'` o `'supervisor'`.
-- ---------------------------------------------------------------------------
do $$
declare
  v_pol record;
  v_roles_sql text;
  v_perm_sql text;
  v_create_sql text;
  v_qual text;
  v_with_check text;
begin
  for v_pol in
    select tablename, policyname, permissive, roles, cmd, qual, with_check
      from pg_policies
     where schemaname = 'public'
       and (
         coalesce(qual, '') like '%''padre''%'
         or coalesce(with_check, '') like '%''padre''%'
       )
     order by tablename, policyname
  loop
    select string_agg(
             case
               when r = 'public' then 'PUBLIC'
               else quote_ident(r)
             end,
             ', '
           )
      into v_roles_sql
      from unnest(v_pol.roles) as r;

    v_perm_sql := case
      when upper(v_pol.permissive) = 'RESTRICTIVE' then 'AS RESTRICTIVE'
      else 'AS PERMISSIVE'
    end;

    execute format('drop policy if exists %I on public.%I', v_pol.policyname, v_pol.tablename);

    v_create_sql := format(
      'CREATE POLICY %I ON public.%I %s FOR %s TO %s',
      v_pol.policyname,
      v_pol.tablename,
      v_perm_sql,
      v_pol.cmd,
      coalesce(v_roles_sql, 'PUBLIC')
    );

    if v_pol.qual is not null then
      v_qual := replace(v_pol.qual, '''padre''', '''parent''');
      v_create_sql := v_create_sql || ' USING (' || v_qual || ')';
    end if;

    if v_pol.with_check is not null then
      v_with_check := replace(v_pol.with_check, '''padre''', '''parent''');
      v_create_sql := v_create_sql || ' WITH CHECK (' || v_with_check || ')';
    end if;

    execute v_create_sql;
  end loop;

  for v_pol in
    select tablename, policyname
      from pg_policies
     where schemaname = 'public'
       and (
         coalesce(qual, '') ~ '''(worker|supervisor)'''
         or coalesce(with_check, '') ~ '''(worker|supervisor)'''
       )
     order by tablename, policyname
  loop
    raise notice 'Remaining policy referencing worker/supervisor: %.%',
      v_pol.tablename, v_pol.policyname;
  end loop;
end
$$;
