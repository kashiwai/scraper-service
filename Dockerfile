FROM mcr.microsoft.com/playwright:v1.44.0-jammy

WORKDIR /app

COPY package*.json ./
RUN npm ci

# Chromiumのみインストール（軽量化）
RUN npx playwright install chromium

COPY . .

EXPOSE 3001

CMD ["node", "index.js"]
