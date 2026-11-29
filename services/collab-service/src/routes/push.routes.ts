import { Router, Response } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { sendServerError } from '../middlewares/server-error';
import { isExpoPushToken, registerPushToken, removePushToken } from '../services/push.service';

/** Thiết bị đăng ký / hủy nhận thông báo đẩy (app gọi sau khi đăng nhập và trước khi đăng xuất). */
const router = Router();
router.use(authenticateToken);

const PLATFORMS = new Set(['android', 'ios']);

router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  const { token, platform } = req.body ?? {};
  if (!isExpoPushToken(token)) return res.status(400).json({ success: false, message: 'Mã thông báo đẩy không hợp lệ.' });
  try {
    await registerPushToken(req.user!.id, token, PLATFORMS.has(platform) ? platform : 'android');
    res.json({ success: true });
  } catch (error) {
    sendServerError(res, error);
  }
});

router.delete('/', async (req: AuthenticatedRequest, res: Response) => {
  const { token } = req.body ?? {};
  if (!isExpoPushToken(token)) return res.status(400).json({ success: false, message: 'Mã thông báo đẩy không hợp lệ.' });
  try {
    await removePushToken(req.user!.id, token);
    res.json({ success: true });
  } catch (error) {
    sendServerError(res, error);
  }
});

export default router;
