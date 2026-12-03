# CLAUDE.md: outbounder CLI

This repo builds `outbounder`, a command-line tool that checks a repository against the CMS OSPO outbound checklist and returns the checklist with results filled in.

Read these before doing anything:

- `docs/SPEC.md` describes **what** to build. It's the agreed product spec.
- `docs/BUILD_PLAN.md` describes **how** to build it, chunk by chunk, with the technical details and data contracts.
- `docs/LESSONS_LEARNED.md` lists gotchas and quirks found while building. Read it so you don't trip over the same thing twice.

If SPEC.md and BUILD_PLAN.md disagree, SPEC.md wins on behavior and BUILD_PLAN.md wins on implementation detail. Point out any conflict in your handoff. LESSONS_LEARNED.md never overrides either one. If a lesson means the spec or plan should change, propose that in the handoff.

## Working agreement (most important)

The maintainer reviews and commits every chunk by hand. Follow these rules exactly.

1. **One chunk at a time, in order.** Chunks are defined in `docs/BUILD_PLAN.md`.
2. **Find your place first.** Run `git status --porcelain` and `git log --oneline`.
   - If the working tree has uncommitted changes, the previous chunk is still under review. Don't start a new chunk. Ask whether to keep working on the current one.
   - Otherwise, the next chunk is the lowest-numbered chunk with no commit whose message starts with `chunk NN:`.
3. **Never change git state.** Never run `git add`, `commit`, `push`, `stash`, `reset`, `restore`, `checkout`, `switch`, `rebase`, `merge`, `tag`, `rm`, `mv` or `clean` in this repo. You may run read-only git commands (`status`, `diff`, `log`, `show`). Tests may create and change git repos inside temp directories.
4. **Never publish.** Never run `npm publish`.
5. **Post a short plan, then build.** Before writing code, post a 3–6 line plan. Then go ahead without waiting, unless something is ambiguous enough that you'd be guessing.
6. **Stay inside the chunk.**
   - Don't build features from later chunks.
   - If you have to change code from an earlier chunk, keep the change small and call it out.
   - If you think the plan is missing something, propose it in the handoff instead of building it.
7. **Ask before adding a dependency** that the chunk doesn't list.
8. **Pass all checks before handing off:** `npm run lint`, `npm run typecheck` and `npm test`. Also, from chunk 06 on, the "good fixture" test must still report a clear result.
9. **Record only important lessons.** If you find something important and non-obvious, something that would cost the next person real time or quietly lead to a wrong result, add it to `docs/LESSONS_LEARNED.md` in the same chunk. Don't force it: most chunks add nothing, and the file must not be padded. Follow "What belongs here" at the top of that file, and update an existing entry rather than adding a near-duplicate. Never put secrets, PII or real internal hostnames in an entry.
10. **Hand off and stop.** Use the template below, then wait. If the maintainer asks for changes during review, make them inside the same chunk and hand off again.

### Handoff template

```
## Chunk NN ready for review: <title>

**What I built:** 2–5 sentences.

**Files changed:** paste the output of `git status --short`.

**How to check it:**
- commands to run, and what you should see

**Decisions I made that the plan didn't specify:**
- … (or "None")

**Lessons learned added:**
- titles of new `docs/LESSONS_LEARNED.md` entries (or "None")

**Worth a closer look / deferred:**
- … (or "None")

**Suggested commit message:**
chunk NN: <short title>
```

## Rules from the spec that apply to every line of code

**The CLI never writes to the repo it's checking.** All git work happens on a temporary mirror clone, including for local repos. Output files go to the output folder only.

**Same input, same result.** Code that produces results must follow these rules:

- **No clock or randomness:** never use `Date.now()`, `new Date()` or `Math.random()`.
- **Sorting:** sort with code-point comparison (`src/core/sort.ts`), never `localeCompare`.
- **Number formatting:** format numbers with an explicit `'en-US'` locale.
- **No machine-specific data in outputs:** no absolute paths, usernames or hostnames of the machine running the tool.
- **No data that changes between runs:** for example, linguist-js always runs with `offline: true`.
- **Git and gitleaks:** always run them through the wrappers that isolate git config (`src/git/exec.ts`).

**Never fake a pass.** These all mean "Couldn't check," never "Pass":

- a missing tool
- missing access
- missing history
- an error inside a check

**Never show secrets.** Finding values (secrets, PII) must never appear in logs, error messages, test snapshots or output files. The only exception is the secret preview rule in `docs/BUILD_PLAN.md` §5.4. Error messages from git or gitleaks may include their stderr, but never their stdout or report contents.

**No AI or LLM calls** anywhere in this tool.

## Write lean code

Write the least code that does the job correctly and reads clearly. A line has to earn its place: if deleting it changes no behavior, no test and no reader's understanding, delete it.

- **Fix bugs you can see coming.** If you know something will cause a bug later (a wrong result, a crash, a silent mismatch), add the guard or fix now, even if it costs lines. This beats every other rule in this section.
- **Validate at the edges, trust the inside.** Check input where it enters: CLI arguments, files, git and gitleaks output, API responses. Don't re-check what the types or an earlier step already guarantee.
- **Use what exists before writing your own.** Reach for Node, commander or zod first. Write custom code only when the spec needs behavior they can't give, and say why in one line.
- **Build for this chunk, not for later ones.** No options, parameters, layers or helpers "for when we need them." Pull out a helper when it's used more than once _and_ its name says more than its body.
- **Handle errors that can happen.** No try/catch around code that can't throw, and no fallbacks for states that can't occur.
- **Comments say why, not what.** Don't restate the code. Add a doc comment only when the name and types don't say enough.
- **Keep control flow flat.** Use early returns. No nested ternaries, and no clever one-liners that need a second read.
- **Efficient by default, not by trickery.** Pick the obviously right structure (a Map lookup, not a nested loop). Don't make code harder to read for speed nobody measured.
- **Lean tests too.** Use table tests (`it.each`) instead of copy-pasted cases. Test behavior, not every permutation.

The rules in the section above always win over brevity.

## Test-data safety

**Never write realistic secrets or PII as literals** anywhere: source, tests or fixtures. Build them at runtime from pieces using `test/helpers/fake-data.ts`. GitHub push protection and secret scanners would otherwise flag this repo.

**Build fixture repos with `test/helpers/fixture-repo.ts`.** It creates them in temp directories with fixed author and committer names, emails and dates, and with isolated git config. That keeps commit SHAs stable and makes golden files possible.

**Tests never use the network** unless `OUTBOUNDER_NETWORK_TESTS=1` is set. All GitHub API access goes through an injectable client.

**Tests that need gitleaks:** locally, they skip with a visible warning if gitleaks isn't installed. In CI (`CI=true`), a missing gitleaks fails the test run.

## Conventions

- TypeScript, strict mode, ESM, Node 26 or later. Use only erasable syntax (no enums, namespaces or parameter properties), so `node scripts/*.ts` runs without a build step.
- Write relative imports with `.ts` (`./x.ts`), never `.js`. The build rewrites them, but Node can't run a `.js` import of a `.ts` file directly.
- Pin exact versions of every dependency. Commit `package-lock.json`.
- Spawn external tools with argument arrays. Never use a shell string.
- Write all user-facing text in plain language, in the same voice as SPEC.md.
- Tests live in `test/`, mirroring `src/`. Golden files live in `test/golden/`; refresh them with `UPDATE_GOLDEN=1 npm test` and point out golden changes in the handoff.

## Commands

```
npm run build        # compile to dist/
npm run typecheck    # tsc --noEmit (src, test, scripts)
npm run lint         # eslint
npm run format       # prettier --write
npm test             # vitest run
npm run sync-rules   # refresh vendored repo-scaffolder rules (chunk 03)
npm run gen-schema   # regenerate schema/report.schema.json (chunk 01)
```
