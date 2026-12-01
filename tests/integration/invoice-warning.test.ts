import { execFileSync } from "node:child_process";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/lib/constants";
import { callApi, login, type CookieJar } from "../helpers/api";

const SUITE = `invoice-warning-${Date.now()}`;
const createdOrderNumbers: string[] = [];
let userId = "";
let productId = "";
let userJar: CookieJar;

const internationalAddress = {
  recipientName: "Alexandra International",
  phone: "+1 604 555 0188",
  province: "British Columbia",
  city: "Vancouver",
  district: "Downtown Peninsula",
  detail:
    "Apartment 1208, 1455 Howe Street, The International Residences With A Deliberately Long Building Name",
  country: "Canada",
  postalCode: "V6B 1A1",
};

function cookiesOf(jar: CookieJar): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE]) {
    const value = jar.get(name);
    if (value) out[name] = value;
  }
  return out;
}

async function createOrder(options: {
  status: OrderStatus;
  cashOnDelivery?: boolean;
  paidAt?: Date | null;
}): Promise<string> {
  const orderNumber = `${SUITE}-${createdOrderNumbers.length + 1}`;
  createdOrderNumbers.push(orderNumber);
  const cashOnDelivery = options.cashOnDelivery ?? false;
  await prisma.order.create({
    data: {
      orderNumber,
      userId,
      contactEmail: "user@example.com",
      status: options.status,
      subtotal: 100,
      shippingFee: 0,
      tax: 0,
      discount: 0,
      total: 100,
      currency: "USD",
      exchangeRate: 1,
      addressSnapshot: internationalAddress,
      paymentProvider: cashOnDelivery ? "cod" : "mock",
      paidAt: options.paidAt ?? null,
      deliveredAt: options.status === "DELIVERED" ? new Date() : null,
      isCashOnDelivery: cashOnDelivery,
      codFee: cashOnDelivery ? 7 : null,
      items: {
        create: {
          productId,
          productName: "Invoice warning regression product",
          sku: "INVOICE-WARNING",
          price: 100,
          quantity: 1,
          subtotal: 100,
        },
      },
    },
  });
  return orderNumber;
}

async function downloadInvoice(orderNumber: string): Promise<Response> {
  const { GET } = await import("@/app/api/orders/[orderNumber]/invoice/route");
  return callApi(GET, {
    cookies: cookiesOf(userJar),
    params: { orderNumber },
  });
}

function pdfToText(pdf: Buffer, layout = true): string {
  return execFileSync("pdftotext", layout ? ["-layout", "-", "-"] : ["-bbox", "-", "-"], {
    input: pdf,
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
  });
}

beforeAll(async () => {
  const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
  expect(decodeURIComponent(databaseUrl.pathname.slice(1))).toBe("ecommerce_test");
  userId = (await prisma.user.findUniqueOrThrow({ where: { email: "user@example.com" } })).id;
  productId = (await prisma.product.findFirstOrThrow({ where: { status: "ACTIVE" } })).id;
  userJar = (await login("user@example.com", "User@123456")).jar;
});

afterEach(async () => {
  if (createdOrderNumbers.length > 0) {
    await prisma.order.deleteMany({
      where: { orderNumber: { in: createdOrderNumbers.splice(0) } },
    });
  }
});

describe("invoice payment and address warnings", () => {
  it("rejects a COD invoice while cash has not been collected", async () => {
    const orderNumber = await createOrder({ status: "PROCESSING", cashOnDelivery: true });
    const response = await downloadInvoice(orderNumber);
    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).not.toContain("application/pdf");
    const body = (await response.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe("BAD_REQUEST");
  });

  it("includes the COD fee in the downloadable paid invoice total", async () => {
    const orderNumber = await createOrder({
      status: "DELIVERED",
      cashOnDelivery: true,
      paidAt: new Date(),
    });
    const response = await downloadInvoice(orderNumber);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/pdf");
    const text = pdfToText(Buffer.from(await response.arrayBuffer()));
    expect(text).toContain("$107.00");
    expect(text).toContain("Cash on delivery fee");
    expect(text).toContain("$7.00");
  });

  it.each(["PAID", "PROCESSING", "SHIPPED", "DELIVERED", "REFUNDED"] as const)(
    "keeps ordinary online %s orders downloadable",
    async (status) => {
      const orderNumber = await createOrder({ status, paidAt: new Date() });
      const response = await downloadInvoice(orderNumber);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("application/pdf");
      const text = pdfToText(Buffer.from(await response.arrayBuffer()));
      expect(text).toContain("$100.00");
    },
  );

  it("renders country and postal code without text outside the A4 content box", async () => {
    const orderNumber = await createOrder({ status: "PAID", paidAt: new Date() });
    const response = await downloadInvoice(orderNumber);
    expect(response.status).toBe(200);
    const pdf = Buffer.from(await response.arrayBuffer());
    const text = pdfToText(pdf);
    expect(text).toContain("Canada");
    expect(text).toContain("V6B 1A1");

    const bbox = pdfToText(pdf, false);
    const words = [
      ...bbox.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">/g),
    ];
    expect(words.length).toBeGreaterThan(0);
    for (const match of words) {
      const [xMin, yMin, xMax, yMax] = match.slice(1).map(Number);
      expect(xMin).toBeGreaterThanOrEqual(47.9);
      expect(xMax).toBeLessThanOrEqual(547.4);
      expect(yMin).toBeGreaterThanOrEqual(0);
      expect(yMax).toBeLessThanOrEqual(842);
    }
  });
});
