# BE Contract Remediation Plan

## Summary
- Muc tieu: backend la source of truth duy nhat cho method/path/request/response/auth.
- Nguon tham chieu chinh:
  - `docs/ai-context/BACKEND_REQUIREMENTS_FROM_FE.md`
  - `docs/ai-context/FE_BE_CONTRACT_GAP_ANALYSIS.md`
- Pham vi file nay la ke hoach cho backend team.
- Nguyen tac mac dinh:
  - giu current BE contract lam canonical neu khong co ly do nghiep vu, bao mat, hoac product de doi
  - neu FE dang goi sai so voi BE canonical, uu tien FE fix thay vi be contract theo FE
  - chi sua BE khi thuoc mot trong cac nhom:
    - security/auth issue
    - current implementation da dung va can publish ro
    - missing support cho flow ma backend team dong y support chinh thuc
  - `content-management` giu current BE contract lam canonical
  - `tech/*` khong mac dinh doi envelope neu chua xac nhan an toan voi consumer hien tai

## Priority Order
1. Auth contract freeze
2. Checkout / payment contract
3. Content-management canonical contract publish
4. Missing `client/orders` filters
5. Workbench response shape confirmation
6. `tech/*` response canonicalization decision
7. RBAC naming freeze

## Implementation Plan

### 1. Auth contract freeze
- Chot va document canonical request/response cho:
  - `POST /auth/google`
  - `POST /auth/reset-password`
  - `GET /auth/me`
  - `POST /auth/refresh`
  - `GET /auth/events`
- Canonical decisions theo current BE:
  - `/auth/google` request body la `{ token }`
  - `/auth/reset-password` request body la `{ email, code, newPassword }`
  - `/auth/me` tra user DTO truc tiep trong `data`
  - `/auth/refresh` currently rotate refresh token va tra `accessToken`, `refreshToken`, `user`
  - `/auth/events` can publish event schema cu the va reconnect/token-expiry behavior
- Deliverable:
  - cap nhat contract doc/API map backend
  - examples cho request/response/event payload
  - note ro FE phai theo canonical shape, khong dua vao fallback shape mo ho

### 2. Payment / checkout fixes
- Day la nhom BE nen sua vi co auth/security risk that su:
  - `POST /payment/zalopay/create`
  - `POST /payment/vnpay/create`
- Muc tieu:
  - them auth middleware hoac co che auth tuong duong
  - xac minh order ownership hoac permitted scope truoc khi tao payment session
- Canonical response fields can publish theo BE:
  - ZaloPay -> `data.orderUrl`
  - VNPay -> `data.paymentUrl`
- Xac nhan `POST /client/orders` luon tra created order co `id`.
- Chot canonical query format cho `GET /client/branches`:
  - `items`
  - `address`
  - `latitude`
  - `longitude`
- Note:
  - current code cua `client/branches` dang ho tro `items` theo kieu JSON string / parseable value
  - khong doi field names neu BE da co canonical field ro

### 3. Content-management canonical contract publish
- Giu current BE contract lam canonical.
- Publish ro method/path dung theo BE:
  - `PATCH /content-management/products/:id/restore`
  - `PATCH /content-management/product-variants/:variantId`
  - `GET /content-management/page-sections`
  - `GET /content-management/page-sections/:key`
  - `PATCH /content-management/page-sections/:key`
  - `PATCH /content-management/product-images/:imageId`
  - `PATCH /content-management/product-images/:imageId/set-primary`
- Rule:
  - khong de FE-expected aliases tro thanh canonical
  - neu FE dang goi theo path/method khac, FE phai align voi current BE contract
- Chi them alias compatibility neu backend team chu dong muon ho tro migration, va khi do phai co:
  - danh sach alias ro rang
  - deprecation timeline
  - test coverage cho canonical route va alias route

### 4. Missing filter support
- `GET /client/orders`
  - them optional `search`
  - them optional `dateFrom`
  - them optional `dateTo`
  - giu nguyen response shape hien tai neu co the: `{ items, total }`
- `GET /client/tickets`
  - current BE chi support `limit`
  - can quyet dinh ro:
    - hoac giu nhu hien tai va document day la intentional limitation
    - hoac mo them filter neu FE thuc su can va backend team dong y support

### 5. Workbench response confirmation
- Xac nhan shape cua `GET /workbench/import-receipts`
  - co/khong co `suppliers`
  - neu co thi structure chuan la gi
- Xac nhan endpoint nao tra:
  - raw arrays
  - `{ items, pagination }`
  - `{ items, total }`
- Freeze status enums cho:
  - online orders
  - tickets
  - transfers
  - stocktakings
  - faulty products
  - procurement requests

### 6. `tech/*` response canonicalization decision
- Khong mac dinh doi code `tech/*` ngay.
- Buoc 1:
  - publish canonical response shape per endpoint dung theo implementation hien tai
  - `GET /tech/appointments` -> raw array
  - `GET /tech/diagnostics` -> raw array
  - `POST /tech/diagnostics` -> raw object `{ diagnostic, faultyProduct }`
  - `POST /tech/escalations` -> raw object with `notifiedCount`
  - `GET /tech/parts` -> raw array
- Buoc 2:
  - chi chuan hoa ve `{ success, message, data }` neu team xac nhan khong pha consumer hien tai
  - neu doi, phai co migration note cho FE

### 7. RBAC naming freeze
- Freeze canonical role names.
- Freeze canonical permission keys.
- Dong bo docs backend voi permission catalog/seed thuc te.
- Gan note rang FE dang phu thuoc truc tiep vao cac string nay cho redirect/menu/rendering.

## Public Contract Changes To Publish
- Auth event schema cho `/auth/events`
- Auth reset-password request shape
- Auth refresh token rotation rule
- Branch recommendation query contract
- Payment redirect field names
- `client/orders` filter support
- Content-management canonical method/path matrix
- Tech canonical response shape
- Workbench import-receipts canonical response shape

## Test Plan

### Auth
- `/auth/google` voi body dung canonical shape
- `/auth/reset-password` voi payload canonical
- `/auth/me` tra dung user DTO trong `data`
- `/auth/refresh` rotate token dung nhu docs
- `/auth/events` phat dung event types da document

### Checkout / payment
- Payment create endpoints yeu cau auth
- ZaloPay tra `data.orderUrl`
- VNPay tra `data.paymentUrl`
- `POST /client/orders` tra object co `id`
- `GET /client/branches` xu ly dung `items`, `address`, `latitude`, `longitude`

### Content-management
- Restore product qua `PATCH`
- Update variant qua `PATCH`
- Page sections GET/PATCH-by-key dung contract
- Product image update va set-primary dung path/method canonical
- FE client calls dung current BE canonical routes neu khong co alias compatibility

### Customer lists
- `GET /client/orders` ho tro `status`, `search`, `dateFrom`, `dateTo`
- `GET /client/tickets` behavior documented va test dung voi filter support hien co

### Tech / workbench
- `tech/*` tra dung canonical shape da chot
- `GET /workbench/import-receipts` tra dung shape documented
- Status enums khong lech giua API responses va docs

## Acceptance Criteria
- Current BE contract duoc publish ro lam canonical.
- Khong con ambiguity lon ve method/path o `content-management`.
- Nhung mismatch do FE goi khac canonical BE duoc phan loai ro la FE fix hoac alias compatibility, khong nhap nhang.
- Auth/payment/branch recommendation co contract docs chinh thuc.
- `client/orders` ho tro du filter ma backend team dong y support chinh thuc.
- `tech/*` khong con la vung response ngoai le khong duoc document.
- Workbench critical responses co shape on dinh va duoc publish ro.

## Assumptions
- Backend team dong y giu current BE contract lam canonical cho `content-management`.
- Backend team dong y sua payment auth vi day la security/auth issue that su cua BE.
- Backend team chi chuan hoa `tech/*` ve repo-wide envelope neu xac nhan khong pha consumer hien tai.
- Bat ky alias compatibility nao, neu duoc them, chi la tam thoi va phai co deprecation plan.
