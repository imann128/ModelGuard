import { Link } from "react-router-dom";
import { ShieldIcon } from "./Icons";

export function Logo({ to = "/" }: { to?: string }) {
  return (
    <Link className="logo" to={to} aria-label="ModelGuard home">
      <ShieldIcon />
      modelguard
    </Link>
  );
}
