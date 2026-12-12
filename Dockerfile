FROM node:22-slim

# ffmpeg: audio/video; fonts-liberation: texto en el video de respaldo
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fonts-liberation ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev

COPY . .
RUN mkdir -p /app/storage

ENV NODE_ENV=production
EXPOSE 3000
CMD ["node_modules/.bin/tsx", "server.ts"]
