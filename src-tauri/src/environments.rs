use crate::repository::{git, inspect_repository};
use serde::{Deserialize, Serialize};
use std::path::Path;

const DEVELOPMENT: [&str; 2] = ["dev", "develop"];
const STAGING: [&str; 1] = ["staging"];
const PRODUCTION: [&str; 2] = ["main", "master"];
const MAX_COMMITS: &str = "500";

#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvironmentStatus {
    pub development: Option<String>,
    pub staging: Option<String>,
    pub production: Option<String>,
    pub production_choices: Vec<String>,
    pub pending_staging: Option<u32>,
    pub pending_production: Option<u32>,
    pub missing_in_development: Option<u32>,
    pub last_fetch: Option<u64>,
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

struct Environments {
    remote: String,
    development: Option<String>,
    staging: Option<String>,
    production: Option<String>,
    production_choices: Vec<String>,
}

impl Environments {
    fn read(root: &Path, production: Option<&str>) -> Result<Self, String> {
        let remotes = output(root, &["remote"])?;
        let remote = remotes
            .lines()
            .find(|name| *name == "origin")
            .or_else(|| remotes.lines().next())
            .ok_or_else(|| app_error!("environments.error.noRemote"))?
            .to_owned();
        let prefix = format!("refs/remotes/{remote}/");
        let names = [&DEVELOPMENT[..], &STAGING, &PRODUCTION].concat();
        let patterns: Vec<_> = names.iter().map(|name| format!("{prefix}{name}")).collect();
        let mut args = vec!["for-each-ref", "--format=%(refname)"];
        args.extend(patterns.iter().map(String::as_str));
        let refs = output(root, &args)?;
        let existing = |candidates: &[&str]| -> Vec<String> {
            candidates
                .iter()
                .filter(|name| {
                    refs.lines()
                        .any(|line| line.strip_prefix(&prefix) == Some(name))
                })
                .map(|name| (*name).to_owned())
                .collect()
        };
        let production_choices = existing(&PRODUCTION);
        let production = match production_choices.as_slice() {
            [only] => Some(only.clone()),
            choices => choices
                .iter()
                .find(|name| Some(name.as_str()) == production)
                .cloned(),
        };
        Ok(Self {
            remote,
            development: existing(&DEVELOPMENT).into_iter().next(),
            staging: existing(&STAGING).into_iter().next(),
            production,
            production_choices,
        })
    }

    fn range(&self, comparison: Comparison) -> Option<String> {
        let (target, source) = match comparison {
            Comparison::PendingStaging => (&self.staging, &self.development),
            Comparison::PendingProduction => (&self.production, &self.staging),
            Comparison::MissingInDevelopment => (&self.development, &self.production),
        };
        let remote = &self.remote;
        Some(format!(
            "refs/remotes/{remote}/{}...refs/remotes/{remote}/{}",
            target.as_ref()?,
            source.as_ref()?
        ))
    }

    fn count(&self, root: &Path, comparison: Comparison) -> Result<Option<u32>, String> {
        let Some(range) = self.range(comparison) else {
            return Ok(None);
        };
        let text = output(
            root,
            &[
                "rev-list",
                "--count",
                "--no-merges",
                "--cherry-pick",
                "--right-only",
                &range,
                "--",
            ],
        )?;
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

pub fn read_status(path: &Path, production: Option<&str>) -> Result<EnvironmentStatus, String> {
    let repository = inspect_repository(path)?;
    let root = Path::new(&repository.path);
    let environments = Environments::read(root, production)?;
    Ok(EnvironmentStatus {
        pending_staging: environments.count(root, Comparison::PendingStaging)?,
        pending_production: environments.count(root, Comparison::PendingProduction)?,
        missing_in_development: environments.count(root, Comparison::MissingInDevelopment)?,
        last_fetch: crate::pull::last_fetch(root)?,
        development: environments.development,
        staging: environments.staging,
        production: environments.production,
        production_choices: environments.production_choices,
    })
}

pub fn read_commits(
    path: &Path,
    production: Option<&str>,
    comparison: Comparison,
) -> Result<Vec<EnvironmentCommit>, String> {
    let repository = inspect_repository(path)?;
    let root = Path::new(&repository.path);
    let range = Environments::read(root, production)?
        .range(comparison)
        .ok_or_else(|| app_error!("environments.error.branchMissing"))?;
    let text = output(
        root,
        &[
            "log",
            "-z",
            "--no-show-signature",
            "--no-merges",
            "--cherry-pick",
            "--right-only",
            "--format=%H%x00%s%x00%an%x00%at",
            "-n",
            MAX_COMMITS,
            &range,
            "--",
        ],
    )?;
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

    fn subjects(
        fixture: &Fixture,
        production: Option<&str>,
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

        let master = read_status(&fixture.0, Some("master")).unwrap();
        assert_eq!(master.production.as_deref(), Some("master"));
        assert_eq!(master.production_choices, ["main", "master"]);
        assert_eq!(master.pending_production, Some(1));
        assert_eq!(
            read_status(&fixture.0, Some("main"))
                .unwrap()
                .pending_production,
            Some(2)
        );
        assert_eq!(
            subjects(&fixture, Some("master"), Comparison::PendingProduction),
            ["feat(shop): change it again"]
        );
    }

    #[test]
    fn ignores_a_saved_production_branch_that_no_longer_exists() {
        let fixture = with_origin("environments-stale-choice");
        for branch in ["dev", "staging", "master"] {
            publish(&fixture, branch);
        }
        let status = read_status(&fixture.0, Some("--output=/tmp/x")).unwrap();
        assert_eq!(status.production.as_deref(), Some("master"));
        assert_eq!(status.pending_production, Some(0));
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
}
