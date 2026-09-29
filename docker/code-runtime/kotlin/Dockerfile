# syntax=docker/dockerfile:1.7
FROM alpine:3.20.7@sha256:f25ebd2af60b9de8e26e5100fe6f493beb81bff010f27e84f223ad19886a78f0 AS builder
WORKDIR /download
RUN wget -q -O kotlin.zip https://github.com/JetBrains/kotlin/releases/download/v2.4.20/kotlin-compiler-2.4.20.zip \
    && echo "59e9ca74c7904ef2c122b12114937673ccce68de820a663f0ed66ccf8799e0b7  kotlin.zip" | sha256sum -c - \
    && mkdir /opt/kotlin \
    && unzip -q kotlin.zip -d /opt/kotlin

FROM eclipse-temurin:21.0.8_9-jdk-jammy@sha256:7db733aadd907ea0a5168163d1f0df57e2f611cfa879836878e0872d4e6476dc AS runtime
COPY --from=builder /opt/kotlin/kotlinc /opt/kotlin
ENV PATH="/opt/kotlin/bin:${PATH}"
WORKDIR /workspace
USER 10001:10001
LABEL org.opencontainers.image.description="Offline Kotlin compiler for LMS Code grading" \
      org.opencontainers.image.licenses="Apache-2.0"
CMD ["kotlinc", "-version"]
