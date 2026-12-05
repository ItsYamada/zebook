FROM node:20-alpine AS web
WORKDIR /src
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web ./
RUN npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY backend ./backend
COPY --from=web /src/dist ./web/dist
EXPOSE 5000
CMD ["node", "backend/src/server.js"]
