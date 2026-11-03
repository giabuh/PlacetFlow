# Readable process diagrams — design

Date: 2026-11-03 · Status: approved in chat, awaiting spec review

## Problem

The process diagram (`FlowDiagram.vue` + `web/src/ui/flow-layout.js`) is hard to read. On "Đề nghị mua sắm":

- Gateways carry no text and their outgoing edges carry no labels, so nobody can tell which branch is Duyệt / Từ chối / Bổ sung (`graphJson` in `server/progress.js` drops conditions on purpose).
- The screening timer is drawn as its own box ("Hết giờ"), although it is only a timer attached to "Sàng lọc".
- Edges that skip layers bend through one slot per layer, giving diagonal segments, fake hexagons, and edges that run through diamonds.
- One shared "Từ chối" end makes long edges from every approver that cross the rest.
- Loop-backs (supplement, failed issuing) run along the bottom, unlabelled.

## Where the diagram appears

| # | Screen | Viewer | Graph | Direction |
|---|---|---|---|---|
| 1 | `Designer.vue`, view-only mode | admin | full | right |
| 2 | `designer/SidePanel.vue` | admin | full, `fit` | down |
| 3 | `UploadPreview.vue` | admin | full | down |
| 4 | `RequestTrack.vue` | requester | `requesterGraph` (contracted) | right |

Directions stay as they are: horizontal where there is room (#1, #4), vertical in narrow frames (#2, #3). Both use the same rules.

## Decisions

- Admin screens (#1–#3) show a **compact** diagram by default, with a "Chi tiết các bước tự động" toggle that shows every automated step. #4 has no toggle.
- Layout is a **hand-written spine layout** in `flow-layout.js`, with no new dependency (elkjs was rejected: size, async, and it can't hold the chosen shape).
- Target shape (option A, approved mockup): one main row, rejection ends right under their approver, forward skips in lanes below, loop-backs in lanes above, every branch labelled, only horizontal/vertical segments.

## Part 1 — Server data

### 1a. `server/builder.js` names flows and gateways

Only `name` attributes are added; execution is unchanged.

| Flow | `name` |
|---|---|
| `approved*` | `Duyệt` |
| `rejected*` | `Từ chối` |
| `more*` | `Bổ sung` |
| `enter*` / `escalate*` | `Có` |
| `skip*` / `issueAfter*` leaving `gwAfter*` | `Không` |
| `issuedOk` | `Đã cấp` |
| `notIssued` | `Cấp lỗi` |

| Gateway | `name` |
|---|---|
| `gwEntry<S>` | `Cần <approval name>?` |
| `gwAfter<S>` | `Cần chuyển cấp?` |
| `gwDecision<S>`, `gwIssued` | none (folded by the client, see 2.2) |

Flows with no meaningful label (spine, recheck chain, `screenDone`, `resubmit`) stay unnamed. Regenerate the bundled `app/processes/*.bpmn20.xml` and any fixtures or parity tests that compare builder output.

### 1b. `flowGraph` / `graphJson` (`server/progress.js`)

- Each edge gets an optional `label`. It comes from the sequence flow's `name`. Without a name, fall back to known conditions so processes deployed earlier still get labels: `decision == 'duyet'` → `Duyệt`, `'tu-choi'` → `Từ chối`, `'bo-sung'` → `Bổ sung`, `issued == true` → `Đã cấp`. Any other condition gets no label.
- A `boundaryEvent` node gets `attachedTo` (its `attachedToRef`) and `duration` (the `timeDuration` text, e.g. `PT2M`, or omitted).
- A gateway node keeps its `name` (already sent).
- The synthetic attached→boundary edge has no label.

### 1c. `requesterGraph`

- Also keep the supplement node (`supplement: true`), since it is the requester's own task.
- A contracted edge carries the `label` of the first labelled edge on its path. If two contracted paths between the same pair disagree, it carries no label.

## Part 2 — `simplifyGraph(graph, { detail })` (new, pure, in `flow-layout.js`)

It runs before layout and applies these rules in order:

1. **Timer folding.** Each boundary event is removed. Its host gets `timer` (e.g. `PT2M` → `"tối đa 2 phút"`; minutes, hours, or seconds). If the boundary's target equals a target of the host, its edge is dropped. Otherwise the host gets an edge to that target labelled `Hết giờ`.
2. **Gateway folding.** A gateway with no name and exactly one incoming edge is merged into its predecessor: the predecessor's edge to the gateway is replaced by the gateway's outgoing edges, with their labels. This applies in both modes.
3. **Compact mode only** (`detail: false`):
   - **Auto chains.** A maximal chain of `serviceTask` nodes (not `issue`), where each link is the only out-edge of one node and the only in-edge of the next, becomes one group node. It keeps the first member's id, has `kind: 'group'` and `members: [ids]`, and is named `Hệ thống kiểm tra`, with the member names as a secondary line. A chain of one stays as is.
   - **Supplement folding.** A `supplement` node with one outgoing edge is removed. Each edge into it becomes an edge to the supplement's target, labelled `Bổ sung → người gửi sửa lại`.
4. **Current step.** When `current` is a member of a group, the group is marked current. The function returns the id map so `FlowDiagram` can resolve `current`.

`simplifyGraph` must not mutate its input. It is deterministic.

## Part 3 — Layout and drawing

### Layout (`layoutGraph`, same signature and return shape, plus edge `label`)

- **Back edges**: found by DFS from `start`, as today.
- **Spine**: from `start`, repeatedly take the forward successor with the longest forward path to an end event. Ties go to edge order, so the result is deterministic. Spine nodes get consecutive columns on row 0.
- **Side ends**: an end event reached from a spine node is copied once per incoming edge. Each copy sits in the source's column, in the first row below the spine. Its id is `<endId>~<sourceId>`, and the original id stays in a `ref` field for the step list.
- **Forward skips**: a forward edge between spine nodes more than one column apart gets its own lane below the side-end row. It leaves the source's bottom and enters the target's bottom.
- **Back edges**: one lane above the spine per target. Edges sharing a target share the lane, and its label is drawn once. They leave the source's top and enter the target's top.
- **Other off-spine nodes** (uploaded BPMN, or supplement in detail mode): layered by longest path from their spine anchor, in extra rows below the skip lanes. Edges are orthogonal. Crossings are allowed here.
- **Segments**: all horizontal or vertical. Forward edges leave the right side and enter the left side.
- **Labels**: at the start of the edge's first segment, offset above the stroke (left of it when vertical).
- **Vertical direction**: transpose, as today (`toXY`). "Below" becomes right and "above" becomes left.
- **Gateway questions**: a named gateway's name is drawn above the diamond (beside it, when vertical).

**Guarantee** for any graph built by `builder.js`: no segment crosses a box that is not its endpoint, and no edge crosses the spine row between spine boxes. Uploaded BPMN only has to come out correct and readable.

### Drawing (`FlowDiagram.vue`)

- Edge labels, the timer line `◷ tối đa …`, and the secondary line of a group listing its members.
- Rejection ends use the red tint and approval ends the green tint from the existing Tailwind theme. Use existing tokens only; if none fits, use the closest neutral and note it.
- Toggle button "Chi tiết các bước tự động" (`aria-pressed`). It is shown on #1–#3 through a new `toggle` prop (default `false`; `true` on those three) and is off by default.
- The screen-reader step list includes edge labels (e.g. "Trưởng đơn vị duyệt; Duyệt: tiếp theo Kiểm tra lại; Từ chối: tiếp theo Kết thúc").
- `scrollFor` and `current` work on the simplified graph.

## Testing

- `flow-layout.test.js`: run on the graphs of the three `app/processes/*.bpmn20.xml` and the "Đề nghị mua sắm" builder fixture, in both modes and both directions. Assert:
  - every segment is axis-aligned;
  - no segment intersects a non-endpoint box;
  - spine boxes share one row;
  - each side-end copy is in its source's column;
  - back-edge lanes are on the far side from the side ends;
  - output is identical across two runs.
- `simplifyGraph` unit tests: one per rule, both modes, and no input mutation.
- Server tests: `graphJson` labels from `name` and from the fallback patterns; boundary `duration`/`attachedTo`; `requesterGraph` keeps supplement and labels (including the disagreement case); `builder.js` writes the names in 1a.
- Visual check: `web/dev/shots.mjs` screenshots of #1–#4 and the Gallery, reviewed by the main session.

## Out of scope

- Editing processes by dragging on the diagram.
- Zoom/pan beyond the existing scroll and `fit`.
- Pretty layout for arbitrary uploaded BPMN beyond the readability guarantee above.
