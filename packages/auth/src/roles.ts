import { createAccessControl } from 'better-auth/plugins/access';
import { adminAc, defaultStatements } from 'better-auth/plugins/admin/access';

/** PRD §9 roles. `customer` is every shopper; the other three are staff. */
export const ROLES = ['customer', 'owner', 'operator', 'curator'] as const;
export type Role = (typeof ROLES)[number];

export const statement = {
  ...defaultStatements,
  order: ['read', 'update'],
  production: ['read', 'update'],
  review: ['read', 'decide'],
  catalog: ['read', 'write'],
  pricing: ['read', 'write'],
  printer: ['write'],
  report: ['read'],
  refund: ['write'],
  settings: ['write'],
  stock: ['write'],
} as const;

export type Resource = keyof typeof statement;
export type Permission = { [R in Resource]?: Array<(typeof statement)[R][number]> };

export const ac = createAccessControl(statement);

export const roles = {
  customer: ac.newRole({}),
  owner: ac.newRole({
    ...adminAc.statements,
    order: ['read', 'update'],
    production: ['read', 'update'],
    review: ['read', 'decide'],
    catalog: ['read', 'write'],
    pricing: ['read', 'write'],
    printer: ['write'],
    report: ['read'],
    refund: ['write'],
    settings: ['write'],
    stock: ['write'],
  }),
  operator: ac.newRole({
    order: ['read', 'update'],
    production: ['read', 'update'],
    review: ['read', 'decide'],
    report: ['read'],
    // Correcting stock when a spool is swapped happens beside the printer.
    stock: ['write'],
  }),
  curator: ac.newRole({ catalog: ['read', 'write'] }),
};

const isRole = (role: string | null | undefined): role is Role => ROLES.includes(role as Role);

/** Server-side permission check; unknown or missing roles get nothing. */
export function can(role: string | null | undefined, permission: Permission): boolean {
  if (!isRole(role)) return false;
  return roles[role].authorize(permission as never).success;
}

export const isStaff = (role: string | null | undefined): boolean => isRole(role) && role !== 'customer';
