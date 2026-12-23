import * as m from "motion/react-m";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import recentReleases from "../generated/recent-releases.html?raw";
import { ButtonLink, Button } from "../components/button";
import { Icon } from "../components/icons";
import { assetSize, builtRelease, useRelease, useVisitor, type AssetKey, type Os } from "../lib/releases";
import { REPO_URL, useSite } from "../lib/site";
import { Section, SectionTitle } from "./section";

const COMMAND = "curl -fsSL https://raw.githubusercontent.com/di-huynh-dev/forktail/main/install.sh | sh";

type Installer = Exclude<AssetKey, "macosArm64" | "macosX64">;
type Panel = {
  os: Os;
  label: string;
  install?: "installMac" | "installLinux";
  assets: Installer[];
  note?: "noteWindows";
};

const PANELS: Panel[] = [
  {
    os: "macos",
    label: "macOS",
    install: "installMac",
    assets: [],
  },
  { os: "windows", label: "Windows", assets: ["windowsExe", "windowsMsi"], note: "noteWindows" },
  { os: "linux", label: "Linux", install: "installLinux", assets: ["linuxDeb", "linuxRpm", "linuxAppImage"] },
];

function InstallCommand({ note }: { note: ReactNode }) {
  const t = useSite().t.download;
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    clearTimeout(timer.current);
    setState(
      await navigator.clipboard.writeText(COMMAND).then(
        () => "copied" as const,
        () => "failed" as const,
      ),
    );
    timer.current = setTimeout(() => setState("idle"), 1800);
  }

  return (
    <div className="mb-7">
      <div className="mb-2 flex flex-wrap justify-between gap-x-4 gap-y-1">
        <strong>{t.terminal}</strong>
        <a className="prose-link" href={`${REPO_URL}/blob/main/install.sh`} rel="noopener">
          {t.script}
        </a>
      </div>
      <div className="flex gap-3 rounded-[10px] bg-raised p-1.5 pl-4 max-sm:flex-col max-sm:p-3 sm:items-center">
        <code tabIndex={0} className="min-w-0 flex-1 overflow-x-auto py-2 whitespace-nowrap">
          {COMMAND}
        </code>
        <Button size="sm" onClick={copy} className="needs-js min-w-30 bg-panel">
          {state === "copied" && <Icon name="check" className="text-link" />}
          <span aria-live="polite">{t.copy[state]}</span>
        </Button>
      </div>
      <p className="mt-2 text-base text-muted">{note}</p>
    </div>
  );
}

const fromHash = () => PANELS.find(({ os }) => location.hash === `#download-${os}`)?.os;

export function Download() {
  const t = useSite().t.download;
  const release = useRelease();
  const visitor = useVisitor();
  const [picked, setPicked] = useState<Os | null>(null);
  const detected = visitor && visitor.os !== "unknown" ? visitor.os : null;
  const active = picked ?? detected ?? "macos";
  const tabs = useRef<Partial<Record<Os, HTMLButtonElement | null>>>({});

  useEffect(() => {
    const check = () => {
      const os = fromHash();
      if (os) setPicked(os);
    };
    const press = (event: MouseEvent) => {
      const link = event.target instanceof Element && event.target.closest('a[href^="#download-"]');
      if (link && link.getAttribute("href") === location.hash) check();
    };
    check();
    window.addEventListener("hashchange", check);
    document.addEventListener("click", press);
    return () => {
      window.removeEventListener("hashchange", check);
      document.removeEventListener("click", press);
    };
  }, []);

  function move(event: KeyboardEvent) {
    const index = PANELS.findIndex(({ os }) => os === active);
    const target = {
      ArrowRight: (index + 1) % PANELS.length,
      ArrowLeft: (index + PANELS.length - 1) % PANELS.length,
      Home: 0,
      End: PANELS.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const { os } = PANELS[target];
    setPicked(os);
    tabs.current[os]?.focus();
  }

  return (
    <Section id="download" tint>
      <SectionTitle>{t.title}</SectionTitle>
      <p className="mt-3 text-lg text-muted">{t.text}</p>

      <div className="mt-8 rounded-[14px] border border-line bg-panel">
        {PANELS.map(({ os }) => (
          <span key={os} id={`download-${os}`} className="block scroll-mt-60" />
        ))}
        <div className="flex flex-wrap items-center justify-between gap-x-6 border-b border-line px-4 pt-3 sm:px-6">
          <div role="tablist" aria-label={t.system} className="needs-js flex gap-1">
            {PANELS.map(({ os, label }) => {
              const selected = os === active;
              return (
                <button
                  key={os}
                  ref={(element) => {
                    tabs.current[os] = element;
                  }}
                  id={`os-tab-${os}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`os-panel-${os}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setPicked(os)}
                  onKeyDown={move}
                  className={`relative min-h-12 px-3 sm:px-4 ${selected ? "font-semibold" : "text-muted hover:text-text"}`}
                >
                  {label}
                  {selected && (
                    <m.span
                      layoutId="active-os"
                      transition={{ type: "spring", stiffness: 420, damping: 36 }}
                      className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-action"
                    />
                  )}
                </button>
              );
            })}
          </div>
          <p className="flex gap-4 py-2.5 text-muted">
            {t.version} {release.tag}
            <a className="prose-link" href={release.releaseUrl} rel="noopener">
              {t.notes}
            </a>
          </p>
        </div>

        {PANELS.map(({ os, label, install, assets, note }) => (
          <m.div
            key={os}
            id={`os-panel-${os}`}
            role="tabpanel"
            aria-labelledby={`os-tab-${os}`}
            data-os-panel=""
            hidden={os !== active}
            initial={false}
            animate={{ opacity: os === active ? 1 : 0, y: os === active ? 0 : 10 }}
            transition={{ duration: 0.25 }}
            className="p-4 pt-6 sm:p-6"
          >
            <h3 className="sr-only">{label}</h3>
            {install && <InstallCommand note={t[install]} />}
            {assets.length > 0 && (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-x-14 gap-y-7">
                {assets.map((key, index) => {
                  const { title, text } = t.assets[key];
                  const asset = release.assets[key];
                  return (
                    <div key={key} className="grid grid-rows-[auto_1fr_auto] justify-items-start gap-2">
                      <div>
                        <p className="flex flex-wrap items-baseline gap-x-3 text-lg">
                          <strong>{title}</strong>
                          <span className="text-base text-muted tabular-nums">{assetSize(asset)}</span>
                        </p>
                        <p className="font-mono text-sm wrap-anywhere text-muted">{asset.name}</p>
                      </div>
                      <p className="text-base text-muted">{text}</p>
                      <ButtonLink
                        look={index ? "quiet" : "primary"}
                        size="sm"
                        href={asset.url}
                        aria-label={`${asset.available ? t.get : t.view}: ${title}`}
                        className="mt-2"
                      >
                        {asset.available ? t.get : t.view}
                      </ButtonLink>
                    </div>
                  );
                })}
              </div>
            )}
            {note && (
              <div className="mt-7 border-t border-line pt-5">
                <strong>{t[note].title}</strong>
                <p className="max-w-[74ch] text-base text-muted">{t[note].text}</p>
              </div>
            )}
          </m.div>
        ))}
      </div>

      <p className="mt-5 flex flex-wrap gap-x-6 gap-y-1">
        <a className="prose-link py-1" href={`${REPO_URL}/releases`} rel="noopener">
          {t.all}
        </a>
        <a className="prose-link py-1" href={`${REPO_URL}#build-from-source`} rel="noopener">
          {t.source}
        </a>
      </p>

      <Expand id="changelog" title={t.whatsNew(builtRelease.tag)} className="mt-7 border-t border-line-strong/60">
        {t.notesLanguage && <p className="mb-6 text-muted">{t.notesLanguage}</p>}
        <div lang="en" className="release-notes" dangerouslySetInnerHTML={{ __html: recentReleases }} />
        <a className="prose-link mt-5 inline-block py-2" href={`${REPO_URL}/blob/main/CHANGELOG.md`} rel="noopener">
          {t.changelog}
        </a>
      </Expand>
    </Section>
  );
}

type ExpandProps = { id?: string; title: string; className?: string; children: ReactNode };

export function Expand({ id, title, className = "", children }: ExpandProps) {
  return (
    <details id={id} className={`faq-item group ${className}`}>
      <summary className="flex items-start justify-between gap-6 py-4.5 font-display text-(length:--h4) leading-snug font-semibold hover:text-link">
        {title}
        <Icon name="plus" className="mt-0.5 text-link transition-transform duration-300 group-open:rotate-45" />
      </summary>
      <div className="pb-6">{children}</div>
    </details>
  );
}
