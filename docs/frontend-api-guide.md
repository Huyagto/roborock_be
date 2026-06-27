# Frontend API Guide

Muc tieu: frontend khong con hard-code product, category, branch, news, page section, image/video URL.

## 1. Chay migration sau khi sua schema

Migration `20260627133000_frontend_content_fields` da duoc tao san trong `prisma/migrations`.

Voi Supabase, uu tien deploy migration co san:

```bash
npm run db:deploy
npm run db:generate
```

Khong nen chay `prisma migrate dev` truc tiep vao Supabase pooler vi lenh nay can shadow DB/direct connection va co the bi treo. Neu can tao migration moi, dung direct database host that su trong `DIRECT_URL`, khong dung `*.pooler.supabase.com`.

## 2. Thu tu nen viet API

Lam theo thu tu nay de FE co the thay data hard-code tung phan:

1. `categories`
2. `products`
3. `pages`
4. `branches`
5. `articles`

## 3. Products API

Dung cho:

- `ProductCatalogSection`
- `MegaMenu`
- cart item image/name/price
- product detail sau nay

Can response product card:

```json
{
  "id": 1,
  "name": "Roborock Saros 20",
  "slug": "roborock-saros-20",
  "brand": "Roborock Vietnam",
  "badge": "Flagship",
  "shortDescription": "...",
  "priceOnline": "32990000.00",
  "thumbnail": "/migrated-builder-assets/example.png",
  "category": {
    "id": 1,
    "name": "Robot hut bui",
    "slug": "robot-hut-bui"
  },
  "images": [
    {
      "id": 1,
      "imageUrl": "/migrated-builder-assets/example.png",
      "alt": "Roborock Saros 20",
      "role": "GALLERY",
      "sortOrder": 0
    }
  ],
  "variants": [
    {
      "id": 1,
      "colorName": "Den",
      "colorHex": "#000000",
      "thumbnail": "/migrated-builder-assets/example-black.png"
    }
  ]
}
```

Endpoints:

```txt
GET    /products?categorySlug=robot-hut-bui&search=&page=1&limit=12
GET    /products/featured?limit=8
GET    /products/:slug
POST   /products
PUT    /products/:id
DELETE /products/:id
POST   /products/:id/images
PATCH  /products/:id/images/reorder
DELETE /products/:id/images/:imageId
POST   /products/:id/variants
PUT    /products/:id/variants/:variantId
DELETE /products/:id/variants/:variantId
```

Repository includes:

```js
{
  category: true,
  images: { orderBy: { sortOrder: "asc" } },
  variants: { where: { status: "ACTIVE" }, orderBy: { sortOrder: "asc" } }
}
```

## 4. Categories API

Dung cho:

- collection hero in `/products/[slug]`
- subcollection tabs/count
- home collection slider

Endpoints:

```txt
GET    /categories?includeProductCount=true
GET    /categories/:slug
POST   /categories
PUT    /categories/:id
DELETE /categories/:id
```

Response:

```json
{
  "id": 1,
  "name": "Robot hut bui",
  "slug": "robot-hut-bui",
  "description": "...",
  "imageUrl": "/migrated-builder-assets/category.png",
  "heroImageUrl": "/migrated-builder-assets/hero.png",
  "heroAlt": "Robot hut bui Roborock",
  "productCount": 38
}
```

## 5. Pages API

Dung cho cac section dang hard-code trong:

- home
- introduce
- store
- product landing

Endpoints:

```txt
GET    /pages/:key
POST   /pages
PUT    /pages/:id
POST   /pages/:id/sections
PUT    /sections/:id
POST   /sections/:id/items
PUT    /section-items/:id
POST   /sections/:id/media
PUT    /section-media/:id
```

Response nen gom section, item, media:

```json
{
  "key": "home",
  "title": "Home",
  "sections": [
    {
      "sectionKey": "hero",
      "title": null,
      "settings": {
        "autoplay": true
      },
      "media": [
        {
          "role": "video",
          "mediaType": "VIDEO",
          "url": "/videos/roborock-hero.mp4",
          "posterUrl": "/images/roborock-hero-poster.jpg"
        }
      ],
      "items": []
    }
  ]
}
```

Section key goi y:

```txt
home: hero, collections, shop-the-look, app, featured-product
products: collection-hero, brand-slideshow, read-more
introduce: intro-banner, timeline, core-values, awards, discovery
store: intro, showroom-gallery, locator-intro, news, support
```

## 6. Branches API

Dung cho `StoreLocatorSection`.

Endpoints:

```txt
GET    /branches?city=&district=&search=
GET    /branches/:id
POST   /branches
PUT    /branches/:id
DELETE /branches/:id
```

Response:

```json
{
  "id": 1,
  "name": "Roborock Flagship Store HCMC",
  "address": "...",
  "city": "TP. Ho Chi Minh",
  "district": "Quan 7",
  "openingHours": "09:00-21:00",
  "phone": "0973 969 627",
  "zaloUrl": "https://zalo.me/...",
  "mapEmbedUrl": "https://maps.google.com/maps?...",
  "latitude": "10.7289000",
  "longitude": "106.7212000",
  "images": []
}
```

## 7. Articles API

Dung cho `StoreNewsSection`.

Endpoints:

```txt
GET    /articles?category=&limit=4&page=1
GET    /articles/:slug
POST   /articles
PUT    /articles/:id
DELETE /articles/:id
```

Response card:

```json
{
  "title": "Khai truong Roborock Authorized Store Thanh Hoa",
  "slug": "khai-truong-roborock-authorized-store-thanh-hoa",
  "excerpt": "...",
  "category": "Cong nghe",
  "badgeColor": "#ea2005",
  "thumbnail": "/migrated-builder-assets/news.png",
  "publishedAt": "2026-06-23T00:00:00.000Z"
}
```

## 8. Module skeleton

Moi module nen theo pattern:

```txt
src/modules/products/
  controller/products.controller.js
  repository/products.repository.js
  routes/products.route.js
  service/products.service.js
  validation/products.validation.js
  index.js
```

Route mount trong `src/modules/index.js`:

```js
export { default as productsRouter } from "@/modules/products/index.js";
```

Route mount trong `src/routes/index.js`:

```js
router.use("/products", productsRouter);
```

## 9. Nguyen tac response cho FE

- API public chi tra item `ACTIVE` / `PUBLISHED`.
- Anh/video tra URL local public truoc, vi anh Builder da migrate ve `/migrated-builder-assets/...`.
- Gia tien tra numeric string tu Prisma Decimal, FE format tien.
- Danh sach co pagination: `{ items, pagination }`.
- Detail co nested `images`, `variants`, `category`.
- Admin API moi can auth/role middleware.
