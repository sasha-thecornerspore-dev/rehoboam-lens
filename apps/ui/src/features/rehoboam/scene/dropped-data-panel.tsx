import { useState } from "react";

import type { FieldMapping } from "~/features/rehoboam/data/adapt/infer-mapping";
import type { Advisory } from "~/features/rehoboam/data/adapt/inspect-dropped";
import type { LoadedFile } from "~/features/rehoboam/data/adapt/read-dropped-file";

import type { DataDrop } from "./use-data-drop";

type DroppedDataPanelProps = Readonly<{
  dataDrop: DataDrop;
}>;

type FileDetailsProps = Readonly<{
  file: LoadedFile;
  onMappingChange: (mapping: FieldMapping) => void;
}>;

const FIELD_LABELS: readonly (readonly [keyof FieldMapping, string])[] = [
  ["timeField", "Time"],
  ["titleField", "Title"],
  ["severityField", "Severity"],
  ["categoryField", "Category"],
  ["locationField", "Location"],
  ["summaryField", "Summary"],
  ["linkField", "Link"],
];

// Open, the panel covers the other controls on a small screen, so there it
// starts as a title bar.
const startsExpanded = (): boolean =>
  !globalThis.matchMedia("(max-width: 700px)").matches;

const AdvisoryList = ({
  advisories,
}: Readonly<{ advisories: readonly Advisory[] }>) => {
  if (advisories.length === 0) {
    return null;
  }

  return (
    <ul className="rehoboam-scene__data-panel-advisories">
      {advisories.map((advisory) => (
        <li
          className={`rehoboam-scene__data-advisory rehoboam-scene__data-advisory--${advisory.kind}`}
          key={advisory.title}
        >
          <strong>
            {advisory.kind === "blocked" ? "Cannot: " : "Could: "}
            {advisory.title}
          </strong>
          <span>{advisory.detail}</span>
        </li>
      ))}
    </ul>
  );
};

const FileDetails = ({ file, onMappingChange }: FileDetailsProps) => {
  const { dataset } = file;

  return (
    <>
      <p className="rehoboam-scene__data-panel-notes">
        {[dataset.format, ...dataset.notes].join(" · ")}
      </p>
      <dl className="rehoboam-scene__data-panel-fields">
        {FIELD_LABELS.map(([field, label]) => (
          <div className="rehoboam-scene__data-panel-row" key={field}>
            <dt>{label}</dt>
            <dd>
              <select
                aria-label={label}
                onChange={(changeEvent) => {
                  onMappingChange({
                    ...dataset.mapping,
                    [field]:
                      changeEvent.target.value === ""
                        ? null
                        : changeEvent.target.value,
                  });
                }}
                value={dataset.mapping[field] ?? ""}
              >
                <option value="">—</option>
                {dataset.columns.map((column) => (
                  <option key={column} value={column}>
                    {column}
                  </option>
                ))}
              </select>
            </dd>
          </div>
        ))}
      </dl>
      <AdvisoryList advisories={dataset.advisories} />
    </>
  );
};

const DroppedDataPanel = ({ dataDrop }: DroppedDataPanelProps) => {
  const { blocked, error, files } = dataDrop;
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isExpanded, setIsExpanded] = useState(startsExpanded);
  // A new drop may hold fewer files than the last one.
  const fileIndex = selectedIndex < files.length ? selectedIndex : 0;
  const file = files.at(fileIndex);

  const errorMessage =
    error === null ? null : (
      <p className="rehoboam-scene__data-error" role="alert">
        {error}
      </p>
    );

  if (file === undefined && blocked.length === 0) {
    return errorMessage;
  }

  return (
    <aside aria-label="Loaded data" className="rehoboam-scene__data-panel">
      <header className="rehoboam-scene__data-panel-header">
        {files.length > 1 ? (
          <select
            aria-label="File"
            className="rehoboam-scene__data-panel-title"
            onChange={(changeEvent) => {
              setSelectedIndex(Number(changeEvent.target.value));
            }}
            value={fileIndex}
          >
            {files.map(({ fileName }, index) => (
              // Two dropped files may share a name, so position is the key.
              <option key={index} value={index}>
                {fileName}
              </option>
            ))}
          </select>
        ) : (
          <span className="rehoboam-scene__data-panel-title">
            {file?.fileName ?? "Not loaded"}
          </span>
        )}
        <button
          aria-expanded={isExpanded}
          className="rehoboam-scene__data-panel-clear"
          onClick={() => {
            setIsExpanded(!isExpanded);
          }}
          type="button"
        >
          {isExpanded ? "hide" : "details"}
        </button>
        <button
          className="rehoboam-scene__data-panel-clear"
          onClick={dataDrop.clear}
          type="button"
        >
          clear
        </button>
      </header>
      {errorMessage}
      {file === undefined || !isExpanded ? null : (
        <FileDetails
          file={file}
          onMappingChange={(mapping) => {
            dataDrop.setMapping(fileIndex, mapping);
          }}
        />
      )}
      {isExpanded || blocked.length === 0 ? null : (
        <p className="rehoboam-scene__data-panel-notes">
          {blocked.length} not loaded
        </p>
      )}
      {(isExpanded ? blocked : []).map(({ fileName, advisories }, index) => (
        <section key={index}>
          <p className="rehoboam-scene__data-panel-notes">{fileName}</p>
          <AdvisoryList advisories={advisories} />
        </section>
      ))}
    </aside>
  );
};

export { DroppedDataPanel };
