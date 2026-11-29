-- Reconcile legacy values before adding constraints. Invalid slots were never meaningful;
-- for duplicate active slots, the most recently updated category wins deterministically.
UPDATE "categories"
SET "homeSortOrder" = NULL, "updatedAt" = CURRENT_TIMESTAMP
WHERE "homeSortOrder" IS NOT NULL AND "homeSortOrder" NOT IN (1, 2);

WITH "ranked_home_slots" AS (
  SELECT "id", ROW_NUMBER() OVER (
    PARTITION BY "homeSortOrder"
    ORDER BY "updatedAt" DESC, "createdAt" DESC, "id" DESC
  ) AS "slotRank"
  FROM "categories"
  WHERE "isActive" = TRUE AND "homeSortOrder" IS NOT NULL
)
UPDATE "categories" AS c
SET "homeSortOrder" = NULL, "updatedAt" = CURRENT_TIMESTAMP
FROM "ranked_home_slots" AS r
WHERE c."id" = r."id" AND r."slotRank" > 1;

-- The homepage renders exactly two slots. Reject invisible slots and active collisions.
ALTER TABLE "categories"
ADD CONSTRAINT "categories_home_sort_order_check"
CHECK ("homeSortOrder" IS NULL OR "homeSortOrder" IN (1, 2));

CREATE UNIQUE INDEX "categories_active_home_slot_key"
ON "categories" ("homeSortOrder")
WHERE "isActive" = true AND "homeSortOrder" IS NOT NULL;
