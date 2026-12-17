import { useEffect, useState } from "react";
import { api, type RegulatoryMapping } from "../api/client";
import { useBreadcrumb } from "../components/Breadcrumb";
import { usePageTitle } from "../lib/usePageTitle";

/** FR11: static, read-only reference table. Never editable in the app. */
export function RegulatoryPage() {
  usePageTitle("Regulatory reference");
  useBreadcrumb([{ label: "Dashboard", to: "/dashboard" }, { label: "Regulatory reference" }]);
  const [rows, setRows] = useState<RegulatoryMapping[] | null>(null);
  const [std, setStd] = useState("all");

  useEffect(() => {
    api.get<RegulatoryMapping[]>("/regulatory-mappings").then((r) => setRows(r.data)).catch(() => setRows([]));
  }, []);

  const standards = ["all", ...Array.from(new Set((rows ?? []).map((r) => r.source_standard)))];
  const visible = (rows ?? []).filter((r) => std === "all" || r.source_standard === std);

  return (
    <>
      <div className="page-title">
        <div>
          <h1>Regulatory reference</h1>
          <p className="muted subtitle">How ModelGuard's implemented controls relate to general model-risk guidance themes.</p>
        </div>
        <span className="illus">Illustrative, not compliance advice</span>
      </div>
      <p className="note-banner">
        Mappings are at <strong>theme level only</strong>. No clause numbers are cited because the team has not verified
        them against the source documents. Read-only: there is no way to edit this table in the app.
      </p>
      <div className="pill-row mb-16" role="group" aria-label="Filter by guidance">
        {standards.map((s) => (
          <button key={s} className={`chip${std === s ? " active" : ""}`} aria-pressed={std === s} onClick={() => setStd(s)}>
            {s === "all" ? "All" : s}
          </button>
        ))}
      </div>
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Regulatory mappings table">
        <table>
          <caption className="sr-only">Control to guidance mappings</caption>
          <thead>
            <tr>
              <th scope="col">ModelGuard control</th>
              <th scope="col">Guidance</th>
              <th scope="col">Theme</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id} className="static">
                <td>{r.feature_or_control}</td>
                <td><span className="std">{r.source_standard}</span></td>
                <td>{r.theme_description}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows === null && <p className="loading" role="status">Loading...</p>}
        {rows?.length === 0 && <div className="empty show">No mappings have been seeded yet.</div>}
        <div className="table-foot">
          <span>SR 11-7 (US Federal Reserve) was issued jointly with the OCC as Bulletin 2011-12. SS1/23 is the Bank of England PRA supervisory statement.</span>
        </div>
      </div>
    </>
  );
}
