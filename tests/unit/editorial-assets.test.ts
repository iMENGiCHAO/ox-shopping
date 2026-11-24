import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

const manifestPath = "public/images/editorial/manifest.json";

describe("licensed editorial assets", () => {
  it("records at least four licensed images with local optimized files and hashes", async () => {
    expect(existsSync(manifestPath)).toBe(true);
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Array<{
      id: string;
      author: string;
      sourceUrl: string;
      licenseUrl: string;
      sha256: string;
      usage: string;
      files: Array<{ path: string; width: number; height: number; bytes: number }>;
    }>;
    expect(manifest.length).toBeGreaterThanOrEqual(4);
    for (const entry of manifest) {
      expect(entry.author.length).toBeGreaterThan(0);
      expect(entry.sourceUrl.startsWith("https://unsplash.com/")).toBe(true);
      expect(entry.licenseUrl).toContain("unsplash.com");
      expect(entry.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(entry.files.length).toBeGreaterThanOrEqual(2);
      for (const file of entry.files) {
        const localPath = path.join("public", file.path);
        expect(existsSync(localPath)).toBe(true);
        const metadata = await sharp(localPath).metadata();
        expect(metadata.width).toBe(file.width);
        expect(metadata.height).toBe(file.height);
        expect(statSync(localPath).size).toBe(file.bytes);
        if (entry.usage === "hero") expect(file.bytes).toBeLessThanOrEqual(200 * 1024);
      }
    }
  });
});
