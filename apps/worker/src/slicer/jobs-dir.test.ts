import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createJobsDir } from './jobs-dir.ts';

describe('jobs dir pruning', () => {
  let root = '';
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'taktils-jobs-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('removes job directories untouched for longer than the cutoff and keeps fresh ones and stray files', async () => {
    const now = new Date('2026-11-30T03:00:00Z');
    const old = new Date(now.getTime() - 25 * 3600 * 1000);
    for (const name of ['slice-old', 'slice-fresh']) {
      await mkdir(join(root, name));
      await writeFile(join(root, name, 'model.stl'), 'x');
    }
    await writeFile(join(root, 'README'), 'not a job');
    await utimes(join(root, 'slice-old'), old, old);
    await utimes(join(root, 'README'), old, old);

    const dir = createJobsDir({ hostDir: root, sandboxDir: '/jobs' });
    expect(await dir.pruneStale(24 * 3600 * 1000, now)).toEqual(['slice-old']);
    expect((await readdir(root)).sort()).toEqual(['README', 'slice-fresh']);
  });

  it('treats a missing jobs dir as nothing to prune', async () => {
    const dir = createJobsDir({ hostDir: join(root, 'missing'), sandboxDir: '/jobs' });
    expect(await dir.pruneStale(1000)).toEqual([]);
  });
});
