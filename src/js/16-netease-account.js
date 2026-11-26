/* ==================== 网易云账号与云端歌单（登录 / 资料 / 云端歌单同步） ==================== */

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
  if (cover) cover = cover.split('?')[0] + '?param=200y200';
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
    creator: (raw.creator && raw.creator.nickname) ? String(raw.creator.nickname) : '网易云音乐',
    updateTime: Number(raw.updateTime) || 0
  };
}

/* -------------------- 账号资料与云端歌单同步 -------------------- */

async function syncNeteaseAccount(options) {
  const opts = options || {};
  const silent = !!opts.silent;
  if (!isNeteaseLoginSupported()) {
    if (!silent) toast('网易云账号登录仅支持 Android 客户端');
    return false;
  }
  if (!hasNeteaseLoginCookie()) {
    if (!silent) toast('请先登录网易云账号');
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
        nickname: String(profile.nickname || '网易云用户'),
        avatarUrl: avatarUrl,
        signature: String(profile.signature || ''),
        vipType: Number(profile.vipType) || 0,
        playlists: playlists,
        syncedAt: Date.now()
      });

      if (typeof refreshNeteaseLoginModal === 'function') refreshNeteaseLoginModal();
      if (window._squareViewMode === 'cloud' && typeof renderPlaylistSquareContent === 'function') {
        renderPlaylistSquareContent();
      }
      if (!silent) toast('已同步 ' + playlists.length + ' 个网易云歌单');
      return true;
    } catch (err) {
      const reason = err && err.message;
      if (!silent) {
        toast(reason === 'not_logged_in' ? '登录状态已失效，请重新登录' : '网易云数据同步失败，请稍后再试');
      }
      return false;
    } finally {
      neteaseAccountSyncPromise = null;
    }
  })();

  return neteaseAccountSyncPromise;
}

/* -------------------- 登录与退出 -------------------- */

function startNeteaseLogin() {
  if (!isNeteaseLoginSupported()) {
    toast('网页版暂不支持网易云登录，请在 Android 客户端使用');
    return;
  }
  try {
    window.AndroidBridge.openNeteaseLogin();
  } catch (e) {
    toast('无法打开网易云登录页');
  }
}

window.__onNeteaseLoginState = function (success) {
  if (typeof closeNeteaseLoginModal === 'function') closeNeteaseLoginModal();
  if (!success) {
    toast('尚未完成登录');
    return;
  }
  toast('登录成功，正在同步网易云歌单');
  syncNeteaseAccount({ force: true });
};

function logoutNeteaseAccount() {
  const doLogout = function () {
    clearNeteaseCookieSilently();
    saveNeteaseAccountState(getDefaultNeteaseAccountState());
    if (typeof hydrateMineProfileSubpage === 'function') hydrateMineProfileSubpage();
    refreshNeteaseLoginModal();
    if (window._squareViewMode === 'cloud' && typeof renderPlaylistSquareContent === 'function') {
      renderPlaylistSquareContent();
    }
    toast('已退出网易云账号');
  };
  if (typeof showUniversalConfirm === 'function') {
    showUniversalConfirm('退出网易云账号', '退出后云端歌单将不再显示，本地歌单与听歌记录不受影响。', doLogout, '退出登录');
  } else {
    doLogout();
  }
}

/* -------------------- 登录弹窗状态 -------------------- */

function refreshNeteaseLoginModal() {
  const statusEl = document.getElementById('neteaseModalStatusText');
  const hintEl = document.getElementById('neteaseModalHint');
  const primaryBtn = document.getElementById('neteaseModalPrimaryBtn');
  const logoutBtn = document.getElementById('neteaseModalLogoutBtn');
  const state = getNeteaseAccountState();
  const loggedIn = isNeteaseAccountLoggedIn();

  if (statusEl) {
    if (loggedIn && state.loggedIn) {
      statusEl.textContent = '当前已连接：' + (state.nickname || state.uid);
    } else if (loggedIn) {
      statusEl.textContent = '当前状态：登录凭证已存在，正在同步资料';
    } else {
      statusEl.textContent = '当前状态：未登录';
    }
  }
  if (hintEl) {
    if (!isNeteaseLoginSupported()) {
      hintEl.textContent = '网易云登录需在 Android 客户端内完成，网页版仅支持浏览公开歌单。';
    } else if (loggedIn) {
      hintEl.textContent = state.playlists && state.playlists.length
        ? '已同步 ' + state.playlists.length + ' 个云端歌单，可在曲库的网易云歌单中查看。'
        : '登录完成，点按同步即可拉取云端歌单。';
    } else {
      hintEl.textContent = '在应用内完成网易云网页登录后，可同步云端歌单与我喜欢的音乐。';
    }
  }
  if (primaryBtn) {
    if (!isNeteaseLoginSupported()) {
      primaryBtn.textContent = '仅客户端可用';
      primaryBtn.classList.remove('modern-pill-primary');
    } else if (loggedIn) {
      primaryBtn.textContent = '同步歌单';
      primaryBtn.classList.add('modern-pill-primary');
    } else {
      primaryBtn.textContent = '去登录';
      primaryBtn.classList.add('modern-pill-primary');
    }
  }
  if (logoutBtn) {
    logoutBtn.style.display = loggedIn ? 'flex' : 'none';
  }
}

function handleNeteaseModalPrimary() {
  if (!isNeteaseLoginSupported()) {
    toast('网页版暂不支持网易云登录，请在 Android 客户端使用');
    return;
  }
  if (isNeteaseAccountLoggedIn()) {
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

/* -------------------- 曲库 网易云歌单 视图 -------------------- */

function getNeteaseCloudPlaylists() {
  const state = getNeteaseAccountState();
  return (state && Array.isArray(state.playlists)) ? state.playlists : [];
}

function renderNeteaseCloudPlaylistGrid(container) {
  if (!container) return;
  const loggedIn = isNeteaseAccountLoggedIn();
  const playlists = getNeteaseCloudPlaylists();

  if (!loggedIn) {
    window._squareItemsCache = [];
    container.innerHTML = (typeof renderEmptyStateHtml === 'function')
      ? renderEmptyStateHtml('登录网易云后可同步云端歌单')
      : '<div class="square-empty-state">登录网易云后可同步云端歌单</div>';
    const wrap = document.createElement('div');
    wrap.className = 'netease-cloud-login-wrap';
    wrap.innerHTML = '<button type="button" class="netease-cloud-login-btn ripple-btn" onclick="startNeteaseLogin()">登录网易云</button>';
    container.appendChild(wrap);
    return;
  }

  if (playlists.length === 0) {
    window._squareItemsCache = [];
    container.innerHTML = (typeof renderEmptyStateHtml === 'function')
      ? renderEmptyStateHtml(neteaseAccountSyncPromise ? '正在同步云端歌单' : '暂未获取到云端歌单')
      : '<div class="square-empty-state">暂未获取到云端歌单</div>';
    const wrap = document.createElement('div');
    wrap.className = 'netease-cloud-login-wrap';
    wrap.innerHTML = '<button type="button" class="netease-cloud-login-btn ripple-btn" onclick="syncNeteaseAccount({ force: true })">重新同步</button>';
    container.appendChild(wrap);
    if (!neteaseAccountSyncPromise) syncNeteaseAccount({ silent: true });
    return;
  }

  window._squareItemsCache = playlists.map(function (pl) {
    return {
      action: function () { openNeteaseCloudPlaylist(pl.id); }
    };
  });

  container.innerHTML = `
    <div class="netease-cloud-toolbar">
      <button type="button" class="netease-cloud-tool-btn ripple-btn" onclick="openNeteaseCreatePlaylistModal()">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        <span>新建歌单</span>
      </button>
      <button type="button" class="netease-cloud-tool-btn ripple-btn" onclick="syncNeteaseAccount({ force: true })">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><polyline points="21 4 21 9 16 9"/></svg>
        <span>同步</span>
      </button>
    </div>
  ` + playlists.map(function (pl, idx) {
    const subLine = (pl.kind === 'collected' && pl.creator)
      ? (pl.trackCount + '首 - ' + pl.creator)
      : (pl.trackCount + '首');
    return `
      <div class="square-card" onclick="handleSquareCardClick(${idx})">
        <div class="square-cover-wrap">
          ${pl.cover ? `<img src="${escapeHtml(pl.cover)}" class="square-cover" alt="" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">` : ''}
          <div class="square-cover-fallback" style="display:${pl.cover ? 'none' : 'flex'};">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12c0-1.7.7-3.2 1.8-4.2"/><path d="M18 12c0 1.7-.7 3.2-1.8 4.2"/></svg>
          </div>
        </div>
        <div class="square-card-info">
          <div class="square-card-title">${escapeHtml(pl.name)}</div>
          <div class="square-card-author">${escapeHtml(subLine)}</div>
        </div>
      </div>
    `;
  }).join('');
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
