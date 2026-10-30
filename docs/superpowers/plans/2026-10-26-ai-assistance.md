<!-- SPDX-License-Identifier: Apache-2.0 -->
# AI Assistance Implementation Plan

> **For agentic workers:** Implement the assigned tasks with TDD; shared contracts below are authoritative. Execution is authorized by the user's “đồng ý, làm tất cả”.

**Goal:** Deliver draft preflight, clarification/resubmission, actionable request status and staff obstacle insights.

**Architecture:** Reuse BPMN forms, SQL eligibility and the existing LLM client. BFF enforces ownership and validates every AI result; Vue exposes explicit user actions. Flowable retains the original process through supplementation.

**Tech Stack:** Vue 3, Fastify 5, Node test runner, Flowable 7.1, PostgreSQL, Ollama.

**Spec:** `docs/superpowers/specs/2026-10-26-ai-assistance-design.md`

## Global Constraints

- No new dependencies, no auto-approval, no destructive data migration.
- Preserve `/api/agent/draft` plain form-value response.
- Preflight must not create a process; server determines initiator and rule.
- Only the assigned student can complete supplementation; only CTSV sees insights.
- Unavailable/malformed AI cannot count as `hop-le`.

## Review Focus

- Forged initiator, task IDs and control fields cannot cross user permissions.
- Missing/invalid AI tool results fail safely and leave manual actions usable.
- Optional fields can be cleared during resubmission without retaining old content.
- Old process versions and issuing errors produce accurate status and safe actions.
- AI groups and examples refer only to authorized source requests.

## Task 1: Validated AI helpers and safe screening

Files: `app/server/agent.js`, `screening.js`, corresponding tests.

- [ ] Write and run failing cases for AI unavailable verdict, malformed tools and field types.
- [ ] Validate drafting/screening; add `suggestClarification(details, review)` returning `{comment}` and `summarizeObstacles(cases)` returning `{groups:[{title,requestIds,suggestion}]}`.
- [ ] Verify malicious or fabricated IDs and malformed values are rejected; run unit suite.

## Task 2: Backend and BPMN

Files: `app/server/index.js`, new `assistance.js` and tests, student certificate BPMN.

- [ ] Write failing route/helper tests for preflight, ownership, supplementation and staff insights.
- [ ] Add preflight route `{missing,rule,ai,verdict,review,nextSteps}` and clarification route `{comment}`.
- [ ] Add supplemental task assigned to initiator; preserve revision history and return changed fields.
- [ ] Add request `guidance:{summary,nextAction,label}`, `taskId` and task `taskDefinitionKey`.
- [ ] Add CTSV-only insights `{total,needsSupplement,rejected,groups,aiAvailable,scope}` with source-derived examples.
- [ ] Make app importable for integration tests; retain startup/worker behavior; verify full suite.

## Task 3: User interface

Files: `app/web/src/App.vue`, styles and focused components as needed.

- [ ] Add preflight feedback, invalidate stale result on edits and display missing fields.
- [ ] Add supplementation actions, editable AI question and before/after display.
- [ ] Add status guidance and CTSV-only insights with source evidence.
- [ ] Build and verify primary user interactions.

## Task 4: Integration, docs and final review

Files: `scripts/e2e-ai.sh`, README and architecture docs.

- [ ] Run baseline unit suite (16/16 passed before edits).
- [ ] Write live E2E checks before implementation is complete; verify preflight route fails against old app.
- [ ] Build/deploy only local app and BPMN version, preserving existing data.
- [ ] Run live AI preflight → supplement → rescreen → staff decision, permission checks, insights and existing E2E suite.
- [ ] Run coverage, frontend build and independent security/correctness review; address findings.
- [ ] Document endpoints, demo and bounded insight interpretation, mark completion with actual results.
