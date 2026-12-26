import { Channel, invoke } from "@/libs/tauri/tauri-core";
import type { ScanEvent, ScanPreview, SecurityReport, Verdict } from "../types/security.types";

const securityApi = {
  report: (args: { path: string }): Promise<SecurityReport | null> => invoke("security_report", args),
  preview: (args: { path: string }): Promise<ScanPreview> => invoke("security_preview", args),
  scan: (args: { path: string; online: boolean }, onMessage: (event: ScanEvent) => void): Promise<SecurityReport> => {
    const onEvent = new Channel<ScanEvent>();
    onEvent.onmessage = onMessage;
    return invoke("security_scan", { ...args, onEvent });
  },
  cancel: (args: { path: string }): Promise<void> => invoke("security_cancel", args),
  decide: (args: { path: string; verdict: Verdict }): Promise<SecurityReport> => invoke("security_decide", args),
};

export default securityApi;
