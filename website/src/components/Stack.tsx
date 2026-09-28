const stack = [
  "FastAPI",
  "PostgreSQL 16",
  "SQLAlchemy 2.0",
  "Alembic",
  "React + TypeScript",
  "Vite",
  "Tailwind CSS",
  "Recharts",
  "ReportLab",
  "openpyxl",
];

export default function Stack() {
  return (
    <div id="stack" className="flex w-full justify-center px-12 pb-22.5">
      <div className="flex w-full max-w-[1220px] flex-col items-center gap-6 text-center">
        <span className="text-xs tracking-[0.16em] text-blue-deep uppercase">
          Built on
        </span>
        <div className="flex flex-wrap justify-center gap-3">
          {stack.map((t) => (
            <span
              key={t}
              className="rounded-full border-[1.5px] border-dark/18 px-4 py-2 text-[13px]"
            >
              {t}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
