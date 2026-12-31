# Hướng dẫn đóng góp

## Quy ước commit

Dùng Conventional Commits, mô tả ngắn gọn thay đổi bằng tiếng Anh và chia commit theo từng mục đích:

```text
<type>(<scope>): <summary>
```

Ví dụ: `feat(auth): add refresh token`, `fix(prisma): handle missing record`, `docs: clarify database setup`, `refactor(users): extract service`, `chore: update dependencies`.

Các type thường dùng: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `style`, `perf`, `build`, `ci`. Scope có thể bỏ nếu không cần. Dùng động từ chủ động; tránh message chung chung như `update`, `fix bug` hoặc `final`.

## Nhánh và pull request

- Tạo nhánh từ `main`: `feat/<ten-ngan>`, `fix/<ten-ngan>`, `docs/<ten-ngan>` hoặc `chore/<ten-ngan>`.
- Mỗi pull request tập trung vào một thay đổi; nêu mục tiêu, phạm vi và cách kiểm tra.
- Chạy kiểm tra phù hợp trước khi gửi. Không commit `.env`, khóa dịch vụ, dữ liệu người dùng hoặc mã được generate.
- Giữ các phần API trong `src/modules`, `src/routes`, `src/shared` và cấu hình trong `src/config`; cập nhật import và tài liệu khi thay đổi cấu trúc.

## Kiểm tra

Chạy các script liên quan đã khai báo trong `package.json`, chẳng hạn `npm run db:generate` và `npm run db:status`. Ghi rõ kiểm tra nào đã chạy và kiểm tra nào bị bỏ qua.