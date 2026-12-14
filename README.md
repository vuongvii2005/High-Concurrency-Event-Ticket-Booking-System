# EventHub

EventHub là dự án đặt vé sự kiện trực tuyến. Phiên bản hiện tại tập trung vào luồng cơ bản: người tổ chức tạo sự kiện và hạng vé, khách hàng đặt vé theo hạng, thanh toán giả lập và xem vé đã phát hành.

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

`demo:accounts` tạo tài khoản ORGANIZER và ADMIN để thử trang quản trị, ghi thông tin đăng nhập vào tệp cục bộ `backend/.demo-credentials` được Git bỏ qua. Chỉ chạy trên máy phát triển. Nếu database đã được thiết lập, có thể bỏ qua các lệnh migration và seed.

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

Thanh toán hiện chỉ là giả lập, không thu tiền. Chưa tích hợp Redis, BullMQ, Docker, thông báo hoặc cổng thanh toán thật. Chưa commit hoặc push lên GitHub.
