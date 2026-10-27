'use client';

import React, { useState, useEffect } from 'react';
import { fetchApi } from '../lib/api';
import { BookOpen, FolderTree, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { notify } from '../lib/notify';
import { Alert, Button, ConfirmDialog, EmptyState, Field, IconButton, InfoTip, Input, Modal, SkeletonList, StatChip, Textarea } from './ui';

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
          notify.success(`Đã cập nhật danh mục "${name.trim()}" thành công!`);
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
          notify.success(`Đã tạo danh mục “${name.trim()}”`);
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
        notify.success(`Đã xóa danh mục “${deleteConfirmCat.name}”`);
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
    <div className="space-y-5">
      {errorMsg ? (
        <Alert tone="danger" role="alert" action={<IconButton icon={X} label="Đóng" size="sm" onClick={() => setErrorMsg('')} />}>
          {errorMsg}
        </Alert>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tên hoặc slug" aria-label="Tìm danh mục" className="pl-9" />
          </div>
          <StatChip icon={FolderTree} value={categories.length} label="Danh mục" />
          <StatChip icon={BookOpen} value={totalCourses} label="Khóa học đã phân loại" />
        </div>
        <div className="flex items-center gap-2">
          <IconButton icon={RefreshCw} label="Tải lại" onClick={fetchCategories} disabled={loading} />
          <Button icon={Plus} onClick={openCreateModal}>Thêm danh mục</Button>
        </div>
      </div>

      {loading ? (
        <SkeletonList count={3} />
      ) : filteredCategories.length === 0 ? (
        <EmptyState icon={FolderTree} title={search ? 'Không có danh mục phù hợp' : 'Chưa có danh mục'} action={search ? undefined : <Button icon={Plus} onClick={openCreateModal}>Thêm danh mục</Button>} />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredCategories.map((cat) => {
            const courseCount = cat._count?.courses || 0;
            return (
              <article key={cat.id} className="flex flex-col rounded-card border border-slate-200 bg-white p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-slate-900">{cat.name}</h3>
                    <span className="font-mono text-xs text-slate-500">/{cat.slug}</span>
                  </div>
                  <StatChip icon={BookOpen} value={courseCount} label="Khóa học" />
                </div>
                {cat.description ? <p className="mt-2 line-clamp-3 text-sm text-slate-600">{cat.description}</p> : null}
                <div className="mt-auto flex items-center justify-end gap-1 pt-4">
                  <IconButton icon={Pencil} label="Sửa danh mục" size="sm" onClick={() => openEditModal(cat)} />
                  <span title={courseCount > 0 ? `Còn ${courseCount} khóa học` : undefined}>
                    <IconButton icon={Trash2} label={courseCount > 0 ? `Còn ${courseCount} khóa học` : 'Xóa danh mục'} tone="danger" size="sm" disabled={courseCount > 0} onClick={() => setDeleteConfirmCat(cat)} />
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title={editingCategory ? 'Sửa danh mục' : 'Thêm danh mục'}
        dismissable={false}
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowModal(false)}>Hủy</Button>
            <Button type="submit" form="category-form" loading={submitting}>{editingCategory ? 'Lưu' : 'Tạo danh mục'}</Button>
          </>
        }
      >
        <form id="category-form" onSubmit={handleSubmit} className="space-y-4">
          {modalError ? <Alert tone="danger">{modalError}</Alert> : null}
          <Field label="Tên danh mục">
            {(props) => <Input {...props} required value={name} onChange={handleNameChange} placeholder="Kỹ thuật dữ liệu" />}
          </Field>
          <Field label="Slug" info={<InfoTip label="Slug">Đường dẫn không dấu, duy nhất; tự tạo từ tên.</InfoTip>}>
            {(props) => (
              <Input
                {...props}
                required
                value={slug}
                onChange={(e) => {
                  setIsCustomSlug(true);
                  setSlug(e.target.value);
                }}
                placeholder="ky-thuat-du-lieu"
                className="font-mono"
              />
            )}
          </Field>
          <Field label="Mô tả" optional>
            {(props) => <Textarea {...props} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />}
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteConfirmCat}
        title={deleteConfirmCat ? `Xóa danh mục “${deleteConfirmCat.name}”?` : ''}
        body="Giảng viên sẽ không chọn được danh mục này nữa."
        confirmLabel="Xóa"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteConfirmCat(null)}
      />
    </div>
  );
}
