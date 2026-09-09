'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  Heading1,
  Heading2,
  Heading3,
  Quote,
  Code,
  Table as TableIcon,
  Link as LinkIcon,
  Image as ImageIcon,
  Minus,
  Undo,
  Redo,
  RemoveFormatting,
  Maximize2,
  Minimize2,
  Info,
  AlertTriangle,
  Lightbulb,
  FileCode,
  Eye,
  Edit3,
  Check,
  ChevronDown
} from 'lucide-react';

interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  minHeight?: string;
}

const COLOR_PRESETS = [
  { label: 'Mặc định (Đen)', value: '#0f172a' },
  { label: 'Xanh LMS (Brand)', value: '#4f46e5' },
  { label: 'Xanh dương (Blue)', value: '#2563eb' },
  { label: 'Xanh lá (Emerald)', value: '#059669' },
  { label: 'Đỏ (Rose)', value: '#e11d48' },
  { label: 'Cam (Amber)', value: '#d97706' },
  { label: 'Tím (Purple)', value: '#7c3aed' },
  { label: 'Xám (Slate)', value: '#64748b' }
];

const HIGHLIGHT_PRESETS = [
  { label: 'Không tô màu', value: 'transparent' },
  { label: 'Vàng dạ quang', value: '#fef08a' },
  { label: 'Xanh lá nhạt', value: '#bbf7d0' },
  { label: 'Xanh dương nhạt', value: '#bfdbfe' },
  { label: 'Hồng phấn', value: '#fbcfe8' },
  { label: 'Cam nhạt', value: '#fed7aa' }
];

export default function RichTextEditor({
  value,
  onChange,
  placeholder = 'Bắt đầu soạn thảo nội dung bài học tại đây (hỗ trợ định dạng văn bản, chèn bảng, ghi chú, mã nguồn, hình ảnh)...',
  minHeight = '320px'
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showHighlightPicker, setShowHighlightPicker] = useState(false);
  const [showHeadingMenu, setShowHeadingMenu] = useState(false);
  const [showInsertMenu, setShowInsertMenu] = useState(false);
  const [selectedHeading, setSelectedHeading] = useState<'p' | 'h1' | 'h2' | 'h3'>('p');

  // Stats
  const [wordCount, setWordCount] = useState(0);
  const [charCount, setCharCount] = useState(0);

  // Helper to format plain text with linebreaks from old textareas into paragraphs
  const formatInitialContent = (val: string): string => {
    if (!val) return '';
    const trimmed = val.trim();
    if (/<[a-z][\s\S]*>/i.test(trimmed)) {
      return val;
    }
    return trimmed
      .split('\n\n')
      .map((p) => `<p>${p.replace(/\n/g, '<br />')}</p>`)
      .join('');
  };

  // Sync external value into editor without resetting cursor
  useEffect(() => {
    if (editorRef.current && !showSource) {
      const formatted = formatInitialContent(value);
      if (editorRef.current.innerHTML !== formatted) {
        editorRef.current.innerHTML = formatted;
      }
      updateStats();
    }
  }, [value, showSource]);

  const updateStats = () => {
    if (!editorRef.current) return;
    const text = editorRef.current.innerText || '';
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    setWordCount(words);
    setCharCount(text.length);
  };

  const handleContentChange = () => {
    if (!editorRef.current) return;
    const html = editorRef.current.innerHTML;
    onChange(html);
    updateStats();
  };

  const exec = (command: string, val: string | undefined = undefined) => {
    if (editorRef.current) {
      editorRef.current.focus();
    }
    document.execCommand(command, false, val);
    handleContentChange();
  };

  const setFormatBlock = (tag: string) => {
    exec('formatBlock', `<${tag}>`);
    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'p') {
      setSelectedHeading(tag as any);
    }
    setShowHeadingMenu(false);
  };

  const handleInsertTable = () => {
    const tableHtml = `
      <table style="width:100%; border-collapse: collapse; margin: 16px 0; border: 1px solid #cbd5e1;">
        <thead>
          <tr style="background-color: #f8fafc;">
            <th style="border: 1px solid #cbd5e1; padding: 10px 14px; text-align: left; font-weight: bold; color: #1e293b;">Mục / Khái niệm</th>
            <th style="border: 1px solid #cbd5e1; padding: 10px 14px; text-align: left; font-weight: bold; color: #1e293b;">Mô tả chi tiết</th>
            <th style="border: 1px solid #cbd5e1; padding: 10px 14px; text-align: left; font-weight: bold; color: #1e293b;">Ghi chú / Ví dụ</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border: 1px solid #cbd5e1; padding: 8px 14px;">Mục 1</td>
            <td style="border: 1px solid #cbd5e1; padding: 8px 14px;">Giải thích nội dung mục 1</td>
            <td style="border: 1px solid #cbd5e1; padding: 8px 14px;">Ví dụ áp dụng thực tế</td>
          </tr>
          <tr>
            <td style="border: 1px solid #cbd5e1; padding: 8px 14px;">Mục 2</td>
            <td style="border: 1px solid #cbd5e1; padding: 8px 14px;">Giải thích nội dung mục 2</td>
            <td style="border: 1px solid #cbd5e1; padding: 8px 14px;">Ví dụ áp dụng thực tế</td>
          </tr>
        </tbody>
      </table>
      <p><br></p>
    `;
    exec('insertHTML', tableHtml);
    setShowInsertMenu(false);
  };

  const handleInsertCallout = (type: 'info' | 'warning' | 'tip') => {
    let bg = '#eff6ff';
    let border = '#3b82f6';
    let title = 'GHI CHÚ QUAN TRỌNG';
    let text = 'Nội dung thông tin cần ghi nhớ cho sinh viên trong phần này...';

    if (type === 'warning') {
      bg = '#fffbeb';
      border = '#f59e0b';
      title = 'LƯU Ý / CẢNH BÁO';
      text = 'Những lỗi thường gặp cần tránh khi triển khai...';
    } else if (type === 'tip') {
      bg = '#f0fdf4';
      border = '#10b981';
      title = 'MẸO THỰC HÀNH / BEST PRACTICE';
      text = 'Kinh nghiệm tối ưu hóa và thực hành tốt nhất...';
    }

    const calloutHtml = `
      <div style="margin: 16px 0; padding: 14px 18px; border-left: 4px solid ${border}; background-color: ${bg}; border-radius: 8px;">
        <strong style="display: block; font-size: 13px; color: ${border}; margin-bottom: 4px; text-transform: uppercase;">
          📌 ${title}
        </strong>
        <p style="margin: 0; color: #1e293b; font-size: 13px;">${text}</p>
      </div>
      <p><br></p>
    `;
    exec('insertHTML', calloutHtml);
    setShowInsertMenu(false);
  };

  const handleInsertCodeSnippet = () => {
    const codeHtml = `
      <pre style="background-color: #0f172a; color: #f8fafc; padding: 16px 20px; border-radius: 10px; font-family: monospace; font-size: 13px; overflow-x: auto; margin: 16px 0; border: 1px solid #334155;"><code>// Viết mã nguồn minh họa ở đây
function viDuBaiHoc() {
  console.log("Xin chào các bạn sinh viên!");
}</code></pre>
      <p><br></p>
    `;
    exec('insertHTML', codeHtml);
    setShowInsertMenu(false);
  };

  const handleInsertLink = () => {
    const url = prompt('Nhập địa chỉ URL liên kết (VD: https://docs.oracle.com):');
    if (!url) return;
    exec('createLink', url);
  };

  const handleInsertImage = () => {
    const url = prompt('Nhập đường dẫn hình ảnh (URL .png, .jpg, .webp):');
    if (!url) return;
    const imgHtml = `
      <figure style="margin: 16px 0; text-align: center;">
        <img src="${url}" alt="Minh họa bài học" style="max-width: 100%; border-radius: 12px; border: 1px solid #e2e8f0; margin: 0 auto;" />
        <figcaption style="font-size: 12px; color: #64748b; margin-top: 6px; font-style: italic;">Hình minh họa bài giảng</figcaption>
      </figure>
      <p><br></p>
    `;
    exec('insertHTML', imgHtml);
    setShowInsertMenu(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey) {
      if (e.key === 'b') {
        e.preventDefault();
        exec('bold');
      } else if (e.key === 'i') {
        e.preventDefault();
        exec('italic');
      } else if (e.key === 'u') {
        e.preventDefault();
        exec('underline');
      } else if (e.key === 'z') {
        e.preventDefault();
        exec('undo');
      } else if (e.key === 'y') {
        e.preventDefault();
        exec('redo');
      }
    }
  };

  // Close dropdowns on outside click
  useEffect(() => {
    const closeAll = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.rte-dropdown')) {
        setShowColorPicker(false);
        setShowHighlightPicker(false);
        setShowHeadingMenu(false);
        setShowInsertMenu(false);
      }
    };
    document.addEventListener('click', closeAll);
    return () => document.removeEventListener('click', closeAll);
  }, []);

  return (
    <div
      className={`bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col transition-all shadow-xs ${
        isFullscreen ? 'fixed inset-4 z-[99999] shadow-2xl border-slate-300' : 'w-full'
      }`}
    >
      {/* 1. WORD-STYLE TOP TOOLBAR (RIBBON) */}
      <div className="bg-gradient-to-r from-slate-50 via-slate-100/80 to-slate-50 border-b border-slate-200 p-2 sm:p-2.5 flex flex-wrap items-center justify-between gap-1.5 select-none text-slate-700">
        <div className="flex flex-wrap items-center gap-1">
          {/* Undo / Redo */}
          <div className="flex items-center bg-white rounded-xl border border-slate-200 shadow-2xs p-0.5 mr-1">
            <button
              type="button"
              onClick={() => exec('undo')}
              title="Hoàn tác (Ctrl+Z)"
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 hover:text-slate-900 transition-colors"
            >
              <Undo className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => exec('redo')}
              title="Làm lại (Ctrl+Y)"
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 hover:text-slate-900 transition-colors"
            >
              <Redo className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Heading Style Dropdown */}
          <div className="relative rte-dropdown">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowHeadingMenu(!showHeadingMenu);
                setShowColorPicker(false);
                setShowHighlightPicker(false);
                setShowInsertMenu(false);
              }}
              className="px-2.5 py-1.5 bg-white rounded-xl border border-slate-200 hover:border-slate-300 shadow-2xs text-xs font-bold text-slate-700 flex items-center gap-1.5 transition-all"
            >
              <span>
                {selectedHeading === 'h1'
                  ? 'Tiêu đề 1'
                  : selectedHeading === 'h2'
                  ? 'Tiêu đề 2'
                  : selectedHeading === 'h3'
                  ? 'Tiêu đề 3'
                  : 'Văn bản (Đoạn)'}
              </span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>

            {showHeadingMenu && (
              <div className="absolute left-0 top-full mt-1.5 w-44 bg-white rounded-xl shadow-xl border border-slate-200 py-1 z-50 animate-in fade-in zoom-in-95 duration-100 text-xs">
                <button
                  type="button"
                  onClick={() => setFormatBlock('p')}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center justify-between text-slate-700 font-normal"
                >
                  <span>Văn bản thường</span>
                  {selectedHeading === 'p' && <Check className="w-3.5 h-3.5 text-brand-600" />}
                </button>
                <button
                  type="button"
                  onClick={() => setFormatBlock('h1')}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center justify-between text-slate-900 font-black text-sm"
                >
                  <span>Tiêu đề lớn (H1)</span>
                  {selectedHeading === 'h1' && <Check className="w-3.5 h-3.5 text-brand-600" />}
                </button>
                <button
                  type="button"
                  onClick={() => setFormatBlock('h2')}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center justify-between text-slate-900 font-bold"
                >
                  <span>Tiêu đề vừa (H2)</span>
                  {selectedHeading === 'h2' && <Check className="w-3.5 h-3.5 text-brand-600" />}
                </button>
                <button
                  type="button"
                  onClick={() => setFormatBlock('h3')}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center justify-between text-slate-800 font-semibold"
                >
                  <span>Tiêu đề nhỏ (H3)</span>
                  {selectedHeading === 'h3' && <Check className="w-3.5 h-3.5 text-brand-600" />}
                </button>
              </div>
            )}
          </div>

          {/* Formatting: Bold, Italic, Underline, Strike */}
          <div className="flex items-center bg-white rounded-xl border border-slate-200 shadow-2xs p-0.5">
            <button
              type="button"
              onClick={() => exec('bold')}
              title="In đậm (Ctrl+B)"
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-700 hover:text-slate-900 font-black transition-colors"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => exec('italic')}
              title="In nghiêng (Ctrl+I)"
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-700 hover:text-slate-900 transition-colors"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => exec('underline')}
              title="Gạch chân (Ctrl+U)"
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-700 hover:text-slate-900 transition-colors"
            >
              <Underline className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => exec('strikeThrough')}
              title="Gạch ngang chữ"
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-700 hover:text-slate-900 transition-colors"
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Text Color & Highlight Dropdown */}
          <div className="flex items-center bg-white rounded-xl border border-slate-200 shadow-2xs p-0.5">
            {/* Font Color */}
            <div className="relative rte-dropdown">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowColorPicker(!showColorPicker);
                  setShowHighlightPicker(false);
                  setShowHeadingMenu(false);
                  setShowInsertMenu(false);
                }}
                title="Màu chữ"
                className="p-1.5 hover:bg-slate-100 rounded-lg flex items-center gap-0.5 text-slate-700"
              >
                <span className="text-xs font-black underline decoration-indigo-600 decoration-2">A</span>
                <ChevronDown className="w-2.5 h-2.5 text-slate-400" />
              </button>

              {showColorPicker && (
                <div className="absolute left-0 top-full mt-1.5 w-36 bg-white rounded-xl shadow-xl border border-slate-200 p-2 z-50 animate-in fade-in zoom-in-95 duration-100 space-y-1">
                  <div className="text-[10px] font-bold text-slate-400 px-1 uppercase tracking-wider mb-1">
                    Màu chữ
                  </div>
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => {
                        exec('foreColor', c.value);
                        setShowColorPicker(false);
                      }}
                      className="w-full text-left px-2 py-1 rounded-lg hover:bg-slate-50 flex items-center gap-2 text-xs"
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                        style={{ backgroundColor: c.value }}
                      />
                      <span className="truncate">{c.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Highlight Color */}
            <div className="relative rte-dropdown">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowHighlightPicker(!showHighlightPicker);
                  setShowColorPicker(false);
                  setShowHeadingMenu(false);
                  setShowInsertMenu(false);
                }}
                title="Tô màu nền chữ (Highlight)"
                className="p-1.5 hover:bg-slate-100 rounded-lg flex items-center gap-0.5 text-slate-700"
              >
                <span className="text-xs font-bold px-1 bg-yellow-200 text-slate-900 rounded">H</span>
                <ChevronDown className="w-2.5 h-2.5 text-slate-400" />
              </button>

              {showHighlightPicker && (
                <div className="absolute left-0 top-full mt-1.5 w-36 bg-white rounded-xl shadow-xl border border-slate-200 p-2 z-50 animate-in fade-in zoom-in-95 duration-100 space-y-1">
                  <div className="text-[10px] font-bold text-slate-400 px-1 uppercase tracking-wider mb-1">
                    Màu tô highlight
                  </div>
                  {HIGHLIGHT_PRESETS.map((h) => (
                    <button
                      key={h.value}
                      type="button"
                      onClick={() => {
                        exec('hiliteColor', h.value);
                        setShowHighlightPicker(false);
                      }}
                      className="w-full text-left px-2 py-1 rounded-lg hover:bg-slate-50 flex items-center gap-2 text-xs"
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-md border border-slate-300 shrink-0"
                        style={{ backgroundColor: h.value }}
                      />
                      <span className="truncate">{h.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Alignment */}
          <div className="hidden sm:flex items-center bg-white rounded-xl border border-slate-200 shadow-2xs p-0.5">
            <button
              type="button"
              onClick={() => exec('justifyLeft')}
              title="Căn trái"
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 hover:text-slate-900 transition-colors"
            >
              <AlignLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => exec('justifyCenter')}
              title="Căn giữa"
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 hover:text-slate-900 transition-colors"
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => exec('justifyRight')}
              title="Căn phải"
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 hover:text-slate-900 transition-colors"
            >
              <AlignRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => exec('justifyFull')}
              title="Căn đều 2 bên"
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 hover:text-slate-900 transition-colors"
            >
              <AlignJustify className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Lists */}
          <div className="flex items-center bg-white rounded-xl border border-slate-200 shadow-2xs p-0.5">
            <button
              type="button"
              onClick={() => exec('insertUnorderedList')}
              title="Danh sách dấu chấm (Bullet list)"
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 hover:text-slate-900 transition-colors"
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => exec('insertOrderedList')}
              title="Danh sách đánh số (1, 2, 3...)"
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 hover:text-slate-900 transition-colors"
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Quick Insert Menu (Table, Callout, Code, Link, Image) */}
          <div className="relative rte-dropdown">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowInsertMenu(!showInsertMenu);
                setShowColorPicker(false);
                setShowHighlightPicker(false);
                setShowHeadingMenu(false);
              }}
              className="px-2.5 py-1.5 bg-brand-50 hover:bg-brand-100 text-brand-700 rounded-xl border border-brand-200/80 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs"
            >
              <span>+ Chèn Phần Tử</span>
              <ChevronDown className="w-3 h-3 text-brand-600" />
            </button>

            {showInsertMenu && (
              <div className="absolute left-0 top-full mt-1.5 w-60 bg-white rounded-xl shadow-xl border border-slate-200 py-1 z-50 animate-in fade-in zoom-in-95 duration-100 text-xs space-y-0.5">
                <button
                  type="button"
                  onClick={handleInsertTable}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 font-medium"
                >
                  <TableIcon className="w-4 h-4 text-brand-600" />
                  <div>
                    <p className="font-bold">Bảng dữ liệu mẫu</p>
                    <p className="text-[10px] text-slate-400">Tạo bảng so sánh, định nghĩa</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleInsertCallout('info')}
                  className="w-full text-left px-3 py-2 hover:bg-blue-50/60 flex items-center gap-2.5 text-blue-800 font-medium"
                >
                  <Info className="w-4 h-4 text-blue-600" />
                  <div>
                    <p className="font-bold">Hộp Ghi chú quan trọng</p>
                    <p className="text-[10px] text-blue-500">Khung viền xanh làm nổi bật</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleInsertCallout('warning')}
                  className="w-full text-left px-3 py-2 hover:bg-amber-50/60 flex items-center gap-2.5 text-amber-800 font-medium"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <div>
                    <p className="font-bold">Hộp Lưu ý / Cảnh báo</p>
                    <p className="text-[10px] text-amber-600">Những lỗi thường gặp cần tránh</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleInsertCallout('tip')}
                  className="w-full text-left px-3 py-2 hover:bg-emerald-50/60 flex items-center gap-2.5 text-emerald-800 font-medium"
                >
                  <Lightbulb className="w-4 h-4 text-emerald-600" />
                  <div>
                    <p className="font-bold">Hộp Mẹo hay / Best practice</p>
                    <p className="text-[10px] text-emerald-600">Kinh nghiệm thực tiễn</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleInsertCodeSnippet}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 font-medium border-t border-slate-100"
                >
                  <FileCode className="w-4 h-4 text-purple-600" />
                  <div>
                    <p className="font-bold">Khối mã nguồn (Code snippet)</p>
                    <p className="text-[10px] text-slate-400">Khung nền tối chuyên nghiệp</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleInsertImage}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 font-medium"
                >
                  <ImageIcon className="w-4 h-4 text-indigo-600" />
                  <span>Chèn hình ảnh qua URL</span>
                </button>

                <button
                  type="button"
                  onClick={handleInsertLink}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 font-medium"
                >
                  <LinkIcon className="w-4 h-4 text-blue-600" />
                  <span>Chèn liên kết web (Hyperlink)</span>
                </button>

                <button
                  type="button"
                  onClick={() => exec('insertHorizontalRule')}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 font-medium"
                >
                  <Minus className="w-4 h-4 text-slate-400" />
                  <span>Đường phân cách ngang (---)</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Tools: Clear format, Source code view, Fullscreen */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => exec('removeFormat')}
            title="Xóa định dạng"
            className="p-1.5 hover:bg-slate-200/70 rounded-xl text-slate-500 hover:text-slate-800 transition-colors"
          >
            <RemoveFormatting className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowSource(!showSource)}
            title={showSource ? 'Chuyển sang chế độ Word WYSIWYG' : 'Chỉnh sửa mã nguồn HTML'}
            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 ${
              showSource
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200'
            }`}
          >
            <Code className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{showSource ? 'Xem Soạn Thảo' : 'Mã HTML'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen(!isFullscreen)}
            title={isFullscreen ? 'Thu nhỏ cửa sổ' : 'Toàn màn hình soạn thảo'}
            className="p-1.5 hover:bg-slate-200/70 rounded-xl text-slate-600 hover:text-slate-900 transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* 2. DOCUMENT CANVAS (WORD-LIKE PAGE) */}
      <div className={`p-4 sm:p-6 bg-slate-100/60 overflow-y-auto flex-1 ${isFullscreen ? 'h-full' : ''}`}>
        <div className="max-w-4xl mx-auto bg-white rounded-2xl shadow-sm border border-slate-200 p-6 sm:p-8 min-h-[360px] relative">
          {showSource ? (
            <textarea
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder="Nhập hoặc dán mã nguồn HTML của bài học..."
              className="w-full h-full min-h-[360px] font-mono text-xs text-slate-800 p-4 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/20 bg-slate-50 resize-none leading-relaxed"
            />
          ) : (
            <div
              ref={editorRef}
              contentEditable
              onInput={handleContentChange}
              onKeyDown={handleKeyDown}
              data-placeholder={placeholder}
              style={{ minHeight }}
              className="prose prose-slate max-w-none focus:outline-none text-slate-800 text-sm leading-relaxed outline-none min-h-[320px] empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400 empty:before:pointer-events-none"
            />
          )}
        </div>
      </div>

      {/* 3. STATUS & STATS BAR */}
      <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
        <div className="flex items-center gap-3 font-medium">
          <span>{wordCount} từ</span>
          <span>•</span>
          <span>{charCount} ký tự</span>
          <span>•</span>
          <span>Ước tính đọc: ~{Math.max(1, Math.ceil(wordCount / 180))} phút</span>
        </div>

        <div className="flex items-center gap-2 text-slate-400">
          <span>Hỗ trợ phím tắt: <strong>Ctrl+B</strong>, <strong>Ctrl+I</strong>, <strong>Ctrl+U</strong>, <strong>Ctrl+Z</strong></span>
        </div>
      </div>
    </div>
  );
}
