# SPDX-License-Identifier: Apache-2.0
FROM python:3.12-slim
WORKDIR /app
COPY main.py mst.py plugin.json ./
RUN useradd --system --no-create-home plugin
USER plugin
CMD ["python", "-u", "main.py"]
