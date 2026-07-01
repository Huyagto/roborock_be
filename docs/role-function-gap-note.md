# Role Function Gap Note

Cap nhat: 2026-07-01

Doi chieu giua `docs/chucnang.txt` va backend hien tai cho thay:

## Da cap nhat trong seed/db

- Bo sung permission catalog con thieu de role matrix day du hon:
  - `online_order.read`, `online_order.update`
  - `customer_ticket.read`, `customer_ticket.create`, `customer_ticket.update`
  - `inventory_history.read`
  - `transfer.read`, `transfer.create`, `transfer.update`
  - `procurement.read`, `procurement.create`, `procurement.update`
  - `stocktake.update`
  - `report.branch.read`
  - `system_backup.read`, `system_backup.create`, `system_backup.restore`
  - `activity_log.read`, `login_log.read`, `error_log.read`
  - `user.create`, `user.status.update`
  - `role.create`
  - `permission.read`, `permission.update`
  - `branch.create`, `branch.update`
  - `customer.update`
  - `notification.read`, `notification.update`
  - `pos_order.update`
  - `warranty.create`
  - `shift.read`, `shift.create`, `shift.update`, `shift.assign`
- Gan lai permission cho cac role de phu hop hon voi mo ta chuc nang.
- Sua seed user `CUSTOMER_SERVICE_STAFF` thanh `service@roborock.com`.
- Da reseed thanh cong tren DB hien tai.

## Da hoan thien them o backend

- `POS_STAFF`
  - Tao nhanh khach hang.
  - Cap nhat nhanh thong tin khach hang.
  - Xem invoice data cho don POS.
  - Xuat invoice dang `txt` / `html` / `pdf` don gian.
  - Quan ly shift mo/dong va cap nhat shift.
  - Tao POS sale co ho tro discount metadata / coupon code noi bo.
  - Tao POS sale theo flow da thanh toan hoac `PENDING_PAYMENT`.
  - Huy don chua thanh toan theo workflow rieng.
  - Cap nhat trang thai don POS theo transition hop le.
- `CUSTOMER_SERVICE_STAFF`
  - Xem lich su cham soc khach hang.
  - Tao/cap nhat ticket bao hanh, doi tra, ho tro don hang.
  - Cap nhat chi tiet online order de chuyen don cho chi nhanh xu ly.
  - Cap nhat workflow trang thai online order.
- `WAREHOUSE_STAFF`
  - Xem canh bao ton kho thap.
  - Xem lich su giao dich ton kho.
  - Tao transfer request.
  - Hoan tat pick request cho POS/online order.
  - Tao stocktaking va gui stocktaking len xac nhan.
  - Xem chenh lech kiem ke.
  - Bao cao chenh lech kiem ke theo workflow rieng.
  - Tao/hoan tat procurement request theo workflow.
- `STORE_SUPERVISOR`
  - Duyet transfer request cap chi nhanh.
  - Duyet stocktaking.
  - Review discrepancy workflow va escalate khi can.
  - Duyet/tu choi procurement request cap chi nhanh.
  - Gui branch report len manager.
  - Xem bao cao hieu suat chi nhanh, doanh so nhan vien, ton kho cham luan chuyen.
- `OPERATIONS_MANAGER`
  - Hoan tat transfer lien chi nhanh.
  - Review procurement request va day len `BOD`.
  - Escalate faulty product len `BOD`.
  - Xem low-stock toan scope, branch performance, faulty analytics.
  - Xem approval history procurement va decision history faulty product.
- `TECHNICAL_STAFF`
  - Xem appointments.
  - Xem/luu diagnostic.
  - Luu classification, recommendation, evidence URLs, inspection form code.
  - Upload/list/delete evidence media cho diagnostic.
  - Escalate case cho supervisor/ops/BOD.
  - Xem danh sach parts.
- `HR_MANAGER`
  - Co user CRUD co ban trong access-management.
  - Co route doi role, doi trang thai user, gan chi nhanh.
  - Co create/update attendance.
  - Co create/update payroll.
  - Co update recruitment candidate.
  - Co endpoint `staff-change-history` dua tren audit trail.
- `PRODUCT_MANAGER`
  - Co CRUD category, product, product image, product variant.
  - Co cac field brand, specifications, warranty, badge, SEO metadata.
  - Co CRUD banner, video, page section cho homepage/landing/content blocks.
- `BOD`
  - Co workflow duyet procurement len nha cung cap.
  - Co workflow phe duyet faulty/procurement qua `workflow.approve`.
- `SYSTEM_ADMIN`
  - Co role/permission/user/branch management.
  - Co audit log, activity log, login log, error log.
  - Co create/list/restore system backup.

## Cac API/flow bo sung trong dot cap nhat nay

- Workbench:
  - `GET /workbench/inventory-alerts/low-stock`
  - `POST /workbench/customers`
  - `PATCH /workbench/customers/:id`
  - `GET /workbench/customers/:id/history`
  - `POST /workbench/pos-orders/:id/cancel`
  - `GET /workbench/pos-orders/:id/invoice-export`
  - `GET /workbench/stocktaking-discrepancies`
  - `POST /workbench/stocktakings/:id/discrepancy-report`
  - `PATCH /workbench/stocktakings/:id/discrepancy-review`
  - `GET /workbench/reports/staff-sales`
  - `GET /workbench/reports/branch-performance`
  - `GET /workbench/reports/slow-moving-inventory`
  - `GET /workbench/reports/faulty-products`
  - `GET /workbench/approval-history/procurement`
  - `GET /workbench/approval-history/faulty-products`
  - `GET /workbench/pos-orders/:id/invoice`
- Access management:
  - `GET /access-management/staff-change-history`
- Tech:
  - `GET /tech/diagnostics/:id/evidence`
  - `POST /tech/diagnostics/:id/evidence`
  - `DELETE /tech/diagnostics/:id/evidence/:assetId`
- HR:
  - `POST /hr/attendance`
  - `PATCH /hr/attendance/:id`
  - `POST /hr/payroll`
  - `PATCH /hr/payroll/:id`
  - `PATCH /hr/candidates/:id`

## Con thieu thuc su hoac moi o muc demo

- `PRODUCT_MANAGER`
  - Brand / landing / section hien van duoc quan ly qua field generic va page section, chua tach thanh domain bang/schema rieng.
- `SYSTEM_ADMIN`
  - Backup/restore/log hien da dung duoc cho demo va van hanh noi bo, chua phai giai phap production-grade.

## Ghi chu

- File nay tach ro:
  - `da co quyen/seed`: DB da co permission de gan cho role.
  - `da co backend`: route/service/workflow da ton tai va goi duoc.
- `npm run db:deploy` da chay ngay 2026-07-01 va khong con pending migration.
- `npm run db:seed` da chay thanh cong ngay 2026-07-01.
