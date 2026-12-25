// SPDX-License-Identifier: Apache-2.0
// The page a demo installation shows to somebody who is not signed in. What belongs to the sample organization comes from
// public/landing/mau.json, by the sample that runs (doanh-nghiep, truong); a clean installation does not serve that file. The words
// every sample shares are here. The example always carries the sample's own name, never the name set for the installation.
export type LandingSample = {
  org: string
  title: string
  lead: string
  paper: string
  examples: { id: string; label: string; title: string; rows: [name: string, value: string][] }[]
  steps: { title: string; who: string; text: string }[]
  screens: string // whose data the pictures show
  accounts: { title: string; text: string; account: string }[]
}

const REPO = 'https://github.com/giabuh/PlacetFlow'
export const TEXT = {
  follow: 'Xem từng bước',
  tryIt: 'Thử với tài khoản mẫu',
  needsPassword: 'Tài khoản mẫu cần mật khẩu. Người đã gửi bạn trang này có mật khẩu đó.',
  picture: 'Đây là ảnh chụp, bấm vào ảnh không mở gì.',
  example: 'Ví dụ minh họa',
  examples: 'Chọn một ví dụ',
  stepsTitle: 'Một đề nghị đi qua những ai',
  stepsLead: 'Ví dụ thứ nhất ở trên, từ lúc gửi đến lúc người ngoài kiểm tra được.',
  screensTitle: 'Bốn màn hình dùng mỗi ngày',
  checkTitle: 'Ai cũng kiểm tra được một văn bản',
  checkLead: 'Người nhận quét mã QR trên giấy hoặc nhập mã của tờ giấy. Không cần tài khoản.',
  accountsTitle: 'Thử với bốn tài khoản mẫu',
  accountsLead: 'Mỗi người thấy đúng việc của mình. Gửi ở tài khoản đầu, rồi duyệt ở tài khoản sau.',
  password: 'Bốn tài khoản dùng chung một mật khẩu. Người đã gửi bạn trang này có mật khẩu đó; chưa có thì hãy hỏi họ trước.',
  passwordSource: 'Người cài đặt xem dòng DEMO_USER_PASSWORD trong tệp .env. Bản trực tuyến của cuộc thi dùng mật khẩu gửi kèm thư dự thi.',
  qr: 'Trên giấy thật, chỗ này là mã QR để ai cũng kiểm tra được.',
  about: 'PlacetFlow là phần mềm mã nguồn mở',
  links: 'Tài liệu trên GitHub',
}
export const PAPER_STATES = [
  { tone: 'good', name: 'Còn hiệu lực', text: 'Tổ chức đã cấp, còn hạn. Trang hiện mã, ngày cấp và người nhận để so với tờ giấy.' },
  { tone: 'wait', name: 'Hết hạn', text: 'Đã cấp nhưng quá hạn dùng, cần xin bản mới.' },
  { tone: 'bad', name: 'Đã thu hồi', text: 'Tổ chức đã rút lại, kèm lý do và bản thay thế nếu có.' },
]
// The pictures: public/landing/<id>.png and, for what people do on a phone, <id>-390.png (web/dev/landing-shots.mts takes them).
export const SCREENS = [
  { id: 'trang-chinh', label: 'Trang chính', phone: true, text: 'Mở ra là thấy việc cần bạn làm, đề nghị gần đây và ứng dụng của bạn.' },
  { id: 'gui', label: 'Gửi', phone: true, text: 'Điền biểu mẫu, đính kèm giấy tờ, gửi. Đề nghị đang ở đâu, chờ ai đều xem được.' },
  { id: 'duyet', label: 'Duyệt', phone: true, text: 'Nội dung, số liệu và căn cứ nằm cạnh nút quyết định.' },
  { id: 'quy-trinh', label: 'Tạo quy trình', phone: false, text: 'Quy trình là danh sách các bước đọc được, sửa tại chỗ, thử trước khi đưa vào sử dụng.' },
]
export const LINKS = [
  { label: 'Hướng dẫn sử dụng', href: `${REPO}/blob/main/docs/USER_GUIDE.md` },
  { label: 'Dành cho giám khảo', href: `${REPO}/blob/main/docs/guides/JUDGING_GUIDE.md` },
  { label: 'Mã nguồn', href: REPO },
  { label: 'Báo lỗi', href: `${REPO}/issues/new?template=bug_report.yml` },
]
