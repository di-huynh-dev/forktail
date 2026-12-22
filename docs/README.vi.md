# Forktail

[English](../README.md) · [Nhận diện thương hiệu](BRAND.md)

Forktail giúp bạn theo dõi nhiều kho Git trong một ứng dụng desktop. Bạn có thể gom các dịch vụ cùng dự án thành một nhóm, xem lịch sử nhánh và chọn từng dòng để đưa vào commit.

## Chạy từ mã nguồn

Cài Git, Node.js từ 22.12, npm, Rust từ 1.90 và các công cụ biên dịch Tauri 2 cho hệ điều hành đang dùng. Mở terminal tại thư mục chứa `package.json`.

```sh
npm ci
npm run tauri dev
```

Để đóng gói ứng dụng, chạy `npm run tauri build`. Trên macOS, mở `src-tauri/target/release/bundle/macos/Forktail.app` sau khi build xong. Bản hiện tại tắt cập nhật tự động.

## Thử một thay đổi

1. Mở một kho Git có sẵn. Nếu muốn thử trên dữ liệu mẫu, chạy `npm run sandbox`.
2. Chọn nhánh ở thanh bên rồi chọn một commit trên đồ thị để xem các tệp đã thay đổi.
3. Trong **Changes**, chọn các dòng muốn đưa vào commit và bấm **Stage**. Kiểm tra phần **Staged** trước khi ghi commit.
4. Mở thêm một kho ở tab mới. Gom các kho thường dùng chung vào một nhóm để tiện chuyển ngữ cảnh.

## Kết nối và dữ liệu

- Với GitHub Actions, chạy `gh auth login`. Với GitLab CI, chạy `glab auth login` trên đúng máy chủ của dự án.
- Forktail có vùng lưu cấu hình và thông tin đăng nhập riêng. Bạn có thể cần kết nối lại tài khoản.
- Workflow dùng chung nằm trong `.forktail/workflows.json` của từng kho. Đọc kỹ lệnh shell trước khi phê duyệt.

Xem [hướng dẫn đóng góp](../CONTRIBUTING.md), [chính sách bảo mật](../SECURITY.md) và [giấy phép](../LICENSE).
