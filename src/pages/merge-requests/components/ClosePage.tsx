import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";

export default function ClosePage({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={t("mergeRequests.closePage")}
      title={t("mergeRequests.closePage")}
      onClick={onClose}
    >
      <Icon name="x" size={14} />
    </button>
  );
}
