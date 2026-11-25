import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

/** Task 4 静态断言：后台保持 SaaS 视觉体系，Editorial 令牌不得越界；
 *  页面标题层级与共享 AdminPageHeader 一致；状态呈现保持文字+语义色。 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

function h1Lines(src: string): string[] {
  return src.split("\n").filter((l) => l.includes("<h1"));
}

describe("admin presentation (Task 4)", () => {
  it("aligns standalone admin page titles with the shared page-header hierarchy", () => {
    const err = read("src/app/admin/error.tsx");
    const login = read("src/app/admin/login/page.tsx");
    for (const [name, src] of [["error", err], ["login", login]] as const) {
      const h1 = h1Lines(src).join("\n");
      expect(h1, `${name} h1 should use the page-title scale`).toContain("text-xl");
      expect(h1, `${name} h1 should not use a smaller heading scale`).not.toMatch(/text-(base|lg|sm)\b/);
      expect(h1, `${name} h1 should keep the semibold tracking-tight pair`).toContain("font-semibold tracking-tight");
    }
  });

  it("keeps editorial styles fully scoped away from the admin theme", () => {
    const css = read("src/app/editorial.css").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).not.toContain("admin");
    const stripped = css.split("\n").filter((l) => !l.trim().startsWith("/*") && !l.trim().startsWith("*")).join("\n");
    const ruleOpens = stripped.match(/^[^@\s\/}][^{]*\{/gm) ?? [];
    expect(ruleOpens.length).toBeGreaterThan(0);
    for (const rule of ruleOpens) {
      expect(rule, `selector must stay under [data-editorial]: ${rule}`).toContain("[data-editorial]");
    }
  });

  it("keeps the admin SaaS tokens, focus utility and semantic status system intact", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain(".admin-theme {");
    expect(css).toContain(".admin-theme.dark {");
    expect(css).toContain(".admin-theme body {");
    expect(css).toContain("--ring: 240 3% 25%");
    expect(css).toContain(".focus-ring {");
    const badge = read("src/components/ui/status-badge.tsx");
    expect(badge).toContain("DEFAULT_STATUS_LABELS");
    expect(badge).toContain("DEFAULT_STATUS_VARIANTS");
    expect(badge).toContain("{label}");
  });
});
