import { useRef } from "react";
import type { ChangeEvent } from "react";

import type { DataDrop } from "./use-data-drop";

const ACCEPTED_FILES =
  ".csv,.tsv,.txt,.json,.ndjson,.jsonl,.xml,.md,.log,.xlsx,.xlsm,.zip";

// Touch screens cannot drag a file in, so dropping needs a button beside it.
const FilePicker = ({ dataDrop }: Readonly<{ dataDrop: DataDrop }>) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleChange = (changeEvent: ChangeEvent<HTMLInputElement>) => {
    dataDrop.loadFiles([...(changeEvent.target.files ?? [])]);
    // Without this, choosing the same file twice fires no change event.
    changeEvent.target.value = "";
  };

  return (
    <>
      <button
        className="rehoboam-scene__feed-load"
        disabled={dataDrop.isLoading}
        onClick={() => inputRef.current?.click()}
        type="button"
      >
        Choose files
      </button>
      <input
        accept={ACCEPTED_FILES}
        aria-label="Data files"
        hidden
        multiple
        onChange={handleChange}
        ref={inputRef}
        type="file"
      />
    </>
  );
};

export { FilePicker };
