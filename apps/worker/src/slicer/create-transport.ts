import type { SlicerEnv } from '@taktils/env';
import { DockerExecTransport } from './docker-exec-transport.ts';
import { createJobsDir, type JobsDir } from './jobs-dir.ts';
import { SocketTransport } from './socket-transport.ts';
import type { SlicerTransport } from './transport.ts';

export function createSlicerTransport(env: SlicerEnv): SlicerTransport {
  return env.SLICER_TRANSPORT === 'socket'
    ? new SocketTransport({ socketPath: env.SLICER_SOCKET_PATH })
    : new DockerExecTransport({ container: env.SLICER_CONTAINER });
}

export function createJobsDirFromEnv(env: SlicerEnv): JobsDir {
  return createJobsDir({ hostDir: env.SLICER_JOBS_HOST_DIR, sandboxDir: env.SLICER_JOBS_SANDBOX_DIR });
}
