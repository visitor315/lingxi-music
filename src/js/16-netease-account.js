/* ==================== 小芸音乐账号与云端歌单（登录 / 资料 / 云端歌单同步） ==================== */

const NETEASE_API_ORIGIN = 'https://music.163.com';
const NETEASE_ACCOUNT_SYNC_TTL_MS = 8 * 60 * 1000;
const NETEASE_SYNC_GUARD_MS = 25000;

let neteaseAccountSyncPromise = null;
let neteaseAccountLastAttemptAt = 0;

/* -------------------- 基础能力判定 -------------------- */

function isNeteaseLoginSupported() {
  return !!(window.AndroidBridge && typeof window.AndroidBridge.openNeteaseLogin === 'function');
}

function readNeteaseCookieSnapshot() {
  if (!isNeteaseLoginSupported() || typeof window.AndroidBridge.getNeteaseCookie !== 'function') return '';
  try {
    return String(window.AndroidBridge.getNeteaseCookie() || '');
  } catch (e) {
    return '';
  }
}

function hasNeteaseLoginCookie() {
  return readNeteaseCookieSnapshot().indexOf('MUSIC_U=') !== -1;
}

function isNeteaseAccountLoggedIn() {
  const state = getNeteaseAccountState();
  if (state && state.loggedIn) return true;
  return hasNeteaseLoginCookie();
}

function clearNeteaseCookieSilently() {
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.clearNeteaseCookie === 'function') {
      window.AndroidBridge.clearNeteaseCookie();
    }
  } catch (e) {}
}

/* -------------------- 带登录态的接口请求 -------------------- */

async function neteaseAuthedGet(path, timeoutMs) {
  const url = path.indexOf('http') === 0 ? path : (NETEASE_API_ORIGIN + path);
  const res = await universalFetch(url, { timeout: timeoutMs || 9000 });
  if (!res || !res.ok) throw new Error('http_' + (res ? res.status : 'fail'));
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error('parse_fail');
  }
}

function normalizeNeteaseCloudPlaylist(raw, uid) {
  if (!raw || !raw.id || !raw.name) return null;
  let cover = String(raw.coverImgUrl || raw.cover || '');
  if (cover.indexOf('http://') === 0) cover = cover.replace('http://', 'https://');
  if (cover) cover = cover.split('?')[0] + '?param=500y500';
  const specialType = Number(raw.specialType) || 0;
  const creatorId = (raw.creator && raw.creator.userId) ? String(raw.creator.userId) : '';
  let kind = 'created';
  if (specialType === 5) {
    kind = 'fav';
  } else if (raw.subscribed === true) {
    kind = 'collected';
  } else if (uid && creatorId && creatorId !== String(uid)) {
    kind = 'collected';
  }
  return {
    id: String(raw.id),
    name: String(raw.name).replace(/[\u00b7]/g, ' ').replace(/\s+/g, ' ').trim(),
    cover: cover,
    trackCount: Number(raw.trackCount) || 0,
    playCount: Number(raw.playCount) || 0,
    specialType: specialType,
    kind: kind,
    creator: (raw.creator && raw.creator.nickname) ? String(raw.creator.nickname) : '小芸音乐',
    creatorAvatar: (raw.creator && raw.creator.avatarUrl) ? String(raw.creator.avatarUrl).replace('http://', 'https://') : '',
    updateTime: Number(raw.updateTime) || 0
  };
}

/* -------------------- 账号资料与云端歌单同步 -------------------- */

async function syncNeteaseAccount(options) {
  const opts = options || {};
  const silent = !!opts.silent;
  if (!isNeteaseLoginSupported()) {
    if (!silent) toast('小芸音乐账号登录仅支持 Android 客户端');
    return false;
  }
  if (!hasNeteaseLoginCookie()) {
    if (!silent) toast('请先登录小芸音乐账号');
    return false;
  }
  if (neteaseAccountSyncPromise) return neteaseAccountSyncPromise;
  if (Date.now() - neteaseAccountLastAttemptAt < NETEASE_SYNC_GUARD_MS && !opts.force) return false;
  neteaseAccountLastAttemptAt = Date.now();

  neteaseAccountSyncPromise = (async function () {
    try {
      const accountData = await neteaseAuthedGet('/api/nuser/account/get', 9000);
      const profile = accountData && accountData.profile;
      if (!profile || !profile.userId) throw new Error('not_logged_in');
      const uid = String(profile.userId);

      const playlistData = await neteaseAuthedGet(
        '/api/user/playlist?uid=' + encodeURIComponent(uid) + '&limit=1000&offset=0', 12000);
      const rawList = (playlistData && Array.isArray(playlistData.playlist)) ? playlistData.playlist : [];
      const playlists = rawList
        .map(function (p) { return normalizeNeteaseCloudPlaylist(p, uid); })
        .filter(Boolean);
      /* 账号同步阶段就把作者头像记进映射表并写进已存在的同 ID 歌单对象 */
      playlists.forEach(function (pl) {
        if (!pl || !pl.creatorAvatar) return;
        if (typeof rememberPlaylistAuthorAvatar === 'function') rememberPlaylistAuthorAvatar(pl.id, pl.creatorAvatar);
      });
      if (typeof persistData === 'function') persistData();
      playlists.sort(function (a, b) {
        if (a.kind === 'fav' && b.kind !== 'fav') return -1;
        if (b.kind === 'fav' && a.kind !== 'fav') return 1;
        return (b.updateTime || 0) - (a.updateTime || 0);
      });

      let avatarUrl = String(profile.avatarUrl || '');
      if (avatarUrl.indexOf('http://') === 0) avatarUrl = avatarUrl.replace('http://', 'https://');

      saveNeteaseAccountState({
        loggedIn: true,
        uid: uid,
        nickname: String(profile.nickname || '小芸音乐用户'),
        avatarUrl: avatarUrl,
        signature: String(profile.signature || ''),
        vipType: Number(profile.vipType) || 0,
        playlists: playlists,
        syncedAt: Date.now()
      });

      refreshNeteaseAccountSurfaces();
      if (!silent) toast('已同步 ' + playlists.length + ' 个小芸音乐歌单');
      return true;
    } catch (err) {
      const reason = err && err.message;
      if (!silent) {
        toast(reason === 'not_logged_in' ? '登录状态已失效，请重新登录' : '小芸音乐数据同步失败，请稍后再试');
      }
      return false;
    } finally {
      neteaseAccountSyncPromise = null;
    }
  })();

  return neteaseAccountSyncPromise;
}

/* 歌单广场右下角的纯图标同步入口 */
function handleSquareNeteaseSync(event) {
  if (event) {
    event.stopPropagation();
    if (typeof event.preventDefault === 'function') event.preventDefault();
  }
  if (!isNeteaseAccountLoggedIn()) {
    toast('请先登录小芸音乐账号');
    return;
  }
  toast('正在同步小芸音乐歌单');
  if (typeof syncNeteaseAccount === 'function') syncNeteaseAccount({ force: true });
}

/* 只对一次账号资料（头像 / 昵称 / 签名）。
   用户在小芸音乐 App 里换过头像时，灵犀这边的缓存不会自己知道，
   进「我的」或资料页时静默拉一次，避免一直显示旧头像。 */
let neteaseProfileRefreshing = false;
let neteaseProfileRefreshedAt = 0;

async function refreshNeteaseProfileQuiet() {
  if (typeof isNeteaseAccountLoggedIn === 'function' && !isNeteaseAccountLoggedIn()) return false;
  if (neteaseProfileRefreshing) return false;
  if (Date.now() - neteaseProfileRefreshedAt < 45000) return false;
  neteaseProfileRefreshing = true;
  neteaseProfileRefreshedAt = Date.now();
  try {
    const acc = await neteaseAuthedGet('/api/nuser/account/get', 9000);
    const prof = acc && acc.profile;
    if (!prof || !prof.userId) return false;
    let avatarUrl = String(prof.avatarUrl || '');
    if (avatarUrl.indexOf('http://') === 0) avatarUrl = avatarUrl.replace('http://', 'https://');
    const state = getNeteaseAccountState() || {};
    const nickname = String(prof.nickname || state.nickname || '小芸音乐用户');
    const signature = String(prof.signature || '');
    const changed = (avatarUrl && avatarUrl !== state.avatarUrl)
      || nickname !== String(state.nickname || '')
      || signature !== String(state.signature || '');
    if (!changed) return false;
    saveNeteaseAccountState(Object.assign({}, state, {
      loggedIn: true,
      uid: String(prof.userId),
      nickname: nickname,
      avatarUrl: avatarUrl || state.avatarUrl || '',
      signature: signature,
      vipType: Number(prof.vipType) || state.vipType || 0
    }));
    if (typeof refreshNeteaseAccountSurfaces === 'function') refreshNeteaseAccountSurfaces();
    return true;
  } catch (e) {
    return false;
  } finally {
    neteaseProfileRefreshing = false;
  }
}

/* 账号数据变化后统一刷新「我的」、资料页、登录弹窗与收藏/自建歌单 */
function refreshNeteaseAccountSurfaces() {
  if (typeof renderMinePage === 'function') renderMinePage();
  if (typeof hydrateMineProfileSubpage === 'function') hydrateMineProfileSubpage();
  if (typeof refreshNeteaseLoginModal === 'function') refreshNeteaseLoginModal();
  if (typeof renderPlaylistSquareContent === 'function'
      && (window._squareViewMode === 'collected' || window._squareViewMode === 'custom')) {
    renderPlaylistSquareContent();
  }
}

/* -------------------- 全屏播放页：真实统计 -------------------- */

let playerStatSongKey = '';
let playerStatToken = 0;
const playerStatCache = new Map();
const playerLikedCache = new Map();

/* -------------------- 单曲收藏数（小芸音乐播放页爱心旁那个数字） -------------------- */

/* 官方 /api/song/red/count?songId=xxx 返回这首歌被多少人收藏，countDesc 就是 App 上的 44w+ */
const playerRedCountCache = new Map();

/* 播放页徽标专用：万以上取整并显示 w+，不带小数点（区别于评论列表的 formatNeteaseCount） */
function formatPlayerStatCount(n) {
  const num = Number(n) || 0;
  if (num >= 100000000) return Math.floor(num / 100000000) + '亿+';
  if (num >= 10000) return Math.floor(num / 10000) + 'w+';
  return String(num);
}

/* 官方 countDesc 兜底文案可能带小数（如 12.3w/12.3万），统一压成整数 + 后缀 */
function normalizePlayerStatDesc(desc) {
  const s = String(desc || '').trim();
  return s.replace(/(\d+)\.\d+\s*([w万])(\+?)/gi, function (_m, whole, unit) {
    return whole + unit + '+';
  });
}

function renderPlayerFavCount(info) {
  const el = document.getElementById('playerFavCount');
  if (!el) return;
  const btn = document.getElementById('bottomHeartBtn');
  /* 硬保险：本地歌曲 / 非网易云源永远不显示红心数。
     点击收藏会触发上一首的异步红心数回调，这里必须挡住，否则会把别人的数字串到本地歌上 */
  const cur = (typeof currentPlaybackQueue !== 'undefined' && Array.isArray(currentPlaybackQueue))
    ? currentPlaybackQueue[currentIndex] : null;
  if (cur) {
    const rawId = String(cur.onlineId || cur.id || '').replace(/^online_/, '');
    const src = String(cur.source || 'netease').toLowerCase();
    const isCloudTrack = (src === 'netease' || src === '') && /^\d+$/.test(rawId);
    if (!isCloudTrack) {
      el.textContent = '';
      el.style.display = 'none';
      el.title = '';
      return;
    }
  }
  const count = Number(info && info.count) || 0;
  /* 优先用真实数字换算（播放页统一格式），官方 countDesc 只在拿不到 count 时兜底 */
  let desc = count > 0
    ? formatPlayerStatCount(count)
    : normalizePlayerStatDesc(info && info.desc);
  if (!desc || desc === '0') {
    el.textContent = '';
    el.style.display = 'none';
    el.title = '';
    return;
  }
  if (btn) btn.classList.remove('stat-empty');
  el.textContent = desc;
  el.style.display = 'inline';
  el.title = count > 0 ? '喜欢这首歌的人: ' + count : '喜欢这首歌的人';
}

async function fetchPlayerRedCount(nid) {
  const id = String(nid || '');
  if (!/^\d+$/.test(id)) return null;
  if (playerRedCountCache.has(id)) return playerRedCountCache.get(id);
  try {
    const res = await neteaseAuthedGet('/api/song/red/count?songId=' + encodeURIComponent(id), 9000);
    const d = res && res.data;
    const info = {
      count: Number(d && d.count) || 0,
      desc: String((d && d.countDesc) || '')
    };
    playerRedCountCache.set(id, info);
    if (playerRedCountCache.size > 160) {
      playerRedCountCache.delete(playerRedCountCache.keys().next().value);
    }
    return info;
  } catch (e) {
    return null;
  }
}

/* 收藏 / 取消收藏后本地先 ±1，立刻能看到变化，不必等接口 */
function bumpPlayerRedCount(nid, delta) {
  const id = String(nid || '');
  const info = playerRedCountCache.get(id);
  if (!info) return;
  const next = Math.max(0, (Number(info.count) || 0) + (delta > 0 ? 1 : -1));
  info.count = next;
  info.desc = formatPlayerStatCount(next);
  /* 播放页已经切到别的歌就只更新缓存，别把数字写到别人头上 */
  if (typeof playerStatSongKey === 'string' && playerStatSongKey.indexOf(id + '@') !== 0) return;
  renderPlayerFavCount(info);
}


/* 把小芸音乐真实红心状态落到播放页爱心：点亮代表这首歌真的在你「我喜欢的音乐」里 */
function applyNeteaseLikedState(song, liked) {
  try {
    if (song) song.isFav = liked;
    if (typeof currentPlaybackQueue !== 'undefined' && Array.isArray(currentPlaybackQueue) && song) {
      const q = currentPlaybackQueue.find(function (s) { return s && s.id === song.id; });
      if (q) q.isFav = liked;
    }
    if (typeof ALL_LIBRARY_SONGS !== 'undefined' && Array.isArray(ALL_LIBRARY_SONGS) && song) {
      const t = ALL_LIBRARY_SONGS.find(function (s) { return s && s.id === song.id; });
      if (t) t.isFav = liked;
    }
    if (typeof VINYL_ALBUMS !== 'undefined' && Array.isArray(VINYL_ALBUMS) && song) {
      const favAlb = VINYL_ALBUMS.find(function (a) { return a && a.id === 'alb_fav'; });
      if (favAlb && Array.isArray(favAlb.songs)) {
        const idx = favAlb.songs.findIndex(function (s) { return s && s.id === song.id; });
        if (liked && idx === -1) favAlb.songs.unshift(song);
        if (!liked && idx !== -1) favAlb.songs.splice(idx, 1);
      }
    }
  } catch (e) {}
  ['topHeartBtn', 'bottomHeartBtn'].forEach(function (id) {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.classList.toggle('unfav', !liked);
    btn.title = liked ? '已收藏' : '收藏';
  });
}

/* 评论数走真实 total；爱心走官方红心检查，点亮状态一定是真的 */
async function refreshPlayerRealStats(song) {
  const cmtEl = document.getElementById('playerCommentCount');
  const cmtBtn = document.getElementById('playerCommentBtn');
  if (!song) {
    if (cmtEl) {
      cmtEl.textContent = '';
      cmtEl.style.display = 'none';
    }
    if (cmtBtn) cmtBtn.classList.add('stat-empty');
    playerStatSongKey = '';
    return;
  }

  const key = String(song.onlineId || song.id || '') + '@' + String(song.title || '') + '|' + String(song.artist || '');
  if (key === playerStatSongKey) return;
  playerStatSongKey = key;
  const token = ++playerStatToken;

  const favEl = document.getElementById('playerFavCount');
  const favBtn = document.getElementById('bottomHeartBtn');

  /* 本地歌曲原设定原样保留：补全形态爱心（stat-empty）、无数字、评论按钮隐藏，其余状态一律不动 */
  if (song.isLocal) {
    if (favEl) {
      favEl.textContent = '';
      favEl.style.display = 'none';
      favEl.title = '';
    }
    if (favBtn) favBtn.classList.add('stat-empty');
    if (cmtEl) {
      cmtEl.textContent = '';
      cmtEl.style.display = 'none';
    }
    if (cmtBtn) cmtBtn.classList.add('stat-empty');
    return;
  }

  /* 在线歌：爱心与评论按钮固定在原位永不隐藏（本地音乐除外），加载期间保留上一首的数字，数据到齐后一次性直接替换 */
  if (favBtn) favBtn.classList.remove('stat-empty');
  if (cmtBtn) cmtBtn.classList.remove('stat-empty');

  const applyTotal = function (total) {
    if (token !== playerStatToken) return;
    if (!cmtEl) return;
    const num = Number(total) || 0;
    if (num > 0) {
      cmtEl.textContent = formatPlayerStatCount(num);
      cmtEl.style.display = 'inline';
    } else {
      cmtEl.textContent = '';
      cmtEl.style.display = 'none';
    }
  };

  const cachedTotal = playerStatCache.has(key) ? playerStatCache.get(key) : null;

  let nid = '';
  const rawId = String(song.onlineId || song.id || '').replace(/^online_/, '');
  const src = String(song.source || 'netease').toLowerCase();
  if ((src === 'netease' || src === '') && /^\d+$/.test(rawId)) nid = rawId;
  if (!nid && typeof resolveNeteaseSongIdForComment === 'function') {
    try {
      const resolved = await resolveNeteaseSongIdForComment(song);
      if (resolved) nid = String(resolved);
    } catch (e) {}
  }
  if (!nid || !/^\d+$/.test(nid)) return;

  /* 收藏数是这首歌被多少人喜欢，跟着当前歌曲走，不能复用上一首；三路并行拉取，到齐后一次性上屏 */
  const favInfoTask = fetchPlayerRedCount(nid);

  const likedTask = (async function () {
    if (!(typeof isNeteaseAccountLoggedIn === 'function' && isNeteaseAccountLoggedIn())) return undefined;
    try {
      let liked;
      if (playerLikedCache.has(nid)) {
        liked = playerLikedCache.get(nid);
      } else {
        const res = await neteaseWeapi('/song/like/check', { trackIds: '[' + nid + ']' }, 9000);
        liked = !!(res && Array.isArray(res.ids) && res.ids.some(function (x) { return String(x) === String(nid); }));
        playerLikedCache.set(nid, liked);
        if (playerLikedCache.size > 200) {
          playerLikedCache.delete(playerLikedCache.keys().next().value);
        }
      }
      return liked;
    } catch (e) {
      return undefined;
    }
  })();

  const totalTask = (cachedTotal !== null)
    ? Promise.resolve(cachedTotal)
    : (async function () {
        try {
          const data = await neteaseAuthedGet('/api/v1/resource/comments/R_SO_4_' + nid + '?limit=1&offset=0', 9000);
          const total = Number(data && data.total) || 0;
          playerStatCache.set(key, total);
          if (playerStatCache.size > 120) {
            const firstKey = playerStatCache.keys().next().value;
            playerStatCache.delete(firstKey);
          }
          return total;
        } catch (e) {
          return null;
        }
      })();

  /* 三路结果全部到齐后同一帧一次性直接替换上一首的爱心与评论，加载期间绝不出现中间形态 */
  try {
    const favInfo = await favInfoTask;
    const liked = await likedTask;
    const total = await totalTask;
    if (token !== playerStatToken) return;
    renderPlayerFavCount(favInfo);
    if (liked !== undefined) applyNeteaseLikedState(song, liked);
    if (total !== null && total !== undefined) applyTotal(total);
  } catch (e) {}
}

/* -------------------- 登录与退出 -------------------- */

function startNeteaseLogin() {
  if (!isNeteaseLoginSupported()) {
    toast('网页版暂不支持小芸音乐登录，请在 Android 客户端使用');
    return;
  }
  try {
    window.AndroidBridge.openNeteaseLogin();
  } catch (e) {
    toast('无法打开小芸音乐登录页');
  }
}

window.__onNeteaseLoginState = function (success) {
  if (typeof closeNeteaseLoginModal === 'function') closeNeteaseLoginModal();
  if (!success) {
    toast('尚未完成登录');
    return;
  }
  toast('登录成功，正在同步小芸音乐歌单');
  syncNeteaseAccount({ force: true });
};

function logoutNeteaseAccount() {
  const doLogout = function () {
    clearNeteaseCookieSilently();
    saveNeteaseAccountState(getDefaultNeteaseAccountState());
    refreshNeteaseAccountSurfaces();
    toast('已退出小芸音乐账号');
  };
  if (typeof showUniversalConfirm === 'function') {
    showUniversalConfirm('退出小芸音乐账号', '退出后云端歌单将不再显示，本地歌单与听歌记录不受影响。', doLogout, '退出登录');
  } else {
    doLogout();
  }
}

/* -------------------- 登录弹窗状态 -------------------- */

function refreshNeteaseLoginModal() {
  const descEl = document.getElementById('neteaseModalDesc');
  const secondaryBtn = document.getElementById('neteaseModalSecondaryBtn');
  const primaryBtn = document.getElementById('neteaseModalPrimaryBtn');
  const state = getNeteaseAccountState();
  const loggedIn = isNeteaseAccountLoggedIn();
  const supported = isNeteaseLoginSupported();

  if (descEl) {
    if (!supported) {
      descEl.textContent = '登录功能仅支持在Android客户端使用。';
    } else if (loggedIn && state.loggedIn) {
      const name = state.nickname || state.uid;
      const count = Array.isArray(state.playlists) ? state.playlists.length : 0;
      descEl.textContent = count > 0
        ? '当前已登录「' + name + '」，共' + count + '个云端歌单。'
        : '当前已登录「' + name + '」，可随时同步云端歌单。';
    } else if (loggedIn) {
      descEl.textContent = '账号已连接，正在同步个人资料。';
    } else {
      descEl.textContent = '登录后可同步云端歌单与喜欢列表。';
    }
  }

  if (secondaryBtn) {
    if (!supported) {
      secondaryBtn.style.display = 'none';
    } else {
      secondaryBtn.style.display = 'flex';
      secondaryBtn.textContent = loggedIn ? '退出登录' : '取消';
    }
  }

  if (primaryBtn) {
    primaryBtn.classList.add('modern-pill-primary');
    if (!supported) {
      primaryBtn.textContent = '知道了';
    } else if (loggedIn) {
      primaryBtn.textContent = '同步歌单';
    } else {
      primaryBtn.textContent = '去登录';
    }
  }
}

function handleNeteaseModalSecondary() {
  if (typeof closeNeteaseLoginModal === 'function') closeNeteaseLoginModal();
  if (isNeteaseLoginSupported() && isNeteaseAccountLoggedIn()) {
    logoutNeteaseAccount();
  }
}

function handleNeteaseModalPrimary() {
  if (!isNeteaseLoginSupported()) {
    if (typeof closeNeteaseLoginModal === 'function') closeNeteaseLoginModal();
    return;
  }
  if (isNeteaseAccountLoggedIn()) {
    if (typeof closeNeteaseLoginModal === 'function') closeNeteaseLoginModal();
    syncNeteaseAccount({ force: true });
  } else {
    startNeteaseLogin();
  }
}

/* -------------------- 云端歌单元数据（供歌单详情复用） -------------------- */

function findNeteasePlaylistMetaById(playlistId) {
  const pid = String(playlistId);
  const state = getNeteaseAccountState();
  const cloud = (state && Array.isArray(state.playlists)) ? state.playlists : [];
  const hit = cloud.find(function (p) { return p && String(p.id) === pid; });
  if (hit) {
    return {
      id: pid,
      name: hit.name,
      cover: hit.cover,
      creator: hit.creator,
      desc: '',
      playCount: hit.playCount || 0,
      playCountText: (hit.playCount > 0 && typeof formatNeteasePlayCount === 'function')
        ? formatNeteasePlayCount(hit.playCount) : '',
      trackCount: hit.trackCount || 0,
      subscribedCount: 0,
      commentCount: 0,
      shareCount: 0,
      tags: '',
      seed: ''
    };
  }
  if (typeof currentNeteasePlaylists !== 'undefined' && Array.isArray(currentNeteasePlaylists)) {
    return currentNeteasePlaylists.find(function (p) { return p && String(p.id) === pid; }) || null;
  }
  return null;
}

function openNeteaseCloudPlaylist(playlistId) {
  if (typeof openNeteaseOnlinePlaylistDetail !== 'function') {
    toast('歌单加载失败');
    return;
  }
  openNeteaseOnlinePlaylistDetail(String(playlistId));
}

/* -------------------- 曲库 小芸音乐歌单 视图 -------------------- */

function getNeteaseCloudPlaylists() {
  const state = getNeteaseAccountState();
  return (state && Array.isArray(state.playlists)) ? state.playlists : [];
}

/* -------------------- 启动时静默同步 -------------------- */

(function initNeteaseAccountAutoSync() {
  const run = function () {
    if (!isNeteaseLoginSupported()) return;
    if (!isNeteaseAccountLoggedIn()) return;
    const state = getNeteaseAccountState();
    const lastSynced = Number(state.syncedAt) || 0;
    if (Date.now() - lastSynced < NETEASE_ACCOUNT_SYNC_TTL_MS) return;
    syncNeteaseAccount({ silent: true });
  };
  const schedule = function () { setTimeout(run, 2600); };
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    schedule();
  } else {
    window.addEventListener('load', schedule);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') run();
  });
})();
