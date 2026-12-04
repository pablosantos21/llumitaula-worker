# Reconciliación de migraciones y unificación `padre` → `parent` (Issue #59)

## 1. Decisión de esquema y alcance

- **Rol de familia definitivo:** `'parent'` (`public.user_role = ('admin', 'monitor', 'parent')`).
- **Modelo de tenant vigente en producción (`hjrxyobgukrwrcaslhok`):** multi-colegio sin `public.users.school_id` ni `public.current_school_id()` (eliminados por la migración remota `eliminate_current_school_id_simplified`). El alcance por colegio se resuelve mediante `private.user_is_valid_in_school(...)`, `private.current_user_can_access_child(...)` y `private.current_user_monitor_school_ids()`.
- **Migraciones históricas locales reemplazadas en producción:**
  - `20260917000000_purge_worker_supervisor_roles.sql` **NO debe aplicarse** en producción (usa `'padre'`, `current_school_id()`, `users.school_id` y sobreescribe políticas evolucionadas en `20261007`–`20261016`). La reemplaza `20261204000003_purge_worker_supervisor_and_unify_parent_enum.sql`.
  - `20260917000001_fix_menus_schools_policy_recursion.sql` **NO debe aplicarse** en producción (llama a `current_school_id()`). La reemplaza `20261204000001_menus_schools_binding_conflicts_no_current_school.sql`.
  - `20260824130000_device_setup.sql` ya quedó sustituida por `20260916000000_device_claims.sql` y `20260916000002_claim_device_identifier_in_use.sql`.

---

## 2. Runbook de aplicación en producción (`hjrxyobgukrwrcaslhok`)

### 2.1 Comprobaciones previas (solo lectura)

Ejecutar en el SQL Editor de Supabase (o vía `psql` / Management API) antes de aplicar cambios:

```sql
-- 1. Confirmar que no quedan perfiles worker/supervisor y revisar conteos por rol
SELECT role::text, count(*) FROM public.users GROUP BY 1 ORDER BY 1;

-- 2. Confirmar valores actuales del enum
SELECT enum_range(NULL::public.user_role);

-- 3. Inspeccionar políticas activas sobre users, menus_schools, meal_records e incidents
SELECT tablename, policyname, cmd, permissive, roles, qual, with_check
  FROM pg_policies
 WHERE schemaname = 'public'
   AND tablename IN ('users', 'menus_schools', 'meal_records', 'incidents', 'allergens', 'child_allergens')
 ORDER BY tablename, policyname;
```

No continúes si la primera consulta devuelve filas con `role` en `('worker', 'supervisor')` o `('padre')` no esperadas (aunque la migración `20261204000003` abortará automáticamente ante `worker`/`supervisor` y convertirá `'padre'` → `'parent'` si existiera).

### 2.2 Orden exacto de aplicación

Aplicar en producción en este orden estricto:

1. `supabase/migrations/20260916000001_fix_meal_record_seed_bypass.sql`
   - Corrige `enforce_meal_record_authorship` (`auth.role() is distinct from 'service_role'` sin `current_setting('role', true) = 'postgres'`).
2. `supabase/migrations/20261204000000_unify_parent_role_incidents.sql`
   - Cambia `'padre'` → `'parent'` en `incidents_select_parent`, `incidents_parent_update` y `enforce_incident_family_ack`.
3. `supabase/migrations/20261204000001_menus_schools_binding_conflicts_no_current_school.sql`
   - Crea `private.menu_school_binding_conflicts` y `private.menu_is_tenant_private`, y recrea `menus_schools_admin_insert` y `menus_schools_admin_update` sin recursión `42P17` ni `current_school_id()`.
4. `supabase/migrations/20261204000002_reconcile_meal_records_recorded_by_select.sql`
   - Reconcilia las políticas `SELECT` de `meal_records` con la convención `recorded_by = public.current_user_id()`.
5. `supabase/migrations/20261204000003_purge_worker_supervisor_and_unify_parent_enum.sql`
   - Retira `public.worker_classrooms` y `current_user_has_assigned_child`, limpia `'supervisor'` en alérgenos conservando el gate `#53`, hace el swap de `public.user_role` a `('admin', 'monitor', 'parent')` preservando las políticas de `public.users`, refresca `custom_access_token_hook` y reporta mediante `NOTICE` cualquier política remanente que cite `'worker'`/`'supervisor'`.

> **Importante:** No aplicar `20260917000000_purge_worker_supervisor_roles.sql` ni `20260917000001_fix_menus_schools_policy_recursion.sql` en producción.

Si se aplican por SQL Editor en lugar de CLI, registrar las versiones aplicadas en `supabase_migrations.schema_migrations` para que el chequeo de deriva las reconozca como aplicadas.

### 2.3 Verificación posterior a la aplicación

```sql
-- 1. Enum final exacto
SELECT enum_range(NULL::public.user_role); -- esperado: {admin,monitor,parent}

-- 2. worker_classrooms retirada
SELECT to_regclass('public.worker_classrooms'); -- esperado: NULL

-- 3. Funciones presentes y sin referencias rotas
SELECT private.menu_school_binding_conflicts('00000000-0000-0000-0000-000000000000'::uuid, '00000000-0000-0000-0000-000000000000'::uuid);

-- 4. Cero políticas en public con 'padre', 'worker' o 'supervisor'
SELECT tablename, policyname, cmd
  FROM pg_policies
 WHERE schemaname = 'public'
   AND (
     coalesce(qual, '') ~ '''(padre|worker|supervisor)'''
     OR coalesce(with_check, '') ~ '''(padre|worker|supervisor)'''
   );
```

Después de aplicar en producción:

1. Regenerar los tipos desde el proyecto vivo para capturar también las tablas gestionadas fuera de este repo (`family_requests`, `device_claims`, etc.):
   ```sh
   pnpm dlx supabase gen types typescript --project-id hjrxyobgukrwrcaslhok > src/types/database.ts
   ```
2. Ejecutar la comprobación completa de deriva contra producción:
   ```sh
   SUPABASE_ACCESS_TOKEN=<token> node scripts/check-migration-drift.mjs
   ```

---

## 3. Reconciliación de divergencias (Sección B)

| Migración local                           | Estado en producción                                                                                               | Fuente de verdad y decisión                                                                                                                                                                                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20260824130000_device_setup.sql`         | Reemplazada por `reconcile_claim_device_model`, `add_get_device_claims_rpc`, `fix_device_rpcs_for_deployed_schema` | **Local `20260916000000` + `20260916000002` + remoto.** `20260824130000` marcada como `supersededLocal` en `supabase/migrations-manifest.json`. Los ajustes exclusivos remotos (`get_device_claims`, etc.) quedan inventariados hasta regenerar tipos / portar RPCs si el worker las consume. |
| `20260824200000_monitor_auth.sql`         | Versión simplificada en remoto; `claim_device_setup` ya sustituida por `claim_device`                              | **Remoto para el flujo de dispositivo (`claim_device`);** `monitors.user_id` y `create_monitor` siguen vigentes. Marcada en `divergentLocal`.                                                                                                                                                 |
| `20260826000002_monitor_read_access.sql`  | Posible `SELECT` con `recorded_by IN (SELECT m.id FROM monitors ...)` en remoto                                    | **Local (`recorded_by = public.current_user_id()`).** Reconciliada hacia delante por `20261204000002_reconcile_meal_records_recorded_by_select.sql`.                                                                                                                                          |
| `20260824090000_fase_2_auth_security.sql` | Producción aplicó una versión previa y luego `eliminate_current_school_id_simplified`                              | **Remoto como estado base evolucionado** (sin `users.school_id` ni `current_school_id()`). Marcada en `divergentLocal`.                                                                                                                                                                       |

---

## 4. Inventario de migraciones solo en producción (Sección D)

La base `hjrxyobgukrwrcaslhok` recibe migraciones desde más de un repositorio (por ejemplo `llumitaula-admin`). Por ello el pipeline usa un manifiesto multi-repo (`supabase/migrations-manifest.json`) en lugar de exigir igualdad 1:1 de hashes:

| Nombre / versión remota                  | Origen probable             | Rol en el sistema                                             | Estado en `migrations-manifest.json`                      |
| ---------------------------------------- | --------------------------- | ------------------------------------------------------------- | --------------------------------------------------------- |
| `create_family_requests`                 | `llumitaula-admin` / remoto | Tabla y RLS de solicitudes familiares                         | `remoteExternalAllowlist`                                 |
| `daily_attendance`                       | `llumitaula-admin` / remoto | Tabla y RLS de pase de lista diario (consumida por el worker) | `remoteExternalAllowlist`                                 |
| `family_meal_records_capability_gate`    | `llumitaula-admin` / remoto | Helper `private.family_meal_records_enabled_for_child(uuid)`  | `remoteExternalAllowlist`                                 |
| `save_menu_with_schools`                 | `llumitaula-admin` / remoto | RPC transaccional de menús                                    | `remoteExternalAllowlist`                                 |
| `classes_select_parent_policy`           | `llumitaula-admin` / remoto | Lectura de `classes` para `'parent'`                          | `remoteExternalAllowlist`                                 |
| `fix_menus_schools_insert_recursion`     | `llumitaula-admin` / remoto | Mitigación previa de `42P17` en `menus_schools_admin_insert`  | `remoteExternalAllowlist` (superada por `20261204000001`) |
| `reconcile_claim_device_model`           | `llumitaula-admin` / remoto | Modelo unificado `claim_device`                               | `remoteExternalAllowlist`                                 |
| `add_get_device_claims_rpc`              | `llumitaula-admin` / remoto | RPC `get_device_claims`                                       | `remoteExternalAllowlist`                                 |
| `fix_device_rpcs_for_deployed_schema`    | `llumitaula-admin` / remoto | Ajuste de RPCs de dispositivo                                 | `remoteExternalAllowlist`                                 |
| `eliminate_current_school_id_simplified` | `llumitaula-admin` / remoto | Retirada de `users.school_id` y `current_school_id()`         | `remoteExternalAllowlist`                                 |
| `20260824170921` / `20260824171012`      | Remoto                      | Renombrado histórico `'padre'` → `'parent'`                   | `remoteExternalAllowlist`                                 |

### Cómo funciona la comprobación en CI (`.github/workflows/migration-drift.yml`)

- **En cada PR/push que toque `supabase/**`:** `pnpm run check:migration-drift` valida nombres, hashes normalizados, coherencia de `supabase/migrations-manifest.json` y el guard estático contra regresiones (`'padre'`, `'worker'`, `'supervisor'`, `current_school_id()`, `users.school_id` en migraciones posteriores a `20261204000003`), y `pnpm run test:migration-drift` ejecuta la suite unitaria.
- **Con `SUPABASE_ACCESS_TOKEN` configurado en GitHub Secrets:** ejecuta además `node scripts/check-migration-drift.mjs`, que consulta `supabase_migrations.schema_migrations` vía Supabase Management API y falla si queda alguna migración local sin aplicar, hay divergencias fuera de `divergentLocal`, o aparece una migración remota no inventariada en `remoteExternalAllowlist`.
