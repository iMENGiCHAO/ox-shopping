// 基础无障碍扫描：img alt / 可交互元素可访问名 / 表单标签 / h1 / html lang
import { chromium } from "@playwright/test";
const BASE = process.env.QA_BASE || "http://localhost:3000";
const routes = [
  "/",
  "/collections",
  "/products",
  "/cart",
  "/search",
  "/auth/login",
  "/pages/faqs",
  "/policies/privacy",
];

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
let failureCount = 0;
let issueCount = 0;

try {
  const response = await page.request.get(`${BASE}/api/products?pageSize=50`);
  const body = await response.json();
  const rows = body?.data ?? [];
  const slug = rows.find((product) => (product.stock ?? 0) > 0)?.slug ?? rows[0]?.slug;
  if (!slug) throw new Error("No product available for accessibility coverage");
  routes.splice(3, 0, `/products/${slug}`);
} catch (error) {
  failureCount++;
  console.log(`product seed FAIL ${String(error).slice(0, 100)}`);
}

for (const r of routes) {
  try {
    const response = await page.goto(BASE + r, { waitUntil: "domcontentloaded", timeout: 90000 });
    if (!response || response.status() >= 400) {
      throw new Error(`Unexpected HTTP ${response?.status() ?? "no response"}`);
    }
    await page.waitForTimeout(1500);
    const res = await page.evaluate(() => {
      const out = { imgNoAlt: [], btnNoName: [], inputNoLabel: [], h1: 0, lang: "" };
      out.lang = document.documentElement.getAttribute("lang") || "(none)";
      out.h1 = document.querySelectorAll("h1").length;
      for (const img of document.querySelectorAll("img")) {
        if (!img.hasAttribute("alt"))
          out.imgNoAlt.push(img.getAttribute("src")?.slice(0, 60) || "?");
      }
      for (const b of document.querySelectorAll("button")) {
        const name =
          (b.textContent || "").trim() ||
          b.getAttribute("aria-label") ||
          b.getAttribute("title") ||
          "";
        if (!name) out.btnNoName.push((b.className || "").slice(0, 50));
      }
      for (const i of document.querySelectorAll("input, textarea, select")) {
        const id = i.getAttribute("id");
        const labelled =
          (id && document.querySelector(`label[for="${id}"]`)) ||
          i.getAttribute("aria-label") ||
          i.getAttribute("aria-labelledby") ||
          i.closest("label");
        if (!labelled && i.getAttribute("type") !== "hidden")
          out.inputNoLabel.push(i.getAttribute("name") || i.getAttribute("type") || "?");
      }
      return out;
    });
    const issues =
      res.imgNoAlt.length + res.btnNoName.length + res.inputNoLabel.length + (res.h1 > 1 ? 1 : 0);
    issueCount += issues;
    console.log(
      `${r.padEnd(48)} lang=${res.lang.padEnd(6)} h1=${res.h1} img无alt=${res.imgNoAlt.length} 按钮无名=${res.btnNoName.length} 表单无标签=${res.inputNoLabel.length} ${issues ? "⚠️" : "✅"}`,
    );
    if (res.imgNoAlt.length) console.log("   img:", res.imgNoAlt.slice(0, 3).join(", "));
    if (res.btnNoName.length) console.log("   btn:", res.btnNoName.slice(0, 3).join(" | "));
    if (res.inputNoLabel.length) console.log("   表单:", res.inputNoLabel.slice(0, 5).join(", "));
  } catch (e) {
    failureCount++;
    console.log(`${r} FAIL ${String(e).slice(0, 70)}`);
  }
}
await browser.close();
if (failureCount > 0 || issueCount > 0) process.exitCode = 1;
