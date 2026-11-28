import type { ReactNode } from 'react';
import { requireSession } from '@/lib/auth/server.ts';

/** Every /admin page is staff-only, checked on the server: customers get a 404, guests sign in. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireSession('/admin', { staff: true });
  return children;
}
