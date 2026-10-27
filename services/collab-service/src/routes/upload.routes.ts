import { Router, Response } from 'express';
import multer from 'multer';
import { CloudinaryService } from '../services/cloudinary.service';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { sendServerError } from '../middlewares/server-error';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
});

router.use(authenticateToken);

// POST /api/upload - Upload image, audio, or document file
router.post('/', upload.single('file'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn tệp tin cần tải lên.' });
    }

    let resourceType: 'image' | 'video' | 'raw' | 'auto' = 'auto';
    const mime = req.file.mimetype;

    if (mime.startsWith('image/')) resourceType = 'image';
    else if (mime.startsWith('video/') || mime.startsWith('audio/')) resourceType = 'video';
    else resourceType = 'raw';

    const result = await CloudinaryService.uploadBuffer(req.file.buffer, {
      folder: 'chat_attachments',
      resource_type: resourceType,
    });

    res.json({
      success: true,
      data: {
        url: result.secure_url,
        fileName: req.file.originalname,
        fileSize: req.file.size,
        mimeType: req.file.mimetype,
        resourceType: result.resource_type,
      },
    });
  } catch (err: any) {
    console.error('Error uploading file in collab-service:', err);
    sendServerError(res, err);
  }
});

export default router;
