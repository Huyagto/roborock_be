# Mô tả nghiệp vụ hệ thống RoboPremium

Tài liệu này là source of truth cho nghiệp vụ backend, frontend và database. Khi làm feature mới, luôn đọc phần rule chung trước, sau đó mới đi vào domain tương ứng.

## 1. Mục tiêu hệ thống

RoboPremium là hệ thống bán lẻ đa chi nhánh cho sản phẩm robot gia dụng cao cấp như robot hút bụi, máy lau sàn, dock sạc và phụ kiện.

Hệ thống có 3 nhóm giao diện:

1. Customer
2. Staff
3. Admin / Management

Công nghệ chính:

- Frontend: Next.js App Router
- Backend: Node.js REST API
- Database: PostgreSQL
- ORM: Prisma
- Authentication: JWT access token + refresh token
- Validation: Zod
- Media: Cloudinary hoặc dịch vụ tương đương

## 2. Rule bắt buộc

Các rule này cao hơn mọi chi tiết trong từng module.

1. Không có kho tổng, central warehouse, main warehouse hoặc distribution center.
2. Mỗi chi nhánh sở hữu kho riêng của chi nhánh đó.
3. Product lifecycle không có `OUT_OF_STOCK`.
4. Tình trạng hết hàng phải suy ra từ branch availability, tồn kho khả dụng và policy preorder/backorder.
5. Không dùng chung flow Online Order và POS Order.
6. Không gộp Return và Refund.
7. Không chỉnh quantity tồn kho trực tiếp.
8. Mọi thay đổi tồn kho phải đi qua inventory transaction.
9. Giá, khuyến mãi, phí vận chuyển và tổng tiền luôn do backend tính lại.
10. Frontend không tự quyết định workflow owner, approver hoặc next status.
11. Permission luôn kiểm tra ở backend.
12. Không tin role, branch scope hoặc permission gửi từ frontend.
13. Level 1 không được bỏ qua Store Supervisor.
14. Level 2 không gửi trực tiếp BOD.
15. BOD không trả thẳng task về Level 1.
16. System Admin không duyệt nghiệp vụ kinh doanh.
17. Product Manager không chỉnh tồn kho, không tạo transfer, không xử lý refund.
18. HR Manager không định nghĩa permission.
19. Không hard-code Product, Category, Branch, Page hoặc Media URL trong frontend production flow.
20. Nghiệp vụ nhạy cảm phải có audit log.

## 3. Cấp bậc và quyền sở hữu domain

### 3.1 Cấp bậc tổ chức

```text
Level 1 -> Level 2 -> Level 3 -> Level 4
```

Luồng phản hồi:

```text
Level 4 -> Level 3 -> Level 2 -> Level 1
```

Không được bỏ qua cấp trung gian.

### 3.2 Role theo cấp

| Level | Role | Nhiệm vụ chính |
| --- | --- | --- |
| Customer | Customer | Xem sản phẩm, giỏ hàng, checkout, theo dõi đơn, tạo ticket, tạo return request |
| Level 1 | POS Staff | Bán hàng tại quầy, tạo POS order, thu tiền, xác nhận serial |
| Level 1 | Customer Service Staff | Xử lý ticket, online order queue, return/refund proposal |
| Level 1 | Warehouse Staff | Picking, packing, receiving, transfer out/in, stock count, quarantine |
| Level 1 | Technical Staff | Kiểm tra kỹ thuật, chẩn đoán lỗi, đề xuất kết luận kỹ thuật |
| Level 2 | Store Supervisor | Cầu nối bắt buộc giữa Level 1 và Level 3, kiểm tra/duyệt cấp chi nhánh |
| Level 3 | Operations Manager | Điều phối vận hành, transfer, stock request, purchase request |
| Level 3 | Product Manager | Catalog, content, pricing, promotion, policy, supplier assignment |
| Level 3 | HR Manager | Nhân sự, branch assignment, role assignment trong phạm vi được phép |
| Level 4 | BOD | Duyệt quyết định có ảnh hưởng lớn theo policy |
| Technical | System Admin | Role, permission, workflow definition, integration, system config |

### 3.3 Ranh giới domain

- Product Manager không sở hữu inventory, warehouse task, transfer, order, refund, repair execution, HR, role/permission hoặc workflow engine.
- Operations Manager không chỉnh nội dung sản phẩm, SEO, media hoặc pricing master nếu thuộc Product Manager.
- Warehouse Staff chỉ xử lý task được giao, không tự phê duyệt điều chuyển và không tự chỉnh tồn kho.
- Technical Staff chỉ đưa kết luận kỹ thuật, không tự duyệt refund hoặc replacement.
- System Admin cấu hình hệ thống, không phê duyệt nghiệp vụ kinh doanh.

## 4. Chi nhánh, kho và tồn kho

### 4.1 Nguyên tắc dữ liệu

```text
Branch -> Warehouse -> Product -> Quantity / Serial
```

Mỗi warehouse phải thuộc về một branch. Hệ thống không tạo warehouse không branch để làm kho tổng.

Khả năng bán của một sản phẩm tại một chi nhánh được tính từ:

- Product lifecycle status
- Branch selling availability
- Available quantity tại warehouse của chi nhánh
- Serial policy nếu sản phẩm yêu cầu serial
- Preorder/backorder policy
- Stop-sale hoặc scheduled launch policy

### 4.2 Inventory transaction

Không update trực tiếp `availableQuantity`, `faultyQuantity` hoặc serial state từ controller/service nghiệp vụ. Service phải tạo transaction trước, sau đó cập nhật snapshot tồn kho trong cùng database transaction.

Loại transaction chuẩn:

- GOODS_RECEIPT
- POS_SALE
- ONLINE_SALE
- TRANSFER_OUT
- TRANSFER_IN
- CUSTOMER_RETURN_RECEIPT
- SUPPLIER_RETURN
- STOCKTAKE_ADJUSTMENT
- FAULTY_QUARANTINE
- FAULTY_RELEASE

Inventory transaction tối thiểu cần:

- branchId
- warehouseId
- productId
- serialId nếu có
- quantity
- type
- referenceType
- referenceId
- createdBy
- createdAt

## 5. Customer flow

### 5.1 Browse và content

```text
Home -> Category -> Product list -> Product detail
```

Frontend phải gọi API thật cho:

- categories
- products
- branches
- pages
- articles
- media URLs

Không hard-code dữ liệu nghiệp vụ trong frontend production flow.

### 5.2 Cart

Khách chưa đăng nhập:

```text
Add product -> localStorage cart
```

Sau khi đăng nhập:

```text
Local cart -> Merge database cart -> Sync frontend
```

Backend phải kiểm tra:

- Product còn được bán
- Product được phép bán tại chi nhánh đã chọn
- Số lượng hợp lệ
- Tồn kho khả dụng hoặc policy cho phép preorder/backorder
- Giá hiện hành
- Promotion hiện hành

### 5.3 Checkout online

```text
Cart
-> Chọn địa chỉ
-> Chọn chi nhánh phục vụ
-> Backend kiểm tra tồn kho và policy
-> Backend tính lại giá
-> Chọn phương thức thanh toán
-> Tạo Online Order
-> Tạo Payment
-> Xác nhận kết quả
```

Online order status:

```text
PENDING_CONFIRMATION
-> CONFIRMED
-> PREPARING
-> READY_TO_SHIP
-> SHIPPING
-> DELIVERED
```

Nhánh hủy:

```text
PENDING_CONFIRMATION / CONFIRMED / PREPARING -> CANCELLED
```

Không được chuyển status tùy ý. Service phải kiểm tra allowed transition.

## 6. POS flow

POS là flow riêng với online order.

```text
DRAFT
-> PENDING_PAYMENT
-> PAID
-> COMPLETED
```

Nhánh hủy:

```text
DRAFT / PENDING_PAYMENT -> CANCELLED
```

POS Staff được:

- Tìm sản phẩm
- Tạo POS order
- Xác nhận serial nếu sản phẩm yêu cầu
- Thu tiền
- In hoặc xem hóa đơn
- Gửi đề xuất trả hàng

POS Staff không được:

- Tự chỉnh tồn kho
- Tự duyệt hoàn tiền
- Tự sửa giá sản phẩm
- Tự bỏ qua Store Supervisor

## 7. Payment flow

Phương thức thanh toán chuẩn:

- CASH
- CARD
- BANK_TRANSFER
- MOMO
- VNPAY
- COD

Online được dùng:

- CARD
- BANK_TRANSFER
- MOMO
- VNPAY
- COD

POS được dùng:

- CASH
- CARD
- BANK_TRANSFER
- MOMO
- VNPAY

Payment status chuẩn:

```text
PENDING -> PROCESSING -> SUCCEEDED
```

Nhánh lỗi:

```text
PROCESSING -> FAILED
```

Trạng thái khác:

- CANCELLED
- PARTIALLY_REFUNDED
- REFUNDED

Không dùng đồng thời `PAID` và `SUCCESS` trong Payment status. Nếu cần hiển thị “đã thanh toán”, frontend map từ `SUCCEEDED`.

## 8. Customer Service, return và refund

### 8.1 Customer Service

Customer Service Staff xử lý:

- Online order queue
- Ticket
- Delivery exception
- Return proposal
- Refund proposal
- Customer contact log

Luồng chung:

```text
Tiếp nhận vấn đề
-> Thu thập thông tin
-> Tạo proposal
-> Gửi Store Supervisor
```

Customer Service Staff không tự duyệt hoàn tiền.

### 8.2 Return

Return là quy trình nhận lại sản phẩm, không đồng nghĩa với refund.

```text
DRAFT
-> SUBMITTED
-> PENDING_CUSTOMER_SERVICE_REVIEW
-> PENDING_SUPERVISOR_REVIEW
-> PENDING_TECHNICAL_INSPECTION nếu cần
-> APPROVED hoặc REJECTED
-> WAITING_FOR_PRODUCT
-> PRODUCT_RECEIVED
-> COMPLETED
```

Trạng thái khác:

- CANCELLED

Lý do return:

- DEFECTIVE
- WRONG_PRODUCT
- DAMAGED_DURING_DELIVERY
- MISSING_ACCESSORY
- NOT_AS_DESCRIBED
- OTHER

### 8.3 Refund

Refund là quy trình hoàn tiền riêng. Không phải mọi return đều có refund, và không phải mọi refund đều cần BOD.

```text
DRAFT
-> PENDING_CUSTOMER_SERVICE_REVIEW
-> PENDING_SUPERVISOR_REVIEW
-> PENDING_OPERATIONS_REVIEW
-> PENDING_BOD_APPROVAL nếu policy yêu cầu
-> APPROVED
-> PROCESSING
-> COMPLETED
```

Trạng thái khác:

- FAILED
- REJECTED
- CANCELLED

Backend policy quyết định approvalRequired, currentApprover, nextLevel và reason.

## 9. Warehouse và operations flow

### 9.1 Stock request

```text
Level 1 tạo yêu cầu
-> PENDING_SUPERVISOR
-> Store Supervisor kiểm tra
-> PENDING_OPERATIONS
-> Operations Manager xử lý
```

Trạng thái:

- DRAFT
- PENDING_SUPERVISOR
- NEEDS_MORE_INFORMATION
- PENDING_OPERATIONS
- APPROVED
- REJECTED
- FULFILLED
- CANCELLED

### 9.2 Branch transfer

Không có kho tổng.

```text
Source Branch -> In Transit -> Destination Branch
```

Luồng đầy đủ:

```text
DRAFT
-> PENDING_SOURCE_SUPERVISOR
-> PENDING_OPERATIONS
-> APPROVED
-> PREPARING
-> IN_TRANSIT
-> PENDING_DESTINATION_CONFIRMATION
-> COMPLETED
```

Trạng thái khác:

- REJECTED
- CANCELLED

Trách nhiệm:

- Source Warehouse Staff chuẩn bị hàng, quét serial, xác nhận xuất.
- Source Store Supervisor xác nhận nguồn hàng.
- Operations Manager duyệt kế hoạch điều chuyển.
- Destination Warehouse Staff nhận hàng và kiểm tra.
- Destination Store Supervisor xác nhận hoàn tất.

### 9.3 Goods receiving

```text
DRAFT
-> RECEIVING
-> PENDING_SUPERVISOR_CONFIRMATION
-> CONFIRMED
```

Nếu có sai lệch:

```text
RECEIVING -> DISCREPANCY_REPORTED
```

Loại sai lệch:

- DAMAGED
- MISSING
- WRONG_ITEM
- SERIAL_MISMATCH

### 9.4 Technical inspection

```text
PENDING
-> ASSIGNED
-> IN_PROGRESS
-> DRAFT_DIAGNOSIS
-> SUBMITTED
-> PENDING_SUPERVISOR_REVIEW
-> CONFIRMED
```

Trạng thái khác:

- REQUIRES_MORE_INFORMATION
- CANCELLED

Kết quả kỹ thuật:

- NO_FAULT_FOUND
- REPAIRABLE
- NOT_REPAIRABLE
- ELIGIBLE_FOR_REPLACEMENT
- CUSTOMER_CAUSED_DAMAGE
- MISSING_COMPONENT

## 10. Purchase flow

### 10.1 Purchase request

```text
DRAFT
-> PENDING_OPERATIONS_REVIEW
-> PENDING_BOD_APPROVAL nếu policy yêu cầu
-> APPROVED
-> CONVERTED_TO_PURCHASE_ORDER
```

Nhánh khác:

- REJECTED
- CANCELLED

### 10.2 Purchase order

```text
DRAFT
-> APPROVED
-> SENT_TO_SUPPLIER
-> PARTIALLY_RECEIVED
-> RECEIVED
```

Nhánh khác:

- CANCELLED

Product Manager chỉ gán supplier cho product. Operations/Purchase flow mới tạo purchase request hoặc purchase order.

## 11. Product Manager domain

Product Manager quản lý:

- Product catalog
- Category
- Media
- Specification
- Pricing
- Promotion
- Warranty policy
- Serial policy
- Branch selling availability
- Supplier assignment
- Customer-facing content
- SEO
- Publishing

Product Manager không quản lý:

- Tồn kho vật lý
- Điều chuyển
- Warehouse tasks
- Customer order
- Refund
- Repair execution
- Nhân sự
- Role/permission
- Workflow system

### 11.1 Product lifecycle

Trạng thái Product:

- DRAFT
- PENDING_REVIEW
- ACTIVE
- TEMPORARILY_HIDDEN
- INACTIVE
- DISCONTINUED

Không dùng `OUT_OF_STOCK` làm Product status.

### 11.2 Product policy

Warranty policy:

- warrantyMonths
- warrantyStartRule
- warrantyConditions
- warrantyExclusions
- requiredEvidence
- repairPolicy
- replacementPolicy

Branch selling availability:

- ONLINE_AND_POS
- ONLINE_ONLY
- POS_ONLY
- PREORDER_ONLY
- NOT_AVAILABLE
- SCHEDULED_LAUNCH
- STOP_SALE

Order policy:

- preorderAllowed
- backorderAllowed
- reservationPolicy
- sellWhenUnavailable
- safetyStockRecommendation

Serial policy:

- serialRequired
- requiredAtReceipt
- requiredAtPOS
- serialFormat
- validationPattern
- warrantyLinkedToSerial

Màn branch selling availability và policy không được chỉnh tồn kho.

### 11.3 Pricing

Loại giá:

- LIST_PRICE
- ONLINE_PRICE
- POS_PRICE
- PROMOTIONAL_PRICE

Pricing status:

```text
DRAFT
-> PENDING_REVIEW
-> PENDING_BOD_APPROVAL nếu policy yêu cầu
-> APPROVED
-> SCHEDULED
-> ACTIVE
-> EXPIRED
```

Nhánh khác:

- REJECTED
- CANCELLED

Frontend không hard-code ngưỡng duyệt. Backend trả:

- approvalRequired
- currentApprover
- nextLevel
- reason

### 11.4 Promotion

Loại promotion:

- FIXED_AMOUNT
- PERCENTAGE
- BUNDLE
- FREE_ACCESSORY
- CHANNEL_SPECIFIC_PRICE

Promotion status:

- DRAFT
- PENDING_REVIEW
- SCHEDULED
- ACTIVE
- PAUSED
- EXPIRED
- CANCELLED

Không có loyalty hoặc membership promotion trong phạm vi hiện tại.

### 11.5 Supplier assignment

Product Manager chỉ gán quan hệ Product-Supplier.

Dữ liệu:

- primarySupplier
- secondarySupplier
- supplierSku
- referencePurchasePrice
- minimumOrderQuantity
- leadTime
- warrantySupport
- contractReference
- effectiveDate
- expiryDate

Product Manager không tạo purchase order trong module này.

### 11.6 Customer-facing content

Product Manager được quản lý nội dung bằng component frontend có sẵn.

Được:

- Quản lý trang
- Quản lý banner
- Quản lý section
- Quản lý menu nội dung
- Quản lý media
- Quản lý SEO
- Preview
- Lên lịch xuất bản
- Khôi phục phiên bản

Không được:

- Viết HTML
- Viết CSS
- Viết JavaScript
- Tạo React component
- Tạo route
- Chỉnh responsive code
- Chỉnh design token
- Chèn script tùy ý

Content status:

- DRAFT
- PENDING_REVIEW
- SCHEDULED
- PUBLISHED
- HIDDEN
- EXPIRED
- ARCHIVED

Content type:

- PAGE
- BANNER
- SECTION
- NAVIGATION
- PRODUCT_CONTENT
- CATEGORY_CONTENT
- STATIC_PAGE

## 12. HR, delegation, BOD và System Admin

### 12.1 HR Manager

HR Manager quản lý:

- Employee profile
- Employee account
- Role assignment
- Branch assignment
- Employee transfer
- Same-level delegation
- Organization structure
- Assignment history

HR Manager không quản lý payroll, attendance, leave, product, inventory, refund hoặc permission definition.

### 12.2 Delegation

Delegation chỉ áp dụng:

- Cùng level
- Role tương thích
- Có thời gian hiệu lực
- Có scope rõ ràng
- Có audit history

Trạng thái:

- SCHEDULED
- ACTIVE
- EXPIRED
- REVOKED

Delegation không làm thay đổi role gốc.

### 12.3 BOD

BOD chỉ nhận yêu cầu từ Level 3.

BOD có thể xử lý:

- Purchase approval
- Refund approval
- Supplier return approval
- Sensitive pricing approval
- Sensitive role approval nếu có policy

BOD không xử lý task Level 1, không chỉnh Product, Inventory, Workflow hoặc nhân sự.

Actions:

- APPROVE
- REJECT
- REQUEST_INFORMATION

Kết quả trả về Level 3, không trả thẳng Level 1.

### 12.4 System Admin

System Admin quản lý:

- Roles
- Permissions
- System users
- Workflow definitions
- Workflow versions
- Approval policies
- Organization routing
- Delegation routing
- Integrations
- Notification templates
- System audit logs
- Technical settings

System Admin không duyệt purchase, refund, giá, inventory, product content hoặc order.

## 13. Workflow chung

Workflow status:

- DRAFT
- SUBMITTED
- IN_REVIEW
- WAITING_FOR_INFORMATION
- APPROVED
- REJECTED
- CANCELLED
- COMPLETED

Workflow decision:

- APPROVE
- REJECT
- REQUEST_INFORMATION

Backend quyết định:

- current owner
- bước tiếp theo
- điều kiện nâng cấp
- quyền hành động
- allowed transition
- audit log

Frontend chỉ hiển thị thông tin backend trả về.

## 14. Permission rules

Backend phải kiểm tra:

- authenticated user
- role
- organization level
- branch scope
- delegation
- current workflow owner
- current entity status
- allowed transition
- approval policy

Frontend chỉ dùng permission để:

- Ẩn/hiện UI
- Chặn thao tác sớm
- Hiển thị thông báo

Không tin role, branchId, permission hoặc nextApprover gửi từ frontend.

## 15. API architecture

```text
Route
-> Validation
-> Authentication
-> Authorization
-> Controller
-> Service
-> Repository
-> Prisma
-> Database
```

Controller:

- Nhận request
- Lấy params/query/body/files đã validate
- Gọi service
- Trả response

Service:

- Business rules
- Status transition
- Permission nâng cao
- Transaction
- Workflow
- Audit log

Repository:

- Chỉ truy cập database
- Không chứa business rule
- Không quyết định permission

## 16. Response format

Thành công:

```json
{
  "success": true,
  "message": "Operation completed successfully",
  "data": {}
}
```

Lỗi:

```json
{
  "success": false,
  "error": {
    "code": "INVALID_STATUS_TRANSITION",
    "message": "Không thể chuyển sang trạng thái yêu cầu",
    "details": {}
  }
}
```

Không trả Prisma error trực tiếp ra frontend.

## 17. Audit log

Các hành động quan trọng phải ghi audit:

- User status change
- Role assignment
- Branch assignment
- Product update
- Price change
- Promotion change
- Policy change
- Inventory transaction
- Transfer status change
- Return decision
- Refund decision
- Workflow decision
- Delegation creation/revoke
- Content publish/restore

Audit tối thiểu:

- actorUserId
- actorRole
- action
- entityType
- entityId
- oldValue
- newValue
- reason
- createdAt
- requestId hoặc workflowId nếu có

## 18. Frontend organization

```text
Page
-> Feature component
-> Hook
-> API service
-> apiRequest
-> Backend
```

Không gọi `fetch` trực tiếp trong page nếu có thể tránh.

Cấu trúc gợi ý:

```text
src/
├── app/
├── features/
│   └── <feature-name>/
│       ├── components/
│       ├── hooks/
│       ├── api/
│       ├── validation/
│       └── fixtures/
└── shared/
```

## 19. Backend organization

```text
src/
└── modules/
    └── <module-name>/
        ├── routes/
        ├── controller/
        ├── service/
        ├── repository/
        ├── validation/
        ├── dto/
        └── index.js
```

Module rule:

- Route chỉ khai báo middleware và mapping endpoint.
- Validation dùng Zod, không để controller tự parse thủ công.
- Controller không chứa nghiệp vụ lớn.
- Service là nơi đặt nghiệp vụ và transaction.
- Repository không nhận `req`, `res` hoặc frontend payload thô.

## 20. Product Manager API scope trước mắt

Ưu tiên triển khai theo thứ tự:

1. Categories
2. Products
3. Product media và variants
4. Product policy
5. Branch selling availability
6. Supplier assignment
7. Pricing
8. Promotion
9. Pages / sections / media
10. Articles

Product Manager API được phép:

- CRUD product catalog trong phạm vi lifecycle.
- CRUD category.
- Upload và quản lý media.
- Cập nhật specs, SEO, policy.
- Gán product-supplier.
- Cấu hình sản phẩm bán ở chi nhánh nào.

Product Manager API không được có endpoint:

- chỉnh `Inventory.availableQuantity` trực tiếp
- tạo transfer
- duyệt transfer
- xử lý refund
- xử lý order fulfillment
- thay đổi role/permission

## 21. Quy trình làm một feature

```text
1. Chốt nghiệp vụ
2. Chốt API contract
3. Dựng frontend bằng fixture
4. Làm backend
5. Nối API
6. Test full flow
7. Review chéo
```

Một feature chỉ hoàn thành khi:

- UI đúng
- API thật hoạt động
- Validation đầy đủ
- Permission backend đúng
- Status transition đúng
- Database transaction đúng
- Có loading/empty/error
- Không còn fixture trong production flow
- Có audit nếu cần
- Có review chéo
