import { REPO_URL } from "../lib/site";
import type { Copy } from "./copy";

const Yes = () => <span className="font-semibold">Có</span>;

export const vi: Copy = {
  skip: "Đến nội dung chính",
  close: "Đóng",
  enlarge: (what) => `Phóng to: ${what}`,
  nav: {
    home: "Trang chủ",
    primary: "Menu chính",
    footer: "Chân trang",
    features: "Tính năng",
    compare: "So sánh",
    faq: "Hỏi đáp",
    download: "Tải về",
  },
  darkMode: "Chế độ tối",
  toLight: "Chuyển sang chế độ sáng",
  toDark: "Chuyển sang chế độ tối",
  headline: "Biết ngay repo nào đang cần bạn.",
  lead: "Forktail là ứng dụng Git trên máy tính, gom thay đổi chưa commit, nhánh chưa đồng bộ, pipeline thất bại, pull request và merge request của mọi repository vào một danh sách.",
  tour: {
    watch: "Xem giới thiệu",
    video: "Video giới thiệu Forktail",
    title: "Chín tính năng trong 39 giây",
    text: "Xem một đợt phát hành đi qua nhóm repository mẫu. Chỉ có nhạc nền và phụ đề tiếng Việt, tắt tiếng vẫn xem được.",
  },
  freeOpen: "Miễn phí và mã nguồn mở.",
  get: {
    any: "Tải Forktail",
    phone: "Xem bản cho máy tính",
    macos: "Cài trên macOS",
    windows: "Tải cho Windows",
    linux: "Tải cho Linux",
  },
  meta: {
    any: "macOS, Windows và Linux",
    macos: "Một lệnh trong Terminal, cho cả Apple Silicon và Intel",
    windows: "Windows 64-bit",
    linux: "Linux 64-bit: .deb, .rpm hoặc AppImage",
  },
  workspace: {
    sample: "Repository mẫu.",
    tryIt: "Hãy thử bộ lọc, hoặc pull một cái.",
    show: "Hiện repository",
    filters: {
      all: "Tất cả",
      attention: "Cần chú ý",
      changes: "Chưa commit",
      behind: "Cần pull",
      failed: "Pipeline thất bại",
      review: "Cần review",
    },
    columns: ["Repository", "Nhánh", "Thay đổi", "Đồng bộ", "Pipeline", "Review"],
    changes: (count) => `${count} thay đổi`,
    noChanges: "Không đổi",
    toPull: (count) => `${count} cần pull`,
    toPush: (count) => `${count} cần push`,
    toReview: (count) => `${count} cần review`,
    upToDate: "Đã cập nhật",
    pipeline: { failed: "Thất bại", running: "Đang chạy", passed: "Thành công" },
    none: "Không có",
    pull: "Pull",
    pullNamed: (name) => `Pull ${name}`,
    pulling: "Đang pull",
    pullingNamed: (name) => `Đang pull ${name}`,
    moved: (name, count) => `${name} đã tiến lên ${count} commit.`,
    undone: (name) => `${name} đã trở lại như cũ.`,
    undo: "Hoàn tác pull",
    shown: (count) => `${count} repository`,
    empty: "Không còn gì để pull. Mọi thứ đã cập nhật.",
  },
  day: {
    title: "Từ lần pull buổi sáng đến review cuối ngày",
    pull: {
      title: "Cập nhật mọi repo cùng lúc",
      text: "Fetch cả nhóm, rồi xem nhánh nào tiến lên được trước khi pull. Forktail bỏ qua những nhánh còn lại và nói rõ lý do. Không tự ý merge, rebase hay stash thứ gì.",
      alt: "Hộp thoại Pull liệt kê hai repository có thể tiến lên và bảy repository đã cập nhật",
    },
    graph: {
      title: "Thấy rõ các nhánh nối với nhau ra sao",
      text: (
        <>
          Theo dõi mọi nhánh, lần merge và tag trong một đồ thị. Nhấn <kbd>⌘P</kbd> hoặc <kbd>Ctrl+P</kbd> để tìm
          commit, hoặc kéo một nhánh vào nhánh hiện tại để merge.
        </>
      ),
      alt: "Đồ thị commit với các làn màu và nhãn nhánh bên cạnh commit",
    },
    commit: {
      title: "Chỉ commit đúng những dòng bạn muốn",
      text: "Chọn từng dòng ngay trong diff, phần còn lại để sau. Trước khi commit, một danh sách kiểm tra sẽ nhắc bạn về file môi trường, khoá riêng tư, migration và file lớn.",
      alt: "Diff hai cột của phần tính thuế, có ba dòng đang chọn cùng nút để stage hoặc bỏ các dòng đó",
    },
    review: {
      title: "Review pull request và merge request ngay cạnh code",
      text: "Đọc diff, trả lời trên từng dòng, duyệt và merge trên GitHub hoặc GitLab mà không cần mở trình duyệt. Forktail luôn hỏi lại trước khi merge, và báo nếu có commit mới trong lúc bạn đang đọc.",
      alt: "Merge request GitLab mở trong Forktail, có thảo luận dưới một dòng thay đổi và nút duyệt, merge",
    },
    ai: {
      title: "Nhờ AI review theo quy tắc của nhóm bạn",
      text: "Bước kiểm tra đầu tiên chạy ngay trên máy bạn, tìm console.log, khoá và mật khẩu còn sót trong code. Khi bạn bật AI cho một dự án, Claude Code, OpenRouter hoặc Antigravity có thể review các thay đổi theo quy tắc bạn đưa ra. Bạn xem trước được đúng nội dung sẽ gửi, không có gì gửi đi khi bạn chưa xác nhận, và chỉ những nhận xét bạn chọn mới được đăng.",
      alt: "AI review của một pull request GitHub, nhận xét chia mức bắt buộc, nên và gợi ý, hai nhận xét đang được chọn để gửi thành comment",
    },
  },
  trouble: {
    title: "Khi có sự cố",
    pipeline: {
      title: "Đến thẳng job bị lỗi",
      text: "Theo dõi các lượt chạy GitHub Actions và GitLab CI, mở log của job thất bại rồi chạy lại.",
      alt: "Pipeline thất bại, đang chọn job kiểm thử tích hợp với log chỉ ra chỗ kiểm tra không đạt",
    },
    conflict: {
      title: "Xử lý xung đột với hai bản cạnh nhau",
      text: "Lấy cả khối hoặc từng dòng từ mỗi bản, rồi sửa kết quả trước khi tiếp tục.",
      alt: "Trình xử lý xung đột với bản hiện tại và bản bên đến cạnh nhau, kết quả gộp ở bên dưới",
    },
  },
  undo: {
    title: "Lỡ tay làm sai?",
    text: "Hoàn tác được commit, merge, reset và checkout trên máy bạn. Forktail cảnh báo trước nếu commit đã được push, và không bao giờ tự force-push.",
    reset: "Reset 2 commit",
    undo: "Hoàn tác",
    before: "5 commit trên main.",
    after: "Đã reset: main lùi lại 2 commit.",
    back: "Đã hoàn tác. Cả hai commit đã trở lại.",
  },
  extras: {
    title: "Còn có trong ứng dụng",
    items: [
      {
        title: "Bảng lệnh",
        text: (
          <>
            Nhấn <kbd>⌘P</kbd> hoặc <kbd>Ctrl+P</kbd> để tìm nhánh, commit hay thao tác bất kỳ.
          </>
        ),
      },
      {
        id: "workflows",
        title: "Quy trình phát hành",
        text: "Lưu các bước của một lần phát hành và xem trước từng bước trước khi chạy.",
      },
      { title: "So sánh nhánh", text: "Xem nhánh này có gì mà nhánh kia chưa có, kể cả sau khi squash merge." },
      { title: "Worktree và terminal", text: "Checkout nhiều nhánh cùng lúc, mỗi nhánh có terminal riêng." },
      {
        title: "12 giao diện màu, 2 ngôn ngữ",
        text: "Theo chế độ sáng hoặc tối của hệ thống, bằng tiếng Việt hoặc tiếng Anh.",
      },
      {
        title: "AI, chỉ khi bạn cần",
        text: "Bấm nút để viết nháp commit message hoặc giải thích một commit. Không có gì tự chạy.",
      },
    ],
  },
  data: {
    title: "Code của bạn ở lại trên máy bạn",
    text: "Forktail không có tài khoản, máy chủ hay thu thập dữ liệu sử dụng. Ứng dụng dùng chính Git đã cài trên máy và chỉ kết nối ra ngoài khi việc bạn làm cần đến.",
    when: "Khi bạn…",
    talksTo: "Forktail kết nối tới",
    rows: [
      ["Stage hoặc commit", "Không nơi nào. Tất cả diễn ra trên máy."],
      ["Xem lịch sử", "GitHub hoặc Gravatar, để tải ảnh tác giả"],
      ["Fetch, pull hoặc push", "Git remote của chính bạn"],
      [
        "Theo dõi GitHub Actions hoặc review pull request",
        <>
          GitHub, qua đăng nhập <code>gh</code> của bạn
        </>,
      ],
      [
        "Dùng pipeline hoặc merge request của GitLab",
        <>
          GitLab của bạn, qua đăng nhập <code>glab</code>
        </>,
      ],
      ["Nhờ AI hỗ trợ", "Nhà cung cấp bạn chọn, nơi có thể nhận code và diff"],
    ],
  },
  fit: {
    title: "Forktail có hợp với bạn?",
    lists: [
      {
        title: "Chọn Forktail nếu",
        items: [
          "bạn làm việc với nhiều repository mỗi ngày",
          "nhóm bạn review code trên GitHub hoặc GitLab",
          "bạn muốn cùng một ứng dụng miễn phí trên macOS, Windows và Linux",
        ],
      },
      {
        title: "Chọn công cụ khác nếu",
        items: [
          "nhóm bạn review code trên Bitbucket hoặc Azure DevOps",
          "công ty bạn chỉ cho phép bộ cài đã ký số",
          "bạn cần hợp đồng hỗ trợ",
        ],
      },
    ],
    compare: "So sánh với GitKraken, Fork, Sourcetree và các ứng dụng khác",
  },
  download: {
    title: "Tải Forktail",
    text: "Miễn phí cho macOS, Windows và Linux. Máy cần cài sẵn Git.",
    system: "Hệ điều hành",
    version: "Phiên bản",
    notes: "Ghi chú phát hành",
    terminal: "Cài từ terminal",
    script: "Đọc script",
    copy: { idle: "Sao chép", copied: "Đã chép", failed: "Chưa chép được" },
    installMac: (
      <>
        Tự nhận biết Apple Silicon hoặc Intel và cài <code>Forktail.app</code> vào <code>/Applications</code> (hoặc{" "}
        <code>~/Applications</code>).
      </>
    ),
    installLinux: (
      <>
        Tải AppImage x86_64 mới nhất vào <code>~/.local/bin/forktail</code>.
      </>
    ),
    assets: {
      windowsExe: {
        title: "Bộ cài Windows (.exe)",
        text: "Cho Windows 10 và 11, 64-bit. Hãy chọn bản này nếu bạn chưa chắc.",
      },
      windowsMsi: { title: "Gói Windows (.msi)", text: "Cho máy Windows 10 và 11 do công ty quản lý, 64-bit." },
      linuxDeb: { title: "Debian / Ubuntu (.deb)", text: "Cho Debian, Ubuntu, Pop!_OS và Mint, 64-bit." },
      linuxRpm: { title: "Fedora / RHEL (.rpm)", text: "Cho Fedora, RHEL, Rocky và openSUSE, 64-bit." },
      linuxAppImage: { title: "AppImage", text: "Chạy trên hầu hết bản Linux 64-bit mà không cần cài." },
    },
    get: "Tải về",
    view: "Xem trên GitHub Releases",
    noteWindows: {
      title: "Lần đầu mở ứng dụng",
      text: (
        <>
          Windows có thể hiện <span lang="en">“Unknown publisher”</span> vì bộ cài chưa được ký số. Chọn{" "}
          <strong lang="en">More info</strong> (Thông tin thêm), rồi <strong lang="en">Run anyway</strong> (Vẫn chạy).
        </>
      ),
    },
    all: "Mọi phiên bản và mã kiểm tra",
    source: "Tự dựng từ mã nguồn",
    whatsNew: (tag) => `Có gì mới trong ${tag}`,
    notesLanguage: "Ghi chú phát hành hiện chỉ có tiếng Anh.",
    changelog: "Toàn bộ lịch sử thay đổi",
  },
  start: {
    title: "Bắt đầu trong ba bước",
    steps: [
      {
        title: "Thêm dự án của bạn",
        text: "Mở một repository hoặc kéo thư mục của nó vào cửa sổ. Bạn cũng có thể chọn thư mục chứa tất cả dự án của mình.",
      },
      {
        title: "Xếp vào nhóm",
        text: "Để các repository liên quan chung một nhóm, rồi fetch hoặc pull tất cả trong một lần.",
      },
      {
        title: "Kết nối GitHub hoặc GitLab",
        text: (
          <>
            Chỉ khi bạn có dùng. Cài GitHub CLI (<code>gh</code>) hoặc GitLab CLI (<code>glab</code>) rồi đăng nhập một lần để xem pipeline, review pull
            request và merge request.
          </>
        ),
      },
    ],
  },
  open: {
    title: "Mã nguồn mở, làm công khai",
    text: "Forktail phát hành theo giấy phép GPL-3.0. Mọi bộ cài đều do GitHub Actions dựng từ chính mã nguồn bạn đọc được.",
    links: [
      { title: "Đọc mã nguồn", text: "Xem bên trong, chỉnh sửa hoặc tự dựng ứng dụng.", path: "" },
      {
        title: "Báo lỗi",
        text: "Cho biết chuyện gì đã xảy ra và bạn dùng phiên bản nào.",
        path: "/issues/new?template=bug_report.yml",
      },
      {
        title: "Đề xuất tính năng",
        text: "Mô tả vấn đề bạn muốn giải quyết.",
        path: "/issues/new?template=feature_request.yml",
      },
      {
        title: "Báo vấn đề bảo mật",
        text: "Gửi riêng, đừng đăng thành issue công khai.",
        path: "/security/advisories/new",
      },
    ],
  },
  questions: {
    title: "Câu hỏi thường gặp",
    items: [
      [
        "Làm sao để cập nhật Forktail?",
        "Forktail chưa tự cập nhật được. Trên macOS, hoặc nếu bạn đã cài bằng lệnh trong terminal, chỉ cần chạy lại lệnh đó. Các trường hợp khác, hãy tải phiên bản mới từ trang này và cài đè lên bản cũ.",
      ],
      [
        "Vì sao trên macOS phải cài bằng lệnh?",
        "Forktail chưa được Apple xác thực, vì việc đó cần tài khoản nhà phát triển trả phí. macOS chặn ứng dụng chưa xác thực được tải bằng trình duyệt, nên trang này không có file tải cho macOS. Cài bằng lệnh thì không bị chặn.",
      ],
      [
        "Vì sao Windows cảnh báo khi mở lần đầu?",
        <>
          Bộ cài cho Windows chưa được ký bằng chứng chỉ trả phí. Mọi bản phát hành đều được dựng công khai bằng{" "}
          <a className="prose-link" href={`${REPO_URL}/actions/workflows/release.yml`} rel="noopener">
            GitHub Actions
          </a>{" "}
          từ mã nguồn đã gắn tag. Cách mở nằm ngay cạnh bản tải.
        </>,
      ],
      [
        "Có cần tài khoản không?",
        "Không. Forktail dùng Git và thông tin đăng nhập đã có trên máy bạn, và không thu thập dữ liệu sử dụng. Pipeline và phần review dùng chính đăng nhập GitHub hoặc GitLab của bạn. Muốn dùng AI, bạn cần tự đăng nhập Claude Code, Codex hoặc Antigravity, hoặc có API key của OpenRouter.",
      ],
      [
        "Forktail dùng được với những dịch vụ Git nào?",
        "Mọi remote mà Git của bạn kết nối được, kể cả máy chủ tự vận hành. Pipeline dùng được với GitHub Actions và GitLab CI. Bạn tạo, review và merge được pull request của GitHub và merge request của GitLab.",
      ],
      [
        "Forktail có dùng Electron không?",
        "Không. Forktail dùng Tauri 2 và Rust cùng web view có sẵn của hệ điều hành, nên hầu hết bản tải đều dưới 10 MB. AppImage cho Linux lớn hơn vì mang theo thư viện riêng.",
      ],
    ],
  },
  footer: {
    links: [
      ["GitHub", REPO_URL],
      ["Đóng góp", `${REPO_URL}/blob/main/CONTRIBUTING.md`],
      ["Bảo mật", `${REPO_URL}/blob/main/SECURITY.md`],
      ["Giấy phép GPL-3.0", `${REPO_URL}/blob/main/LICENSE`],
    ],
  },
  compare: {
    breadcrumb: "Đường dẫn",
    title: "Forktail so với các ứng dụng Git khác trên máy tính",
    lead: (
      <>
        So sánh <strong>Forktail</strong> (miễn phí, mã nguồn mở GPL-3.0, Tauri 2 + Rust) với GitKraken, Fork,
        Sourcetree, GitHub Desktop và Sublime Merge về giấy phép, công nghệ, hệ điều hành và công việc Git hằng ngày.
      </>
    ),
    table: "Bảng so sánh các ứng dụng Git trên máy tính",
    criteria: "Tiêu chí",
    rows: [
      [
        "Giá và giấy phép",
        <>
          <span className="font-semibold">Miễn phí, mã nguồn mở</span> (GPL-3.0)
        </>,
        "Có bản miễn phí, trả theo kỳ (mã đóng)",
        "Mua một lần (mã đóng)",
        "Miễn phí (mã đóng)",
        "Miễn phí, mã nguồn mở (MIT)",
        "Trả phí, dùng thử không giới hạn (mã đóng)",
      ],
      [
        "Công nghệ",
        "Tauri 2 + Rust (webview của hệ điều hành)",
        "Electron",
        "Native (Swift/Obj-C và C#)",
        "Native (macOS / .NET)",
        "Electron",
        "Native C++",
      ],
      [
        "Hệ điều hành",
        <span className="font-semibold">macOS, Windows, Linux</span>,
        "macOS, Windows, Linux",
        "macOS, Windows (không có Linux)",
        "macOS, Windows (không có Linux)",
        "macOS, Windows (Linux do cộng đồng làm)",
        "macOS, Windows, Linux",
      ],
      [
        "Tài khoản và thu thập dữ liệu",
        <span className="font-semibold">Không tài khoản, không thu thập</span>,
        "Cần tài khoản cho hầu hết tính năng",
        "Không cần tài khoản",
        "Có hỏi tài khoản Atlassian",
        "Không bắt buộc (thiên về GitHub)",
        "Không cần tài khoản",
      ],
      [
        "Đồ thị commit nhiều làn",
        <>
          <Yes /> (màu làn cố định)
        </>,
        "Có",
        "Có",
        "Có",
        "Danh sách lịch sử đơn giản",
        "Có",
      ],
      [
        "Stage và bỏ từng dòng",
        <>
          <Yes /> (inline, hai cột, theo hunk)
        </>,
        "Có",
        "Có",
        "Có",
        "Có",
        "Có",
      ],
      [
        "Xử lý xung đột trong ứng dụng",
        <>
          <Yes /> (hai bản A/B, sửa trực tiếp kết quả)
        </>,
        "Có (tính năng nâng cao trả phí)",
        "Có",
        "Dùng công cụ merge bên ngoài",
        "Dùng trình soạn thảo bên ngoài",
        "Có (3 chiều)",
      ],
      [
        "Quy trình Git nhiều bước dùng lại được",
        <>
          <Yes /> (chạy thử + <code>.forktail/workflows.json</code>)
        </>,
        "Không",
        "Lệnh tuỳ chỉnh",
        "Thao tác tuỳ chỉnh",
        "Không",
        "Lệnh tuỳ chỉnh",
      ],
      [
        "Pipeline GitHub Actions và GitLab CI",
        <>
          <Yes /> (đồ thị job, log, thông báo hệ thống cho GitLab)
        </>,
        "Một phần (qua tích hợp)",
        "Không",
        "Không",
        <a
          className="prose-link"
          href="https://docs.github.com/en/desktop/working-with-your-remote-repository-on-github-or-github-enterprise/viewing-and-re-running-checks-in-github-desktop"
        >
          Xem và chạy lại GitHub checks
        </a>,
        "Không",
      ],
      [
        "Hoàn tác / làm lại trong phiên",
        <>
          <Yes /> (cảnh báo khi commit đã push)
        </>,
        "Có",
        "Một phần",
        "Không",
        "Hoàn tác commit cuối",
        "Hạn chế",
      ],
      [
        "Ký số ứng dụng (Apple / Windows)",
        <>
          <span className="font-semibold">Chưa có</span> (bản dựng CI công khai)
        </>,
        "Có",
        "Có",
        "Có",
        "Có",
        "Có",
      ],
    ],
    note: "Thông tin dựa trên tài liệu công khai của từng ứng dụng. Thấy chỗ nào chưa đúng? Hãy mở issue hoặc PR tại",
    when: "Khi nào nên chọn Forktail, và khi nào công cụ khác hợp hơn",
    honest: "Mỗi cách làm việc với Git có ưu tiên khác nhau. Đây là nhận xét thẳng thắn của chúng tôi.",
    fits: "Forktail rất hợp nếu bạn muốn…",
    fitItems: [
      <>
        <strong>Ứng dụng Git miễn phí theo GPL-3.0</strong> trên macOS, Windows và Linux, không thuê bao, không tài
        khoản, không thu thập dữ liệu.
      </>,
      <>
        <strong>Gọn nhẹ, không dùng Electron:</strong> Forktail dùng Tauri 2 và webview của hệ điều hành.
      </>,
      <>
        <strong>Làm việc quanh đồ thị commit:</strong> stage và bỏ từng dòng, xử lý xung đột với hai bản cạnh nhau, hoàn
        tác và làm lại, worktree và bảng lệnh.
      </>,
      <>
        <strong>Quy trình phát hành lặp lại được:</strong> chạy thử việc đưa code qua các nhánh (
        <code>dev → staging → main + Tag</code>), chia sẻ qua <code>.forktail/workflows.json</code>.
      </>,
      <>
        <strong>Review code ngay trong ứng dụng:</strong> tạo pull request trên GitHub và merge request trên GitLab, bình
        luận trên từng dòng, duyệt và merge. Có thể nhờ AI review theo quy tắc của nhóm, và bạn chọn nhận xét nào được gửi.
      </>,
      <>
        <strong>Theo dõi GitHub Actions và GitLab CI:</strong> đồ thị job và stage, các bước trực tiếp và log ANSI, kích
        hoạt và chạy lại, checkout merge request của GitLab và thông báo trên máy khi pipeline GitLab xong hoặc thất
        bại.
      </>,
    ],
    others: "Ứng dụng khác có thể hợp hơn nếu bạn cần…",
    otherItems: [
      <>
        <strong>Bộ cài đã được ký số ngay bây giờ:</strong> Forktail chưa có chứng chỉ trả phí Apple Developer ID và
        Windows Authenticode.
      </>,
      <>
        <strong>Làm việc hoàn toàn trong terminal:</strong> nếu bạn không rời terminal, các công cụ như{" "}
        <code>lazygit</code> hay <code>tig</code> được làm riêng cho môi trường SSH và tmux.
      </>,
      <>
        <strong>Cam kết dịch vụ và hỗ trợ từ nhà cung cấp:</strong> các ứng dụng trả phí như Fork, Sublime Merge hay
        GitKraken có giấy phép thương mại và hợp đồng hỗ trợ.
      </>,
    ],
    cta: { download: "Tải Forktail", features: "Xem các tính năng", source: "Xem mã nguồn trên GitHub" },
    links: [
      ["GitHub", REPO_URL],
      ["Các bản phát hành", `${REPO_URL}/releases`],
      ["Lịch sử thay đổi", `${REPO_URL}/blob/main/CHANGELOG.md`],
    ],
  },
};
