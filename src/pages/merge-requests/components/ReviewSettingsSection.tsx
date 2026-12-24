import type { InboxProject } from "../types/merge-requests.types";
import type { RuleGroup } from "../types/review.types";
import { useReviewConfig } from "../hooks/use-review-config";
import { useSavedReviews } from "../hooks/use-review-run";
import { projectKey } from "../utils/review-settings";
import ReviewSettings from "./ReviewSettings";

export default function ReviewSettingsSection({
  groups,
  projects,
}: {
  groups: RuleGroup[];
  projects: InboxProject[] | null;
}) {
  const { sets, setSets, ai, setAi } = useReviewConfig();
  const saved = useSavedReviews();
  const known = (projects ?? []).map(({ target, project }) => ({ key: projectKey(target, project), name: project }));
  return (
    <ReviewSettings sets={sets} onSets={setSets} ai={ai} onAi={setAi} groups={groups} projects={known} saved={saved} />
  );
}
