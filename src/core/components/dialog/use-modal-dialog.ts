import { useEffect, useRef } from "react";

export function useModalDialog(focus = "[data-autofocus]") {
  const dialog = useRef<HTMLDialogElement>(null);
  const first = useRef(focus);
  useEffect(() => {
    const element = dialog.current!;
    const previous = document.activeElement as HTMLElement | null;
    element.showModal();
    // showModal moves focus itself; destructive dialogs mark Cancel so it reliably gets it.
    element.querySelector<HTMLElement>(first.current)?.focus();
    return () => {
      element.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return dialog;
}

export function useToggledDialog(open: boolean) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  return dialog;
}
