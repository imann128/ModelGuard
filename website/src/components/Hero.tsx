import cityChart from "../assets/city-chart.jpg";
import calculator from "../assets/calculator.jpg";

export default function Hero() {
  return (
    <div className="grid-bg relative w-full px-12 pt-20 pb-[70px]">
      <div className="relative mx-auto flex max-w-[1220px] items-center gap-14">
        <div className="relative flex flex-1 basis-[480px] flex-col gap-6">
          <div className="inline-flex w-fit items-center gap-2 self-start rounded-full border-[1.5px] border-dark px-3.5 py-1.5 text-[11.5px] tracking-[0.12em] uppercase">
            <span
              className="h-1.5 w-1.5 rounded-full bg-blue-deep"
              style={{ animation: "pulse-dot 2s ease-in-out infinite" }}
            />
            Built solo, one weekend
          </div>
          <h1 className="font-serif text-[56px] leading-[1.1] font-semibold text-dark">
            The model risk platform your audit committee actually wants
          </h1>
          <p className="max-w-[480px] text-[16.5px] leading-relaxed text-dark/78">
            Model inventory, validation workflow, drift monitoring, and an
            audit trail that's immutable at the database layer, not just in a
            policy document.
          </p>
          <div className="mt-1.5 flex gap-3.5">
            <a
              href="#platform"
              className="btn-dark rounded-lg px-6.5 py-3 text-[14.5px]"
            >
              Explore the platform
            </a>
            <a
              href="#rigor"
              className="btn-outline rounded-lg px-6.5 py-3 text-[14.5px]"
            >
              See the rigor
            </a>
          </div>

          <div
            className="sticker top-[-14px] right-[60px] rounded-[10px] bg-blue px-3.5 py-2 text-xs font-bold text-dark"
            style={{ "--r": "-6deg", transform: "rotate(-6deg)" } as React.CSSProperties}
          >
            PSI &middot; KS &middot; AUC &middot; GINI
          </div>
        </div>

        <div className="relative flex flex-1 basis-[420px] justify-center">
          <div className="polaroid w-[380px]" style={{ transform: "rotate(3deg)" }}>
            <img
              src={cityChart}
              alt="City skyline with a model performance line chart"
              className="block h-[340px] w-full rounded-sm object-cover"
            />
            <div className="py-3.5 pb-4.5 text-center font-serif text-sm text-dark">
              model drift, visualized.
            </div>
          </div>
          <div
            className="sticker bottom-1.5 left-[-18px] rounded-[10px] bg-dark px-4 py-2.5 text-[12.5px] font-semibold text-ivory"
            style={{ "--r": "5deg", transform: "rotate(5deg)", animationDelay: ".6s" } as React.CSSProperties}
          >
            5 RBAC roles
          </div>
          <div
            className="sticker top-5 left-[-30px] h-[70px] w-[70px] overflow-hidden rounded-full border-[3px] border-ivory"
            style={{ "--r": "-10deg", transform: "rotate(-10deg)", animationDelay: "1.1s" } as React.CSSProperties}
          >
            <img src={calculator} alt="" className="h-full w-full object-cover" />
          </div>
        </div>
      </div>
    </div>
  );
}
