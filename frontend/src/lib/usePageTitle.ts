import { useEffect } from "react";

/** Sets the browser tab title per page ("Findings | ModelGuard"). */
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} | ModelGuard` : "ModelGuard | Model risk, governed";
  }, [title]);
}
