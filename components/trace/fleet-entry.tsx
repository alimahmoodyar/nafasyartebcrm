'use client';
import { useEffect, useState } from 'react';
import { CarFront } from 'lucide-react';
import type { Session } from '@/lib/permissions';
export function FleetEntry({ user }: { user: Session }) {
  const manager =
    user.isAdmin ||
    user.profileReview?.id === 'office-manager' ||
    user.assignedProfileIds?.includes('office-manager');
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (manager) return;
    const controller = new AbortController();
    fetch('/api/fleet?entry=1', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        if (res.ok) {
          const entry = (await res.json()) as { visible: boolean };
          if (!controller.signal.aborted) setVisible(entry.visible);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [user.userId, manager]);
  return manager || visible ? (
    <a className="btn" href="/fleet">
      <CarFront aria-hidden="true" size={18} />
      {manager ? 'مدیریت خودروها' : 'خودروی من'}
    </a>
  ) : null;
}
