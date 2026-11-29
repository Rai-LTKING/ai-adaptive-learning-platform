import { NotificationType } from '@prisma/client';
import { Server } from 'socket.io';
import { prisma } from '../prisma';
import { notificationPayload, sendPushToUsers } from './push.service';

export interface CreateNotificationParams {
  userId: string;
  title: string;
  message: string;
  type?: NotificationType;
  linkUrl?: string | null;
}

/**
 * Create a persisted Notification row and push it live to the user's socket
 * room if they're connected. Mirrors lms-api's notification.service.ts so
 * both services write to the same shared `Notifications` table.
 */
export async function createNotification(io: Server | undefined, params: CreateNotificationParams) {
  try {
    const notification = await prisma.notifications.create({
      data: {
        user_id: params.userId,
        title: params.title,
        message: params.message,
        type: params.type || NotificationType.SYSTEM,
        link_url: params.linkUrl || undefined,
        is_read: false,
      },
    });

    io?.to(`user:${params.userId}`).emit('notification:new', notification);
    void sendPushToUsers([params.userId], notificationPayload(notification), `n:${notification.id}`);

    return notification;
  } catch (error: any) {
    console.error('Error creating notification:', error.message);
    return null;
  }
}
