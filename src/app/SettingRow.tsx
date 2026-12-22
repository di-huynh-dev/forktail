import type { ReactNode } from "react";
import { searchRanges } from "@/pages/settings/utils/settings-search";
import type { SettingsSection } from "./settings-sections";

// One row of the settings list. Every visible preference is declared here once, so the
// section pages and the search results always show the same rows in the same order.
export type SettingRow = {
  id: string;
  section: SettingsSection;
  title: string;
  description: string;
  keywords: string;
  control: ReactNode;
  modified?: boolean;
  onReset?: () => void;
  wide?: boolean;
};

export function Highlighted({ text, query }: { text: string; query: string }) {
  const ranges = searchRanges(text, query);
  if (!ranges.length) return <>{text}</>;
  const parts: ReactNode[] = [];
  let last = 0;
  for (const [start, end] of ranges) {
    parts.push(text.slice(last, start), <mark key={start}>{text.slice(start, end)}</mark>);
    last = end;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}
