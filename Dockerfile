# syntax=docker/dockerfile:1
FROM node:24-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3001
COPY package*.json ./
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
COPY --from=builder /app/db ./db
COPY --from=builder /app/src/data/inspirations.json ./src/data/inspirations.json
COPY --from=builder /app/src/assets/screenshots ./src/assets/screenshots
EXPOSE 3001
CMD ["node", "server/index.mjs"]
