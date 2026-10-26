import { callsPerDay, canModerate, compactNumber, countByStatus, featureLabel, filterUsers, interpretHealth, percent, serviceOrigin, userStatus, validateLimits, validateLockReason } from '@/lib/admin';
import * as adb from '@/mocks/admin';
import { mockAdmin } from '@/mocks/users';
import { catalogAdminService, slugify, systemAdminService, usersAdminService } from '@/services/admin';
import { useAuth } from '@/stores/auth';

describe('user administration helpers', () => {
  it('derives account status, locked first', () => {
    expect(userStatus({ is_locked: true, role: 'INSTRUCTOR', instructor_status: 'PENDING' })).toBe('LOCKED');
    expect(userStatus({ is_locked: false, role: 'INSTRUCTOR', instructor_status: 'PENDING' })).toBe('PENDING');
    expect(userStatus({ is_locked: false, role: 'STUDENT', instructor_status: null })).toBe('ACTIVE');
  });

  it('filters by text, role and status', () => {
    expect(filterUsers(adb.users, { q: '22690', role: 'STUDENT' }).map((u) => u.student_code)).toEqual(['22690001', '22690456']);
    expect(filterUsers(adb.users, { status: 'PENDING' }).map((u) => u.full_name)).toEqual(['ThS. Phạm Quốc Bảo', 'TS. Trần Mỹ Hạnh']);
    expect(filterUsers(adb.users, { status: 'LOCKED' })).toHaveLength(1);
    expect(countByStatus(adb.users)).toMatchObject({ PENDING: 2, LOCKED: 1 });
  });

  it('requires a lock reason and blocks self-moderation', () => {
    expect(validateLockReason('abc')).toMatch(/ít nhất 5 ký tự/);
    expect(validateLockReason('Vi phạm quy chế thi')).toBeNull();
    expect(canModerate({ id: 'a' }, 'a')).toBe(false);
    expect(canModerate({ id: 'b' }, 'a')).toBe(true);
  });
});

describe('AI & health helpers', () => {
  it('aggregates daily calls across features', () => {
    expect(callsPerDay([
      { day: '2026-10-25', feature: 'TUTOR', calls: 3, errors: 1 },
      { day: '2026-10-24', feature: 'SEARCH', calls: 2, errors: 0 },
      { day: '2026-10-25', feature: 'SEARCH', calls: 4, errors: 0 },
    ])).toEqual([
      { day: '2026-10-24', calls: 2, errors: 0 },
      { day: '2026-10-25', calls: 7, errors: 1 },
    ]);
  });

  it('formats numbers, rates and feature names in Vietnamese', () => {
    expect(compactNumber(5_390_000)).toBe('5,4 tr');
    expect(compactNumber(12_345)).toBe('12,3 N');
    expect(percent(0.0771)).toBe('7,7%');
    expect(percent(null)).toBe('—');
    expect(featureLabel('GEN_NOTES')).toBe('Ghi chú AI');
    expect(featureLabel('NEW_THING')).toBe('New thing');
  });

  it('validates daily AI limits', () => {
    expect(validateLimits({ tutor: '30', generate: '5' }).values).toEqual({ tutor_daily_limit: 30, generate_daily_limit: 5 });
    expect(validateLimits({ tutor: '0', generate: 'abc' }).errors).toEqual({ tutor: 'Từ 1 đến 1000 câu/ngày.', generate: 'Từ 1 đến 200 lượt/ngày.' });
  });

  it('reads each service health format', () => {
    expect(serviceOrigin('http://10.0.2.2:5003/api/analytics')).toBe('http://10.0.2.2:5003');
    expect(interpretHealth({ status: 'healthy', service: 'LMS' })).toEqual({ ok: true, status: 'Hoạt động', detail: undefined });
    expect(interpretHealth({ status: 'degraded', database: 'ok', qdrant: 'unavailable' })).toEqual({ ok: false, status: 'Suy giảm', detail: 'qdrant: unavailable' });
    expect(interpretHealth(null).ok).toBe(false);
  });

  it('slugifies Vietnamese category names', () => {
    expect(slugify('Trí tuệ nhân tạo & Dữ liệu')).toBe('tri-tue-nhan-tao-du-lieu');
    expect(slugify('Đồ họa')).toBe('do-hoa');
  });
});

describe('admin services (mock API)', () => {
  beforeEach(() => useAuth.setState({ status: 'signedIn', user: mockAdmin, accessToken: 'a', refreshToken: 'r' }));

  it('locks, unlocks and refuses to lock the current admin', async () => {
    await expect(usersAdminService.lock(mockAdmin.id, 'Thử khóa chính mình')).rejects.toMatchObject({ status: 400 });
    await usersAdminService.lock('u-sv-7', 'Spam diễn đàn lớp học');
    expect(adb.users.find((u) => u.id === 'u-sv-7')).toMatchObject({ is_locked: true, lock_reason: 'Spam diễn đàn lớp học' });
    await usersAdminService.unlock('u-sv-7');
    expect(adb.users.find((u) => u.id === 'u-sv-7')?.is_locked).toBe(false);
  });

  it('approves pending instructors and resets student passwords', async () => {
    await usersAdminService.approve('u-instructor-new2');
    expect(userStatus(adb.users.find((u) => u.id === 'u-instructor-new2')!)).toBe('ACTIVE');
    await expect(usersAdminService.resetStudentPassword('u-sv-2')).resolves.toMatch(/123456789/);
    expect(adb.users.find((u) => u.id === 'u-sv-2')?.must_change_password).toBe(true);
  });

  it('manages categories and protects non-empty ones', async () => {
    const created = await catalogAdminService.createCategory({ name: 'Trí tuệ nhân tạo' });
    expect(created.slug).toBe('tri-tue-nhan-tao');
    await expect(catalogAdminService.createCategory({ name: 'trí tuệ nhân tạo' })).rejects.toMatchObject({ status: 409 });
    await expect(catalogAdminService.deleteCategory('cat-web')).rejects.toMatchObject({ status: 409 });
    await catalogAdminService.deleteCategory(created.id);
    expect((await catalogAdminService.categories()).some((c) => c.id === created.id)).toBe(false);
  });

  it('scales AI stats by range and saves limits', async () => {
    const week = await systemAdminService.aiStats(7);
    const month = await systemAdminService.aiStats(30);
    expect(month.summary.calls).toBeGreaterThan(week.summary.calls);
    expect(week.daily.length).toBe(7 * 3);
    await systemAdminService.saveLimits({ tutor_daily_limit: 25, generate_daily_limit: 8 });
    expect((await systemAdminService.aiStats(7)).limits).toEqual({ tutor_daily_limit: 25, generate_daily_limit: 8 });
  });
});
