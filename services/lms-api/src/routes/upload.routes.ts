import { Router, Request, Response } from 'express';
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
 * General upload (Images, Videos, Raw Documents like PDF, slides)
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

      const result = await CloudinaryService.uploadBuffer(req.file.buffer, {
        folder,
        resource_type: resourceType,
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
