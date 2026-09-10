'use client';

import React, { useState, useRef } from 'react';
import { Upload, Link as LinkIcon, Image as ImageIcon, Video, X, CheckCircle2, Loader2, ExternalLink } from 'lucide-react';
import { uploadFileApi } from '../lib/api';

interface MediaUploadInputProps {
  label: string;
  type: 'image' | 'video';
  folder?: string;
  value: string;
  onChange: (url: string) => void;
  required?: boolean;
  placeholder?: string;
  helperText?: string;
}

export default function MediaUploadInput({
  label,
  type,
  folder = 'general',
  value,
  onChange,
  required = false,
  placeholder,
  helperText,
}: MediaUploadInputProps) {
  // Mode: 'UPLOAD' or 'URL'
  const [mode, setMode] = useState<'UPLOAD' | 'URL'>('UPLOAD');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Detect if current value is YouTube link
  const getYouTubeEmbedUrl = (url: string) => {
    if (!url) return null;
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
    const match = url.match(regExp);
    return match && match[2].length === 11 ? `https://www.youtube.com/embed/${match[2]}` : null;
  };

  const handleFileUpload = async (file: File) => {
    setUploadError('');

    if (type === 'image' && !file.type.startsWith('image/')) {
      setUploadError('Vui lòng chọn tệp hình ảnh hợp lệ (jpg, png, webp, svg)');
      return;
    }

    if (type === 'video' && !file.type.startsWith('video/')) {
      setUploadError('Vui lòng chọn tệp video hợp lệ (mp4, webm, mov, mkv)');
      return;
    }

    // Size check: Image <= 10MB, Video <= 100MB
    const maxSize = type === 'image' ? 10 * 1024 * 1024 : 100 * 1024 * 1024;
    if (file.size > maxSize) {
      setUploadError(`Kích thước tệp vượt quá giới hạn (${type === 'image' ? '10MB' : '100MB'})`);
      return;
    }

    setIsUploading(true);
    try {
      const data = await uploadFileApi(file, { folder, type });
      if (data?.secure_url) {
        onChange(data.secure_url);
      }
    } catch (err: any) {
      setUploadError(err.message || 'Không thể tải tệp lên. Vui lòng thử lại.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
        setDragActive(false);
      }
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  const isUploadedUrl = (url: string) => url?.includes('res.cloudinary.com');
  const ytEmbed = type === 'video' ? getYouTubeEmbedUrl(value) : null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
          {label} {required && <span className="text-red-500">*</span>}
        </label>

        {/* Mode Switcher Tabs */}
        <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-xs font-semibold">
          <button
            type="button"
            onClick={() => setMode('UPLOAD')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all ${
              mode === 'UPLOAD'
                ? 'bg-white text-indigo-700 shadow-xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Tải tệp lên
          </button>
          <button
            type="button"
            onClick={() => setMode('URL')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all ${
              mode === 'URL'
                ? 'bg-white text-indigo-700 shadow-xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LinkIcon className="w-3.5 h-3.5" />
            Dán đường dẫn (URL)
          </button>
        </div>
      </div>

      {/* UPLOAD MODE */}
      {mode === 'UPLOAD' && (
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept={type === 'image' ? 'image/*' : 'video/*'}
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                handleFileUpload(e.target.files[0]);
              }
            }}
          />

          <div
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
            onClick={() => !isUploading && fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-4 sm:p-6 text-center cursor-pointer transition-all ${
              dragActive
                ? 'border-indigo-600 bg-indigo-50/50'
                : 'border-slate-200 hover:border-indigo-400 bg-slate-50/60 hover:bg-slate-50'
            } ${isUploading ? 'opacity-70 pointer-events-none' : ''}`}
          >
            {isUploading ? (
              <div className="flex flex-col items-center justify-center py-2 space-y-2">
                <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
                <p className="text-sm font-bold text-indigo-900">
                  Đang tải {type === 'image' ? 'hình ảnh' : 'video'} lên hệ thống...
                </p>
                <p className="text-xs text-slate-500">Vui lòng chờ trong giây lát</p>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-1 space-y-2">
                <div className="w-10 h-10 rounded-full bg-indigo-100/80 text-indigo-600 flex items-center justify-center shadow-xs">
                  {type === 'image' ? (
                    <ImageIcon className="w-5 h-5" />
                  ) : (
                    <Video className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-semibold text-slate-800">
                    Kéo thả hoặc <span className="text-indigo-600 underline">chọn tệp từ máy tính</span>
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {type === 'image'
                      ? 'Hỗ trợ JPG, PNG, WEBP, SVG (Tối đa 10MB)'
                      : 'Hỗ trợ MP4, WEBM, MOV (Tối đa 100MB)'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* DIRECT URL MODE */}
      {mode === 'URL' && (
        <div className="space-y-1">
          <div className="relative">
            <input
              type="text"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder={
                placeholder ||
                (type === 'image'
                  ? 'https://example.com/image.jpg hoặc liên kết ảnh'
                  : 'https://www.youtube.com/watch?v=... hoặc liên kết video trực tiếp')
              }
              className="w-full pl-9 pr-8 py-2.5 text-xs sm:text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-hidden bg-slate-50/50"
            />
            <LinkIcon className="w-4 h-4 text-slate-600 absolute left-3 top-3" />
            {value && (
              <button
                type="button"
                onClick={() => onChange('')}
                className="absolute right-2.5 top-2.5 p-0.5 text-slate-600 hover:text-red-500 rounded-full"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <p className="text-[11px] text-slate-600">
            {helperText ||
              (type === 'image'
                ? 'Dán liên kết ảnh từ trang web bất kỳ (Unsplash, Pexels, Google...)'
                : 'Hỗ trợ liên kết video trực tiếp hoặc liên kết bài giảng YouTube')}
          </p>
        </div>
      )}

      {/* UPLOAD ERROR DISPLAY */}
      {uploadError && (
        <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-600 font-medium">
          {uploadError}
        </div>
      )}

      {/* MEDIA PREVIEW CARD */}
      {value && (
        <div className="mt-2 p-3 bg-white border border-slate-200 rounded-xl shadow-xs space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-bold text-slate-700">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              {isUploadedUrl(value) ? (
                <span className="text-emerald-700 font-bold">Tệp đã tải lên</span>
              ) : ytEmbed ? (
                <span className="text-rose-600 font-bold">Video YouTube</span>
              ) : (
                <span className="text-slate-600 font-bold">Liên kết ngoài</span>
              )}
            </span>

            <div className="flex items-center gap-2">
              <a
                href={value}
                target="_blank"
                rel="noreferrer"
                className="text-indigo-600 hover:underline flex items-center gap-0.5 text-[11px] font-medium"
              >
                Xem gốc <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={() => onChange('')}
                className="text-red-500 hover:text-red-700 text-[11px] font-bold ml-1"
              >
                Gỡ
              </button>
            </div>
          </div>

          {/* Visual Preview */}
          <div className="relative rounded-lg overflow-hidden bg-slate-100 border border-slate-200">
            {type === 'image' ? (
              <div className="flex justify-center bg-slate-900/5 p-1 max-h-48">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={value}
                  alt="Preview"
                  className="max-h-44 object-contain rounded-md shadow-xs"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              </div>
            ) : ytEmbed ? (
              <div className="aspect-video w-full">
                <iframe
                  src={ytEmbed}
                  title="YouTube Preview"
                  className="w-full h-full rounded-md"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : (
              <video
                src={value}
                controls
                className="w-full max-h-56 bg-black rounded-md"
              >
                Trình duyệt của bạn không hỗ trợ phát video này.
              </video>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
