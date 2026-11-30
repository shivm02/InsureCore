FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/worker/package.json ./apps/worker/
COPY apps/web/package.json ./apps/web/
RUN npm install --workspace=apps/api --include-workspace-root=false
COPY apps/api ./apps/api
COPY db ./db
COPY docs/openapi.yaml ./docs/openapi.yaml
RUN npm --workspace=apps/api run build

FROM node:22-alpine AS runner
WORKDIR /app
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/db ./db
COPY --from=builder /app/docs/openapi.yaml ./docs/openapi.yaml
RUN chown -R appuser:appgroup /app
USER appuser
EXPOSE 4000
CMD ["sh", "-c", "node apps/api/dist/db/migrate.js && node apps/api/dist/db/seed.js && node apps/api/dist/index.js"]
