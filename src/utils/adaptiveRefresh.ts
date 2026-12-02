import { useEffect, useState } from 'react';

export interface AdaptiveDisplayTiming {
  hz: 60 | 90 | 120;
  stepMs: number;
  transitionMs: number;
}

const DEFAULT_TIMING: AdaptiveDisplayTiming = {
  hz: 60,
  stepMs: 175,
  transitionMs: 158,
};

function timingForHz(hz: 60 | 90 | 120): AdaptiveDisplayTiming {
  if (hz === 120) {
    return { hz: 120, stepMs: 128, transitionMs: 114 };
  }
  if (hz === 90) {
    return { hz: 90, stepMs: 148, transitionMs: 132 };
  }
  return { hz: 60, stepMs: 175, transitionMs: 158 };
}

/**
 * Measures display refresh cadence via requestAnimationFrame once on mount/visibility resume,
 * auto-adapting motion cadence for 60Hz, 90Hz, and 120Hz panels without background polling.
 */
export function useAdaptiveRefreshRate(): AdaptiveDisplayTiming {
  const [timing, setTiming] = useState<AdaptiveDisplayTiming>(DEFAULT_TIMING);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') {
      return;
    }

    let rafId = 0;
    let cancelled = false;

    const sampleCadence = () => {
      let frameCount = 0;
      let startTs = 0;
      const deltas: number[] = [];
      let prevTs = 0;

      const step = (ts: number) => {
        if (cancelled) return;
        if (startTs === 0) {
          startTs = ts;
          prevTs = ts;
        } else {
          const dt = ts - prevTs;
          prevTs = ts;
          if (dt > 2 && dt < 45) {
            deltas.push(dt);
          }
        }
        frameCount += 1;
        if (frameCount < 18) {
          rafId = requestAnimationFrame(step);
          return;
        }
        if (deltas.length >= 6) {
          deltas.sort((a, b) => a - b);
          const medianDt = deltas[Math.floor(deltas.length / 2)];
          const fps = 1000 / Math.max(4, medianDt);
          const detected: 60 | 90 | 120 = fps >= 106 ? 120 : fps >= 78 ? 90 : 60;
          setTiming(timingForHz(detected));
        }
      };

      rafId = requestAnimationFrame(step);
    };

    sampleCadence();

    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        cancelAnimationFrame(rafId);
        sampleCadence();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  return timing;
}
