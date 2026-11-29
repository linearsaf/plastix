import { describe, expect, it } from 'vitest';
import { staffApiDecision } from './staff-api.ts';

const session = (role: string, isAnonymous = false) => ({ user: { role, isAnonymous } });

describe('staffApiDecision', () => {
  it('asks guests and anonymous visitors to sign in', () => {
    expect(staffApiDecision(null, { order: ['read'] })).toBe(401);
    expect(staffApiDecision(session('owner', true), { order: ['read'] })).toBe(401);
  });

  it('forbids customers and roles without the permission', () => {
    expect(staffApiDecision(session('customer'), { order: ['read'] })).toBe(403);
    expect(staffApiDecision(session('curator'), { order: ['read'] })).toBe(403);
    expect(staffApiDecision(session('operator'), { refund: ['write'] })).toBe(403);
  });

  it('lets staff with the permission through', () => {
    expect(staffApiDecision(session('operator'), { order: ['update'] })).toBe('ok');
    expect(staffApiDecision(session('owner'), { refund: ['write'] })).toBe('ok');
  });
});
