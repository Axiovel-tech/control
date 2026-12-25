import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  TWO_CLICK_MIN_GAP_MS,
  TWO_CLICK_WINDOW_MS,
  twoClickStep,
  type TwoClickState,
} from './two-click';

type Options = {
  /**
   * Whether the button needs two clicks. When it does not, one click calls
   * `onConfirm(false)` straight away.
   */
  enabled: boolean;

  /**
   * Sends the command; `confirmedInPlace` tells whether the operator
   * confirmed it with the second click.
   */
  onConfirm: (confirmedInPlace: boolean) => void;

  minGapMs?: number;
  windowMs?: number;
};

/**
 * Two clicks in place for one button (see `two-click.ts`). Returns whether the
 * button is armed, when it was armed (to key its countdown bar), a ref to put
 * on the button so that a click elsewhere disarms it, and its click handler.
 * Escape and a click anywhere else disarm it.
 */
export const useTwoClickConfirm = <T extends HTMLElement = HTMLElement>({
  enabled,
  onConfirm,
  minGapMs = TWO_CLICK_MIN_GAP_MS,
  windowMs = TWO_CLICK_WINDOW_MS,
}: Options) => {
  const [armedAtMs, setArmedAtMs] = useState<TwoClickState>(undefined);
  const ref = useRef<T>(null);
  const armed = enabled && armedAtMs !== undefined;

  const disarm = useCallback(() => {
    setArmedAtMs(undefined);
  }, []);

  // Back to normal when the window ends, or when the button stops needing
  // two clicks (e.g. the broadcast switch turned off while it was armed)
  useEffect(() => {
    if (!enabled) {
      setArmedAtMs(undefined);
      return;
    }

    if (armedAtMs === undefined) {
      return;
    }

    const timer = setTimeout(
      disarm,
      Math.max(armedAtMs + windowMs - Date.now(), 0)
    );
    return () => {
      clearTimeout(timer);
    };
  }, [armedAtMs, disarm, enabled, windowMs]);

  useEffect(() => {
    if (!armed) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        disarm();
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node | null)) {
        disarm();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [armed, disarm]);

  const onClick = useCallback(
    (_event?: React.MouseEvent) => {
      if (!enabled) {
        onConfirm(false);
        return;
      }

      const { outcome, next } = twoClickStep(armedAtMs, Date.now(), {
        minGapMs,
        windowMs,
      });
      setArmedAtMs(next);
      if (outcome === 'fire') {
        onConfirm(true);
      }
    },
    [armedAtMs, enabled, minGapMs, onConfirm, windowMs]
  );

  return { armed, armedAtMs, onClick, ref, windowMs };
};
