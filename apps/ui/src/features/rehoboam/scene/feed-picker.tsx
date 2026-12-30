import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";

import { apiUrl } from "~/shared/utils/api-base";

import { FilePicker } from "./file-picker";
import type { DataDrop } from "./use-data-drop";

type FeedOption = Readonly<{
  slug: string;
  label: string;
}>;

type FeedPickerProps = Readonly<{
  // Further controls for the same row.
  children: ReactNode;
  dataDrop: DataDrop;
}>;

const FEEDS_ENDPOINT = apiUrl("/api/feeds");

const isFeedOption = (value: unknown): value is FeedOption => {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;

  return (
    typeof candidate.slug === "string" && typeof candidate.label === "string"
  );
};

// Only the file button is left when /api/feeds is absent, so a deployment whose
// worker has no feed route has no feed list rather than a broken control.
const FeedPicker = ({ children, dataDrop }: FeedPickerProps) => {
  const [options, setOptions] = useState<readonly FeedOption[]>([]);
  const [selected, setSelected] = useState<readonly string[]>([]);

  useEffect(() => {
    let cancelled = false;

    void fetch(FEEDS_ENDPOINT)
      .then((response) =>
        response.ok ? (response.json() as Promise<unknown>) : null
      )
      .then((payload) => {
        if (cancelled || !Array.isArray(payload)) {
          return;
        }

        const parsed = payload.filter(isFeedOption);

        setOptions(parsed);
        setSelected(parsed.slice(0, 1).map((option) => option.slug));
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  const toggle = useCallback((slug: string) => {
    setSelected((current) =>
      current.includes(slug)
        ? current.filter((entry) => entry !== slug)
        : [...current, slug]
    );
  }, []);

  const load = useCallback(() => {
    dataDrop.loadFeed(selected);
  }, [dataDrop, selected]);

  return (
    <div className="rehoboam-scene__feed-picker">
      <FilePicker dataDrop={dataDrop} />
      {children}
      {options.length === 0 ? null : (
        <span className="rehoboam-scene__feed-label">Live feeds</span>
      )}
      {options.map((option) => (
        <button
          aria-pressed={selected.includes(option.slug)}
          className="rehoboam-scene__feed-option"
          key={option.slug}
          onClick={() => {
            toggle(option.slug);
          }}
          type="button"
        >
          {option.label}
        </button>
      ))}
      {options.length === 0 ? null : (
        <button
          className="rehoboam-scene__feed-load"
          disabled={dataDrop.isLoading || selected.length === 0}
          onClick={load}
          type="button"
        >
          {dataDrop.isLoading ? "Loading..." : "Load"}
        </button>
      )}
      {dataDrop.events === null ? null : (
        <button
          className="rehoboam-scene__feed-option"
          onClick={dataDrop.clear}
          type="button"
        >
          Reset
        </button>
      )}
    </div>
  );
};

export { FeedPicker };
