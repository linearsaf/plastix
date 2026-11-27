import { PRIORITY, type SliceJobData } from '@plastix/queue';
import { describe, expect, it } from 'vitest';
import { enqueuePreslice } from './preslice.ts';

const MODEL = '0193a5f0-7c4e-7a8b-9c2d-1e3f4a5b6c7d';

async function run(allowedMaterialCodes: string[], allowedPresetCodes: string[] = []) {
  const queued: SliceJobData[] = [];
  const ids = await enqueuePreslice(
    { modelFileId: MODEL, allowedMaterialCodes, allowedPresetCodes },
    async (d) => {
      queued.push(d);
      return `slice-${queued.length}`;
    },
  );
  return { ids, queued };
}

describe('enqueuePreslice', () => {
  it('queues PLA on every preset and PETG on Standar for an item allowing both', async () => {
    const { ids, queued } = await run(['PLA', 'PETG', 'ABS']);
    expect(ids).toHaveLength(5);
    expect(queued.map((d) => `${d.materialCode}:${d.presetCode}`)).toEqual([
      'PLA:detail',
      'PLA:standar',
      'PLA:cepat',
      'PLA:kuat',
      'PETG:standar',
    ]);
  });

  it('only queues what the item allows', async () => {
    expect((await run(['PLA'])).ids).toHaveLength(4);
    expect((await run(['PLA', 'PETG'], ['standar'])).queued.map((d) => d.materialCode)).toEqual([
      'PLA',
      'PETG',
    ]);
    expect((await run(['ABS', 'TPU'])).ids).toHaveLength(0);
  });

  it('queues at catalog priority, default scale, file orientation and the 0.4 mm nozzle', async () => {
    const { queued } = await run(['PLA']);
    for (const d of queued) {
      expect(d).toMatchObject({
        source: 'preslice',
        scaleFactorBp: 10_000,
        rotationDeg: null,
        nozzleMm: 0.4,
      });
      expect(PRIORITY[d.source]).toBe(10);
    }
  });
});
