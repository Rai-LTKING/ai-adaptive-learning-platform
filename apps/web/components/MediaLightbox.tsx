'use client';

import { X, Download, FileText } from 'lucide-react';
import { safeHref } from '../lib/safe-href';
import { useEscapeClose } from './ui/Overlay';

export interface LightboxMedia {
  url: string;
  type: 'image' | 'video' | 'file';
  name?: string;
}

interface MediaLightboxProps {
  media: LightboxMedia | null;
  onClose: () => void;
}

// Full-screen in-app preview for chat attachments — clicking an image/video/file in a
// message bubble or the media gallery should never navigate away to the raw Cloudinary
// URL in a new tab; it should open here instead.
export default function MediaLightbox({ media, onClose }: MediaLightboxProps) {
  // Esc để đóng (như mọi hộp thoại khác).
  useEscapeClose(Boolean(media), onClose);
  if (!media) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] bg-black/85 flex items-center justify-center p-4 animate-fade-in duration-150"
      onClick={onClose}
    >
      <button
        onClick={onClose}
        className="absolute top-4 right-4 p-2 text-white/80 hover:text-white bg-white/10 hover:bg-white/20 rounded-full transition"
        aria-label="Đóng"
      >
        <X className="w-6 h-6" />
      </button>

      <div onClick={(e) => e.stopPropagation()} className="max-w-4xl max-h-[85vh] w-full flex items-center justify-center">
        {media.type === 'image' ? (
          <img
            src={media.url}
            alt={media.name || 'Hình ảnh'}
            className="max-w-full max-h-[85vh] object-contain rounded-lg shadow-2xl"
          />
        ) : media.type === 'video' ? (
          <video
            src={media.url}
            controls
            autoPlay
            className="max-w-full max-h-[85vh] rounded-lg shadow-2xl bg-black"
          />
        ) : (
          <div className="bg-white rounded-2xl p-6 flex flex-col items-center gap-3 max-w-sm w-full shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <FileText className="w-7 h-7" />
            </div>
            <p className="text-sm font-semibold text-slate-800 text-center break-words">
              {media.name || 'Tệp đính kèm'}
            </p>
            <a
              href={safeHref(media.url)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold transition"
            >
              <Download className="w-4 h-4" />
              <span>Mở / Tải xuống</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
