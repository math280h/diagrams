FROM --platform=$BUILDPLATFORM ghcr.io/pnpm/pnpm:12.30.1@sha256:3124aecab7198bf53e203bad0cb9bb21e07840bffaad6482737bc7ec28c4a448 AS pnpm

FROM --platform=$BUILDPLATFORM node:26-trixie-slim@sha256:e6bedef217677b276c591795e169840edd9096dbf13f29df8ef8d1856b8820bc AS build
COPY --from=pnpm /opt/pnpm /opt/pnpm
ENV PATH=/opt/pnpm:$PATH \
    ELECTRON_SKIP_BINARY_DOWNLOAD=1
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY report-server/package.json report-server/
COPY patches patches
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm report-server:build && mkdir -p /data/reports

FROM build AS sbom-build
ARG VERSION=dev
RUN pnpm sbom --filter report-server --sbom-format cyclonedx --sbom-type application --sbom-spec-version 1.6 --prod \
        --out /tmp/pnpm.cdx.json \
    && node scripts/report-server-sbom.ts /tmp/pnpm.cdx.json "$VERSION" /diagrams-report-server.cdx.json

FROM scratch AS sbom
COPY --from=sbom-build /diagrams-report-server.cdx.json /

FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:98f3e55809fbef854a14bbcfc7a83e70906ff818643b60ff1c997a1c9ff49ac9
COPY --from=build /app/report-server/dist /app
COPY --from=build --chown=65532:65532 /data /data
USER nonroot
EXPOSE 8080
CMD ["/app/server.js"]
