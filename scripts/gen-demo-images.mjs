/**
 * 生成中性演示商品图（scripts/gen-demo-images.mjs）
 *
 * 为什么存在：演示目录必须是**无任何第三方商标**的自有资产。
 * 此前 public/images/xcom2/ 是上游电商站的真实商品照片（87MB，120 张），
 * 商业交付构成知识产权风险 —— 本脚本用 sharp 生成统一「Ox Essentials」
 * 品牌方格式演示图，替代所有镜像图。
 *
 * 2026-11-26 重写（大爷诊断颜色不协调）：旧版按色环给每商品分配随机
 * 色相（淡紫/淡蓝/绿散布在暖白画布上）+ banner 冷蓝紫渐变，与 editorial
 * 体系冲突。现对齐 SSENSE 式单色理念：
 * - 全目录单一暖灰阶（WARM_RAMP），仅微妙明度差；
 * - 无渐变、无阴影、无 accent 色（spec 表面规范）；
 * - 构图改编辑卡：细线框 + 小 OX 标 + 商品名 + 品类小字 + 序号，告别大字报。
 *
 * 运行：node scripts/gen-demo-images.mjs   （写入 public/images/demo/）
 * 幂等：重复运行直接覆盖同名文件。
 */
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const OUT_DIR = path.resolve(process.cwd(), "public/images/demo");

/** 30 个中性演示商品：slug + 展示名 + 图片张数（与 demo-catalog.ts 一致） */
const PRODUCTS = [
  ["ox-rugby-shirt", "Ox Rugby Shirt", 4],
  ["ox-oversized-jersey", "Ox Oversized Jersey", 3],
  ["ox-remove-before-flight-keychain", "Ox Remove Before Flight Keychain", 5],
  ["ox-kids-constellation-hoodie", "Ox Kids Constellation Hoodie", 3],
  ["ox-kids-constellation-tee", "Ox Kids Constellation Tee", 3],
  ["ox-multi-tumbler", "Ox Multi Tumbler", 6],
  ["ox-thermal-beanie", "Ox Thermal Beanie", 2],
  ["ox-hydration-vessel", "Ox Hydration Vessel", 4],
  ["ox-reflective-tee", "Ox Reflective Tee", 3],
  ["ox-everything-mug", "Ox Everything Mug", 8],
  ["ox-midnight-graphic-tee", "Ox Midnight Graphic Tee", 3],
  ["ox-human-connection-tee", "Ox Human Connection Tee", 3],
  ["ox-signature-crew-sock-set", "Ox Signature Crew Sock Set", 4],
  ["ox-ribbed-beanie", "Ox Ribbed Beanie", 2],
  ["ox-core-crewneck", "Ox Core Crewneck", 4],
  ["ox-trucker-hat", "Ox Trucker Hat", 4],
  ["ox-classic-trucker-hat", "Ox Classic Trucker Hat", 4],
  ["ox-dad-hat", "Ox Dad Hat", 4],
  ["ox-classic-dad-hat", "Ox Classic Dad Hat", 5],
  ["ox-hoodie", "Ox Hoodie", 3],
  ["ox-classic-hoodie", "Ox Classic Hoodie", 3],
  ["ox-logo-tee", "Ox Logo Tee", 3],
  ["ox-constellation-tee", "Ox Constellation Tee", 4],
  ["ox-graphic-logo-tee", "Ox Graphic Logo Tee", 3],
  ["ox-core-hoodie", "Ox Core Hoodie", 7],
  ["ox-retro-crewneck-presale", "Ox Retro Crewneck", 4],
  ["ox-retro-tee-presale", "Ox Retro Tee", 4],
  ["ox-core-dad-hat", "Ox Core Dad Hat", 6],
  ["ox-core-trucker-hat", "Ox Core Trucker Hat", 4],
  ["ox-core-tee", "Ox Core Tee", 2],
];

const SIZE = 1024;
const INK = "#3a3733"; // editorial-ink 同族的柔墨（纸感，非纯黑）

/** WARM_RAMP：单一暖灰阶。与 editorial.css 令牌同族
 * （canvas #f7f6f2 → line #d8d4cc），仅明度微变，杜绝色相跳跃。 */
const WARM_RAMP = ["#f7f6f2", "#f1eee7", "#ebe8e0", "#e5e1d8"];

/** 第 k 张在暖灰阶内取模，同商品多图有节奏但不越族。 */
function bgFor(k) {
  return WARM_RAMP[k % WARM_RAMP.length];
}

function categoryLabel(slug) {
  return slug.startsWith("ox-kids-") ? "OX KIDS" : "OX ESSENTIALS";
}

function svgTile(name, slug, k) {
  const bg = bgFor(k);
  return [
    "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"" + SIZE + "\" height=\"" + SIZE + "\" viewBox=\"0 0 " + SIZE + " " + SIZE + "\">",
    "  <rect width=\"" + SIZE + "\" height=\"" + SIZE + "\" fill=\"" + bg + "\"/>",
    "  <rect x=\"56\" y=\"56\" width=\"" + (SIZE - 112) + "\" height=\"" + (SIZE - 112) + "\" fill=\"none\" stroke=\"" + INK + "\" stroke-opacity=\"0.16\" stroke-width=\"2\"/>",
    "  <text x=\"50%\" y=\"28%\" text-anchor=\"middle\" dominant-baseline=\"middle\"",
    "        font-family=\"Helvetica, Arial, sans-serif\" font-size=\"120\" font-weight=\"600\"",
    "        letter-spacing=\"14\" fill=\"" + INK + "\" fill-opacity=\"0.9\">OX</text>",
    "  <text x=\"50%\" y=\"41%\" text-anchor=\"middle\"",
    "        font-family=\"Helvetica, Arial, sans-serif\" font-size=\"34\" font-weight=\"500\"",
    "        letter-spacing=\"10\" fill=\"" + INK + "\" fill-opacity=\"0.55\">" + categoryLabel(slug) + "</text>",
    "  <line x1=\"" + (SIZE / 2 - 90) + "\" y1=\"52%\" x2=\"" + (SIZE / 2 + 90) + "\" y2=\"52%\" stroke=\"" + INK + "\" stroke-opacity=\"0.25\" stroke-width=\"2\"/>",
    "  <text x=\"50%\" y=\"62%\" text-anchor=\"middle\"",
    "        font-family=\"Helvetica, Arial, sans-serif\" font-size=\"40\" font-weight=\"500\" fill=\"" + INK + "\" fill-opacity=\"0.85\">" + name + "</text>",
    "  <text x=\"50%\" y=\"90%\" text-anchor=\"middle\"",
    "        font-family=\"Helvetica, Arial, sans-serif\" font-size=\"22\" font-weight=\"400\"",
    "        letter-spacing=\"6\" fill=\"" + INK + "\" fill-opacity=\"0.45\">" + String(k + 1).padStart(2, "0") + " / NEUTRAL DEMO ASSET</text>",
    "</svg>",
  ].join("\n");
}

function svgBanner(label) {
  const W = 2048;
  const H = 640;
  return [
    "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"" + W + "\" height=\"" + H + "\" viewBox=\"0 0 " + W + " " + H + "\">",
    "  <rect width=\"" + W + "\" height=\"" + H + "\" fill=\"" + WARM_RAMP[1] + "\"/>",
    "  <rect x=\"48\" y=\"48\" width=\"" + (W - 96) + "\" height=\"" + (H - 96) + "\" fill=\"none\" stroke=\"" + INK + "\" stroke-opacity=\"0.16\" stroke-width=\"2\"/>",
    "  <text x=\"50%\" y=\"42%\" text-anchor=\"middle\" dominant-baseline=\"middle\"",
    "        font-family=\"Helvetica, Arial, sans-serif\" font-size=\"120\" font-weight=\"600\"",
    "        letter-spacing=\"16\" fill=\"" + INK + "\" fill-opacity=\"0.9\">OX</text>",
    "  <text x=\"50%\" y=\"64%\" text-anchor=\"middle\"",
    "        font-family=\"Helvetica, Arial, sans-serif\" font-size=\"40\" font-weight=\"500\"",
    "        letter-spacing=\"12\" fill=\"" + INK + "\" fill-opacity=\"0.6\">" + label + "</text>",
    "</svg>",
  ].join("\n");
}

async function render(svg, out) {
  await sharp(Buffer.from(svg)).jpeg({ quality: 82, mozjpeg: true }).toFile(out);
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  let n = 0;
  for (let i = 0; i < PRODUCTS.length; i++) {
    const [slug, name, count] = PRODUCTS[i];
    for (let k = 0; k < count; k++) {
      await render(svgTile(name, slug, k), path.join(OUT_DIR, slug + "-" + k + ".jpg"));
      n++;
    }
  }
  await render(svgBanner("OX ESSENTIALS COLLECTION"), path.join(OUT_DIR, "banner-ox-essentials.jpg"));
  await render(svgBanner("OX COLLECTION"), path.join(OUT_DIR, "banner-ox.jpg"));
  n += 2;
  console.log("生成 " + n + " 张演示图 → public/images/demo/");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
