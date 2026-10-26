import { createHash } from 'node:crypto';
import { gzip } from 'node:zlib';
import type { NextFunction, Request, Response } from 'express';

/** Dưới ngưỡng này nén không đáng (header gzip ~20 byte, tốn CPU). */
export const GZIP_MIN_BYTES = 1024;

export function acceptsGzip(header: string | string[] | undefined): boolean {
  const value = Array.isArray(header) ? header.join(',') : header ?? '';
  return value.split(',').some((part) => {
    const [name, ...params] = part.trim().toLowerCase().split(';');
    if (name !== 'gzip' && name !== '*') return false;
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    return !q || Number(q.slice(2)) > 0;
  });
}

/** ETag yếu theo nội dung JSON: client gửi lại If-None-Match thì trả 304 rỗng (hợp cho các màn polling). */
export function weakEtag(body: Buffer): string {
  return `W/"${createHash('sha1').update(body).digest('base64url')}"`;
}

export function etagMatches(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  return header.split(',').some((tag) => tag.trim() === etag || tag.trim() === '*');
}

/**
 * Phản hồi JSON gọn cho app di động: gắn ETag (GET), trả 304 khi nội dung không đổi, và nén gzip khi client hỗ trợ
 * và body ≥ 1KB (JSON API thường nhỏ đi 70–90%). Viết bằng zlib có sẵn của Node — không thêm dependency.
 * Chỉ bọc `res.json`, nên file tải xuống / stream / Socket.IO không bị ảnh hưởng.
 */
export function jsonResponse() {
  return (req: Request, res: Response, next: NextFunction) => {
    const send = res.json.bind(res);
    res.json = (body?: unknown) => {
      if (res.headersSent) return send(body);
      const raw = Buffer.from(JSON.stringify(body) ?? 'null', 'utf8');
      if (req.method === 'GET' && res.statusCode === 200) {
        const etag = weakEtag(raw);
        res.setHeader('ETag', etag);
        if (etagMatches(req.headers['if-none-match'], etag)) {
          res.status(304).end();
          return res;
        }
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Vary', 'Accept-Encoding');
      if (raw.length < GZIP_MIN_BYTES || !acceptsGzip(req.headers['accept-encoding'])) {
        res.setHeader('Content-Length', raw.length);
        res.end(raw);
        return res;
      }
      gzip(raw, (error, zipped) => {
        if (res.headersSent) return;
        if (error) {
          res.setHeader('Content-Length', raw.length);
          res.end(raw);
          return;
        }
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Length', zipped.length);
        res.end(zipped);
      });
      return res;
    };
    next();
  };
}
