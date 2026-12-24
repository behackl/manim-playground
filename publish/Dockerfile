# The publish service: one file, no dependencies. See README.md, "Publish service".
FROM node:26-alpine
# .mjs: without a package.json beside it, Node reads .js as CommonJS first.
COPY server.js /app/server.mjs
USER node
ENV HOST=0.0.0.0 PORT=8787
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO /dev/null http://127.0.0.1:8787/health
CMD ["node", "/app/server.mjs"]
