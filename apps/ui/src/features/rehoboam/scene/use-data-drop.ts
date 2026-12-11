import type { RefObject } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import type {
  AdaptedDataset,
  FieldMapping,
} from "~/features/rehoboam/data/adapt/adapt-dropped-data";
import {
  adaptDropped,
  reapplyMapping,
} from "~/features/rehoboam/data/adapt/adapt-dropped-data";
import type { Advisory } from "~/features/rehoboam/data/adapt/inspect-dropped";
import { apiUrl } from "~/shared/utils/api-base";

type DroppedData = Readonly<{
  fileName: string;
  dataset: AdaptedDataset;
}>;

type DataDrop = Readonly<{
  dropped: DroppedData | null;
  isDragActive: boolean;
  error: string | null;
  // Populated when a file could not be rendered at all, so the panel can say
  // what it was and what would be needed to support it.
  blocked: Readonly<{
    fileName: string;
    advisories: readonly Advisory[];
  }> | null;
  isLoading: boolean;
  setMapping: (mapping: FieldMapping) => void;
  loadFeed: (slugs: readonly string[]) => void;
  clear: () => void;
}>;

const MAX_BYTES = 8 * 1024 * 1024;
const FEED_ENDPOINT = apiUrl("/api/feed");

const useDataDrop = (
  instrumentRef: RefObject<HTMLElement | null>
): DataDrop => {
  const [dropped, setDropped] = useState<DroppedData | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<DataDrop["blocked"]>(null);
  const [isLoading, setIsLoading] = useState(false);
  // Kept so a re-map can rebuild events without asking for the file again.
  const rawTextRef = useRef<string>("");

  const ingest = useCallback((fileName: string, text: string) => {
    const result = adaptDropped(fileName, text);

    if (result.status === "blocked") {
      rawTextRef.current = "";
      setError(null);
      setDropped(null);
      setBlocked({ fileName, advisories: result.advisories });

      return;
    }

    rawTextRef.current = text;
    setError(null);
    setBlocked(null);
    setDropped({ fileName, dataset: result.dataset });
  }, []);

  const setMapping = useCallback((mapping: FieldMapping) => {
    setDropped((current) => {
      if (current === null) {
        return current;
      }

      return {
        ...current,
        dataset: {
          ...current.dataset,
          mapping,
          events: reapplyMapping(
            rawTextRef.current,
            current.dataset.format,
            mapping
          ),
        },
      };
    });
  }, []);

  const loadFeed = useCallback(
    (slugs: readonly string[]) => {
      if (slugs.length === 0) {
        setError("Pick at least one feed");

        return;
      }

      const query = new URLSearchParams({ slug: slugs.join(",") });

      setIsLoading(true);

      void fetch(`${FEED_ENDPOINT}?${query.toString()}`)
        .then((response) => {
          if (!response.ok) {
            throw new Error(`feed request failed: ${response.status}`);
          }

          return response.text();
        })
        .then((text) => {
          ingest("news feed", text);
        })
        .catch(() => {
          setError("Could not load the selected feeds");
        })
        .finally(() => {
          setIsLoading(false);
        });
    },
    [ingest]
  );

  const clear = useCallback(() => {
    rawTextRef.current = "";
    setDropped(null);
    setError(null);
    setBlocked(null);
  }, []);

  useEffect(() => {
    const element = instrumentRef.current;

    if (element === null) {
      return undefined;
    }

    let dragDepth = 0;

    const handleDragEnter = (nativeEvent: DragEvent) => {
      nativeEvent.preventDefault();
      dragDepth += 1;
      setIsDragActive(true);
    };

    const handleDragOver = (nativeEvent: DragEvent) => {
      nativeEvent.preventDefault();

      if (nativeEvent.dataTransfer !== null) {
        nativeEvent.dataTransfer.dropEffect = "copy";
      }
    };

    const handleDragLeave = () => {
      dragDepth = Math.max(0, dragDepth - 1);

      if (dragDepth === 0) {
        setIsDragActive(false);
      }
    };

    const handleDrop = (nativeEvent: DragEvent) => {
      nativeEvent.preventDefault();
      dragDepth = 0;
      setIsDragActive(false);

      const transfer = nativeEvent.dataTransfer;

      if (transfer === null) {
        return;
      }

      const file = transfer.files.item(0);

      if (file !== null) {
        if (file.size > MAX_BYTES) {
          setError(`${file.name} is larger than 8 MB`);

          return;
        }

        void file
          .text()
          .then((text) => {
            ingest(file.name, text);
          })
          .catch(() => {
            setError(`Could not read ${file.name}`);
          });

        return;
      }

      const text = transfer.getData("text/plain");

      if (text.trim().length > 0) {
        ingest("pasted data", text);
      }
    };

    element.addEventListener("dragenter", handleDragEnter);
    element.addEventListener("dragover", handleDragOver);
    element.addEventListener("dragleave", handleDragLeave);
    element.addEventListener("drop", handleDrop);

    return () => {
      element.removeEventListener("dragenter", handleDragEnter);
      element.removeEventListener("dragover", handleDragOver);
      element.removeEventListener("dragleave", handleDragLeave);
      element.removeEventListener("drop", handleDrop);
    };
  }, [ingest, instrumentRef]);

  return {
    blocked,
    dropped,
    isDragActive,
    error,
    isLoading,
    setMapping,
    loadFeed,
    clear,
  };
};

export { useDataDrop };
export type { DataDrop };
