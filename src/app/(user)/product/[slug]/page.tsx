import type { Metadata } from "next";
import { cache } from "react";
import { getCategoryBySlugOrId, getProdcutInfoBySlug } from "@/lib";
import { notFound } from "next/navigation";
import ProductInformation from "./ProductInformation";
import Breadcrumbs from "@/components/Breadcrumbs";
import { convertS3ToImageKit } from "@/src/hepler/convertS3toImagekit";

export const dynamic = "force-dynamic";

const loadProduct = cache(getProdcutInfoBySlug);
type ProductPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ variant?: string }>;
};

export async function generateMetadata({ params, searchParams }: ProductPageProps): Promise<Metadata> {
  const [{ slug }, { variant }] = await Promise.all([params, searchParams]);
  const [product] = await loadProduct(slug);
  const selected = variant
    ? product?.variants.find((item) => item.id === variant)
    : product?.variants[0];

  if (!product || product.isArchived || !selected) {
    return {
      title: "Product unavailable",
      robots: { index: false, follow: false },
      openGraph: { images: [] },
      twitter: { images: [] },
    };
  }

  const siteUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://www.hausofprivae.com";
  const canonical = new URL(`/product/${encodeURIComponent(product.slug)}/`, siteUrl).href;
  const shareUrl = new URL(canonical);
  if (variant) shareUrl.searchParams.set("variant", selected.id);

  const imageSrc = convertS3ToImageKit(selected.bannerImage);
  const isLocalImage = imageSrc.startsWith("/") &&
    !imageSrc.startsWith("/haus-of-privae/") && !imageSrc.startsWith("/tr:");
  const imageUrl = isLocalImage
    ? new URL(imageSrc, siteUrl).href
    : new URL(imageSrc.startsWith("/") ? `https://ik.imagekit.io/hop${imageSrc}` : imageSrc).href;
  const name = product.name || "Privae garment";
  const title = `${name} | Haus of Privae`;
  const description = product.description?.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) ||
    `Discover ${name}, crafted with care by Haus of Privae.`;
  const images = [{ url: imageUrl, alt: name }];

  return {
    title: name,
    description,
    alternates: { canonical },
    openGraph: {
      title, description, url: shareUrl.href, siteName: "Haus of Privae", type: "website", images,
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

const Page = async ({
  params,
  searchParams,
}: ProductPageProps) => {
  const productSlug = (await params).slug;
  if (!productSlug) return <div>no product found</div>;
  const productData = await loadProduct(productSlug);
  const currentProduct = productData?.[0];
  if (!currentProduct) {
    return (
      <>
        <Breadcrumbs
          items={[
            { label: "Product", href: "/product" },
            { label: "Product unavailable" },
          ]}
        />
        <div className="container mx-auto px-4 py-24 text-center">
          <p className="eyebrow mb-3">Product</p>
          <h1 className="font-heading text-4xl md:text-5xl text-foreground mb-4">
            Product Not Found
          </h1>
          <p className="font-body text-sm text-muted-foreground">
            This piece may no longer be available.
          </p>
        </div>
      </>
    );
  }
  const requestedVariant = (await searchParams).variant;
  const selected = requestedVariant
    ? currentProduct.variants.find((variant) => variant.id === requestedVariant)
    : currentProduct.variants[0];
  if (!selected || currentProduct.isArchived) notFound();
  const primaryCategory = currentProduct.categoryId1
    ? await getCategoryBySlugOrId(currentProduct.categoryId1)
    : null;
  const productCategory = primaryCategory ?? (currentProduct.categoryId2
    ? await getCategoryBySlugOrId(currentProduct.categoryId2)
    : null);
  const safeProductData = {
    ...currentProduct,
    variantId: selected.id,
    bannerImage: selected.bannerImage,
    images: [
      selected.bannerImage,
      ...(selected.images ?? []).filter(
        (image) => image !== selected.bannerImage,
      ),
    ],
  };

  return (
    <>
      <Breadcrumbs
        items={[
          {
            label: productCategory?.name || "Category",
            href: productCategory
              ? `/category/${productCategory.slug || productCategory.id}`
              : "/category",
          },
          { label: currentProduct.name || "Product" },
        ]}
      />
      <div className="container mx-auto px-6">
        <ProductInformation key={selected.id} productData={safeProductData} />
      </div>
    </>
  );
};
export default Page;
