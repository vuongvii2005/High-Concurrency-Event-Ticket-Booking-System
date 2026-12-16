# Tiến độ EventHub

## Ví vé khách hàng ngày 17/12/2026

- [Ảnh và kịch bản kiểm tra](wallet/README.md). Expo có hai mục Sắp dùng và Lịch sử. Đơn nhóm hiện một mã mỗi lần, giữ nguyên vé đã quét và chọn vé chưa dùng đầu tiên khi mở lại. Khách có thể kiểm tra ví hoặc thử lại yêu cầu giữ chỗ khi mất kết nối.
- Triển khai backend trước mobile để có `GET /api/bookings/wallet`. Phân loại đơn trước khi phân trang, loại bỏ giới hạn 100 đơn của giao diện cũ, giữ nguyên API danh sách cũ. Không thêm migration hay thư viện. Khóa thử lại chỉ được giữ khi màn hình đặt vé còn mở.
- PostgreSQL cục bộ riêng qua 10 kiểm tra toàn vẹn. Backend qua build, TypeScript, lint, 1 unit và 18 e2e. Mobile qua lint, TypeScript, 2 bài kiểm thử Node và Expo export Android, iOS, web. Đã thêm kiểm thử ví vào GitHub Actions.
- Chrome trên Expo web tại 320, 390 và 768 px qua đăng ký, chọn vé, mất phản hồi sau khi giữ vé cuối, thử lại cùng khóa, thanh toán giả lập, giải mã ba QR, soát từng vé, hủy khi QR đang mở và đăng xuất. axe-core không báo vi phạm A/AA trong các trạng thái đã quét ở 390 px.
- Hai tiến trình API chung PostgreSQL nhận 20 yêu cầu giống nhau và tạo 1 đơn. Từ chối 12 lượt tranh vé cuối. 8 lần xác nhận giả lập tạo 1 vé. 30 lượt soát đồng thời cho 1 lượt vào cửa và 29 phản hồi đã dùng. Cả hai API trả cùng kết quả lịch sử.
- Chưa kiểm tra trên thiết bị vật lý hoặc với trình đọc màn hình. Cần thử chuyển ứng dụng sang nền, mất mạng lâu và camera qua HTTPS. Không sử dụng dữ liệu thật hoặc thanh toán thật.

## Web ban tổ chức ngày 17/12/2026

- [Ảnh giao diện, tài liệu tham khảo và kịch bản kiểm tra](organizer/README.md). Gộp tổng quan và danh sách, tìm không dấu, lọc kèm số lượng, trả tiêu điểm khi quay lại, soát QR liên tục và nhập mã bằng Enter. Chỉ thay đổi web cho ban tổ chức, giữ ứng dụng Expo của khách hàng.
- Tạo sự kiện và nhiều hạng vé trong một lần gửi. `POST /api/events` nhận thêm `ticketTypes` và `publish`. `GET/POST /api/events/:id/draft` đọc và lưu toàn bộ bản nháp có `version`. API khóa hàng sự kiện, kiểm tra chủ sở hữu và từ chối phiên bản cũ. Giữ các API thêm hạng vé và công bố hiện có. Khi triển khai cần cập nhật backend trước giao diện. Không có migration mới.
- Đã kiểm tra trên PostgreSQL tạm riêng. Backend qua build, lint, TypeScript, 1 unit, 17 e2e và 10 kiểm tra toàn vẹn. Frontend qua build, lint và 3 kiểm thử Node đã thêm vào quy trình CI.
- Đã chạy bản dựng bằng Chrome với API thật trên máy cục bộ. Qua luồng bàn phím, chạm giả lập, nhập sai và sửa, lưu nháp, công bố, thanh toán giả lập, soát trùng, tạm dừng bán, xuất CSV có lọc, thông báo và hủy. Camera giả lập quét hai mã liên tục, giữ mã 2,5 giây chỉ gửi một yêu cầu, ngắt luồng khi tắt. Sáu trạng thái ở bốn chiều rộng từ 320 đến 1440 px không tràn ngang. axe-core không báo vi phạm trong 12 lượt quét quy tắc WCAG A/AA ở 320 và 1440 px.
- Còn kiểm tra bằng thiết bị thật, trình đọc màn hình và người vận hành. Kết quả tự động chưa đủ để kết luận tuân thủ đầy đủ WCAG. Cấu hình và thay đổi cục bộ có từ trước vẫn để riêng.

## Bàn giao ngày 17/12/2026

- Nhánh `main` có tìm kiếm và trả vé đang giữ (`71f2ed1`), thông báo và hủy sự kiện (`91222ba`), CI (`b418fbd`). [Lần chạy GitHub Actions đầu](https://github.com/vuongvii2005/High-Concurrency-Event-Ticket-Booking-System/actions/runs/49875049153) đã qua cả backend, frontend và mobile.
- API xuất CSV theo lô 500 đơn, cùng truy vấn với bảng quản lý. Đã kiểm tra qua HTTP với 50.000 đơn trên PostgreSQL 19 cục bộ, đối chiếu đủ mã duy nhất và giá trị từng dòng. Ngắt ba lượt tải giữa chừng không để lại giao dịch mở. Chrome đã tải CSV theo bộ lọc và xác minh số vé soát. Backend và frontend build, lint, TypeScript và 16 e2e qua. Graphify đã cập nhật 707 nút và 1.179 liên kết.
- Để tiếp tục, kiểm tra thay đổi cục bộ có sẵn về lint, định dạng và cấu hình Codex trước khi commit riêng. Trên môi trường đích cần chạy `npm run db:migrate` trong `backend/` rồi `node dist/database/verify.js`. Chưa áp dụng lên cơ sở dữ liệu người dùng.
- Ưu tiên lần thử tiếp theo là quét QR giữa hai thiết bị thật qua HTTPS, kiểm tra mạng yếu và thử hai backend cùng dùng một PostgreSQL. Ghi nhận thời gian soát tại cửa. Thanh toán vẫn hoàn toàn giả lập.

## 17/12/2026 · Khám phá sự kiện và điều khiển bán vé

- Tìm theo tên hoặc địa điểm không cần dấu tiếng Việt, lọc thời gian và tình trạng còn vé, phân trang theo giờ bắt đầu và ID. Ứng dụng hiển thị giá còn bán và tổng tiền trước khi giữ vé.
- Khách có thể hủy giữ chỗ. Ban tổ chức có thể tạm dừng nhận đơn mới, mở lại và tải CSV theo bộ lọc. Đơn đang giữ tiếp tục được thanh toán giả lập trong thời hạn. Chạy migration `EventSales1797465601000` trước khi dùng.
- Đã kiểm tra trên PostgreSQL 19 riêng với dữ liệu mẫu. Backend build, lint và 10 e2e qua. Frontend build và lint, mobile typecheck, lint và Expo web export qua. Chrome đã kiểm tra tìm không dấu, tạm dừng và mở lại, hủy giữ chỗ, thanh toán, QR và nội dung CSV. Chưa kiểm tra trên thiết bị thật.

## 17/12/2026 · Sau công bố và hủy sự kiện

- Chủ sự kiện hoặc ADMIN có thể đăng thông báo, cập nhật mô tả và hủy sự kiện chưa bắt đầu nếu chưa có khách vào cửa. Lưu lý do và tác giả trong bảng thứ tám `event_updates`. Chỉ hoàn thanh toán giả lập. Chi tiết API và điều kiện hủy trong [kiến trúc](ARCHITECTURE.md).
- Đã chạy migration `EventUpdates1797465602000` trên PostgreSQL 19 riêng có dữ liệu, 10 kiểm tra toàn vẹn, backend build, 1 unit test, 16 e2e và lint. Đã thử hủy đồng thời với quét QR và 10 lượt thanh toán. Thử tải 1.000 yêu cầu mua 100 vé cho kết quả 100 giữ thành công và 900 từ chối.
- Frontend build và lint, Expo lint, TypeScript, export Android/iOS/web đều qua. Chrome chạy hai kịch bản với dữ liệu thật từ API thử. Đã thử hủy sai tên, thông báo, lý do hủy, hoàn giả lập, ẩn vé, CSV, đếm ngược, quét QR qua luồng video mô phỏng và báo quét trùng. Đã xem bố cục 390, 768, 1.440 px. Graphify đã cập nhật 693 nút và 1.166 liên kết.
- Thông báo hiển thị trong ứng dụng, chưa có email hay thông báo đẩy. Soát vé yêu cầu kết nối máy chủ.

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
