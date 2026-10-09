/** Khóa mẫu "Nhập môn Công nghệ phần mềm" (giảng viên có sẵn triettran@lms.edu.vn). */

export default {
  code: 'SE2020',
  title: 'Nhập môn Công nghệ phần mềm',
  instructorEmail: 'triettran@lms.edu.vn',
  categorySlug: 'lap-trinh-web',
  level: 'INTERMEDIATE',
  startOffsetDays: -40,
  description:
    'Quy trình phát triển phần mềm, phân tích và đặc tả yêu cầu, mô hình hóa UML, kiểm thử, Agile/Scrum và quản lý mã nguồn với Git. Sinh viên làm đồ án nhóm theo Scrum.',
  thumbnail: 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=600&auto=format&fit=crop&q=80',
  lessons: [
    {
      title: 'Quy trình phát triển phần mềm',
      summary: 'Vòng đời phần mềm, mô hình thác nước, mô hình lặp và tăng dần.',
      html: `
<h2>Vòng đời phát triển phần mềm</h2>
<p>Mọi dự án phần mềm đều trải qua các hoạt động: thu thập yêu cầu, phân tích – thiết kế, cài đặt, kiểm thử, triển khai và bảo trì. <strong>Mô hình quy trình</strong> quy định thứ tự và cách lặp lại các hoạt động này.</p>
<h3>Mô hình thác nước</h3>
<p>Thác nước (waterfall) thực hiện tuần tự từng giai đoạn, giai đoạn sau chỉ bắt đầu khi giai đoạn trước hoàn tất và được phê duyệt. Ưu điểm: dễ quản lý, tài liệu đầy đủ. Nhược điểm: khách hàng chỉ thấy sản phẩm ở cuối, chi phí sửa yêu cầu sai rất lớn. Phù hợp với dự án yêu cầu ổn định, ví dụ hệ thống nhúng có chuẩn rõ ràng.</p>
<h3>Mô hình lặp và tăng dần</h3>
<p>Sản phẩm được xây dựng qua nhiều vòng lặp ngắn; mỗi vòng bổ sung một phần chức năng chạy được và nhận phản hồi. Mô hình xoắn ốc thêm bước <strong>phân tích rủi ro</strong> ở mỗi vòng. Các phương pháp Agile hiện đại là dạng lặp – tăng dần với vòng lặp 1–4 tuần.</p>
<p>Quy luật quan trọng: lỗi phát hiện càng muộn càng tốn kém; một lỗi yêu cầu phát hiện sau khi triển khai có thể tốn gấp hàng chục lần so với phát hiện lúc phân tích.</p>`,
    },
    {
      title: 'Thu thập và đặc tả yêu cầu',
      summary: 'Yêu cầu chức năng và phi chức năng, user story, tiêu chí chấp nhận.',
      html: `
<h2>Các loại yêu cầu</h2>
<ul>
  <li><strong>Yêu cầu chức năng</strong>: hệ thống phải làm gì, ví dụ "Giảng viên tạo được bài kiểm tra trắc nghiệm có hạn nộp".</li>
  <li><strong>Yêu cầu phi chức năng</strong>: hệ thống phải tốt như thế nào: hiệu năng (thông báo đến trong 1 giây), bảo mật, khả dụng, khả năng mở rộng, dễ dùng.</li>
  <li><strong>Ràng buộc</strong>: công nghệ bắt buộc, ngân sách, quy định pháp lý.</li>
</ul>
<h3>Kỹ thuật thu thập</h3>
<p>Phỏng vấn người dùng, khảo sát, quan sát công việc thực tế, phân tích tài liệu hiện có và làm bản mẫu (prototype). Nên thu thập từ nhiều nhóm người dùng vì mỗi vai trò có nhu cầu khác nhau.</p>
<h3>User story và tiêu chí chấp nhận</h3>
<p>User story mô tả yêu cầu từ góc nhìn người dùng: <em>"Là sinh viên, tôi muốn nhận nhắc nhở trước hạn nộp bài để không bị nộp muộn."</em> Mỗi story cần <strong>tiêu chí chấp nhận</strong> kiểm tra được, ví dụ viết theo dạng Given – When – Then. Một yêu cầu tốt phải rõ ràng, kiểm thử được, không mâu thuẫn và có độ ưu tiên.</p>`,
    },
    {
      title: 'Mô hình hóa với UML',
      summary: 'Biểu đồ use case, lớp và tuần tự; quan hệ giữa các lớp.',
      html: `
<h2>UML là gì?</h2>
<p>UML (Unified Modeling Language) là ngôn ngữ mô hình hóa trực quan chuẩn hóa, giúp nhóm trao đổi về thiết kế trước khi viết mã.</p>
<h3>Biểu đồ use case</h3>
<p>Mô tả các <strong>tác nhân</strong> (actor) và chức năng họ dùng. Quan hệ <code>include</code> chỉ một use case luôn gọi use case khác (Nộp bài include Đăng nhập), <code>extend</code> chỉ hành vi bổ sung có điều kiện (Nộp muộn extend Nộp bài).</p>
<h3>Biểu đồ lớp</h3>
<p>Mô tả cấu trúc tĩnh: lớp, thuộc tính, phương thức và quan hệ:</p>
<ul>
  <li><strong>Kết hợp</strong> (association): hai lớp có liên hệ, kèm bản số 1..*, 0..1.</li>
  <li><strong>Kết tập</strong> (aggregation): quan hệ toàn thể – bộ phận, bộ phận có thể tồn tại độc lập (Lớp học – Sinh viên).</li>
  <li><strong>Hợp thành</strong> (composition): bộ phận không tồn tại khi toàn thể bị xóa (Bài kiểm tra – Câu hỏi).</li>
  <li><strong>Kế thừa</strong> (generalization): lớp con là một dạng của lớp cha.</li>
</ul>
<h3>Biểu đồ tuần tự</h3>
<p>Mô tả các đối tượng trao đổi thông điệp theo thời gian cho một kịch bản, ví dụ sinh viên nộp bài: Giao diện → API → Dịch vụ bài tập → Cơ sở dữ liệu → Dịch vụ thông báo. Biểu đồ tuần tự giúp phát hiện sớm các bước thiếu xử lý lỗi.</p>`,
    },
    {
      title: 'Kiểm thử phần mềm',
      summary: 'Các mức kiểm thử, hộp đen/hộp trắng, phân vùng tương đương và giá trị biên.',
      html: `
<h2>Các mức kiểm thử</h2>
<ul>
  <li><strong>Kiểm thử đơn vị</strong> (unit test): từng hàm, lớp riêng lẻ, chạy nhanh, do lập trình viên viết.</li>
  <li><strong>Kiểm thử tích hợp</strong>: các thành phần phối hợp, ví dụ API với cơ sở dữ liệu.</li>
  <li><strong>Kiểm thử hệ thống</strong>: toàn bộ hệ thống theo yêu cầu.</li>
  <li><strong>Kiểm thử chấp nhận</strong>: người dùng xác nhận hệ thống đáp ứng nhu cầu.</li>
</ul>
<p>Kim tự tháp kiểm thử khuyên viết nhiều unit test, ít kiểm thử giao diện đầu–cuối vì chúng chậm và dễ vỡ.</p>
<h3>Hộp đen và hộp trắng</h3>
<p>Kiểm thử <strong>hộp đen</strong> dựa trên đặc tả, không xem mã. Kiểm thử <strong>hộp trắng</strong> dựa trên cấu trúc mã, đo độ bao phủ câu lệnh, nhánh.</p>
<h3>Thiết kế ca kiểm thử</h3>
<p><strong>Phân vùng tương đương</strong>: chia miền đầu vào thành các nhóm mà hệ thống xử lý như nhau, mỗi nhóm chọn một giá trị đại diện. <strong>Phân tích giá trị biên</strong>: lỗi hay xảy ra ở biên, nên thử ngay tại biên và hai bên biên. Ví dụ điểm hợp lệ 0–10: thử −0.1, 0, 10, 10.1. Kiểm thử chỉ chứng minh được có lỗi, không chứng minh được phần mềm hết lỗi.</p>`,
    },
    {
      title: 'Agile và Scrum',
      summary: 'Tuyên ngôn Agile, vai trò, sự kiện và tạo tác của Scrum.',
      html: `
<h2>Tuyên ngôn Agile</h2>
<p>Agile ưu tiên: cá nhân và tương tác hơn quy trình và công cụ; phần mềm chạy được hơn tài liệu đầy đủ; cộng tác với khách hàng hơn đàm phán hợp đồng; phản hồi với thay đổi hơn bám sát kế hoạch.</p>
<h3>Scrum</h3>
<p>Scrum chia công việc thành các <strong>Sprint</strong> có độ dài cố định 1–4 tuần, cuối mỗi Sprint có một phần sản phẩm hoàn chỉnh có thể chuyển giao.</p>
<ul>
  <li><strong>Vai trò</strong>: Product Owner quản lý và sắp xếp Product Backlog; Scrum Master hỗ trợ nhóm, gỡ trở ngại; Developers tự tổ chức để hoàn thành công việc.</li>
  <li><strong>Sự kiện</strong>: Sprint Planning (chọn mục tiêu và hạng mục), Daily Scrum 15 phút, Sprint Review (trình diễn cho bên liên quan), Sprint Retrospective (cải tiến cách làm việc).</li>
  <li><strong>Tạo tác</strong>: Product Backlog, Sprint Backlog và Increment, kèm Definition of Done chung.</li>
</ul>
<p>Bảng Kanban (Cần làm – Đang làm – Đang review – Hoàn thành) giúp cả nhóm thấy tiến độ; giới hạn số việc đang làm cùng lúc giúp giảm tắc nghẽn. Story point ước lượng độ phức tạp tương đối chứ không phải số giờ.</p>`,
    },
    {
      title: 'Quản lý cấu hình và Git',
      summary: 'Commit, nhánh, merge/rebase, pull request và quy ước commit.',
      html: `
<h2>Quản lý phiên bản với Git</h2>
<p>Git là hệ quản lý phiên bản phân tán: mỗi máy có toàn bộ lịch sử. Một <strong>commit</strong> là ảnh chụp trạng thái mã kèm thông điệp, tác giả và commit cha.</p>
<pre><code>git switch -c feature/nop-bai
git add .
git commit -m "feat(assignment): cho phép nộp lại trước hạn"
git push -u origin feature/nop-bai</code></pre>
<h3>Nhánh và hợp nhất</h3>
<p>Mỗi tính năng phát triển trên một <strong>nhánh</strong> riêng rồi hợp nhất vào nhánh chính qua <strong>pull request</strong> có review. Merge giữ nguyên lịch sử hai nhánh và tạo commit hợp nhất; rebase viết lại các commit lên đầu nhánh đích cho lịch sử thẳng, nhưng không nên rebase nhánh đã chia sẻ với người khác. Xung đột (conflict) xảy ra khi hai nhánh sửa cùng một đoạn; phải sửa tay rồi commit.</p>
<h3>Quy ước tốt</h3>
<ul>
  <li>Commit nhỏ, mỗi commit một thay đổi có ý nghĩa; thông điệp theo Conventional Commits (feat, fix, docs, refactor, test).</li>
  <li>Không commit mật khẩu, khóa API, tệp .env; dùng .gitignore.</li>
  <li>Tích hợp liên tục (CI) chạy kiểm thử tự động cho mỗi pull request.</li>
</ul>`,
    },
  ],
  quizzes: [
    {
      title: 'Quiz 1: Quy trình và yêu cầu phần mềm',
      lessons: [0, 1],
      openDay: 9,
      dueDay: 16,
      timeLimit: 15,
      questions: [
        { content: 'Nhược điểm chính của mô hình thác nước là gì?', options: ['Không có tài liệu', 'Khó quản lý tiến độ', 'Khách hàng chỉ thấy sản phẩm ở cuối, sửa yêu cầu sai rất tốn kém', 'Không có giai đoạn kiểm thử'], answer: 'C', explanation: 'Phản hồi muộn là nhược điểm lớn nhất.', topic: 0 },
        { content: 'Mô hình xoắn ốc nhấn mạnh hoạt động nào ở mỗi vòng?', options: ['Viết tài liệu', 'Phân tích rủi ro', 'Đào tạo người dùng', 'Bảo trì'], answer: 'B', explanation: 'Xoắn ốc thêm phân tích rủi ro mỗi vòng.', topic: 0 },
        { type: 'TRUE_FALSE', content: 'Lỗi yêu cầu phát hiện càng muộn thì chi phí sửa càng lớn.', answer: 'true', explanation: 'Chi phí sửa lỗi tăng mạnh theo giai đoạn.', topic: 0 },
        { content: '"Thông báo phải đến người dùng trong vòng 1 giây" là loại yêu cầu nào?', options: ['Yêu cầu chức năng', 'Yêu cầu phi chức năng', 'Ràng buộc pháp lý', 'User story'], answer: 'B', explanation: 'Yêu cầu về hiệu năng là phi chức năng.', topic: 1 },
        { content: 'Tiêu chí chấp nhận của user story nên có tính chất nào?', options: ['Càng chung chung càng tốt', 'Kiểm tra được', 'Chỉ lập trình viên hiểu', 'Không cần độ ưu tiên'], answer: 'B', explanation: 'Tiêu chí chấp nhận phải kiểm thử được.', topic: 1 },
        { type: 'TRUE_FALSE', content: 'Chỉ nên thu thập yêu cầu từ một nhóm người dùng để tránh mâu thuẫn.', answer: 'false', explanation: 'Mỗi vai trò có nhu cầu khác nhau, cần thu thập từ nhiều nhóm.', topic: 1 },
      ],
    },
    {
      title: 'Quiz 2: UML và kiểm thử',
      lessons: [2, 3],
      openDay: 33,
      dueDay: 43,
      timeLimit: 20,
      questions: [
        { content: 'Quan hệ giữa "Bài kiểm tra" và "Câu hỏi" (câu hỏi bị xóa theo bài kiểm tra) là gì?', options: ['Kết hợp', 'Kết tập', 'Hợp thành', 'Kế thừa'], answer: 'C', explanation: 'Bộ phận không tồn tại độc lập: hợp thành.', topic: 2 },
        { content: 'Use case "Nộp muộn" chỉ xảy ra trong một điều kiện của "Nộp bài". Dùng quan hệ nào?', options: ['include', 'extend', 'generalization', 'association'], answer: 'B', explanation: 'Hành vi bổ sung có điều kiện dùng extend.', topic: 2 },
        { content: 'Biểu đồ nào mô tả thứ tự thông điệp giữa các đối tượng theo thời gian?', options: ['Biểu đồ lớp', 'Biểu đồ use case', 'Biểu đồ tuần tự', 'Biểu đồ triển khai'], answer: 'C', explanation: 'Biểu đồ tuần tự.', topic: 2 },
        { content: 'Với điểm hợp lệ từ 0 đến 10, bộ giá trị nào thể hiện phân tích giá trị biên?', options: ['5, 6, 7', '-0.1, 0, 10, 10.1', '1, 2, 3', '100, 200'], answer: 'B', explanation: 'Thử tại biên và hai bên biên.', topic: 3 },
        { content: 'Kiểm thử hộp trắng dựa vào đâu?', options: ['Đặc tả yêu cầu', 'Cấu trúc mã nguồn', 'Ý kiến người dùng', 'Giao diện'], answer: 'B', explanation: 'Hộp trắng xem mã, đo độ bao phủ.', topic: 3 },
        { type: 'TRUE_FALSE', content: 'Kiểm thử đầy đủ có thể chứng minh phần mềm không còn lỗi.', answer: 'false', explanation: 'Kiểm thử chỉ chứng minh có lỗi, không chứng minh hết lỗi.', topic: 3 },
      ],
    },
  ],
  assignments: [
    {
      title: 'Bài tập 1: Đặc tả yêu cầu hệ thống đặt lịch phòng học',
      lessonIndex: 1,
      dueDay: 22,
      weight: 15,
      description:
        'Viết đặc tả yêu cầu cho hệ thống đặt lịch phòng học của khoa: liệt kê tác nhân, ít nhất 8 yêu cầu chức năng, 4 yêu cầu phi chức năng có số đo cụ thể, 5 user story kèm tiêu chí chấp nhận dạng Given – When – Then, và sắp xếp độ ưu tiên theo MoSCoW.',
    },
    {
      title: 'Bài tập 2: Mô hình UML và kế hoạch kiểm thử',
      lessonIndex: 3,
      dueDay: 46,
      weight: 15,
      description:
        'Từ đặc tả ở bài tập 1, vẽ biểu đồ use case, biểu đồ lớp (có ít nhất một quan hệ hợp thành và một quan hệ kế thừa) và biểu đồ tuần tự cho chức năng đặt phòng. Thiết kế 10 ca kiểm thử bằng phân vùng tương đương và giá trị biên cho chức năng này.',
    },
  ],
  tasks: ['Phỏng vấn người dùng về nhu cầu đặt phòng', 'Viết user story và tiêu chí chấp nhận', 'Vẽ biểu đồ use case', 'Vẽ biểu đồ lớp và tuần tự', 'Thiết kế ca kiểm thử', 'Sprint Review với giảng viên'],
  chat: [
    'Sprint này mình nhận phần biểu đồ use case nha.',
    'Include với extend khác nhau sao mọi người?',
    'Include là luôn gọi, extend là chỉ khi có điều kiện.',
    'Yêu cầu phi chức năng phải có số đo cụ thể, ví dụ tải trang dưới 2 giây.',
    'Mình đã tạo nhánh feature/use-case trên repo nhóm.',
    'Nhớ commit theo conventional commits nhé, thầy có kiểm tra.',
    'Daily scrum tối nay 21h trên Jitsi nha cả nhóm.',
    'Ai review giúp pull request biểu đồ lớp của mình với.',
  ],
};
