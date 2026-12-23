import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import "./Toasts.css";

export type Toast = {
  id: number;
  text: string;
  title?: string;
  error?: boolean;
  waiting?: boolean;
  action?: { label: string; run: () => void };
};
let nextId = 0;
let current: Toast[] = [];
const timers = new Map<number, number>();
const listeners = new Set<(toasts: Toast[]) => void>();
function publish(toasts: Toast[]) {
  current = toasts;
  listeners.forEach((listener) => listener(current));
}
export const shownToasts = () => current;
function expire({ id, error, waiting, action }: Toast) {
  window.clearTimeout(timers.get(id));
  timers.delete(id);
  if (!error)
    timers.set(
      id,
      window.setTimeout(() => dismissToast(id), waiting ? 15000 : action ? 8000 : 3000),
    );
}
export function dismissToast(id: number) {
  window.clearTimeout(timers.get(id));
  timers.delete(id);
  publish(current.filter((toast) => toast.id !== id));
}
/** One place for operation feedback; actions such as Undo stay available a little longer, errors stay until closed. */
export function showToast(toast: Omit<Toast, "id">) {
  const id = ++nextId;
  publish([...current.slice(-2), { ...toast, id }]);
  expire({ ...toast, id });
  return id;
}
export function settleToast(id: number, change: Partial<Pick<Toast, "text" | "action">> = {}) {
  const toast = current.find((item) => item.id === id);
  if (!toast) return;
  const settled = { ...toast, ...change, waiting: false };
  publish(current.map((item) => (item.id === id ? settled : item)));
  expire(settled);
}

let stackElement: HTMLElement | undefined;
/** Every bottom-left notification renders here, so they stack instead of overlapping. */
export function ToastSlot({ children }: { children: ReactNode }) {
  if (typeof document === "undefined") return <>{children}</>;
  if (!stackElement) {
    stackElement = document.createElement("div");
    stackElement.className = "toast-stack";
    document.body.append(stackElement);
  }
  return createPortal(children, stackElement);
}

export default function Toasts() {
  const { t, message } = useI18n();
  const [toasts, setToasts] = useState(current);
  useEffect(() => {
    listeners.add(setToasts);
    return () => {
      listeners.delete(setToasts);
    };
  }, []);
  return (
    <ToastSlot>
      <div className="toast-list" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast${toast.error ? " toast-error" : ""}${toast.title ? " toast-detailed" : ""}`}
            role={toast.error ? "alert" : undefined}
          >
            <Icon name={toast.error ? "info" : "circle-check"} size={14} />
            {toast.title ? (
              <div className="toast-body">
                <strong>{message(toast.title)}</strong>
                <p>{message(toast.text)}</p>
              </div>
            ) : (
              <span>{message(toast.text)}</span>
            )}
            {toast.action && (
              <button
                className="toast-action"
                onClick={() => {
                  dismissToast(toast.id);
                  toast.action!.run();
                }}
              >
                {t(toast.action.label)}
              </button>
            )}
            <button
              className="icon-button"
              aria-label={t("common.close")}
              title={t("common.close")}
              onClick={() => dismissToast(toast.id)}
            >
              <Icon name="x" size={12} />
            </button>
          </div>
        ))}
      </div>
    </ToastSlot>
  );
}
