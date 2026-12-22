// SPDX-License-Identifier: Apache-2.0
import { solutionFormat, type Solution } from './solution.ts'
import { defaultWorkspace } from './workspace.ts'

const text = (id: string, name: string) => ({ id, name, type:'string' as const, required:true })
const number = (id: string, name: string) => ({ ...text(id,name), type:'long' as const })
function template(id: string, name: string, subject: string, create: string, fields: Solution['start']['fields'],
  steps: Solution['steps'], finish: string, view: 'list' | 'board' = 'list'): Solution {
  return { format:solutionFormat, id, version:'1.0.0', name, finish, start:{ name:create, fields:[text('title',subject), ...fields] },
    steps, workspace:{ ...defaultWorkspace(), subject, create, view } }
}
export const templates = [
  template('tuyen-sinh','Tuyển sinh','Học viên','Ghi danh mới',[text('course','Khóa học'),text('phone','Số điện thoại')],[
    { name:'Xếp lớp', fields:[text('className','Lớp'),number('sessions','Số buổi')] },
    { name:'Xác nhận học phí', fields:[text('receipt','Mã biên nhận')] },
  ],'Đã ghi danh'),
  template('nhap-kho','Nhập kho','Lô hàng','Tạo phiếu nhập',[text('sku','Mã hàng'),number('quantity','Số lượng dự kiến')],[
    { name:'Kiểm đếm', fields:[number('counted','Số lượng thực nhận')] },
    { name:'Cất hàng', fields:[text('bin','Vị trí lưu kho')] },
  ],'Đã nhập kho'),
  template('ban-hang','Cơ hội bán hàng','Khách hàng','Thêm cơ hội',[text('product','Sản phẩm')],[
    { name:'Tư vấn', fields:[text('needs','Nhu cầu')] },
    { name:'Báo giá', fields:[number('quote','Giá đề xuất')] },
    { name:'Ghi nhận kết quả', fields:[text('result','Phản hồi')] },
  ],'Đã xử lý','board'),
  template('tuyen-dung','Tuyển dụng','Ứng viên','Thêm ứng viên',[text('position','Vị trí ứng tuyển')],[
    { name:'Sàng lọc', fields:[text('profileNote','Nhận xét hồ sơ')] },
    { name:'Phỏng vấn', fields:[text('evaluation','Đánh giá')] },
  ],'Đã đánh giá','board'),
]
