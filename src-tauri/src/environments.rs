pub mod hints;
use crate::repository::{git, inspect_repository};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, path::Path};

const DEVELOPMENT: [&str; 2] = ["dev", "develop"];
const STAGING: [&str; 1] = ["staging"];
const PRODUCTION: [&str; 2] = ["main", "master"];
const MAX_COMMITS: &str = "500";

#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvironmentStatus {
    pub remote: String,
    pub shallow: bool,
    pub development: Option<String>,
    pub staging: Option<String>,
    pub production: Option<String>,
    pub production_choices: Vec<String>,
    pub pending_staging: Option<u32>,
    pub pending_production: Option<u32>,
    pub missing_in_development: Option<u32>,
    pub last_fetch: Option<crate::pull::LastFetch>,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Comparison {
    PendingStaging,
    PendingProduction,
    MissingInDevelopment,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvironmentCommit {
    pub id: String,
    pub subject: String,
    pub author: String,
    pub timestamp: i64,
}

#[derive(Debug, Default, Deserialize)]
pub struct ProjectProfile {
    pub remote: Option<String>,
    pub development: Option<String>,
    pub staging: Option<String>,
    pub production: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct RemoteBranches {
    name: String,
    branches: Vec<String>,
}

struct Tip {
    id: String,
    tree: String,
}

type Catalog = BTreeMap<String, BTreeMap<String, Tip>>;

fn catalog(root: &Path) -> Result<Catalog, String> {
    let mut remotes = output(root, &["remote"])?
        .lines()
        .map(|name| (name.to_owned(), BTreeMap::new()))
        .collect::<Catalog>();
    if remotes.is_empty() {
        return Err(app_error!("environments.error.noRemote"));
    }
    let refs = output(
        root,
        &[
            "for-each-ref",
            "--format=%(refname:strip=2)%09%(objectname)%09%(tree)%09%(symref)",
            "refs/remotes/",
        ],
    )?;
    for line in refs.lines() {
        let mut parts = line.split('\t');
        let (Some(path), Some(id), Some(tree), Some("")) =
            (parts.next(), parts.next(), parts.next(), parts.next())
        else {
            continue;
        };
        if tree.is_empty() {
            continue;
        }
        // A remote's name can itself contain a slash.
        if let Some((name, branch)) = path
            .rmatch_indices('/')
            .map(|(i, _)| (&path[..i], &path[i + 1..]))
            .find(|(name, _)| remotes.contains_key(*name))
        {
            remotes.get_mut(name).unwrap().insert(
                branch.to_owned(),
                Tip {
                    id: id.to_owned(),
                    tree: tree.to_owned(),
                },
            );
        }
    }
    Ok(remotes)
}

pub fn profile_options(path: &Path) -> Result<Vec<RemoteBranches>, String> {
    let repo = inspect_repository(path)?;
    Ok(catalog(Path::new(&repo.path))?
        .into_iter()
        .map(|(name, refs)| RemoteBranches {
            name,
            branches: refs.into_keys().collect(),
        })
        .collect())
}

struct Environments {
    remote: String,
    development: Option<String>,
    staging: Option<String>,
    production: Option<String>,
    production_choices: Vec<String>,
    tips: BTreeMap<String, Tip>,
    shallow: bool,
}

impl Environments {
    fn read(root: &Path, profile: Option<&ProjectProfile>) -> Result<Self, String> {
        let mut remotes = catalog(root)?;
        let default = ProjectProfile::default();
        let profile = profile.unwrap_or(&default);
        let remote = profile.remote.clone().unwrap_or_else(|| {
            if remotes.contains_key("origin") {
                "origin".into()
            } else {
                remotes.keys().next().unwrap().clone()
            }
        });
        let tips = remotes
            .remove(&remote)
            .ok_or_else(|| app_error!("environments.error.remoteMissing"))?;
        let existing = |names: &[&str]| {
            names
                .iter()
                .filter(|n| tips.contains_key(**n))
                .map(|n| n.to_string())
                .collect::<Vec<_>>()
        };
        let select = |saved: &Option<String>, fallback: Option<String>| match saved {
            Some(name) if tips.contains_key(name) => Ok(name.clone().into()),
            Some(_) => Err(app_error!("environments.error.branchMissing")),
            None => Ok(fallback),
        };
        let development = select(
            &profile.development,
            existing(&DEVELOPMENT).into_iter().next(),
        )?;
        let staging = select(&profile.staging, existing(&STAGING).into_iter().next())?;
        let mut production_choices = existing(&PRODUCTION);
        let production = select(
            &profile.production,
            match production_choices.as_slice() {
                [one] => Some(one.clone()),
                _ => None,
            },
        )?;
        if production
            .as_ref()
            .is_some_and(|n| !production_choices.contains(n))
        {
            production_choices.clear();
        }
        let mut used = std::collections::HashSet::new();
        if [&development, &staging, &production]
            .into_iter()
            .flatten()
            .any(|n| !used.insert(n))
        {
            return Err(app_error!("environments.error.duplicateBranch"));
        }
        let shallow = output(root, &["rev-parse", "--is-shallow-repository"])?.trim() == "true";
        Ok(Self {
            remote,
            development,
            staging,
            production,
            production_choices,
            tips,
            shallow,
        })
    }

    // Compare immutable object IDs, even if a fetch moves the refs during this read.
    fn range(&self, root: &Path, comparison: Comparison) -> Result<Option<Vec<String>>, String> {
        if self.shallow {
            return Ok(None);
        }
        let (target, source) = match comparison {
            Comparison::PendingStaging => (&self.staging, &self.development),
            Comparison::PendingProduction => (&self.production, &self.staging),
            Comparison::MissingInDevelopment => (&self.development, &self.production),
        };
        let (Some(target), Some(source)) = (target, source) else {
            return Ok(None);
        };
        let (target, source) = (&self.tips[target], &self.tips[source]);
        if target.tree == source.tree {
            return Ok(Some(vec![]));
        }
        let mut range = vec![format!("{}...{}", target.id, source.id)];
        // Patch IDs cannot match a many-to-one squash. Look for a shared content
        // snapshot on divergent first-parent histories, bounding the extra output.
        let history = output(
            root,
            &[
                "log",
                "--no-show-signature",
                "--left-right",
                "--first-parent",
                "-n",
                "256",
                "--format=%m%H %T",
                &range[0],
                "--",
            ],
        )?;
        let mut seen = std::collections::HashMap::new();
        for line in history.lines() {
            let Some((marked, tree)) = line.split_once(' ') else {
                continue;
            };
            let Some(id) = marked.strip_prefix(['<', '>']) else {
                continue;
            };
            let side = marked.as_bytes()[0];
            let (other, prior) = *seen.entry(tree).or_insert((side, id));
            if other != side {
                range.extend([format!("^{id}"), format!("^{prior}")]);
                break;
            }
        }
        Ok(Some(range))
    }

    fn count(&self, root: &Path, comparison: Comparison) -> Result<Option<u32>, String> {
        let Some(range) = self.range(root, comparison)? else {
            return Ok(None);
        };
        if range.is_empty() {
            return Ok(Some(0));
        }
        let mut args = vec![
            "rev-list",
            "--count",
            "--no-merges",
            "--cherry-pick",
            "--right-only",
        ];
        args.extend(range.iter().map(String::as_str));
        args.push("--");
        let text = output(root, &args)?;
        text.trim()
            .parse()
            .map(Some)
            .map_err(|error: std::num::ParseIntError| {
                app_error!("environments.error.readFailed", error = error)
            })
    }
}

fn output(root: &Path, args: &[&str]) -> Result<String, String> {
    let result = git(root, args)?;
    if !result.status.success() {
        return Err(app_error!(
            "environments.error.readFailed",
            error = String::from_utf8_lossy(&result.stderr).trim()
        ));
    }
    Ok(String::from_utf8_lossy(&result.stdout).into_owned())
}

pub fn read_status(
    path: &Path,
    profile: Option<&ProjectProfile>,
) -> Result<EnvironmentStatus, String> {
    let repository = inspect_repository(path)?;
    let root = Path::new(&repository.path);
    let environments = Environments::read(root, profile)?;
    Ok(EnvironmentStatus {
        pending_staging: environments.count(root, Comparison::PendingStaging)?,
        pending_production: environments.count(root, Comparison::PendingProduction)?,
        missing_in_development: environments.count(root, Comparison::MissingInDevelopment)?,
        remote: environments.remote.clone(),
        shallow: environments.shallow,
        last_fetch: crate::pull::last_fetch(root)?,
        development: environments.development,
        staging: environments.staging,
        production: environments.production,
        production_choices: environments.production_choices,
    })
}

pub fn read_commits(
    path: &Path,
    profile: Option<&ProjectProfile>,
    comparison: Comparison,
) -> Result<Vec<EnvironmentCommit>, String> {
    let repository = inspect_repository(path)?;
    let root = Path::new(&repository.path);
    let range = Environments::read(root, profile)?
        .range(root, comparison)?
        .ok_or_else(|| app_error!("environments.error.branchMissing"))?;
    if range.is_empty() {
        return Ok(vec![]);
    }
    let mut args = vec![
        "log",
        "-z",
        "--no-show-signature",
        "--no-merges",
        "--cherry-pick",
        "--right-only",
        "--format=%H%x00%s%x00%an%x00%at",
        "-n",
        MAX_COMMITS,
    ];
    args.extend(range.iter().map(String::as_str));
    args.push("--");
    let text = output(root, &args)?;
    let fields: Vec<_> = text.split('\0').collect();
    Ok(fields
        .chunks_exact(4)
        .map(|commit| EnvironmentCommit {
            id: commit[0].to_owned(),
            subject: commit[1].to_owned(),
            author: commit[2].to_owned(),
            timestamp: commit[3].parse().unwrap_or(0),
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::Fixture;

    fn publish(fixture: &Fixture, branch: &str) {
        publish_to(fixture, "origin", branch);
    }

    fn publish_to(fixture: &Fixture, remote: &str, branch: &str) {
        fixture.run(&[
            "update-ref",
            &format!("refs/remotes/{remote}/{branch}"),
            "HEAD",
        ]);
    }

    fn with_origin(label: &str) -> Fixture {
        let fixture = Fixture::new(label);
        fixture.run(&[
            "remote",
            "add",
            "origin",
            "https://example.invalid/shop.git",
        ]);
        fixture.write("shop.txt", "one\n");
        fixture.commit("chore: start the shop");
        fixture
    }

    fn production(name: &str) -> ProjectProfile {
        ProjectProfile {
            production: Some(name.to_owned()),
            ..Default::default()
        }
    }

    fn subjects(
        fixture: &Fixture,
        production: Option<&ProjectProfile>,
        comparison: Comparison,
    ) -> Vec<String> {
        read_commits(&fixture.0, production, comparison)
            .unwrap()
            .into_iter()
            .map(|commit| commit.subject)
            .collect()
    }

    #[test]
    fn counts_only_changes_the_next_environment_lacks() {
        let fixture = with_origin("environments-counts");
        publish(&fixture, "main");
        publish(&fixture, "staging");

        fixture.run(&["switch", "-c", "dev"]);
        fixture.write("cart.txt", "cart\n");
        let picked = fixture.commit("feat(cart): add the cart");
        fixture.write("search.txt", "search\n");
        fixture.commit("feat(search): add the search");
        fixture.run(&["switch", "-c", "feature/menu"]);
        fixture.write("menu.txt", "menu\n");
        fixture.commit("feat(menu): add the menu");
        fixture.run(&["switch", "dev"]);
        fixture.run(&[
            "merge",
            "--no-ff",
            "-m",
            "Merge branch 'feature/menu'",
            "feature/menu",
        ]);
        publish(&fixture, "dev");

        fixture.run(&["switch", "-c", "staging", "main"]);
        fixture.write("note.txt", "note\n");
        fixture.commit("chore: prepare staging");
        fixture.run(&["cherry-pick", &picked]);
        publish(&fixture, "staging");

        fixture.run(&["switch", "main"]);
        fixture.write("hotfix.txt", "hotfix\n");
        fixture.commit("fix(checkout): correct the total");
        publish(&fixture, "main");

        let status = read_status(&fixture.0, None).unwrap();
        assert_eq!(status.development.as_deref(), Some("dev"));
        assert_eq!(status.staging.as_deref(), Some("staging"));
        assert_eq!(status.production.as_deref(), Some("main"));
        assert_eq!(status.pending_staging, Some(2));
        assert_eq!(status.pending_production, Some(2));
        assert_eq!(status.missing_in_development, Some(1));

        let mut pending = subjects(&fixture, None, Comparison::PendingStaging);
        pending.sort();
        assert_eq!(
            pending,
            ["feat(menu): add the menu", "feat(search): add the search"]
        );
        let commits = read_commits(&fixture.0, None, Comparison::MissingInDevelopment).unwrap();
        assert_eq!(commits.len(), 1);
        assert_eq!(commits[0].id, fixture.run(&["rev-parse", "main"]));
        assert_eq!(commits[0].subject, "fix(checkout): correct the total");
        assert_eq!(commits[0].author, "Forktail Test");
        assert_eq!(
            commits[0].timestamp.to_string(),
            fixture.run(&["log", "-1", "--format=%at", "main"])
        );
    }

    #[test]
    fn asks_for_the_production_branch_when_main_and_master_both_exist() {
        let fixture = with_origin("environments-choice");
        publish(&fixture, "main");
        fixture.write("shop.txt", "two\n");
        fixture.commit("feat(shop): change the shop");
        publish(&fixture, "master");
        fixture.write("shop.txt", "three\n");
        fixture.commit("feat(shop): change it again");
        publish(&fixture, "staging");
        publish(&fixture, "dev");

        let open = read_status(&fixture.0, None).unwrap();
        assert_eq!(open.production, None);
        assert_eq!(open.production_choices, ["main", "master"]);
        assert_eq!(open.pending_staging, Some(0));
        assert_eq!(
            (open.pending_production, open.missing_in_development),
            (None, None)
        );

        let master = read_status(&fixture.0, Some(&production("master"))).unwrap();
        assert_eq!(master.production.as_deref(), Some("master"));
        assert_eq!(master.production_choices, ["main", "master"]);
        assert_eq!(master.pending_production, Some(1));
        assert_eq!(
            read_status(&fixture.0, Some(&production("main")))
                .unwrap()
                .pending_production,
            Some(2)
        );
        assert_eq!(
            subjects(
                &fixture,
                Some(&production("master")),
                Comparison::PendingProduction
            ),
            ["feat(shop): change it again"]
        );
    }

    #[test]
    fn rejects_missing_explicit_production_instead_of_comparing_another_branch() {
        let fixture = with_origin("environments-stale-choice");
        for branch in ["dev", "staging", "master"] {
            publish(&fixture, branch);
        }
        assert!(read_status(&fixture.0, Some(&production("--output=/tmp/x"))).is_err());
        assert!(read_status(&fixture.0, Some(&production("main"))).is_err());
    }

    #[test]
    fn leaves_out_comparisons_without_both_branches() {
        let fixture = with_origin("environments-missing");
        publish(&fixture, "main");
        publish(&fixture, "dev/ada");
        let status = read_status(&fixture.0, None).unwrap();
        assert_eq!(status.development, None);
        assert_eq!(status.staging, None);
        assert_eq!(status.production.as_deref(), Some("main"));
        assert_eq!(
            (
                status.pending_staging,
                status.pending_production,
                status.missing_in_development
            ),
            (None, None, None)
        );
        assert!(read_commits(&fixture.0, None, Comparison::PendingStaging).is_err());
    }

    #[test]
    fn compares_remote_branches_and_not_local_ones() {
        let fixture = with_origin("environments-remote");
        for branch in ["dev", "staging", "main"] {
            publish(&fixture, branch);
        }
        fixture.run(&["switch", "-c", "dev"]);
        fixture.write("draft.txt", "draft\n");
        fixture.commit("feat(draft): keep it local");
        assert_eq!(
            read_status(&fixture.0, None).unwrap().pending_staging,
            Some(0)
        );
    }

    #[test]
    fn uses_the_only_remote_when_it_is_not_called_origin() {
        let fixture = Fixture::new("environments-remote-name");
        assert!(read_status(&fixture.0, None).is_err());
        fixture.run(&[
            "remote",
            "add",
            "company",
            "https://example.invalid/shop.git",
        ]);
        fixture.write("shop.txt", "one\n");
        fixture.commit("chore: start the shop");
        publish_to(&fixture, "company", "develop");
        assert_eq!(
            read_status(&fixture.0, None)
                .unwrap()
                .development
                .as_deref(),
            Some("develop")
        );
    }

    #[test]
    fn reading_changes_nothing_in_the_repository() {
        let fixture = with_origin("environments-read-only");
        for branch in ["dev", "staging", "main"] {
            publish(&fixture, branch);
        }
        fixture.write("shop.txt", "edited\n");
        let state = || {
            (
                fixture.run(&["for-each-ref"]),
                fixture.run(&["status", "--porcelain=v2", "--branch"]),
                fixture.run(&["config", "--local", "--list"]),
            )
        };
        let before = state();
        read_status(&fixture.0, None).unwrap();
        read_commits(&fixture.0, None, Comparison::PendingStaging).unwrap();
        assert_eq!(state(), before);
    }

    #[test]
    fn a_missing_folder_is_an_error() {
        let missing = std::env::temp_dir().join("forktail-environments-missing-folder");
        assert!(read_status(&missing, None).is_err());
    }

    #[test]
    fn squash_then_more_work_matches_only_the_new_commits() {
        let f = with_origin("env-squash");
        f.run(&["switch", "-c", "dev"]);
        for value in ["two", "three"] {
            f.write("shop.txt", value);
            f.commit(value);
        }
        publish(&f, "dev");
        f.run(&["switch", "-c", "staging", "main"]);
        f.run(&["merge", "--squash", "dev"]);
        f.commit("squashed");
        publish(&f, "staging");
        assert_eq!(read_status(&f.0, None).unwrap().pending_staging, Some(0));
        assert!(subjects(&f, None, Comparison::PendingStaging).is_empty());
        f.write("stage-only", "s");
        f.commit("only on staging");
        publish(&f, "staging");
        f.run(&["switch", "dev"]);
        f.write("shop.txt", "four");
        f.commit("later");
        publish(&f, "dev");
        assert_eq!(read_status(&f.0, None).unwrap().pending_staging, Some(1));
        assert_eq!(subjects(&f, None, Comparison::PendingStaging), ["later"]);
    }

    #[test]
    fn shallow_history_cannot_report_a_partial_count() {
        let f = with_origin("env-shallow");
        publish(&f, "staging");
        f.write("new", "new");
        let head = f.commit("new");
        publish(&f, "dev");
        f.write(".git/shallow", &format!("{head}\n"));
        let status = read_status(&f.0, None).unwrap();
        assert!(status.shallow);
        assert_eq!(status.pending_staging, None);
        assert!(read_commits(&f.0, None, Comparison::PendingStaging).is_err());
        std::fs::remove_file(f.0.join(".git/shallow")).unwrap();
        assert_eq!(read_status(&f.0, None).unwrap().pending_staging, Some(1));
    }

    #[test]
    fn profile_selects_one_remote_and_three_distinct_branches() {
        let f = with_origin("env-profile");
        f.run(&["remote", "add", "team", "https://example.invalid/team.git"]);
        publish_to(&f, "team", "live");
        publish_to(&f, "team", "qa");
        f.write("next", "next");
        f.commit("next");
        publish_to(&f, "team", "feature/next");
        let mut profile = ProjectProfile {
            remote: Some("team".into()),
            development: Some("feature/next".into()),
            staging: Some("qa".into()),
            production: Some("live".into()),
        };
        let status = read_status(&f.0, Some(&profile)).unwrap();
        assert_eq!(status.remote, "team");
        assert_eq!(status.pending_staging, Some(1));
        assert_eq!(
            subjects(&f, Some(&profile), Comparison::PendingStaging),
            ["next"]
        );
        assert_eq!(
            profile_options(&f.0).unwrap()[1].branches,
            ["feature/next", "live", "qa"]
        );
        profile.production = Some("qa".into());
        assert!(read_status(&f.0, Some(&profile)).is_err());
        profile.remote = Some("gone".into());
        assert!(read_status(&f.0, Some(&profile)).is_err());
    }

    #[test]
    fn profile_hints_read_remote_snapshots_without_exporting_values() {
        let f = with_origin("profile-hints");
        f.write(".env", "VITE_VERSION=private-value\nOTHER_KEY=secret");
        f.write(".gitlab-ci.yml", "deploy_live:\n  only: [master]\n");
        f.commit("release");
        publish(&f, "master");
        f.write(".env", "REACT_APP_BUILD=1");
        f.write(
            ".gitlab-ci.yml",
            "deploy_dev:\n  rules:\n    - if: '$CI_COMMIT_TAG'\n",
        );
        f.commit("Merge branch 'dev' into staging");
        publish(&f, "dev");
        publish(&f, "main");
        publish(&f, "staging");
        f.write(".env", "WRONG_VERSION=2");
        let result = serde_json::to_value(hints::read(&f.0, None).unwrap()).unwrap();
        assert_eq!(result["production"], "master");
        assert_eq!(result["live"]["versionKey"], "VITE_VERSION");
        assert_eq!(result["live"]["deployment"], "branch");
        assert_eq!(result["development"]["versionKey"], "REACT_APP_BUILD");
        assert_eq!(result["staging"]["deployment"], "tag");
        assert_eq!(result["stagingMode"], "merge");
        assert!(!result.to_string().contains("private-value"));
    }
}
