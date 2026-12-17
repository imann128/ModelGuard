import { useId, type ReactNode } from "react";

/**
 * Labelled form field in the A02 style. The label is always a real
 * <label for>, and an error message is tied to the input with
 * aria-describedby so screen readers read it out.
 */
export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string | null;
  hint?: string;
  children: (props: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = useId();
  const errId = `${id}-err`;
  return (
    <div className={`field${error ? " invalid" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {children({ id, "aria-invalid": !!error, "aria-describedby": error ? errId : undefined })}
      {hint && !error && <div className="hint-inline">{hint}</div>}
      <div className="err" id={errId}>
        {error}
      </div>
    </div>
  );
}
