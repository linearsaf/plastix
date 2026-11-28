'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { cx } from '@/lib/cx.ts';
import { TextField, type TextFieldProps } from './text-field.tsx';
import { focusRing } from './tone.ts';

export type PasswordFieldProps = Omit<TextFieldProps, 'type' | 'trailing' | 'autoComplete'> & {
  /** `current-password` to sign in, `new-password` to create one (lets the browser suggest a strong one). */
  autoComplete: 'current-password' | 'new-password';
};

/** Password input with a show/hide toggle; pasting stays allowed. */
export function PasswordField(props: PasswordFieldProps) {
  const t = useTranslations('auth.common');
  const [visible, setVisible] = useState(false);
  const warningId = useId();
  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      spellCheck={false}
      autoCapitalize="none"
      trailing={
        <>
          <button
            type="button"
            aria-pressed={visible}
            aria-label={t(visible ? 'hidePassword' : 'showPassword')}
            aria-describedby={warningId}
            onClick={() => setVisible((v) => !v)}
            className={cx(
              'grid size-12 cursor-pointer place-items-center text-ink-soft transition-[color] duration-(--duration-fast) ease-out hover:text-forest',
              focusRing.paper,
            )}
          >
            {visible ? (
              <EyeOff aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
            ) : (
              <Eye aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
            )}
          </button>
          <span id={warningId} className="sr-only">
            {t('showPasswordWarning')}
          </span>
        </>
      }
    />
  );
}
