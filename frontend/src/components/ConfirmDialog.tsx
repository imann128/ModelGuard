import { GlassCard } from "./GlassCard";

/**
 * A misclick on Raise Challenge or Sign Off fires a real, audited workflow
 * transition -- the audit trail records it, but nothing today stops it
 * from happening (see docs/scope-cuts.md's frontend section). This is a
 * deliberately small, generic confirm step, not a full modal system: one
 * action confirmed at a time, styled to match the rest of the app rather
 * than falling back to the browser's native confirm(), which would look
 * out of place next to everything else here.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  variant = "default",
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  variant?: "default" | "danger";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  const confirmStyle =
    variant === "danger"
      ? { background: "transparent", color: "#FF8A8A", border: "2px solid #FF8A8A", boxShadow: "#FF8A8A 4px 4px 0px" }
      : { background: "#D4C04D", color: "#291100", border: "2px solid #291100", boxShadow: "#291100 4px 4px 0px" };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ background: "rgba(0, 0, 0, 0.6)" }}
      onClick={onCancel}
    >
      <GlassCard className="p-6 flex flex-col gap-4 max-w-sm w-full" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
        <h2 className="font-serif text-lg font-semibold m-0 text-cream">{title}</h2>
        <p className="text-sm m-0" style={{ color: "rgba(236, 245, 226, 0.82)" }}>
          {message}
        </p>
        <div className="flex justify-end gap-2.5 mt-1">
          <button
            onClick={onCancel}
            disabled={busy}
            className="btn-stamped text-[13px] font-bold tracking-[0.04em] uppercase rounded-[2px] px-4 py-2 cursor-pointer disabled:opacity-40"
            style={{ background: "transparent", color: "#ECF5E2", border: "2px solid rgba(236, 245, 226, 0.4)", boxShadow: "rgba(236, 245, 226, 0.4) 4px 4px 0px" }}
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={busy}
            className="btn-stamped text-[13px] font-bold tracking-[0.04em] uppercase rounded-[2px] px-4 py-2 cursor-pointer disabled:opacity-40"
            style={confirmStyle}
          >
            {busy ? "Working..." : confirmLabel}
          </button>
        </div>
      </GlassCard>
    </div>
  );
}
