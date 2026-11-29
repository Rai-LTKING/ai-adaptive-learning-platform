/**
 * Khởi chạy toàn bộ cây Expo Router ở chế độ mock (như trên Expo Go) cho từng vai trò và mở các màn chính:
 * bắt lỗi render, route sai tên, provider thiếu… trước khi thử trên điện thoại.
 */
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { realtime } from '@/lib/realtime';
import { mockAdmin, mockInstructor, mockStudent } from '@/mocks/users';
import { useAuth } from '@/stores/auth';
import type { User } from '@/types/auth';

jest.mock('expo-font', () => ({ useFonts: () => [true, null], isLoaded: () => true, loadAsync: async () => undefined }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-screen-capture', () => ({ preventScreenCaptureAsync: async () => undefined, allowScreenCaptureAsync: async () => undefined }));

jest.setTimeout(180_000);

async function boot(user: User, initialUrl = '/') {
  useAuth.setState({ status: 'booting', user: null, accessToken: null, refreshToken: null, notice: null, firstLogin: null });
  await SecureStore.setItemAsync('smartlms.session', JSON.stringify({ user, accessToken: `mock-access-${user.id}`, refreshToken: `mock-refresh-${user.id}` }));
  return renderRouter('./src/app', { initialUrl });
}

async function visit(path: string, expected: string | RegExp) {
  await act(async () => {
    router.push(path as never);
  });
  expect(await screen.findByText(expected, {}, { timeout: 20_000 })).toBeTruthy();
}

afterEach(() => {
  realtime.disconnect();
});

describe('Expo Router app (mock mode)', () => {
  it('starts as a student and opens every student area', async () => {
    await boot(mockStudent);
    expect(await screen.findByText('Việc nên làm tiếp', {}, { timeout: 20_000 })).toBeTruthy();
    await visit('/assignment/a-1', 'Xây dựng REST API');
    await visit('/chat/cv-vy', 'Nhớ thêm tài liệu Postman nữa nha');
    await visit('/workspace/w-1', 'Mình nhận phần giao diện đăng nhập');
    await visit('/grades', 'Bảng điểm');
    await visit('/learning-analytics', 'Theo khóa học');
    await visit('/flashcards?courseId=c-web', 'Ôn thẻ ghi nhớ');
    await visit('/account/password', 'Mật khẩu hiện tại');
  });

  it('starts as an instructor with overview, grading and risk screens', async () => {
    await boot(mockInstructor);
    expect(await screen.findByText('Thao tác nhanh', {}, { timeout: 20_000 })).toBeTruthy();
    await visit('/manage/course/c-web', 'AI Tutor cho khóa học');
    // Danh sách học viên của khóa: chạm một học viên → trang nguy cơ & can thiệp của học viên đó.
    await fireEvent.press(screen.getByRole('tab', { name: /Học viên/ }));
    const students = await screen.findAllByLabelText(/xem nguy cơ và can thiệp/, {}, { timeout: 20_000 });
    await fireEvent.press(students[0]);
    expect(await screen.findByText('Nhật ký can thiệp', {}, { timeout: 20_000 })).toBeTruthy();
    expect(screen.getByText('Số ngày có học')).toBeTruthy();
    await visit('/manage/assignment/a-1', /Đã chấm \d+\/\d+ bài nộp/);
    await visit('/manage/risk/c-web/u-sv-4', 'Lý do chính');
    await visit('/manage/quiz/c-web-q2', 'Chấm câu tự luận & nộp tệp');
    await visit('/manage/event/new', 'Tạo lịch học');
    await visit('/schedule', 'Lịch dạy');
  });

  it('starts as an admin with overview, moderation and AI usage', async () => {
    await boot(mockAdmin);
    expect(await screen.findByText('Sức khỏe dịch vụ', {}, { timeout: 20_000 })).toBeTruthy();
    expect(await screen.findByText('Thao tác quản trị', {}, { timeout: 20_000 })).toBeTruthy();
    await visit('/(admin)/(tabs)/users', 'Quản trị người dùng');
    await visit('/manage/user/u-sv-6', 'LÝ DO KHÓA');
    await visit('/(admin)/(tabs)/ai-usage', 'Hạn mức mỗi người / ngày');
    await visit('/(admin)/(tabs)/catalog', 'Thêm danh mục');
  });
});
