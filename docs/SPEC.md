# outbounder: Spec v3

*Builds on v2. Earlier versions are kept for reference.*

**Status: agreed.** Every open question from v1 and v2 is settled. This is the spec for the first version of the tool.

## Decisions so far

- **One mode.** Anyone who runs the tool gets the same result.
- **Clear roles.** The CLI only reads. The agent fixes things on a branch. People make the decisions.
- **No AI inside the CLI.** Drafting and fixing happen in the agent layer.
- **Tooling.** Built in TypeScript, reusing codejson-core; gitleaks scans the history. Published on npm and requires Node 26.
- **First version scope.** It checks hygiene and code.json, plus commit history, for Tiers 1–4.
- **Local copies only.** The tool checks a repo you have cloned. It doesn't clone from GitHub itself.
- **Built for the agent.** The CLI does only what an agent can't do reliably on its own: the checks and the results. Setting up tools and looking things up on GitHub are left to the agent or a person, and people's decisions are recorded in the checklist, not by the tool.

## What changed since v2

- **Final record.** The final checklist goes in the pull request description. Committing either output file is up to the user.
- **Tier rules.** They stay in repo-scaffolder and are synced into the tool for each release.
- **Fresh history.** The threshold is set: more than 5 files or more than 20 commits affected.
- **Host decisions.** They're recorded by a person in the checklist; the tool doesn't store them.
- **Node.** Node 26 is required.
- **Checklist.** The "Add Repolinter GH Action to CI" item is dropped.
- **SBOM.** It stays required for Tier 1.
- **Warnings.** Four warnings that don't fit a one-time release are turned off.
- **Appendix A.** It's now a to-do list of changes for repo-scaffolder.

---

## 1. What it is

A command-line tool, published on npm, that checks a repository against the CMS OSPO outbound checklist. It returns a copy of the checklist with the results filled in.

```
outbounder check ./my-repo --tier 1    # a copy on your computer
outbounder check ./my-repo --tier 3    # any tier from 1 to 4
```

The tool checks only a copy of the repo on your computer: clone it first. The tier is always required, so there's never any doubt about which checklist was used.

## 2. Who does what

| Part | Job | Can it change the repo? |
|---|---|---|
| **The CLI** | Checks the repo and reports what it finds | No. It only reads. |
| **The agent** (ospo-skills) | Fixes problems on a branch and opens a pull request | Yes, on a branch only |
| **People** | Make the decisions: approve, sign off, rotate keys, override results, make the repo public | Yes |

**Two outputs, two audiences.** The checklist includes plain fix instructions for every problem, so teams that can't use AI agents can do everything by hand. report.json carries the same information for the agent.

**How the agent's changes are packaged.** The agent opens one pull request with a separate commit for each checklist section. For example: "Review Repository Hygiene: add Core Team section to README."

## 3. How a typical outbound goes

Today, outbounding is manual: clone the repo, go through the checklist, and make changes on a branch as you go. The checklist and the branch are the record. The tool keeps that same shape:

1. Run the CLI. It fills in the checklist and lists what's wrong.
2. The agent fixes what it can in one pull request, with one commit per section.
3. A person reviews the pull request and handles what only people can do.
4. The agent reruns the CLI after each round of fixes. Repeat until nothing is blocking.
5. A person runs the CLI one last time on the final commit. The agent puts that final checklist in the pull request description, where it serves as the record of the review.
6. People sign off and make the repo public.

**"Nothing is blocking"** means no blocking item is failing, couldn't be checked, or is waiting on a person.

**Overrides and false positives.** The tool doesn't record them, and its results always show what it found. When a person disagrees with a result, or judges a finding a false positive, they write that and the reason in the checklist, outside the tool's marked parts, so it's kept on every rerun and it's always clear what a person decided and why. A blocking item a person has explained this way no longer counts as blocking.

## 4. First checks: hygiene and code.json

**Where the rules come from.** Each tier's repolinter.json is the source of truth for which files and sections are required. Repolinter itself is archived, so the tool reads the rules file directly instead of running it.

Maintainers keep editing the rules in repo-scaffolder, next to the checklists. Each release of the tool includes a copy of the current rules, fixed for that release. That keeps results the same for everyone and lets the tool work offline.

Keeping the copy current can be automated in either of two ways:

- **A release step** that pulls the rules from a tagged version of repo-scaffolder.
- **repo-scaffolder's existing workflows**, which already open pull requests to push file updates out to other repos.

Teams no longer need repolinter.json or the repoHygieneCheck.yml workflow in their own repo.

Before the first release, repolinter.json gets updated to match the checklist (Appendix A).

**Files.** LICENSE, README.md, CONTRIBUTING.md, COMMUNITY.md, SECURITY.md and code.json must exist. The tool looks in the same places repolinter did.

**Sections.** Repolinter only checked whether a word appeared somewhere in the file. The tool checks that each section is really there and really filled in. Take this example README:

```markdown
# Claims Helper
A tool that helps teams validate claim files.

## About the Project
<!-- This should be a longer-form description of the project. -->

<!--
## Core Team
An up-to-date list of core team members can be found in COMMUNITY.md.
-->

## Feedback
Questions? Email {contact_email}.

We welcome the community's input.
```

| Section | Repolinter | This tool | Why |
|---|---|---|---|
| About the Project | Pass | **Fail: empty** | Only a template comment under the heading |
| Core Team | Pass | **Fail: commented out** | The whole section is inside a comment, so readers never see it |
| Feedback | Pass | **Fail: template text** | `{contact_email}` was never filled in |
| Community | Pass | **Fail: missing** | The word appears in a sentence, but there's no Community section |

Standard policy text (Open Source Policy, Public Domain, and Security and Responsible Disclosure) is meant to be copied word for word, so unchanged template text is fine in those sections.

**code.json.** First the tool checks that code.json is valid, using codejson-core. Then it checks that code.json agrees with the repo:

| Check | If it doesn't match |
|---|---|
| The tier matches the tier being reviewed | Blocking |
| The license matches the LICENSE file | Blocking |
| The repo URL matches the actual repo | Blocking |
| The usage type isn't an exemption | Blocking |
| The languages match what's in the repo | Warning |

Descriptions aren't compared. The README, the GitHub About section and code.json can say different things if the maintainer chooses.

## 5. First checks: commit history

**What it scans.** The tool scans every commit on every branch and tag, plus old pull requests. GitHub keeps old pull requests, and they become public along with the repo.

A fresh clone doesn't include old pull requests. The tool tells you, and gives you the one-line command to fetch them. Until you do, that part of the scan shows "Couldn't check." The tool only looks at the local copy, so it can't tell a repo that never had a pull request from one whose pull requests weren't fetched. For a repo that never had one, a person overrides that check with a reason.

**What it looks for.**

- passwords, keys and tokens, using gitleaks' full built-in list plus CMS's own patterns
- internal URLs and IP addresses (see below)
- PII/PHI: SSNs, Medicare IDs (MBI and the older HICN), NPIs, credit card numbers, ITINs and DEA numbers. Each match is checked against that number's format or checksum rules to cut down on false alarms.
- data files with columns like name, date of birth, address or beneficiary ID
- files that shouldn't be there, even if deleted later: `.env` files, keys, Terraform state files, database files, spreadsheets and large CSVs

**Finding internal URLs without a list.** No ready-made tool decides which URLs are internal, because "internal" is different for every organization. So the tool uses rules that spot addresses that *can't* be public, and lists everything else for a quick skim:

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

How the tool decides what goes where:

- **Non-public endings** are recognized using the Public Suffix List, the standard list of real domain endings. Anything not on it, like `.corp` or `.local`, can't be a public website.
- **Host decisions stay with the review.** When a person decides a host is public or internal, they note it in the checklist for that review. Whether to collect these decisions into a shared list gets revisited after a handful of outbounds.
- **No online lookups.** The tool doesn't look up hostnames on the internet. That would make results depend on the network and the time, and it would send internal hostnames to outside DNS servers.

**Clearing findings.** A finding goes away when someone fixes it. If a person judges it a false positive, the tool still lists it, and the person notes the reason in the checklist.

**The fix, in order.**

1. Rotate any exposed key or password first.
2. Remove the problem from the current files.
3. Clean up the history, or start fresh. If more than 5 files or more than 20 commits are affected, the tool recommends fresh history. Otherwise, it recommends cleaning up just the affected files. These numbers get tuned using past outbounds.
4. If history was rewritten, ask GitHub Support to remove the old pull request copies.

## 6. What you get back

The tool writes two files to an output folder you choose, plus a short summary in the terminal. While it runs, it shows which step it's on (copying the repo, scanning the history, writing the checklist). That line appears only in a terminal and is gone before the summary prints, so piped output and CI logs never contain it:

- **`tierN-checklist.md`** (for example `tier2-checklist.md`): the official checklist for the tier being reviewed, with the Results sections filled in, including fix instructions
- **`report.json`**: the same results for the agent

The tool never commits anything. Whether to commit either file is up to you. The final checklist goes in the pull request description (section 3). Rerunning the tool updates only its own parts of the checklist and keeps anything a person wrote. Each tier has its own checklist file, so reviewing at another tier never mixes two tiers' checklists.

| Status | Meaning |
|---|---|
| **Pass** | Checked; nothing wrong |
| **Fail** | Checked; found a problem. Each failure is labeled as blocking or a warning. |
| **Needs a person** | Found something a human has to look at or decide |
| **Couldn't check** | Something got in the way, such as a missing tool, no access, or incomplete history |

## 7. Three rules the CLI always follows

1. **Same input, same result.** The rules and tool versions are fixed for each release, and the tool never uses today's date. The report lists every version it used and includes a fingerprint, so two people can compare reports at a glance. If someone has a different gitleaks version installed, the tool still runs and notes the version in the report.
2. **Never fake a pass.** A missing tool, missing access or incomplete history means "Couldn't check," not "Pass." If the local copy is missing history, the tool stops and explains how to get the full history. You can choose to run it anyway, and the history items will show "Couldn't check."
3. **Never show secrets.** For a secret, the report shows only where it is and its first four characters.

## 8. What the agent can and can't do

**The agent can:**

- add missing files and sections to the docs
- fill in code.json fields it can find in the repo
- suggest code.json fields it has to infer, like categories, software type and platforms, marked for a person to confirm
- remove secrets, internal URLs or real data from the current files, but only after any exposed key has been rotated
- run a history cleanup on a local copy and check it with the CLI. A person then does the push.
- put the final checklist in the pull request description

**The agent can't:**

- make up facts it can't find, such as team members, contacts, FISMA level or contract numbers. It leaves a placeholder instead, and the CLI flags that placeholder for a person.
- mark a finding as a false positive on its own. It can point out likely ones in the pull request, and a person decides.
- sign off, approve, override results, force-push, change repo settings or make the repo public
- open files flagged as possible PII, so that data never goes to the AI model

Commits the agent makes are labeled, so reviewers know what it wrote.

## 9. Tools it's built on

- **TypeScript**, so the tool can reuse codejson-core for the code.json checks
- **Node 26**, which linguist-js requires
- **gitleaks**, to scan the history
- **git**, which is required
- **linguist-js**, to detect languages. It uses the same rules GitHub uses to show a repo's languages, so results match what GitHub shows.
- **The Public Suffix List**, to tell real domain endings apart from internal ones

All of these are fine to run on CMS machines. If gitleaks is missing, the history checks show "Couldn't check" and say how to install it.

## 10. How we'll know it works

Before teams rely on the tool, we test it in two ways:

- **Past outbounds.** Run it on 10–20 past outbounds with known outcomes, including a few that had real problems.
- **Planted problems.** Run it on test repos with problems hidden on purpose, such as secrets in deleted files, old branches and old pull requests.

The tool is accurate enough to replace the manual check for a section when three things are true:

- it finds every planted secret
- it never passes a section a reviewer would have failed
- false alarms are rare enough that people actually read them

## 11. Next steps and later

**Right after the first version, in this order:**

1. Fill in the human parts of the checklist (benefits, risks and sign-off) from an answers file.
2. Add more checks, such as licensing details and dependency scanning.

Support for Tiers 2–4 moved into the first version.

**Later:**

- **Checks after going public**, such as branch protection, Dependabot and secret scanning.
- **Possibly a GitHub Action.** It isn't needed for the outbound itself, because the CLI already gives the same result anywhere. It would mainly help in two ways: showing a pass/fail check on the outbound pull request, and keeping docs and code.json in shape after the repo goes public.

---

## Appendix A: Changes to make in repo-scaffolder

These bring the Tier 1 rules in line with the checklist. They should be done before the tool's first release, because the tool will ship with a copy of these rules.

**Tier 1 repolinter.json**

| Change | Details |
|---|---|
| Add a Project Description rule | Require a short paragraph right under the README title |
| Make CONTRIBUTING.md required | It's a warning today; make it blocking |
| Fix the Writing Issues pattern | Right now it matches " issues" almost anywhere in CONTRIBUTING.md |
| Add a code.json file rule | The tool also checks code.json separately |
| Turn off four warnings | Contributing, Feedback, Codeowners, and Development and Software Delivery Lifecycle. None of them fit a one-time release. |
| Keep everything else | The remaining warning-level sections stay as warnings |

**Tier 1 checklist**

| Change | Details |
|---|---|
| List the policy subsections | Under Policies, in both the README and CONTRIBUTING tables: Open Source Policy, and Security and Responsible Disclosure Policy |
| Add SBOM to the README table | It stays required. code.json already requires an SBOM link. |
| Remove repolinter.json | It's no longer a required file |
| Drop "Add Repolinter GH Action to CI" | It's in the Flipping the Switch section |
| Add a note on warnings | One line saying warnings don't block outbounding |
| Fix the CONTRIBUTING "Public Domain" row | Its description repeats the "Policies" row word for word |
| Use "ISPG" | Replace "ISG" to match Tier 3 |

**Templates and workflows**

| Change | Details |
|---|---|
| Remove repolinter.json and repoHygieneCheck.yml from the tier templates | So cookiecutter stops generating them for new repos |
| Set up syncing of the rules into the tool | A release step or an existing scaffolder workflow (section 4) |
| Check other DSACMS workflows before removing the files | repo-sunsetter reads the tier from code.json, so it isn't affected |
