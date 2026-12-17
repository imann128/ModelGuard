import { useEffect, useState } from "react";
import { api, type DirectoryUser } from "../api/client";

let cache: Promise<DirectoryUser[]> | null = null;

/** id -> user lookup from GET /api/users, fetched once per session. */
export function useDirectory() {
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  useEffect(() => {
    cache ??= api.get<DirectoryUser[]>("/users").then((r) => r.data).catch(() => {
      cache = null;
      return [];
    });
    let live = true;
    cache.then((u) => live && setUsers(u));
    return () => {
      live = false;
    };
  }, []);
  const byId = new Map(users.map((u) => [u.id, u]));
  const nameOf = (id: string | null | undefined) => (id ? byId.get(id)?.name ?? "Unknown user" : "Not assigned");
  return { users, nameOf };
}

/** Forget the cached directory (after an Admin adds a user or changes roles). */
export function resetDirectory() {
  cache = null;
}
