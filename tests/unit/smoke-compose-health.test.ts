import { describe, expect, it, vi } from "vitest";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const projectRoot = path.resolve(__dirname, "../..");

// This fixture runs a real shell plus Python subprocesses. Loaded CI machines can
// exceed Vitest's 60s default without any health-check regression.
vi.setConfig({ testTimeout: 180_000 });

describe("Compose smoke health checks", () => {
  it("waits for a container that transitions from starting to healthy", () => {
    const root = mkdtempSync(path.join(tmpdir(), "ox-smoke-health-"));
    const bin = path.join(root, "bin");
    const attempts = path.join(root, "attempts");
    try {
      mkdirSync(bin);
      const fakeLog = path.join(root, "calls.log");
      writeFileSync(fakeLog, "");
      writeFileSync(attempts, "0");
      const fakeBin = path.join(bin, "docker");
      writeFileSync(
        fakeBin,
        `#!/usr/bin/env python3
import os
import sys

args = sys.argv[1:]
line = " ".join(args)
with open(os.environ["FAKE_CALLS"], "a", encoding="utf-8") as calls:
    calls.write(line + "\\n")
if args and args[0] == "inspect":
    if ".Name" in line:
        print("/ecommerce-app")
        sys.exit(0)
    with open(os.environ["FAKE_ATTEMPTS"], encoding="utf-8") as source:
        count = int(source.read().strip()) + 1
    with open(os.environ["FAKE_ATTEMPTS"], "w", encoding="utf-8") as target:
        target.write(str(count))
    print("starting" if count < 2 else "healthy")
    sys.exit(0)
if " ps -q" in line:
    print("app-container")
sys.exit(0)
`,
      );
      writeFileSync(
        path.join(bin, "curl"),
        `#!/usr/bin/env bash
printf '200'
`,
      );
      chmodSync(fakeBin, 0o755);
      chmodSync(path.join(bin, "curl"), 0o755);
      const result = spawnSync("bash", ["scripts/smoke-compose.sh"], {
        cwd: projectRoot,
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH ?? ""}`,
          FAKE_ATTEMPTS: attempts,
          FAKE_CALLS: fakeLog,
          REQUIRE_STRONG: "true",
        },
        encoding: "utf8",
        timeout: 60000,
      });
      const calls = existsSync(`${attempts}.log`) ? readFileSync(`${attempts}.log`, "utf8") : "";
      expect(result.status, result.stdout + result.stderr + calls).toBe(0);
      expect(Number(readFileSync(attempts, "utf8"))).toBeGreaterThanOrEqual(2);
      expect(readFileSync(fakeLog, "utf8")).toContain("inspect -f {{if .State.Health}}");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
