FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/worker/package.json ./apps/worker/
COPY apps/web/package.json ./apps/web/
RUN npm install --workspace=apps/worker --include-workspace-root=false
COPY apps/worker ./apps/worker
RUN npm --workspace=apps/worker run build

FROM node:22-alpine AS runner
WORKDIR /app
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/worker/package.json ./apps/worker/package.json
COPY --from=builder /app/apps/worker/dist ./apps/worker/dist
RUN chown -R appuser:appgroup /app
USER appuser
EXPOSE 4100
CMD ["node", "apps/worker/dist/index.js"]
