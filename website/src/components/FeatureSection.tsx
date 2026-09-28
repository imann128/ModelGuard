import dollars from "../assets/dollars.jpg";

const chips = [
  {
    value: "100%",
    label: "append-only writes",
    className: "border-[1.5px] border-blue-deep bg-blue/22 text-dark",
  },
  {
    value: "0",
    label: "ways to edit the log",
    className: "bg-dark text-ivory",
  },
  {
    value: "PDF+XLS",
    label: "round-trip tested",
    className: "border-[1.5px] border-dark/18 bg-dark/7 text-dark",
  },
];

export default function FeatureSection() {
  return (
    <div id="platform" className="flex w-full justify-center px-12 py-25">
      <div className="flex w-full max-w-[1220px] items-center gap-16">
        <div className="flex flex-1 basis-[460px] flex-col gap-5.5">
          <span className="text-xs tracking-[0.16em] text-blue-deep uppercase">
            Model inventory &middot; workflow &middot; findings &middot; reporting
          </span>
          <h2 className="font-serif text-[38px] leading-[1.15] font-semibold">
            Your model's paper trail called. It wants receipts.
          </h2>
          <p className="max-w-[440px] text-[15.5px] leading-relaxed text-dark/78">
            A governance system where every write is logged, every
            validation is state-checked, and no finding disappears into a
            comment thread.
          </p>

          <div className="mt-1.5 flex flex-wrap gap-4.5">
            {chips.map((c) => (
              <div
                key={c.label}
                className={`chip-blob h-26 w-26 ${c.className}`}
              >
                <span className="font-serif text-xl font-bold">{c.value}</span>
                <span className="max-w-20 text-[10px]">{c.label}</span>
              </div>
            ))}
          </div>

          <a
            href="#rigor"
            className="btn-outline mt-2 self-start rounded-lg px-6 py-3 text-sm"
          >
            Read the build spec
          </a>
        </div>

        <div className="relative flex flex-1 basis-[380px] items-center justify-center">
          <div
            className="absolute z-0 h-[380px] w-[340px] rounded-lg"
            style={{
              background:
                "repeating-linear-gradient(115deg, rgba(128,174,232,0.22) 0 14px, transparent 14px 28px)",
            }}
          />
          <div
            className="polaroid relative z-1 w-[300px]"
            style={{ transform: "rotate(-4deg)" }}
          >
            <img
              src={dollars}
              alt="Abstract collage of currency, evoking model risk in finance"
              className="block h-[300px] w-full rounded-sm object-cover"
            />
            <div className="py-3.5 pb-4.5 text-center font-serif text-[13.5px] text-dark">
              built solo, Sept 2026
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
