'use client';

import { type FormEvent, useState } from 'react';
import type { AuthErrorKey } from './error-key.ts';

export type SubmitState =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'done' }
  | { kind: 'error'; key: AuthErrorKey };

/**
 * One submit at a time: the button stays enabled so native validation can speak, and a valid
 * submit marks the form busy until the action settles (no double posts).
 */
export function useSubmit(action: (data: FormData) => Promise<SubmitState>) {
  const [state, setState] = useState<SubmitState>({ kind: 'idle' });
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (state.kind === 'submitting') return;
    setState({ kind: 'submitting' });
    setState(await action(new FormData(event.currentTarget)));
  };
  return { state, setState, onSubmit, submitting: state.kind === 'submitting' };
}

export const field = (data: FormData, name: string) => String(data.get(name) ?? '');
