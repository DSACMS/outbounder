# How to Contribute

We're so thankful you're considering contributing to an [open source project of
the U.S. government](https://code.gov/)! If you're unsure about anything, just
ask -- or submit the issue or pull request anyway. The worst that can happen is
you'll be politely asked to change something. We appreciate all friendly
contributions.

We encourage you to read this project's CONTRIBUTING policy (you are here), its
[LICENSE](LICENSE), and its [README](README.md).

## Getting Started

Start with these two documents:

- [docs/SPEC.md](docs/SPEC.md) describes **what** the tool does. It's the agreed product spec.
- [docs/BUILD_PLAN.md](docs/BUILD_PLAN.md) describes **how** it's built, step by step, with the technical details and data contracts.

If the two disagree, SPEC.md wins on behavior and BUILD_PLAN.md wins on implementation details. Please point out any conflict you find in an issue.

Good ways to help:

- Try the tool on a repository and report results that look wrong, especially a "Pass" a reviewer would have failed, or a false alarm.
- Suggest hosts for the public-hosts list, or words for the internal-host-words list, under `rules/`.
- Improve the wording of messages and fix instructions so they're easier to follow.

Changes to the Tier 1 rules and checklist themselves belong in [repo-scaffolder](https://github.com/DSACMS/repo-scaffolder). This repo keeps a copy of them that's refreshed for each release.

### Team Specific Guidelines

For anything bigger than a bug fix or a wording change, please open an issue first so we can agree on the approach before you write code. New checks in particular should match the spec, so they may need a spec change first. See [COMMUNITY.md](COMMUNITY.md) for who maintains the project.

Before you start, read [docs/LESSONS_LEARNED.md](docs/LESSONS_LEARNED.md). It lists gotchas and quirks we've already run into. If you find something important and non-obvious while working, something that would cost the next person real time, add an entry in the same pull request. Most changes won't need one. The top of the file explains what belongs there. Never put secrets, PII or real internal hostnames in an entry.

### Building dependencies

You need:

- [Node.js](https://nodejs.org/) 26 or later. The repo includes an `.nvmrc`, so `nvm use` picks the right version.
- [git](https://git-scm.com/)
- [gitleaks](https://github.com/gitleaks/gitleaks) 8.30.1. The history tests need it. Locally, those tests are skipped with a visible warning if gitleaks isn't installed. In CI, a missing gitleaks fails the run. `outbounder doctor --install-gitleaks` downloads the pinned version and checks its checksum.

CI runs on Linux and macOS.

### Building the Project

```
git clone https://github.com/DSACMS/outbounder.git
cd outbounder
npm ci
npm run build
node dist/cli/main.js check . --tier 1
```

All the project's commands:

```
npm run build        # compile to dist/
npm run typecheck    # type-check src, test and scripts
npm run lint         # eslint
npm run format       # prettier --write
npm test             # vitest run
npm run sync-rules   # refresh the copied repo-scaffolder rules
npm run gen-schema   # regenerate schema/report.schema.json
```

Scripts in `scripts/` run directly with `node scripts/<name>.ts`, without a build step.

### Workflow and Branching

We follow the [GitHub Flow Workflow](https://guides.github.com/introduction/flow/):

1.  Fork the project
2.  Check out the `main` branch
3.  Create a feature branch
4.  Write code and tests for your change
5.  Run `npm run lint`, `npm run typecheck` and `npm test`
6.  From your branch, make a pull request against `DSACMS/outbounder/main`
7.  Work with repo maintainers to get your change reviewed
8.  Wait for your change to be pulled into `DSACMS/outbounder/main`
9.  Delete your feature branch

### Testing Conventions

- Tests use [Vitest](https://vitest.dev/) and live in `test/`, mirroring the layout of `src/`.
- **Golden files** live in `test/golden/`. When a change is meant to alter output, refresh them with `UPDATE_GOLDEN=1 npm test`, and call out the golden changes in your pull request.
- **Fixture repos** are built with `test/helpers/fixture-repo.ts`. It creates them in temp folders with fixed author and committer names, emails and dates, and with isolated git config. That keeps commit SHAs stable, so golden files stay the same on every machine.
- **The good fixture** (`test/helpers/good-fixture.ts`) is a fully compliant Tier 1 repo. It must always come out clear. If your change makes it blocked, either the change or the fixture needs fixing.
- **No network.** Tests never use the network unless `OUTBOUNDER_NETWORK_TESTS=1` is set. All GitHub API access goes through an injectable client, and tests use the fake in `test/helpers/fake-github.ts`.
- **gitleaks.** Tests that need gitleaks skip locally, with a warning, if it isn't installed. In CI (`CI=true`), a missing gitleaks fails the run.
- **Never write realistic secrets or PII as literals** anywhere: source, tests or fixtures. Build them at runtime from pieces using `test/helpers/fake-data.ts`. Otherwise GitHub push protection and secret scanners would flag this repo.
- Tests may create and change git repos in temp folders, but never the repo being checked. The tool itself must never write to the repo it's checking.

### Coding Style and Linters

1. **Language:** TypeScript in strict mode, ES modules, Node 26 or later. Use only erasable syntax (no enums, namespaces or parameter properties).
2. **Linters and formatters:** [ESLint](https://eslint.org/) (flat config with typescript-eslint) and [Prettier](https://prettier.io/). Run `npm run lint` and `npm run format` before you commit.
3. **Dependencies:** pin exact versions and commit `package-lock.json`. Please ask in an issue before adding a new dependency.
4. **External tools:** spawn them with argument arrays, never a shell string. Run git and gitleaks only through the wrappers in `src/git/exec.ts`, which isolate git config.
5. **Same input, same result.** Code that produces results must:
   - never use `Date.now()`, `new Date()` or `Math.random()`
   - sort with code-point comparison (`src/core/sort.ts`), never `localeCompare`
   - format numbers with an explicit `'en-US'` locale
   - never put absolute paths, usernames or hostnames of the machine running the tool into outputs
   - avoid data that changes between runs (for example, linguist-js always runs with `offline: true`)
6. **Never fake a pass.** A missing tool, missing access, missing history or an error inside a check means "Couldn't check," never "Pass."
7. **Never show secrets.** Secret and PII values must never appear in logs, error messages, test snapshots or output files. The only exception is the secret preview rule in [docs/BUILD_PLAN.md §5.4](docs/BUILD_PLAN.md). Error messages from git or gitleaks may include their stderr, but never their stdout or report contents.
8. **No AI or LLM calls** anywhere in the tool.
9. **Plain language.** Write all user-facing text in plain language, following [plainlanguage.gov](https://www.plainlanguage.gov/) and the voice of [docs/SPEC.md](docs/SPEC.md).
10. **Versioning:** the project uses [Semantic Versioning](https://semver.org/).

### Writing Issues

When creating an issue please try to adhere to the following format:

    area: One line summary of the issue (less than 72 characters)

    ### Expected behavior

    As concisely as possible, describe the expected behavior.

    ### Actual behavior

    As concisely as possible, describe the observed behavior.

    ### Steps to reproduce the behavior

    List all relevant steps to reproduce the observed behavior. Include the
    `outbounder` version and the command you ran.

Use an area that matches the part of the tool, such as `hygiene`, `codejson`, `history`, `decisions`, `render`, `doctor` or `docs`.

**Never paste secrets, PII or internal hostnames into an issue.** If the tool found something sensitive in a repo, describe the check ID and the kind of finding, not its value. To report a vulnerability in the tool itself, follow [SECURITY.md](SECURITY.md).

### Writing Pull Requests

Comments should be formatted to a width no greater than 80 columns.

Files should be exempt of trailing spaces.

We adhere to a specific format for commit messages. Please write your commit
messages along these guidelines. Please keep the line width no greater than 80
columns (You can use `fmt -n -p -w 80` to accomplish this).

>    area: One line description of your change (less than 72 characters)
>
>    Problem
>
>    Explain the context and why you're making that change.  What is the problem
>    you're trying to solve? In some cases there is not a problem and this can be
>    thought of being the motivation for your change.
>
>    Solution
>
>    Describe the modifications you've done.
>
>    Result
>
>    What will change as a result of your pull request? Note that sometimes this
>    section is unnecessary because it is self-explanatory based on the solution.

Some important notes regarding the summary line:

* Describe what was done; not the result
* Use the active voice
* Use the present tense
* Capitalize properly
* Do not end in a period — this is a title/subject
* Prefix the subject with its scope

See our [.github/PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md) for the full template, including the AI usage questions.

## Code Review

A maintainer reviews every pull request. Reviewers look closely at:

- whether the change keeps the three rules: same input, same result; never fake a pass; never show secrets
- whether any secret, PII or machine-specific data could reach an output, a log or a test snapshot
- golden file changes, which should match what the change intends
- plain, consistent wording in messages and fix instructions

## Shipping Releases

outbounder is published on npm as `outbounder`, and the command it installs is also `outbounder`. A maintainer cuts releases as needed. Contributors never publish.

### Versioning

outbounder uses [Semantic Versioning](https://semver.org/). Each release is associated with a [`git tag`](https://github.com/DSACMS/outbounder/tags) of the form `X.Y.Z`.

- **MAJOR** version: breaking changes to the command line or to the `report.json` schema (`outbounder-report/v1`)
- **MINOR** version: new checks, new options, or an update to the bundled Tier 1 rules
- **PATCH** version: backwards-compatible bug fixes and wording fixes

A change that can turn a passing check into a failing one on the same repo is called out in the release notes, even in a minor release.

### Release Process

Each release ships with a fixed copy of the Tier 1 rules and checklist from [repo-scaffolder](https://github.com/DSACMS/repo-scaffolder), so everyone running that release gets the same result. Before a release, a maintainer:

1. Runs `npm run sync-rules -- --ref <repo-scaffolder sha>` to refresh the rules under `rules/`, and refreshes golden files with `UPDATE_GOLDEN=1 npm test` if needed.
2. Confirms `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` pass, and that the good fixture still comes out clear.
3. Updates the version in `package.json`.
4. Publishes a [GitHub Release](https://github.com/DSACMS/outbounder/releases/new) with the tag `X.Y.Z`, then publishes the package to npm.

This follows the [OSPO Release Guidelines](https://dsacms.github.io/ospo-guide/outbound/release-guidelines/).

### Auto Changelog

The [auto changelog workflow](.github/workflows/auto-changelog.yml) fills in `CHANGELOG.md` with the changes included in each release. It runs when a new GitHub release is created.

For best practices on writing changelogs, see: https://keepachangelog.com/en/1.1.0/#how

## Documentation

We also welcome improvements to the project documentation. Please file an
[issue](https://github.com/DSACMS/outbounder/issues) or open a pull request.

## AI Usage

AI tools *(LLMs, coding assistants)* are welcome as part of your contribution workflow, but they don't change who's responsible for the code you submit.

### Recommended uses

- Gaining understanding of the existing code, or solution ideas of the issue
- Translating or proofreading your comments or PR descriptions while keep the wording as close as possible to what you originally wrote

Whenever you use AI in any of these ways, disclose it explicitly in your PR description.

### Not recommended uses

- External AI tooling *(bots, agents)* directly interacting with the project, including creating issues, opening PRs, or commenting on GitHub
- Submitting AI generated code you can't explain line by line to a developer, or using AI output without fully understanding it or verifying it's the correct approach
- Submitting a PR where the effort you put in, such as writing a prompt, is less than the effort it would take a maintainer to review it. We can already write prompts or run automated tools ourselves and doing that directly is faster and more secure than reviewing a low effort PR.
- Using AI to increase the breadth of your contributions, such as spreading yourself across several projects at once. You provide more value by engaging deeply with one or two projects than shallowly with many.

## Policies

### Open Source Policy

We adhere to the [CMS Open Source
Policy](https://github.com/CMSGov/cms-open-source-policy). If you have any
questions, just [shoot us an email](mailto:opensource@cms.hhs.gov).

### Security and Responsible Disclosure Policy

_Submit a vulnerability:_ Vulnerability reports can be submitted through [Bugcrowd](https://bugcrowd.com/cms-vdp). Reports may be submitted anonymously. If you share contact information, we will acknowledge receipt of your report within 3 business days.

For more information about our Security, Vulnerability, and Responsible Disclosure Policies, see [SECURITY.md](SECURITY.md).

## Public domain

This project is in the public domain within the United States, and copyright and related rights in the work worldwide are waived through the [CC0 1.0 Universal public domain dedication](https://creativecommons.org/publicdomain/zero/1.0/) as indicated in [LICENSE](LICENSE).

All contributions to this project will be released under the CC0 dedication. By submitting a pull request or issue, you are agreeing to comply with this waiver of copyright interest.
