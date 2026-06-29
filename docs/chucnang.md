# Luồng chức năng hệ thống Roborock

Cập nhật: 2026-06-29

Tài liệu này refactor lại file `chucnang.txt` thành bản Markdown dùng để demo hệ thống hiện tại. Nội dung ưu tiên mô tả luồng thật đang có trong code FE/BE, không mô tả toàn bộ roadmap như thể đã hoàn thiện.

## 1. Phạm vi demo hiện tại

### Đang demo được

- Đăng nhập chung qua `/api/auth/login`, refresh token bằng cookie HttpOnly.
- Điều hướng theo role và permission sau khi đăng nhập.
- Chặn route admin/staff theo permission.
- Customer website đọc dữ liệu public từ backend:
  - sản phẩm
  - danh mục
  - banner
  - video
  - page section
  - chi nhánh/showroom
- Product Manager quản trị nội dung website:
  - sản phẩm
  - danh mục
  - ảnh sản phẩm
  - banner
  - video
  - section nội dung
- System Admin quản trị truy cập:
  - user
  - role
  - permission
  - gán role
  - gán chi nhánh cho nhân sự
  - xem audit log
- Workbench vận hành dùng chung cho các role nội bộ:
  - tổng quan
  - chi nhánh/kho
  - tồn kho
  - chuyển kho
  - nhập kho
  - kiểm kê
  - hàng lỗi/bảo hành
  - ca làm POS
  - đơn POS
  - đơn online
  - khách hàng
- Module bổ sung đang có API riêng:
  - HR: chấm công, lương, tuyển dụng
  - BDO: đối tác, chiến dịch, lead, hợp đồng, hiệu suất
  - Tech: lịch hẹn, chẩn đoán, linh kiện
- Realtime SSE cho thay đổi quyền, role, session, content.
- Audit log cho các thao tác access-management và content-management.

### Chưa phải module nghiệp vụ hoàn chỉnh

- Chưa có workflow engine tổng quát.
- Chưa có approval nhiều cấp đầy đủ cho mọi nghiệp vụ.
- Chưa có module đổi trả/hoàn tiền hoàn chỉnh.
- Chưa có luồng bảo hành đầy đủ từ tiếp nhận, kiểm tra, duyệt, trả hàng.
- Chưa có báo cáo doanh thu/lợi nhuận cấp quản trị theo chuẩn cuối.
- Một số màn admin/staff hiện là workbench thực dụng để demo dữ liệu và thao tác chính.

## 2. Route theo role

| Role | Route FE | Trạng thái demo |
| --- | --- | --- |
| `CUSTOMER` | `/` | Website public, giỏ hàng, checkout, sản phẩm, cửa hàng |
| `PRODUCT_MANAGER` | `/admin/product-manager` | CMS nội dung website đang dùng API thật |
| `SYSTEM_ADMIN` | `/admin/system-admin` | Quản trị role/permission/user/audit thật |
| `OPERATIONS_MANAGER` | `/admin/operations` | Workbench vận hành/kho/tổng quan |
| `STORE_SUPERVISOR` | `/admin/supervisor` | Branch/staff workbench theo chi nhánh được phân |
| `HR_MANAGER` | `/admin/hr` | Workbench + API HR |
| `BOD` | `/admin/bdo` | Workbench dashboard/quản trị phát triển kinh doanh |
| `POS_STAFF` | `/staff/pos-staff` | POS bán hàng tại quầy, ca làm, đơn |
| `CUSTOMER_SERVICE_STAFF` | `/staff/service-staff` | Đơn online, khách hàng, ticket/hàng lỗi |
| `TECHNICAL_STAFF` | `/staff/tech-staff` | Hàng lỗi, cập nhật trạng thái xử lý, lịch hẹn/chẩn đoán/linh kiện |
| `WAREHOUSE_STAFF` | `/staff/warehouse-staff` | Tồn kho, nhập kho, xuất kho, kiểm kê |

## 3. Luồng tổng thể để demo

```mermaid
flowchart TD
  PM[Product Manager] --> CMS[CMS sản phẩm/danh mục/banner/video/section]
  CMS --> CLIENT_API[Public client API]
  CLIENT_API --> WEB[Customer website]
  WEB --> CART[Giỏ hàng/checkout]
  CART --> ONLINE_ORDER[Đơn online]
  CSKH[Customer Service Staff] --> ONLINE_ORDER
  ONLINE_ORDER --> WAREHOUSE[Warehouse pick request]
  POS[POS Staff] --> POS_ORDER[Đơn POS]
  POS_ORDER --> INVENTORY[Tồn kho]
  WAREHOUSE --> INVENTORY
  OPS[Operations Manager] --> TRANSFER[Chuyển kho/duyệt transfer]
  SUP[Store Supervisor] --> BRANCH[Theo dõi chi nhánh/kho/nhân sự]
  TECH[Technical Staff] --> FAULTY[Hàng lỗi/bảo hành]
  HR[HR Manager] --> HR_DATA[Chấm công/lương/tuyển dụng]
  SYS[System Admin] --> ACCESS[User/role/permission/audit]
```

## 4. Luồng Customer website

### Mục tiêu demo

Khách truy cập website, xem nội dung public do Product Manager quản trị, chọn sản phẩm và đi tới checkout.

### Màn hình chính

- `/`: trang chủ.
- `/products`: danh sách sản phẩm.
- `/products/[slug]`: danh mục sản phẩm.
- `/products/[slug]/[product]`: chi tiết sản phẩm.
- `/cart`: giỏ hàng.
- `/checkout`: thanh toán.
- `/store`: showroom/chi nhánh.
- `/introduce`: giới thiệu.
- `/login`, `/register`: tài khoản khách hàng.

### API thật đang dùng

- `GET /api/client/products`
- `GET /api/client/products/:slug`
- `GET /api/client/categories`
- `GET /api/client/categories/:slug`
- `GET /api/client/banners`
- `GET /api/client/videos`
- `GET /api/client/page-sections`
- `GET /api/client/branches`

### Dữ liệu chính

- `Product`
- `Category`
- `ProductImage`
- `ClientBanner`
- `ClientVideo`
- `Page`
- `PageSection`
- `SectionItem`
- `SectionMedia`
- `Branch`
- `BranchImage`

## 5. Luồng Product Manager

### Mục tiêu demo

Product Manager cập nhật nội dung website, sau đó Customer website đọc lại dữ liệu public đã thay đổi.

### Route

- FE: `/admin/product-manager`
- BE: `/api/content-management/*`

### Luồng demo

1. Product Manager đăng nhập.
2. Hệ thống kiểm tra permission nhóm content như `product.read`, `category.read`, `banner.read`, `video.read`, `page_section.read`.
3. Vào màn Product Manager.
4. Quản trị các nhóm:
   - sản phẩm
   - danh mục
   - media website
   - nội dung trang
5. Tạo/sửa/xóa sản phẩm, danh mục, ảnh, banner, video hoặc section.
6. Backend ghi audit log cho thao tác thay đổi.
7. Backend phát realtime event liên quan content.
8. Customer website đọc public API và hiển thị nội dung mới.

### API thật

- `GET/POST/PATCH/DELETE /api/content-management/products`
- `GET/POST/PATCH/DELETE /api/content-management/categories`
- `GET/POST/PATCH/DELETE /api/content-management/products/:productId/images`
- `PATCH/DELETE /api/content-management/product-images/:imageId`
- `PATCH /api/content-management/product-images/:imageId/set-primary`
- `GET/POST/PATCH/DELETE /api/content-management/banners`
- `GET/POST/PATCH/DELETE /api/content-management/videos`
- `GET/PATCH /api/content-management/page-sections`

### Audit/realtime đang có

- Audit: `product.create`, `product.update`, `product.delete`, `category.create`, `category.update`, `category.archive`, `banner.create`, `video.create`, `page-section.update`.
- Realtime: `product.updated`, `category.updated`, `content.banner.updated`, `content.video.updated`, `content.section.updated`.

## 6. Luồng System Admin

### Mục tiêu demo

System Admin quản lý ai được vào màn nào và được thao tác gì.

### Route

- FE: `/admin/system-admin`
- BE: `/api/access-management/*`

### Luồng demo

1. System Admin đăng nhập.
2. Vào tab Admin roles hoặc Staff roles.
3. Xem danh sách user, role và permission tree.
4. Gán role cho user.
5. Gán chi nhánh cho nhân sự nội bộ.
6. Cập nhật permission cho role.
7. Xem audit log.
8. User bị đổi role/permission sẽ nhận realtime event; frontend route guard cập nhật quyền truy cập.

### API thật

- `GET /api/access-management/users`
- `PATCH /api/access-management/users/:id/role`
- `PUT /api/access-management/users/:id/branches`
- `GET /api/access-management/roles`
- `GET /api/access-management/roles/:id`
- `POST /api/access-management/roles`
- `PATCH /api/access-management/roles/:id`
- `PUT /api/access-management/roles/:id/permissions`
- `GET /api/access-management/permissions`
- `GET /api/access-management/permissions/tree`
- `GET /api/access-management/audit-logs`

## 7. Luồng POS Staff

### Mục tiêu demo

Nhân viên bán tại quầy mở ca, chọn sản phẩm từ tồn kho, tạo đơn POS và ghi nhận thanh toán.

### Route

- FE: `/staff/pos-staff`
- BE: `/api/workbench/*`

### Luồng demo

1. POS Staff đăng nhập.
2. Hệ thống tải chi nhánh được gán và tồn kho theo scope chi nhánh.
3. Nhân viên mở ca làm việc nếu chưa có ca mở.
4. Tìm sản phẩm theo tên hoặc SKU.
5. Thêm sản phẩm vào giỏ POS.
6. Chọn phương thức thanh toán: tiền mặt, thẻ, chuyển khoản/MOMO.
7. Xác nhận thu tiền.
8. Backend tạo `PosOrder` và `PosOrderItem`.
9. Đơn POS xuất hiện trong danh sách đơn gần đây.

### API thật

- `GET /api/workbench/branches`
- `GET /api/workbench/inventory`
- `GET /api/workbench/shifts`
- `POST /api/workbench/shifts/open`
- `PATCH /api/workbench/shifts/:id/close`
- `GET /api/workbench/pos-orders`
- `POST /api/workbench/pos-sales`
- `PATCH /api/workbench/pos-orders/:id/status`

### Lưu ý demo

- Tạo đơn POS yêu cầu có ca `OPEN`.
- Backend kiểm tra branch scope của user.
- Đây là luồng bán hàng demo, chưa có in hóa đơn/khuyến mãi/đổi trả hoàn chỉnh.

## 8. Luồng Customer Service Staff

### Mục tiêu demo

CSKH theo dõi khách hàng, đơn online và tình trạng xử lý hỗ trợ.

### Route

- FE: `/staff/service-staff`
- BE: chủ yếu `/api/workbench/*`

### Luồng demo

1. CSKH đăng nhập.
2. Xem danh sách khách hàng.
3. Xem đơn online theo trạng thái.
4. Cập nhật trạng thái đơn online nếu có permission phù hợp.
5. Xem danh sách hàng lỗi/ticket bảo hành ở workbench.

### API thật

- `GET /api/workbench/customers`
- `GET /api/workbench/online-orders`
- `PATCH /api/workbench/online-orders/:id/status`
- `GET /api/workbench/faulty-products`

### Lưu ý demo

- Luồng chăm sóc khách hàng mới ở mức quản trị danh sách và trạng thái.
- Chưa có lịch sử chat/call/ticket engine hoàn chỉnh.

## 9. Luồng Warehouse Staff

### Mục tiêu demo

Kho xem tồn, tạo phiếu nhập, xử lý yêu cầu xuất hàng, tạo kiểm kê và ghi nhận hàng lỗi.

### Route

- FE: `/staff/warehouse-staff`
- BE: `/api/workbench/*`

### Luồng demo

1. Warehouse Staff đăng nhập.
2. Xem kho/chi nhánh thuộc phạm vi.
3. Xem tồn kho theo SKU.
4. Tạo phiếu nhập kho từ nhà cung cấp.
5. Xem yêu cầu xuất hàng từ đơn POS/online.
6. Hoàn tất pick request.
7. Tạo phiếu kiểm kê.
8. Tạo hàng lỗi nếu phát hiện sản phẩm lỗi trong kho.

### API thật

- `GET /api/workbench/warehouses`
- `GET /api/workbench/inventory`
- `GET /api/workbench/import-receipts`
- `POST /api/workbench/import-receipts`
- `GET /api/workbench/warehouse-pick-requests`
- `PATCH /api/workbench/warehouse-pick-requests/:type/:id/complete`
- `GET /api/workbench/stocktakings`
- `POST /api/workbench/stocktakings`
- `GET /api/workbench/faulty-products`
- `POST /api/workbench/faulty-products`

## 10. Luồng Technical Staff

### Mục tiêu demo

Kỹ thuật xem hàng lỗi/bảo hành và cập nhật trạng thái xử lý.

### Route

- FE: `/staff/tech-staff`
- BE: `/api/workbench/*` và `/api/tech/*`

### Luồng demo

1. Technical Staff đăng nhập.
2. Xem danh sách hàng lỗi.
3. Cập nhật trạng thái: `REPAIRING`, `WARRANTY`, `DISPOSAL`, `RESOLVED`.
4. Xem lịch hẹn, kết quả chẩn đoán, linh kiện nếu có dữ liệu seed.

### API thật

- `GET /api/workbench/faulty-products`
- `PATCH /api/workbench/faulty-products/:id/status`
- `GET /api/tech/appointments`
- `GET /api/tech/diagnostics`
- `GET /api/tech/parts`

### Lưu ý demo

- Luồng kỹ thuật chưa có phiếu kiểm tra đầy đủ, upload minh chứng, duyệt phương án xử lý nhiều cấp.

## 11. Luồng Store Supervisor

### Mục tiêu demo

Supervisor là người quản lý tại một chi nhánh được phân công. Supervisor không quản lý toàn hệ thống; dữ liệu tồn kho, đơn, nhân sự và bảo hành phải đi theo branch scope của chi nhánh đó.

### Route

- FE: `/admin/supervisor`
- UI shell: dùng giao diện branch/staff workbench, không dùng kiểu admin toàn cục.
- BE: `/api/workbench/*`, `/api/access-management/*`

### Luồng demo

1. Supervisor đăng nhập.
2. Hệ thống lấy chi nhánh được gán từ `BranchStaff` và `Branch.managerId`.
3. Sidebar hiển thị chi nhánh làm việc giống staff workbench.
4. Xem thông tin chi nhánh đang quản lý.
5. Xem nhân sự thuộc chi nhánh đó.
6. Xem tồn kho chi nhánh.
7. Xem đơn POS, đơn online, ticket/hàng lỗi trong phạm vi chi nhánh.
8. Theo dõi hoặc phê duyệt các yêu cầu chi nhánh nếu có quyền `workflow.approve`.

### API thật

- `GET /api/workbench/overview`
- `GET /api/workbench/branches`
- `GET /api/workbench/inventory`
- `GET /api/workbench/pos-orders`
- `GET /api/workbench/online-orders`
- `GET /api/workbench/transfers`
- `GET /api/workbench/faulty-products`
- `GET /api/access-management/users`

### Lưu ý demo

- Seed hiện có `supervisor.q1@roborock.com` gắn Chi Nhánh Quận 1 và `supervisor.q7@roborock.com` gắn Chi Nhánh Quận 7.
- Các API `/api/workbench/*` đã tính branch scope theo user đăng nhập.
- Bảng nhân sự trên FE phải lọc theo chi nhánh được gán cho Supervisor.
- Chưa có màn duyệt cấp chi nhánh hoàn chỉnh cho mọi nghiệp vụ.

## 12. Luồng Operations Manager

### Mục tiêu demo

Operations Manager xem vận hành toàn hệ thống hoặc theo scope, tạo/duyệt chuyển kho và theo dõi tồn kho.

### Route

- FE: `/admin/operations`
- BE: `/api/workbench/*`

### Luồng demo

1. Operations Manager đăng nhập.
2. Xem dashboard vận hành.
3. Xem tồn kho toàn hệ thống/theo chi nhánh tùy scope.
4. Tạo yêu cầu chuyển kho.
5. Duyệt, từ chối hoặc hoàn tất transfer nếu có `workflow.approve`.
6. Theo dõi kiểm kê, nhập kho, hàng lỗi.

### API thật

- `GET /api/workbench/overview`
- `GET /api/workbench/branches`
- `GET /api/workbench/warehouses`
- `GET /api/workbench/inventory`
- `GET /api/workbench/transfers`
- `POST /api/workbench/transfers`
- `PATCH /api/workbench/transfers/:id/status`
- `GET /api/workbench/stocktakings`
- `GET /api/workbench/faulty-products`

## 13. Luồng HR Manager

### Mục tiêu demo

HR xem dữ liệu nhân sự, sửa vai trò/chi nhánh của nhân viên, xem chấm công, bảng lương và tạo hồ sơ ứng viên.

### Route

- FE: `/admin/hr`
- BE: `/api/hr/*`, `/api/access-management/*`

### Luồng demo

1. HR Manager đăng nhập.
2. Xem danh sách nhân sự nếu có quyền `user.read`.
3. Bấm `Sửa` tại một nhân viên.
4. Chỉnh vai trò của nhân viên.
5. Chỉnh chi nhánh làm việc của nhân viên.
6. Lưu thay đổi; backend cập nhật role và branch assignment.
7. Xem chấm công.
8. Xem bảng lương.
9. Xem và tạo ứng viên tuyển dụng.

### API thật

- `GET /api/access-management/users`
- `GET /api/access-management/roles`
- `PATCH /api/access-management/users/:id/role`
- `PUT /api/access-management/users/:id/branches`
- `GET /api/hr/attendance`
- `GET /api/hr/payroll`
- `GET /api/hr/candidates`
- `POST /api/hr/candidates`

### Lưu ý demo

- Chưa có đủ CRUD nhân sự, hợp đồng, duyệt lương, workflow nghỉ phép.

## 14. Luồng BOD/BDO

### Mục tiêu demo

BOD/BDO xem dữ liệu phát triển kinh doanh và một số chỉ số tổng hợp.

### Route

- FE: `/admin/bdo`
- BE: `/api/bdo/*`, `/api/workbench/bdo-summary`

### Luồng demo

1. BOD/BDO đăng nhập.
2. Xem đối tác.
3. Xem chiến dịch.
4. Xem lead.
5. Xem hợp đồng.
6. Xem hiệu suất/tổng hợp.

### API thật

- `GET /api/bdo/partners`
- `GET /api/bdo/campaigns`
- `GET /api/bdo/leads`
- `GET /api/bdo/contracts`
- `GET /api/bdo/performance`
- `GET /api/workbench/bdo-summary`

### Lưu ý demo

- Tên route frontend hiện là `/admin/bdo`; trong tài liệu role có thể gọi là BOD hoặc BDO tùy ngữ cảnh dự án.
- Chưa có luồng phê duyệt nhập hàng, xử lý hàng lỗi cấp BOD hoàn chỉnh.

## 15. Luồng tồn kho và chuyển kho

### Luồng chuyển kho đang có

1. User có `inventory.outbound.create` tạo transfer:
   - kho đi
   - kho đến
   - sản phẩm
   - số lượng
   - ghi chú
2. Backend kiểm tra kho đi/kho đến theo branch scope.
3. Transfer tạo với trạng thái `PENDING`.
4. User có `workflow.approve` cập nhật:
   - `APPROVED`
   - `REJECTED`
   - `COMPLETED`
5. Danh sách transfer cập nhật lại trên workbench.

### API

- `GET /api/workbench/transfers`
- `POST /api/workbench/transfers`
- `PATCH /api/workbench/transfers/:id/status`

### Model chính

- `TransferRequest`
- `TransferRequestItem`
- `Warehouse`
- `Inventory`
- `InventoryTransaction`

## 16. Luồng nhập kho

### Luồng đang có

1. Warehouse Staff hoặc role có `inventory.inbound.create` mở màn nhập hàng.
2. Chọn kho nhập.
3. Chọn nhà cung cấp.
4. Chọn sản phẩm, số lượng, giá nhập.
5. Tạo phiếu nhập.
6. Backend tạo `ImportReceipt` và `ImportReceiptItem`.

### API

- `GET /api/workbench/import-receipts`
- `POST /api/workbench/import-receipts`

### Model chính

- `ImportReceipt`
- `ImportReceiptItem`
- `Supplier`
- `Warehouse`
- `Product`

## 17. Luồng kiểm kê

### Luồng đang có

1. User có `stocktake.read` xem danh sách kiểm kê.
2. User có `stocktake.create` tạo phiếu kiểm kê.
3. Nhập số lượng hệ thống và số lượng thực tế cho sản phẩm.
4. Backend tạo `Stocktaking` và `StocktakingItem`.

### API

- `GET /api/workbench/stocktakings`
- `POST /api/workbench/stocktakings`

### Model chính

- `Stocktaking`
- `StocktakingItem`
- `Inventory`

## 18. Luồng hàng lỗi/bảo hành demo

### Luồng đang có

1. Kho hoặc nhân sự có `repair.create` tạo hàng lỗi.
2. Technical Staff hoặc role có `repair.read` xem danh sách hàng lỗi.
3. Role có `repair.update` cập nhật trạng thái xử lý.
4. Trạng thái hiện có: `PENDING`, `REPAIRING`, `WARRANTY`, `DISPOSAL`, `DESTROYED`, `RESOLVED`.

### API

- `GET /api/workbench/faulty-products`
- `POST /api/workbench/faulty-products`
- `PATCH /api/workbench/faulty-products/:id/status`

### Model chính

- `FaultyProduct`
- `DiagnosticResult`
- `InventoryTransaction`

## 19. Luồng đơn online và xuất kho

### Luồng đang có

1. Customer tạo/checkout đơn online ở website.
2. CSKH hoặc role có `customer.read` xem danh sách đơn online.
3. Role có quyền phù hợp cập nhật trạng thái đơn.
4. Warehouse Staff xem pick request từ đơn online/POS.
5. Warehouse Staff hoàn tất pick request.

### API

- `GET /api/workbench/online-orders`
- `PATCH /api/workbench/online-orders/:id/status`
- `GET /api/workbench/warehouse-pick-requests`
- `PATCH /api/workbench/warehouse-pick-requests/:type/:id/complete`

### Model chính

- `Order`
- `OrderItem`
- `OrderStatusHistory`
- `Payment`
- `InventoryTransaction`

## 20. Permission quan trọng cho demo

| Nhóm | Permission tiêu biểu |
| --- | --- |
| Content | `product.read`, `product.create`, `product.update`, `category.read`, `banner.read`, `video.read`, `page_section.read` |
| Access | `user.read`, `user.update`, `role.read`, `role.update`, `permission.assign`, `audit_log.read` |
| POS | `pos.sale.create`, `pos.sale.read`, `pos.checkout.create` |
| Kho | `inventory.read`, `inventory.inbound.create`, `inventory.outbound.create`, `stocktake.read`, `stocktake.create` |
| Workflow | `workflow.approve` |
| CSKH/Kỹ thuật | `customer.read`, `repair.read`, `repair.create`, `repair.update`, `repair.part.read` |
| HR | `hr.attendance.read`, `hr.payroll.read`, `hr.recruitment.read`, `hr.recruitment.create` |
| BDO | `bdo.read`, `partner.read`, `marketing.campaign.read`, `marketing.lead.read`, `contract.read` |
| Báo cáo | `analytics.read` |

## 21. Kịch bản demo nhanh đề xuất

### Demo 1: CMS đổi website

1. Đăng nhập Product Manager.
2. Vào `/admin/product-manager`.
3. Sửa banner hoặc section trang chủ.
4. Mở website `/`.
5. Xác nhận nội dung public thay đổi.
6. Vào System Admin audit log để thấy thao tác được ghi nhận.

### Demo 2: POS bán tại quầy

1. Đăng nhập POS Staff.
2. Vào `/staff/pos-staff`.
3. Mở ca nếu cần.
4. Tìm sản phẩm, thêm vào giỏ.
5. Chọn tiền mặt/thẻ/chuyển khoản.
6. Xác nhận thu tiền.
7. Xem đơn POS mới trong danh sách.

### Demo 3: Kho xử lý nhập/xuất

1. Đăng nhập Warehouse Staff.
2. Vào tồn kho để xem SKU.
3. Tạo phiếu nhập kho.
4. Xem pick request.
5. Hoàn tất pick request.
6. Tạo phiếu kiểm kê hoặc hàng lỗi.

### Demo 4: Operations chuyển kho

1. Đăng nhập Operations Manager.
2. Vào `/admin/operations`.
3. Xem tồn kho nhiều chi nhánh.
4. Tạo yêu cầu chuyển kho.
5. Duyệt hoặc hoàn tất transfer.

### Demo 5: System Admin đổi quyền

1. Đăng nhập System Admin.
2. Vào `/admin/system-admin`.
3. Chọn user.
4. Đổi role hoặc gán chi nhánh.
5. Cập nhật permission của role.
6. Kiểm tra user bị giới hạn route theo quyền mới.

## 22. Rule khi thuyết trình

- Nói rõ đây là bản demo luồng vận hành thật theo code hiện tại.
- Với các role chưa có domain hoàn chỉnh, gọi là workbench demo thay vì module hoàn thiện.
- Không hứa các chức năng chưa có như hoàn tiền, bảo hành nhiều cấp, in hóa đơn, approval chain đầy đủ.
- Khi cần chứng minh dữ liệu thật, ưu tiên mở Network hoặc gọi trực tiếp các API trong tài liệu này.
