import { useEffect, useMemo, useState } from "react";

import { refreshEventsFromSourceWithStatus } from "~/features/rehoboam/data/bootstrap";
import { createApiEventSource } from "~/features/rehoboam/data/source";
import type { WorldEvent } from "~/features/rehoboam/engine/types";
import { apiUrl } from "~/shared/utils/api-base";

type LiveEventsStatus = "loading" | "success" | "fallback";

// The jobs worker adds news every six hours, so this only has to notice.
const REFRESH_INTERVAL_MS = 10 * 60 * 1000;

// Preserve the latest snapshot across remounts so bootstrap fallback stays warm
// without reintroducing client-side persistence.
let cachedEvents: readonly WorldEvent[] = [];

const isSameSnapshot = (
  left: readonly WorldEvent[],
  right: readonly WorldEvent[]
): boolean => JSON.stringify(left) === JSON.stringify(right);

const useLiveEvents = (): Readonly<{
  events: readonly WorldEvent[];
  status: LiveEventsStatus;
}> => {
  const [events, setEvents] = useState<readonly WorldEvent[]>([]);
  const [status, setStatus] = useState<LiveEventsStatus>("loading");
  const eventSource = useMemo(
    () => createApiEventSource(apiUrl("/api/events")),
    []
  );

  useEffect(() => {
    let isDisposed = false;
    let lastRefreshMs = 0;

    const refresh = async () => {
      lastRefreshMs = Date.now();

      const result = await refreshEventsFromSourceWithStatus({
        existingEvents: cachedEvents,
        source: eventSource,
      });

      if (isDisposed) {
        return;
      }

      cachedEvents = result.events;
      setStatus(result.status);
      // An unchanged snapshot keeps its identity: a new array would lay the
      // ring out again under whatever the user is looking at.
      setEvents((current) =>
        isSameSnapshot(current, result.events) ? current : result.events
      );
    };

    const refreshWhenDue = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastRefreshMs >= REFRESH_INTERVAL_MS
      ) {
        void refresh();
      }
    };

    void refresh();

    const intervalId = globalThis.setInterval(
      refreshWhenDue,
      REFRESH_INTERVAL_MS
    );
    // A hidden tab skips its refreshes, so it catches up when it is shown.
    document.addEventListener("visibilitychange", refreshWhenDue);

    return () => {
      isDisposed = true;
      globalThis.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", refreshWhenDue);
    };
  }, [eventSource]);

  return { events, status };
};

export { useLiveEvents };
