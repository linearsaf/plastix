import { isStaff } from '@taktils/auth/roles';

/** Browser-side hint only (shows the Admin link); the server decides access. */
export const isStaffRole = (role: string | null | undefined): boolean => isStaff(role);
