# الـ API (NestJS) + أوامر Prisma للـ migrations
FROM node:22-bookworm-slim AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm turbo run build --filter=@alraei/api
# نسخة مستقلة من الـ API بالـ dependencies بتاعتها بس
RUN pnpm --filter @alraei/api deploy --legacy /out

FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out .
COPY --from=build /repo/apps/api/dist ./dist
USER node
EXPOSE 4000
CMD ["node", "dist/main.js"]
