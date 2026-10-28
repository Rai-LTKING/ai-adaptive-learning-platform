import { Router, Response } from 'express';
import multer from 'multer';
import { CloudinaryService } from '../services/cloudinary.service';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { sendServerError } from '../middlewares/server-error';
import { checkUpload } from '../services/upload-check';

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

    // Kiểm tra chữ ký nhị phân thật: tệp khai báo là ảnh/âm thanh/video phải đúng loại đó; SVG/HTML/tệp chạy bị từ chối.
    const declared = req.file.mimetype;
    const kind = declared.startsWith('image/') ? 'image' : declared.startsWith('video/') || declared.startsWith('audio/') ? 'video' : 'file';
    const verdict = await checkUpload(kind, req.file.buffer, req.file.originalname);
    if (!verdict.ok) {
      return res.status(400).json({ success: false, code: 'UPLOAD_TYPE_REJECTED', message: verdict.message });
    }
    const mime = verdict.mime;
    const resourceType: 'image' | 'video' | 'raw' = mime.startsWith('image/') ? 'image' : mime.startsWith('video/') || mime.startsWith('audio/') ? 'video' : 'raw';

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
        mimeType: mime,
        resourceType: result.resource_type,
      },
    });
  } catch (err: any) {
    sendServerError(res, err);
  }
});

export default router;
