import { z } from 'zod';

const PLACEHOLDER = /replace|change[_-]?me|placeholder|example|^(.)\1+$/i;

/** True for values copied from `.env.example` or other obvious stand-ins. */
export const isPlaceholder = (value: string): boolean => PLACEHOLDER.test(value);

export function secret(options: { minLength?: number } = {}): z.ZodString {
  const { minLength = 32 } = options;
  return z
    .string()
    .min(minLength, `must be at least ${minLength} characters`)
    .refine((value) => !isPlaceholder(value), 'must not be a placeholder value');
}
