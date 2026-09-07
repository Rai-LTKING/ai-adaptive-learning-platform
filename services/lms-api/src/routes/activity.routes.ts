import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';

const router = Router();

const activitySchema = z.object({
  event_type: z.string().min(2),
  entity_type: z.string().min(2),
  entity_id: z.string().optional(),
  metadata: z.record(z.any()).optional()
});

router.post('/', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const validated = activitySchema.parse(req.body);

    const log = await prisma.activity_Logs.create({
      data: {
        user_id: req.user!.id,
        event_type: validated.event_type,
        entity_type: validated.entity_type,
        entity_id: validated.entity_id,
        metadata: validated.metadata || {}
      }
    });

    return res.status(201).json({ success: true, data: { log } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/my', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const logs = await prisma.activity_Logs.findMany({
      where: { user_id: req.user!.id },
      orderBy: { created_at: 'desc' },
      take: 50
    });

    return res.json({ success: true, data: { logs } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
