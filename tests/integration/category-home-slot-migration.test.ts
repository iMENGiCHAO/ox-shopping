import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { prisma } from "@/lib/prisma";

describe("legacy homepage slot migration", () => {
  it("reconciles invalid and duplicate active slots before adding constraints", async () => {
    const sql = readFileSync(
      "prisma/migrations/20261129050000_category_home_slot_integrity/migration.sql",
      "utf8",
    );
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`CREATE TEMP TABLE "categories" (
        id TEXT PRIMARY KEY,
        slug TEXT,
        "homeSortOrder" INTEGER,
        "isActive" BOOLEAN NOT NULL,
        "createdAt" TIMESTAMP NOT NULL,
        "updatedAt" TIMESTAMP NOT NULL
      ) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "categories" VALUES
        ('old-a', 'old-a', 1, TRUE, '2020-01-01', '2020-01-01'),
        ('new-b', 'new-b', 1, TRUE, '2020-01-01', '2026-01-01'),
        ('slot2', 'slot2', 2, TRUE, '2020-01-01', '2020-01-01'),
        ('third', 'third', 3, TRUE, '2020-01-01', '2020-01-01'),
        ('inactive', 'inactive', 1, FALSE, '2020-01-01', '2020-01-01')`;
      for (const statement of sql
        .split(/;\s*(?:\n|$)/)
        .map((part) => part.trim())
        .filter(Boolean)) {
        await tx.$executeRawUnsafe(statement);
      }
      const rows = await tx.$queryRaw<{ id: string; homeSortOrder: number | null }[]>`
        SELECT id, "homeSortOrder" FROM "categories" ORDER BY id
      `;
      expect(rows).toEqual([
        { id: "inactive", homeSortOrder: 1 },
        { id: "new-b", homeSortOrder: 1 },
        { id: "old-a", homeSortOrder: null },
        { id: "slot2", homeSortOrder: 2 },
        { id: "third", homeSortOrder: null },
      ]);
    });
  });
});
