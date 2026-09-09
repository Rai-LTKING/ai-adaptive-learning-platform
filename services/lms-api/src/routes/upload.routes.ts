import { Router, Request, Response } from 'express';
import path from 'path';
import multer from 'multer';
import { CloudinaryService } from '../services/cloudinary.service';
import { authenticateToken } from '../middlewares/auth.middleware';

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

      // Validate mimetype
      if (!req.file.mimetype.startsWith('image/')) {
        return res.status(400).json({
          success: false,
          message: 'Tệp tải lên không phải là hình ảnh hợp lệ (jpg, png, webp, svg, ...)',
        });
      }

      // Dynamic subfolder: 'avatars', 'thumbnails', 'general'
      const folder = (req.body.folder as string) || (req.query.folder as string) || 'images';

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
      console.error('Error uploading image to Cloudinary:', error);
      return res.status(500).json({
        success: false,
        message: error.message || 'Lỗi khi tải hình ảnh lên Cloudinary',
      });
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

      // Validate video mimetype
      if (!req.file.mimetype.startsWith('video/')) {
        return res.status(400).json({
          success: false,
          message: 'Tệp tải lên không phải là video hợp lệ (mp4, webm, mov, mkv, ...)',
        });
      }

      const folder = (req.body.folder as string) || (req.query.folder as string) || 'videos';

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
      console.error('Error uploading video to Cloudinary:', error);
      return res.status(500).json({
        success: false,
        message: error.message || 'Lỗi khi tải video lên Cloudinary',
      });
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

      const folder = (req.body.folder as string) || (req.query.folder as string) || 'general';
      const isVideo = req.file.mimetype.startsWith('video/');
      const isImage = req.file.mimetype.startsWith('image/');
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
      console.error('Error in general upload to Cloudinary:', error);
      return res.status(500).json({
        success: false,
        message: error.message || 'Lỗi khi tải tệp lên Cloudinary',
      });
    }
  }
);

/**
 * GET /api/upload/download
 * Safe download proxy that sets Content-Disposition headers with original filename & extension
 */
uploadRouter.get(
  '/download',
  async (req: Request, res: Response) => {
    try {
      const fileUrl = req.query.url as string;
      const customFilename = req.query.filename as string;

      if (!fileUrl) {
        return res.status(400).json({ success: false, message: 'Thiếu đường dẫn tệp (url)' });
      }

      const response = await fetch(fileUrl);
      if (!response.ok) {
        return res.status(response.status).json({ success: false, message: 'Không thể tải tệp từ liên kết nguồn' });
      }

      let filename = customFilename;
      if (!filename) {
        const parsedUrl = new URL(fileUrl);
        filename = path.basename(parsedUrl.pathname);
      }

      const contentType = response.headers.get('content-type') || 'application/octet-stream';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`);

      const arrayBuffer = await response.arrayBuffer();
      return res.send(Buffer.from(arrayBuffer));
    } catch (error: any) {
      return res.status(500).json({ success: false, message: error.message });
    }
  }
);
