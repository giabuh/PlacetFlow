<!-- SPDX-License-Identifier: Apache-2.0 -->
<p align="center"><img src="docs/brand/logo.svg" width="96" alt="PlacetFlow Logo"/></p>

<h1 align="center">PlacetFlow</h1>

<p align="center">
  🇻🇳 <a href="./README.md">Tiếng Việt</a> · 🇬🇧 <b>English</b>
</p>

<p align="center">
  PlacetFlow shows approvers the budget impact and precedents of a request before they sign, then seals the exact evidence at the moment they decide.
</p>

<p align="center">
  <a href="https://placetflow.hutech.online:8443">Live Demo</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="https://giabuh.github.io/PlacetFlow/">Docs Portal</a> ·
  <a href="./docs/guides/JUDGING_GUIDE.md">Judging Guide</a> ·
  <a href="https://github.com/giabuh/PlacetFlow/issues/new?template=bug_report.yml">Report Bug</a>
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Apache-2.0"/></a>
  <a href="./REUSE.toml"><img src="https://img.shields.io/badge/REUSE-3.3-green.svg" alt="REUSE 3.3"/></a>
  <img src="https://img.shields.io/badge/Keycloak-26-4d4d4d" alt="Keycloak 26"/>
  <img src="https://img.shields.io/badge/Flowable-7.1-4d4d4d" alt="Flowable 7.1"/>
  <img src="https://img.shields.io/badge/Vue-3-42b883" alt="Vue 3"/>
</p>

Entry for the **Vietnam Open Source Software Olympiad (OLP PMNM) 2026** — *Building a Digital Transformation Operating System with Open-Core Technologies (DX-OS Open-Core)*.

- **Live sandbox:** [https://placetflow.hutech.online:8443](https://placetflow.hutech.online:8443) · **Documentation site:** [https://giabuh.github.io/PlacetFlow/](https://giabuh.github.io/PlacetFlow/) *(Vietnamese primary docs, self-host locally with 1 Docker command below)*.

**Demo accounts on the live sandbox** (only three public accounts, none with admin rights: requester, department-head approver, director; data may be reset at any time):

| Account | Role | Password |
|---|---|---|
| `nv.mkt` | Marketing staff (submits requests) | DEMO_PASSWORD_TBD |
| `tp.mkt` | Marketing department head (approves, sees Approval Impact) | DEMO_PASSWORD_TBD |
| `giamdoc` | Executive Director (opens the Decision Black Box, prints the evidence sheet) | DEMO_PASSWORD_TBD |


<p align="center">
  <img src="docs/design/anh-duyet-ho-so.png" alt="Department manager reviewing a procurement request with budget impact and precedents"/>
  <br/>
  <sub>Procurement flow: preview budget impact, spending precedents, and cross-department vendor records before signing</sub>
</p>

<details>
<summary><b>More screenshots (4 key workspaces)</b></summary>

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

</details>

<details>
<summary><b>Table of Contents</b></summary>

- [DX-OS Map & Plug/Unplug Extension](#dx-os-map--plugunplug-extension)
- [Quick Start](#quick-start)
- [Architecture & Tech Stack](#architecture--tech-stack)
- [Repository Layout & Common Commands](#repository-layout--common-commands)
- [AI Models](#ai-models)
- [Documentation, Roadmap & License](#documentation-roadmap--license)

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

## Documentation, Roadmap & License

Full index: [docs/README.md](docs/README.md) · Web portal: [https://giabuh.github.io/PlacetFlow/](https://giabuh.github.io/PlacetFlow/).

| Document | Contents |
|---|---|
| [Judging Guide](docs/guides/JUDGING_GUIDE.md) | OLP 2026 rubric mapping, quick start, test commands |
| [Quick Walkthrough](docs/DEMO_SCRIPT.md) | End-to-end procurement flow and fallback paths |
| [Architecture](docs/ARCHITECTURE.md) & [ADRs](docs/adr/) | Token flows, Black Box, EKG, out-of-process plugins |
| [User Guide](docs/USER_GUIDE.md) & [Plugin Guide](docs/guides/VIET_PLUGIN.md) | Role guides and plugin development contract |
| [API Reference](docs/API_REFERENCE.md) & [Clean Deploy](docs/guides/DEPLOY_FOR_ORGANIZATION.md) | BFF routes, `--sach` install, and HTTPS |

- **Community, Roadmap & Security:** [Issues](https://github.com/giabuh/PlacetFlow/issues) · [ROADMAP.md](ROADMAP.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md).
- **License:** **[Apache License 2.0](LICENSE)**, compliant with **[REUSE 3.3](REUSE.toml)** ([LICENSES/](LICENSES/)). Third-party notices: `CC-BY-4.0` (`CODE_OF_CONDUCT.md`), `OFL-1.1` (Inter / Be Vietnam Pro fonts), `ISC` (Lucide icons). **License declaration** (libraries, container images, AI models): [NOTICE](NOTICE) · [docs/THIRD_PARTY_LICENSES.md](docs/THIRD_PARTY_LICENSES.md). Known limits: [docs/LIMITATIONS.md](docs/LIMITATIONS.md).
