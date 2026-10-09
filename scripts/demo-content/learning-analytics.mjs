/**
 * Nội dung bài giảng của khóa demo DEMO-LA "[DEMO] Phân tích dữ liệu học tập".
 * Dùng cho demo dashboard, AI Tutor (RAG), tìm kiếm ngữ nghĩa và bộ câu hỏi đánh giá
 * (services/ai-service/eval/demo_la_questions.json). Nội dung là HTML như trình soạn thảo bài học lưu.
 */

export const LESSONS = [
  {
    title: 'Giới thiệu Learning Analytics',
    html: `
<h2>Learning Analytics là gì?</h2>
<p>Learning Analytics (phân tích dữ liệu học tập) là việc đo lường, thu thập, phân tích và báo cáo dữ liệu về người học và bối cảnh học tập, nhằm hiểu và tối ưu hóa việc học cũng như môi trường học. Định nghĩa này được Hiệp hội nghiên cứu Learning Analytics (SoLAR) đưa ra tại hội nghị LAK đầu tiên năm 2011.</p>
<h3>Bốn cấp độ phân tích</h3>
<ul>
  <li><strong>Mô tả (descriptive):</strong> chuyện gì đã xảy ra? Ví dụ: tỷ lệ sinh viên nộp bài đúng hạn tuần này.</li>
  <li><strong>Chẩn đoán (diagnostic):</strong> vì sao xảy ra? Ví dụ: bài 3 có tỷ lệ hoàn thành thấp vì video quá dài.</li>
  <li><strong>Dự đoán (predictive):</strong> chuyện gì có thể xảy ra? Ví dụ: sinh viên nào có nguy cơ bỏ học.</li>
  <li><strong>Đề xuất (prescriptive):</strong> nên làm gì? Ví dụ: gợi ý sinh viên ôn lại chủ đề còn yếu.</li>
</ul>
<h3>Ai sử dụng kết quả phân tích?</h3>
<p>Sinh viên dùng để tự điều chỉnh việc học; giảng viên dùng để phát hiện sớm sinh viên gặp khó khăn và cải tiến bài giảng; nhà trường dùng để đánh giá chất lượng chương trình.</p>
<h3>Đạo đức và quyền riêng tư</h3>
<p>Dữ liệu học tập là dữ liệu cá nhân. Hệ thống cần minh bạch về dữ liệu được thu thập, chỉ thu thập dữ liệu cần thiết (nguyên tắc tối thiểu hóa dữ liệu), giới hạn người được xem, và không dùng kết quả phân tích để trừng phạt sinh viên. Khi hiển thị số liệu trung bình của lớp, chỉ nên hiển thị khi lớp đủ đông để không suy ra được số liệu của từng cá nhân.</p>`,
  },
  {
    title: 'Thu thập dữ liệu hành vi (xAPI)',
    html: `
<h2>Experience API (xAPI)</h2>
<p>xAPI là đặc tả mô tả trải nghiệm học tập dưới dạng các câu phát biểu (statement) gồm ba phần chính: <strong>actor</strong> (ai), <strong>verb</strong> (làm gì) và <strong>object</strong> (với cái gì). Ví dụ: "Sinh viên An – đã hoàn thành – Bài 3". Các statement được lưu trong một kho gọi là LRS (Learning Record Store).</p>
<p>So với chuẩn SCORM cũ chỉ theo dõi được việc học trong một gói bài giảng chạy trên trình duyệt, xAPI ghi nhận được hoạt động ở nhiều nơi: xem video, làm bài kiểm tra, thảo luận nhóm, học trên điện thoại.</p>
<h3>Thiết kế sự kiện học tập trong hệ thống</h3>
<ul>
  <li>Mỗi sự kiện có <strong>event_id</strong> duy nhất để chống ghi trùng khi gửi lại (idempotency).</li>
  <li>Thời điểm sự kiện lấy theo <strong>giờ máy chủ</strong>, không tin vào đồng hồ của trình duyệt.</li>
  <li>Sự kiện nghiệp vụ như hoàn thành bài, nộp bài, chấm điểm <strong>chỉ do máy chủ phát</strong>; trình duyệt chỉ được gửi một danh sách sự kiện cho phép (mở trang khóa học, mở tài liệu) để sinh viên không thể tự tạo tiến độ giả.</li>
  <li>Thao tác lặp lại trong thời gian ngắn (tải lại trang) được <strong>chống trùng</strong>, chỉ tính một lần.</li>
</ul>
<h3>Sự kiện nghiệp vụ và sự kiện đo lường</h3>
<p>Sự kiện nghiệp vụ (nộp bài, hoàn thành bài) phải được lưu bền vững; nếu hàng đợi tin nhắn bị lỗi, hệ thống ghi thẳng vào cơ sở dữ liệu. Sự kiện đo lường có tần suất cao như nhịp xem video hay tín hiệu "đang học" mỗi phút chỉ dùng để cộng dồn thống kê, được phép mất một ít mà không ảnh hưởng kết quả.</p>
<p>Các sự kiện đi qua hàng đợi RabbitMQ tới dịch vụ phân tích, nhờ vậy dịch vụ học tập chính không bị chậm khi lưu lượng tăng.</p>`,
  },
  {
    title: 'Chỉ số Engagement',
    html: `
<h2>Engagement (mức độ tham gia học tập)</h2>
<p>Theo Fredricks và cộng sự (2004), engagement có ba khía cạnh: <strong>hành vi</strong> (tham gia hoạt động, làm bài), <strong>nhận thức</strong> (đầu tư suy nghĩ, chiến lược học) và <strong>cảm xúc</strong> (hứng thú, cảm giác thuộc về lớp học). Dữ liệu trên hệ thống chủ yếu phản ánh khía cạnh hành vi, vì vậy Engagement Score chỉ là chỉ báo gián tiếp.</p>
<h3>Công thức Engagement Score trong hệ thống</h3>
<p>Điểm tính trên 14 ngày gần nhất, thang 0–100, gồm năm thành phần:</p>
<ul>
  <li><strong>Học đều đặn</strong> (trọng số 25%): số ngày có học, mục tiêu 6 ngày trong 14 ngày.</li>
  <li><strong>Thời gian học thực</strong> (20%): số phút thật sự học khi tab đang mở và có thao tác, mục tiêu 240 phút.</li>
  <li><strong>Tương tác nội dung</strong> (25%): số bài học và tài liệu khác nhau đã mở, mục tiêu 5.</li>
  <li><strong>Nộp bài đúng hạn</strong> (20%): tỷ lệ bài tập và bài kiểm tra tới hạn trong 14 ngày được nộp đúng hạn.</li>
  <li><strong>Hoạt động nhóm</strong> (10%): tin nhắn, công việc, bình chọn trong nhóm học, mục tiêu 5 hoạt động.</li>
</ul>
<p>Thành phần nào <strong>không áp dụng</strong>, chẳng hạn trong 14 ngày không có bài nào tới hạn hoặc cả lớp không dùng không gian nhóm, sẽ bị bỏ khỏi cả tử số và mẫu số. Nhờ vậy sinh viên không bị trừ điểm oan.</p>
<p>Phân mức: từ 70 trở lên là <strong>Cao</strong>, từ 40 đến dưới 70 là <strong>Trung bình</strong>, dưới 40 là <strong>Thấp</strong>.</p>
<h3>Lưu ý khi diễn giải</h3>
<p>Hoạt động nhiều không đồng nghĩa với học tốt: một sinh viên có thể mở tài liệu nhiều lần vì chưa hiểu bài. Engagement thấp là tín hiệu để giảng viên tìm hiểu thêm, không phải bằng chứng sinh viên lười học. Chỉ số cũng phải được tính lại định kỳ, vì nếu chỉ tính khi có hoạt động thì sinh viên ngừng học sẽ không bao giờ bị giảm điểm.</p>`,
  },
  {
    title: 'Trực quan hóa dữ liệu học tập',
    html: `
<h2>Chọn biểu đồ theo câu hỏi cần trả lời</h2>
<ul>
  <li><strong>So sánh độ lớn</strong> giữa các nhóm: biểu đồ cột, ví dụ tỷ lệ hoàn thành của từng bài học.</li>
  <li><strong>Xu hướng theo thời gian:</strong> biểu đồ đường hoặc cột theo ngày, ví dụ số phút học mỗi ngày.</li>
  <li><strong>Phân bố:</strong> thanh xếp chồng hoặc histogram, ví dụ số sinh viên ở mỗi mức Engagement.</li>
  <li><strong>Mật độ theo hai chiều:</strong> heatmap, ví dụ hoạt động theo thứ trong tuần và giờ trong ngày, giúp giảng viên chọn giờ học trực tuyến.</li>
  <li><strong>Một con số quan trọng:</strong> thẻ số liệu (stat tile) thay vì biểu đồ.</li>
</ul>
<h3>Những lỗi thường gặp</h3>
<ul>
  <li>Biểu đồ hai trục tung khiến người xem so sánh sai hai đại lượng khác đơn vị.</li>
  <li>Dùng bảng màu cầu vồng cho dữ liệu có thứ tự; nên dùng một màu đậm dần.</li>
  <li>Chỉ dùng màu để phân biệt nhóm: người mù màu không đọc được. Luôn kèm chú thích hoặc nhãn.</li>
  <li>Màu cảnh báo (đỏ, cam) dùng tràn lan làm giảm giá trị cảnh báo thật.</li>
</ul>
<h3>Dashboard cho giảng viên và cho sinh viên</h3>
<p>Dashboard giảng viên tập trung vào cả lớp: ai đang học, ai chậm tiến độ, bài nào nhiều sinh viên bỏ dở. Dashboard sinh viên tập trung vào bản thân: tiến độ so với kế hoạch, gợi ý cải thiện cụ thể. Sinh viên chỉ thấy số trung bình của lớp khi lớp có từ 5 người trở lên, và không thấy điểm nguy cơ của chính mình để tránh tạo áp lực.</p>`,
  },
  {
    title: 'Mô hình dự đoán nguy cơ',
    html: `
<h2>Dự đoán sớm sinh viên có nguy cơ</h2>
<p>Mục tiêu là phát hiện sớm sinh viên có nguy cơ <strong>bỏ học</strong> (dropout) hoặc <strong>không qua môn</strong> (performance risk) khi vẫn còn thời gian hỗ trợ. Dự đoán ở cuối khóa thì không còn giá trị can thiệp.</p>
<h3>Bộ dữ liệu OULAD</h3>
<p>Open University Learning Analytics Dataset (OULAD) do Đại học Mở Anh công bố năm 2017, gồm dữ liệu của 32.593 sinh viên trong 22 lượt học phần (7 học phần, các kỳ năm 2013–2014): thông tin đăng ký, kết quả bài đánh giá và nhật ký lượt click trên hệ thống học tập theo ngày. Kết quả cuối khóa gồm Pass, Distinction, Fail và Withdrawn.</p>
<h3>Thiết kế bài toán</h3>
<ul>
  <li><strong>Mốc dự đoán sớm:</strong> ngày thứ 28, 56 và 84 của học phần. Tại mỗi mốc chỉ dùng dữ liệu trước mốc đó để tránh rò rỉ dữ liệu tương lai (data leakage).</li>
  <li><strong>Đặc trưng:</strong> tỷ lệ ngày có học, số ngày chưa vào học, xu hướng hoạt động, tỷ lệ nộp bài và nộp muộn, điểm trung bình, cùng các đặc trưng phân vị so với bạn cùng lớp.</li>
  <li><strong>Không dùng</strong> giới tính, vùng miền, độ tuổi hay tình trạng khuyết tật, vì lý do công bằng và vì hệ thống không thu thập các thông tin này.</li>
  <li><strong>Chia dữ liệu theo thời gian:</strong> huấn luyện trên các kỳ trước, kiểm tra trên kỳ sau, mô phỏng việc dự đoán cho một kỳ học mới.</li>
</ul>
<h3>Mô hình và chỉ số đánh giá</h3>
<p>So sánh Logistic Regression (dễ giải thích), Random Forest và Gradient Boosting. Đánh giá bằng Accuracy, Precision, Recall, F1 và ROC-AUC. Vì sinh viên bỏ học là nhóm thiểu số, Accuracy dễ gây hiểu lầm; ngưỡng cảnh báo được chọn ưu tiên <strong>Recall</strong> vì bỏ sót một sinh viên cần hỗ trợ tốn kém hơn báo nhầm. Xác suất được hiệu chỉnh (calibration) để "nguy cơ 70%" mang đúng ý nghĩa.</p>`,
  },
  {
    title: 'Can thiệp sư phạm dựa trên dữ liệu',
    html: `
<h2>Từ cảnh báo đến hành động</h2>
<p>Dự đoán chỉ có giá trị khi dẫn đến hành động hỗ trợ. Một hệ thống cảnh báo sớm nổi tiếng là Course Signals của Đại học Purdue (Mỹ), dùng đèn giao thông xanh – vàng – đỏ để báo mức nguy cơ cho cả sinh viên và giảng viên. Kết quả công bố ban đầu về tỷ lệ giữ chân sinh viên sau đó bị giới nghiên cứu phê bình về phương pháp, cho thấy cần đánh giá tác động của can thiệp một cách cẩn thận.</p>
<h3>Các hình thức can thiệp</h3>
<ul>
  <li><strong>Nhắc nhở:</strong> thông báo về bài sắp tới hạn hoặc bài còn bỏ dở.</li>
  <li><strong>Liên hệ trực tiếp:</strong> giảng viên nhắn tin hoặc gặp sinh viên để tìm hiểu khó khăn.</li>
  <li><strong>Hỗ trợ học tập:</strong> gợi ý tài liệu ôn tập, bài luyện thêm, ghép nhóm học.</li>
</ul>
<h3>Nguyên tắc</h3>
<ul>
  <li><strong>Con người quyết định:</strong> mô hình chỉ gợi ý, giảng viên xem lý do rồi mới hành động.</li>
  <li><strong>Lời lẽ hỗ trợ, không dán nhãn:</strong> không nói với sinh viên rằng họ "có 80% nguy cơ bỏ học"; thay vào đó đưa ra gợi ý cụ thể như "bạn đã 6 ngày chưa vào học, bài 4 sắp tới hạn".</li>
  <li><strong>Tránh làm phiền:</strong> gộp cảnh báo theo lớp, chỉ báo khi mức nguy cơ tăng, không báo lặp lại cùng một sinh viên trong thời gian ngắn.</li>
  <li><strong>Khép kín vòng phản hồi:</strong> ghi lại giảng viên đã làm gì (nhắc nhở, liên hệ, bỏ qua kèm lý do) để đánh giá hiệu quả của can thiệp.</li>
</ul>`,
  },
];

/** Đề bài tập của khóa demo (thứ tự khớp với hạn nộp trong seed). Bài 3 còn hạn: dùng để demo chế độ gợi ý của AI Tutor. */
export const ASSIGNMENTS = [
  {
    title: 'Bài tập 1: Thiết kế sự kiện học tập',
    description:
      'Chọn một hoạt động học tập trên LMS (xem video, làm quiz hoặc nộp bài) và thiết kế 3 sự kiện học tập cho hoạt động đó theo mô hình actor – verb – object của xAPI. '
      + 'Với mỗi sự kiện, nêu các trường cần lưu (thời điểm, khóa học, ngữ cảnh) và giải thích vì sao hệ thống phải gắn mã sự kiện duy nhất để tránh ghi trùng.',
  },
  {
    title: 'Bài tập 2: Tính Engagement Score',
    description:
      'Cho số liệu 14 ngày của một sinh viên: học 6/14 ngày, mở 8/12 bài học, thời gian học thực 210 phút (mục tiêu 420 phút), nộp đúng hạn 2/3 bài tập, tham gia 1 buổi học nhóm (mục tiêu 2). '
      + 'Hãy tính Engagement Score theo công thức trong bài giảng, trình bày từng thành phần và nhận xét mức độ tham gia của sinh viên.',
  },
  {
    title: 'Bài tập 3: Đề xuất can thiệp',
    description:
      'Một sinh viên có Engagement Score giảm từ 72 xuống 38 trong ba tuần, hai lần nộp bài trễ và không tham gia nhóm học. '
      + 'Hãy phân tích các dấu hiệu nguy cơ, đề xuất hai biện pháp can thiệp phù hợp cho giảng viên và giải thích cách đo hiệu quả của từng biện pháp.',
  },
];
