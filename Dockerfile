# --- build the PWA -----------------------------------------------------------
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY vite.config.ts tsconfig.json ./
COPY src/web ./src/web
RUN npm run build:web

# --- runtime -----------------------------------------------------------------
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src/server ./src/server
COPY --from=build /app/dist/web ./dist/web
USER node
EXPOSE 8080
CMD ["node_modules/.bin/tsx", "src/server/index.ts"]
