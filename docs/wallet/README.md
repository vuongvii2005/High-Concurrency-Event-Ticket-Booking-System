# Ví vé EventHub

Mở **Vé của tôi** trên trang sự kiện. Nếu cần đăng nhập, ứng dụng đưa bạn trở lại ví sau khi đăng nhập xong.

| Sắp dùng | Sau khi quét vé đầu của nhóm |
| --- | --- |
| ![Ví với hai đơn đang dùng](wallet390.png) | ![Vé đầu đã sử dụng, có nút Vé sau](used390.png) |

## Đưa cả nhóm qua cổng

1. Chọn đơn. Ứng dụng mở vé chưa dùng đầu tiên, kèm tên hạng vé và số thứ tự.
2. Đưa một mã QR cho nhân viên soát vé. Khi máy chủ ghi nhận lượt vào cửa, màn hình thay mã bằng **Đã sử dụng**. Ứng dụng giữ nguyên vị trí để máy quét liên tục không tự nhận mã của người tiếp theo.
3. Bấm **Vé sau** khi người tiếp theo sẵn sàng. Bấm **Vé trước** nếu cần đối chiếu thời điểm đã dùng. Khi mở lại, ứng dụng tìm vé còn dùng được.
4. Đơn đã dùng hết vé, đã hủy, hết hạn hoặc đã qua giờ kết thúc nằm trong **Lịch sử**. Nếu sự kiện bị hủy, mở đơn để đọc thông báo và kiểm tra trạng thái hoàn tiền giả lập.

Máy chủ quyết định vé có được chấp nhận tại cổng hay không. Khi trang đơn có vé còn hiệu lực đang mở, ứng dụng tải lại sau mỗi 5 giây kể từ khi nhận phản hồi. Nếu mạng chậm, trạng thái trên điện thoại có thể cập nhật muộn hơn màn hình soát vé.

## Khi mất kết nối trong lúc giữ chỗ

| Không nhận được phản hồi | Mở lại đúng đơn đang giữ |
| --- | --- |
| ![Có thể kiểm tra ví hoặc thử lại khi đã hết vé](lost390.png) | ![Đếm ngược và nút thanh toán giả lập](hold390.png) |

- Chọn **Kiểm tra Vé của tôi** để xem đơn đã ghi nhận. Nếu vẫn ở màn hình chọn vé, **Thử lại** gửi cùng yêu cầu, kể cả khi số chỗ trống vừa về 0. Nếu lần gửi đầu chưa đến máy chủ, thao tác này có thể tạo đơn giữ chỗ.
- Khóa chống trùng chỉ nằm trong bộ nhớ của màn hình hiện tại. Sau khi đóng ứng dụng hoặc rời hẳn màn hình, kiểm tra ví trước khi đặt lại.
- Các ảnh dùng dữ liệu thử. Thanh toán và hoàn tiền đều là giả lập.

## Triển khai và kiểm tra lại

Cập nhật backend trước ứng dụng. API mới `GET /api/bookings/wallet?view=active&page=1` yêu cầu quyền `CUSTOMER` và chỉ trả đơn của tài khoản hiện tại. Dùng `view=history` để xem lịch sử. Mỗi trang có tối đa 20 đơn và cờ `hasNext`. Danh sách không chứa mã vào cửa. API `GET /api/bookings` cũ vẫn hoạt động.

- Trong `mobile/`, chạy `node --test test/wallet.test.mjs`, `npx tsc --noEmit`, `npm run lint` và `npx expo export --platform all`.
- Trong `backend/`, dùng cơ sở dữ liệu thử riêng có tên kết thúc bằng `_test` đã chạy migration. Chạy `npm run test:e2e` để kiểm tra quyền, thời hạn, phân trang và đơn có nhiều vé.
- Trên bản web, ngắt phản hồi của lần giữ chỗ đầu sau khi API đã trả 201 cho vé cuối. Thử lại, đối chiếu ID đơn ban đầu và kiểm tra chỉ có một đơn trong cơ sở dữ liệu.
- Dùng hai máy chủ cùng cơ sở dữ liệu thử, gửi đồng thời cùng mã vào hai máy. Kỳ vọng một lượt được chấp nhận. Kiểm tra số vé đã dùng trong ví trên cả hai máy chủ.
- Cần thử tiếp trên điện thoại thật với camera tại cổng, chế độ nền, TalkBack và VoiceOver.
