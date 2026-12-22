import pipelinesApi from "./api";
import { isTauri } from "@/libs/tauri/tauri-core";
import { formatPipelineDuration, gitlabNotificationPreferences } from "@/core/gitlab/gitlab";
import { getGitLabPreferences } from "@/core/gitlab/gitlab-preferences";
import { showToast } from "@/core/components/feedback/Toasts";
import type { PipelineAlert, Translator, Navigator } from "../types/pipeline-watch.types";

let translator: Translator = (key) => key;
let navigatorHandler: Navigator | null = null;

export function configurePipelineNotifier(options: { translate?: Translator; navigate?: Navigator | null }) {
  if (options.translate) translator = options.translate;
  if ("navigate" in options) navigatorHandler = options.navigate ?? null;
}

function reportNotificationError(error: unknown) {
  const key = error === "notification_denied" ? "pipelines.notify.denied" : "pipelines.notify.deliveryFailed";
  showToast({ error: true, text: translator(key) });
}

export function requestNotificationPermission() {
  if (typeof window === "undefined") return;
  if (isTauri()) {
    void pipelinesApi.requestNotificationPermission().catch(reportNotificationError);
    return;
  }
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    void Notification.requestPermission().catch(() => undefined);
  }
}

function sendOsNotification(title: string, body: string, critical: boolean) {
  if (typeof window === "undefined") return;
  if (isTauri()) {
    void pipelinesApi
      .sendDesktopNotification({
        title,
        body,
        urgency: critical ? "critical" : "normal",
      })
      .catch(reportNotificationError);
    return;
  }
  if (typeof Notification !== "undefined" && Notification.permission === "granted") {
    try {
      new Notification(title, { body });
    } catch {
      /* Ignore browser notification restrictions. */
    }
  }
}

export function deliverNotification(alert: PipelineAlert) {
  const id = alert.iid ?? alert.pipelineId;
  const isFailed = alert.outcome === "failed";
  const toastTitle = translator(isFailed ? "pipelines.notify.failedTitle" : "pipelines.notify.passedTitle", { id });
  const parts: string[] = [];
  if (alert.projectLabel) parts.push(alert.projectLabel);
  if (alert.ref) parts.push(alert.ref);
  if (isFailed && alert.failedJob) {
    parts.push(translator("pipelines.notify.failedJob", { name: alert.failedJob.name }));
  } else if (alert.totalJobs > 0) {
    parts.push(translator("pipelines.progressCompleted", { done: alert.passedJobs, total: alert.totalJobs }));
  }
  if (alert.duration != null) {
    parts.push(formatPipelineDuration(alert.duration));
  }
  const toastBody = parts.join(" · ");

  showToast({
    error: isFailed,
    title: toastTitle,
    text: toastBody,
    action: navigatorHandler
      ? {
          label: isFailed && alert.failedJob ? "pipelines.notify.openLog" : "pipelines.notify.openPipeline",
          run: () => {
            navigatorHandler?.({
              repositoryPath: alert.repositoryPath,
              pipelineId: alert.pipelineId,
              job: isFailed ? alert.failedJob : null,
            });
          },
        }
      : undefined,
  });

  const prefs = gitlabNotificationPreferences(getGitLabPreferences());
  if (prefs.os) {
    const osTitle = alert.projectLabel ? `${toastTitle} · ${alert.projectLabel}` : toastTitle;
    const osParts: string[] = [];
    if (alert.ref) osParts.push(alert.ref);
    if (isFailed && alert.failedJob) {
      osParts.push(translator("pipelines.notify.failedJob", { name: alert.failedJob.name }));
    } else if (alert.title) {
      osParts.push(alert.title);
    }
    if (!isFailed && alert.totalJobs > 0) {
      osParts.push(translator("pipelines.progressCompleted", { done: alert.passedJobs, total: alert.totalJobs }));
    }
    if (alert.duration != null) osParts.push(formatPipelineDuration(alert.duration));
    sendOsNotification(osTitle, osParts.join(" · "), isFailed);
  }
}
