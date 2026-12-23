# Phase 13 · Checks across applications

## Suite

[One test](../../app/test/applications.test.ts) takes every entry of `applicationTemplates` and one application that exists only in the test, a [workshop that repairs old instruments](../../app/test/support/instrument-repair.ts), through the same steps. The scenarios differ in data only. The test computes what to expect from the workflow graph: the way a case takes, the fields each step may read, the groups.

The sequence is: draft, impact, publication, the application seen by its sender, handler, past handler, manager and a stranger, cases on every way through the workflow, history, lists and figures, a changed workflow, a rollback, and installation in a second organization.

- The change adds a field to the first form and removes the last step. The impact blocks it and publication answers 400 until the workflow is repaired. A case opened before the change ends on its own definition.
- After the rollback a case starts on the first definition only. The second one is refused with 409.
- The package is written, read and installed with other group codes and another register id. None of the first organization's codes is in the file. The copy is published there and takes cases on every way.
- The instrument workshop adds what the templates lack: a branch that skips two steps, a step with read rules, a linked register and two customized pages.

The routes are the real ones. The engine, the data service and the register procedures are [in memory](../../app/test/support/organization.ts). The engine reads the deployed BPMN and stops at an element or a condition it does not know. It does not run rule tables, lookups, plugins, timers or supplement rounds.

To see that the suite catches hardcoding, three rules were put into a scratch copy of the server, one at a time, and removed again.

| Hardcoded in the core | Subtests | Scenario that failed |
| --- | --- | --- |
| Only the step ids of the templates give a right to read | 50 passed, 7 failed | the application known only to the test |
| The field `sku` is never shown | 50 passed, 7 failed | warehouse |
| Nobody may start an application with the name of the sales template | 53 passed, 4 failed | sales |
| Nothing | 57 passed | none |

## Load

[The script](proof/records-load.mts) counts what `GET /api/workspaces/:key/records` and `/measure` ask of the engine. **Everything below is synthetic.** Cases are generated, the engine is the one in memory, and each call waits 20 ms. That delay is an assumption. The number of calls and the size of the answer are exact. The times are medians of five on a busy development machine. They do not include the time a real engine needs to read more cases, so they are not a forecast.

Half of the cases are open at the first step. The sender sent a quarter of them. The holder has every open task. The past handler completed the first step of every finished case.

| Cases | Viewer | Cases seen | Calls | Time, ms | 50 rows, KB | All rows, KB |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 100 | Manager | 100 | 7 | 50 | 17.9 | 35.6 |
| 100 | Sender | 25 | 8 | 46 | 8.8 | 8.8 |
| 100 | Holder of open tasks | 50 | 9 | 70 | 16.2 | 16.2 |
| 100 | Past handler | 50 | 7 | 44 | 14.4 | 14.4 |
| 1,000 | Manager | 1,000 | 7 | 100 | 18.0 | 357.5 |
| 1,000 | Sender | 250 | 8 | 68 | 17.6 | 87.6 |
| 1,000 | Holder of open tasks | 500 | 13 | 179 | 16.4 | 162.8 |
| 1,000 | Past handler | 500 | 7 | 72 | 14.6 | 144.8 |
| 2,000 | Manager | 2,000 | 7 | 144 | 18.2 | 718.1 |
| 2,000 | Sender | 500 | 8 | 88 | 17.8 | 176.1 |
| 2,000 | Holder of open tasks | 1,000 | 18 | 338 | 16.7 | 328.2 |
| 2,000 | Past handler | 1,000 | 7 | 173 | 14.8 | 291.7 |

The times are for the list of 50 rows. A figure by step makes the same calls and answers in 0.5 KB at every size.

- A page of 50 rows costs as much reading as the whole list. The server reads every case the viewer may see, applies the rights, then cuts the page.
- The holder of open tasks is the slowest. Their cases are read by id in batches of 100, one batch after another.
- One query reads at most 2,000 cases. With 2,500 cases a manager gets the newest 2,000 and `truncated: true`. The list, the figures and the charts then say that they are not complete.
- Search and filters run on the cases that were read. At 2,500 cases the manager finds the newest one by its title and does not find the oldest.
- That the newest are kept rests on the engine sorting by start time, as the query asks. The engine in memory sorts too, and was given the oldest first. Flowable 7.1.0 did the same with 2,126 cases.
- Up to 2,000 cases are read in one answer, not in pages. Cases that share a start time have no fixed order, and on Flowable 7.1.0 pages of 100 left out one or two cases.

## Live engine

[The script](proof/applications.sh) starts new containers and the real server process, then goes [through its HTTP API](proof/applications.mts) with signed tokens. It uses free loopback ports and removes what it started. Repeat with `docs/product-rediscovery/proof/applications.sh`, about three minutes.

Run on 2026-12-23 on commit 62493885, from a clone of exactly that commit with this version of the script: **46 of 46**, first run. Product code changed after it only in how a closed step is explained (078dc770). Images: `flowable/flowable-rest:7.1.0`, `postgrest/postgrest:v12.2.3`, `pgvector/pgvector:pg17`. The database is made by `platform/postgres/init.sh` and all migrations, run twice.

| Area | Result |
| --- | --- |
| Warehouse, equipment maintenance, leave and the instrument workshop, whose light cases skip two steps: draft, impact, publication, every way through, history, list, counts, search, figures, each as sender, handler, past handler, manager and stranger | passed |
| The instrument workshop packed to a file, opened from its text and installed for other groups with a register of its own: every way through again. Its cases are in the new register only. A date is found and grouped as people read it, and one in another notation is refused | passed |
| The first save of an application whose answer was lost, sent again: one application, with what was saved since | passed |
| Restricted step: the hidden values are in none of about 30 answers of the workspace, request, task, register, overview and black box routes, while the step is open, after it, and after leaving the group | passed |
| Text of 2,000 characters, the largest whole number, a date, an attachment and a photo come back unchanged. An approval trail of 6,406 characters is still read, and its people keep the case | passed |
| A timer fired by the engine moves the case. Nobody is said to have done the step. The proof only brings the due time forward | passed |
| Who completed a task is in the history of that task and never among the variables of the case. A step done again by others stays visible to whoever did it first | passed |
| A handed-over task opens the case, until it is taken back | passed |
| An answer lost after the start: found by business key, also when the lookup fails first, and when the server is killed before it records the case. One case each time | passed |
| A loop with two ways in: small cases skip the check, and an answer to a question goes back to it. Who only checked never reads what was valued, by list, case, search or figure. Same result with the drawing order reversed | passed |
| An application without a register, sent again with the same id: one after the other, after a lost answer, after the server was killed before it recorded the case, and after a start that never arrived. One case each time. The id of somebody else gives a case of one's own, another process or other values with it are refused, and a start the engine refuses leaves nothing behind | passed |
| Ten presses at once spread over two servers on one database, five times: one case each time | passed |
| A send nobody could confirm, then asked about (`POST /api/requests/sent`), with a register and without. The start arrives late: one case, put in the list of its sender once, and edited values are refused with its name. It never arrives: let go after ten minutes with the register row it had added, and the edited values then make one case, under a new id or the old one. Asking starts nothing, and another person learns nothing | passed |
| Two people with one new code: one row, two cases. One submission sent twice: one case | passed |
| A start the engine refuses leaves no row. A case undone while being sent is shown to nobody | passed |
| 40 pairs of people act on one task at the same moment: one does it, the other is told it was handled | passed after a fix |
| The gateway drops a connection before it answers: a read is sent once more and nobody notices, a write is sent once | passed after a fix |
| Four uploaded files that issue a paper past the approval: a default way on a step, a refusal through a step that only shows the decision, a decision asked for but hidden, two approvals side by side that share one answer. Refused, and nothing is deployed. The same file put right is taken | passed |
| The file of a deployed process with a rule table (`GET /api/admin/processes/:key/file`): downloaded without the keys of the engine, uploaded as it is, and a new case runs through the table to its approval. The first such upload makes a new version, because the file is written anew. The next one changes nothing. Whoever does not manage the process gets the same 404 as for one that does not exist, and so does everybody while the first publication of an application is unfinished | passed |
| 120 processes of one name: the catalog lists them all | passed after a fix |
| 2,100 open cases with about 50 variables each: no case and no value missing, and a manager is told that only the newest 2,000 are counted | passed after a fix |
| One open case through an upgrade, a layout release, a rollback, a suspended release, a change of group members, a restart of Flowable and of the server. It ends on its first definition | passed |

What the real engine did that the engine in memory did not. Each now has a unit test that failed before the fix.

| Found | Effect | Fix |
| --- | --- | --- |
| Rows with the same start or creation time have no fixed order, so the next page could repeat one and skip another | A list, a figure or the inbox could lack a case, with nothing said about it. Read by pages of 100, up to three of 2,126 cases were missing, and in one run none | One answer instead of pages (`workspaces/routes.ts`, `requests/routes.ts`, `ekg/sources.ts`, the last one shown by its unit test only). Applications are paged by key |
| The engine says "updated by another transaction" after two ids and a step name, beyond the 300 characters kept of its answer | In one run 30 of 40 people who came second read "not confirmed, reload" instead of "already handled" | 1,000 characters are kept (`infra/platform.ts`) |
| The same conflict also arrives as a deadlock, a foreign key error or "should not be signalled" | As above | On an answered 500 the history of the task says who completed it (`requests/access.ts`) |
| A kept connection can close just as a request goes out on it | One list answered 500 | A read whose connection broke before any answer is repeated once, a write never (`infra/platform.ts`) |
| The catalog asked for 100 processes | The others could not be started, with nothing said about it | All are read (`requests/routes.ts`) |

To see that the script can fail, faults were put into a scratch copy. Without the filter for undone cases, with a wrong name for the business key, without the search for handed-over tasks, and without read rules, the checks for each of them failed. Without the right that comes from finished tasks nothing failed at first. The repeated step was added for that and now fails. A wrong step order fails the loop, and starting again without looking for the first case fails the submission sent again. Without the repeated read, and with a catalog of 100, those two checks fail and the other 39 pass. If asking lets a send go before the ten minutes, both checks of it fail.

### Two people who have never seen the product

[A second script](proof/journeys.mts) uses the same stack through Chrome. Everything is reached by what the screen offers. Run on 2026-12-23 on commit 078dc770, from a worktree of exactly that commit with this version of the script: **passed**, twice in a row on fresh containers. 515 and 514 answers of the server, none 5xx, no error in the server's log, 67 screenshots each time, 49 at 1440 and 18 at 390 px. The console held only the messages the lost answers below cause.

| Journey | Result |
| --- | --- |
| An administrator makes a register, takes the maintenance template, adds a file field and a text block by dragging, and links the register on the screen. Publication is refused until the required column is filled, then: a release, a second one of the pages only, and back to the first | passed |
| Two cases from sending to the end, sender and colleague each once on a phone. The dear one needs an approval and ends as "Đã duyệt", the other as "Hoàn thành", also in the register | passed |
| Both open the file of the finished case | passed |
| The answer to a send is lost. The sender corrects the form and sends again: told that the first one arrived, nothing dropped, a second case only when asked for | passed |
| The answer to completing a step is lost, once after the server had it and once before, at both widths. The button is locked until the person asks, what happened is said in view, and the history has each step once | passed after a fix |
| No notice covers a control in any screenshot | passed after a fix |
| Signing out with a form half filled: nothing typed is left in the browser | passed |

Earlier runs on 15032904 and 62493885 found three faults of the screens, all fixed since: a lost answer said only "Failed to fetch" out of view, a notice covered "Hoàn thành", and the explanation of a closed step was out of view.

On 15032904 three runs stopped. Two found the script out of date: a sentence had changed, and signing in again returns to the same form. In the third the page of a new sign-in did not load. The server had no error, and in that second Docker networks of another project on this machine were being taken down.

Not covered:

- In the browser: Keycloak's own pages, answered by the script. Drawing on a phone, which the product does not offer.
- APISIX, Keycloak and SeaweedFS. A small gateway in the script applies the same service-only rules, signs the tokens and keeps files in memory.
- Release suspension and the hand-over use the engine's own API. The product has no screen for the first, and the second needs an overdue bulletin item.
- What rule tables decide (one ran, its result was not checked), lookups, plugins and public services. AI screening ran only as "not available".
- Times on this machine for 2,100 cases were 0.7 to 2.4 s for a list, a figure or the inbox. One machine, one user at a time.

### Browser proofs on sample data

On commit 62493885 all 24 proofs that run on the mock passed at the first try, in 26 runs, because two of them have a second mode. The 10 that touch the screens changed afterwards passed again on 078dc770. `guest`, `navigation` and `page-builder` need the vite dev server, `resource` needs a built Hub. `layout` pins React 19.2.4 and ran with 19.3.0.
