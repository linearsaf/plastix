import type { z } from 'zod';

export type EnvIssue = { key: string; message: string };

export class EnvError extends Error {
  readonly issues: ReadonlyArray<EnvIssue>;

  constructor(issues: ReadonlyArray<EnvIssue>) {
    const byKey = new Map<string, string[]>();
    for (const { key, message } of issues) byKey.set(key, [...(byKey.get(key) ?? []), message]);
    const lines = [...byKey].map(([key, messages]) => `- ${key}: ${messages.join('; ')}`);
    super(`Konfigurasi env tidak valid:\n${lines.join('\n')}`);
    this.name = 'EnvError';
    this.issues = issues;
  }
}

export function loadEnv<S extends z.ZodType>(
  schema: S,
  source: Record<string, string | undefined> = process.env,
): z.output<S> {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  throw new EnvError(
    result.error.issues.map((issue) => ({ key: issue.path.join('.') || '(root)', message: issue.message })),
  );
}
