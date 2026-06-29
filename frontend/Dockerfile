# ── Stage 1: install npm dependencies (heavy, cached layer) ───────────────────
FROM node:20-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --prefer-offline

# ── Stage 2: runtime build + nginx serving ────────────────────────────────────
# Use nginx:alpine (official image) — its nginx.conf already includes
# conf.d/*.conf inside http{}, so a server{} block in conf.d works correctly.
# Install nodejs so we can run vite build at container start (after volume mounts
# are active and routes.jsx is present).
FROM nginx:alpine
RUN apk add --no-cache nodejs

ARG VITE_BASE_PATH=/tool/
ARG VITE_API_BASE=/tool/api
ARG VITE_AI_TIMEOUT=300000
ENV VITE_BASE_PATH=$VITE_BASE_PATH \
    VITE_API_BASE=$VITE_API_BASE \
    VITE_AI_TIMEOUT=$VITE_AI_TIMEOUT

WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["sh", "-c", \
  "[ -f src/generated/routes.jsx ] || printf 'export const GENERATED_ROUTES = []\\n' > src/generated/routes.jsx && \
   echo '>>> Building frontend...' && \
   node node_modules/.bin/vite build && \
   cp -r dist/. /usr/share/nginx/html/ && \
   echo '>>> Build complete, starting nginx...' && \
   exec nginx -g 'daemon off;'"]
