# Orbyn Notes web app: static SPA served by unprivileged nginx.
# Build from the repository root:
#   docker build -f web/Dockerfile --build-arg VITE_ENGINE_URL=https://api-staging.orbyn.dev -t orbyn-notes-web .
# VITE_ENGINE_URL is fixed at build time: the app talks to that engine and the
# Content-Security-Policy allows that one origin. Empty means offline-only.
FROM node:24-alpine AS build
ARG VITE_ENGINE_URL=
ARG GIT_SHA=dev
ENV VITE_ENGINE_URL=$VITE_ENGINE_URL
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --ignore-scripts
COPY web/ ./
RUN npm run verify:engine \
 && npm run build \
 && node scripts/headers.mjs dist/index.html /headers.conf \
 && printf '%s\n' "$GIT_SHA" > dist/version.txt

FROM nginxinc/nginx-unprivileged:1.28-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /src/web/dist /usr/share/nginx/html
EXPOSE 8080
