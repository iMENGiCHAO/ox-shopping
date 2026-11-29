import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RefundStatus } from "@prisma/client";

const { findOrder, findRefunds } = vi.hoisted(() => ({
  findOrder: vi.fn(),
  findRefunds: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  notFound: () => {
    throw new Error("notFound");
  },
  redirect: () => {
    throw new Error("redirect");
  },
}));
vi.mock("@/lib/auth/session", () => ({
  getSessionUser: vi.fn(async () => ({ id: "user-1" })),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    order: { findUnique: findOrder },
    refund: { findMany: findRefunds },
  },
}));
vi.mock("@/server/services/order.service", () => ({
  isOrderTokenValid: vi.fn(() => false),
  refundableCeiling: (order: {
    total: number;
    codFee: number | null;
    isCashOnDelivery: boolean;
  }) => {
    const base = Number(order.total);
    if (!order.isCashOnDelivery || order.codFee == null) return base;
    return Math.round((base + Number(order.codFee)) * 100) / 100;
  },
}));
vi.mock("@/lib/shop-i18n-server", () => ({
  getT: vi.fn(async () => (key: string) => key),
}));
vi.mock("@/components/shop/currency-server", () => ({
  formatOrderAmount: (amount: number) => `$${amount.toFixed(2)}`,
}));
vi.mock("@/components/shop/order-status-timeline", () => ({
  OrderStatusTimeline: () => null,
}));
vi.mock("@/components/ui/image-with-fallback", () => ({
  ImageWithFallback: () => null,
}));
vi.mock("@/components/shop/refund-dialog", async () => {
  const { createElement: h } = await import("react");
  return {
    RefundDialog: ({ maxAmount }: { maxAmount: number }) =>
      h("output", { "data-testid": "refund-max", "data-max": maxAmount }),
  };
});
vi.mock("@/components/admin/admin-drawer", async () => {
  const { createElement: h } = await import("react");
  return {
    AdminDrawer: ({ children }: { children: React.ReactNode }) => h("div", null, children),
    AdminDrawerHeader: () => null,
  };
});
vi.mock("@/components/admin/ship-dialog", () => ({ ShipDialog: () => null }));

import { OrderActions } from "@/components/shop/order-actions";
import { RefundEntry } from "@/components/shop/refund-entry";
import OrderDetailPage from "@/app/(shop)/orders/[orderNumber]/page";
import { OrderDetailDrawer } from "@/components/admin/order-detail-drawer";
import type { AdminOrder } from "@/components/admin/types";

const orderFixture = () => ({
  id: "order-1",
  orderNumber: "OX-1001",
  userId: "user-1",
  status: "SHIPPED" as const,
  subtotal: 110,
  shippingFee: 0,
  tax: 0,
  discount: 10,
  total: 100,
  currency: "USD",
  exchangeRate: 1,
  isCashOnDelivery: true,
  codFee: 20,
  paidAt: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  shippedAt: new Date("2026-01-02T00:00:00Z"),
  deliveredAt: null,
  cancelledAt: null,
  refundedAt: null,
  addressSnapshot: null,
  note: null,
  trackingCompany: null,
  trackingNumber: null,
  items: [
    {
      id: "item-1",
      productName: "OX Tee",
      productImage: null,
      sku: "OX-TEE",
      quantity: 1,
      subtotal: 110,
      attributes: [],
    },
  ],
});

async function renderOrderPage(
  overrides: Record<string, unknown> = {},
  refunds: { status: RefundStatus; amount: number }[] = [],
) {
  findOrder.mockResolvedValue({ ...orderFixture(), ...overrides });
  findRefunds.mockResolvedValue(refunds);
  const page = await OrderDetailPage({
    params: Promise.resolve({ orderNumber: "OX-1001" }),
    searchParams: Promise.resolve({}),
  });
  return renderToStaticMarkup(page);
}

describe("customer order action guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not offer customer receipt confirmation for a shipped COD order", () => {
    const html = renderToStaticMarkup(
      createElement(OrderActions, {
        orderNumber: "OX-1001",
        status: "SHIPPED",
        isCashOnDelivery: true,
      }),
    );
    expect(html).not.toContain("Confirm receipt");
  });

  it("keeps receipt confirmation available for a shipped online-payment order", () => {
    const html = renderToStaticMarkup(
      createElement(OrderActions, {
        orderNumber: "OX-1001",
        status: "SHIPPED",
        isCashOnDelivery: false,
      }),
    );
    expect(html).toContain("Confirm receipt");
  });

  it("does not offer an invoice before a COD order has been paid", async () => {
    const html = await renderOrderPage({ paidAt: null });
    expect(html).not.toContain("Download invoice");
  });

  it("offers an invoice after COD cash collection is recorded", async () => {
    const html = await renderOrderPage({ paidAt: new Date("2026-01-03T00:00:00Z") });
    expect(html).toContain("Download invoice");
  });

  it("uses total plus COD fee as the customer refund maximum", async () => {
    const html = await renderOrderPage({
      status: "DELIVERED",
      paidAt: new Date("2026-01-03T00:00:00Z"),
    });
    expect(html).toContain('data-testid="refund-max"');
    expect(html).toContain('data-max="120"');
  });
});

describe("refund occupancy and totals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ["PENDING", "Processing"],
    ["FAILED", "Operation failed"],
    ["REFUNDED", "Refunded"],
  ] as const)(
    "renders %s history while preserving the remaining refund amount",
    (status, label) => {
      const html = renderToStaticMarkup(
        createElement(RefundEntry, {
          orderNumber: "OX-1001",
          total: 120,
          occupiedAmount: 30,
          refundable: true,
          activeRefundStatus: status,
        }),
      );
      expect(html).toContain(label);
      expect(html).toContain("Request a refund");
      expect(html).toContain('data-max="90"');
    },
  );

  it("selects occupied refund history even when a newer rejected request exists", async () => {
    const html = await renderOrderPage({}, [
      { status: "REJECTED", amount: 80 },
      { status: "FAILED", amount: 30 },
    ]);
    expect(html).toContain("Operation failed");
    expect(html).toContain("Request a refund");
    expect(html).toContain('data-max="90"');
  });

  it("subtracts a partial REFUNDED amount from the remaining customer maximum", async () => {
    const html = await renderOrderPage({}, [{ status: "REFUNDED", amount: 30 }]);
    expect(html).toContain("Refunded");
    expect(html).toContain("Request a refund");
    expect(html).toContain('data-max="90"');
  });

  it("aggregates partial PENDING and FAILED amounts before offering a new request", async () => {
    const html = await renderOrderPage({}, [
      { status: "PENDING", amount: 20 },
      { status: "FAILED", amount: 10 },
    ]);
    expect(html).toContain("Processing");
    expect(html).toContain("Request a refund");
    expect(html).toContain('data-max="90"');
  });

  it("hides the new-request button when occupied refunds exhaust the ceiling", async () => {
    const html = await renderOrderPage({}, [{ status: "REFUNDED", amount: 120 }]);
    expect(html).toContain("Refunded");
    expect(html).not.toContain("Request a refund");
    expect(html).not.toContain('data-testid="refund-max"');
  });

  it("allows a new request after a rejected refund because it occupies no amount", () => {
    const html = renderToStaticMarkup(
      createElement(RefundEntry, {
        orderNumber: "OX-1001",
        total: 120,
        refundable: true,
        activeRefundStatus: null,
      }),
    );
    expect(html).toContain("Request a refund");
  });

  it("hides a duplicate request while any REQUESTED refund is still under review", () => {
    const html = renderToStaticMarkup(
      createElement(RefundEntry, {
        orderNumber: "OX-1001",
        total: 120,
        occupiedAmount: 30,
        refundable: true,
        activeRefundStatus: "REQUESTED",
      }),
    );
    expect(html).toContain("Refund under review");
    expect(html).not.toContain("Request a refund");
  });

  it("shows discount and COD fee as separate customer total rows", async () => {
    const html = await renderOrderPage();
    expect(html).toContain(">Discount</dt>");
    expect(html).toContain(">Pay on delivery</dt>");
    expect(html).toContain("−$10.00");
    expect(html).toContain(">$20.00</dd>");
    expect(html).toContain(">$120.00</dd>");
  });

  it("shows the same discount and COD fee breakdown in the admin drawer", () => {
    const order: AdminOrder = {
      ...orderFixture(),
      createdAt: "2026-01-01T00:00:00Z",
      paidAt: "2026-01-03T00:00:00Z",
      shippedAt: "2026-01-02T00:00:00Z",
      items: [],
    };
    const html = renderToStaticMarkup(
      createElement(OrderDetailDrawer, {
        open: true,
        onOpenChange: () => {},
        order,
      }),
    );
    expect(html).toContain(">折扣</span>");
    expect(html).toContain(">到付费</span>");
    expect(html).toContain("−$10.00");
    expect(html).toContain(">$20.00</span>");
  });
});
