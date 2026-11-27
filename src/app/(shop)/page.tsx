import { listProducts } from "@/server/services/product.service";
import { ProductCard } from "@/components/shop/product-card";
import { ProductGrid } from "@/components/shop/product-grid";
import { toCardData } from "@/components/shop/types";
import { getLang, getT } from "@/lib/shop-i18n-server";
import { getSiteSettings, pickLang } from "@/server/services/settings.service";
import { brandFallback, env } from "@/lib/env";
import { safeJsonLd } from "@/lib/utils";
import { OFFICIAL_LISTING_EXCLUDE_SLUGS } from "@/lib/catalog";

/**
 * 首页 —— 对齐 shop.x.com（2026-11-27 大爷最终参照物，项目复刻母站）。
 * 原站实测：h1 品牌名 30px/700、居中「All Products」、正方形实物图网格，
 * 无 hero/marquee/贴纸等任何发明元素。数据继续取 DB newest，不虚构内容。
 */
export default async function HomePage() {
  const [{ rows }, lang, t] = await Promise.all([
    listProducts({ sort: "newest", page: 1, pageSize: 100, excludeSlugs: OFFICIAL_LISTING_EXCLUDE_SLUGS }),
    getLang(),
    getT(),
  ]);
  const settings = await getSiteSettings();
  const orgName = pickLang(settings.siteName, lang).trim() || brandFallback;
  const siteUrl = env.SITE_URL.replace(/\/$/, "");
  const logoSrc = settings.siteLogoUrl || "/images/brand/favicon.png";

  return (
    <div className="pb-16">
      <section className="pt-[var(--plp-head-pt)] text-center">
        <div className="shell plp-shell">
          {/* 唯一 h1 = 品牌名（原站 SpaceXAI Shop 对应 Ox Shopping） */}
          <h1 className="text-[length:var(--plp-title-size)] font-bold leading-tight text-foreground">{orgName}</h1>
          <h2 className="mt-2 text-base font-normal text-foreground/70">{t("All Products")}</h2>
        </div>
      </section>
      <div className="shell plp-shell mt-[var(--plp-head-pt)]">
        <ProductGrid>
          {rows.map((product) => (
            <ProductCard key={product.id} product={toCardData(product)} />
          ))}
        </ProductGrid>
      </div>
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
    </div>
  );
}
