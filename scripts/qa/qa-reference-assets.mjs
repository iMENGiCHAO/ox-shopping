import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { gotoRequired } from "./lib/navigation.mjs";

const BASE = (process.env.QA_BASE || "http://localhost:3000").replace(/\/$/, "");
const REFERENCE = (process.env.REFERENCE_BASE || "https://shop.x.com").replace(/\/$/, "");
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();

async function wideImages(url, collection = false) {
  await gotoRequired(page, url, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForTimeout(3000);
  return page.evaluate(
    (collection) =>
      [...document.querySelectorAll("main img")]
        .map((img) => {
          const rect = img.getBoundingClientRect();
          return {
            src: img.currentSrc,
            complete: img.complete,
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
            fit: getComputedStyle(img).objectFit,
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          };
        })
        .filter((img) =>
          collection ? img.y < 600 && img.width > 1000 : img.y < 600 && img.width > 500,
        ),
    collection,
  );
}

const referenceHome = await wideImages(`${REFERENCE}/`);
const localHome = await wideImages(`${BASE}/`);
const referenceX = await wideImages(`${REFERENCE}/collections/x-collection`, true);
const localX = await wideImages(`${BASE}/collections/ox-collection`, true);
const referenceXai = await wideImages(`${REFERENCE}/collections/xai-collection`, true);
const localXai = await wideImages(`${BASE}/collections/ox-essentials-collection`, true);
const checks = [];

function imageCheck(slot, reference, local, sourceName, localName) {
  const decoded = decodeURIComponent(local?.src ?? "");
  const ok = Boolean(
    reference &&
    local &&
    reference.src.includes(sourceName) &&
    decoded.includes(localName) &&
    local.complete &&
    local.naturalWidth > 0 &&
    local.naturalHeight > 0 &&
    local.fit === "cover" &&
    Math.abs(reference.width - local.width) <= 2 &&
    Math.abs(reference.height - local.height) <= 2 &&
    Math.abs(reference.x - local.x) <= 2 &&
    Math.abs(reference.y - local.y) <= 2,
  );
  checks.push({ slot, ok, reference, local, expectedSource: sourceName, expectedLocal: localName });
}

imageCheck("home-left", referenceHome[0], localHome[0], "X_Model_v4.jpg", "home-ox-collection.jpg");
imageCheck(
  "home-right",
  referenceHome[1],
  localHome[1],
  "xAI_Model.png",
  "home-ox-essentials-collection.jpg",
);
imageCheck(
  "x-collection-banner",
  referenceX[0],
  localX[0],
  "X_Brand_Merchstore_Landingpage-Crop.png",
  "ox-collection-landing.png",
);
imageCheck(
  "xai-collection-banner",
  referenceXai[0],
  localXai[0],
  "Rectangle_9.png",
  "ox-essentials-landing.png",
);

for (const [slug, title] of [
  ["mens", "Mens"],
  ["womens", "Womens"],
]) {
  const reference = await wideImages(`${REFERENCE}/collections/${slug}`, true);
  const local = await wideImages(`${BASE}/collections/${slug}`, true);
  const headings = await page.locator("main h1").allTextContents();
  const ok =
    reference.length === 0 && local.length === 0 && headings.length === 1 && headings[0] === title;
  checks.push({
    slot: `${slug}-no-banner`,
    ok,
    reference,
    local,
    headings,
    expectedHeading: title,
  });
}

await browser.close();
writeFileSync("/tmp/ox-reference-verification.json", JSON.stringify({ checks }, null, 2));
for (const check of checks) console.log(`${check.ok ? "PASS" : "FAIL"} ${check.slot}`);
if (checks.some((check) => !check.ok)) process.exitCode = 1;
