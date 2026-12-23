import { useEffect, useRef, type ReactNode } from "react";
import { useSite } from "../lib/site";
import { Button } from "./button";

type Props = { label: string; open: boolean; onClose: () => void; className?: string; children: ReactNode };

export function Dialog({ label, open, onClose, className = "", children }: Props) {
  const { t } = useSite();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className={`m-auto max-h-none max-w-none rounded-2xl border border-line bg-panel p-3 text-text backdrop:bg-[rgb(3_15_20/0.82)] ${className}`}
    >
      {open && children}
      <div className="mt-3 flex justify-end">
        <Button size="sm" onClick={onClose}>
          {t.close}
        </Button>
      </div>
    </dialog>
  );
}
