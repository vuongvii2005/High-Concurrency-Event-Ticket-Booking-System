# Kiến trúc EventHub

```mermaid
flowchart TB
  W[Admin Web — React + Vite] -->|REST| A[Backend — NestJS]
  M[Mobile App — React Native + Expo] -->|REST| A
  A --> P[(PostgreSQL)]
  A -. dự kiến sau .-> R[(Redis + BullMQ)]
```

Backend xử lý xác thực, sự kiện, tồn kho, đặt vé, thanh toán giả lập và phát hành vé. Hai ứng dụng dùng chung REST API. PostgreSQL lưu trạng thái và số lượng vé. Khi đặt vé, API cập nhật tồn kho có điều kiện trong transaction để không bán quá số lượng. Khi xác nhận hoặc hết hạn, API khóa dòng đơn trước khi chuyển trạng thái. Tiến trình backend hiện kiểm tra đơn hết hạn mỗi 30 giây. Redis và BullMQ được để sau.

CUSTOMER xem sự kiện và đặt vé; ORGANIZER quản lý sự kiện và hạng vé của mình; ADMIN quản lý sự kiện. API quản lý người dùng chưa triển khai. Đăng ký công khai chỉ tạo CUSTOMER. Không chọn ghế đánh số. Mỗi đơn thuộc một sự kiện nhưng có thể chứa nhiều hạng vé.

Schema bảy bảng, indexes và migration nằm trong [database.md](database.md). Backend chạy bằng `eventhub_app`; migration dùng `eventhub_migrator`. Mật khẩu chỉ nằm trong các tệp môi trường cục bộ được Git bỏ qua.
