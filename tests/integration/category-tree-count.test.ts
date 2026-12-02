import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { invalidateProductsCache } from "@/lib/cache";
import { listCategoryTree } from "@/server/services/product.service";

const SUITE = `category-tree-union-${Date.now()}`;
let primaryId = "";
let otherId = "";

beforeAll(async () => {
  const primary = await prisma.category.create({
    data: { name: "Primary", slug: `${SUITE}-primary` },
  });
  const other = await prisma.category.create({ data: { name: "Other", slug: `${SUITE}-other` } });
  primaryId = primary.id;
  otherId = other.id;
  for (const suffix of ["one", "two", "member"]) {
    const product = await prisma.product.create({
      data: {
        name: `${SUITE}-${suffix}`,
        slug: `${SUITE}-${suffix}`,
        sku: `${SUITE}-${suffix}`,
        description: "Category union count regression",
        price: 10,
        stock: 5,
        status: "ACTIVE",
        categoryId: suffix === "member" ? otherId : primaryId,
      },
    });
    if (suffix === "member") {
      await prisma.productCollection.create({
        data: { productId: product.id, categoryId: primaryId },
      });
    }
  }
  await invalidateProductsCache();
});

afterAll(async () => {
  await prisma.product.deleteMany({ where: { slug: { startsWith: SUITE } } });
  await prisma.category.deleteMany({ where: { slug: { startsWith: SUITE } } });
  await invalidateProductsCache();
});

describe("category tree product counts", () => {
  it("counts primary-category products and additional members as one union", async () => {
    const tree = await listCategoryTree();
    expect(tree.find((category) => category.id === primaryId)?.productCount).toBe(3);
    expect(tree.find((category) => category.id === otherId)?.productCount).toBe(1);
  });
});
