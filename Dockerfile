# One container: Express API + the built React site (landing page and /admin).
FROM node:20-alpine AS build
WORKDIR /app
COPY web/package*.json web/
RUN npm --prefix web ci
COPY web web
RUN npm --prefix web run build

FROM node:20-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY api/package*.json api/
RUN npm --prefix api ci --omit=dev
COPY api api
COPY --from=build /app/web/dist web/dist
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://localhost:${PORT:-5000}/api/health || exit 1
CMD ["node", "api/src/index.js"]
