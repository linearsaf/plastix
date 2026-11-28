import { describe, expect, it } from 'vitest';
import { guardDecision } from './guard.ts';

const user = (over: Partial<{ role: string; emailVerified: boolean; isAnonymous: boolean }> = {}) => ({
  user: { role: 'customer', emailVerified: true, isAnonymous: false, ...over },
});

describe('guardDecision', () => {
  it('sends visitors without a session, and anonymous ones, to sign in', () => {
    expect(guardDecision(null, {})).toBe('sign-in');
    expect(guardDecision(user({ isAnonymous: true }), {})).toBe('sign-in');
  });

  it('asks for a verified email only where required', () => {
    expect(guardDecision(user({ emailVerified: false }), {})).toBe('ok');
    expect(guardDecision(user({ emailVerified: false }), { verified: true })).toBe('verify');
  });

  it('hides staff pages from customers and checks the permission per role', () => {
    expect(guardDecision(user(), { permission: { order: ['read'] } })).toBe('not-found');
    expect(guardDecision(user({ role: 'operator' }), { permission: { order: ['read'] } })).toBe('ok');
    expect(guardDecision(user({ role: 'curator' }), { permission: { order: ['read'] } })).toBe('not-found');
    expect(guardDecision(user({ role: 'owner' }), { staff: true })).toBe('ok');
    expect(guardDecision(user(), { staff: true })).toBe('not-found');
  });
});
