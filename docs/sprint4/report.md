## Team

Project: Medusa  
Repo: [https://github.com/CSCI-435-SE/medusa](https://github.com/CSCI-435-SE/medusa)  
Team Perseus:

- Nicholas Piombino - njpiombino
- Logan Fecko - lefecko
- Muhammad Ali - maali-ux
- Alex Grapsas - angrapsas

## Project summary

- **At our Sprint 0 release** (v2.17.2-csci435-s0), our changes were small admin dashboard improvements: a product title length limit, a description character count, a payment status tooltip, requiring a product handle, an order count on the customer page, and deleting a customer from the customers list.
- **New for shoppers:**
  - buying a product as a weekly, monthly or yearly subscription, with renewal orders placed and charged automatically
  - suggested products at checkout, based on the categories in the cart
  - product bundles that can be bought as one item, with a single item returnable for its share of the price
  - stock held for them while they pay, so they don't lose the last item at the final step
- **New for store managers:**
  - a sales analytics dashboard with time ranges
  - CSV import for customers, inventory and promotions, and CSV export for customers and promotions
  - duplicating products (with a choice of what to copy) and promotions
  - low-stock thresholds, warnings and a low-stock view of the inventory list
  - creating and managing bundles in the admin
  - keeping failed workflow runs, with a configurable retention time, and cancelling stuck ones
- **What works better:**
  - Out-of-stock errors at checkout now name the product (and its bundle) and return the cart, so the storefront can tell the shopper what to remove.
  - Deleting a product variant now checks that it belongs to the product in the URL.
  - Selling the last unit of an item no longer depends on who completes the order first.
- **Parts that changed most:**
  - the cart and checkout workflows in packages/core/core-flows (cart completion, inventory checks and reservations, payment sessions)
  - the inventory module (low-stock thresholds, checkout holds)
  - order returns (bundle refund shares)
  - the admin dashboard (analytics, imports and exports, inventory, bundles)

## Sprint overview

Learning from Sprint 3, where a large issue arrived after we had already planned the sprint, we started Sprint 4 by planning the large issue we already knew about: holding stock for shoppers during checkout (#100). Before any code was written, Nicholas reviewed the issue for missing information. He sent the product owner six questions: when the hold starts, how long it lasts, what happens when it expires, cart changes, admin controls and abuse limits. The owner answered all six. The issue was then split into three subissues: #130 (core hold backend), #131 (keeping holds in step with cart changes) and #132 (admin API and screens). A teammate review of the subissues found overlapping acceptance criteria, so all admin API work was moved into #132, and the blocking order was made explicit: #130 first, then #131 and #132 in parallel.

#130 was delivered and merged (PR #134). #131 was delivered and merged with its PR, PR #135. After these two issues, the team issue (#100) was completed in PR #136.

## Sprint backlog

Milestone: [https://github.com/CSCI-435-SE/medusa/issues?q=milestone%3A%22Sprint+4%22](https://github.com/CSCI-435-SE/medusa/issues?q=milestone%3A%22Sprint+4%22)  
Issue backlog: [https://github.com/CSCI-435-SE/medusa/issues](https://github.com/CSCI-435-SE/medusa/issues)  
Sprint 4 issues:

| Title | Owner | Estimated Points | Scope | Status |
| :---- | :---- | :---- | :---- | :---- |
| Hold stock for shoppers when they start paying #130 | Nicholas Piombino | 5 | Medium | Done |
| Keep checkout holds in step with cart changes #131 | Nicholas Piombino | 3 | Small | Done |
| Admin API and screens for checkout stock holds #132 | Logan Fecko | 5 | Medium | Done |
| Show bundle badge in all admin product tables #145  | Muhammad Ali  | 3 | Medium | Done |
| Promotion CSV export drops a leading -, =, +, @ or tab from promotion codes #137  |  Alex Grapsas |  3 |  Small |  Done |
| Add single bundle item returns to the admin return forms #133 | Alex Grapsas | 5 | Medium | Done |

## Requirements & design

The original #100 issue was not ready to build: its acceptance criteria were marked "draft, incomplete" and it listed eight open questions. We separated the questions that needed the product owner from the ones that the existing code or developer judgment could settle. For example, which items are held follows the rules cart completion already uses, and concurrency is handled by Medusa's locking module. The owner's answers became the specs for the three subissues, and every subissue was reviewed by a teammate before work began. The remaining open questions were written into each subissue with the assumption we would build to.

Surprises:

- **A bug from #130 surfaced in #131.** The existing "is this in stock?" check, run when an item is added or changed, counted the cart's own held units as taken. A cart holding 1 of 2 pairs couldn't raise its quantity to 2. This was fixed in #131.
- **The review of #130 found a bug.** The cart lock was skipped because the hold workflow runs inside another workflow, and Medusa skips lock steps there unless executeOnSubWorkflow is set. A test that started payment twice for the same cart reproduced it (the cart was held twice) before it was fixed.

Key design decisions:

- **A hold is a normal reservation with an expiry time** (expires_at on ReservationItem), linked to the cart's line item. Reservations already drive the reserved quantity Medusa uses everywhere, so held units count as unavailable without changing any availability code.
- **The hold starts when the payment session is created** (the owner's answer), before the session exists. A cart that can't be held never starts paying.
- **Settings are columns on the store:** on/off, default off, and the hold length, default 15 minutes. Owners need to change them at runtime, which rules out config-file options, and columns are typed with defaults, unlike metadata.
- **Expired holds are released right before any stock check, plus a job every minute.** This way an expired hold never blocks a shopper, without rewriting availability queries.
- **Holds follow the cart from one place** (#131): a step at the start of refreshCartItemsWorkflow, which every change to a cart's items goes through, replacing only the lines that changed. An added item or raised quantity that can't be held fails with the existing out-of-stock error naming it, so the store API's response shape doesn't change.
- **Turning holds off releases active holds immediately instead of letting them expire, and a shopper can get a new hold after a release** (#132): Follows the assumptions made in the issue’s open questions, and keeps simplicity.

## Completed issues

| Title | Owner | PR Link | PR Author | PR Review | PR Status | Description |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| Hold stock for shoppers when they start paying #130 | Nicholas Piombino | [https://github.com/CSCI-435-SE/medusa/pull/134](https://github.com/CSCI-435-SE/medusa/pull/134) | njpiombino | lefecko | Done | Starting a payment session holds the cart's stock for the store's hold length (default 15 minutes, off by default). Going back to the payment step restarts the timer up to one hour after the first hold. Placing the order turns the hold into the order's reservation, and expired holds are released before stock checks and by a job every minute. |
| Keep checkout holds in step with cart changes #131 | Nicholas Piombino | [https://github.com/CSCI-435-SE/medusa/pull/135](https://github.com/CSCI-435-SE/medusa/pull/135) | njpiombino | lefecko | Done | Added items and raised quantities are held until the hold's current expiry, and removed items and lowered quantities are released right away. An item that can't be held is rejected by name while the rest stays held. Also lets a held cart count its own held units as available. |
| Add admin screens for checkout stock holds #132 | Logan Fecko |  [https://github.com/CSCI-435-SE/medusa/pull/136](https://github.com/CSCI-435-SE/medusa/pull/136)  |  lefecko | njpiombino |  Done |  Adds admin controls for checkout stock holds. Store owners can turn holds on or off and set the hold length (1 to 60 minutes). On an inventory item they can see which carts are holding stock and release a hold by hand. Finishes up the team issue for the sprint. |
| Show bundle badge in all admin product tables #145  | Muhammad Ali  | https://github.com/CSCI-435-SE/medusa/pull/148 | maali-ux  | angrapsas | Done | Shows the "Bundle" badge in the configurable product table and the 13 admin product tables built on useProductTableColumns, by reusing ProductTitleCell and the shared isBundle rule. Adds metadata to the shared product table fields so the tables can tell which products are bundles. The configurable table's adapter now requests metadata too, and the main list's redundant metadata line and column override from #123 are removed. |
| Promotion CSV export drops a leading -, =, +, @ or tab from promotion codes #137  | Alex Grapsas | https://github.com/CSCI-435-SE/medusa/pull/140 | angrapsas | lefecko | Done | The promotion CSV export no longer passes preventCsvInjection to json-2-csv. The library implements that option by trimming a leading =, +, -, @, tab or carriage return off every string cell, so a promotion coded -SALE was exported as SALE and the file no longer imported back as the same promotion, which is what the export exists for. The export's CSV options are now one shared constant the step and its tests both use, so a test cannot pass against options the export does not use. |
| Add single bundle item returns to the admin return forms #133 | Alex Grapsas | https://github.com/CSCI-435-SE/medusa/pull/142 | angrapsas | lefecko, maali-ux | Done | Admins can return a single item of a bundle and receive it from the admin dashboard. A bundle line in the return form expands into its items, each showing how many are still returnable and its refund share, and the receive form lists returned items by name and takes each one separately. Dashboard only: the return API from #113 already supported single items. Delivers #114 ACs 8-10. |

## Team feature status

Team feature: Hold stock for shoppers during checkout (#100), split into #130, #131 and #132.

| Acceptance criterion | Status | Evidence |
| :---- | :---- | :---- |
| #130 AC1: Hold settings default to off and 15 minutes | Works end to end | PR #134; test starts with holds off and a 15 minute hold length |
| #130 AC2: Starting payment holds the cart's items, chosen like cart completion | Works end to end | PR #134; tests holds the items for the store's hold length..., holds variants that allow backorders... |
| #130 AC3: Held units are unavailable to other carts | Works end to end | PR #134; test holds the items ... and blocks other shoppers |
| #130 AC4: Not enough stock when paying starts: nothing held, no payment, items named | Works end to end | PR #134; three tests under AC 4 |
| #130 AC5: Two carts holding the last unit at once: exactly one succeeds | Works end to end | PR #134; tests lets exactly one hold it, holds a cart only once when it starts paying twice at the same moment |
| #130 AC6: Going back to payment restarts the timer, capped at 1 hour | Works end to end | PR #134; three tests under AC 6 |
| #130 AC7: Placing the order turns the hold into the order's reservation | Works end to end | PR #134; test turns the hold into the order's reservation |
| #130 AC8: Expired hold, stock still there: order placed | Works end to end | PR #134; test places the order if the stock is still there |
| #130 AC9: Expired hold, stock bought by someone else: order fails, payment canceled | Works end to end | PR #134; test fails and names the item if someone else bought the stock |
| #130 AC10: Expired holds stop counting at once; cleanup job removes them | Partial | PR #134; tests under AC 10. Checkout always sees released stock immediately, but the stock numbers the store API shows can lag up to a minute until the job runs. |
| #130 AC11: Holds off: checkout unchanged | Works end to end | PR #134; test holds nothing when holds are off; full HTTP suite passes |
| #130 AC12: Upgrading doesn't change existing data | Works end to end | Manual: migrations only add columns with defaults; ran them on a fresh database |
| #131 AC1: Adding an item or raising a quantity grows the hold; expiry unchanged | Works end to end | PR #135; eight tests under #131 AC 1 and #131: other kinds of items |
| #131 AC2: Removing an item or lowering a quantity releases units right away | Works end to end | PR #135; five tests under #131 AC 2 |
| #131 AC3: Unavailable item: rest stays held and the item is reported | Partial | PR #135; four tests under #131 AC 3. The item is reported by name in the request's error, not in a field on the cart response as the AC words it. |
| #131 AC4: Two carts competing for extra units: exactly one gets them | Works end to end | PR #135; test gives the last unit to exactly one cart... |
| #131 AC5: No hold or an expired one: cart changes don't create a hold | Works end to end | PR #135; two tests under #131 AC 5, 6 |
| #131 AC6: Holds off: cart changes unchanged | Works end to end | PR #135; test holds nothing when holds are off; full HTTP suite passes |
| #132 AC1: Admins can read and update the hold settings | Works end to end | PR #136; four tests under "AC 1" (read, save both, change one setting, saved length used for new holds) |
| #132 AC2: Hold length must be a whole number from 1 to 60, nothing saved if not | Works end to end | PR #136; tests reject 0, negative, 61, 1.5, text and null with 400 and unchanged values; 1 and 60 accepted; plus 21 validator checks |
| #132 AC3: Admins can list active holds for an item (cart, quantity, location, expiry), no expired ones | Works end to end | PR #136; seven tests under "AC 3", including expired holds hidden before cleanup and order reservations not listed |
| #132 AC4: Releasing a hold frees its units right away and the cart acts like its hold expired | Works end to end | PR #136; seven tests under "AC 4": units freed, another shopper can buy, cart still placed if stock is there, fails if someone bought it, new hold allowed |
| #132 AC5: Releasing a missing, expired, or converted hold returns not found and changes nothing | Works end to end | PR #136; four tests under "AC 5" (unknown ID, expired, already released, converted to order reservation) |
| #132 AC6: All hold routes need an authenticated admin; the store API can't use them | Works end to end | PR #136; five tests under "AC 6" (no login, store key on admin routes, no store routes). RBAC is off in the test setup, so that path is untested |
| #132 AC7: Store settings page has a checkout holds section with switch and minutes | Works end to end | PR #136; component tests show current values, default off with 15, and saving |
| #132 AC8: Invalid length shows a message and can't be saved; failed save shows an error toast and keeps values | Works end to end | PR #136; component tests for 0, 61, 1.5, -3, abc and empty; 1 and 60 accepted; failed save keeps what was typed |
| #132 AC9: Item page lists each hold's cart, quantity, location and expiry, with an empty state | Works end to end | PR #136; component tests for the rows, headings and empty state |
| #132 AC10: Release has a confirmation; the list and quantity update without reload; error toast on failure | Works end to end | PR #136; component tests cover confirm, cancel and the error toast. The refresh after release is done by the data hook, which the tests replace with a fake |
| #132 AC11: Held units shown as unavailable, in their own column | Works end to end | PR #136; component test for the Held column per location. Available stock excludes held units because the API already counts them as reserved |
| #132 AC12: New text is translatable; new sections are keyboard accessible | Works end to end | PR #136; 35 checks that every key exists in en.json, plus keyboard tests (Tab, Space, Enter) for the switch, Save and Release. Only English was added |

The customer-facing hold behavior is complete: the hold starts when the shopper pays, follows cart changes, becomes the order's reservation, and expires safely. Two criteria are marked Partial because the behavior differs from the wording, not because it's missing. Stock numbers shown by the store API can lag up to a minute after a hold expires (#130 AC10). An unavailable item is reported through the request's error rather than a cart field (#131 AC3), which keeps the store API's response unchanged.

## Test strategy

Every acceptance criterion of #130, #131, and #132 has at least one HTTP integration test, written against the store and admin APIs. That's 81 tests in `integration-tests/http/__tests__/cart/store/checkout-holds.spec.ts` (17 for #130, 26 for #131), and 38 in `integration-tests/http/__tests__/inventory/admin/checkout-holds.spec.ts` (#132's admin API). Beyond the main path, they cover:

- two shoppers or two requests racing for the last unit
- holds expiring before the order is placed
- stock counted down below what's held
- items that allow backorders, need several units, or are made of several stock items (inventory kits)
- items that don't track inventory
- moving a cart to another sales channel
- hold lengths that aren't a whole number from 1 to 60, rejected with nothing saved
- releasing a hold by hand, then another shopper buying the stock; releasing a missing, expired or already converted hold
- the admin hold routes refusing requests with no login or only a store API key

Expected values come from the acceptance criteria and the product owner's answers, never from the code's output. We also ran the full HTTP integration suite (121 suites). Run in parallel on our dev container, 65 suites failed with setup timeouts and out-of-memory errors, with no assertion failures. All 65 passed when rerun one per process, so 121 of 121 pass.

Changes we couldn't test automatically, and why:

- **The cleanup job's schedule:** the function it runs is tested directly.
- **Refunding a payment that was already captured:** the test payment provider doesn't capture before the order is placed, so this relies on Medusa's existing compensation step.
- **A payment provider failing after the hold is created:** hard to trigger with the test provider.
- **The Redis workflow engine:** tests use the in-memory engine.
- **List and available quantity update without a page reload:** Tests just check the toast and release call.

## AI tool usage

Nicholas Piombino - Claude Code, logged with SpecStory, 1 long session covering #100's questions, the subissue split, #130 and #131.  
[https://github.com/CSCI-435-SE/medusa/tree/develop/ai-logs/sprint4/njpiombino](https://github.com/CSCI-435-SE/medusa/tree/develop/ai-logs/sprint4/njpiombino)  
I used Claude Code across the whole life of the feature this sprint, not only for implementation. It reviewed the issue for questions that genuinely needed the product owner, rewrote them in plain language, split the issue into subissues following our issue format, and updated them after the teammate review. It then implemented each subissue, checked edge cases, ran the full suite and wrote the PR descriptions. The most important pattern was making it prove claims with tests. When the review said the cart lock was skipped, I had it write the race test first and run it before the fix, to confirm the test actually caught the bug. The lesson from that bug is that AI-written code can look correct and pass its own tests while missing a framework rule. Teammate review is still what caught it.

Logan Fecko - Claude code, logged with SpecStory, 5 sessions.

[https://github.com/CSCI-435-SE/medusa/tree/develop/ai-logs/sprint4/lefecko](https://github.com/CSCI-435-SE/medusa/tree/develop/ai-logs/sprint4/lefecko)

I used claude code once again for all parts of this sprint. From helping to review PRs (with the /reviewing-prs function) to planning and implementing issues, claude code was a large part of our process. One of the big changes I made this sprint was to check the implementation using both manual and automated checks. I ran my own PR through medusa’s reviewing prs command, which gave feedback I was able to implement before a teammate had to fix my work. This seemed to go well, as my PR was accepted with no negative feedback.

Muhammad Ali - Claude Code (desktop app; sessions exported to Markdown with the app's transcript export, since SpecStory wasn't installed) and the Claude web chat.

[https://github.com/CSCI-435-SE/medusa/tree/develop/ai-logs/sprint4/maali-ux](https://github.com/CSCI-435-SE/medusa/tree/develop/ai-logs/sprint4/maali-ux)

This sprint I used Claude Code mostly to check things before acting on them. It audited my Sprint 4 status against the rubric, and before I posted issue #145 it verified the spec's claims against the code. That caught two errors I then fixed: the product page already had a bundle section, and the affected table count was 13, not 12. It also checked out PR #142, ran its test suite and drafted my review, which I edited to state only what I had verified myself. I used the web chat to plan the sprint and rescope my issue to a true medium. Compared with Sprint 3, where mutation testing showed me what my tests missed after the fact, this sprint I made the AI prove claims against the code before anything was posted. Lefecko's spec review then found that the configurable table never requested metadata, which my first implementation (started before the review because of the deadline, and disclosed on #145) had missed because its test supplied the data itself. I had Claude Code set that version aside and rebuild #145 from the revised spec, and I read the key tests and checked their expected values against the acceptance criteria.

Alex Grapsas - Claude Code, logged with SpecStory, 2 sessions (#137 and #133).

[https://github.com/CSCI-435-SE/medusa/tree/develop/ai-logs/sprint4/angrapsas](https://github.com/CSCI-435-SE/medusa/tree/develop/ai-logs/sprint4/angrapsas)

I worked both issues the same way: find the code myself first, then use the AI to check my understanding, and make it run things instead of asserting them. On #137 that meant reading json-2-csv's own source to find the regex trimming the cells, then running the library on the five codes from the bug report before accepting the cause. It also meant fixing the test setup before fixing the bug. The export's test file had been building its own copy of the step's CSV options, so a test could have passed against options the export does not actually use. Sharing them is what let me commit the tests first and show 7 failures, then 62 passing after a one line change. The same checking turned up something the bug report had only guessed at: the same option is passed by the customer, order and product exports and by the product import, which I filed as #139 rather than widening a small issue. Compared with Sprint 3, where mutation testing told me after the fact that my tests were weak, this sprint I made every new test fail on purpose before I trusted it.

## Release

v2.17.2-csci435-s4  
[https://github.com/CSCI-435-SE/medusa/releases/tag/v2.17.2-csci435-s4](https://github.com/CSCI-435-SE/medusa/releases/tag/v2.17.2-csci435-s4)

## Risks and retrospective

- **What went well:**
  - Planning the large issue first, which we said we'd do after Sprint 3, paid off. Questions went to the product owner at the start, and the subissues were reviewed before any code was written, so no work had to be redone because of unclear requirements.
  - Teammate reviews caught both a scope overlap between subissues and a real concurrency bug.
- **What slowed us down:**
  - #131 had to wait for #130 to merge, so the feature's subissues ran one after another instead of in parallel.
  - The full test suite doesn't fit our dev container when run in parallel, so verifying it meant rerunning failed suites one at a time.
- **What we'd do differently:** start the dependent subissue (#131) on a branch off the first one's branch, so review of #130 and work on #131 can overlap.

## Project retrospective

*What worked well in your team's process (including testing and reviews), and what you would do differently if you started again.*

- **What worked:**
  - Holding a planning meeting early in each sprint to point and assign issues, starting in Sprint 1, got work started earlier every sprint after.
  - Writing specs and asking questions before coding: from Sprint 2 on, every issue had complete specs before work started, and open questions went to the issue author or product owner.
  - Every PR was reviewed by a teammate, and our PR format (design decisions with alternatives, a test evidence table per AC, tech debt) made reviews faster and more useful.
  - Mutation testing in Sprint 3 found real gaps in tests we thought were thorough.
- **What we'd do differently:**
  - Work on tech debt and test-hardening issues earlier. They were planned every sprint from Sprint 1 and kept being pushed back, and hardening issue #102 is still open.
  - Plan for large team features from the first day of a sprint, rather than splitting them partway through as we did in Sprint 3.

*How your team's use of AI tools changed over the semester, and what the team learned about using them well.*  
In Sprint 0 we mostly used the Claude web chat and didn't fully trust agentic tools. By Sprint 1 most of the team used Claude Code to plan changes before writing code. In Sprints 2 and 3 we used it to compare design options against each other, used Medusa's built-in review command for PR reviews, ran separate sessions in git worktrees to work on issues in parallel, and used it to set up mutation testing. In Sprint 4 it supported the whole feature, from reviewing the issue to the PR description. What we learned:

- Use AI to explain and check your understanding of unfamiliar code, not only to generate it.
- Verify its claims yourself: rerun its test results, and check that "new" failures weren't already failing on develop.
- Give it the project's standards (CLAUDE.md, issue and PR formats) so its output fits the repo.
- Keep human review. The Sprint 4 lock bug passed AI-written tests and was caught by a teammate.

*What was hardest about understanding and changing a large, existing open-source project, and how your understanding of its architecture grew.*

- **Finding where a change belongs:** a single feature crosses many layers. These are the admin React app, the JS SDK, API routes and validators, workflows in core-flows, and modules with their own data models and migrations, joined by links.
- **The workflow SDK's rules:** workflow code is composition, not ordinary code. Values are placeholders until the workflow runs, logic has to live in transform and when, and nested workflows change behavior (lock steps are skipped by default).
- **The test infrastructure:**
  - Packages must be built before integration tests see the changes.
  - The test database is restored before every test.
  - Migration names have to be unique across all modules, because they share one table.

Over the semester our picture of the system grew from "the admin page calls an API" to following a request from the route, through the workflow and its steps, into the module service and its database. By the end, we could predict which workflow a store API call would go through, and reuse the existing steps (reservations, locking, inventory checks) instead of writing new ones.

*One or two concrete pieces of advice for a team starting this project next year.*

1. Before estimating an issue, find the workflow in packages/core/core-flows that handles it and run that area's integration tests once. Most of the real scope is in the workflows, and knowing how the tests run (build first, one database per test) saves days.

2. Split every large feature into subissues with one acceptance criterion per testable behavior. Get the product owner's answers before coding, and write at least one integration test per criterion.

## Carryovers from Sprint 3 and what changed

- **Holding stock for shoppers (#100)** was carried over from Sprint 3, where it was assigned but not started. This sprint it was planned first, split into #130, #131 and #132, and each of which were developed and merged into develop.
- **The bundle return form (#114, ACs 8-10)** was scoped to Sprint 4 at the end of Sprint 3. It was delivered as #133 (PR #142, merged).
- **Hardening issue #102** (atomic backend workflow for full product editing) and **the test issues from Sprint 2 were carried over again and remain open.**
- **What changed in our process:** in Sprint 3 we noted that a large issue assigned partway through the sprint slowed us down. This sprint we planned it from the start, which let the subissues be reviewed and their questions answered before any code was written.
- The bundle badge was missing from the configurable product table, which PR #123 had listed as introduced tech debt in Sprint 3. It became #145, scoped to cover every admin product table that lacked the badge (PR #148, merged).
