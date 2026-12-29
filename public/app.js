(() => {
  const boardGrid = document.getElementById('boardGrid');
  const emptyState = document.getElementById('emptyState');
  const noteCount = document.getElementById('noteCount');
  const liveDot = document.getElementById('liveDot');
  const liveLabel = document.getElementById('liveLabel');

  const postModal = document.getElementById('postModal');
  const qrModal = document.getElementById('qrModal');
  const openPostBtn = document.getElementById('openPostBtn');
  const emptyPostBtn = document.getElementById('emptyPostBtn');
  const openQrBtn = document.getElementById('openQrBtn');

  const postForm = document.getElementById('postForm');
  const authorInput = document.getElementById('authorInput');
  const textInput = document.getElementById('textInput');
  const charCounter = document.getElementById('charCounter');
  const colorPicker = document.getElementById('colorPicker');
  const formError = document.getElementById('formError');
  const submitBtn = document.getElementById('submitBtn');

  const qrImage = document.getElementById('qrImage');
  const qrUrlText = document.getElementById('qrUrlText');
  const copyUrlBtn = document.getElementById('copyUrlBtn');
  const toast = document.getElementById('toast');

  let selectedColor = 'cyan';
  let knownIds = new Set();
  let isFirstRender = true;
  let currentNotes = [];
  let toastTimer = null;

  // 記住使用者的暱稱方便下次留言
  try {
    const savedName = localStorage.getItem('semi_board_author');
    if (savedName) authorInput.value = savedName;
  } catch {
    // 忽略隱私瀏覽模式限制
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.add('hidden');
    }, 2800);
  }

  function formatRelativeTime(isoString) {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return '剛剛';
    const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
    if (diffSec < 45) return '剛剛';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} 分鐘前`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr} 小時前`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 7) return `${diffDay} 天前`;
    return `${date.getMonth() + 1}/${date.getDate()}`;
  }

  function renderNotes(notes) {
    currentNotes = Array.isArray(notes) ? notes : [];
    noteCount.textContent = `${currentNotes.length} 則留言`;

    if (currentNotes.length === 0) {
      boardGrid.innerHTML = '';
      emptyState.classList.remove('hidden');
      knownIds = new Set();
      isFirstRender = false;
      return;
    }

    emptyState.classList.add('hidden');
    const fragment = document.createDocumentFragment();
    const nextIds = new Set();

    currentNotes.forEach((note) => {
      nextIds.add(note.id);
      const card = document.createElement('article');
      card.className = 'note-card';
      card.dataset.color = note.color || 'cyan';
      if (!isFirstRender && !knownIds.has(note.id)) {
        card.classList.add('is-new');
      }

      const textEl = document.createElement('p');
      textEl.className = 'note-text';
      textEl.textContent = note.text;

      const metaEl = document.createElement('div');
      metaEl.className = 'note-meta';

      const authorEl = document.createElement('span');
      authorEl.className = 'note-author';
      authorEl.textContent = note.author || '匿名夥伴';

      const timeEl = document.createElement('time');
      timeEl.className = 'note-time';
      timeEl.dateTime = note.createdAt || '';
      timeEl.textContent = formatRelativeTime(note.createdAt);

      metaEl.append(authorEl, timeEl);
      card.append(textEl, metaEl);
      fragment.append(card);
    });

    boardGrid.replaceChildren(fragment);
    knownIds = nextIds;
    isFirstRender = false;
  }

  function openModal(modalEl) {
    modalEl.classList.remove('hidden');
    if (modalEl === postModal) {
      formError.classList.add('hidden');
      setTimeout(() => textInput.focus(), 60);
    }
    if (modalEl === qrModal) {
      const shareUrl = `${window.location.origin}/#post`;
      qrUrlText.textContent = shareUrl;
      qrImage.src = `/api/qr?url=${encodeURIComponent(shareUrl)}`;
    }
  }

  function closeModal(modalEl) {
    modalEl.classList.add('hidden');
  }

  // Modal 開關綁定
  openPostBtn.addEventListener('click', () => openModal(postModal));
  emptyPostBtn.addEventListener('click', () => openModal(postModal));
  openQrBtn.addEventListener('click', () => openModal(qrModal));

  document.querySelectorAll('[data-close]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = document.getElementById(el.dataset.close);
      if (target) closeModal(target);
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal(postModal);
      closeModal(qrModal);
    }
  });

  // 字數統計
  textInput.addEventListener('input', () => {
    charCounter.textContent = `${textInput.value.length} / 280`;
  });

  // 色票選擇
  colorPicker.addEventListener('click', (e) => {
    const btn = e.target.closest('.color-swatch');
    if (!btn) return;
    selectedColor = btn.dataset.color || 'cyan';
    colorPicker.querySelectorAll('.color-swatch').forEach((swatch) => {
      const isSelected = swatch === btn;
      swatch.classList.toggle('selected', isSelected);
      swatch.setAttribute('aria-checked', String(isSelected));
    });
  });

  // 送出新留言
  postForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    formError.classList.add('hidden');

    const author = authorInput.value.trim();
    const text = textInput.value.trim();

    if (!text) {
      formError.textContent = '請輸入留言內容喔！';
      formError.classList.remove('hidden');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = '貼上中…';

    try {
      const resp = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ author, text, color: selectedColor }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || '送出失敗，請稍後再試。');
      }

      if (author) {
        try {
          localStorage.setItem('semi_board_author', author);
        } catch {
          // 忽略
        }
      }

      textInput.value = '';
      charCounter.textContent = '0 / 280';
      closeModal(postModal);
      showToast('已貼上 Semi Board ✨');

      // 若是帶 #post 掃碼進來，送出後清掉 hash 避免重新整理又打開
      if (window.location.hash === '#post') {
        history.replaceState(null, '', window.location.pathname);
      }
    } catch (err) {
      formError.textContent = err.message || '網路有點忙碌，請再試一次。';
      formError.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = '貼到牆上';
    }
  });

  // 複製 QR 連結
  copyUrlBtn.addEventListener('click', async () => {
    const url = qrUrlText.textContent || `${window.location.origin}/#post`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('已複製留言連結');
    } catch {
      showToast('複製失敗，請手動選取連結');
    }
  });

  // 建立 SSE 即時連線（失敗時自動回退短暫輪詢）
  function connectStream() {
    if (!window.EventSource) {
      liveLabel.textContent = '自動更新';
      fetchNotes();
      setInterval(fetchNotes, 5000);
      return;
    }

    const source = new EventSource('/api/stream');

    source.onopen = () => {
      liveDot.classList.add('connected');
      liveLabel.textContent = '即時同步中';
    };

    source.addEventListener('notes', (event) => {
      try {
        const payload = JSON.parse(event.data);
        renderNotes(payload.notes);
      } catch (err) {
        console.error('解析即時資料失敗：', err);
      }
    });

    source.onerror = () => {
      liveDot.classList.remove('connected');
      liveLabel.textContent = '重新連線中…';
    };
  }

  async function fetchNotes() {
    try {
      const resp = await fetch('/api/notes');
      const data = await resp.json();
      if (Array.isArray(data.notes)) renderNotes(data.notes);
    } catch {
      // 靜默重試
    }
  }

  // 每分鐘更新一次相對時間顯示
  setInterval(() => {
    if (currentNotes.length > 0) renderNotes(currentNotes);
  }, 60000);

  // 初始化
  connectStream();

  // 手機掃描 /#post 進來時自動打開留言輸入框
  if (window.location.hash === '#post') {
    setTimeout(() => openModal(postModal), 180);
  }
})();
