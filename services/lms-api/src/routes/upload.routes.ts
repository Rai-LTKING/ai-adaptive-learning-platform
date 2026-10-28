import { Router, Request, Response } from 'express';
import path from 'path';
import multer from 'multer';
import { CloudinaryService } from '../services/cloudinary.service';
import { authenticateToken } from '../middlewares/auth.middleware';
import { DOWNLOAD_TIMEOUT_MS, isAllowedDownloadUrl, MAX_DOWNLOAD_BYTES, safeDownloadName } from '../modules/upload/download-guard';
import { checkUpload, safeUploadFolder } from '../modules/upload/upload-check';
import { sendServerError } from '../middlewares/server-error';

export const uploadRouter = Router();

// Configure multer memory storage
const storage = multer.memoryStorage();

const upload = multer({
  storage,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB limit
  },
});

/**
 * POST /api/upload/image
 * Upload image to Cloudinary (Avatars, Course Thumbnails, Lesson illustrations)
 */
uploadRouter.post(
  '/image',
  authenticateToken,
  upload.single('file'),
  async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: 'Vui lòng chọn tệp hình ảnh để tải lên',
        });
      }

      // Kiểm tra chữ ký nhị phân thật, không tin Content-Type trình duyệt khai báo (SVG/HTML bị từ chối).
      const verdict = await checkUpload('image', req.file.buffer, req.file.originalname);
      if (!verdict.ok) {
        return res.status(400).json({ success: false, code: 'UPLOAD_TYPE_REJECTED', message: verdict.message });
      }

      const folder = safeUploadFolder(req.body.folder ?? req.query.folder, 'images');

      const result = await CloudinaryService.uploadBuffer(req.file.buffer, {
        folder,
        resource_type: 'image',
      });

      return res.status(200).json({
        success: true,
        message: 'Tải hình ảnh lên Cloudinary thành công',
        data: result,
      });
    } catch (error: any) {
      return sendServerError(res, error);
    }
  }
);

/**
 * POST /api/upload/video
 * Upload video to Cloudinary (Lesson lectures, Course demos)
 */
uploadRouter.post(
  '/video',
  authenticateToken,
  upload.single('file'),
  async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: 'Vui lòng chọn tệp video để tải lên',
        });
      }

      const verdict = await checkUpload('video', req.file.buffer, req.file.originalname);
      if (!verdict.ok) {
        return res.status(400).json({ success: false, code: 'UPLOAD_TYPE_REJECTED', message: verdict.message });
      }

      const folder = safeUploadFolder(req.body.folder ?? req.query.folder, 'videos');

      const result = await CloudinaryService.uploadBuffer(req.file.buffer, {
        folder,
        resource_type: 'video',
      });

      return res.status(200).json({
        success: true,
        message: 'Tải video lên Cloudinary thành công',
        data: result,
      });
    } catch (error: any) {
      return sendServerError(res, error);
    }
  }
);


/**
 * POST /api/upload
 * General upload (Images, Videos, Raw Documents like PDF, slides, DOCX)
 */
uploadRouter.post(
  '/',
  authenticateToken,
  upload.single('file'),
  async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: 'Vui lòng chọn tệp để tải lên',
        });
      }

      const folder = safeUploadFolder(req.body.folder ?? req.query.folder, 'general');
      // Loại tài nguyên theo chữ ký thật của tệp; tệp khai báo là ảnh/video phải đúng là ảnh/video.
      const declaredKind = req.file.mimetype.startsWith('image/') ? 'image' : req.file.mimetype.startsWith('video/') ? 'video' : 'file';
      const verdict = await checkUpload(declaredKind, req.file.buffer, req.file.originalname);
      if (!verdict.ok) {
        return res.status(400).json({ success: false, code: 'UPLOAD_TYPE_REJECTED', message: verdict.message });
      }
      const isVideo = verdict.mime.startsWith('video/');
      const isImage = verdict.mime.startsWith('image/');
      const resourceType = isVideo ? 'video' : isImage ? 'image' : 'raw';

      // Preserve original extension and name for Cloudinary
      // Essential for raw files (docx, doc, pdf, pptx, xlsx, zip) so Cloudinary retains the extension on download
      const originalExt = path.extname(req.file.originalname || '');
      const rawBaseName = path.basename(req.file.originalname || 'file', originalExt);
      const cleanBaseName = rawBaseName
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd').replace(/Đ/g, 'D')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .substring(0, 50) || 'file';

      const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const publicId = resourceType === 'raw' && originalExt
        ? `${cleanBaseName}_${uniqueSuffix}${originalExt}`
        : `${cleanBaseName}_${uniqueSuffix}`;

      const result = await CloudinaryService.uploadBuffer(req.file.buffer, {
        folder,
        resource_type: resourceType,
        public_id: publicId,
      });

      return res.status(200).json({
        success: true,
        message: 'Tải tệp lên Cloudinary thành công',
        data: result,
      });
    } catch (error: any) {
      return sendServerError(res, error);
    }
  }
);

/**
 * GET /api/upload/download
 * Tải tệp đính kèm (bài nộp, tài liệu) kèm tên gốc. Chỉ người đã đăng nhập, chỉ tệp nằm trong tài khoản
 * Cloudinary của hệ thống, không theo chuyển hướng, có giới hạn thời gian và dung lượng.
 */
uploadRouter.get(
  '/download',
  authenticateToken,
  async (req: Request, res: Response) => {
    const fileUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!fileUrl) {
      return res.status(400).json({ success: false, message: 'Thiếu đường dẫn tệp (url)' });
    }
    if (!isAllowedDownloadUrl(fileUrl, process.env.CLOUDINARY_CLOUD_NAME ?? '')) {
      return res.status(400).json({ success: false, code: 'DOWNLOAD_URL_NOT_ALLOWED', message: 'Chỉ tải được tệp lưu trên hệ thống.' });
    }

    try {
      const response = await fetch(fileUrl, { redirect: 'manual', signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
      if (!response.ok || !response.body) {
        return res.status(502).json({ success: false, message: 'Không tải được tệp từ kho lưu trữ.' });
      }
      const declared = Number(response.headers.get('content-length') ?? 0);
      if (declared > MAX_DOWNLOAD_BYTES) {
        return res.status(413).json({ success: false, message: 'Tệp quá lớn để tải qua hệ thống.' });
      }

      const filename = safeDownloadName(typeof req.query.filename === 'string' ? req.query.filename : undefined, fileUrl);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
      if (declared > 0) res.setHeader('Content-Length', String(declared));

      let received = 0;
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > MAX_DOWNLOAD_BYTES) {
          await reader.cancel();
          res.destroy();
          return;
        }
        if (!res.write(value)) await new Promise((resolve) => res.once('drain', resolve));
      }
      return res.end();
    } catch (error) {
      console.error('Download proxy failed:', error);
      if (res.headersSent) return res.destroy();
      return res.status(502).json({ success: false, message: 'Không tải được tệp từ kho lưu trữ.' });
    }
  }
);
