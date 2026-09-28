import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type AppNotification } from "../api/client";

// FR12: scope-cuts.md flagged in-app notifications as fully working via
// the API but invisible in the actual app -- "a user who isn't actively
// looking at the (currently nonexistent) notifications UI has no way to
// be alerted." A bell-icon dropdown rather than a full page: the content
// is inherently a short recent-activity list, not something that needs
// its own route, and a dropdown is one click closer from anywhere in the
// app instead of a nav trip away from whatever the person was doing.
export function NotificationBell() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const load = () => {
    api.get<AppNotification[]>("/notifications").then((res) => {
      setNotifications(res.data);
      setLoaded(true);
    });
  };

  // Loaded on mount (for the badge count) regardless of whether the
  // dropdown is ever opened, and refreshed each time it opens so a
  // notification that arrived while it was closed shows up promptly
  // without polling on an interval just for this.
  useEffect(load, []);
  useEffect(() => {
    if (open) load();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  const unreadCount = notifications.filter((n) => !n.read_at).length;

  const handleClick = async (n: AppNotification) => {
    if (!n.read_at) {
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)));
      api.patch(`/notifications/${n.id}/read`).catch(() => {
        // Best-effort: if this fails the badge/list will just re-sync
        // next time load() runs (dropdown reopen), not worth a user-
        // facing error for a read-receipt.
      });
    }
    setOpen(false);
    const modelId = n.payload?.model_id;
    if (typeof modelId === "string") navigate(`/models/${modelId}`);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative flex h-[30px] w-[30px] items-center justify-center rounded-full cursor-pointer transition-colors hover:bg-white/10"
        style={{ color: "rgba(236, 245, 226, 0.85)" }}
        aria-label="Notifications"
      >
        <BellIcon />
        {unreadCount > 0 && (
          <span
            className="absolute -top-0.5 -right-0.5 flex h-[16px] min-w-[16px] items-center justify-center rounded-full px-1 text-[9.5px] font-bold text-void"
            style={{ background: "#D4C04D" }}
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 mt-2 w-80 max-h-[420px] overflow-y-auto rounded-md z-50"
          style={{ background: "#1c1108", border: "1px solid rgba(236, 245, 226, 0.2)", boxShadow: "0 8px 24px rgba(0,0,0,0.4)" }}
        >
          <div
            className="px-4 py-3 text-[11px] font-bold uppercase tracking-[0.05em]"
            style={{ color: "rgba(236, 245, 226, 0.6)", borderBottom: "1px solid rgba(236, 245, 226, 0.12)" }}
          >
            Notifications
          </div>
          {!loaded ? (
            <p className="text-sm px-4 py-4" style={{ color: "rgba(236, 245, 226, 0.6)" }}>
              Loading...
            </p>
          ) : notifications.length === 0 ? (
            <p className="text-sm px-4 py-4" style={{ color: "rgba(236, 245, 226, 0.6)" }}>
              Nothing yet.
            </p>
          ) : (
            <ul className="list-none m-0 p-0">
              {notifications.map((n) => (
                <li key={n.id}>
                  <button
                    onClick={() => handleClick(n)}
                    className="w-full text-left px-4 py-3 cursor-pointer transition-colors hover:bg-white/5"
                    style={{ borderBottom: "1px solid rgba(236, 245, 226, 0.08)" }}
                  >
                    <div className="flex items-start gap-2">
                      {!n.read_at && (
                        <span className="mt-1.5 h-[6px] w-[6px] rounded-full shrink-0" style={{ background: "#D4C04D" }} />
                      )}
                      <div className="min-w-0">
                        <p className="text-[13px] m-0 leading-[1.4]" style={{ color: n.read_at ? "rgba(236, 245, 226, 0.65)" : "#ECF5E2" }}>
                          {describeNotification(n)}
                        </p>
                        <p className="text-[11px] mt-1 m-0" style={{ color: "rgba(236, 245, 226, 0.45)" }}>
                          {formatRelativeTime(n.created_at)}
                        </p>
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function describeNotification(n: AppNotification): string {
  const payload = n.payload ?? {};
  const modelName = typeof payload.model_name === "string" ? payload.model_name : "a model";

  if (n.type === "workflow_state_change") {
    const toState = typeof payload.to_state === "string" ? payload.to_state.replace("_", " ") : "a new state";
    return `${modelName} moved to ${toState}`;
  }
  if (n.type === "drift_alert") {
    const metric = typeof payload.metric_type === "string" ? payload.metric_type.toUpperCase() : "A metric";
    const value = typeof payload.value === "number" ? payload.value.toFixed(3) : "";
    return `${metric} drift alert on ${modelName}${value ? ` (${value})` : ""}`;
  }
  if (n.type === "finding_due") {
    return `A finding on ${modelName} is due`;
  }
  return `Update on ${modelName}`;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function BellIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}
