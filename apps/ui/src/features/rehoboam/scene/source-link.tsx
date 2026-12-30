import type { WorldEvent } from "~/features/rehoboam/engine/types";

type SourceLinkProps = Readonly<{
  event: WorldEvent | undefined;
  isPinned: boolean;
}>;

// Shown for a pinned event only: the idle cycle would swap the target out from
// under a click.
const SourceLink = ({ event, isPinned }: SourceLinkProps) =>
  !isPinned || event?.url === undefined ? null : (
    <a
      className="rehoboam-scene__source-link"
      href={event.url}
      rel="noopener noreferrer"
      target="_blank"
    >
      Open source: {new URL(event.url).hostname}
    </a>
  );

export { SourceLink };
