FROM node:24-bookworm-slim

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .

RUN npm run build


EXPOSE 5000

CMD ["node", "-r", "tsconfig-paths/register", "dist/server.js"]