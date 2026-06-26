# Roborock Backend

Backend Node.js + Prisma cho hệ thống Roborock.

## Stack

- Node.js ESM
- Express
- Prisma 7
- PostgreSQL trên Supabase
- Cloudinary
- JWT

## Cài Đặt

```bash
npm install
```

## Cấu Hình `.env`

Tạo file `.env` ở thư mục gốc:

```env
PORT=5000

DATABASE_URL="postgresql://postgres.<project-ref>:<password>@aws-1-ap-southeast-2.pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres.<project-ref>:<password>@aws-1-ap-southeast-2.pooler.supabase.com:5432/postgres"

JWT_SECRET="your_access_secret"
JWT_REFRESH_SECRET="your_refresh_secret"
JWT_ACCESS_EXPIRES="15m"
JWT_REFRESH_EXPIRES="7d"

BCRYPT_SALT_ROUNDS=10

CLOUDINARY_CLOUD_NAME="your_cloud_name"
CLOUDINARY_API_KEY="your_api_key"
CLOUDINARY_API_SECRET="your_api_secret"
```

Ghi nhớ:

- `DATABASE_URL`: dùng cho app runtime.
- `DIRECT_URL`: dùng cho Prisma migration lên Supabase.

## Scripts

| Lệnh | Mục đích |
| --- | --- |
| `npm run db:generate` | Generate Prisma Client |
| `npm run db:status` | Kiểm tra trạng thái migration |
| `npm run db:migration -- --name ten_thay_doi` | Tạo migration mới |
| `npm run db:deploy` | Deploy migration lên Supabase |
| `npm run db:seed` | Seed dữ liệu mẫu |
| `npm run db:setup` | Deploy DB + seed + generate |

## Setup Database Lần Đầu

```bash
npm run db:deploy
npm run db:seed
npm run db:generate
```

Hoặc chạy gọn:

```bash
npm run db:setup
```

Kiểm tra lại:

```bash
npm run db:status
```

Kết quả đúng:

```txt
Database schema is up to date!
```

## Khi Sửa Database

Sau khi sửa `prisma/schema.prisma`, chạy theo thứ tự:

```bash
npm run db:migration -- --name ten_thay_doi
npm run db:deploy
npm run db:generate
```

Ví dụ:

```bash
npm run db:migration -- --name add_user_avatar
```

Migration mới sẽ nằm trong:

```txt
prisma/migrations/
```

## Seed Data

File seed:

```txt
prisma/seed.js
```

Chạy seed:

```bash
npm run db:seed
```

Seed hiện tạo dữ liệu mẫu như roles, users, branches, warehouses, products, inventory.

## Prisma Client

Client được generate vào:

```txt
generated/prisma
```

Import Prisma trong code:

```js
import prisma from "./config/prisma.js";
```

## Config Chính

```txt
src/config/env.js
src/config/prisma.js
src/config/jwt.js
src/config/cloudinary.js
```

## Lưu Ý

- `generate` chỉ cập nhật Prisma Client, không tạo bảng trên Supabase.
- `deploy` mới là lệnh cập nhật DB thật trên Supabase.
- Không dùng transaction pooler `:6543?pgbouncer=true` cho migration.
- Dùng `DIRECT_URL` port `5432` cho Prisma migration.
