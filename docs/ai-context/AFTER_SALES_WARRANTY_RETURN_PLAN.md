# Kế hoạch xây dựng luồng bảo hành, đổi trả và trả hàng lỗi nhà cung cấp

> Tài liệu kế hoạch lịch sử. Trạng thái đã triển khai xem tại `WORKFLOW_IMPLEMENTATION_ACCEPTANCE.md`; các đoạn “chưa có” bên dưới mô tả baseline trước khi triển khai.

## 1. Mục tiêu

Xây dựng một luồng hậu mãi xuyên suốt, có thể truy vết từ đơn bán cho khách đến quyết định cuối cùng với nhà cung cấp:

```text
Đơn hàng của khách
  -> yêu cầu bảo hành / đổi / trả
  -> tiếp nhận sản phẩm
  -> kiểm tra kỹ thuật
  -> hoàn tiền / đổi máy / sửa chữa
  -> hàng tốt quay lại tồn kho hoặc hàng lỗi vào khu cách ly
  -> Operations tổng hợp hàng lỗi
  -> BOD duyệt phương án
  -> trả nhà cung cấp / tiêu hủy / sửa nội bộ
  -> ghi nhận kết quả bồi hoàn từ nhà cung cấp
```

Thiết kế phải bảo đảm:

- Không nhồi thêm nghiệp vụ vào `workbench` hoặc `CustomerTicket`.
- Không dùng một enum trạng thái cho nhiều quy trình khác nhau.
- Mọi sản phẩm và số lượng đều truy ngược được về đơn, nhân viên, kho và nhà cung cấp.
- Mọi quyết định duyệt đều lưu người duyệt, thời điểm, lý do và bằng chứng.
- Tồn kho chỉ thay đổi qua giao dịch kho bất biến, không cập nhật số lượng rời rạc từ controller/service.
- Hoàn tiền, đổi hàng và trả nhà cung cấp có thể retry an toàn, không phát sinh giao dịch trùng.

## 2. Đánh giá hiện trạng

### Thành phần có thể tái sử dụng

- `CustomerTicket`: tiếp nhận yêu cầu, trao đổi với khách, phân công CS/Tech.
- `Order`, `OrderItem`, `PosOrder`, `PosOrderItem`: nguồn chứng minh giao dịch mua.
- `Payment`: đã có `PARTIALLY_REFUNDED` và `REFUNDED`.
- `FaultyProduct`: đang đại diện cho hàng lỗi trong kho.
- `InventoryTransaction`: đã có `CUSTOMER_RETURN_RECEIPT`, `SUPPLIER_RETURN`, `FAULTY_QUARANTINE`, `FAULTY_RELEASE`.
- `DiagnosticResult`: có thể tái sử dụng cho kết luận kỹ thuật sau khi mở rộng quan hệ.
- `Supplier`, `ImportReceipt`, `ProcurementRequest`: cung cấp ngữ cảnh nguồn hàng và NCC.
- Notification và audit log: tiếp tục dùng cho thông báo và audit cấp hệ thống.

### Khoảng trống và rủi ro hiện tại

- Validation nhận `RETURN`, nhưng Prisma `TicketType` không có `RETURN`; service đang đổi thành `ORDER_SUPPORT`.
- `orderItemId` được nhận ở validation nhưng không được lưu vào `CustomerTicket`.
- Chưa có số lượng yêu cầu, serial, phụ kiện, bằng chứng, hạn bảo hành hoặc snapshot chính sách.
- `FaultyProduct` không liên kết về yêu cầu khách hàng, dòng đơn hàng hoặc nhà cung cấp.
- Operations gửi hàng lỗi lên BOD hiện chỉ tạo notification/audit; không có hồ sơ phê duyệt bền vững.
- BOD “Gửi NCC” hiện chỉ đổi trạng thái `FaultyProduct` thành `WARRANTY`; chưa tạo phiếu xuất trả NCC.
- Chưa có shipment trả NCC, biên bản bàn giao, tracking hoặc kết quả NCC xử lý.
- Chưa có hoàn tiền thực tế, đơn thay thế hoặc điều chỉnh tồn kho trọn vẹn.
- `workbench` đang chứa nhiều nghiệp vụ; tiếp tục mở rộng tại đây sẽ làm module khó kiểm thử và khó bảo trì.

## 3. Ranh giới kiến trúc

### Module `after-sales`

Chịu trách nhiệm cho quan hệ **khách hàng -> công ty**:

- Kiểm tra điều kiện bảo hành/đổi/trả.
- Tiếp nhận hồ sơ và sản phẩm khách gửi lại.
- Chẩn đoán, duyệt phương án.
- Hoàn tiền, sửa chữa hoặc tạo đơn thay thế.
- Bàn giao lại cho khách.

Không chịu trách nhiệm giao dịch trả NCC.

### Module `supplier-returns`

Chịu trách nhiệm cho quan hệ **công ty -> nhà cung cấp**:

- Gom hàng lỗi đã được kết luận lỗi NCC/nhà sản xuất.
- Operations lập đề nghị trả NCC.
- BOD phê duyệt/từ chối.
- Warehouse đóng gói và xuất trả.
- Theo dõi NCC nhận hàng và phương án bồi hoàn.
- Nhận hàng thay thế, credit note hoặc hoàn tiền từ NCC.

Không thay thế `ProcurementRequest`; procurement là nhập mua mới, supplier return là xử lý hàng lỗi đã sở hữu.

### Module `workbench`

Chỉ làm lớp điều phối UI/backoffice:

- Gọi API của `after-sales` và `supplier-returns`.
- Tổng hợp dashboard/read model.
- Không chứa state machine hoặc transaction nghiệp vụ mới.

### `CustomerTicket`

Chỉ là cửa tiếp nhận và hội thoại:

- Ticket tổng quát vẫn hoạt động như hiện tại.
- Khi ticket đủ điều kiện thành yêu cầu bảo hành/đổi/trả, tạo đúng một `AfterSalesCase` liên kết với ticket.
- Không dùng trạng thái ticket để thay thế trạng thái hồ sơ hậu mãi.

## 4. Mô hình dữ liệu đề xuất

### 4.1 `AfterSalesCase`

Một hồ sơ cho một loại yêu cầu và một dòng sản phẩm đã mua.

Các trường chính:

| Trường | Ý nghĩa |
|---|---|
| `id`, `code` | Định danh nội bộ và mã công khai |
| `ticketId` | Ticket nguồn, unique nullable nếu case do nhân viên tạo trực tiếp |
| `customerId`, `branchId` | Khách và chi nhánh chịu trách nhiệm |
| `orderId` / `posOrderId` | Chính xác một nguồn đơn |
| `orderItemId` / `posOrderItemId` | Chính xác một dòng hàng nguồn |
| `productId` | Snapshot khóa sản phẩm để query/report |
| `type` | `RETURN`, `EXCHANGE`, `WARRANTY` |
| `status` | Trạng thái case khách hàng |
| `requestedQuantity` | Số lượng khách yêu cầu |
| `acceptedQuantity` | Số lượng thực nhận đủ điều kiện |
| `reasonCode`, `reasonDetail` | Lý do chuẩn hóa và mô tả |
| `serialNumber` | Serial thiết bị nếu có |
| `policySnapshot` | JSON chính sách và hạn áp dụng tại lúc tạo |
| `assignedServiceId`, `assignedTechId` | Người chịu trách nhiệm |
| `approvedBy`, `receivedBy`, `completedBy` | Người duyệt/nhận/hoàn tất |
| các mốc thời gian | `requestedAt`, `approvedAt`, `receivedAt`, `completedAt` |
| `resolutionType`, `resolutionNote` | Kết quả cuối cùng |
| `version` | Optimistic locking tránh hai người duyệt đồng thời |

Ràng buộc:

- XOR giữa `orderId` và `posOrderId`.
- XOR giữa `orderItemId` và `posOrderItemId`.
- Dòng hàng phải thuộc đúng đơn và đúng sản phẩm.
- `requestedQuantity > 0` và không vượt số lượng còn có thể hậu mãi.
- Một ticket chỉ tạo tối đa một case chính thức.

### 4.2 `AfterSalesItemUnit`

Dùng để quản lý theo từng thiết bị/serial, tránh để một case số lượng nhiều nhưng chỉ có một kết luận:

- `afterSalesCaseId`
- `serialNumber`
- `receivedCondition`
- `accessoriesSnapshot`
- `inspectionResult`
- `disposition`: `RESTOCK`, `REPAIR_INTERNAL`, `REPLACE_CUSTOMER`, `SUPPLIER_CLAIM`, `DISPOSE`, `RETURN_TO_CUSTOMER`
- `faultyProductId` nullable

Với sản phẩm không quản lý serial, vẫn tạo unit theo số lượng hoặc dùng quantity batch có kiểm soát. Giai đoạn đầu có thể giới hạn case một unit cho robot để giảm độ phức tạp.

### 4.3 `AfterSalesEvidence`

- `caseId`
- `mediaAssetId` hoặc URL theo hệ media hiện có
- `type`: `CUSTOMER_PROOF`, `SERIAL_PHOTO`, `RECEIPT_PHOTO`, `TECH_DIAGNOSIS`, `HANDOVER`, `REFUND_PROOF`
- `uploadedBy`
- `createdAt`

### 4.4 `AfterSalesHistory`

Lịch sử append-only:

- `caseId`
- `fromStatus`, `toStatus`
- `action`
- `changedBy`
- `note`
- `metadata`
- `createdAt`

Không sửa/xóa history bằng API nghiệp vụ.

### 4.5 `AfterSalesRefund`

- `caseId`, `paymentId`
- `amount`, `method`
- `status`: `PENDING_APPROVAL`, `APPROVED`, `PROCESSING`, `SUCCEEDED`, `FAILED`, `CANCELLED`
- `idempotencyKey`
- `approvedBy`, `processedBy`
- `transactionCode`, `failureReason`
- các mốc thời gian

Tổng refund thành công không được vượt số tiền hợp lệ của dòng hàng sau chiết khấu.

### 4.6 `ReplacementOrderLink`

- `caseId`
- `sourceOrderId` hoặc `sourcePosOrderId`
- `replacementOrderId` hoặc `replacementPosOrderId`
- `priceDifference`
- `status`

Không sửa đơn gốc thành đơn đổi. Luôn tạo một đơn thay thế riêng để giữ lịch sử kế toán và kho.

### 4.7 Mở rộng `FaultyProduct`

Thêm:

- `afterSalesUnitId` nullable
- `sourceType`: `CUSTOMER_RETURN`, `WAREHOUSE_DAMAGE`, `SERVICE_DIAGNOSIS`, `OTHER`
- `supplierId` nullable
- `supplierSourceReceiptId` nullable
- `faultClassification`: `MANUFACTURER`, `CUSTOMER`, `LOGISTICS`, `UNKNOWN`
- `eligibleForSupplierReturn`

Không dùng `FaultyStatus.WARRANTY` để biểu diễn đã trả NCC. `FaultyProduct` chỉ biểu diễn tình trạng vật lý của hàng lỗi trong nội bộ.

### 4.8 `SupplierReturnCase`

Một hồ sơ trả hàng cho một NCC, một kho xuất và một currency:

| Trường | Ý nghĩa |
|---|---|
| `id`, `code` | Mã hồ sơ trả NCC |
| `supplierId`, `warehouseId` | NCC nhận và kho xuất |
| `status` | State machine trả NCC |
| `reason`, `note` | Lý do tổng hợp |
| `requestedBy`, `opsReviewedBy`, `bodApprovedBy` | Chuỗi trách nhiệm |
| `packedBy`, `shippedBy`, `completedBy` | Người thực hiện kho |
| `carrier`, `trackingNumber` | Vận chuyển |
| `supplierRmaCode` | Mã RMA/biên nhận NCC |
| `expectedResolution` | Đổi hàng, credit note, hoàn tiền, sửa chữa |
| các mốc thời gian | tạo, duyệt, đóng gói, gửi, NCC nhận, hoàn tất |
| `version` | Chống cập nhật đồng thời |

### 4.9 `SupplierReturnItem`

- `supplierReturnCaseId`
- `faultyProductId`
- `productId`
- `quantity`
- danh sách serial hoặc liên kết unit
- `sourceImportReceiptId` nullable
- `supplierDecision`
- `approvedQuantity`, `rejectedQuantity`
- `compensationAmount`
- `replacementReceivedQuantity`

Ràng buộc tổng quantity trả của một `FaultyProduct` không vượt quantity đang cách ly và chưa gắn vào supplier return khác đang mở.

### 4.10 `SupplierReturnHistory` và `SupplierReturnEvidence`

Tách riêng với history/evidence của khách vì actor, trạng thái và tài liệu pháp lý khác nhau.

### 4.11 `SupplierSettlement`

Ghi nhận kết quả NCC:

- `supplierReturnCaseId`
- `type`: `REPLACEMENT_GOODS`, `CREDIT_NOTE`, `CASH_REFUND`, `REPAIR_RETURN`, `REJECTED`
- `amount`
- `referenceCode`
- `receivedBy`, `receivedAt`
- `importReceiptId` nếu NCC gửi hàng thay thế
- evidence chứng từ

## 5. State machine khách hàng

### Trạng thái chung

```text
DRAFT
-> SUBMITTED
-> SERVICE_REVIEWING
-> WAITING_CUSTOMER
-> APPROVED_FOR_RECEIPT
-> PRODUCT_RECEIVED
-> INSPECTING
```

Từ `INSPECTING` phân nhánh theo loại case.

### Trả hàng

```text
INSPECTING
-> RETURN_APPROVED
-> REFUND_PENDING_APPROVAL
-> REFUND_PROCESSING
-> COMPLETED
```

### Đổi hàng

```text
INSPECTING
-> EXCHANGE_APPROVED
-> REPLACEMENT_PREPARING
-> REPLACEMENT_READY
-> REPLACEMENT_DELIVERED
-> COMPLETED
```

### Bảo hành

```text
INSPECTING
-> REPAIR_APPROVED
-> WAITING_PARTS | REPAIRING
-> QUALITY_CHECK
-> READY_FOR_HANDOVER
-> COMPLETED
```

Hoặc:

```text
INSPECTING -> EXCHANGE_APPROVED
INSPECTING -> RETURN_TO_CUSTOMER
INSPECTING -> REJECTED
```

Quy tắc bắt buộc:

- Mỗi transition có allow-list theo role và trạng thái hiện tại.
- `resolutionNote` bắt buộc khi `REJECTED`, `RETURN_TO_CUSTOMER`, `COMPLETED`.
- Chỉ Warehouse xác nhận `PRODUCT_RECEIVED`.
- Chỉ Tech xác nhận kết quả inspection kỹ thuật.
- Chỉ Supervisor/BOD duyệt hoàn tiền hoặc đổi theo hạn mức.
- Không cho quay ngược trạng thái bằng API thông thường; dùng action sửa sai có audit riêng.

## 6. State machine trả nhà cung cấp

```text
DRAFT
-> SUBMITTED_TO_OPS
-> OPS_REVIEWING
-> WAITING_BOD_APPROVAL
-> BOD_APPROVED
-> WAITING_SUPPLIER_RMA
-> READY_TO_PACK
-> PACKED
-> SHIPPED
-> SUPPLIER_RECEIVED
-> WAITING_SUPPLIER_RESOLUTION
-> SETTLED
-> COMPLETED
```

Nhánh khác:

```text
OPS_REVIEWING -> OPS_REJECTED
WAITING_BOD_APPROVAL -> BOD_REJECTED
WAITING_SUPPLIER_RMA -> CANCELLED
WAITING_SUPPLIER_RESOLUTION -> PARTIALLY_SETTLED
```

Ý nghĩa vai trò:

- Warehouse tạo draft từ các `FaultyProduct` đủ điều kiện.
- Operations xác minh phân loại lỗi, NCC, chứng từ nhập và gom batch.
- BOD quyết định trả NCC, tiêu hủy, sửa nội bộ hoặc giữ chờ xử lý.
- Warehouse chỉ được xuất vật lý sau `BOD_APPROVED` và có RMA nếu NCC yêu cầu.
- Operations/BOD ghi nhận settlement; Warehouse xác nhận hàng thay thế thực nhận.

## 7. Quy trình end-to-end

### 7.1 Khách tạo yêu cầu

1. Chọn đơn đã giao/đơn POS hợp lệ.
2. Chọn đúng dòng sản phẩm, số lượng và serial.
3. Chọn `RETURN`, `EXCHANGE` hoặc `WARRANTY`.
4. Backend kiểm tra ownership, trạng thái đơn, số lượng còn lại, thời hạn và case trùng.
5. Tạo ticket + case trong một transaction hoặc tạo case từ ticket hiện có với idempotency key.
6. Snapshot chính sách, giá thực trả và thông tin sản phẩm.

### 7.2 CS tiếp nhận

1. Nhận hàng đợi theo chi nhánh.
2. Kiểm tra bằng chứng và yêu cầu bổ sung nếu thiếu.
3. Xác nhận đủ điều kiện nhận sản phẩm.
4. Chọn hình thức khách mang đến hoặc vận chuyển.

### 7.3 Warehouse nhận hàng khách

1. Quét mã case và serial.
2. Ghi tình trạng vỏ, phụ kiện, số lượng, ảnh nhận hàng.
3. Chuyển sản phẩm vào khu `CUSTOMER_RETURN_PENDING_INSPECTION` hoặc kho cách ly logic.
4. Ghi `CUSTOMER_RETURN_RECEIPT`; chưa cộng `availableQuantity`.
5. Bàn giao Tech nếu cần inspection.

### 7.4 Tech kết luận

1. Nhận case được phân công.
2. Lưu diagnostic, fault classification và evidence.
3. Đề xuất sửa, đổi, hoàn tiền, từ chối hoặc supplier claim.
4. Nếu lỗi nhà sản xuất, tạo/cập nhật `FaultyProduct` và đánh dấu đủ điều kiện đưa vào batch trả NCC.

### 7.5 Hoàn thành nghĩa vụ với khách

- Trả: duyệt refund, xử lý payment, thông báo khách.
- Đổi: tạo đơn thay thế, giữ stock, xuất hàng, bàn giao.
- Bảo hành: sửa, QC, bàn giao lại.
- Nghĩa vụ với khách không được chờ quy trình NCC hoàn tất.

### 7.6 Operations lập hồ sơ trả NCC

1. Lọc hàng `eligibleForSupplierReturn = true` chưa nằm trong batch mở.
2. Chỉ gom cùng supplier, warehouse và currency/chính sách claim.
3. Đối chiếu nguồn nhập; nếu không xác định được NCC, chuyển hàng đợi xác minh thay vì cho gửi BOD.
4. Đính kèm diagnostic, serial, ảnh, hóa đơn nhập và chính sách NCC.
5. Gửi BOD duyệt.

### 7.7 BOD quyết định

BOD chọn một action có payload bắt buộc, không cập nhật enum chung trực tiếp:

- `APPROVE_SUPPLIER_RETURN`
- `APPROVE_INTERNAL_REPAIR`
- `APPROVE_DISPOSAL`
- `REQUEST_MORE_INFO`
- `REJECT`

Khi duyệt trả NCC phải có:

- NCC và danh sách item.
- Tổng quantity/giá trị ước tính.
- Phương án mong đợi.
- Lý do duyệt.
- Hạn mức và actor BOD.

### 7.8 Warehouse xuất trả NCC

1. Nhận RMA/mã chấp thuận NCC nếu cần.
2. Đóng gói và quét từng serial.
3. Xác nhận `PACKED` rồi `SHIPPED`.
4. Trong transaction `SHIPPED`, ghi `SUPPLIER_RETURN` và giảm `faultyQuantity`/quantity cách ly tương ứng.
5. Không giảm `availableQuantity` vì hàng đã bị cách ly trước đó.
6. Lưu vận đơn và biên bản bàn giao.

### 7.9 NCC xử lý và settlement

- NCC đổi hàng: tạo import receipt loại replacement, tăng tồn khả dụng sau khi Warehouse nhận thật.
- Credit note/hoàn tiền: tạo settlement tài chính, không tự thay đổi payment của khách.
- NCC sửa và trả lại: nhập lại khu QC, chỉ release vào available sau QC.
- NCC từ chối một phần: ghi quantity và lý do từng item, phần còn lại quay về hàng lỗi nội bộ.

## 8. API contract đề xuất

### `after-sales`

```text
POST   /api/after-sales/cases
GET    /api/after-sales/cases
GET    /api/after-sales/cases/:id
POST   /api/after-sales/cases/:id/evidence
POST   /api/after-sales/cases/:id/actions/submit
POST   /api/after-sales/cases/:id/actions/request-customer-info
POST   /api/after-sales/cases/:id/actions/approve-receipt
POST   /api/after-sales/cases/:id/actions/receive-product
POST   /api/after-sales/cases/:id/actions/record-diagnosis
POST   /api/after-sales/cases/:id/actions/approve-resolution
POST   /api/after-sales/cases/:id/actions/process-refund
POST   /api/after-sales/cases/:id/actions/create-replacement
POST   /api/after-sales/cases/:id/actions/complete
GET    /api/after-sales/cases/:id/history
```

Ưu tiên action endpoint thay vì `PATCH status`, vì mỗi transition có validation và side effect riêng.

### `supplier-returns`

```text
POST   /api/supplier-returns
GET    /api/supplier-returns
GET    /api/supplier-returns/:id
POST   /api/supplier-returns/:id/items
DELETE /api/supplier-returns/:id/items/:itemId
POST   /api/supplier-returns/:id/evidence
POST   /api/supplier-returns/:id/actions/submit-to-ops
POST   /api/supplier-returns/:id/actions/ops-review
POST   /api/supplier-returns/:id/actions/bod-approve
POST   /api/supplier-returns/:id/actions/bod-reject
POST   /api/supplier-returns/:id/actions/record-rma
POST   /api/supplier-returns/:id/actions/pack
POST   /api/supplier-returns/:id/actions/ship
POST   /api/supplier-returns/:id/actions/confirm-supplier-received
POST   /api/supplier-returns/:id/settlements
POST   /api/supplier-returns/:id/actions/complete
GET    /api/supplier-returns/:id/history
```

Mọi POST side effect nhận `Idempotency-Key`.

## 9. RBAC đề xuất

Không kiểm tra role cứng trong UI làm nguồn sự thật. Backend dùng permission:

```text
after_sales.read
after_sales.create
after_sales.service_review
after_sales.receive
after_sales.diagnose
after_sales.approve_resolution
after_sales.refund
after_sales.replace
after_sales.complete

supplier_return.read
supplier_return.create
supplier_return.ops_review
supplier_return.bod_approve
supplier_return.pack
supplier_return.ship
supplier_return.settle
supplier_return.complete
```

Scope chi nhánh/kho vẫn áp dụng. BOD có scope toàn hệ thống nhưng không được thay Warehouse xác nhận thao tác vật lý.

## 10. Nguyên tắc tồn kho và tài chính

### Tồn kho

- Nhận hàng khách không cộng thẳng `availableQuantity`.
- Hàng chờ kiểm tra và hàng lỗi phải tách khỏi hàng bán được.
- Mỗi thay đổi quantity phải có một `InventoryTransaction` tham chiếu case.
- `FAULTY_QUARANTINE`: chuyển hàng nhận về sang lỗi/cách ly.
- `FAULTY_RELEASE`: chỉ dùng khi QC xác nhận hàng có thể bán lại.
- `SUPPLIER_RETURN`: chỉ ghi lúc hàng thực sự rời kho.
- Hàng NCC đổi về dùng phiếu nhập riêng và truy ngược supplier return.

### Tài chính

- Refund khách và settlement NCC là hai sổ nghiệp vụ khác nhau.
- Không đợi NCC bồi hoàn mới hoàn tiền khách nếu chính sách đã duyệt.
- Refund dựa trên giá thực trả phân bổ sau discount, không dùng giá niêm yết hiện tại.
- Mọi refund có idempotency key và reconciliation trạng thái payment.
- Credit note NCC không cập nhật payment của đơn khách.

## 11. UI theo vai trò

### Khách hàng

- Nút yêu cầu hậu mãi trong chi tiết đơn.
- Wizard chọn dòng hàng, loại yêu cầu, số lượng, serial, lý do, evidence.
- Hiển thị điều kiện và deadline trước khi submit.
- Timeline và yêu cầu bổ sung thông tin.

### Customer Service

- Inbox case mới/chờ khách/chờ nhận hàng.
- Màn chi tiết có đơn nguồn, sản phẩm, chính sách snapshot và timeline.
- Action theo trạng thái, không cho chọn enum tùy ý.

### Warehouse

- Hàng khách sắp nhận, quét case/serial, checklist phụ kiện.
- Hàng cách ly chờ Tech.
- Batch trả NCC chờ đóng gói/xuất.
- Hàng thay thế NCC chờ nhập/QC.

### Technical Staff

- Hàng chờ chẩn đoán.
- Form diagnostic chuẩn hóa, evidence, fault classification và đề xuất.
- Hàng sửa chữa/QC/bàn giao.

### Operations Manager

- Hàng lỗi đủ điều kiện claim.
- Trình tạo batch theo NCC/kho.
- Kiểm tra nguồn nhập, giá trị và hồ sơ trước khi gửi BOD.
- Theo dõi shipment/settlement quá hạn.

### BOD

- Hàng đợi duyệt riêng, không hiển thị toàn bộ `FaultyProduct` chưa escalation.
- Chi tiết batch, tổng giá trị, NCC, tuổi tồn lỗi, evidence và đề xuất Operations.
- Action duyệt/từ chối/yêu cầu bổ sung có lý do bắt buộc.
- Dashboard settlement theo NCC và tỷ lệ lỗi.

## 12. Tổ chức code để giữ hệ thống clean

Backend:

```text
src/modules/after-sales/
  routes/
  validation/
  controller/
  service/
  repository/
  policies/
  state-machine/
  mappers/

src/modules/supplier-returns/
  routes/
  validation/
  controller/
  service/
  repository/
  policies/
  state-machine/
  mappers/
```

Quy tắc:

- Controller chỉ nhận request và trả response.
- Validation chỉ kiểm tra shape; service kiểm tra nghiệp vụ.
- State machine là pure function, có unit test đầy đủ.
- Repository không quyết định role hoặc transition.
- Side effect kho/payment/notification đi qua service chuyên biệt.
- Không import repository của module khác trực tiếp; gọi application service/public interface.
- Read model dashboard có thể nằm trong workbench nhưng không sở hữu write logic.
- Không tạo một file service/repository hàng nghìn dòng mới.

Frontend:

```text
src/features/after-sales/
  api/
  validation/
  hooks/
  views/
  components/
  utils/

src/features/supplier-returns/
  api/
  validation/
  hooks/
  views/
  components/
  utils/
```

Không đưa form/state mới trở lại `RoleWorkbenchPage`; page chỉ compose feature view models.

## 13. Lộ trình triển khai

### Phase 0 — Chốt chính sách

- Thời hạn đổi/trả theo loại sản phẩm.
- Thời hạn bảo hành và cách tính từ `deliveredAt`/ngày POS.
- Hạn mức Supervisor/BOD.
- Chính sách lỗi khách hàng, thiếu phụ kiện, hao mòn.
- Quy trình RMA và settlement của từng NCC.

### Phase 1 — Nền tảng dữ liệu và state machine

- Thêm case, unit, evidence, history.
- Thêm supplier return case/item/history/evidence.
- Thêm relation cần thiết vào đơn, payment, inventory transaction, faulty product.
- Migration dữ liệu ticket/faulty cũ ở mức an toàn; không tự suy diễn case đã hoàn tất.
- Unit test mọi transition và invariant.

### Phase 2 — Intake và CS

- API tạo/list/detail case.
- Kiểm tra eligibility và snapshot policy.
- Luồng khách/CS, evidence và timeline.
- Chưa tự động refund hoặc xuất kho.

### Phase 3 — Warehouse và Tech

- Nhận hàng, serial/accessory checklist.
- Diagnostic và phân loại lỗi.
- Inventory quarantine/release.
- Tạo `FaultyProduct` liên kết case.

### Phase 4 — Hoàn tiền và đổi hàng

- Refund service idempotent.
- Replacement order và price difference.
- Bàn giao/ship/QC và reconciliation.

### Phase 5 — Operations/BOD/NCC

- Gom batch trả NCC.
- Review Operations và approval BOD.
- RMA, đóng gói, shipment và `SUPPLIER_RETURN` transaction.
- Settlement và nhận hàng thay thế.

### Phase 6 — Báo cáo và hardening

- SLA, cảnh báo trễ, dashboard theo NCC/sản phẩm/chi nhánh.
- Reconciliation job cho payment, inventory và settlement.
- Permission audit, rate limit, pagination, export chứng từ.
- Load test, concurrency test và disaster recovery runbook.

## 14. Chiến lược migration dữ liệu cũ

- Giữ nguyên `CustomerTicket` và `FaultyProduct` cũ.
- Không chuyển tất cả ticket `ORDER_SUPPORT` thành return vì hiện tại `RETURN` đã bị mất thông tin khi map.
- Chỉ backfill case khi metadata/message chứng minh đủ order item và loại yêu cầu; còn lại đánh dấu legacy read-only.
- Các `FaultyProduct.status = WARRANTY` cũ không được coi là đã gửi NCC; đưa vào hàng đợi Operations xác minh.
- Escalation cũ chỉ có audit/notification: hiển thị lịch sử nhưng yêu cầu tạo supplier return case mới.
- Migration schema và backfill data tách thành hai bước có dry-run report.

## 15. Kiểm thử bắt buộc

### Invariant và concurrency

- Hai nhân viên cùng duyệt một case.
- Refund retry không hoàn tiền hai lần.
- Hai batch NCC không lấy cùng quantity lỗi.
- Ship retry không giảm tồn hai lần.
- Replacement retry không tạo hai đơn.
- Quantity hậu mãi cộng dồn không vượt quantity đã mua.

### Quyền và scope

- Nhân viên chi nhánh A không đọc/cập nhật case chi nhánh B.
- Tech không duyệt refund.
- BOD không giả lập xác nhận nhận/xuất vật lý của Warehouse.
- Operations không ship khi BOD chưa duyệt.

### Luồng nghiệp vụ

- Return toàn phần/một phần.
- Exchange cùng model/khác model.
- Warranty sửa thành công/thiếu linh kiện/đổi máy/từ chối.
- NCC đổi hàng/credit note/hoàn tiền/sửa/trả từ chối một phần.
- POS và online order.
- COD và payment online.

### Dữ liệu và recovery

- Rollback transaction khi notification lỗi không làm hỏng nghiệp vụ chính.
- Reconciliation phát hiện lệch payment/tồn kho.
- Audit/history đủ tái dựng toàn bộ timeline.

## 16. Tiêu chí nghiệm thu cuối cùng

- Mỗi case truy được đơn, dòng hàng, khách, serial, chi nhánh và nhân viên phụ trách.
- Mỗi hàng lỗi truy được nguồn khách/kho, kết luận Tech và NCC tương ứng.
- Mỗi quyết định BOD có hồ sơ, item, lý do và actor; không chỉ tồn tại dưới dạng notification.
- Mỗi lần trả NCC có phiếu xuất, tracking, inventory transaction và settlement.
- Refund khách và bồi hoàn NCC được tách biệt nhưng liên kết báo cáo.
- Không có endpoint `PATCH status` chung cho side effect quan trọng.
- Không có quantity thay đổi ngoài inventory service/transaction.
- Không có duplicate refund, replacement order hoặc supplier shipment khi retry.
- `workbench` không sở hữu write logic hậu mãi mới.
- Prisma schema, API map, database map, permission map và FE usage map được cập nhật cùng một PR.

## 17. Quyết định kiến trúc cần chốt trước khi code

1. Có quản lý serial bắt buộc cho robot hay chỉ optional?
2. Return/exchange áp dụng bao nhiêu ngày và tính từ mốc nào?
3. Supervisor được duyệt refund/đổi tối đa bao nhiêu tiền?
4. BOD có bắt buộc duyệt mọi supplier return hay theo hạn mức?
5. NCC thường settlement bằng đổi hàng, credit note hay tiền?
6. Công ty tự chịu nghĩa vụ với khách trước hay chờ NCC xác nhận ở trường hợp nào?
7. Một case có cho nhiều dòng hàng hay giữ một case/một dòng để state machine đơn giản?

Khuyến nghị mặc định: một case cho một dòng hàng; serial bắt buộc với robot; nghĩa vụ với khách được giải quyết độc lập với claim NCC; mọi supplier return cần Operations review và BOD approve trong phiên bản đầu.
