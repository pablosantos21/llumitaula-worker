import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { URL } from "node:url";

import {
  compareWithRemote,
  hashSql,
  loadLocalMigrations,
  loadManifest,
  normalizeSql,
  stripSqlComments,
  validateLocalIntegrity,
} from "../scripts/check-migration-drift.mjs";

const root = new URL("../", import.meta.url);
const migrationsDirUrl = new URL("supabase/migrations/", root);
const manifestUrl = new URL("supabase/migrations-manifest.json", root);

async function readMigration(file) {
  return readFile(new URL(file, migrationsDirUrl), "utf8");
}

test("normalizeSql y hashSql ignoran BOM, CRLF y espacios finales", () => {
  const a = "\uFEFFSELECT 1;  \r\n  -- comment\r\nSELECT 2;\t\r\n";
  const b = "SELECT 1;\n  -- comment\nSELECT 2;\n";
  assert.equal(normalizeSql(a), normalizeSql(b));
  assert.equal(hashSql(a), hashSql(b));
});

test("el repositorio local y su manifest pasan validateLocalIntegrity", async () => {
  const [migrations, manifest] = await Promise.all([
    loadLocalMigrations(migrationsDirUrl),
    loadManifest(manifestUrl),
  ]);

  const result = validateLocalIntegrity(migrations, manifest);
  assert.equal(result.ok, true, result.errors.join("\n"));
  assert.ok(result.totalLocal >= 33);
});

test("el guard estático detecta regresiones después de staticGuardAfterVersion ignorando comentarios", async () => {
  const [migrations, manifest] = await Promise.all([
    loadLocalMigrations(migrationsDirUrl),
    loadManifest(manifestUrl),
  ]);
  const cleanMigration = {
    file: "20261205000000_clean.sql",
    version: "20261205000000",
    slug: "clean",
    sql: "-- comentario con 'padre', 'worker', 'supervisor', current_school_id(), users.school_id\nCREATE POLICY p_ok ON public.classes FOR SELECT USING (public.current_user_role() = 'parent');",
    hash: "abc",
  };
  const cleanRes = validateLocalIntegrity(
    [...migrations, cleanMigration],
    manifest,
  );
  assert.equal(cleanRes.ok, true, cleanRes.errors.join("\n"));

  const badTokens = [
    "'padre'",
    "'worker'",
    "'supervisor'",
    "public.current_school_id()",
    "users.school_id",
  ];
  for (const token of badTokens) {
    const badMigration = {
      file: "20261205000001_bad.sql",
      version: "20261205000001",
      slug: "bad",
      sql: `CREATE POLICY bad ON public.classes FOR SELECT USING (${token} is not null);`,
      hash: "def",
    };
    const res = validateLocalIntegrity([...migrations, badMigration], manifest);
    assert.equal(res.ok, false, `expected failure for ${token}`);
    assert.equal(res.errors.length, 1);
  }
});

test("compareWithRemote en modo multi-repo permite superseded, divergent y allowlist externa", async () => {
  const [migrations, manifest] = await Promise.all([
    loadLocalMigrations(migrationsDirUrl),
    loadManifest(manifestUrl),
  ]);

  const supersededSet = new Set(manifest.supersededLocal.map((e) => e.file));
  const divergentSet = new Set(manifest.divergentLocal.map((e) => e.file));

  const remoteRows = migrations
    .filter((m) => !supersededSet.has(m.file))
    .map((m) => ({
      version: m.version,
      name: m.slug,
      statements: divergentSet.has(m.file)
        ? ["-- remote divergent sql"]
        : [m.sql],
    }));

  for (const ext of manifest.remoteExternalAllowlist) {
    remoteRows.push({
      version: ext.version ?? "20260901000000",
      name: ext.name ?? "remote_step",
      statements: ["-- external repo migration"],
    });
  }

  const multiRepoResult = compareWithRemote(migrations, remoteRows, manifest, {
    strict: false,
  });
  assert.equal(multiRepoResult.ok, true);
  assert.equal(multiRepoResult.superseded.length, supersededSet.size);
  assert.equal(
    multiRepoResult.allowlistedRemote.length,
    manifest.remoteExternalAllowlist.length,
  );
  assert.equal(multiRepoResult.unappliedLocal.length, 0);
  assert.equal(multiRepoResult.unexpectedDivergence.length, 0);
  assert.equal(multiRepoResult.unknownRemote.length, 0);

  const strictResult = compareWithRemote(migrations, remoteRows, manifest, {
    strict: true,
  });
  assert.equal(strictResult.ok, false);
  assert.equal(strictResult.unappliedLocal.length, supersededSet.size);
  assert.equal(strictResult.unexpectedDivergence.length, divergentSet.size);
  assert.equal(
    strictResult.unknownRemote.length,
    manifest.remoteExternalAllowlist.length,
  );
});

test("compareWithRemote falla ante migración local sin aplicar, divergencia inesperada o remota desconocida", async () => {
  const [migrations, manifest] = await Promise.all([
    loadLocalMigrations(migrationsDirUrl),
    loadManifest(manifestUrl),
  ]);

  const supersededSet = new Set(manifest.supersededLocal.map((e) => e.file));
  const target = migrations.find(
    (m) =>
      !supersededSet.has(m.file) &&
      !manifest.divergentLocal.some((d) => d.file === m.file),
  );
  assert.ok(target);

  const baseRows = migrations
    .filter((m) => !supersededSet.has(m.file) && m.file !== target.file)
    .map((m) => ({
      version: m.version,
      name: m.slug,
      statements: [m.sql],
    }));

  const missingLocal = compareWithRemote(migrations, baseRows, manifest);
  assert.equal(missingLocal.ok, false);
  assert.deepEqual(
    missingLocal.unappliedLocal.map((i) => i.file),
    [target.file],
  );

  const tamperedRows = [
    ...baseRows,
    {
      version: target.version,
      name: target.slug,
      statements: ["SELECT 'different';"],
    },
    {
      version: "20261204999999",
      name: "mystery_remote_migration",
      statements: ["SELECT 1;"],
    },
  ];
  const divergedAndUnknown = compareWithRemote(
    migrations,
    tamperedRows,
    manifest,
  );
  assert.equal(divergedAndUnknown.ok, false);
  assert.deepEqual(
    divergedAndUnknown.unexpectedDivergence.map((i) => i.file),
    [target.file],
  );
  assert.deepEqual(
    divergedAndUnknown.unknownRemote.map((i) => i.name),
    ["mystery_remote_migration"],
  );
});

test("las 4 migraciones quirúrgicas evitan current_school_id() y users.school_id", async () => {
  const surgicalFiles = [
    "20261204000000_unify_parent_role_incidents.sql",
    "20261204000001_menus_schools_binding_conflicts_no_current_school.sql",
    "20261204000002_reconcile_meal_records_recorded_by_select.sql",
    "20261204000003_purge_worker_supervisor_and_unify_parent_enum.sql",
  ];

  for (const file of surgicalFiles) {
    const sql = await readMigration(file);
    const stripped = stripSqlComments(sql);
    assert.doesNotMatch(stripped, /\bcurrent_school_id\s*\(/i, file);
    assert.doesNotMatch(stripped, /\busers\.school_id\b/i, file);
  }
});

test("contrato de las migraciones quirúrgicas de menús, meal_records y purge/enum", async () => {
  const menusSql = await readMigration(
    "20261204000001_menus_schools_binding_conflicts_no_current_school.sql",
  );
  assert.match(
    menusSql,
    /create or replace function private\.menu_school_binding_conflicts/i,
  );
  assert.match(
    menusSql,
    /create policy menus_schools_admin_insert on public\.menus_schools/i,
  );
  assert.match(
    menusSql,
    /create policy menus_schools_admin_update on public\.menus_schools/i,
  );
  assert.doesNotMatch(
    stripSqlComments(menusSql).split(
      /create policy menus_schools_admin_insert/i,
    )[1],
    /from\s+public\.menus_schools/i,
  );

  const mealSelectSql = await readMigration(
    "20261204000002_reconcile_meal_records_recorded_by_select.sql",
  );
  assert.match(
    mealSelectSql,
    /create policy meal_records_select_monitor on public\.meal_records/i,
  );
  assert.match(
    mealSelectSql,
    /meal_records\.recorded_by = public\.current_user_id\(\)/i,
  );

  const purgeSql = await readMigration(
    "20261204000003_purge_worker_supervisor_and_unify_parent_enum.sql",
  );
  assert.match(purgeSql, /where role::text in \('worker', 'supervisor'\)/i);
  assert.match(purgeSql, /drop table if exists public\.worker_classrooms/i);
  assert.match(
    purgeSql,
    /drop function if exists private\.current_user_has_assigned_child/i,
  );
  assert.match(
    purgeSql,
    /create type public\.user_role_new as enum \('admin', 'monitor', 'parent'\)/i,
  );
  assert.match(
    purgeSql,
    /create policy allergens_select_tenant on public\.allergens/i,
  );
  assert.match(
    purgeSql,
    /create policy child_allergens_select_tenant on public\.child_allergens/i,
  );
  assert.match(purgeSql, /monitor_daily_summary_enabled_for_child/i);
  assert.doesNotMatch(
    stripSqlComments(purgeSql).slice(
      stripSqlComments(purgeSql).indexOf(
        "create policy child_allergens_select_tenant",
      ),
    ),
    /'supervisor'/i,
  );
});
