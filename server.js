const express = require('express');
const path = require('path');
const { EventEmitter } = require('events');
const QRCode = require('qrcode');
const { Firestore, FieldValue } = require('@google-cloud/firestore');

const app = express();
const PORT = Number(process.env.PORT) || 8080;
const COLLECTION_NAME = process.env.FIRESTORE_COLLECTION || 'semi_board_notes';

// 允許的便利貼霓虹主題色票（白名單驗證）
const ALLOWED_COLORS = new Set(['cyan', 'violet', 'amber', 'emerald', 'rose', 'sky']);

// 本機預設示範留言（僅在記憶體模式下使用）
const SEED_NOTES = [
  {
    id: 'seed-1',
    author: 'Semi Bot',
    text: '歡迎來到 Semi Board！點擊右上角「顯示 QR Code」讓大家掃碼，留言就會即時出現在這面科技牆上。',
    color: 'cyan',
    createdAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
  },
  {
    id: 'seed-2',
    author: '設計小隊',
    text: '深午夜藍搭配霓虹微光卡片，投影在會議室或教室大螢幕超有質感 ✨',
    color: 'violet',
    createdAt: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
  },
  {
    id: 'seed-3',
    author: 'Nano Banana',
    text: '來寫下你今天的靈感、問題或想分享的一句話吧 🍌',
    color: 'amber',
    createdAt: new Date(Date.now() - 1000 * 60 * 2).toISOString(),
  },
];

// 用於 SSE 即時廣播
const emitter = new EventEmitter();
emitter.setMaxListeners(200);

// 狀態：優先使用 Firestore，若本機無憑證則自動降級為記憶體模式
let useFirestore = false;
let firestore = null;
let memoryNotes = [...SEED_NOTES];
let latestNotesCache = [...SEED_NOTES];

/**
 * 將 Firestore 文件正規化為前端統一格式
 */
function normalizeDoc(doc) {
  const data = doc.data() || {};
  let createdAt = new Date().toISOString();
  if (data.createdAt && typeof data.createdAt.toDate === 'function') {
    createdAt = data.createdAt.toDate().toISOString();
  } else if (typeof data.createdAt === 'string') {
    createdAt = data.createdAt;
  }

  return {
    id: doc.id,
    author: String(data.author || '匿名夥伴').slice(0, 24),
    text: String(data.text || '').slice(0, 280),
    color: ALLOWED_COLORS.has(data.color) ? data.color : 'cyan',
    createdAt,
  };
}

/**
 * 廣播最新留言清單給所有連線中的 SSE 用戶端
 */
function broadcastNotes(notes) {
  latestNotesCache = notes;
  emitter.emit('update', notes);
}

/**
 * 初始化資料層（Cloud Firestore 或本機記憶體）
 */
async function initStore() {
  const forceMemory = process.env.USE_MEMORY_STORE === '1';
  const hasCloudHint = Boolean(
    process.env.GOOGLE_CLOUD_PROJECT ||
      process.env.FIRESTORE_PROJECT_ID ||
      process.env.K_SERVICE ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS
  );

  if (forceMemory || !hasCloudHint) {
    console.log('[store] 使用本機記憶體模式（設定 GOOGLE_CLOUD_PROJECT 或部署到 Cloud Run 後將自動切換 Firestore）');
    useFirestore = false;
    broadcastNotes(memoryNotes);
    return;
  }

  try {
    const projectId =
      process.env.FIRESTORE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || undefined;
    firestore = new Firestore(projectId ? { projectId } : undefined);

    // 簡單測試讀取並啟動即時監聽
    const query = firestore
      .collection(COLLECTION_NAME)
      .orderBy('createdAt', 'desc')
      .limit(120);

    await query.get();
    useFirestore = true;
    console.log(`[store] 已連線至 Cloud Firestore (${COLLECTION_NAME})`);

    query.onSnapshot(
      (snapshot) => {
        const notes = snapshot.docs.map(normalizeDoc);
        broadcastNotes(notes);
      },
      (err) => {
        console.error('[firestore] 即時監聽發生錯誤：', err.message);
      }
    );
  } catch (err) {
    console.warn('[store] Firestore 初始化失敗，自動切換為本機記憶體模式：', err.message);
    useFirestore = false;
    broadcastNotes(memoryNotes);
  }
}

app.set('trust proxy', true);
app.use(express.json({ limit: '64kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// 健康檢查端點
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    storage: useFirestore ? 'firestore' : 'memory',
    count: latestNotesCache.length,
  });
});

// 取得目前留言列表
app.get('/api/notes', async (_req, res) => {
  try {
    if (useFirestore && firestore) {
      const snapshot = await firestore
        .collection(COLLECTION_NAME)
        .orderBy('createdAt', 'desc')
        .limit(120)
        .get();
      const notes = snapshot.docs.map(normalizeDoc);
      latestNotesCache = notes;
      return res.json({ notes, storage: 'firestore' });
    }
    return res.json({ notes: memoryNotes, storage: 'memory' });
  } catch (err) {
    console.error('[GET /api/notes] 錯誤：', err);
    return res.status(500).json({ error: '讀取留言失敗，請稍後再試。' });
  }
});

// 新增匿名便利貼
app.post('/api/notes', async (req, res) => {
  try {
    const rawAuthor = typeof req.body?.author === 'string' ? req.body.author.trim() : '';
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const rawColor = typeof req.body?.color === 'string' ? req.body.color.trim() : 'cyan';

    if (!rawText) {
      return res.status(400).json({ error: '請輸入留言內容。' });
    }
    if (rawText.length > 280) {
      return res.status(400).json({ error: '留言內容請控制在 280 字以內。' });
    }

    const author = (rawAuthor || '匿名夥伴').slice(0, 24);
    const color = ALLOWED_COLORS.has(rawColor) ? rawColor : 'cyan';

    if (useFirestore && firestore) {
      const docRef = await firestore.collection(COLLECTION_NAME).add({
        author,
        text: rawText,
        color,
        createdAt: FieldValue.serverTimestamp(),
      });
      const note = {
        id: docRef.id,
        author,
        text: rawText,
        color,
        createdAt: new Date().toISOString(),
      };
      return res.status(201).json({ note });
    }

    const note = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      author,
      text: rawText,
      color,
      createdAt: new Date().toISOString(),
    };
    memoryNotes = [note, ...memoryNotes].slice(0, 120);
    broadcastNotes(memoryNotes);
    return res.status(201).json({ note });
  } catch (err) {
    console.error('[POST /api/notes] 錯誤：', err);
    return res.status(500).json({ error: '送出留言失敗，請稍後再試。' });
  }
});

// SSE 即時同步串流
app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendUpdate = (notes) => {
    res.write(`event: notes\ndata: ${JSON.stringify({ notes })}\n\n`);
  };

  // 連線成功立即推送一次目前狀態
  sendUpdate(latestNotesCache);

  // 定期心跳避免代理伺服器中斷連線
  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 25000);

  emitter.on('update', sendUpdate);

  req.on('close', () => {
    clearInterval(heartbeat);
    emitter.off('update', sendUpdate);
  });
});

// 動態產生 QR Code（SVG 格式，投影放大不失真）
app.get('/api/qr', async (req, res) => {
  try {
    const protocol = req.protocol || 'https';
    const host = req.get('host');
    const fallbackUrl = `${protocol}://${host}/#post`;
    const requestedUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';

    // 僅接受 http/https 網址
    let targetUrl = fallbackUrl;
    if (requestedUrl) {
      const parsed = new URL(requestedUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        targetUrl = parsed.toString();
      }
    }

    const svg = await QRCode.toString(targetUrl, {
      type: 'svg',
      margin: 2,
      width: 320,
      color: {
        dark: '#070b1a',
        light: '#ffffff',
      },
    });

    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(svg);
  } catch (err) {
    console.error('[GET /api/qr] 錯誤：', err);
    res.status(400).json({ error: '無法產生 QR Code。' });
  }
});

// 啟動服務
initStore().finally(() => {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Semi Board 已啟動：http://localhost:${PORT}`);
  });
});
