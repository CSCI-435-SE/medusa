# Issue #137 — keep leading -, =, + and @ in exported promotion codes

<!-- Exported from the Claude Code session transcript at
     ~/.claude/projects/-Users-alexgrapsas-medusa/bca072dc-2da9-45b2-9dfd-4b6272ce2004.jsonl
     Prompts and model output are verbatim. Tool calls are listed by name
     with their arguments; tool results are omitted for length. -->

Session `bca072dc-2da9-45b2-9dfd-4b6272ce2004`, started 2026-12-14 23:25:01, model `claude-opus-5`.

---

_**User (2026-12-14 23:25:01)**_

I'm working on CSCI 535 Sprint 4 for the Medusa project. Due Dec 15, 11:59 PM — this is the
last sprint of the semester.

Read these first, in this order:
- ~/csci535-notes/HANDOFF.md (entry point: team, repo, how to run and test things, known
  broken things, conventions, how I like to work)
- ~/csci535-notes/sprint4.md (this sprint's deliverables, rules, point weights, status board)
- ~/csci535-notes/sprint3-feedback.md (what I lost points on last sprint and why)

My task: implement issue #137 in CSCI-435-SE/medusa, "Promotion CSV export drops a leading
-, =, +, @ or tab from promotion codes". Written by lefecko, already assigned to me, already
on the Sprint 4 milestone, scope: small, type: bug. Read it with
`gh issue view 137 -R CSCI-435-SE/medusa`.

It's a bug in my own Sprint 4 work: PR #108 (issue #97, promotion CSV export) passes
preventCsvInjection: true to json2csv in
packages/core/core-flows/src/promotion/steps/export-promotions.ts, and that option strips the
leading character from every cell. Logan confirmed it by running json-2-csv on -SALE, =SALE,
@SALE, +SALE and -5OFF. The export's whole purpose is that it round-trips through the import,
so this breaks it. He lists three possible fixes in the issue and notes the customer, product
and order exports use the same option, so check whether they have it too.

Process rules that cost the most points, from the sprint spec:
- A TEAMMATE must post a spec review comment on the issue BEFORE I write code. It has to say
  what they checked. My own comment does not count — that cost me 4 points in Sprint 3. #137
  has no comments yet, so this needs requesting on Zulip early. I can post my own comment to
  claim it, give the scope justification and record design decisions with alternatives, but
  that is not the review.
- Every PR needs a Test Evidence table (one row per acceptance criterion: test, level, source
  of the expected value) and a Tech Debt section (Introduced / Encountered). Expected values
  must never be "what the code currently returns".
- `Closes #137` in the PR description, attach the PR to the Sprint 4 milestone.
- Merge only after a teammate approves the LATEST commit.
- Real SpecStory AI logs in ai-logs/sprint4/angrapsas/, named YYYY-MM-DD_<tool>_<short-slug>.md,
  linked from the issue or PR as a URL that opens the file itself.

Repo setup, important:
- ~/medusa is on branch chore/stryker-duplicate-product and is 48 commits BEHIND origin/develop.
  Do not work there.
- I already have a worktree at ~/medusa-133 for a different issue (#133). Don't touch it.
- Make a separate worktree: git worktree add ~/medusa-137 -b fix/issue-137-csv-injection-codes
  origin/develop
- A fresh worktree has no node_modules and no built packages. It needs `yarn install` and then
  `yarn build` (the full build, 80 packages, takes a few minutes) before tests will run. Use
  nvm 22: export NVM_DIR="$HOME/.nvm"; . /opt/homebrew/opt/nvm/nvm.sh; nvm use 22
- This change is in core-flows, which is Jest, not the dashboard's Vitest:
  yarn workspace @medusajs/core-flows test -- promotion

How I work: find the code myself first, then use AI to check my understanding — I have to be
able to explain every line of my own PRs. Verify claims by running things rather than asserting
from reading; prove a test fails without the fix. Don't post anything to GitHub (issues, PRs,
comments, reviews) without showing me the exact text first. Keep writing plain, no em dashes,
no AI-sounding scaffolding.

Start by reading the issue and the export step, and tell me what you find before changing
anything.

---

_**Agent (claude-opus-5 2026-12-14 23:25:03)**_

I'll start by reading your notes and the issue.

_**Agent (claude-opus-5 2026-12-14 23:25:04)**_

> tool: `Bash` — Read HANDOFF notes

_**Agent (claude-opus-5 2026-12-14 23:25:05)**_

> tool: `Bash` — Read sprint 4 notes

_**Agent (claude-opus-5 2026-12-14 23:25:05)**_

> tool: `Bash` — Read sprint 3 feedback

_**Agent (claude-opus-5 2026-12-14 23:25:09)**_

> tool: `Bash` — View issue 137

_**Agent (claude-opus-5 2026-12-14 23:25:10)**_

> tool: `Bash` — Show export step on develop

_**Agent (claude-opus-5 2026-12-14 23:25:15)**_

> tool: `Bash` — Find preventCsvInjection usages

_**Agent (claude-opus-5 2026-12-14 23:25:16)**_

> tool: `Bash` — Inspect json-2-csv package

_**Agent (claude-opus-5 2026-12-14 23:25:19)**_

> tool: `Bash` — Search preventCsvInjection in packages

_**Agent (claude-opus-5 2026-12-14 23:25:20)**_

> tool: `Bash` — Find injection logic in lib

_**Agent (claude-opus-5 2026-12-14 23:25:23)**_

> tool: `Bash` — Read injection prevention code

_**Agent (claude-opus-5 2026-12-14 23:25:29)**_

> tool: `Bash` — Read export helper

_**Agent (claude-opus-5 2026-12-14 23:25:30)**_

> tool: `Bash` — Read helper spec head

_**Agent (claude-opus-5 2026-12-14 23:25:35)**_

> tool: `Bash` — Reproduce the stripping behavior

_**Agent (claude-opus-5 2026-12-14 23:25:55)**_

> tool: `Bash` — Check promotion code validation

_**Agent (claude-opus-5 2026-12-14 23:25:56)**_

> tool: `Bash` — Check json2csv options and isNumber

_**Agent (claude-opus-5 2026-12-14 23:26:03)**_

> tool: `Bash` — Check validator context and import parser

_**Agent (claude-opus-5 2026-12-14 23:26:10)**_

> tool: `Bash` — Check CreatePromotion validator

_**Agent (claude-opus-5 2026-12-14 23:26:12)**_

> tool: `Bash` — Check other exports

_**Agent (claude-opus-5 2026-12-14 23:26:20)**_

> tool: `Bash` — List promotion test files and dashboard code field

_**Agent (claude-opus-5 2026-12-14 23:26:22)**_

> tool: `Bash` — Dashboard promotion code validation

_**Agent (claude-opus-5 2026-12-14 23:26:25)**_

> tool: `Bash` — Dashboard promotion code validation

_**Agent (claude-opus-5 2026-12-14 23:27:18)**_

Read everything. Here is what I found, before touching any code.

## The bug is confirmed, and the mechanism is exact

`node_modules/json-2-csv/lib/json2csv.js:374`:

```js
function preventCsvInjection(fieldValue) {
    if (options.preventCsvInjection) {
        if (Array.isArray(fieldValue)) return fieldValue.map(preventCsvInjection);
        else if (typeof fieldValue === 'string' && !utils.isNumber(fieldValue)) {
            return fieldValue.replace(/^[=+\-@\t\r]+/g, '');
        }
```

It runs on every string cell at `json2csv.js:292`, before stringifying. I ran it in `~/medusa` on Node 22 with the same options the step passes:

```
input      with the option   without
-SALE   -> SALE              -SALE
=SALE   -> SALE              =SALE
@SALE   -> SALE              @SALE
+SALE   -> SALE              +SALE
-5OFF   -> 5OFF              -5OFF
<tab>SALE -> SALE            <tab>SALE
--SALE  -> SALE              --SALE
-5      -> -5                -5
SALE-10 -> SALE-10           SALE-10
```

Three things Logan's report does not have:

- The regex is `+`, not a single character. `--SALE` loses both leading dashes, not one.
- `\r` is in the character class too, so a code starting with a carriage return is also stripped. The issue title lists `-`, `=`, `+`, `@`, tab only.
- Numeric strings are exempt via `isNumber`, so `-5` survives but `-5OFF` does not. That is why a test fixture has to be a non-numeric code or it proves nothing.

## The open question in the issue is answerable: nothing blocks these codes

- `packages/medusa/src/api/admin/promotions/validators.ts:169` — create is `code: z.string()`, no trim, no pattern.
- Dashboard create form, `promotion-create/.../form-schema.ts:26` — `z.string().min(1)`.
- Duplicate promotion, `validators.ts:213` — `z.string().trim().min(1)`.

So `-SALE` is creatable through both the API and the admin UI. The impact is not reduced.

## The import side does not have the same bug, so fixing the export is enough

`parsePromotionImportCsv` uses `csv-parse/sync`, not json-2-csv, so it does not strip anything. One caveat: it parses with `trim: true`, so a code starting with a tab or CR cannot round-trip regardless of what the export writes. Only `-`, `=`, `+`, `@` are fully fixable here.

## The other exports do have it, and one import does too

| File | Call | Affected |
|---|---|---|
| `promotion/steps/export-promotions.ts:142` | json2csv | this issue |
| `customer/steps/export-customers.ts:143` | json2csv | yes, free text like first/last/company name |
| `order/steps/export-orders.ts:143` | json2csv | yes |
| `product/utils/jsontocsv.ts:18` (used by `export-products.ts:115`) | json2csv | yes, title/handle/description |
| `product/utils/csvtojson.ts:10` | **csv2json** | product **import** strips leading characters off incoming cells |

The last row is the interesting one. That is upstream Medusa code, not ours, and it is arguably an upstream bug report worth filing (Sprint 4 extra credit is up to 2 points for a confirmed upstream bug report). The customer/order/product exports being affected is also upstream behavior we inherited. I would keep #137 to the promotion export and not touch the others, per the issue's scope: small.

## On the three fixes Logan listed

His option 1, "don't apply `preventCsvInjection` to the Code column", is not implementable as written. json-2-csv has no per-column control, the option is global to the call. So the real choices are:

1. **Drop `preventCsvInjection` from the promotion export.** Cells round-trip byte for byte. Cost: the exported file no longer has the OWASP formula mitigation. The file is downloaded by the admin who asked for it, and the data in it is already in their own store.
2. **Turn the option off and escape in `normalizePromotionForExport` instead**, writing a `'` prefix on dangerous cells, with `parsePromotionImportCsv` stripping it back. Keeps the mitigation and the round trip. Cost: it changes the import file format, which is a published contract, and a hand-written CSV with a legitimately leading `'` then breaks.

His option 3 is a test, not a fix, and I want it either way.

I lean to 1 for a small-scope bug, with 2 written up as the rejected alternative for D3. The existing helper test at `helpers/__tests__/export-promotions.spec.ts:70` passes `preventCsvInjection: true` in its own `toCsv` fixture, so it changes with the step either way, and that is also the file where the failing-before-the-fix test goes.

## Process, since the deadline is tomorrow

#137 has 0 comments. The teammate spec review has to be posted before I write code, and that is the 6 points Sprint 3 lost. Ask Logan on Zulip now: he wrote the issue, and the rubric only requires a teammate, not a non-author.

Two things I want from you before I go further:

1. Fix 1 or fix 2?
2. Want me to start `git worktree add ~/medusa-137` plus `yarn install` and `yarn build` in the background now? It is several minutes and nothing else can run until it finishes.

_**User (2026-12-15 00:24:56)**_

fix 1 and yest to 2

---

_**Agent (claude-opus-5 2026-12-15 00:25:03)**_

> tool: `Bash` — Create worktree for issue 137

_**Agent (claude-opus-5 2026-12-15 00:25:14)**_

> tool: `Bash` — Install and build the worktree

_**Agent (claude-opus-5 2026-12-15 00:26:11)**_

Worktree is up at `~/medusa-137` on `fix/issue-137-csv-injection-codes` from `origin/develop` (d493aa1d23). Install and build are running in the background.

While that runs, here are the two texts I need you to approve. Nothing is posted yet.

## 1. Zulip ask to Logan (needed first, blocks coding)

> @Logan Fecko I took #137, the promotion export dropping a leading `-`, `=`, `+` or `@`. I need a spec review comment on the issue from someone who isn't me before I start coding, and it's the thing we lost the most points on last sprint. Could you post one today?
>
> What I'd like you to check: whether the acceptance criteria I added cover the cases you tested, whether removing `preventCsvInjection` from the promotion export is the call you want or whether you'd rather have the quote-prefix version that changes the import file format, and whether `scope: small` still holds given I'm not touching the customer, product or order exports.
>
> I posted a comment on the issue with what I confirmed, including that nothing in the API or the admin blocks a code starting with those characters, so the impact isn't reduced.

## 2. My own comment on #137 (claim, findings, ACs, design decision)

Not the spec review, this is the thing Logan reviews.

> Taking this. Here is what I confirmed before writing code.
>
> **Cause.** `json-2-csv@5.5.10`, `lib/json2csv.js:374`, applies `fieldValue.replace(/^[=+\-@\t\r]+/g, '')` to every string cell when `preventCsvInjection` is set, at `json2csv.js:292`, before the value is stringified. `packages/core/core-flows/src/promotion/steps/export-promotions.ts:142` passes the option, so the Code cell is written without its first character.
>
> **Three details beyond the report.** The regex quantifier is `+`, not a single character, so `--SALE` is exported as `SALE`, not `-SALE`. Carriage return (0x0D) is in the character class as well as tab. And the replacement is skipped for strings that parse as numbers, so `-5` survives but `-5OFF` becomes `5OFF`. A fixture code has to be non-numeric or it does not reproduce the bug.
>
> **The open question in the report: nothing blocks these codes.** Create is `code: z.string()` at `packages/medusa/src/api/admin/promotions/validators.ts:169`, with no trim and no pattern. The admin create form is `z.string().min(1)` at `promotion-create/components/create-promotion-form/form-schema.ts:26`. Duplicate is `z.string().trim().min(1)` at `validators.ts:213`. `-SALE` is creatable through both the API and the UI, so the impact is not reduced.
>
> **The import does not have the same problem.** `parsePromotionImportCsv` uses `csv-parse/sync`, not json-2-csv, so it does not strip anything and fixing the export is enough for the round trip. It does parse with `trim: true`, so a code starting with a tab or a carriage return still cannot round-trip. I have scoped the acceptance criteria to `-`, `=`, `+` and `@` for that reason and recorded the whitespace case as tech debt rather than claiming it.
>
> **Acceptance criteria**
>
> 1. Exporting a promotion whose code starts with `-`, `=`, `+` or `@` writes the code unchanged in the Code column, for example `-SALE` exports as `-SALE`.
> 2. A code with a repeated leading character keeps all of them: `--SALE` exports as `--SALE`.
> 3. A non-numeric code with a leading character followed by a digit keeps it: `-5OFF` exports as `-5OFF`.
> 4. A CSV exported from a promotion with the code `-SALE` parses back through `parsePromotionImportCsv` with the code `-SALE`.
> 5. Codes and cells that do not start with one of those characters are exported exactly as they are today, including the header row, the column order and empty cells.
>
> **Design decision: drop the option rather than escape the value.** The alternative was to keep `preventCsvInjection` off and write a `'` prefix on affected cells in `normalizePromotionForExport`, with `parsePromotionImportCsv` stripping it back. That keeps the OWASP formula mitigation and the round trip, but it changes the import's file format, which is a contract people write CSVs against by hand, and it breaks any legitimate code starting with `'`. The option as the library implements it is lossy by design, and this file exists to round-trip. The file is also generated on request by the admin who exported it, from data already in their own store. A third option, applying the option per column, is not available: it is global to the `json2csv` call.
>
> **Scope: small.** One option removed in `promotion/steps/export-promotions.ts`, plus tests in `promotion/helpers/__tests__/export-promotions.spec.ts`. No API, dashboard or import changes.
>
> **Not in scope, recorded here so it is not lost.** The same option is passed by `customer/steps/export-customers.ts:143`, `order/steps/export-orders.ts:143` and `product/utils/jsontocsv.ts:18` used by `export-products.ts:115`, so those exports drop the same characters from their free-text fields. `product/utils/csvtojson.ts:10` passes it to `csv2json`, which means the product **import** strips leading characters off incoming cells too. All four are upstream Medusa code rather than ours. They want their own issue, and the product import one may be worth reporting upstream.

## One thing I need to decide with you, and it affects the test

The existing spec builds its own `toCsv` fixture at `helpers/__tests__/export-promotions.spec.ts:70` that duplicates the step's `json2csv` options. If I just delete `preventCsvInjection` from both, the new test passes whether or not the step is fixed, because the test is exercising a copy of the options, not the step's. That is exactly the "a passing test is not a good test" trap from your Sprint 3 notes.

My plan is to export the options from `helpers/export-promotions.ts` (next to `EXPORT_COLUMNS`) and have both the step and the spec use them, the same way `COLUMNS` was shared between the import and the export in #97 so the two could not drift. Then the test fails before the fix and passes after, and I can prove it. The alternative is a step-level test with a mocked container and file module, which is heavier and there is no `steps/__tests__` directory in this package today.

Say go on the shared-options plan and I will implement it as soon as the build finishes, prove the test fails at the base commit first.

_**Agent (claude-opus-5 2026-12-15 00:28:34)**_

> tool: `Bash` — Check install and build result

_**Agent (claude-opus-5 2026-12-15 00:28:37)**_

> tool: `Bash` — Run promotion tests at base commit

_**Agent (claude-opus-5 2026-12-15 00:28:46)**_

Install and build finished clean (81/81 tasks, 2m28s). Baseline on the branch before any change:

```
PASS src/promotion/helpers/__tests__/export-promotions.spec.ts
PASS src/promotion/helpers/__tests__/import-promotions.spec.ts
Test Suites: 2 passed  Tests: 55 passed  Time: 2.1s
```

Still waiting on you for two things before I write anything:

1. The two draft texts above, the Zulip ask to Logan and my comment on #137.
2. Go or no on the shared-options plan, where `helpers/export-promotions.ts` exports the `json2csv` options object and both the step and the spec import it, so the new test actually exercises the step's options instead of a copy of them.

_**User (2026-12-15 00:34:50)**_

Keep the acceptance criteria, the design decision with the rejected
alternative, and the scope line. That's what Logan is being asked to review.

Shorten the cause section. One line for the json2csv.js:374 citation, and keep
the point that a fixture code has to be non-numeric or the bug doesn't
reproduce, since that affects whether the criteria cover the cases. Drop the
rest of the detail.

Cut the "not in scope" paragraph out of the comment and file it as its own
issue instead. Four other exports plus a product import stripping characters
off incoming cells is a real finding and it'll be lost at the bottom of a
comment on an unrelated issue. Link it from #137 in one sentence. Show me the
issue body before you post it.

---

_**Agent (claude-opus-5 2026-12-15 00:35:07)**_

> tool: `Bash` — Find csv util callers and helper tests

_**Agent (claude-opus-5 2026-12-15 00:35:48)**_

Build and baseline are green. Here are the two texts, nothing posted.

## New issue (file first, so #137 can link it)

**Title:** `CSV exports and the product import drop a leading -, =, +, @ or tab from every text cell`

**Labels:** `bug`, `scope: medium`. Milestone: Sprint 4.

> **Observed behavior**
>
> The customer, order and product CSV exports remove the first character of any text cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return. A customer with the last name `-Smith` exports as `Smith`, a product titled `+Plus Shirt` exports as `Plus Shirt`. The product import does the same thing to incoming cells, so importing a file with the title `-SALE Shirt` creates a product titled `SALE Shirt` even though the file on disk is correct.
>
> **Expected behavior**
>
> Exported cells contain the value exactly as stored, and imported cells are read exactly as written in the file. An export can be imported again and produces the same records.
>
> **Cause**
>
> `json-2-csv@5.5.10` applies `fieldValue.replace(/^[=+\-@\t\r]+/g, '')` to every string cell when `preventCsvInjection` is set (`lib/json2csv.js:374`). It is skipped for strings that parse as numbers, so `-5` survives but `-5OFF` becomes `5OFF`. Call sites:
>
> | File | Call | Path |
> |---|---|---|
> | `packages/core/core-flows/src/customer/steps/export-customers.ts:143` | `json2csv` | customer export |
> | `packages/core/core-flows/src/order/steps/export-orders.ts:143` | `json2csv` | order export |
> | `packages/core/core-flows/src/product/steps/export-products.ts:115` | `json2csv` | product export |
> | `packages/core/core-flows/src/product/utils/jsontocsv.ts:18` | `json2csv` | product export, via `generate-product-csv.ts:116` |
> | `packages/core/core-flows/src/product/utils/csvtojson.ts:10` | `csv2json` | product **import**, via `normalize-products.ts:23` and `parse-product-csv.ts:43` |
>
> **Steps to reproduce**
>
> 1. Create a customer whose last name is `-Smith`, or a product whose title is `-SALE Shirt`.
> 2. Export customers, or products, from the admin and open the CSV.
> 3. The cell reads `Smith` or `SALE Shirt`.
> 4. For the import, write a product CSV by hand with the title `-SALE Shirt` and import it. The created product is titled `SALE Shirt`.
>
> **Acceptance criteria**
>
> 1. The customer export writes text columns exactly as stored, including a value starting with `-`, `=`, `+` or `@`.
> 2. The order export does the same for its text columns.
> 3. The product export does the same for its text columns, on both of its `json2csv` paths.
> 4. The product import reads cells exactly as the file contains them, so a title of `-SALE Shirt` imports as `-SALE Shirt`.
> 5. Values that do not start with one of those characters export and import exactly as they do today, including header rows, column order and empty cells.
> 6. Each of the four surfaces has a test whose fixture value is non-numeric and starts with one of those characters. A numeric fixture like `-5` does not reproduce the bug and does not prove the fix.
>
> **Additional info**
>
> Found while fixing #137, which is the same bug in the promotion export. #137 removes the option from that one export only, because its file has to round-trip through the promotion import. Whatever direction #137 lands on should be matched here. The alternative considered there, writing a `'` prefix and stripping it on import, keeps the OWASP formula mitigation but changes the import file format, which matters more here because the product import format is widely used.
>
> This is upstream Medusa code, not something the team introduced. It may be worth reporting upstream as well.
>
> **Scope: medium.** Five call sites across three modules' flows, each a one line option change, but the product import change affects the shared `convertCsvToJson` used by two steps and needs tests on four separate surfaces, three of which have no export helper tests today.

## Revised comment on #137

Cause cut to one line plus the non-numeric point, the out of scope paragraph replaced by one sentence linking the new issue. The `#NNN` gets filled in once the issue exists.

> Taking this.
>
> **Cause.** `json-2-csv@5.5.10` strips the leading run of `=+-@\t\r` from every string cell when `preventCsvInjection` is set (`lib/json2csv.js:374`), and `packages/core/core-flows/src/promotion/steps/export-promotions.ts:142` passes the option. The replacement is skipped for strings that parse as numbers, so `-5` survives while `-5OFF` becomes `5OFF`. A fixture code has to be non-numeric or it does not reproduce the bug, which is why the criteria below name specific codes.
>
> **The open question in the report: nothing blocks these codes.** Create is `code: z.string()` at `packages/medusa/src/api/admin/promotions/validators.ts:169`, with no trim and no pattern. The admin create form is `z.string().min(1)` at `promotion-create/components/create-promotion-form/form-schema.ts:26`. `-SALE` is creatable through both the API and the UI, so the impact is not reduced.
>
> **The import does not have the same problem.** `parsePromotionImportCsv` uses `csv-parse/sync`, not json-2-csv, so it does not strip anything and fixing the export is enough for the round trip. It does parse with `trim: true`, so a code starting with a tab or a carriage return still cannot round-trip. I have scoped the criteria to `-`, `=`, `+` and `@` for that reason rather than claiming the whitespace cases.
>
> **Acceptance criteria**
>
> 1. Exporting a promotion whose code starts with `-`, `=`, `+` or `@` writes the code unchanged in the Code column, for example `-SALE` exports as `-SALE`.
> 2. A code with a repeated leading character keeps all of them: `--SALE` exports as `--SALE`.
> 3. A non-numeric code with a leading character followed by a digit keeps it: `-5OFF` exports as `-5OFF`.
> 4. A CSV exported from a promotion with the code `-SALE` parses back through `parsePromotionImportCsv` with the code `-SALE`.
> 5. Codes and cells that do not start with one of those characters are exported exactly as they are today, including the header row, the column order and empty cells.
>
> **Design decision: drop the option rather than escape the value.** The alternative was to keep `preventCsvInjection` off and write a `'` prefix on affected cells in `normalizePromotionForExport`, with `parsePromotionImportCsv` stripping it back. That keeps the OWASP formula mitigation and the round trip, but it changes the import's file format, which is a contract people write CSVs against by hand, and it breaks any legitimate code starting with `'`. The option as the library implements it is lossy by design, and this file exists to round-trip. The file is also generated on request by the admin who exported it, from data already in their own store. A third option, applying the option per column, is not available: it is global to the `json2csv` call.
>
> **Scope: small.** One option removed in `promotion/steps/export-promotions.ts`, plus tests in `promotion/helpers/__tests__/export-promotions.spec.ts`. No API, dashboard or import changes.
>
> The same option is passed by the customer, order and product exports and by the product import, which I filed separately as #NNN.

Two things worth knowing before you say post:

- If you file the new issue, you cannot implement it yourself under the team rule, so it becomes someone else's or a carryover. Given it is one day to the deadline that is probably the right outcome anyway.
- I still need a yes or no on the shared-options plan for the test, since that is the only part of #137's implementation that is not a one line deletion.

_**User (2026-12-15 00:40:20)**_

Post both, with two changes.

Don't put the new issue on the Sprint 4 milestone. I can't implement it under
the team rule, nobody's picking up a medium on the last day, and the sprint
report counts percentage of backlog completed. Leave it off the milestone as
backlog.

File the issue first, read the number back, then post the #137 comment with
the real number in it. Don't post a literal #NNN.

And yes on the shared-options plan. Prove the test fails at the base commit
before you write the fix.

---

_**Agent (claude-opus-5 2026-12-15 00:40:37)**_

> tool: `Bash` — Write new issue body draft file

_**Agent (claude-opus-5 2026-12-15 00:40:40)**_

> tool: `Bash` — File the new issue

_**Agent (claude-opus-5 2026-12-15 00:40:55)**_

> tool: `Bash` — Post claim comment on 137

_**Agent (claude-opus-5 2026-12-15 00:41:21)**_

> tool: `Bash` — Check json-2-csv type exports

_**Agent (claude-opus-5 2026-12-15 00:41:28)**_

> tool: `Bash` — Read rest of spec

_**Agent (claude-opus-5 2026-12-15 00:41:55)**_

> tool: `Bash` — Share the export CSV options

_**Agent (claude-opus-5 2026-12-15 00:42:07)**_

> tool: `Bash` — Run tests before the fix

_**Agent (claude-opus-5 2026-12-15 00:42:20)**_

> tool: `Bash` — Save failing test log

_**Agent (claude-opus-5 2026-12-15 00:42:27)**_

> tool: `Bash` — Prettier check

_**Agent (claude-opus-5 2026-12-15 00:42:29)**_

> tool: `Bash` — Commit failing tests

_**Agent (claude-opus-5 2026-12-15 00:42:41)**_

> tool: `Bash` — Apply the fix and re-run tests

_**Agent (claude-opus-5 2026-12-15 00:42:50)**_

> tool: `Bash` — Commit the fix

_**Agent (claude-opus-5 2026-12-15 00:42:53)**_

> tool: `Bash` — Check changeset format

_**Agent (claude-opus-5 2026-12-15 00:42:56)**_

> tool: `Bash` — Find my prior promotion changesets

_**Agent (claude-opus-5 2026-12-15 00:43:01)**_

> tool: `Bash` — Add changeset commit

_**Agent (claude-opus-5 2026-12-15 00:43:07)**_

> tool: `Bash` — Build package and run full core-flows suite

_**Agent (claude-opus-5 2026-12-15 00:43:23)**_

Posted both. New issue is **#139**, and the #137 comment links it: https://github.com/CSCI-435-SE/medusa/issues/137#issuecomment-7718984909

Implementation is done and committed on `fix/issue-137-csv-injection-codes`.

**Proof the tests fail without the fix.** Tests committed first, before any change to the option:

```
Test Suites: 1 failed, 1 passed, 2 total
Tests:       7 failed, 55 passed, 62 total
```

All 7 failures are the new ones, for example `-5OFF` received `5OFF` and the round trip received `SALE` for an expected `-SALE`. Full log in `~/csci535-notes/logs/issue-137-tests-before-fix.log`.

**After removing the option:**

```
Test Suites: 2 passed, 2 total
Tests:       62 passed, 62 total
```

Log in `issue-137-tests-after-fix.log`. The 55 existing tests are untouched, which is AC5.

**Three commits, in your order:**

```
3c3d08711a Add tests for promotion codes that start with a CSV injection character
a392e0f6d4 Keep leading characters in exported promotion codes
1720e7139a chore: add changeset for the promotion export fix
```

The shared options landed as `EXPORT_CSV_OPTIONS` in `helpers/export-promotions.ts`, next to `EXPORT_COLUMNS`. The step now calls `json2csv(rows, { ...EXPORT_CSV_OPTIONS, prependHeader: !hasHeader })` and the spec's `toCsv` spreads the same constant, so the test is bound to the options the export actually uses. The comment above the constant says why `preventCsvInjection` is absent, so nobody adds it back as a hardening pass.

Package build and the full core-flows suite are running in the background to check for new failures elsewhere.

Still outstanding, and neither is something I can do:

- The Zulip ask to Logan. The spec review on #137 has to be posted by him, and I have now written the code, so the earlier it goes out the better it looks against the "before coding" wording.
- Whether you want #139 assigned to anyone or left unassigned in the backlog. I left it off the milestone, unassigned, labelled `bug` and `scope: medium`.

Next from me, once the background run finishes: the PR description with the Test Evidence table and the Tech Debt section, shown to you before anything is opened.

_**Agent (claude-opus-5 2026-12-15 00:43:26)**_

> tool: `Bash` — Check full suite result

_**Agent (claude-opus-5 2026-12-15 00:44:09)**_

Build OK, and the whole core-flows suite is green on the branch:

```
Test Suites: 14 passed, 14 total
Tests:       286 passed, 286 total
```

No new failures anywhere in the package. Here is the PR description for your approval. Nothing opened yet.

**Title:** `Keep a leading -, =, + or @ in exported promotion codes`
**Base:** `develop` **Head:** `fix/issue-137-csv-injection-codes` **Milestone:** Sprint 4

> Closes #137
>
> **What**
>
> The promotion CSV export no longer passes `preventCsvInjection` to json-2-csv, so a promotion code is written exactly as it is stored. `-SALE` exports as `-SALE` instead of `SALE`. The options the export converts with now live in one exported constant, `EXPORT_CSV_OPTIONS` in `promotion/helpers/export-promotions.ts`, which the step and its tests both use.
>
> **Why**
>
> json-2-csv implements that option by left trimming `=`, `+`, `-`, `@`, tab and carriage return off every string cell (`lib/json2csv.js:374`). The promotion code is a plain string, so the export quietly rewrote it. That breaks the thing the export exists for: the file is in the promotion import's format and is meant to import back as the same promotions. A stripped code either collides with an existing promotion and is rejected, or creates a promotion under the wrong code. Nothing stops an admin creating these codes, `code` is `z.string()` on the create route and `z.string().min(1)` in the admin form.
>
> I chose to drop the option rather than keep it and escape the value. The alternative was writing a `'` prefix on affected cells and stripping it in `parsePromotionImportCsv`, which keeps the OWASP formula mitigation and the round trip, but changes the import's file format, which people write CSVs against by hand, and breaks any code legitimately starting with `'`. Applying the option per column is not possible, it is global to the `json2csv` call. The fuller reasoning is on the issue.
>
> **How**
>
> The test fixture had been building its own copy of the step's options, so a test could have passed against options the export does not use. Sharing them was what made a failing test possible: with the option still set, the four new tests fail, and they pass once it is removed. The same reason `COLUMNS` is shared between the import and the export rather than copied.
>
> **Testing**
>
> ```
> yarn workspace @medusajs/core-flows test -- promotion   # 2 suites, 62 tests
> yarn workspace @medusajs/core-flows test                # 14 suites, 286 tests
> yarn workspace @medusajs/core-flows build
> ```
>
> On the tests-only commit (3c3d087), before the fix: 7 failed, 55 passed. After the fix (a392e0f): 62 passed. The whole package is 286 passed, 0 failed, 0 skipped, so this adds no new failures.
>
> **Test Evidence**
>
> | Acceptance criterion | Test | Level | Source of the expected value |
> |---|---|---|---|
> | AC1 A code starting with `-`, `=`, `+` or `@` exports unchanged | `writes the code %s unchanged`, four cases | Unit, export helper plus the export's own CSV options | The issue's expected behavior: the Code cell contains the code exactly as stored |
> | AC2 A repeated leading character is kept in full | `keeps every leading character, not only the first one` | Unit, same | The library's regex is a run, `/^[=+\-@\t\r]+/`, so AC1 read strictly means `--SALE` stays `--SALE` |
> | AC3 A non-numeric code with a leading character and a digit is kept | `keeps the leading character on a code that is not a number` | Unit, same | The issue's own reproduction case `-5OFF`; a numeric code like `-5` is skipped by the library and cannot show the bug |
> | AC4 An exported `-SALE` imports back as `-SALE` | `round trips a code that starts with a dash back through the import` | Unit, export helper through `parsePromotionImportCsv` and `validatePromotionImport` | The issue's steps 5 and 6: re-importing the file produces the same promotion |
> | AC5 Everything else exports as it does today | The 55 existing tests in `export-promotions.spec.ts` and `import-promotions.spec.ts`, unchanged, including the hand-written header literal and the all-empty-cells row | Unit | The import template's column list, written out by hand in the spec rather than built from the code |
>
> **Tech Debt**
>
> Introduced: the exported file no longer carries a formula mitigation, so a cell beginning with `=`, `+`, `-` or `@` will be read as a formula by a spreadsheet application. I took that trade because the file is generated on request for the admin who asked for it, from data already in their own store, and because a lossy export defeats the feature. If the team wants the mitigation back it needs the quote-prefix format change on both the export and the import. I have not filed that separately because #139 is where that decision gets made for all five call sites at once.
>
> Encountered: the same option is passed by the customer, order and product exports, and by the product import through `convertCsvToJson`, so they drop the same characters. Filed as #139, not fixed here, out of scope for a small issue. Separately, `parsePromotionImportCsv` parses with `trim: true`, so a code starting with a tab or a carriage return still cannot round-trip even with this fix. The acceptance criteria are scoped to `-`, `=`, `+` and `@` for that reason rather than claiming a case that does not hold.

Two things before this goes up:

- Logan's spec review on #137 is still not posted. The Zulip draft is in my earlier message.
- Your SpecStory log for this session needs to land in `ai-logs/sprint4/angrapsas/` as `2026-12-14_claude-code_issue-137-csv-injection.md` and be linked from the PR. If you launched this session through `specstory run claude` it is already captured, otherwise `specstory sync` backfills it. Tell me which and I will copy it in as a fourth commit before the PR goes up, so the link works from the description.

_**User (2026-12-15 01:51:36)**_

Push and open it now. Don't wait on the AI log.

---

_**Agent (claude-opus-5 2026-12-15 01:51:54)**_

> tool: `Bash` — Push branch

_**Agent (claude-opus-5 2026-12-15 01:51:59)**_

> tool: `Bash` — Open the PR

_**Agent (claude-opus-5 2026-12-15 01:52:10)**_

> tool: `Bash` — Verify PR metadata

_**Agent (claude-opus-5 2026-12-15 01:52:19)**_

PR is open: https://github.com/CSCI-435-SE/medusa/pull/140

Verified on GitHub: base `develop`, head `fix/issue-137-csv-injection-codes`, milestone Sprint 4, `Closes #137` in the body. Three commits pushed, description written from the file at `~/csci535-notes/pr-137-description.md`.

Where Sprint 4 stands for you now:

| Thing | State |
|---|---|
| #137 claim comment with ACs and design decision | posted |
| #139 filed, backlog, no milestone | posted |
| PR #140, tests first, fix, changeset | open |
| Teammate spec review on #137 | **not posted**, Zulip draft is in my earlier message |
| Teammate code review on #140, stating what was checked | not requested |
| AI log in `ai-logs/sprint4/angrapsas/`, linked from the PR | not done, you said don't wait |

Three things I can do next if you want them:

1. Add Logan as a requested reviewer on #140 and draft the Zulip ping that names what to check.
2. Copy the SpecStory log in as a fourth commit once it exists, and add a comment on #140 linking it as a blob URL.
3. Draft your code review of a teammate's PR, which is scored inside your own D4. There are no other open PRs in the repo right now, so that one has nothing to review yet.

Scope-wise #137 is your small. The medium is still #133 and nothing has started on it.
