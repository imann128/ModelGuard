export default function ClosingCTA() {
  return (
    <div className="flex w-full justify-center bg-blue px-12 py-22.5">
      <div className="relative flex w-full max-w-[680px] flex-col items-center gap-4.5 rounded-[28px] bg-ivory px-11 py-13 text-center">
        <div className="mt-[-74px] flex h-11.5 w-11.5 items-center justify-center rounded-full border-4 border-blue bg-dark">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#F7F2E0"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 2 4 5v6c0 5 3.4 8.6 8 11 4.6-2.4 8-6 8-11V5l-8-3Z" />
          </svg>
        </div>
        <h2 className="font-serif text-[30px] font-semibold">
          Model risk doesn't wait for Monday.
        </h2>
        <p className="max-w-[480px] text-[15px] leading-relaxed text-dark/78">
          Built solo, over one weekend: a real workflow state machine, a real
          database-enforced audit trail, and metrics tested against
          hand-computed ground truth.
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-3.5">
          <a
            href="#workflow"
            className="btn-dark rounded-full px-6.5 py-3 text-sm"
          >
            See the workflow
          </a>
          <a
            href="#stack"
            className="btn-outline rounded-full px-6.5 py-3 text-sm"
          >
            See the stack
          </a>
        </div>
      </div>
    </div>
  );
}
