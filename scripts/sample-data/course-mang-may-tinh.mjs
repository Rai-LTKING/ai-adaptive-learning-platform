/** Khóa mẫu "Mạng máy tính". */

export default {
  code: 'NT1050',
  title: 'Mạng máy tính',
  instructorEmail: 'gv.khoa@lms.edu.vn',
  categorySlug: 'kien-truc-he-thong',
  level: 'INTERMEDIATE',
  startOffsetDays: -44,
  description:
    'Kiến trúc phân tầng OSI và TCP/IP, địa chỉ IP và chia mạng con, giao thức TCP/UDP, DNS/HTTP, định tuyến và các nguyên tắc bảo mật mạng cơ bản.',
  thumbnail: 'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=600&auto=format&fit=crop&q=80',
  lessons: [
    {
      title: 'Mô hình OSI và TCP/IP',
      summary: 'Bảy tầng OSI, bốn tầng TCP/IP, đóng gói dữ liệu và đơn vị dữ liệu ở từng tầng.',
      html: `
<h2>Kiến trúc phân tầng</h2>
<p>Mạng được thiết kế theo các <strong>tầng</strong>, mỗi tầng cung cấp dịch vụ cho tầng trên và sử dụng dịch vụ của tầng dưới. Nhờ phân tầng, có thể thay đổi công nghệ ở một tầng (ví dụ từ cáp đồng sang Wi-Fi) mà không ảnh hưởng ứng dụng.</p>
<h3>Mô hình OSI 7 tầng</h3>
<ol>
  <li>Vật lý: truyền bit trên môi trường truyền dẫn.</li>
  <li>Liên kết dữ liệu: đóng khung (frame), địa chỉ MAC, phát hiện lỗi trong một đoạn mạng.</li>
  <li>Mạng: định tuyến gói tin (packet) giữa các mạng bằng địa chỉ IP.</li>
  <li>Giao vận: truyền dữ liệu giữa hai tiến trình (TCP, UDP), đơn vị là segment/datagram.</li>
  <li>Phiên, 6. Trình diễn, 7. Ứng dụng: quản lý phiên, mã hóa/định dạng và giao thức ứng dụng như HTTP, DNS.</li>
</ol>
<h3>Mô hình TCP/IP</h3>
<p>Thực tế Internet dùng mô hình TCP/IP gồm 4 tầng: Truy cập mạng, Internet, Giao vận và Ứng dụng (gộp ba tầng trên của OSI). Khi gửi, dữ liệu được <strong>đóng gói</strong>: mỗi tầng thêm phần đầu (header) của mình; bên nhận bóc dần từng header theo thứ tự ngược lại.</p>`,
    },
    {
      title: 'Địa chỉ IP và chia mạng con',
      summary: 'IPv4, ký hiệu CIDR, mặt nạ mạng, tính số host và địa chỉ riêng.',
      html: `
<h2>Địa chỉ IPv4</h2>
<p>Địa chỉ IPv4 dài 32 bit, viết dạng bốn số thập phân như <code>192.168.10.25</code>. Địa chỉ gồm phần <strong>mạng</strong> và phần <strong>host</strong>; ranh giới được xác định bởi mặt nạ mạng (subnet mask), viết gọn theo ký hiệu CIDR: <code>/24</code> nghĩa là 24 bit đầu là phần mạng (mặt nạ 255.255.255.0).</p>
<h3>Tính số host</h3>
<p>Với tiền tố /n, phần host có 32 − n bit, số địa chỉ host dùng được là 2<sup>32−n</sup> − 2 (trừ địa chỉ mạng và địa chỉ quảng bá). Ví dụ /26 có 6 bit host nên dùng được 62 host.</p>
<h3>Chia mạng con</h3>
<p>Chia mạng con (subnetting) là mượn thêm bit từ phần host để tạo nhiều mạng nhỏ. Mạng <code>192.168.1.0/24</code> chia thành 4 mạng /26: .0, .64, .128, .192, mỗi mạng 62 host. Chia mạng con giúp cô lập lưu lượng quảng bá, phân quyền theo phòng ban và dùng địa chỉ tiết kiệm hơn.</p>
<h3>Địa chỉ riêng và NAT</h3>
<p>Các dải 10.0.0.0/8, 172.16.0.0/12 và 192.168.0.0/16 là địa chỉ riêng, không định tuyến trên Internet. Bộ định tuyến dùng NAT để nhiều máy trong mạng riêng ra Internet qua một địa chỉ công cộng. IPv6 dùng 128 bit để giải quyết tình trạng cạn địa chỉ IPv4.</p>`,
    },
    {
      title: 'Giao thức TCP và UDP',
      summary: 'Cổng, bắt tay ba bước, truyền tin cậy, điều khiển luồng/tắc nghẽn, khi nào dùng UDP.',
      html: `
<h2>Cổng và socket</h2>
<p>Tầng giao vận phân biệt các tiến trình trên cùng một máy bằng <strong>số cổng</strong> (port) 16 bit. Một kết nối được xác định bởi bộ năm: IP nguồn, cổng nguồn, IP đích, cổng đích, giao thức. Một số cổng phổ biến: 80 (HTTP), 443 (HTTPS), 53 (DNS), 22 (SSH), 5432 (PostgreSQL).</p>
<h3>TCP</h3>
<p>TCP là giao thức <strong>hướng kết nối, tin cậy</strong>. Kết nối được thiết lập bằng <strong>bắt tay ba bước</strong>: SYN → SYN-ACK → ACK. TCP đánh số thứ tự từng byte, bên nhận gửi ACK xác nhận; gói bị mất sẽ được gửi lại sau khi hết thời gian chờ hoặc nhận ba ACK trùng. Điều khiển luồng (cửa sổ nhận) tránh làm tràn bộ đệm bên nhận; điều khiển tắc nghẽn (slow start, congestion avoidance) giảm tốc độ khi mạng quá tải.</p>
<h3>UDP</h3>
<p>UDP <strong>không kết nối, không đảm bảo</strong> thứ tự hay việc gói đến nơi, nhưng phần đầu chỉ 8 byte và không có độ trễ bắt tay. UDP phù hợp cho DNS, gọi thoại/video, game trực tuyến, nơi dữ liệu đến muộn còn tệ hơn mất một vài gói. HTTP/3 (QUIC) chạy trên UDP và tự cài đặt cơ chế tin cậy ở tầng ứng dụng.</p>`,
    },
    {
      title: 'DNS và HTTP',
      summary: 'Phân giải tên miền, bản ghi DNS, cấu trúc yêu cầu/phản hồi HTTP và mã trạng thái.',
      html: `
<h2>DNS</h2>
<p>DNS (Domain Name System) chuyển tên miền như <code>lms.edu.vn</code> thành địa chỉ IP. Máy khách hỏi <strong>DNS resolver</strong>; resolver lần lượt hỏi máy chủ gốc (root), máy chủ tên miền cấp cao (.vn), rồi máy chủ có thẩm quyền của tên miền. Kết quả được lưu đệm theo thời gian sống (TTL) để lần sau trả lời nhanh.</p>
<p>Các bản ghi thường gặp: A (IPv4), AAAA (IPv6), CNAME (bí danh), MX (máy chủ thư), TXT (xác minh, SPF).</p>
<h2>HTTP</h2>
<p>HTTP là giao thức yêu cầu – phản hồi, <strong>phi trạng thái</strong>: mỗi yêu cầu độc lập, trạng thái đăng nhập được duy trì bằng cookie hoặc token. Yêu cầu gồm phương thức (GET, POST, PUT, DELETE), đường dẫn, header và thân. Phản hồi có <strong>mã trạng thái</strong>:</p>
<ul>
  <li>2xx thành công (200 OK, 201 Created).</li>
  <li>3xx chuyển hướng (301, 304 Not Modified).</li>
  <li>4xx lỗi phía khách (400, 401 chưa xác thực, 403 không có quyền, 404, 429 quá nhiều yêu cầu).</li>
  <li>5xx lỗi phía máy chủ (500, 502, 503).</li>
</ul>
<p>HTTPS là HTTP chạy trên TLS, mã hóa và xác thực máy chủ bằng chứng chỉ số.</p>`,
    },
    {
      title: 'Định tuyến cơ bản',
      summary: 'Bảng định tuyến, so khớp tiền tố dài nhất, định tuyến tĩnh và động.',
      html: `
<h2>Bảng định tuyến</h2>
<p>Bộ định tuyến (router) chuyển gói tin giữa các mạng dựa trên <strong>bảng định tuyến</strong>: mỗi dòng gồm mạng đích, mặt nạ, bước kế tiếp (next hop) và cổng ra. Khi nhiều dòng cùng khớp, router chọn dòng có <strong>tiền tố dài nhất</strong> (longest prefix match), ví dụ 10.1.2.0/24 được ưu tiên hơn 10.1.0.0/16. Tuyến mặc định 0.0.0.0/0 dùng khi không dòng nào khớp.</p>
<h3>Định tuyến tĩnh và động</h3>
<p>Định tuyến tĩnh do quản trị viên cấu hình tay, đơn giản nhưng không tự thích ứng khi đường truyền hỏng. Định tuyến động dùng giao thức để các router trao đổi thông tin:</p>
<ul>
  <li><strong>RIP</strong>: vector khoảng cách, chọn đường ít bước nhảy nhất, tối đa 15 bước.</li>
  <li><strong>OSPF</strong>: trạng thái liên kết, mỗi router biết toàn bộ sơ đồ vùng và chạy thuật toán Dijkstra tìm đường ngắn nhất theo chi phí.</li>
  <li><strong>BGP</strong>: định tuyến giữa các hệ tự trị (AS) trên Internet, chọn đường theo chính sách.</li>
</ul>
<p>Trường TTL trong phần đầu IP giảm 1 sau mỗi router; khi về 0 gói bị hủy, tránh gói lặp vô hạn. Lệnh <code>traceroute</code> dựa vào cơ chế này để liệt kê các router trên đường đi.</p>`,
    },
    {
      title: 'Bảo mật mạng cơ bản',
      summary: 'Tường lửa, TLS, các kiểu tấn công phổ biến và nguyên tắc phòng thủ.',
      html: `
<h2>Các mục tiêu bảo mật</h2>
<p>Bảo mật mạng hướng tới ba mục tiêu CIA: <strong>bí mật</strong> (Confidentiality), <strong>toàn vẹn</strong> (Integrity) và <strong>sẵn sàng</strong> (Availability).</p>
<h3>Tường lửa</h3>
<p>Tường lửa (firewall) lọc lưu lượng theo quy tắc về địa chỉ, cổng, giao thức. Tường lửa có trạng thái (stateful) theo dõi kết nối nên chỉ cho gói trả lời của kết nối đã được phép đi vào. Nguyên tắc: <strong>mặc định từ chối</strong>, chỉ mở những cổng cần thiết.</p>
<h3>TLS</h3>
<p>TLS bảo vệ dữ liệu trên đường truyền: dùng mật mã khóa công khai để xác thực máy chủ và thỏa thuận khóa phiên, sau đó mã hóa đối xứng (AES) cho tốc độ. Chứng chỉ do tổ chức chứng thực (CA) ký giúp trình duyệt tin rằng đang nói chuyện đúng máy chủ.</p>
<h3>Tấn công phổ biến</h3>
<ul>
  <li><strong>DDoS</strong>: làm cạn tài nguyên bằng lượng lớn yêu cầu; giảm thiểu bằng giới hạn tốc độ, CDN, dịch vụ chống DDoS.</li>
  <li><strong>Man-in-the-middle</strong>: chen giữa hai bên để nghe lén/sửa dữ liệu; phòng bằng TLS và kiểm tra chứng chỉ.</li>
  <li><strong>Phishing</strong>: lừa người dùng nhập mật khẩu; phòng bằng đào tạo người dùng và xác thực hai lớp.</li>
</ul>
<p>Nguyên tắc phòng thủ nhiều lớp và đặc quyền tối thiểu giúp một lớp bị vượt qua chưa làm lộ toàn hệ thống.</p>`,
    },
  ],
  quizzes: [
    {
      title: 'Quiz 1: Mô hình phân tầng và địa chỉ IP',
      lessons: [0, 1],
      openDay: 9,
      dueDay: 16,
      timeLimit: 15,
      questions: [
        { content: 'Địa chỉ IP thuộc tầng nào của mô hình OSI?', options: ['Tầng liên kết dữ liệu', 'Tầng mạng', 'Tầng giao vận', 'Tầng ứng dụng'], answer: 'B', explanation: 'Tầng mạng định tuyến gói tin bằng địa chỉ IP.', topic: 0 },
        { content: 'Mô hình TCP/IP có bao nhiêu tầng?', options: ['3', '4', '5', '7'], answer: 'B', explanation: 'Truy cập mạng, Internet, Giao vận, Ứng dụng.', topic: 0 },
        { type: 'TRUE_FALSE', content: 'Khi đóng gói, mỗi tầng thêm phần đầu (header) của mình vào dữ liệu từ tầng trên.', answer: 'true', explanation: 'Đó là cơ chế đóng gói (encapsulation).', topic: 0 },
        { content: 'Mạng /26 có bao nhiêu địa chỉ host dùng được?', options: ['64', '62', '30', '126'], answer: 'B', explanation: '2^(32-26) - 2 = 62.', topic: 1 },
        { content: 'Dải nào là địa chỉ IP riêng?', options: ['8.8.8.0/24', '172.16.0.0/12', '100.0.0.0/8', '203.162.0.0/16'], answer: 'B', explanation: '172.16.0.0/12 là một trong ba dải địa chỉ riêng.', topic: 1 },
        { content: 'Mặt nạ mạng tương ứng với /24 là gì?', options: ['255.0.0.0', '255.255.0.0', '255.255.255.0', '255.255.255.192'], answer: 'C', explanation: '24 bit 1 đầu tiên.', topic: 1 },
      ],
    },
    {
      title: 'Quiz 2: TCP/UDP và DNS/HTTP',
      lessons: [2, 3],
      openDay: 37,
      dueDay: 47,
      timeLimit: 20,
      questions: [
        { content: 'Thứ tự đúng của bắt tay ba bước TCP là gì?', options: ['SYN, ACK, SYN-ACK', 'SYN, SYN-ACK, ACK', 'ACK, SYN, FIN', 'SYN, FIN, ACK'], answer: 'B', explanation: 'SYN → SYN-ACK → ACK.', topic: 2 },
        { content: 'Ứng dụng nào thường dùng UDP?', options: ['Tải tệp FTP', 'Gửi email SMTP', 'Gọi video trực tuyến', 'Duyệt web HTTPS/1.1'], answer: 'C', explanation: 'Gọi video ưu tiên độ trễ thấp hơn độ tin cậy.', topic: 2 },
        { type: 'TRUE_FALSE', content: 'UDP đảm bảo các gói đến đúng thứ tự.', answer: 'false', explanation: 'UDP không đảm bảo thứ tự hay việc gói đến nơi.', topic: 2 },
        { content: 'Bản ghi DNS nào trả về địa chỉ IPv4?', options: ['MX', 'CNAME', 'A', 'TXT'], answer: 'C', explanation: 'A cho IPv4, AAAA cho IPv6.', topic: 3 },
        { content: 'Mã trạng thái HTTP 403 có nghĩa là gì?', options: ['Không tìm thấy tài nguyên', 'Chưa xác thực', 'Đã xác thực nhưng không có quyền', 'Lỗi máy chủ'], answer: 'C', explanation: '401 là chưa xác thực, 403 là không có quyền.', topic: 3 },
        { type: 'TRUE_FALSE', content: 'HTTP là giao thức phi trạng thái.', answer: 'true', explanation: 'Trạng thái được duy trì bằng cookie hoặc token.', topic: 3 },
      ],
    },
  ],
  assignments: [
    {
      title: 'Bài tập 1: Quy hoạch địa chỉ cho mạng phòng ban',
      lessonIndex: 1,
      dueDay: 22,
      weight: 15,
      description:
        'Công ty được cấp dải 192.168.20.0/24 cho 4 phòng: Kỹ thuật 50 máy, Kinh doanh 25 máy, Kế toán 12 máy, Ban giám đốc 6 máy. Chia mạng con theo VLSM sao cho tiết kiệm địa chỉ nhất: với mỗi phòng nêu địa chỉ mạng, mặt nạ, dải host dùng được, địa chỉ quảng bá và giải thích cách chọn tiền tố.',
    },
    {
      title: 'Bài tập 2: Phân tích gói tin với Wireshark',
      lessonIndex: 3,
      dueDay: 50,
      weight: 15,
      description:
        'Dùng Wireshark bắt gói khi truy cập một trang web. Chỉ ra truy vấn và phản hồi DNS, ba gói bắt tay TCP, yêu cầu và phản hồi HTTP (hoặc bắt tay TLS nếu là HTTPS). Chụp màn hình từng bước, giải thích các trường quan trọng (cổng, cờ TCP, số thứ tự, mã trạng thái) và nhận xét độ trễ.',
    },
  ],
  tasks: ['Vẽ sơ đồ mạng 4 phòng ban', 'Tính VLSM cho từng phòng', 'Cài Wireshark và bắt gói mẫu', 'Phân tích bắt tay TCP', 'Viết báo cáo phân tích gói tin'],
  chat: [
    'Phòng Kỹ thuật 50 máy thì dùng /26 đúng không mọi người?',
    'Đúng rồi, /26 được 62 host, /27 chỉ có 30 thôi.',
    'Wireshark lọc DNS thì gõ dns vào ô filter là được.',
    'Sao mình không thấy gói HTTP mà toàn TLS vậy?',
    'Vì trang dùng HTTPS đó, chọn một trang http thường để thấy rõ.',
    'Ai có máy ảo Linux cho mượn để chạy traceroute với.',
    'Mình gửi sơ đồ mạng lên kênh chung rồi nhé.',
    'Nhớ ghi rõ địa chỉ quảng bá từng phòng nha, thầy hay trừ điểm chỗ đó.',
  ],
};
