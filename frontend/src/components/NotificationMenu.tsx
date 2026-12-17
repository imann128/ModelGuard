import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type AppNotification } from "../api/client";
import { formatDateTime } from "../lib/format";
import { BellIcon } from "./Icons";
import { useDropdown } from "./useDropdown";

function describe(n: AppNotification): { title: string; detail: string } {
  const p = n.payload ?? {};
  const model = String(p.model_name ?? "A model");
  if (n.type === "drift_alert") {
    return {
      title: `Drift alert on ${model}`,
      detail: `${String(p.metric_type ?? "").toUpperCase()} ${Number(p.value).toFixed(3)} vs threshold ${String(p.threshold)}`,
    };
  }
  if (n.type === "finding_due") return { title: `Finding due on ${model}`, detail: "Due within a week" };
  return {
    title: `${model} moved to ${String(p.to_state ?? "").replace("_", " ")}`,
    detail: String(p.note || "Workflow change"),
  };
}

/** FR12 in-app notifications, in the A02 top-bar dropdown. */
export function NotificationMenu() {
  const [items, setItems] = useState<AppNotification[]>([]);
  const { open, setOpen, wrapRef } = useDropdown();
  const navigate = useNavigate();

  const load = useCallback(() => {
    api
      .get<AppNotification[]>("/notifications")
      .then((res) => setItems(res.data))
      .catch(() => setItems([]));
  }, []);

  useEffect(() => {
    load();
    const t = window.setInterval(load, 60_000);
    return () => window.clearInterval(t);
  }, [load]);

  const unread = items.filter((n) => !n.read_at).length;

  const openItem = async (n: AppNotification) => {
    setOpen(false);
    if (!n.read_at) {
      await api.patch(`/notifications/${n.id}/read`).catch(() => undefined);
      load();
    }
    const modelId = n.payload?.model_id;
    if (typeof modelId === "string") navigate(`/models/${modelId}`);
  };

  return (
    <div className="menu-wrap" ref={wrapRef}>
      <button
        className="icon-btn"
        aria-label={`Notifications, ${unread} unread`}
        aria-expanded={open}
        aria-controls="dd-notif"
        onClick={() => setOpen(!open)}
      >
        <BellIcon />
        {unread > 0 && <span className="badge-count">{unread}</span>}
      </button>
      <div className={`dropdown${open ? " open" : ""}`} id="dd-notif">
        <div className="note">
          <strong>Notifications</strong>
        </div>
        {items.length === 0 && <div className="empty-note">You're all caught up.</div>}
        {items.slice(0, 8).map((n) => {
          const { title, detail } = describe(n);
          return (
            <div key={n.id} className={`note${n.read_at ? "" : " unread"}`}>
              <button className="note-link" onClick={() => openItem(n)}>
                {title}
                <small>
                  {detail} · {formatDateTime(n.created_at)}
                </small>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
