import { parseVnDate, toVnDate, validateBirthDate, validatePhone } from '@/lib/validation';
import { mockStudent } from '@/mocks/users';
import { authService } from '@/services/auth';
import { uploadsService } from '@/services/uploads';
import { useAuth } from '@/stores/auth';

describe('profile validation', () => {
  it('accepts Vietnamese phone numbers with spacing', () => {
    expect(validatePhone('')).toBeNull();
    expect(validatePhone('0901 234 567')).toBeNull();
    expect(validatePhone('+84901234567')).toBeNull();
    expect(validatePhone('12345')).toMatch(/10 chữ số/);
  });

  it('round-trips dd/mm/yyyy dates and rejects impossible ones', () => {
    expect(parseVnDate('12/05/2004')).toBe('2004-05-12');
    expect(parseVnDate('1/2/2004')).toBe('2004-02-01');
    expect(parseVnDate('31/02/2004')).toBeNull();
    expect(parseVnDate('2004-05-12')).toBeNull();
    expect(toVnDate('2004-05-12T00:00:00.000Z')).toBe('12/05/2004');
    expect(toVnDate(null)).toBe('');
  });

  it('checks a plausible birth date', () => {
    const now = new Date('2026-10-26');
    expect(validateBirthDate('', now)).toBeNull();
    expect(validateBirthDate('12/05/2004', now)).toBeNull();
    expect(validateBirthDate('12/05/2024', now)).toBe('Ngày sinh chưa hợp lệ.');
    expect(validateBirthDate('12-05-2004', now)).toMatch(/ngày\/tháng\/năm/);
  });
});

describe('account services (mock API)', () => {
  beforeEach(() => useAuth.setState({ status: 'signedIn', user: mockStudent, accessToken: 'a', refreshToken: 'r' }));

  it('rejects a wrong or unchanged password', async () => {
    await expect(authService.changePassword('short', 'Moi@12345')).rejects.toMatchObject({ status: 400 });
    await expect(authService.changePassword('Cu@123456', 'Cu@123456')).rejects.toThrow(/khác mật khẩu hiện tại/);
    await expect(authService.changePassword('Cu@123456', 'Moi@12345')).resolves.toBe(true);
  });

  it('changes email after OTP and keeps the session', async () => {
    await expect(authService.sendChangeEmailOtp('sinhvien@lms.edu.vn')).rejects.toThrow(/khác email hiện tại/);
    await expect(authService.sendChangeEmailOtp('Moi@IUH.edu.vn')).resolves.toMatch(/moi@iuh.edu.vn/);
    await expect(authService.verifyChangeEmail('moi@iuh.edu.vn', '000000')).rejects.toMatchObject({ status: 400 });
    const session = await authService.verifyChangeEmail('Moi@IUH.edu.vn', '123456');
    expect(session.user).toMatchObject({ id: mockStudent.id, email: 'moi@iuh.edu.vn' });
    expect(session.accessToken).toBe('a');
  });

  it('updates the avatar and only accepts images', async () => {
    await expect(uploadsService.uploadImage({ uri: 'file:///a.pdf', name: 'a.pdf', mimeType: 'application/pdf' }, 'avatars')).rejects.toThrow(/không phải hình ảnh/);
    const url = await uploadsService.uploadImage({ uri: 'file:///me.jpg', name: 'me.jpg', mimeType: 'image/jpeg' }, 'avatars');
    const user = await authService.updateProfile({ avatar_url: url, phone: '0901234567' });
    expect(user).toMatchObject({ avatar_url: 'file:///me.jpg', phone: '0901234567', full_name: mockStudent.full_name });
  });
});
