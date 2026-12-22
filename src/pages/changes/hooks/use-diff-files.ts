import { type Dispatch, type SetStateAction, useEffect, useMemo, useState } from "react";
import changesApi from "../services/api";
import { parsePatch, type DiffMode, type FileDiff } from "@/core/diff/diff";
import type { FileSelection } from "@/core/git/worktree";
import type { FileContent } from "../types/changes.types";

export function useDiffFiles({
  selection,
  setSnapshot,
  commitId,
  repositoryPath,
  ignoreWhitespace,
  identity,
  refreshRevision,
  view,
  setFileSnapshot,
  fileIdentity,
  mode,
  diff,
}: {
  selection: FileSelection | null;
  setSnapshot: Dispatch<SetStateAction<{ identity: string; ignoreWhitespace: boolean; diff: FileDiff } | null>>;
  commitId: string | undefined;
  repositoryPath: string;
  ignoreWhitespace: boolean;
  identity: string;
  refreshRevision: number;
  view: "diff" | "code" | "preview" | "history" | "blame";
  setFileSnapshot: Dispatch<SetStateAction<{ identity: string; file: FileContent } | null>>;
  fileIdentity: string;
  mode: DiffMode;
  diff: FileDiff | null;
}) {
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setError("");
    if (!selection) {
      setSnapshot(null);
      setBusy(false);
      return;
    }
    setBusy(true);
    (commitId
      ? changesApi.commitDiff({ path: repositoryPath, filePath: selection.path, commitId, ignoreWhitespace })
      : changesApi.diff({ path: repositoryPath, filePath: selection.path, group: selection.group, ignoreWhitespace })
    )
      .then((result) => {
        if (active) setSnapshot({ identity, ignoreWhitespace, diff: result });
      })
      .catch((cause) => {
        if (active) setError(String(cause));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [repositoryPath, selection?.path, selection?.group, commitId, refreshRevision, ignoreWhitespace]);
  useEffect(() => {
    if (!selection || !["code", "preview"].includes(view)) {
      setFileSnapshot(null);
      return;
    }
    let active = true;
    setError("");
    setBusy(true);
    changesApi
      .fileContent({
        path: repositoryPath,
        filePath: selection.path,
        group: selection.group,
        commitId: commitId ?? null,
      })
      .then((file) => {
        if (active) setFileSnapshot({ identity: fileIdentity, file });
      })
      .catch((cause) => {
        if (active) setError(String(cause));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [repositoryPath, selection?.path, selection?.group, commitId, refreshRevision, view]);
  // The unified view reads the new side of the file to show the unchanged lines between hunks.
  const [unifiedSnapshot, setUnifiedSnapshot] = useState<{ identity: string; content: string | null } | null>(null);
  useEffect(() => {
    if (!selection || view !== "diff" || mode !== "inline") {
      setUnifiedSnapshot(null);
      return;
    }
    let active = true;
    changesApi
      .fileContent({
        path: repositoryPath,
        filePath: selection.path,
        group: selection.group,
        commitId: commitId ?? null,
      })
      .then((file) => {
        if (active) setUnifiedSnapshot({ identity, content: file.content });
      })
      .catch(() => {
        if (active) setUnifiedSnapshot({ identity, content: null });
      });
    return () => {
      active = false;
    };
  }, [repositoryPath, selection?.path, selection?.group, commitId, refreshRevision, view, mode]);
  const hunks = useMemo(() => parsePatch(diff?.patch ?? ""), [diff]);
  // A binary image has no text diff: the Diff tab shows the file's image instead (the new side; a deleted file has none).
  const imageDiff = view === "diff" && !!diff?.binary && diff.image && diff.status !== "deleted";
  const [imageSnapshot, setImageSnapshot] = useState<{ identity: string; dataUrl: string | null } | null>(null);
  useEffect(() => {
    if (!selection || !imageDiff) {
      setImageSnapshot(null);
      return;
    }
    let active = true;
    changesApi
      .fileContent({
        path: repositoryPath,
        filePath: selection.path,
        group: selection.group,
        commitId: commitId ?? null,
      })
      .then((file) => {
        if (active) setImageSnapshot({ identity: fileIdentity, dataUrl: file.image ? file.dataUrl : null });
      })
      .catch(() => {
        if (active) setImageSnapshot({ identity: fileIdentity, dataUrl: null });
      });
    return () => {
      active = false;
    };
  }, [repositoryPath, selection?.path, selection?.group, commitId, refreshRevision, imageDiff]);
  const diffImage = imageDiff && imageSnapshot?.identity === fileIdentity ? imageSnapshot.dataUrl : null;
  const unifiedContent = mode === "inline" && unifiedSnapshot?.identity === identity ? unifiedSnapshot.content : null;
  return { busy, error, hunks, diffImage, unifiedContent };
}
