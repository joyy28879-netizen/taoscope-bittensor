FROM node:22-alpine

WORKDIR /app

COPY package.json server.mjs ./
COPY lib ./lib
COPY bin ./bin
COPY public ./public

ENV NODE_ENV=production \
    PORT=3195 \
    HOST=0.0.0.0

EXPOSE 3195

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3195) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.mjs"]
