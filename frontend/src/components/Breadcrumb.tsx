import { Link } from "react-router-dom";

/**
 * A real breadcrumb trail, not decoration: it tells you where you are in
 * the site and gives you a one-click way back, which a bare page title
 * doesn't. The last item is always the current page (plain text, no link).
 */
export function Breadcrumb({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav className="flex items-center gap-1.5 text-xs mb-3" style={{ color: "rgba(236, 245, 226, 0.55)" }} aria-label="Breadcrumb">
      {items.map((item, i) => (
        <span key={i} className="flex items-center gap-1.5">
          {i > 0 && <span aria-hidden="true">/</span>}
          {item.to ? (
            <Link to={item.to} className="hover:text-gold transition-colors">
              {item.label}
            </Link>
          ) : (
            <span style={{ color: "rgba(236, 245, 226, 0.78)" }}>{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
