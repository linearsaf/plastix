import type { Dirent } from 'node:fs';
import { chmod, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { join, posix, relative, resolve, sep } from 'node:path';

const SAFE_JOB_ID = /^[A-Za-z0-9_-]{1,128}$/;

export interface JobDir {
  /** Where the worker reads and writes. */
  hostDir: string;
  /** The same directory inside the sandbox. */
  sandboxDir: string;
}

export interface JobsDir {
  create(jobId: string): Promise<JobDir>;
  remove(jobId: string): Promise<void>;
  /**
   * Deletes job directories left behind by crashed slices (PRD §10 retention: "direktori scratch
   * yatim"). Only directories with a job-id name, untouched for longer than `maxAgeMs`.
   */
  pruneStale(maxAgeMs: number, now?: Date): Promise<string[]>;
  /** Maps a path the sandbox returned back to the worker's view; refuses anything outside the jobs dir. */
  toHost(sandboxPath: string): string;
}

/** Shared job directory between worker and sandbox; the two sides may mount it at different paths. */
export function createJobsDir(options: { hostDir: string; sandboxDir: string }): JobsDir {
  const hostRoot = resolve(options.hostDir);
  const sandboxRoot = posix.normalize(options.sandboxDir).replace(/\/+$/, '');

  const checkId = (jobId: string) => {
    if (!SAFE_JOB_ID.test(jobId)) throw new Error(`Unsafe job id: ${JSON.stringify(jobId)}`);
    return jobId;
  };

  return {
    async create(jobId) {
      const hostDir = join(hostRoot, checkId(jobId));
      await mkdir(hostDir, { recursive: true });
      // The sandbox runs as uid 10001 and writes its output here.
      await chmod(hostDir, 0o777);
      return { hostDir, sandboxDir: `${sandboxRoot}/${jobId}` };
    },
    async remove(jobId) {
      await rm(join(hostRoot, checkId(jobId)), { recursive: true, force: true });
    },
    async pruneStale(maxAgeMs, now = new Date()) {
      let entries: Dirent[];
      try {
        entries = await readdir(hostRoot, { withFileTypes: true });
      } catch {
        return [];
      }
      const removed: string[] = [];
      for (const entry of entries) {
        if (!entry.isDirectory() || !SAFE_JOB_ID.test(entry.name)) continue;
        const path = join(hostRoot, entry.name);
        const { mtimeMs } = await stat(path);
        if (now.getTime() - mtimeMs <= maxAgeMs) continue;
        await rm(path, { recursive: true, force: true });
        removed.push(entry.name);
      }
      return removed.sort();
    },
    toHost(sandboxPath) {
      const normalized = posix.normalize(sandboxPath);
      const rel = posix.relative(sandboxRoot, normalized);
      if (!rel || rel.startsWith('..') || posix.isAbsolute(rel)) {
        throw new Error(`Path outside the jobs dir: ${sandboxPath}`);
      }
      const host = join(hostRoot, ...rel.split('/'));
      if (relative(hostRoot, host).startsWith(`..${sep}`))
        throw new Error(`Path outside the jobs dir: ${sandboxPath}`);
      return host;
    },
  };
}
