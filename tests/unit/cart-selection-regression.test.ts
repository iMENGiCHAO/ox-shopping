import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  productFindUnique: vi.fn(),
  productFindMany: vi.fn(),
  variantFindMany: vi.fn(),
  cartFindUnique: vi.fn(),
  cartCreate: vi.fn(),
  cartUpdateMany: vi.fn(),
  cartUpdate: vi.fn(),
  cartCount: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    product: { findUnique: mocks.productFindUnique, findMany: mocks.productFindMany },
    productVariant: { findMany: mocks.variantFindMany },
    cartItem: {
      findUnique: mocks.cartFindUnique,
      create: mocks.cartCreate,
      updateMany: mocks.cartUpdateMany,
      update: mocks.cartUpdate,
      count: mocks.cartCount,
    },
  },
}));

import { addToCart, mergeLocalCart } from "@/server/services/cart.service";

const selectableOptions = [
  { name: "Color", values: ["Red", "Blue"], selectable: true },
  { name: "Size", values: ["S", "M"], selectable: true },
];

function product(overrides: Record<string, unknown> = {}) {
  return {
    id: "product-1",
    name: "Test Tee",
    nameEn: "Test Tee",
    slug: "test-tee",
    description: "Test product",
    descriptionEn: "Test product",
    sku: "TEE-1",
    price: "50.00",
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
    attributes: selectableOptions,
    status: "ACTIVE",
    categoryId: "category-1",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

function variant(attributes: { name: string; value: string }[], stock = 5) {
  return {
    id: "variant-1",
    productId: "product-1",
    attributes,
    signature: "",
    stock,
    price: null,
    sku: null,
    image: null,
    isActive: true,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
  };
}

describe("cart selection regression", () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    mocks.variantFindMany.mockResolvedValue([]);
    mocks.cartFindUnique.mockResolvedValue(null);
    mocks.cartCreate.mockResolvedValue({});
    mocks.cartUpdateMany.mockResolvedValue({ count: 1 });
    mocks.cartUpdate.mockResolvedValue({});
    mocks.cartCount.mockResolvedValue(0);
  });

  it("rejects add-to-cart before cart access when a tracked spec is missing", async () => {
    mocks.productFindUnique.mockResolvedValue(product({ specStock: { Size: { S: 2, M: 4 } } }));
    await expect(addToCart("user-1", "product-1", 1)).rejects.toThrow(
      /complete option combination.*Size/,
    );
    expect(mocks.cartFindUnique).not.toHaveBeenCalled();
    expect(mocks.cartCreate).not.toHaveBeenCalled();
  });

  it("rejects a partial active-variant combination instead of reporting parent stock", async () => {
    mocks.productFindUnique.mockResolvedValue(product());
    mocks.variantFindMany.mockResolvedValue([
      variant([
        { name: "Color", value: "Red" },
        { name: "Size", value: "S" },
      ]),
    ]);
    await expect(
      addToCart("user-1", "product-1", 1, [{ name: "Color", value: "Red" }]),
    ).rejects.toThrow(/complete option combination/);
    expect(mocks.cartCreate).not.toHaveBeenCalled();
  });

  it("skips a legacy row with missing specStock selections and merges later valid rows", async () => {
    mocks.productFindMany.mockResolvedValue([
      product({ specStock: { Size: { S: 2, M: 4 } } }),
      product({ id: "product-2", sku: "TEE-2" }),
    ]);
    await mergeLocalCart("user-1", [
      { productId: "product-1", quantity: 1 },
      { productId: "product-2", quantity: 2 },
    ]);
    expect(mocks.cartCreate).toHaveBeenCalledTimes(1);
    expect(mocks.cartCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ productId: "product-2", quantity: 2 }),
    });
  });

  it("caps a merge by specStock instead of ignoring it in favor of parent stock", async () => {
    mocks.productFindMany.mockResolvedValue([product({ specStock: { Size: { S: 2, M: 4 } } })]);
    await mergeLocalCart("user-1", [
      { productId: "product-1", quantity: 4, attributes: [{ name: "Size", value: "S" }] },
    ]);
    expect(mocks.cartCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ quantity: 2 }),
    });
  });

  it("skips an incomplete legacy variant row and still merges later valid rows", async () => {
    mocks.productFindMany.mockResolvedValue([
      product(),
      product({ id: "product-2", sku: "TEE-2" }),
    ]);
    mocks.variantFindMany.mockResolvedValue([
      variant([
        { name: "Color", value: "Red" },
        { name: "Size", value: "S" },
      ]),
    ]);
    await mergeLocalCart("user-1", [
      { productId: "product-1", quantity: 1, attributes: [{ name: "Color", value: "Red" }] },
      { productId: "product-2", quantity: 2 },
    ]);
    expect(mocks.cartCreate).toHaveBeenCalledTimes(1);
    expect(mocks.cartCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ productId: "product-2", quantity: 2 }),
    });
  });

  it("skips a sold-out selected variant rather than forcing quantity to one", async () => {
    mocks.productFindMany.mockResolvedValue([product()]);
    mocks.variantFindMany.mockResolvedValue([
      variant(
        [
          { name: "Color", value: "Red" },
          { name: "Size", value: "S" },
        ],
        0,
      ),
    ]);
    await mergeLocalCart("user-1", [
      {
        productId: "product-1",
        quantity: 1,
        attributes: [
          { name: "Color", value: "Red" },
          { name: "Size", value: "S" },
        ],
      },
    ]);
    expect(mocks.cartCreate).not.toHaveBeenCalled();
    expect(mocks.cartUpdate).not.toHaveBeenCalled();
    expect(mocks.cartUpdateMany).not.toHaveBeenCalled();
  });
});
