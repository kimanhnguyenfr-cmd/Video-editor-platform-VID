FROM node:22-slim

# ffmpeg est requis pour la conversion WebM -> MP4
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json ./
RUN npm install --production
COPY . .

ENV NODE_ENV=production
EXPOSE 4000
CMD ["node", "src/server.js"]
