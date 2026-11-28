/**
 * 中性演示目录（Ox Essentials）—— 自有虚构品牌，无任何第三方商标。
 *
 * 背景：此前的种子目录是上游电商站的完整镜像（商品名/描述/实物照片），
 * 商业交付构成知识产权风险。本目录保留原目录的**全部结构能力**——
 * 价格梯度 / 规格可选 + 部分售罄 / 预售 / 多图 / 售罄商品 —— 仅替换为
 * 虚构品牌内容；演示图由 scripts/gen-demo-images.mjs 生成。
 *
 * 正式上线时**不要**用演示数据：走后台「商品管理」维护真实商品；
 * 本目录只服务本地演示与测试库 seed。
 */
import type { ProductSeedX } from "./seed-types";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

export const demoCategories = [
  {
    name: "Ox Collection",
    nameEn: "Ox Collection",
    slug: "ox-collection",
    description: "Ox signature collection",
    image: "/images/editorial/apparel-rack-1200.webp",
    sortOrder: 1,
  },
  {
    name: "Ox Essentials Collection",
    nameEn: "Ox Essentials Collection",
    slug: "ox-essentials-collection",
    description: "Ox everyday essentials",
    image: "/images/editorial/cotton-tees-1200.webp",
    sortOrder: 2,
  },
];

/* 2026-11-27 大爷指定 shop.x.com 为参照：恢复实物照片（项目复刻母站原图）。
   有实拍目录（public/images/products/<slug>/*.webp）的商品用实拍，
   无实拍的（部分 kids 等）回退中性 demo 卡，不出现破图。 */
const IMG = (slug: string, n: number) => {
  const dir = path.join(process.cwd(), "public/images/products", slug);
  if (existsSync(dir)) {
    const files = readdirSync(dir)
      .filter((f) => /\.webp$/i.test(f))
      .sort((a, b) => parseInt(a) - parseInt(b));
    if (files.length > 0) return files.map((f) => `/images/products/${slug}/${f}`);
  }
  return Array.from({ length: n }, (_, i) => `/images/demo/${slug}-${i}.jpg`);
};

const ADULT_SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];
const KID_SIZES = ["2T", "4T", "6", "8", "10", "12"];

export const demoProducts: ProductSeedX[] = [
  {
    name: "Ox Rugby Shirt",
    nameEn: "Ox Rugby Shirt",
    slug: "ox-rugby-shirt",
    sku: "ox-rugby-shirt",
    categorySlug: "ox-essentials-collection",
    price: 85.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-rugby-shirt", 4),
    attributes: [
      { name: "Size", values: ADULT_SIZES, selectable: true, soldOutValues: ["XS", "M", "XL"] },
    ],
    description:
      "The Ox Rugby Shirt is crafted from premium heavyweight fleece fabric (65% cotton / 30% polyester / 5% elastane) that delivers exceptional softness, durability, and structure while offering subtle stretch for comfort. The dark gray fleece is elevated with a contrasting light gray collar and a clean, athletic fit along with tonal Ox branding across the chest and sleeves. \n\nThis unisex heavyweight fleece rugby shirt offers a relaxed, modern silhouette. Please refer to the Size Chart below for best sizing and fit guidelines.",
  },
  {
    name: "Ox Oversized Jersey",
    nameEn: "Ox Oversized Jersey",
    slug: "ox-oversized-jersey",
    sku: "ox-oversized-jersey",
    categorySlug: "ox-essentials-collection",
    price: 65.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-oversized-jersey", 3),
    attributes: [
      { name: "Size", values: ADULT_SIZES, selectable: true, soldOutValues: ["XS", "XL"] },
    ],
    description:
      "The Ox Oversized Jersey is made from 95% cotton / 5% elastane and features understated embroidered Ox branding across the chest. It is finished with contrasting gray ribbing on the collar, sleeve cuffs, and hem plus sporty gray sleeve stripes. \n\nThis tee has a significantly oversized and boxy fit, so it is recommended to size down depending on how you want it to fit. See Size Chart below for best sizing and fit guidelines.",
  },
  {
    name: "Ox Remove Before Flight Keychain",
    nameEn: "Ox Remove Before Flight Keychain",
    slug: "ox-remove-before-flight-keychain",
    sku: "ox-remove-before-flight-keychain",
    categorySlug: "ox-essentials-collection",
    price: 15.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-remove-before-flight-keychain", 5),
    attributes: [],
    description:
      'The Ox Remove Before Flight Keychain features a durable black woven tag with a premium white embroidered "OX" wordmark. Keychain is approximately 5 inches long and 1 inch wide.',
  },
  {
    name: "Ox Kids Constellation Hoodie",
    nameEn: "Ox Kids Constellation Hoodie",
    slug: "ox-kids-constellation-hoodie",
    sku: "ox-kids-constellation-hoodie",
    categorySlug: "ox-essentials-collection",
    price: 65.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-kids-constellation-hoodie", 3),
    attributes: [{ name: "Size", values: KID_SIZES, selectable: true, soldOutValues: ["6"] }],
    description:
      "Cozy, durable, and ready for little explorers, the Ox Kids Constellation Hoodie features a bold constellation graphic extending up the right side and a small Ox mark on the left chest with the playful \"Everyday Explorers\" statement below it. The top of the hood features an Ox mark which displays to others when the hood is down. \n\nIt is made from 65% Cotton / 30% Polyester / 5% Elastane. \n\nSee Size Chart below for best sizing and fit guidelines.",
  },
  {
    name: "Ox Kids Constellation Tee",
    nameEn: "Ox Kids Constellation Tee",
    slug: "ox-kids-constellation-tee",
    sku: "ox-kids-constellation-tee",
    categorySlug: "ox-essentials-collection",
    price: 35.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-kids-constellation-tee", 3),
    attributes: [{ name: "Size", values: KID_SIZES, selectable: true, soldOutValues: ["8", "10"] }],
    description:
      "Cozy, durable, and ready for little explorers, the Ox Kids Constellation Tee features a bold constellation graphic extending up the right side and a small Ox mark on the left chest with the playful \"Everyday Explorers\" statement below it. \n\nIt is made from 95% cotton and 5% elastane. \n\nSee Size Chart below for best sizing and fit guidelines.",
  },
  {
    name: "Ox Multi Tumbler",
    nameEn: "Ox Multi Tumbler",
    slug: "ox-multi-tumbler",
    sku: "ox-multi-tumbler",
    categorySlug: "ox-essentials-collection",
    price: 50.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-multi-tumbler", 6),
    attributes: [
      {
        name: "Color",
        values: ["Patterned Black", "White"],
        selectable: true,
        soldOutValues: ["Patterned Black"],
      },
    ],
    description:
      "The Ox Multi Tumbler is a premium 20 oz tumbler built for everyday use at home, in the office, or on the go. It is crafted from durable powder-coated stainless steel and finished with an engraved Ox mark for a clean, elevated look. It is double wall insulated and also features an anti-slip silicone foot. \n\nThis tumbler comes with two interchangeable lids so that it can be used with the included straw or as a water bottle with a handle lid.",
  },
  {
    name: "Ox Thermal Beanie",
    nameEn: "Ox Thermal Beanie",
    slug: "ox-thermal-beanie",
    sku: "ox-thermal-beanie",
    categorySlug: "ox-essentials-collection",
    price: 30.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-thermal-beanie", 2),
    attributes: [],
    description:
      "Designed for comfort, the Ox Thermal Beanie is an ultra soft seamless knit cuff beanie featuring flecked fabric and a subtle debossed Ox mark. \n\nMade from thermal knit premium acrylic. One size fits most.",
  },
  {
    name: "Ox Hydration Vessel",
    nameEn: "Ox Hydration Vessel",
    slug: "ox-hydration-vessel",
    sku: "ox-hydration-vessel",
    categorySlug: "ox-essentials-collection",
    price: 50.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-hydration-vessel", 4),
    attributes: [{ name: "Color", values: ["Black", "White"], selectable: true }],
    description:
      "The Ox Hydration Vessel is a premium 16 oz water bottle built for everyday use at home, in the office, or on the go. It is crafted from durable powder-coated stainless steel and finished with an engraved Ox mark for a clean, elevated look. The bottle is double wall insulated and also features an anti-slip silicone foot.",
  },
  {
    name: "Ox Reflective Tee",
    nameEn: "Ox Reflective Tee",
    slug: "ox-reflective-tee",
    sku: "ox-reflective-tee",
    categorySlug: "ox-essentials-collection",
    price: 40.0,
    stock: 0,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-reflective-tee", 3),
    attributes: [
      { name: "Size", values: ADULT_SIZES, selectable: true, soldOutValues: ADULT_SIZES },
    ],
    description:
      "The Ox wordmark is reimagined in a sharp, flowing cybersigilism style constructed from reflective high-visibility vinyl taping. The tee is garment washed for a soft feel and subtly faded retro look. Made from 95% cotton and 5% elastane. The shirt has an oversized fit. See Size Chart below for best sizing and fit guidelines.",
  },
  {
    name: "Ox Everything Mug",
    nameEn: "Ox Everything Mug",
    slug: "ox-everything-mug",
    sku: "ox-everything-mug",
    categorySlug: "ox-collection",
    price: 35.0,
    stock: 0,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-everything-mug", 8),
    attributes: [
      { name: "Color", values: ["Black", "White"], selectable: true, soldOutValues: ["Black", "White"] },
    ],
    description:
      "The Everything Mug is a premium, 10 oz thermal-insulated travel mug built for everyday use at home, in the office, or on the go. It is crafted from durable powder-coated stainless steel and finished with an engraved Ox mark for a clean, elevated look. The mug comes with an anti-slip silicone foot and the lid features a splash-resistant slider.",
  },
  {
    name: "Ox Midnight Graphic Tee",
    nameEn: "Ox Midnight Graphic Tee",
    slug: "ox-midnight-graphic-tee",
    sku: "ox-midnight-graphic-tee",
    categorySlug: "ox-essentials-collection",
    price: 35.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-midnight-graphic-tee", 3),
    attributes: [
      { name: "Size", values: ADULT_SIZES, selectable: true, soldOutValues: ["XS", "M", "L", "3XL"] },
    ],
    description:
      "The Midnight Graphic tee features an anime-style weathered midnight graphic fused with a futuristic digital interface aesthetic. Made from 95% cotton and 5% elastane. \n\nThe shirt has a boxy fit. See Size Chart below for best sizing and fit guidelines.",
  },
  {
    name: "Ox Human Connection Tee",
    nameEn: "Ox Human Connection Tee",
    slug: "ox-human-connection-tee",
    sku: "ox-human-connection-tee",
    categorySlug: "ox-essentials-collection",
    price: 35.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-human-connection-tee", 3),
    attributes: [
      { name: "Size", values: ADULT_SIZES, selectable: true, soldOutValues: ["L", "XL", "3XL"] },
    ],
    description:
      "The Human Connection tee features a futuristic high-contrast glitch portrait of a human face fused with UI and schematic fragments, capturing the space where humanity meets machine. Made from 95% cotton and 5% elastane. \n\nThe shirt has a boxy fit. See Size Chart below for best sizing and fit guidelines.",
  },
  {
    name: "Ox Signature Crew Sock Set",
    nameEn: "Ox Signature Crew Sock Set",
    slug: "ox-signature-crew-sock-set",
    sku: "ox-signature-crew-sock-set",
    categorySlug: "ox-collection",
    price: 25.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-signature-crew-sock-set", 4),
    attributes: [{ name: "Size", values: ["S/M", "M/L"], selectable: true }],
    description:
      "The Ox Signature Crew Sock Set includes two pairs of soft and durable fiber-blend two-tone socks with an elasticized cuff. Both pairs feature a repeating pattern of the Ox mark.",
  },
  {
    name: "Ox Ribbed Beanie",
    nameEn: "Ox Ribbed Beanie",
    slug: "ox-ribbed-beanie",
    sku: "ox-ribbed-beanie",
    categorySlug: "ox-collection",
    price: 30.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-ribbed-beanie", 2),
    attributes: [],
    description:
      "Designed for comfort, the Ox Ribbed Beanie is an ultra soft thermal seamless knit cuff beanie with a channel stitch rubber embossed patch featuring the Ox mark. \n\nMade from thermal knit premium acrylic. One size fits most.",
  },
  {
    name: "Ox Core Crewneck",
    nameEn: "Ox Core Crewneck",
    slug: "ox-core-crewneck",
    sku: "ox-core-crewneck",
    categorySlug: "ox-collection",
    price: 65.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-core-crewneck", 4),
    attributes: [
      {
        name: "Size",
        values: ADULT_SIZES,
        selectable: true,
        soldOutValues: ["XS", "S", "M", "L", "XL", "3XL"],
      },
    ],
    description:
      "The Ox Core Crewneck is made from a soft and luxurious dual face fleece material and features a raised, high-density silicone Ox mark on the left chest. Made from 70% Cotton / 25% Polyester / 5% Elastane. \n\nThe unisex fit leans on classic styling. See Size Chart below for best sizing and fit guidelines.",
  },
  {
    name: "Ox Trucker Hat",
    nameEn: "Ox Trucker Hat",
    slug: "ox-trucker-hat",
    sku: "ox-trucker-hat",
    categorySlug: "ox-essentials-collection",
    price: 35.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-trucker-hat", 4),
    attributes: [],
    description:
      "The Ox Trucker Hat features a 3D silicone black Ox mark on the front and adjustable snapback closure on the back. Designed with a lightweight, breathable mesh backing and curved visor. \n\nComes in a single size with an adjustable snap closure so that one size fits most.",
  },
  {
    name: "Ox Classic Trucker Hat",
    nameEn: "Ox Classic Trucker Hat",
    slug: "ox-classic-trucker-hat",
    sku: "ox-classic-trucker-hat",
    categorySlug: "ox-essentials-collection",
    price: 35.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-classic-trucker-hat", 4),
    attributes: [],
    description:
      "The Ox Classic Trucker Hat features a 3D silicone white Ox mark on the front and adjustable snapback closure on the back. Designed with a lightweight, breathable mesh backing and curved visor. \n\nComes in a single size with an adjustable snap closure so that one size fits most.",
  },
  {
    name: "Ox Dad Hat",
    nameEn: "Ox Dad Hat",
    slug: "ox-dad-hat",
    sku: "ox-dad-hat",
    categorySlug: "ox-essentials-collection",
    price: 35.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-dad-hat", 4),
    attributes: [],
    description:
      "The Ox Dad Hat is a relaxed, classic fit hat that features a custom stamped metal buckle and an HD silicone black Ox mark on the front. The interior has a printed lining and moisture wicking quilted padding. \n\nComes in a single size with an adjustable buckle strap so that one size fits most.",
  },
  {
    name: "Ox Classic Dad Hat",
    nameEn: "Ox Classic Dad Hat",
    slug: "ox-classic-dad-hat",
    sku: "ox-classic-dad-hat",
    categorySlug: "ox-essentials-collection",
    price: 35.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-classic-dad-hat", 5),
    attributes: [],
    description:
      "The Ox Classic Dad Hat is a relaxed, classic fit hat that features a custom stamped metal buckle and an HD silicone white Ox mark on the front. The interior has a printed lining and moisture wicking quilted padding. \n\nComes in a single size with an adjustable buckle strap so that one size fits most.",
  },
  {
    name: "Ox Hoodie",
    nameEn: "Ox Hoodie",
    slug: "ox-hoodie",
    sku: "ox-hoodie",
    categorySlug: "ox-essentials-collection",
    price: 80.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-hoodie", 3),
    attributes: [
      {
        name: "Size",
        values: ADULT_SIZES,
        selectable: true,
        soldOutValues: ["S", "M", "XL", "2XL", "3XL"],
      },
    ],
    description:
      "The Ox Hoodie is made from 65% Cotton / 30% Polyester / 5% Elastane and features a raised black silicone Ox mark on the left chest. \n\nThe unisex fit elevates the classic hoodie with modern design lines. See Size Chart below for best sizing and fit guidelines. Wash inside out for best results.",
  },
  {
    name: "Ox Classic Hoodie",
    nameEn: "Ox Classic Hoodie",
    slug: "ox-classic-hoodie",
    sku: "ox-classic-hoodie",
    categorySlug: "ox-essentials-collection",
    price: 80.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-classic-hoodie", 3),
    attributes: [
      { name: "Size", values: ADULT_SIZES, selectable: true, soldOutValues: ["M", "L", "XL"] },
    ],
    description:
      "The Ox Classic Hoodie is made from 65% Cotton / 30% Polyester / 5% Elastane and features a raised white silicone Ox mark on the left chest. \n\nThe unisex fit elevates the classic hoodie with modern design lines. See Size Chart below for best sizing and fit guidelines. Wash inside out for best results.",
  },
  {
    name: "Ox Logo Tee",
    nameEn: "Ox Logo Tee",
    slug: "ox-logo-tee",
    sku: "ox-logo-tee",
    categorySlug: "ox-essentials-collection",
    price: 35.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-logo-tee", 3),
    attributes: [
      { name: "Size", values: ADULT_SIZES, selectable: true, soldOutValues: ["S", "M", "L", "XL"] },
    ],
    description:
      "Designed for fit, comfort and style, the Ox Logo short sleeve tee is made from 95% cotton and 5% elastane and features an understated 3D silicone white Ox mark on the left chest. \n\nThe shirt has a boxy fit. See Size Chart below for best sizing and fit guidelines.",
  },
  {
    name: "Ox Constellation Tee",
    nameEn: "Ox Constellation Tee",
    slug: "ox-constellation-tee",
    sku: "ox-constellation-tee",
    categorySlug: "ox-essentials-collection",
    price: 35.0,
    stock: 0,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-constellation-tee", 4),
    attributes: [
      { name: "Size", values: ADULT_SIZES, selectable: true, soldOutValues: ADULT_SIZES },
    ],
    description:
      "Elevate your style with the Ox Constellation T-shirt, built with a futuristic edge. Inspired by the complexity of a starry night, this tee features an iconic constellation graphic on the front and an Ox mark on the back nape. It is made from 95% cotton and 5% elastane. The shirt has a boxy fit. See Size Chart below for best sizing and fit guidelines.",
  },
  {
    name: "Ox Graphic Logo Tee",
    nameEn: "Ox Graphic Logo Tee",
    slug: "ox-graphic-logo-tee",
    sku: "ox-graphic-logo-tee",
    categorySlug: "ox-essentials-collection",
    price: 35.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-graphic-logo-tee", 3),
    attributes: [
      { name: "Size", values: ADULT_SIZES, selectable: true, soldOutValues: ["M", "L", "XL", "2XL"] },
    ],
    description:
      "Designed for fit, comfort and style, the Ox Graphic short sleeve tee is made from 95% cotton and 5% elastane and features an understated 3D silicone Ox mark on the left chest. \n\nThe shirt has a boxy fit. See Size Chart below for best sizing and fit guidelines.",
  },
  {
    name: "Ox Core Hoodie",
    nameEn: "Ox Core Hoodie",
    slug: "ox-core-hoodie",
    sku: "ox-core-hoodie",
    categorySlug: "ox-collection",
    price: 80.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-core-hoodie", 7),
    attributes: [
      { name: "Size", values: ADULT_SIZES, selectable: true, soldOutValues: ["S", "M", "L"] },
      { name: "Color", values: ["Black", "White"], selectable: true },
    ],
    description:
      "The Ox Core Hoodie is made from 65% Cotton / 30% Polyester / 5% Elastane and features a raised black silicone Ox mark on the left chest. \n\nThe unisex fit elevates the classic hoodie with modern design lines. See Size Chart below for best sizing and fit guidelines. Wash inside out for best results.",
  },
  {
    name: "Ox Retro Crewneck",
    nameEn: "Ox Retro Crewneck",
    slug: "ox-retro-crewneck-presale",
    sku: "ox-retro-crewneck-presale",
    categorySlug: "ox-collection",
    price: 75.0,
    stock: 50,
    soldCount: 0,
    isPresale: true,
    images: IMG("ox-retro-crewneck-presale", 4),
    attributes: [
      { name: "Size", values: ADULT_SIZES, selectable: true, soldOutValues: ["S", "M"] },
    ],
    description:
      "The Ox Retro Crewneck is made from 65% Cotton / 30% Polyester / 5% Elastane and features the original Ox retro mark on the center chest. The dual face fleece material has a soft and luxurious feel and undergoes a wash process that gives each piece its own unique vintage distressing. \n\nThe unisex fit leans on classic oversized styling. See Size Chart below for best sizing and fit guidelines.",
  },
  {
    name: "Ox Retro Tee",
    nameEn: "Ox Retro Tee",
    slug: "ox-retro-tee-presale",
    sku: "ox-retro-tee-presale",
    categorySlug: "ox-collection",
    price: 40.0,
    stock: 0,
    soldCount: 0,
    isPresale: true,
    images: IMG("ox-retro-tee-presale", 4),
    attributes: [
      { name: "Size", values: ADULT_SIZES, selectable: true, soldOutValues: ADULT_SIZES },
    ],
    description:
      "The Ox Retro Tee short sleeve shirt is made from 95% cotton / 5% elastane and features the original Ox retro mark on the center chest. The dual face fleece material has a luxurious feel and undergoes a wash process that gives each piece its own unique vintage distressing. \n\nThe unisex fit leans on classic oversized styling. See Size Chart below for best sizing and fit guidelines.",
  },
  {
    name: "Ox Core Dad Hat",
    nameEn: "Ox Core Dad Hat",
    slug: "ox-core-dad-hat",
    sku: "ox-core-dad-hat",
    categorySlug: "ox-collection",
    price: 35.0,
    stock: 0,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-core-dad-hat", 6),
    attributes: [],
    description:
      "The Ox Core Dad Hat is a relaxed, classic fit hat that features a custom stamped metal buckle and an HD silicone Ox mark on the front. The interior has a printed lining and moisture wicking quilted padding. Comes in a single size with an adjustable buckle strap so that one size fits most. Made from 100% cotton.",
  },
  {
    name: "Ox Core Trucker Hat",
    nameEn: "Ox Core Trucker Hat",
    slug: "ox-core-trucker-hat",
    sku: "ox-core-trucker-hat",
    categorySlug: "ox-collection",
    price: 35.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-core-trucker-hat", 4),
    attributes: [],
    description:
      "The Ox Core Trucker Hat features a 3D Ox mark on the front and adjustable snapback closure on the back. Designed with a lightweight, breathable mesh backing and curved visor. \n\nComes in a single size with an adjustable snap closure so that one size fits most. \n\nComplete the look with the Ox Core Tee.",
  },
  {
    name: "Ox Core Tee",
    nameEn: "Ox Core Tee",
    slug: "ox-core-tee",
    sku: "ox-core-tee",
    categorySlug: "ox-collection",
    price: 35.0,
    stock: 50,
    soldCount: 0,
    isPresale: false,
    images: IMG("ox-core-tee", 2),
    attributes: [
      {
        name: "Size",
        values: ADULT_SIZES,
        selectable: true,
        soldOutValues: ["XS", "S", "L", "XL", "2XL", "3XL"],
      },
    ],
    description:
      "Designed for fit, comfort and style, the Ox Core short sleeve tee is made from 95% cotton and 5% elastane and features an understated 3D silicone Ox mark on the left chest. \n\nThe shirt has a boxy fit. See Size Chart below for best sizing and fit guidelines. \n\nComplete the look with the Ox Core Trucker Hat.",
  },
];
