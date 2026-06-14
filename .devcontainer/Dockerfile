FROM mcr.microsoft.com/devcontainers/javascript-node:22

RUN apt-get update && apt-get install -y sudo && rm -rf /var/lib/apt/lists/*

RUN echo "node ALL=(root) NOPASSWD:ALL" > /etc/sudoers.d/node && chmod 0440 /etc/sudoers.d/node

RUN corepack enable && corepack prepare yarn@4.16.0 --activate

RUN npx playwright install-deps chromium

USER node

WORKDIR /workspace