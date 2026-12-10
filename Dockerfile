FROM node:22-bookworm-slim@sha256:4b150b48b4116e2a22f2c39cc27025fbf4f153e2078fd3b14d159fdb5c7279da

LABEL org.opencontainers.image.title="OWASP PTK Playground" \
      org.opencontainers.image.description="Deliberately vulnerable browser-security playground for authorised local testing" \
      org.opencontainers.image.source="https://github.com/ptklabs/ptk-playground" \
      org.opencontainers.image.licenses="MIT"

RUN apt-get -o Acquire::Retries=0 update \
    && DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=0 install --yes --no-install-recommends openssl apt=2.6.2 libapt-pkg6.0=2.6.2 tzdata=2026f-0+deb12u1 \
    && rm -rf /var/lib/apt/lists/* \
    && chmod a-s /usr/bin/mount /usr/bin/umount

WORKDIR /opt/ptk-playground

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
    && npm cache clean --force \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /opt/yarn-v1.22.22 /usr/local/bin/yarn /usr/local/bin/yarnpkg /usr/local/lib/node_modules/corepack /usr/local/bin/corepack

COPY --chown=node:node . .

ENV LANG=C \
    LC_ALL=C \
    NODE_ENV=production \
    PTK_PLAYGROUND_HOST=0.0.0.0 \
    PTK_PASSIVE_HTTP_PORT=3080 \
    PTK_PASSIVE_HTTPS_PORT=3443

USER node

EXPOSE 3080 3443

HEALTHCHECK --interval=10s --timeout=10s --start-period=5s --retries=5 \
  CMD ["node", "passive/healthcheck.mjs"]

CMD ["node", "passive/server.mjs"]
