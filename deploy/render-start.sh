#!/bin/sh
# Start of the API on Render (deploy/render.Dockerfile). Free instances have no pre-deploy step,
# so new migrations are applied here first; the API only starts if they succeed.
set -e
node packages/db/dist/migrate.js
exec node apps/api/dist/main.js
