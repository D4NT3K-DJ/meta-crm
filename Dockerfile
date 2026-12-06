# ============================================================
# Etapa 1: Frontend Builder (React + Vite + Tailwind + PWA)
# ============================================================
FROM node:20-alpine AS frontend-builder

WORKDIR /app/frontend

COPY frontend/package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY frontend/ ./

ARG VITE_API_BASE_URL=/api
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}

RUN npm run build

# ============================================================
# Etapa 2: Production Runner (Backend Express + Frontend SPA)
# ============================================================
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Dependencias del sistema requeridas por Prisma Engine y healthchecks
RUN apk add --no-cache dumb-init openssl wget

# Instalar solo dependencias de producción del backend
COPY backend/package*.json ./backend/
RUN cd backend && npm install --omit=dev --no-audit --no-fund

# Copiar esquema/migraciones de Prisma y generar cliente nativo para Alpine
COPY backend/prisma ./backend/prisma
RUN cd backend && npx prisma@5.22.0 generate --schema=./prisma/schema.prisma

# Copiar código fuente del backend y build compilado del frontend PWA
COPY backend/src ./backend/src
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

# Directorios de trabajo y usuario no-root para seguridad
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001 && \
    mkdir -p /app/data /app/uploads && \
    chown -R nodejs:nodejs /app

USER nodejs

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD sh -c 'wget --no-verbose --tries=1 --spider "http://127.0.0.1:${PORT:-3000}/health" || exit 1'

ENTRYPOINT ["dumb-init", "--"]
CMD ["sh", "-c", "npx prisma@5.22.0 db push --schema=./backend/prisma/schema.prisma --accept-data-loss && node ./backend/src/server.js"]
