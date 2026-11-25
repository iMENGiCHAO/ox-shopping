import { listCategoryTree, listProducts } from "@/server/services/product.service";
import { EditorialHome } from "@/components/shop/editorial-home";
import { selectEditorialContent } from "@/components/shop/editorial-content";
import { getLang } from "@/lib/shop-i18n-server";
import { getSiteSettings, pickLang } from "@/server/services/settings.service";
import { brandFallback, env } from "@/lib/env";
import { safeJsonLd } from "@/lib/utils";
import { OFFICIAL_LISTING_EXCLUDE_SLUGS } from "@/lib/catalog";

/** Editorial home — DB-backed collections and newest products, no hardcoded catalog. */
export default async function HomePage() {
  const [categories, { rows }, lang] = await Promise.all([
    listCategoryTree(),
    listProducts({ sort: "newest", page: 1, pageSize: 100, excludeSlugs: OFFICIAL_LISTING_EXCLUDE_SLUGS }),
    getLang(),
  ]);
  const editorial = selectEditorialContent(rows, categories);
  const settings = await getSiteSettings();
  const orgName = pickLang(settings.siteName, lang).trim() || brandFallback;
  const siteUrl = env.SITE_URL.replace(/\/$/, "");
  const logoSrc = settings.siteLogoUrl || "/images/brand/favicon.png";

  return (
    <>
      {/* 页面唯一 h1 由 EditorialHome 的编辑 Hero 提供（qa-a11y 要求 h1 ≤ 1）；
          品牌名经 JSON-LD Organization 与页头 Logo 承载，不再重复 sr-only h1。 */}
      <EditorialHome {...editorial} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd([
            { "@context": "https://schema.org", "@type": "Organization", name: orgName, url: siteUrl, logo: `${siteUrl}${logoSrc}` },
            {
              "@context": "https://schema.org",
              "@type": "WebSite",
              name: orgName,
              url: siteUrl,
              potentialAction: {
                "@type": "SearchAction",
                target: `${siteUrl}/products?q={search_term_string}`,
                "query-input": "required name=search_term_string",
              },
            },
          ]),
        }}
      />
    </>
  );
}
