-- Corrige funciones en producción que seguían referenciando `public.worker_classrooms`
-- tras su retirada en `20261204000003`:
-- - `private.current_user_can_read_capability_class(uuid)` (usada por `classes_select_capability_relationships`)
-- - `private.current_user_can_read_capability_school(uuid)` (usada por `capability_catalog_select` vía `current_user_can_read_capability_catalog()`)
-- - `public.current_user_can_access_child(uuid)` y `public.current_user_can_access_class(uuid)` (helpers heredados en `public`)
--
-- Se envuelven con `to_regprocedure(...)` para que la migración sea segura tanto en
-- producción (donde existen las funciones remotas de `llumitaula-admin`) como en
-- `supabase db reset` local.

do $$
begin
  if to_regprocedure('private.current_user_can_read_capability_class(uuid)') is not null then
    execute $fn$
      create or replace function private.current_user_can_read_capability_class(p_class_id uuid)
      returns boolean
      language sql
      stable
      security definer
      set search_path to ''
      as $body$
        select public.current_user_active()
           and exists (
             select 1
               from public.classes c
              where c.id = p_class_id
                and c.school_id is not null
                and (
                  public.current_user_can_manage_school_capabilities(c.school_id)
                  or (
                    public.current_user_role() = 'parent'
                    and exists (
                      select 1
                        from public.children ch
                        join public.parents_children pc on pc.child_id = ch.id
                       where ch.class_id = c.id
                         and pc.parent_id = public.current_user_id()
                    )
                  )
                  or (
                    public.current_user_role() = 'monitor'
                    and c.school_id in (select private.current_user_monitor_school_ids())
                  )
                )
           )
      $body$;
    $fn$;
  end if;

  if to_regprocedure('private.current_user_can_read_capability_school(uuid)') is not null then
    execute $fn$
      create or replace function private.current_user_can_read_capability_school(p_school_id uuid)
      returns boolean
      language sql
      stable
      security definer
      set search_path to ''
      as $body$
        select public.current_user_active()
           and exists (select 1 from public.schools s where s.id = p_school_id)
           and (
             public.current_user_can_manage_school_capabilities(p_school_id)
             or (
               public.current_user_role() = 'parent'
               and exists (
                 select 1
                   from public.parents_children pc
                   join public.children ch on ch.id = pc.child_id
                   join public.classes c on c.id = ch.class_id
                  where pc.parent_id = public.current_user_id()
                    and c.school_id = p_school_id
               )
             )
             or (
               public.current_user_role() = 'monitor'
               and p_school_id in (select private.current_user_monitor_school_ids())
             )
           )
      $body$;
    $fn$;
  end if;

  if to_regprocedure('public.current_user_can_access_child(uuid)') is not null then
    execute $fn$
      create or replace function public.current_user_can_access_child(p_child_id uuid)
      returns boolean
      language sql
      stable
      security definer
      set search_path to ''
      as $body$
        select private.current_user_can_access_child(p_child_id)
      $body$;
    $fn$;
  end if;

  if to_regprocedure('public.current_user_can_access_class(uuid)') is not null then
    execute $fn$
      create or replace function public.current_user_can_access_class(p_class_id uuid)
      returns boolean
      language sql
      stable
      security definer
      set search_path to ''
      as $body$
        select private.current_user_can_access_class(p_class_id)
      $body$;
    $fn$;
  end if;
end
$$;
