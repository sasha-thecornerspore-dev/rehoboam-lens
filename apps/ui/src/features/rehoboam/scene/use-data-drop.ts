import type { RefObject } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { remapDataset } from "~/features/rehoboam/data/adapt/adapt-dropped-data";
import type { FieldMapping } from "~/features/rehoboam/data/adapt/infer-mapping";
import {
  readDroppedFiles,
  readText,
} from "~/features/rehoboam/data/adapt/read-dropped-file";
import type {
  BlockedFile,
  LoadedFile,
  ReadOutcome,
} from "~/features/rehoboam/data/adapt/read-dropped-file";
import type { WorldEvent } from "~/features/rehoboam/engine/types";
import { apiUrl } from "~/shared/utils/api-base";

type DataDrop = Readonly<{
  files: readonly LoadedFile[];
  // Files that could not be rendered, so the panel can say what each was and
  // what would be needed to support it.
  blocked: readonly BlockedFile[];
  // Every loaded file on one ring, or null when nothing is loaded.
  events: readonly WorldEvent[] | null;
  isDragActive: boolean;
  error: string | null;
  isLoading: boolean;
  setMapping: (fileIndex: number, mapping: FieldMapping) => void;
  loadFiles: (files: readonly File[]) => void;
  loadFeed: (slugs: readonly string[]) => void;
  clear: () => void;
}>;

const FEED_ENDPOINT = apiUrl("/api/feed");
const NOTHING_LOADED: ReadOutcome = { loaded: [], blocked: [] };

/** Ids are only unique within a file, so each gets its file's index. */
const mergeEvents = (files: readonly LoadedFile[]): readonly WorldEvent[] =>
  files.flatMap(({ dataset }, fileIndex) =>
    dataset.events.map((event) => ({
      ...event,
      id: `${fileIndex}-${event.id}`,
    }))
  );

const useDataDrop = (
  instrumentRef: RefObject<HTMLElement | null>
): DataDrop => {
  const [outcome, setOutcome] = useState<ReadOutcome>(NOTHING_LOADED);
  const [isDragActive, setIsDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  // Reads are asynchronous, so a slow one must not overwrite a newer one.
  const latestReadRef = useRef(0);

  const run = useCallback(
    (read: () => Promise<ReadOutcome>, failureMessage: string) => {
      latestReadRef.current += 1;
      const readId = latestReadRef.current;
      const isCurrent = () => latestReadRef.current === readId;

      setIsLoading(true);
      setError(null);

      void read()
        .then((result) => {
          if (isCurrent()) {
            setOutcome(result);
          }
        })
        .catch(() => {
          if (isCurrent()) {
            setError(failureMessage);
          }
        })
        .finally(() => {
          if (isCurrent()) {
            setIsLoading(false);
          }
        });
    },
    []
  );

  const loadFiles = useCallback(
    (files: readonly File[]) => {
      if (files.length > 0) {
        run(() => readDroppedFiles(files), "Could not read the dropped files");
      }
    },
    [run]
  );

  const loadFeed = useCallback(
    (slugs: readonly string[]) => {
      if (slugs.length === 0) {
        setError("Pick at least one feed");

        return;
      }

      const query = new URLSearchParams({ slug: slugs.join(",") });

      run(async () => {
        const response = await fetch(`${FEED_ENDPOINT}?${query.toString()}`);

        if (!response.ok) {
          throw new Error(`feed request failed: ${response.status}`);
        }

        return readText("news feed", await response.text());
      }, "Could not load the selected feeds");
    },
    [run]
  );

  const setMapping = useCallback((fileIndex: number, mapping: FieldMapping) => {
    setOutcome((current) => ({
      ...current,
      loaded: current.loaded.map((file, index) =>
        index === fileIndex
          ? { ...file, dataset: remapDataset(file.dataset, mapping) }
          : file
      ),
    }));
  }, []);

  const clear = useCallback(() => {
    latestReadRef.current += 1;
    setIsLoading(false);
    setError(null);
    setOutcome(NOTHING_LOADED);
  }, []);

  const { loaded } = outcome;
  const events = useMemo(
    () => (loaded.length === 0 ? null : mergeEvents(loaded)),
    [loaded]
  );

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

      if (transfer.files.length > 0) {
        loadFiles([...transfer.files]);

        return;
      }

      const text = transfer.getData("text/plain");

      if (text.trim().length > 0) {
        run(
          () => Promise.resolve(readText("pasted data", text)),
          "Could not read the dropped text"
        );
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
  }, [instrumentRef, loadFiles, run]);

  return {
    files: loaded,
    blocked: outcome.blocked,
    events,
    isDragActive,
    error,
    isLoading,
    setMapping,
    loadFiles,
    loadFeed,
    clear,
  };
};

export { useDataDrop };
export type { DataDrop };
