import { can, isStaff, type Permission } from '@taktils/auth/roles';

export interface GuardSession {
  user: {
    role?: string | null | undefined;
    emailVerified: boolean;
    isAnonymous?: boolean | null | undefined;
  };
}

export interface GuardOptions {
  /** Checkout and similar need a verified email (PRD §8). */
  verified?: boolean;
  /** Any of owner, operator, curator. */
  staff?: boolean;
  permission?: Permission;
}

export type GuardDecision = 'ok' | 'sign-in' | 'verify' | 'not-found';

/** What a protected page does with the current session; staff pages are 404 for everyone else. */
export function guardDecision(session: GuardSession | null, options: GuardOptions): GuardDecision {
  if (!session || session.user.isAnonymous) return 'sign-in';
  const role = session.user.role;
  if (options.staff && !isStaff(role)) return 'not-found';
  if (options.permission && !can(role, options.permission)) return 'not-found';
  if (options.verified && !session.user.emailVerified) return 'verify';
  return 'ok';
}
