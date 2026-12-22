# outbounder: Lessons Learned

A short list of the important gotchas and surprises found while building and researching outbounder. It's for anyone working on the tool, people and agents alike.

This file never overrides `docs/SPEC.md` or `docs/BUILD_PLAN.md`. If a lesson means the spec or the plan should change, propose that in the chunk handoff or in an issue.

## What belongs here

Only add an entry when it's actually worth keeping. Most chunks add nothing, and that's fine. Never add an entry just to have one.

An entry belongs here when it's important and wasn't obvious: something that would cost the next person real time, or quietly lead to a wrong result, if they didn't know it. A good example is the gitleaks entry below: a template every team gets can let secrets through without anyone noticing.

These don't belong here:

- routine notes, progress updates or a summary of what a chunk built
- anything already written in SPEC.md, BUILD_PLAN.md or CLAUDE.md, or a restatement of a decision
- confirming that something works the way the plan already says
- one-off problems with a single machine's setup
- general tooling quirks (compiler, linter, test runner or package versions) that have nothing to do with what outbounder checks, unless they're very important

If a new finding is close to an existing entry, update that entry instead of adding another.

## How to add an entry

- Add it under the area it belongs to. Start a new area if none fits.
- Keep it short: what happens, why it matters, what to do.
- Say where it was found (a chunk number, or "repo setup").
- **Never include secrets, PII or real internal hostnames**, not even as examples. Describe them instead, or build them in tests with `test/helpers/fake-data.ts`.
- Don't delete entries. When one no longer applies, change its status to "Fixed in chunk NN" or "No longer applies," with a few words on why.

```markdown
### Short title that names the gotcha

- **Found in:** chunk NN
- **Status:** Applies
- **What happens:** …
- **Why it matters:** …
- **What to do:** …
```

---

## DSACMS templates and repo files

### The README template has a comment nested inside another comment

- **Found in:** repo setup
- **Status:** Applies
- **What happens:** In the DSACMS README template, the Governance block opens with `<!--`, and the Feedback and Glossary block opens another `<!--` inside it before anything closes. HTML comments don't nest, so the first `-->` closes both, and the second `<!--` is just text inside the comment.
- **Why it matters:** The markdown section analyzer (chunk 04) must count open comments the way a reader's renderer does: the first `<!--` opens, and the first `-->` after it closes. Counting nesting depth would hide everything that comes after.
- **What to do:** Include this exact shape in the analyzer's tests. Don't treat the extra `<!--` as an unclosed comment.

### The contributors markers in COMMUNITY.md sit inside another comment

- **Found in:** repo setup
- **Status:** Applies
- **What happens:** The template's Contributors block is a comment that contains `<!-- readme: contributors -start -->`. The outer comment ends at that marker's `-->`. The `-end` marker that follows is a separate, complete comment.
- **Why it matters:** This is the same rule as the README entry above. The contributors workflow depends on these markers, so the agent must not "fix" them.
- **What to do:** Leave the markers as they are when editing COMMUNITY.md.

## repolinter rules

### A section pattern also matches longer headings that contain it

- **Found in:** chunk 05
- **Status:** Applies
- **What happens:** Each `file-contents` rule's `content` is a substring regex, and a heading matches when the pattern is found anywhere in its text. `Community` matches `## Community Guidelines`, so a README with only a Community Guidelines section passes `readme-contains-community`.
- **Why it matters:** That's a pass for a section a reviewer would call missing. Anchoring the patterns isn't a fix on its own, because some headings are longer than their pattern on purpose (`### Software Bill of Materials (SBOM)`, `### Writing Issues` for the pattern `ISSUE_TEMPLATE.md | Issues`).
- **What to do:** Fix the patterns upstream in repo-scaffolder (side task S1) rather than special-casing headings in the analyzer.

### File-contents rules are case-sensitive even when the file-existence rule isn't

- **Found in:** chunk 05
- **Status:** Applies
- **What happens:** `license-file-exists` and `readme-file-exists` set `nocase: true`, but the matching `file-contents` rules don't. A repo with `license.md` passes the existence check and fails `license-contains-license` with "LICENSE is missing." repolinter passed it, because it passed any contents rule with no matching file.
- **Why it matters:** It's a blocking fail with a confusing message on a repo that does have a license.
- **What to do:** Rename the file to `LICENSE`, or add case-insensitive globs to the contents rules upstream (side task S1).

## git

### With isolated config, git looks up the hostname whenever it writes a reflog

- **Found in:** chunk 02
- **Status:** Applies
- **What happens:** With `GIT_CONFIG_GLOBAL` pointing at an empty file, git has no `user.email`. Any command that writes a reflog (`checkout`, `update-ref` in a non-bare repo, `worktree add`, …) then guesses an identity from the machine's hostname with a DNS lookup. On macOS that lookup can block for 5 seconds or more, and the guessed email ends up in the reflog.
- **Why it matters:** Runs hang or time out with no error. In tests it looks like a flaky timeout that only shows up when several test files run in parallel.
- **What to do:** Keep `user.name` and `user.email` in the fixed settings in `src/git/exec.ts`. Any other code that runs git with isolated config needs the same.

## gitleaks

### repo-scaffolder's gitleaks config can let leaks through

- **Found in:** repo setup
- **Status:** Applies
- **What happens:** The `.github/.gitleaks.toml` that repo-scaffolder ships to every new repo has six custom rules and leaves out gitleaks' built-in rules. Teams scanning with it miss secrets the built-in rules would catch, such as GitLab tokens and OpenSSH private keys.
- **Why it matters:** A team's own secret scan can pass while outbounder finds real secrets. outbounder isn't affected, because it always includes the built-in rules.
- **What to do:** Fix the template in repo-scaffolder (side task S1).

### The built-in rules and the CMS rules report the same secret twice

- **Found in:** chunk 17
- **Status:** Fixed in chunk 21a. Secrets are now deduplicated by path, commit, line and matched text, keeping the built-in rule (BUILD_PLAN D19). The key had to be gitleaks' `Match`, not `Secret` (see the next entry).
- **What happens:** The CMS rules are added next to gitleaks' built-in rules (BUILD_PLAN D5), and some of them match the same values. An AWS key ID matches both `aws-access-token` and `cms-aws-access-key`, and a GitHub token matches both `github-pat` and `cms-github-pat`. Findings are deduplicated by rule, path, commit and line, so each one becomes two findings.
- **Why it matters:** The `history.secrets` message counts findings, so a repo with 6 leaked keys reports 12 secrets. Anyone counting findings, such as an accuracy comparison or a planted-problems manifest, has to expect two per secret. The fix plan isn't affected, because it counts files and commits.
- **What to do:** Until the plan changes, expect both rule IDs for these secrets. The fix is to deduplicate by path, commit, line and matched value (in memory, before findings are made) instead of by rule, which changes the deduplication rule and the finding fingerprints.

### gitleaks' `Secret` can be only part of the secret

- **Found in:** chunk 21a
- **Status:** Applies
- **What happens:** When a rule's regex has a capture group and no `secretGroup`, gitleaks reports the first group as `Secret`, not the whole match. Two CMS rules do this: `cms-aws-access-key` reports only the key's 4-character prefix, and `cms-aws-secret-key` reports the few characters after "aws", not the key at all. The whole matched text is in `Match`.
- **Why it matters:** Code that trusts `Secret` goes quietly wrong. Redacting only `Secret` would leave most of an AWS key showing, and deduplicating by `Secret` can't see that two rules matched the same key. `location` (head or history only) is still worked out from `Secret`, so for these two rules it checks whether the prefix or the surrounding text is still at HEAD, not the key.
- **What to do:** Use `Match` whenever the whole secret matters, as `redactedLine` and deduplication do. A lasting fix is to make those groups non-capturing, or set `secretGroup`, in the CMS rules upstream in repo-scaffolder.

## GitHub

### A GitHub mirror clone includes synthetic merge refs

- **Found in:** chunk 02
- **Status:** Fixed in chunk 10. `src/git/acquire.ts` deletes the merge refs from the mirror. The tool stopped cloning from GitHub in chunk 18, but the fix stays: a local `git fetch origin '+refs/pull/*:…'` brings the merge refs in the same way.
- **What happens:** `git clone --mirror` from GitHub fetches `refs/pull/N/merge` as well as `refs/pull/N/head`. The merge refs point at test-merge commits GitHub creates itself. `octocat/Hello-World` has about 2,300 head refs and 1,900 merge refs. The local fetch command the tool suggests (`+refs/pull/*/head:refs/remotes/origin/pull/*`) brings in head refs only.
- **Why it matters:** `rev-list --all` counts the synthetic merge commits, so the same repo reports a different commit count, and a different report fingerprint, when checked from GitHub than from a local copy with PR refs fetched.
- **What to do:** Decide in chunk 09 whether to drop the merge refs from the mirror or leave them out of every `--all` walk. Don't count them as PR refs.

## Naming and packaging

### "outbound" is the process, "outbounder" is the tool

- **Found in:** repo setup
- **Status:** Applies
- **What happens:** The docs use "outbound" for the process ("an outbound," "the outbound checklist," "outbounding") and `outbounder` for the tool (the command, the package, env vars, markers, folders and rule IDs). A find-and-replace that matched `outbound check` also hit "outbound checklist."
- **Why it matters:** A careless rename corrupts the process wording, and the reverse mistake leaves stale tool names around.
- **What to do:** When renaming, match whole tokens and review every hit. The skill in the ospo-skills repo keeps that repo's own name, `outbound`.
