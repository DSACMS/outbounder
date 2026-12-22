# outbounder: Build Plan

This plan turns `docs/SPEC.md` (spec v3, agreed) into ordered chunks that Claude Code builds one at a time. The maintainer reviews and commits each chunk by hand. `CLAUDE.md` has the working agreement. `docs/LESSONS_LEARNED.md` collects the gotchas found along the way.

## 1. Chunk overview

Chunks 00–20 are built and committed. Their step-by-step details were removed from this plan when the tool was cut down to what the agent needs; `git log` and `git show` still have them. Section and decision numbers (§3–§5, D1–D18) are unchanged, so references to them in the code still work.

| Chunk | Title | Builds on | Milestone |
|---|---|---|---|
| 00–20 | Built: scaffold, contracts, git layer, rules, hygiene, code.json, history scans, decisions, remediation, local repos only, Tiers 1–4 | | M1–M4 |
| 21a | Secrets deduplicated by matched text (D19) and `redactedLine` (D20), so the skill has stable fingerprints and a safe way to judge false positives | 20 | |
| 21 | Docs and release readiness | 21a | **M5: ready to publish** |
| 22 | Outbound skill (in the **ospo-skills** repo) | 21 | |
| S1 | repo-scaffolder Appendix A changes (in the **repo-scaffolder** repo), then resync | 03 | any time before 21 |

**What was cut, and why.** The tool exists to support the outbound agent skill, so it keeps only what an agent can't do reliably on its own. These were removed: the `doctor` command and gitleaks installer, the `decide` command and then the decisions file (`decisions.yaml`, with its overrides, false positives and host decisions; a person records those calls in the checklist instead), the GitHub API client and token lookup (and with them `codejson.tags` and the `platform` snapshot), the side-by-side repolinter result, the rude-language and personal-email checks, the generated JSON Schema file, and the past-outbounds accuracy script.

**Every chunk is done when:**

- `npm run lint`, `npm run typecheck` and `npm test` all pass.
- From chunk 06 on, the good-fixture test still reports a clear result.
- No dependencies were added beyond the chunk's list without asking.
- No realistic secrets or PII appear as literals anywhere.
- If something important and non-obvious came up, it's in `docs/LESSONS_LEARNED.md`. Most chunks add nothing there.
- The handoff has been posted.

## 2. Decisions this plan adds to the spec

The spec doesn't settle these. The maintainer should confirm them before chunk 00 starts.

| # | Decision | Why |
|---|---|---|
| D1 | The npm package and the command are both named **`outbounder`**. | It matches the repo name, and it's free on npm (`outbound` is taken). codejson-core sets the precedent of an unscoped package published by `cmsopensource`. |
| D2 | The tool always works on a **temporary mirror clone** of the local repo. | This guarantees the CLI never writes to your repo. Uncommitted files are ignored automatically. |
| D3 | git and gitleaks run with **isolated git config**: no global or system config, plus fixed settings. | A user's personal git config (signing, URL rewrites, quoting) can't change results. |
| D4 | linguist-js always runs with **`offline: true`**. | Without it, linguist-js downloads fresh language data on every run, so results could change between runs. |
| D5 | The CMS gitleaks rules are renamed with a **`cms-` prefix** when merged into the config. | Two CMS rules share IDs with built-in gitleaks rules (`private-key`, `github-pat`). Without the prefix they would *replace* the stronger defaults instead of adding to them. |
| D6 | gitleaks runs with `--ignore-gitleaks-allow` and an empty ignore file. | Suppression comments and `.gitleaksignore` files in a repo can't hide anything from the tool. If any exist, they're reported as information. |
| D7 | A finding's fingerprint is built from its **location only**. It never includes a hash of the value. | A hash of a 9-digit SSN or a short password can be reversed by brute force. Fingerprints appear in the PR description. |
| D8 | A secret preview (its first 4 characters) is shown only for secrets **16 or more characters long**. | For short secrets, 4 characters gives away too much. |
| D9 | The first version checks **IPv4 addresses only**. | SPEC §5 lists IPv4 ranges. IPv6 is noted for later. |
| D10 | One **review folder**, `./outbounder-review/` by default, holds `tierN-checklist.md` and `report.json`. | Everything for one review sits in one place, and the user decides whether to commit it. |
| D11 | _Removed._ There's no decisions file. A person records overrides, false positives and host calls in the checklist. | The CLI reports what it finds; people's judgments live with the review, not in the tool. |
| D12 | A **`codejson.complete`** warning lists required code.json fields that are still blank. | The checklist's Tracking item asks for a *completed* code.json. |
| D13 | Checklist sections the tool doesn't check are **left exactly as they are** for a person to fill in. | Nothing is faked. The summary at the top lists which sections weren't checked. |
| D14 | Findings in files that may hold real data are marked **`sensitiveContent: true`**. | The agent uses this flag to know which files it must not open (SPEC §8). |
| D15 | `--tier` accepts **1–4**. Each tier has its own vendored repolinter.json and checklist. The CMS gitleaks rules are the same for every tier, and the sync script fails if they ever differ. Tier 0 and anything else exit 2. | Tier 0 is for private repos and has no outbound checklist. Tiers 2–4 were moved into the first version (chunks 19–20). |
| D16 | Tooling is **npm, Vitest, ESLint and Prettier**. CI runs on Linux and macOS. | These are standard choices, and the lint and format setup matches codejson-core. |
| D17 | Only **github.com** origins are recognized. Tier 2 repos are released to github.cms.gov, so for them `codejson.repository-url` is "Couldn't check" (a person notes it in the checklist). | GitHub Enterprise support would need its own origin parsing. It's on the "Later" list (§7). |
| D18 | `check` takes **only a local clone**. GitHub targets (`ORG/REPO`, `https://github.com/…`) were removed in chunk 18, and the GitHub API was removed after chunk 20. The tool never uses the network. | One kind of input to support and test. The person running the review already has the repo cloned (SPEC §3), and no token is ever needed to clone. |
| D19 | A secret matched by a built-in rule and a CMS rule is **one finding**, under the built-in rule. Matches are compared by gitleaks' `Match` (the whole matched text), not `Secret`. | One secret should be counted and rotated once. A CMS rule with a capture group and no `secretGroup` reports only that group as `Secret`, so the two rules' `Secret` values differ for the same key. |
| D20 | Each secret finding carries a **`redactedLine`**: its line with every value any rule matched on that line replaced by `[redacted]`. It's null when the secret isn't on that line, or when the file has a finding marked `sensitiveContent`. | The agent can suggest false positives without the value ever reaching the model (SPEC §8). Other matches are redacted too, because a line can hold PII or a second secret. |

**Known risk:** gitleaks is now "feature complete," and its author ships only security patches; the author has moved to a new project, Betterleaks. All gitleaks code lives in `src/tools/gitleaks.ts` and `src/history/gitleaks-*.ts`, so swapping it out later stays contained.

## 3. Technical foundation

### 3.1 Stack and dependencies

Pin exact versions. Use the version below where one is given. Otherwise pin the latest version at the time the chunk adds the dependency.

| Package | Purpose | Added in |
|---|---|---|
| commander | CLI parsing and help | 00 |
| typescript, @types/node, vitest, eslint, typescript-eslint, prettier | Development only | 00 |
| zod (v4, same major version as codejson-core) | Schemas for the report | 01 |
| picomatch | Glob matching for rule file patterns | 05 |
| mdast-util-from-markdown, mdast-util-gfm, micromark-extension-gfm, mdast-util-to-string | Markdown parsing | 04 |
| codejson-core **0.3.0** | code.json schema and validation (CMS profile) | 07 |
| linguist-js | Language detection (needs Node 26 or later; always `offline: true`) | 08 |
| tldts | Public Suffix List, bundled with each version | 12 |

**External binaries:** `git` is required. **gitleaks 8.30.1** is pinned. The tool finds it through `OUTBOUNDER_GITLEAKS`, then `PATH`, and never installs it.

### 3.2 Repository layout

```
CLAUDE.md
docs/SPEC.md  docs/BUILD_PLAN.md  docs/LESSONS_LEARNED.md
rules/                      # vendored + curated data (shipped in the npm package)
  SOURCE.json               # repo-scaffolder ref + sha + file hashes
  tier{1,2,3,4}/repolinter.json  # fully resolved (tier0 up to that tier), no "extends"
  tier{1,2,3,4}/checklist.md     # official checklist template for that tier
  cms-gitleaks.toml         # CMS rules from tier1 .github/.gitleaks.toml (same in every tier)
  public-hosts.txt  cloud-internal-hosts.txt
  internal-host-words.txt  sensitive-files.json
scripts/sync-rules.ts
src/
  cli/main.ts  cli/commands/check.ts
  core/{types,report,canonical,summary,sort,format}.ts
  run/tempdir.ts
  git/{exec,target,acquire,repo,snapshot}.ts
  rules/load.ts
  hygiene/{markdown,evaluate}.ts
  codejson/{validate,consistency,license,languages}.ts
  history/{coverage,index,finding,evaluate,gitleaks-config,gitleaks-run,pii,messages,hosts,inventory,metadata}.ts
  remediation/plan.ts
  render/{markers,checklist,report-writer,terminal}.ts
  tools/gitleaks.ts
test/
  helpers/{fixture-repo,fake-data,good-fixture}.ts
  golden/  planted/  (unit + integration tests mirroring src/)
```

### 3.3 How a `check` run works

1. **Parse arguments.** `--tier` is required and must be 1–4.
2. **Load the rules** for that tier from `rules/`.
3. **Mirror the local repo** into a temporary folder and record its facts: head commit, branch, refs and coverage.
4. **Run the hygiene, code.json and history modules** in parallel. If a module crashes, its checks become "Couldn't check" with an internal-error message.
5. **Build the report**, sort it and compute its fingerprint.
6. **Write the outputs:** `report.json`, then `tierN-checklist.md` (merged into any existing copy), then the terminal summary.
7. **Clean up** the temp folder, then exit with the matching code (§5.8).

### 3.4 Running git

`src/git/exec.ts` is the only way to run git. It does the following:

- **Spawns with argument arrays.** Never a shell string.
- **Isolates git config.** It sets these environment variables:
  - `GIT_CONFIG_NOSYSTEM=1`
  - `GIT_CONFIG_GLOBAL=<empty file in run temp dir>`
  - `GIT_TERMINAL_PROMPT=0`
  - `LC_ALL=C`
- **Adds fixed settings:** `-c core.quotepath=off -c color.ui=never -c core.autocrlf=false`.
- **Streams large output** with a line or record callback.
- **Keeps error messages clean.** They include git's stderr, but never its stdout.

**Temp folders** are created with mode 0700 under the OS temp dir, with the prefix `outbounder-`. They're removed on normal exit, on errors, and on SIGINT and SIGTERM.

## 4. Checklist mapping

The tool fills in only the parts of the tier's checklist (`rules/tierN/checklist.md`) listed below and leaves everything else untouched. Every tier's template has the same headings for these parts.

| Checklist heading (`###`) | Section id | What the tool fills | Chunk |
|---|---|---|---|
| (top of file, after `## Tier 1: One-Time Release`) | `summary` | Summary block: versions, commit, fingerprint, result, counts, blocking items, sections not checked | 06 |
| Prerequisites | `prerequisites` | Results: the tier reviewed vs. code.json's tier | 07 |
| Questions | `questions` | Results: evidence for each question, with "Answer: to be filled in by a person" | 15 |
| Code Analysis | `code-analysis` | Results: what secret scanning covered; a note that static analysis isn't run | 10 |
| Review Licensing | `licensing` | Results: the detected license, the LICENSE rule results, `codejson.license` | 07 |
| Review Commit History | `commit-history` | Results: coverage, all `history.*` checks, remediation | 09–15 |
| Review Repository Hygiene | `hygiene` | The **Review Content** block (ticked boxes, ✅/❌ table cells) plus Results | 06 |
| Review Project Metadata | `metadata` | Results: all `codejson.*` checks | 07–08 |
| Flipping the Switch → Tracking | `tracking` | Ticks "Add a completed code.json file" when `codejson.valid` passes | 07 |
| Benefits, Risks, Code Review, Repository Details, Additional Notes, Sign off, the rest of Flipping the Switch | none | Left untouched. Listed under "Not checked by this version" in the summary block. | n/a |
| Review OpenSSF Scorecard (Tier 4 only) | none (`openssf-scorecard` in `notCovered`) | Left untouched. Listed as not checked, for Tier 4 only. | 20 |

## 5. Data contracts

### 5.1 Statuses and levels

| Status (`status`) | Shown as | Meaning |
|---|---|---|
| `pass` | Pass | Checked; nothing wrong |
| `fail` | Fail | Checked; found a problem |
| `needs_person` | Needs a person | Found something a person has to look at or decide |
| `couldnt_check` | Couldn't check | A missing tool, missing access, missing history, or an internal error |

| Level (`level`) | Effect |
|---|---|
| `blocking` | Blocks the outbound unless the status is `pass` |
| `warning` | Shown, but never blocks |
| `info` | For information only; never blocks |

**"Clear"** means every blocking check has status `pass`. **"Blocked"** means at least one blocking check doesn't.

**Status precedence for a check with findings:** `fail` beats `needs_person`, which beats `couldnt_check`, which beats `pass`. A check with no unresolved findings is `couldnt_check` if its coverage was incomplete, and `pass` otherwise.

### 5.2 Check catalog

| ID | Section | Level | Not passing when | Chunk |
|---|---|---|---|---|
| `hygiene.<repolinter-rule-id>` | hygiene | `error` → blocking, `warning` → warning; `off` rules aren't evaluated | Fail: the file or section is missing, commented out, empty, or still has template text | 05 |
| `codejson.valid` | metadata | blocking | Fail: code.json is missing, can't be parsed, or fails the CMS schema | 07 |
| `codejson.complete` | metadata | warning | Fail: required fields are still blank | 07 |
| `codejson.tier` | metadata (also shown in Prerequisites) | blocking | Fail: `maturityModelTier` ≠ `--tier` | 07 |
| `codejson.license` | metadata (also shown in Licensing) | blocking | Fail: the license doesn't match the LICENSE file. Couldn't check: the LICENSE text isn't recognized | 07 |
| `codejson.repository-url` | metadata | blocking | Fail: `repositoryURL` ≠ the repo. Couldn't check: there's no GitHub origin | 07 |
| `codejson.usage-type` | metadata | blocking | Fail: an `exemptBy*` value is listed | 07 |
| `codejson.languages` | metadata | warning | Fail: a significant language is missing, or a listed language isn't detected | 08 |
| `history.full-history` | commit-history | blocking | Couldn't check: the clone is shallow or partial | 09 |
| `history.pull-request-refs` | commit-history | blocking | Couldn't check: the local copy has no old PR refs. For a repo that never had a pull request, a person notes that in the checklist | 09 |
| `history.secrets` | commit-history (also shown in Code Analysis) | blocking | Fail: any secret | 10 |
| `history.pii` | commit-history | blocking | Needs a person: a validated PII number | 11 |
| `history.internal-hosts` | commit-history | blocking | Needs a person: a flagged host. Fail: a host a person marked internal | 12 |
| `history.sensitive-files` | commit-history | blocking | Fail: a credential-type file was ever committed | 13 |
| `history.data-files` | commit-history | blocking | Needs a person: a data file, or a CSV with personal-data columns | 13 |
| `history.suppressions` | commit-history | info | Needs a person: gitleaks suppressions found (they don't affect this tool's scan) | 13 |

**History content checks and coverage.** These are the history checks other than the two coverage checks. If they find nothing, they show `couldnt_check` when either coverage check isn't `pass`. Checks that depend on gitleaks show `couldnt_check` when gitleaks is missing, unless another pass already produced findings.

### 5.3 Finding model

Every finding records these fields:

- **id:** `F0001`, `F0002`, … assigned after sorting
- **check**
- **rule:** the gitleaks rule ID or the tool's own rule ID
- **path**
- **line:** null if it doesn't apply
- **commit:** the introducing commit
- **location:** `head`, `history_only` or `pr_ref_only`
- **preview:** null except for secrets (§5.4)
- **sensitiveContent:** boolean
- **host:** for host findings only
- **redactedLine:** for secrets only (§5.4)
- **fingerprint**

How `location` is decided:

- **`pr_ref_only`:** the commit is reachable only from PR refs.
- **`head`:** the path exists at HEAD and still contains the matched value. The comparison happens in memory only.
- **`history_only`:** anything else.

**Fingerprint:** `<check>:<rule>:<path>:<commit first 12>:<line or 0>`. Data-file and sensitive-file findings use `0` for the line.

**Deduplication.** One rule keeps one match per line. For secrets, matches of different rules with the same matched text on a line become one finding, under the built-in rule (D19). So a secret's fingerprint names the built-in rule, such as `github-pat`, never its `cms-` twin.

**Sort order:** check, then path, then line, then commit, then rule, all by code point.

### 5.4 Redaction

| Finding type | What the outputs show |
|---|---|
| Secret | Its first 4 characters plus "…" if the secret is 16 or more characters long; otherwise just "…". In `report.json` only, also `redactedLine` (below) |
| PII number | The type and location only |
| Data file | The path, and for CSVs, the column names only |
| Host or IP | The value itself (a reviewer needs it to decide) |

**`redactedLine`** (D20) is built in memory from the line at that commit:

- Every `Secret` and `Match` of every gitleaks match on that line, from any rule, is replaced by `[redacted]`. Overlapping matches are replaced as one, so no part of either survives. `Match` matters: for some CMS rules `Secret` is only a prefix of the key.
- A long line keeps at most 120 characters on each side of the first `[redacted]`, cut after redacting, never before.
- It's null when the secret isn't found on the line (such as a key that spans lines), and for any path that has a `sensitiveContent` finding, since the rest of that line could be real data no rule matched.
- It never appears in the checklist or the terminal.

Raw values exist only in memory during a run. The `Finding` object never holds them. gitleaks' report file lives inside the run's 0700 temp folder next to the mirror, which already holds the same data. It's deleted right after parsing.

### 5.5 `report.json` (schema `outbounder-report/v1`)

Every object's keys are written sorted, with 2-space indent and a trailing newline.

```json
{
  "schema": "outbounder-report/v1",
  "tool": { "name": "outbounder", "version": "0.1.0" },
  "versions": {
    "rules": "repo-scaffolder@1a2b3c4d5e6f",
    "gitleaks": "8.30.1", "gitleaksPinned": true,
    "codejsonCore": "0.3.0", "linguist": "x.y.z",
    "publicSuffixList": "tldts x.y.z"
  },
  "subject": { "repo": "github.com/DSACMS/example", "head": "<40 hex>", "branch": "main", "tier": 1 },
  "coverage": { "commits": 1284, "branches": 24, "tags": 3, "pullRequestRefs": 12, "fullHistory": true },
  "summary": { "result": "blocked", "blocking": 2, "pass": 41, "fail": 3, "needsPerson": 2, "couldntCheck": 0 },
  "checks": [{
    "id": "hygiene.readme-contains-core-team", "section": "hygiene",
    "title": "README has a Core Team section", "level": "blocking", "status": "fail",
    "message": "The Core Team section is inside a comment, so readers can't see it.",
    "findings": [],
    "fix": { "summary": "…", "steps": ["…"], "file": "README.md", "snippet": "## Core Team\n…" }
  }],
  "findings": [{
    "id": "F0001", "check": "history.secrets", "rule": "aws-access-token",
    "path": "deploy/settings.py", "line": 3, "commit": "<40 hex>", "location": "history_only",
    "preview": "AKIA…", "sensitiveContent": false, "host": null,
    "redactedLine": "AWS_KEY_ID = \"[redacted]\"",
    "fingerprint": "history.secrets:aws-access-token:deploy/settings.py:a1b2c3d4e5f6:3"
  }],
  "hosts": { "flagged": [{ "host": "buildserver", "occurrences": 3, "reason": "single-word hostname" }],
             "skim": [{ "host": "data.cms.gov", "occurrences": 4 }], "ignored": 37 },
  "remediation": null,
  "notCovered": ["benefits", "risks", "code-review", "repository-details", "additional-notes", "sign-off", "flipping-the-switch"],
  "fingerprint": "sha256:<hex>"
}
```

**Rules for this file:**

- **Fingerprint:** sha256 of the canonical JSON (recursively sorted keys, no whitespace) of the whole report except the `fingerprint` field.
- **`subject.repo`:** `null` when there's no GitHub origin. Never use a local path.
- **Absent fields:** use `null`, never omit them.
- **Contract:** the zod schema in `src/core/report.ts` is the source of truth.

### 5.6 `decisions.yaml` (removed)

There's no decisions file. The tool doesn't apply overrides, false positives or host decisions; a person records those calls in the checklist. The section number is kept so references to §5.7 and §5.8 still work.

### 5.7 `tierN-checklist.md` rendering

- **File name.** `tierN-checklist.md`, for the tier being reviewed. Each tier has its own file because a rerun keeps everything outside the markers, and that text differs between tiers.

- **Markers.** Every block the tool owns is wrapped in `<!-- outbounder:begin ID -->` … `<!-- outbounder:end ID -->`. The IDs are the section ids from §4 plus `review-content`.
- **Results blocks.** They replace the `_Insert Review Here_` line under that section's `#### Results`, but only for sections in §4.
- **Review Content block.** It replaces the body of `#### Review Content`, up to the next `####` heading, with the same text, transformed:
  - `- [ ] **FILE**` is ticked if that file's existence rule passes.
  - The last cell of each table row is filled with ✅, ❌, or "—" when no rule matches. Each row label is matched against that file's section rules using each rule's `content` pattern.
- **Inside a Results block.** Checks are grouped as Blocking, Warnings, For your information, then Passed. Each non-passing check shows its message and fix steps, and its snippet in a ```` ```markdown ```` fence.
- **Re-rendering.** If `<out>/tierN-checklist.md` already exists, only the marker blocks are replaced, and everything else is kept as is.
  - **Missing markers:** if a marker is missing from the file, the tool warns in the terminal and leaves that spot alone.
  - **No markers at all:** if the file has no markers, the tool writes `tierN-checklist.outbounder.md` instead and warns.
  - **Another tier's checklist:** if the file's `## Tier N:` heading names another tier, the tool also writes `tierN-checklist.outbounder.md` instead and warns.
- **Formatting.** Numbers are formatted with en-US and dates are never shown. Commits are shown as 12-character prefixes.

### 5.8 Command line and exit codes

```
outbounder check <target> --tier <n> [--out <dir>] [--allow-partial]
outbounder --version | --help
```

**Targets.** `<target>` is a folder on this computer that holds a git repo (D18). The tool checks the commit that's checked out. Anything else exits 2. For `ORG/REPO` or a GitHub URL, the message says to clone the repo and fetch its old pull requests first.

| Exit code | Meaning |
|---|---|
| 0 | Clear |
| 1 | Blocked |
| 2 | Couldn't run: bad arguments, an unsupported tier, git missing, the target isn't a local git repo, or a shallow or partial clone without `--allow-partial` |

---

## 6. Chunks

Each chunk lists what to build, which tests to write, and how to know it's done. File names are guidance; keep the layout in §3.2.

### Chunk 21: Docs and release readiness (Milestone 5)

**Goal:** ready for the maintainer to publish.

**Build:**
- **README check.** The README is already written for the finished tool. Check every section against what was actually built and fix any drift (keep the template's policy text as is). It should cover:
  - **Installing:** `npm install -g outbounder` or `npx outbounder`.
  - **Running:** `outbounder check` on a local clone, any tier from 1 to 4. Explain how to clone and fetch old pull requests first.
  - **What you get back:** the outputs and the statuses.
  - **Setup:** installing git and gitleaks.
  - **How it works:** it's read-only, works on a temp mirror, and gives the same result for everyone.
  - **Limits:** what this version doesn't check yet.
- **`docs/REPORT.md`:** the `report.json` contract for agents. It covers each field, the statuses, `sensitiveContent`, fix objects, and the promise that the v1 schema follows semver.
- **`package.json` for publishing:**
  - `files`: dist, rules, README, LICENSE
  - `prepublishOnly`: lint, typecheck, test, build
  - `repository`, `homepage` and `keywords`
- **Package check:** `npm pack`, install the tarball into a temp folder, and run `outbounder --version` and a check against a fixture. Make this a test behind `OUTBOUNDER_PACK_TEST=1`.
- **`CHANGELOG.md`:** an entry for 0.1.0.
- **Smoke test:** run `outbounder check . --tier 1` on this repo and paste the summary into the handoff. Don't commit the output.
- **Lessons learned:** read through `docs/LESSONS_LEARNED.md`. Mark entries that are now fixed or no longer apply, and propose plan or spec changes for any that still matter.

**Commit:** `chunk 21: docs and release readiness`

### Chunk 22: Outbound skill (in a clone of DSACMS/ospo-skills)

**Goal:** the agent layer from SPEC §2, §3 and §8. The CLI is the source of truth. The skill fixes what it can, adds AI review on top of the CLI's results, and stops to ask a person at every critical point. The same chunk-and-review rule applies in that repo.

**Build:**
- **Where it goes:** `skills/outbound/SKILL.md`, plus `references/` files, following that repo's README conventions: frontmatter with only `name` and `description`, a short SKILL.md, and detail in references.
  - **Note in the handoff:** `main` currently has an empty placeholder at `outbounding/SKILLS.md`, while the README describes `skills/outbound/`. Follow the README.
- **Workflow:**
  1. Check that git and gitleaks are installed. Run the CLI from the npm package, or from a local build until it's published. A person gives the tier; the skill never picks it.
  2. Read `report.json` **before reading anything in the repo**, and build the do-not-read list (below).
  3. Stop at any hard stop (below) that applies before going on.
  4. Fix problems by check type. Hygiene and code.json fixes use each check's `fix` (`file`, `snippet`). Template text in a snippet is filled in only with facts found in the repo; anything else stays a placeholder for a person.
  5. Do the AI review (below).
  6. Open one pull request with **one commit per checklist section**, each with the trailer `Outbound-Agent: ospo-skills/outbound`.
  7. Rerun the CLI after each round, until the result is clear or only people steps remain.
  8. Put the final `tierN-checklist.md` in the PR description. If it's over 60,000 characters, use the summary block and attach the file.
  9. End with "ready for a person": a list of what's left for people, by check ID and finding fingerprint. The skill never declares the outbound done.
- **Do-not-read list.** Built from `report.json` before the agent opens any repo file:
  - every path with a `sensitiveContent: true` finding, at any commit, always;
  - every path with a `history.secrets` finding at `location: "head"`, until a person confirms the secret was rotated and removed.
  
  Code review, code analysis and fixes all skip these files. The agent never runs a command that prints their contents.
- **Hard stops.** These come from report fields, not from the model's judgment. The skill can always ask more often.
  - a `remediation` step of kind `rotate`: a person confirms rotation before any secret is removed;
  - any `history.secrets` finding at `head`, before the agent touches that file;
  - any check with status `needs_person` (such as deciding on each flagged host);
  - any check with status `couldnt_check`, or `versions.gitleaksPinned: false`, or `coverage.fullHistory: false`;
  - `remediation.history` of `clean_up` or `fresh_history`: the agent prepares it on a local copy and checks it with the CLI; a person pushes;
  - any fact the agent can't find in the repo, such as team members, contacts, FISMA level or contract numbers.
- **AI review.** Every result is a suggestion for a person, never a status.
  - **False positives:** the agent suggests whether a secret is a test value or a false alarm using only `redactedLine`, `path`, `rule`, `commit` and `location`. A `null` `redactedLine` means ask a person; never open the file to look.
  - **Code analysis:** run a real static analysis tool, such as CodeQL or Semgrep, and have the AI explain and triage its results. An AI read of the code alone doesn't count as code analysis.
  - **Code review:** review the code for anything a reviewer should know before release, skipping the do-not-read list.
- **Recording.** AI suggestions go in the checklist outside the `outbounder:begin`/`outbounder:end` markers, labeled as AI suggestions, so reruns keep them. A person accepts or rejects each one, with a reason and their name; an accepted one is the override SPEC §3 describes. The agent never changes anything inside the markers.
- **Tracking findings.** Use `fingerprint` across reruns, never the `F0001` IDs (they change), and never match on message text (it can change in any release).
- **Hard rules from SPEC §8:**
  - Never open findings marked `sensitiveContent: true`.
  - Never make a person's call: overrides, false positives and whether a host is internal are recorded in the checklist by a person.
  - Never make up facts; leave placeholders.
  - Never force-push, change repo settings or make the repo public.
  - Remove secrets only after a person confirms the key was rotated.
  - Run history cleanup only on a local copy, and verify it with the CLI before handing it to a person.
- **Open question for CMS, not the skill:** `report.json` lists hostnames, including internal ones (`hosts`), and the agent reading it sends them to the model provider. Whether that's acceptable is a data-handling decision; the skill should name it in its README.

**Commit (in ospo-skills):** `chunk 22: outbound skill`

### Side task S1: repo-scaffolder Appendix A (in a clone of DSACMS/repo-scaffolder)

Do this any time after chunk 03 and before chunk 21.

1. **Make the SPEC Appendix A changes** as one chunk:
   - Tier 1 `repolinter.json`.
   - The Tier 1 checklist text.
   - Remove `repolinter.json` and `repoHygieneCheck.yml` from the tier templates.
   - **Also recommended** (raised in the first spec, not in v3): add `[extend] useDefault = true` to the template `.github/.gitleaks.toml` files, so teams' own gitleaks workflows keep the built-in rules.
2. **Merge.** The maintainer reviews, commits and opens the PR there.
3. **Resync this repo.** Once merged, run `npm run sync-rules -- --ref <merged sha>` here (it refreshes all four tiers, since Tiers 2–4 extend Tier 1), refresh the golden files with `UPDATE_GOLDEN=1 npm test`, and hand off.

**Commit (here):** `chunk S1: resync rules after repo-scaffolder update`

---

## 7. Later (not in this plan)

These come from SPEC §11 and the decisions above:

- the answers file for benefits, risks and sign-off
- licensing details and dependency scanning
- GitHub Enterprise (github.cms.gov) origins, for Tier 2 repos (D17)
- checks after going public, including the Tier 4 OpenSSF Scorecard section
- a GitHub Action
- IPv6
- a possible move from gitleaks to Betterleaks
