export default function Footer() {
  return (
    <div className="flex w-full justify-center border-t-[1.5px] border-dark/18 px-12 py-7">
      <div className="flex w-full max-w-[1220px] flex-wrap items-center justify-between gap-3.5">
        <span className="font-serif text-sm text-dark">modelguard</span>
        <span className="max-w-[520px] text-right text-xs text-dark/65">
          Regulatory mappings shown in-product are illustrative theme-level
          references, not legal or compliance advice.
        </span>
      </div>
    </div>
  );
}
