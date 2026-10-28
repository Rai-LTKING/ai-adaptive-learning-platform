import React from 'react';
import Image from 'next/image';
import { cn } from './cn';

/** Host đã khai báo trong next.config.js (remotePatterns): ảnh được Next resize, nén WebP/AVIF và lazy-load. */
const OPTIMIZED_HOSTS = new Set(['res.cloudinary.com', 'images.unsplash.com']);

export function isOptimizableImage(src: string): boolean {
  try {
    const url = new URL(src);
    return url.protocol === 'https:' && OPTIMIZED_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Ảnh phủ kín khung cha (khung cha phải `relative` và có kích thước). Ảnh Cloudinary/Unsplash đi qua next/image;
 * URL khác (giảng viên dán link ngoài) dùng <img> thường để không bị chặn bởi danh sách host.
 */
export function CoverImage({ src, alt = '', sizes = '(max-width: 768px) 100vw, 33vw', priority, className }: { src: string; alt?: string; sizes?: string; priority?: boolean; className?: string }) {
  if (isOptimizableImage(src)) {
    return <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className={cn('object-cover', className)} />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading={priority ? 'eager' : 'lazy'} className={cn('absolute inset-0 h-full w-full object-cover', className)} />;
}
