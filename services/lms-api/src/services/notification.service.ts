import { NotificationType } from '@prisma/client';
import { prisma } from '../prisma';
import { publishToUser } from './realtime-bridge.service';

export interface CreateNotificationParams {
  userId: string;
  title: string;
  message: string;
  type?: NotificationType;
  linkUrl?: string | null;
}

/**
 * Tạo một thông báo mới cho người dùng và đẩy realtime tới chuông thông báo
 * (room `user:<id>` của collab-service).
 */
export async function createNotification(params: CreateNotificationParams) {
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
    void publishToUser(params.userId, 'notification:new', notification);
    return notification;
  } catch (error: any) {
    console.error('Lỗi khi tạo thông báo:', error.message);
    return null;
  }
}

/**
 * Thông báo khi Sinh viên nộp bài tập
 * Gửi cho cả Giảng viên (để chấm) và Sinh viên (xác nhận)
 */
export async function notifyAssignmentSubmitted(params: {
  studentId: string;
  studentName: string;
  instructorId: string;
  courseId: string;
  courseTitle: string;
  assignmentId: string;
  assignmentTitle: string;
  /** Sinh viên sửa lại bài đã nộp. */
  isEdit?: boolean;
}) {
  const { studentId, studentName, instructorId, courseId, courseTitle, assignmentId, assignmentTitle, isEdit } = params;

  // 1. Thông báo cho Giảng viên
  if (instructorId && instructorId !== studentId) {
    await createNotification({
      userId: instructorId,
      title: isEdit ? 'Học viên vừa sửa bài đã nộp' : 'Học viên vừa nộp bài tập mới',
      message: isEdit
        ? `Sinh viên ${studentName} đã sửa bài nộp "${assignmentTitle}" trong khóa học "${courseTitle}".`
        : `Sinh viên ${studentName} đã nộp bài tập "${assignmentTitle}" trong khóa học "${courseTitle}".`,
      type: NotificationType.ASSIGNMENT_SUBMITTED,
      linkUrl: `/courses/${courseId}?tab=assignments&action=view_submissions&assignmentId=${assignmentId}`,
    });
  }

  // 2. Xác nhận nộp bài cho Sinh viên
  await createNotification({
    userId: studentId,
    title: isEdit ? 'Đã cập nhật bài nộp' : 'Nộp bài tập thành công!',
    message: isEdit
      ? `Bạn đã sửa bài nộp "${assignmentTitle}" trong môn học "${courseTitle}". Giảng viên sẽ thấy thời gian sửa bài.`
      : `Bạn đã nộp thành công bài tập "${assignmentTitle}" trong môn học "${courseTitle}". Vui lòng chờ Giảng viên chấm điểm.`,
    type: NotificationType.ASSIGNMENT_SUBMITTED,
    linkUrl: `/courses/${courseId}?tab=assignments`,
  });
}

/**
 * Thông báo khi Giảng viên chấm điểm bài tập
 * Gửi cho Sinh viên
 */
export async function notifyAssignmentGraded(params: {
  studentId: string;
  courseId: string;
  courseTitle: string;
  assignmentTitle: string;
  score: number;
  maxScore: number;
  feedback?: string;
}) {
  const { studentId, courseId, courseTitle, assignmentTitle, score, maxScore, feedback } = params;

  await createNotification({
    userId: studentId,
    title: 'Bài tập của bạn đã được chấm điểm! 🎓',
    message: `Bài tập "${assignmentTitle}" (${courseTitle}) đã có điểm: ${score}/${maxScore}.${
      feedback ? ` Lời phê: "${feedback}"` : ''
    }`,
    type: NotificationType.ASSIGNMENT_GRADED,
    linkUrl: `/courses/${courseId}?tab=grades`,
  });
}

/**
 * Thông báo khi có buổi học trực tuyến mới được tạo
 */
export async function notifyClassSessionScheduled(params: {
  enrolledStudentIds: string[];
  courseId: string;
  courseTitle: string;
  sessionTitle: string;
  startTime: Date;
  meetingUrl?: string | null;
}) {
  const { enrolledStudentIds, courseId, courseTitle, sessionTitle, startTime, meetingUrl } = params;

  const dateFormatted = startTime.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  });

  const promises = enrolledStudentIds.map((studentId) =>
    createNotification({
      userId: studentId,
      title: 'Lịch học trực tuyến mới 🎥',
      message: `Giảng viên đã xếp lịch "${sessionTitle}" (${courseTitle}) vào lúc ${dateFormatted}. Hãy chuẩn bị tham gia!`,
      type: NotificationType.CLASS_SESSION_REMINDER,
      linkUrl: meetingUrl || `/courses/${courseId}?tab=calendar`,
    })
  );

  await Promise.allSettled(promises);
}
