'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { sanitizeLessonHtml } from '../lib/safe-html';
import { createPortal } from 'react-dom';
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
  ChevronDown,
  X,
  UploadCloud,
  Loader2,
  ExternalLink,
  AlertCircle,
  Plus,
  Trash2
} from 'lucide-react';
import { uploadFileApi } from '../lib/api';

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
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Link Modal State
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');
  const [linkTargetBlank, setLinkTargetBlank] = useState(true);

  // Image Modal State
  const [showImageModal, setShowImageModal] = useState(false);
  const [imageTab, setImageTab] = useState<'upload' | 'url'>('upload');
  const [imageUrl, setImageUrl] = useState('');
  const [imageCaption, setImageCaption] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageUploading, setImageUploading] = useState(false);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);
  const imageFileInputRef = useRef<HTMLInputElement>(null);

  // Saved range for restoring cursor before execCommand
  const savedRangeRef = useRef<Range | null>(null);

  const saveSelection = () => {
    if (typeof window === 'undefined') return;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    if (typeof window === 'undefined' || !savedRangeRef.current) return;
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  };

  // Table Modal State
  const [showTableModal, setShowTableModal] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const [tableHasHeader, setTableHasHeader] = useState(true);

  // Active Table Context State (for showing table manipulation ribbon)
  const [isInTable, setIsInTable] = useState(false);
  const activeTableCellRef = useRef<HTMLTableCellElement | null>(null);
  const activeTableRef = useRef<HTMLTableElement | null>(null);

  const checkTableContext = useCallback(() => {
    if (typeof window === 'undefined') return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      setIsInTable(false);
      activeTableCellRef.current = null;
      activeTableRef.current = null;
      return;
    }

    let node: Node | null = sel.anchorNode;
    if (!node) return;
    if (node.nodeType === Node.TEXT_NODE) {
      node = node.parentElement;
    }

    const cell = (node as HTMLElement)?.closest('td, th') as HTMLTableCellElement | null;
    const table = (node as HTMLElement)?.closest('table') as HTMLTableElement | null;

    if (cell && table && editorRef.current?.contains(table)) {
      setIsInTable(true);
      activeTableCellRef.current = cell;
      activeTableRef.current = table;
    } else {
      setIsInTable(false);
      activeTableCellRef.current = null;
      activeTableRef.current = null;
    }
  }, []);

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
      // So sánh với giá trị gốc (giá trị đến từ chính trình soạn khi gõ) để không reset con trỏ; chỉ làm sạch khi nạp.
      if (editorRef.current.innerHTML !== formatted) {
        editorRef.current.innerHTML = sanitizeLessonHtml(formatted);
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

  // Table Dialog and Operations
  const handleOpenTableModal = () => {
    saveSelection();
    setTableRows(3);
    setTableCols(3);
    setTableHasHeader(true);
    setShowTableModal(true);
    setShowInsertMenu(false);
  };

  const handleConfirmInsertTable = (e?: React.SyntheticEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    restoreSelection();
    if (editorRef.current) {
      editorRef.current.focus();
    }

    const rCount = Math.max(1, Math.min(20, Number(tableRows) || 3));
    const cCount = Math.max(1, Math.min(10, Number(tableCols) || 3));

    let tableHtml = '<table style="width:100%; border-collapse: collapse; margin: 16px 0; border: 1px solid #cbd5e1;">';

    if (tableHasHeader) {
      tableHtml += '<thead><tr style="background-color: #f8fafc;">';
      for (let c = 0; c < cCount; c++) {
        tableHtml += `<th style="border: 1px solid #cbd5e1; padding: 10px 14px; text-align: left; font-weight: bold; color: #1e293b;">Tiêu đề ${c + 1}</th>`;
      }
      tableHtml += '</tr></thead>';
    }

    tableHtml += '<tbody>';
    const bodyRows = tableHasHeader ? Math.max(1, rCount - 1) : rCount;
    for (let r = 0; r < bodyRows; r++) {
      tableHtml += '<tr>';
      for (let c = 0; c < cCount; c++) {
        tableHtml += `<td style="border: 1px solid #cbd5e1; padding: 8px 14px;">Dữ liệu ${r + 1}.${c + 1}</td>`;
      }
      tableHtml += '</tr>';
    }
    tableHtml += '</tbody></table><p><br></p>';

    exec('insertHTML', tableHtml);
    setShowTableModal(false);
    setTimeout(checkTableContext, 80);
  };

  const handleAddRow = (position: 'above' | 'below') => {
    const cell = activeTableCellRef.current;
    let table = activeTableRef.current;
    if (!table) {
      table = editorRef.current?.querySelector('table') as HTMLTableElement | null;
    }
    if (!table) return;

    let targetIndex = -1;
    let cols = 3;

    if (cell && cell.parentElement) {
      const row = cell.parentElement as HTMLTableRowElement;
      cols = row.cells.length;
      targetIndex = position === 'above' ? row.rowIndex : row.rowIndex + 1;
    } else {
      const lastRow = table.rows[table.rows.length - 1];
      cols = lastRow ? lastRow.cells.length : 3;
      targetIndex = position === 'above' ? 0 : table.rows.length;
    }

    const newRow = table.insertRow(targetIndex);
    for (let i = 0; i < cols; i++) {
      const newCell = newRow.insertCell();
      newCell.innerHTML = '<p><br></p>';
      newCell.style.cssText = 'border: 1px solid #cbd5e1; padding: 8px 14px; min-width: 80px;';
    }

    handleContentChange();
    setTimeout(checkTableContext, 80);
  };

  const handleAddColumn = (position: 'left' | 'right') => {
    const cell = activeTableCellRef.current;
    let table = activeTableRef.current;
    if (!table) {
      table = editorRef.current?.querySelector('table') as HTMLTableElement | null;
    }
    if (!table || table.rows.length === 0) return;

    let targetCol = 0;
    if (cell) {
      targetCol = position === 'left' ? cell.cellIndex : cell.cellIndex + 1;
    } else {
      const sampleRow = table.rows[0];
      targetCol = position === 'left' ? 0 : sampleRow.cells.length;
    }

    for (let i = 0; i < table.rows.length; i++) {
      const r = table.rows[i];
      const isHeader = r.parentElement?.tagName === 'THEAD' || (r.cells.length > 0 && r.cells[0].tagName === 'TH');

      if (isHeader) {
        const newTh = document.createElement('th');
        newTh.innerHTML = `Cột mới`;
        newTh.style.cssText = 'border: 1px solid #cbd5e1; padding: 10px 14px; text-align: left; font-weight: bold; color: #1e293b; background-color: #f8fafc; min-width: 100px;';
        if (targetCol < r.children.length) {
          r.insertBefore(newTh, r.children[targetCol]);
        } else {
          r.appendChild(newTh);
        }
      } else {
        const insertAt = Math.min(targetCol, r.cells.length);
        const newCell = r.insertCell(insertAt);
        newCell.innerHTML = '<p><br></p>';
        newCell.style.cssText = 'border: 1px solid #cbd5e1; padding: 8px 14px; min-width: 80px;';
      }
    }

    handleContentChange();
    setTimeout(checkTableContext, 80);
  };

  const handleDeleteRow = () => {
    const cell = activeTableCellRef.current;
    const table = activeTableRef.current;
    if (!table) return;

    if (cell && cell.parentElement) {
      const row = cell.parentElement as HTMLTableRowElement;
      if (table.rows.length <= 1) {
        table.remove();
        setIsInTable(false);
        activeTableCellRef.current = null;
        activeTableRef.current = null;
      } else {
        table.deleteRow(row.rowIndex);
      }
    } else {
      if (table.rows.length <= 1) {
        table.remove();
        setIsInTable(false);
        activeTableCellRef.current = null;
        activeTableRef.current = null;
      } else {
        table.deleteRow(table.rows.length - 1);
      }
    }

    handleContentChange();
    setTimeout(checkTableContext, 80);
  };

  const handleDeleteColumn = () => {
    const cell = activeTableCellRef.current;
    const table = activeTableRef.current;
    if (!table || table.rows.length === 0) return;

    let targetCol = -1;
    if (cell) {
      targetCol = cell.cellIndex;
    } else {
      targetCol = table.rows[0].cells.length - 1;
    }

    const firstRowCells = table.rows[0].cells.length;
    if (firstRowCells <= 1) {
      table.remove();
      setIsInTable(false);
      activeTableCellRef.current = null;
      activeTableRef.current = null;
    } else {
      for (let i = 0; i < table.rows.length; i++) {
        const r = table.rows[i];
        if (targetCol >= 0 && targetCol < r.cells.length) {
          r.deleteCell(targetCol);
        }
      }
    }

    handleContentChange();
    setTimeout(checkTableContext, 80);
  };

  const handleDeleteTable = () => {
    const table = activeTableRef.current || (editorRef.current?.querySelector('table') as HTMLTableElement | null);
    if (table) {
      table.remove();
      setIsInTable(false);
      activeTableCellRef.current = null;
      activeTableRef.current = null;
      handleContentChange();
    }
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

  const handleOpenLinkModal = () => {
    saveSelection();
    let currentSel = '';
    if (typeof window !== 'undefined') {
      currentSel = window.getSelection()?.toString() || '';
    }
    setLinkText(currentSel);
    setLinkUrl('');
    setLinkTargetBlank(true);
    setShowLinkModal(true);
    setShowInsertMenu(false);
  };

  const handleConfirmLink = (e?: React.SyntheticEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!linkUrl.trim()) return;
    restoreSelection();
    if (editorRef.current) {
      editorRef.current.focus();
    }
    const finalUrl = linkUrl.trim().startsWith('http://') || linkUrl.trim().startsWith('https://') || linkUrl.trim().startsWith('mailto:')
      ? linkUrl.trim()
      : `https://${linkUrl.trim()}`;
    const textToShow = linkText.trim() || finalUrl;
    const linkHtml = `<a href="${finalUrl}" ${linkTargetBlank ? 'target="_blank" rel="noopener noreferrer"' : ''} style="color: #4f46e5; text-decoration: underline; font-weight: 600;">${textToShow}</a>`;
    exec('insertHTML', linkHtml);
    setShowLinkModal(false);
  };

  const handleOpenImageModal = () => {
    saveSelection();
    setImageTab('upload');
    setImageUrl('');
    setImageCaption('');
    setImageAlt('');
    setImageFile(null);
    setImagePreview(null);
    setImageUploading(false);
    setImageUploadError(null);
    setShowImageModal(true);
    setShowInsertMenu(false);
  };

  const [isImageDragging, setIsImageDragging] = useState(false);

  const handleSelectImageFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setImageUploadError('Vui lòng chọn tệp hình ảnh hợp lệ.');
      return;
    }
    setImageFile(file);
    setImageUploadError(null);
    const objectUrl = URL.createObjectURL(file);
    setImagePreview(objectUrl);
  };

  const handleImageDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsImageDragging(true);
  };

  const handleImageDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsImageDragging(false);
    }
  };

  const handleImageDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsImageDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleSelectImageFile(file);
  };

  const handleConfirmImage = async (e?: React.SyntheticEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    let finalUrl = imageUrl.trim();

    if (imageTab === 'upload') {
      if (!imageFile && !finalUrl) {
        setImageUploadError('Vui lòng chọn một tệp hình ảnh để tải lên.');
        return;
      }
      if (imageFile) {
        try {
          setImageUploading(true);
          setImageUploadError(null);
          const uploadRes = await uploadFileApi(imageFile, { type: 'image', folder: 'lessons/content-images' });
          finalUrl = uploadRes.url || uploadRes.secure_url;
        } catch (err: any) {
          setImageUploadError(err.message || 'Tải ảnh lên thất bại. Vui lòng thử lại.');
          setImageUploading(false);
          return;
        } finally {
          setImageUploading(false);
        }
      }
    }

    if (!finalUrl) {
      setImageUploadError('Vui lòng nhập hoặc tải lên đường dẫn hình ảnh hợp lệ.');
      return;
    }

    restoreSelection();
    if (editorRef.current) {
      editorRef.current.focus();
    }

    const imgHtml = `
      <figure style="margin: 20px 0; text-align: center;">
        <img src="${finalUrl}" alt="${imageAlt.trim() || 'Hình minh họa bài học'}" style="max-width: 100%; height: auto; border-radius: 12px; border: 1px solid #e2e8f0; margin: 0 auto; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);" />
        ${imageCaption.trim() ? `<figcaption style="font-size: 13px; color: #64748b; margin-top: 8px; font-style: italic;">${imageCaption.trim()}</figcaption>` : ''}
      </figure>
      <p><br></p>
    `;
    exec('insertHTML', imgHtml);
    setShowImageModal(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Tab' && !e.shiftKey) {
      checkTableContext();
      const cell = activeTableCellRef.current;
      const table = activeTableRef.current;
      if (cell && table) {
        const lastRow = table.rows[table.rows.length - 1];
        if (lastRow && cell.parentElement === lastRow) {
          const isLastCell = cell === lastRow.cells[lastRow.cells.length - 1];
          if (isLastCell) {
            e.preventDefault();
            handleAddRow('below');
            return;
          }
        }
      }
    }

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

    setTimeout(checkTableContext, 60);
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
              <ChevronDown className="w-3 h-3 text-slate-500" />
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
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center justify-between text-slate-900 font-bold text-sm"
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
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-700 hover:text-slate-900 font-bold transition-colors"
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
                <span className="text-xs font-bold underline decoration-indigo-600 decoration-2">A</span>
                <ChevronDown className="w-2.5 h-2.5 text-slate-500" />
              </button>

              {showColorPicker && (
                <div className="absolute left-0 top-full mt-1.5 w-36 bg-white rounded-xl shadow-xl border border-slate-200 p-2 z-50 animate-in fade-in zoom-in-95 duration-100 space-y-1">
                  <div className="text-xs font-bold text-slate-500 px-1 mb-1">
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
                <ChevronDown className="w-2.5 h-2.5 text-slate-500" />
              </button>

              {showHighlightPicker && (
                <div className="absolute left-0 top-full mt-1.5 w-36 bg-white rounded-xl shadow-xl border border-slate-200 p-2 z-50 animate-in fade-in zoom-in-95 duration-100 space-y-1">
                  <div className="text-xs font-bold text-slate-500 px-1 mb-1">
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

          {/* Quick Link, Image & Table Toolbar Buttons */}
          <div className="flex items-center bg-white rounded-xl border border-slate-200 shadow-2xs p-0.5">
            <button
              type="button"
              onClick={handleOpenLinkModal}
              title="Chèn liên kết web (Hyperlink)"
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 hover:text-blue-600 transition-colors"
            >
              <LinkIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleOpenImageModal}
              title="Chèn hình ảnh (Tải lên máy tính / URL)"
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 hover:text-indigo-600 transition-colors"
            >
              <ImageIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleOpenTableModal}
              title="Chèn bảng dữ liệu (Tùy chỉnh số hàng & cột)"
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 hover:text-emerald-600 transition-colors"
            >
              <TableIcon className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Active Table Operations Ribbon (Appears whenever cursor is inside a table) */}
          {isInTable && (
            <div className="flex items-center bg-emerald-50 border border-emerald-300 rounded-xl px-2 py-0.5 shadow-2xs gap-0.5 text-emerald-950 animate-in fade-in zoom-in-95 duration-100">
              <div className="flex items-center gap-1 mr-1 text-xs font-bold text-emerald-700 select-none">
                <TableIcon className="w-3.5 h-3.5 text-emerald-600" />
                <span className="hidden xl:inline">Bảng:</span>
              </div>

              {/* Add Row Above */}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleAddRow('above')}
                title="Thêm hàng mới phía trên hàng đang chọn"
                className="px-2 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer"
              >
                + Hàng trên
              </button>

              {/* Add Row Below */}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleAddRow('below')}
                title="Thêm hàng mới phía dưới hàng đang chọn"
                className="px-2 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer"
              >
                + Hàng dưới
              </button>

              {/* Add Col Left */}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleAddColumn('left')}
                title="Thêm cột mới bên trái cột đang chọn"
                className="px-2 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer"
              >
                + Cột trái
              </button>

              {/* Add Col Right */}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleAddColumn('right')}
                title="Thêm cột mới bên phải cột đang chọn"
                className="px-2 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer"
              >
                + Cột phải
              </button>

              <div className="w-[1px] h-3.5 bg-emerald-300 mx-0.5" />

              {/* Delete Row */}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleDeleteRow}
                title="Xóa hàng đang chọn"
                className="px-2 py-1 text-xs font-bold text-rose-600 hover:bg-rose-100 rounded-lg transition-colors cursor-pointer"
              >
                Xóa hàng
              </button>

              {/* Delete Column */}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleDeleteColumn}
                title="Xóa cột đang chọn"
                className="px-2 py-1 text-xs font-bold text-rose-600 hover:bg-rose-100 rounded-lg transition-colors cursor-pointer"
              >
                Xóa cột
              </button>

              {/* Delete Table */}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleDeleteTable}
                title="Xóa toàn bộ bảng này"
                className="p-1 text-rose-700 hover:bg-rose-100 rounded-lg transition-colors cursor-pointer ml-0.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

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
                  onClick={handleOpenTableModal}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 font-medium"
                >
                  <TableIcon className="w-4 h-4 text-emerald-600" />
                  <div>
                    <p className="font-bold">Bảng dữ liệu (Table)</p>
                    <p className="text-xs text-slate-500">Tùy chọn số hàng & cột, tiêu đề</p>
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
                    <p className="text-xs text-blue-500">Khung viền xanh làm nổi bật</p>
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
                    <p className="text-xs text-amber-600">Những lỗi thường gặp cần tránh</p>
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
                    <p className="text-xs text-emerald-600">Kinh nghiệm thực tiễn</p>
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
                    <p className="text-xs text-slate-500">Khung nền tối chuyên nghiệp</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleOpenImageModal}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 font-medium"
                >
                  <ImageIcon className="w-4 h-4 text-indigo-600" />
                  <div>
                    <p className="font-bold">Chèn hình ảnh</p>
                    <p className="text-xs text-slate-500">Tải ảnh từ máy hoặc URL</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleOpenLinkModal}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 font-medium"
                >
                  <LinkIcon className="w-4 h-4 text-blue-600" />
                  <div>
                    <p className="font-bold">Chèn liên kết web (Hyperlink)</p>
                    <p className="text-xs text-slate-500">Tạo đường dẫn tài liệu</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => exec('insertHorizontalRule')}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 font-medium"
                >
                  <Minus className="w-4 h-4 text-slate-500" />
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
              onKeyUp={checkTableContext}
              onMouseUp={checkTableContext}
              onClick={checkTableContext}
              onFocus={checkTableContext}
              data-placeholder={placeholder}
              style={{ minHeight }}
              className="prose prose-slate max-w-none focus:outline-none text-slate-800 text-sm leading-relaxed outline-none min-h-[320px] empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400 empty:before:pointer-events-none"
            />
          )}
        </div>
      </div>

      {/* 3. STATUS & STATS BAR */}
      <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
        <div className="flex items-center gap-3 font-medium">
          <span>{wordCount} từ</span>
          <span>•</span>
          <span>{charCount} ký tự</span>
          <span>•</span>
          <span>Ước tính đọc: ~{Math.max(1, Math.ceil(wordCount / 180))} phút</span>
        </div>

        <div className="flex items-center gap-2 text-slate-500">
          <span>Hỗ trợ phím tắt: <strong>Ctrl+B</strong>, <strong>Ctrl+I</strong>, <strong>Ctrl+U</strong>, <strong>Ctrl+Z</strong></span>
        </div>
      </div>

      {/* 4. LINK MODAL POPUP */}
      {mounted && showLinkModal && typeof document !== 'undefined' && createPortal(
        <div style={{ zIndex: 1000000 }} className="fixed inset-0 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-in zoom-in-95 duration-150 relative">
            <button
              type="button"
              onClick={() => setShowLinkModal(false)}
              className="absolute top-4 right-4 p-1.5 text-slate-500 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-200 shadow-2xs">
                <LinkIcon className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Chèn liên kết web (Hyperlink)</h3>
                <p className="text-xs text-slate-500">Tạo liên kết tới trang web hoặc tài liệu học tập</p>
              </div>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Địa chỉ URL liên kết <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="https://docs.oracle.com/..."
                  value={linkUrl}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      handleConfirmLink();
                    }
                  }}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-xs font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Văn bản hiển thị (Tùy chọn)
                </label>
                <input
                  type="text"
                  placeholder="VD: Xem tài liệu chi tiết tại đây"
                  value={linkText}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      handleConfirmLink();
                    }
                  }}
                  onChange={(e) => setLinkText(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-xs font-medium"
                />
              </div>

              <div className="pt-1">
                <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-600 font-medium">
                  <input
                    type="checkbox"
                    checked={linkTargetBlank}
                    onChange={(e) => setLinkTargetBlank(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                  />
                  <span>Mở liên kết trong tab mới (khuyên dùng)</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowLinkModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  disabled={!linkUrl.trim()}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleConfirmLink();
                  }}
                  className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md shadow-blue-500/20 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Chèn liên kết
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* 5. IMAGE MODAL POPUP */}
      {mounted && showImageModal && typeof document !== 'undefined' && createPortal(
        <div style={{ zIndex: 1000000 }} className="fixed inset-0 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 animate-in zoom-in-95 duration-150 relative">
            <button
              type="button"
              onClick={() => setShowImageModal(false)}
              className="absolute top-4 right-4 p-1.5 text-slate-500 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-200 shadow-2xs">
                <ImageIcon className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Chèn hình ảnh vào bài giảng</h3>
                <p className="text-xs text-slate-500">Tải ảnh từ máy tính hoặc nhập đường dẫn URL ảnh</p>
              </div>
            </div>

            {/* Tabs: Upload / URL */}
            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl mb-4 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setImageTab('upload');
                  setImageUploadError(null);
                }}
                className={`flex-1 py-1.5 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  imageTab === 'upload' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>Tải ảnh từ máy tính</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setImageTab('url');
                  setImageUploadError(null);
                }}
                className={`flex-1 py-1.5 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  imageTab === 'url' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LinkIcon className="w-3.5 h-3.5" />
                <span>Đường dẫn ảnh URL</span>
              </button>
            </div>

            {imageUploadError && (
              <div className="mb-3.5 p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{imageUploadError}</span>
              </div>
            )}

            <div className="space-y-3.5">
              {imageTab === 'upload' ? (
                <div>
                  <input
                    type="file"
                    ref={imageFileInputRef}
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleSelectImageFile(file);
                    }}
                    className="hidden"
                  />
                  <div
                    onClick={() => imageFileInputRef.current?.click()}
                    onDragOver={handleImageDragOver}
                    onDragEnter={handleImageDragOver}
                    onDragLeave={handleImageDragLeave}
                    onDrop={handleImageDrop}
                    className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all ${
                      isImageDragging
                        ? 'border-indigo-600 bg-indigo-50 scale-[1.01] ring-4 ring-indigo-500/10'
                        : 'border-slate-200 hover:border-indigo-400 bg-slate-50/60 hover:bg-indigo-50/20'
                    }`}
                  >
                    {imagePreview ? (
                      <div className="space-y-2">
                        <img
                          src={imagePreview}
                          alt="Xem trước"
                          className="max-h-40 mx-auto rounded-xl object-contain border border-slate-200 shadow-xs"
                        />
                        <p className="text-xs font-bold text-slate-700">{imageFile?.name}</p>
                        <p className="text-xs text-indigo-600 hover:underline">Bấm hoặc kéo thả ảnh khác vào đây để thay đổi</p>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center">
                        <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center mb-2.5 shadow-2xs transition-colors ${
                          isImageDragging ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white border-slate-200 text-indigo-600'
                        }`}>
                          <UploadCloud className="w-6 h-6" />
                        </div>
                        <p className="text-xs font-bold text-slate-800 mb-0.5">
                          {isImageDragging ? 'Thả hình ảnh vào đây ngay...' : 'Bấm để chọn hoặc kéo thả ảnh vào đây'}
                        </p>
                        <p className="text-xs text-slate-500">Hỗ trợ định dạng PNG, JPG, WEBP, GIF, SVG (tối đa 10MB)</p>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Đường dẫn hình ảnh (URL) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="https://example.com/hinh-anh.png"
                    value={imageUrl}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        handleConfirmImage();
                      }
                    }}
                    onChange={(e) => {
                      setImageUrl(e.target.value);
                      setImagePreview(e.target.value);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-xs font-medium"
                  />
                  {imageUrl && (
                    <div className="mt-2 text-center p-2 bg-slate-50 rounded-xl border border-slate-200">
                      <p className="text-xs text-slate-500 mb-1">Xem trước ảnh</p>
                      <img
                        src={imageUrl}
                        alt="Xem trước"
                        onError={() => setImageUploadError('Không thể tải trước hình ảnh từ URL này.')}
                        className="max-h-36 mx-auto rounded-lg object-contain"
                      />
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Chú thích ảnh (Caption - Tùy chọn)
                </label>
                <input
                  type="text"
                  placeholder="VD: Sơ đồ luồng xử lý dữ liệu hệ thống"
                  value={imageCaption}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      handleConfirmImage();
                    }
                  }}
                  onChange={(e) => setImageCaption(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-xs font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mô tả thay thế (Alt text - Tùy chọn)
                </label>
                <input
                  type="text"
                  placeholder="VD: Mô tả nội dung hình ảnh"
                  value={imageAlt}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      handleConfirmImage();
                    }
                  }}
                  onChange={(e) => setImageAlt(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-xs font-medium"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={imageUploading}
                  onClick={() => setShowImageModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  disabled={imageUploading || (imageTab === 'upload' ? !imageFile && !imageUrl : !imageUrl.trim())}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleConfirmImage();
                  }}
                  className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md shadow-indigo-500/20 transition-colors disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  {imageUploading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang tải ảnh lên...</span>
                    </>
                  ) : (
                    <span>Chèn hình ảnh</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* 6. TABLE CONFIGURATION MODAL POPUP */}
      {mounted && showTableModal && typeof document !== 'undefined' && createPortal(
        <div style={{ zIndex: 1000000 }} className="fixed inset-0 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-in zoom-in-95 duration-150 relative">
            <button
              type="button"
              onClick={() => setShowTableModal(false)}
              className="absolute top-4 right-4 p-1.5 text-slate-500 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200 shadow-2xs">
                <TableIcon className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Chèn Bảng Dữ Liệu</h3>
                <p className="text-xs text-slate-500">Tùy chỉnh số lượng hàng và cột cho bảng</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Số hàng (Dòng)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="30"
                    required
                    value={tableRows}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        handleConfirmInsertTable();
                      }
                    }}
                    onChange={(e) => setTableRows(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-xs font-bold text-center"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Số cột
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="15"
                    required
                    value={tableCols}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        handleConfirmInsertTable();
                      }
                    }}
                    onChange={(e) => setTableCols(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-xs font-bold text-center"
                  />
                </div>
              </div>

              {/* Quick Size Presets */}
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1.5">
                  Kích thước nhanh
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { r: 2, c: 2, label: '2 x 2' },
                    { r: 3, c: 3, label: '3 x 3' },
                    { r: 4, c: 3, label: '4 x 3' },
                    { r: 5, c: 4, label: '5 x 4' },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setTableRows(p.r);
                        setTableCols(p.c);
                      }}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                        tableRows === p.r && tableCols === p.c
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-1">
                <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-700 font-medium">
                  <input
                    type="checkbox"
                    checked={tableHasHeader}
                    onChange={(e) => setTableHasHeader(e.target.checked)}
                    className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
                  />
                  <span>Bao gồm dòng tiêu đề (Header row)</span>
                </label>
              </div>

              {/* Preview Info Box */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-center">
                <p className="text-xs text-slate-600 font-medium">
                  Bảng sẽ gồm <strong className="text-emerald-700">{tableRows} hàng</strong> và <strong className="text-emerald-700">{tableCols} cột</strong>
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Khi gõ trong bảng, thanh công cụ Bảng sẽ tự động xuất hiện trên ribbon để bạn thêm/xóa cột và dòng tùy ý.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowTableModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleConfirmInsertTable();
                  }}
                  className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md shadow-emerald-500/20 transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <TableIcon className="w-3.5 h-3.5" />
                  <span>Chèn bảng</span>
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
