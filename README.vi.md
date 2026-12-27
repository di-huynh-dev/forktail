<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/forktail-dark.svg" />
    <img src="public/forktail-light.svg" width="290" alt="Forktail" />
  </picture>
</p>

<p align="center"><strong>Git in flight.</strong></p>

<p align="center">
  Ứng dụng Git desktop lưu dữ liệu cục bộ để quản lý nhiều repository, review thay đổi và theo dõi CI.
</p>

<p align="center">
  <a href="README.md">English</a> · <strong>Tiếng Việt</strong> ·
  <a href="https://di-huynh-dev.github.io/forktail/">Website</a> ·
  <a href="https://di-huynh-dev.github.io/forktail/#download">Tải ứng dụng</a> ·
  <a href="https://di-huynh-dev.github.io/forktail/#tour">Video giới thiệu</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/assets/screenshots/workspace-dark.png" />
  <img width="100%" src="website/assets/screenshots/workspace-light.png" alt="Workspace của Forktail hiển thị các nhóm repo, pipeline lỗi và yêu cầu chờ review" />
</picture>

**Repo nào đang cần bạn xử lý?** Mở Workspace để xem thay đổi chưa commit, nhánh chưa đồng bộ, pipeline lỗi và những PR hoặc MR đang chờ review. Bạn có thể lọc danh sách rồi mở repo, trình soạn thảo hoặc terminal ngay từ đó.

## Luồng làm việc

| Việc cần làm | Cách dùng Forktail |
| --- | --- |
| Đồng bộ nhiều repo | Tạo nhóm trong Workspace. Dùng **Fetch all** để cập nhật thông tin nhánh từ xa, rồi mở bản xem trước **Pull…** để chọn repo có thể cập nhật fast-forward. |
| So sánh môi trường | Gắn nhánh cho development, staging và production rồi xem commit nào chưa có ở môi trường đích. Kết quả dựa trên các nhánh theo dõi từ lần fetch gần nhất. Muốn xác nhận bản đang chạy, cần đối chiếu với hệ thống triển khai. |
| Review PR/MR | Xem diff, bình luận theo dòng, approve và merge trong giao diện. Forktail yêu cầu xác nhận trước khi merge và thông báo nếu có commit mới trong lúc review. |
| Làm việc với commit | Duyệt đồ thị commit, stage từng dòng, xử lý merge conflict hoặc mở worktree cho một nhánh khác. |
| Theo dõi CI | Xem GitHub Actions hoặc GitLab CI, đi từ pipeline tới job log để tìm bước bị lỗi. |
| Lặp lại quy trình Git | Xem trước nhánh nguồn, nhánh đích, commit và tag đề xuất. Duyệt lệnh shell trước khi chạy workflow dùng chung. |

[Video demo](website/assets/forktail-tour.mp4) · [Product tour kèm ảnh (EN)](README.md#product-tour)

### AI Review

Tab **AI review** bắt đầu bằng các kiểm tra cục bộ như `console.log`, `any` và `@ts-ignore`. Nếu bật AI cho project, bạn có thể chọn Claude Code, OpenRouter hoặc Antigravity để review theo quy tắc của đội. Forktail hiển thị tệp và nội dung sẽ gửi trước khi bạn xác nhận. Khi đăng bình luận lên PR hoặc MR, chỉ các mục bạn chọn được gửi.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/assets/screenshots/ai-review-dark.webp" />
  <img width="100%" src="website/assets/screenshots/ai-review-light.webp" alt="AI Review trong Forktail với danh sách phát hiện và các mục đã chọn để gửi" />
</picture>

## Build từ mã nguồn

Cài Git, Node.js 22.12 trở lên, npm, Rust 1.90 trở lên và các [phụ thuộc hệ thống của Tauri 2](https://v2.tauri.app/start/prerequisites/).

```sh
git clone https://github.com/di-huynh-dev/forktail.git
cd forktail
npm ci
npm run tauri dev
```

Mở hai repo trên máy để thử Workspace. Nếu muốn làm quen với repo mẫu, thoát app rồi chạy `npm run sandbox`. Dùng `npm run tauri build` để đóng gói ứng dụng desktop, hoặc `npm run build` để build frontend.

## Dữ liệu cục bộ và tích hợp

Forktail dùng Git được cài trên máy. Nhóm repo và cấu hình từng project được lưu cục bộ, không cần tài khoản Forktail.

- **GitHub:** Đăng nhập bằng `gh auth login`, rồi liên kết tài khoản trong **Settings → Pipelines** để review PR và theo dõi GitHub Actions.
- **GitLab:** Dùng `glab auth login` cho GitLab host tương ứng, rồi kết nối trong **Settings → Pipelines**.
- **AI:** Tính năng review bằng AI mặc định tắt theo project. Kiểm tra nội dung xem trước và cài đặt nhà cung cấp khi review mã nguồn riêng tư.

## Rà soát bảo mật với Forktail Doctor

[Forktail Doctor](https://github.com/di-huynh-dev/forktail-doctor) là CLI, SDK và dashboard trong cùng bộ công cụ. Doctor có thể dùng độc lập để đọc báo cáo bảo mật, theo dõi phạm vi kiểm tra và xác minh kết quả sau lần kiểm tra lại.

[Hướng dẫn đóng góp (EN)](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Chính sách bảo mật](SECURITY.md) · [GPL-3.0-only](LICENSE)
