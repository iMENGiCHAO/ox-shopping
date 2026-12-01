import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { count: vi.fn(async () => 1) },
    order: { count: vi.fn(async () => 2) },
    product: { count: vi.fn(async () => 3) },
  },
}));

describe("metrics token gate", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns 404 when token is not configured", async () => {
    vi.stubEnv("METRICS_TOKEN", "");
    const { GET } = await import("@/app/api/metrics/route");
    expect((await GET(new Request("http://localhost/api/metrics"))).status).toBe(404);
  });

  it("returns 401 for wrong bearer token and 200 for the right one", async () => {
    vi.stubEnv("METRICS_TOKEN", "metrics-test");
    const { GET } = await import("@/app/api/metrics/route");
    expect(
      (
        await GET(
          new Request("http://localhost/api/metrics", {
            headers: { authorization: "Bearer wrong" },
          }),
        )
      ).status,
    ).toBe(401);
    const ok = await GET(
      new Request("http://localhost/api/metrics", {
        headers: { authorization: "Bearer metrics-test" },
      }),
    );
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain("ecommerce_entities_total");
  });
});
