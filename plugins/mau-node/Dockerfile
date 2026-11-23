# SPDX-License-Identifier: Apache-2.0
FROM node:20-alpine
WORKDIR /app
COPY main.mjs logic.mjs plugin.json ./
USER node
CMD ["node", "main.mjs"]
