/** Khóa "Lập Trình Web Hiện Đại Fullstack với Next.js" (WEB204). Nội dung bài là HTML như trình soạn thảo bài học lưu. */

export default {
  code: 'WEB204',
  title: 'Lập Trình Web Hiện Đại Fullstack với Next.js',
  instructorEmail: 'triettran@lms.edu.vn',
  categorySlug: 'lap-trinh-web',
  level: 'BEGINNER',
  description:
    'Xây dựng ứng dụng web full-stack với React và Next.js: định tuyến App Router, Server Components, gọi REST API, xác thực JWT, lưu trữ với PostgreSQL qua Prisma và triển khai lên Vercel.',
  thumbnail: 'https://images.unsplash.com/photo-1461749280684-dccba630e2f6?w=600&auto=format&fit=crop&q=80',
  lessons: [
    {
      title: 'HTML, CSS và JavaScript hiện đại',
      summary: 'Cấu trúc trang, Flexbox/Grid, ES2015+ (let/const, arrow function, destructuring, module, async/await).',
      html: `
<h2>Ba trụ cột của web</h2>
<p>HTML mô tả <strong>cấu trúc</strong> và ngữ nghĩa nội dung (tiêu đề, đoạn văn, biểu mẫu), CSS quyết định <strong>trình bày</strong>, còn JavaScript bổ sung <strong>hành vi</strong>. Dùng đúng thẻ ngữ nghĩa (<code>header</code>, <code>nav</code>, <code>main</code>, <code>button</code>) giúp trình đọc màn hình và công cụ tìm kiếm hiểu trang.</p>
<h3>Bố cục với Flexbox và Grid</h3>
<p>Flexbox sắp xếp phần tử theo <em>một chiều</em> (hàng hoặc cột) với <code>justify-content</code> và <code>align-items</code>. Grid chia trang theo <em>hai chiều</em>: <code>grid-template-columns: repeat(auto-fill, minmax(240px, 1fr))</code> tạo lưới thẻ tự xuống dòng theo bề rộng màn hình.</p>
<h3>JavaScript ES2015+</h3>
<pre><code>const loadCourses = async (keyword = '') =&gt; {
  const res = await fetch(\`/api/courses?search=\${encodeURIComponent(keyword)}\`);
  if (!res.ok) throw new Error('Không tải được danh sách khóa học');
  const { data } = await res.json();
  return data.map(({ id, title }) =&gt; ({ id, title }));
};</code></pre>
<p><code>const</code>/<code>let</code> có phạm vi khối, khác <code>var</code> có phạm vi hàm. <code>async/await</code> giúp viết mã bất đồng bộ tuần tự dễ đọc; lỗi được bắt bằng <code>try/catch</code>.</p>`,
    },
    {
      title: 'React: component, props và state',
      summary: 'Tư duy component, JSX, props một chiều, useState, useEffect và danh sách có key.',
      html: `
<h2>Component là gì?</h2>
<p>React chia giao diện thành các <strong>component</strong> là hàm nhận <strong>props</strong> và trả về JSX. Dữ liệu chảy một chiều từ cha xuống con; con muốn báo lên cha thì gọi hàm callback được truyền qua props.</p>
<pre><code>function CourseCard({ course, onEnroll }) {
  const [loading, setLoading] = useState(false);
  return (
    &lt;article&gt;
      &lt;h3&gt;{course.title}&lt;/h3&gt;
      &lt;button disabled={loading} onClick={async () =&gt; { setLoading(true); await onEnroll(course.id); setLoading(false); }}&gt;
        Ghi danh
      &lt;/button&gt;
    &lt;/article&gt;
  );
}</code></pre>
<h3>State và render lại</h3>
<p><code>useState</code> lưu dữ liệu riêng của component; gọi hàm set sẽ khiến component render lại. Không sửa trực tiếp mảng/đối tượng trong state mà tạo bản sao mới (<code>[...items, newItem]</code>).</p>
<h3>useEffect</h3>
<p><code>useEffect</code> chạy tác vụ phụ sau khi render (gọi API, đăng ký sự kiện). Mảng phụ thuộc quyết định khi nào chạy lại; hàm trả về dùng để dọn dẹp. Khi render danh sách phải có <code>key</code> ổn định (thường là id) để React nhận ra phần tử nào thay đổi.</p>`,
    },
    {
      title: 'Next.js App Router và Server Components',
      summary: 'Định tuyến theo thư mục, layout lồng nhau, Server vs Client Component, tải dữ liệu phía server.',
      html: `
<h2>Định tuyến theo thư mục</h2>
<p>Trong App Router, mỗi thư mục trong <code>app/</code> là một đoạn URL; file <code>page.tsx</code> là trang, <code>layout.tsx</code> bọc các trang con và giữ nguyên khi chuyển trang. Đoạn động dùng ngoặc vuông: <code>app/courses/[id]/page.tsx</code> nhận <code>params.id</code>.</p>
<h3>Server Component và Client Component</h3>
<p>Mặc định mọi component là <strong>Server Component</strong>: chạy trên máy chủ, có thể truy vấn cơ sở dữ liệu trực tiếp và không gửi mã JavaScript xuống trình duyệt. Component cần state, sự kiện click hay API trình duyệt phải khai báo <code>'use client'</code> ở đầu file.</p>
<pre><code>// app/courses/page.tsx (Server Component)
export default async function CoursesPage() {
  const courses = await prisma.courses.findMany({ where: { status: 'PUBLISHED' } });
  return &lt;CourseGrid courses={courses} /&gt;;
}</code></pre>
<h3>Loading và lỗi</h3>
<p>File <code>loading.tsx</code> hiển thị khung chờ trong lúc tải, <code>error.tsx</code> bắt lỗi của đoạn route đó. Nhờ streaming, phần đầu trang hiện ra trước trong khi phần dữ liệu chậm vẫn đang tải.</p>`,
    },
    {
      title: 'REST API và Route Handlers',
      summary: 'Thiết kế tài nguyên, phương thức HTTP, mã trạng thái, kiểm tra dữ liệu đầu vào với Zod.',
      html: `
<h2>Thiết kế REST</h2>
<p>REST mô hình hóa hệ thống thành <strong>tài nguyên</strong> định danh bằng URL (<code>/api/courses/42</code>) và thao tác bằng phương thức HTTP: GET đọc, POST tạo, PUT/PATCH cập nhật, DELETE xóa. GET, PUT, DELETE có tính <em>idempotent</em>: gọi lại nhiều lần cho cùng kết quả.</p>
<h3>Mã trạng thái thường gặp</h3>
<ul>
  <li><strong>200/201</strong>: thành công / đã tạo.</li>
  <li><strong>400</strong>: dữ liệu gửi lên sai định dạng; <strong>422</strong>: hợp lệ về cú pháp nhưng vi phạm nghiệp vụ.</li>
  <li><strong>401</strong>: chưa đăng nhập; <strong>403</strong>: đã đăng nhập nhưng không đủ quyền.</li>
  <li><strong>404</strong>: không tìm thấy; <strong>409</strong>: xung đột (ví dụ email đã tồn tại).</li>
</ul>
<h3>Kiểm tra đầu vào</h3>
<pre><code>const schema = z.object({ title: z.string().min(3).max(120), level: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']) });
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) return Response.json({ errors: parsed.error.flatten() }, { status: 400 });
  // ... tạo khóa học
}</code></pre>
<p>Không bao giờ tin dữ liệu từ trình duyệt: luôn kiểm tra lại ở máy chủ kể cả khi giao diện đã kiểm tra.</p>`,
    },
    {
      title: 'Xác thực với JWT và bảo mật cơ bản',
      summary: 'Access token, refresh token, lưu token an toàn, phân quyền theo vai trò, CORS, XSS, CSRF.',
      html: `
<h2>JSON Web Token</h2>
<p>JWT gồm ba phần <code>header.payload.signature</code> mã hóa Base64URL. Máy chủ ký bằng khóa bí mật; khi nhận lại chỉ cần kiểm tra chữ ký là biết token không bị sửa. Payload <strong>không được mã hóa</strong>, ai cũng đọc được, nên không đặt mật khẩu hay dữ liệu nhạy cảm vào đó.</p>
<h3>Access token và refresh token</h3>
<p>Access token sống ngắn (15 phút) gửi kèm mỗi request trong header <code>Authorization: Bearer ...</code>. Refresh token sống dài hơn, chỉ dùng để xin access token mới; khi đăng xuất hoặc đổi mật khẩu thì thu hồi refresh token.</p>
<h3>Phân quyền</h3>
<p>Middleware xác thực đọc token, gắn người dùng vào request; sau đó kiểm tra vai trò (STUDENT, INSTRUCTOR, ADMIN) và quyền sở hữu tài nguyên (giảng viên chỉ sửa khóa của mình).</p>
<h3>Các lỗ hổng thường gặp</h3>
<ul>
  <li><strong>XSS</strong>: chèn script qua nội dung người dùng nhập; phòng bằng escape đầu ra và lọc HTML.</li>
  <li><strong>CSRF</strong>: lợi dụng cookie tự gửi kèm; phòng bằng SameSite cookie hoặc CSRF token.</li>
  <li><strong>CORS</strong>: chỉ cho phép các origin tin cậy gọi API từ trình duyệt.</li>
</ul>`,
    },
    {
      title: 'Prisma, PostgreSQL và triển khai',
      summary: 'Định nghĩa schema, migration, truy vấn quan hệ, biến môi trường và triển khai lên Vercel/Railway.',
      html: `
<h2>Prisma ORM</h2>
<p>Prisma mô tả cơ sở dữ liệu trong file <code>schema.prisma</code>; lệnh <code>prisma migrate dev</code> sinh migration SQL và Prisma Client có kiểu dữ liệu đầy đủ cho TypeScript.</p>
<pre><code>const course = await prisma.courses.findUnique({
  where: { id },
  include: { lessons: { orderBy: { order_index: 'asc' } }, instructor: { select: { full_name: true } } },
});</code></pre>
<h3>Tránh truy vấn N+1</h3>
<p>Lặp qua danh sách rồi truy vấn từng phần tử sinh ra N+1 câu SQL. Dùng <code>include</code>/<code>select</code> lồng nhau hoặc gom id rồi truy vấn một lần với <code>where: { id: { in: ids } }</code>.</p>
<h3>Triển khai</h3>
<p>Frontend Next.js triển khai trên Vercel, backend và PostgreSQL trên Railway. Bí mật (chuỗi kết nối DB, khóa JWT) đặt trong biến môi trường, không commit vào Git. Trước khi khởi động phiên bản mới chạy <code>prisma migrate deploy</code> để cập nhật lược đồ.</p>`,
    },
  ],
  quizzes: [
    {
      title: 'Kiểm tra 15 phút: HTML, CSS, JavaScript và React',
      lessons: [0, 1],
      openDay: 9,
      dueDay: 16,
      timeLimit: 15,
      questions: [
        { content: 'Thuộc tính CSS nào chia bố cục theo cả hàng và cột?', options: ['display: flex', 'display: grid', 'position: absolute', 'float: left'], answer: 'B', explanation: 'Grid là bố cục hai chiều; Flexbox chỉ theo một chiều.', topic: 0 },
        { content: 'Khác biệt chính giữa let và var là gì?', options: ['let nhanh hơn var', 'let có phạm vi khối, var có phạm vi hàm', 'var không gán lại được', 'let chỉ dùng trong vòng lặp'], answer: 'B', explanation: 'let/const có phạm vi khối; var có phạm vi hàm và bị hoisting.', topic: 0 },
        { type: 'TRUE_FALSE', content: 'Trong React, props có thể được component con sửa trực tiếp.', answer: 'false', explanation: 'Props là chỉ đọc; con báo thay đổi qua callback của cha.', topic: 1 },
        { content: 'Gọi hàm set của useState sẽ dẫn đến điều gì?', options: ['Trang tải lại toàn bộ', 'Component render lại với giá trị mới', 'Không có gì xảy ra', 'Xóa state'], answer: 'B', explanation: 'Cập nhật state khiến component render lại.', topic: 1 },
        { content: 'Vì sao danh sách trong React cần thuộc tính key?', options: ['Để tăng tốc mạng', 'Để React nhận ra phần tử nào thêm, xóa hay đổi chỗ', 'Bắt buộc cho CSS', 'Để sắp xếp danh sách'], answer: 'B', explanation: 'key ổn định giúp React đối chiếu phần tử giữa các lần render.', topic: 1 },
        { type: 'TRUE_FALSE', content: 'Hàm trả về trong useEffect dùng để dọn dẹp (hủy đăng ký sự kiện, hủy timer).', answer: 'true', explanation: 'Cleanup chạy trước lần effect kế tiếp và khi component bị gỡ.', topic: 1 },
      ],
    },
    {
      title: 'Kiểm tra: Next.js, REST API và xác thực',
      lessons: [2, 4],
      openDay: 34,
      dueDay: 44,
      timeLimit: 20,
      questions: [
        { content: "Component nào cần khai báo 'use client'?", options: ['Component chỉ hiển thị dữ liệu từ server', 'Component dùng useState và sự kiện onClick', 'File layout.tsx', 'Mọi component'], answer: 'B', explanation: 'State, sự kiện và API trình duyệt chỉ chạy ở Client Component.', topic: 2 },
        { content: 'File nào hiển thị khung chờ trong khi trang đang tải dữ liệu?', options: ['error.tsx', 'loading.tsx', 'route.ts', 'middleware.ts'], answer: 'B', explanation: 'loading.tsx là ranh giới Suspense của đoạn route.', topic: 2 },
        { content: 'Người dùng đã đăng nhập nhưng truy cập trang quản trị. API nên trả mã nào?', options: ['400', '401', '403', '404'], answer: 'C', explanation: '403 Forbidden: đã xác thực nhưng không đủ quyền.', topic: 3 },
        { type: 'TRUE_FALSE', content: 'Phương thức GET và DELETE đều có tính idempotent.', answer: 'true', explanation: 'Gọi lại nhiều lần cho cùng trạng thái cuối.', topic: 3 },
        { content: 'Phần payload của JWT có đặc điểm gì?', options: ['Được mã hóa, không ai đọc được', 'Chỉ mã hóa Base64URL, ai cũng đọc được', 'Chứa mật khẩu người dùng', 'Do trình duyệt ký'], answer: 'B', explanation: 'Payload chỉ được mã hóa Base64URL; chữ ký chống sửa chứ không che nội dung.', topic: 4 },
        { content: 'Biện pháp nào phòng chống XSS?', options: ['Dùng HTTPS', 'Escape dữ liệu khi hiển thị và lọc HTML người dùng nhập', 'Tăng thời hạn token', 'Bật CORS cho mọi origin'], answer: 'B', explanation: 'XSS khai thác nội dung chưa được escape.', topic: 4 },
      ],
    },
  ],
  assignments: [
    {
      title: 'Bài tập 1: Trang danh mục khóa học bằng React',
      lessonIndex: 1,
      dueDay: 22,
      weight: 15,
      description:
        'Xây dựng trang danh mục khóa học bằng React: lưới thẻ khóa học responsive (Grid), ô tìm kiếm lọc theo tên, bộ lọc cấp độ và trạng thái tải / rỗng / lỗi. Dữ liệu lấy từ API mẫu. Nộp link repository và ảnh chụp giao diện trên điện thoại và máy tính.',
    },
    {
      title: 'Bài tập 2: REST API có xác thực JWT',
      lessonIndex: 4,
      dueDay: 46,
      weight: 15,
      description:
        'Viết Route Handlers cho tài nguyên khóa học (CRUD) với Next.js: kiểm tra dữ liệu bằng Zod, trả mã trạng thái đúng chuẩn, xác thực JWT và chỉ cho giảng viên sở hữu khóa được sửa/xóa. Kèm bộ request Postman và giải thích các mã lỗi.',
    },
  ],
  tasks: ['Phác thảo giao diện trên Figma', 'Dựng khung dự án Next.js + Prisma', 'Làm trang danh mục và chi tiết khóa học', 'Viết API đăng nhập JWT', 'Viết test cho API khóa học', 'Triển khai lên Vercel và Railway'],
  chat: [
    'Mọi người dùng Tailwind hay CSS module cho bài 1 vậy?',
    'Mình dùng Tailwind, làm grid responsive nhanh lắm.',
    'Sao useEffect của mình gọi API 2 lần vậy ta?',
    'Do StrictMode ở môi trường dev đó, build production là hết.',
    'Bài 2 có cần làm refresh token không mọi người?',
    'Thầy bảo access token là đủ, refresh token là điểm cộng.',
    'Mình bị lỗi CORS khi gọi API từ localhost:3000 sang 4000.',
    'Thêm origin localhost:3000 vào cấu hình CORS phía server là được.',
    'Deploy Vercel bị lỗi thiếu DATABASE_URL, nhớ thêm biến môi trường nha.',
    'Tối nay ai rảnh review code nhánh feature/auth giúp mình với.',
  ],
};
