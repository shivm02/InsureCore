FROM node:22-alpine AS builder
WORKDIR /app
ARG NEXT_PUBLIC_API_URL=http://localhost:4012/api/v1
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/worker/package.json ./apps/worker/
COPY apps/web/package.json ./apps/web/
RUN npm install --workspace=apps/web --include-workspace-root=false
COPY apps/web ./apps/web
RUN npm --workspace=apps/web run build && rm -rf apps/web/.next/cache

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
COPY --from=builder /app/apps/web/.next/standalone ./
COPY --from=builder /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder /app/apps/web/public ./apps/web/public
RUN if [ -f /app/server.js ] && [ ! -f /app/apps/web/server.js ]; then \
      mkdir -p /app/.next && ln -s /app/apps/web/.next/static /app/.next/static && ln -s /app/apps/web/public /app/public; \
    fi && chown -R appuser:appgroup /app
USER appuser
EXPOSE 3000
CMD ["sh", "-c", "if [ -f apps/web/server.js ]; then node apps/web/server.js; else node server.js; fi"]
