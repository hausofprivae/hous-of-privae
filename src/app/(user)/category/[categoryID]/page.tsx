// import { ProductCard } from "@/components/ProductCard";
import ProductCard from "@/components/ProductCard";
import Link from "next/link";
import { permanentRedirect } from "next/navigation";
import { isNewArrivalCategory } from "@/lib/newArrivals";
import Breadcrumbs from "@/components/Breadcrumbs";
import { getCategoryBySlugOrId, getProductByCategory } from "@/lib";

const Page = async ({ params }: { params: any }) => {
  const categorySlug = (await params).categoryID;
  if (isNewArrivalCategory({ slug: categorySlug }))
    permanentRedirect("/new-arrivals");
  const category = await getCategoryBySlugOrId(categorySlug);
  if (category && isNewArrivalCategory(category))
    permanentRedirect("/new-arrivals");
  const productsData = category?.id
    ? await getProductByCategory(category.id)
    : [];
  const breadcrumb = (
    <Breadcrumbs
      items={[
        { label: "Category", href: "/category" },
        { label: category?.name || "Category unavailable" },
      ]}
    />
  );

  if (!productsData || productsData.length === 0)
    return (
      <>
        {breadcrumb}
        <div className="container mx-auto px-4 py-24 text-center">
          <p className="eyebrow mb-3">Collections</p>
          <h1 className="font-heading text-4xl md:text-5xl text-foreground mb-4">
            No Products Found
          </h1>
          <p className="font-body text-sm text-muted-foreground">
            This edit is being prepared by the atelier.
          </p>
        </div>
      </>
    );
  return (
    <>
      {breadcrumb}
      <div className="pt-6 pb-14 md:pt-10 md:pb-20 px-4">
        <div className="text-center mb-12 md:mb-16">
          <p className="eyebrow mb-3">Shop by category</p>
          <h1 className="font-heading text-4xl md:text-6xl text-foreground heading-rule">
            {category?.name ?? "Collection"}
          </h1>
          <p className="font-body font-light text-base md:text-lg text-muted-foreground mt-6">
            For your milestone moments
          </p>
        </div>
        <div className="text-center mb-10 md:mb-12">
          <div className="section-rule mb-2" aria-hidden="true" />
          <h2 className="font-heading text-3xl md:text-5xl text-foreground">
            Every piece
          </h2>
        </div>
        <div className="container gap-y-16 w-full mx-auto grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
          {productsData.map((item, idx) => {
            return (
              <ProductCard
                className=" w-full lg:w-full"
                product={item}
                key={item.variantId ?? item.id}
              />
            );
          })}
        </div>
        <div className="mt-14 md:mt-16 text-center">
          <Link
            href="/collection"
            className="inline-block border-b border-primary/40 pb-1 font-body font-light text-xs tracking-[0.3em] uppercase text-foreground transition-colors hover:text-primary hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
          >
            Browse Collections
          </Link>
        </div>
      </div>
    </>
  );
};

export default Page;
