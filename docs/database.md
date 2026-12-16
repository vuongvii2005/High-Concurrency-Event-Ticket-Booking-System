# Database EventHub

PostgreSQL chạy tại `localhost:5432`, database `eventhub`. Backend dùng TypeORM với `synchronize: false`. Thiết kế dùng vé theo hạng, mỗi đơn thuộc một sự kiện nhưng có thể chứa nhiều hạng vé, người mua có tài khoản, thời gian giữ vé mặc định 10 phút, tiền tệ mặc định VND và thanh toán giả lập.

## ERD

```mermaid
erDiagram
  users ||--o{ events : organizes
  users ||--o{ bookings : buys
  events ||--o{ event_updates : records
  users ||--o{ event_updates : posts
  events ||--o{ ticket_types : offers
  events ||--o{ bookings : receives
  bookings ||--|{ booking_items : contains
  ticket_types ||--o{ booking_items : selected
  bookings ||--o{ payments : attempts
  booking_items ||--o{ tickets : issues
  users |o--o{ tickets : checks_in
```

## Cấu trúc

Mọi khóa chính dùng UUID. Thời gian dùng `timestamptz`, số tiền dùng `numeric(12,2)`. Các khóa ngoại dùng `ON DELETE RESTRICT` để giữ lịch sử giao dịch. Chi tiết constraints và indexes nằm trong [migration đầu](../backend/src/database/migrations/1765680000000-InitialSchema.ts).

| Bảng | Cột chính | Ràng buộc và index |
| --- | --- | --- |
| `users` | `email varchar(255)`, `display_name varchar(120)`, `role varchar(16)`, `password_hash text`, `created_at` | Vai trò `CUSTOMER`, `ORGANIZER`, `ADMIN`; unique index trên `lower(email)`. Chỉ lưu hash mật khẩu; phân quyền thao tác sẽ do API thực hiện. |
| `events` | `organizer_id`, `slug varchar(220)`, `title varchar(200)`, `description text NULL`, `venue_name varchar(200)`, `starts_at`, `ends_at`, `status`, `sales_paused boolean`, `currency char(3)`, timestamps | FK người tổ chức; slug duy nhất; kết thúc sau bắt đầu; trạng thái `draft/published/cancelled`; index người tổ chức và `(status, starts_at)`. Tiền tệ mặc định VND. |
| `event_updates` | `event_id`, `author_id`, `kind`, `message varchar(1000)`, `created_at` | Thông báo hoặc lý do hủy. Chỉ một bản ghi hủy mỗi sự kiện. Tài khoản ứng dụng chỉ có quyền đọc và thêm dòng. |
| `ticket_types` | `event_id`, `name varchar(100)`, `price numeric(12,2)`, `capacity integer`, `held_count integer`, `sold_count integer`, thời gian mở/đóng bán | Tên hạng duy nhất trong sự kiện; giá và bộ đếm không âm; `held_count + sold_count <= capacity`; thời gian bán hợp lệ. Vé còn lại được tính từ ba cột này. |
| `bookings` | `event_id`, `buyer_id`, `idempotency_key uuid`, `request_hash char(64)`, `status`, `expires_at`, `total_amount`, `currency`, timestamps | Unique `(buyer_id, idempotency_key)`; trạng thái `held/confirmed/expired/cancelled`; index lịch sử người mua và partial index lượt giữ vé hết hạn. API sẽ so `request_hash` khi một key được gửi lại. |
| `booking_items` | `booking_id`, `event_id`, `ticket_type_id`, `quantity`, `unit_price`, `ticket_type_name` | Unique `(booking_id, ticket_type_id)`; số lượng dương; lưu giá/tên tại thời điểm đặt. Hai FK ghép với `event_id` đảm bảo hạng vé thuộc cùng sự kiện với đơn. |
| `payments` | `booking_id`, `provider`, `provider_reference NULL`, `amount`, `status`, `paid_at NULL` | Trạng thái `pending/succeeded/failed/refunded`; reference duy nhất theo provider; partial unique index cho phép tối đa một khoản ở trạng thái `succeeded` hoặc `refunded` trên mỗi đơn. Thanh toán ngoài hệ thống lặp hoặc đến muộn cần được đối soát/hoàn tiền trong API sau này. |
| `tickets` | `booking_item_id`, `sequence_no`, `code uuid`, `status`, `issued_at`, `used_at NULL`, `used_by uuid NULL` | Code và `(booking_item_id, sequence_no)` duy nhất để tránh phát hành trùng; trạng thái `valid/used/void`. |

Database bảo vệ các ràng buộc trên từng dòng và giữa các bảng. Tổng tiền đơn so với các dòng vé, cũng như số dòng vé phát hành so với `quantity`, phải được kiểm soát trong transaction của API; `CHECK` thông thường không tham chiếu được dữ liệu của bảng khác.

## Quy tắc đồng thời của API

Trong một transaction, sắp xếp ID hạng vé theo cùng thứ tự và giữ vé bằng `UPDATE` có điều kiện `held_count + sold_count + quantity <= capacity`. Chỉ tạo đơn khi tất cả cập nhật thành công. Khi thanh toán thành công, khóa dòng đơn, kiểm tra `status = 'held'` và `expires_at`, chuyển số lượng từ giữ sang bán và phát hành vé. Tiến trình hết hạn cũng khóa dòng đơn trước khi trả vé. Lời gọi tới hệ thống thanh toán phải nằm ngoài transaction. Redis không là nguồn dữ liệu quyết định tồn kho.

`BOOKING_HOLD_MINUTES=10` có trong `.env.example` và được API đọc khi đặt vé. Seed dùng ví dụ 10 phút.

## Tài khoản và thiết lập cục bộ

Backend kết nối bằng `eventhub_app`, tài khoản không phải superuser, có quyền `CONNECT`, `USAGE`, `SELECT/INSERT/UPDATE` trên các bảng nghiệp vụ, nhưng không được tạo bảng hoặc ghi bảng nội bộ `migrations`. Migration dùng `eventhub_migrator` riêng, cũng không phải superuser, có quyền tạo đối tượng trong schema. Lệnh `db:migrate` thu hồi quyền trên bảng `migrations` sau khi chạy. Backend runtime chỉ đọc `.env`; CLI migration đọc thêm `.env.migration`. Hai tệp chứa mật khẩu được Git bỏ qua.

Lần thiết lập đầu, tạo `backend/.pgpass-admin` với một dòng `localhost:5432:*:postgres:<mật khẩu>` rồi chạy `backend/setup-postgres.ps1` trong PowerShell. Script tạo database/role còn thiếu, sinh mật khẩu ngẫu nhiên vào các tệp env cục bộ và cấp quyền. Script không đặt lại mật khẩu của role đã tồn tại và không xóa dữ liệu. Xóa `.pgpass-admin` sau khi thiết lập xong. Nếu role đã tồn tại nhưng thiếu env tương ứng, cần cung cấp mật khẩu hiện có của role đó trước khi chạy tiếp.

[Migration soát vé](../backend/src/database/migrations/1797465600000-TicketCheckIn.ts) giữ nguyên dữ liệu cũ, thêm khóa ngoại `tickets.used_by` đến người soát và chỉ mục phân trang đơn theo sự kiện. Sự kiện của vé được xác định qua `booking_items.event_id`. Một vé đã soát vẫn tính trong số vé đã bán. Migration từ chối rollback khi đã ghi người soát để bảo toàn lịch sử.

Các migration [điều khiển bán vé](../backend/src/database/migrations/1797465601000-EventSales.ts) và [thông báo](../backend/src/database/migrations/1797465602000-EventUpdates.ts) bổ sung trạng thái tạm dừng, chỉ mục tìm sự kiện và lịch sử thông báo. Không tự động rollback nếu vẫn có sự kiện đang tạm dừng hoặc đã có thông báo. Chạy `db:migrate` trước khi dùng API mới.

## Migration, seed và kiểm tra

Chạy từ thư mục `backend/`:

```powershell
npm.cmd run db:check    # kết nối SELECT 1 bằng eventhub_app
npm.cmd run db:show     # xem trạng thái migration
npm.cmd run db:migrate  # áp dụng migration bằng eventhub_migrator
npm.cmd run db:seed     # dữ liệu mẫu, chỉ dùng ở môi trường phát triển
npm.cmd run db:verify   # kiểm tra FK/constraints trong transaction được rollback
```

Migration đầu tạo bảy bảng. Thay đổi schema sau này cần migration TypeORM mới được rà soát; không dùng `synchronize` hoặc tự chạy migration khi khởi động ứng dụng. Seed tạo người tổ chức, khách hàng, admin giả, hai sự kiện, hai hạng vé, đơn `held/confirmed/expired`, một thanh toán giả lập và hai vé. Mật khẩu seed được sinh ngẫu nhiên rồi bỏ đi nên tài khoản mẫu không thể đăng nhập. Chạy seed lại không ghi đè dữ liệu hiện có. Script kiểm tra rollback toàn bộ dòng thử nghiệm.
