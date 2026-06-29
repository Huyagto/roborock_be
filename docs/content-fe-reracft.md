# Refactor Product Manager CMS UI/UX

Bạn hãy refactor toàn bộ module Product Manager / Content Management hiện tại theo hướng CMS dễ dùng cho người quản trị nội dung, không mang tư duy developer.

## Mục tiêu chính

Product Manager chỉ được chỉnh những nội dung hiển thị ra website người dùng:
- Tên sản phẩm
- Mô tả
- Giá
- Trạng thái hiển thị
- Ảnh sản phẩm
- Banner
- Video
- Text/CTA trên các section đã được dev định nghĩa sẵn

Không cho PM thấy hoặc sửa các field kỹ thuật như:
- `pageKey`
- `sectionKey`
- `resource`
- `slug` nếu không cần thiết
- tên biến
- key nội bộ
- cấu trúc section
- route kỹ thuật

## 1. Refactor layout quản lý sản phẩm

Hiện tại form sửa sản phẩm nằm cố định bên phải, bảng bên trái, ảnh sản phẩm nằm tách riêng gây khó thao tác.

Hãy đổi thành layout mới:

- Danh sách sản phẩm chỉ hiển thị dạng table/card dễ nhìn.
- Khi bấm “Sửa”, mở màn hình chỉnh sửa lớn hoặc drawer/modal rộng.
- Gom toàn bộ thông tin sản phẩm vào cùng một nơi:
  - Thông tin cơ bản
  - Giá bán
  - Trạng thái hiển thị
  - Ảnh sản phẩm
  - Ảnh chính
  - Gallery
- Không để ảnh sản phẩm nằm rời bên dưới form nhỏ.
- Form phải rộng, dễ thao tác, input lớn hơn, spacing thoáng hơn.
- Nút lưu rõ ràng, sticky ở cuối hoặc đầu form.
- Có nút “Hủy” để quay lại danh sách.

## 2. Gộp Banner và Video thành một mục Media

Hiện tại sidebar có:
- Banner
- Video

Hãy gộp thành một mục mới:

```txt
Media website