import { type ChildProcess, spawn } from 'node:child_process';
import { LineTransport, MAX_RESPONSE_BYTES, SlicerTransportError } from './transport.ts';

export type SpawnImpl = (command: string, args: string[]) => ChildProcess;

const defaultSpawn: SpawnImpl = (command, args) => spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });

/** `docker exec -i <container> python3 /app/runner.py --stdin` (dev on Windows, ADR 0001). */
export class DockerExecTransport extends LineTransport {
  readonly container: string;
  readonly #spawn: SpawnImpl;

  constructor(options: { container: string; spawnImpl?: SpawnImpl; graceMs?: number }) {
    super(options.graceMs);
    this.container = options.container;
    this.#spawn = options.spawnImpl ?? defaultSpawn;
  }

  protected exchange(line: string, timeoutMs: number, signal?: AbortSignal): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = this.#spawn('docker', [
        'exec',
        '-i',
        this.container,
        'python3',
        '/app/runner.py',
        '--stdin',
      ]);
      const out: Buffer[] = [];
      let size = 0;
      let stderr = '';
      let settled = false;
      const finish = (err: SlicerTransportError | null, value?: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        if (child.exitCode === null) child.kill('SIGKILL');
        if (err) reject(err);
        else resolve(value ?? '');
      };
      const onAbort = () => finish(new SlicerTransportError('timeout', 'Slicer request aborted'));
      const timer = setTimeout(
        () => finish(new SlicerTransportError('timeout', `Sandbox did not answer within ${timeoutMs} ms`)),
        timeoutMs,
      );
      signal?.addEventListener('abort', onAbort, { once: true });

      child.stdout?.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_RESPONSE_BYTES)
          finish(new SlicerTransportError('protocol', 'Sandbox response exceeds 4 MB'));
        else out.push(chunk);
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr = (stderr + chunk.toString('utf8')).slice(-2000);
      });
      child.on('error', (cause) =>
        finish(new SlicerTransportError('unreachable', 'Cannot run docker', { cause })),
      );
      child.on('close', (code) => {
        if (code !== 0) {
          finish(new SlicerTransportError('unreachable', `docker exec exited ${code}: ${stderr.trim()}`));
          return;
        }
        finish(null, Buffer.concat(out).toString('utf8').trim());
      });
      // A process that dies before reading stdin raises EPIPE here; the close handler reports it.
      child.stdin?.on('error', () => {});
      child.stdin?.end(line);
    });
  }
}
