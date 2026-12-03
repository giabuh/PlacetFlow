# SPDX-License-Identifier: Apache-2.0
# The lakehouse job: the official DuckDB release (MIT), pinned by version and checked by sha256, and its postgres and
# httpfs extensions (DuckDB fetches the build that matches the binary's version), installed now so a run needs no download.
FROM debian:12-slim
ARG DUCKDB_VERSION=2.0.1
ARG DUCKDB_SHA256_AMD64=b676268be4d39e4e41a904442c9796c9914e645cc085c7505f048f2c992b5eca
ARG DUCKDB_SHA256_ARM64=84e37891fcc45c887e30220f51a4914995cd8174139e87f8efd311ac83c956a7
ARG TARGETARCH
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --create-home --uid 10001 lake
RUN case "$TARGETARCH" in arm64) a=arm64; sum=$DUCKDB_SHA256_ARM64;; *) a=amd64; sum=$DUCKDB_SHA256_AMD64;; esac \
 && curl -fsSL -o /tmp/duckdb.tar.gz "https://github.com/duckdb/duckdb/releases/download/v${DUCKDB_VERSION}/duckdb-cli-linux-$a.tar.gz" \
 && echo "$sum  /tmp/duckdb.tar.gz" | sha256sum -c - \
 && tar -xzf /tmp/duckdb.tar.gz -C /usr/local/bin duckdb && rm /tmp/duckdb.tar.gz
USER lake
RUN duckdb -c "INSTALL postgres; INSTALL httpfs" && duckdb -c "LOAD postgres; LOAD httpfs"
COPY --chmod=755 common.sh export.sh query.sh /lake/
ENTRYPOINT ["/lake/export.sh"]
