# ── Stage 1: Build React app ─────────────────────────────────────────────────
FROM node:20-alpine AS build

WORKDIR /app

# Sub-path and API base — override per instance via docker-compose build args.
# These become import.meta.env.VITE_* values baked into the JS bundle.
ARG VITE_BASE_PATH=/tool/
ARG VITE_API_BASE=/tool/api
ARG VITE_AI_TIMEOUT=300000
ENV VITE_BASE_PATH=$VITE_BASE_PATH
ENV VITE_API_BASE=$VITE_API_BASE
ENV VITE_AI_TIMEOUT=$VITE_AI_TIMEOUT

COPY package*.json ./
RUN npm ci --prefer-offline

COPY . .
RUN npm run build


# ── Stage 2: Serve with nginx ─────────────────────────────────────────────────
FROM nginx:alpine

COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
