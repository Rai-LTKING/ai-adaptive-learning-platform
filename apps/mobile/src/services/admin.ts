import { aiApi, analyticsApi, lmsApi } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { interpretHealth, serviceOrigin } from '@/lib/admin';
import { config } from '@/lib/config';
import * as adb from '@/mocks/admin';
import * as db from '@/mocks/data';
import { mockId, mockMutation, mockQuery, wait } from '@/mocks/runtime';
import { useAuth } from '@/stores/auth';
import type { AdminOverview, AdminUser, AiLimits, AiStats, ServiceHealth, ServiceKey } from '@/types/admin';
import type { Category, Course, CourseStatus } from '@/types/domain';

const findUser = (id: string) => {
  const user = adb.users.find((u) => u.id === id);
  if (!user) throw new ApiError('Không tìm thấy người dùng này.', 404);
  return user;
};

const notSelf = (id: string, action: string) => {
  if (id === useAuth.getState().user?.id) throw new ApiError(`Bạn không thể tự ${action} tài khoản Quản trị viên của chính mình.`, 400);
};

/** Quản lý tài khoản (lms-api `/auth/users`, `/auth/instructors`, `/auth/admin/students`). */
export const usersAdminService = {
  list: async (): Promise<AdminUser[]> => {
    if (config.useMock) return mockQuery(() => adb.users, () => []);
    return (await lmsApi.get<{ users: AdminUser[] }>('/auth/users')).users;
  },
  lock: async (id: string, reason: string) => {
    if (config.useMock) return mockMutation(() => (notSelf(id, 'khóa'), Object.assign(findUser(id), { is_locked: true, lock_reason: reason.trim() })));
    return lmsApi.put(`/auth/users/${id}/lock`, { reason: reason.trim() });
  },
  unlock: async (id: string) => {
    if (config.useMock) return mockMutation(() => Object.assign(findUser(id), { is_locked: false, lock_reason: null }));
    return lmsApi.put(`/auth/users/${id}/unlock`);
  },
  remove: async (id: string) => {
    if (config.useMock) {
      return mockMutation(() => {
        notSelf(id, 'xóa');
        const index = adb.users.findIndex((u) => u.id === id);
        if (index < 0) throw new ApiError('Không tìm thấy người dùng này.', 404);
        adb.users.splice(index, 1);
      });
    }
    return lmsApi.del(`/auth/users/${id}`);
  },
  /** Đặt lại mật khẩu sinh viên về mặc định, bắt đổi ở lần đăng nhập sau. */
  resetStudentPassword: async (id: string): Promise<string> => {
    if (config.useMock) {
      return mockMutation(() => {
        const user = findUser(id);
        Object.assign(user, { must_change_password: true });
        return `Đã đặt lại mật khẩu cho "${user.full_name}" về mặc định (123456789). Sinh viên phải đổi ở lần đăng nhập tiếp theo.`;
      });
    }
    const raw = await lmsApi.post<{ message?: string } | null>(`/auth/admin/students/${id}/reset-password`);
    return raw?.message ?? 'Đã đặt lại mật khẩu sinh viên.';
  },
  approve: async (id: string) => {
    if (config.useMock) return mockMutation(() => Object.assign(findUser(id), { instructor_status: 'APPROVED', instructor_code: `GV${Date.now().toString().slice(-6)}` }));
    return lmsApi.put(`/auth/instructors/${id}/approve`);
  },
  reject: async (id: string) => {
    if (config.useMock) return mockMutation(() => Object.assign(findUser(id), { instructor_status: 'REJECTED' }));
    return lmsApi.put(`/auth/instructors/${id}/reject`);
  },
};

/** Danh mục & khóa học toàn hệ thống. */
export const catalogAdminService = {
  categories: async (): Promise<Category[]> => {
    if (config.useMock) return mockQuery(() => db.categories, () => []);
    return (await lmsApi.get<{ categories: Category[] }>('/categories')).categories;
  },
  createCategory: async (input: { name: string; description?: string }): Promise<Category> => {
    if (config.useMock) {
      return mockMutation(() => {
        if (db.categories.some((c) => c.name.toLowerCase() === input.name.trim().toLowerCase())) throw new ApiError('Danh mục đã tồn tại.', 409);
        const category: Category = { id: mockId('cat'), name: input.name.trim(), slug: slugify(input.name), description: input.description?.trim() || null, _count: { courses: 0 } };
        db.categories.push(category);
        return category;
      });
    }
    return (await lmsApi.post<{ category: Category }>('/categories', { name: input.name.trim(), slug: slugify(input.name), description: input.description?.trim() })).category;
  },
  updateCategory: async (id: string, input: { name: string; description?: string }): Promise<Category> => {
    if (config.useMock) {
      return mockMutation(() => {
        const category = db.categories.find((c) => c.id === id);
        if (!category) throw new ApiError('Không tìm thấy danh mục.', 404);
        return Object.assign(category, { name: input.name.trim(), slug: slugify(input.name), description: input.description?.trim() || null });
      });
    }
    return (await lmsApi.put<{ category: Category }>(`/categories/${id}`, { name: input.name.trim(), slug: slugify(input.name), description: input.description?.trim() })).category;
  },
  deleteCategory: async (id: string) => {
    if (config.useMock) {
      return mockMutation(() => {
        const category = db.categories.find((c) => c.id === id);
        if (category?._count?.courses) throw new ApiError('Danh mục còn khóa học, hãy chuyển khóa học sang danh mục khác trước.', 409);
        const index = db.categories.findIndex((c) => c.id === id);
        if (index >= 0) db.categories.splice(index, 1);
      });
    }
    return lmsApi.del(`/categories/${id}`);
  },
  courses: async (status: CourseStatus): Promise<Course[]> => {
    if (config.useMock) return mockQuery(() => db.courses.filter((c) => c.status === status), () => []);
    return (await lmsApi.get<{ courses: Course[] }>('/courses', { query: { status } })).courses;
  },
  setCourseStatus: async (id: string, status: CourseStatus) => {
    if (config.useMock) {
      return mockMutation(() => {
        const course = db.courses.find((c) => c.id === id);
        if (!course) throw new ApiError('Khóa học không tồn tại.', 404);
        course.status = status;
        return course;
      });
    }
    return lmsApi.put(`/courses/${id}`, { status });
  },
};

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const systemAdminService = {
  overview: async (): Promise<AdminOverview> => {
    if (config.useMock) return mockQuery(adb.overview);
    return analyticsApi.get<AdminOverview>('/admin/overview');
  },
  aiStats: async (days: number): Promise<AiStats> => {
    if (config.useMock) return mockQuery(() => adb.aiStats(days));
    return aiApi.get<AiStats>('/admin/stats', { query: { days } });
  },
  saveLimits: async (limits: AiLimits): Promise<AiLimits> => {
    if (config.useMock) return mockMutation(() => Object.assign(adb.limits, limits));
    return (await aiApi.put<{ limits: AiLimits }>('/admin/settings', limits)).limits;
  },
  /** Ping `/health` từng dịch vụ (không có endpoint gom) — 4 giây thì coi là không phản hồi. */
  health: async (): Promise<ServiceHealth[]> => {
    const targets: { key: ServiceKey; name: string; url: string }[] = [
      { key: 'lms', name: 'LMS & Xác thực', url: `${config.apiUrl}/health` },
      { key: 'collab', name: 'Cộng tác (chat, nhóm)', url: `${serviceOrigin(config.collabUrl)}/health` },
      { key: 'analytics', name: 'Phân tích học tập', url: `${serviceOrigin(config.analyticsUrl)}/health` },
      { key: 'ai', name: 'AI (Tutor, sinh nội dung)', url: `${serviceOrigin(config.aiUrl)}/health` },
    ];
    if (config.useMock) {
      await wait(400);
      return targets.map((t, i) => ({ key: t.key, name: t.name, ok: t.key !== 'ai', status: t.key === 'ai' ? 'Suy giảm' : 'Hoạt động', latencyMs: 40 + i * 25, detail: t.key === 'ai' ? 'qdrant: unavailable (mô phỏng)' : undefined }));
    }
    return Promise.all(
      targets.map(async (t) => {
        const started = Date.now();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        try {
          const res = await fetch(t.url, { signal: controller.signal });
          const verdict = interpretHealth(await res.json().catch(() => ({})));
          return { key: t.key, name: t.name, ok: res.ok && verdict.ok, status: res.ok ? verdict.status : `Lỗi ${res.status}`, latencyMs: Date.now() - started, detail: verdict.detail };
        } catch {
          return { key: t.key, name: t.name, ok: false, status: 'Không phản hồi', latencyMs: null };
        } finally {
          clearTimeout(timer);
        }
      }),
    );
  },
};
