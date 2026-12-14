# Tiến độ EventHub

## Đã làm

- PostgreSQL `eventhub` với bảy bảng, migration TypeORM và seed có thể chạy lại; backend dùng role `eventhub_app` không phải superuser.
- Đăng ký, đăng nhập email/mật khẩu, phân quyền CUSTOMER/ORGANIZER/ADMIN.
- Danh sách sự kiện; người tổ chức tạo sự kiện, thêm hạng vé và công bố.
- Đặt vé nhiều hạng trong một đơn, giữ vé mặc định 10 phút, thanh toán giả lập, phát hành vé và xử lý đơn hết hạn. Dùng transaction, cập nhật tồn kho có điều kiện, khóa dòng đơn và idempotency key để tránh bán quá số lượng hoặc thanh toán lặp.
- Admin Web và Expo Mobile App dùng cùng REST API.
- Biểu mẫu tạo sự kiện trên Admin Web tự điền thời gian bắt đầu gần hiện tại và kết thúc sau 2 giờ; có thể chỉnh cả hai bằng bộ chọn ngày giờ.

## Đã kiểm tra

- Backend: build, lint, unit test và e2e mặc định đều qua.
- Frontend: lint và production build đều qua.
- Sau thay đổi biểu mẫu thời gian: frontend lint không có cảnh báo và production build thành công; chưa kiểm tra thao tác trực tiếp trên trình duyệt.
- Mobile: TypeScript, lint và Expo web export đều qua; chưa kiểm tra trên thiết bị Android/iOS thật.
- Luồng HTTP thực tế đã kiểm tra đăng ký, đăng nhập, xem sự kiện, gửi lại cùng idempotency key, thanh toán giả lập và gọi thanh toán lặp; cùng một đơn chỉ có một vé cho một vé đặt.
- Kiểm thử đồng thời trên máy phát triển: 1.000 yêu cầu đặt một hạng vé có sức chứa 100, kết quả 100 thành công và 900 từ chối; `held_count=100`, `sold_count=0`.

## Giới hạn hiện tại

- Chưa có Redis, BullMQ, Docker, thông báo, cổng thanh toán thật hoặc toàn bộ API quản trị.
- Tác vụ hết hạn dùng bộ hẹn giờ trong tiến trình backend; nếu backend dừng thì đơn được xử lý sau khi khởi động lại. Chỉ phù hợp giai đoạn phát triển một tiến trình.
- Chưa commit hoặc push.
