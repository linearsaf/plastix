import { createConnection } from 'node:net';
import { LineTransport, MAX_RESPONSE_BYTES, SlicerTransportError } from './transport.ts';

/** Unix socket to `runner.py --serve` (prod, Linux, CI). One connection per request. */
export class SocketTransport extends LineTransport {
  readonly socketPath: string;

  constructor(options: { socketPath: string; graceMs?: number }) {
    super(options.graceMs);
    this.socketPath = options.socketPath;
  }

  protected exchange(line: string, timeoutMs: number, signal?: AbortSignal): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = createConnection(this.socketPath);
      const chunks: Buffer[] = [];
      let size = 0;
      let settled = false;
      const finish = (err: SlicerTransportError | null, value?: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        socket.destroy();
        if (err) reject(err);
        else resolve(value ?? '');
      };
      const onAbort = () => finish(new SlicerTransportError('timeout', 'Slicer request aborted'));
      const timer = setTimeout(
        () => finish(new SlicerTransportError('timeout', `Sandbox did not answer within ${timeoutMs} ms`)),
        timeoutMs,
      );
      signal?.addEventListener('abort', onAbort, { once: true });

      socket.on('connect', () => socket.write(line));
      socket.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_RESPONSE_BYTES) {
          finish(new SlicerTransportError('protocol', 'Sandbox response exceeds 4 MB'));
          return;
        }
        chunks.push(chunk);
        const text = Buffer.concat(chunks).toString('utf8');
        const end = text.indexOf('\n');
        if (end !== -1) finish(null, text.slice(0, end));
      });
      socket.on('end', () => finish(null, Buffer.concat(chunks).toString('utf8').trim()));
      socket.on('error', (cause) =>
        finish(
          new SlicerTransportError('unreachable', `Cannot reach sandbox at ${this.socketPath}`, { cause }),
        ),
      );
    });
  }
}
