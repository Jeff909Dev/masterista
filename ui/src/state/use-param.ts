import { PARAM_BY_ID, type ParamId } from "@shared/contract";
import { useEffect, useRef } from "react";
import { useCoalesced } from "./use-coalesced";
import { useEngine } from "./use-engine";

/**
 * A host parameter as a control moves it: its value (the control's own while it moves), at most
 * one param.set per animation frame, and a param.gesture around each drag, so a host that records
 * automation records one move and the engine re-solves the loudness once, when it ends.
 */
export function useParam(id: ParamId) {
  const { state, send } = useEngine();
  const open = useRef(false);
  const engineValue = state?.params[id] ?? PARAM_BY_ID.get(id)?.default ?? 0;
  const coalesced = useCoalesced(engineValue, (value) => void send({ type: "param.set", id, value }));
  useEffect(() => () => {
    if (open.current) {
      open.current = false;
      void send({ type: "param.gesture", id, begin: false });
    }
  }, [id, send]);
  return {
    value: coalesced.value,
    onChange: (value: number) => {
      if (!open.current) {
        open.current = true;
        void send({ type: "param.gesture", id, begin: true });
      }
      coalesced.onChange(value);
    },
    onGestureEnd: () => {
      coalesced.onGestureEnd();
      if (!open.current) return;
      open.current = false;
      void send({ type: "param.gesture", id, begin: false });
    },
    /** A single change (a toggle, a choice): no gesture of its own. */
    set: (value: number) => void send({ type: "param.set", id, value }),
  };
}
