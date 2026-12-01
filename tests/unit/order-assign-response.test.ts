import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/* 商业审计 Warning：assign/unassign 直接返回 Prisma Order，游客 accessToken
   会随响应泄漏。必须走统一 serializeOrder，保留管理员 adminNote 但剥令牌。 */
describe("admin order assignment response safety", () => {
  it("never returns guest access tokens from assign or unassign", () => {
    const src = readFileSync(
      path.join(root, "src/app/api/admin/orders/[id]/assign/route.ts"),
      "utf8",
    );
    expect(src).toContain('from "@/server/serializers"');
    expect(src).not.toContain("json({ order: updated })");
    expect(src.match(/serializeOrder\(updated, \{ includeInternal: true \}\)/g)).toHaveLength(2);
  });
});
