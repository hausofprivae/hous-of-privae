"use client";
import type { ProductRecord } from "@/lib/productAdapter";
import { productHref } from "@/lib/productAdapter";
import { priceForSelection } from "@/lib/productPricing";
import { motion } from "motion/react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import { Separator } from "@/components/ui/separator";
import { Toaster } from "@/components/ui/sonner";
import { TInfoCircle } from "@/lib/icons";
import { userWishlistStore, useStore } from "@/src/hepler/store/zustand";
import { useIsMobile } from "@/src/hooks/use-mobile";
import { CartProduct } from "@/types";
import Autoplay from "embla-carousel-autoplay";
import Image from "next/image";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  IconBrandFacebook,
  IconBrandPinterest,
  IconBrandTelegram,
  IconBrandWhatsapp,
  IconBrandX,
} from "@tabler/icons-react";
import { convertS3ToImageKit, formatNumberWithCommas } from "@/src/hepler";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Copy,
  Link2,
  Mail,
  Heart,
  MessageCircle,
  Minus,
  Plus,
  Share2Icon,
  Trash2,
  Truck,
  Globe,
  RotateCcw,
} from "lucide-react";
import { ButtonGroup, ButtonGroupText } from "@/components/ui/button-group";
import { Button } from "@/components/ui/button";
import SizeGuideSheet from "@/components/sizeChartSheet";
import { useCurrency } from "@/contextCurrencyContext";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import DeliveryEstimateLookup from "@/components/DeliveryEstimateLookup";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const isLocalPublicImage = (src: string) =>
  src.startsWith("/") &&
  !src.startsWith("/haus-of-privae/") &&
  !src.startsWith("/tr:");

const productImageSrc = (src?: string | null) => convertS3ToImageKit(src);

const ZoomableImage = ({ mainImage }: { mainImage: string }) => {
  const [position, setPosition] = useState({ x: 50, y: 50 });
  const [showMagnifier, setShowMagnifier] = useState(false);
  const imageSrc = productImageSrc(mainImage);
  const unoptimized = isLocalPublicImage(imageSrc);

  return (
    <div
      className="w-full aspect-[3/4] bg-neutral-50 relative overflow-hidden cursor-crosshair"
      onMouseEnter={() => setShowMagnifier(true)}
      onMouseLeave={() => setShowMagnifier(false)}
      onMouseMove={(e) => {
        const { left, top, width, height } =
          e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - left) / width) * 100;
        const y = ((e.clientY - top) / height) * 100;
        setPosition({ x, y });
      }}
    >
      <Image
        className="object-contain block"
        src={imageSrc}
        alt="Main Product Image"
        fill
        sizes="(min-width: 768px) 42vw, 100vw"
        priority
        unoptimized={unoptimized}
      />
      {showMagnifier && (
        <div className="absolute inset-0 z-10 pointer-events-none bg-white overflow-hidden">
          <div
            className="w-full h-full relative"
            style={{
              transformOrigin: `${position.x}% ${position.y}%`,
              transform: "scale(2.5)",
            }}
          >
            <Image
              className="object-cover"
              src={imageSrc}
              alt="Zoomed Product Image"
              fill
              priority
              unoptimized={unoptimized}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default function ProductInformation({ productData }: any) {
  const { images = [], bannerImage, ...productDetails } = productData;
  const galleryImages =
    images.length > 0 ? images : [bannerImage].filter(Boolean);

  const [isPageLoaded, setIsPageLoaded] = useState(false);
  const [mainImage, setMainImage] = useState<string>(galleryImages[0]);

  useEffect(() => {
    setIsPageLoaded(true);
  }, []);

  useEffect(() => {
    if (galleryImages.length > 0) {
      setMainImage(galleryImages[0]);
    } else if (bannerImage) {
      setMainImage(bannerImage);
    }
  }, [galleryImages, bannerImage]);

  const isMobile = useIsMobile();

  return (
    <>
      <div className="  grid grid-cols-12 gap-6">
        {/* Left Side - Images */}

        {isPageLoaded ? (
          !isMobile ? (
            <div className=" col-span-12 w-full md:col-span-5 flex flex-col gap-4">
              {/* Main Image */}
              {mainImage && <ZoomableImage mainImage={mainImage} />}

              {/* Thumbnail Images */}
              <div className="flex w-full flex-wrap gap-3">
                {galleryImages.map((image: string, idx: number) => {
                  const thumbSrc = productImageSrc(image);
                  return (
                    <button
                      key={idx}
                      onClick={() => setMainImage(image)}
                      className={`shrink-0 border-2 transition-all ${
                        mainImage === image
                          ? "border-neutral-800"
                          : "border-transparent hover:border-gray-300"
                      }`}
                    >
                      <Image
                        className="w-20 md:w-24 lg:w-28 aspect-[3/4] object-cover"
                        src={thumbSrc}
                        alt={`Thumbnail ${idx + 1}`}
                        width={100}
                        height={134}
                        priority
                        unoptimized={isLocalPublicImage(thumbSrc)}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className=" col-span-12">
              <Carousel
                plugins={[
                  Autoplay({
                    delay: 2000,
                  }),
                ]}
              >
                <CarouselContent>
                  {galleryImages.map((image: string, idx: number) => {
                    const slideSrc = productImageSrc(image);
                    return (
                      <CarouselItem key={idx}>
                        <Image
                          className="w-full aspect-[3/4] object-contain bg-neutral-50"
                          src={slideSrc}
                          alt={`Image ${idx + 1}`}
                          width={800}
                          height={1067}
                          priority
                          unoptimized={isLocalPublicImage(slideSrc)}
                        />
                      </CarouselItem>
                    );
                  })}
                </CarouselContent>
                <CarouselNext className=" right-5 " />
                <CarouselPrevious className=" left-6" />
              </Carousel>
              <div className=" flex overflow-x-auto gap-3 p-3">
                {galleryImages.map((image: string, idx: number) => {
                  const thumbSrc = productImageSrc(image);
                  return (
                    <Image
                      className="w-16 aspect-[3/4] object-cover"
                      src={thumbSrc}
                      alt={`Image ${idx + 1}`}
                      width={100}
                      height={134}
                      priority
                      unoptimized={isLocalPublicImage(thumbSrc)}
                    />
                  );
                })}
              </div>
            </div>
          )
        ) : null}

        {/* Right Side - Placeholder */}
        <div className="w-full p-4 md:p-6 xl:p-10 col-span-12 md:col-span-7">
          <ProductAbout productData={productData} />
        </div>
      </div>
    </>
  );
}

export type Product = ProductRecord;

const ProductAbout = ({ productData }: { productData: Product }) => {
  const { format } = useCurrency();
  const { addItemToStore, increaseQuantity, decreaseQuantity, productStore } =
    useStore();
  const { addItemToWishlist, productWishlist, removeItemFromWishlist } =
    userWishlistStore();
  const productColors = productData.variants;
  const orderedSizes = ["xs", "s", "m", "l", "xl", "xxl"].filter(
    (size) => productData.sizes?.includes(size),
  );
  const [selectedColor, setSelectedColor] = useState(
    productData.variants.find((variant) => variant.id === productData.variantId)
      ?.color ?? "",
  );
  const [selectedSize, setSelectedSize] = useState<string | null>(
    orderedSizes[0] ?? null,
  );
  const [selectedVariant, setSelectedVariant] = useState<
    "stitched" | "unstitched"
  >("stitched");
  const [shareOpen, setShareOpen] = useState(false);
  const [openAccordion, setOpenAccordion] = useState("");
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [notifySubmitting, setNotifySubmitting] = useState(false);
  const [notifyForm, setNotifyForm] = useState({
    name: "",
    email: "",
    phone: "",
  });
  const isInStock =
    !productData.isArchived &&
    productData.isInStoke !== false &&
    !!productData.variantId &&
    !!productData.sizes?.length;
  const isUnstitchedVariant = selectedVariant === "unstitched";
  const selectedCartSize = isUnstitchedVariant ? "" : selectedSize;
  const productUrl =
    typeof window === "undefined"
      ? `https://www.hausofprivae.com/product/${productData.slug}`
      : window.location.href;
  const shareText = `Have a look at ${productData.name} from Haus of Privae: ${productUrl}`;
  const encodedShareText = encodeURIComponent(shareText);
  const encodedProductUrl = encodeURIComponent(productUrl);
  const encodedShareDescription = encodeURIComponent(
    `Have a look at ${productData.name} from Haus of Privae`,
  );
  const shareImageSrc = productImageSrc(productData.bannerImage);
  const shareImageUrl = isLocalPublicImage(shareImageSrc)
    ? new URL(shareImageSrc, productUrl).href
    : shareImageSrc.startsWith("/")
      ? `https://ik.imagekit.io/hop${shareImageSrc}`
      : shareImageSrc;
  const socialShareOptions = [
    {
      label: "WhatsApp",
      Icon: IconBrandWhatsapp,
      iconClassName: "text-[#25d366]",
      href: `https://wa.me/?text=${encodedShareText}`,
    },
    {
      label: "Telegram",
      Icon: IconBrandTelegram,
      iconClassName: "text-[#229ed9]",
      href: `https://t.me/share/url?url=${encodedProductUrl}&text=${encodedShareDescription}`,
    },
    {
      label: "Email",
      Icon: Mail,
      iconClassName: "text-neutral-800",
      href: `mailto:?subject=${encodeURIComponent(productData.name ?? "Privae garment")}&body=${encodedShareText}`,
    },
    {
      label: "Facebook",
      Icon: IconBrandFacebook,
      iconClassName: "text-[#1877f2]",
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedProductUrl}`,
    },
    {
      label: "X",
      Icon: IconBrandX,
      iconClassName: "text-neutral-800",
      href: `https://twitter.com/intent/tweet?url=${encodedProductUrl}&text=${encodedShareDescription}`,
    },
    {
      label: "Pinterest",
      Icon: IconBrandPinterest,
      iconClassName: "text-[#e60023]",
      href: `https://www.pinterest.com/pin/create/button/?url=${encodedProductUrl}&media=${encodeURIComponent(shareImageUrl)}&description=${encodedShareDescription}`,
    },
  ];
  const conciergeMessage = encodeURIComponent(
    `Hi, I need help with ${productData.name}. Product link: ${productUrl}`,
  );
  const conciergeUrl = `https://wa.me/917023117408?text=${conciergeMessage}`;

  const router = useRouter();

  const handleAddToCart = () => {
    if (!isInStock) {
      setNotifyOpen(true);
      return;
    }

    if (selectedColor && (isUnstitchedVariant || selectedCartSize)) {
      const product: CartProduct = {
        id: productData.id,
        variantId: productData.variantId!,
        name: productData.name ?? "Privae garment",
        basePrice: getProdcutPrice(),
        isFullPrice: !(comparisonPrice && comparisonPrice > getProdcutPrice()),
        slug: productData.slug,
        quantity: 1,
        bannerImage: productData.bannerImage,
        size: selectedCartSize ?? "",
        color: selectedColor,
        variant: selectedVariant,
      };
      addItemToStore(product);
      toast.success("This product added to cart");
      return;
    }

    toast.error(
      isUnstitchedVariant
        ? "Please select a color"
        : "Please select color and size",
    );
  };

  const productExtraDetails = [
    {
      name: "care",
      value: productData.care,
      label: "Care",
    },
    {
      name: "style_note",
      value: productData.style_note,
      label: "Style Note",
    },
    {
      name: "customization",
      value: productData.customization,
      label: "Customization",
    },
    // {
    //   name: "model_height",
    //   value: productData.model_height,
    //   label: "Model Height",
    // },
  ];

  function removeWishlistHandler(id: string) {
    removeItemFromWishlist(id);
    toast.success("Removed from wishlist");
  }

  function addWishlistHandler(id: string) {
    addItemToWishlist(id);
    toast.success(`${productData.name} added to wishlist`);
  }

  function handleBackClick() {
    router.push("/");
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(productUrl);
      toast.success("Product link copied");
    } catch {
      toast.error("Could not copy link");
    }
  }

  async function handleNotifySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotifySubmitting(true);

    try {
      const response = await fetch("/api/stock-notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...notifyForm,
          productId: productData.id,
          productName: productData.name,
          productSku: productData.sku,
          productSlug: productData.slug,
          productUrl,
          size: selectedSize ?? "",
        }),
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          payload.message || "Could not submit stock alert request.",
        );
      }

      toast.success("We'll notify you when this piece is back in stock");
      setNotifyOpen(false);
      setNotifyForm({ name: "", email: "", phone: "" });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not submit stock alert request.",
      );
    } finally {
      setNotifySubmitting(false);
    }
  }

  function getProdcutPrice() {
    return (
      priceForSelection(
        productData.pricingConfig,
        selectedSize ?? "",
        selectedVariant,
      )?.basePrice ?? 0
    );
  }
  const comparisonPrice = priceForSelection(
    productData.pricingConfig,
    selectedSize ?? "",
    selectedVariant,
  )?.strikethroughPrice;

  return (
    <div className="flex flex-col gap-6 h-fit sticky top-16 text-neutral-800">
      <Toaster position="top-right" />

      {/* Header section */}
      <div>
        <div
          className={`text-xs font-semibold px-2 py-1 uppercase w-max mb-3 ${
            isInStock
              ? "bg-primary text-primary-foreground"
              : "bg-neutral-800 text-white"
          }`}
        >
          {productData.isNew ? "New" : isInStock ? "In stock" : "Out of Stock"}
        </div>
        <h1 className="text-3xl font-serif mb-1 text-neutral-800">
          {productData.name}
        </h1>
        <p className="text-xs text-neutral-400 uppercase tracking-widest mb-4">
          SKU: {productData.sku}
        </p>
        <p className="text-xl text-primary font-medium mb-4">
          {getProdcutPrice() > 0 ? format(getProdcutPrice()) : "Coming soon"}
          {comparisonPrice && comparisonPrice > getProdcutPrice() ? (
            <del className="ml-3 text-sm text-muted-foreground">
              {format(comparisonPrice)}
            </del>
          ) : null}
        </p>
        <p className="text-sm text-neutral-600 leading-relaxed">
          {productData.description ||
            "A whisper of lilac, drawn long and lit from within. Made to drift through unhurried evenings."}
        </p>
      </div>

      {/* Variant Selection */}
      <div className="space-y-3">
        <p className="text-xs font-semibold tracking-widest text-neutral-500 uppercase">
          Stitching
        </p>
        <div className="grid grid-cols-2 gap-0 border border-neutral-300">
          <button
            type="button"
            onClick={() => setSelectedVariant("stitched")}
            aria-pressed={selectedVariant === "stitched"}
            className={`py-3 text-xs tracking-widest uppercase font-medium transition-colors ${
              selectedVariant === "stitched"
                ? "bg-primary text-primary-foreground"
                : "bg-transparent text-neutral-500 hover:bg-primary/5"
            }`}
          >
            Stitched
          </button>
          <button
            type="button"
            onClick={() => setSelectedVariant("unstitched")}
            aria-pressed={selectedVariant === "unstitched"}
            className={`py-3 text-xs tracking-widest uppercase font-medium transition-colors ${
              selectedVariant === "unstitched"
                ? "bg-primary text-primary-foreground"
                : "bg-transparent text-neutral-500 hover:bg-primary/5"
            }`}
          >
            Unstitched
          </button>
        </div>
      </div>

      {/* Details Grid */}
      <div className="grid grid-cols-2 gap-y-4 gap-x-4 text-xs">
        <div>
          <p className="text-neutral-400 font-semibold tracking-widest uppercase mb-1">
            Fabric
          </p>
          <p className="text-neutral-600">
            {productData.fabric || "Pure Chanderi Silk"}
          </p>
        </div>
        <div>
          <p className="text-neutral-400 font-semibold tracking-widest uppercase mb-1">
            Color
          </p>
          {productColors.length > 0 ? (
            <div className="flex flex-col flex-wrap gap-2">
              {productColors.map((colorVariant) => (
                <button
                  type="button"
                  key={colorVariant.id}
                  onClick={() =>
                    router.push(
                      productHref({
                        slug: productData.slug,
                        variantId: colorVariant.id,
                      }),
                    )
                  }
                  className={`flex items-center gap-2 px-2 py-1 transition-colors ${
                    productData.variantId === colorVariant.id
                      ? " text-primary"
                      : "border-neutral-200 text-neutral-600 hover:border-neutral-400"
                  }`}
                  aria-label={`Select color ${colorVariant.color}`}
                >
                  {/* <span
                    className="size-6 border border-neutral-200"
                    style={{ backgroundColor: colorVariant.color }}
                  /> */}
                  <span className="text-xs">{colorVariant.color}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-neutral-600">As shown</p>
          )}
        </div>
        <div>
          <p className="text-neutral-400 font-semibold tracking-widest uppercase mb-1">
            Occasion
          </p>
          <p className="text-neutral-600">Festive, Pooja, Wedding Guest</p>
        </div>
        <div>
          <p className="text-neutral-400 font-semibold tracking-widest uppercase mb-1">
            Work
          </p>
          <p className="text-neutral-600">Hand Embroidery, Mirror Work</p>
        </div>
      </div>

      {!isUnstitchedVariant && (
        <>
          {/* Size Selection */}
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <p className="text-xs font-semibold tracking-widest text-neutral-500 uppercase">
                Select Size
              </p>
              <div className="flex  gap-3 text-xs text-primary">
                <Button asChild className="text-xs underline h-fit py-0" variant="link">
                  <Link href="/privae-fit/">Privae Fit</Link>
                </Button>
                {/* <span className="text-neutral-300">·</span> */}
                <SizeGuideSheet />
              </div>
            </div>
            <div className="flex gap-2 flex-wrap">
              {orderedSizes.map((size: string) => (
                <button
                  key={size}
                  onClick={() => setSelectedSize(size)}
                  className={`w-fit px-4 h-10 border text-xs font-medium uppercase transition hover:bg-primary hover:text-primary-foreground hover:border-primary ${
                    selectedSize === size
                      ? "border-primary text-primary"
                      : "border-neutral-200 text-neutral-600"
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          {/* Complimentary Fit Adjustment */}
          <div className="bg-[#fdfbf7] border border-[#eaddce] text-[#a68a61] text-xs py-3 px-4 flex items-center gap-2 uppercase tracking-wide">
            <span>✂</span> Complimentary fit adjustment · 5 days
          </div>
        </>
      )}

      {/* Add to Bag and Wishlist */}
      {(() => {
        const cartItem =
          (isUnstitchedVariant || selectedCartSize) && selectedColor
            ? productStore.find(
                (item) =>
                  item.id === productData.id &&
                  item.variantId === productData.variantId &&
                  item.size === selectedCartSize &&
                  item.color === selectedColor &&
                  (item.variant ?? "stitched") ===
                    (selectedVariant ?? "stitched"),
              )
            : undefined;

        return (
          <div className="flex gap-2">
            {!isInStock ? (
              <Button
                type="button"
                onClick={() => setNotifyOpen(true)}
                className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground h-12 rounded-none tracking-widest uppercase text-xs font-medium"
              >
                Notify Me
              </Button>
            ) : cartItem ? (
              <div className="flex-1 flex items-center justify-between border border-neutral-300 h-12 px-4 select-none">
                <button
                  type="button"
                  onClick={() => {
                    if (
                      (isUnstitchedVariant || selectedCartSize) &&
                      selectedColor
                    ) {
                      decreaseQuantity({
                        id: productData.id,
                        variantId: productData.variantId!,
                        size: selectedCartSize ?? "",
                        color: selectedColor,
                        variant: selectedVariant,
                      });
                    }
                  }}
                  className="p-1 hover:bg-neutral-100 transition-colors text-neutral-600 flex items-center justify-center rounded"
                  aria-label="Decrease quantity"
                >
                  {cartItem.quantity === 1 ? (
                    <Trash2
                      size={16}
                      className="text-red-500 hover:text-red-600"
                    />
                  ) : (
                    <Minus size={16} />
                  )}
                </button>
                <span className="font-semibold text-xs tracking-widest uppercase text-neutral-800">
                  {cartItem.quantity} In Bag
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      (isUnstitchedVariant || selectedCartSize) &&
                      selectedColor
                    ) {
                      increaseQuantity({
                        id: productData.id,
                        variantId: productData.variantId!,
                        size: selectedCartSize ?? "",
                        color: selectedColor,
                        variant: selectedVariant,
                      });
                    }
                  }}
                  className="p-1 hover:bg-neutral-100 transition-colors text-neutral-600 flex items-center justify-center rounded"
                  aria-label="Increase quantity"
                >
                  <Plus size={16} />
                </button>
              </div>
            ) : (
              <Button
                onClick={() => handleAddToCart()}
                className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground h-12 rounded-none tracking-widest uppercase text-xs font-medium"
              >
                Add to Bag
              </Button>
            )}
            <Button
              onClick={() => {
                if (
                  productWishlist.filter(
                    (item) => item.id === productData.variantId,
                  )[0]
                ) {
                  removeWishlistHandler(productData.variantId!);
                } else {
                  addWishlistHandler(productData.variantId!);
                }
              }}
              variant="outline"
              className="h-12 w-12 rounded-none border-neutral-300"
            >
              <Heart
                className={
                  productWishlist.filter(
                    (item) => item.id === productData.variantId,
                  )[0]
                    ? "fill-primary text-primary"
                    : "text-neutral-500"
                }
                size={18}
              />
            </Button>
            <Button
              variant="outline"
              onClick={() => setShareOpen(true)}
              className="h-12 w-12 rounded-none border-neutral-300 text-neutral-600 tracking-widest uppercase text-xs font-medium"
            >
              <Share2Icon />
            </Button>
          </div>
        );
      })()}

      <div className="flex gap-2">
        {/* <Button
          asChild
          variant="outline"
          className="flex-1 h-12 rounded-none border-[#eaddce] bg-[#fdfbf7] text-[#a68a61] tracking-widest uppercase text-xs font-medium"
        >
          <a href={conciergeUrl} target="_blank" rel="noopener noreferrer">
            <MessageCircle /> Privae Concierge
          </a>
        </Button> */}
      </div>

      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto rounded-none border-[#e7dfd4] bg-[#f8f5f1] px-5 pb-5 pt-6 sm:max-w-[360px]">
          <DialogHeader className="gap-1 text-center sm:text-center">
            <DialogTitle className="font-heading text-lg font-semibold leading-tight text-primary">
              Share this piece
            </DialogTitle>
            <DialogDescription className="font-body text-[9px] uppercase leading-5 tracking-[0.18em] text-neutral-500">
              {productData.name}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-4 gap-x-3 gap-y-5 py-1">
            {socialShareOptions.map(({ label, Icon, href, iconClassName }) => (
              <a
                key={label}
                href={href}
                target={label === "Email" ? undefined : "_blank"}
                rel="noopener noreferrer"
                aria-label={`Share on ${label === "X" ? "X (Twitter)" : label}`}
                className="group flex min-w-0 flex-col items-center gap-2 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
              >
                <span className="flex size-11 items-center justify-center rounded-full bg-[#ebe5dd] transition-colors group-hover:bg-[#e0d7cc]">
                  <Icon
                    size={18}
                    aria-hidden="true"
                    className={iconClassName}
                  />
                </span>
                <span className="font-body text-[8px] uppercase leading-4 tracking-[0.14em] text-neutral-500">
                  {label}
                </span>
              </a>
            ))}
          </div>
          <div className="border-t border-[#e7dfd4] pt-4">
            <div className="flex items-center gap-2 bg-[#ebe5dd] p-1.5 pl-2.5">
              <Link2
                size={12}
                aria-hidden="true"
                className="shrink-0 text-primary"
              />
              <input
                aria-label="Product link"
                readOnly
                value={productUrl}
                className="min-w-0 flex-1 bg-transparent font-body text-[10px] text-neutral-500 focus-visible:outline-2 focus-visible:outline-primary"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                aria-label="Copy product link"
                className="flex shrink-0 items-center justify-center gap-1.5 bg-primary px-3 py-2 font-body text-[9px] uppercase tracking-[0.14em] text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Copy size={12} aria-hidden="true" />
                Copy
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={notifyOpen} onOpenChange={setNotifyOpen}>
        <DialogContent className="rounded-none sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl">
              Stock Alert
            </DialogTitle>
            <DialogDescription>
              Share your details and we will send this product request to the
              atelier.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleNotifySubmit} className="space-y-3">
            <Input
              required
              placeholder="Full name"
              value={notifyForm.name}
              onChange={(event) =>
                setNotifyForm((current) => ({
                  ...current,
                  name: event.target.value,
                }))
              }
            />
            <Input
              required
              type="email"
              placeholder="Email"
              value={notifyForm.email}
              onChange={(event) =>
                setNotifyForm((current) => ({
                  ...current,
                  email: event.target.value,
                }))
              }
            />
            <Input
              type="tel"
              placeholder="Phone / WhatsApp"
              value={notifyForm.phone}
              onChange={(event) =>
                setNotifyForm((current) => ({
                  ...current,
                  phone: event.target.value,
                }))
              }
            />
            <div className="border border-[#eaddce] bg-[#fdfbf7] p-3 text-xs text-neutral-600">
              <p className="font-medium text-neutral-800">{productData.name}</p>
              <p>SKU: {productData.sku || "-"}</p>
              <p className="break-all">{productUrl}</p>
            </div>
            <Button
              type="submit"
              disabled={notifySubmitting}
              className="w-full h-11 rounded-none bg-primary text-primary-foreground tracking-widest uppercase text-xs font-medium"
            >
              {notifySubmitting ? "Sending..." : "Send Stock Request"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <DeliveryEstimateLookup />

      {/* Features */}
      <div className="grid grid-cols-3 gap-2 text-center text-[10px] text-neutral-500 uppercase tracking-wide">
        <div className="bg-[#f9f9f9] py-4 flex flex-col items-center gap-1">
          <span className="text-primary mb-1">
            <Truck />
          </span>
          <span className=" text-neutral-700">Free Shipping</span>
          <span className="text-[9px] capitalize text-neutral-600">
            Across India
          </span>
        </div>
        <div className="bg-[#f9f9f9] py-4 flex flex-col items-center gap-1">
          <span className="text-primary mb-1">
            <Globe />
          </span>
          <span className=" text-neutral-700">Complimentary Shipping</span>
          <span className="text-[9px] capitalize text-neutral-600">
            Across the World
          </span>
        </div>
        <div className="bg-[#f9f9f9] py-4 flex flex-col items-center gap-1">
          <span className="text-primary mb-1">
            <RotateCcw />
          </span>
          <span className=" text-neutral-700">5-Day Returns</span>
          <span className="text-[9px] capitalize text-neutral-600">
            From Delivery
          </span>
        </div>
      </div>

      {/* Care for this piece */}
      <div className="border border-[#eaddce] p-4 text-xs">
        <p className="text-[#a68a61] uppercase tracking-widest font-semibold mb-2">
          Care for this piece
        </p>
        <p className="text-neutral-600 mb-2">
          {productData.care ||
            "Dry clean only — entrust to a couture specialist · Store flat in muslin, away from light and moisture"}
        </p>
        <button
          type="button"
          aria-controls="garment-care"
          aria-expanded={openAccordion === "care"}
          onClick={() => {
            setOpenAccordion("care");
            requestAnimationFrame(() => {
              const careTrigger = document.getElementById(
                "garment-care-trigger",
              );
              careTrigger?.focus({ preventScroll: true });
              careTrigger?.scrollIntoView({
                behavior: "smooth",
                block: "start",
              });
            });
          }}
          className="text-primary hover:underline font-medium"
        >
          Read all care notes →
        </button>
      </div>

      {/* Accordions */}
      <Accordion
        type="single"
        collapsible
        value={openAccordion}
        onValueChange={setOpenAccordion}
        className="w-full border-t border-neutral-200"
      >
        <AccordionItem value="story">
          <AccordionTrigger className="text-xs uppercase tracking-widest font-semibold text-neutral-600 hover:no-underline">
            <span className="flex items-center gap-2">✨ The Story Behind</span>
          </AccordionTrigger>
          <AccordionContent className="text-sm text-neutral-600 space-y-4">
            <p>
              Hand-rendered in hand embroidery, mirror work on pure chanderi
              silk — finished in our Jaipur atelier by karigars whose families
              have practised these crafts for generations.
            </p>
            <p>
              Conceived for festive, pooja, wedding guest — a piece meant to be
              remembered, not merely worn.
            </p>
            <p>Slow couture · Made in small batches · Numbered to its maker.</p>
            <a href="#" className="text-primary font-medium hover:underline">
              Learn the language of craft →
            </a>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="included">
          <AccordionTrigger className="text-xs uppercase tracking-widest font-semibold text-neutral-600 hover:no-underline">
            What's Included — Piece Details
          </AccordionTrigger>
          <AccordionContent className="text-sm text-neutral-600 space-y-4">
            <p>
              Kurta
              <br />
              Palazzo Pants
              <br />
              Dupatta
            </p>
            <div className="space-y-2 mt-4">
              <div>
                <strong className="font-semibold text-neutral-800">
                  Fabric:
                </strong>{" "}
                {productData.fabric || "Pure Chanderi Silk"}
              </div>
              <div>
                <strong className="font-semibold text-neutral-800">
                  Work:
                </strong>{" "}
                Hand embroidery with mirror work on yoke, sleeves and hemline
              </div>
              <div>
                <strong className="font-semibold text-neutral-800">
                  Lining:
                </strong>{" "}
                Cotton lining
              </div>
              <div>
                <strong className="font-semibold text-neutral-800">
                  Length:
                </strong>{" "}
                Knee length
              </div>
              <div>
                <strong className="font-semibold text-neutral-800">
                  Details:
                </strong>{" "}
                Round neckline, three-quarter sleeves, side slits
              </div>
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="care" id="garment-care">
          <AccordionTrigger
            id="garment-care-trigger"
            className="scroll-mt-48 text-xs uppercase tracking-widest font-semibold text-neutral-600 hover:no-underline"
          >
            Garment Care
          </AccordionTrigger>
          <AccordionContent className="text-sm text-neutral-600 space-y-2">
            <p>• Dry clean only — entrust to a couture specialist</p>
            <p>• Store flat in muslin, away from light and moisture</p>
            <p>• Iron on reverse over a soft cloth; avoid embroidery</p>
            <p>• Keep away from perfumes, deodorants and direct sunlight</p>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="style">
          <AccordionTrigger className="text-xs uppercase tracking-widest font-semibold text-neutral-600 hover:no-underline">
            Style Tips
          </AccordionTrigger>
          <AccordionContent className="text-sm text-neutral-600 space-y-2">
            <p>✦ Pair with gold jhumkas and a potli bag for a festive look</p>
            <p>✦ Add a statement maang tikka for wedding guest styling</p>
            <p>✦ Wear with nude heels to elongate the silhouette</p>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="model">
          <AccordionTrigger className="text-xs uppercase tracking-widest font-semibold text-neutral-600 hover:no-underline">
            Model Specifications
          </AccordionTrigger>
          <AccordionContent className="text-sm text-neutral-600 space-y-2">
            <p>Height: {productData.model_height || "5'7\" / 170 cm"}</p>
            <p>Wearing: Size S</p>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="shipping">
          <AccordionTrigger className="text-xs uppercase tracking-widest font-semibold text-neutral-600 hover:no-underline">
            Shipping & Returns
          </AccordionTrigger>
          <AccordionContent className="text-sm text-neutral-600 space-y-4">
            <p>
              <strong>Standard Dispatch (India):</strong> 5–7 business days post
              payment confirmation
            </p>
            <p>
              <strong>Standard Dispatch (International):</strong> 7–10 business
              days post payment confirmation
            </p>
            <p>
              <strong>Returns & Exchange (India):</strong> Within 7 days of
              delivery for unworn ready-to-ship pieces in original condition
            </p>
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      {/* Need Help footer */}
      <div className="bg-[#eae1d8] p-5 text-sm text-neutral-700">
        <p className="uppercase text-[10px] tracking-widest text-neutral-500 font-semibold mb-2">
          Need help with this piece?
        </p>
        <p>
          For sizing, custom requests or any query, reach our atelier on{" "}
          <a
            href="tel:+917023117408"
            className="text-primary hover:underline font-medium"
          >
            +91 7023117408
          </a>{" "}
          or write to{" "}
          <a
            href="mailto:privaecare@hausofprivae.com"
            className="text-primary hover:underline font-medium"
          >
            privaecare@hausofprivae.com
          </a>
          .
        </p>
      </div>
    </div>
  );
};
