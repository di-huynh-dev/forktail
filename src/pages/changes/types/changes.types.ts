export type ComposeFile = {
  path: string;
  originalPath: string | null;
  status: string;
  additions: number | null;
  deletions: number | null;
};
export type ComposedCommit = { summary: string; description: string; files: string[] };
export type ComposePlan = {
  head: string | null;
  files: ComposeFile[];
  commits: ComposedCommit[];
  unassigned: string[];
};
export type ComposeResult = { commits: { id: string; summary: string }[]; error: string | null };
export type FileContent = {
  content: string | null;
  dataUrl: string | null;
  binary: boolean;
  tooLarge: boolean;
  image: boolean;
};
export type FileRevision = {
  id: string;
  author: string;
  authorEmail: string;
  timestamp: number;
  subject: string;
  path: string;
  originalPath: string | null;
  deleted: boolean;
};
export type FileHistory = { anchor: string | null; revisions: FileRevision[]; hasMore: boolean };
export type BlameLine = {
  commitId: string;
  author: string;
  timestamp: number;
  subject: string;
  line: number;
  content: string;
};
export type FileBlame = { lines: BlameLine[]; message: string | null };
export type HunkAction = "stage" | "unstage" | "discard";

export type CheckedFile = {
  path: string;
  originalPath: string | null;
  status: "added" | "modified" | "deleted" | "renamed";
  size: number | null;
  privateKey: boolean;
};
export type CommitCheck = { snapshot: string; complete: boolean; files: CheckedFile[] };
export type CheckedCommit = { snapshot: string; confirmed: string[] };
