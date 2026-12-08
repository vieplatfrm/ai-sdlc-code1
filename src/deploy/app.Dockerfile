# The ShopLite app image. The services app and backup use it (ADR-04).
# Build from the repo root: docker build -f src/deploy/app.Dockerfile .
# Docker reads src/deploy/app.Dockerfile.dockerignore (plan Q1).
# Both stages use the same pinned version. Change the two versions together.

# Build stage: the tools for a native module with no prebuilt binary.
FROM node:22.23.5-bookworm-slim AS build
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Run stage: no build tools, no dev packages, no root user (TH-22).
FROM node:22.23.5-bookworm-slim
ARG SHOPLITE_COMMIT=unknown
LABEL org.opencontainers.image.revision="${SHOPLITE_COMMIT}"
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY src ./src
# A new named volume takes the owner of its mount folder from the image.
RUN mkdir -p /data /backups && chown node:node /data /backups
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
