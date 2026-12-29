FROM node:20-alpine

WORKDIR /app

# 先複製套件定義並安裝正式依賴
COPY package*.json ./
RUN npm ci --omit=dev

# 複製應用程式原始碼與靜態資源
COPY server.js ./
COPY public ./public

# Cloud Run 預設透過 PORT 環境變數指定監聽埠
ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

CMD ["node", "server.js"]
