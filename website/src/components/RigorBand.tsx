type Stat = {
  eyebrow: string;
  headline: string;
  body: string;
  highlighted?: boolean;
};

const stats: Stat[] = [
  { eyebrow: "Tested", headline: "78", body: "tests, zero regressions" },
  {
    eyebrow: "Enforced",
    headline: "DB-level",
    body: "append-only audit log",
    highlighted: true,
  },
  {
    eyebrow: "Verified",
    headline: "by hand",
    body: "PSI, KS, AUC, Gini ground truth",
  },
  { eyebrow: "Guarded", headline: "5", body: "RBAC roles, server-side only" },
  { eyebrow: "Honest", headline: "scope", body: "gaps sized, not glossed over" },
];

const stages = [
  { label: "Draft" },
  { label: "Submitted" },
  { label: "Under review" },
  { label: "Challenge", accent: true },
  { label: "Signed off" },
];

export default function RigorBand() {
  return (
    <div id="rigor" className="relative w-full">
      <div className="relative z-2 mb-[-9px] flex justify-center gap-4">
        {Array.from({ length: 9 }).map((_, i) => (
          <div
            key={i}
            className={`h-4 w-4 rounded-full ${i % 2 === 0 ? "bg-blue" : "bg-dark"}`}
          />
        ))}
      </div>

      <div className="w-full bg-dark px-12 pt-14 pb-[70px]">
        <div className="mx-auto flex max-w-[1220px] flex-col items-center gap-8.5">
          <div className="flex flex-col items-center gap-2.5 text-center">
            <span className="text-xs tracking-[0.16em] text-blue uppercase">
              Where the rigor shows up
            </span>
            <h2 className="font-serif text-[32px] font-semibold text-ivory">
              Engineering rigor, not a marketing claim
            </h2>
          </div>

          <div className="grid w-full grid-cols-5 gap-4">
            {stats.map((s) => (
              <div key={s.eyebrow} className="relative">
                {s.highlighted && (
                  <div className="pointer-events-none absolute -inset-1.5 rounded-[14px] border-2 border-blue" />
                )}
                <div className="ticket relative flex flex-col gap-1.5 px-3.5 py-4.5 text-center">
                  <span className="text-[10.5px] tracking-[0.1em] text-dark/60 uppercase">
                    {s.eyebrow}
                  </span>
                  <span className="font-serif text-2xl font-bold">
                    {s.headline}
                  </span>
                  <span className="text-[11.5px] leading-snug text-dark/70">
                    {s.body}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div id="workflow" className="mt-3.5 flex w-full flex-col gap-4">
            <span className="text-center text-xs tracking-[0.16em] text-blue uppercase">
              The validation workflow: a state machine, not a status field
            </span>
            <div className="relative flex items-center justify-between">
              <div className="absolute top-1/2 right-[4%] left-[4%] z-0 h-px bg-ivory/25" />
              {stages.map((s) => (
                <span
                  key={s.label}
                  className={`relative z-1 rounded-full px-4 py-2 text-[12.5px] font-semibold ${
                    s.accent ? "bg-blue text-dark" : "bg-ivory text-dark"
                  }`}
                >
                  {s.label}
                </span>
              ))}
            </div>
            <span className="text-center text-[12.5px] text-ivory/72">
              No model owner signs off their own model: the
              conflict-of-interest rule is enforced server-side, not just
              documented.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
