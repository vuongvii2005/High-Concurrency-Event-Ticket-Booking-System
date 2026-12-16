# Kiến trúc EventHub

```mermaid
flowchart TB
  W[Admin Web — React + Vite] -->|REST| A[Backend — NestJS]
  M[Mobile App — React Native + Expo] -->|REST| A
  A --> P[(PostgreSQL)]
  A -. dự kiến sau .-> R[(Redis + BullMQ)]
```

Backend xử lý xác thực, sự kiện, tồn kho, đặt vé, thanh toán giả lập và phát hành vé. Hai ứng dụng dùng chung REST API. PostgreSQL lưu trạng thái và số lượng vé. Khi đặt vé, API cập nhật tồn kho có điều kiện trong transaction để không bán quá số lượng. Khi xác nhận hoặc hết hạn, API khóa dòng đơn trước khi chuyển trạng thái. Backend kiểm tra đơn hết hạn ngay khi khởi động và sau mỗi 30 giây. Mỗi lượt khóa tối đa 100 đơn bằng `FOR UPDATE SKIP LOCKED`. Nếu đủ 100 đơn, tiến trình tiếp tục ngay với lô kế tiếp. Các giao dịch cập nhật tồn kho theo thứ tự ID hạng vé để tránh khóa chéo. Redis và BullMQ được để sau.

CUSTOMER đặt vé và xem mã QR của mình. ORGANIZER quản lý sự kiện của mình. ADMIN có quyền quản lý mọi sự kiện. API quản lý người dùng chưa triển khai. Đăng ký công khai chỉ tạo CUSTOMER. Không chọn ghế đánh số. Mỗi đơn thuộc một sự kiện nhưng có thể chứa nhiều hạng vé.

Schema bảy bảng, indexes và migration nằm trong [database.md](database.md). Backend chạy bằng `eventhub_app`; migration dùng `eventhub_migrator`. Mật khẩu chỉ nằm trong các tệp môi trường cục bộ được Git bỏ qua.

## Soát vé và báo cáo

Cả hai API yêu cầu Bearer token của ORGANIZER sở hữu sự kiện hoặc ADMIN.

- `POST /api/events/:id/check-in` nhận `{ "code": "<UUID trên vé>" }`. Thao tác này xác nhận vào cửa ngay. API khóa vé, kiểm tra sự kiện đã công bố và đơn đã xác nhận rồi chuyển `valid` sang `used` trong một transaction. Các kết quả gồm `accepted`, `already_used`, `wrong_event`, `unconfirmed` và `invalid`. Chỉ `accepted` cho phép vào cửa.
- `GET /api/events/:id/operations?status=confirmed&page=1` trả `ticketTypes`, `orders` và `hasNext`. Mỗi trang tối đa 20 đơn, mới nhất trước. Bỏ `status` để xem mọi đơn hoặc lọc theo `held`, `confirmed`, `expired`, `cancelled`. Thống kê theo hạng luôn tính trên toàn sự kiện. Danh sách không chứa mã vé hay thông tin liên hệ của khách.
