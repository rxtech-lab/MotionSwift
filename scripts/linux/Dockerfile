FROM node:22-bookworm-slim AS node
FROM rust:1.93-slim-bookworm AS rust
FROM swift:6.2-noble AS build
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
COPY --from=rust /usr/local/cargo /usr/local/cargo
COPY --from=rust /usr/local/rustup /usr/local/rustup
ENV CARGO_HOME=/usr/local/cargo RUSTUP_HOME=/usr/local/rustup PATH=/usr/local/cargo/bin:$PATH
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm && \
    sed -i 's/^Types: deb$/Types: deb deb-src/' /etc/apt/sources.list.d/ubuntu.sources && \
    apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    binutils ca-certificates clang cmake curl dpkg-dev ffmpeg fontconfig fonts-dejavu-core git \
    libclang-dev libfontconfig1-dev libfreetype-dev libjavascriptcoregtk-4.1-dev libssl-dev \
    ninja-build patchelf perl pkg-config python3 && rm -rf /var/lib/apt/lists/*
WORKDIR /work

FROM ubuntu:24.04 AS consumer
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm && \
    ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx && \
    apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    ca-certificates libjavascriptcoregtk-4.1-0 libfontconfig1 libavdevice60 libcurl4t64 libxml2 \
    && rm -rf /var/lib/apt/lists/*
