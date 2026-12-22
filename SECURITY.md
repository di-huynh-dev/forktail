# Forktail security

Forktail is in source development. Include the version from **Settings → About**, the operating system and the build date or revision when reporting a problem.

## Reporting privately

Use the private security advisory form in the Forktail repository when available. If the repository is not yet public, contact the maintainer privately. Keep sensitive details out of public issues.

Describe the action, expected behavior, observed result and impact. Reproduce the issue with a disposable repository where possible. Remove tokens, internal hostnames, personal paths and private source code from logs and screenshots.

## Local access

Forktail runs Git and approved workflow commands with your user permissions. Review shared workflow commands before granting approval. GitHub and GitLab integrations rely on local CLI sessions. Forktail uses the operating system credential store for saved secrets.

Source builds have automatic updates disabled. See the [release checklist](docs/LAUNCH.md) for signing and distribution.
