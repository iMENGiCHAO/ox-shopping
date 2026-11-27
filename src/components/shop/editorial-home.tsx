import Image from "next/image";
import Link from "next/link";
import { EditorialReveal } from "@/components/shop/editorial-reveal";
import { ProductCard } from "@/components/shop/product-card";
import { ProductGrid } from "@/components/shop/product-grid";
import { toCardData } from "@/components/shop/types";
import { pickName } from "@/lib/shop-i18n";
import { getLang, getT } from "@/lib/shop-i18n-server";

interface HomeCategory {
  slug: string;
  name: string;
  nameEn?: string | null;
  image: string | null;
}

interface HomeProduct {
  id: string;
  slug: string;
  name: string;
  nameEn?: string | null;
  createdAt: Date;
  images: unknown;
  attributes?: unknown;
  description?: string | null;
  price: unknown;
  compareAtPrice?: unknown;
  stock: number;
  status: string;
  isPresale: boolean;
  isNew: boolean;
  isHot: boolean;
  soldCount: number;
  specStock?: unknown;
  variants?: unknown;
}

export async function EditorialHome({
  featured,
  collections,
  heroImage,
}: {
  featured: HomeProduct[];
  collections: HomeCategory[];
  heroImage: string;
}) {
  const [t, lang] = await Promise.all([getT(), getLang()]);
  return (
    <div className="editorial-home" data-editorial-home>
      <section className="editorial-hero" aria-labelledby="editorial-hero-title">
        <div className="editorial-hero-media">
          <Image
            src={heroImage}
            alt={t("Editorial collection of minimalist apparel")}
            fill
            priority
            sizes="(max-width: 767px) 100vw, 58vw"
          />
        </div>
        <div className="editorial-hero-copy">
          <span className="editorial-sticker" aria-hidden="true">New Drop · 2026</span>
          <p className="editorial-eyebrow">{t("The Ox Edit")}</p>
          <h1 id="editorial-hero-title" className="editorial-display">
            {t("Considered essentials.")}
            <span>{t("Quietly made for every day.")}</span>
          </h1>
          <p className="editorial-hero-intro">{t("Minimal form. Useful details. A quieter way to choose well.")}</p>
          <Link href="/collections/all" className="editorial-primary-link">
            {t("Explore the collection")}
            <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </section>

      {/* 品牌 marquee 带：获奖排版驱动的标志元素。装饰性 aria-hidden，
          轨道内容复制两份实现无缝循环，reduced-motion 静止（见 CSS）。 */}
      <div className="editorial-marquee" aria-hidden="true">
        <div className="editorial-marquee-track">
          {[0, 1].map((copy) => (
            <span key={copy} className="editorial-marquee-group">
              {["Ox Shopping", "Considered essentials", "Quiet design", "The Ox Edit"].map((word) => (
                <span key={word} className="editorial-marquee-item">
                  {word}
                  <span className="editorial-marquee-dot">·</span>
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>

      {collections.length > 0 ? (
        <section className="editorial-collections" aria-label={t("Shop collection")} data-testid="editorial-collections">
          {collections.map((category, index) => (
            <EditorialReveal key={category.slug} delay={index * 120}>
            <Link href={`/collections/${category.slug}`} className="editorial-collection-card">
              <div className="editorial-collection-media">
                {category.image ? (
                  <Image
                    src={category.image}
                    alt={`${pickName(category.name, category.nameEn ?? null, lang)} — ${t("Collection editorial image")}`}
                    fill
                    sizes="(max-width: 767px) 100vw, 50vw"
                  />
                ) : (
                  /* 分类缺图：中性编辑块（画布底+发丝线），绝不用固定氛围图冒充该分类。 */
                  <span className="editorial-collection-empty" aria-hidden="true" />
                )}
              </div>
              <div className="editorial-collection-caption">
                <p className="editorial-eyebrow">0{index + 1} / {t("Shop collection")}</p>
                <h2>{pickName(category.name, category.nameEn ?? null, lang)}</h2>
                <span className="editorial-text-link">{t("Shop collection")} ↗</span>
              </div>
            </Link>
            </EditorialReveal>
          ))}
        </section>
      ) : null}

      <section className="editorial-featured" aria-labelledby="editorial-featured-title">
        <header className="editorial-section-header">
          <div>
            <p className="editorial-eyebrow">{t("The Ox Edit")}</p>
            <h2 id="editorial-featured-title">{t("Featured products")}</h2>
          </div>
          <Link href="/collections/all" className="editorial-text-link">
            {t("View all products")} ↗
          </Link>
        </header>
        <ProductGrid variant="home">
          {featured.map((product, index) => (
            <EditorialReveal key={product.id} delay={index * 100}>
              <ProductCard product={toCardData(product)} />
            </EditorialReveal>
          ))}
        </ProductGrid>
      </section>

      <section className="editorial-principles" aria-label={t("Our principles")}>
        <EditorialReveal>
        <p className="editorial-eyebrow">{t("Our principles")}</p>
        <div className="editorial-principles-grid">
          <h2>{t("Less noise. Better essentials.")}</h2>
          <div>
            <h3>{t("Thoughtful materials")}</h3>
            <p>{t("Chosen for daily use, not for show.")}</p>
          </div>
          <div>
            <h3>{t("Quiet design")}</h3>
            <p>{t("Useful forms, honest details and no unnecessary decoration.")}</p>
          </div>
        </div>
        </EditorialReveal>
      </section>
    </div>
  );
}
