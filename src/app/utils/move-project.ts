import { loadProjectProfiles, projectProfilesKey, writeProjectProfiles } from "@/core/environments/project-profiles";
import { updateGitLabPreferences } from "@/core/gitlab/gitlab-preferences";
import { updateGitHubPreferences } from "@/pages/pipelines/utils/github-preferences";
import { readSavedSelection, saveSelection } from "@/pages/pipelines/utils/pipeline-selection";
import { moveEntry } from "./saved-projects";

export function moveSavedProject(from: string, to: string) {
  localStorage.setItem(projectProfilesKey, writeProjectProfiles(moveEntry(loadProjectProfiles(), from, to)));
  updateGitLabPreferences((value) => ({ ...value, repositories: moveEntry(value.repositories, from, to) }));
  updateGitHubPreferences((value) => ({ ...value, repositories: moveEntry(value.repositories, from, to) }));
  const selection = readSavedSelection(from);
  if (selection && !readSavedSelection(to)) saveSelection(to, selection.provider, selection.remote);
}
