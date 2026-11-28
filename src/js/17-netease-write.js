/* ==================== 小芸音乐双向同步（歌单 / 收藏 / 评论 / 资料） ==================== */

/*
 * 读走 16-netease-account.js 的匿名 GET 通道；
 * 写统一走原生 weapi 加密通道（AndroidBridge.neteaseWeapiAsync），
 * 因此这里的每一次调用都会真实落到小芸音乐账号上。
 */

const NETEASE_WRITE_TIMEOUT = 12000;
let neteaseWeapiSeq = 0;
const pendingNeteaseWeapiCallbacks = new Map();

/* 我的「喜欢」曲目（本地镜像，登录后从「我喜欢的音乐」歌单初始化） */
const neteaseLikedTrackIds = new Set();

/* -------------------- weapi 通道 -------------------- */

function isNeteaseWriteSupported() {
  return !!(window.AndroidBridge && typeof window.AndroidBridge.neteaseWeapiAsync === 'function');
}

window.__onNeteaseWeapiCallback = function (callbackId, result) {
  const pending = pendingNeteaseWeapiCallbacks.get(callbackId);
  if (!pending) return;
  pendingNeteaseWeapiCallbacks.delete(callbackId);
  if (pending.timer) clearTimeout(pending.timer);

  if (!result || !result.ok) {
    const err = new Error((result && result.error) || ('http_' + (result ? result.status : 'fail')));
    pending.reject(err);
    return;
  }
  let data = {};
  try {
    data = typeof result.data === 'string' ? JSON.parse(result.data) : (result.data || {});
  } catch (e) {
    data = {};
  }
  pending.resolve(data);
};

function neteaseWeapi(path, data, timeoutMs) {
  if (!isNeteaseWriteSupported()) return Promise.reject(new Error('unsupported'));
  const t = timeoutMs || NETEASE_WRITE_TIMEOUT;
  return new Promise(function (resolve, reject) {
    const callbackId = 'nw_' + (++neteaseWeapiSeq) + '_' + Date.now();
    const timer = setTimeout(function () {
      if (pendingNeteaseWeapiCallbacks.has(callbackId)) {
        pendingNeteaseWeapiCallbacks.delete(callbackId);
        reject(new Error('timeout'));
      }
    }, t + 3000);
    pendingNeteaseWeapiCallbacks.set(callbackId, { resolve: resolve, reject: reject, timer: timer });
    try {
      window.AndroidBridge.neteaseWeapiAsync(String(path), JSON.stringify(data || {}), t, callbackId);
    } catch (e) {
      clearTimeout(timer);
      pendingNeteaseWeapiCallbacks.delete(callbackId);
      reject(e);
    }
  });
}

function neteaseWriteGuard() {
  if (!isNeteaseWriteSupported()) {
    toast('网页版暂不支持小芸音乐写操作，请在客户端使用');
    return false;
  }
  if (typeof isNeteaseAccountLoggedIn === 'function' && !isNeteaseAccountLoggedIn()) {
    toast('请先登录小芸音乐账号');
    return false;
  }
  return true;
}

/* 小芸音乐错误码里能直接当作人话给用户看的，优先用服务端原文（例如「昵称不符合规范」） */
function pickServerMessage(source) {
  const raw = source && (source.message || source.msg || source.error || source.tip);
  const text = String(raw || '').trim();
  if (!text) return '';
  if (text.length > 60) return '';
  if (!/[\u4e00-\u9fa5]/.test(text)) return '';
  return text;
}

function neteaseErrorText(err) {
  const msg = String((err && err.message) || '');
  const server = pickServerMessage(err) || String((err && err.serverMessage) || '').trim();
  if (msg === 'unsupported') return '当前环境不支持小芸音乐写操作';
  if (msg === 'not_logged_in' || msg === 'http_401' || msg === 'code_301' || msg === 'code_401') {
    return '小芸音乐登录状态已失效，请重新登录';
  }
  if (msg === 'code_250') return '登录凭证过期，请重新登录';
  if (msg === 'reply_unsupported') return '这条评论暂时无法回复，已撤回避免留下无关评论';
  if (msg === 'comment_not_created') return '评论未成功提交，请稍后再试';
  if (msg === 'timeout') return '网络超时，请稍后再试';
  /* 服务端给了中文原因就原样转达，这是「七天内只能改一次」「昵称不符合规范」这类提示的唯一可靠来源 */
  if (server && /[\u4e00-\u9fa5]/.test(server) && server.length <= 60) return server;
  if (msg === 'code_502') return '操作过于频繁，请稍后再试';
  if (msg === 'bad_response') return '小芸音乐返回内容异常，请稍后再试';
  return '小芸音乐未确认本次操作，请稍后再试';
}

async function neteaseWeapiExpectOk(path, data, timeoutMs) {
  const res = await neteaseWeapi(path, data, timeoutMs);
  if (!res || typeof res.code === 'undefined') throw new Error('bad_response');
  if (res.code !== 200) {
    const err = new Error('code_' + res.code);
    err.code = res.code;
    err.serverMessage = pickServerMessage(res);
    throw err;
  }
  return res;
}

/* -------------------- 曲目 ID 解析 -------------------- */

async function resolveNeteaseTrackIdForSong(song) {
  if (!song) return '';
  if (song.onlineId) return String(song.onlineId);
  if (song.neteaseId) return String(song.neteaseId);
  const direct = String(song.id || '').match(/^online_(\d+)$/);
  if (direct) return direct[1];
  if (typeof resolveNeteaseSongIdForComment === 'function') {
    try {
      const nid = await resolveNeteaseSongIdForComment(song);
      if (nid) return String(nid);
    } catch (e) {}
  }
  return '';
}

async function resolveNeteaseTrackIdsForSongs(songs) {
  const ids = [];
  const list = Array.isArray(songs) ? songs : [];
  for (let i = 0; i < list.length; i++) {
    const id = await resolveNeteaseTrackIdForSong(list[i]);
    if (id && ids.indexOf(id) === -1) ids.push(id);
  }
  return ids;
}

/* -------------------- 歌单读写 -------------------- */

async function neteaseCreatePlaylistRemote(name) {
  const res = await neteaseWeapiExpectOk('/playlist/create', {
    name: String(name),
    privacy: '0',
    type: 'NORMAL'
  });
  const pid = res.id || (res.playlist && res.playlist.id) || (res.result && res.result.id) || '';
  if (!pid) throw new Error('no_playlist_id');
  return String(pid);
}

async function neteaseRenamePlaylistRemote(pid, name) {
  await neteaseWeapiExpectOk('/playlist/update/name', { id: String(pid), name: String(name) });
}

async function neteaseUpdatePlaylistDescRemote(pid, desc) {
  await neteaseWeapiExpectOk('/playlist/desc/update', { id: String(pid), desc: String(desc || '') });
}

async function neteaseDeletePlaylistRemote(pid) {
  await neteaseWeapiExpectOk('/playlist/remove', { ids: JSON.stringify([Number(pid)]) });
}

async function neteaseManipulateTracks(pid, op, trackIds) {
  const ids = (trackIds || []).filter(Boolean).map(function (v) { return Number(v); }).filter(function (n) { return n > 0; });
  if (!pid || ids.length === 0) return 0;
  let handled = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    await neteaseWeapiExpectOk('/playlist/manipulate/tracks', {
      op: op,
      pid: String(pid),
      trackIds: JSON.stringify(chunk),
      imme: 'true'
    }, 20000);
    handled += chunk.length;
  }
  return handled;
}

async function neteaseSubscribePlaylistRemote(pid, subscribe) {
  await neteaseWeapiExpectOk('/playlist/subscribe', {
    id: String(pid),
    t: subscribe ? 1 : -1
  });
}

function invalidateNeteasePlaylistCache(pid) {
  try {
    if (typeof neteasePlaylistCacheMap !== 'undefined' && neteasePlaylistCacheMap.delete) {
      neteasePlaylistCacheMap.delete(String(pid));
    }
  } catch (e) {}
}

function refreshNeteaseCloudPlaylistsSoon() {
  if (typeof syncNeteaseAccount === 'function' && isNeteaseAccountLoggedIn()) {
    setTimeout(function () { syncNeteaseAccount({ silent: true, force: true }); }, 400);
  }
}

function findNeteaseCloudMetaById(pid) {
  const state = typeof getNeteaseAccountState === 'function' ? getNeteaseAccountState() : null;
  const list = (state && Array.isArray(state.playlists)) ? state.playlists : [];
  return list.find(function (p) { return p && String(p.id) === String(pid); }) || null;
}

function isNeteasePlaylistMine(alb) {
  if (!alb || !alb.isOnlineNetease || !alb.neteaseId) return false;
  if (typeof isNeteaseAccountLoggedIn === 'function' && !isNeteaseAccountLoggedIn()) return false;
  const meta = findNeteaseCloudMetaById(alb.neteaseId);
  if (!meta) return false;
  return meta.kind === 'created' || meta.kind === 'fav';
}

/* -------------------- 歌曲收藏（我喜欢的音乐） -------------------- */

async function seedNeteaseLikedTrackIds() {
  const state = typeof getNeteaseAccountState === 'function' ? getNeteaseAccountState() : null;
  const list = (state && Array.isArray(state.playlists)) ? state.playlists : [];
  const fav = list.find(function (p) { return p && p.kind === 'fav'; });
  if (!fav) return;
  try {
    const res = await universalFetch('https://music.163.com/api/v6/playlist/detail?id=' + fav.id + '&n=1000&s=0', { timeout: 9000 });
    if (!res || !res.ok) return;
    const data = JSON.parse(await res.text());
    const pl = data && data.playlist;
    if (!pl) return;
    neteaseLikedTrackIds.clear();
    (pl.trackIds || []).forEach(function (t) {
      if (t && t.id) neteaseLikedTrackIds.add(String(t.id));
    });
  } catch (e) {}
}

function isNeteaseTrackLiked(song) {
  const id = song && (song.onlineId || song.neteaseId);
  if (!id) return false;
  return neteaseLikedTrackIds.has(String(id));
}

async function neteaseSetSongLikedRemote(trackId, liked) {
  await neteaseWeapiExpectOk('/song/like', {
    trackId: String(trackId),
    like: liked ? 'true' : 'false',
    time: Math.floor(Date.now() / 1000)
  });
}

async function syncFavToNetease(song, liked, opts) {
  if (!isNeteaseWriteSupported() || !isNeteaseAccountLoggedIn()) return;
  const trackId = await resolveNeteaseTrackIdForSong(song);
  if (!trackId) return;
  try {
    await neteaseSetSongLikedRemote(trackId, liked);
    if (liked) neteaseLikedTrackIds.add(String(trackId));
    else neteaseLikedTrackIds.delete(String(trackId));
    /* 让播放页爱心缓存与真实写入保持一致，避免下次切歌又闪回旧状态 */
    try {
      if (typeof playerLikedCache !== 'undefined' && playerLikedCache && typeof playerLikedCache.set === 'function') {
        playerLikedCache.set(String(trackId), !!liked);
      }
    } catch (e) {}
    /* 点击爱心只切换红心状态，不本地改动收藏数显示（数字以服务端为准） */
    if (!(opts && opts.silent)) {
      toast(liked ? '已同步收藏到小芸音乐「我喜欢的音乐」' : '已取消小芸音乐收藏');
    }
    invalidateNeteasePlaylistCache(getNeteaseFavPlaylistId());
    refreshNeteaseCloudPlaylistsSoon();
    return true;
  } catch (err) {
    toast(neteaseErrorText(err));
    return false;
  }
}

/* 收藏动作可能被快速连点，按歌曲串成队列，保证最后一次操作是最终状态 */
const favSyncChain = new Map();

function syncFavToNeteaseQueued(song, liked, opts) {
  const key = String((song && (song.onlineId || song.neteaseId || song.id)) || '');
  if (!key) return Promise.resolve();
  const prev = favSyncChain.get(key) || Promise.resolve();
  const run = prev
    .then(function () { return syncFavToNetease(song, liked, opts); })
    .catch(function () {})
    .then(function () {
      if (favSyncChain.get(key) === run) favSyncChain.delete(key);
    });
  favSyncChain.set(key, run);
  return run;
}

/* -------------------- 我喜欢的音乐：本地与小芸音乐双向对齐 -------------------- */

const FAV_RECONCILE_TTL = 4 * 60 * 1000;
const FAV_RECONCILE_PUSH_LIMIT = 80;
const FAV_RECONCILE_PUSH_GAP = 620;
let favReconcilePromise = null;
let favReconcileAt = 0;
let favReconcileQuiet = false;

function buildLibrarySongFromNeteaseTrack(t) {
  if (!t || !t.id) return null;
  const artists = t.ar || t.artists || [];
  let cover = (t.al && t.al.picUrl) || (t.album && t.album.picUrl) || '';
  if (cover.indexOf('http://') === 0) cover = cover.replace('http://', 'https://');
  return {
    id: 'online_' + t.id,
    onlineId: String(t.id),
    source: 'netease',
    title: t.name || '未知歌曲',
    artist: artists.map(function (a) { return a && a.name; }).filter(Boolean).join(' / ') || '未知歌手',
    album: (t.al && t.al.name) || (t.album && t.album.name) || '',
    duration: Math.round((Number(t.dt || t.duration) || 0) / 1000),
    fileUrl: '',
    urlFetchedAt: 0,
    cover: cover,
    pic_id: String(t.id),
    lyric_id: String(t.id),
    isFav: true
  };
}

/* 拉「我喜欢的音乐」整张歌单，同时拿到 id 列表与完整元数据 */
async function fetchNeteaseFavSnapshot() {
  const favId = getNeteaseFavPlaylistId();
  if (!favId) return null;
  const data = await neteaseAuthedGet('/api/v6/playlist/detail?id=' + favId + '&n=1000&s=0', 14000);
  const pl = data && data.playlist;
  if (!pl) return null;
  const ids = (pl.trackIds || []).map(function (t) { return String(t && t.id); }).filter(Boolean);
  return { ids: ids, tracks: Array.isArray(pl.tracks) ? pl.tracks : [] };
}

/* 打开「我喜欢的音乐」/登录后调用：云端有的补进本地，本地有的推到云端 */
async function reconcileNeteaseFavorites() {
  if (!isNeteaseAccountLoggedIn() || !isNeteaseWriteSupported()) return;
  if (favReconcilePromise) return favReconcilePromise;
  if (Date.now() - favReconcileAt < FAV_RECONCILE_TTL) return;

  favReconcilePromise = (async function () {
    let snapshot = null;
    try {
      snapshot = await fetchNeteaseFavSnapshot();
    } catch (e) {
      return;
    }
    if (!snapshot) return;
    favReconcileAt = Date.now();

    const remoteIds = new Set(snapshot.ids);
    snapshot.ids.forEach(function (id) { neteaseLikedTrackIds.add(id); });

    /* 1) 云端 → 本地：红心里本地没有的歌补进来，已有的点亮 isFav */
    const favAlb = (typeof VINYL_ALBUMS !== 'undefined' && Array.isArray(VINYL_ALBUMS))
      ? (VINYL_ALBUMS.find(function (a) { return a && a.id === 'alb_fav'; }) || VINYL_ALBUMS[1])
      : null;
    let added = 0;
    if (favAlb && typeof ALL_LIBRARY_SONGS !== 'undefined' && Array.isArray(ALL_LIBRARY_SONGS)) {
      snapshot.tracks.forEach(function (t) {
        const nid = String(t && t.id);
        if (!nid) return;
        let local = ALL_LIBRARY_SONGS.find(function (s) {
          return s && ((s.onlineId && String(s.onlineId) === nid) || s.id === 'online_' + nid);
        });
        if (!local) {
          local = buildLibrarySongFromNeteaseTrack(t);
          if (!local) return;
          ALL_LIBRARY_SONGS.unshift(local);
          added++;
        }
        local.isFav = true;
        if (favAlb.songs && !favAlb.songs.some(function (s) { return s && s.id === local.id; })) {
          favAlb.songs.unshift(local);
        }
      });
    }

    /* 2) 本地 → 云端：本地收藏里小芸音乐还没有的，按序补上去（限速，避免写接口风控） */
    const toPush = (typeof ALL_LIBRARY_SONGS !== 'undefined' && Array.isArray(ALL_LIBRARY_SONGS))
      ? ALL_LIBRARY_SONGS.filter(function (s) {
          return s && s.isFav && String(s.source || 'netease') === 'netease' && s.onlineId && !remoteIds.has(String(s.onlineId));
        }).slice(0, FAV_RECONCILE_PUSH_LIMIT)
      : [];

    if (added > 0 && typeof persistData === 'function') {
      try { persistData(); } catch (e) {}
    }
    if (toPush.length === 0) return;

    if (!favReconcileQuiet && typeof toast === 'function') {
      toast('正在把本地收藏同步到小芸音乐（' + toPush.length + ' 首）');
    }
    let pushed = 0;
    for (let i = 0; i < toPush.length; i++) {
      const song = toPush[i];
      try {
        await neteaseSetSongLikedRemote(String(song.onlineId), true);
        neteaseLikedTrackIds.add(String(song.onlineId));
        remoteIds.add(String(song.onlineId));
        pushed++;
      } catch (e) {}
      if (i < toPush.length - 1) {
        await new Promise(function (r) { setTimeout(r, FAV_RECONCILE_PUSH_GAP); });
      }
    }
    if (pushed > 0) {
      invalidateNeteasePlaylistCache(getNeteaseFavPlaylistId());
      refreshNeteaseCloudPlaylistsSoon();
      if (!favReconcileQuiet && typeof toast === 'function') {
        toast('已把 ' + pushed + ' 首本地收藏同步到小芸音乐');
      }
    }
  })();

  try {
    await favReconcilePromise;
  } finally {
    favReconcilePromise = null;
  }
}

function getNeteaseFavPlaylistId() {
  const state = typeof getNeteaseAccountState === 'function' ? getNeteaseAccountState() : null;
  const list = (state && Array.isArray(state.playlists)) ? state.playlists : [];
  const fav = list.find(function (p) { return p && p.kind === 'fav'; });
  return fav ? String(fav.id) : '';
}

/* -------------------- 歌单弹窗（新建 / 编辑） -------------------- */

let neteasePlaylistModalState = { mode: 'create', pid: '' };

function openNeteaseCreatePlaylistModal() {
  if (!neteaseWriteGuard()) return;
  neteasePlaylistModalState = { mode: 'create', pid: '' };
  const titleEl = document.getElementById('neteasePlaylistModalTitle');
  const nameEl = document.getElementById('neteasePlaylistNameInput');
  const descEl = document.getElementById('neteasePlaylistDescInput');
  if (titleEl) titleEl.textContent = '新建小芸音乐歌单';
  if (nameEl) nameEl.value = '';
  if (descEl) { descEl.value = ''; descEl.style.display = ''; }
  const modal = document.getElementById('neteasePlaylistModal');
  if (modal) modal.classList.add('active');
  if (nameEl) setTimeout(function () { try { nameEl.focus(); } catch (e) {} }, 80);
}

function openNeteaseEditPlaylistModal(pid, name, desc) {
  if (!neteaseWriteGuard()) return;
  neteasePlaylistModalState = { mode: 'edit', pid: String(pid || '') };
  const titleEl = document.getElementById('neteasePlaylistModalTitle');
  const nameEl = document.getElementById('neteasePlaylistNameInput');
  const descEl = document.getElementById('neteasePlaylistDescInput');
  if (titleEl) titleEl.textContent = '编辑歌单信息';
  if (nameEl) nameEl.value = name || '';
  if (descEl) { descEl.value = desc || ''; descEl.style.display = ''; }
  const modal = document.getElementById('neteasePlaylistModal');
  if (modal) modal.classList.add('active');
  if (nameEl) setTimeout(function () { try { nameEl.focus(); } catch (e) {} }, 80);
}

function closeNeteasePlaylistModal(e) {
  const modal = document.getElementById('neteasePlaylistModal');
  if (!modal) return;
  if (e && e.target !== modal && !e.target.closest('.voice-modal-btn')) return;
  modal.classList.remove('active');
}

async function submitNeteasePlaylistModal() {
  const nameEl = document.getElementById('neteasePlaylistNameInput');
  const descEl = document.getElementById('neteasePlaylistDescInput');
  const name = nameEl ? nameEl.value.trim() : '';
  const desc = descEl ? descEl.value.trim() : '';
  if (!name) {
    toast('请输入歌单名称');
    return;
  }
  const state = neteasePlaylistModalState;
  const modal = document.getElementById('neteasePlaylistModal');
  if (modal) modal.classList.remove('active');

  if (state.mode === 'edit' && state.pid) {
    try {
      await neteaseRenamePlaylistRemote(state.pid, name);
      try { await neteaseUpdatePlaylistDescRemote(state.pid, desc); } catch (e) {}
      const alb = (typeof VINYL_ALBUMS !== 'undefined' && VINYL_ALBUMS[activeRadioIndex]) ? VINYL_ALBUMS[activeRadioIndex] : null;
      if (alb && String(alb.neteaseId) === String(state.pid)) {
        alb.title = name;
        alb.desc = desc;
        const heroTitle = document.getElementById('heroTitle');
        if (heroTitle) heroTitle.textContent = name;
        const heroDesc = document.getElementById('heroDesc');
        if (heroDesc) {
          heroDesc.textContent = desc;
          heroDesc.style.display = desc ? 'block' : 'none';
        }
      }
      invalidateNeteasePlaylistCache(state.pid);
      refreshNeteaseCloudPlaylistsSoon();
      toast('已同步修改到小芸音乐');
    } catch (err) {
      toast(neteaseErrorText(err));
    }
    return;
  }

  try {
    const pid = await neteaseCreatePlaylistRemote(name);
    if (desc) {
      try { await neteaseUpdatePlaylistDescRemote(pid, desc); } catch (e) {}
    }
    toast('已在小芸音乐创建歌单「' + name + '」');
    await syncNeteaseAccount({ silent: true, force: true });
    const budget = window._pendingNeteasePlaylistSongs;
    window._pendingNeteasePlaylistSongs = null;
    if (budget && budget.length) {
      const ids = await resolveNeteaseTrackIdsForSongs(budget);
      if (ids.length) {
        try {
          await neteaseManipulateTracks(pid, 'add', ids);
          toast('已加入 ' + ids.length + ' 首歌曲');
          refreshNeteaseCloudPlaylistsSoon();
        } catch (e) {
          toast(neteaseErrorText(e));
        }
      }
    }
  } catch (err) {
    toast(neteaseErrorText(err));
  }
}

/* -------------------- 加入小芸音乐歌单 -------------------- */

function addBatchToNeteasePlaylist(pid) {
  let batch = window._batchAddSongs;
  if (!batch || !batch.length) {
    batch = (typeof currentActionSong !== 'undefined' && currentActionSong) ? [currentActionSong] : null;
  }
  if (!batch || !batch.length) {
    toast('请先选择歌曲');
    return;
  }
  window._batchAddSongs = null;
  if (typeof closeChoosePlaylistModalDirect === 'function') closeChoosePlaylistModalDirect();
  if (typeof exitMultiSelectMode === 'function') exitMultiSelectMode();
  if (typeof exitHomeMultiSelectMode === 'function') exitHomeMultiSelectMode();

  const run = async function () {
    const ids = await resolveNeteaseTrackIdsForSongs(batch);
    if (!ids.length) {
      toast('这批歌曲没有对应的小芸音乐曲目');
      return;
    }
    try {
      const handled = await neteaseManipulateTracks(pid, 'add', ids);
      invalidateNeteasePlaylistCache(pid);
      toast('已加入 ' + handled + ' 首歌曲到小芸音乐歌单');
      const alb = (typeof VINYL_ALBUMS !== 'undefined') ? VINYL_ALBUMS.find(function (a) { return a && String(a.neteaseId) === String(pid); }) : null;
      if (alb && Array.isArray(alb.songs)) {
        batch.forEach(function (s) {
          if (!alb.songs.some(function (x) { return x && x.id === s.id; })) alb.songs.push(s);
        });
      }
      refreshNeteaseCloudPlaylistsSoon();
    } catch (err) {
      toast(neteaseErrorText(err));
    }
  };
  toast('正在同步到小芸音乐...');
  run();
}

function openNeteasePlaylistPickerForBatch() {
  if (!neteaseWriteGuard()) return;
  window._neteasePickMode = 'batch';
  const rows = getNeteaseCloudPlaylistsForPicker();
  if (!rows.length) {
    openNeteaseCreatePlaylistModal();
    return;
  }
  if (typeof openChoosePlaylistModal === 'function') openChoosePlaylistModal();
}

function getNeteaseCloudPlaylistsForPicker() {
  const state = typeof getNeteaseAccountState === 'function' ? getNeteaseAccountState() : null;
  const list = (state && Array.isArray(state.playlists)) ? state.playlists : [];
  return list.filter(function (p) { return p && p.kind !== 'fav'; });
}

function buildNeteasePickerRowsHtml() {
  if (!isNeteaseWriteSupported()) return '';
  if (typeof isNeteaseAccountLoggedIn === 'function' && !isNeteaseAccountLoggedIn()) return '';
  const list = getNeteaseCloudPlaylistsForPicker();
  const rows = list.map(function (pl) {
    return `
      <div class="add-clean-row ripple-btn" onclick="addBatchToNeteasePlaylist('${escapeHtml(pl.id)}')">
        <span class="add-clean-label">小芸音乐 · ${escapeHtml(pl.name)}</span>
      </div>
    `;
  }).join('');
  return `
    <div class="add-clean-row" style="pointer-events:none;">
      <span class="add-clean-label" style="font-size:11.5px; opacity:.5; letter-spacing:.04em;">小芸音乐歌单</span>
    </div>
    ${rows}
    <div class="add-clean-row ripple-btn" onclick="openNeteaseCreatePlaylistFromPicker()">
      <span class="add-clean-label">新建小芸音乐歌单</span>
    </div>
  `;
}

function openNeteaseCreatePlaylistFromPicker() {
  window._pendingNeteasePlaylistSongs = window._batchAddSongs ? window._batchAddSongs.slice() : null;
  window._batchAddSongs = null;
  if (typeof closeChoosePlaylistModalDirect === 'function') closeChoosePlaylistModalDirect();
  openNeteaseCreatePlaylistModal();
}

/* -------------------- 歌单详情：编辑 / 删除 / 移出曲目 -------------------- */

function handleNeteasePlaylistEditMenu() {
  if (typeof closePlaylistMenu === 'function') closePlaylistMenu();
  const alb = (typeof VINYL_ALBUMS !== 'undefined' && VINYL_ALBUMS[activeRadioIndex]) ? VINYL_ALBUMS[activeRadioIndex] : null;
  if (!alb || !alb.neteaseId) return;
  openNeteaseEditPlaylistModal(alb.neteaseId, alb.title, alb.desc);
}

async function handleNeteaseSubscribeMenu() {
  if (typeof closePlaylistMenu === 'function') closePlaylistMenu();
  const alb = (typeof VINYL_ALBUMS !== 'undefined' && VINYL_ALBUMS[activeRadioIndex]) ? VINYL_ALBUMS[activeRadioIndex] : null;
  if (!alb || !alb.neteaseId) return;
  if (!neteaseWriteGuard()) return;
  const pid = String(alb.neteaseId);
  const subscribe = !alb.isCollected;
  try {
    await neteaseSubscribePlaylistRemote(pid, subscribe);
    alb.isCollected = subscribe;
    toast(subscribe ? '已收藏到你的小芸音乐账号' : '已取消收藏');
    invalidateNeteasePlaylistCache(pid);
    refreshNeteaseCloudPlaylistsSoon();
  } catch (err) {
    toast(neteaseErrorText(err));
  }
}

function handleNeteasePlaylistDeleteMenu() {
  if (typeof closePlaylistMenu === 'function') closePlaylistMenu();
  const alb = (typeof VINYL_ALBUMS !== 'undefined' && VINYL_ALBUMS[activeRadioIndex]) ? VINYL_ALBUMS[activeRadioIndex] : null;
  if (!alb || !alb.neteaseId) return;
  const pid = String(alb.neteaseId);
  if (!neteaseWriteGuard()) return;
  openUniversalConfirm({
    title: '删除小芸音乐歌单',
    desc: '将同时在小芸音乐账号中删除「' + alb.title + '」，删除后无法恢复。',
    confirmText: '删除',
    isDanger: true,
    onConfirm: async function () {
      try {
        await neteaseDeletePlaylistRemote(pid);
        invalidateNeteasePlaylistCache(pid);
        toast('已在小芸音乐删除该歌单');
        if (typeof closePlaylistDetail === 'function') closePlaylistDetail();
        const state = getNeteaseAccountState();
        saveNeteaseAccountState(Object.assign({}, state, {
          playlists: (state.playlists || []).filter(function (p) { return String(p.id) !== pid; })
        }));
        if (typeof refreshNeteaseAccountSurfaces === 'function') refreshNeteaseAccountSurfaces();
        refreshNeteaseCloudPlaylistsSoon();
      } catch (err) {
        toast(neteaseErrorText(err));
      }
    }
  });
}

function syncNeteaseSongMenuRow() {
  const row = document.getElementById('sheetNeteaseRemoveRow');
  if (!row) return;
  const alb = (typeof VINYL_ALBUMS !== 'undefined' && VINYL_ALBUMS[activeRadioIndex]) ? VINYL_ALBUMS[activeRadioIndex] : null;
  const meta = (alb && alb.neteaseId) ? findNeteaseCloudMetaById(alb.neteaseId) : null;
  const visible = (window._isDrawerMenu !== true)
    && isNeteasePlaylistMine(alb)
    && !(meta && meta.kind === 'fav');
  row.style.display = visible ? '' : 'none';
}

async function removeCurrentSongFromCloudPlaylist() {
  const song = currentActionSong;
  if (typeof closeSongMenu === 'function') closeSongMenu();
  if (!song) return;
  const alb = (typeof VINYL_ALBUMS !== 'undefined' && VINYL_ALBUMS[activeRadioIndex]) ? VINYL_ALBUMS[activeRadioIndex] : null;
  if (!alb || !alb.neteaseId || !neteaseWriteGuard()) return;
  const pid = String(alb.neteaseId);
  const trackId = await resolveNeteaseTrackIdForSong(song);
  if (!trackId) {
    toast('未能识别该曲目的小芸音乐 ID');
    return;
  }
  try {
    await neteaseManipulateTracks(pid, 'del', [trackId]);
    if (Array.isArray(alb.songs)) {
      const idx = alb.songs.findIndex(function (s) { return s && s.id === song.id; });
      if (idx >= 0) alb.songs.splice(idx, 1);
    }
    if (typeof renderPlaylistDetailSongsOnly === 'function') renderPlaylistDetailSongsOnly();
    const totalEl = document.getElementById('playlistTotalCountLabel');
    if (totalEl && Array.isArray(alb.songs)) totalEl.textContent = '' + alb.songs.length;
    invalidateNeteasePlaylistCache(pid);
    toast('已从小芸音乐歌单移出《' + (song.title || song.name || '') + '》');
    refreshNeteaseCloudPlaylistsSoon();
  } catch (err) {
    toast(neteaseErrorText(err));
  }
}

/* -------------------- 本地歌单 → 上传到小芸音乐 -------------------- */

async function uploadCurrentPlaylistToNetease() {
  if (typeof closePlaylistMenu === 'function') closePlaylistMenu();
  const alb = (typeof VINYL_ALBUMS !== 'undefined' && VINYL_ALBUMS[activeRadioIndex]) ? VINYL_ALBUMS[activeRadioIndex] : null;
  if (!alb || alb.isOnlineNetease) return;
  if (!neteaseWriteGuard()) return;
  if (!alb.songs || !alb.songs.length) {
    toast('这个歌单还没有歌曲');
    return;
  }
  const name = alb.title || '灵犀歌单';
  toast('正在上传到小芸音乐...');
  try {
    const pid = await neteaseCreatePlaylistRemote(name);
    const ids = await resolveNeteaseTrackIdsForSongs(alb.songs);
    let handled = 0;
    if (ids.length) handled = await neteaseManipulateTracks(pid, 'add', ids);
    toast('已上传「' + name + '」，共 ' + handled + ' 首');
    await syncNeteaseAccount({ silent: true, force: true });
  } catch (err) {
    toast(neteaseErrorText(err));
  }
}

/* -------------------- 评论发布与点赞 -------------------- */

/* 小芸音乐已关闭楼中楼通道（实测：weapi /resource/comments/reply* 全部 404，
   /resource/comments/add 会忽略 commentId、beRepliedUser 恒为 null，eapi 在该域名不开放）。
   所以回复统一走「@昵称 引用式」发布：对方仍会收到 @ 提醒，但绝不假装成楼层回复。 */
async function postNeteaseCommentRemote(threadId, content, replyToId, replyToNick) {
  const thread = String(threadId);
  const text = String(content);
  const nick = String(replyToNick || '').trim();

  if (!replyToId) {
    const res = await neteaseWeapiExpectOk('/resource/comments/add', { threadId: thread, content: text }, 15000);
    if (res.comment && res.comment.commentId) {
      res.mode = 'plain';
      return res;
    }
    throw new Error('comment_not_created');
  }

  const alreadyMentioned = nick && text.indexOf('@' + nick) === 0;
  const body = (nick && !alreadyMentioned) ? ('@' + nick + ' ' + text) : text;
  const res = await neteaseWeapiExpectOk('/resource/comments/add', {
    threadId: thread,
    content: body,
    commentId: String(replyToId)
  }, 15000);
  const created = res && res.comment;
  if (!created || !created.commentId) throw new Error('comment_not_created');
  const nested = (Array.isArray(created.beReplied) && created.beReplied.length > 0) || !!created.beRepliedUser;
  res.mode = nested ? 'nested' : 'mention';
  return res;
}

async function submitNeteaseComment(content, replyToId, inputEl) {
  const text = String(content || '').trim();
  if (!text) return;
  if (!neteaseWriteGuard()) return;
  const threadId = (typeof commentState !== 'undefined' && commentState.threadId) ? commentState.threadId : '';
  if (!threadId) {
    toast('当前歌曲暂无评论通道');
    return;
  }
  try {
    const replyNick = (typeof currentSubReplyTargetNick !== 'undefined' && currentSubReplyTargetNick)
      ? String(currentSubReplyTargetNick) : '';
    const res = await postNeteaseCommentRemote(threadId, text, replyToId, replyNick);
    if (inputEl) {
      inputEl.value = '';
      inputEl.placeholder = '说点什么...';
      if (typeof handleInlineCommentInput === 'function') handleInlineCommentInput(inputEl);
      if (typeof handleCommentInputChanged === 'function') handleCommentInputChanged(inputEl);
      try { inputEl.blur(); } catch (e) {}
    }
    if (typeof currentReplyCommentId !== 'undefined') currentReplyCommentId = null;
    if (typeof currentSubReplyTargetNick !== 'undefined') currentSubReplyTargetNick = null;
    if (replyToId) {
      if (res && res.mode === 'nested') toast('回复已发到小芸音乐');
      else if (replyNick) toast('已 @ ' + replyNick + ' 回应，小芸音乐不再开放楼层回复');
      else toast('已作为引用回复发布');
    } else {
      toast('评论已发布到小芸音乐');
    }
    if (typeof prependOwnCommentLocally === 'function') {
      prependOwnCommentLocally(res && res.comment, text, replyToId);
    }
    /* 接口列表有缓存，延后再静默同步一次真实数据 */
    setTimeout(() => {
      if (typeof loadCommentsForCurrentSong === 'function') loadCommentsForCurrentSong(true);
    }, 4000);
  } catch (err) {
    toast(neteaseErrorText(err));
  }
}

async function syncNeteaseCommentLike(commentId, liked) {
  if (!isNeteaseWriteSupported() || !isNeteaseAccountLoggedIn()) return false;
  if (!/^\d+$/.test(String(commentId))) return false;
  const threadId = (typeof commentState !== 'undefined' && commentState.threadId) ? commentState.threadId : '';
  if (!threadId) return false;
  const payload = { threadId: String(threadId), commentId: String(commentId) };
  try {
    if (liked) {
      await neteaseWeapiExpectOk('/v1/comment/like', payload);
    } else {
      try {
        await neteaseWeapiExpectOk('/v1/comment/unlike', payload);
      } catch (e) {
        await neteaseWeapiExpectOk('/v1/comment/like', payload);
      }
    }
    return true;
  } catch (err) {
    toast(neteaseErrorText(err));
    return false;
  }
}

/* -------------------- 个人资料同步 -------------------- */

/*
 * 小芸音乐对昵称有修改频率限制，且重名 / 违规 / 超长都会各自报错。
 * 所以这里不再「先改本地再后台推」，而是等云端明确回 200 才算成功，
 * 失败时把服务端原文（例如「昵称30天内只能修改一次」）交给调用方展示。
 */
async function syncProfileToNetease(fields, opts) {
  const quiet = !!(opts && opts.quiet);
  if (!isNeteaseWriteSupported()) {
    const message = '当前环境不支持小芸音乐写操作';
    if (!quiet) toast(message);
    return { ok: false, message: message, reason: 'unsupported' };
  }
  if (typeof isNeteaseAccountLoggedIn === 'function' && !isNeteaseAccountLoggedIn()) {
    const message = '请先登录小芸音乐账号';
    if (!quiet) toast(message);
    return { ok: false, message: message, reason: 'not_logged_in' };
  }

  const payload = {};
  if (fields && fields.nickname) payload.nickname = String(fields.nickname);
  if (fields && fields.signature !== undefined) payload.signature = String(fields.signature || '');
  if (fields && fields.gender !== undefined) payload.gender = Number(fields.gender) || 0;
  if (!payload.nickname && payload.signature === undefined) {
    return { ok: false, message: '没有需要更新的内容', reason: 'empty' };
  }

  /* 小芸音乐资料接口是整包写：先把未修改的字段原样带上，避免把生日/地区等字段清空 */
  try {
    const acc = await neteaseAuthedGet('/api/nuser/account/get', 9000);
    const prof = acc && acc.profile;
    if (prof) {
      if (payload.nickname === undefined && prof.nickname) payload.nickname = String(prof.nickname);
      if (payload.signature === undefined) payload.signature = String(prof.signature || '');
      payload.gender = Number(prof.gender) || 0;
      payload.birthday = Number(prof.birthday) || 0;
      payload.province = Number(prof.province) || 0;
      payload.city = Number(prof.city) || 0;
    }
  } catch (e) {}

  try {
    await neteaseWeapiExpectOk('/user/profile/update', payload);
  } catch (err) {
    const message = neteaseErrorText(err);
    if (!quiet) toast(message, 2600);
    return { ok: false, message: message, code: err && err.code, reason: 'server' };
  }

  const state = getNeteaseAccountState();
  saveNeteaseAccountState(Object.assign({}, state, {
    nickname: payload.nickname || state.nickname,
    signature: payload.signature !== undefined ? payload.signature : state.signature
  }));
  if (typeof refreshNeteaseAccountSurfaces === 'function') {
    refreshNeteaseAccountSurfaces();
  } else if (typeof refreshNeteaseLoginModal === 'function') {
    refreshNeteaseLoginModal();
  }
  if (!quiet) toast('已同步到小芸音乐个人资料');
  return {
    ok: true,
    message: '',
    nickname: payload.nickname || state.nickname,
    signature: payload.signature !== undefined ? payload.signature : state.signature
  };
}

/* -------------------- 小芸音乐头像上传 -------------------- */

function isNeteaseAvatarUploadSupported() {
  return !!(window.AndroidBridge && typeof window.AndroidBridge.neteaseAvatarUploadAsync === 'function');
}

/* 图片上传走原生通道（申请 NOS 凭证 - 直传 - 绑定头像三步在原生里完成），回调信封与 weapi 一致 */
function neteaseAvatarUploadRemoteBridge(dataUrl, timeoutMs) {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/.exec(String(dataUrl || ''));
  if (!match) return Promise.reject(new Error('bad_image'));
  const mime = match[1] === 'image/png' ? 'image/png' : 'image/jpeg';
  const base64 = match[2].replace(/\s+/g, '');
  const t = timeoutMs || 60000;
  return new Promise(function (resolve, reject) {
    const callbackId = 'na_' + (++neteaseWeapiSeq) + '_' + Date.now();
    const timer = setTimeout(function () {
      if (pendingNeteaseWeapiCallbacks.has(callbackId)) {
        pendingNeteaseWeapiCallbacks.delete(callbackId);
        reject(new Error('timeout'));
      }
    }, t + 5000);
    pendingNeteaseWeapiCallbacks.set(callbackId, { resolve: resolve, reject: reject, timer: timer });
    try {
      window.AndroidBridge.neteaseAvatarUploadAsync('{}', base64, mime, t, callbackId);
    } catch (e) {
      clearTimeout(timer);
      pendingNeteaseWeapiCallbacks.delete(callbackId);
      reject(e);
    }
  });
}

/*
 * 把本地选中的图片直接换成小芸音乐头像。
 * 服务端回的是 {code:200, data:{url, imgId}}，url 就是新的头像地址。
 */
async function uploadAvatarToNetease(dataUrl, opts) {
  const quiet = !!(opts && opts.quiet);
  if (!isNeteaseAvatarUploadSupported()) {
    const message = '当前客户端版本不支持修改小芸音乐头像，请更新应用后再试';
    if (!quiet) toast(message, 2600);
    return { ok: false, message: message, reason: 'unsupported' };
  }
  if (typeof isNeteaseAccountLoggedIn === 'function' && !isNeteaseAccountLoggedIn()) {
    const message = '请先登录小芸音乐账号';
    if (!quiet) toast(message);
    return { ok: false, message: message, reason: 'not_logged_in' };
  }

  let res = null;
  try {
    res = await neteaseAvatarUploadRemoteBridge(dataUrl);
  } catch (err) {
    const message = String((err && err.message) || '') === 'bad_image'
      ? '图片解析失败，请换一张图片'
      : neteaseErrorText(err);
    if (!quiet) toast(message, 2600);
    return { ok: false, message: message, reason: 'network' };
  }

  const code = Number(res && res.code);
  if (code !== 200) {
    const err = new Error('code_' + (code || 'fail'));
    err.code = code;
    err.serverMessage = pickServerMessage(res);
    const message = neteaseErrorText(err);
    if (!quiet) toast(message, 2600);
    return { ok: false, message: message, code: code, reason: 'server' };
  }

  let avatarUrl = String((res && res.data && (res.data.url || res.data.avatarUrl)) || '');
  if (avatarUrl.indexOf('http://') === 0) avatarUrl = avatarUrl.replace('http://', 'https://');

  /* 绑定接口不一定回完整地址，直接拉一次账号资料取权威值 */
  try {
    const acc = await neteaseAuthedGet('/api/nuser/account/get', 9000);
    const prof = acc && acc.profile;
    if (prof && prof.avatarUrl) {
      avatarUrl = String(prof.avatarUrl);
      if (avatarUrl.indexOf('http://') === 0) avatarUrl = avatarUrl.replace('http://', 'https://');
    }
  } catch (e) {}

  if (!avatarUrl) {
    const message = '小芸音乐没有返回新头像地址，请稍后再试';
    if (!quiet) toast(message, 2600);
    return { ok: false, message: message, reason: 'no_url' };
  }

  const state = getNeteaseAccountState();
  saveNeteaseAccountState(Object.assign({}, state, { avatarUrl: avatarUrl }));
  if (typeof refreshNeteaseAccountSurfaces === 'function') refreshNeteaseAccountSurfaces();
  if (!quiet) toast('头像已同步到小芸音乐');
  return { ok: true, message: '', avatarUrl: avatarUrl };
}

/* -------------------- 登录后初始化喜欢状态 -------------------- */

(function initNeteaseWriteModule() {
  const seed = function () {
    if (typeof isNeteaseAccountLoggedIn === 'function' && isNeteaseAccountLoggedIn()) {
      seedNeteaseLikedTrackIds();
      /* 启动时静默对齐一次，避免每次开 App 都弹同步提示 */
      favReconcileQuiet = true;
      reconcileNeteaseFavorites().catch(function () {}).then(function () { favReconcileQuiet = false; });
    }
  };
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(seed, 3200);
  } else {
    window.addEventListener('load', function () { setTimeout(seed, 3200); });
  }
})();
