// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ParseMessage } from './parse-core.ts';
import { handleParseRequest } from './parse-handler.ts';

describe('handleParseRequest without a DOM (as in a Web Worker)', () => {
  it('reads, hashes and orients the shipped 3MF sample with no DOMParser around', async () => {
    expect(typeof (globalThis as { DOMParser?: unknown }).DOMParser).toBe('undefined');
    const bytes = readFileSync(join(import.meta.dirname, '../../../public/samples/kotak-tutup-2-bagian.3mf'));
    const messages: ParseMessage[] = [];
    await handleParseRequest(
      { file: new File([bytes], 'kotak-tutup-2-bagian.3mf'), hash: true, orient: true },
      (message) => messages.push(message),
    );
    const done = messages.at(-1);

    expect(done?.type).toBe('done');
    if (done?.type !== 'done') return;
    expect(done.model.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(done.model.objects.length).toBeGreaterThan(0);
    expect(done.model.painted).toBe(true);
    expect(done.model.autoRotation?.every(Number.isFinite)).toBe(true);
    expect(messages.filter((m) => m.type === 'progress').at(0)).toMatchObject({ phase: 'read' });
  });
});
