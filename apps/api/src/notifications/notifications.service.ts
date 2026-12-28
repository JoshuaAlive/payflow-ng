import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType } from '@prisma/client';
import { AuthUser } from '../auth/types/auth-user.type';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: {
    organisationId?: string | null;
    userId: string;
    type?: NotificationType;
    title: string;
    message: string;
  }) {
    return this.prisma.notification.create({
      data: {
        organisationId: input.organisationId ?? null,
        userId: input.userId,
        type: input.type ?? NotificationType.INFO,
        title: input.title,
        message: input.message,
      },
    });
  }

  async listMine(actor: AuthUser) {
    return this.prisma.notification.findMany({
      where: { userId: actor.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async unreadCount(actor: AuthUser) {
    const count = await this.prisma.notification.count({
      where: { userId: actor.id, isRead: false },
    });
    return { unreadCount: count };
  }

  async markRead(actor: AuthUser, notificationId: string) {
    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId: actor.id },
    });
    if (!existing) {
      throw new NotFoundException('Notification not found');
    }

    return this.prisma.notification.update({
      where: { id: existing.id },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async markAllRead(actor: AuthUser) {
    await this.prisma.notification.updateMany({
      where: { userId: actor.id, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { message: 'All notifications marked as read' };
  }
}
