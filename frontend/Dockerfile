# ── Stage 1: install npm dependencies (heavy, cached layer) ───────────────────
FROM node:20-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --prefer-offline

# ── Stage 2: build at container start + serve with nginx ──────────────────────
# WHY runtime build: npm build runs inside Docker image build, BEFORE volume
# mounts are active. So routes.jsx (written by the backend via bind mount) is
# never seen — the bundle gets an empty GENERATED_ROUTES and the sidebar shows
# nothing. Moving the build to CMD means it runs after mounts are live, so it
# always picks up the current generated files.
FROM node:20-alpine

# nginx for serving the built SPA
RUN apk add --no-cache nginx && mkdir -p /run/nginx /usr/share/nginx/html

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

# Build runs every time the container starts.
# routes.jsx fallback ensures a clean empty build if no forms have been generated yet.
CMD ["sh", "-c", \
  "[ -f src/generated/routes.jsx ] || printf 'export const GENERATED_ROUTES = []\\n' > src/generated/routes.jsx && \
   echo '>>> Building frontend...' && \
   npm run build && \
   cp -r dist/. /usr/share/nginx/html/ && \
   echo '>>> Build complete, starting nginx...' && \
   exec nginx -g 'daemon off;'"]
