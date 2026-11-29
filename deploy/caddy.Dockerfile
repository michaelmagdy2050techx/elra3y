# Caddy: HTTPS أوتوماتيك + لوحة الإدارة (ملفات ثابتة)
FROM node:22-bookworm-slim AS admin
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm turbo run build --filter=@alraei/admin

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=admin /repo/apps/admin/dist /srv/admin
