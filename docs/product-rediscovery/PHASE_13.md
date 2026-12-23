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
| 100 | Manager | 100 | 7 | 43 | 17.9 | 35.6 |
| 100 | Sender | 25 | 8 | 41 | 8.8 | 8.8 |
| 100 | Holder of open tasks | 50 | 9 | 62 | 16.2 | 16.2 |
| 100 | Past handler | 50 | 7 | 42 | 14.4 | 14.4 |
| 1,000 | Manager | 1,000 | 8 | 71 | 18.0 | 357.5 |
| 1,000 | Sender | 250 | 8 | 45 | 17.6 | 87.6 |
| 1,000 | Holder of open tasks | 500 | 13 | 151 | 16.4 | 162.8 |
| 1,000 | Past handler | 500 | 7 | 50 | 14.6 | 144.8 |
| 2,000 | Manager | 2,000 | 11 | 129 | 18.2 | 718.1 |
| 2,000 | Sender | 500 | 9 | 70 | 17.8 | 176.1 |
| 2,000 | Holder of open tasks | 1,000 | 20 | 282 | 16.7 | 328.2 |
| 2,000 | Past handler | 1,000 | 10 | 83 | 14.8 | 291.7 |

The times are for the list of 50 rows. A figure by step makes the same calls and answers in 0.5 KB at every size.

- A page of 50 rows costs as much reading as the whole list. The server reads every case the viewer may see, applies the rights, then cuts the page.
- The holder of open tasks is the slowest. Their cases are read by id in batches of 100, one batch after another.
- One query reads at most 2,000 cases. With 2,500 cases a manager gets the newest 2,000 and `truncated: true`. The list, the figures and the charts then say that they are not complete.
- Search and filters run on the cases that were read. At 2,500 cases the manager finds the newest one by its title and does not find the oldest.
- That the newest are kept rests on the engine sorting by start time, as the query asks. The engine in memory does not sort, so its cases were given in that order.
