-- Mens and Womens have no hero on the current reference site. Clear only old demo banners.
UPDATE "categories"
SET "bannerImage" = NULL, "updatedAt" = CURRENT_TIMESTAMP
WHERE ("slug" = 'mens' AND "bannerImage" = '/images/editorial/banner-mens.webp')
   OR ("slug" = 'womens' AND "bannerImage" = '/images/editorial/banner-womens.webp');
