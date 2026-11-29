import { describe, expect, it } from 'vitest';
import { can, isStaff, ROLES } from './roles.ts';

describe('roles', () => {
  it('knows the PRD roles', () => {
    expect(ROLES).toEqual(['customer', 'owner', 'operator', 'curator']);
  });

  it('owner can do everything, including pricing and printers', () => {
    expect(
      can('owner', { pricing: ['write'], printer: ['write'], order: ['update'], catalog: ['write'] }),
    ).toBe(true);
  });

  it('operator runs orders, production and review but not pricing or catalog', () => {
    expect(can('operator', { order: ['read', 'update'], production: ['update'], review: ['decide'] })).toBe(
      true,
    );
    expect(can('operator', { pricing: ['write'] })).toBe(false);
    expect(can('operator', { catalog: ['write'] })).toBe(false);
  });

  it('only the owner records refunds and changes shop settings (M9)', () => {
    expect(can('owner', { refund: ['write'], settings: ['write'], stock: ['write'] })).toBe(true);
    expect(can('operator', { refund: ['write'] })).toBe(false);
    expect(can('operator', { settings: ['write'] })).toBe(false);
    expect(can('curator', { refund: ['write'] })).toBe(false);
  });

  it('operator may correct stock when swapping spools, curator may not', () => {
    expect(can('operator', { stock: ['write'] })).toBe(true);
    expect(can('curator', { stock: ['write'] })).toBe(false);
  });

  it('curator manages the catalog only', () => {
    expect(can('curator', { catalog: ['read', 'write'] })).toBe(true);
    expect(can('curator', { order: ['read'] })).toBe(false);
  });

  it('customers and unknown roles get nothing', () => {
    expect(can('customer', { order: ['read'] })).toBe(false);
    expect(can('hacker', { order: ['read'] })).toBe(false);
    expect(can(undefined, { order: ['read'] })).toBe(false);
  });

  it('staff = owner, operator, curator', () => {
    expect(['owner', 'operator', 'curator', 'customer', undefined].map(isStaff)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });
});
