export default function SlimBar() {
  return (
    <div className="flex w-full flex-wrap items-center justify-center gap-5.5 bg-blue px-12 py-5.5">
      <span className="text-sm font-semibold text-dark">
        Curious how the state machine actually works under the hood?
      </span>
      <a href="#workflow" className="btn-dark rounded-full px-5 py-2 text-[13px]">
        See the workflow
      </a>
    </div>
  );
}
