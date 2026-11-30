# syntax=docker/dockerfile:1

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
ARG VITE_FEATURE_ARCHUSD=true
ENV VITE_FEATURE_ARCHUSD=${VITE_FEATURE_ARCHUSD}

RUN npm run check && npm run build && npm run build:server

FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080
ENV HOST=0.0.0.0

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server

USER node
EXPOSE 8080

CMD ["node", "dist-server/server/start.js"]
