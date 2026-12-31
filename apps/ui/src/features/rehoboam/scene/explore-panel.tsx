import { useMemo, useState } from "react";
import type { RefObject } from "react";

import {
  EMPTY_FILTER,
  isFilterActive,
  listCategories,
  toUtcDay,
} from "~/features/rehoboam/data/event-filter";
import type { EventFilter } from "~/features/rehoboam/data/event-filter";
import {
  downloadCanvasImage,
  downloadEventsCsv,
} from "~/features/rehoboam/data/export-events";
import type {
  WorldEvent,
  WorldEventSeverity,
} from "~/features/rehoboam/engine/types";

import "./explore-panel.css";

type ExplorePanelProps = Readonly<{
  allEvents: readonly WorldEvent[];
  // What is left of allEvents after the filter.
  events: readonly WorldEvent[];
  filter: EventFilter;
  onFilterChange: (filter: EventFilter) => void;
  onSelectEvent: (eventId: string) => void;
  canvasRef: RefObject<HTMLCanvasElement | null>;
}>;

const SEVERITIES: readonly WorldEventSeverity[] = [
  "critical",
  "high",
  "medium",
  "low",
];
// A dropped file can hold tens of thousands of rows; searching narrows them.
const MAX_LISTED_EVENTS = 100;

const ExplorePanel = ({
  allEvents,
  events,
  filter,
  onFilterChange,
  onSelectEvent,
  canvasRef,
}: ExplorePanelProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const categories = useMemo(() => listCategories(allEvents), [allEvents]);
  const listed = useMemo(
    () =>
      [...events]
        .sort((left, right) => right.timestampMs - left.timestampMs)
        .slice(0, MAX_LISTED_EVENTS),
    [events]
  );
  const isActive = isFilterActive(filter);
  const update = (change: Partial<EventFilter>) => {
    onFilterChange({ ...filter, ...change });
  };

  if (!isOpen) {
    return (
      <button
        className="rehoboam-scene__feed-load"
        onClick={() => {
          setIsOpen(true);
        }}
        type="button"
      >
        {/* A filter keeps working while the panel is closed, so say so. */}
        {isActive ? `Explore (${events.length} shown)` : "Explore"}
      </button>
    );
  }

  return (
    <aside aria-label="Explore events" className="explore">
      <header className="explore__row">
        <span aria-live="polite">
          {events.length} of {allEvents.length} events
        </span>
        <span className="explore__row">
          {isActive ? (
            <button
              className="explore__chip"
              onClick={() => {
                onFilterChange(EMPTY_FILTER);
              }}
              type="button"
            >
              Clear filters
            </button>
          ) : null}
          <button
            className="explore__chip"
            onClick={() => {
              setIsOpen(false);
            }}
            type="button"
          >
            Close
          </button>
        </span>
      </header>
      <input
        aria-label="Search events"
        onChange={(changeEvent) => {
          update({ text: changeEvent.target.value });
        }}
        placeholder="Search"
        type="search"
        value={filter.text}
      />
      <div className="explore__row">
        {SEVERITIES.map((severity) => {
          const isSelected = filter.severities.includes(severity);

          return (
            <button
              aria-pressed={isSelected}
              className="explore__chip"
              key={severity}
              onClick={() => {
                update({
                  severities: isSelected
                    ? filter.severities.filter((entry) => entry !== severity)
                    : [...filter.severities, severity],
                });
              }}
              type="button"
            >
              {severity}
            </button>
          );
        })}
      </div>
      <select
        aria-label="Category"
        onChange={(changeEvent) => {
          // Option 0 is "all", so an empty category name stays selectable.
          update({
            category: categories[changeEvent.target.selectedIndex - 1] ?? null,
          });
        }}
        value={filter.category ?? ""}
      >
        <option value="">All categories</option>
        {categories.map((category) => (
          <option key={category} value={category}>
            {category}
          </option>
        ))}
      </select>
      <div className="explore__row">
        <input
          aria-label="From date"
          max={filter.toDate}
          onChange={(changeEvent) => {
            update({ fromDate: changeEvent.target.value });
          }}
          type="date"
          value={filter.fromDate}
        />
        <input
          aria-label="To date"
          min={filter.fromDate}
          onChange={(changeEvent) => {
            update({ toDate: changeEvent.target.value });
          }}
          type="date"
          value={filter.toDate}
        />
      </div>
      <ul className="explore__list">
        {listed.map((event) => (
          <li key={event.id}>
            <button
              onClick={() => {
                onSelectEvent(event.id);
              }}
              type="button"
            >
              <small>
                {toUtcDay(event.timestampMs)} · {event.severity}
              </small>
              {event.title}
            </button>
          </li>
        ))}
      </ul>
      {events.length > listed.length ? (
        <small>Newest {listed.length} listed. Search to find others.</small>
      ) : null}
      <div className="explore__row">
        <button
          className="explore__chip"
          disabled={events.length === 0}
          onClick={() => {
            downloadEventsCsv(events);
          }}
          type="button"
        >
          Save CSV
        </button>
        <button
          className="explore__chip"
          onClick={() => {
            downloadCanvasImage(canvasRef.current);
          }}
          type="button"
        >
          Save image
        </button>
      </div>
    </aside>
  );
};

export { ExplorePanel };
