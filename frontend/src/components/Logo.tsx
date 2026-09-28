/**
 * ModelGuard's mark in the "vaulted ledger" redesign: a gold square with a
 * magnifying-glass/search glyph, read as "scrutiny" (a model under review)
 * rather than the earlier shield-and-checkmark ("protection") reading.
 * Matches the mockup exactly: solid gold square, void-colored glass icon.
 */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-md bg-gold"
      style={{ width: size, height: size, borderRadius: size * 0.2 }}
      aria-hidden="true"
    >
      <svg
        width={size * 0.55}
        height={size * 0.55}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle cx="10.5" cy="10.5" r="6.5" stroke="#291100" strokeWidth="2.2" />
        <line x1="15.3" y1="15.3" x2="21" y2="21" stroke="#291100" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </span>
  );
}
