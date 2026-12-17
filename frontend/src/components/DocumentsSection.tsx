import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, downloadFile, errorMessage, type DocumentRecord } from "../api/client";
import { formatDateTime } from "../lib/format";
import { useToast } from "./Toast";

const ACCEPT = ".pdf,.md,.txt,.docx,.xlsx,.csv,.png,.jpg,.jpeg";
const MAX_BYTES = 10 * 1024 * 1024;

function filenameOf(doc: DocumentRecord): string {
  const base = doc.file_ref.split(/[\\/]/).pop() ?? doc.file_ref;
  return base.split("_").slice(1).join("_") || base;
}

/** FR5 append-only document changelog. Uploading never replaces a file: it
 * adds a version, and every version stays listed. */
export function DocumentsSection({ modelId, canUpload, nameOf }: { modelId: string; canUpload: boolean; nameOf: (id: string) => string }) {
  const [docs, setDocs] = useState<DocumentRecord[] | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useToast();

  const load = useCallback(() => {
    api
      .get<DocumentRecord[]>(`/models/${modelId}/documents`)
      .then((res) => setDocs([...res.data].sort((a, b) => b.created_at.localeCompare(a.created_at))))
      .catch(() => setDocs([]));
  }, [modelId]);

  useEffect(load, [load]);

  const upload = async (e: FormEvent) => {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    setError(null);
    if (!file) return setError("Choose a file to upload.");
    if (file.size > MAX_BYTES) return setError("File is larger than the 10 MB limit.");
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("version_note", note);
      await api.post(`/models/${modelId}/documents`, form);
      setNote("");
      if (fileRef.current) fileRef.current.value = "";
      toast("Document uploaded.");
      load();
    } catch (err) {
      setError(errorMessage(err, "Couldn't upload that file."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <h2>Documents</h2>
      <p className="muted small">Append-only: uploading adds a new version, and every version stays in the history.</p>
      {docs === null && <p className="loading">Loading...</p>}
      {docs?.length === 0 && <p className="muted">No documents uploaded yet.</p>}
      {docs?.map((d) => (
        <div className="finding" key={d.id}>
          <strong>{filenameOf(d)}</strong>
          <small>
            {d.version_note ? `${d.version_note} · ` : ""}
            uploaded {formatDateTime(d.created_at)} by {nameOf(d.uploaded_by)}
          </small>
          <div className="mt-8">
            <button
              className="btn btn-outline btn-sm"
              onClick={() => downloadFile(`/models/${modelId}/documents/${d.id}/download`, filenameOf(d)).catch((err) => toast(errorMessage(err)))}
            >
              Download
            </button>
          </div>
        </div>
      ))}
      {canUpload ? (
        <form className="doc-form" onSubmit={upload} noValidate>
          {error && <div className="alert alert-danger show" role="alert">{error}</div>}
          <div className="field">
            <label htmlFor="doc-file">File (PDF, Markdown, Word, Excel, CSV or image, up to 10 MB)</label>
            <input id="doc-file" ref={fileRef} type="file" accept={ACCEPT} />
          </div>
          <div className="field">
            <label htmlFor="doc-note">Version note</label>
            <input id="doc-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What changed in this version?" />
          </div>
          <button className="btn btn-outline btn-sm" type="submit" disabled={busy}>
            {busy ? "Uploading..." : "Upload new version"}
          </button>
        </form>
      ) : (
        <p className="muted small mt-14">Your role can read documents but not upload them.</p>
      )}
    </div>
  );
}
