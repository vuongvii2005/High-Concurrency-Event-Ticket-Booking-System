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

## Kiểm thử

Trong `backend/`, chạy `npm test` và `npm run test:e2e`. Để chạy cả bộ kiểm thử vòng đời vé, cấu hình PostgreSQL riêng có `DB_NAME` kết thúc bằng `_test`, chạy migration vào đó rồi chạy e2e. Bộ này tạo dữ liệu thử và giữ lại các giao dịch đã commit.
