/* 网易云真实评论区：拉取、缓存与抽屉渲染
   接口结论实测存档（zcode-sandbox/netease-comment-api/工作记录.md）：
   - 裸 GET 通道 https://music.163.com/api/v1/resource/comments/{threadId}?limit=&offset= 匿名可用，
     无需任何自定义请求头与加密；匿名翻页上限 offset<=1000
   - threadId 规则：歌曲 R_SO_4_{id}，歌单 A_PL_0_{id}，专辑 R_AL_3_{id}
   - 响应：{ code, total, more, hotComments[], comments[] }
     单条含 commentId / content / timeStr / likedCount / user{nickname,avatarUrl} / ipLocation.location / beReplied[]
   - 无 CORS 头：Android 端走 universalFetch 原生桥直连；网页端浏览器 fetch 会被拦，
     失败时自动降级为预览样例评论（与真实评论同一渲染管线），方便在浏览器中调整 UI */

const COMMENT_LS_CACHE_KEY = 'lingxi_netease_comments_v1';
const COMMENT_LS_IDMAP_KEY = 'lingxi_netease_id_map_v1';
const COMMENT_CACHE_TTL = 30 * 60 * 1000;
const COMMENT_PAGE_SIZE = 20;
const COMMENT_IDMAP_CAP = 200;

const commentState = {
  seq: 0,
  threadId: '',
  songKey: '',
  total: 0,
  more: false,
  loadedCommentIds: new Set(),
  rawLatestFetched: 0,
  loadingMore: false
};

function lsReadJsonComment(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : {};
  } catch (e) { return {}; }
}

function lsWriteJsonComment(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
}

function normalizeNeteaseThreadId(id) {
  const s = String(id || '');
  return s.includes('_') ? s : 'R_SO_4_' + s;
}

function getCommentPlayingSong() {
  if (typeof currentPlaybackQueue !== 'undefined' && currentPlaybackQueue && currentPlaybackQueue[currentIndex]) {
    return currentPlaybackQueue[currentIndex];
  }
  if (typeof currentSong !== 'undefined' && currentSong) return currentSong;
  return null;
}

/* 定位当前歌曲对应的网易云歌曲 id：网易云源直接用 onlineId，其余源按标题歌手反查并长期缓存映射 */
async function resolveNeteaseSongIdForComment(song) {
  if (!song) return null;
  const src = String(song.source || 'netease').toLowerCase();
  if ((src === 'netease' || src === '') && song.onlineId) return String(song.onlineId);

  const cleanTitle = (typeof formatCleanTitle === 'function') ? formatCleanTitle(song.title || '') : (song.title || '');
  const cleanArtist = (typeof formatCleanArtist === 'function') ? formatCleanArtist(song.artist || '') : (song.artist || '');
  if (!cleanTitle) return null;
  const sig = `${cleanTitle.trim().toLowerCase()}|${(cleanArtist || '').trim().toLowerCase()}`;

  const idMap = lsReadJsonComment(COMMENT_LS_IDMAP_KEY);
  if (idMap[sig]) return idMap[sig];

  try {
    if (typeof currentApiBase === 'undefined') return null;
    const q = encodeURIComponent(`${cleanTitle} ${cleanArtist}`.trim());
    const res = await universalFetch(`${currentApiBase}?types=search&source=netease&name=${q}&count=1&pages=1`, { timeout: 6000 });
    if (res && res.ok) {
      const arr = await res.json();
      if (Array.isArray(arr) && arr.length > 0) {
        const nid = String(arr[0].id || arr[0].url_id || '');
        if (nid && /^\d+$/.test(nid)) {
          const keys = Object.keys(idMap);
          if (keys.length >= COMMENT_IDMAP_CAP) {
            for (let i = 0; i < keys.length - COMMENT_IDMAP_CAP + 1; i++) delete idMap[keys[i]];
          }
          idMap[sig] = nid;
          lsWriteJsonComment(COMMENT_LS_IDMAP_KEY, idMap);
          return nid;
        }
      }
    }
  } catch (e) {}
  return null;
}

async function fetchNeteaseCommentPage(threadId, offset) {
  const url = `https://music.163.com/api/v1/resource/comments/${threadId}?limit=${COMMENT_PAGE_SIZE}&offset=${offset}`;
  const res = await universalFetch(url, { timeout: 9000 });
  if (!res || !res.ok) throw new Error('network');
  const text = await res.text();
  const data = JSON.parse(text);
  if (!data || data.code !== 200) throw new Error('api ' + (data ? data.code : 'null'));
  return data;
}

/* 网页端跨域受限时的预览样例（调 UI 用），结构与真实接口一致，走同一渲染管线 */
function buildCommentDemoData() {
  return {
    total: 32187,
    more: false,
    hotComments: [
      { commentId: 903, content: '夏至三十八年，长风穿过旧时廊檐。每当旋律响起，便像在故人信笺上落下一滴温热墨痕。', timeStr: '2024-05-18', likedCount: 16321, user: { nickname: '云村听风客' }, ipLocation: { location: '广东' }, beReplied: [] },
      { commentId: 901, content: '高中晚自习戴着单只耳机听这首歌的人，如今也在人海浮沉里成了独当一面的人了吧。', timeStr: '2024-06-02', likedCount: 8520, user: { nickname: '南城微凉' }, ipLocation: { location: '浙江' }, beReplied: [{ user: { nickname: '清池落雨' }, content: '青春在旋律里永不落幕。' }] },
      { commentId: 902, content: '河图的声线有种宿命感，一曲入魂，十年如梦。', timeStr: '2024-07-15', likedCount: 3429, user: { nickname: '山河远阔' }, ipLocation: { location: '四川' }, beReplied: [] }
    ],
    comments: []
  };
}

function formatNeteaseCount(n) {
  const num = Number(n) || 0;
  if (num >= 100000000) {
    const v = (num / 100000000).toFixed(1);
    return v.replace(/\.0$/, '') + '亿';
  }
  if (num >= 10000) {
    const v = (num / 10000).toFixed(1);
    return v.replace(/\.0$/, '') + 'w';
  }
  return String(num);
}

function escapeCommentHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function formatCommentContent(s) {
  return escapeCommentHtml(s).replace(/\r\n|\n|\r/g, '<br>');
}

function renderCommentCardHtml(c) {
  if (!c) return '';
  const nick = (c.user && c.user.nickname) ? String(c.user.nickname) : '云村村民';
  const initial = nick.slice(0, 1) || '云';
  const inkCls = 'avatar-ink-' + ((c.commentId || 0) % 3 + 1);
  const avatarUrl = (c.user && c.user.avatarUrl) ? String(c.user.avatarUrl).replace(/^http:\/\//, 'https://') : '';
  const avatarImgHtml = avatarUrl ? `<img class="comment-avatar-img" src="${escapeCommentHtml(avatarUrl)}" onerror="this.remove()" referrerpolicy="no-referrer" loading="lazy" alt="">` : '';
  const timeText = String(c.timeStr || '');
  const ipLoc = (c.ipLocation && c.ipLocation.location) ? String(c.ipLocation.location) : '';
  const liked = formatNeteaseCount(c.likedCount);

  let quoteHtml = '';
  if (Array.isArray(c.beReplied) && c.beReplied.length > 0 && c.beReplied[0]) {
    const r = c.beReplied[0];
    const rNick = (r.user && r.user.nickname) ? String(r.user.nickname) : '云村村民';
    quoteHtml = `<div class="comment-quote-box"><span class="quote-user">@${escapeCommentHtml(rNick)}：</span>${formatCommentContent(r.content)}</div>`;
  }

  return `<div class="comment-card">
    <div class="comment-user-row">
      <div class="comment-avatar-box">
        <div class="comment-avatar ${inkCls}">${escapeCommentHtml(initial)}</div>
        ${avatarImgHtml}
      </div>
      <div class="comment-user-meta">
        <div class="comment-username">${escapeCommentHtml(nick)}</div>
        <div class="comment-time">${escapeCommentHtml(timeText)}${ipLoc ? ' - IP' + escapeCommentHtml(ipLoc) : ''}</div>
      </div>
      <div class="comment-like-box">
        <span class="like-count">${liked}</span>
        <svg class="like-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg>
      </div>
    </div>
    <div class="comment-content">${formatCommentContent(c.content)}</div>
    ${quoteHtml}
  </div>`;
}

function setCommentBanner(text, visible) {
  const banner = document.getElementById('commentStatusBanner');
  const txt = document.getElementById('commentBannerText');
  if (banner) banner.style.display = visible ? 'flex' : 'none';
  if (txt && text !== null && text !== undefined) txt.textContent = text;
}

function buildCommentListHtml(data) {
  const hot = Array.isArray(data.hotComments) ? data.hotComments : [];
  const latestRaw = Array.isArray(data.comments) ? data.comments : [];
  const hotIds = new Set(hot.map(c => c.commentId));
  /* 服务端翻页 offset 按最新评论原始条数推进（rawLatestFetched），去重只影响展示不影响游标 */
  const latestDeduped = latestRaw.filter(c => !hotIds.has(c.commentId) && !commentState.loadedCommentIds.has(c.commentId));

  let html = '';
  if (hot.length > 0) {
    html += `<div class="comment-section-label">热评</div>`;
    html += hot.map(renderCommentCardHtml).join('');
  }
  if (latestDeduped.length > 0) {
    html += `<div class="comment-section-label${hot.length > 0 ? '' : ' first-label'}">${hot.length > 0 ? '最新评论' : '全部评论'}</div>`;
    html += latestDeduped.map(renderCommentCardHtml).join('');
  }
  return { html, hot, latestDeduped };
}

function appendLoadMoreBtnHtml() {
  if (!commentState.more) return '';
  return `<button class="comment-load-more-btn" id="commentLoadMoreBtn" onclick="loadMoreNeteaseComments()">加载更多评论</button>`;
}

function renderCommentsStateRow(text) {
  const box = document.getElementById('commentListContainer');
  if (box) box.innerHTML = `<div class="comment-state-row">${escapeCommentHtml(text)}</div>`;
}

function applyCommentData(data, append) {
  const box = document.getElementById('commentListContainer');
  if (!box) return;

  if (!append) {
    commentState.loadedCommentIds = new Set();
    commentState.rawLatestFetched = 0;
  }
  const built = buildCommentListHtml(data);
  commentState.rawLatestFetched += (Array.isArray(data.comments) ? data.comments.length : 0);

  if (!append) {
    box.innerHTML = '';
    if (!built.hot.length && !built.latestDeduped.length) {
      box.innerHTML = `<div class="comment-state-row">云村暂无评论，快来抢占沙发</div>`;
      return;
    }
  }

  for (const c of [...built.hot, ...built.latestDeduped]) {
    commentState.loadedCommentIds.add(c.commentId);
  }

  const moreBtn = document.getElementById('commentLoadMoreBtn');
  if (moreBtn) moreBtn.remove();
  const endHint = box.querySelector('.comment-end-hint');
  if (endHint) endHint.remove();

  if (!append) {
    box.innerHTML = built.html;
  } else {
    box.insertAdjacentHTML('beforeend', built.html);
  }

  if (commentState.more) {
    box.insertAdjacentHTML('beforeend', appendLoadMoreBtnHtml());
  } else if (commentState.total > 0) {
    box.insertAdjacentHTML('beforeend', `<div class="comment-end-hint">已经到底啦</div>`);
  }
}

async function loadCommentsForCurrentSong(force) {
  const song = getCommentPlayingSong();
  const seq = ++commentState.seq;

  commentState.threadId = '';
  commentState.total = 0;
  commentState.more = false;
  commentState.rawLatestFetched = 0;
  commentState.loadingMore = false;
  commentState.songKey = song ? String(song.id || song.title || '') : '';

  const chip = document.getElementById('commentDrawerCount');
  if (chip) chip.textContent = '...';

  if (!song) {
    setCommentBanner('当前没有正在播放的歌曲', true);
    renderCommentsStateRow('先去挑一首歌，再来听云村的故事');
    return;
  }

  setCommentBanner('正在与云村同步精彩评论...', true);
  renderCommentsStateRow('评论加载中...');

  let threadId = null;
  try {
    const nid = await resolveNeteaseSongIdForComment(song);
    if (nid) threadId = normalizeNeteaseThreadId(nid);
  } catch (e) {}

  if (seq !== commentState.seq) return;
  if (!threadId) {
    setCommentBanner('未能定位这首歌的云村评论区', true);
    renderCommentsStateRow('这首歌暂时找不到对应的云村评论');
    return;
  }
  commentState.threadId = threadId;

  const cache = lsReadJsonComment(COMMENT_LS_CACHE_KEY)[threadId];
  if (!force && cache && cache.data && (Date.now() - cache.ts) < COMMENT_CACHE_TTL) {
    commentState.total = cache.data.total || 0;
    commentState.more = !!cache.data.more;
    if (chip) chip.textContent = formatNeteaseCount(commentState.total);
    setCommentBanner(null, false);
    applyCommentData(cache.data, false);
    return;
  }

  try {
    const data = await fetchNeteaseCommentPage(threadId, 0);
    if (seq !== commentState.seq) return;
    commentState.total = data.total || 0;
    commentState.more = !!data.more;
    if (chip) chip.textContent = formatNeteaseCount(commentState.total);
    setCommentBanner(null, false);
    applyCommentData(data, false);

    const store = lsReadJsonComment(COMMENT_LS_CACHE_KEY);
    const cacheKeys = Object.keys(store);
    if (cacheKeys.length >= 40) {
      cacheKeys.sort((a, b) => (store[a].ts || 0) - (store[b].ts || 0));
      for (let i = 0; i < cacheKeys.length - 39; i++) delete store[cacheKeys[i]];
    }
    store[threadId] = { ts: Date.now(), data: { total: data.total, more: data.more, hotComments: data.hotComments, comments: data.comments } };
    lsWriteJsonComment(COMMENT_LS_CACHE_KEY, store);
  } catch (err) {
    if (seq !== commentState.seq) return;
    /* 纯网页环境无原生桥，music.163.com 无 CORS 头必然被拦：降级为预览样例，保证浏览器端可调 UI */
    const isWebEnv = !(window.AndroidBridge && window.AndroidBridge.fetchHttpAsync);
    if (isWebEnv) {
      const demo = buildCommentDemoData();
      commentState.total = demo.total;
      commentState.more = false;
      if (chip) chip.textContent = formatNeteaseCount(commentState.total);
      setCommentBanner('网页端受跨域限制，当前为评论预览模式', true);
      applyCommentData(demo, false);
      return;
    }
    setCommentBanner('云村评论加载失败，请检查网络后重试', true);
    const box = document.getElementById('commentListContainer');
    if (box) box.innerHTML = `<div class="comment-state-row">评论加载失败<button class="comment-retry-btn" onclick="loadCommentsForCurrentSong(true)">重试</button></div>`;
  }
}

async function loadMoreNeteaseComments() {
  if (!commentState.threadId || commentState.loadingMore || !commentState.more) return;
  commentState.loadingMore = true;
  const btn = document.getElementById('commentLoadMoreBtn');
  if (btn) { btn.textContent = '正在加载...'; btn.disabled = true; }
  try {
    const data = await fetchNeteaseCommentPage(commentState.threadId, commentState.rawLatestFetched);
    if (data.code === 200) {
      commentState.total = data.total || commentState.total;
      /* 裸通道匿名翻页实测上限 offset<=1000，越界后返回空列表，此时判定到底 */
      if (!Array.isArray(data.comments) || data.comments.length === 0) commentState.more = false;
      else commentState.more = !!data.more;
      applyCommentData({ hotComments: [], comments: data.comments }, true);
    }
  } catch (e) {
    if (btn) { btn.textContent = '加载失败，点击重试'; }
  }
  commentState.loadingMore = false;
  const btnAfter = document.getElementById('commentLoadMoreBtn');
  if (btnAfter) { btnAfter.disabled = false; if (btnAfter.textContent === '正在加载...') btnAfter.textContent = '加载更多评论'; }
}

/* 抽屉开合与打开时自动按当前歌曲加载（自 09 模块迁入并扩展） */
function openCommentPreviewDrawer() {
  const backdrop = document.getElementById('commentDrawerBackdrop');
  const drawer = document.getElementById('commentPreviewDrawer');
  if (backdrop && drawer) {
    backdrop.classList.add('active');
    drawer.classList.add('open');
  }
  const song = getCommentPlayingSong();
  const songKey = song ? String(song.id || song.title || '') : '';
  if (songKey !== commentState.songKey || !commentState.threadId) {
    loadCommentsForCurrentSong(false);
  }
}

function closeCommentPreviewDrawer() {
  const backdrop = document.getElementById('commentDrawerBackdrop');
  const drawer = document.getElementById('commentPreviewDrawer');
  if (backdrop && drawer) {
    backdrop.classList.remove('active');
    drawer.classList.remove('open');
  }
}

window.openCommentPreviewDrawer = openCommentPreviewDrawer;
window.closeCommentPreviewDrawer = closeCommentPreviewDrawer;
window.loadCommentsForCurrentSong = loadCommentsForCurrentSong;
window.loadMoreNeteaseComments = loadMoreNeteaseComments;
