import { gaugeArc, linePath, polarPoint, radarPolygon } from '@/components/charts/geometry';
import { initials } from '@/components/ui/Avatar';
import { clampPercent } from '@/components/ui/Progress';
import { isOffline } from '@/components/ui/OfflineBanner';
import { buildUrl, unwrapEnvelope } from '@/lib/api/client';
import { ApiError, classifyAuthFailure, errorMessage, lockReasonOf, SESSION_EXPIRED_MESSAGE } from '@/lib/api/errors';
import { homeHref, isPendingInstructor, roleGroup } from '@/lib/roles';
import { mockQuery } from '@/mocks/runtime';
import { useDevStore } from '@/stores/dev';
import { usePrefs } from '@/stores/prefs';
import { resolveScheme } from '@/theme/ThemeProvider';
import { cssVariables, hexToRgbTriplet, palettes } from '@/theme/tokens';

describe('design tokens', () => {
  it('converts hex colours to rgb triplets for Tailwind alpha support', () => {
    expect(hexToRgbTriplet('#4F46E5')).toBe('79 70 229');
    expect(hexToRgbTriplet('#fff')).toBe('255 255 255');
  });

  it('exposes every palette token as a CSS variable in both schemes', () => {
    const light = cssVariables('light');
    const dark = cssVariables('dark');
    expect(Object.keys(light)).toHaveLength(Object.keys(palettes.light).length);
    expect(light['--c-bg']).toBe('248 250 252');
    expect(dark['--c-bg']).toBe('11 17 32');
    // Bảng màu sáng khớp Tailwind của web: nền slate-50, chữ slate-900, brand-600.
    expect(palettes.light).toMatchObject({ bg: '#F8FAFC', fg: '#0F172A', primary: '#4F46E5', border: '#E2E8F0' });
  });

  it('defaults to the light theme like the web app', () => {
    expect(usePrefs.getState().theme).toBe('light');
  });

  it('follows the system scheme unless the user picked one', () => {
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', null)).toBe('light');
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
  });
});

describe('api helpers', () => {
  it('builds URLs and skips empty query values', () => {
    expect(buildUrl('http://h/api', '/courses', { search: 'web dev', level: '', page: 2, x: undefined })).toBe('http://h/api/courses?search=web%20dev&page=2');
    expect(buildUrl('http://h/api', 'a?x=1', { y: 2 })).toBe('http://h/api/a?x=1&y=2');
  });

  it('unwraps the backend success envelope', () => {
    expect(unwrapEnvelope({ success: true, data: { id: 1 } })).toEqual({ id: 1 });
    expect(unwrapEnvelope({ items: [] })).toEqual({ items: [] });
  });

  it('classifies session expiry and account locks across services', () => {
    expect(classifyAuthFailure(403, { message: SESSION_EXPIRED_MESSAGE })).toBe('EXPIRED');
    expect(classifyAuthFailure(401, { message: 'Không có token xác thực. Vui lòng đăng nhập.' })).toBe('EXPIRED');
    expect(classifyAuthFailure(403, { code: 'ACCOUNT_LOCKED', message: 'x' })).toBe('LOCKED');
    expect(classifyAuthFailure(403, { message: 'Tài khoản của bạn đã bị khóa' })).toBe('LOCKED');
    expect(classifyAuthFailure(403, { message: 'Bạn không có quyền truy cập.' })).toBeNull();
    expect(classifyAuthFailure(423, { message: 'locked during quiz' })).toBeNull();
  });

  it('prefers the server lock reason and has a friendly fallback', () => {
    expect(lockReasonOf({ lock_reason: 'Vi phạm quy chế thi' })).toBe('Vi phạm quy chế thi');
    expect(lockReasonOf({})).toMatch(/Quản trị viên/);
  });

  it('turns errors into messages that offer a way forward', () => {
    expect(errorMessage(new ApiError('x', 0))).toMatch(/Kiểm tra mạng/);
    expect(errorMessage(new ApiError('Sai mật khẩu', 401))).toBe('Sai mật khẩu');
    expect(errorMessage(new ApiError('boom', 500))).toMatch(/thử lại/);
    expect(errorMessage('weird')).toMatch(/thử lại/);
  });
});

describe('roles', () => {
  it('routes each role to its own tab group', () => {
    expect(roleGroup('STUDENT')).toBe('(student)');
    expect(homeHref('INSTRUCTOR')).toBe('/(instructor)/(tabs)');
    expect(homeHref('ADMIN')).toBe('/(admin)/(tabs)');
  });

  it('detects instructors waiting for approval', () => {
    expect(isPendingInstructor({ role: 'INSTRUCTOR', instructor_status: 'PENDING' })).toBe(true);
    expect(isPendingInstructor({ role: 'INSTRUCTOR', instructor_status: 'APPROVED' })).toBe(false);
    expect(isPendingInstructor({ role: 'STUDENT', instructor_status: 'PENDING' })).toBe(false);
  });
});

describe('ui helpers', () => {
  it('derives initials from Vietnamese names', () => {
    expect(initials('Nguyễn Văn An')).toBe('NA');
    expect(initials('  ')).toBe('?');
    expect(initials('Tiệp')).toBe('T');
  });

  it('clamps percentages', () => {
    expect(clampPercent(140)).toBe(100);
    expect(clampPercent(-3)).toBe(0);
    expect(clampPercent(Number.NaN)).toBe(0);
  });

  it('treats unknown network state as online', () => {
    expect(isOffline({ isConnected: false })).toBe(true);
    expect(isOffline({ isConnected: true, isInternetReachable: false })).toBe(true);
    expect(isOffline({ isConnected: null, isInternetReachable: null })).toBe(false);
  });
});

describe('chart geometry', () => {
  it('starts radar axes at 12 o’clock', () => {
    const p = polarPoint(0, 4, 10, 50);
    expect(p.x).toBeCloseTo(50);
    expect(p.y).toBeCloseTo(40);
    expect(radarPolygon([1, 1, 1, 1], 10, 50).split(' ')).toHaveLength(4);
  });

  it('scales line charts to the tallest value', () => {
    expect(linePath([0, 10], 100, 50)).toBe('M0.0 50.0 L100.0 0.0');
    expect(linePath([], 100, 50)).toBe('');
  });

  it('draws the gauge as a half circle', () => {
    expect(gaugeArc(100, 10, 50, 50)).toBe('M40.0 50.0 A10 10 0 0 1 60.0 50.0');
    expect(gaugeArc(0, 10, 50, 50)).toBe('M40.0 50.0 A10 10 0 0 1 40.0 50.0');
  });
});

describe('mock runtime scenarios', () => {
  afterEach(() => useDevStore.getState().setScenario('normal'));

  it('returns a deep copy of fixtures', async () => {
    const source = { list: [1] };
    const result = await mockQuery(() => source);
    result.list.push(2);
    expect(source.list).toEqual([1]);
  });

  it('serves empty data and errors on demand', async () => {
    useDevStore.getState().setScenario('empty');
    await expect(mockQuery(() => [1, 2], () => [])).resolves.toEqual([]);
    useDevStore.getState().setScenario('error');
    await expect(mockQuery(() => [1])).rejects.toBeInstanceOf(ApiError);
  });
});
