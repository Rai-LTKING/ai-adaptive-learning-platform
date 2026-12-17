/** Khóa "Trí Tuệ Nhân Tạo, RAG & Học Tập Thích Ứng" (AI4012). Nội dung bài là HTML như trình soạn thảo bài học lưu. */

export default {
  code: 'AI4012',
  title: 'Trí Tuệ Nhân Tạo, RAG & Học Tập Thích Ứng',
  instructorEmail: 'giangvien@lms.edu.vn',
  categorySlug: 'tri-tue-nhan-tao',
  level: 'ADVANCED',
  description:
    'Học máy ứng dụng trong giáo dục: đánh giá mô hình phân loại, embedding và tìm kiếm ngữ nghĩa, kiến trúc RAG cho AI Tutor, dự đoán nguy cơ bỏ học và gợi ý lộ trình học tập cá nhân hóa.',
  thumbnail: 'https://images.unsplash.com/photo-1620712943543-bcc4688e7485?w=600&auto=format&fit=crop&q=80',
  lessons: [
    {
      title: 'Học máy có giám sát trong giáo dục',
      summary: 'Bài toán phân loại / hồi quy, tập huấn luyện - kiểm định - kiểm tra, quá khớp và rò rỉ dữ liệu.',
      html: `
<h2>Học có giám sát</h2>
<p>Học có giám sát học một hàm ánh xạ từ <strong>đặc trưng</strong> (số ngày học, điểm quiz, tỷ lệ nộp đúng hạn) sang <strong>nhãn</strong> (qua môn / trượt, điểm cuối kỳ). Nhãn rời rạc là bài toán <em>phân loại</em>, nhãn liên tục là <em>hồi quy</em>.</p>
<h3>Chia dữ liệu</h3>
<p>Dữ liệu chia thành tập huấn luyện (train), kiểm định (validation, chọn siêu tham số) và kiểm tra (test, chỉ dùng một lần cuối). Với dữ liệu học tập nên chia <strong>theo khóa học hoặc theo học kỳ</strong> chứ không chia ngẫu nhiên từng dòng, để mô hình được đánh giá trên lớp học nó chưa từng thấy.</p>
<h3>Quá khớp và rò rỉ dữ liệu</h3>
<p>Quá khớp (overfitting): mô hình học thuộc nhiễu của tập train, điểm test thấp. Rò rỉ dữ liệu (data leakage) xảy ra khi đặc trưng chứa thông tin của tương lai, ví dụ dùng điểm cuối kỳ để dự đoán bỏ học ở tuần 4. Đặc trưng phải được tính <strong>tại mốc thời gian dự đoán</strong> (cutoff), chỉ từ dữ liệu trước mốc đó.</p>`,
    },
    {
      title: 'Đánh giá mô hình phân loại',
      summary: 'Ma trận nhầm lẫn, precision, recall, F1, ROC-AUC, PR-AUC và chọn ngưỡng cảnh báo.',
      html: `
<h2>Ma trận nhầm lẫn</h2>
<p>Với bài toán phát hiện sinh viên có nguy cơ, lớp dương là "có nguy cơ". TP: dự đoán nguy cơ và đúng; FP: báo động nhầm; FN: bỏ sót sinh viên thật sự gặp khó khăn; TN: còn lại.</p>
<ul>
  <li><strong>Precision</strong> = TP / (TP + FP): trong các cảnh báo, bao nhiêu là đúng.</li>
  <li><strong>Recall</strong> = TP / (TP + FN): bắt được bao nhiêu sinh viên thật sự có nguy cơ.</li>
  <li><strong>F1</strong>: trung bình điều hòa của precision và recall.</li>
</ul>
<h3>Dữ liệu mất cân bằng</h3>
<p>Nếu chỉ 10% sinh viên bỏ học, mô hình luôn đoán "không bỏ" vẫn đạt accuracy 90% nhưng vô dụng. Khi đó nên xem <strong>PR-AUC</strong> và recall ở ngưỡng đã chọn thay cho accuracy.</p>
<h3>Chọn ngưỡng</h3>
<p>Mô hình xuất ra xác suất; ngưỡng cảnh báo quyết định đánh đổi giữa bỏ sót và báo nhầm. Trong giáo dục, bỏ sót thường tốn kém hơn nên ưu tiên recall, nhưng phải giữ số cảnh báo trong khả năng giảng viên xử lý.</p>`,
    },
    {
      title: 'Embedding và tìm kiếm ngữ nghĩa',
      summary: 'Biểu diễn văn bản thành vector, độ tương đồng cosine, chia đoạn tài liệu và cơ sở dữ liệu vector.',
      html: `
<h2>Embedding</h2>
<p>Mô hình embedding biến một đoạn văn thành vector số (ví dụ 384 chiều) sao cho các đoạn <strong>gần nghĩa</strong> có vector gần nhau. Nhờ vậy câu hỏi "cách tránh phụ thuộc bắc cầu" vẫn tìm được đoạn nói về "dạng chuẩn 3NF" dù không trùng từ khóa.</p>
<h3>Độ tương đồng cosine</h3>
<p>cos(a, b) = (a · b) / (|a| |b|), nhận giá trị từ -1 đến 1. Khi các vector đã chuẩn hóa độ dài, cosine tương đương tích vô hướng.</p>
<h3>Chia đoạn (chunking)</h3>
<p>Tài liệu dài được chia thành các đoạn 300-800 token, có phần chồng lấn để không cắt đứt ý. Mỗi đoạn lưu kèm metadata: khóa học, bài học, tiêu đề mục, để lọc theo khóa và trích dẫn nguồn.</p>
<h3>Cơ sở dữ liệu vector</h3>
<p>Qdrant, pgvector lưu vector và tìm k láng giềng gần nhất bằng chỉ mục xấp xỉ (HNSW), trả kết quả trong vài mili giây với hàng triệu đoạn. Có thể kết hợp tìm kiếm từ khóa (BM25) để tăng độ chính xác với thuật ngữ, mã môn học.</p>`,
    },
    {
      title: 'Kiến trúc RAG cho AI Tutor',
      summary: 'Truy xuất - tăng cường - sinh, prompt có trích dẫn, xử lý câu hỏi ngoài phạm vi và đánh giá chất lượng.',
      html: `
<h2>Retrieval-Augmented Generation</h2>
<p>RAG gồm ba bước: (1) <strong>truy xuất</strong> các đoạn tài liệu liên quan tới câu hỏi từ cơ sở dữ liệu vector; (2) <strong>tăng cường</strong> prompt bằng các đoạn đó; (3) mô hình ngôn ngữ <strong>sinh</strong> câu trả lời chỉ dựa trên ngữ cảnh được cung cấp và trích dẫn nguồn.</p>
<h3>Vì sao không hỏi thẳng LLM?</h3>
<p>LLM có thể "ảo giác" (bịa thông tin) và không biết nội dung riêng của khóa học. RAG neo câu trả lời vào tài liệu của giảng viên, giúp sinh viên kiểm chứng qua trích dẫn và giảng viên kiểm soát phạm vi.</p>
<h3>Câu hỏi ngoài phạm vi</h3>
<p>Khi điểm tương đồng của mọi đoạn đều thấp hơn ngưỡng, AI Tutor nên trả lời "không tìm thấy trong tài liệu" thay vì đoán. Chế độ <em>gợi ý</em> (hint) chỉ dẫn hướng suy nghĩ cho câu hỏi bài tập thay vì đưa đáp án.</p>
<h3>Đánh giá</h3>
<p>Đo độ chính xác truy xuất (đoạn đúng có trong top-k không), độ trung thực (câu trả lời có dựa trên nguồn không) và phản hồi hữu ích / chưa tốt của sinh viên.</p>`,
    },
    {
      title: 'Dự đoán nguy cơ bỏ học',
      summary: 'Đặc trưng hành vi theo mốc thời gian, mô hình gradient boosting, giải thích lý do và can thiệp sớm.',
      html: `
<h2>Đặc trưng từ dữ liệu hành vi</h2>
<p>Từ nhật ký học tập tính các đặc trưng tại mốc ngày 28, 56, 84 của khóa: số ngày có học trong 14 ngày gần nhất, xu hướng hoạt động (2 tuần này so với 2 tuần trước), số ngày kể từ lần học cuối, tỷ lệ nộp bài đúng hạn, điểm trung bình so với lớp, số loại hoạt động đã dùng.</p>
<h3>Mô hình</h3>
<p>Gradient boosting (LightGBM, XGBoost) xử lý tốt dữ liệu dạng bảng, quan hệ phi tuyến và giá trị thiếu. Mỗi mốc thời gian có thể dùng một mô hình riêng vì ý nghĩa của đặc trưng thay đổi theo tiến trình khóa học.</p>
<h3>Giải thích lý do</h3>
<p>Giảng viên cần biết <em>vì sao</em> một sinh viên bị cảnh báo: "17 ngày chưa vào học", "chưa nộp 2/3 bài đã tới hạn", "hoạt động giảm 80% so với 2 tuần trước". Lý do dễ hiểu giúp chọn cách can thiệp phù hợp: gửi lời nhắc, liên hệ trực tiếp hay giới thiệu nhóm học.</p>
<h3>Đạo đức</h3>
<p>Mức nguy cơ chỉ giảng viên thấy; sinh viên nhận lời khuyên tích cực thay vì nhãn "sắp bỏ học". Mô hình cần được kiểm tra thiên lệch giữa các nhóm sinh viên.</p>`,
    },
    {
      title: 'Học tập thích ứng và gợi ý lộ trình',
      summary: 'Mức thành thạo theo chủ đề, ôn tập ngắt quãng, gợi ý bài tiếp theo và luyện tập cá nhân hóa.',
      html: `
<h2>Mức thành thạo theo chủ đề</h2>
<p>Mỗi câu hỏi gắn với một chủ đề. Mức thành thạo ước lượng bằng tỷ lệ trả lời đúng có làm trơn: (đúng + 1) / (tổng + 2), trong đó câu trả lời cũ có trọng số giảm dần theo thời gian để phản ánh việc quên.</p>
<h3>Gợi ý lộ trình</h3>
<p>Hệ thống ưu tiên: (1) bài có hạn nộp sắp tới, (2) chủ đề thành thạo thấp cần ôn lại, (3) thẻ ghi nhớ đến hạn ôn, (4) bài học tiếp theo theo thứ tự. Mỗi gợi ý kèm lý do để sinh viên hiểu vì sao nên học phần đó.</p>
<h3>Ôn tập ngắt quãng</h3>
<p>Thuật toán lặp lại ngắt quãng (spaced repetition, ví dụ SM-2) tăng dần khoảng cách giữa các lần ôn khi sinh viên nhớ tốt và rút ngắn khi quên, giúp ghi nhớ lâu với ít thời gian ôn nhất.</p>
<h3>Luyện tập cá nhân hóa</h3>
<p>Đề luyện tập được sinh theo các chủ đề yếu nhất, độ khó tăng dần. Kết quả luyện tập lại cập nhật mức thành thạo, khép kín vòng phản hồi.</p>`,
    },
  ],
  quizzes: [
    {
      title: 'Kiểm tra 15 phút: Học máy và đánh giá mô hình',
      lessons: [0, 1],
      openDay: 9,
      dueDay: 16,
      timeLimit: 15,
      questions: [
        { content: 'Dự đoán sinh viên qua môn hay trượt là bài toán gì?', options: ['Hồi quy', 'Phân loại', 'Phân cụm', 'Giảm chiều'], answer: 'B', explanation: 'Nhãn rời rạc (qua / trượt) là bài toán phân loại.', topic: 0 },
        { content: 'Dùng điểm cuối kỳ làm đặc trưng để dự đoán bỏ học ở tuần 4 là lỗi gì?', options: ['Quá khớp', 'Rò rỉ dữ liệu', 'Thiếu dữ liệu', 'Chuẩn hóa sai'], answer: 'B', explanation: 'Đặc trưng chứa thông tin tương lai so với mốc dự đoán.', topic: 0 },
        { type: 'TRUE_FALSE', content: 'Với dữ liệu học tập, nên chia train/test theo khóa học hoặc học kỳ thay vì ngẫu nhiên từng dòng.', answer: 'true', explanation: 'Tránh để mô hình thấy cùng lớp học ở cả train và test.', topic: 0 },
        { content: 'Recall đo điều gì?', options: ['Tỷ lệ cảnh báo đúng trong các cảnh báo', 'Tỷ lệ sinh viên có nguy cơ thật sự được phát hiện', 'Tỷ lệ dự đoán đúng trên toàn bộ', 'Diện tích dưới đường ROC'], answer: 'B', explanation: 'Recall = TP / (TP + FN).', topic: 1 },
        { content: 'Chỉ 10% sinh viên bỏ học. Chỉ số nào phù hợp hơn accuracy?', options: ['Accuracy trên tập train', 'PR-AUC và recall ở ngưỡng cảnh báo', 'Số lượng đặc trưng', 'Thời gian huấn luyện'], answer: 'B', explanation: 'Dữ liệu mất cân bằng làm accuracy gây hiểu nhầm.', topic: 1 },
        { type: 'TRUE_FALSE', content: 'Hạ ngưỡng cảnh báo thường làm tăng recall nhưng giảm precision.', answer: 'true', explanation: 'Cảnh báo nhiều hơn: bắt được nhiều hơn nhưng báo nhầm cũng nhiều hơn.', topic: 1 },
      ],
    },
    {
      title: 'Kiểm tra: Embedding, RAG và dự đoán nguy cơ',
      lessons: [2, 4],
      openDay: 34,
      dueDay: 44,
      timeLimit: 20,
      questions: [
        { content: 'Vì sao tìm kiếm ngữ nghĩa tìm được đoạn văn không trùng từ khóa với câu hỏi?', options: ['Vì dùng biểu thức chính quy', 'Vì các đoạn gần nghĩa có vector embedding gần nhau', 'Vì so khớp chính xác từng ký tự', 'Vì sắp xếp theo độ dài'], answer: 'B', explanation: 'Embedding mã hóa ngữ nghĩa thành vector.', topic: 2 },
        { content: 'Chia tài liệu thành đoạn có phần chồng lấn nhằm mục đích gì?', options: ['Giảm dung lượng lưu trữ', 'Không cắt đứt một ý giữa hai đoạn', 'Tăng số chiều vector', 'Mã hóa dữ liệu'], answer: 'B', explanation: 'Chồng lấn giữ ngữ cảnh ở ranh giới đoạn.', topic: 2 },
        { content: 'Bước nào KHÔNG thuộc RAG?', options: ['Truy xuất đoạn tài liệu liên quan', 'Đưa đoạn tài liệu vào prompt', 'Huấn luyện lại LLM với tài liệu khóa học', 'Sinh câu trả lời có trích dẫn'], answer: 'C', explanation: 'RAG không cần huấn luyện lại mô hình.', topic: 3 },
        { type: 'TRUE_FALSE', content: 'Khi mọi đoạn truy xuất đều có độ tương đồng thấp, AI Tutor nên nói không tìm thấy trong tài liệu.', answer: 'true', explanation: 'Tránh ảo giác khi không có nguồn phù hợp.', topic: 3 },
        { content: 'Đặc trưng nào phù hợp để dự đoán nguy cơ bỏ học ở mốc ngày 28?', options: ['Điểm cuối kỳ', 'Số ngày có học trong 14 ngày gần nhất', 'Kết quả tốt nghiệp', 'Điểm trung bình toàn khóa sau khi kết thúc'], answer: 'B', explanation: 'Chỉ dùng dữ liệu có trước mốc dự đoán.', topic: 4 },
        { content: 'Vì sao cần kèm lý do cho mỗi cảnh báo nguy cơ?', options: ['Để mô hình chạy nhanh hơn', 'Để giảng viên chọn cách can thiệp phù hợp', 'Để giảm số đặc trưng', 'Để sinh viên thấy xác suất bỏ học'], answer: 'B', explanation: 'Lý do dễ hiểu giúp hành động đúng.', topic: 4 },
      ],
    },
  ],
  assignments: [
    {
      title: 'Bài tập 1: Đánh giá mô hình phân loại sinh viên có nguy cơ',
      lessonIndex: 1,
      dueDay: 22,
      weight: 15,
      description:
        'Cho bộ dữ liệu hành vi học tập đã ẩn danh (CSV). Huấn luyện mô hình Logistic Regression và một mô hình cây, chia dữ liệu theo khóa học, báo cáo ma trận nhầm lẫn, precision, recall, F1, PR-AUC và đề xuất ngưỡng cảnh báo phù hợp, giải thích lý do chọn ngưỡng.',
    },
    {
      title: 'Bài tập 2: Xây dựng chatbot RAG cho một học phần',
      lessonIndex: 3,
      dueDay: 46,
      weight: 15,
      description:
        'Xây dựng chatbot hỏi đáp tài liệu của một học phần bằng kiến trúc RAG: chia đoạn, tạo embedding, lưu vào cơ sở dữ liệu vector, truy xuất top-k và sinh câu trả lời có trích dẫn. Đánh giá trên 20 câu hỏi tự soạn (gồm 5 câu ngoài phạm vi) và báo cáo các trường hợp trả lời sai.',
    },
  ],
  tasks: ['Thu thập và làm sạch dữ liệu hành vi', 'Thiết kế đặc trưng theo mốc thời gian', 'Huấn luyện và so sánh mô hình', 'Chia đoạn tài liệu và tạo embedding', 'Viết prompt RAG có trích dẫn', 'Báo cáo đánh giá và demo'],
  chat: [
    'Mọi người chia train/test theo khóa học kiểu gì vậy?',
    'Mình dùng GroupKFold với group là course_id.',
    'PR-AUC của mình chỉ 0.42, có thấp quá không ta?',
    'Tỷ lệ lớp dương có 12% nên 0.42 là ổn rồi, baseline chỉ 0.12 thôi.',
    'Chunk size bao nhiêu thì hợp lý mọi người?',
    'Mình để 500 token, chồng lấn 80, truy xuất top 5.',
    'Chatbot của mình hay trả lời bịa khi hỏi ngoài bài, sửa sao ta?',
    'Thêm ngưỡng điểm tương đồng, thấp hơn thì trả lời không tìm thấy.',
    'Ai có bộ câu hỏi đánh giá mẫu cho bài 2 không?',
    'Mình vừa up 20 câu lên tab Tài liệu sống nha.',
  ],
};
