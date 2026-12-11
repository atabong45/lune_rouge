# Lune Rouge — image tout-en-un : le serveur Node sert aussi le client construit.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8787 DB_FILE=/data/lune-rouge.sqlite
RUN addgroup -S lr && adduser -S lr -G lr && mkdir -p /data && chown lr:lr /data
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules/ws ./node_modules/ws
COPY --from=build /app/node_modules/bcryptjs ./node_modules/bcryptjs
USER lr
EXPOSE 8787
VOLUME /data
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8787/healthz || exit 1
CMD ["node", "dist/server/index.js"]
