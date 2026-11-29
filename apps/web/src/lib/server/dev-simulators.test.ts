import { EnvError } from '@plastix/env';
import { describe, expect, it } from 'vitest';
import { devSimulatorsAllowed } from './dev-simulators.ts';
import { getDuitkuRuntime } from './duitku.ts';

const prodLocal = { NODE_ENV: 'production', ALLOW_DEV_SIMULATORS: '1', APP_URL: 'http://localhost:3000' };

describe('devSimulatorsAllowed', () => {
  it('allows simulators outside production', () => {
    expect(devSimulatorsAllowed({ NODE_ENV: 'development' })).toBe(true);
    expect(devSimulatorsAllowed({ NODE_ENV: 'test' })).toBe(true);
    expect(devSimulatorsAllowed({})).toBe(true);
  });

  it('refuses them in production without the flag', () => {
    expect(devSimulatorsAllowed({ NODE_ENV: 'production', APP_URL: 'http://localhost:3000' })).toBe(false);
    expect(devSimulatorsAllowed({ ...prodLocal, ALLOW_DEV_SIMULATORS: 'true' })).toBe(false);
  });

  it('allows them in a production build served from a loopback host when flagged', () => {
    expect(devSimulatorsAllowed(prodLocal)).toBe(true);
    expect(devSimulatorsAllowed({ ...prodLocal, APP_URL: 'http://127.0.0.1:3000' })).toBe(true);
    expect(devSimulatorsAllowed({ ...prodLocal, APP_URL: 'http://[::1]:3000' })).toBe(true);
  });

  it('keeps refusing them on any other host, even when flagged', () => {
    expect(devSimulatorsAllowed({ ...prodLocal, APP_URL: 'https://plastix.id' })).toBe(false);
    expect(devSimulatorsAllowed({ ...prodLocal, APP_URL: 'https://localhost.plastix.id' })).toBe(false);
    expect(devSimulatorsAllowed({ ...prodLocal, APP_URL: 'not a url' })).toBe(false);
    expect(devSimulatorsAllowed({ NODE_ENV: 'production', ALLOW_DEV_SIMULATORS: '1' })).toBe(false);
  });
});

describe('getDuitkuRuntime in a production build without credentials', () => {
  it('uses the simulator on a flagged loopback host', () => {
    expect(getDuitkuRuntime(prodLocal).isSimulator).toBe(true);
  });

  it('fails closed on the shop domain', () => {
    expect(() => getDuitkuRuntime({ ...prodLocal, APP_URL: 'https://plastix.id' })).toThrow(EnvError);
  });
});
