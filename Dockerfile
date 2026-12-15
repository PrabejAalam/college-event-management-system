FROM node:24-bookworm-slim
WORKDIR /app
COPY server.js services.js ./
COPY public ./public
COPY vendor ./vendor
ENV DATA_DIR=/data
EXPOSE 3000
CMD ["node", "server.js"]
