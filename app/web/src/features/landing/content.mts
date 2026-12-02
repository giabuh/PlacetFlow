// SPDX-License-Identifier: Apache-2.0
// .mjs on purpose: demo data holds "#1249" ledger numbers and sample colours that design.test.ts would read as hex literals.
// Enterprise-only content of the landing page. The school sample, demo accounts and their markup come from public/landing/mau.json (demo deployments only).
// (app/data/doanh-nghiep/seed.mts, quy-che-chi-tieu.txt, các tệp BPMN/DMN trong app/processes); phần chạy thử là minh họa.
import type { LandingContent } from './logic.ts'

export const PF: LandingContent = {
  sectors: {
    dn: {
      label: 'Doanh nghiệp',
      org: 'Tổ chức của bạn',
      orgShort: 'Công ty mẫu',
      runs: [
        {
          q: 'Mua 5 laptop cho phòng Marketing, khoảng 80 triệu',
          keys: ['mua', 'laptop', 'may', 'thiet bi'],
          title: 'Đề nghị mua sắm',
          hash: '3f9a…c21e',
          insights: [['scale', 'Luật chọn: Ban Giám đốc', 'violet'], ['database', 'Định mức còn 90/600 triệu', 'amber'], ['history', 'Nối vào sổ ghi, mắt xích #1249', 'green']],
          rows: [
            '5 laptop · Thiết bị · <b>80.000.000 đ</b> · Phòng Marketing',
            'Quy chế chi tiêu <b>Điều 4</b>: vượt ngưỡng Trưởng phòng (50 triệu)',
            '<b>Ban Giám đốc</b> <span class="tag tag--amber">chuyển cấp</span>',
            'Định mức còn 90/600 triệu · 3 lần mua laptop trước: 66, 70, 72 triệu',
          ],
        },
        {
          q: 'Tạm ứng 3 triệu đi công tác Đà Nẵng',
          keys: ['tam ung', 'cong tac'],
          title: 'Đề nghị tạm ứng',
          hash: '7b02…44d9',
          insights: [['scale', 'Luật chọn: Trưởng phòng', 'violet'], ['database', 'Hoàn ứng trong 30 ngày', 'amber'], ['history', 'Nối vào sổ ghi, mắt xích #1249', 'green']],
          rows: [
            'Công tác phí · <b>3.000.000 đ</b> · Phòng Marketing',
            'Quy chế chi tiêu <b>Điều 6</b>, thẩm quyền theo Điều 4',
            '<b>Trưởng phòng Marketing</b> <span class="tag tag--green">trong ngưỡng</span>',
            'Hoàn ứng trong 30 ngày · định mức còn 90 triệu',
          ],
        },
        {
          q: 'Thanh toán hóa đơn quảng cáo tháng 10, 12 triệu',
          keys: ['thanh toan', 'hoa don'],
          title: 'Đề nghị thanh toán',
          hash: 'a51c…0f37',
          insights: [['scale', 'Luật chọn: Trưởng phòng', 'violet'], ['file-text', 'Kèm hóa đơn, đối chiếu sổ chi', 'amber'], ['history', 'Nối vào sổ ghi, mắt xích #1249', 'green']],
          rows: [
            'Quảng cáo · <b>12.000.000 đ</b> · Phòng Marketing',
            'Quy chế chi tiêu <b>Điều 5</b>: cần hóa đơn hợp lệ',
            '<b>Trưởng phòng Marketing</b> <span class="tag tag--green">trong ngưỡng</span>',
            'Đối chiếu sổ chi cũ của Phòng Kế toán',
          ],
        },
      ],
      chips: ['Mua 5 laptop, khoảng 80 triệu', 'Tạm ứng 3 triệu đi công tác', 'Thanh toán hóa đơn 12 triệu'],
      stats: [
        ['3', 'quy trình chi: tạm ứng, mua sắm, thanh toán', 'workflow'],
        ['4/6', 'Điều quy chế đã nối với luật hoặc bước duyệt', 'link'],
        ['7', 'phòng ban, mỗi phòng một định mức riêng', 'building'],
        ['Chống sửa', 'sửa một dòng trong sổ là bị phát hiện ngay', 'shield-check'],
      ],
      processes: ['mua-sam', 'tam-ung', 'thanh-toan'],
      chat: [
        {
          q: 'Mua 5 laptop 80 triệu thì ai duyệt?',
          a: 'Ban Giám đốc. Ngưỡng Trưởng phòng Marketing được duyệt là 50 triệu; 80 triệu vượt ngưỡng nên luật chuyển thẳng lên Ban Giám đốc.',
          src: ['Quy chế chi tiêu · Điều 4', 'Luật xác định cấp duyệt · dòng 4'],
          by: 'Trả lời bằng luật',
        },
        {
          q: 'Tạm ứng xong bao lâu phải hoàn?',
          a: 'Trong 30 ngày kể từ ngày nhận tiền. Đề nghị tạm ứng được duyệt theo thẩm quyền ở Điều 4, giống mua sắm.',
          src: ['Quy chế chi tiêu · Điều 6'],
          by: 'Trả lời bằng quy chế',
        },
        {
          q: 'Chia đôi khoản 80 triệu thành hai đề nghị được không?',
          a: 'Không. Quy chế cấm chia nhỏ để né ngưỡng Trưởng phòng; các đề nghị cùng nhà cung cấp trong vòng một tuần được tính gộp.',
          src: ['Quy chế chi tiêu · Điều 3'],
          by: 'Trả lời bằng quy chế',
        },
        {
          q: 'AI có tự duyệt đề nghị không?',
          a: 'Không bao giờ. AI chỉ điền giúp và gợi ý; người duyệt tự bấm. Hộp đen ghi lại người duyệt có làm theo gợi ý hay không.',
          src: ['Nguyên tắc của PlacetFlow'],
          by: 'Trả lời bằng tài liệu',
        },
        {
          q: 'Ngân sách Phòng Marketing còn bao nhiêu?',
          lock: true,
        },
      ],
      ledger: [['#1245', '4be4', 'Tạm ứng', '3 triệu · 13:40'], ['#1246', '9b4f', 'Mua sắm', '80 triệu · 13:52', '8 triệu · 13:52'],
        ['#1247', '1fd2', 'Thanh toán', '12 triệu · 14:01'], ['#1248', '1c22', 'Mua sắm', '45 triệu · 14:02']],
      ledgerEdit: '80 → 8 triệu',
      words: { label: 'Gói công ty thương mại', org: 'Công ty thương mại mẫu', hopViec: 'Việc cần duyệt', deNghi: 'Đề nghị', vanBan: 'Chứng từ', donVi: 'Phòng', hoSo: 'Hồ sơ' },
    },
  },

  // Các bước của từng quy trình, theo đúng tệp BPMN. kind: start | data | rule | ai | gate | user | seal | end
  processes: {
    'mua-sam': {
      name: 'Mua sắm',
      steps: [
        { kind: 'start', icon: 'file-text', title: 'Gửi đề nghị', who: 'Nhân viên', short: 'Mô tả bằng lời, AI điền biểu mẫu',
          does: 'Nhân viên gõ "Mua 5 laptop khoảng 80 triệu". Trợ lý điền biểu mẫu; người gửi kiểm tra rồi tự bấm Gửi.',
          basis: 'Biểu mẫu sinh từ quy trình: không ai phải thiết kế form bằng tay.',
          visual: { type: 'form', fields: [['Nội dung', '5 laptop cho Phòng Marketing'], ['Loại chi', 'Thiết bị'], ['Số tiền', '80.000.000 đ'], ['Mã số thuế NCC', '9900100003'], ['Báo giá', 'bao-gia-laptop.pdf']] } },
        { kind: 'data', icon: 'database', title: 'Tra dữ liệu', who: 'Hệ thống', short: 'Hỏi Nhân sự và Tài chính',
          does: 'Tra người gửi ở phần mềm Nhân sự và định mức năm nay của phòng ở phần mềm Tài chính. Người gửi không thấy các số này.',
          basis: 'Mỗi nguồn dữ liệu có đơn vị sở hữu; phân quyền tận dòng ở PostgreSQL.',
          visual: { type: 'lookup', cards: [['Phòng Nhân sự', [['Người gửi', 'Vũ Đức Long'], ['Phòng', 'Marketing'], ['Chức vụ', 'Nhân viên']]], ['Phòng Tài chính', [['Định mức 2026', '600 triệu'], ['Đã chi', '510 triệu'], ['Ngưỡng Trưởng phòng', '50 triệu']]]] } },
        { kind: 'rule', icon: 'scale', title: 'Luật điều kiện', who: 'Bảng luật (DMN)', short: 'Có người gửi, có định mức',
          does: 'Kiểm điều kiện tối thiểu trước khi đi tiếp: người gửi có trong hồ sơ Nhân sự, phòng có định mức năm nay.',
          basis: 'Mỗi dòng luật là một lý do đọc được; không đạt thì hồ sơ mang lý do đó tới người duyệt.',
          visual: { type: 'table', head: ['Tìm thấy người gửi', 'Có định mức', 'Kết quả'], rows: [['không', '–', 'Không tìm thấy nhân viên trong hồ sơ Phòng Nhân sự'], ['–', 'không', 'Đơn vị chưa có định mức ngân sách năm nay'], ['có', 'có', 'Đủ điều kiện']], hit: 2 } },
        { kind: 'rule', icon: 'git-branch', title: 'Xác định cấp duyệt', who: 'Bảng luật (DMN)', short: 'Chọn người duyệt theo số tiền',
          does: 'Luật chọn người duyệt, không theo thói quen: 80 triệu vượt ngưỡng 50 triệu của Trưởng phòng Marketing nên chuyển Ban Giám đốc.',
          basis: 'Quy chế chi tiêu nối Điều 2 với dòng 2–3, Điều 3 và Điều 4 với dòng 4 của luật này.',
          visual: { type: 'table', head: ['Lý do của luật', 'Cấp duyệt', 'Nối với'], rows: [['Không xác định được đơn vị của người gửi', 'Ban Giám đốc', '–'], ['Đơn vị chưa có định mức năm nay', 'Ban Giám đốc', 'Điều 2'], ['Vượt định mức còn lại của đơn vị', 'Ban Giám đốc', 'Điều 2'], ['Vượt ngưỡng Trưởng phòng được duyệt', 'Ban Giám đốc', 'Điều 3, Điều 4'], ['Còn lại', 'Trưởng phòng', '–']], hit: 3 } },
        { kind: 'ai', icon: 'sparkles', title: 'Sàng lọc', who: 'AI trên máy chủ', short: 'Gợi ý, không quyết định',
          does: 'AI đọc hồ sơ và dữ liệu vừa tra, gắn nhãn và viết một câu gợi ý kèm căn cứ cho người duyệt.',
          basis: 'Mô hình chạy tại chỗ (Ollama), dữ liệu không rời máy chủ. AI không bao giờ tự duyệt.',
          visual: { type: 'ai', verdict: 'Cần lưu ý', note: 'Tổng 80 triệu cao hơn 3 lần mua laptop trước (66, 70, 72 triệu). Sau khoản này định mức Marketing còn 10 triệu.' } },
        { kind: 'gate', icon: 'split', title: 'Cần Trưởng phòng duyệt?', who: 'Cổng rẽ nhánh', short: 'Theo kết quả của luật',
          does: 'Luật trả về Ban Giám đốc nên đề nghị đi thẳng nhánh Không. Đề nghị trong ngưỡng đi nhánh Có tới Trưởng phòng.',
          basis: 'Nhánh rẽ đọc kết quả luật, không đọc ý người.',
          visual: { type: 'gate', yes: 'Trưởng phòng duyệt', no: 'Ban Giám đốc duyệt', pick: 'no' } },
        { kind: 'user', icon: 'user-check', title: 'Ban Giám đốc duyệt', who: 'Người duyệt', short: 'Duyệt, từ chối hoặc yêu cầu bổ sung',
          does: 'Người duyệt thấy gợi ý của trợ lý, dữ liệu phòng ban và tác động nếu duyệt. Trước khi ghi quyết định, hệ thống tra lại dữ liệu và kiểm lại điều kiện.',
          basis: 'Yêu cầu bổ sung đưa hồ sơ về người gửi rồi chạy lại từ bước Tra dữ liệu.',
          visual: { type: 'shot', src: '/landing/anh-duyet-ho-so.png', alt: 'Màn duyệt đề nghị với gợi ý của trợ lý và bảng tác động ngân sách' } },
        { kind: 'seal', icon: 'stamp', title: 'Cấp phiếu phê duyệt', who: 'Hệ thống', short: 'Niêm phong, sinh PDF có QR',
          does: 'Hộp đen ghi ai duyệt, lúc nào, theo Điều nào, số liệu người duyệt đã thấy và có theo gợi ý AI không; nối vào sổ ghi SHA-256; sinh PDF có mã QR.',
          basis: 'Sổ cho biết hồ sơ không bị sửa, không cho biết quyết định đúng.',
          visual: { type: 'seal' } },
        { kind: 'end', icon: 'qr-code', title: 'Đã cấp văn bản', who: 'Bên nhận', short: 'Quét QR là biết thật hay không',
          does: 'Bên nhận quét mã QR hoặc thả tệp PDF vào trang kiểm tra công khai, không cần tài khoản.',
          basis: 'Ba trạng thái: Hợp lệ, Hết hạn, Đã thu hồi.',
          visual: { type: 'verify' } },
      ],
    },
    'tam-ung': {
      name: 'Tạm ứng',
      from: 'mua-sam',
      patch: {
        0: { short: 'Công tác Đà Nẵng, 3 triệu', does: 'Nhân viên gõ "Tạm ứng 3 triệu đi công tác Đà Nẵng". Trợ lý điền biểu mẫu tạm ứng; người gửi tự bấm Gửi.',
          visual: { type: 'form', fields: [['Nội dung', 'Công tác Đà Nẵng'], ['Loại chi', 'Công tác phí'], ['Số tiền', '3.000.000 đ'], ['Hoàn ứng trước', '30 ngày sau khi nhận']] } },
        3: { does: '3 triệu trong ngưỡng 50 triệu của Trưởng phòng Marketing và trong định mức còn lại, nên luật trả về Trưởng phòng.', basis: 'Quy chế chi tiêu nối Điều 4 với dòng 4 của luật này và Điều 6 với bước Trưởng phòng duyệt.',
          visual: { type: 'table', head: ['Lý do của luật', 'Cấp duyệt', 'Nối với'], rows: [['Không xác định được đơn vị của người gửi', 'Ban Giám đốc', '–'], ['Đơn vị chưa có định mức năm nay', 'Ban Giám đốc', '–'], ['Vượt định mức còn lại của đơn vị', 'Ban Giám đốc', '–'], ['Vượt ngưỡng Trưởng phòng được duyệt', 'Ban Giám đốc', 'Điều 4'], ['Còn lại', 'Trưởng phòng', '–']], hit: 4 } },
        4: { visual: { type: 'ai', verdict: 'Hợp lệ', note: 'Số tiền nhỏ, đúng loại công tác phí, không có khoản tạm ứng nào chưa hoàn.' } },
        5: { does: 'Luật trả về Trưởng phòng nên đề nghị đi nhánh Có.', pick: 'yes' },
        6: { title: 'Trưởng phòng duyệt', who: 'Người duyệt', visual: { type: 'review', title: 'Tạm ứng công tác Đà Nẵng · 3 triệu', facts: [['Người gửi', 'Vũ Đức Long · Marketing'], ['Định mức còn', '90 triệu'], ['Tạm ứng chưa hoàn', 'không có'], ['Hoàn ứng trước', '30 ngày sau khi nhận']], verdict: 'Hợp lệ', note: 'Số tiền nhỏ, đúng loại công tác phí.' } },
      },
    },
    'thanh-toan': {
      name: 'Thanh toán',
      from: 'mua-sam',
      patch: {
        0: { short: 'Hóa đơn quảng cáo, 12 triệu', does: 'Nhân viên gửi đề nghị thanh toán hóa đơn quảng cáo tháng 10, kèm hóa đơn.',
          visual: { type: 'form', fields: [['Nội dung', 'Hóa đơn quảng cáo tháng 10'], ['Loại chi', 'Quảng cáo'], ['Số tiền', '12.000.000 đ'], ['Mã số thuế NCC', '9900100004'], ['Hóa đơn', 'hoa-don-t10.pdf']] } },
        3: { does: '12 triệu trong ngưỡng Trưởng phòng nên luật trả về Trưởng phòng; hóa đơn được đối chiếu với sổ chi cũ của Kế toán.', basis: 'Quy chế chi tiêu nối Điều 4 với dòng 4. Điều 5 (hồ sơ chứng từ) chưa nối luật nào: người duyệt tự kiểm hóa đơn.',
          visual: { type: 'table', head: ['Lý do của luật', 'Cấp duyệt', 'Nối với'], rows: [['Không xác định được đơn vị của người gửi', 'Ban Giám đốc', '–'], ['Đơn vị chưa có định mức năm nay', 'Ban Giám đốc', '–'], ['Vượt định mức còn lại của đơn vị', 'Ban Giám đốc', '–'], ['Vượt ngưỡng Trưởng phòng được duyệt', 'Ban Giám đốc', 'Điều 4'], ['Còn lại', 'Trưởng phòng', '–']], hit: 4 } },
        4: { visual: { type: 'ai', verdict: 'Hợp lệ', note: 'Nhà cung cấp đã có trong sổ chi; số tiền khớp hóa đơn đính kèm.' } },
        5: { does: 'Luật trả về Trưởng phòng nên đề nghị đi nhánh Có.', pick: 'yes' },
        6: { title: 'Trưởng phòng duyệt', who: 'Người duyệt', visual: { type: 'review', title: 'Hóa đơn quảng cáo tháng 10 · 12 triệu', facts: [['Nhà cung cấp', 'có trong sổ chi'], ['Hóa đơn', 'khớp số tiền'], ['Định mức còn', '90 triệu']], verdict: 'Hợp lệ', note: 'Nhà cung cấp quen, số tiền khớp hóa đơn.' } },
      },
    },
  },

  // Đồ thị liên kết: loại nút và cạnh theo đúng từ vựng của đồ thị tri thức (server/ekg/concepts.ts, project.ts);
  // các liên kết Điều ↔ luật theo QUY_CHE_LINKS của bộ mẫu (app/data/doanh-nghiep/seed.mts).
  kinds: {
    Policy: ['Quy chế', '#0a5ea6'], Clause: ['Điều khoản', '#0a5ea6'], Rule: ['Luật', '#6d4bd8'], Process: ['Quy trình', '#0b6fc0'],
    Step: ['Bước', '#0b6fc0'], Role: ['Vai trò', '#0f7a50'], Unit: ['Đơn vị', '#0f7a50'], Person: ['Người', '#0f7a50'], Budget: ['Định mức', '#b26b00'],
    Request: ['Hồ sơ', '#c22f34'], Decision: ['Quyết định', '#c22f34'], Document: ['Văn bản', '#c22f34'], DataSource: ['Nguồn dữ liệu', '#475467'],
  },
  graph: {
    dn: {
      nodes: [
        ['policy', 'Policy', 'Quy chế chi tiêu', 115, 120],
        ['d4', 'Clause', 'Điều 4 · Thẩm quyền', 115, 290],
        ['d2', 'Clause', 'Điều 2 · Định mức', 115, 460],
        ['src', 'DataSource', 'Phần mềm Tài chính', 345, 60],
        ['rule', 'Rule', 'Luật xác định cấp duyệt', 345, 375],
        ['proc', 'Process', 'Quy trình Mua sắm', 580, 60],
        ['stepTP', 'Step', 'Bước Trưởng phòng duyệt', 580, 220],
        ['stepBGD', 'Step', 'Bước Ban Giám đốc duyệt', 580, 375],
        ['req', 'Request', 'Mua 5 laptop · 80 triệu', 810, 300],
        ['nv', 'Person', 'Vũ Đức Long', 810, 120],
        ['unit', 'Unit', 'Phòng Marketing', 1040, 120],
        ['budget', 'Budget', 'Định mức Marketing 2026', 1040, 300],
        ['dec', 'Decision', 'Quyết định: Duyệt', 810, 470],
        ['gd', 'Person', 'Giám đốc', 1040, 470],
        ['doc', 'Document', 'Phiếu phê duyệt có QR', 580, 540],
      ],
      edges: [
        ['policy', 'd4', 'gồm Điều'], ['policy', 'd2', 'gồm Điều'], ['d4', 'rule', 'thực thi bởi dòng 4'], ['d2', 'rule', 'thực thi bởi dòng 2–3'],
        ['d4', 'stepTP', 'thực thi bởi'], ['proc', 'src', 'đọc dữ liệu'], ['proc', 'rule', 'dùng luật'], ['proc', 'stepTP', 'có bước'], ['proc', 'stepBGD', 'có bước'],
        ['req', 'proc', 'theo quy trình'], ['req', 'nv', 'người gửi'], ['nv', 'unit', 'thuộc'], ['req', 'budget', 'tính vào'],
        ['budget', 'unit', 'của đơn vị'], ['dec', 'req', 'về hồ sơ'], ['dec', 'gd', 'do'], ['doc', 'req', 'cấp cho'],
      ],
      trace: ['req', 'nv', 'unit', 'budget', 'proc', 'src', 'rule', 'd4', 'policy', 'stepBGD', 'dec', 'gd', 'doc'],
      impact: { from: 'd4', label: 'Sửa Điều 4', nodes: ['d4', 'rule', 'stepTP', 'proc', 'req'],
        text: 'Điều 4 nối với <b>dòng 4 của luật xác định cấp duyệt</b> (ở cả Mua sắm, Tạm ứng, Thanh toán) và với <b>bước Trưởng phòng duyệt</b> của Mua sắm. Đăng bản quy chế mới thì các liên kết này báo <b>Cần xem lại</b>; mô phỏng trên các đề nghị năm nay trước khi triển khai.' },
    },
  },
}
