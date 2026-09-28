export default function Nav() {
  return (
    <div className="sticky top-0 z-50 flex w-full items-center justify-between border-b-[1.5px] border-dark/18 bg-ivory/92 px-12 py-4 backdrop-blur-sm">
      <div className="flex gap-7">
        <a href="#platform" className="navlink">
          Platform
        </a>
        <a href="#rigor" className="navlink">
          Rigor
        </a>
        <a href="#workflow" className="navlink">
          Workflow
        </a>
      </div>
      <span className="font-serif text-xl font-bold tracking-wide text-dark">
        modelguard
      </span>
      <div className="flex items-center gap-5">
        <a href="#stack" className="navlink">
          Stack
        </a>
        <a
          href="#platform"
          className="btn-dark rounded-full px-5 py-2 text-sm"
        >
          View the platform
        </a>
      </div>
    </div>
  );
}
