import { describe, expect, it } from "vitest";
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
        `#!${process.execPath}
const fs = require("node:fs");
const args = process.argv.slice(2);
const line = args.join(" ");
fs.appendFileSync(process.env.FAKE_CALLS, line + "\\n");
if (args[0] === "inspect") {
  if (line.includes(".Name")) {
    console.log("/ecommerce-app");
    process.exit(0);
  }
  const count = Number(fs.readFileSync(process.env.FAKE_ATTEMPTS, "utf8")) + 1;
  fs.writeFileSync(process.env.FAKE_ATTEMPTS, String(count));
  console.log(count < 2 ? "starting" : "healthy");
  process.exit(0);
}
if (line.includes(" ps -q")) console.log("app-container");
process.exit(0);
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
