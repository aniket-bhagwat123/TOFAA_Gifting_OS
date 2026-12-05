import { useEffect, useRef, type PointerEvent } from "react";

const HOLD_MS = 450;
const HOLD_SLOP = 10; // a finger that moves further than this is scrolling, not holding

/** Press and hold, as in WhatsApp. `tapped()` is false for the click that ends a hold, so it is not also read as a tap. */
export function useLongPress(onHold: () => void) {
  const timer = useRef<number | undefined>(undefined);
  const start = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const cancel = () => window.clearTimeout(timer.current);
  useEffect(() => cancel, []);
  return {
    tapped: () => { const was = held.current; held.current = false; return !was; },
    handlers: {
      onPointerDown: (e: PointerEvent) => {
        cancel();
        held.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        if (e.button === 0) timer.current = window.setTimeout(() => { held.current = true; navigator.vibrate?.(15); onHold(); }, HOLD_MS);
      },
      onPointerMove: (e: PointerEvent) => { if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > HOLD_SLOP) cancel(); },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
      onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    },
  };
}
