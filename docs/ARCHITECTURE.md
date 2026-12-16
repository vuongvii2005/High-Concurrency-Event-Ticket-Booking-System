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

Sơ đồ tám bảng, chỉ mục và migration nằm trong [database.md](database.md). Backend chạy bằng `eventhub_app`; migration dùng `eventhub_migrator`. Mật khẩu chỉ nằm trong các tệp môi trường cục bộ được Git bỏ qua.

## Soát vé và báo cáo

Các API quản lý yêu cầu Bearer token của ORGANIZER sở hữu sự kiện hoặc ADMIN.

- `POST /api/events/:id/check-in` nhận `{ "code": "<UUID trên vé>" }`. Thao tác này xác nhận vào cửa ngay. API khóa vé, kiểm tra sự kiện đã công bố và đơn đã xác nhận rồi chuyển `valid` sang `used` trong một transaction. Các kết quả gồm `accepted`, `already_used`, `wrong_event`, `unconfirmed` và `invalid`. Chỉ `accepted` cho phép vào cửa.
- `GET /api/events/:id/operations?status=confirmed&page=1` trả `ticketTypes`, `orders` và `hasNext`. Mỗi trang tối đa 20 đơn, mới nhất trước. Bỏ `status` để xem mọi đơn hoặc lọc theo `held`, `confirmed`, `expired`, `cancelled`. Thống kê theo hạng luôn tính trên toàn sự kiện. Danh sách không chứa mã vé hay thông tin liên hệ của khách.
- `GET /api/events/:id/orders.csv` dùng cùng bộ lọc trạng thái, xuất mọi đơn khớp bộ lọc. API dùng con trỏ PostgreSQL đọc từng lô 500 đơn từ một ảnh chụp dữ liệu nhất quán và giải phóng kết nối nếu khách ngắt tải. Mỗi đơn có mã, thời điểm tạo theo UTC, trạng thái, số vé đặt, số vé đã soát, trị giá gốc và loại tiền. Khi tính doanh số giả lập chỉ cộng các đơn `confirmed`.

## Tìm kiếm và giữ chỗ

`GET /api/events` vẫn trả mảng sự kiện đã công bố và chưa kết thúc. Tham số đều tùy chọn.

| Tham số | Ý nghĩa |
| --- | --- |
| `q` | Tối đa 120 ký tự. Tìm chuỗi trong tên sự kiện và địa điểm, không phân biệt hoa thường và dấu tiếng Việt. |
| `from`, `until` | Thời gian bắt đầu từ `from` đến trước `until`. Gửi ISO 8601 có múi giờ. Mobile tính ranh giới ngày theo thiết bị. |
| `available=true` | Chỉ lấy sự kiện chưa bắt đầu, còn bán và còn chỗ. `price_from` là giá thấp nhất của các hạng còn chỗ trong khung bán. |
| `limit`, `after` | Từ 1 đến 100 dòng, mặc định 100. Dùng ID sự kiện cuối đã hiển thị để lấy phần tiếp theo theo cặp thời gian bắt đầu và ID. |

Khách gọi `POST /api/bookings/:id/cancel` để trả toàn bộ vé đang giữ. API kiểm tra quyền sở hữu rồi khóa đơn cùng cách với thanh toán và hết hạn. Gửi lại yêu cầu hủy không trả chỗ lần hai. Đơn đã xác nhận nhận lỗi 409.

## Quản lý sau công bố

| API dành cho chủ sự kiện hoặc ADMIN | Tác động |
| --- | --- |
| `POST /api/events/:id/sales` với `paused` kiểu boolean | Tạm chặn hoặc cho phép giữ chỗ mới. Đơn cũ vẫn được thanh toán trước hạn. |
| `POST /api/events/:id/updates` với `message` và tùy chọn `description` | Lưu thông báo công khai cùng thay đổi mô tả trong một giao dịch. Không thay đổi lịch, địa điểm, giá hoặc sức chứa. |
| `POST /api/events/:id/cancel` với `confirmTitle` và `reason` | Hủy sự kiện trước giờ bắt đầu nếu chưa có vé được soát và không có khoản thanh toán cần đối soát. Thao tác không thể hoàn tác. |

Khi hủy, PostgreSQL khóa sự kiện, chờ giao dịch đang xử lý các đơn giữ hoặc đã xác nhận, rồi kiểm tra điều kiện hủy. Cùng giao dịch đó trả lại tồn kho, vô hiệu hóa vé, đánh dấu các khoản thanh toán giả lập đã hoàn, cập nhật trạng thái đơn và ghi lý do hủy. Không phát sinh giao dịch tiền thật.

Trang sự kiện công khai và báo cáo trả tối đa 5 thông báo gần nhất. Ứng dụng khách hiển thị thông báo mới nhất trên sự kiện và đơn. Đơn đang mở được tải lại sau mỗi 30 giây hoặc khi người dùng bấm cập nhật. Không gửi dữ liệu ra dịch vụ email hoặc thông báo đẩy.
