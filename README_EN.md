<!-- SPDX-License-Identifier: Apache-2.0 -->
<p align="center"><img src="docs/brand/logo.svg" width="96" alt="PlacetFlow Logo"/></p>

<h1 align="center">PlacetFlow</h1>

<p align="center">
  🇻🇳 <a href="./README.md">Tiếng Việt</a> · 🇬🇧 <b>English</b>
</p>

<p align="center"><b>Open-source core platform for digital transformation.</b></p>

<p align="center">
  Build and digitise processes around how your organization works, link data through an enterprise knowledge graph (EKG),<br/>and make decisions that are grounded, with evidence anyone can verify.
</p>

<p align="center">
  <a href="https://github.com/giabuh/PlacetFlow/actions/workflows/ci.yml"><img src="https://github.com/giabuh/PlacetFlow/actions/workflows/ci.yml/badge.svg" alt="CI status"/></a>
  <a href="https://github.com/giabuh/PlacetFlow/releases"><img src="https://img.shields.io/github/v/release/giabuh/PlacetFlow" alt="Latest release"/></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Apache-2.0"/></a>
  <a href="./REUSE.toml"><img src="https://img.shields.io/badge/REUSE-3.3-green.svg" alt="REUSE 3.3"/></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Docker%20Compose-v2.20%2B-2496ED?logo=docker&logoColor=white" alt="Docker Compose v2.20+"/>
  <img src="https://img.shields.io/badge/Node.js-22.18%2B-5FA04E?logo=nodedotjs&logoColor=white" alt="Node.js 22.18+"/>
  <img src="https://img.shields.io/badge/Vue-3-42b883?logo=vuedotjs&logoColor=white" alt="Vue 3"/>
  <img src="https://img.shields.io/badge/PostgreSQL-17%20%2B%20pgvector-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL 17 + pgvector"/>
  <img src="https://img.shields.io/badge/Keycloak-26-4d4d4d?logo=keycloak" alt="Keycloak 26"/>
  <img src="https://img.shields.io/badge/Flowable-7.1-4d4d4d" alt="Flowable 7.1"/>
  <img src="https://img.shields.io/badge/Ollama-qwen3%3A4b-000000?logo=ollama" alt="Ollama qwen3:4b"/>
</p>

<p align="center">
  <a href="https://placetflow.hutech.online:8443"><b>Live Demo</b></a> ·
  <a href="#for-the-judges">For the Judges</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="https://giabuh.github.io/PlacetFlow/">Docs Portal</a> ·
  <a href="#known-limitations">Known Limitations</a>
</p>

<p align="center">
  <a href="https://placetflow.hutech.online:8443">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/brand/banner-dark.png"/>
      <img src="docs/brand/banner.png" alt="PlacetFlow, an open-source core platform for digital transformation: from manual work to digital operations, grounded at every step. A process flow runs through the enterprise knowledge graph (policies, budgets, departments, vendors, IT/OT devices) and ends in a PLACET seal verifiable by SHA-256"/>
    </picture>
  </a>
</p>

Entry for the **Vietnam Open Source Software Olympiad (OLP PMNM) 2026** — *Building a Digital Transformation Operating System with Open-Core Technologies (DX-OS Open-Core)*.

Small companies approve spending over chat, email and hand signatures; each department keeps its data in its own software, so the person signing rarely sees the full picture. PlacetFlow is a DX-OS core that sits on top of the software a company already runs, without replacing it: processes, linked data and evidence share one base. The bundled sample pack is spending approval for small companies; moving to another sector means swapping the data pack, not the code.

<table>
  <tr>
    <td width="33%" valign="top"><b>01 · See before you sign</b><br/><br/>The assistant checks the price against past purchases, the budget left and vendor links across departments. Every figure is computed by the database; click it to see the source.</td>
    <td width="33%" valign="top"><b>02 · Lock the evidence after signing</b><br/><br/>Each decision goes into a SHA-256 hash-chained decision log. Issued documents carry a QR code anyone can scan to verify; changing one byte is detected.</td>
    <td width="33%" valign="top"><b>03 · Connect department data</b><br/><br/>Data from each department's spreadsheets or software is mapped into one organization graph with its provenance. When two departments disagree, a change ticket goes to the data owner instead of overwriting.</td>
  </tr>
</table>

The AI prepares, people decide: the assistant never submits, approves or changes a process on its own.

## For the Judges

1. **Open the live instance:** <https://placetflow.hutech.online:8443>. Test accounts and the password are sent with the contest submission email.
2. **Take the 5-minute tour:** an employee submits a procurement request → the department head reads the assistant's suggestions and *Impact if approved*, then decides → the director opens the *Decision Log* and scans the QR code on an issued document. Step by step in the [quick tour](docs/DEMO_SCRIPT.md) (Vietnamese).
3. **Self-host with Docker:** see [Quick Start](#quick-start).
4. **Check against the official rubric:** [Judging Guide](docs/guides/JUDGING_GUIDE.md) · AI measurements in [docs/AI_EVALUATION.md](docs/AI_EVALUATION.md) · what is not done yet in [Known Limitations](#known-limitations).

## Screenshots

**Demo accounts on the live sandbox** (only three public accounts, none with admin rights: requester, department-head approver, director; data may be reset at any time):

| Account | Role | Password |
|---|---|---|
| `nv.mkt` | Marketing staff (submits requests) | `placet@123` |
| `tp.mkt` | Marketing department head (approves, sees Approval Impact) | `placet@123` |
| `giamdoc` | Executive Director (opens the Decision Black Box, prints the evidence sheet) | `placet@123` |


<p align="center">
  <img src="docs/design/demo-luong-duyet.webp" alt="One procurement request end to end: an employee submits it, the department head approves with the assistant's suggestions and the budget in view, the director opens the decision black box and prints the basis sheet"/>
  <br/>
  <sub>An employee submits → the department head approves with the assistant's suggestions and the budget in view → the director checks the decision black box and prints the basis sheet</sub>
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/design/anh-tong-quan.png" alt="Executive overview"/><br/><sub>Executive overview: 30-day metrics with clickable source drill-down</sub></td>
    <td width="50%"><img src="docs/design/anh-khung-ve.png" alt="No-code process canvas"/><br/><sub>No-code canvas: plain-language description to testable BPMN/DMN</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/design/anh-phieu-mua-hang.png" alt="Cross-department sync"/><br/><sub>Two-way data federation: signed change tickets across departments</sub></td>
    <td width="50%"><img src="docs/design/anh-tro-ly.png" alt="Permission-aware AI assistant"/><br/><sub>AI assistant: scoped by Row-Level Security with verified source citations</sub></td>
  </tr>
</table>

<details>
<summary><b>Table of Contents</b></summary>

- [For the Judges](#for-the-judges)
- [Screenshots](#screenshots)
- [DX-OS Map & Plug/Unplug Extension](#dx-os-map--plugunplug-extension)
- [Quick Start](#quick-start)
- [Architecture & Tech Stack](#architecture--tech-stack)
- [Repository Layout & Common Commands](#repository-layout--common-commands)
- [AI Models](#ai-models)
- [Known Limitations](#known-limitations)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [License](#license)

</details>

## DX-OS Map & Plug/Unplug Extension

PlacetFlow separates **Tier 1** (headless open-source core services) from **Tier 2** (four **H–P–D–I** workspaces) and extends business logic at **Tier 3** via domain packs (`app/goi/`) and out-of-process plugins (`plugins/`).

| Space | What PlacetFlow Delivers |
|---|---|
| **[H] Digital Human** | Keycloak SSO, passkey step-up verification, unified portal, and optional Mattermost chat (per-reviewer overdue reminders, chat assistant). |
| **[P] Digital Process** | No-code BPMN 2.0 / DMN 1.3 visual canvas, in-canvas simulation, anti-self-approval guards, and **Policy-linked rules** (clause edits flag impacted rules + simulate changes). |
| **[D] Digital Data** | Enterprise Knowledge Graph (EKG) with PostgreSQL Row-Level Security (RLS), **W3C JSON-LD 1.1** and **ETSI NGSI-LD** export; **Decision Black Box** (with recovery outbox) sealed by a **SHA-256** hash chain and **QR-verifiable PDFs**. |
| **[I] Digital Intelligence** | *Human-in-the-loop* AI assistant: evidence-checked summaries, multi-turn draft authoring, 3-state quick approval, and recurring-issue rule suggestions — AI can never approve or deploy autonomously. |

**Out-of-process plug/unplug example (`mst-check`):** [Tax ID Check](plugins/mst-check/README.md) runs as an isolated Python worker polling Flowable `external-worker` tasks through `pluginBroker` (`/api/plugin/jobs/*`) using a dedicated Keycloak client `plugin-mst-check`, reading only the declared `mstNcc` field. Administrators toggle it live under **Admin › Plugins** (backed by an Ed25519-signed catalog in `catalog/`) without touching core code; disabling it safely removes the block from the canvas and guards deployment.

Details: [Architecture & 4 DX-OS Principles](docs/ARCHITECTURE.md#bốn-nguyên-lý-kỹ-thuật-của-đề) · [Problem Statement](docs/PROBLEM.md) · [ADRs 0001–0015](docs/adr/) · [Design principles (i)–(iv) and how to enable each profile](docs/ARCHITECTURE.md#nguyên-lý-thiết-kế-dx-os-i-iv).

## Quick Start

**Requirements:** Docker 24+, Compose v2.20+, 4 GB RAM (8 GB with local Ollama), 5 GB disk, `curl`, `jq`, Node.js 22.18+. Preflight check: `./scripts/doctor.sh`. The first run takes about 10 minutes (image pulls, build, sample data).

```bash
git clone https://github.com/giabuh/PlacetFlow.git && cd PlacetFlow
./scripts/up.sh       # generates .env, builds Tier 1 + Tier 2 from source, seeds enterprise sample (asks 1/2/3: press Enter for 1)
./scripts/smoke.sh    # verifies core services and zero-trust gateway rules
```

`up.sh` asks one question: **1** enterprise demo (default), **2** university demo, **3** clean install (only the `quan.tri` account). The "install scripts blocked" warnings printed by `npm ci` during the build are harmless.

Open **[http://localhost:9080](http://localhost:9080)** (demo account password is `DEMO_USER_PASSWORD` in `.env`).

**2-minute procurement walkthrough:** `nv.mkt` submits a **Procurement Request** → `tp.mkt` inspects **Approval Impact** and signs → `giamdoc` opens the **Decision Black Box** and verifies the **QR-stamped PDF** on its public page `/v/<id>`.

| Account | Role | Quick Try |
|---|---|---|
| `nv.mkt` | Marketing Staff | Submit procurement request, draft with AI assistant |
| `tp.mkt` | Marketing Manager | Inspect budget & vendor impact, approve or quick-approve |
| `giamdoc` | Executive Director | Escalated approvals, Decision Black Box, EKG, JSON-LD 1.1 |
| `qt.quytrinh` | Process Admin | Policy-linked rules, visual canvas, **▶ Try-run** |
| `qt.hethong` | System Admin | Users, units, roles, **Plugins**, core status |

<details>
<summary><b>More accounts, university domain pack, and clean organization install</b></summary>

- Additional enterprise accounts: `nv.kho`, `tp.kho`, `nv.mh`, `tp.mh` (confirms vendor change tickets), `ketoan`, `admin`.
- Switch domain pack or clean install: `./scripts/reset-demo.sh --goi doanh-nghiep`, `./scripts/reset-demo.sh --goi truong` (`2280600001`, `canbo.ctsv`, `bgd.hieutruong`), or `./scripts/init-env.sh --sach "<Org Name>"`.
- Enable internal Mattermost chat (~1 GB RAM): add `COMPOSE_PROFILES=chat` to `.env` and re-run `./scripts/up.sh`.
- Guides: [Development Setup](docs/DEVELOPMENT_SETUP.md) · [Upgrading](docs/guides/UPGRADING.md).

</details>

## Architecture & Tech Stack

![PlacetFlow Architecture Diagram](docs/design/so-do-kien-truc.svg)

*All traffic enters through Apache APISIX `:9080`; business data and AI stay on-premise by default. [Detailed Architecture →](docs/ARCHITECTURE.md) · [ADRs →](docs/adr/)*

| Tier | Open-Source Components (OSI-Approved) | Role |
|---|---|---|
| **Tier 1 — Identity & Gateway** | Keycloak 26, Apache APISIX 3.11 | SSO, passkey MFA, zero-trust JWT verification, separated user/BFF/plugin identities ([0001](docs/adr/0001-keycloak.md), [0002](docs/adr/0002-apisix.md)) |
| **Tier 1 — Data & Storage** | PostgreSQL 17 + pgvector, PostgREST 12, SeaweedFS 3.80 | OLTP, row-level security (RLS), SHA-256 ledger, S3-compatible object storage ([0003](docs/adr/0003-postgrest.md), [0004](docs/adr/0004-seaweedfs.md), [0007](docs/adr/0007-so-ghi-postgresql.md), [0008](docs/adr/0008-moc-so-ghi.md)) |
| **Tier 1 — Workflow** | Flowable REST 7.1 | BPMN 2.0, DMN 1.3, `external-worker` queue for plugins ([0005](docs/adr/0005-flowable.md)) |
| **Tier 2 — Optional add-ons** (`app/compose.yml`, one profile each) | Mattermost 12.0.2 (`chat`), Node-RED 4.1 (`noi`), ClamAV 1.4 (`scan`), DuckDB 2.0.1 (`lake`), out-of-process plugin (`plugin-mst`) | Overdue-reminder chat, simulated sensor source, malware scan of uploads, Parquet store for history; none runs by default |
| **Tier 2 — App & Local AI** | TypeScript (`strict`), Vue 3 (`<script setup lang="ts">`), Tailwind CSS 4, Node.js 22.18+, Fastify 5, Ollama `qwen3:4b-instruct` | Web portal, visual canvas, BFF running `.ts`/`.mts` natively on Node 22.18+, Black Box, EKG, PDF/QR, on-premise AI ([0006](docs/adr/0006-ollama-qwen3.md), [0009](docs/adr/0009-hop-den-quyet-dinh.md), [0010](docs/adr/0010-ban-sao-so.md)) |

## Repository Layout & Common Commands

```text
PlacetFlow/
├── app/               # Tier 2: Fastify BFF (server/), Vue 3 (web/), domain packs (goi/), BPMN/DMN (processes/), SQL (sql/), AI evals (eval/)
├── platform/          # Tier 1: Keycloak, APISIX, PostgreSQL
├── plugins/           # Out-of-process plugins: mst-check (Python), mau-node (Node.js / TypeScript)
├── catalog/           # Official Ed25519-signed plugin catalog
├── website/           # VitePress documentation portal (GitHub Pages)
├── scripts/           # up.sh, doctor.sh, smoke.sh, reset-demo.sh, e2e-*.sh, plugin-*.mts, third-party.mts
├── docs/              # Documentation, ADRs (0001–0015), JSON Schema & OpenAPI (schema/)
└── docker-compose.yml # Tier 1 stack (app/compose.yml adds Tier 2)
```

```bash
./scripts/up.sh                 # build and start full stack from source
./scripts/smoke.sh              # verify core services and zero-trust gateway
./scripts/e2e-doanh-nghiep.sh   # enterprise workflow end-to-end suite
./scripts/e2e-plugin.sh         # plugin lifecycle & broker end-to-end suite
./scripts/reset-demo.sh         # reset sample data (keeps local AI models)
cd app && npm test              # unit, parity, design, and governance tests
cd app && npm run typecheck     # strict TypeScript check (app, scripts, plugins)
docker compose down             # stop the stack
```

## AI Models

Local on-premise execution via **Ollama** (`LLM_PROVIDER=ollama`, `qwen3:4b-instruct`, ~2.5 GB first pull) is the default setting, but the **Ollama container itself is optional and not started by default**: enable it with `COMPOSE_PROFILES=ollama`; then no API key is required and no request text leaves the server. Without the `ollama` profile, AI helpers report unavailable while DMN rules and approvals keep running normally. Configure mode in section 3 of [`.env.example`](.env.example), then apply via `docker compose up -d --wait app`:

| Mode | `.env` Variables | Scope |
|---|---|---|
| **On-premise (opt-in profile)** | `COMPOSE_PROFILES=ollama`, `LLM_PROVIDER=ollama` | All tasks run locally; add `COMPOSE_PROFILES=embed` + `EMBED_MODEL=bge-m3` (MIT, ~1.2 GB) for local `pgvector` semantic search |
| **Dedicated Web Assistant (Claude Haiku)** | Keep `LLM_PROVIDER=ollama`, add `WEB_ASSISTANT_LLM_PROVIDER=anthropic`, `WEB_ASSISTANT_LLM_MODEL=claude-haiku-5-5`, `ANTHROPIC_API_KEY` | Only the Web Assistant uses Haiku; screening, canvas drafting, briefings, and Mattermost stay on local Ollama |
| **Fallback / Full Claude** | `LLM_FALLBACK=anthropic` (labeled **External AI** on fallback) or `LLM_PROVIDER=anthropic` | Sends task context to Anthropic when invoked |
| **OpenAI-compatible** | `LLM_PROVIDER=openai`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL` | OpenAI, Gemini, OpenRouter, Groq, etc. |

Holdout evaluation summary — screening: Ollama 20/22, Haiku 54/54; Q&A: Ollama dev 32/32, Haiku holdout 10/12 (plus 12-case Web Assistant benchmark); AI process drafting: Ollama 9/10, Haiku 12/12. Full methodology and raw JSON results: [Configuration](docs/guides/CONFIGURATION.md) · [AI Evaluation](docs/AI_EVALUATION.md).

## Known Limitations

What PlacetFlow does not do yet, or has not tested, stated plainly:

- **One installation per organization.** There is no multi-tenancy yet. Installing a domain pack only adds or updates and never deletes existing data, so switching industries means a clean install.
- **The decision log blocks edits, but a database administrator can still get around it.** The decision log and document ledger tables have append-only triggers: every update or delete is refused, including SQL typed directly into the database. Only a database administrator can disable the triggers to edit a table; the SHA-256 chain and the ledger anchor printed in the QR code then expose it at once. PDFs do not carry a PAdES digital signature yet.
- **Level 3 of data exchange is a pilot.** Sending approved results back to a department's software (through Node-RED, signed) runs against sample software; there is no plugin for a real accounting package yet.
- **AI is measured on the team's own question sets.** The figures under [AI Models](#ai-models) come from the sets in `app/eval/`, not from a real company's data. Local AI is slower on modest hardware: drafting a request takes about 10 seconds, drawing a process about 20 seconds.
- **The sample data is a fictional company.** PlacetFlow has not run at a real company yet.
- **No native mobile app yet.** On Windows, run it through Git Bash or WSL2.

Next steps: [ROADMAP.md](ROADMAP.md).

## Documentation

Searchable docs portal: **<https://giabuh.github.io/PlacetFlow/>**, built from `docs/` with VitePress (Vietnamese first). Full index by reader: [docs/README.md](docs/README.md).

| Start from | Contents |
|---|---|
| [Judging Guide](docs/guides/JUDGING_GUIDE.md) | Mapping to the official rubric, quick start, test commands |
| [Quick Walkthrough](docs/DEMO_SCRIPT.md) | One procurement flow from submission to QR verification |
| [Architecture](docs/ARCHITECTURE.md) | Token flows, decision log, EKG graph, out-of-process plugins, the brief's four principles |
| [Architecture decisions (ADR)](docs/adr/) | Why Keycloak, APISIX, Flowable, Ollama, JSON-LD and the other choices |
| [User Guide](docs/USER_GUIDE.md) | Per role: employee, department head, director, administrator |
| [Plugin Guide](docs/guides/VIET_PLUGIN.md) | Out-of-process plugin contract, Ed25519 signing |
| [API Reference](docs/API_REFERENCE.md) | BFF routes |
| [Deploy for an organization](docs/guides/DEPLOY_FOR_ORGANIZATION.md) | Clean `--sach` install, domain and HTTPS |
| [AI models and measurements](docs/AI_EVALUATION.md) | Model choice, what leaves the server, evaluation runs |
| [ROADMAP.md](ROADMAP.md) · [CHANGELOG.md](CHANGELOG.md) | Next steps and change history |

## Contributing

- Report bugs and request features in [Issues](https://github.com/giabuh/PlacetFlow/issues/new/choose), with templates.
- Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request, and follow the [Code of Conduct](CODE_OF_CONDUCT.md).
- Report security issues as described in [SECURITY.md](SECURITY.md), not in public Issues.

## License

<details>
<summary><b>Source code under the Apache License 2.0. Click for the licenses of components, AI models, fonts and icons.</b></summary>

- **The team's code:** [Apache License 2.0](LICENSE), compliant with [REUSE 3.3](REUSE.toml); each license text is in [LICENSES/](LICENSES/).
- **Tier 1 components** (official Docker images, upstream code unmodified): Keycloak, Apache APISIX, Flowable, SeaweedFS (Apache-2.0); PostgREST (MIT); PostgreSQL (PostgreSQL License).
- **Optional Tier 2 add-ons** (one profile each, official images, unmodified): Node-RED (Apache-2.0), Mattermost Team Edition (MIT build), ClamAV (GPL-2.0, run as a separate service), DuckDB (MIT).
- **AI models:** Ollama (MIT) runs `qwen3:4b-instruct` (Apache-2.0). The optional embedding model is `bge-m3` (MIT).
- **Third-party content:** `CC-BY-4.0` ([CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)), `OFL-1.1` (Inter, Be Vietnam Pro fonts), `ISC` (Lucide icons).
- **npm packages and Docker images**, with versions and licenses: [NOTICE](NOTICE) · [docs/THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md) (generated, checked in CI).

</details>

<div align="center">
  <br/>
  <img src="docs/brand/logo.svg" alt="" width="32"/>
  <p><b>Open-source core platform for digital transformation.</b></p>
  <p><a href="https://github.com/giabuh/PlacetFlow/issues/new/choose">Report a bug</a> · <a href="CONTRIBUTING.md">Contribute</a> · <a href="https://github.com/giabuh/PlacetFlow#readme">Back to top</a></p>
</div>
