/**
 * A very small toast bus. Components push a message; <Toaster /> renders it in
 * the corner and removes it again. No provider, no context, no dependency.
 */
export type ToastKind = "success" | "error" | "info";

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

let items: ToastItem[] = [];
let seq = 0;
const listeners = new Set<(next: ToastItem[]) => void>();

function emit() {
  for (const listener of listeners) listener(items);
}

export function subscribeToasts(listener: (next: ToastItem[]) => void) {
  listeners.add(listener);
  listener(items);
  return () => {
    listeners.delete(listener);
  };
}

export function pushToast(message: string, kind: ToastKind = "success", ttl = 3200) {
  const id = (seq += 1);
  items = [...items, { id, kind, message }].slice(-4);
  emit();
  window.setTimeout(() => {
    items = items.filter((item) => item.id !== id);
    emit();
  }, ttl);
}

export const toast = {
  success: (message: string) => pushToast(message, "success"),
  error: (message: string) => pushToast(message, "error"),
  info: (message: string) => pushToast(message, "info"),
};
