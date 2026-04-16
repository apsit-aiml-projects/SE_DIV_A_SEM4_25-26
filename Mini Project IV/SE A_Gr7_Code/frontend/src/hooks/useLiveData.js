import { useEffect, useRef } from "react";

export const useLiveData = (
  refresh,
  { enabled = true, intervalMs = 30000, refreshOnFocus = true, refreshOnVisible = true } = {}
) => {
  const refreshRef = useRef(refresh);

  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    if (!enabled) return undefined;

    const runRefresh = () => {
      Promise.resolve(refreshRef.current?.()).catch(() => {
        // Let the page-level fetch handlers manage visible errors.
      });
    };

    const handleVisibilityChange = () => {
      if (refreshOnVisible && document.visibilityState === "visible") {
        runRefresh();
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        runRefresh();
      }
    }, intervalMs);

    if (refreshOnFocus) {
      window.addEventListener("focus", runRefresh);
    }
    if (refreshOnVisible) {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    return () => {
      window.clearInterval(intervalId);
      if (refreshOnFocus) {
        window.removeEventListener("focus", runRefresh);
      }
      if (refreshOnVisible) {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
    };
  }, [enabled, intervalMs, refreshOnFocus, refreshOnVisible]);
};
