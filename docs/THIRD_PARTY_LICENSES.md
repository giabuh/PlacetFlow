<!-- SPDX-License-Identifier: Apache-2.0 -->
# Giấy phép của thành phần bên thứ ba

Tệp do `node scripts/third-party.mjs` sinh từ `app/package-lock.json`, các tệp compose và `app/Dockerfile`; đừng sửa tay. CI chạy `node scripts/third-party.mjs --check` để tệp luôn khớp với các gói đang dùng.

Kho mã không chứa mã nguồn của các thành phần này: thư viện cài qua npm khi build, dịch vụ chạy từ image Docker chính thức. Font và icon: [NOTICE](../NOTICE).

## Dịch vụ chạy từ image Docker

| Image | Khai báo ở | Giấy phép |
|---|---|---|
| `alpine:3.22` | `app/Dockerfile` | MIT |
| `apache/apisix:3.11.0-debian` | `docker-compose.yml` | Apache-2.0 |
| `chrislusf/seaweedfs:3.80` | `docker-compose.yml` | Apache-2.0 |
| `curlimages/curl:8.11.1` | `docker-compose.yml` | curl |
| `flowable/flowable-rest:7.1.0` | `docker-compose.yml` | Apache-2.0 |
| `mattermost/mattermost-team-edition:12.0.2` | `docker-compose.yml` | MIT (bản Team Edition biên dịch sẵn, dùng nguyên bản; mã nguồn Mattermost theo AGPL-3.0) |
| `node:22-alpine` | `app/Dockerfile` | MIT |
| `nodered/node-red:4.1` | `docker-compose.yml` | Apache-2.0 |
| `ollama/ollama:0.12.6` | `app/compose.yml` | MIT |
| `pgvector/pgvector:pg17` | `docker-compose.yml` | PostgreSQL |
| `postgrest/postgrest:v12.2.3` | `docker-compose.yml` | MIT |
| `quay.io/keycloak/keycloak:26.0` | `docker-compose.yml` | Apache-2.0 |

## Thư viện npm theo giấy phép (281 gói)

| Giấy phép | Số gói |
|---|---|
| MIT | 221 |
| ISC | 22 |
| MPL-2.0 | 12 |
| Apache-2.0 | 8 |
| BSD-3-Clause | 6 |
| BlueOak-1.0.0 | 5 |
| OFL-1.1 | 3 |
| (MIT AND Zlib) | 1 |
| 0BSD | 1 |
| BSD-2-Clause | 1 |
| Unlicense | 1 |

## Thư viện dùng khi chạy máy chủ

`dependencies` trong `app/package.json` và các gói chúng cần.

| Gói | Phiên bản | Giấy phép |
|---|---|---|
| @anthropic-ai/sdk | 1.3.0 | Apache-2.0 |
| @babel/runtime | 7.29.10 | MIT |
| @fastify/accept-negotiator | 2.1.2 | MIT |
| @fastify/ajv-compiler | 4.0.7 | MIT |
| @fastify/deepmerge | 3.2.4 | MIT |
| @fastify/error | 4.2.1 | MIT |
| @fastify/fast-json-stringify-compiler | 5.1.1 | MIT |
| @fastify/forwarded | 3.1.2 | MIT |
| @fastify/merge-json-schemas | 0.2.2 | MIT |
| @fastify/proxy-addr | 5.1.2 | MIT |
| @fastify/rate-limit | 10.3.0 | MIT |
| @fastify/send | 4.2.0 | MIT |
| @fastify/static | 10.1.7 | MIT |
| @hono/node-server | 2.1.8 | MIT |
| @lukeed/ms | 2.0.2 | MIT |
| @modelcontextprotocol/core | 2.4.0 | Apache-2.0 |
| @modelcontextprotocol/node | 2.1.2 | Apache-2.0 |
| @modelcontextprotocol/server | 2.4.0 | Apache-2.0 |
| @napi-rs/canvas-android-arm64 | 1.1.0 | MIT |
| @napi-rs/canvas-darwin-arm64 | 1.1.0 | MIT |
| @napi-rs/canvas-darwin-x64 | 1.1.0 | MIT |
| @napi-rs/canvas-linux-arm-gnueabihf | 1.1.0 | MIT |
| @napi-rs/canvas-linux-arm64-gnu | 1.1.0 | MIT |
| @napi-rs/canvas-linux-arm64-musl | 1.1.0 | MIT |
| @napi-rs/canvas-linux-riscv64-gnu | 1.1.0 | MIT |
| @napi-rs/canvas-linux-x64-gnu | 1.1.0 | MIT |
| @napi-rs/canvas-linux-x64-musl | 1.1.0 | MIT |
| @napi-rs/canvas-win32-arm64-msvc | 1.1.0 | MIT |
| @napi-rs/canvas-win32-x64-msvc | 1.1.0 | MIT |
| @napi-rs/canvas | 1.1.0 | MIT |
| @opentelemetry/api | 1.10.0 | Apache-2.0 |
| @pdf-lib/fontkit | 1.1.1 | MIT |
| @pdf-lib/standard-fonts | 1.0.0 | MIT |
| @pdf-lib/upng | 1.0.1 | MIT |
| @pinojs/redact | 0.4.0 | MIT |
| @stablelib/base64 | 1.0.1 | MIT |
| @xmldom/xmldom | 0.8.15 | MIT |
| abstract-logging | 2.0.1 | MIT |
| ajv-formats | 3.0.1 | MIT |
| ajv | 8.20.0 | MIT |
| ansi-regex | 5.0.1 | MIT |
| ansi-styles | 4.3.0 | MIT |
| atomic-sleep | 1.0.0 | MIT |
| avvio | 9.3.1 | MIT |
| balanced-match | 4.0.4 | MIT |
| brace-expansion | 5.0.12 | MIT |
| camelcase | 5.3.1 | MIT |
| cliui | 6.0.0 | ISC |
| color-convert | 2.0.1 | MIT |
| color-name | 1.1.4 | MIT |
| content-disposition | 3.0.0 | MIT |
| cookie | 2.0.1 | MIT |
| decamelize | 1.2.0 | MIT |
| depd | 2.0.0 | MIT |
| dequal | 2.0.3 | MIT |
| dijkstrajs | 1.0.3 | MIT |
| emoji-regex | 8.0.0 | MIT |
| escape-html | 1.0.3 | MIT |
| fast-decode-uri-component | 1.0.1 | MIT |
| fast-deep-equal | 3.1.3 | MIT |
| fast-json-stringify | 7.2.0 | MIT |
| fast-querystring | 1.1.2 | MIT |
| fast-sha256 | 1.3.0 | Unlicense |
| fast-uri | 3.1.9 | BSD-3-Clause |
| fast-uri | 4.2.3 | BSD-3-Clause |
| fastify-plugin | 5.1.0 | MIT |
| fastify-plugin | 6.0.1 | MIT |
| fastify | 5.12.7 | MIT |
| fastq | 1.20.3 | ISC |
| find-my-way | 9.10.0 | MIT |
| find-up | 4.1.0 | MIT |
| get-caller-file | 2.0.5 | ISC |
| glob | 13.0.6 | BlueOak-1.0.0 |
| hono | 4.13.18 | MIT |
| http-errors | 2.0.1 | MIT |
| inherits | 2.0.4 | ISC |
| ipaddr.js | 2.5.0 | MIT |
| is-fullwidth-code-point | 3.0.0 | MIT |
| jose | 6.2.13 | MIT |
| json-schema-ref-resolver | 3.0.1 | MIT |
| json-schema-to-ts | 3.1.1 | MIT |
| json-schema-traverse | 1.0.0 | MIT |
| light-my-request | 6.8.0 | BSD-3-Clause |
| locate-path | 5.0.0 | MIT |
| lru-cache | 11.5.3 | BlueOak-1.0.0 |
| mime | 3.0.0 | MIT |
| minimatch | 10.2.6 | BlueOak-1.0.0 |
| minipass | 7.1.3 | BlueOak-1.0.0 |
| on-exit-leak-free | 2.1.2 | MIT |
| p-limit | 2.3.0 | MIT |
| p-locate | 4.1.0 | MIT |
| p-try | 2.2.0 | MIT |
| pako | 1.0.11 | (MIT AND Zlib) |
| path-exists | 4.0.0 | MIT |
| path-scurry | 2.0.2 | BlueOak-1.0.0 |
| pdf-lib | 1.17.1 | MIT |
| pdfjs-dist | 6.4.299 | Apache-2.0 |
| pino-abstract-transport | 3.0.0 | MIT |
| pino-std-serializers | 7.1.0 | MIT |
| pino | 10.4.0 | MIT |
| pngjs | 5.0.0 | MIT |
| process-warning | 5.1.1 | MIT |
| qrcode | 1.5.4 | MIT |
| quick-format-unescaped | 4.0.4 | MIT |
| real-require | 1.0.0 | MIT |
| require-directory | 2.1.1 | MIT |
| require-from-string | 2.0.2 | MIT |
| require-main-filename | 2.0.0 | ISC |
| ret | 0.5.1 | MIT |
| reusify | 1.1.0 | MIT |
| rfdc | 1.4.1 | MIT |
| safe-regex2 | 5.1.2 | MIT |
| safe-stable-stringify | 2.5.0 | MIT |
| secure-json-parse | 4.1.1 | BSD-3-Clause |
| semver | 7.8.5 | ISC |
| set-blocking | 2.0.0 | ISC |
| set-cookie-parser | 3.2.1 | MIT |
| setprototypeof | 1.2.0 | ISC |
| sonic-boom | 4.2.1 | MIT |
| split2 | 4.2.0 | ISC |
| standardwebhooks | 1.1.1 | MIT |
| statuses | 2.0.2 | MIT |
| string-width | 4.2.3 | MIT |
| strip-ansi | 6.0.1 | MIT |
| thread-stream | 4.2.0 | MIT |
| toad-cache | 3.7.4 | MIT |
| toidentifier | 1.0.1 | MIT |
| ts-algebra | 2.0.0 | MIT |
| tslib | 1.14.1 | 0BSD |
| which-module | 2.0.1 | ISC |
| wrap-ansi | 6.2.0 | MIT |
| y18n | 4.0.3 | ISC |
| yargs-parser | 18.1.3 | ISC |
| yargs | 15.4.1 | MIT |
| zod | 4.6.7 | MIT |

## Thư viện chỉ dùng khi build

`devDependencies`: thư viện giao diện được Vite đóng vào bản build (Vue, Vue Flow, keycloak-js, font Inter…) và công cụ build.

| Gói | Phiên bản | Giấy phép |
|---|---|---|
| @babel/helper-string-parser | 7.29.11 | MIT |
| @babel/helper-validator-identifier | 7.29.7 | MIT |
| @babel/parser | 7.29.11 | MIT |
| @babel/types | 7.29.11 | MIT |
| @dagrejs/dagre | 3.1.3 | MIT |
| @dagrejs/graphlib | 4.0.6 | MIT |
| @esbuild/aix-ppc64 | 0.28.2 | MIT |
| @esbuild/android-arm64 | 0.28.2 | MIT |
| @esbuild/android-arm | 0.28.2 | MIT |
| @esbuild/android-x64 | 0.28.2 | MIT |
| @esbuild/darwin-arm64 | 0.28.2 | MIT |
| @esbuild/darwin-x64 | 0.28.2 | MIT |
| @esbuild/freebsd-arm64 | 0.28.2 | MIT |
| @esbuild/freebsd-x64 | 0.28.2 | MIT |
| @esbuild/linux-arm64 | 0.28.2 | MIT |
| @esbuild/linux-arm | 0.28.2 | MIT |
| @esbuild/linux-ia32 | 0.28.2 | MIT |
| @esbuild/linux-loong64 | 0.28.2 | MIT |
| @esbuild/linux-mips64el | 0.28.2 | MIT |
| @esbuild/linux-ppc64 | 0.28.2 | MIT |
| @esbuild/linux-riscv64 | 0.28.2 | MIT |
| @esbuild/linux-s390x | 0.28.2 | MIT |
| @esbuild/linux-x64 | 0.28.2 | MIT |
| @esbuild/netbsd-arm64 | 0.28.2 | MIT |
| @esbuild/netbsd-x64 | 0.28.2 | MIT |
| @esbuild/openbsd-arm64 | 0.28.2 | MIT |
| @esbuild/openbsd-x64 | 0.28.2 | MIT |
| @esbuild/openharmony-arm64 | 0.28.2 | MIT |
| @esbuild/sunos-x64 | 0.28.2 | MIT |
| @esbuild/win32-arm64 | 0.28.2 | MIT |
| @esbuild/win32-ia32 | 0.28.2 | MIT |
| @esbuild/win32-x64 | 0.28.2 | MIT |
| @fontsource-variable/inter | 5.3.0 | OFL-1.1 |
| @fontsource-variable/plus-jakarta-sans | 5.3.0 | OFL-1.1 |
| @fontsource/be-vietnam-pro | 5.3.0 | OFL-1.1 |
| @jridgewell/gen-mapping | 0.3.13 | MIT |
| @jridgewell/remapping | 2.3.5 | MIT |
| @jridgewell/resolve-uri | 3.1.2 | MIT |
| @jridgewell/sourcemap-codec | 1.6.0 | MIT |
| @jridgewell/trace-mapping | 0.3.31 | MIT |
| @napi-rs/lzma-linux-x64-gnu | 1.5.1 | MIT |
| @rolldown/pluginutils | 1.0.1 | MIT |
| @rollup/rollup-android-arm-eabi | 4.65.0 | MIT |
| @rollup/rollup-android-arm64 | 4.65.0 | MIT |
| @rollup/rollup-darwin-arm64 | 4.65.0 | MIT |
| @rollup/rollup-darwin-x64 | 4.65.0 | MIT |
| @rollup/rollup-freebsd-arm64 | 4.65.0 | MIT |
| @rollup/rollup-freebsd-x64 | 4.65.0 | MIT |
| @rollup/rollup-linux-arm-gnueabihf | 4.65.0 | MIT |
| @rollup/rollup-linux-arm-musleabihf | 4.65.0 | MIT |
| @rollup/rollup-linux-arm64-gnu | 4.65.0 | MIT |
| @rollup/rollup-linux-arm64-musl | 4.65.0 | MIT |
| @rollup/rollup-linux-loong64-gnu | 4.65.0 | MIT |
| @rollup/rollup-linux-loong64-musl | 4.65.0 | MIT |
| @rollup/rollup-linux-ppc64-gnu | 4.65.0 | MIT |
| @rollup/rollup-linux-ppc64-musl | 4.65.0 | MIT |
| @rollup/rollup-linux-riscv64-gnu | 4.65.0 | MIT |
| @rollup/rollup-linux-riscv64-musl | 4.65.0 | MIT |
| @rollup/rollup-linux-s390x-gnu | 4.65.0 | MIT |
| @rollup/rollup-linux-x64-gnu | 4.65.0 | MIT |
| @rollup/rollup-linux-x64-musl | 4.65.0 | MIT |
| @rollup/rollup-openbsd-x64 | 4.65.0 | MIT |
| @rollup/rollup-openharmony-arm64 | 4.65.0 | MIT |
| @rollup/rollup-win32-arm64-msvc | 4.65.0 | MIT |
| @rollup/rollup-win32-ia32-msvc | 4.65.0 | MIT |
| @rollup/rollup-win32-x64-gnu | 4.65.0 | MIT |
| @rollup/rollup-win32-x64-msvc | 4.65.0 | MIT |
| @tailwindcss/node | 4.3.3 | MIT |
| @tailwindcss/oxide-android-arm64 | 4.3.3 | MIT |
| @tailwindcss/oxide-darwin-arm64 | 4.3.3 | MIT |
| @tailwindcss/oxide-darwin-x64 | 4.3.3 | MIT |
| @tailwindcss/oxide-freebsd-x64 | 4.3.3 | MIT |
| @tailwindcss/oxide-linux-arm-gnueabihf | 4.3.3 | MIT |
| @tailwindcss/oxide-linux-arm64-gnu | 4.3.3 | MIT |
| @tailwindcss/oxide-linux-arm64-musl | 4.3.3 | MIT |
| @tailwindcss/oxide-linux-x64-gnu | 4.3.3 | MIT |
| @tailwindcss/oxide-linux-x64-musl | 4.3.3 | MIT |
| @tailwindcss/oxide-wasm32-wasi | 4.3.3 | MIT |
| @tailwindcss/oxide-win32-arm64-msvc | 4.3.3 | MIT |
| @tailwindcss/oxide-win32-x64-msvc | 4.3.3 | MIT |
| @tailwindcss/oxide | 4.3.3 | MIT |
| @tailwindcss/vite | 4.3.3 | MIT |
| @types/estree | 1.0.9 | MIT |
| @types/web-bluetooth | 0.0.20 | MIT |
| @vitejs/plugin-vue | 6.0.10 | MIT |
| @vue-flow/background | 1.3.2 | MIT |
| @vue-flow/controls | 1.1.3 | MIT |
| @vue-flow/core | 1.48.2 | MIT |
| @vue-flow/minimap | 1.5.4 | MIT |
| @vue/compiler-core | 3.5.44 | MIT |
| @vue/compiler-dom | 3.5.44 | MIT |
| @vue/compiler-sfc | 3.5.44 | MIT |
| @vue/compiler-ssr | 3.5.44 | MIT |
| @vue/reactivity | 3.5.44 | MIT |
| @vue/runtime-core | 3.5.44 | MIT |
| @vue/runtime-dom | 3.5.44 | MIT |
| @vue/server-renderer | 3.5.44 | MIT |
| @vue/shared | 3.5.44 | MIT |
| @vueuse/core | 10.11.1 | MIT |
| @vueuse/metadata | 10.11.1 | MIT |
| @vueuse/shared | 10.11.1 | MIT |
| csstype | 3.2.3 | MIT |
| d3-color | 3.1.1 | ISC |
| d3-dispatch | 3.0.2 | ISC |
| d3-drag | 3.0.1 | ISC |
| d3-ease | 3.0.2 | BSD-3-Clause |
| d3-interpolate | 3.0.2 | ISC |
| d3-selection | 3.0.1 | ISC |
| d3-timer | 3.0.2 | ISC |
| d3-transition | 3.0.2 | ISC |
| d3-zoom | 3.0.1 | ISC |
| detect-libc | 2.1.2 | Apache-2.0 |
| enhanced-resolve | 5.26.0 | MIT |
| entities | 7.0.1 | BSD-2-Clause |
| esbuild | 0.28.2 | MIT |
| estree-walker | 2.0.2 | MIT |
| fdir | 6.5.0 | MIT |
| fsevents | 2.3.3 | MIT |
| graceful-fs | 4.2.11 | ISC |
| jiti | 2.7.0 | MIT |
| keycloak-js | 26.2.4 | Apache-2.0 |
| lightningcss-android-arm64 | 1.32.0 | MPL-2.0 |
| lightningcss-darwin-arm64 | 1.32.0 | MPL-2.0 |
| lightningcss-darwin-x64 | 1.32.0 | MPL-2.0 |
| lightningcss-freebsd-x64 | 1.32.0 | MPL-2.0 |
| lightningcss-linux-arm-gnueabihf | 1.32.0 | MPL-2.0 |
| lightningcss-linux-arm64-gnu | 1.32.0 | MPL-2.0 |
| lightningcss-linux-arm64-musl | 1.32.0 | MPL-2.0 |
| lightningcss-linux-x64-gnu | 1.32.0 | MPL-2.0 |
| lightningcss-linux-x64-musl | 1.32.0 | MPL-2.0 |
| lightningcss-win32-arm64-msvc | 1.32.0 | MPL-2.0 |
| lightningcss-win32-x64-msvc | 1.32.0 | MPL-2.0 |
| lightningcss | 1.32.0 | MPL-2.0 |
| magic-string | 0.30.21 | MIT |
| nanoid | 3.3.20 | MIT |
| picocolors | 1.1.1 | ISC |
| picomatch | 4.0.7 | MIT |
| postcss | 8.5.31 | MIT |
| rollup | 4.65.0 | MIT |
| source-map-js | 1.2.2 | BSD-3-Clause |
| tailwindcss | 4.3.3 | MIT |
| tapable | 2.3.3 | MIT |
| tinyglobby | 0.2.17 | MIT |
| vite | 7.3.7 | MIT |
| vue-demi | 0.14.10 | MIT |
| vue | 3.5.44 | MIT |
