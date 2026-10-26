<!-- SPDX-License-Identifier: Apache-2.0 -->
# Changelog

Định dạng theo [Keep a Changelog](https://keepachangelog.com/vi/1.1.0/), đánh số theo [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Tầng 1 chạy bằng một lệnh `docker compose up -d`: Keycloak, APISIX, PostgreSQL + PostgREST, SeaweedFS, Flowable.
- Cổng APISIX bắt buộc access token Keycloak cho `/data` và `/workflow`.
- `scripts/init-env.sh` sinh bí mật ngẫu nhiên; `scripts/smoke.sh` kiểm tra Tầng 1.
