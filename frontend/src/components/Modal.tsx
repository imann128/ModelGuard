import { useEffect, useId, useRef, type FormEvent, type ReactNode } from "react";

/**
 * Accessible dialog in the A02 style: focus moves into the dialog when it
 * opens and back to the trigger when it closes, Escape and the backdrop
 * close it, and Tab stays inside while it is open.
 */
export function Modal({
  open,
  title,
  onClose,
  onSubmit,
  children,
  submitLabel = "Confirm",
  busy = false,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
  submitLabel?: string;
  busy?: boolean;
}) {
  const titleId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    returnFocus.current = document.activeElement as HTMLElement | null;
    const first = formRef.current?.querySelector<HTMLElement>("input, select, textarea, button");
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && formRef.current) {
        const focusable = formRef.current.querySelectorAll<HTMLElement>(
          "input, select, textarea, button, a[href]",
        );
        const firstEl = focusable[0];
        const lastEl = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl?.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl?.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      returnFocus.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="modal-back open"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className="modal" ref={formRef} noValidate onSubmit={onSubmit}>
        <h2 id={titleId}>{title}</h2>
        {children}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? "Saving..." : submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
