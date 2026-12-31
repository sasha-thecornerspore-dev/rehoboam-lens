import { toUtcDay } from "~/features/rehoboam/data/event-filter";
import type { WorldEvent } from "~/features/rehoboam/engine/types";

type EventDetailsProps = Readonly<{
  event: WorldEvent | null;
  onClose: () => void;
}>;

// Shown for a pinned event only: the idle cycle would swap the text out from
// under a reader.
const EventDetails = ({ event, onClose }: EventDetailsProps) =>
  event === null ? null : (
    <aside aria-label="Event details" className="event-details">
      <header className="event-details__header">
        <span>
          {[toUtcDay(event.timestampMs), event.severity, event.category].join(
            " · "
          )}
        </span>
        <button className="explore__chip" onClick={onClose} type="button">
          Close
        </button>
      </header>
      <h2 className="event-details__title">{event.title}</h2>
      {event.location === undefined ? null : (
        <p className="event-details__location">{event.location.label}</p>
      )}
      {event.summary === undefined ? null : (
        <p className="event-details__summary">{event.summary}</p>
      )}
      {event.url === undefined ? null : (
        <a href={event.url} rel="noopener noreferrer" target="_blank">
          Open source: {new URL(event.url).hostname}
        </a>
      )}
    </aside>
  );

export { EventDetails };
