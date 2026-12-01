import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const roots: string[] = [];
const projectRoot = path.resolve(__dirname, "../..");

// These cases launch real shell/Python subprocesses. On shared or heavily loaded
// machines two complete drills can exceed Vitest's 60s default without any defect.
vi.setConfig({ testTimeout: 180_000 });

function makeHarness() {
  const root = mkdtempSync(path.join(tmpdir(), "backup-restore-drill-"));
  roots.push(root);
  const bin = path.join(root, "bin");
  mkdirSync(bin);
  const log = path.join(root, "commands.log");
  writeFileSync(log, "");

  const executable = (name: string, source: string) => {
    const target = path.join(bin, name);
    writeFileSync(target, source);
    chmodSync(target, 0o755);
  };

  executable(
    "pg_dump",
    `#!/usr/bin/env bash
printf 'pg_dump %s\n' "$*" >> "$FAKE_LOG"
if [[ "\${1:-}" == "--version" ]]; then
  printf 'pg_dump (PostgreSQL) %s\n' "\${FAKE_DUMP_VERSION:-16.1}"
  if [[ "\${FAKE_MULTI_VERSION:-0}" == "1" ]]; then
    printf 'pg_dump (PostgreSQL) %s\n' "\${FAKE_DUMP_VERSION:-16.1}"
  fi
  exit 0
fi
if [[ "\${FAKE_DUMP_FAIL:-0}" == "1" ]]; then exit 1; fi
out=""
for arg in "$@"; do
  case "$arg" in --file=*) out="\${arg#--file=}" ;; esac
done
printf 'fake dump' > "$out"
`,
  );
  executable(
    "pg_restore",
    `#!/usr/bin/env bash
printf 'pg_restore %s\n' "$*" >> "$FAKE_LOG"
if [[ "\${1:-}" == "--version" ]]; then
  printf 'pg_restore (PostgreSQL) %s\n' "\${FAKE_RESTORE_VERSION:-16.1}"
  exit 0
fi
exit "\${FAKE_RESTORE_FAIL:-0}"
`,
  );
  executable(
    "psql",
    `#!/usr/bin/env bash
printf 'psql %s\n' "$*" >> "$FAKE_LOG"
if [[ "\${FAKE_CREATE_FAIL:-0}" == "1" && "$*" == *"CREATE DATABASE"* ]]; then exit 1; fi
case "$*" in
  *"SHOW server_version"*) printf '16.0\n' ;;
  *"information_schema.tables"*) printf '3\n' ;;
  *"SELECT count(*) FROM"*) printf '0\n' ;;
  *"SELECT 1 FROM users"*) printf '1\n' ;;
esac
`,
  );

  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    FAKE_LOG: log,
    DATABASE_URL: "postgresql://user:fake@127.0.0.1:5432/ecommerce?schema=public",
    BACKUP_OUT: path.join(root, "drill.dump"),
  };
  return {
    log: () => readFileSync(log, "utf8"),
    run: (extra: Record<string, string> = {}) =>
      spawnSync("bash", ["scripts/backup-restore-drill.sh"], {
        cwd: projectRoot,
        env: { ...env, ...extra },
        encoding: "utf8",
      }),
  };
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("backup restore drill database safety", () => {
  it("does not use a SIGPIPE-prone version parser pipeline", () => {
    const script = readFileSync(path.join(projectRoot, "scripts/backup-restore-drill.sh"), "utf8");
    expect(script).not.toContain("| head -1");
  });

  it("does not abort on multi-line client version output under pipefail", () => {
    const h = makeHarness();
    const result = h.run({ FAKE_MULTI_VERSION: "1" });
    expect(result.status).toBe(0);
  });

  it("strips Prisma-only URL parameters while preserving native libpq options", () => {
    const h = makeHarness();
    const result = h.run({
      DATABASE_URL:
        "postgresql://user:fake@127.0.0.1:5432/ecommerce?schema=public&statement_cache_size=0&pgbouncer=true&connection_limit=1&pool_timeout=0&connect_timeout=15",
    });
    expect(result.status).toBe(0);
    for (const key of [
      "schema=public",
      "statement_cache_size",
      "pgbouncer",
      "connection_limit",
      "pool_timeout",
    ]) {
      expect(h.log()).not.toContain(key);
    }
    expect(h.log()).toContain("connect_timeout=15");
  });

  it("rejects a newer dump client major instead of producing an incompatible restore", () => {
    const h = makeHarness();
    const result = h.run({ FAKE_DUMP_VERSION: "18.1" });
    expect(result.status).not.toBe(0);
    expect(h.log()).not.toContain("CREATE DATABASE");
  });

  it("honors explicit version-matched PostgreSQL client executables", () => {
    const h = makeHarness();
    const result = h.run({
      PG_DUMP: "/definitely/missing/pg_dump",
      PG_RESTORE: "/definitely/missing/pg_restore",
      PSQL: "/definitely/missing/psql",
    });
    expect(result.status).not.toBe(0);
    expect(h.log()).not.toContain("pg_dump --format=custom");
  });

  it("pins CI PDF and PostgreSQL client dependencies", () => {
    const workflow = readFileSync(path.join(projectRoot, ".github/workflows/ci.yml"), "utf8");
    expect(workflow).toContain("poppler-utils");
    expect(workflow).toContain("postgres:16-alpine");
    expect(workflow).toContain("docker run --rm --network host");
    expect(workflow).toContain("runs-on: ubuntu-24.04");
    expect(workflow).not.toContain("runs-on: ubuntu-latest");
    expect(workflow).toContain('DROP INDEX "categories_active_home_slot_key"');
    expect(workflow).toContain('DROP CONSTRAINT "categories_home_sort_order_check"');
  });

  it("generates a different random temporary database for each run", () => {
    const h = makeHarness();
    expect(h.run().status).toBe(0);
    expect(h.run().status).toBe(0);
    const names = [...h.log().matchAll(/CREATE DATABASE "([^"]+)"/g)].map((m) => m[1]);
    expect(names).toHaveLength(2);
    expect(names[0]).toMatch(/^ecommerce_restore_drill_[a-f0-9]{32}$/);
    expect(names[1]).toMatch(/^ecommerce_restore_drill_[a-f0-9]{32}$/);
    expect(names[0]).not.toBe(names[1]);
  });

  it("never drops a database before this run has created it", () => {
    const h = makeHarness();
    expect(h.run().status).toBe(0);
    const log = h.log();
    const createAt = log.indexOf('CREATE DATABASE "');
    const dropAt = log.indexOf("DROP DATABASE");
    expect(createAt).toBeGreaterThanOrEqual(0);
    expect(dropAt).toBeGreaterThan(createAt);
  });

  it("rejects a temporary database named exactly like the source before any mutation", () => {
    const h = makeHarness();
    const result = h.run({ DRILL_DB: "ecommerce" });
    expect(result.status).not.toBe(0);
    expect(h.log()).not.toContain("CREATE DATABASE");
    expect(h.log()).not.toContain("DROP DATABASE");
  });

  it("does not drop a pre-existing same-named database when CREATE fails", () => {
    const h = makeHarness();
    const result = h.run({
      DRILL_DB: "ecommerce_restore_drill_existing",
      FAKE_CREATE_FAIL: "1",
    });
    expect(result.status).not.toBe(0);
    expect(h.log()).not.toContain("DROP DATABASE");
  });

  it("does not create or drop a database when the source dump fails", () => {
    const h = makeHarness();
    const result = h.run({ FAKE_DUMP_FAIL: "1" });
    expect(result.status).not.toBe(0);
    expect(h.log()).not.toContain("CREATE DATABASE");
    expect(h.log()).not.toContain("DROP DATABASE");
  });
});
