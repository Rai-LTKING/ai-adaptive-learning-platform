import { prisma } from '../prisma';

/**
 * Increment contribution_points for a workspace member atomically, then recalculate
 * contribution_percentage across the workspace. Shared between the socket gateway
 * (chat/whiteboard/kanban activity) and REST routes (e.g. saving a Live Doc link).
 * Silently ignores if the user is not a member — contribution tracking should never
 * block the realtime/REST flow it's attached to.
 */
export async function addContributionPoints(workspaceId: string, userId: string, points: number): Promise<void> {
  try {
    await prisma.workspace_Members.updateMany({
      where: { workspace_id: workspaceId, user_id: userId },
      data: {
        contribution_points: { increment: points },
        last_active_at: new Date(),
      },
    });

    // Recalculate contribution_percentage for all members in the workspace
    const members = await prisma.workspace_Members.findMany({
      where: { workspace_id: workspaceId },
      select: { id: true, contribution_points: true },
    });

    const total = members.reduce((sum, m) => sum + m.contribution_points, 0);
    if (total > 0) {
      await Promise.all(
        members.map((m) =>
          prisma.workspace_Members.update({
            where: { id: m.id },
            data: {
              contribution_percentage: parseFloat(((m.contribution_points / total) * 100).toFixed(2)),
            },
          })
        )
      );
    }
  } catch {
    // Non-critical: contribution tracking should never block real-time flow
  }
}
