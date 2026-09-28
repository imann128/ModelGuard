import type { ComponentPropsWithoutRef, ElementType, ReactNode } from "react";

/**
 * The frosted, corner-bracketed panel used for every card in the redesign
 * (model list container, detail sections, login card, monitoring tiles).
 * Two of the four corner marks come from the `.corner-brackets` CSS
 * pseudo-elements (::before/::after); the other two are real elements here
 * since a single element only has two pseudo-element slots.
 */
export function GlassCard<T extends ElementType = "div">({
  children,
  className = "",
  as,
  ...rest
}: {
  children: ReactNode;
  className?: string;
  as?: T;
} & Omit<ComponentPropsWithoutRef<T>, "children" | "className" | "as">) {
  const Tag = (as ?? "div") as ElementType;
  return (
    <Tag className={`glass-card corner-brackets ${className}`} {...rest}>
      <span className="corner-bl" />
      <span className="corner-br" />
      {children}
    </Tag>
  );
}
