-- Replace only known demo image mappings. Custom merchant-managed assets remain untouched.
UPDATE "categories"
SET "image" = '/images/reference/home-ox-collection.jpg', "updatedAt" = CURRENT_TIMESTAMP
WHERE "slug" = 'ox-collection'
  AND "image" = '/images/products/ox-core-crewneck/1.webp';

UPDATE "categories"
SET "image" = '/images/reference/home-ox-essentials-collection.jpg', "updatedAt" = CURRENT_TIMESTAMP
WHERE "slug" = 'ox-essentials-collection'
  AND "image" = '/images/products/ox-rugby-shirt/1.webp';

UPDATE "categories"
SET "bannerImage" = '/images/reference/ox-collection-landing.png', "updatedAt" = CURRENT_TIMESTAMP
WHERE "slug" = 'ox-collection'
  AND "bannerImage" = '/images/editorial/banner-ox-collection.webp';
