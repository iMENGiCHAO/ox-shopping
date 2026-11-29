import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { listProducts } from "@/server/services/product.service";

const SUITE = `catalog-effective-price-${Date.now()}`;
let categoryId = "";
let otherCategoryId = "";

async function makeProduct(input: {
  slug: string;
  price: number;
  categoryId: string;
  variantPrice?: number | null;
  inactivePrice?: number;
}) {
  return prisma.product.create({
    data: {
      name: `${SUITE} ${input.slug}`,
      nameEn: `${SUITE} ${input.slug}`,
      slug: `${SUITE}-${input.slug}`,
      sku: `${SUITE}-${input.slug}`,
      description: "Real PostgreSQL effective-price regression",
      price: input.price,
      stock: 10,
      status: "ACTIVE",
      categoryId: input.categoryId,
      ...(input.variantPrice !== undefined || input.inactivePrice !== undefined
        ? {
            variants: {
              create: [
                ...(input.variantPrice !== undefined
                  ? [
                      {
                        attributes: [{ name: "Size", value: "M" }],
                        signature: "Size:M",
                        stock: 5,
                        price: input.variantPrice,
                      },
                    ]
                  : []),
                ...(input.inactivePrice !== undefined
                  ? [
                      {
                        attributes: [{ name: "Size", value: "L" }],
                        signature: "Size:L",
                        stock: 5,
                        price: input.inactivePrice,
                        isActive: false,
                      },
                    ]
                  : []),
              ],
            },
          }
        : {}),
    },
  });
}

beforeAll(async () => {
  const main = await prisma.category.create({
    data: { name: SUITE, slug: `${SUITE}-main` },
  });
  const other = await prisma.category.create({
    data: { name: `${SUITE} other`, slug: `${SUITE}-other` },
  });
  categoryId = main.id;
  otherCategoryId = other.id;
  await makeProduct({ slug: "discounted", price: 100, categoryId, variantPrice: 45 });
  await makeProduct({ slug: "plain", price: 50, categoryId });
  await makeProduct({
    slug: "fallback",
    price: 50,
    categoryId,
    variantPrice: null,
    inactivePrice: 1,
  });
  await makeProduct({ slug: "raised", price: 40, categoryId, variantPrice: 80 });
  const member = await makeProduct({ slug: "member", price: 30, categoryId: otherCategoryId });
  await prisma.productCollection.create({ data: { productId: member.id, categoryId } });
});

afterAll(async () => {
  await prisma.product.deleteMany({ where: { slug: { startsWith: SUITE } } });
  await prisma.category.deleteMany({ where: { slug: { startsWith: SUITE } } });
});

describe("real PostgreSQL effective catalog prices", () => {
  it("filters, sorts, counts and paginates by active variant prices", async () => {
    const base = {
      search: SUITE,
      categorySlug: `${SUITE}-main`,
      minPrice: 45,
      maxPrice: 50,
      sort: "price_asc" as const,
      pageSize: 2,
    };
    const first = await listProducts({ ...base, page: 1 });
    expect(first.rows.map((row) => row.slug)).toEqual([`${SUITE}-discounted`, `${SUITE}-plain`]);
    expect(first.total).toBe(3);
    expect(first.rows.map((row) => Number(row.price))).toEqual([45, 50]);
    const second = await listProducts({ ...base, page: 2 });
    expect(second.rows.map((row) => row.slug)).toEqual([`${SUITE}-fallback`]);
    expect(second.total).toBe(3);
    expect(Number(second.rows[0]?.price)).toBe(50);
  });

  it("keeps additional collection membership in the raw SQL path", async () => {
    const result = await listProducts({
      search: SUITE,
      categorySlug: `${SUITE}-main`,
      sort: "price_asc",
      page: 1,
      pageSize: 2,
    });
    expect(result.rows.map((row) => row.slug)).toEqual([`${SUITE}-member`, `${SUITE}-discounted`]);
    expect(result.total).toBe(5);
  });
});
