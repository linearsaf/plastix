import { type KeyboardEvent, useRef } from 'react';

const STEP: Record<string, 1 | -1> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Radio-group keyboard model (WAI-ARIA APG): one tab stop on the checked option (roving
 * tabindex), arrows move focus and select with wrap-around, Home/End jump to the ends.
 */
export function useRovingRadio<T extends string>(ids: readonly T[], value: T, onChange: (id: T) => void) {
  const nodes = useRef(new Map<T, HTMLElement>());
  const tabStop = ids.includes(value) ? value : ids[0];

  function select(id: T) {
    if (id !== value) onChange(id);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>, id: T) {
    const index = ids.indexOf(id);
    const step = STEP[event.key];
    let next: number;
    if (step !== undefined) next = (index + step + ids.length) % ids.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = ids.length - 1;
    else return;

    event.preventDefault();
    const nextId = ids[next];
    if (nextId === undefined) return;
    nodes.current.get(nextId)?.focus();
    select(nextId);
  }

  function itemProps(id: T) {
    return {
      role: 'radio' as const,
      'aria-checked': id === value,
      tabIndex: id === tabStop ? 0 : -1,
      ref: (node: HTMLElement | null) => {
        if (node) nodes.current.set(id, node);
        else nodes.current.delete(id);
      },
      onClick: () => select(id),
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => onKeyDown(event, id),
    };
  }

  return { itemProps };
}
