import { useRef, type RefObject } from "react";
import { Button } from "../controls/button";
import { Popover } from "./popover";

/** Before replacing settings, keep the safe choice first and the trigger in the tab order. */
export function ConfirmChange({ anchor, message, action, onCancel, onConfirm }: {
  anchor: RefObject<HTMLButtonElement | null>;
  message: string;
  action: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const finish = (fn: () => void) => {
    anchor.current?.focus({ preventScroll: true });
    fn();
  };
  return (
    <Popover anchorRef={anchor} initialFocusRef={cancel} role="dialog" ariaLabel={message} onClose={onCancel} className="w-[304px] p-3">
      <p className="m-0 text-[13px] leading-snug wrap-anywhere">{message}</p>
      <div className="mt-3 flex justify-end gap-2 font-mono">
        <Button ref={cancel} variant="ghost" onClick={() => finish(onCancel)}>CANCEL</Button>
        <Button onClick={() => finish(onConfirm)}>{action}</Button>
      </div>
    </Popover>
  );
}
