'use client';

import React, { useState, useEffect } from 'react';
import { fetchApi } from '../lib/api';
import {
  FolderTree,
  Plus,
  Search,
  BookOpen,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  X,
  Layers,
  Sparkles,
  ExternalLink
} from 'lucide-react';

export interface CategoryItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  _count?: {
    courses: number;
  };
}

export default function CategoryManagementView() {
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Modal Create / Edit
  const [showModal, setShowModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryItem | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [isCustomSlug, setIsCustomSlug] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  // Delete confirm
  const [deleteConfirmCat, setDeleteConfirmCat] = useState<CategoryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchCategories = async () => {
    setLoading(true);
    try {
      const res = await fetchApi('/categories');
      if (res.success && res.data?.categories) {
        setCategories(res.data.categories);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Không thể tải danh sách danh mục.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const generateSlug = (val: string) => {
    return val
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setName(val);
    if (!isCustomSlug && !editingCategory) {
      setSlug(generateSlug(val));
    }
  };

  const openCreateModal = () => {
    setEditingCategory(null);
    setName('');
    setSlug('');
    setDescription('');
    setIsCustomSlug(false);
    setModalError('');
    setShowModal(true);
  };

  const openEditModal = (cat: CategoryItem) => {
    setEditingCategory(cat);
    setName(cat.name);
    setSlug(cat.slug);
    setDescription(cat.description || '');
    setIsCustomSlug(true);
    setModalError('');
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');

    if (!name.trim() || name.trim().length < 2) {
      setModalError('Tên danh mục phải có tối thiểu 2 ký tự.');
      return;
    }

    const finalSlug = slug.trim() || generateSlug(name.trim());
    if (!finalSlug) {
      setModalError('Đường dẫn (slug) không được để trống.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingCategory) {
        // Update
        const res = await fetchApi(`/categories/${editingCategory.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: name.trim(),
            slug: finalSlug,
            description: description.trim() || null,
          }),
        });
        if (res.success) {
          setSuccessMsg(`Đã cập nhật danh mục "${name.trim()}" thành công!`);
          setShowModal(false);
          await fetchCategories();
        }
      } else {
        // Create
        const res = await fetchApi('/categories', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            slug: finalSlug,
            description: description.trim() || null,
          }),
        });
        if (res.success) {
          setSuccessMsg(`Đã tạo danh mục mới "${name.trim()}" thành công!`);
          setShowModal(false);
          await fetchCategories();
        }
      }
    } catch (err: any) {
      setModalError(err.message || 'Thao tác thất bại, vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteConfirmCat) return;
    setDeleting(true);
    try {
      const res = await fetchApi(`/categories/${deleteConfirmCat.id}`, {
        method: 'DELETE',
      });
      if (res.success) {
        setSuccessMsg(`Đã xóa danh mục "${deleteConfirmCat.name}" thành công!`);
        setDeleteConfirmCat(null);
        await fetchCategories();
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Không thể xóa danh mục này.');
      setDeleteConfirmCat(null);
    } finally {
      setDeleting(false);
    }
  };

  const filteredCategories = categories.filter((c) => {
    const q = search.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.slug.toLowerCase().includes(q) ||
      (c.description && c.description.toLowerCase().includes(q))
    );
  });

  const totalCourses = categories.reduce((acc, c) => acc + (c._count?.courses || 0), 0);

  return (
    <div className="space-y-6">
      {/* Alert Banners */}
      {successMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between shadow-sm animate-in fade-in">
          <div className="flex items-center gap-2 font-bold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            {successMsg}
          </div>
          <button onClick={() => setSuccessMsg('')} className="text-emerald-600 hover:text-emerald-800 font-black">
            ✕
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center justify-between shadow-sm animate-in fade-in">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0" />
            {errorMsg}
          </div>
          <button onClick={() => setErrorMsg('')} className="text-red-500 hover:text-red-700 font-black">
            ✕
          </button>
        </div>
      )}

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-black uppercase tracking-wider text-slate-500">Tổng Số Danh Mục</p>
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
              <FolderTree className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-slate-900 mt-2">{categories.length}</div>
          <p className="text-[11px] text-slate-500 mt-1">Danh mục chuyên ngành chuẩn hóa</p>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-black uppercase tracking-wider text-slate-500">Khóa Học Đã Phân Loại</p>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
              <BookOpen className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-slate-900 mt-2">{totalCourses}</div>
          <p className="text-[11px] text-slate-500 mt-1">Gắn kết chặt chẽ trong hệ thống</p>
        </div>

        <div className="p-5 rounded-2xl bg-gradient-to-br from-purple-900 to-indigo-900 text-white shadow-md">
          <div className="flex items-center justify-between">
            <p className="text-xs font-black uppercase tracking-wider text-purple-200">Chuẩn Hóa Đào Tạo</p>
            <Sparkles className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-sm font-bold text-white mt-2 leading-relaxed">
            Admin độc quyền quản lý danh mục để đảm bảo dữ liệu khóa học chuẩn mực.
          </div>
          <p className="text-[10px] text-purple-200 mt-1">Giảng viên chỉ việc chọn khi tạo môn</p>
        </div>
      </div>

      {/* Action Toolbar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Tìm theo tên hoặc slug danh mục..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <button
            onClick={fetchCategories}
            disabled={loading}
            className="p-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-slate-700 transition-all text-xs font-bold"
            title="Làm mới"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md shadow-purple-500/20 transition-all"
          >
            <Plus className="w-4 h-4" />
            + Thêm Danh Mục Mới
          </button>
        </div>
      </div>

      {/* Categories Cards / Table */}
      {loading ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200">
          <div className="animate-spin rounded-full h-8 w-8 border-4 border-purple-600 border-t-transparent mx-auto mb-3" />
          <p className="text-xs text-slate-500 font-bold">Đang tải danh sách danh mục...</p>
        </div>
      ) : filteredCategories.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200">
          <FolderTree className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-sm font-black text-slate-700">Không tìm thấy danh mục nào</h3>
          <p className="text-xs text-slate-400 mt-1">Thử thay đổi từ khóa tìm kiếm hoặc bấm nút "+ Thêm Danh Mục Mới".</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCategories.map((cat) => (
            <div
              key={cat.id}
              className="bg-white border border-slate-200 hover:border-purple-300 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between group"
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-2.5">
                  <div className="w-9 h-9 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center text-purple-700 font-bold flex-shrink-0 group-hover:scale-105 transition-transform">
                    <Layers className="w-4 h-4" />
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-blue-50 text-blue-700 border border-blue-100 flex items-center gap-1">
                    <BookOpen className="w-3 h-3" />
                    {cat._count?.courses || 0} khóa học
                  </span>
                </div>

                <h3 className="text-sm font-black text-slate-900 group-hover:text-purple-600 transition-colors">
                  {cat.name}
                </h3>

                <div className="mt-1">
                  <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-[10px] font-mono text-slate-600">
                    /{cat.slug}
                  </span>
                </div>

                <p className="text-xs text-slate-500 mt-2.5 line-clamp-3 leading-relaxed">
                  {cat.description || 'Chưa có mô tả chi tiết cho danh mục này.'}
                </p>
              </div>

              <div className="flex items-center justify-end gap-1.5 mt-5 pt-3 border-t border-slate-100">
                <button
                  onClick={() => openEditModal(cat)}
                  className="p-1.5 text-slate-400 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition-colors text-xs font-bold inline-flex items-center gap-1"
                  title="Chỉnh sửa danh mục"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span className="text-[11px]">Sửa</span>
                </button>

                <button
                  onClick={() => setDeleteConfirmCat(cat)}
                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors text-xs font-bold inline-flex items-center gap-1"
                  title="Xóa danh mục"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="text-[11px]">Xóa</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal: Add or Edit Category */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
                  <FolderTree className="w-4 h-4" />
                </div>
                <h3 className="text-base font-black text-slate-900">
                  {editingCategory ? 'Chỉnh Sửa Danh Mục' : 'Thêm Danh Mục Khóa Học Mới'}
                </h3>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 font-bold"
              >
                ✕
              </button>
            </div>

            {modalError && (
              <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0" />
                {modalError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-black uppercase text-slate-600 tracking-wider mb-1">
                  Tên danh mục <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: Kỹ Thuật Dữ Liệu & Điện Toán Đám Mây"
                  value={name}
                  onChange={handleNameChange}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-black uppercase text-slate-600 tracking-wider">
                    Đường dẫn (Slug URL) <span className="text-red-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsCustomSlug(true);
                    }}
                    className="text-[10px] text-purple-600 hover:underline font-bold"
                  >
                    Tự tùy chỉnh slug
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-slate-500 text-xs font-mono">
                    /
                  </span>
                  <input
                    type="text"
                    required
                    placeholder="ky-thuat-du-lieu"
                    value={slug}
                    onChange={(e) => {
                      setIsCustomSlug(true);
                      setSlug(e.target.value);
                    }}
                    className="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600"
                  />
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Đường dẫn định danh duy nhất không dấu, dùng để lọc và điều hướng.
                </p>
              </div>

              <div>
                <label className="block text-xs font-black uppercase text-slate-600 tracking-wider mb-1">
                  Mô tả danh mục
                </label>
                <textarea
                  rows={3}
                  placeholder="Mô tả tóm tắt mục tiêu, khối kiến thức và định hướng nghề nghiệp..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md shadow-purple-500/20 transition-all flex items-center gap-2"
                >
                  {submitting && <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                  {editingCategory ? 'Lưu Thay Đổi' : 'Tạo Danh Mục'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirm Delete */}
      {deleteConfirmCat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4">
              <Trash2 className="w-6 h-6" />
            </div>

            <h3 className="text-center text-lg font-black text-slate-900 mb-2">
              Xác Nhận Xóa Danh Mục?
            </h3>

            <p className="text-center text-xs text-slate-600 leading-relaxed mb-4">
              Bạn có chắc chắn muốn xóa danh mục <strong className="text-slate-900">"{deleteConfirmCat.name}"</strong>?
            </p>

            {(deleteConfirmCat._count?.courses || 0) > 0 && (
              <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                <span>
                  Danh mục này đang có <strong>{deleteConfirmCat._count?.courses} khóa học</strong> liên kết. Hệ thống sẽ từ chối xóa để bảo toàn dữ liệu.
                </span>
              </div>
            )}

            <div className="flex items-center justify-center gap-3 mt-6">
              <button
                type="button"
                onClick={() => setDeleteConfirmCat(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-md shadow-red-500/20 transition-all flex items-center gap-2"
              >
                {deleting && <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                Xác Nhận Xóa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
