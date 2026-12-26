import { useI18n } from "@/core/i18n/i18n";
import { splitDetail } from "../utils/report";

export function CheckDetail({ detail }: { detail: string }) {
  const { message } = useI18n();
  return <>{splitDetail(detail).map(message).join(". ")}</>;
}
