import { shortenHomePath } from "../utils/clone-helpers";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { CloneDraft, DestinationCheck } from "../types/repositories.types";

export function CloneDestinationPreview({ destClass, normalizedParent, draft, mode, destCheck }: {
  destClass: " is-error" | " is-warning" | "";
  normalizedParent: string;
  draft: CloneDraft;
  mode: "clone" | "init";
  destCheck: DestinationCheck | null;
}) {
  const { t } = useI18n();
  return (
    <div className={`clone-dest-preview${destClass}`}>
      <span className="clone-dest-path">
        {normalizedParent && draft.name.trim() ? (
          <>
            {shortenHomePath(normalizedParent)}/<strong>{draft.name.trim()}</strong>
          </>
        ) : (
          t(mode === "init" ? "init.chooseLocation" : "clone.willOpenAutomatically")
        )}
      </span>
      {destCheck && (
        <span className={`clone-dest-status ${destCheck.status}`}>
          <Icon
            name={destCheck.status === "available" ? "check" : "triangle-alert"}
            size={12}
          />
          {t(
            destCheck.status === "available"
              ? "clone.destinationAvailable"
              : destCheck.status === "exists"
                ? "clone.destinationExists"
                : destCheck.status === "parentMissing"
                  ? "clone.destinationParentMissing"
                  : "clone.destinationInvalidName",
          )}
        </span>
      )}
    </div>
  );
}
