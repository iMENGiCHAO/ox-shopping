import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "public/images/editorial");
const LICENSE_URL = "https://unsplash.com/license";
const CANDIDATES = [
  {
    id: "cotton-tees",
    usage: "hero",
    sourceUrl:
      "https://unsplash.com/photos/two-t-shirts-black-and-light-green-with-cotton-stems-Uo7pif9YBxA",
  },
  {
    id: "apparel-rack",
    usage: "hero",
    sourceUrl:
      "https://unsplash.com/photos/a-t-shirt-hanging-on-a-rack-in-a-skateboard-shop-y9anH_OhSBY",
  },
  {
    id: "ceramic-mug",
    usage: "collection",
    sourceUrl: "https://unsplash.com/photos/white-and-black-ceramic-mug-with-coffee-GBysETtVUIw",
  },
  {
    id: "crochet-beanie",
    usage: "collection",
    sourceUrl: "https://unsplash.com/photos/Q4FjRTrUzuw",
  },
];

async function fetchPage(url) {
  const response = await fetch(url, {
    headers: { "user-agent": "OxShoppingEditorialAssetBot/1.0" },
  });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.text();
}

function ogImage(html) {
  const match =
    html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/) ||
    html.match(/<meta[^>]+content="([^"]+)"[^>]+property="og:image"/);
  if (!match) throw new Error("No og:image found");
  return match[1].replaceAll("&amp;", "&");
}

function author(html) {
  return html.match(/Photo by ([^<]+) on Unsplash/)?.[1] ?? "Unsplash contributor";
}

async function download(url) {
  const response = await fetch(url, {
    headers: { "user-agent": "OxShoppingEditorialAssetBot/1.0" },
  });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const manifest = [];
  for (const candidate of CANDIDATES) {
    const html = await fetchPage(candidate.sourceUrl);
    const original = await download(ogImage(html));
    const entry = {
      id: candidate.id,
      usage: candidate.usage,
      author: author(html),
      sourceUrl: candidate.sourceUrl,
      licenseUrl: LICENSE_URL,
      sha256: createHash("sha256").update(original).digest("hex"),
      files: [],
    };
    for (const width of [640, 1200]) {
      const pipeline = sharp(original).rotate().resize({ width, withoutEnlargement: true });
      for (const format of ["avif", "webp"]) {
        const { data, info } = await pipeline
          .clone()
          .toFormat(format, { quality: format === "avif" ? 45 : 58 })
          .toBuffer({ resolveWithObject: true });
        if (candidate.usage === "hero" && data.byteLength > 200 * 1024) {
          throw new Error(`${candidate.id} ${format} ${width} exceeds 200KB: ${data.byteLength}`);
        }
        const filename = `${candidate.id}-${width}.${format}`;
        await writeFile(path.join(OUT, filename), data);
        entry.files.push({
          path: `images/editorial/${filename}`,
          format,
          width,
          height: info.height,
          bytes: data.byteLength,
        });
      }
    }
    manifest.push(entry);
  }
  await writeFile(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  const lines = [
    "# Editorial image license manifest",
    "",
    "| Image | Author | Source | SHA-256 |",
    "| --- | --- | --- | --- |",
  ];
  for (const entry of manifest) {
    lines.push(`| ${entry.id} | ${entry.author} | ${entry.sourceUrl} | ${entry.sha256} |`);
  }
  lines.push(
    "",
    `License: ${LICENSE_URL}`,
    "",
    "Images are used only for editorial/collection presentation, not as exact product representations.",
    "",
  );
  await writeFile(path.join(ROOT, "docs/ASSET_LICENSES.md"), lines.join("\n"));
  console.log(`Generated ${manifest.length} licensed editorial images`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
