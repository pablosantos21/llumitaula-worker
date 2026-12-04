import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { argv, env, exit, stderr, stdout } from "node:process";
import { pathToFileURL, URL } from "node:url";

const MIGRATION_FILE_RE = /^(\d{14})_([a-z0-9_]+)\.sql$/;

const FORBIDDEN_PATTERNS = [
  {
    id: "role-padre",
    label: "literal `'padre'` (usa `'parent'`)",
    regex: /'padre'/i,
  },
  {
    id: "role-worker",
    label: "rol retirado `'worker'`",
    regex: /'worker'/i,
  },
  {
    id: "role-supervisor",
    label: "rol retirado `'supervisor'`",
    regex: /'supervisor'/i,
  },
  {
    id: "current-school-id",
    label: "`current_school_id()` (eliminada en remoto)",
    regex: /\bcurrent_school_id\s*\(/i,
  },
  {
    id: "users-school-id",
    label: "`users.school_id` (eliminada en remoto)",
    regex: /\busers\.school_id\b/i,
  },
];

export function normalizeSql(sql) {
  return String(sql)
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .trim();
}

export function hashSql(sql) {
  return createHash("sha256").update(normalizeSql(sql), "utf8").digest("hex");
}

/**
 * Elimina comentarios SQL (`-- ...` y `/* ... * /`) conservando literales
 * entre comillas simples para evitar falsos positivos en comentarios.
 */
export function stripSqlComments(sql) {
  let out = "";
  let i = 0;
  const len = sql.length;
  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (ch === "-" && next === "-") {
      while (i < len && sql[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(sql[i] === "*" && sql[i + 1] === "/")) i++;
      i += 2;
      out += " ";
      continue;
    }
    if (ch === "'") {
      out += ch;
      i++;
      while (i < len) {
        out += sql[i];
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            out += sql[i + 1];
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

export async function loadLocalMigrations(migrationsDirUrl) {
  const entries = await readdir(migrationsDirUrl, { withFileTypes: true });
  const sqlFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
    .map((entry) => entry.name)
    .sort();

  const migrations = [];
  const seenVersions = new Set();

  for (const file of sqlFiles) {
    const match = MIGRATION_FILE_RE.exec(file);
    if (!match) {
      throw new Error(
        `Nombre de migración inválido (esperado <14 dígitos>_<slug>.sql): ${file}`,
      );
    }
    const [, version, slug] = match;
    if (seenVersions.has(version)) {
      throw new Error(`Versión de migración duplicada: ${version} (${file})`);
    }
    seenVersions.add(version);

    const sql = await readFile(new URL(file, migrationsDirUrl), "utf8");
    const normalized = normalizeSql(sql);
    if (!normalized) {
      throw new Error(`Archivo de migración vacío: ${file}`);
    }

    migrations.push({
      file,
      version,
      slug,
      sql,
      hash: hashSql(sql),
    });
  }

  return migrations;
}

export async function loadManifest(manifestUrl) {
  const raw = await readFile(manifestUrl, "utf8");
  return JSON.parse(raw);
}

export function validateLocalIntegrity(localMigrations, manifest) {
  const errors = [];
  const byFile = new Map(localMigrations.map((m) => [m.file, m]));

  for (const entry of manifest.supersededLocal ?? []) {
    if (!byFile.has(entry.file)) {
      errors.push(
        `Manifest supersededLocal referencia un archivo inexistente: ${entry.file}`,
      );
    }
    for (const replacement of entry.supersededBy ?? []) {
      if (!byFile.has(replacement)) {
        errors.push(
          `Manifest supersededBy para ${entry.file} referencia un archivo inexistente: ${replacement}`,
        );
      }
    }
  }

  for (const entry of manifest.divergentLocal ?? []) {
    if (!byFile.has(entry.file)) {
      errors.push(
        `Manifest divergentLocal referencia un archivo inexistente: ${entry.file}`,
      );
    }
  }

  const guardAfter = String(manifest.staticGuardAfterVersion ?? "");
  for (const migration of localMigrations) {
    if (guardAfter && migration.version <= guardAfter) continue;
    const stripped = stripSqlComments(migration.sql);
    for (const pattern of FORBIDDEN_PATTERNS) {
      if (pattern.regex.test(stripped)) {
        errors.push(
          `Regresión en ${migration.file}: contiene ${pattern.label}`,
        );
      }
    }
  }

  return {
    ok: errors.length === 0,
    totalLocal: localMigrations.length,
    errors,
  };
}

function remoteStatementsHash(row) {
  if (typeof row.hash === "string" && row.hash.length > 0) {
    return row.hash;
  }
  if (Array.isArray(row.statements) && row.statements.length > 0) {
    return hashSql(row.statements.join("\n"));
  }
  if (typeof row.statements === "string" && row.statements.trim().length > 0) {
    return hashSql(row.statements);
  }
  return null;
}

function isRemoteAllowlisted(row, allowlist) {
  return allowlist.some((entry) => {
    if (entry.version && row.version && entry.version === String(row.version)) {
      return true;
    }
    if (entry.name && row.name && entry.name === String(row.name)) {
      return true;
    }
    return false;
  });
}

export function compareWithRemote(
  localMigrations,
  remoteRows,
  manifest,
  options = {},
) {
  const strict = Boolean(options.strict);
  const supersededFiles = new Set(
    (manifest.supersededLocal ?? []).map((e) => e.file),
  );
  const divergentFiles = new Set(
    (manifest.divergentLocal ?? []).map((e) => e.file),
  );
  const allowlist = manifest.remoteExternalAllowlist ?? [];

  const normalizedRemote = remoteRows.map((row) => ({
    version: row.version != null ? String(row.version) : "",
    name: row.name != null ? String(row.name) : "",
    hash: remoteStatementsHash(row),
  }));

  const remoteByHash = new Map();
  const remoteByVersion = new Map();
  const remoteByName = new Map();
  for (const row of normalizedRemote) {
    if (row.hash) remoteByHash.set(row.hash, row);
    if (row.version) remoteByVersion.set(row.version, row);
    if (row.name) remoteByName.set(row.name, row);
  }

  const matchedRemote = new Set();
  const applied = [];
  const superseded = [];
  const unappliedLocal = [];
  const unexpectedDivergence = [];

  for (const local of localMigrations) {
    const byHash = remoteByHash.get(local.hash);
    if (byHash) {
      matchedRemote.add(byHash);
      applied.push({ file: local.file, matchedBy: "hash" });
      continue;
    }

    const byKey =
      remoteByVersion.get(local.version) ?? remoteByName.get(local.slug);
    if (byKey) {
      matchedRemote.add(byKey);
      const isDivergentAllowed = !strict && divergentFiles.has(local.file);
      if (byKey.hash && byKey.hash !== local.hash && !isDivergentAllowed) {
        unexpectedDivergence.push({
          file: local.file,
          localHash: local.hash,
          remoteHash: byKey.hash,
          remoteVersion: byKey.version,
          remoteName: byKey.name,
        });
      } else {
        applied.push({
          file: local.file,
          matchedBy: byKey.hash ? "divergent-allowlisted" : "version-or-name",
        });
      }
      continue;
    }

    if (!strict && supersededFiles.has(local.file)) {
      superseded.push({ file: local.file });
      continue;
    }

    unappliedLocal.push({ file: local.file, version: local.version });
  }

  const allowlistedRemote = [];
  const unknownRemote = [];

  for (const row of normalizedRemote) {
    if (matchedRemote.has(row)) continue;
    if (!strict && isRemoteAllowlisted(row, allowlist)) {
      allowlistedRemote.push({ version: row.version, name: row.name });
    } else {
      unknownRemote.push({ version: row.version, name: row.name });
    }
  }

  const ok =
    unappliedLocal.length === 0 &&
    unexpectedDivergence.length === 0 &&
    unknownRemote.length === 0;

  return {
    ok,
    mode: strict ? "strict" : "multi-repo",
    applied,
    superseded,
    unappliedLocal,
    unexpectedDivergence,
    allowlistedRemote,
    unknownRemote,
  };
}

async function fetchRemoteSchemaMigrations(projectRef, accessToken) {
  const response = await globalThis.fetch(
    `https://api.supabase.com/v1/projects/${encodeURIComponent(projectRef)}/database/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query:
          "SELECT version, name, statements FROM supabase_migrations.schema_migrations ORDER BY version;",
      }),
    },
  );

  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      `Supabase Management API error (${response.status}): ${body}`,
    );
  }

  const payload = await response.json();
  if (!Array.isArray(payload)) {
    throw new Error(
      "Respuesta inesperada de Supabase Management API (se esperaba un array de filas).",
    );
  }
  return payload;
}

function parseCliArgs(args) {
  const opts = {
    localOnly: false,
    strict: false,
    json: false,
    remoteJsonPath: null,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--local-only") opts.localOnly = true;
    else if (arg === "--strict") opts.strict = true;
    else if (arg === "--json") opts.json = true;
    else if (arg === "--remote-json") {
      opts.remoteJsonPath = args[++i] ?? null;
      if (!opts.remoteJsonPath) {
        throw new Error("--remote-json requiere una ruta de archivo.");
      }
    } else {
      throw new Error(`Opción desconocida: ${arg}`);
    }
  }
  return opts;
}

function printHumanReport(localCheck, remoteCheck) {
  stdout.write(
    `[migration-drift] Local integrity: ${localCheck.totalLocal} migrations checked -> ${localCheck.ok ? "OK" : "FAIL"}\n`,
  );
  for (const err of localCheck.errors) {
    stderr.write(`  ERROR: ${err}\n`);
  }

  if (!remoteCheck) return;

  stdout.write(
    `[migration-drift] Remote comparison (${remoteCheck.mode}): applied=${remoteCheck.applied.length}, superseded=${remoteCheck.superseded.length}, allowlisted_external=${remoteCheck.allowlistedRemote.length} -> ${remoteCheck.ok ? "OK" : "FAIL"}\n`,
  );
  for (const item of remoteCheck.unappliedLocal) {
    stderr.write(`  UNAPPLIED LOCAL: ${item.file}\n`);
  }
  for (const item of remoteCheck.unexpectedDivergence) {
    stderr.write(
      `  UNEXPECTED DIVERGENCE: ${item.file} (local=${item.localHash.slice(0, 12)}, remote=${item.remoteHash.slice(0, 12)})\n`,
    );
  }
  for (const item of remoteCheck.unknownRemote) {
    stderr.write(
      `  UNKNOWN REMOTE: version=${item.version || "-"} name=${item.name || "-"}\n`,
    );
  }
}

async function main() {
  const opts = parseCliArgs(argv.slice(2));
  const rootUrl = new URL("../", import.meta.url);
  const migrationsDirUrl = new URL("supabase/migrations/", rootUrl);
  const manifestUrl = new URL("supabase/migrations-manifest.json", rootUrl);

  const [localMigrations, manifest] = await Promise.all([
    loadLocalMigrations(migrationsDirUrl),
    loadManifest(manifestUrl),
  ]);

  const localCheck = validateLocalIntegrity(localMigrations, manifest);

  if (opts.localOnly) {
    if (opts.json) {
      stdout.write(`${JSON.stringify({ local: localCheck }, null, 2)}\n`);
    } else {
      printHumanReport(localCheck, null);
    }
    if (!localCheck.ok) exit(1);
    return;
  }

  let remoteRows;
  if (opts.remoteJsonPath) {
    const rawSnapshot = await readFile(opts.remoteJsonPath, "utf8");
    remoteRows = JSON.parse(rawSnapshot);
  } else {
    const token = env.SUPABASE_ACCESS_TOKEN;
    const projectRef = env.SUPABASE_PROJECT_REF || manifest.projectRef;
    if (!token) {
      stderr.write(
        "Falta SUPABASE_ACCESS_TOKEN para consultar supabase_migrations.schema_migrations en remoto.\n" +
          "Usa `--local-only` para validar integridad local o `--remote-json <snapshot.json>` para comparar sin red.\n",
      );
      exit(2);
    }
    remoteRows = await fetchRemoteSchemaMigrations(projectRef, token);
  }

  const remoteCheck = compareWithRemote(localMigrations, remoteRows, manifest, {
    strict: opts.strict,
  });

  if (opts.json) {
    stdout.write(
      `${JSON.stringify({ local: localCheck, remote: remoteCheck }, null, 2)}\n`,
    );
  } else {
    printHumanReport(localCheck, remoteCheck);
  }

  if (!localCheck.ok || !remoteCheck.ok) {
    exit(1);
  }
}

const isEntrypoint = argv[1] && pathToFileURL(argv[1]).href === import.meta.url;

if (isEntrypoint) {
  main().catch((error) => {
    stderr.write(`[migration-drift] ${error?.message ?? String(error)}\n`);
    exit(1);
  });
}
