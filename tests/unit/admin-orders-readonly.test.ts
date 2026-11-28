import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { count, findMany, updateMany } = vi.hoisted(() => ({
  count: vi.fn(),
  findMany: vi.fn(),
  updateMany: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { order: { count, findMany, updateMany } },
}));
vi.mock("@/lib/auth/session", () => ({
  requireStaff: vi.fn(async () => ({ id: "staff-1", role: "ADMIN" })),
}));
vi.mock("@/server/serializers", () => ({
  serializeOrder: (row: { id: string; isUnread: boolean }) => ({
    id: row.id,
    isUnread: row.isUnread,
  }),
}));
vi.mock("@/lib/api", () => ({
  apiHandler: (handler: unknown) => handler,
  jsonPaginated: (data: unknown, pagination: unknown) =>
    Response.json({ data, pagination }),
  searchParam: (params: URLSearchParams, key: string) => params.get(key),
}));

import { GET } from "@/app/api/admin/orders/route";

describe("GET /api/admin/orders read-only contract", () => {
  beforeEach(() => {
    count.mockReset().mockResolvedValue(1);
    findMany.mockReset().mockResolvedValue([{ id: "order-1", isUnread: true }]);
    updateMany.mockReset().mockResolvedValue({ count: 1 });
  });

  it("returns orders without changing isUnread or issuing any ORM mutation", async () => {
    const response = await GET(new NextRequest("http://test.local/api/admin/orders"), {
      params: {},
    });
    const body = (await response.json()) as {
      data: Array<{ id: string; isUnread: boolean }>;
    };

    expect(response.status).toBe(200);
    expect(body.data).toEqual([{ id: "order-1", isUnread: true }]);
    expect(updateMany).not.toHaveBeenCalled();
  });
});
