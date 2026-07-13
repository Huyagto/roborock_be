# Kế hoạch hoàn thiện kiểm kê, thiếu hàng, điều chuyển và nhập hàng nhà cung cấp

> Tài liệu kế hoạch lịch sử. Trạng thái đã triển khai xem tại `WORKFLOW_IMPLEMENTATION_ACCEPTANCE.md`; các đoạn “chưa có” bên dưới mô tả baseline trước khi triển khai.

## 1. Kết luận về hệ thống hiện tại

Hệ thống **đã có luồng nhập hàng cơ bản**, gồm:

```text
Warehouse tạo ProcurementRequest
-> Store Supervisor duyệt
-> Operations review
-> BOD duyệt
-> Warehouse xác nhận COMPLETED
-> backend tạo ImportReceipt
-> cộng tồn Inventory
-> tạo InventoryTransaction loại GOODS_RECEIPT
```

Các thành phần hiện có:

- `Stocktaking`, `StocktakingItem`: kiểm kê số hệ thống và số thực tế.
- `TransferRequest`, `TransferRequestItem`: chuyển hàng giữa kho.
- `ProcurementRequest`, `ProcurementRequestItem`: yêu cầu nhập hàng qua Supervisor/Ops/BOD.
- `ImportReceipt`, `ImportReceiptItem`: phiếu nhập thực tế từ NCC.
- `InventoryTransaction`: lịch sử nhập, xuất, điều chuyển và điều chỉnh.
- Notification và audit cho các bước duyệt.

Tuy nhiên, luồng hiện tại chưa đủ để biểu diễn trọn vẹn nghiệp vụ đã chốt:

- Chưa có một hồ sơ thiếu hàng thống nhất nối kiểm kê, đơn khách, transfer và procurement.
- Transfer chỉ có `PENDING`, `APPROVED`, `COMPLETED`; chưa tách xuất, đang vận chuyển và nhận hàng.
- Procurement đi thẳng từ `BOD_APPROVED` sang `COMPLETED`; chưa có đặt hàng NCC, ETA, nhận một phần, kiểm nhận hoặc sai lệch.
- `ImportReceipt` có thể được tạo trực tiếp, làm phát sinh đường tắt bỏ qua procurement/BOD.
- Chưa ghi ordered quantity, received quantity, rejected quantity và remaining quantity riêng biệt.
- Chưa liên kết hàng nhập về với các chi nhánh/đơn khách đang thiếu.
- Chưa có purchase order hoặc mã xác nhận đặt hàng NCC.
- Chưa có bằng chứng/chứng từ, số hóa đơn NCC, số lô, serial, QC đầu vào và landed cost.

## 2. Chính sách nghiệp vụ đã chốt

### Tồn kho âm được phép

- Khách hàng luôn được đặt hàng dù chi nhánh hoặc toàn hệ thống đang thiếu.
- Tồn âm biểu diễn nhu cầu chưa đáp ứng, không phải lỗi kỹ thuật.
- Không chặn checkout và không bắt buộc reserve tồn.
- Mọi tồn âm hoặc đơn thiếu hàng phải sinh cảnh báo/hồ sơ xử lý, không được để là con số không có người phụ trách.

### Thứ tự bổ sung hàng

```text
1. Kiểm tra và xác nhận thiếu tại chi nhánh
2. Ưu tiên điều chuyển nội bộ từ chi nhánh khác
3. Chỉ khi toàn hệ thống không đủ mới trình BOD nhập NCC
```

### Trách nhiệm

- Warehouse chi nhánh cần: kiểm kê, khai báo thiếu, nhận hàng.
- Store Supervisor chi nhánh cần: duyệt nhu cầu bổ sung.
- Operations: xem tồn toàn hệ thống, chọn nguồn điều chuyển hoặc đề xuất nhập NCC.
- Store Supervisor chi nhánh nguồn: duyệt cho xuất hàng.
- Warehouse chi nhánh nguồn: lấy hàng, đóng gói, xác nhận thực xuất.
- Warehouse chi nhánh đích: kiểm đếm, xác nhận thực nhận.
- BOD: duyệt nhập hàng NCC khi không còn nguồn nội bộ phù hợp.
- Warehouse nhận hàng NCC: kiểm nhận thực tế và lập phiếu nhập.

## 3. Ranh giới module

Để giữ hệ thống clean, tách write logic khỏi `workbench`:

```text
src/modules/inventory-control/
  stocktaking
  inventory-ledger
  shortage-detection

src/modules/stock-replenishment/
  shortage-requests
  allocation
  internal-source-search

src/modules/transfers/
  transfer-approval
  dispatch
  receiving

src/modules/procurement/
  purchase-requests
  purchase-orders
  supplier-receiving
```

`workbench` chỉ tổng hợp read model và gọi application service. Không đặt state machine mới trong `workbench.repository.js`.

## 4. Mô hình dữ liệu cần bổ sung

### 4.1 `StockShortageRequest`

Hồ sơ trung tâm cho mọi nhu cầu thiếu hàng:

| Trường | Ý nghĩa |
|---|---|
| `id`, `code` | Mã yêu cầu thiếu hàng |
| `branchId`, `warehouseId` | Nơi đang cần hàng |
| `sourceType` | `STOCKTAKING`, `CUSTOMER_DEMAND`, `LOW_STOCK_ALERT`, `MANUAL` |
| `status` | Trạng thái xử lý thiếu hàng |
| `priority` | Mức ưu tiên |
| `requestedBy`, `storeApprovedBy`, `opsAssignedTo` | Chuỗi trách nhiệm |
| `reason`, `note` | Nguyên nhân và ghi chú |
| `requiredAt` | Hạn cần hàng |
| `createdAt`, `approvedAt`, `resolvedAt` | Mốc thời gian |
| `version` | Chống hai người xử lý đồng thời |

### 4.2 `StockShortageItem`

- `shortageRequestId`
- `productId`
- `systemQuantitySnapshot`
- `actualQuantitySnapshot` nullable
- `openDemandQuantity`
- `requestedQuantity`
- `approvedQuantity`
- `allocatedQuantity`
- `receivedQuantity`
- `remainingQuantity`

`remainingQuantity` nên tính từ ledger/allocations hoặc được cập nhật trong cùng transaction, không để FE tự gửi.

### 4.3 `ShortageOrderAllocation`

Liên kết nhu cầu với đơn khách:

- `shortageItemId`
- `orderId` hoặc `posOrderId`
- `orderItemId` hoặc `posOrderItemId`
- `quantity`
- `prioritySequence`
- `fulfilledQuantity`

Nhờ đó hàng về có thể cấp đúng đơn đang chờ, theo FIFO/priority.

### 4.4 `ShortageFulfillment`

Một shortage item có thể được đáp ứng bởi nhiều nguồn:

- `shortageItemId`
- `sourceType`: `TRANSFER`, `PROCUREMENT`, `MANUAL_ADJUSTMENT`
- `transferRequestItemId` hoặc `procurementRequestItemId`
- `plannedQuantity`
- `fulfilledQuantity`
- `status`

### 4.5 Mở rộng `TransferRequest`

Thêm:

- `shortageRequestId` nullable
- `proposedByOps`
- `sourceStoreApprovedBy`
- `dispatchedBy`
- `receivedBy`
- `dispatchedAt`, `receivedAt`
- `trackingCode` hoặc mã biên bản nội bộ
- `version`

`TransferRequestItem` thêm:

- `requestedQuantity`
- `approvedQuantity`
- `dispatchedQuantity`
- `receivedQuantity`
- `damagedQuantity`
- `missingQuantity`

### 4.6 `PurchaseOrder`

Không dùng `ProcurementRequest` để thay thế đơn đặt NCC.

`ProcurementRequest` là nhu cầu xin mua; sau BOD duyệt mới tạo `PurchaseOrder`:

- `id`, `code`
- `procurementRequestId`
- `supplierId`
- `warehouseId`
- `status`
- `orderedBy`
- `supplierOrderCode`
- `currency`
- `subtotal`, `shippingCost`, `otherCost`, `totalCost`
- `expectedAt`
- `orderedAt`, `confirmedAt`, `closedAt`
- `note`, `version`

`PurchaseOrderItem`:

- `purchaseOrderId`
- `productId`
- `orderedQuantity`
- `receivedQuantity`
- `rejectedQuantity`
- `remainingQuantity`
- `unitPrice`
- `taxAmount`

### 4.7 Mở rộng `ImportReceipt`

Thêm:

- `purchaseOrderId` nullable nhưng bắt buộc với nhập mua NCC chuẩn.
- `receiptCode`.
- `supplierInvoiceNumber`.
- `deliveryNoteNumber`.
- `receivedBy`, `inspectedBy`.
- `status`: `DRAFT`, `COUNTED`, `QC_PENDING`, `POSTED`, `REJECTED`, `CANCELLED`.
- `receivedAt`, `postedAt`.
- evidence/chứng từ.

`ImportReceiptItem` thêm:

- `orderedQuantitySnapshot`.
- `receivedQuantity`.
- `acceptedQuantity`.
- `rejectedQuantity`.
- `shortageQuantity`.
- `damageQuantity`.
- `batchNumber` nullable.
- danh sách serial nếu sản phẩm quản lý serial.
- `actualImportPrice`.

Chỉ quantity được chấp nhận mới cộng vào tồn bán được.

### 4.8 `InventoryAlert`

Lưu cảnh báo bền vững thay vì chỉ tính dashboard:

- `warehouseId`, `productId`
- `type`: `NEGATIVE_STOCK`, `BELOW_MINIMUM`, `STOCKTAKE_SHORTAGE`, `UNFULFILLED_ORDERS`
- `status`: `OPEN`, `ACKNOWLEDGED`, `LINKED_TO_REQUEST`, `RESOLVED`
- `detectedQuantity`, `threshold`
- `shortageRequestId`
- `detectedAt`, `resolvedAt`

Unique một alert mở theo warehouse/product/type để tránh spam.

## 5. Luồng kiểm kê hoàn chỉnh

### State machine

```text
DRAFT
-> COUNTING
-> SUBMITTED
-> STORE_REVIEWING
-> CONFIRMED
-> POSTED
```

Nhánh:

```text
STORE_REVIEWING -> RECOUNT_REQUIRED
STORE_REVIEWING -> REJECTED
RECOUNT_REQUIRED -> COUNTING
```

### Quy trình

1. Warehouse tạo phiên kiểm kê và hệ thống snapshot tồn tại thời điểm bắt đầu.
2. Warehouse nhập số thực tế; có thể quét theo SKU/serial.
3. Sau khi submit, số thực tế bị khóa; sửa phải tạo recount/version mới.
4. Supervisor xem chênh lệch từng item và lý do.
5. Khi xác nhận:
   - Ghi `STOCKTAKE_ADJUSTMENT`.
   - Cập nhật tồn hệ thống về số thực tế theo transaction.
   - Nếu thiếu vật lý, tạo discrepancy/alert.
   - Nếu cần bổ sung để phục vụ nhu cầu, tạo `StockShortageRequest`.
6. Chênh lệch kiểm kê và nhu cầu khách phải được hiển thị riêng.

## 6. Luồng yêu cầu thiếu hàng

### State machine

```text
DRAFT
-> WAITING_STORE_APPROVAL
-> STORE_APPROVED
-> OPS_REVIEWING
-> SOURCING
-> PARTIALLY_FULFILLED
-> FULFILLED
-> CLOSED
```

Nhánh:

```text
WAITING_STORE_APPROVAL -> REJECTED
OPS_REVIEWING -> NEED_MORE_INFO
SOURCING -> CANCELLED
```

### Nguồn tạo

- Warehouse tạo sau kiểm kê.
- Hệ thống tự tạo/gộp khi tồn âm hoặc có đơn không đủ hàng.
- Operations chủ động tạo từ dashboard toàn hệ thống.
- Không tạo nhiều request mở cho cùng warehouse/product; gộp quantity vào request hiện hành hoặc liên kết alert mới.

## 7. Tìm nguồn nội bộ

Operations cần read model theo từng sản phẩm:

```text
Chi nhánh
Tồn hệ thống
Tồn thực tế gần nhất
Nhu cầu đơn đang mở
Quantity đã cam kết cho transfer
Mức tồn an toàn
Số có thể điều chuyển
Tuổi dữ liệu kiểm kê
```

Công thức đề xuất:

```text
transferableQuantity =
  systemQuantity
  - safetyStock
  - openCustomerDemand
  - activeTransferCommitments
```

Tồn âm được phép, nhưng kho có `transferableQuantity <= 0` không được đề xuất làm nguồn.

## 8. Luồng điều chuyển nội bộ hoàn chỉnh

### State machine

```text
OPS_PROPOSED
-> WAITING_SOURCE_STORE_APPROVAL
-> SOURCE_STORE_APPROVED
-> SOURCE_WAREHOUSE_PICKING
-> DISPATCHED
-> IN_TRANSIT
-> DESTINATION_RECEIVING
-> COMPLETED
```

Nhánh:

```text
WAITING_SOURCE_STORE_APPROVAL -> REJECTED
SOURCE_WAREHOUSE_PICKING -> PARTIALLY_DISPATCHED
DESTINATION_RECEIVING -> PARTIALLY_RECEIVED
DESTINATION_RECEIVING -> DISCREPANCY_REPORTED
```

### Quy tắc

- Operations chọn kho nguồn và kho đích.
- Supervisor **chi nhánh nguồn** duyệt việc nhường hàng.
- Khi duyệt, quantity được đánh dấu committed để không xuất cho transfer khác.
- Warehouse nguồn ghi số thực xuất và evidence/biên bản.
- Lúc `DISPATCHED`: giảm tồn nguồn, ghi `TRANSFER_OUT`; quantity chuyển sang in-transit ledger.
- Warehouse đích ghi số thực nhận.
- Lúc nhận: tăng tồn đích theo số accepted, ghi `TRANSFER_IN`.
- Thiếu/hỏng khi vận chuyển phải mở discrepancy, không tự coi toàn bộ là đã nhận.
- Operations không thay Warehouse xác nhận thao tác vật lý.

## 9. Quyết định nhập NCC

Chỉ trình BOD khi Operations đã chạy sourcing và chứng minh:

- Không có kho nào có transferable quantity phù hợp; hoặc
- Điều chuyển chỉ đáp ứng một phần; hoặc
- Chi phí/thời gian điều chuyển không đáp ứng deadline.

Procurement request gửi BOD cần snapshot:

- Tồn từng chi nhánh.
- Tổng nhu cầu đơn khách.
- Transfer đang chạy.
- Quantity thiếu còn lại.
- NCC đề xuất và giá dự kiến.
- ETA dự kiến.
- Danh sách shortage request được giải quyết.

## 10. Luồng procurement và nhập hàng hoàn chỉnh

### 10.1 Purchase request

```text
DRAFT
-> WAITING_STORE_APPROVAL
-> STORE_APPROVED
-> OPS_REVIEWING
-> WAITING_BOD_APPROVAL
-> BOD_APPROVED
```

Warehouse không được tự bỏ qua Supervisor. Operations có thể tạo từ shortage đã review nhưng vẫn phải lưu lý do và snapshot sourcing.

### 10.2 Purchase order

Sau BOD duyệt:

```text
PO_DRAFT
-> SENT_TO_SUPPLIER
-> SUPPLIER_CONFIRMED
-> PARTIALLY_RECEIVED
-> FULLY_RECEIVED
-> CLOSED
```

Nhánh:

```text
SENT_TO_SUPPLIER -> SUPPLIER_REJECTED
SUPPLIER_CONFIRMED -> DELAYED
SUPPLIER_CONFIRMED -> CANCELLED
```

### 10.3 Nhận hàng NCC

```text
Warehouse tạo receipt từ PO
-> kiểm đếm thực tế
-> ghi thiếu/thừa/hỏng
-> QC đầu vào
-> POST receipt
-> cộng accepted quantity vào tồn
-> cập nhật received quantity của PO
-> cập nhật shortage fulfillment
```

Cho phép nhiều receipt cho một PO để nhận hàng nhiều đợt.

### Quy tắc quan trọng

- `BOD_APPROVED` không có nghĩa hàng đã được đặt.
- `SUPPLIER_CONFIRMED` không có nghĩa hàng đã về.
- `COMPLETED` không được đồng thời tạo receipt bằng quantity kế hoạch như hiện tại.
- Warehouse phải nhập số lượng thực nhận.
- Hàng rejected/damaged không cộng vào available stock.
- Đường tạo `ImportReceipt` trực tiếp chỉ dành cho opening balance hoặc nghiệp vụ ngoại lệ có permission riêng và audit bắt buộc.

## 11. Phân bổ hàng về nhu cầu đang chờ

Khi transfer hoặc receipt được post, allocation engine đề xuất:

1. Đơn khách có deadline/SLA cao nhất.
2. Đơn được tạo sớm nhất.
3. Shortage request đã được duyệt sớm nhất.
4. Chi nhánh có tồn âm lớn nhất.
5. Mức tồn an toàn tối thiểu.

Không tự chuyển hàng giữa chi nhánh sau khi nhập nếu chưa có transfer được duyệt. Allocation chỉ tạo đề xuất hoặc transfer draft.

Khi một shortage item đủ hàng:

- Chuyển `FULFILLED`.
- Đóng alert tương ứng.
- Thông báo Warehouse/CS xử lý các đơn đang chờ.
- Không tự động đánh dấu đơn đã xuất nếu Warehouse chưa pick.

## 12. API đề xuất

### Shortage

```text
GET    /api/stock-shortages
POST   /api/stock-shortages
GET    /api/stock-shortages/:id
POST   /api/stock-shortages/:id/actions/submit
POST   /api/stock-shortages/:id/actions/store-approve
POST   /api/stock-shortages/:id/actions/store-reject
POST   /api/stock-shortages/:id/actions/ops-review
GET    /api/stock-shortages/:id/source-options
POST   /api/stock-shortages/:id/actions/propose-transfer
POST   /api/stock-shortages/:id/actions/propose-procurement
GET    /api/stock-shortages/:id/history
```

### Transfer

```text
POST   /api/transfers/:id/actions/source-store-approve
POST   /api/transfers/:id/actions/source-store-reject
POST   /api/transfers/:id/actions/start-picking
POST   /api/transfers/:id/actions/dispatch
POST   /api/transfers/:id/actions/receive
POST   /api/transfers/:id/actions/report-discrepancy
GET    /api/transfers/:id/history
```

### Procurement/PO/receiving

```text
POST   /api/procurement-requests/:id/actions/store-approve
POST   /api/procurement-requests/:id/actions/ops-review
POST   /api/procurement-requests/:id/actions/submit-to-bod
POST   /api/procurement-requests/:id/actions/bod-approve
POST   /api/procurement-requests/:id/actions/bod-reject

POST   /api/purchase-orders
GET    /api/purchase-orders
GET    /api/purchase-orders/:id
POST   /api/purchase-orders/:id/actions/send
POST   /api/purchase-orders/:id/actions/confirm
POST   /api/purchase-orders/:id/actions/cancel

POST   /api/purchase-orders/:id/receipts
POST   /api/purchase-orders/:id/receipts/:receiptId/evidence
POST   /api/purchase-orders/:id/receipts/:receiptId/actions/count
POST   /api/purchase-orders/:id/receipts/:receiptId/actions/qc
POST   /api/purchase-orders/:id/receipts/:receiptId/actions/post
```

Ưu tiên action endpoint thay vì `PATCH status` chung để side effect rõ ràng.

## 13. RBAC

```text
stock_shortage.read
stock_shortage.create
stock_shortage.store_approve
stock_shortage.ops_review

transfer.read
transfer.propose
transfer.source_store_approve
transfer.pick
transfer.dispatch
transfer.receive
transfer.discrepancy

procurement.read
procurement.create
procurement.store_approve
procurement.ops_review
procurement.bod_approve

purchase_order.read
purchase_order.create
purchase_order.send
purchase_order.confirm

goods_receipt.read
goods_receipt.create
goods_receipt.count
goods_receipt.qc
goods_receipt.post
goods_receipt.exception_create
```

Backend permission và branch/warehouse scope là nguồn sự thật. FE chỉ ẩn/hiện action.

## 14. Notification và SLA

- Warehouse submit shortage -> Supervisor chi nhánh cần.
- Supervisor duyệt -> Operations.
- Operations đề xuất transfer -> Supervisor chi nhánh nguồn.
- Supervisor nguồn duyệt -> Warehouse nguồn.
- Dispatch -> Warehouse đích và Operations.
- Nhận sai lệch -> Operations và hai Supervisor.
- Không có nguồn nội bộ -> BOD.
- BOD duyệt -> Procurement/Operations tạo PO.
- NCC trễ ETA -> Operations/BOD.
- Hàng đến -> Warehouse nhận.
- Hàng post -> chủ request, Operations và CS của các đơn chờ.

Notification chỉ là kênh báo; trạng thái thật nằm trong entity/history.

## 15. Báo cáo cần có

- Tồn và nhu cầu theo chi nhánh/sản phẩm.
- Đơn khách đang chờ hàng và tuổi chờ.
- Shortage mở, partial, quá SLA.
- Khả năng điều chuyển toàn hệ thống.
- Transfer in-transit, thiếu/hỏng khi nhận.
- Procurement chờ từng cấp duyệt.
- PO chờ NCC, trễ ETA, nhận một phần.
- Sai lệch ordered/received/accepted.
- Giá nhập theo NCC và sản phẩm.
- Tỷ lệ fulfil bằng transfer so với nhập NCC.
- Tỷ lệ thiếu vật lý sau kiểm kê.

## 16. Lộ trình triển khai

### Phase 0 — Chuẩn hóa thuật ngữ và chính sách

- Chốt `Store Supervisor` là người duyệt cấp chi nhánh.
- Chốt safety stock, SLA và ưu tiên đơn.
- Chốt quyền tạo receipt ngoại lệ.
- Chốt quy trình serial/QC đầu vào.

### Phase 1 — Shortage domain

- Thêm `StockShortageRequest`, item, order allocation, alert và history.
- Sinh alert từ tồn âm, low-stock, đơn thiếu và stocktake.
- Dashboard Operations toàn hệ thống.

### Phase 2 — Stocktaking hoàn chỉnh

- Thêm counting/recount/review/post.
- Tách physical discrepancy và demand shortage.
- Tự liên kết shortage sau Supervisor xác nhận.

### Phase 3 — Transfer hoàn chỉnh

- Thêm approval của Supervisor nguồn.
- Thêm committed quantity, dispatch, in-transit và receiving.
- Partial dispatch/receive và discrepancy.
- Ledger tách nguồn, in-transit, đích.

### Phase 4 — Procurement approval

- Bắt buộc sourcing snapshot trước khi trình BOD.
- Liên kết shortage -> procurement.
- Tách purchase request khỏi purchase order.

### Phase 5 — Purchase order và receiving

- Tạo PO, supplier confirmation và ETA.
- Nhiều receipt/PO, count/QC/post.
- Partial receipt, rejected/damaged và landed cost.
- Chặn đường tắt import receipt, trừ permission ngoại lệ.

### Phase 6 — Allocation và hardening

- Phân bổ hàng về đơn/shortage.
- Idempotency và optimistic locking.
- Concurrency test, reconciliation và audit.
- Báo cáo/SLA/export chứng từ.

## 17. Migration dữ liệu hiện tại

- Giữ nguyên Stocktaking/Transfer/Procurement/ImportReceipt cũ ở chế độ đọc.
- Procurement `COMPLETED` cũ được coi là đã nhận đủ vì không còn dữ liệu thực nhận khác.
- Transfer `COMPLETED` cũ được coi là đã xuất và nhận cùng lúc; không backfill in-transit giả.
- Import receipt không có procurement được gắn `LEGACY_DIRECT_IMPORT`.
- Không tự tạo shortage lịch sử từ tồn âm cũ; chạy snapshot hiện tại và tạo alert mở tại thời điểm migration.
- Backfill và schema migration tách riêng, có dry-run report.

## 18. Kiểm thử bắt buộc

- Hai Ops cùng chọn một kho nguồn.
- Hai transfer cùng dùng một quantity.
- Supervisor duyệt sau khi tồn nguồn đã thay đổi.
- Dispatch retry không trừ tồn hai lần.
- Receive retry không cộng tồn hai lần.
- Partial receive rồi receive phần còn lại.
- BOD duyệt nhưng NCC từ chối PO.
- Một PO nhận ba đợt, có hàng hỏng.
- Post receipt retry không cộng tồn hai lần.
- Tồn âm tiếp tục nhận đơn mới nhưng chỉ có một alert/request mở.
- Hàng về được cấp theo đúng priority, không vượt quantity nhận.
- Scope chi nhánh và permission matrix cho từng actor.

## 19. Tiêu chí nghiệm thu

- Warehouse kiểm kê được số thực tế và Supervisor duyệt trước khi post điều chỉnh.
- Mọi thiếu hàng đều có alert hoặc shortage request có owner/SLA.
- Operations thấy được tồn và nhu cầu toàn hệ thống.
- Hệ thống ưu tiên transfer trước procurement.
- Supervisor nguồn duyệt trước khi Warehouse nguồn xuất.
- Warehouse đích xác nhận số thực nhận; có partial/discrepancy.
- BOD chỉ nhận procurement khi có bằng chứng không đủ nguồn nội bộ.
- BOD duyệt không đồng nghĩa hàng đã về.
- Có PO, ETA, nhiều receipt và kiểm nhận thực tế.
- Chỉ accepted quantity được cộng tồn.
- Hàng về liên kết và giải quyết được shortage/đơn khách cụ thể.
- Mọi mutation tồn có InventoryTransaction và idempotency.
- `workbench` không sở hữu state machine/write logic mới.

## 20. Thứ tự ưu tiên thực tế cho luận văn

Nếu giới hạn thời gian, triển khai bản hoàn chỉnh vừa đủ theo thứ tự:

1. `StockShortageRequest` + dashboard Operations.
2. Stocktake -> Supervisor -> shortage.
3. Operations tìm nguồn -> Supervisor nguồn -> dispatch -> Warehouse đích receive.
4. Không có nguồn -> Procurement -> BOD.
5. BOD approve -> PurchaseOrder đơn giản.
6. Warehouse tạo receipt từ PO với ordered/received/accepted quantity.
7. Post receipt -> tồn kho -> đóng shortage.
8. History, notification, audit và test idempotency.

Các phần landed cost, credit term, serial toàn bộ sản phẩm và nhiều currency có thể ghi vào hướng phát triển nếu không đủ thời gian, nhưng không được bỏ qua partial receipt, actor approval, inventory ledger và liên kết shortage.
