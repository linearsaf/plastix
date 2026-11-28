'use client';

import { authClient } from './client.ts';

/** What the shell shows about the signed-in person; anonymous visitors count as signed out. */
export interface Account {
  name: string;
  email: string;
  role: string;
  emailVerified: boolean;
}

/** Read in the browser so public pages stay static; the server still guards every private page. */
export function useAccount(): Account | null {
  const { data } = authClient.useSession();
  const user = data?.user;
  if (!user || user.isAnonymous) return null;
  return {
    name: user.name,
    email: user.email,
    role: user.role ?? 'customer',
    emailVerified: user.emailVerified,
  };
}
