-- Replace only the old demo xAI-equivalent banner; custom merchant assets are untouched.
UPDATE "categories"
SET "bannerImage" = '/images/reference/ox-essentials-landing.png', "updatedAt" = CURRENT_TIMESTAMP
WHERE "slug" = 'ox-essentials-collection'
  AND "bannerImage" = '/images/editorial/banner-ox-essentials-collection.webp';
