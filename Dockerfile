# One image. The application, its interface and its analytical store run inside
# it; the ledger is a connection string, so the same artefact serves a single
# tenant install and the shared group one. R32, R47, R53.3.
#
# Two stages. The build needs the toolchain, the runtime must not carry it: a
# single stage with NODE_ENV=production set at the top silently skipped the dev
# dependencies and then failed looking for the bundler it had just declined to
# install.

FROM node:22-slim AS build
WORKDIR /srv

# Dependencies first, so a source change does not reinstall the world. The
# workspace manifests come with them, because npm resolves the tree from all of
# them and not from the root alone.
COPY package.json package-lock.json* tsconfig.base.json tsconfig.build.json ./
COPY packages ./packages
COPY services ./services
COPY apps ./apps
COPY ops ./ops
COPY validation ./validation
COPY data ./data
COPY requirements-graph ./requirements-graph

RUN npm install --workspaces --include-workspace-root

# The interface is built into the same image and served from the same origin,
# so there is one artefact to deploy and no version skew between the halves.
RUN npm --workspace apps/mobile run build

# The requirement gate runs here. An image that fails its own assertions should
# not exist, which is cheaper than an image that fails them in front of a rep.
RUN npx tsx requirements-graph/src/index.ts > /srv/gate.txt \
    && tail -1 /srv/gate.txt

# Compile. The runtime gets JavaScript, not the sources and not a dev runner.
RUN npx tsc -p tsconfig.build.json \
    && cp services/bff/src/ledger/schema.sql dist/services/bff/src/ledger/schema.sql

# ---------------------------------------------------------------- runtime
FROM node:22-slim AS runtime
ENV NODE_ENV=production
WORKDIR /srv

COPY package.json package-lock.json* ./
# Only what compiled, not the sources that produced it.
COPY --from=build /srv/dist ./dist
COPY --from=build /srv/apps/mobile/dist ./apps/mobile/dist
COPY --from=build /srv/gate.txt ./gate.txt
# Extracts, for the import job. Not read by the serving process.
COPY --from=build /srv/data ./data

# Runtime dependencies only. The bundler and the type checker stay behind.
RUN npm install --omit=dev --no-workspaces \
    && npm cache clean --force

# /data carries the analytical store. One volume, R32.1.
#
# Created here and owned by the runtime user before it is declared a volume: a
# fresh named volume inherits the image directory's ownership, so without this
# the container runs as node against a root owned mount and refuses to start.
# It refuses correctly, which is how this was found.
RUN mkdir -p /data && chown node:node /data
VOLUME ["/data"]

# No hostname, region or tenant is baked in, R32.2. Everything below is
# supplied at start up, and the secrets among them arrive from the platform
# secret store rather than from this file, R52.
ENV DATA_DIR=/data \
    PORT=8080 \
    WEB_ROOT=/srv/apps/mobile/dist \
    LEDGER_URL="" \
    REGION="" \
    TENANT_ID="" \
    ASR_URL=""

# Not root. The process reads its configuration and writes to one volume, and
# needs nothing else the account of last resort would grant it.
RUN chown -R node:node /srv
USER node

# The real health check: it asks the ledger rather than reading an environment
# variable, so an unhealthy container is actually unhealthy.
HEALTHCHECK --interval=15s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

EXPOSE 8080
CMD ["node", "dist/services/bff/src/main.js"]
