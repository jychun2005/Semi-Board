# Semi Board

一個現代極簡深色科技風（深午夜藍 + 霓虹微光卡片）的即時留言牆小工具，掃描 QR Code 即可匿名貼上便利貼，所有畫面透過 **SSE** 與 **Cloud Firestore** 即時同步。

## 功能特色

- **匿名便利貼留言**：輸入暱稱（選填）、內容（最多 280 字），自由挑選 6 種霓虹色系。
- **一鍵顯示 QR Code**：高對比 SVG QR Code 投影視窗，支援一鍵複製連結；手機掃描 `/#post` 會自動打開輸入框。
- **即時同步**：部署到 Google Cloud Run 搭配 Cloud Firestore `onSnapshot` + Server-Sent Events，送出後大螢幕立即彈出。
- **Nano Banana 視覺設計**：深色科技風品牌徽章（`public/assets/semi-board-icon.jpg`）搭配微光網格玻璃擬態卡片牆。

## 本機開發

```bash
npm install
npm start
```

打開 `http://localhost:8080` 即可預覽（本機無 GCP 憑證時會自動切換為記憶體模式）。

## 部署至 Google Cloud Run

```bash
# 啟用所需 API
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com

# 建立 Firestore (Native mode)
gcloud firestore databases create --location=asia-east1 --type=firestore-native

# 從原始碼直接建置並部署到 Cloud Run
gcloud run deploy semi-board \
  --source . \
  --region asia-east1 \
  --allow-unauthenticated \
  --set-env-vars "GOOGLE_CLOUD_PROJECT=<YOUR_PROJECT_ID>,FIRESTORE_COLLECTION=semi_board_notes"
```
