import { useState } from "react";
import sizes from "../generated/shots.json";
import { useSite } from "../lib/site";
import { useTheme } from "../lib/theme";
import { Dialog } from "./dialog";

export type ShotName = "pull" | "graph" | "staging" | "review" | "ai-review" | "gitlab" | "conflict";
type File = keyof typeof sizes;

export function Shot({ name, alt }: { name: ShotName; alt: string }) {
  const { base, language, t } = useSite();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const mark = language === "vi" ? "-vi" : "";
  const file = `${name}${mark}` as File;
  const phone = name === "pull" ? (`pull-phone${mark}` as File) : null;
  const source = (of: File, mode: string) => `${base}assets/screenshots/${of}-${mode}.webp`;
  const fit = phone ? "h-auto w-full" : "h-auto w-[680px] max-w-none sm:w-full";
  return (
    <figure className="arrive group relative max-h-[440px] overflow-hidden rounded-xl border border-line bg-panel shadow-float sm:max-h-none">
      {(["light", "dark"] as const).map((mode) => (
        <picture key={mode} className={mode === "light" ? "dark:hidden" : "hidden dark:block"}>
          {phone && <source media="(max-width: 639px)" srcSet={source(phone, mode)} {...sizes[phone]} />}
          <img {...sizes[file]} alt={alt} loading="lazy" decoding="async" src={source(file, mode)} className={fit} />
        </picture>
      ))}
      <button
        type="button"
        aria-label={t.enlarge(alt)}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="needs-js absolute inset-0 w-full cursor-zoom-in rounded-xl focus-visible:-outline-offset-4"
      />
      <Dialog label={alt} open={open} onClose={() => setOpen(false)} className="w-[96vw]">
        <div className="max-h-[calc(96dvh-100px)] overflow-auto">
          <img
            {...sizes[file]}
            src={source(file, theme)}
            alt={alt}
            className="mx-auto h-auto w-auto max-w-none min-w-[max(100%,1500px)]"
          />
        </div>
      </Dialog>
    </figure>
  );
}
