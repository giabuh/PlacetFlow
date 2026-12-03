#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Demo of the warm/cold split: approved spending by department per month, computed by DuckDB over the Parquet files in the
# lake bucket. Runs inside the lake container (needs the lake profile and its first export), not on the host.
set -euo pipefail
cd "$(dirname "$0")/.."
exec docker compose --profile lake run --rm --no-deps -T --entrypoint /lake/query.sh lake
