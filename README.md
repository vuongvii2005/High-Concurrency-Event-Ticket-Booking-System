# EventHub

EventHub giúp nhà tổ chức mở bán và soát vé sự kiện. Khách hàng giữ chỗ theo hạng vé, thanh toán giả lập và nhận mã QR trên ứng dụng Expo.

## Cấu trúc

- `backend/`: NestJS, TypeORM và PostgreSQL; REST API tại `http://localhost:3000/api`, tài liệu API tại `http://localhost:3000/api/docs`.
- `frontend/`: trang quản trị React + Vite dành cho ORGANIZER và ADMIN.
- `mobile/`: ứng dụng khách hàng React Native + Expo.
- `docs/database.md`: ERD, migration, seed và các quy tắc dữ liệu.

## Chạy trên VS Code

Mở thư mục `EventHub` trong VS Code. Cần Node.js, npm và PostgreSQL đang chạy tại `localhost:5432`. Backend cần `backend/.env` có thông tin kết nối và `JWT_SECRET`; xem `backend/.env.example`. Không đưa mật khẩu vào `.env.example` hoặc Git.

Lần đầu, chạy migration và tạo dữ liệu mẫu trong terminal PowerShell:

```powershell
cd backend
npm.cmd install
npm.cmd run db:check
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run demo:accounts
```

`demo:accounts` tạo tài khoản ORGANIZER và ADMIN để thử trang quản trị, ghi thông tin đăng nhập vào tệp cục bộ `backend/.demo-credentials` được Git bỏ qua. Chỉ chạy trên máy phát triển. Khi nâng cấp từ bản cũ, chạy `npm.cmd run db:migrate` trong `backend/` trước khi khởi động API. Có thể bỏ qua seed nếu đã có dữ liệu.

Sau đó mở ba terminal:

```powershell
# Terminal 1: từ EventHub
cd backend
npm.cmd run start:dev
```

```powershell
# Terminal 2: từ EventHub
cd frontend
npm.cmd install
npm.cmd run dev
```

```powershell
# Terminal 3: từ EventHub
cd mobile
npm.cmd install
npx.cmd expo start
```

Trang quản trị mặc định ở `http://localhost:5173`. Với Android Emulator, mobile dùng API `http://10.0.2.2:3000/api`. Với điện thoại thật, tạo `mobile/.env` dựa trên `.env.example`, đặt `EXPO_PUBLIC_API_URL=http://<IP-LAN-của-máy>:3000/api`, rồi khởi động lại Expo. Điện thoại và máy tính cần cùng mạng và backend phải truy cập được từ điện thoại. Tài khoản CUSTOMER có thể đăng ký ngay trên mobile.

## Chạy thử soát vé

1. Trên web, đăng nhập bằng ORGANIZER, tạo sự kiện, thêm hạng vé đang mở bán và xuất bản.
2. Trên ứng dụng khách, đăng nhập bằng CUSTOMER, giữ vé và xác nhận thanh toán giả lập. EventHub không thu tiền thật. Mỗi vé có một mã QR riêng.
3. Chọn sự kiện trên web rồi nhấn **Quét mã QR** hoặc dán mã vé và nhấn **Xác nhận mã**. Camera cần HTTPS hoặc localhost. Thao tác này đánh dấu vé hợp lệ là đã dùng ngay lập tức.
4. Quét lại cùng mã để kiểm tra cảnh báo trùng. Xem số vé đã soát theo hạng và lọc đơn tại cùng màn hình. Trên ứng dụng khách, nhấn **Cập nhật đơn** để xem thời điểm soát vé.

Xem [API soát vé và báo cáo](docs/ARCHITECTURE.md) và [hướng dẫn cơ sở dữ liệu](docs/database.md).

## Quản lý sau công bố

- Khách có thể tìm tên hoặc địa điểm không dấu, lọc theo ngày, xem sự kiện còn vé và hủy một đơn đang giữ. Vé đã thanh toán giả lập không thể tự hủy.
- Mở sự kiện trên EventHub Studio để tạm dừng nhận đơn mới, mở bán lại, đăng thông báo hoặc cập nhật mô tả. Tạm dừng vẫn cho phép thanh toán các đơn đã giữ.
- **Xuất CSV** tải tất cả đơn khớp với bộ lọc, bao gồm số vé từng đơn và số lượt đã vào cửa. Không xuất mã QR hoặc thông tin liên hệ của khách.
- **Hủy sự kiện** là thao tác không thể hoàn tác. Chỉ dùng trước giờ bắt đầu khi chưa có vé nào đã soát. Chủ sự kiện hoặc ADMIN phải nhập đúng tên và lý do hủy. Các khoản thanh toán giả lập được đánh dấu hoàn tiền. Không có giao dịch tiền thật.

## Kiểm thử

[GitHub Actions](https://github.com/vuongvii2005/High-Concurrency-Event-Ticket-Booking-System/actions/workflows/verify.yml) chạy ba tác vụ độc lập khi mở PR hoặc đẩy lên `main`. Tác vụ backend thiết lập PostgreSQL riêng và chạy migration, kiểm tra toàn vẹn, unit test và e2e. Hai tác vụ còn lại kiểm tra build web và đóng gói Expo cho Android, iOS và web.

Trong `backend/`, chạy `npm test` và `npm run test:e2e`. Để chạy cả bộ kiểm thử vòng đời vé, cấu hình PostgreSQL riêng có `DB_NAME` kết thúc bằng `_test`, chạy migration vào đó rồi chạy e2e. Bộ này tạo dữ liệu thử và giữ lại các giao dịch đã commit.
