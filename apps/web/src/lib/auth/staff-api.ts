import { can, type Permission } from '@plastix/auth/roles';
import { type AppSession, getSession } from './server.ts';

type StaffSessionLike = {
  user: { role?: string | null | undefined; isAnonymous?: boolean | null | undefined };
};

/** 401 for guests and anonymous visitors, 403 without the permission. */
export function staffApiDecision(session: StaffSessionLike | null, permission: Permission): 'ok' | 401 | 403 {
  if (!session || session.user.isAnonymous) return 401;
  return can(session.user.role, permission) ? 'ok' : 403;
}

export type StaffApiResult = { ok: true; session: AppSession } | { ok: false; response: Response };

/** Gate for /api/admin route handlers; pages use `requireSession(..., { staff, permission })`. */
export async function requireStaffApi(permission: Permission): Promise<StaffApiResult> {
  const session = await getSession();
  const decision = staffApiDecision(session, permission);
  if (decision === 'ok' && session) return { ok: true, session };
  const status = decision === 'ok' ? 401 : decision;
  return {
    ok: false,
    response: Response.json({ reason: status === 401 ? 'unauthenticated' : 'forbidden' }, { status }),
  };
}
