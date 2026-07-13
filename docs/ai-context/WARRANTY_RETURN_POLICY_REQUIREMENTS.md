# Chính sách bảo hành và đổi mới Roborock Việt Nam

## 1. Mục đích và nguồn

Tài liệu này chuẩn hóa chính sách công bố của Roborock Vietnam thành yêu cầu nghiệp vụ cho hệ thống luận văn, không thay thế văn bản pháp lý của đơn vị phân phối.

- Nguồn: [Chính sách bảo hành đổi trả – Roborock Vietnam](https://roborock.com.vn/pages/chinh-sach-bao-hanh-doi-tra)
- Đơn vị tiếp nhận: Công Ty TNHH Thiết Bị Thông Minh O-Tech Việt Nam.
- Ngày đối chiếu: 2026-07-13.
- Phạm vi: sản phẩm chính hãng do O-Tech Việt Nam phân phối.

Khi nguồn thay đổi phải tạo phiên bản chính sách mới. Case đã tạo tiếp tục dùng snapshot tại thời điểm tiếp nhận.

## 2. Ma trận thời hạn

| Nhóm sản phẩm/bộ phận | Quyền lợi | Thời hạn từ ngày hóa đơn |
|---|---|---:|
| Robot hút bụi – thiết bị chính | Đổi 1:1 nếu đủ điều kiện | 15 ngày đầu |
| Robot hút bụi – thiết bị chính | Sửa chữa/thay linh kiện | 24 tháng |
| Robot hút bụi – pin | Bảo hành | 12 tháng |
| Robot hút bụi – phụ kiện | Bảo hành | 6 tháng |
| Máy hút bụi cầm tay – thiết bị chính | Đổi 1:1 nếu đủ điều kiện | 15 ngày đầu |
| Máy hút bụi cầm tay – thiết bị chính | Sửa chữa/thay linh kiện | 24 tháng |
| Máy hút bụi cầm tay – pin | Bảo hành | 12 tháng |
| Máy hút bụi cầm tay – adapter và đầu hút đi kèm | Bảo hành | 6 tháng |

Sau 15 ngày, lỗi thuộc trách nhiệm nhà sản xuất được sửa chữa hoặc thay linh kiện, không mặc định đổi máy mới.

## 3. Điều kiện bảo hành

1. Còn thời hạn và có hóa đơn/chứng từ mua hàng hợp lệ.
2. Tem bảo hành/tem nhà phân phối còn nguyên.
3. Sản phẩm nguyên vẹn, chưa được đơn vị ngoài O-Tech sửa chữa.
4. Serial và model khớp hệ thống bảo hành điện tử và bao bì.
5. Hư hỏng là lỗi kỹ thuật của nhà sản xuất trong điều kiện sử dụng bình thường.
6. Sản phẩm thuộc thị trường Việt Nam hoặc có bảo hành quốc tế áp dụng tại Việt Nam.

Ngày hóa đơn là ngày bắt đầu bảo hành. Thiết bị mất nguồn và thiếu hóa đơn phải chuyển `NEEDS_MANUAL_REVIEW` nếu khách có bằng chứng khác về thời hạn, không tự động từ chối.

## 4. Điều kiện đổi mới 1:1

Chỉ đề xuất `EXCHANGE` khi:

- Nhóm hàng có chính sách đổi mới và còn trong 15 ngày đầu.
- Kỹ thuật xác nhận lỗi nhà sản xuất không thể khắc phục.
- Lỗi không chỉ liên quan đến ngoại hình.
- Hộp còn nguyên, không rách, chắp nối hoặc tẩy xóa.
- Đạt toàn bộ điều kiện bảo hành chung.

Sản phẩm đổi ưu tiên cùng chủng loại, thông số, màu sắc và ngang giá. Nếu không còn đúng màu/model, chuyển `NEEDS_CUSTOMER_AGREEMENT`; CSKH phải lưu phương án tương đương và sự đồng ý của khách.

## 5. Mã lý do từ chối

| Mã | Diễn giải |
|---|---|
| `OUT_OF_WARRANTY` | Hết thời hạn bảo hành |
| `INVALID_PURCHASE_PROOF` | Không có chứng từ hợp lệ và không chứng minh được thời hạn |
| `SEAL_DAMAGED` | Mất/rách tem hoặc có dấu hiệu tháo máy |
| `UNAUTHORIZED_REPAIR` | Sửa chữa/thay đổi bởi đơn vị không được ủy quyền |
| `NORMAL_WEAR` | Hao mòn tự nhiên |
| `CUSTOMER_DAMAGE` | Trầy xước, rơi vỡ hoặc hư hỏng do người dùng |
| `SERIAL_INVALID` | Serial bị sửa, mất hoặc không khớp |
| `EXTERNAL_CAUSE` | Côn trùng, thiên tai, cháy, sét, nước hoặc tai nạn |
| `MISUSE_OR_ENVIRONMENT` | Dùng sai hướng dẫn hoặc sai môi trường |
| `NON_VN_MARKET` | Không dành cho thị trường Việt Nam |
| `UNAUTHORIZED_ACCESSORY` | Hư hỏng do phụ kiện/phần mềm/thiết bị không chính hãng |
| `NO_FAULT_FOUND` | Trung tâm không phát hiện lỗi |

Quyết định từ chối phải lưu người quyết định, thời gian, ghi chú thẩm định và bằng chứng.

## 6. SLA

- Kiểm tra/phản hồi: 24–72 giờ làm việc từ lúc tiếp nhận.
- Xử lý bảo hành: 5–10 ngày làm việc, không gồm thời gian kiểm tra/phản hồi.
- Không tính thứ Bảy, Chủ nhật và ngày lễ.
- Nếu phát sinh vấn đề khác, CSKH thông báo trước cho khách ít nhất 24 giờ.

Hệ thống cần lưu `receivedAt`, `inspectionDueAt`, `resolutionDueAt`, `customerNotifiedAt` và trạng thái SLA. Lịch ngày làm việc/ngày lễ phải cấu hình được.

## 7. Quy trình chuẩn

```text
SUBMITTED
-> ELIGIBILITY_REVIEW
-> APPROVED_FOR_RECEIPT
-> PRODUCT_RECEIVED
-> TECHNICAL_INSPECTION
```

```text
TECHNICAL_INSPECTION -> REPAIR_APPROVED -> REPAIRING -> QUALITY_CHECK -> READY_FOR_HANDOVER
TECHNICAL_INSPECTION -> EXCHANGE_APPROVED -> REPLACEMENT_ORDER -> READY_FOR_HANDOVER
TECHNICAL_INSPECTION -> REJECTED
TECHNICAL_INSPECTION -> NEEDS_MORE_INFORMATION
TECHNICAL_INSPECTION -> NEEDS_CUSTOMER_AGREEMENT
```

Chỉ `COMPLETED` sau khi ghi nhận bàn giao sản phẩm sửa/đổi hoặc khách xác nhận nhận hàng.

## 8. Bằng chứng bắt buộc

Khách tạo yêu cầu: mã đơn/dòng sản phẩm hoặc hóa đơn, serial, model, mô tả và hình ảnh/video lỗi nếu có.

Tiếp nhận vật lý: ảnh tổng thể, serial, model, tem, tình trạng hộp/phụ kiện và biên bản nhận hàng.

Kỹ thuật kết luận: kết quả chẩn đoán, nguyên nhân, linh kiện/sản phẩm thay thế, bằng chứng QC và bàn giao.

## 9. Gửi hàng và vận chuyển

- Bảo hành hợp lệ được hướng dẫn gửi qua J&T hoặc Nhất Tín để hỗ trợ phí hai chiều.
- Người gửi chọn hình thức người nhận thanh toán cước.
- Máy hết hạn bảo hành/sửa chữa dịch vụ: khách tự trả vận chuyển hai chiều.
- Hệ thống luận văn chỉ lưu hãng vận chuyển, mã vận đơn và người chịu phí; không tạo đơn vận chuyển thật.
- Trung tâm tiếp nhận được cấu hình trong dữ liệu, không hard-code vì địa chỉ có thể thay đổi.

## 10. Dữ liệu chính sách cần có

`WarrantyPolicyVersion`:

- `code`, `effectiveFrom`, `effectiveTo`, `sourceUrl`.
- `productCategory`, `componentType`, `exchangeDays`, `warrantyMonths`.
- `requiresInvoice`, `requiresSeal`, `requiresOriginalBoxForExchange`.
- SLA kiểm tra/xử lý và người phát hành.

`policySnapshot` trên case:

- Phiên bản, ngày hóa đơn, hạn đổi và hạn bảo hành.
- Loại bộ phận và kết quả kiểm tra serial, hóa đơn, tem, hộp.
- Quyền lợi đủ điều kiện, nguồn và thời điểm snapshot.

Không đọc chính sách hiện hành để thay đổi kết quả của case lịch sử.

## 11. Quy tắc áp dụng cho hệ thống

1. `WARRANTY`: phân biệt thiết bị chính, pin và phụ kiện; không dùng một thời hạn chung.
2. `EXCHANGE`: giới hạn 15 ngày và cần kết luận lỗi nhà sản xuất không thể khắc phục.
3. `RETURN`: nguồn không công bố quyền trả vì đổi ý; không tự động chấp thuận.
4. `REFUND`: nguồn không công bố hoàn tiền là quyền mặc định. Chỉ thực hiện theo quyết định ngoại lệ có phê duyệt/audit hoặc chính sách nguồn khác.
5. Lỗi ngoại hình đơn thuần không phải căn cứ đổi mới.
6. Kênh bán lẻ đã đổi máy vẫn gửi máy lỗi về trung tâm thẩm định; không phát hiện lỗi thì trả lại kênh bán lẻ.

## 12. Tiêu chí nghiệm thu

- Tính đúng mốc 15 ngày, 6 tháng, 12 tháng và 24 tháng từ ngày hóa đơn.
- Không tự duyệt đổi chỉ vì case nằm trong 15 ngày.
- Serial thuộc đúng dòng đơn và khớp thiết bị.
- Thiếu hóa đơn nhưng có bằng chứng khác được review thủ công.
- Có lý do từ chối chuẩn hóa và bằng chứng.
- SLA tính theo ngày làm việc.
- Case lịch sử giữ snapshot khi chính sách đổi.
- Không phát sinh đơn vận chuyển thật.
- Hoàn tiền không được coi là quyền mặc định từ nguồn này.
