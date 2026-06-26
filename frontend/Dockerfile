# ── Stage 1: Build React app ─────────────────────────────────────────────────
FROM node:20-alpine AS build

WORKDIR /app

# Build-time env vars (baked into the JS bundle)
ARG VITE_AI_TIMEOUT=300000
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
