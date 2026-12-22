# syntax=docker/dockerfile:1

FROM node:20-alpine AS build
WORKDIR /app

COPY package.json package-lock.json* ./
COPY apps/registry/package.json apps/registry/
COPY apps/host/package.json apps/host/
COPY services/coins-widget/package.json services/coins-widget/
COPY services/cart-summary/package.json services/cart-summary/
COPY services/promo-banner/package.json services/promo-banner/

RUN npm install

COPY tsconfig.base.json ./
COPY scripts ./scripts
COPY apps ./apps
COPY services ./services

RUN npm run build:services \
 && npm run build:host \
 && npm run build:registry

# Stage seed bundles into image (copied into /data on first boot if empty)
RUN mkdir -p /opt/seed-bundles/coins-widget/1.0.0 \
             /opt/seed-bundles/cart-summary/1.0.0 \
             /opt/seed-bundles/promo-banner/1.0.0 \
 && cp -R services/coins-widget/dist/. /opt/seed-bundles/coins-widget/1.0.0/ \
 && cp -R services/cart-summary/dist/. /opt/seed-bundles/cart-summary/1.0.0/ \
 && cp -R services/promo-banner/dist/. /opt/seed-bundles/promo-banner/1.0.0/

FROM node:20-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data \
    HOST_DIR=/app/host-dist \
    SEED_BUNDLES_DIR=/opt/seed-bundles \
    PUBLIC_BASE_URL=

RUN addgroup -S mfe && adduser -S mfe -G mfe \
 && mkdir -p /data \
 && chown -R mfe:mfe /data

COPY --from=build /app/package.json /app/package-lock.json* ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/registry/package.json ./apps/registry/
COPY --from=build /app/apps/registry/dist ./apps/registry/dist
COPY --from=build /app/apps/registry/node_modules ./apps/registry/node_modules
COPY --from=build /app/apps/host/dist ./host-dist
COPY --from=build /opt/seed-bundles /opt/seed-bundles

USER mfe
EXPOSE 3000
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/registry/dist/index.js"]
