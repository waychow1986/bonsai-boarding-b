FROM node:26-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY src ./src
COPY public ./public
COPY migrations ./migrations
USER node
EXPOSE 8080
CMD ["node", "src/server/main.mjs"]
