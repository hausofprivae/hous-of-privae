import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { build } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";

const require = createRequire(import.meta.url);
const root = "src/app/(user)";
const fixtures = {
  "next/link": "import React from 'react'; export default function Link({ children, ...props }) { return React.createElement('a', props, children); }",
  "next/image": "import React from 'react'; export default function Image(props) { return React.createElement('img', props); }",
  "next/navigation": "export function usePathname() { return globalThis.breadcrumbPath; } export function notFound() { throw new Error('NOT_FOUND'); } export function permanentRedirect(path) { throw new Error('REDIRECT:' + path); }",
  "@/lib": "export async function getCategoryBySlugOrId() { return globalThis.breadcrumbCategory; } export async function getProductByCategory() { return globalThis.breadcrumbProducts; } export async function getAllCategories() { return []; } export async function getProdcutInfoBySlug() { return globalThis.breadcrumbProducts; }",
  "@/lib/collections": "export async function getCollectionBySlug() { return globalThis.breadcrumbCollection; }",
  "@/lib/blogHelper": "export async function getBlogBySlug() { return globalThis.breadcrumbBlog; }",
  "@/components/ProductCard": "export default function ProductCard() { return null; }",
  "./ProductInformation": "export default function ProductInformation() { return null; }",
  "@/components/blog/BlogContent": "export function BlogContent() { return null; }",
};

async function load(entry) {
  const result = await build({
    entryPoints: [entry], bundle: true, write: false, platform: "node", format: "cjs", packages: "external",
    plugins: [{ name: "breadcrumb-fixtures", setup(builder) {
      builder.onResolve({ filter: /.*/ }, args => fixtures[args.path] ? { path: args.path, namespace: "fixture" } : undefined);
      builder.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({ contents: fixtures[args.path], loader: "js", resolveDir: process.cwd() }));
    } }],
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", result.outputFiles[0].text)(
    id => id === "react" ? { ...require(id), cache: fn => fn } : require(id), module, module.exports,
  );
  return module.exports;
}

const { breadcrumbsForPath } = await load("lib/storefrontBreadcrumbs.ts");
const { default: StorefrontBreadcrumbs } = await load("components/StorefrontBreadcrumbs.tsx");
const detailRoutes = ["/category/[categoryID]", "/product/[slug]", "/collection/[slug]", "/blog/[slug]"];
const pages = readdirSync(root, { recursive: true }).filter(path => path === "page.tsx" || path.endsWith("/page.tsx"));

function documentFor(page, path) {
  globalThis.breadcrumbPath = path;
  return new JSDOM(renderToStaticMarkup(React.createElement(React.Fragment, null, React.createElement(StorefrontBreadcrumbs), page))).window.document;
}

function verify(document, labels, links) {
  assert.equal(document.querySelectorAll('nav[aria-label="Breadcrumb"]').length, 1);
  const nav = document.querySelector('nav[aria-label="Breadcrumb"]');
  assert.deepEqual(Array.from(nav.querySelectorAll("li"), item => item.textContent.replace(/^\/\s*/, "")), labels);
  assert.deepEqual(Array.from(nav.querySelectorAll("a"), item => item.getAttribute("href")), links);
  assert.equal(nav.querySelectorAll('[aria-current="page"]').length, 1);
  assert.equal(nav.querySelector('[aria-current="page"]').textContent, labels.at(-1));
  assert.equal(nav.querySelector('[aria-current="page"]').tagName, "SPAN");
  assert.equal(nav.querySelectorAll('[aria-hidden="true"]').length, labels.length - 1);
}

for (const page of pages) {
  const route = `/${page.replace(/(^|\/)page\.tsx$/, "")}`;
  if (route === "/" || detailRoutes.includes(route)) {
    assert.equal(breadcrumbsForPath(route), null);
    continue;
  }
  for (const path of [route, `${route}/`]) {
    const items = breadcrumbsForPath(path);
    assert.equal(items.length, 1, `${path} must have a breadcrumb`);
    verify(documentFor(null, path), ["Home", items[0].label], ["/"]);
  }
}
assert.equal(documentFor(null, "/").querySelector('nav[aria-label="Breadcrumb"]'), null);
assert.deepEqual(breadcrumbsForPath("/auth/login"), [{ label: "Sign In" }]);
assert.deepEqual(breadcrumbsForPath("/my-wishlist"), [{ label: "Wishlist" }]);
assert.deepEqual(breadcrumbsForPath("/new-arrivals"), [{ label: "New Arrivals" }]);
console.log(`PASS breadcrumb coverage for all ${pages.length} storefront page routes, trailing slashes, and no homepage breadcrumb`);

const category = await load(`${root}/category/[categoryID]/page.tsx`);
globalThis.breadcrumbCategory = { id: "category-uuid", slug: "occasion-edit", name: "Occasion Wear" };
globalThis.breadcrumbProducts = [{ id: "piece", variants: [] }];
const params = slug => ({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) });
const categoryParams = { params: Promise.resolve({ categoryID: "category-uuid" }) };
verify(documentFor(await category.default(categoryParams), "/category/category-uuid/"), ["Home", "Category", "Occasion Wear"], ["/", "/category"]);
globalThis.breadcrumbProducts = [];
verify(documentFor(await category.default(categoryParams), "/category/category-uuid"), ["Home", "Category", "Occasion Wear"], ["/", "/category"]);
globalThis.breadcrumbCategory = null;
verify(documentFor(await category.default(categoryParams), "/category/missing"), ["Home", "Category", "Category unavailable"], ["/", "/category"]);

const product = await load(`${root}/product/[slug]/page.tsx`);
globalThis.breadcrumbCategory = { id: "category-uuid", slug: "occasion-wear", name: "Occasion Wear" };
globalThis.breadcrumbProducts = [{ id: "piece", name: "The Lilac & Gold Set", categoryId1: "category-uuid", variants: [{ id: "gold", bannerImage: "/gold.jpg" }] }];
verify(documentFor(await product.default(params("lilac-set")), "/product/lilac-set/"), ["Home", "Occasion Wear", "The Lilac & Gold Set"], ["/", "/category/occasion-wear"]);
globalThis.breadcrumbProducts[0].categoryId1 = null;
globalThis.breadcrumbProducts[0].categoryId2 = "category-uuid";
verify(documentFor(await product.default(params("lilac-set")), "/product/lilac-set/"), ["Home", "Occasion Wear", "The Lilac & Gold Set"], ["/", "/category/occasion-wear"]);
globalThis.breadcrumbCategory = null;
verify(documentFor(await product.default(params("lilac-set")), "/product/lilac-set/"), ["Home", "Category", "The Lilac & Gold Set"], ["/", "/category"]);
globalThis.breadcrumbProducts = [];
verify(documentFor(await product.default(params("missing")), "/product/missing/"), ["Home", "Product", "Product unavailable"], ["/", "/product"]);

const collection = await load(`${root}/collection/[slug]/page.tsx`);
globalThis.breadcrumbCollection = { name: "Aarambh — The Beginning", slug: "aarambh", image: "/cover.jpg", products: [] };
verify(documentFor(await collection.default(params("aarambh")), "/collection/aarambh"), ["Home", "Collections", "Aarambh — The Beginning"], ["/", "/collection"]);
const unavailable = await load(`${root}/collection/[slug]/not-found.tsx`);
verify(documentFor(React.createElement(unavailable.default), "/collection/missing"), ["Home", "Collections", "Collection unavailable"], ["/", "/collection"]);

const blog = await load(`${root}/blog/[slug]/page.tsx`);
globalThis.breadcrumbBlog = { title: "The Quiet Details of Jaipur", isVisible: true };
verify(documentFor(await blog.default(params("jaipur")), "/blog/jaipur/"), ["Home", "Blog", "The Quiet Details of Jaipur"], ["/", "/blog"]);
console.log("PASS actual names on all four detail routes, empty and unavailable pages, parent links, and accessible current-page labels");

assert.match(readFileSync(`${root}/layout.tsx`, "utf8"), /<StorefrontBreadcrumbs\s*\/>/);
assert.doesNotMatch(readFileSync("src/app/admin/layout.tsx", "utf8"), /StorefrontBreadcrumbs/);
console.log("All breadcrumb checks passed. No database or external services were accessed.");
