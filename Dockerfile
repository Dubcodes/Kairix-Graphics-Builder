FROM node:22-bookworm-slim

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends chromium fonts-liberation ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV PORT=3010
ENV DATA_DIR=/app/data
ENV EXPORT_DIR=/app/exports
ENV CHROMIUM_PATH=/usr/bin/chromium

COPY package.json package-lock.json* ./
RUN npm install --omit=dev

COPY . .

RUN mkdir -p /app/data /app/exports

EXPOSE 3010

CMD ["npm", "start"]

