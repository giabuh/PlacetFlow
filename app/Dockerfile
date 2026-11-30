# SPDX-License-Identifier: Apache-2.0
# Noto Serif (OFL-1.1) from the official notofonts repo, pinned to a commit and checked by sha256.
FROM alpine:3.22 AS fonts
ARG NOTO_COMMIT=31c61988e76a48706c4a96a872fc3178dbd82121
WORKDIR /fonts
RUN for w in Regular Bold; do wget -q "https://raw.githubusercontent.com/notofonts/notofonts.github.io/${NOTO_COMMIT}/fonts/NotoSerif/unhinted/ttf/NotoSerif-$w.ttf"; done \
 && printf '%s  %s\n' \
  a15cfbbc1539d707115111d672d590a3d70d4f74b4c0a315956da20ae19a14e1 NotoSerif-Regular.ttf \
  24ad531e6b05ddad8c3d89572d2c93eb86a6b74e652ce7ee3c3e171de68e84c3 NotoSerif-Bold.ttf \
  | sha256sum -c -

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=fonts /fonts /fonts
ENV FONT_PATH=/fonts/NotoSerif-Regular.ttf FONT_BOLD_PATH=/fonts/NotoSerif-Bold.ttf
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm test && npm run build && npm prune --omit=dev --omit=optional

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production FONT_PATH=/fonts/NotoSerif-Regular.ttf FONT_BOLD_PATH=/fonts/NotoSerif-Bold.ttf
COPY --from=fonts /fonts /fonts
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json package-lock.json ./
COPY server ./server
COPY processes ./processes
COPY eval ./eval
RUN mkdir -p /var/lib/placetflow/hop-den && chown -R node:node /var/lib/placetflow
USER node
EXPOSE 8000
CMD ["node", "server/index.ts"]
