import { useEffect, useState } from "react";
import fallback from "../../release-fallback.json";
import { detectVisitorPlatform, formatBytes, resolveLatestRelease } from "../../releases.js";

export type AssetKey =
  "macosArm64" | "macosX64" | "windowsExe" | "windowsMsi" | "linuxDeb" | "linuxRpm" | "linuxAppImage";

export type Asset = { name: string; url: string; size: number | null; available: boolean };
export type Release = { tag: string; releaseUrl: string; assets: Record<AssetKey, Asset> };
export type Os = "macos" | "windows" | "linux";
export type Visitor = { os: Os | "unknown"; arch: string; archCertain: boolean; isMobile: boolean };

export const builtRelease = fallback as Release;

let latestRelease: ReturnType<typeof resolveLatestRelease> | undefined;

export function useRelease() {
  const [release, setRelease] = useState(builtRelease);
  useEffect(() => {
    let active = true;
    latestRelease ??= resolveLatestRelease();
    void latestRelease.then((latest) => {
      if (active && latest) setRelease(latest as Release);
    });
    return () => {
      active = false;
    };
  }, []);
  return release;
}

export function useVisitor() {
  const [visitor, setVisitor] = useState<Visitor | null>(null);
  useEffect(() => {
    let active = true;
    void detectVisitorPlatform().then((found) => {
      if (active) setVisitor(found as Visitor);
    });
    return () => {
      active = false;
    };
  }, []);
  return visitor;
}

export const assetSize = (asset: Asset) => (asset.size ? formatBytes(asset.size) : "");
