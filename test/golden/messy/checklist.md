# CMS OSPO Outbound Review Checklist

## Tier 1: One-Time Release

<!-- outbounder:begin summary -->

**outbounder result: Blocked.** 25 blocking checks aren't passing.

outbounder fills in the parts of this checklist between its markers and replaces them each time it runs. Edit anywhere else.

- **Repo:** github.com/DSACMS/messy-example
- **Commit:** `a9493c82ed16` on main
- **Tier:** 1
- **Checks:** 10 pass, 41 fail, 1 need a person, 9 couldn't check
- **Versions:** outbounder 0.0.0, rules repo-scaffolder@172e445ce022, gitleaks 8.30.1, codejson-core 0.3.0, linguist-js 3.0.4, tldts 7.6.6, rude-word list 1
- **Fingerprint:** `sha256:0560ff4b3e37b317852328b38eefb8a76ec4ad634908cff9d10ffe8f751db878`

**Blocking items**

- ⚠️ **No data files in the history**: Couldn't check (`history.data-files`)
- ⚠️ **No internal URLs or IP addresses in the history**: Couldn't check (`history.internal-hosts`)
- ⚠️ **No PII numbers in the history**: Couldn't check (`history.pii`)
- ⚠️ **The scan covers old pull requests**: Couldn't check (`history.pull-request-refs`)
- ⚠️ **No passwords, keys or tokens in the history**: Couldn't check (`history.secrets`)
- ⚠️ **No credential files were ever committed**: Couldn't check (`history.sensitive-files`)
- ❌ **COMMUNITY.md has a Project Members section**: Fail (`hygiene.community-contains-table-of-project-members`)
- ❌ **COMMUNITY.md exists**: Fail (`hygiene.community-file-exists`)
- ❌ **CONTRIBUTING.md has a Building Dependencies section**: Fail (`hygiene.contributing-contains-building-dependencies`)
- ❌ **CONTRIBUTING.md has a Building the Project section**: Fail (`hygiene.contributing-contains-building-the-project`)
- ❌ **CONTRIBUTING.md has a Public Domain section**: Fail (`hygiene.contributing-contains-public-domain`)
- ❌ **CONTRIBUTING.md has a Security and Responsible Disclosure Policy section**: Fail (`hygiene.contributing-contains-security-and-responsible-disclosure-policy`)
- ❌ **CONTRIBUTING.md has a Writing Issues section**: Fail (`hygiene.contributing-contains-writing-issues`)
- ❌ **LICENSE includes "license"**: Fail (`hygiene.license-contains-license`)
- ❌ **README.md has an About the Project section**: Fail (`hygiene.readme-contains-about-the-project`)
- ❌ **README.md has a Core Team section**: Fail (`hygiene.readme-contains-core-team`)
- ❌ **README.md has an Open Source Policy section**: Fail (`hygiene.readme-contains-open-source-policy`)
- ❌ **README.md has a Policies section**: Fail (`hygiene.readme-contains-policies`)
- ❌ **README.md has a Public Domain section**: Fail (`hygiene.readme-contains-public-domain`)
- ❌ **README.md has a Software Bill of Materials (SBOM) section**: Fail (`hygiene.readme-contains-sbom`)
- ❌ **README.md has a Security and Responsible Disclosure Policy section**: Fail (`hygiene.readme-contains-security-and-responsible-disclosure-policy`)
- ⚠️ **code.json's license matches the LICENSE file**: Couldn't check (`codejson.license`)
- ❌ **code.json's repositoryURL matches the repo**: Fail (`codejson.repository-url`)
- ❌ **code.json's tier matches the tier being reviewed**: Fail (`codejson.tier`)
- ❌ **code.json's usage type isn't an exemption**: Fail (`codejson.usage-type`)

**Not checked by this version.** A person needs to fill these in:

- State the Benefits of Open Sourcing the Project
- State the Risks of Open Sourcing the Project
- Code Review
- Review Repository Details
- Additional Notes & Questions
- Sign off on risk acceptance of open-sourcing the software product
- Flipping the Switch: Making the Repository Public

<!-- outbounder:end summary -->

This is a review process to approve CMS-developed software to be released open source. If you would like your repository to be released, please complete the following steps.

[Prerequisites](#prerequisites)

[State the Benefits of Open Sourcing the Project](#state-the-benefits-of-open-sourcing-the-project)

[State the Risks of Open Sourcing the Project](#state-the-risks-of-open-sourcing-the-project)

[Questions](#questions)

[Code Review](#code-review)

[Code Analysis](#code-analysis)

[Review Licensing](#review-licensing)

[Review Commit History](#review-commit-history)

[Review Repository Hygiene](#review-repository-hygiene)

[Review Project Metadata](#review-project-metadata)

[Review Repository Details](#review-repository-details)

[Additional Notes & Questions](#additional-notes--questions)

[Sign off on risk acceptance of open-sourcing the software product](#sign-off-on-risk-acceptance-of-open-sourcing-the-software-product)

[Flipping the Switch: Making the Repository Public](#flipping-the-switch-making-the-repository-public)

### Prerequisites
**Your project should be stored in a GitHub repository**
If you are new to GitHub or repositories, checkout the OSPO's [Beginner Guide to Creating GitHub Repos](https://dsacms.github.io/ospo-guide/resources/beginner-guide-github-repos/) before moving on to the next steps.

Does your repository align with the requirements of a Tier 1 project? To verify:

- Review the flowchart or use `tier-determiner.py` provided in the [README.md](https://github.com/DSACMS/repo-scaffolder?tab=readme-ov-file#need-help-picking-a-maturity-tier).
- Read more about [Tier 1](https://github.com/DSACMS/repo-scaffolder/tree/main/tier1) and the overall [CMS OSPO maturity model framework](https://github.com/DSACMS/repo-scaffolder/blob/main/maturity-model-tiers.md).

#### Results

<!-- outbounder:begin prerequisites -->

**Blocking (1)**

❌ **code.json's tier matches the tier being reviewed**: Fail (`codejson.tier`)

This review is for Tier 1, but code.json says Tier 2.

1. If the project is Tier 1, set `maturityModelTier` to 1 in code.json.
2. If it's really Tier 2, review it against the Tier 2 checklist instead.

<!-- outbounder:end prerequisites -->

### State the Benefits of Open Sourcing the Project

- [ ] **Cost Savings**

  By making the project freely available, this reduces licensing and acquisition costs.

- [ ] **Ease of Repurposing**

  The open nature of the code allows users to modify and adapt the software to suit their specific needs, fostering customization and flexibility.

- [ ] **Minimization of Vendor Lock-in/Flexibility of Vendor Choice**

  Users are not tied to a single vendor, providing the freedom to choose between different vendors.

- [ ] **Enable Transparency**

  The source code is accessible and visible to anyone, promoting transparency in how the software functions, which helps build trust.

- [ ] **Enable extension/extensibility**

  Users can extend and enhance the functionality of the software by adding their own features.

- [ ] **Increase Interoperability**

  Planning in the open enables future compatibility and interoperability between different systems and software applications.

- [ ] **Facilitate Experimentation/Early Adoption**

  Working in the open encourages experimentation and early adoption of cutting-edge technologies, leading to faster innovation and improvement in software capabilities.

### State the Risks of Open Sourcing the Project

- [ ] **Security Risks**

  Vulnerabilities may be exposed if the code is not thoroughly reviewed, potentially leading to security breaches or exploitation. (See: [SECURITY.md]({{cookiecutter.project_slug}}/SECURITY.md)) Does this project connect to any CMS-internal only systems? Does this project require authorization or authentication to operate? Does this project detail any non-public directories of CMS/HHS systems or people?

- [ ] **Financial Risks**

  Costs may arise from maintaining code, community engagement, addressing security concerns, subscription costs, hardware costs, specialized tooling or infrastructure costs among others. Does this project require any ongoing financial costs or subscription fees? (e.g., Cloud Hosting, Specialized build systems, paid maintainers, paid libraries or dependencies.)

- [ ] **Privacy Risks**

  Does this project require access to non-public, non-synthetic PII, PHI, or other internal-only CMS systems containing such data or information?

### Questions

- Does the code contain or touch any private information such as Personal Identifiable Information (PII) or Protected Health Information (PHI)?

  - Can it be removed? Is it absolutely needed to function? Can it be shipped with synthetic data instead?

- Does the code interface with any of CMS’ internal-only systems (e.g. mainframes, JIRA instances, databases, etc…)?

- Does the repository contain any keys or credentials to access or authenticate with CMS’ systems?
  - Can it be removed or is it needed?

If you answered “yes” to any of the above questions, your project may be ‘sensitive’ in nature, and require a more thorough review before sharing publicly. Please reach out to opensource@cms.hhs.gov for guidance. If you answer yes to any of these questions above, it is best to seek guidance _before_ releasing open source.

#### Results

<!-- outbounder:begin questions -->

outbounder can't answer these questions, but the history checks below are evidence for each one. Details are under Review Commit History.

**Private information (PII or PHI)**

- ⚠️ **No PII numbers in the history**: Couldn't check (`history.pii`)
- ⚠️ **No data files in the history**: Couldn't check (`history.data-files`)

Answer: _to be filled in by a person._

**CMS internal-only systems**

- ⚠️ **No internal URLs or IP addresses in the history**: Couldn't check (`history.internal-hosts`)

Hosts are only part of the answer: code can reach an internal system without naming its host.

Answer: _to be filled in by a person._

**Keys or credentials**

- ⚠️ **No passwords, keys or tokens in the history**: Couldn't check (`history.secrets`)
- ⚠️ **No credential files were ever committed**: Couldn't check (`history.sensitive-files`)

Answer: _to be filled in by a person._

<!-- outbounder:end questions -->

### Code Review

The existing codebase should be given a one time, top-to-bottom code quality and security vulnerability review by two (or more) engineers who have written production code within the past two years, in the languages used in the project Engineers should review credential management practices with the development team to ensure that any keys, passwords, or other sensitive configurations are not checked into source code or in the git history.

The engineers can be federal government employees or trusted partners from outside the agency from other contracts, or from independent testing contracts. Their names, organizations, comments and approval/disapproval on the overall codebase should be tracked in this document.

To provide independent review, ideally the engineers should not have been involved in the development of the software product. This includes engineers who wrote part of the software or who directly provided technical direction and oversight in the creation of the software.

As part of the code review, engineers should reference modern listings of the most significant software security vulnerabilities. For instance, an acceptable description would be that the engineers showed how they used automated tools and manual review to check each item in [OWASP's current 10 Most Critical Web Application Security Risks](https://owasp.org/www-project-top-ten/).

#### Results

_Insert Review Here_

### Code Analysis

A best practice and a requirement for releasing a repository open source at many parts of CMS is to run at least one automated tool for code analysis (such as static code analysis, repolinters, secret scanners) on the codebase to detect for security vulnerabilities or sensitive information, and results have been appropriately addressed. Even if all findings are eventually fixed, if the initial scans revealed significant, severe vulnerabilities(such as SQL injection vulnerabilities), this may indicate that the software development team was not adhering to the best practices required for open source public release, and should be given additional review.

Ideally, automated tooling for code analysis should be incorporated as a regularly scheduled part of the software development lifecycle. The development team should briefly document how frequently they commit to running these automated scanning tools, and how they will be running these tests, and who will be monitoring, interpreting, and acting upon the results.

#### Toolkit

Below is a list of suggested tools to run for code analysis:

| Tool            |                                      Description                                       |                                                                                                             Link                                                                                                              |
| :-------------- | :------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| Repo Linter     |             Lint repositories for common issues such as missing files etc.             |                                                                                            https://github.com/todogroup/repolinter                                                                                            |
| gitleaks        |                   Protect and discover secrets using Gitleaks :key:                    | https://github.com/gitleaks/gitleaks <br /> Use and run [gitleaks.yml](https://github.com/DSACMS/repo-scaffolder/blob/main/tier1/%7B%7Bcookiecutter.project_slug%7D%7D/.github/workflows/gitleaks.yml) provided in repository |
| git filter-repo | Entirely remove unwanted files / files with sensitive data from a repository's history |                                                   https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository                                                    |

#### Results

<!-- outbounder:begin code-analysis -->

Secret scanning used gitleaks 8.30.1 with its built-in rules plus the CMS rules, over the history listed under Review Commit History. This version doesn't run static analysis (such as CodeQL), so a person needs to do that part.

**Blocking (1)**

⚠️ **No passwords, keys or tokens in the history**: Couldn't check (`history.secrets`)

Nothing turned up in the history that was scanned, but the scan didn't cover everything (see the scan coverage checks), so this can't pass yet.

<!-- outbounder:end code-analysis -->

### Review Licensing

Ensure that acceptable licensing is decided for the project. Most often, software released as open source by the federal government does so under the Creative Commons Zero 1.0
license.

Suggested licensing:

**Public Domain**

This project is in the public domain within the United States, and copyright and related rights in the work worldwide are waived through the CC0 1.0 Universal public domain dedication.

All contributions to this project will be released under the CC0 dedication. By submitting a pull request, you are agreeing to comply with this waiver of copyright interest.

If your project is not being dedicated to the public domain under CC0, due to being work for hire, or some other documented reason, then choosing another [OSI approved license](https://opensource.org/license) is the next best thing.

#### Results

<!-- outbounder:begin licensing -->

**Blocking (2)**

❌ **LICENSE includes "license"**: Fail (`hygiene.license-contains-license`)

LICENSE is missing.

1. Create LICENSE at the top of the repo, with the section below.

```markdown
# License 
Remove this line and attach the license that is being used for this project. For helping choosing a license, visit this website: https://choosealicense.com/
```

_repolinter said: Pass_

⚠️ **code.json's license matches the LICENSE file**: Couldn't check (`codejson.license`)

outbounder doesn't recognize the license text in license.md, so a person needs to check that it matches code.json (MIT).

**Passed (1)**

- ✅ LICENSE exists (`hygiene.license-file-exists`) · repolinter said: Pass

<!-- outbounder:end licensing -->

### Review Commit History

Review the history of commits to the version control system used, and whether the team prefers to clean (e.g.,rebase) this history before releasing to the public.

If not rebasing, verify that:

1. There are no obscene or impolite remarks in comments or commit history
2. There are no sensitive internal URLs/IP addresses in comments or commit history
3. There are no credential files such as passwords, API/SSH/GPG keys checked into the repo

Consider using the following tools to perform the tasks above:

| Tool            | Description                                                                                             | Link                                                                                                                                                                                                                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| gitleaks        | Open source tool that detects and prevents secrets (passwords/api/ssh keys) checked-in to your git repo | https://github.com/gitleaks/gitleaks https://akashchandwani.medium.com/what-is-gitleaks-and-how-to-use-it-a05f2fb5b034 <br /> Use and run [gitleaks.yml](https://github.com/DSACMS/repo-scaffolder/blob/main/tier1/%7B%7Bcookiecutter.project_slug%7D%7D/.github/workflows/gitleaks.yml) provided in repository |
| git filter-repo | Entirely remove unwanted files / files with sensitive data from a repository's history                  | https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository                                                                                                                                                                                      |

#### Results

<!-- outbounder:begin commit-history -->

Scanned 1 commit across 1 branch, 0 tags and 0 old pull requests.

**Blocking (6)**

⚠️ **No data files in the history**: Couldn't check (`history.data-files`)

Nothing turned up in the history that was scanned, but the scan didn't cover everything (see the scan coverage checks), so this can't pass yet.

⚠️ **No internal URLs or IP addresses in the history**: Couldn't check (`history.internal-hosts`)

Nothing turned up in the history that was scanned, but the scan didn't cover everything (see the scan coverage checks), so this can't pass yet.

⚠️ **No PII numbers in the history**: Couldn't check (`history.pii`)

Nothing turned up in the history that was scanned, but the scan didn't cover everything (see the scan coverage checks), so this can't pass yet.

⚠️ **The scan covers old pull requests**: Couldn't check (`history.pull-request-refs`)

The local copy has no old pull requests, so they weren't scanned. GitHub says the repo has 3 old pull requests.

1. In the repo, run `git fetch origin '+refs/pull/*/head:refs/remotes/origin/pull/*'`.
2. Or check the repo on GitHub instead: `outbounder check ORG/REPO --tier 1`.

⚠️ **No passwords, keys or tokens in the history**: Couldn't check (`history.secrets`)

Nothing turned up in the history that was scanned, but the scan didn't cover everything (see the scan coverage checks), so this can't pass yet.

⚠️ **No credential files were ever committed**: Couldn't check (`history.sensitive-files`)

Nothing turned up in the history that was scanned, but the scan didn't cover everything (see the scan coverage checks), so this can't pass yet.

**Warnings (1)**

⚠️ **No rude language in the history**: Couldn't check (`history.impolite`)

Nothing turned up in the history that was scanned, but the scan didn't cover everything (see the scan coverage checks), so this can't pass yet.

**For your information (2)**

🔎 **Email addresses that become public**: Needs a person (`history.emails`)

Found 2 email addresses in commits that aren't .gov or .mil addresses. They become public with the history. This is for your information and doesn't block.

- `F0001` commit author or committer, commit `a9493c82ed16` (in the history only) · `author@example.com`
- `F0002` commit author or committer, commit `a9493c82ed16` (in the history only) · `committer@example.com`

1. If someone wants their address kept private, rewrite the history with `git filter-repo --mailmap`, or start the repo with fresh history.

⚠️ **gitleaks suppressions in the repo**: Couldn't check (`history.suppressions`)

Nothing turned up in the history that was scanned, but the scan didn't cover everything (see the scan coverage checks), so this can't pass yet.

**Passed (1)**

- ✅ The scan covers the full history (`history.full-history`)

**Hosts found in the history**

1 well-known public, local or example host was ignored.

<!-- outbounder:end commit-history -->

### Review Repository Hygiene

As part of our repository hygiene requirements, the project must include certain files and sections. Using repolinter will help identify missing files and content that will need to be added to your repository before outbounding.

#### Running repolinter on your repository locally

1. Install repolinter

```
npm install -g repolinter
```

2. Add [repolinter.json](https://github.com/DSACMS/repo-scaffolder/blob/main/tier1/%7B%7Bcookiecutter.project_slug%7D%7D/repolinter.json) to the root directory of your project

3. Run command:

```
repolinter lint .
```

4. The result produces a list of files section existence checks, indicating whether each requirement was met or not.

![repolinter results](../assets/images/repolinter-results.png)

#### Running repolinter on your repository via GitHub Actions

1. Add the tier-specific [repoHygieneCheck.yml](https://github.com/DSACMS/repo-scaffolder/blob/main/tier1/%7B%7Bcookiecutter.project_slug%7D%7D/.github/workflows/repoHygieneCheck.yml) to the github directory of your project. The file includes a job that runs repolinter called [repolinter-checks](https://github.com/DSACMS/repo-scaffolder/blob/main/tier1/%7B%7Bcookiecutter.project_slug%7D%7D/.github/workflows/repoHygieneCheck.yml#L56)

2. Manually trigger the workflow

3. The results produces an issue on the repository with a list of file and section existence checks, indicating whether each requirement was met or not

#### Review Content

<!-- outbounder:begin review-content -->

The project should include the following files and sections [(link to templates)]({{cookiecutter.project_slug}}):

- [x] **LICENSE**

  _License of your project, whether public domain (CC0) or other OSI-approved License. Using
  ‘vanilla’ license text will allow for GitHub to auto-label the license information on the
  repository landing page._

- [ ] **code.json**

  _Contains metadata about the project, refer to [Review Project Metadata](#review-project-metadata)_

- [x] **README.md**

  _An essential guide that gives viewers a detailed description of your project_

| Section             | Description                                                                                                                                                                                                                                                                                     | Included? |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| Project Description | This should be 1-3 sentence short description of the project that can be used as a 'one-liner' to describe the repo. A best practice is using this same language as the official 'description' on a GitHub repo landing page.                                                                   | — |
| About the Project   | This should be a longer-form description of the project. It can include history, background, details, problem statements, links to design documents or other supporting materials, or any other information/context that a user or contributor might be interested in.                          | ❌ |
| Core Team           | This information helps with succession planning and provenance for security compliance and remediation. It helps future users and contributors understand where the code originated.                                                                                                            | ❌ |
| Policies            | This section is to explicitly link to Federal policies and guidelines that are required or recommended for Federal projects to comply with, such as Accessibility (508), Interoperability, Anti-deficiency, Security, Licensing, and other policies that can vary between agencies and domains. | ❌ |
| Public Domain       | A best practice is to list the LICENSE under which a project is released at the bottom of the README. In most cases for Federal repos, we default to Creative Commons Zero 1.0 International (world-wide public domain).                                                                        | ❌ |

- [ ] **COMMUNITY.md**

  _Outlines the community members, roles, responsibilities, and guidelines for participating in the project._

| Section                  | Description                                                                                                                                                                                                                | Included |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Table of Project Members | Who are the points of contact in your project who are responsible/accountable for the project? This can often be an engineering or design manager or leader, who may or may not be the primary maintainers of the project. | ❌ |

- [x] **CONTRIBUTING.md**

  _Provides guidance on how users can run your project and make contributions to it_

| Section               | Description                                                                                                                                                                                                                                                                                          | Included |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Getting Started       | Includes installation steps, prerequisites for installation, and instructions for working with the source code.                                                                                                                                                                                      | ✅ |
| Building dependencies | This step is often skipped, so don't forget to include the steps needed to install on your platform. If your project can be multi-platform, this is an excellent place for first time contributors to send patches.                                                                                  | ❌ |
| Building the Project  | Be sure to include build scripts and instructions, not just the source code itself!                                                                                                                                                                                                                  | ❌ |
| Writing Issues        | Make a brief statement about where to file issues, and conventions for doing so. Link to ISSUE_TEMPLATE.md file.                                                                                                                                                                                     | ❌ |
| Policies              | This section is here to explicitly link to Federal policies and guidelines that are required or recommended for Federal projects to comply with, such as Accessibility (508), Interoperability, Anti-deficiency, Security, Licensing, and other policies that can vary between agencies and domains. | ✅ |
| Public Domain         | This section is to explicitly link to Federal policies and guidelines that are required or recommended for Federal projects to comply with, such as Accessibility (508), Interoperability, Anti-deficiency, Security, Licensing, and other policies that can vary between agencies and domains.      | ❌ |

- [x] **SECURITY.md**

  _Details security policies and procedures_

- [ ] **repolinter.json**

  _Lints repository for missing files and sections above_

<!-- outbounder:end review-content -->

#### Communications Style Guide

As you are writing content about the repository, consider the following when describing the project, the agency, and how work is done:

- **Focus on solutions, not problems**
  _Rather than describing the negatives and shortcomings of an existing project, process, or group, focus on highlighting the benefits, outcomes, and positive impacts of the solution. Be constructive and accentuate the positive._
- **Use Plain Language**
  _Be clear and concise when explaining concepts. Avoid jargon unless it is necessary and well-defined. Use active voice to be clearer and more engaging._
- **Focus on the audience**
  _Write for a broad audience, ensuring that developers, stakeholders, end-users, and viewers of all skill levels can understand and engage with the content._

Please refer to the style guides below for additional tips and guidance:

- CMS Resources
  - [Guidelines for Effective Writing](https://www.cms.gov/training-education/learn/find-tools-to-help-you-help-others/guidelines-for-effective-writing)
  - [Tone of Voice section in Branding Guide](https://www.cms.gov/About-CMS/Agency-Information/CMS-Brand-Identity/Downloads/Branding-Guide.pdf)
  - [2020 Plain Writing Report](https://www.medicare.gov/media/2020-Annual-Plain-Writing-Report.pdf)
- [18F Style Guide](https://guides.18f.org/content-guide/our-style/)
- [UK Content Style Guide](https://design.homeoffice.gov.uk/content-style-guide/designing-for-limited-english)

#### Results

<!-- outbounder:begin hygiene -->

**Blocking (15)**

❌ **COMMUNITY.md has a Project Members section**: Fail (`hygiene.community-contains-table-of-project-members`)

COMMUNITY.md is missing.

1. Create COMMUNITY.md at the top of the repo, with the section below.

```markdown
## Project Members 
<!-- TODO: Who are the points of contact in your project who are responsible/accountable for the project? This can often be an engineering or design manager or leader, who may or may not be the primary maintainers of the project. 
 Roles to include, but not limited to: Project Owner, Technical Lead, Developers/Contributors, Community Manager, Security Team, Policy Advisor, Contracting Officer's Representative, Compliance Officer, Procurement Officer --> 

{{ cookiecutter.project_repo_name }} is supported by a dedicated team of individuals fulfilling various roles to ensure its success, security, and alignment with government standards and agency goals.

| Role   | Name    | Affiliation    |
| :----- | :------ | :------------- |
| {role} | {names} | {affiliations} |
```

_repolinter said: Pass_

❌ **COMMUNITY.md exists**: Fail (`hygiene.community-file-exists`)

COMMUNITY.md is missing.

1. Create COMMUNITY.md at the top of the repo.

_repolinter said: Fail_

❌ **CONTRIBUTING.md has a Building Dependencies section**: Fail (`hygiene.contributing-contains-building-dependencies`)

The Building Dependencies section has a heading but nothing under it.

1. In CONTRIBUTING.md, write the Building Dependencies section under its heading (line 6). The template below says what belongs there.

```markdown
### Building Dependencies 
<!--- TODO: This step is often skipped, so don't forget to include the steps needed to install on your platform. If you project can be multi-platform, this is an excellent place for first time contributors to send patches!-->
```

_repolinter said: Pass_

❌ **CONTRIBUTING.md has a Building the Project section**: Fail (`hygiene.contributing-contains-building-the-project`)

CONTRIBUTING.md has no `### Building the Project` section.

1. Add the section below to CONTRIBUTING.md, and replace any template text with details about this project.

```markdown
### Building the Project 
<!--- TODO: Be sure to include build scripts and instructions, not just the source code itself! -->
```

_repolinter said: Fail_

❌ **CONTRIBUTING.md has a Public Domain section**: Fail (`hygiene.contributing-contains-public-domain`)

CONTRIBUTING.md has no `## Public Domain` section.

1. Add the section below to CONTRIBUTING.md, and replace any template text with details about this project.

```markdown
## Public Domain 
This project is in the public domain within the United States, and copyright and related rights in the work worldwide are waived through the [CC0 1.0 Universal public domain dedication](https://creativecommons.org/publicdomain/zero/1.0/) as indicated in [LICENSE](LICENSE).
 All contributions to this project will be released under the CC0 dedication. By submitting a pull request or issue, you are agreeing to comply with this waiver of copyright interest.
```

_repolinter said: Fail_

❌ **CONTRIBUTING.md has a Security and Responsible Disclosure Policy section**: Fail (`hygiene.contributing-contains-security-and-responsible-disclosure-policy`)

CONTRIBUTING.md has no `### Security and Responsible Disclosure Policy` section.

1. Add the section below to CONTRIBUTING.md, and replace any template text with details about this project.

```markdown
### Security and Responsible Disclosure Policy 
*Submit a vulnerability:* Vulnerability reports can be submitted through [Bugcrowd](https://bugcrowd.com/cms-vdp). Reports may be submitted anonymously. If you share contact information, we will acknowledge receipt of your report within 3 business days.
 For more information about our Security, Vulnerability, and Responsible Disclosure Policies, see [SECURITY.md](SECURITY.md).
```

_repolinter said: Fail_

❌ **CONTRIBUTING.md has a Writing Issues section**: Fail (`hygiene.contributing-contains-writing-issues`)

CONTRIBUTING.md has no `### Writing Issues` section.

1. Add the section below to CONTRIBUTING.md, and replace any template text with details about this project.

```markdown
### Writing Issues 
<!--- TODO: Example Issue Guides
 When creating an issue please try to adhere to the following format:
 module-name: One line summary of the issue (less than 72 characters)
 ### Expected behavior
 As concisely as possible, describe the expected behavior.
 ### Actual behavior
 As concisely as possible, describe the observed behavior.
 ### Steps to reproduce the behavior
 List all relevant steps to reproduce the observed behavior.
 see our .github/ISSUE_TEMPLATE.md for more examples.
 -->
```

_repolinter said: Fail_

❌ **LICENSE includes "license"**: Fail (`hygiene.license-contains-license`)

LICENSE is missing.

1. Create LICENSE at the top of the repo, with the section below.

```markdown
# License 
Remove this line and attach the license that is being used for this project. For helping choosing a license, visit this website: https://choosealicense.com/
```

_repolinter said: Pass_

❌ **README.md has an About the Project section**: Fail (`hygiene.readme-contains-about-the-project`)

The About the Project section has a heading but nothing under it.

1. In README.md, write the About the Project section under its heading (line 4). The template below says what belongs there.

```markdown
## About the Project 
<!-- This should be a longer-form description of the project. It can include history, background, details, problem statements, links to design documents or other supporting materials, or any other information/context that a user or contributor might be interested in. -->
```

_repolinter said: Pass_

❌ **README.md has a Core Team section**: Fail (`hygiene.readme-contains-core-team`)

The Core Team section is inside a comment, so readers can't see it.

1. In README.md, move the Core Team section (line 8) out of the comment it's in.
2. Fill it in with details about this project.

_repolinter said: Pass_

❌ **README.md has an Open Source Policy section**: Fail (`hygiene.readme-contains-open-source-policy`)

README.md has no `### Open Source Policy` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
### Open Source Policy 
We adhere to the [CMS Open Source Policy](https://github.com/CMSGov/cms-open-source-policy). If you have any questions, just [shoot us an email](mailto:opensource@cms.hhs.gov).
```

_repolinter said: Fail_

❌ **README.md has a Policies section**: Fail (`hygiene.readme-contains-policies`)

README.md has no `## Policies` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Policies
```

_repolinter said: Fail_

❌ **README.md has a Public Domain section**: Fail (`hygiene.readme-contains-public-domain`)

README.md has no `## Public Domain` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Public Domain 
This project is in the public domain within the United States, and copyright and related rights in the work worldwide are waived through the [CC0 1.0 Universal public domain dedication](https://creativecommons.org/publicdomain/zero/1.0/) as indicated in [LICENSE](LICENSE).
All contributions to this project will be released under the CC0 dedication. By submitting a pull request or issue, you are agreeing to comply with this waiver of copyright interest.
```

_repolinter said: Fail_

❌ **README.md has a Software Bill of Materials (SBOM) section**: Fail (`hygiene.readme-contains-sbom`)

README.md has no `### Software Bill of Materials (SBOM)` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
### Software Bill of Materials (SBOM) 
A Software Bill of Materials (SBOM) is a formal record containing the details and supply chain relationships of various components used in building software.
In the spirit of [Executive Order 14028 - Improving the Nation's Cyber Security](https://www.gsa.gov/technology/it-contract-vehicles-and-purchasing-programs/information-technology-category/it-security/executive-order-14028), a SBOM for this repository is provided here: https://github.com/{repo_org}/{repo_name}/network/dependencies.
For more information and resources about SBOMs, visit: https://www.cisa.gov/sbom.
```

_repolinter said: Fail_

❌ **README.md has a Security and Responsible Disclosure Policy section**: Fail (`hygiene.readme-contains-security-and-responsible-disclosure-policy`)

README.md has no `### Security and Responsible Disclosure Policy` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
### Security and Responsible Disclosure Policy 
*Submit a vulnerability:* Vulnerability reports can be submitted through [Bugcrowd](https://bugcrowd.com/cms-vdp). Reports may be submitted anonymously. If you share contact information, we will acknowledge receipt of your report within 3 business days.
For more information about our Security, Vulnerability, and Responsible Disclosure Policies, see [SECURITY.md](SECURITY.md).
```

_repolinter said: Fail_

**Warnings (20)**

❌ **CONTRIBUTING.md has a Coding Style and Linters section**: Fail (`hygiene.contributing-contains-coding-style-and-linters`)

CONTRIBUTING.md has no `### Coding Style and Linters` section.

1. Add the section below to CONTRIBUTING.md, and replace any template text with details about this project.

```markdown
### Coding Style and Linters 
<!--- TODO: HIGHLY ENCOURAGED. Specific tools will vary between different languages/frameworks (e.g. Black for python, eslint for JavaScript, etc...)
1. Mention any style guides you adhere to (e.g. pep8, etc...)
2. Mention any linters your project uses (e.g. flake8, jslint, etc...)
3. Mention any naming conventions your project uses (e.g. Semantic Versioning, CamelCasing, etc...)
4. Mention any other content guidelines the project adheres to (e.g. plainlanguage.gov, etc...)
-->
```

_repolinter said: Fail_

❌ **CONTRIBUTING.md has a Documentation section**: Fail (`hygiene.contributing-contains-documentation`)

CONTRIBUTING.md has no `## Documentation` section.

1. Add the section below to CONTRIBUTING.md, and replace any template text with details about this project.

```markdown
## Documentation 
<!-- TODO: Documentation Example 
We also welcome improvements to the project documentation or to the existing docs. Please file an [issue](https://github.com/{{ cookiecutter.project_org }}/{{ cookiecutter.project_repo_name }}/issues).
 -->
```

_repolinter said: Fail_

❌ **CONTRIBUTING.md has a How to Contribute section**: Fail (`hygiene.contributing-contains-how-to-contribute`)

CONTRIBUTING.md has no `## How to Contribute` section.

1. Add the section below to CONTRIBUTING.md, and replace any template text with details about this project.

```markdown
We're so thankful you're considering contributing to an [open source project of the U.S. government](https://code.gov/)! If you're unsure about anything, just ask -- or submit the issue or pull request anyway. The worst that can happen is you'll be politely asked to change something. We appreciate all friendly contributions.
 
 We encourage you to read this project's CONTRIBUTING policy (you are here), its [LICENSE](LICENSE.md), and its [README](README.md).
```

_repolinter said: Fail_

❌ **CONTRIBUTING.md has a Testing Conventions section**: Fail (`hygiene.contributing-contains-testing-conventions`)

CONTRIBUTING.md has no `### Testing Conventions` section.

1. Add the section below to CONTRIBUTING.md, and replace any template text with details about this project.

```markdown
### Testing Conventions 
<!--- TODO: Discuss where tests can be found, how they are run, and what kind of tests/coverage strategy and goals the project has. -->
```

_repolinter said: Fail_

❌ **CONTRIBUTING.md has a Workflow and Branching section**: Fail (`hygiene.contributing-contains-workflow-and-branching`)

CONTRIBUTING.md has no `### Workflow and Branching` section.

1. Add the section below to CONTRIBUTING.md, and replace any template text with details about this project.

```markdown
### Workflow and Branching 
<!--- TODO: Workflow Example
We follow the [GitHub Flow Workflow](https://guides.github.com/introduction/flow/)
1.  Fork the project
2.  Check out the `main` branch
3.  Create a feature branch
4.  Write code and tests for your change
5.  From your branch, make a pull request against `{{ cookiecutter.project_org }}/{{ cookiecutter.project_repo_name }}/main`
6.  Work with repo maintainers to get your change reviewed
7.  Wait for your change to be pulled into `{{ cookiecutter.project_org }}/{{ cookiecutter.project_repo_name }}/main`
8.  Delete your feature branch
-->
```

_repolinter said: Fail_

❌ **README.md has an Agency Mission section**: Fail (`hygiene.readme-contains-agency-mission`)

README.md has no `## Agency Mission` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Agency Mission 
<!-- Provide the mission of the agency and how this project aligns. -->
```

_repolinter said: Fail_

❌ **README.md has a Branching Model section**: Fail (`hygiene.readme-contains-branching-model`)

README.md has no `## Branching Model` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Branching Model 
 <!-- TODO - with example below:
 This project follows [trunk-based development](https://trunkbaseddevelopment.com/), which means:

* Make small changes in [short-lived feature branches](https://trunkbaseddevelopment.com/short-lived-feature-branches/) and merge to `main` frequently.
* Be open to submitting multiple small pull requests for a single ticket (i.e. reference the same ticket across multiple pull requests).
* Treat each change you merge to `main` as immediately deployable to production. Do not merge changes that depend on subsequent changes you plan to make, even if you plan to make those changes shortly.
* Ticket any unfinished or partially finished work.
* Tests should be written for changes introduced, and adhere to the text percentage threshold determined by the project.

This project uses **continuous deployment** using [Github Actions](https://github.com/features/actions) which is configured in the [./github/workflows](.github/workflows) directory.

Pull-requests are merged to `main` and the changes are immediately deployed to the development environment. Releases are created to push changes to production.-->
```

_repolinter said: Fail_

❌ **README.md has a Codeowners section**: Fail (`hygiene.readme-contains-codeowners`)

README.md has no `## Codeowners` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Codeowners 
 The contents of this repository are managed by {responsible organization(s)}. Those responsible for the code and documentation in this repository can be found in [COMMUNITY.md](COMMUNITY.md).
```

_repolinter said: Fail_

❌ **README.md has a Coding Style and Linters section**: Fail (`hygiene.readme-contains-coding-style-and-linters`)

README.md has no `## Coding Style and Linters` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Coding Style and Linters 
<!-- TODO - Add the repo's linting and code style guidelines --> 
 Each application has its own linting and testing guidelines. Lint and code tests are run on each commit, so linters and tests should be run locally before commiting.
```

_repolinter said: Fail_

❌ **README.md has a Community section**: Fail (`hygiene.readme-contains-community`)

README.md has no `## Community` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Community 
The {name_of_project_here} team is taking a community-first and open source approach to the product development of this tool. We believe government software should be made in the open and be built and licensed such that anyone can download the code, run it themselves without paying money to third parties or using proprietary software, and use it as they will.

We know that we can learn from a wide variety of communities, including those who will use or will be impacted by the tool, who are experts in technology, or who have experience with similar technologies deployed in other spaces. We are dedicated to creating forums for continuous conversation and feedback to help shape the design and development of the tool.

We also recognize capacity building as a key part of involving a diverse open source community. We are doing our best to use accessible language, provide technical and process documents, and offer support to community members with a wide variety of backgrounds and skillsets.
```

_repolinter said: Pass_

❌ **README.md has a Community Guidelines section**: Fail (`hygiene.readme-contains-community-guidelines`)

README.md has no `## Community Guidelines` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Community Guidelines 
Principles and guidelines for participating in our open source community are can be found in [COMMUNITY.md](COMMUNITY.md). Please read them before joining or starting a conversation in this repo or one of the channels listed below. All community members and participants are expected to adhere to the community guidelines and code of conduct when participating in community spaces including: code repositories, communication channels and venues, and events.
```

_repolinter said: Fail_

❌ **README.md has a Contributing section**: Fail (`hygiene.readme-contains-contributing`)

README.md has no `## Contributing` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Contributing 
Thank you for considering contributing to an Open Source project of the US Government! For more information about our contribution guidelines, see [CONTRIBUTING.md](CONTRIBUTING.md).
```

_repolinter said: Fail_

❌ **README.md has a Development and Software Delivery Lifecycle section**: Fail (`hygiene.readme-contains-development-and-software-delivery-lifecycle`)

README.md has no `## Development and Software Delivery Lifecycle` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Development and Software Delivery Lifecycle 
The following guide is for members of the project team who have access to the repository as well as code contributors. The main difference between internal and external contributions is that external contributors will need to fork the project and will not be able to merge their own pull requests. For more information on contributing, see: [CONTRIBUTING.md](./CONTRIBUTING.md).
```

_repolinter said: Fail_

❌ **README.md has a Documentation Index section**: Fail (`hygiene.readme-contains-documentation-index`)

README.md has no `## Documentation Index` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Documentation Index 
<!-- TODO: This is a like a 'table of contents' for your documentation. Tier 0/1 projects with simple README.md files without many sections may or may not need this, but it is still extremely helpful to provide 'bookmark' or 'anchor' links to specific sections of your file to be referenced in tickets, docs, or other communication channels. --> 
 **{list of .md at top directory and descriptions}**
```

_repolinter said: Fail_

❌ **README.md has a Feedback section**: Fail (`hygiene.readme-contains-feedback`)

The Feedback section still has template text: `{contact_email}`.

1. In README.md, replace `{contact_email}` in the Feedback section (line 12) with details about this project.

_repolinter said: Pass_

❌ **README.md has a Glossary section**: Fail (`hygiene.readme-contains-glossary`)

README.md has no `## Glossary` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Glossary 
Information about terminology and acronyms used in this documentation may be found in [GLOSSARY.md](GLOSSARY.md).
```

_repolinter said: Fail_

❌ **README.md has a Local Development section**: Fail (`hygiene.readme-contains-local-development`)

README.md has no `## Local Development` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Local Development 
<!--- TODO - with example below: 
This project is monorepo with several apps. Please see the [api](./api/README.md) and [frontend](./frontend/README.md) READMEs for information on spinning up those projects locally. Also see the project [documentation](./documentation) for more info. -->
```

_repolinter said: Fail_

❌ **README.md has a Project Mission section**: Fail (`hygiene.readme-contains-project-mission`)

README.md has no `## Project Mission` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Project Mission 
<!-- Provide the core mission and objectives driving this project. -->
```

_repolinter said: Fail_

❌ **README.md has a Repository Structure section**: Fail (`hygiene.readme-contains-repository-structure`)

README.md has no `## Repository Structure` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Repository Structure 
<!-- TODO: Using the 'tree -d' command can be a helpful way to generate this information, but, be sure to update it as the project evolves and changes over time. --> 
 <!--TREE START--><!--TREE END--> 
 **{list directories and descriptions}**
```

_repolinter said: Fail_

❌ **README.md has a Team Mission section**: Fail (`hygiene.readme-contains-team-mission`)

README.md has no `## Team Mission` section.

1. Add the section below to README.md, and replace any template text with details about this project.

```markdown
## Team Mission 
<!-- Provide the team's mission and how they work together. -->
```

_repolinter said: Fail_

**Passed (8)**

- ✅ CONTRIBUTING.md has a Getting Started section (`hygiene.contributing-contains-getting-started`) · repolinter said: Pass
- ✅ CONTRIBUTING.md has an Open Source Policy section (`hygiene.contributing-contains-open-source-policy`) · repolinter said: Pass
- ✅ CONTRIBUTING.md has a Policies section (`hygiene.contributing-contains-policies`) · repolinter said: Pass
- ✅ CONTRIBUTING.md exists (`hygiene.contributing-file-exists`) · repolinter said: Pass
- ✅ LICENSE exists (`hygiene.license-file-exists`) · repolinter said: Pass
- ✅ README.md exists (`hygiene.readme-file-exists`) · repolinter said: Pass
- ✅ SECURITY.md has a Security and Responsible Disclosure Policy section (`hygiene.security-contains-security-and-responsible-disclosure-policy`) · repolinter said: Pass
- ✅ SECURITY.md exists (`hygiene.security-file-exists`) · repolinter said: Pass

<!-- outbounder:end hygiene -->

### Review Project Metadata

As part of the [SHARE IT Act](https://www.congress.gov/bill/118th-congress/house-bill/9566/text), [Federal Source Code Policy](https://obamawhitehouse.archives.gov/sites/default/files/omb/memoranda/2016/m_16_21.pdf), and the agency’s software inventory tracking initiatives, each repository must contain a [code.json file](https://github.com/DSACMS/gov-codejson/blob/main/docs/metadata.md), storing metadata on your project.

For more information on code.json, please review the [gov-codejson documentation repository](https://github.com/DSACMS/gov-codejson).

#### Creating code.json on your repository

**Using form site**

Users can fill out a web form that creates a code.json file to be uploaded to a project's source code repository: https://dsacms.github.io/codejson-generator.

**Using automated-codejson-generator**

The [automated-codejson-generator](https://github.com/DSACMS/automated-codejson-generator) is a GitHub Action that automatically generates and maintains code.json files for federal open source repositories. It ensures schema consistency and automates various metadata calculations.

**Using the repo-scaffolder cookiecutter CLI**

1. Install cookiecutter
```
python3 -m pip install --user cookiecutter
```

2. In the `.github` directory, run the command:

```
cookiecutter . –directory=codejson
```

3. Answer various questions about your project.

4. A code.json file will be generated with your responses.

As you continue development in this repository, it is important to keep this file up-to-date. Our [automated-codejson-generator](https://github.com/DSACMS/automated-codejson-generator) can assist with updating this file.

#### Results

<!-- outbounder:begin metadata -->

**Blocking (4)**

⚠️ **code.json's license matches the LICENSE file**: Couldn't check (`codejson.license`)

outbounder doesn't recognize the license text in license.md, so a person needs to check that it matches code.json (MIT).

❌ **code.json's repositoryURL matches the repo**: Fail (`codejson.repository-url`)

code.json's `repositoryURL` is https://github.com/DSACMS/some-other-repo, but the repo is https://github.com/DSACMS/messy-example.

1. Set `repositoryURL` in code.json to https://github.com/DSACMS/messy-example.
2. If the repo moves at outbound, a person can override this with a reason.

❌ **code.json's tier matches the tier being reviewed**: Fail (`codejson.tier`)

This review is for Tier 1, but code.json says Tier 2.

1. If the project is Tier 1, set `maturityModelTier` to 1 in code.json.
2. If it's really Tier 2, review it against the Tier 2 checklist instead.

❌ **code.json's usage type isn't an exemption**: Fail (`codejson.usage-type`)

code.json lists `exemptByCIO` as its usage type, which exempts the code from being shared.

1. If the code is being released as open source, set `permissions.usageType` to `["openSource"]` and clear `exemptionText`.
2. If the exemption is right, the repo shouldn't be made public. Talk to the OSPO.

**Warnings (3)**

❌ **code.json has every required field filled in**: Fail (`codejson.complete`)

These required code.json fields are still blank: `contractNumber`.

1. In code.json, fill in `contractNumber` with details about this project.
2. If a field truly doesn't apply, a person can override this warning with a reason.

❌ **code.json's languages match the repo**: Fail (`codejson.languages`)

code.json lists `Python`, but outbounder didn't find it in the repo.

1. Remove `Python` from `languages` in code.json, or check the spelling against the names GitHub shows for the repo's languages.

❌ **code.json's tags include the repo's GitHub topics**: Fail (`codejson.tags`)

These GitHub topics aren't in code.json's tags: `claims`.

1. Add `claims` to `tags` in code.json.

**Passed (1)**

- ✅ code.json is valid (`codejson.valid`)

<!-- outbounder:end metadata -->

### Review Repository Details

The GitHub repository homepage features a concise description of the project, a list of
relevant topic tags, and general information about the repository to provide a
comprehensive overview for users and contributors.

**About Section:**

- [ ] Description

  _1-2 sentences describing the project_

- [ ] Website

  _Link to project’s website_

- [ ] Topics

  _Tags for project discoverability. Helpful topics to classify a repository include the
  repository's intended purpose, subject area, community, or language._

**Include in Home Page:**

- [ ] Releases
- [ ] Packages
- [ ] Deployments

#### Results

_Insert Review Here_

### Additional Notes & Questions

_Insert any notes or questions here_

### Sign off on risk acceptance of open-sourcing the software product

- **Date:** Add date
- **Repository Name:** Add repo-name

Before outbounding this repository, it’s important that the appropriate stakeholders review and acknowledge the risks and responsibilities associated with releasing the code to the public. This step ensures transparency and accountability while enabling informed decision making.

#### Security and Privacy Verification
- [ ] I acknowledge that this project does **NOT**:
  - [ ] contain any PII/PHI, or create an identifiable risk to the privacy of an individual.
  - [ ] interface with any CMS Internal Systems. 
  - [ ] contain any keys or credentials to authenticate with CMS systems.

#### National Security and Intelligence Verification
- [ ] I acknowledge that this project is **NOT**:
  - [ ] primarily for use in national security systems, as defined in Section 11103 of title 40, USC.
  - [ ] created by an agency or part of an agency that is an element of the intelligence community, as defined in section 3(4) of the National Security Act of 1947.
  - [ ] exempt under section 552(b) of title 5, USC (commonly known as the "Freedom of Information Act").

#### Export and Regulatory Compliance
- [ ] I acknowledge that this project is **NOT** prohibited under:
  - [ ] Export Administration Regulations.
  - [ ] International Traffic in Arms Regulations (ITAR).
  - [ ] Regulations of the Transportation Security Administration related to the protection of sensitive information.
  - [ ] Federal laws and regulations governing the sharing of classified information.

If all boxes have been checked, please proceed to the **Flipping the Switch** section below this one, otherwise, this section must be filled out and approved by the indicated stakeholders before public release.

After reviewing the materials prepared by the team that is working to open source the product, the business owner signs off on a risk acceptance for open-sourcing the software product.

Requesting sign off from key people on this request.

| Reviewer Organization          | Reviewer Name                                   | Reviewer's Recommendation                                                     |
| ------------------------------ | ----------------------------------------------- | ----------------------------------------------------------------------------- |
| Code Reviewer's Recommendation | CODE REVIEWER 1 CODE REVIEWER 2 CODE REVIEWER 3 | [Approved/Needs Approval] [Approved/Needs Approval] [Approved/Needs Approval] |
| ISSO                           | ISSO REVIEWER                                   | [Approved/Needs Approval]                                                     |
| ISG Technical Approval         | ISG REVIEWER                                    | [Approved/Needs Approval]                                                     |
| Business Owner(s)              | BUSINESS OWNER 1 BUSINESS OWNER 2               | [Approved/Needs Approval] [Approved/Needs Approval]                           |

### Flipping the Switch: Making the Repository Public

Once the repository has passed outbound review, we are ready “flip the switch” and officially make it public. Once made public, there are a couple of actions that need to be taken:

#### Repository Actions

Please enable the following features to enhance repository security and maintain code
quality:

- [ ] **Dependabot Alerts**

  _A GitHub Feature. Get notified when one of your dependencies has a vulnerability_

- [ ] **Secret Scanning Alerts**

  _A GitHub Feature. Get notified when a secret is pushed to this repository. Ideally set this up to run after each new commit is pushed to the Repository._

- [ ] **Branch Protections**

  _Ensures the integrity of important branches by preventing unauthorized actions like force pushes and requiring pull request reviews with specific checks before merging. Dev and main should be protected branches in the repository._

- [ ] **Git Branching**

  _After making the repository public, make sure there is a coherent git branching plan in place. For example: agree to merge feature related pull requests into dev but merge bug fixes into main instead of dev first._

- [ ] **Add Repolinter GH Action to CI**

  _For ongoing adherence to repository hygiene standards, integrate the [repolinter GitHub Action](https://github.com/DSACMS/metrics/blob/main/.github/workflows/checks.yml) into your CI pipeline. This addition enhances your workflow by automatically enforcing repository cleanliness standards._

- [ ] **Optional: DCO (Developer Certificate of Origin)**

  _Requires all commit messages to contain the Signed-off-by line with an email address that matches the commit author. The Developer Certificate of Origin (DCO) is a lightweight way for contributors to certify that they wrote or otherwise have the right to submit the code they are contributing to the project. The GitHub app to enforce DCO can be found [here](https://github.com/apps/dco) ._

#### Communications & Rollout 📣

Share the good news with communities both inside and outside CMS!

- [ ] **Draft a launch announcement**

Be sure to include the following information:

- Repo Description

  - Repo URL
  - Authoring Team Email Contact
  - Authoring Team URL
  - Authoring Team Slack Channel
  - Call to action (File issues, contribute PRs)

- [ ] **Post launch announcement to CMS slack channel**

  - #cms-opensource
  - #cms-api-community
  - #cms-data-community
  - #cms-engineering-community
  - #ai-community

- [ ] **Send a launch announcement email**

- [ ] **Add launch announcement to a Confluence Wiki Page**

#### Tracking 📈

Add your project to our inventories via code.json.

<!-- outbounder:begin tracking -->

- [x] **Add a completed code.json file to the repository**

<!-- outbounder:end tracking -->
