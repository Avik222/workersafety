import type { MotionSample } from "./sensors";
import { generateMotionTrace, type MotionTraceName } from "./traces";

export function playMotionTrace(
  name: MotionTraceName,
  onSample: (sample: MotionSample) => void,
  onDone?: () => void
): () => void {
  const trace = generateMotionTrace(name, 40);
  if (trace.length === 0) {
    onDone?.();
    return () => {};
  }

  let idx = 0;
  let cancelled = false;
  const baseNow = Date.now();

  const timer = window.setInterval(() => {
    if (cancelled) {
      return;
    }
    const raw = trace[idx];
    onSample({ ...raw, t: baseNow + raw.t });
    idx += 1;
    if (idx >= trace.length) {
      window.clearInterval(timer);
      onDone?.();
    }
  }, 40);

  return () => {
    cancelled = true;
    window.clearInterval(timer);
  };
}
