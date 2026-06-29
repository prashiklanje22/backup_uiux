# ── Stage 1: install npm dependencies (heavy, cached layer) ───────────────────
FROM node:20-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --prefer-offline

# ── Stage 2: build at container start + serve static files ────────────────────
# WHY runtime build: volume mounts are only active after container start, not
# during docker build. Running npm run build in CMD ensures routes.jsx from
# the bind-mounted generated directory is always included in the bundle.
FROM node:20-alpine

RUN npm install -g serve

ARG VITE_BASE_PATH=/tool/
ARG VITE_API_BASE=/tool/api
ARG VITE_AI_TIMEOUT=300000
ENV VITE_BASE_PATH=$VITE_BASE_PATH \
    VITE_API_BASE=$VITE_API_BASE \
    VITE_AI_TIMEOUT=$VITE_AI_TIMEOUT

WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

EXPOSE 80

CMD ["sh", "-c", \
  "[ -f src/generated/routes.jsx ] || printf 'export const GENERATED_ROUTES = []\\n' > src/generated/routes.jsx && \
   echo '>>> Building frontend...' && \
   npm run build && \
   echo '>>> Build complete, starting server...' && \
   serve -s dist -l tcp://0.0.0.0:80"]
