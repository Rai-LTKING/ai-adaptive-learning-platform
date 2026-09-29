# syntax=docker/dockerfile:1.7
FROM node:22.16.0-bookworm-slim@sha256:1471ea646673136b8308550ac14b36d847ffb21c24bc31828279e443c924e488 AS builder
WORKDIR /build
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:22.16.0-bookworm-slim@sha256:1471ea646673136b8308550ac14b36d847ffb21c24bc31828279e443c924e488 AS runtime
COPY --from=builder /build/node_modules /opt/code-tools/node_modules
ENV PATH="/opt/code-tools/node_modules/.bin:${PATH}"
WORKDIR /workspace
USER 10001:10001
LABEL org.opencontainers.image.description="Offline TypeScript compiler for LMS Code grading" \
      org.opencontainers.image.licenses="MIT"
CMD ["node", "--version"]
