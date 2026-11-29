import { filterUsers } from '@/lib/admin';
import { conversationSearch } from '@/lib/chat';
import { foldVietnamese, matchesSearch } from '@/lib/search';

describe('accent-insensitive search', () => {
  it('folds Vietnamese letters, case and spacing', () => {
    expect(foldVietnamese('  Trí Tuệ   Nhân Tạo ')).toBe('tri tue nhan tao');
    expect(foldVietnamese('Đặng Thị Ưng')).toBe('dang thi ung');
    // Chữ gõ kiểu tổ hợp (e + dấu sắc rời) cũng bỏ dấu được.
    expect(foldVietnamese('Tiéng Viẹt')).toBe('tieng viet');
  });

  it('matches without accents and with an empty query', () => {
    expect(matchesSearch(['Trí Tuệ Nhân Tạo, RAG & Học Tập Thích Ứng', 'AI4012'], 'tri tue')).toBe(true);
    expect(matchesSearch(['Lập trình Python'], 'ai4012')).toBe(false);
    expect(matchesSearch(['x'], '  ')).toBe(true);
  });

  it('is used by the admin user list and the inbox', () => {
    const users = [{ full_name: 'Hồ Minh Trí', email: 'tri@lms.edu.vn', student_code: '23110021', instructor_code: null, role: 'STUDENT', is_locked: false, instructor_status: null }];
    expect(filterUsers(users as never[], { q: 'ho minh tri' })).toHaveLength(1);
    const chats = [{ title: null, otherUser: { id: 'u', full_name: 'Đỗ Văn Đạt' } }];
    expect(conversationSearch(chats as never[], 'do van dat')).toHaveLength(1);
  });
});
