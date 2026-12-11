# outbounder: The report.json contract

`report.json` holds the same results as `checklist.md`, in a form an agent can act on. This page describes every field, and what may and may not change between releases.

The zod schema in `src/core/report.ts` is the source of truth. `schema/report.schema.json` is generated from it and ships in the npm package, so you can validate a report with any JSON Schema tool.

## How the file is written

- Every object's keys are sorted, with 2-space indent and a trailing newline.
- A value that doesn't apply is `null`. Fields are never left out.
- Lists are sorted, so the same input always gives the same bytes.
- Numbers are plain JSON numbers. There are no dates or times anywhere.
- There are no absolute paths, usernames or hostnames of the machine that ran the check.

## Statuses, levels and results

Every check has a `status` and a `level`.

| `status` | Shown as | Meaning |
|---|---|---|
| `pass` | Pass | Checked; nothing wrong |
| `fail` | Fail | Checked; found a problem |
| `needs_person` | Needs a person | Found something a person has to look at or decide |
| `couldnt_check` | Couldn't check | A missing tool, missing access, missing history, or an internal error got in the way |

| `level` | Effect |
|---|---|
| `blocking` | Blocks the outbound unless the status is `pass` |
| `warning` | Shown, but never blocks |
| `info` | For information only; never blocks |

`couldnt_check` is never a pass. A blocking check that couldn't be checked blocks the outbound, just like a failure.

The overall result, `summary.result`, is `clear` when every blocking check has status `pass`, and `blocked` otherwise.

## Top-level fields

| Field | What it holds |
|---|---|
| `schema` | Always `"outbounder-report/v1"` for this version of the contract |
| `tool` | `name` (`"outbounder"`) and `version`, the outbounder version that wrote the report |
| `versions` | Every version the result depends on: `rules` (`repo-scaffolder@<sha12>`), `gitleaks`, `gitleaksPinned` (false when a different gitleaks version ran), `codejsonCore`, `linguist`, `publicSuffixList` and `impoliteWords`. A tool that didn't run is `null`. |
| `subject` | What was checked: `repo` (`github.com/org/repo`, or `null` when there's no GitHub origin), `head` (the 40-character commit), `branch` (`null` for a detached HEAD) and `tier` |
| `coverage` | How much history was scanned: `commits`, `branches`, `tags`, `pullRequestRefs` and `fullHistory` (false for a shallow or partial clone) |
| `platform` | What GitHub said: `available`, `reason` (why it wasn't available), `topics` and `pullRequests`. When `available` is false, `topics` and `pullRequests` are `null`. |
| `inputs` | `decisions`: `sha256:<hex>` of the decisions file that was applied, or `null` when there wasn't one |
| `summary` | `result`, `blocking` (how many blocking checks don't pass), and how many checks have each status: `pass`, `fail`, `needsPerson`, `couldntCheck` |
| `checks` | Every check, sorted by checklist section, then by ID (below) |
| `findings` | Every finding from the history checks (below) |
| `hosts` | Every host found in the history (below), or `null` when the host scan didn't run |
| `remediation` | The ordered fix plan (below), or `null` when no blocking history finding is unresolved |
| `decisions` | The decisions file entries, sorted into `applied`, `suggested` and `stale` (below) |
| `notCovered` | Checklist sections this version leaves for a person, such as `benefits` and `sign-off` |
| `fingerprint` | `sha256:<hex>` of the whole report except this field (below) |

## Checks

| Field | What it holds |
|---|---|
| `id` | The check's ID, such as `hygiene.readme-contains-core-team` or `history.secrets` |
| `section` | The checklist section it belongs to: `prerequisites`, `questions`, `code-analysis`, `licensing`, `commit-history`, `hygiene`, `metadata` or `tracking` |
| `title` | A short description of what passing means |
| `level`, `status` | As described above |
| `message` | What was found, in plain language, or `null` when there's nothing to say |
| `findings` | The IDs of this check's findings, in report order |
| `fix` | How to fix it (below), or `null` |
| `legacy` | For hygiene checks, what repolinter would have said: `{ "verdict": "pass" }` or `"fail"`. `null` for other checks. |
| `override` | When a person overrode the result: the new `status`, the `originalStatus`, the `reason` and who did it (`by`). Otherwise `null`. |

Check IDs start with the module that made them:

- **`hygiene.<rule-id>`**: one for each active rule in the tier's repolinter.json. These IDs come from the rules, so they can change when the rules are updated.
- **`codejson.*`**: `valid`, `complete`, `tier`, `license`, `repository-url`, `usage-type`, `languages` and `tags`.
- **`history.*`**: `full-history` and `pull-request-refs` (how much was scanned), then `secrets`, `pii`, `impolite`, `internal-hosts`, `sensitive-files`, `data-files`, `emails` and `suppressions`.

**Fix objects** have four fields:

| Field | What it holds |
|---|---|
| `summary` | One sentence on what to do |
| `steps` | The steps, in order |
| `file` | The file to change, or `null` |
| `snippet` | Markdown to add to that file, or `null`. It can hold template text, such as `{project_name}`, that a person or agent fills in. |

## Findings

A finding is one problem the history checks found.

| Field | What it holds |
|---|---|
| `id` | `F0001`, `F0002`, … assigned after sorting. IDs can change between runs when findings come and go, so don't store them. Use `fingerprint` instead. |
| `check` | The check it belongs to |
| `rule` | The gitleaks rule ID, or outbounder's own rule ID (they start with `outbounder-`) |
| `path` | The file, relative to the repo root. `""` for a commit message or commit author. |
| `line` | The line number, or `null` when the finding is about a whole file or a commit |
| `commit` | The commit that introduced it |
| `location` | `head` (still in the current files), `history_only` (only in older commits) or `pr_ref_only` (only reachable from old pull requests) |
| `preview` | What may be shown about the value (below) |
| `sensitiveContent` | `true` when the file may hold real data |
| `host` | The host, for `history.internal-hosts` findings. Otherwise `null`. |
| `fingerprint` | `<check>:<rule>:<path>:<commit first 12>:<line or 0>`. It's built from the location only, never from the value. |
| `dismissed` | When a person dismissed it: `kind` (`false_positive` or `host`), `reason` and `by`. Otherwise `null`. |

Findings are sorted by check, path, line, commit and rule, all by code point.

**`preview`** never holds a secret or a PII number:

| Finding | `preview` |
|---|---|
| Secret | Its first 4 characters and "…" when it's 16 or more characters long; otherwise just "…" |
| PII number | The type of number, such as `Social Security number` |
| CSV with personal-data columns | The column names only |
| Rude word | The matched word |
| Email address | The address |
| Anything else | `null` |

**`sensitiveContent: true` means don't open the file.** It's set on every `history.pii`, `history.data-files` and `history.sensitive-files` finding. An agent must never open, read or send these files to an AI model, at any commit. A person handles them.

## Hosts

`hosts` lists every host found in files and commit messages, grouped by host:

- **`flagged`**: hosts that look internal, each with `host`, `occurrences` and a `reason` such as `single-word hostname`. Each occurrence is also a `history.internal-hosts` finding.
- **`skim`**: other hosts that aren't known to be public, each with `host` and `occurrences`, for a quick look. They don't affect any status.
- **`ignored`**: how many hosts were ignored because they're well-known public sites, or local or example addresses.

A person can mark a host as public or internal with `outbounder decide host`.

## Remediation

`remediation` is the fix plan for unresolved blocking history findings, in the order SPEC §5 sets out.

| Field | What it holds |
|---|---|
| `headline` | One line that sums up the plan |
| `history` | What it recommends for the history: `none`, `clean_up` (remove just the affected files or values) or `fresh_history` (more than 5 files or more than 20 commits affected) |
| `affected` | How many `files` and `commits` in the history have unresolved blocking findings |
| `steps` | The steps, in order. Each has a `kind` (`rotate`, `remove`, `clean_up`, `fresh_history` or `pull_requests`), a `summary`, and `details`, one item per line, such as files or commands. |

Always do the `rotate` step first. A secret that was ever committed must be treated as exposed, even after it's removed.

## Decisions

`decisions` shows how the decisions file was used. Each list holds entries with a `kind` (`false_positive`, `host` or `override`), the fields for that kind, a `reason` and `by`.

- **`applied`**: confirmed entries that changed a result
- **`suggested`**: entries with `confirmed: false`, waiting for a person to confirm. They aren't applied.
- **`stale`**: confirmed entries that no longer match anything

An agent may suggest a decision with `outbounder decide … --suggest`. Only a person can confirm one.

## The fingerprint

`fingerprint` is the sha256 of the report's canonical JSON, without the `fingerprint` field: every object's keys sorted, no whitespace. Two reports with the same fingerprint have the same results, versions and inputs, so people can compare reports at a glance.

## What can change between releases

The contract follows semantic versioning, through the schema ID and outbounder's own version:

- **Breaking changes** get a new schema ID, `outbounder-report/v2`, and a new major version of outbounder. This covers removing or renaming a field, changing a field's type or meaning, and adding a value to a fixed list, such as a status, level, location, section or remediation step kind.
- **New fields** come in a minor version and keep the `v1` schema ID. `schema/report.schema.json` is updated with them. It doesn't allow fields it doesn't list, so validate a report with the schema from the same outbounder version.
- **New checks, rules and wording** can come in any minor version. Check IDs, rule IDs, titles, messages and fix text aren't fixed. Hygiene check IDs follow the tier rules, and finding rule IDs follow gitleaks and outbounder's own rules. Don't match on message text.

Before outbounder reaches 1.0.0, a breaking change to the report still gets a new schema ID, even though outbounder's own version only moves up a minor version.
