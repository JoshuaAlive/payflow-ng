'use client';

import { Bell, CheckCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ApiError, apiRequest } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { AuthUser } from '@/types/auth';

interface NotificationRow {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export default function NotificationsPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    const list = await apiRequest<NotificationRow[]>('/notifications');
    setItems(list);
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const me = await apiRequest<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        setUser(me.user);
        await loadNotifications();
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [router, loadNotifications]);

  async function handleMarkRead(id: string) {
    await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
    await loadNotifications();
  }

  async function handleMarkAllRead() {
    await apiRequest('/notifications/read-all', { method: 'POST' });
    await loadNotifications();
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="h-48 animate-pulse rounded-xl border border-border-subtle bg-surface" />
      </main>
    );
  }

  if (!user) return null;

  const hasUnread = items.some((i) => !i.isRead);

  return (
    <AppShell
      user={user}
      pageTitle="Notifications"
      pageDescription="Updates about payroll runs, approvals, payments, and leave decisions."
      headerAction={
        hasUnread && (
          <Button variant="outline" size="sm" onClick={handleMarkAllRead}>
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            Mark all as read
          </Button>
        )
      }
    >
      <Card className="p-0 overflow-hidden">
        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-muted">
            <Bell className="h-6 w-6" aria-hidden="true" />
            <p className="text-sm">You&apos;re all caught up. No notifications yet.</p>
          </div>
        ) : (
          <ul className="divide-y divide-border-subtle">
            {items.map((n) => (
              <li
                key={n.id}
                className={`flex flex-col justify-between gap-3 px-6 py-4 sm:flex-row sm:items-center ${
                  n.isRead ? 'bg-surface' : 'bg-primary-tint/50'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-navy">{n.title}</span>
                    <Badge variant={n.isRead ? 'neutral' : 'info'}>{n.type}</Badge>
                  </div>
                  <p className="text-sm text-ink">{n.message}</p>
                  <p className="text-xs tabular-nums text-muted">{formatDate(n.createdAt)}</p>
                </div>
                {!n.isRead && (
                  <Button variant="outline" size="sm" onClick={() => handleMarkRead(n.id)}>
                    Mark read
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </AppShell>
  );
}
