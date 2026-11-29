FROM --platform=$BUILDPLATFORM ghcr.io/pnpm/pnpm:12.25.1@sha256:8a5af8c53326884c96ba3a339db7df8e8f80da63e2fb5518100924b73129a9ff AS pnpm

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

FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:a84242e747fbb5aaaa0180c273b6f7130ca34b3300082192ef58eea96089eb3c
COPY --from=build /app/report-server/dist /app
COPY --from=build --chown=65532:65532 /data /data
USER nonroot
EXPOSE 8080
CMD ["/app/server.js"]
