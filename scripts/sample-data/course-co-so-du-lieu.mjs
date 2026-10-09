/** Khóa mẫu "Cơ sở dữ liệu". Nội dung bài là HTML như trình soạn thảo bài học lưu (AI Tutor / tìm kiếm dùng nội dung này). */

export default {
  code: 'IT3090',
  title: 'Cơ sở dữ liệu',
  instructorEmail: 'gv.hoa@lms.edu.vn',
  categorySlug: 'nen-tang-khmt',
  level: 'BEGINNER',
  startOffsetDays: -41,
  description:
    'Mô hình dữ liệu quan hệ, ngôn ngữ SQL, chuẩn hóa lược đồ, giao dịch và tối ưu truy vấn; giới thiệu NoSQL. Sinh viên thiết kế và cài đặt một cơ sở dữ liệu cho bài toán thực tế.',
  thumbnail: 'https://images.unsplash.com/photo-1544383835-bda2bc66a55d?w=600&auto=format&fit=crop&q=80',
  lessons: [
    {
      title: 'Mô hình dữ liệu quan hệ',
      summary: 'Bảng, bộ, thuộc tính, khóa chính, khóa ngoại và các ràng buộc toàn vẹn.',
      html: `
<h2>Mô hình quan hệ là gì?</h2>
<p>Mô hình quan hệ (relational model) do E. F. Codd đề xuất năm 1970 biểu diễn dữ liệu dưới dạng các <strong>quan hệ</strong>, tức là các bảng hai chiều. Mỗi hàng của bảng là một <strong>bộ</strong> (tuple) mô tả một thực thể, mỗi cột là một <strong>thuộc tính</strong> (attribute) có miền giá trị xác định. Thứ tự các hàng và các cột không mang ý nghĩa.</p>
<h3>Khóa</h3>
<ul>
  <li><strong>Siêu khóa</strong>: tập thuộc tính xác định duy nhất một bộ.</li>
  <li><strong>Khóa ứng viên</strong>: siêu khóa tối thiểu, bỏ bất kỳ thuộc tính nào cũng không còn là siêu khóa.</li>
  <li><strong>Khóa chính</strong> (primary key): khóa ứng viên được chọn để định danh, không được NULL.</li>
  <li><strong>Khóa ngoại</strong> (foreign key): thuộc tính tham chiếu tới khóa chính của bảng khác, dùng để nối các bảng.</li>
</ul>
<h3>Ràng buộc toàn vẹn</h3>
<p>Ràng buộc thực thể yêu cầu khóa chính duy nhất và khác NULL. Ràng buộc tham chiếu yêu cầu giá trị khóa ngoại phải tồn tại ở bảng được tham chiếu (hoặc NULL). Ngoài ra còn ràng buộc miền giá trị (CHECK), ràng buộc duy nhất (UNIQUE) và các quy tắc nghiệp vụ.</p>
<p>Ví dụ: bảng <code>SinhVien(MSSV, HoTen, MaLop)</code> có khóa chính MSSV; MaLop là khóa ngoại tham chiếu <code>Lop(MaLop)</code>. Khi xóa một lớp còn sinh viên, hệ quản trị sẽ từ chối, hoặc xóa lan (ON DELETE CASCADE) tùy cách khai báo.</p>`,
    },
    {
      title: 'Truy vấn SQL cơ bản',
      summary: 'SELECT, WHERE, JOIN, GROUP BY, HAVING và thứ tự thực hiện logic của một câu truy vấn.',
      html: `
<h2>Câu lệnh SELECT</h2>
<p>SQL (Structured Query Language) là ngôn ngữ khai báo: ta mô tả <em>kết quả cần lấy</em>, hệ quản trị tự chọn cách thực hiện. Câu truy vấn cơ bản gồm các mệnh đề SELECT, FROM, WHERE, GROUP BY, HAVING, ORDER BY.</p>
<pre><code>SELECT l.MaLop, COUNT(*) AS SiSo, AVG(d.Diem) AS DiemTB
FROM SinhVien s
JOIN Lop l ON l.MaLop = s.MaLop
LEFT JOIN Diem d ON d.MSSV = s.MSSV
WHERE l.Khoa = 'CNTT'
GROUP BY l.MaLop
HAVING COUNT(*) &gt;= 30
ORDER BY DiemTB DESC;</code></pre>
<h3>Thứ tự thực hiện logic</h3>
<p>Dù viết SELECT đầu tiên, câu truy vấn được hiểu theo thứ tự: FROM/JOIN → WHERE → GROUP BY → HAVING → SELECT → ORDER BY. Vì vậy WHERE không dùng được bí danh cột đặt ở SELECT, và điều kiện trên hàm gộp (COUNT, AVG...) phải đặt ở HAVING chứ không phải WHERE.</p>
<h3>Các kiểu JOIN</h3>
<ul>
  <li><strong>INNER JOIN</strong>: chỉ giữ các cặp hàng khớp điều kiện nối.</li>
  <li><strong>LEFT JOIN</strong>: giữ mọi hàng của bảng bên trái, phần không khớp nhận NULL.</li>
  <li><strong>FULL OUTER JOIN</strong>: giữ mọi hàng của cả hai bảng.</li>
</ul>
<p>Lưu ý NULL: so sánh <code>= NULL</code> luôn cho kết quả UNKNOWN, phải dùng <code>IS NULL</code>. Hàm COUNT(cot) bỏ qua NULL còn COUNT(*) đếm mọi hàng.</p>`,
    },
    {
      title: 'Chuẩn hóa dữ liệu',
      summary: 'Phụ thuộc hàm, dị thường dữ liệu và các dạng chuẩn 1NF, 2NF, 3NF, BCNF.',
      html: `
<h2>Vì sao cần chuẩn hóa?</h2>
<p>Một lược đồ thiết kế kém sẽ lưu trùng lặp thông tin và gây ra <strong>dị thường dữ liệu</strong>: dị thường cập nhật (sửa địa chỉ khoa phải sửa ở nhiều hàng), dị thường chèn (không thêm được khoa mới khi chưa có sinh viên) và dị thường xóa (xóa sinh viên cuối cùng làm mất luôn thông tin khoa). Chuẩn hóa là quá trình tách bảng dựa trên <strong>phụ thuộc hàm</strong> để loại bỏ các dị thường này.</p>
<h3>Phụ thuộc hàm</h3>
<p>X → Y nghĩa là hai bộ bất kỳ giống nhau ở X thì cũng giống nhau ở Y. Ví dụ MSSV → HoTen, MaKhoa → TenKhoa.</p>
<h3>Các dạng chuẩn</h3>
<ul>
  <li><strong>1NF</strong>: mọi thuộc tính đều nguyên tố (không có nhóm lặp, không lưu danh sách trong một ô).</li>
  <li><strong>2NF</strong>: đạt 1NF và mọi thuộc tính không khóa phụ thuộc <em>đầy đủ</em> vào khóa chính (không phụ thuộc vào một phần của khóa ghép).</li>
  <li><strong>3NF</strong>: đạt 2NF và không có phụ thuộc bắc cầu từ khóa qua một thuộc tính không khóa.</li>
  <li><strong>BCNF</strong>: với mọi phụ thuộc hàm X → Y không tầm thường, X phải là siêu khóa.</li>
</ul>
<h3>English reading: database normalization</h3>
<p>Normalization is the process of organizing columns and tables to minimize redundancy. A table is in third normal form when every non-key attribute depends on the key, the whole key, and nothing but the key. In practice, designers sometimes <em>denormalize</em> selected tables to speed up read-heavy reports, accepting extra work to keep the copies consistent.</p>`,
    },
    {
      title: 'Giao dịch và tính chất ACID',
      summary: 'Giao dịch, ACID, các mức cô lập, hiện tượng đọc bẩn và bế tắc.',
      html: `
<h2>Giao dịch</h2>
<p>Giao dịch (transaction) là một dãy thao tác được thực hiện như một đơn vị không chia cắt, ví dụ chuyển tiền gồm trừ tài khoản A và cộng tài khoản B. Giao dịch kết thúc bằng COMMIT (ghi nhận) hoặc ROLLBACK (hủy toàn bộ).</p>
<h3>Tính chất ACID</h3>
<ul>
  <li><strong>Atomicity</strong> (nguyên tử): hoặc mọi thao tác đều có hiệu lực, hoặc không thao tác nào có hiệu lực.</li>
  <li><strong>Consistency</strong> (nhất quán): giao dịch đưa cơ sở dữ liệu từ trạng thái hợp lệ sang trạng thái hợp lệ khác, không vi phạm ràng buộc.</li>
  <li><strong>Isolation</strong> (cô lập): các giao dịch chạy đồng thời không thấy trạng thái dở dang của nhau.</li>
  <li><strong>Durability</strong> (bền vững): dữ liệu đã COMMIT không mất khi hệ thống gặp sự cố, nhờ nhật ký ghi trước (WAL).</li>
</ul>
<h3>Mức cô lập</h3>
<p>Chuẩn SQL định nghĩa bốn mức: READ UNCOMMITTED, READ COMMITTED, REPEATABLE READ và SERIALIZABLE. Mức càng cao càng tránh được nhiều hiện tượng (đọc bẩn, đọc không lặp lại, bóng ma) nhưng càng giảm khả năng chạy song song. PostgreSQL mặc định dùng READ COMMITTED.</p>
<h3>Bế tắc</h3>
<p>Bế tắc (deadlock) xảy ra khi hai giao dịch chờ khóa của nhau. Hệ quản trị phát hiện chu trình chờ và hủy một giao dịch. Cách phòng tránh phổ biến: luôn khóa các tài nguyên theo cùng một thứ tự và giữ giao dịch ngắn.</p>`,
    },
    {
      title: 'Chỉ mục và tối ưu truy vấn',
      summary: 'Chỉ mục B-tree, đọc kế hoạch thực thi bằng EXPLAIN, khi nào không nên tạo chỉ mục.',
      html: `
<h2>Chỉ mục (index)</h2>
<p>Không có chỉ mục, hệ quản trị phải quét toàn bộ bảng (sequential scan) để tìm các hàng thỏa điều kiện. Chỉ mục <strong>B-tree</strong> lưu giá trị cột theo thứ tự trong một cây cân bằng nên tìm kiếm, so sánh khoảng và sắp xếp chỉ tốn khoảng O(log n) lần đọc trang.</p>
<pre><code>CREATE INDEX idx_diem_mssv ON Diem (MSSV);
EXPLAIN ANALYZE SELECT * FROM Diem WHERE MSSV = '23110001';</code></pre>
<h3>Đọc kế hoạch thực thi</h3>
<p>Lệnh EXPLAIN cho biết hệ quản trị chọn Seq Scan, Index Scan hay Bitmap Scan, kiểu nối (Nested Loop, Hash Join, Merge Join) và số hàng ước lượng. EXPLAIN ANALYZE chạy thật và in thời gian thực tế, giúp phát hiện ước lượng sai do thống kê cũ (chạy ANALYZE để cập nhật).</p>
<h3>Khi nào không nên tạo chỉ mục</h3>
<ul>
  <li>Bảng nhỏ, quét toàn bảng còn nhanh hơn đi qua chỉ mục.</li>
  <li>Cột có ít giá trị khác nhau (ví dụ giới tính) nên chỉ mục ít chọn lọc.</li>
  <li>Bảng ghi rất nhiều: mỗi INSERT/UPDATE phải cập nhật thêm mọi chỉ mục.</li>
  <li>Điều kiện bọc cột trong hàm, ví dụ <code>WHERE LOWER(Email) = ...</code>, không dùng được chỉ mục thường (cần chỉ mục biểu thức).</li>
</ul>
<p>Chỉ mục ghép (a, b) dùng được cho điều kiện trên a, hoặc a và b, nhưng thường không dùng được khi chỉ lọc theo b.</p>`,
    },
    {
      title: 'NoSQL và lựa chọn cơ sở dữ liệu',
      summary: 'Các nhóm NoSQL, định lý CAP và tiêu chí chọn giữa SQL và NoSQL.',
      html: `
<h2>Các nhóm NoSQL</h2>
<ul>
  <li><strong>Key-value</strong> (Redis): tra cứu theo khóa cực nhanh, dùng cho cache, phiên đăng nhập, hàng đợi.</li>
  <li><strong>Document</strong> (MongoDB): lưu tài liệu JSON linh hoạt lược đồ, phù hợp dữ liệu có cấu trúc lồng nhau.</li>
  <li><strong>Column-family</strong> (Cassandra): ghi khối lượng lớn, phân tán theo khóa phân vùng.</li>
  <li><strong>Graph</strong> (Neo4j): truy vấn quan hệ nhiều bước như mạng xã hội, gợi ý.</li>
  <li><strong>Vector</strong> (Qdrant, pgvector): tìm kiếm theo độ tương đồng ngữ nghĩa của embedding, dùng trong RAG.</li>
</ul>
<h3>Định lý CAP</h3>
<p>Khi mạng bị phân mảnh (Partition), hệ phân tán chỉ đảm bảo được một trong hai: tính nhất quán (Consistency, mọi nút trả về dữ liệu mới nhất) hoặc tính sẵn sàng (Availability, mọi yêu cầu đều được trả lời). Nhiều hệ NoSQL chọn sẵn sàng và nhất quán cuối cùng (eventual consistency).</p>
<h3>Chọn SQL hay NoSQL?</h3>
<p>Chọn SQL khi dữ liệu có quan hệ chặt chẽ, cần giao dịch ACID và truy vấn tùy biến (ví dụ điểm số, thanh toán). Chọn NoSQL khi cần mở rộng ngang dễ dàng, lược đồ thay đổi thường xuyên hoặc mẫu truy cập đơn giản theo khóa. Các hệ thống thực tế thường kết hợp: PostgreSQL làm nguồn dữ liệu chính, Redis làm cache, Qdrant cho tìm kiếm ngữ nghĩa.</p>`,
    },
  ],
  quizzes: [
    {
      title: 'Kiểm tra 15 phút: Mô hình quan hệ và SQL',
      lessons: [0, 1],
      openDay: 9,
      dueDay: 16,
      timeLimit: 15,
      questions: [
        { content: 'Khóa chính (primary key) có đặc điểm nào sau đây?', options: ['Có thể nhận giá trị NULL', 'Duy nhất và không được NULL', 'Luôn gồm đúng một thuộc tính', 'Phải là số nguyên tự tăng'], answer: 'B', explanation: 'Ràng buộc thực thể: khóa chính duy nhất và khác NULL; có thể là khóa ghép, không bắt buộc kiểu số.', topic: 0 },
        { content: 'Khóa ngoại dùng để làm gì?', options: ['Mã hóa dữ liệu nhạy cảm', 'Tăng tốc mọi câu truy vấn', 'Tham chiếu tới khóa chính của bảng khác, đảm bảo toàn vẹn tham chiếu', 'Thay thế khóa chính khi bảng quá lớn'], answer: 'C', explanation: 'Khóa ngoại nối hai bảng và đảm bảo giá trị tham chiếu tồn tại.', topic: 0 },
        { type: 'TRUE_FALSE', content: 'Thứ tự các hàng trong một quan hệ mang ý nghĩa dữ liệu.', answer: 'false', explanation: 'Quan hệ là một tập hợp các bộ; thứ tự hàng không mang ý nghĩa.', topic: 0 },
        { content: 'Điều kiện trên hàm gộp như COUNT(*) >= 30 phải đặt ở mệnh đề nào?', options: ['WHERE', 'HAVING', 'ORDER BY', 'FROM'], answer: 'B', explanation: 'WHERE lọc trước khi gộp nhóm; điều kiện trên kết quả gộp đặt ở HAVING.', topic: 1 },
        { content: 'LEFT JOIN trả về kết quả nào?', options: ['Chỉ các hàng khớp ở cả hai bảng', 'Mọi hàng của bảng bên trái, phần không khớp nhận NULL', 'Mọi hàng của bảng bên phải', 'Tích Descartes của hai bảng'], answer: 'B', explanation: 'LEFT JOIN giữ toàn bộ bảng trái.', topic: 1 },
        { type: 'TRUE_FALSE', content: 'Biểu thức "cot = NULL" trả về TRUE khi cột không có giá trị.', answer: 'false', explanation: 'So sánh với NULL cho UNKNOWN; phải dùng IS NULL.', topic: 1 },
      ],
    },
    {
      title: 'Kiểm tra: Chuẩn hóa và giao dịch',
      lessons: [2, 3],
      openDay: 35,
      dueDay: 44,
      timeLimit: 20,
      questions: [
        { content: 'Một bảng ở dạng chuẩn 2NF nhưng chưa đạt 3NF khi nào?', options: ['Có thuộc tính đa trị', 'Có phụ thuộc bắc cầu từ khóa qua thuộc tính không khóa', 'Có thuộc tính phụ thuộc vào một phần của khóa ghép', 'Bảng không có khóa chính'], answer: 'B', explanation: '3NF loại bỏ phụ thuộc bắc cầu; phụ thuộc vào một phần khóa là vi phạm 2NF.', topic: 2 },
        { content: 'Xóa sinh viên cuối cùng của khoa làm mất luôn tên khoa. Đây là loại dị thường nào?', options: ['Dị thường chèn', 'Dị thường cập nhật', 'Dị thường xóa', 'Bế tắc'], answer: 'C', explanation: 'Thông tin khoa bị mất do thao tác xóa: dị thường xóa.', topic: 2 },
        { content: 'Điều kiện của BCNF là gì?', options: ['Mọi thuộc tính đều nguyên tố', 'Với mọi phụ thuộc hàm X → Y không tầm thường, X là siêu khóa', 'Không có thuộc tính NULL', 'Mọi bảng đều có khóa ngoại'], answer: 'B', explanation: 'BCNF yêu cầu vế trái của mọi phụ thuộc hàm không tầm thường là siêu khóa.', topic: 2 },
        { content: 'Tính chất nào của ACID đảm bảo dữ liệu đã COMMIT không mất khi mất điện?', options: ['Atomicity', 'Consistency', 'Isolation', 'Durability'], answer: 'D', explanation: 'Durability, thường nhờ nhật ký ghi trước (WAL).', topic: 3 },
        { content: 'Mức cô lập mặc định của PostgreSQL là gì?', options: ['READ UNCOMMITTED', 'READ COMMITTED', 'REPEATABLE READ', 'SERIALIZABLE'], answer: 'B', explanation: 'PostgreSQL mặc định READ COMMITTED.', topic: 3 },
        { type: 'TRUE_FALSE', content: 'Khóa các tài nguyên theo cùng một thứ tự giúp giảm nguy cơ bế tắc.', answer: 'true', explanation: 'Thứ tự khóa thống nhất phá vỡ chu trình chờ.', topic: 3 },
      ],
    },
  ],
  assignments: [
    {
      title: 'Bài tập 1: Thiết kế lược đồ quan hệ cho thư viện',
      lessonIndex: 1,
      dueDay: 22,
      weight: 15,
      description:
        'Thiết kế lược đồ quan hệ cho hệ thống thư viện trường: sách, đầu sách, độc giả, phiếu mượn. Xác định khóa chính, khóa ngoại, các ràng buộc toàn vẹn và viết 5 câu truy vấn SQL: sách đang được mượn, độc giả mượn quá hạn, số lượt mượn theo thể loại, đầu sách chưa từng được mượn, top 5 độc giả mượn nhiều nhất.',
    },
    {
      title: 'Bài tập 2: Chuẩn hóa lược đồ quản lý điểm',
      lessonIndex: 2,
      dueDay: 47,
      weight: 15,
      description:
        'Cho bảng DiemThi(MSSV, HoTen, MaLop, TenLop, MaMon, TenMon, SoTinChi, Diem). Hãy liệt kê các phụ thuộc hàm, chỉ ra các dị thường dữ liệu, rồi chuẩn hóa lược đồ đến 3NF (kiểm tra thêm BCNF). Trình bày từng bước tách bảng và giải thích vì sao phép tách không làm mất thông tin.',
    },
  ],
  tasks: ['Vẽ sơ đồ ERD hệ thống thư viện', 'Viết script tạo bảng và dữ liệu mẫu', 'Viết 5 câu truy vấn SQL', 'Phân tích phụ thuộc hàm của bảng DiemThi', 'Chuẩn hóa lược đồ đến 3NF', 'Tổng hợp báo cáo nhóm'],
  chat: [
    'Mọi người ơi khóa ngoại MaLop có cho NULL không nhỉ?',
    'Mình nghĩ nên cho NULL với sinh viên chưa xếp lớp.',
    'Câu 3 bài tập 1 có cần dùng LEFT JOIN không vậy?',
    'Có nhé, đầu sách chưa mượn thì bên phiếu mượn không có hàng nào.',
    'Ai giải thích giúp mình 2NF với 3NF khác nhau chỗ nào với.',
    '2NF là không phụ thuộc một phần khóa, 3NF là không phụ thuộc bắc cầu.',
    'Mình vừa đẩy file ERD lên tab Tài liệu, mọi người xem giúp.',
    'Tối nay 9h mình họp nhóm chốt phần truy vấn nhé.',
    'Thầy cô có nói EXPLAIN sẽ thi không ạ?',
    'Mình chạy EXPLAIN thấy vẫn Seq Scan dù đã tạo index, do bảng ít dữ liệu quá.',
  ],
};
