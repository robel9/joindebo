# The API on Render (render.yaml). Same build as deploy/api.Dockerfile, plus the migration runner
# bundled to one file so Render's pre-deploy step can apply new migrations before each release.
# No BuildKit cache mounts: Render builds without them.

FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/codes/package.json packages/codes/
COPY packages/ethiopian-calendar/package.json packages/ethiopian-calendar/
COPY packages/i18n/package.json packages/i18n/
COPY packages/ui/package.json packages/ui/
COPY packages/db/package.json packages/db/
COPY apps/api/package.json apps/api/
COPY apps/customer/package.json apps/customer/
COPY apps/staff/package.json apps/staff/
COPY apps/owner/package.json apps/owner/
COPY apps/admin/package.json apps/admin/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages/db packages/db
COPY packages/i18n packages/i18n
COPY packages/codes packages/codes
COPY packages/ethiopian-calendar packages/ethiopian-calendar
COPY apps/api apps/api
RUN npm run build -w @temelash/codes -w @temelash/db -w @temelash/i18n -w @temelash/ethiopian-calendar && npm run build -w @temelash/api
# migrate.ts finds the .sql files at ../migrations, so it lives in packages/db/dist like the rest.
RUN npx esbuild packages/db/src/migrate.ts --bundle --platform=node --target=node22 \
      --external:postgres --external:@node-rs/argon2 --outfile=packages/db/dist/migrate.js
RUN npm ci --no-audit --no-fund --omit=dev -w @temelash/api -w @temelash/db -w @temelash/i18n -w @temelash/codes -w @temelash/ethiopian-calendar --include-workspace-root=false

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /repo/package.json ./
COPY --from=build --chown=node:node /repo/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/packages/db/package.json ./packages/db/package.json
COPY --from=build --chown=node:node /repo/packages/db/dist ./packages/db/dist
COPY --from=build --chown=node:node /repo/packages/db/migrations ./packages/db/migrations
COPY --from=build --chown=node:node /repo/packages/i18n/package.json ./packages/i18n/package.json
COPY --from=build --chown=node:node /repo/packages/i18n/dist ./packages/i18n/dist
COPY --from=build --chown=node:node /repo/packages/codes/package.json ./packages/codes/package.json
COPY --from=build --chown=node:node /repo/packages/codes/dist ./packages/codes/dist
COPY --from=build --chown=node:node /repo/packages/ethiopian-calendar/package.json ./packages/ethiopian-calendar/package.json
COPY --from=build --chown=node:node /repo/packages/ethiopian-calendar/dist ./packages/ethiopian-calendar/dist
COPY --from=build --chown=node:node /repo/apps/api/package.json ./apps/api/package.json
COPY --from=build --chown=node:node /repo/apps/api/dist ./apps/api/dist
COPY --chown=node:node deploy/render-start.sh ./render-start.sh
RUN chmod +x ./render-start.sh
USER node
CMD ["./render-start.sh"]
