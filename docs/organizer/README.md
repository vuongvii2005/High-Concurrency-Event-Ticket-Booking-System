# EventHub dành cho ban tổ chức

Sau khi đăng nhập, chọn một dòng để mở sự kiện. Có thể tìm theo tên hoặc địa điểm, kể cả khi gõ tiếng Việt không dấu. Số lượng bên cạnh mỗi bộ lọc tính trên kết quả tìm kiếm. Sự kiện tạm dừng bán vẫn nằm trong nhóm **Đã công bố**.

![Danh sách sự kiện, ô tìm kiếm và bốn bộ lọc](list1440.png)

## Những thao tác đã rút ngắn

| Công việc | Trước | Hiện tại |
| --- | --- | --- |
| Tìm sự kiện ngoài năm mục gần nhất | Mở danh sách đầy đủ rồi cuộn | Nhập từ khóa ngay sau khi đăng nhập |
| Tạo và công bố sự kiện có một hạng vé | Lưu sự kiện, lưu hạng vé, xuất bản | Điền một biểu mẫu rồi bấm **Công bố** một lần |
| Sửa địa điểm hoặc giá vé của bản nháp | Chỉ thêm được hạng vé mới | Chọn bản nháp, sửa các ô cần thiết rồi lưu |
| Quét liên tiếp nhiều khách | Bật camera lại sau từng lượt | Bật một lần, đưa từng mã vào khung hình rồi tắt khi xong |

Bảng trên đếm thao tác của luồng giao diện. Chưa đo thời gian thực hiện với nhân viên soát vé.

## Tạo sự kiện

[Tạo sự kiện trên điện thoại](create390.png) · [Màn hình đăng nhập](login1440.png)

- Chọn giờ theo múi giờ thiết bị. Khi thay đổi giờ bắt đầu, biểu mẫu giữ thời lượng đã chọn. Mặc định thời lượng là hai giờ.
- Nhập giá bằng đồng, nhập **0** nếu miễn phí. Chọn **Đặt lịch bán riêng** nếu hạng vé cần giờ riêng. Mặc định mở bán khi công bố và đóng khi sự kiện bắt đầu.
- Có thể **Lưu nháp** khi chưa quyết định giá và số vé. Để trống cả hai ô của hạng vé mặc định. Chỉ hạng vé mới chưa lưu có nút bỏ.
- Khi công bố, máy chủ ghi sự kiện và tất cả hạng vé trong một giao dịch PostgreSQL. Nếu có lỗi kiểm tra dữ liệu, các thay đổi trong lần gửi đó đều được hoàn tác. Khi có người khác lưu trước, hãy mở lại bản nháp để xem dữ liệu mới.

## Soát vé

![Soát vé và đối chiếu đơn hàng trên máy tính](live1440.png)

[Soát vé trên điện thoại](live390.png)

Quét QR hoặc xác nhận mã sẽ ghi nhận lượt vào cửa ngay. Đợi thông báo **Vé hợp lệ** trước khi cho khách vào. Nếu không cấp quyền camera, dán mã và nhấn **Enter**. Ô nhập vẫn nhận bàn phím để xử lý lượt tiếp theo. Đơn hàng ở đây dùng thanh toán giả lập. Ảnh chụp dùng dữ liệu thử nghiệm.

## Căn cứ thiết kế

- [Luma](https://help.luma.com/p/creating-an-event) cho phép bắt đầu tạo từ trang chính và ưu tiên thông tin thiết yếu. EventHub đặt **Tạo sự kiện** ngay trên danh sách và thu gọn mô tả.
- [Eventbrite Organizer](https://www.eventbrite.com/organizer/features/organizer-check-in-app/) hỗ trợ quét vé tại cổng. [pretix](https://pretix.eu/about/en/features/checkin) hỗ trợ đối soát danh sách và xuất dữ liệu. EventHub đặt soát vé cạnh báo cáo và giữ đường nhập mã khi camera không hoạt động.
- [Các nguyên tắc của Nielsen](https://www.nngroup.com/articles/ten-usability-heuristics/) định hướng cách báo trạng thái, hạn chế thao tác thừa và phòng lỗi. Hủy sự kiện vẫn yêu cầu nhập lại tên.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) là cơ sở kiểm tra bàn phím, tiêu điểm, độ tương phản, kích thước mục tiêu, nhãn và thông báo lỗi.

## Cách kiểm tra lại

1. Chạy `node --test test/organizer.test.mjs` trong `frontend/` với Node 26 để kiểm tra tìm kiếm, đổi ngày và xử lý các khung hình QR. Chạy `npm run test:e2e` trong `backend/` với cơ sở dữ liệu thử nghiệm riêng có tên kết thúc bằng `_test` đã chạy migration.
2. Kiểm tra bản dựng bằng `npm run build` rồi `npm run preview -- --port 5173 --strictPort` trong `frontend/`. Mặc định API cho phép nguồn `http://localhost:5173`. Nếu chọn cổng khác, đặt `CORS_ORIGIN` tương ứng trên API.
3. Dùng Tab và Enter để mở một kết quả rồi quay lại. Kiểm tra vị trí bàn phím, bộ lọc và từ khóa. Thử lưu hai hạng vé trùng tên, sửa lỗi rồi công bố. Mở một bản nháp từ hai phiên và thử lưu lần lượt.
4. Ở chiều rộng 320 px, 390 px, 768 px và 1440 px, kiểm tra trạng thái rỗng, có đơn, lỗi nhập, soát lại vé đã dùng và tắt camera. Thử từ chối quyền camera rồi nhập mã.
5. Kiểm tra tiếp bằng trình đọc màn hình, camera điện thoại thật và người vận hành tại cổng trước khi kết luận về khả năng tiếp cận và tốc độ thực tế.
