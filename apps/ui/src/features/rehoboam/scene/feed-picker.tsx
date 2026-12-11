import { useCallback, useEffect, useState } from "react";

import { apiUrl } from "~/shared/utils/api-base";

import type { DataDrop } from "./use-data-drop";

type FeedOption = Readonly<{
  slug: string;
  label: string;
}>;

type FeedPickerProps = Readonly<{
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

// Renders nothing when /api/feeds is absent, so a deployment whose worker has
// no feed route simply has no picker rather than a broken control.
const FeedPicker = ({ dataDrop }: FeedPickerProps) => {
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

  if (options.length === 0) {
    return null;
  }

  return (
    <div className="rehoboam-scene__feed-picker">
      <span className="rehoboam-scene__feed-label">Live feeds</span>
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
      <button
        className="rehoboam-scene__feed-load"
        disabled={dataDrop.isLoading || selected.length === 0}
        onClick={load}
        type="button"
      >
        {dataDrop.isLoading ? "Loading..." : "Load"}
      </button>
      {dataDrop.dropped === null ? null : (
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
