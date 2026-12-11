# outbounder

outbounder is a command-line tool that checks a repository against the CMS OSPO outbound checklist and gives you back the checklist with the results filled in. It only reads the repository. It never changes it.

## About the Project

Before a CMS repository goes public, a team works through the OSPO outbound checklist. Done by hand, that review is slow, and it's easy to miss things: a secret in a deleted file, an internal hostname on an old branch, or a README section that's still template text.

outbounder does the parts of that review a tool can check reliably:

- **Repository hygiene:** the required files exist, and each required section is really there and really filled in, not just a heading, a comment or leftover template text.
- **code.json:** the file is valid against the CMS schema and agrees with the repo.
- **Commit history:** every commit on every branch and tag, plus old pull requests, is scanned for secrets, internal URLs and IP addresses, PII/PHI, data files, files that shouldn't be there, personal email addresses and rude language.

It writes `checklist.md`, the official checklist with the Results sections and plain fix instructions filled in, and `report.json`, the same results for an agent to act on.

Everyone has a clear role:

| Part | Job | Can it change the repo? |
|---|---|---|
| **outbounder** (this tool) | Checks the repo and reports what it finds | No. It only reads. |
| **The agent** ([ospo-skills](https://github.com/DSACMS/ospo-skills)) | Fixes problems on a branch and opens a pull request | Yes, on a branch only |
| **People** | Make the decisions: approve, sign off, rotate keys, override results, make the repo public | Yes |

There's no AI inside outbounder. Anyone who runs it on the same commit gets the same result.

### Project Vision

Every CMS repository that goes public gets a review that's fast, thorough and the same no matter who runs it, and the record of that review lives right next to the code.

### Project Mission

Give teams and OSPO reviewers a read-only tool that fills in the outbound checklist for them, explains every problem in plain language, never fakes a pass and never shows a secret. That leaves people free to focus on the decisions only people can make.

### Agency Mission

The Centers for Medicare & Medicaid Services (CMS) is the federal agency that provides health coverage to more than 160 million people through Medicare, Medicaid, the Children's Health Insurance Program and the Health Insurance Marketplace. CMS works in partnership with the entire health care community to improve quality, equity and outcomes in the health care system.

### Team Mission

The CMS Open Source Program Office (OSPO), part of the Digital Service at CMS (DSAC), helps CMS teams build and release software in the open, safely and consistently. outbounder supports that work by making the outbound review repeatable and easy to follow.

## Core Team

A list of core team members responsible for the code and documentation in this repository can be found in [COMMUNITY.md](COMMUNITY.md).

## Table of Contents

- [Installing](#installing)
- [Running a check](#running-a-check)
- [What you get back](#what-you-get-back)
- [What it checks](#what-it-checks)
- [Fixing problems](#fixing-problems)
- [Recording decisions](#recording-decisions)
- [A typical outbound](#a-typical-outbound)
- [How it works](#how-it-works)
- [Limits](#limits)
- [Repository Structure](#repository-structure)
- [Local Development](#local-development)

## Installing

outbounder needs:

- [Node.js](https://nodejs.org/) 26 or later
- [git](https://git-scm.com/)
- [gitleaks](https://github.com/gitleaks/gitleaks) 8.30.1, to scan the history

Install it from npm:

```
npm install -g outbounder
```

Or run it without installing:

```
npx outbounder check ./my-repo --tier 1
```

Then check your setup:

```
outbounder doctor
```

`doctor` checks your Node, git and gitleaks versions, whether it found a GitHub token, and whether it can reach the GitHub API. It never prints your token. If gitleaks is missing or the wrong version, it can install the pinned version for you:

```
outbounder doctor --install-gitleaks
```

This downloads gitleaks 8.30.1, checks its checksum, and installs it in outbounder's own cache folder. It never touches anything already on your PATH.

All of these tools are fine to run on CMS machines.

## Running a check

```
outbounder check ./my-repo --tier 1               # a copy on your computer (the usual case)
outbounder check DSACMS/my-repo --tier 1          # a public repo on GitHub
outbounder check DSACMS/private-repo --tier 1     # a private repo, using your GitHub token
```

The target can be a folder on your computer, `ORG/REPO`, or `https://github.com/ORG/REPO`. For a GitHub repo, outbounder checks the default branch. For a copy on your computer, it checks the commit you have checked out. Uncommitted changes are ignored.

The tier is always required, so there's never any doubt about which checklist was used.

| Option | What it does |
|---|---|
| `--tier <n>` | Required. The checklist tier to review against. This version supports Tier 1. |
| `--out <dir>` | Where to write the results. The default is `./outbounder-review`. |
| `--decisions <file>` | The decisions file to apply. The default is `decisions.yaml` in the output folder. |
| `--allow-partial` | Run even if the local copy is missing history. The history checks show "Couldn't check." |

**GitHub token.** For a private repo, and for the GitHub details outbounder looks up (topics and the number of pull requests), it uses `GITHUB_TOKEN`, then `GH_TOKEN`, then `gh auth token` if the GitHub CLI is installed.

**Old pull requests.** GitHub keeps old pull requests, and they become public along with the repo, so outbounder scans them too. A copy on your computer usually doesn't include them. When that happens, outbounder tells you, and that part of the scan shows "Couldn't check" until you fetch them:

```
git fetch origin '+refs/pull/*/head:refs/remotes/origin/pull/*'
```

**Missing history.** If your copy is a shallow or partial clone, outbounder stops and explains how to get the full history (for example, `git fetch --unshallow`). To run anyway, add `--allow-partial`. The history checks will show "Couldn't check."

## What you get back

outbounder writes to the output folder (`./outbounder-review/` by default) and prints a short summary in the terminal:

| File | What it is |
|---|---|
| `checklist.md` | The official checklist with the Results sections filled in, including fix instructions and any overrides |
| `report.json` | The same results for an agent, in a stable format (`outbounder-report/v1`) |
| `decisions.yaml` | Your decisions, if you record any (see [Recording decisions](#recording-decisions)) |

outbounder never commits anything. Whether to commit these files is up to you. The final checklist goes in the outbound pull request description, where it serves as the record of the review.

Rerunning outbounder updates only its own parts of `checklist.md` and keeps anything a person wrote. Sections it doesn't check, such as Benefits, Risks and Sign off, are left exactly as they are for a person to fill in. The summary at the top lists them.

Every check gets one of four statuses:

| Status | Meaning |
|---|---|
| **Pass** | Checked; nothing wrong |
| **Fail** | Checked; found a problem |
| **Needs a person** | Found something a person has to look at or decide |
| **Couldn't check** | Something got in the way, such as a missing tool, no access, or incomplete history |

Each check is also **blocking**, a **warning**, or **for your information**. Warnings and information never block. The result is **Clear** when every blocking check passes, and **Blocked** otherwise.

| Exit code | Meaning |
|---|---|
| 0 | Clear |
| 1 | Blocked |
| 2 | Couldn't run: bad arguments, an unsupported tier, git missing, the repo isn't found or you don't have access, or the history is incomplete and `--allow-partial` wasn't used |
| 3 | The decisions file isn't valid |

## What it checks

### Repository hygiene

outbounder looks for LICENSE, README.md, CONTRIBUTING.md, COMMUNITY.md and SECURITY.md in the same places repolinter looked, and code.json must exist. The tier rules decide which missing files block and which are warnings. In this release, a missing CONTRIBUTING.md is a warning. For each required section, outbounder checks that it's really there and really filled in:

| A section fails when | Example |
|---|---|
| It's missing | The word "Community" appears in a sentence, but there's no Community section |
| It's commented out | The whole Core Team section is inside `<!-- -->`, so readers never see it |
| It's empty | There's only a template comment under the About the Project heading |
| It still has template text | `{contact_email}` or `TODO` was never filled in |

Standard policy text (Open Source Policy, Public Domain, and Security and Responsible Disclosure) is meant to be copied word for word, so unchanged template text is fine in those sections.

The rules come from each tier's repolinter.json in [repo-scaffolder](https://github.com/DSACMS/repo-scaffolder). Each release of outbounder includes a fixed copy of them, so you don't need repolinter.json or the repoHygieneCheck.yml workflow in your own repo. While teams move over, the checklist also shows what repolinter would have said, so you can see why something that used to pass now fails.

### code.json

First outbounder checks that code.json is valid against the CMS schema, using [codejson-core](https://github.com/DSACMS/codejson-core), and that its required fields are filled in. Then it checks that code.json agrees with the repo:

| Check | If it doesn't match |
|---|---|
| The tier matches the tier being reviewed | Blocking |
| The license matches the LICENSE file | Blocking |
| The repo URL matches the actual repo | Blocking |
| The usage type isn't an exemption | Blocking |
| The required fields are filled in | Warning |
| The languages match what's in the repo | Warning |
| The tags include the repo's GitHub topics | Warning |

Languages are detected with linguist-js, which uses the same rules GitHub uses, so results match what GitHub shows. Descriptions aren't compared. The README, the GitHub About section and code.json can say different things.

If code.json is missing, the fix points you to the [code.json generator](https://dsacms.github.io/codejson-generator).

### Commit history

outbounder scans every commit on every branch and tag, plus old pull requests, including files that were deleted later.

| What it looks for | How it's reported |
|---|---|
| Passwords, keys and tokens, using gitleaks' full built-in rules plus CMS's own patterns | Fail (blocking) |
| Files that shouldn't be there: `.env` files, private keys, Terraform state and other credential files | Fail (blocking) |
| PII/PHI: SSNs, Medicare IDs (MBI and HICN), NPIs, credit card numbers, ITINs and DEA numbers. Each match is checked against that number's format or checksum rules to cut down on false alarms. | Needs a person (blocking) |
| Data files: databases, spreadsheets, large CSVs, and CSVs with columns like name, date of birth or beneficiary ID | Needs a person (blocking) |
| Internal URLs and IP addresses (see below) | Needs a person (blocking) |
| Rude language, from a short published word list | Needs a person (warning) |
| Personal (non-.gov) email addresses in commits, which become public | For your information |
| gitleaks suppression comments and `.gitleaksignore` files. They don't hide anything from outbounder's scan. | For your information |

**Internal URLs without a list.** "Internal" is different for every organization, so outbounder uses rules that spot addresses that *can't* be public, and lists everything else for a quick skim:

| What it finds | Examples | What happens |
|---|---|---|
| Private IP addresses | `10.x.x.x`, `172.16–31.x.x`, `192.168.x.x` | Needs a person |
| Hostnames with endings that don't exist on the public internet | `jenkins.corp`, `db01.local`, `api.internal` | Needs a person |
| Single-word hostnames in URLs | `http://buildserver:8080` | Needs a person |
| Cloud-internal addresses | `*.compute.internal`, `*.rds.amazonaws.com` database endpoints | Needs a person |
| Internal tool names on government domains | `jira.`, `confluence.`, `vpn.`, and `dev`/`test`/`uat` hosts under `.gov` | Needs a person |
| Well-known public sites | `github.com`, `npmjs.com`, `www.cms.gov` | Ignored |
| Local and example addresses | `localhost`, `127.0.0.1`, `example.com` | Ignored |
| Everything else | | Listed once per host for a quick skim |

Real domain endings are recognized with the Public Suffix List. outbounder never looks up hostnames on the internet, so results don't depend on the network, and internal hostnames are never sent to outside DNS servers.

## Fixing problems

Every problem in `checklist.md` comes with plain fix instructions, so teams that can't use AI agents can do everything by hand. For problems in the commit history, the fix always goes in this order:

1. **Rotate** any exposed key or password first.
2. **Remove** the problem from the current files.
3. **Clean up the history, or start fresh.** If more than 5 files or more than 20 commits are affected, outbounder recommends starting with fresh history. Otherwise, it recommends cleaning up just the affected files, and gives the `git filter-repo` commands to do it.
4. **Ask GitHub Support** to remove the old pull request copies, if the history was rewritten.

## Recording decisions

A person can override any result, mark a finding as a false positive, or mark a host as public or internal. Every decision needs a reason and a name, and the checklist shows it, so it's always clear what a person changed and why.

```
outbounder decide false-positive <fingerprint> --reason "Dummy value used in unit tests" --by "Jane Doe"
outbounder decide false-positive --rule generic-api-key --path "test/fixtures/**" --reason "All fixtures use fake keys" --by "Jane Doe"
outbounder decide host buildserver --internal --reason "Old Jenkins box" --by "Jane Doe"
outbounder decide override codejson.repository-url --status pass --reason "Repo moves to DSACMS at outbound" --by "Jane Doe"
```

`checklist.md` lists each finding by its ID, such as `F0001`. Look that ID up in `report.json` to find the finding's fingerprint. Decisions are saved in `decisions.yaml` in the output folder (or the file you pass with `--decisions`), and they're applied the next time you run `outbounder check`.

- **Suggested decisions.** An agent can suggest a decision with `--suggest`, but it isn't applied until a person changes it to `confirmed: true`. The checklist lists suggestions as "waiting for a person to confirm."
- **Stale decisions.** A decision that no longer matches anything is reported as stale, so old decisions don't pile up unnoticed.
- **Host decisions.** Marking a host `--public` clears all of its findings. Marking it `--internal` turns them into failures that have to be fixed.

## A typical outbound

1. Run outbounder. It fills in the checklist and lists what's wrong.
2. The agent fixes what it can in one pull request, with one commit per checklist section.
3. A person reviews the pull request and handles what only people can do.
4. The agent reruns outbounder after each round of fixes. Repeat until nothing is blocking.
5. A person runs outbounder one last time on the final commit. The agent puts that final checklist in the pull request description, where it serves as the record of the review.
6. People sign off and make the repo public.

"Nothing is blocking" means no blocking item is failing, couldn't be checked, or is waiting on a person.

If you're working with the agent, it reads `report.json`. Findings in files that may hold real data are marked `sensitiveContent: true`, and the agent never opens those files, so that data never goes to an AI model. The full format of `report.json`, and what may change between releases, is described in [docs/REPORT.md](docs/REPORT.md).

## How it works

outbounder follows three rules every time:

1. **Same input, same result.** The rules and tool versions are fixed for each release, and outbounder never uses today's date. The report lists every version it used and includes a fingerprint, so two people can compare reports at a glance. If you have a different gitleaks version installed, outbounder still runs and notes the version in the report.
2. **Never fake a pass.** A missing tool, missing access, incomplete history or an error inside a check means "Couldn't check," never "Pass."
3. **Never show secrets.** For a secret, the report shows only where it is and, for secrets 16 or more characters long, its first four characters. PII is shown as its type and location only. Finding values never appear in logs or error messages.

outbounder never writes to the repo it's checking. It makes a temporary mirror clone, even for a copy on your computer, does all its work there, and deletes it when it's done. git and gitleaks run with your personal git config switched off, so settings like signing or URL rewrites can't change the results. Results go only to the output folder.

## Limits

This version:

- supports **Tier 1** only. Tiers 2–4 come later.
- checks hygiene, code.json and commit history. It doesn't run static code analysis, check licensing details beyond the LICENSE file, or scan dependencies.
- doesn't fill in the checklist sections that need a person: Benefits, Risks, Code Review, Repository Details, Additional Notes, Sign off, and most of Flipping the Switch. It does tick "Add a completed code.json file" when code.json is valid.
- checks **IPv4** addresses only, not IPv6.
- checks the **default branch** of a GitHub repo. To check another branch, clone it and run outbounder on your copy.
- doesn't check settings that matter after the repo goes public, such as branch protection, Dependabot and secret scanning.

## Repository Structure

```
.
├── .github/          # CI and repo workflows, issue and pull request templates, CODEOWNERS
├── docs/             # the spec, the build plan, lessons learned, the report.json contract and the accuracy guide
├── rules/            # Tier 1 rules and checklist copied from repo-scaffolder, plus curated word and host lists
├── schema/           # report.schema.json, the JSON Schema for report.json
├── scripts/          # sync-rules, gen-report-schema and accuracy-run
├── src/              # the CLI source code
│   ├── cli/          # command-line parsing and the check, decide and doctor commands
│   ├── core/         # the result model, report schema, sorting and fingerprints
│   ├── git/          # running git safely, the temporary mirror, and repo facts
│   ├── github/       # the GitHub API client and token lookup
│   ├── rules/        # loading the bundled tier rules
│   ├── hygiene/      # the markdown section analyzer and hygiene checks
│   ├── codejson/     # code.json validation and consistency checks
│   ├── history/      # commit history scanning: secrets, PII, hosts, files, emails
│   ├── decisions/    # loading, applying and writing decisions.yaml
│   ├── remediation/  # the ordered fix plan
│   ├── render/       # checklist.md, report.json and the terminal summary
│   └── tools/        # finding and installing gitleaks
└── test/             # tests mirroring src/, test helpers, golden files and the planted-problems repo
```

| File | What it's for |
|---|---|
| [README.md](README.md) | This file: what outbounder is and how to use it |
| [CHANGELOG.md](CHANGELOG.md) | What changed in each release |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to set up, build, test and contribute |
| [COMMUNITY.md](COMMUNITY.md) | Who works on the project, and the community guidelines |
| [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | How we expect everyone to behave |
| [SECURITY.md](SECURITY.md) | How to report a vulnerability |
| [LICENSE](LICENSE) | The CC0 1.0 public domain dedication |
| [code.json](code.json) | Metadata about this project for the CMS code inventory |
| [CLAUDE.md](CLAUDE.md) | The working agreement for the coding agent that helps build outbounder |
| [docs/SPEC.md](docs/SPEC.md) | The product spec: what outbounder does and why |
| [docs/BUILD_PLAN.md](docs/BUILD_PLAN.md) | The technical design and data contracts, including `report.json` and `decisions.yaml` |
| [docs/LESSONS_LEARNED.md](docs/LESSONS_LEARNED.md) | Gotchas and quirks found while building outbounder |
| [docs/REPORT.md](docs/REPORT.md) | The `report.json` contract for agents and other tools |
| [docs/ACCURACY.md](docs/ACCURACY.md) | How to check outbounder's accuracy against past outbounds |

## Development and Software Delivery Lifecycle

Project team members with write access work directly in this repository. External contributors submit changes through a fork and a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md).

outbounder is published on npm as `outbounder` and uses semantic versioning. Each release ships with a fixed copy of the Tier 1 rules from [repo-scaffolder](https://github.com/DSACMS/repo-scaffolder), so everyone using that release gets the same result. This project follows the [OSPO Release Guidelines](https://dsacms.github.io/ospo-guide/outbound/release-guidelines/).

## Local Development

You need Node.js 26 or later, git, and gitleaks 8.30.1 (the history tests are skipped locally, with a warning, if it isn't installed).

```
git clone https://github.com/DSACMS/outbounder.git
cd outbounder
npm ci
npm run build
node dist/cli/main.js check . --tier 1
```

Other commands:

```
npm run build        # compile to dist/
npm run typecheck    # type-check src, test and scripts
npm run lint         # eslint
npm run format       # prettier --write
npm test             # vitest run
npm run sync-rules   # refresh the copied repo-scaffolder rules
npm run gen-schema   # regenerate schema/report.schema.json
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for testing conventions and the rules for test data.

## Coding Style and Linters

- TypeScript in strict mode, ES modules, Node 26 or later. Only erasable syntax (no enums, namespaces or parameter properties), so `node scripts/*.ts` runs without a build step.
- [ESLint](https://eslint.org/) with typescript-eslint, and [Prettier](https://prettier.io/) for formatting.
- Exact versions of every dependency, with `package-lock.json` committed.
- Code that produces results never uses the clock or randomness, sorts by code point instead of locale, and formats numbers with an explicit `en-US` locale.
- All user-facing text is in plain language, in the same voice as [docs/SPEC.md](docs/SPEC.md).

CI runs lint, type checks, tests and the build on Linux and macOS for every pull request, so please run `npm run lint`, `npm run typecheck` and `npm test` locally before you push.

## Branching Model

This project follows [trunk-based development](https://trunkbaseddevelopment.com/):

* Make small changes in short-lived branches and merge to `main` often.
* Each change merged to `main` should leave outbounder working, with lint, type checks and tests passing.
* Write tests for every change.
* Open an issue for any unfinished work.

## Contributing

Thank you for considering contributing to an Open Source project of the US Government! For more information about our contribution guidelines, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Community

The outbounder team is taking a community-first and open source approach to the product development of this tool. We believe government software should be made in the open and be built and licensed such that anyone can download the code, run it themselves without paying money to third parties or using proprietary software, and use it as they will.

We know that we can learn from a wide variety of communities, including those who will use or will be impacted by the tool, who are experts in technology, or who have experience with similar technologies deployed in other spaces. We are dedicated to creating forums for continuous conversation and feedback to help shape the design and development of the tool.

We also recognize capacity building as a key part of involving a diverse open source community. We are doing our best to use accessible language, provide technical and process documents, and offer support to community members with a wide variety of backgrounds and skillsets.

### Community Guidelines

Principles and guidelines for participating in our open source community are can be found in [COMMUNITY.md](COMMUNITY.md). Please read them before joining or starting a conversation in this repo or one of the channels listed below. All community members and participants are expected to adhere to the community guidelines and code of conduct when participating in community spaces including: code repositories, communication channels and venues, and events.

<!--
## Governance
Information about how the **{project_name}** community is governed may be found in [GOVERNANCE.md](GOVERNANCE.md).

<!--
## Feedback
If you have ideas for how we can improve or add to our capacity building efforts and methods for welcoming people into our community, please let us know at **{contact email}**. If you would like to comment on the tool itself, please let us know by filing an **issue on our GitHub repository.**

## Glossary
Information about terminology and acronyms used in this documentation may be found in [GLOSSARY.md](GLOSSARY.md).
-->

## Policies

### Open Source Policy

We adhere to the [CMS Open Source
Policy](https://github.com/CMSGov/cms-open-source-policy). If you have any
questions, just [shoot us an email](mailto:opensource@cms.hhs.gov).

### Security and Responsible Disclosure Policy

_Submit a vulnerability:_ Vulnerability reports can be submitted through [Bugcrowd](https://bugcrowd.com/cms-vdp). Reports may be submitted anonymously. If you share contact information, we will acknowledge receipt of your report within 3 business days.

For more information about our Security, Vulnerability, and Responsible Disclosure Policies, see [SECURITY.md](SECURITY.md).

### Software Bill of Materials (SBOM)

A Software Bill of Materials (SBOM) is a formal record containing the details and supply chain relationships of various components used in building software.

In the spirit of [Executive Order 14028 - Improving the Nation’s Cyber Security](https://www.gsa.gov/technology/it-contract-vehicles-and-purchasing-programs/information-technology-category/it-security/executive-order-14028), a SBOM for this repository is provided here: https://github.com/DSACMS/outbounder/network/dependencies.

For more information and resources about SBOMs, visit: https://www.cisa.gov/sbom.

## Public domain

This project is in the public domain within the United States, and copyright and related rights in the work worldwide are waived through the [CC0 1.0 Universal public domain dedication](https://creativecommons.org/publicdomain/zero/1.0/) as indicated in [LICENSE](LICENSE).

All contributions to this project will be released under the CC0 dedication. By submitting a pull request or issue, you are agreeing to comply with this waiver of copyright interest.
