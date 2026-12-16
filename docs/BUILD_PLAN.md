# outbounder: Build Plan

This plan turns `docs/SPEC.md` (spec v3, agreed) into ordered chunks that Claude Code builds one at a time. The maintainer reviews and commits each chunk by hand. `CLAUDE.md` has the working agreement. `docs/LESSONS_LEARNED.md` collects the gotchas found along the way.

## 1. Chunk overview

| Chunk | Title | Builds on | Milestone |
|---|---|---|---|
| 00 | Project scaffold | none | |
| 01 | Result model, report schema, fingerprint | 00 | |
| 02 | Git layer and repo acquisition | 01 | |
| 03 | Vendored tier rules and checklist template | 01 | |
| 04 | Markdown section analyzer | 00 | |
| 05 | Hygiene checks | 02, 03, 04 | |
| 06 | Outputs and the `check` command | 05 | **M1: hygiene usable on real repos** |
| 07 | code.json validation and core consistency | 06 | |
| 08 | GitHub API, languages, tags | 07 | **M2: SPEC §4 complete** |
| 09 | History foundations: coverage, commit index, findings | 08 | |
| 10 | Secrets with gitleaks | 09 | |
| 11 | PII numbers and rude language | 10 | |
| 12 | Internal URLs and IP addresses | 10 | |
| 13 | File inventory, data files, emails, suppressions | 09 | **M3: SPEC §5 detections complete** |
| 14 | Decisions file and `outbounder decide` | 13 | |
| 15 | Remediation plan and remaining Results sections | 14 | **M4: feature-complete per SPEC** |
| 16 | `doctor` and gitleaks install | 10 | |
| 17 | Accuracy and determinism suite | 15, 16 | |
| 18 | Local repos only | 17 | |
| 19 | Vendored rules for Tiers 2–4 | 18 | |
| 20 | Check against Tiers 2–4 | 19 | |
| 21 | Docs and release readiness | 20 | **M5: ready to publish** |
| 22 | Outbound skill (in the **ospo-skills** repo) | 21 | |
| S1 | repo-scaffolder Appendix A changes (in the **repo-scaffolder** repo), then resync | 03 | any time before 21 |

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
| D10 | One **review folder**, `./outbounder-review/` by default, holds `checklist.md`, `report.json` and `decisions.yaml`. | Everything for one review sits in one place, and the user decides whether to commit it. |
| D11 | An `outbounder decide` command records decisions. Its `--suggest` flag writes unconfirmed entries for agents. | SPEC §8 says the agent can suggest a decision but only a person can confirm it. |
| D12 | A **`codejson.complete`** warning lists required code.json fields that are still blank. | The checklist's Tracking item asks for a *completed* code.json. |
| D13 | Checklist sections the tool doesn't check are **left exactly as they are** for a person to fill in. | Nothing is faked. The summary at the top lists which sections weren't checked. |
| D14 | Findings in files that may hold real data are marked **`sensitiveContent: true`**. | The agent uses this flag to know which files it must not open (SPEC §8). |
| D15 | `--tier` accepts **1–4**. Each tier has its own vendored repolinter.json and checklist. The CMS gitleaks rules are the same for every tier, and the sync script fails if they ever differ. Tier 0 and anything else exit 2. | Tier 0 is for private repos and has no outbound checklist. Tiers 2–4 were moved into the first version (chunks 19–20). |
| D16 | Tooling is **npm, Vitest, ESLint and Prettier**. CI runs on Linux and macOS. | These are standard choices, and the lint and format setup matches codejson-core. |
| D17 | Only **github.com** origins are recognized. Tier 2 repos are released to github.cms.gov, so for them `codejson.repository-url` is "Couldn't check" (a person overrides it) and the platform snapshot is unavailable. | GitHub Enterprise support would need its own origin parsing, token lookup and API base URL. It's on the "Later" list (§7). |
| D18 | `check` takes **only a local clone**. GitHub targets (`ORG/REPO`, `https://github.com/…`) were removed in chunk 18. The GitHub API is still used for a local repo's github.com origin (topics and pull request count), and it's allowed to be unavailable. | One kind of input to support and test. The person running the review already has the repo cloned (SPEC §3), and no token is ever needed to clone. |

**Known risk:** gitleaks is now "feature complete," and its author ships only security patches; the author has moved to a new project, Betterleaks. All gitleaks code lives in `src/tools/gitleaks.ts` and `src/history/gitleaks-*.ts`, so swapping it out later stays contained.

## 3. Technical foundation

### 3.1 Stack and dependencies

Pin exact versions. Use the version below where one is given. Otherwise pin the latest version at the time the chunk adds the dependency.

| Package | Purpose | Added in |
|---|---|---|
| commander | CLI parsing and help | 00 |
| typescript, @types/node, vitest, eslint, typescript-eslint, prettier | Development only | 00 |
| zod (v4, same major version as codejson-core) | Schemas for the report and decisions | 01 |
| picomatch | Glob matching for rule file patterns | 05 |
| mdast-util-from-markdown, mdast-util-gfm, micromark-extension-gfm, mdast-util-to-string | Markdown parsing | 04 |
| codejson-core **0.3.0** | code.json schema and validation (CMS profile) | 07 |
| linguist-js | Language detection (needs Node 26 or later; always `offline: true`) | 08 |
| tldts | Public Suffix List, bundled with each version | 12 |
| ipaddr.js | IP range classification | 12 |
| yaml | Decisions file, keeping comments | 14 |

**External binaries:** `git` is required. **gitleaks 8.30.1** is pinned; `doctor` can install it (chunk 16).

### 3.2 Repository layout

```
CLAUDE.md
docs/SPEC.md  docs/BUILD_PLAN.md  docs/LESSONS_LEARNED.md
rules/                      # vendored + curated data (shipped in the npm package)
  SOURCE.json               # repo-scaffolder ref + sha + file hashes
  tier{1,2,3,4}/repolinter.json  # fully resolved (tier0 up to that tier), no "extends"
  tier{1,2,3,4}/checklist.md     # official checklist template for that tier
  cms-gitleaks.toml         # CMS rules from tier1 .github/.gitleaks.toml (same in every tier)
  impolite-words.txt  public-hosts.txt  cloud-internal-hosts.txt
  internal-host-words.txt  sensitive-files.json
schema/report.schema.json   # generated from the zod schema
scripts/sync-rules.ts  scripts/gen-report-schema.ts  scripts/accuracy-run.ts
src/
  cli/main.ts  cli/commands/{check,decide,doctor}.ts
  core/{types,report,canonical,summary,sort,format}.ts
  run/tempdir.ts
  git/{exec,target,acquire,repo,snapshot}.ts
  github/{token,client}.ts
  rules/load.ts
  hygiene/{markdown,evaluate}.ts
  codejson/{validate,consistency,license,languages}.ts
  history/{coverage,index,finding,evaluate,gitleaks-config,gitleaks-run,pii,impolite,hosts,inventory,metadata}.ts
  decisions/{schema,load,apply,write}.ts
  remediation/plan.ts
  render/{markers,checklist,report-writer,terminal}.ts
  tools/{gitleaks,install}.ts
test/
  helpers/{fixture-repo,fake-data,good-fixture,fake-github}.ts
  golden/  planted/  (unit + integration tests mirroring src/)
```

### 3.3 How a `check` run works

1. **Parse arguments.** `--tier` is required and must be 1–4.
2. **Load the rules** for that tier from `rules/`.
3. **Load the decisions file.** If it's invalid, exit with code 3.
4. **Mirror the local repo** into a temporary folder and record its facts: head commit, branch, refs and coverage.
5. **Take a platform snapshot** through the GitHub client (topics and pull request count) when the origin is on github.com. This happens once, and it's allowed to be unavailable.
6. **Run the hygiene, code.json and history modules** in parallel. If a module crashes, its checks become "Couldn't check" with an internal-error message.
7. **Apply the decisions** (§5.6).
8. **Build the report**, sort it and compute its fingerprint.
9. **Write the outputs:** `report.json`, then `checklist.md` (merged into any existing copy), then the terminal summary.
10. **Clean up** the temp folder, then exit with the matching code (§5.8).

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

**Token handling for GitHub clones.** _Removed in chunk 18 (D18): the tool no longer clones from GitHub, and the token is used only for API requests._ Until then, the token is passed through environment config:

- `GIT_CONFIG_COUNT=1`
- `GIT_CONFIG_KEY_0=http.extraHeader`
- `GIT_CONFIG_VALUE_0=Authorization: Basic base64(x-access-token:<token>)`

The token must never appear in the command arguments or in a URL.

**Temp folders** are created with mode 0700 under the OS temp dir, with the prefix `outbounder-`. They're removed on normal exit, on errors, and on SIGINT and SIGTERM.

## 4. Checklist mapping

The tool fills in only the parts of the tier's checklist (`rules/tierN/checklist.md`) listed below and leaves everything else untouched. Every tier's template has the same headings for these parts.

| Checklist heading (`###`) | Section id | What the tool fills | Chunk |
|---|---|---|---|
| (top of file, after `## Tier 1: One-Time Release`) | `summary` | Summary block: versions, commit, fingerprint, result, counts, blocking items, sections not checked, overrides | 06, 14 |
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
| `codejson.tags` | metadata | warning | Fail: a GitHub topic is missing from tags. Couldn't check: the API is unavailable | 08 |
| `history.full-history` | commit-history | blocking | Couldn't check: the clone is shallow or partial | 09 |
| `history.pull-request-refs` | commit-history | blocking | Couldn't check: old PR refs are missing | 09 |
| `history.secrets` | commit-history (also shown in Code Analysis) | blocking | Fail: any unresolved secret | 10 |
| `history.pii` | commit-history | blocking | Needs a person: a validated PII number | 11 |
| `history.impolite` | commit-history | warning | Needs a person: a word-list match | 11 |
| `history.internal-hosts` | commit-history | blocking | Needs a person: a flagged host. Fail: a host a person marked internal | 12 |
| `history.sensitive-files` | commit-history | blocking | Fail: a credential-type file was ever committed | 13 |
| `history.data-files` | commit-history | blocking | Needs a person: a data file, or a CSV with personal-data columns | 13 |
| `history.emails` | commit-history | info | Needs a person: non-.gov email addresses become public | 13 |
| `history.suppressions` | commit-history | info | Needs a person: gitleaks suppressions found (they don't affect this tool's scan) | 13 |

**History content checks and coverage.** These are the history checks other than the two coverage checks. If they find no unresolved findings, they show `couldnt_check` when either coverage check isn't `pass` after decisions are applied. Checks that depend on gitleaks show `couldnt_check` when gitleaks is missing, unless another pass already produced findings.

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
- **fingerprint**
- **dismissed:** null, or the decision that dismissed it

How `location` is decided:

- **`pr_ref_only`:** the commit is reachable only from PR refs.
- **`head`:** the path exists at HEAD and still contains the matched value. The comparison happens in memory only.
- **`history_only`:** anything else.

**Fingerprint:** `<check>:<rule>:<path>:<commit first 12>:<line or 0>`. Data-file and sensitive-file findings use `0` for the line. Host decisions match on the host name instead of the fingerprint.

**Sort order:** check, then path, then line, then commit, then rule, all by code point.

### 5.4 Redaction

| Finding type | What the outputs show |
|---|---|
| Secret | Its first 4 characters plus "…" if the secret is 16 or more characters long; otherwise just "…" |
| PII number | The type and location only |
| Data file | The path, and for CSVs, the column names only |
| Host, IP or email | The value itself (a reviewer needs it to decide) |
| Rude word | The matched word |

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
    "publicSuffixList": "tldts x.y.z", "impoliteWords": "1"
  },
  "subject": { "repo": "github.com/DSACMS/example", "head": "<40 hex>", "branch": "main", "tier": 1 },
  "coverage": { "commits": 1284, "branches": 24, "tags": 3, "pullRequestRefs": 12, "fullHistory": true },
  "platform": { "available": true, "reason": null, "topics": ["cms"], "pullRequests": 12 },
  "inputs": { "decisions": "sha256:<hex>" },
  "summary": { "result": "blocked", "blocking": 2, "pass": 41, "fail": 3, "needsPerson": 2, "couldntCheck": 0 },
  "checks": [{
    "id": "hygiene.readme-contains-core-team", "section": "hygiene",
    "title": "README has a Core Team section", "level": "blocking", "status": "fail",
    "message": "The Core Team section is inside a comment, so readers can't see it.",
    "findings": [],
    "fix": { "summary": "…", "steps": ["…"], "file": "README.md", "snippet": "## Core Team\n…" },
    "legacy": { "verdict": "pass" },
    "override": null
  }],
  "findings": [{
    "id": "F0001", "check": "history.secrets", "rule": "aws-access-token",
    "path": "deploy/old.env", "line": 3, "commit": "<40 hex>", "location": "history_only",
    "preview": "AKIA…", "sensitiveContent": false, "host": null,
    "fingerprint": "history.secrets:aws-access-token:deploy/old.env:a1b2c3d4e5f6:3",
    "dismissed": null
  }],
  "hosts": { "flagged": [{ "host": "buildserver", "occurrences": 3, "reason": "single-word hostname" }],
             "skim": [{ "host": "data.cms.gov", "occurrences": 4 }], "ignored": 37 },
  "remediation": null,
  "decisions": { "applied": [], "suggested": [], "stale": [] },
  "notCovered": ["benefits", "risks", "code-review", "repository-details", "additional-notes", "sign-off", "flipping-the-switch"],
  "fingerprint": "sha256:<hex>"
}
```

**Rules for this file:**

- **Fingerprint:** sha256 of the canonical JSON (recursively sorted keys, no whitespace) of the whole report except the `fingerprint` field.
- **`subject.repo`:** `null` when there's no GitHub origin. Never use a local path.
- **Absent fields:** use `null`, never omit them.
- **Contract:** the zod schema in `src/core/report.ts` is the source of truth. `schema/report.schema.json` is generated from it, and a test fails if the committed copy drifts.

### 5.6 `decisions.yaml`

Default location: `<out>/decisions.yaml`. Override it with `--decisions <path>`.

```yaml
version: 1
false_positives:
  - finding: "history.secrets:generic-api-key:test/fixtures/config.ts:9f86d081884c:12"
    reason: "Dummy value used in unit tests"
    by: "Jane Doe"
    confirmed: true
  - rule: generic-api-key          # alternative: match by rule + path glob
    path: "test/fixtures/**"
    reason: "All fixtures use fake keys"
    by: "Jane Doe"
    confirmed: true
hosts:
  - host: buildserver
    decision: internal              # internal | public
    reason: "Old Jenkins box"
    by: "Jane Doe"
    confirmed: true
overrides:
  - check: codejson.repository-url
    status: pass                    # pass | fail
    reason: "Repo moves to DSACMS at outbound; code.json already has the new URL"
    by: "Jane Doe"
    confirmed: false                # written by an agent with --suggest; not applied
```

Decisions are applied in this order:

1. Overrides on `history.full-history` and `history.pull-request-refs`.
2. History content statuses are computed.
3. False positives dismiss matching findings.
4. Host decisions: `public` dismisses all of that host's findings; `internal` turns them into `fail`.
5. All other overrides.

**Confirmed vs. suggested.** Only entries with `confirmed: true` are applied. Unconfirmed entries are listed as "Suggested, waiting for a person to confirm."

**Stale decisions.** A confirmed decision that matches nothing is reported as stale.

**What an override records.** It keeps `originalStatus` and shows "Pass (overridden by NAME: REASON)."

### 5.7 `checklist.md` rendering

- **Markers.** Every block the tool owns is wrapped in `<!-- outbounder:begin ID -->` … `<!-- outbounder:end ID -->`. The IDs are the section ids from §4 plus `review-content`.
- **Results blocks.** They replace the `_Insert Review Here_` line under that section's `#### Results`, but only for sections in §4.
- **Review Content block.** It replaces the body of `#### Review Content`, up to the next `####` heading, with the same text, transformed:
  - `- [ ] **FILE**` is ticked if that file's existence rule passes.
  - The last cell of each table row is filled with ✅, ❌, or "—" when no rule matches. Each row label is matched against that file's section rules using each rule's `content` pattern.
- **Inside a Results block.** Checks are grouped as Blocking, Warnings, For your information, then Passed. Each non-passing check shows its message and fix steps, and its snippet in a ```` ```markdown ```` fence. During rollout, hygiene checks also show "repolinter said: Pass/Fail."
- **Re-rendering.** If `<out>/checklist.md` already exists, only the marker blocks are replaced, and everything else is kept as is.
  - **Missing markers:** if a marker is missing from the file, the tool warns in the terminal and leaves that spot alone.
  - **No markers at all:** if the file has no markers, the tool writes `checklist.outbounder.md` instead and warns.
- **Formatting.** Numbers are formatted with en-US and dates are never shown. Commits are shown as 12-character prefixes.

### 5.8 Command line and exit codes

```
outbounder check <target> --tier <n> [--out <dir>] [--decisions <file>] [--allow-partial]
outbounder decide false-positive <fingerprint> | --rule <id> --path <glob>  --reason <text> --by <name> [--suggest] [--decisions <file>]
outbounder decide host <host> --public|--internal  --reason <text> --by <name> [--suggest] [--decisions <file>]
outbounder decide override <check-id> --status pass|fail  --reason <text> --by <name> [--suggest] [--decisions <file>]
outbounder doctor [--install-gitleaks]
outbounder --version | --help
```

**Targets.** `<target>` is a folder on this computer that holds a git repo (D18). The tool checks the commit that's checked out. Anything else exits 2. For `ORG/REPO` or a GitHub URL, the message says to clone the repo and fetch its old pull requests first.

| Exit code | Meaning |
|---|---|
| 0 | Clear |
| 1 | Blocked |
| 2 | Couldn't run: bad arguments, an unsupported tier, git missing, the target isn't a local git repo, or a shallow or partial clone without `--allow-partial` |
| 3 | The decisions file is invalid |

---

## 6. Chunks

Each chunk lists what to build, which tests to write, and how to know it's done. File names are guidance; keep the layout in §3.2.

### Chunk 00: Project scaffold

**Goal:** a working, empty TypeScript CLI package.

**Build:**
- **`package.json`:**
  - `name: "outbounder"`, `version: "0.0.0"`, `type: "module"`, `license: "CC0-1.0"`
  - `engines.node: ">=26"`
  - `bin: { "outbounder": "dist/cli/main.js" }`
  - the scripts listed in CLAUDE.md (stub `sync-rules` and `gen-schema` until their chunks)
- **TypeScript config:**
  - `tsconfig.json`: strict, `module`/`moduleResolution: nodenext`, `target: es2024`, `rootDir: src`, `outDir: dist`, `verbatimModuleSyntax`, `erasableSyntaxOnly`
  - `tsconfig.check.json`: typechecks `src`, `test` and `scripts`
- **Lint, format and test config:** ESLint flat config with typescript-eslint, Prettier config, Vitest config.
- **`src/cli/main.ts`:**
  - `outbounder --version` reads the version from package.json.
  - A `check <target>` command with `--tier` (required) validates its arguments only. A missing `--tier` exits 2 with "Add --tier. This version supports Tier 1." Tier ≠ 1 exits 2 with "Tier N isn't supported yet. This version supports Tier 1." A valid call prints "Checks aren't built yet." and exits 2.
- **Repo files:**
  - `.gitignore`: `node_modules/`, `dist/`, `coverage/`, `outbounder-review/`
  - `.nvmrc`: `26`
- **CI:** `.github/workflows/ci.yml` runs `npm ci`, lint, typecheck, test and build on Node 26, on ubuntu-latest and macos-latest.
- **Don't** create README, LICENSE or community files. The maintainer scaffolds those from the DSACMS template.

**Tests:** `--version` output; `--tier` missing; `--tier 2`; `--tier 1` stub message.

**Done when:** `npm ci && npm run lint && npm run typecheck && npm test && npm run build && node dist/cli/main.js --version` all succeed.

**Commit:** `chunk 00: project scaffold`

### Chunk 01: Result model, report schema, fingerprint

**Goal:** the shared types and report contract that every later chunk fills in.

**Build:**
- `src/core/types.ts`: `Status`, `Level`, `SectionId`, `CheckResult`, `Finding`, `Fix`, `Override`, `Coverage`, `PlatformSnapshot`.
- `src/core/report.ts`: the zod schema for §5.5, plus `buildReport()`, which sorts checks and findings and assigns finding IDs.
- `src/core/canonical.ts`: canonical JSON, `sha256Hex`, and `fingerprintReport()`.
- `src/core/summary.ts`: `summarize()`, `isClear()` and `exitCodeFor()`, following §5.1 and §5.8.
- `src/core/sort.ts` (`compareCodePoints`, check order by section order then ID) and `src/core/format.ts` (`formatCount()` using en-US).
- `scripts/gen-report-schema.ts`: writes `schema/report.schema.json` with `z.toJSONSchema`. Wire it to `npm run gen-schema` and commit the output.

**Tests:**
- `isClear` truth table: a blocking `fail`, `couldnt_check` or `needs_person` → blocked; a warning `fail` → clear; an info `needs_person` → clear.
- The fingerprint doesn't change when key order changes, and does change when any status changes.
- Sorting doesn't depend on locale (use cases where `localeCompare` would differ).
- The committed schema matches the generated one.

**Commit:** `chunk 01: result model and report schema`

### Chunk 02: Git layer and repo acquisition

**Goal:** turn any target into a read-only temporary mirror plus repo facts.

**Build:**
- **`src/git/exec.ts` and `src/run/tempdir.ts`** as described in §3.4.
- **`src/git/target.ts`:** parses the target (§5.8).
- **`src/github/token.ts`:** reads `GITHUB_TOKEN`, then `GH_TOKEN`, then `gh auth token` if `gh` is installed. Returns null if none is found. Never logs the token.
- **`src/git/acquire.ts`:**
  - **Local repos:**
    - Confirm it's a git repo.
    - Read the source's `rev-parse HEAD`, `symbolic-ref -q --short HEAD` and the `origin` URL, if there is one.
    - Detect shallow clones (`rev-parse --is-shallow-repository`) and partial clones (`remote.origin.promisor` or `extensions.partialClone`). For either one, without `--allow-partial`, exit 2 with plain fix instructions; with the flag, set `coverage.fullHistory = false`.
    - `git clone --mirror <path> <tmp>/repo.git`.
    - The head is the source's HEAD SHA, not the mirror's.
  - **GitHub repos:**
    - `git clone --mirror https://github.com/O/R.git` with the token header from §3.4.
    - The head is the mirror's HEAD (the default branch).
    - "Not found" and "no access" errors give a plain message that mentions the token.
  - **Tests only:** a hidden `{ kind: 'url', url }` target (for example `file://`) so tests can exercise the GitHub-mode path without the network.
- **`src/git/repo.ts`:**
  - **`RepoFacts`:** `headSha`, `branch`, `origin` (normalized to `github.com/org/repo` or null), `commitCount` (`rev-list --all --count`), plus ref counts:
    - branches: `refs/heads` + `refs/remotes`, excluding pull refs
    - tags
    - PR refs: `refs/pull/*/head` + `refs/remotes/*/pull/*`
  - **File access:** `listHeadFiles()` uses `ls-tree -r -z --name-only`; `readHeadFile(path)` returns a Buffer via `cat-file`.
- **`test/helpers/fixture-repo.ts`:** a builder that creates repos from a declarative list of commits, branches, tags and PR refs (`update-ref refs/pull/N/head`), with fixed identities and incrementing fixed dates and isolated config. It can also make shallow and partial clones of a fixture over `file://`.
- **`test/helpers/fake-data.ts`:** a stub for now; it grows in later chunks.
- **`check`:** after argument validation, it acquires the repo, prints one line of facts, exits 0 and cleans up. This is temporary; chunk 06 replaces it.

**Tests:**
- Target parsing.
- A local mirror has all branches and tags.
- The head follows the source's checked-out branch, and uncommitted changes are ignored.
- A shallow source exits 2 without the flag, and gives `fullHistory=false` with it.
- The source repo is unchanged afterwards (refs, config and `status --porcelain` are identical).
- The temp folder is removed.
- The clone command builder never puts the token in the arguments or the URL.
- A network test, run only with `OUTBOUNDER_NETWORK_TESTS=1`, clones `octocat/Hello-World` and finds PR refs.

**Commit:** `chunk 02: git layer and repo acquisition`

### Chunk 03: Vendored tier rules and checklist template

**Goal:** the tool ships with a pinned copy of the Tier 1 rules and checklist.

**Build:**
- **`scripts/sync-rules.ts [--ref <ref>]`** (default `main`):
  - Resolve the ref to a SHA through the GitHub API.
  - Fetch these files from repo-scaffolder **at that SHA**:
    - `tier0/{{cookiecutter.project_slug}}/repolinter.json`
    - `tier1/{{cookiecutter.project_slug}}/repolinter.json`
    - `tier1/checklist.md`
    - `tier1/{{cookiecutter.project_slug}}/.github/.gitleaks.toml`
  - Resolve `extends` **to the same SHA**. Don't follow the URL's `main`.
  - Merge rules by ID: the child's `level` overrides the parent's; the parent's `rule` is kept when the child omits it; child-only rules are added.
  - Write `rules/tier1/repolinter.json` (no `extends`), `rules/tier1/checklist.md`, `rules/cms-gitleaks.toml` and `rules/SOURCE.json` (`{ repo, ref, sha, files: { path: sha256 } }`).
- **`src/rules/load.ts`:**
  - `loadTierRules(1)` validates the files with zod.
  - It allows only the `file-existence` and `file-contents` rule types. Any other type is an error, so an upstream change can't be silently ignored.
  - It returns the rules, the checklist template and `rulesVersion` (`repo-scaffolder@<sha12>`).
  - Files are found relative to the package root, so they work from `dist/` and when installed from npm.
- **Run the script once** and include the vendored files in this chunk.

**Tests:**
- Merge semantics with fixture JSON.
- The loader rejects unknown rule types.
- The bundled Tier 1 rules load. For example, `readme-contains-core-team` is `error` and `readme-contains-project-vision` is `off`.

**Note for the maintainer:** once the Appendix A changes land in repo-scaffolder (chunk S1), rerun `npm run sync-rules -- --ref <sha>`. From chunk 19 on, this refreshes all four tiers.

**Commit:** `chunk 03: vendored tier 1 rules and checklist`

### Chunk 04: Markdown section analyzer

**Goal:** a pure function that decides whether a section is really there and really filled in (SPEC §4).

**Build:** `src/hygiene/markdown.ts`

- `analyzeSection(markdown, pattern: RegExp)` returns:
  - `{ verdict: 'ok' | 'missing' | 'commented_out' | 'empty' | 'placeholder', heading?, line?, tokens? }`
  - plus file-level warnings, for example `unclosed_comment`.
- **Parsing:** use mdast-util-from-markdown with GFM.
- **Matching:** a heading matches when `mdast-util-to-string(heading)` matches the pattern. Setext and ATX headings both count.
- **Section body:** the nodes after the heading, up to the next heading of the same or higher level. Subsections count as content.
- **Comments:** `html` nodes starting with `<!--` aren't content.
  - **commented_out:** no real heading matches, but a comment contains a line like `#… <pattern>`.
  - **Unclosed comments:** a comment that's never closed hides the rest of the file, the same way a reader would experience it. Raise the `unclosed_comment` warning.
- **empty:** no non-whitespace text remains after removing comments.
- **placeholder:** found in body text, but not in `code` or `inlineCode` nodes or link URLs. Three patterns count:
  - `/\{[A-Za-z][A-Za-z0-9_ .\-]*\}/`
  - `{{ cookiecutter.… }}`
  - the uppercase word `TODO`

  Return the matched tokens, deduplicated and sorted.
- **Multiple matching headings:** the verdict is `ok` if any one is ok; otherwise it's the first heading's verdict.
- `legacyMatch(raw, pattern)` returns `pattern.test(raw)`, which is what repolinter did.

**Tests:**
- The SPEC §4 example README gives exactly the outcomes in the spec's table: About the Project → `empty`, Core Team → `commented_out`, Feedback → `placeholder` with `{contact_email}`, Community → `missing`. `legacyMatch` passes all four.
- Setext headings.
- A heading inside a code block doesn't count.
- A Policies section with only `###` subsections → `ok`.
- `TODO` in code is ignored.
- A placeholder in link text counts; one in a URL doesn't.
- An unclosed comment.

**Commit:** `chunk 04: markdown section analyzer`

### Chunk 05: Hygiene checks

**Goal:** turn the tier rules into `hygiene.*` check results.

**Build:** `src/hygiene/evaluate.ts`, using picomatch.

- **Which rules:** every rule whose level isn't `off`. The check ID is `hygiene.<rule-id>`. Levels map as in §5.2.
- **`file-existence` rules:** match any of the `globsAny` patterns against the HEAD file list, honoring `nocase` and braces.
  - Pass if anything matches.
  - Otherwise fail, with the fix "Create FILE" and the snippet = the rule's `file-content` when it isn't empty.
- **`file-contents` rules:** collect the files matching `globsAll`.
  - **No matching files:** fail with "FILE is missing." Record `legacy.verdict = pass`, since repolinter passed in this case.
  - **`.md` files:** use `analyzeSection` with `new RegExp(content, flags)`.
  - **Other files:** a plain text test.
  - **All matched files must pass.**
- **Messages and fixes for each verdict** (plain language, SPEC voice):

  | Verdict | Message |
  |---|---|
  | missing | "Add a `## X` section to FILE." The snippet is the rule's `file-content`. |
  | commented_out | "The X section is inside a comment, so readers can't see it. Move it out of the comment and fill it in." |
  | empty | "The X section has a heading but nothing under it." |
  | placeholder | "Replace the template text in the X section: `{contact_email}`." |
- **File handling:** decode files as UTF-8, strip any BOM, and read each file once.

**Tests:**
- A fixture repo with the SPEC example README and a partial CONTRIBUTING.md gives the expected list of checks, statuses, levels and legacy verdicts.
- `docs/CONTRIBUTING.md` and `.github/SECURITY.md` satisfy their rules.
- A lowercase `license.md` satisfies the license rule.

**Commit:** `chunk 05: hygiene checks`

### Chunk 06: Outputs and the `check` command (Milestone 1)

**Goal:** a real end-to-end run that writes `report.json` and `checklist.md`, for hygiene.

**Build:**
- **`src/render/report-writer.ts`** writes `report.json` (§5.5).
- **`src/render/markers.ts`** and **`src/render/checklist.ts`** implement §5.7.
  - In this chunk, render the `summary`, `review-content` and `hygiene` Results blocks.
  - The summary lists sections not checked yet. This list shrinks as later chunks add sections.
- **`src/render/terminal.ts`** prints:
  - the result line
  - counts
  - up to 10 blocking items
  - the output paths
  - what the exit code means

  Use color only when stdout is a TTY and `NO_COLOR` isn't set.
- **The real `check` command:** add `--out` (default `./outbounder-review`) and `--allow-partial`, and run the pipeline from §3.3 with the modules built so far.
- **`test/helpers/good-fixture.ts`:** builds a fully compliant Tier 1 repo. Every required file and section is filled in, from the rules' `file-content` with placeholders replaced and comments removed. Later chunks extend it so it always stays clear.

**Tests:**
- Golden `report.json` and `checklist.md` for one "messy" fixture, byte for byte.
- The good fixture exits 0 and the messy one exits 1.
- A re-render keeps a human edit outside the markers and updates the blocks inside.
- A file with no markers produces `checklist.outbounder.md`.
- Two runs give identical bytes.

**Done when:** the maintainer can run `node dist/cli/main.js check <real repo> --tier 1` and get hygiene results.

**Commit:** `chunk 06: outputs and check command`

### Chunk 07: code.json validation and core consistency

**Goal:** the `codejson.*` checks that don't need the network.

**Build:**
- **Read the codejson-core docs first.** Read its `src/README.md` and `src/EXAMPLES.md` from the installed package or its repo before writing this chunk. Expected API: `profiles.cms.validate(data)` returns `string[]`. Don't reimplement the schema.
- **`src/codejson/validate.ts`:**
  - Reads `code.json` at the repo root at HEAD.
  - Parse errors include the line and column.
  - **`codejson.valid`:** when the file is missing, the fix points to automated-codejson-generator and https://dsacms.github.io/codejson-generator.
  - **`codejson.complete`:** lists required fields (per the CMS schema) that are still `""`, `[]` or `0`.
- **`src/codejson/license.ts`:**
  - **Detection:** phrase-based detection of the LICENSE file's SPDX ID (same globs as the license rule), covering CC0-1.0, MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, GPL-2.0, GPL-3.0, LGPL-2.1, LGPL-3.0, AGPL-3.0, MPL-2.0, Unlicense and ISC. Returns null if the text isn't recognized.
  - **Name normalization:** an alias map for code.json license names (for example "CC0 1.0 Universal", "CC0-1.0" and "Creative Commons Zero v1.0 Universal" all → CC0-1.0).
- **`src/codejson/consistency.ts`:** the `codejson.tier`, `codejson.license`, `codejson.repository-url` and `codejson.usage-type` checks (§5.2).
  - **Field paths:** check them against the codejson-core CMS types. The license name is expected at `permissions.licenses[].name`; `usageType` may be an array or a string.
  - **URL normalization:** case-insensitive host, owner and repo; strip `.git` and any trailing slash; treat http and https the same.
  - **The `repository-url` fix** mentions: "If the repo moves at outbound, a person can override this with a reason."
  - **When code.json is missing or invalid,** these checks are `couldnt_check` and say why.
- **Rendering:** the `metadata`, `prerequisites`, `licensing` and `tracking` blocks.
- **Good fixture:** gets a valid CMS code.json.

**Tests:**
- Valid, invalid and missing code.json.
- Each consistency check passing and failing.
- License aliases.
- URL normalization cases.
- Golden updates.

**Commit:** `chunk 07: code.json validation and consistency`

### Chunk 08: GitHub API, languages, tags (Milestone 2)

**Goal:** the platform snapshot plus the `codejson.languages` and `codejson.tags` checks.

**Build:**
- **`src/github/client.ts`:**
  - Uses Node's `fetch` against `https://api.github.com`, with the `X-GitHub-Api-Version: 2022-11-28` header, a Bearer token when there is one, and a 10-second timeout.
  - `getRepo(o, r)` returns `{ topics (sorted), visibility }`.
  - `countPullRequests(o, r)` uses `GET /pulls?state=all&per_page=1` and the `Link` header's last page. An empty list means 0.
  - Failures return `{ available: false, reason }` and never throw.
  - It's injectable. `test/helpers/fake-github.ts` provides a fake for tests.
- **Platform snapshot:** taken once per run (§3.3) and saved in the report.
- **`src/git/snapshot.ts`:** a lazy `git worktree add --detach <tmp>/head <head>` inside the **temp mirror** (never the user's repo).
- **`src/codejson/languages.ts`:**
  - Calls `analyseFolders([dir], { offline: true, keepVendored: false, calculateLines: false, categories: ['programming','markup'] })`.
  - A language is **significant** if it's 10% or more of the bytes.
  - **`codejson.languages`** fails when a significant language isn't listed, or a listed language isn't detected at all. Names are compared case-insensitively.
- **`codejson.tags`:** every GitHub topic must appear in code.json `tags` (case-insensitive). If the API is unavailable, the check is `couldnt_check`.
- **Versions:** add linguist-js to `versions`.

**Tests:**
- linguist is always called with `offline: true` (unit test with a spy).
- The language comparison logic.
- The client with a mocked `fetch`: topics, Link header parsing, 404, timeout.
- The good fixture uses the fake GitHub client and stays clear.

**Commit:** `chunk 08: github api, languages and tags`

### Chunk 09: History foundations: coverage, commit index, findings

**Goal:** the shared pieces that every history check uses.

**Build:**
- **`src/history/coverage.ts`:**
  - **`history.full-history`:** pass, or `couldnt_check` with a fix (`git fetch --unshallow`, or reclone without `--filter`).
  - **`history.pull-request-refs`:**
    - **GitHub mode:** pass. Record the count, and add a note if the API count differs.
    - **Local mode, with PR refs present:** pass.
    - **Local mode, no PR refs, and the API says 0 PRs:** pass.
    - **Otherwise:** `couldnt_check`, with the fix `git fetch origin '+refs/pull/*/head:refs/remotes/origin/pull/*'`.
- **`src/history/index.ts`:**
  - The set of commits reachable from non-PR refs: `git rev-list --exclude=refs/pull/* --exclude=refs/remotes/*/pull/* --all`.
  - The set of paths at HEAD.
  - `headContains(path, value)`, which reads the HEAD blob (cached) and compares in memory.
- **`src/history/finding.ts`:**
  - `makeFinding(...)` works out the location, fingerprint, preview (§5.3–5.4) and `sensitiveContent`.
  - It takes the raw value as an argument but never stores it.
- **`src/history/evaluate.ts`:**
  - Status computation following §5.1 and §5.2.
  - Coverage statuses are finalized before content checks are computed.
  - Leave a hook for the coverage overrides that chunk 14 adds.
- **Rendering:** the `commit-history` block with a coverage line, for example "1,284 commits across 24 branches, 3 tags and 12 old pull requests."

**Tests:**
- Location classification (head, history_only, pr_ref_only).
- Preview length rules.
- The serialized finding never contains the raw value.
- The coverage truth table, using the fake client.

**Commit:** `chunk 09: history coverage and finding model`

### Chunk 10: Secrets with gitleaks

**Goal:** the `history.secrets` check over the full history.

**Build:**
- **`src/tools/gitleaks.ts`:**
  - **Finding the binary:** `OUTBOUNDER_GITLEAKS`, then the cache directory (hook for chunk 16), then PATH.
  - **Version:** read from `gitleaks version`, then normalized. The pinned version is `8.30.1`.
  - **gitleaks missing:** the checks that depend on it are `couldnt_check`, with install instructions.
  - **A different version:** run anyway and set `gitleaksPinned: false`.
- **`src/history/gitleaks-config.ts`:** generates TOML:
  - `[extend] useDefault = true`
  - the CMS rules from `rules/cms-gitleaks.toml`, with IDs prefixed `cms-` (D5; add a comment explaining why)
  - a registry hook for the tool's own rules (chunks 11–12)

  Store patterns without inline flags, plus a `caseInsensitive` boolean. The emitter adds `(?i)` for gitleaks, and the same patterns run in JavaScript with the `i` flag. Use only syntax that works in both RE2 and JavaScript: no lookarounds and no named groups.
- **`src/history/gitleaks-run.ts`:**
  - **Command:** `gitleaks git <mirror> --config <tmp>/gitleaks.toml --report-format json --report-path <tmp>/gitleaks.json --log-opts=--all --no-banner --no-color --exit-code 0 --ignore-gitleaks-allow --gitleaks-ignore-path <tmp>/empty --log-level error`
  - **Environment:** cwd is the run's temp folder. Remove `GITLEAKS_CONFIG` and `GITLEAKS_CONFIG_TOML` from the environment, and use the isolated git env.
  - **Before relying on it,** confirm gitleaks works on the bare mirror.
  - **Reading results:** parse `RuleID`, `File`, `Commit`, `StartLine` and `Secret`, then delete the report right away.
  - **Exit codes:** a non-zero exit is `couldnt_check`, with an error that includes stderr only.
- **Routing by rule ID:**

  | Rule ID | Check |
  |---|---|
  | `outbounder-pii-*` | `history.pii` |
  | `outbounder-host-*` | `history.internal-hosts` |
  | `outbounder-impolite` | `history.impolite` |
  | anything else | `history.secrets` |

- **Deduplication:** remove exact duplicates of (rule, path, commit, line).
- **Rendering:** the `code-analysis` block.
- **CI:** download gitleaks 8.30.1 and verify its checksum (use the sha256 values in chunk 16).
- **`test/helpers/fake-data.ts`:** fake secrets built at runtime that match gitleaks' default rules, for example an AWS key ID and a GitHub token.

**Tests:**
- Planted secrets are found, each with the right location: one in a current file, one in a deleted file, one on a side branch, one in a tag-only commit, one in a PR-ref-only commit, and one on a line with `gitleaks:allow`.
- The CMS rule IDs are prefixed.
- A snapshot of the generated config.
- The raw secret doesn't appear in `report.json`, `checklist.md`, stdout or stderr.

**Commit:** `chunk 10: secrets scanning with gitleaks`

### Chunk 11: PII numbers and rude language

**Goal:** the `history.pii` and `history.impolite` checks.

**Build:**
- **`src/history/pii.ts`:** pure validators. Each also has a gitleaks rule `outbounder-pii-<type>` with a `secretGroup`, and is post-filtered in JavaScript. Matches that fail validation are dropped. Known test values are counted ("N known test values ignored") but not reported as findings.

  | Type | Pattern | Validation | Known test values ignored |
  |---|---|---|---|
  | SSN | `ddd-dd-dddd` or with spaces | area isn't 000, 666 or 900–999; group isn't 00; serial isn't 0000 | 078-05-1120, 219-09-9999, 123-45-6789 |
  | MBI | 11 characters, optional dashes after the 4th and 7th | the CMS position rules; letters exclude S, L, O, I, B and Z | 1EG4-TE5-MK73 |
  | HICN | 9 digits + a BIC letter + an optional digit | the 9 digits pass the SSN rules; one of `hicn`, `hic` or `medicare` is on the same line | none |
  | NPI | 10 digits starting with 1 or 2 | Luhn check with the 80840 prefix; `npi` is on the same line | none |
  | Credit card | 13–19 digits, optional spaces or dashes | Visa, MC, Amex and Discover prefixes; Luhn check | standard test card numbers |
  | ITIN | `9dd-gg-dddd` | the group is 50–65, 70–88, 90–92 or 94–99 | none |
  | DEA | 2 letters + 7 digits | registrant letter set; checksum; `dea` is on the same line | none |

- **`history.pii`:** validated matches are `needs_person` and `sensitiveContent: true`, shown as type and location only.
- **`rules/impolite-words.txt`:**
  - Starts with a `# version: 1` header.
  - Holds about 30–50 common English profanities.
  - Leaves out words with common innocent meanings in code, such as kill, execute, dummy, master, hack and abort.
  - The maintainer reviews the list in this chunk.
- **`src/history/impolite.ts`:**
  - The gitleaks rule `outbounder-impolite` matches the words at word boundaries.
  - A commit-message pass runs `git log --all` with explicit record separators and checks messages against the same list.
- **`history.impolite`** (warning): matches are `needs_person`, showing the word and where it is.

**Tests:**
- Valid and invalid examples for each validator, built at runtime.
- Known test values are ignored.
- Word boundaries: "class" doesn't match.
- A rude word in a commit message is found.

**Commit:** `chunk 11: pii numbers and rude language`

### Chunk 12: Internal URLs and IP addresses

**Goal:** the `history.internal-hosts` check, following the SPEC §5 table.

**Build:** `src/history/hosts.ts`

- **What gets extracted.** The same patterns run in gitleaks rules (`outbounder-host-*`) and in the commit-message pass:
  - **URL hosts:** the scheme list includes http(s), ws(s), ftp, sftp, ssh, ldap(s), redis, mongodb(+srv), postgres(ql), mysql, amqp(s) and jdbc:*. Skip any `user:pass@` part.
  - **Bare hostnames with internal endings:**
    - `.corp`, `.lan`, `.intranet`, `.localdomain` and `.home.arpa` with 2 or more labels
    - `.local`, `.internal` and `.private` with 3 or more labels, so `this.local` isn't matched
  - **IPv4 addresses:** octets 0–255, and not part of a longer dotted sequence.
- **Classification.** A pure function. The first rule that matches wins:
  1. **IPv4:** classified with ipaddr.js.
     - Private, link-local and carrier-grade NAT → needs a person (except 169.254.169.254, which is ignored).
     - Loopback, unspecified, broadcast and the documentation ranges (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24) → ignored.
     - Anything else → skim list.
  2. **Reserved names:** `localhost`, `*.localhost`, example.com/.net/.org and their subdomains, `*.example`, `*.test`, `*.invalid`, and placeholder single labels (host, hostname, server, yourserver, your-server, domain, myhost) → ignored.
  3. **Public hosts** in `rules/public-hosts.txt` → ignored. `*.x` covers `x` and its subdomains. Seed the list with about 60 common development and government hosts (github.com, npmjs.org, pypi.org, w3.org, json-schema.org, opensource.org, creativecommons.org, www.cms.gov, cms.gov, www.hhs.gov, bugcrowd.com, shields.io, …).
  4. **A single-word hostname** → needs a person.
  5. **A non-public ending** → needs a person. This means the ending isn't on the Public Suffix List (tldts with `allowPrivateDomains`, `isIcann` and `isPrivate` both false), or the host ends in `home.arpa`.
  6. **Cloud-internal addresses** matching `rules/cloud-internal-hosts.txt` → needs a person. Patterns include `*.rds.amazonaws.com`, `*.cache.amazonaws.com`, `*.redshift.amazonaws.com`, `internal-*.elb.amazonaws.com` and `*.database.windows.net`.
  7. **Internal tool names on government domains** → needs a person. These are `.gov`, `.mil` or `.fed.us` hosts whose subdomain labels, split on `.` and `-` with trailing digits removed, include a word from `rules/internal-host-words.txt`. The words are: jira, confluence, jenkins, github, gitlab, bitbucket, artifactory, nexus, sonar, splunk, grafana, kibana, vault, ldap, vpn, intranet, wiki, sharepoint, dev, test, tst, uat, qa, stage, staging, stg, impl, val, sbx, sandbox, preprod, internal and admin.
  8. **Everything else** → skim list.
- **Grouping:** group by host. The report's `hosts` field holds the flagged list, the skim list (with occurrence counts) and the ignored count.
- **`history.internal-hosts`:** `needs_person` when any host is flagged. The skim list is information only.
- **Versions:** record `publicSuffixList: "tldts <version>"`.

**Tests:**
- A classification table covering every row of the SPEC §5 table, plus these examples:

  | Host | Expected |
  |---|---|
  | `github.cms.gov` | flagged |
  | `impl.portal.cms.gov` | flagged |
  | `www.cms.gov` | ignored |
  | `data.cms.gov` | skim list |
  | `jenkins.io` | skim list |
  | `db01.prod.internal` | flagged |
  | `this.local` | not extracted |
  | `169.254.169.254` | ignored |

- Version strings aren't treated as IPs.
- Pin tldts' behavior for `.corp`, `.local`, `.internal`, `.gov` and `.co.uk`.

**Commit:** `chunk 12: internal urls and ip addresses`

### Chunk 13: File inventory, data files, emails, suppressions (Milestone 3)

**Goal:** the rest of the SPEC §5 detections.

**Build:**
- **`src/history/inventory.ts`:**
  - One pass of `git log --all --raw --no-renames --no-abbrev -z --format=<separator>%H` gives every (commit, path, blob) that was added or modified.
  - `cat-file --batch-check` gives the blob sizes.
- **`rules/sensitive-files.json`** has two categories:
  - **Credential files** (fail):
    - environment files: `.env` and `.env.*`, except `.example`, `.sample`, `.template`, `.dist` and `.defaults`
    - SSH private keys: `id_rsa`, `id_dsa`, `id_ecdsa`, `id_ed25519`
    - key and keystore files: `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `*.keystore`, `*.ppk`, `*.kdbx`
    - Terraform: `*.tfstate`, `*.tfstate.backup`, and `*.tfvars` except `*.tfvars.example`
    - Kubernetes and cloud credentials: `kubeconfig`, `.kube/config`, `.aws/credentials`, `credentials.json`, `client_secret*.json`
    - auth files: `.netrc`, `.git-credentials`, `.htpasswd`, `.pgpass`, `.pypirc`
  - **Data files** (needs a person):
    - databases: `*.db`, `*.sqlite`, `*.sqlite3`, `*.mdb`, `*.accdb`, `*.dump`, `*.bak`
    - data formats: `*.parquet`, `*.sas7bdat`, `*.xpt`, `*.dta`, `*.sav`, `*.rds`, `*.rdata`, `*.rda`, `*.feather`
    - spreadsheets: `*.xlsx`, `*.xls`, `*.xlsm`, `*.ods`, `*.numbers`
    - CSV and TSV files larger than 1 MiB
- **CSV and TSV headers:**
  - For each unique blob, read **only the first line** (4 KiB at most).
  - Normalize the column names, then flag the file if it has 1 or more strong columns or 2 or more weak ones.
    - **Strong columns:** ssn, social_security_number, mbi, hicn, medicare_id, medicare_number, medicaid_id, beneficiary_id, bene_id, dob, date_of_birth, birth_date, mrn, medical_record_number, patient_id.
    - **Weak columns:** first_name, last_name, full_name, name, address, street_address, zip, zip_code, phone, phone_number, email, gender, sex, race, diagnosis.
  - Report the column names only, never values.
- **Checks:**
  - `history.sensitive-files`: fail.
  - `history.data-files`: needs a person, with `sensitiveContent: true`.
- **`src/history/metadata.ts`:**
  - **`history.emails`** (info): unique author and committer emails, excluding `.gov` and `.mil` addresses, GitHub no-reply addresses (`*@users.noreply.github.com`, `noreply@github.com`) and bot authors.
  - **`history.suppressions`** (info): commits that added `gitleaks:allow` (`git log --all -G gitleaks:allow --format=%H --name-only`) or a `.gitleaksignore` file, with the note "These don't hide anything from this tool's scan."

**Tests:**
- A deleted `.env` → `history_only`.
- `.env.example` and `*.tfvars.example` are ignored.
- The 1 MiB CSV threshold.
- Strong vs. weak header rules.
- The header reader never reads past its limit.
- Email filtering.
- Suppression detection.

**Commit:** `chunk 13: file inventory, emails and suppressions`

### Chunk 14: Decisions file and `outbounder decide`

**Goal:** a person can override results, dismiss false positives, and mark hosts (§5.6).

**Build:**
- **Schema and loading:** `src/decisions/{schema,load,apply}.ts` for loading, validation (exit 3 with the field and line on error) and the application order in §5.6.
- **`check --decisions <file>`:** default `<out>/decisions.yaml`. The report records `inputs.decisions` as the file's sha256, or null if there's no file.
- **The `decisions` report object:** applied, suggested and stale entries. The summary block lists overrides and dismissed findings with their reasons.
- **`outbounder decide`** subcommands (§5.8):
  - `--reason` and `--by` are required.
  - `--suggest` writes `confirmed: false`.
  - Writing uses the `yaml` Document API so comments are kept. Entries are upserted and sorted, so diffs stay stable.

**Tests:**
- Each decision type changes results as specified.
- Unconfirmed entries are ignored but listed.
- Stale entries are detected.
- A rule + path glob dismissal.
- A coverage override lets clean content checks pass.
- An invalid file exits 3.
- A `decide` round trip keeps comments.

**Commit:** `chunk 14: decisions file and decide command`

### Chunk 15: Remediation plan and remaining Results sections (Milestone 4)

**Goal:** the ordered fix steps from SPEC §5, and the Questions evidence.

**Build:**
- **`src/remediation/plan.ts`:** builds the plan from unresolved blocking history findings, in this order:
  1. **Rotate:** every secret finding, wherever it is.
  2. **Remove from current files:** the findings located at HEAD.
  3. **History:**
     - **Fresh history** is recommended when **more than 5 files or more than 20 commits** are affected. Keep these thresholds as constants in one place.
     - **Otherwise, clean up:**
       - For credential and data files, give `git filter-repo --invert-paths --path <p>`.
       - For values inside files that should stay, give `git filter-repo --replace-text <file you create>` guidance. The tool never writes the values.
     - **No history findings:** no history step.
  4. **Old pull requests:** if the repo has PR refs and a rewrite is recommended, add: "After rewriting, ask GitHub Support to remove the old pull request refs."
- **Outputs:**
  - The report gets a `remediation` object.
  - The Commit History block shows the numbered steps.
  - The terminal shows the plan's headline.
- **The `questions` block:** evidence for each question, then "Answer: to be filled in by a person."

  | Question | Evidence counted |
  |---|---|
  | PII/PHI | `history.pii` + `history.data-files` |
  | Internal systems | `history.internal-hosts` |
  | Keys or credentials | `history.secrets` + `history.sensitive-files` |

- **Wording pass:** make all Results blocks consistent.

**Tests:**
- Threshold boundaries (5 vs. 6 files, 20 vs. 21 commits).
- Step order.
- Golden updates.

**Commit:** `chunk 15: remediation plan and questions evidence`

### Chunk 16: `doctor` and gitleaks install

**Goal:** an easy setup check and pinned installation (SPEC §9).

**Build:**
- **`outbounder doctor`** checks:
  - Node is version 26 or later
  - git is installed, and its version
  - gitleaks: its path and version compared with 8.30.1
  - whether a GitHub token was found (yes or no; never print it)
  - whether `api.github.com` is reachable (via `GET /rate_limit`)
- **`--install-gitleaks`:**
  - Download the pinned v8.30.1 release asset for this platform.
  - Verify its sha256 against the table below. Cross-check the table against `gitleaks_8.30.1_checksums.txt` in this chunk.
  - Extract it with the system `tar` (on Windows, `tar.exe` handles `.zip`).
  - Install to `<cache>/outbounder/bin/gitleaks-8.30.1/`: `XDG_CACHE_HOME` or `~/.cache`, and `%LOCALAPPDATA%` on Windows.
  - If the checksum doesn't match, abort and delete the download. Never touch binaries on PATH.

| Asset | sha256 |
|---|---|
| gitleaks_8.30.1_darwin_arm64.tar.gz | b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5 |
| gitleaks_8.30.1_darwin_x64.tar.gz | dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709 |
| gitleaks_8.30.1_linux_arm64.tar.gz | e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080 |
| gitleaks_8.30.1_linux_x64.tar.gz | 551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb |
| gitleaks_8.30.1_windows_x64.zip | d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e |
| gitleaks_8.30.1_windows_arm64.zip | b95f5e4f5c425cedca7ee203d9afd29597e692c4924a12ed42f970537c72cc0f |

- **Connect the cache directory** to the binary lookup from chunk 10.

**Tests:**
- Platform-to-asset mapping.
- A checksum mismatch aborts and cleans up (mocked download).
- The doctor output never contains a token (set a fake one in the environment).

**Commit:** `chunk 16: doctor and gitleaks install`

### Chunk 17: Accuracy and determinism suite

**Goal:** prove the three rules hold and the detections work (SPEC §7, §10).

**Build:**
- **`test/planted/`:** one planted-problems repo builder and an expected-results manifest covering every detection in chunks 09–13:
  - secrets in each kind of location
  - each PII type
  - each host category
  - each sensitive-file category
  - a CSV with personal-data columns
  - a rude word in code and in a commit message
  - a personal email
  - a suppression

  The test asserts every problem is found with the right check, status and location, and that no unexpected blocking findings appear.
- **Determinism tests:**
  - Two runs give identical `report.json` bytes.
  - A different `--out` folder and working directory gives the same fingerprint.
  - `TZ=Pacific/Kiritimati LANG=tr_TR.UTF-8` and `TZ=UTC LANG=C` give the same bytes.
- **Canary test:** plant a unique secret and SSN, both built at runtime. After a full run, neither appears in any file in the output folder, in stdout or in stderr, and no `outbounder-*` temp folders are left behind.
- **"Never fake a pass" tests:**
  - `OUTBOUNDER_GITLEAKS=/nonexistent` → the dependent checks are `couldnt_check` and the exit code is 1.
  - A shallow clone with `--allow-partial` → the history checks are `couldnt_check`.
  - An unreachable API → `codejson.tags` is `couldnt_check`, and so is `history.pull-request-refs` for a local repo without refs.
- **`scripts/accuracy-run.ts`:** takes a list of `<path or ORG/REPO>@<commit>` lines, runs `check` on each into its own folder, and writes a CSV with the repo, the result and each check's status.
- **`docs/ACCURACY.md`:** how to compare 10–20 past outbounds against the manual reviews, using the three acceptance criteria in SPEC §10.

**Commit:** `chunk 17: accuracy and determinism suite`

### Chunk 18: Local repos only

**Goal:** `check` takes only a local clone (D18). Remote targets and cloning from GitHub are removed. GitHub API lookups for a local repo's github.com origin stay.

**Build:**
- **`src/git/target.ts`:**
  - The target is a local folder only, so the `github` and test-only `url` kinds go.
  - A file, or a path that doesn't exist, exits 2 as before.
  - When the text looks like `ORG/REPO` or a GitHub URL, the message explains that outbounder checks a copy on your computer. It gives the two commands to run first: `git clone https://github.com/ORG/REPO.git`, then the pull request fetch from chunk 09.
- **`src/git/acquire.ts`:** remove `githubCloneCommand`, the clone-failure messages and `mirrorRemote`. Keep the local mirror, the shallow and partial clone detection, and `dropMergeRefs`. A local fetch of `refs/pull/*` can still bring in merge refs.
- **`src/cli/commands/check.ts`:** no token for cloning. The token is still looked up, only when needed, for the GitHub API client.
- **`src/history/coverage.ts` and `evaluate.ts`:**
  - Remove `mode`. `history.pull-request-refs` passes when the local copy has PR refs, or when the API says there have been 0 PRs. Otherwise it's `couldnt_check`, as before.
  - Drop the "Or check the repo on GitHub instead" fix step.
- **`scripts/accuracy-run.ts`:** local paths only, `<path>@<commit>`. Update `docs/ACCURACY.md`.

**Tests:**
- Remove these:
  - the GitHub clone tests
  - the test that the token never appears in the clone arguments
  - the `octocat/Hello-World` network test
- Tests that used the hidden `url` target to reach the GitHub-mode path now use local fixtures, or are dropped when they only covered remote cloning.
- Target parsing, as a table: `ORG/REPO`, `https://github.com/ORG/REPO` and a missing path exit 2, and the first two show the clone commands.
- The coverage truth table loses its GitHub-mode row.
- The golden files don't change.

**Worth a check:** the `doctor` network test and the GitHub API client stay. Only cloning goes.

**Commit:** `chunk 18: local repos only`

### Chunk 19: Vendored rules for Tiers 2–4

**Goal:** the tool ships pinned copies of every tier's rules and checklist. The CLI still accepts only Tier 1 until chunk 20.

**What upstream looks like** (checked at the SHA vendored in chunk 03):
- Each `tierN/{{cookiecutter.project_slug}}/repolinter.json` `extends` the tier below it (4 → 3 → 2 → 1 → 0). They only change levels. Every rule ID already exists in the resolved Tier 1 file, often as `off`, so there are no new rule bodies or rule types.
- Tier 2 makes CODE_OF_CONDUCT.md required. Tier 3 adds GOVERNANCE.md as a warning, and Tier 4 makes it required.
- Every tier's `.gitleaks.toml` has the same rules; only a comment differs.

**Build:**
- **`scripts/sync-rules.ts`:**
  - Loop over the tiers. For each one, resolve `tierN/{{cookiecutter.project_slug}}/repolinter.json` with `resolveRuleset` (it already follows the whole `extends` chain at one SHA) and validate it with `rulesetSchema`.
  - Write `rules/tierN/repolinter.json` and `rules/tierN/checklist.md`.
  - **gitleaks:** fetch every tier's `.gitleaks.toml` and compare them with comment lines removed. If any differ, fail. The tool ships one CMS rules file, so a difference would otherwise be silently ignored. Keep writing `rules/cms-gitleaks.toml` from Tier 1.
  - `SOURCE.json` lists every file.
- **`src/rules/load.ts`:** `export const TIERS = [1, 2, 3, 4] as const`, a `Tier` type, and `loadTierRules(tier: Tier)`.
- **Run the script once at the SHA already vendored** (`npm run sync-rules -- --ref <SOURCE.json sha>`), so the Tier 1 files don't change. Confirm in the handoff that they're byte-identical.

**Tests:**
- Sync:
  - A three-level `extends` chain where the grandchild sets only `level` and keeps the root's `rule`.
  - Different gitleaks rules between tiers fail the sync.
- Load, as an `it.each` over the tiers:
  - The checklist has `## Tier N:`.
  - Representative levels: Tier 2 `code-of-conduct-file-exists` is `error`; Tier 3 `governance-file-exists` is `warning`; Tier 4 `governance-file-exists` is `error` and `readme-contains-agency-mission` is `off`.

**Commit:** `chunk 19: vendored rules for tiers 2-4`

### Chunk 20: Check against Tiers 2–4

**Goal:** `outbounder check <target> --tier 2|3|4` works end to end.

**Build:**
- **`src/cli/commands/check.ts`:**
  - `parseTier` accepts `TIERS`.
  - A missing `--tier` exits 2 with "Add --tier. This version supports Tiers 1–4."
  - Any other number (such as 0 or 5) exits 2 with "There's no outbound checklist for Tier N. This version supports Tiers 1–4."
  - Update the `--tier` help text.
  - Load the rules for the tier being reviewed. Until now, the run loads Tier 1's.
- **Tier 4's OpenSSF Scorecard section:**
  - Add `openssf-scorecard` to `CHECKLIST_SECTION_IDS` (`src/core/types.ts`), between `repository-details` and `additional-notes`, and its heading "Review OpenSSF Scorecard" to the renderer's heading map.
  - `notCovered` lists only the sections whose `###` heading is in the tier's template, so only Tier 4 lists the Scorecard. Find them from the template, not from a per-tier list, so a resync can't drift.
  - Regenerate `schema/report.schema.json`. The enum gains a value, which is an additive change.
  - Leave the section untouched. Scorecard checks run after a repo is public (SPEC §11, "Later").
- **The `codejson.tier` fix:** when code.json lists a different supported tier, it says to rerun with `--tier <that tier>`.
- **`test/helpers/good-fixture.ts`:** takes a tier, and code.json's `maturityModelTier` follows it. The extra files, such as CODE_OF_CONDUCT.md and GOVERNANCE.md, come from that tier's rule templates.
- **`scripts/accuracy-run.ts`:** each line can end with a tier, as `<path>@<commit> [tier]`, with 1 as the default. The CSV gets a tier column. Update `docs/ACCURACY.md`.

**Tests:**
- For each tier (`it.each`), the good fixture:
  - exits 0
  - records `subject.tier`
  - gives a checklist with `## Tier N:` and every covered marker block
  - lists `openssf-scorecard` in `notCovered` for Tier 4 only
- A Tier 2 repo without CODE_OF_CONDUCT.md is blocked on `hygiene.code-of-conduct-file-exists`.
- `--tier 0` and `--tier 5` exit 2. These replace the old `--tier 2` test.
- The Tier 1 golden files don't change. Any golden diff needs an explanation in the handoff.
- If a tier's own templates can't make a clear good fixture, that's a problem in the upstream rules. Report it in the handoff, and in `docs/LESSONS_LEARNED.md` if it isn't obvious. Don't special-case it.

**Done when:** `node dist/cli/main.js check <good fixture> --tier 4` is clear, and the Scorecard section is left as it is.

**Commit:** `chunk 20: check against tiers 2-4`

### Chunk 21: Docs and release readiness (Milestone 5)

**Goal:** ready for the maintainer to publish.

**Build:**
- **README check.** The README is already written for the finished tool. Check every section against what was actually built and fix any drift (keep the template's policy text as is). It should cover:
  - **Installing:** `npm install -g outbounder` or `npx outbounder`.
  - **Running:** `outbounder check` on a local clone, any tier from 1 to 4. Explain how to clone and fetch old pull requests first.
  - **What you get back:** the outputs and the statuses.
  - **Decisions:** `outbounder decide`.
  - **Setup:** `outbounder doctor`.
  - **How it works:** it's read-only, works on a temp mirror, and gives the same result for everyone.
  - **Limits:** what this version doesn't check yet.
- **`docs/REPORT.md`:** the `report.json` contract for agents. It covers each field, the statuses, `sensitiveContent`, fix objects, and the promise that the v1 schema follows semver.
- **`package.json` for publishing:**
  - `files`: dist, rules, schema, README, LICENSE
  - `prepublishOnly`: lint, typecheck, test, build
  - `repository`, `homepage` and `keywords`
- **Package check:** `npm pack`, install the tarball into a temp folder, and run `outbounder --version` and a check against a fixture. Make this a test behind `OUTBOUNDER_PACK_TEST=1`.
- **`CHANGELOG.md`:** an entry for 0.1.0.
- **Smoke test:** run `outbounder check . --tier 1` on this repo and paste the summary into the handoff. Don't commit the output.
- **Lessons learned:** read through `docs/LESSONS_LEARNED.md`. Mark entries that are now fixed or no longer apply, and propose plan or spec changes for any that still matter.

**Commit:** `chunk 21: docs and release readiness`

### Chunk 22: Outbound skill (in a clone of DSACMS/ospo-skills)

**Goal:** the agent layer from SPEC §2, §3 and §8. The same chunk-and-review rule applies in that repo.

**Build:**
- **Where it goes:** `skills/outbound/SKILL.md`, plus `references/` files, following that repo's README conventions: frontmatter with only `name` and `description`, a short SKILL.md, and detail in references.
  - **Note in the handoff:** `main` currently has an empty placeholder at `outbounding/SKILLS.md`, while the README describes `skills/outbound/`. Follow the README.
- **Workflow:**
  1. Install and run the CLI.
  2. Read `report.json`.
  3. Fix problems by check type.
  4. Open one pull request with **one commit per checklist section**, each with the trailer `Outbound-Agent: ospo-skills/outbound`.
  5. Rerun the CLI after each round, until the result is clear or only people steps remain.
  6. Put the final `checklist.md` in the PR description. If it's over 60,000 characters, use the summary block and attach the file.
- **Hard rules from SPEC §8:**
  - Never open findings marked `sensitiveContent: true`.
  - Never confirm decisions; use `outbounder decide --suggest`.
  - Never make up facts; leave placeholders.
  - Never force-push, change repo settings or make the repo public.
  - Remove secrets only after a person confirms the key was rotated.
  - Run history cleanup only on a local copy, and verify it with the CLI before handing it to a person.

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
- GitHub Enterprise (github.cms.gov) origins and API, for Tier 2 repos (D17)
- checks after going public, including the Tier 4 OpenSSF Scorecard section
- a GitHub Action
- IPv6
- a possible move from gitleaks to Betterleaks
