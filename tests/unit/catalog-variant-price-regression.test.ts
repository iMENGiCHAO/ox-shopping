import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  count: vi.fn(),
  queryRaw: vi.fn(),
  categoryFindFirst: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    product: { findMany: mocks.findMany, count: mocks.count },
    category: { findFirst: mocks.categoryFindFirst },
    $queryRaw: mocks.queryRaw,
  },
}));
vi.mock("@/lib/cache", () => ({
  cacheGet: vi.fn(async () => null),
  cacheSet: vi.fn(async () => undefined),
  productsCacheKey: (key: string) => key,
}));

import { listProducts } from "@/server/services/product.service";

type ListParams = Parameters<typeof listProducts>[0];
type RawQuery = { strings: readonly string[]; values: unknown[] };

function product(id: string, price: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: `Tee ${id}`,
    nameEn: `Tee ${id}`,
    slug: id,
    description: "Test product",
    descriptionEn: "Test product",
    sku: `SKU-${id}`,
    price: String(price),
    compareAtPrice: null,
    costPrice: null,
    stock: 10,
    soldCount: 0,
    isPresale: false,
    presaleNoteZh: null,
    presaleNoteEn: null,
    isNew: false,
    isHot: false,
    sizeChart: null,
    specStock: null,
    images: [],
    attributes: [],
    status: "ACTIVE",
    categoryId: "category-1",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    category: { id: "category-1", name: "Category", slug: "category" },
    variants: [] as { price: number | null; isActive: boolean }[],
    ...overrides,
  };
}

type ProductRow = ReturnType<typeof product>;
type FakeWhere = {
  id?: { in?: string[] };
  status?: string;
  stock?: { gt?: number };
  slug?: { notIn?: string[] };
  price?: { gte?: number; lte?: number };
  OR?: { name?: { contains?: string }; nameEn?: { contains?: string } }[];
};
type FakeQuery = {
  where?: FakeWhere;
  orderBy?: Record<string, "asc" | "desc">[];
  skip?: number;
  take?: number;
  include?: { variants?: { where?: { isActive?: boolean } } };
};

let fixtures: ProductRow[] = [];
let activeParams: ListParams = { page: 1, pageSize: 10 };
let categoryIds: string[] = [];
let memberships: { productId: string; categoryId: string }[] = [];

function effectivePrice(row: ProductRow) {
  const active = row.variants.filter((variant) => variant.isActive);
  if (active.length === 0) return Number(row.price);
  return Math.min(...active.map((variant) => variant.price ?? Number(row.price)));
}

function matchingRows(where: FakeWhere = {}) {
  return fixtures.filter((row) => {
    if (where.id?.in && !where.id.in.includes(row.id)) return false;
    if (where.status && row.status !== where.status) return false;
    if (where.stock?.gt !== undefined && row.stock <= where.stock.gt) return false;
    if (where.slug?.notIn?.includes(row.slug)) return false;
    if (where.price?.gte !== undefined && Number(row.price) < where.price.gte) return false;
    if (where.price?.lte !== undefined && Number(row.price) > where.price.lte) return false;
    if (where.OR) {
      const matched = where.OR.some((clause) => {
        const query = clause.name?.contains ?? clause.nameEn?.contains ?? "";
        return `${row.name} ${row.nameEn}`.toLowerCase().includes(query.toLowerCase());
      });
      if (!matched) return false;
    }
    return true;
  });
}

function databaseRows() {
  const rows = fixtures.filter((row) => {
    if (row.status !== "ACTIVE") return false;
    if (activeParams.search) {
      const haystack = `${row.name} ${row.nameEn}`.toLowerCase();
      if (!haystack.includes(activeParams.search.toLowerCase())) return false;
    }
    if (activeParams.inStockOnly && row.stock <= 0) return false;
    if (activeParams.excludeSlugs?.includes(row.slug)) return false;
    if (activeParams.categoryId || activeParams.categorySlug) {
      const member = memberships.some(
        (entry) => entry.productId === row.id && categoryIds.includes(entry.categoryId),
      );
      if (!categoryIds.includes(row.categoryId) && !member) return false;
    }
    const price = effectivePrice(row);
    if (activeParams.minPrice !== undefined && price < activeParams.minPrice) return false;
    if (activeParams.maxPrice !== undefined && price > activeParams.maxPrice) return false;
    return true;
  });
  const direction = activeParams.sort === "price_desc" ? -1 : 1;
  return rows.sort(
    (left, right) =>
      direction * (effectivePrice(left) - effectivePrice(right)) || left.id.localeCompare(right.id),
  );
}

async function runList(params: ListParams) {
  activeParams = params;
  const rawStart = mocks.queryRaw.mock.calls.length;
  const findStart = mocks.findMany.mock.calls.length;
  const result = await listProducts(params);
  const rawCalls = mocks.queryRaw.mock.calls.slice(rawStart);
  expect(rawCalls).toHaveLength(2);
  const pageQuery = rawCalls[0]![0] as RawQuery;
  const countQuery = rawCalls[1]![0] as RawQuery;
  expect(pageQuery.strings.join(" ")).toContain("LIMIT");
  expect(pageQuery.strings.join(" ")).toContain("OFFSET");
  expect(countQuery.strings.join(" ")).toContain("COUNT(*)");
  expect(pageQuery.values).toEqual(
    expect.arrayContaining([params.pageSize, (params.page - 1) * params.pageSize]),
  );
  if (params.minPrice !== undefined) expect(pageQuery.values).toContain(params.minPrice);
  if (params.maxPrice !== undefined) expect(pageQuery.values).toContain(params.maxPrice);
  if (params.search) expect(pageQuery.values).toContain(`%${params.search}%`);
  for (const slug of params.excludeSlugs ?? []) expect(pageQuery.values).toContain(slug);
  for (const id of categoryIds) expect(pageQuery.values).toContain(id);
  const findCalls = mocks.findMany.mock.calls.slice(findStart);
  if (result.rows.length === 0) {
    expect(findCalls).toHaveLength(0);
  } else {
    expect(findCalls).toHaveLength(1);
    const args = findCalls[0]![0] as FakeQuery;
    expect(args.where?.id?.in).toEqual(result.rows.map((row) => row.id));
    expect(args.include?.variants).toBeUndefined();
  }
  return result;
}

describe("catalog active-variant price regression", () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    fixtures = [];
    categoryIds = [];
    memberships = [];
    mocks.findMany.mockImplementation(async (args: FakeQuery) => {
      const rows = [...matchingRows(args.where)];
      rows.sort((left, right) => {
        for (const order of args.orderBy ?? []) {
          const [field, direction] = Object.entries(order)[0]!;
          const a = (left as unknown as Record<string, unknown>)[field];
          const b = (right as unknown as Record<string, unknown>)[field];
          const comparison =
            field === "price" ? Number(a) - Number(b) : String(a).localeCompare(String(b));
          if (comparison !== 0) return direction === "asc" ? comparison : -comparison;
        }
        return 0;
      });
      const start = args.skip ?? 0;
      const end = args.take === undefined ? undefined : start + args.take;
      return rows.slice(start, end).map((row) => ({
        ...row,
        variants: args.include?.variants?.where?.isActive
          ? row.variants.filter((variant) => variant.isActive)
          : row.variants,
      }));
    });
    mocks.count.mockImplementation(
      async (args: { where?: FakeWhere }) => matchingRows(args.where).length,
    );
    mocks.queryRaw.mockImplementation(async (query: RawQuery) => {
      const sql = query.strings.join(" ");
      const isCount = sql.includes("COUNT(*)");
      if (!isCount || activeParams.minPrice !== undefined || activeParams.maxPrice !== undefined) {
        expect(sql).toContain("product_variants");
        expect(sql).toContain("isActive");
        expect(sql).toContain("COALESCE");
      }
      const rows = databaseRows();
      if (isCount) return [{ total: rows.length }];
      const start = (activeParams.page - 1) * activeParams.pageSize;
      return rows.slice(start, start + activeParams.pageSize).map((row) => ({ id: row.id }));
    });
  });

  it("filters inclusively by active override prices with null fallback and inactive exclusion", async () => {
    fixtures = [
      product("discounted", 100, { variants: [{ price: 45, isActive: true }] }),
      product("parent-only", 45),
      product("repriced-high", 45, { variants: [{ price: 80, isActive: true }] }),
      product("inactive-cheap", 100, {
        variants: [
          { price: 80, isActive: true },
          { price: 1, isActive: false },
        ],
      }),
      product("null-fallback", 50, {
        variants: [
          { price: null, isActive: true },
          { price: 1, isActive: false },
        ],
      }),
    ];

    const result = await runList({
      minPrice: 45,
      maxPrice: 50,
      sort: "price_asc",
      page: 1,
      pageSize: 10,
    });

    expect(result.rows.map((row) => row.id)).toEqual([
      "discounted",
      "parent-only",
      "null-fallback",
    ]);
    expect(result.total).toBe(3);
  });

  it("sorts by effective price before pagination while preserving other filters", async () => {
    fixtures = [
      product("low-effective", 100, { variants: [{ price: 80, isActive: true }] }),
      product("plain", 90),
      product("null-fallback", 70, {
        variants: [
          { price: null, isActive: true },
          { price: 1, isActive: false },
        ],
      }),
      product("raised", 40, { variants: [{ price: 50, isActive: true }] }),
      product("out-of-stock", 10, { stock: 0 }),
      product("excluded", 20),
      product("pants", 5, { name: "Pants", nameEn: "Pants" }),
    ];

    const result = await runList({
      search: "tee",
      inStockOnly: true,
      excludeSlugs: ["excluded"],
      sort: "price_asc",
      page: 2,
      pageSize: 2,
    });

    expect(result.rows.map((row) => row.id)).toEqual(["low-effective", "plain"]);
    expect(result.total).toBe(4);
  });

  it("sorts descending by effective rather than parent price", async () => {
    fixtures = [
      product("low-effective", 100, { variants: [{ price: 80, isActive: true }] }),
      product("plain", 90),
      product("null-fallback", 70, { variants: [{ price: null, isActive: true }] }),
      product("raised", 40, { variants: [{ price: 50, isActive: true }] }),
    ];

    const result = await runList({ sort: "price_desc", page: 1, pageSize: 4 });

    expect(result.rows.map((row) => row.id)).toEqual([
      "plain",
      "low-effective",
      "null-fallback",
      "raised",
    ]);
  });

  it("keeps the full total when the requested page is beyond the last row", async () => {
    fixtures = [product("a", 10), product("b", 20), product("c", 30)];

    const result = await runList({ sort: "price_asc", page: 3, pageSize: 2 });

    expect(result.rows).toEqual([]);
    expect(result.total).toBe(3);
  });

  it("preserves parent-child and additional collection membership in SQL filtering", async () => {
    categoryIds = ["cat-parent", "cat-child"];
    memberships = [{ productId: "member", categoryId: "cat-child" }];
    mocks.categoryFindFirst.mockResolvedValue({
      id: "cat-parent",
      children: [{ id: "cat-child" }],
    });
    fixtures = [
      product("main", 100, { categoryId: "cat-parent", variants: [{ price: 60, isActive: true }] }),
      product("child", 50, { categoryId: "cat-child" }),
      product("member", 40, { categoryId: "cat-other", variants: [{ price: 30, isActive: true }] }),
      product("outsider", 20, { categoryId: "cat-other" }),
    ];

    const result = await runList({ categorySlug: "mens", sort: "price_asc", page: 1, pageSize: 2 });

    expect(result.rows.map((row) => row.id)).toEqual(["member", "child"]);
    expect(result.total).toBe(3);
  });
});
