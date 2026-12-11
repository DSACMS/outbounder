# Changelog

All notable changes to outbounder are listed here. outbounder uses [semantic versioning](https://semver.org/). The `report.json` format has its own version; see [docs/REPORT.md](docs/REPORT.md).

## 0.1.0

The first release. It checks Tier 1 repositories against the CMS OSPO outbound checklist.

### Added

- **`outbounder check`** for a copy on your computer, `ORG/REPO`, or a GitHub URL, with `--tier 1`. It writes `checklist.md` and `report.json` to the output folder and prints a short summary. Exit codes: 0 clear, 1 blocked, 2 couldn't run, 3 invalid decisions file.
- **Repository hygiene checks**, using the Tier 1 rules from repo-scaffolder (`repo-scaffolder@172e445ce022`). Each required section must really be there and really be filled in: not missing, commented out, empty or still template text. While teams move over, the checklist also shows what repolinter would have said.
- **code.json checks:** valid against the CMS schema (codejson-core 0.3.0), required fields filled in, and agreeing with the repo on tier, license, repo URL, usage type, languages and GitHub topics.
- **Commit history checks** over every branch, tag and old pull request: secrets (gitleaks 8.30.1 with its built-in rules plus CMS's rules), PII numbers with format and checksum rules, internal URLs and IP addresses, credential files, data files, rude language, personal email addresses and gitleaks suppressions.
- **A fix plan** for history findings: rotate, remove from the current files, then clean up the history or start fresh (recommended when more than 5 files or more than 20 commits are affected), then ask GitHub Support to remove old pull request copies.
- **`outbounder decide`** to record overrides, false positives and host decisions in `decisions.yaml`, each with a reason and a name. Agents can suggest decisions with `--suggest`; only a person confirms them.
- **`outbounder doctor`** to check Node, git, gitleaks, the GitHub token and GitHub access, and `--install-gitleaks` to install the pinned gitleaks with a verified checksum.
- **`report.json` schema `outbounder-report/v1`**, published as `schema/report.schema.json` and described in [docs/REPORT.md](docs/REPORT.md).
- **An accuracy suite:** a planted-problems repo, tests for the same result across runs, folders, time zones and locales, "Couldn't check" tests, a canary test for leaked values, and `scripts/accuracy-run.ts` for comparing past outbounds ([docs/ACCURACY.md](docs/ACCURACY.md)).
