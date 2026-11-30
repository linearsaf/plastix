import { EnvError } from '@taktils/env';
import { describe, expect, it } from 'vitest';
import { getDuitkuRuntime } from './duitku.ts';

const prodLocal = { NODE_ENV: 'production', ALLOW_DEV_SIMULATORS: '1', APP_URL: 'http://localhost:3000' };

describe('getDuitkuRuntime in a production build without credentials', () => {
  it('uses the simulator on a flagged loopback host', () => {
    expect(getDuitkuRuntime(prodLocal).isSimulator).toBe(true);
  });

  it('fails closed on the shop domain', () => {
    expect(() => getDuitkuRuntime({ ...prodLocal, APP_URL: 'https://taktils.com' })).toThrow(EnvError);
  });
});
