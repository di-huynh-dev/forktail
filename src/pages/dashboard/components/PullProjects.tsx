import { usePullAll } from "../hooks/use-pull-all";
import type { PullCandidate, PullItem } from "../types/dashboard.types";
import PullDialog from "./PullDialog";

export default function PullProjects({
  count,
  check,
  pull,
  onOpen,
  onClose,
}: {
  count: number;
  check: (onProgress: (done: number, total: number) => void) => Promise<PullCandidate[]>;
  pull: (item: PullItem) => Promise<string | null>;
  onOpen: (path: string) => void;
  onClose: () => void;
}) {
  const { state, chosen, choose, confirm } = usePullAll({ count, check, pull });
  return (
    <PullDialog
      state={state}
      chosen={chosen}
      onChoose={choose}
      onConfirm={() => void confirm()}
      onOpen={onOpen}
      onClose={onClose}
    />
  );
}
