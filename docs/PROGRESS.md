# Tiến độ EventHub

## 17/12/2026 · Khám phá sự kiện và điều khiển bán vé

- Tìm theo tên hoặc địa điểm không cần dấu tiếng Việt, lọc thời gian và tình trạng còn vé, phân trang theo giờ bắt đầu và ID. Ứng dụng hiển thị giá còn bán và tổng tiền trước khi giữ vé.
- Khách có thể hủy giữ chỗ. Ban tổ chức có thể tạm dừng nhận đơn mới, mở lại và tải CSV theo bộ lọc. Đơn đang giữ tiếp tục được thanh toán giả lập trong thời hạn. Chạy migration `EventSales1797465601000` trước khi dùng.
- Đã kiểm tra trên PostgreSQL 19 riêng với dữ liệu mẫu. Backend build, lint và 10 e2e qua. Frontend build và lint, mobile typecheck, lint và Expo web export qua. Chrome đã kiểm tra tìm không dấu, tạm dừng và mở lại, hủy giữ chỗ, thanh toán, QR và nội dung CSV. Chưa kiểm tra trên thiết bị thật.

## 17/12/2026 · Sau công bố và hủy sự kiện

- Chủ sự kiện hoặc ADMIN có thể đăng thông báo, cập nhật mô tả và hủy sự kiện chưa bắt đầu nếu chưa có khách vào cửa. Lưu lý do và tác giả trong bảng thứ tám `event_updates`. Chỉ hoàn thanh toán giả lập. Chi tiết API và điều kiện hủy trong [kiến trúc](ARCHITECTURE.md).
- Đã chạy migration `EventUpdates1797465602000` trên PostgreSQL 19 riêng có dữ liệu, 10 kiểm tra toàn vẹn, backend build, 1 unit test, 16 e2e và lint. Đã thử hủy đồng thời với quét QR và 10 lượt thanh toán. Thử tải 1.000 yêu cầu mua 100 vé cho kết quả 100 giữ thành công và 900 từ chối.
- Frontend build và lint, Expo lint, TypeScript, export Android/iOS/web đều qua. Chrome chạy hai kịch bản với dữ liệu thật từ API thử. Đã thử hủy sai tên, thông báo, lý do hủy, hoàn giả lập, ẩn vé, CSV, đếm ngược, quét QR qua luồng video mô phỏng và báo quét trùng. Đã xem bố cục 390, 768, 1.440 px. Graphify đã cập nhật 693 nút và 1.166 liên kết.
- Tiếp theo cần thử camera thật trên HTTPS, kiểm tra ngoại tuyến và mạng chậm, kiểm tra mức dùng bộ nhớ với CSV rất lớn. Hiện CSV được tạo trọn trong bộ nhớ. Thông báo hiển thị trong ứng dụng, chưa có email hay push. Chưa chạy migration trên môi trường sử dụng thực tế.

## 17/12/2026 · Soát vé trực tuyến

- Web cho phép chủ sự kiện và ADMIN quét QR hoặc nhập mã, xem số vé theo hạng và lọc đơn theo trạng thái. PostgreSQL ghi người soát và thời điểm dùng vé. Mobile hiển thị đếm ngược theo giờ máy chủ, QR từng vé sau thanh toán giả lập và trạng thái đã dùng.
- Migration đã chạy trên PostgreSQL 19 riêng có dữ liệu mẫu. Cả 9 kiểm tra toàn vẹn, 1 unit test và 6 e2e đều qua. Bao gồm quét đồng thời, sai sự kiện, sai quyền, thanh toán lặp, đơn nhiều hạng, hoàn vé khi hết hạn và kiểm tra khởi động lại.
- Trên bản sao sạch, `npm ci`, lint, build backend và frontend, kiểm tra TypeScript và Expo export cho Android, iOS, web đều qua. Chrome chạy thành công từ tạo sự kiện đến soát vé qua camera mô phỏng, từ chối lượt quét thứ hai, ẩn QR đã dùng và khóa thanh toán khi hết hạn. Đã kiểm tra ở 390, 768 và 1.440 px.
- Hai lần thử tải trên bản build sạch, mỗi lần 1.000 yêu cầu cho 100 vé, cho đúng 100 lượt giữ và 900 phản hồi 409. Sau khi cho 200 đơn quá hạn và khởi tạo lại dịch vụ, hai lô đã trả đủ vé. Chạy lại không thay đổi tồn kho.
- Graphify đã cập nhật 626 nút và 1.026 liên kết.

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
- Tác vụ hết hạn chạy trong backend. Nếu mọi tiến trình đều dừng, hệ thống xử lý đơn quá hạn khi khởi động lại. Đã thử nhiều lượt xử lý song song trên cùng PostgreSQL, chưa thử trên nhiều máy.
- Cần chạy migration trên môi trường đích, kiểm tra camera thật với HTTPS và chạy thử tại cửa trên Android/iOS. Chưa hỗ trợ soát vé ngoại tuyến.
