/** Khóa mẫu "Lập trình Python cho Khoa học dữ liệu" (giảng viên demo chính giangvien@lms.edu.vn). */

export default {
  code: 'DS1010',
  title: 'Lập trình Python cho Khoa học dữ liệu',
  instructorEmail: 'giangvien@lms.edu.vn',
  categorySlug: 'tri-tue-nhan-tao',
  level: 'BEGINNER',
  startOffsetDays: -38,
  description:
    'Python từ cơ bản đến xử lý dữ liệu với NumPy, Pandas và trực quan hóa bằng Matplotlib. Kết thúc học phần, sinh viên làm một mini project phân tích bộ dữ liệu thực tế.',
  thumbnail: 'https://images.unsplash.com/photo-1526379095098-d400fd0bf935?w=600&auto=format&fit=crop&q=80',
  lessons: [
    {
      title: 'Python cơ bản: biến và kiểu dữ liệu',
      summary: 'Biến, kiểu số, chuỗi, bool, ép kiểu và nhập xuất cơ bản.',
      html: `
<h2>Biến trong Python</h2>
<p>Python là ngôn ngữ <strong>kiểu động</strong>: biến không cần khai báo kiểu, kiểu được xác định theo giá trị gán vào và có thể đổi khi gán lại. Tên biến phân biệt hoa thường, nên đặt theo kiểu <code>snake_case</code> như <code>diem_trung_binh</code>.</p>
<h3>Các kiểu dữ liệu cơ bản</h3>
<ul>
  <li><code>int</code>: số nguyên, không giới hạn độ lớn.</li>
  <li><code>float</code>: số thực dấu phẩy động, lưu ý <code>0.1 + 0.2</code> cho <code>0.30000000000000004</code> do sai số nhị phân.</li>
  <li><code>str</code>: chuỗi Unicode, bất biến (immutable); dùng f-string để định dạng: <code>f"Điểm: {diem:.2f}"</code>.</li>
  <li><code>bool</code>: True / False; các giá trị 0, chuỗi rỗng, danh sách rỗng, None được coi là False.</li>
  <li><code>None</code>: biểu diễn "không có giá trị".</li>
</ul>
<h3>Ép kiểu và nhập dữ liệu</h3>
<p>Hàm <code>input()</code> luôn trả về chuỗi, cần ép kiểu bằng <code>int()</code> hoặc <code>float()</code> trước khi tính toán. Phép chia <code>/</code> luôn cho float, <code>//</code> là chia lấy phần nguyên, <code>%</code> là chia lấy dư, <code>**</code> là lũy thừa.</p>
<pre><code>so_tin_chi = int(input("Số tín chỉ: "))
print(type(so_tin_chi), 7 // 2, 7 % 2, 2 ** 10)</code></pre>`,
    },
    {
      title: 'Cấu trúc điều khiển và hàm',
      summary: 'if/elif/else, vòng lặp for/while, hàm, tham số mặc định và phạm vi biến.',
      html: `
<h2>Rẽ nhánh và vòng lặp</h2>
<p>Python dùng <strong>thụt lề</strong> (thường 4 dấu cách) thay cho dấu ngoặc nhọn để xác định khối lệnh. Câu lệnh <code>if / elif / else</code> chọn nhánh theo điều kiện; <code>for</code> duyệt qua một dãy (list, chuỗi, <code>range</code>), <code>while</code> lặp khi điều kiện còn đúng. <code>break</code> thoát vòng lặp, <code>continue</code> bỏ qua lượt hiện tại.</p>
<pre><code>for diem in [8.5, 4.0, 6.5]:
    if diem &gt;= 8:
        print("Giỏi")
    elif diem &gt;= 5:
        print("Đạt")
    else:
        print("Chưa đạt")</code></pre>
<h3>Hàm</h3>
<p>Hàm được định nghĩa bằng <code>def</code>, trả kết quả bằng <code>return</code> (không có return thì trả về None). Tham số có thể có <strong>giá trị mặc định</strong> và được truyền theo tên. Không dùng đối tượng thay đổi được (list, dict) làm giá trị mặc định vì nó được tạo một lần và dùng chung giữa các lần gọi.</p>
<pre><code>def xep_loai(diem, nguong_dat=5.0):
    return "Đạt" if diem &gt;= nguong_dat else "Chưa đạt"</code></pre>
<h3>Phạm vi biến</h3>
<p>Biến gán trong hàm là biến cục bộ. Muốn gán lại biến toàn cục phải khai báo <code>global</code>, nhưng nên tránh: truyền tham số và trả kết quả giúp hàm dễ kiểm thử hơn.</p>`,
    },
    {
      title: 'List, dictionary và comprehension',
      summary: 'Các cấu trúc dữ liệu có sẵn, cắt lát, list/dict comprehension.',
      html: `
<h2>Các cấu trúc dữ liệu có sẵn</h2>
<ul>
  <li><strong>list</strong>: dãy có thứ tự, thay đổi được: <code>diem = [7, 8.5, 6]</code>. Truy cập theo chỉ số từ 0, chỉ số âm đếm từ cuối.</li>
  <li><strong>tuple</strong>: dãy bất biến, thường dùng cho dữ liệu cố định như tọa độ.</li>
  <li><strong>dict</strong>: ánh xạ khóa → giá trị, tra cứu trung bình O(1): <code>sv = {"mssv": "23110001", "diem": 8}</code>.</li>
  <li><strong>set</strong>: tập hợp không trùng lặp, hỗ trợ hợp, giao, hiệu.</li>
</ul>
<h3>Cắt lát (slicing)</h3>
<p><code>a[1:4]</code> lấy phần tử chỉ số 1 đến 3; <code>a[::-1]</code> đảo ngược dãy; cắt lát tạo bản sao nông.</p>
<h3>Comprehension</h3>
<p>Comprehension tạo list hoặc dict ngắn gọn từ một dãy khác, kèm điều kiện lọc:</p>
<pre><code>dat = [d for d in diem if d &gt;= 5]
binh_phuong = {x: x ** 2 for x in range(5)}</code></pre>
<p>Lưu ý: gán <code>b = a</code> với list không sao chép mà chỉ tạo thêm một tên trỏ cùng đối tượng; sửa b sẽ thấy a thay đổi. Dùng <code>a.copy()</code> hoặc <code>list(a)</code> để sao chép.</p>`,
    },
    {
      title: 'NumPy và tính toán mảng',
      summary: 'ndarray, vector hóa, broadcasting và các hàm thống kê.',
      html: `
<h2>Mảng NumPy</h2>
<p>NumPy cung cấp kiểu <code>ndarray</code>: mảng nhiều chiều, các phần tử cùng kiểu, lưu liên tục trong bộ nhớ. Nhờ vậy các phép toán được <strong>vector hóa</strong>, thực hiện bằng mã C bên dưới, nhanh hơn vòng lặp Python hàng chục lần.</p>
<pre><code>import numpy as np
diem = np.array([7.0, 8.5, 6.0, 9.0])
print(diem.mean(), diem.std(), diem.max())
print(diem[diem &gt;= 8])        # lọc bằng mặt nạ boolean</code></pre>
<h3>Hình dạng và broadcasting</h3>
<p>Thuộc tính <code>shape</code> cho kích thước từng chiều; <code>reshape</code> đổi hình dạng mà không đổi dữ liệu. <strong>Broadcasting</strong> cho phép tính toán giữa các mảng khác kích thước khi các chiều tương thích, ví dụ cộng một vector trọng số vào mọi hàng của ma trận điểm.</p>
<pre><code>diem_mon = np.array([[7, 8], [6, 9], [8, 8]])   # 3 sinh viên x 2 môn
trong_so = np.array([0.4, 0.6])
tong_ket = (diem_mon * trong_so).sum(axis=1)</code></pre>
<p>Tham số <code>axis=0</code> tính theo cột (gộp các hàng), <code>axis=1</code> tính theo hàng.</p>`,
    },
    {
      title: 'Pandas: xử lý dữ liệu dạng bảng',
      summary: 'DataFrame, đọc CSV, lọc, xử lý giá trị thiếu, groupby và merge.',
      html: `
<h2>DataFrame</h2>
<p>Pandas biểu diễn dữ liệu dạng bảng bằng <code>DataFrame</code> (mỗi cột là một <code>Series</code>). Đọc dữ liệu bằng <code>pd.read_csv</code>, xem nhanh bằng <code>head()</code>, <code>info()</code> và <code>describe()</code>.</p>
<pre><code>import pandas as pd
df = pd.read_csv("diem.csv")
df[df["diem"] &gt;= 5]                       # lọc hàng
df.groupby("lop")["diem"].agg(["mean", "count"])
df = df.merge(lop_df, on="ma_lop", how="left")</code></pre>
<h3>Giá trị thiếu</h3>
<p>Giá trị thiếu được biểu diễn là <code>NaN</code>. Dùng <code>isna().sum()</code> để đếm, <code>dropna()</code> để bỏ hàng thiếu, hoặc <code>fillna()</code> để điền (trung bình, trung vị, giá trị mặc định). Quyết định bỏ hay điền phụ thuộc vào ý nghĩa dữ liệu: điền 0 cho điểm bị thiếu có thể làm sai lệch kết quả.</p>
<h3>Lưu ý hiệu năng</h3>
<p>Tránh duyệt từng hàng bằng <code>iterrows()</code> cho dữ liệu lớn; ưu tiên phép toán trên cả cột (vector hóa) hoặc <code>groupby</code>. Khi gán giá trị cho một phần DataFrame, dùng <code>df.loc[dieu_kien, "cot"] = gia_tri</code> để tránh cảnh báo SettingWithCopyWarning.</p>`,
    },
    {
      title: 'Trực quan hóa dữ liệu với Matplotlib',
      summary: 'Biểu đồ đường, cột, histogram, scatter và nguyên tắc trình bày.',
      html: `
<h2>Matplotlib cơ bản</h2>
<p>Matplotlib vẽ biểu đồ qua đối tượng <code>Figure</code> (khung hình) và <code>Axes</code> (vùng vẽ). Cách viết hướng đối tượng <code>fig, ax = plt.subplots()</code> dễ kiểm soát hơn khi có nhiều biểu đồ.</p>
<pre><code>import matplotlib.pyplot as plt
fig, ax = plt.subplots(figsize=(6, 4))
ax.hist(df["diem"], bins=10)
ax.set(title="Phân bố điểm", xlabel="Điểm", ylabel="Số sinh viên")
fig.savefig("phan_bo_diem.png", dpi=150)</code></pre>
<h3>Chọn loại biểu đồ</h3>
<ul>
  <li><strong>Đường</strong>: xu hướng theo thời gian.</li>
  <li><strong>Cột</strong>: so sánh giữa các nhóm.</li>
  <li><strong>Histogram</strong>: phân bố của một biến số.</li>
  <li><strong>Scatter</strong>: quan hệ giữa hai biến, ví dụ thời gian học và điểm.</li>
</ul>
<h3>Nguyên tắc trình bày</h3>
<p>Luôn có tiêu đề, nhãn trục và đơn vị; trục cột bắt đầu từ 0; không dùng biểu đồ 3D hay biểu đồ tròn quá nhiều lát; dùng màu nhất quán và thân thiện với người mù màu. Tương quan trên biểu đồ scatter không chứng minh quan hệ nhân quả.</p>`,
    },
  ],
  quizzes: [
    {
      title: 'Quiz 1: Python cơ bản',
      lessons: [0, 1],
      openDay: 9,
      dueDay: 16,
      timeLimit: 15,
      questions: [
        { content: 'Kết quả của biểu thức 7 // 2 trong Python là gì?', options: ['3.5', '3', '4', '1'], answer: 'B', explanation: '// là phép chia lấy phần nguyên.', topic: 0 },
        { content: 'Hàm input() trả về giá trị kiểu gì?', options: ['int', 'float', 'str', 'Tùy dữ liệu nhập'], answer: 'C', explanation: 'input() luôn trả về chuỗi, cần ép kiểu khi tính toán.', topic: 0 },
        { type: 'TRUE_FALSE', content: 'Chuỗi (str) trong Python là kiểu bất biến.', answer: 'true', explanation: 'Mọi thao tác "sửa" chuỗi đều tạo chuỗi mới.', topic: 0 },
        { content: 'Một hàm không có lệnh return sẽ trả về gì?', options: ['0', 'Chuỗi rỗng', 'None', 'Báo lỗi'], answer: 'C', explanation: 'Hàm không return trả về None.', topic: 1 },
        { content: 'Vì sao không nên dùng list làm giá trị mặc định của tham số?', options: ['List không được phép làm tham số', 'Giá trị mặc định được tạo một lần và dùng chung giữa các lần gọi', 'List làm hàm chạy chậm', 'Python sẽ tự đổi list thành tuple'], answer: 'B', explanation: 'Đối tượng mặc định được tạo khi định nghĩa hàm, các lần gọi dùng chung.', topic: 1 },
        { type: 'TRUE_FALSE', content: 'Lệnh continue thoát hẳn khỏi vòng lặp.', answer: 'false', explanation: 'continue bỏ qua lượt hiện tại; break mới thoát vòng lặp.', topic: 1 },
      ],
    },
    {
      title: 'Quiz 2: Cấu trúc dữ liệu và NumPy',
      lessons: [2, 3],
      openDay: 32,
      dueDay: 41,
      timeLimit: 20,
      questions: [
        { content: 'Sau khi chạy b = a; b.append(4) với a = [1, 2, 3], giá trị của a là gì?', options: ['[1, 2, 3]', '[1, 2, 3, 4]', '[4]', 'Báo lỗi'], answer: 'B', explanation: 'b và a cùng trỏ tới một list.', topic: 2 },
        { content: 'Cấu trúc nào tra cứu theo khóa với độ phức tạp trung bình O(1)?', options: ['list', 'tuple', 'dict', 'str'], answer: 'C', explanation: 'dict dùng bảng băm.', topic: 2 },
        { content: 'a[::-1] với a là một list cho kết quả gì?', options: ['Phần tử cuối cùng', 'List đảo ngược', 'List rỗng', 'Báo lỗi'], answer: 'B', explanation: 'Bước -1 duyệt ngược toàn bộ dãy.', topic: 2 },
        { content: 'Vì sao phép toán trên mảng NumPy nhanh hơn vòng lặp Python?', options: ['NumPy dùng GPU', 'Phép toán được vector hóa, chạy bằng mã C trên dữ liệu liên tục', 'NumPy bỏ qua số thập phân', 'Python tự song song hóa vòng lặp'], answer: 'B', explanation: 'Vector hóa tránh chi phí thông dịch từng phần tử.', topic: 3 },
        { content: 'Với ma trận điểm 3 sinh viên x 2 môn, sum(axis=1) trả về gì?', options: ['Tổng điểm mỗi môn', 'Tổng điểm mỗi sinh viên', 'Tổng toàn bộ ma trận', 'Ma trận chuyển vị'], answer: 'B', explanation: 'axis=1 gộp theo hàng, mỗi hàng là một sinh viên.', topic: 3 },
        { type: 'TRUE_FALSE', content: 'Broadcasting cho phép cộng một vector độ dài 2 vào ma trận kích thước 3 x 2.', answer: 'true', explanation: 'Chiều cuối bằng nhau nên vector được "trải" cho mọi hàng.', topic: 3 },
      ],
    },
  ],
  assignments: [
    {
      title: 'Bài tập 1: Xử lý bảng điểm bằng Python thuần',
      lessonIndex: 2,
      dueDay: 22,
      weight: 15,
      description:
        'Viết chương trình đọc file diem.csv (MSSV, họ tên, điểm quá trình, điểm thi), tính điểm tổng kết theo trọng số 40/60, xếp loại (Giỏi, Khá, Trung bình, Yếu) và in thống kê số sinh viên mỗi loại. Chỉ dùng list, dict và hàm tự viết; tách ít nhất 3 hàm và có xử lý dòng dữ liệu lỗi.',
    },
    {
      title: 'Bài tập 2: Mini project phân tích dữ liệu với Pandas',
      lessonIndex: 4,
      dueDay: 44,
      weight: 15,
      description:
        'Chọn một bộ dữ liệu mở (ví dụ chất lượng không khí, giá nhà, kết quả học tập). Dùng Pandas làm sạch dữ liệu (xử lý giá trị thiếu, kiểu dữ liệu), trả lời ít nhất 3 câu hỏi phân tích bằng groupby/merge và vẽ 3 biểu đồ Matplotlib phù hợp. Nộp notebook kèm phần nhận xét kết quả.',
    },
  ],
  tasks: ['Chọn bộ dữ liệu cho mini project', 'Làm sạch dữ liệu và xử lý giá trị thiếu', 'Viết 3 câu hỏi phân tích', 'Vẽ biểu đồ và nhận xét', 'Gộp notebook và kiểm tra chạy lại từ đầu'],
  chat: [
    'Bài tập 1 có được dùng pandas không mọi người?',
    'Thầy nói bài 1 chỉ dùng Python thuần, bài 2 mới dùng pandas.',
    'Sao 0.1 + 0.2 ra 0.30000000000000004 vậy ta?',
    'Do số thực lưu dạng nhị phân, dùng round() khi in ra là được.',
    'Nhóm mình chọn bộ dữ liệu chất lượng không khí Hà Nội nhé.',
    'Cột PM2.5 thiếu khá nhiều, nên điền trung vị hay bỏ hàng?',
    'Mình nghĩ điền trung vị theo từng tháng sẽ hợp lý hơn.',
    'Ai bị lỗi SettingWithCopyWarning thì dùng df.loc nha.',
    'Mình push notebook lên rồi, mọi người chạy thử Restart & Run All giúp.',
  ],
};
