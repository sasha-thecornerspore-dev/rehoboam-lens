import type {
  AdaptedDataset,
  FieldMapping,
} from "~/features/rehoboam/data/adapt/adapt-dropped-data";
import type { Advisory } from "~/features/rehoboam/data/adapt/inspect-dropped";

import type { DataDrop } from "./use-data-drop";

type DroppedDataPanelProps = Readonly<{
  dataDrop: DataDrop;
}>;

const FIELD_LABELS: readonly (readonly [keyof FieldMapping, string])[] = [
  ["timeField", "Time"],
  ["titleField", "Title"],
  ["severityField", "Severity"],
  ["categoryField", "Category"],
  ["locationField", "Location"],
  ["summaryField", "Summary"],
];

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

const DroppedDataPanel = ({ dataDrop }: DroppedDataPanelProps) => {
  const { blocked, dropped } = dataDrop;

  if (dropped === null && blocked === null) {
    return null;
  }

  const fileName = dropped?.fileName ?? blocked?.fileName ?? "";
  const dataset: AdaptedDataset | null = dropped?.dataset ?? null;
  const advisories: readonly Advisory[] =
    dropped?.dataset.advisories ?? blocked?.advisories ?? [];

  return (
    <aside className="rehoboam-scene__data-panel">
      <header className="rehoboam-scene__data-panel-header">
        <span className="rehoboam-scene__data-panel-title">{fileName}</span>
        <button
          className="rehoboam-scene__data-panel-clear"
          onClick={dataDrop.clear}
          type="button"
        >
          clear
        </button>
      </header>
      {dataset === null ? null : (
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
                    onChange={(changeEvent) => {
                      dataDrop.setMapping({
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
        </>
      )}
      <AdvisoryList advisories={advisories} />
    </aside>
  );
};

export { DroppedDataPanel };
