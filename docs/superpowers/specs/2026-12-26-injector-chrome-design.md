# Injector.chrome, và Move a Login thành template thật

Trạng thái: đã duyệt 2026-12-26.

## Vì sao

Phương châm của Injector là không giới hạn. Script do người dùng tạo và người
dùng chịu trách nhiệm. Core chỉ cung cấp phương thức; tính năng nằm ở template.
Bản 2.5.x làm ngược lại: Move a Login nằm trong core, template chỉ là nút mở.

## Mục tiêu

- Script gọi được mọi API của Chrome mà extension gọi được.
- Move a Login là script bình thường: đọc, sửa, chép ra bản khác được.
- Core không còn dòng nào nói về login.

Không làm lần này: đổi giới hạn của `request`, `store`, `notify` đang có.
Không được xảy ra: script chưa được tick mà vẫn gọi được, hoặc trang web gọi được.

## Các cách đã cân nhắc

1. `Injector.cookies` mỏng: rõ ràng, nhưng mỗi khả năng mới lại phải sửa core.
2. **`Injector.chrome.*`, cửa chung (đã chọn)**: hợp phương châm. Đổi lại, một ô
   tick mở ra rất nhiều thứ, nên nhãn phải nói thật.
3. `Injector.session.save/load`: loại, vì đưa logic login về lại core.

## Injector.chrome

    await Injector.chrome.cookies.getAll({ domain: "x.com" })
    await Injector.chrome.tabs.create({ url })
    Injector.chrome.tabs.onUpdated.addListener(fn)

- Là Proxy trong isolated world. Mỗi lời gọi gửi đường dẫn và tham số tới
  background, background gọi `chrome.*` và trả kết quả hoặc lỗi của Chrome.
- Luôn trả Promise. Không có danh sách chặn API hay domain.
- Sự kiện đi qua một port, sống cùng trang đang mở. Port đứt thì tự nối lại.
- `injectorRun.tabId` cho script biết nó đang ở tab nào.
- Giới hạn kỹ thuật, không phải luật: tham số phải là JSON, nên không truyền được
  hàm (dùng `userScripts.execute` với `code`); sự kiện không trả lời được cho
  Chrome; API không có trong service worker thì không dùng được.

## Quyền

- Một ô tick cho từng script: "Use every Chrome API: cookies and logins of all
  websites, tabs, history and more".
- Tick là đủ để script chạm tới mọi thứ, kể cả dữ liệu của script khác và cài đặt
  của Injector. Đây là chủ ý.
- Script nhập từ file phải được tick lại; quyền không đi theo file.
- Manifest khai báo các quyền của Chrome desktop dưới `optional_permissions`. Khi
  lưu, Injector tìm `Injector.chrome.<tên>` trong code và xin đúng quyền đó.
  Settings có nút xin tất cả một lần, cho code gọi tên động.
- `debugger`, `proxy`, `tts`, `ttsEngine`, `declarativeNetRequest`, `fontSettings`,
  `unlimitedStorage`, `webAuthenticationProxy` không được phép
  là optional, nên nằm trong `permissions` và có hiệu lực từ lúc cài.
- Thiếu quyền thì lỗi nói rõ tên quyền và cách bật.

## Template Move a Login (version 2)

- Bấm Run mở một panel `Injector.ui` với hai việc: lưu và nạp. Chạy tự động thì
  không làm gì.
- Lưu: cookie, localStorage, sessionStorage; mật khẩu tự sinh; hạn 1 giờ, 1 ngày,
  7 ngày. Định dạng file giữ nguyên, nên file từ 2.5.x vẫn nạp được.
- Nạp: đang ở đúng website, bấm Run, chọn file. Giữ bản sao login cũ, xoá cookie
  và storage cũ, ghi cái mới, tải lại trang. Lỗi giữa chừng thì trả lại bản cũ.
- `ALSO = []` ở đầu script: thêm domain để chép cookie khi site dùng SSO.
- Site `http://` không có crypto, nên chỉ lưu được file không mật khẩu và nói rõ.
- Không chép IndexedDB; có thì cảnh báo, không riêng Firebase.

## Gỡ khỏi core

`login.html`, `login.css`, `login.js`, `login-file.js`, `opensLogin` trong
`shared.js` và `background.js`, dòng "Load a login" trong Settings.

## Cập nhật theo

- `prompt.js`: dạy AI về `Injector.chrome`, bỏ câu "chrome.* không tồn tại" và
  "không đọc được cookie HttpOnly".
- README, phiên bản 2.6.0, `template-versions.json`, `release.yml`.
- Injector-Web, sau khi phát hành: sync, ghi chú template, và trang
  "Is Injector safe" phải nói đúng về quyền mới.

## Kiểm tra

- Chrome thật, hai profile: lưu và nạp có/không mật khẩu, sai mật khẩu, file hết
  hạn, file 2.5.x, lỗi giữa chừng.
- Script chưa tick bị từ chối; trang web không thấy `Injector.chrome`.
- Sự kiện vẫn tới sau khi service worker ngủ.

## Để người làm quyết

Cách gửi port và nối lại, thứ tự trong panel, danh sách optional cuối cùng (thử
từng tên trên Chrome thật, bỏ tên Chrome báo không hợp lệ).
