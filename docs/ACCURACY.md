# outbounder: Checking accuracy

Before teams rely on outbounder, we test it in two ways (SPEC §10): on test repos with problems hidden on purpose, and on 10–20 past outbounds whose outcomes we already know. This guide explains both.

outbounder is accurate enough to replace the manual check for a section when three things are true:

1. **It finds every planted secret.**
2. **It never passes a section a reviewer would have failed.**
3. **False alarms are rare enough that people actually read them.**

## Planted problems

The test suite builds a repo with one of every problem the history checks look for, hidden in the places a scan has to reach: current files, deleted files, a side branch, a tag and an old pull request. It also holds look-alikes that must not be reported, such as a number with a wrong check digit, `.env.example` and `github.com`.

- `test/planted/repo.ts` builds the repo. Every secret and PII value in it is made up when the test runs.
- `test/planted/manifest.ts` lists what outbounder must find: each check's status, and each finding's check, rule, file and location.
- `test/planted/accuracy.test.ts` runs a full check and fails if a planted problem is missed, or if anything else turns up that blocks.

The same folder holds tests for the three rules the CLI always follows: the same bytes across runs, folders, time zones and locales; "Couldn't check" when gitleaks, history or the GitHub API is missing; and no planted value in any output.

These tests need gitleaks 8.30.1. Run them with `npm test`. When you add a detection, plant an example of it and add it to the manifest.

## Past outbounds

### 1. Pick the outbounds

Choose 10–20 past outbounds with a finished manual checklist. Include a few that had real problems, such as a secret in the history or a README that wasn't filled in. For each one, note the commit the manual review looked at. If the team fixed things during the review, use the commit from before the fixes, so you can see whether outbounder finds what the reviewers found.

### 2. Write the list

outbounder checks copies on your computer, so clone each repo first and fetch its old pull requests. Without them, the old pull requests show "Couldn't check":

```
git clone https://github.com/DSACMS/example-repo.git
cd example-repo
git fetch origin '+refs/pull/*/head:refs/remotes/origin/pull/*'
```

Put one outbound per line, as `<path>@<commit>`, followed by the tier it was reviewed at when that isn't Tier 1. Lines starting with `#` are skipped.

```
# Past outbounds, checked at the commit the manual review looked at
/path/to/example-repo@1a2b3c4d5e6f
/path/to/another-repo@9f8e7d6c5b4a 3
```

### 3. Run outbounder on each one

From a clone of this repo, after `npm ci`:

```
node scripts/accuracy-run.ts outbounds.txt --out ./accuracy-review
```

For each line, the script makes a temporary mirror with that commit checked out, runs `outbounder check` on it at that line's tier into its own folder, and prints the result. Your copies are never changed. When it's done, it writes `accuracy.csv` with one row per outbound: the repo, the commit, the tier, the result, and the status of every check. A repo that couldn't be checked shows `couldnt_run`, and the reason is printed.

The output holds the findings of real repos, which can include internal hostnames and the locations of real secrets. Keep it somewhere private, and never commit it to this repo.

### 4. Compare with the manual reviews

For each outbound, compare each checklist section with what the reviewers decided:

| Checklist section | Checks in the CSV |
|---|---|
| Review Repository Hygiene | `hygiene.*` |
| Review Project Metadata | `codejson.*` |
| Review Licensing | `codejson.license` and `hygiene.license-*` |
| Review Commit History | `history.*` |

Then score the three criteria:

1. **Every planted secret found.** The planted-problems tests have to pass. Also, every secret the reviewers found in a past outbound must show up under `history.secrets`, unless it was removed from the history before that commit.
2. **No section passed that a reviewer failed.** A section passes when every blocking check in it is `pass`. Any section that passes here but failed the manual review is a miss. There must be no misses. For each one, find out why, and fix the check or add a planted example before going on.
3. **Few false alarms.** Open each outbound's `checklist.md` and count the findings a reviewer would call false alarms. Mark them with `outbounder decide false-positive` and a reason, so the next run shows what's left. Write the count down for each outbound. If people would stop reading the findings, the rules need tuning.

Keep a table like this one, in a private place:

| Outbound | Commit | Sections missed | False alarms | Notes |
|---|---|---|---|---|
| example-repo | 1a2b3c4d5e6f | 0 | 2 | Two test fixtures flagged as secrets |

### 5. Decide, section by section

A section is ready to replace the manual check when all three criteria hold across every outbound you tried. Until then, reviewers keep doing that section by hand and use outbounder's results as a second look. The thresholds for recommending fresh history (more than 5 files or more than 20 commits) are tuned with the same outbounds.
