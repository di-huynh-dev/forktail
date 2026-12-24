export type SettingsSection =
  "general" | "about" | "layout" | "graph" | "editor" | "git" | "accounts" | "credentials" | "gitlab" | "review";

// Sections go from the whole app, to the repository window from top to bottom, to Git.
export const settingsSections: {
  id: SettingsSection;
  group: string;
  label: string;
  description: string;
  icon: string;
}[] = [
  {
    id: "general",
    group: "settings.group.wholeApp",
    label: "settings.general.label",
    description: "settings.general.description",
    icon: "palette",
  },
  {
    id: "about",
    group: "settings.group.wholeApp",
    label: "settings.about.label",
    description: "settings.about.description",
    icon: "info",
  },
  {
    id: "layout",
    group: "common.repository",
    label: "settings.layout.label",
    description: "settings.layout.description",
    icon: "panels-top-left",
  },
  {
    id: "graph",
    group: "common.repository",
    label: "common.graph",
    description: "settings.graph.description",
    icon: "git-fork",
  },
  {
    id: "editor",
    group: "common.repository",
    label: "settings.editor.label",
    description: "settings.editor.description",
    icon: "square-pen",
  },
  {
    id: "git",
    group: "settings.group.git",
    label: "settings.git.label",
    description: "settings.git.description",
    icon: "git-commit-horizontal",
  },
  {
    id: "gitlab",
    group: "settings.group.git",
    label: "settings.pipelines.label",
    description: "settings.pipelines.description",
    icon: "workflow",
  },
  {
    id: "review",
    group: "settings.group.git",
    label: "settings.review.label",
    description: "settings.review.description",
    icon: "sparkles",
  },
  {
    id: "accounts",
    group: "settings.group.git",
    label: "accounts.title",
    description: "settings.accounts.description",
    icon: "user-round",
  },
  {
    id: "credentials",
    group: "settings.group.git",
    label: "settings.credentials.label",
    description: "settings.credentials.description",
    icon: "lock",
  },
];
