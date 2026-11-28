import type { ParseMessage, ParseRequest } from './parse-core.ts';
import { handleParseRequest } from './parse-handler.ts';

/*
 * The model parse worker, started by parse-client.ts with
 * `new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module' })` (bundled by
 * Turbopack as its own entry). One request per worker; the client terminates it afterwards.
 */

interface WorkerScope {
  onmessage: ((event: MessageEvent<ParseRequest>) => void) | null;
  postMessage(message: ParseMessage, transfer: Transferable[]): void;
}

const scope = globalThis as unknown as WorkerScope;

scope.onmessage = (event) => {
  void handleParseRequest(event.data, (message, transfer) => scope.postMessage(message, transfer));
};
