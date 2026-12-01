import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { readFileSync } from "node:fs";
import { callApi } from "../helpers/api";
import { signRefCookie } from "@/lib/distribution/referral";

const { bindOnRegister, attributeOrder } = vi.hoisted(() => ({
  bindOnRegister: vi.fn(),
  attributeOrder: vi.fn(),
}));
vi.mock("@/server/services/distribution/bind.service", () => ({ bindOnRegister, attributeOrder }));

function reqWithConsent(value?: "all" | "necessary") {
  const ref = signRefCookie("referral-code");
  return {
    ref,
    req: new NextRequest("http://localhost:3000/?ref=referral-code", {
      headers: { cookie: `store_consent=${value ?? ""}; dist_ref=${ref}` },
    }),
  };
}

describe("cookie consent and referral attribution", () => {
  it("writes a server-side consent cookie and expires dist_ref for necessary", async () => {
    const { POST } = await import("@/app/api/consent/route");
    const response = await callApi(POST, { method: "POST", body: { value: "necessary" } });
    expect(response.status).toBe(200);
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("store_consent=necessary");
    expect(setCookie).toContain("dist_ref=;");
    expect(setCookie).toContain("Max-Age=0");
  });

  it("does not write referral cookies without consent or with necessary", async () => {
    const { proxy } = await import("@/proxy");
    for (const consent of [undefined, "necessary"] as const) {
      const { proxy: current } = await import("@/proxy");
      const { req } = reqWithConsent(consent);
      const response = await current(req);
      expect(response.headers.get("set-cookie") ?? "").not.toContain("dist_ref=");
    }
  });

  it("writes referral cookies only after accept all", async () => {
    const { proxy } = await import("@/proxy");
    const { req } = reqWithConsent("all");
    const response = await proxy(req);
    expect(response.headers.get("set-cookie") ?? "").toContain("dist_ref=");
  });

  it("does not consume historical referral cookies without accept all", async () => {
    const { distributionBridge } = await import("@/server/services/distribution/bridge");
    const necessary = reqWithConsent("necessary");
    await distributionBridge.onUserRegistered({
      userId: "user-1",
      refCookie: necessary.ref,
      req: necessary.req,
    });
    await distributionBridge.onOrderCreated({
      orderId: "order-1",
      userId: "user-1",
      refCookie: necessary.ref,
      req: necessary.req,
    });
    expect(bindOnRegister).not.toHaveBeenCalled();
    // 自然流量归属仍需保留，但不能读取历史 dist_ref 的 code。
    expect(attributeOrder).toHaveBeenCalledWith(expect.objectContaining({ code: null }));

    const all = reqWithConsent("all");
    await distributionBridge.onUserRegistered({
      userId: "user-1",
      refCookie: all.ref,
      req: all.req,
    });
    await distributionBridge.onOrderCreated({
      orderId: "order-1",
      userId: "user-1",
      refCookie: all.ref,
      req: all.req,
    });
    expect(bindOnRegister).toHaveBeenCalledOnce();
    // necessary 的自然归属一次 + accept-all 的带码归属一次。
    expect(attributeOrder).toHaveBeenCalledTimes(2);
  });

  it("reset button also revokes server-side tracking consent", () => {
    const source = readFileSync("src/components/shop/reset-consent-button.tsx", "utf8");
    expect(source).toMatch(/apiFetch\(["']\/api\/consent["']/);
    expect(source).toMatch(/value:\s*["']necessary["']/);
  });

  it("keeps production distribution off by default while local demo remains enabled", () => {
    expect(readFileSync("docker-compose.yml", "utf8")).toContain(
      "DISTRIBUTION_ENABLED: ${DISTRIBUTION_ENABLED:-false}",
    );
    expect(readFileSync("docker-compose.local.yml", "utf8")).toContain(
      'DISTRIBUTION_ENABLED: "true"',
    );
  });
});
