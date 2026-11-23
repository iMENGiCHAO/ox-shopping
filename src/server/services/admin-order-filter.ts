import { Prisma } from "@prisma/client";
import type { OrderStatus } from "@prisma/client";
import { badRequest } from "@/lib/errors";

export const ADMIN_ORDER_STATUSES: OrderStatus[] = [
  "PENDING_PAYMENT",
  "PAID",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
  "REFUNDED",
];

export interface AdminOrderFilterInput {
  status?: string | null;
  q?: string | null;
  from?: string | null;
  to?: string | null;
  presale?: string | null;
}

/** Single source for admin list and CSV export filters. */
export function buildAdminOrderWhere(input: AdminOrderFilterInput): Prisma.OrderWhereInput {
  const where: Prisma.OrderWhereInput = {};
  if (input.status && (ADMIN_ORDER_STATUSES as string[]).includes(input.status)) {
    where.status = input.status as OrderStatus;
  }
  if (input.presale === "true") {
    where.items = { some: { product: { isPresale: true } } };
  }
  if (input.q) {
    where.OR = [
      { orderNumber: { contains: input.q, mode: "insensitive" } },
      { addressSnapshot: { path: ["recipientName"], string_contains: input.q } },
    ];
  }
  if (input.from || input.to) {
    const fromDate = input.from ? new Date(input.from) : undefined;
    const toDate = input.to ? new Date(input.to) : undefined;
    if (
      (fromDate && Number.isNaN(fromDate.getTime())) ||
      (toDate && Number.isNaN(toDate.getTime()))
    ) {
      throw badRequest("Invalid date format");
    }
    const createdAt: Prisma.DateTimeFilter = {};
    if (fromDate) createdAt.gte = fromDate;
    if (toDate) createdAt.lte = toDate;
    where.createdAt = createdAt;
  }
  return where;
}
