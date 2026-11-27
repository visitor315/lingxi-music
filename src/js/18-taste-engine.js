/* ================== 18 推荐口味引擎：真实收听信号 / 负反馈 / 曝光疲劳 ==================
   设计目标：让推荐从「开发者写死的默认口味」转向「使用者自己的行为证据」。
   全部数据只落在本机 localStorage，不依赖任何后端与账号：
     lingxi_taste_events_v1  完播 / 提前切歌 / 拉黑歌手的聚合计数
     lingxi_rec_exposure_v1  推荐曝光计数（治「每批都是老面孔」）
   播放起点直接复用 07-playlist.js 已经维护的 lingxi_play_history，不重复埋点；
   这里只在切歌瞬间补一个「播放了多久」的判定，用来区分真听完和 10 秒划走。 */

const LINGXI_TASTE_KEY = 'lingxi_taste_events_v1';
const LINGXI_EXPOSURE_KEY = 'lingxi_rec_exposure_v1';
const LINGXI_TASTE_HALF_LIFE_DAYS = 21;
const LINGXI_SKIP_HALF_LIFE_DAYS = 14;
const LINGXI_EXPOSURE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const LINGXI_SKIP_SECONDS = 20;

const lingxiTaste = (function () {
  let state = { v: 1, completes: {}, skips: {}, blocks: {}, exposure: {} };
  let saveTimer = null;
  let playHistoryCache = null;
  let playHistoryCacheAt = 0;

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function loadState() {
    const saved = readJson(LINGXI_TASTE_KEY, null);
    if (saved) {
      state = {
        v: 1,
        completes: saved.completes && typeof saved.completes === 'object' ? saved.completes : {},
        skips: saved.skips && typeof saved.skips === 'object' ? saved.skips : {},
        blocks: saved.blocks && typeof saved.blocks === 'object' ? saved.blocks : {},
        exposure: saved.exposure && typeof saved.exposure === 'object' ? saved.exposure : {}
      };
    }
  }

  function saveState(immediate) {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const write = function () {
      try {
        localStorage.setItem(LINGXI_TASTE_KEY, JSON.stringify(state));
      } catch (e) {}
    };
    if (immediate) {
      write();
      return;
    }
    saveTimer = setTimeout(write, 500);
  }

  /* 歌手名统一按曲库口径切分：同一个人出现在合唱里也要累计到同一条 */
  function splitArtists(raw) {
    return String(raw || '')
      .split(/[\/,、&]/)
      .map(function (one) { return one.trim(); })
      .filter(function (one) { return one && one !== '未知歌手' && one !== '群星' && one !== '未知'; });
  }

  function artistKey(name) {
    return String(name || '').trim().toLowerCase();
  }

  function decay(days, halfLifeDays) {
    if (!(days > 0)) return 1;
    return Math.pow(0.5, days / halfLifeDays);
  }

  function daysSince(ts) {
    const t = Number(ts) || 0;
    if (!t) return 0;
    return Math.max(0, (Date.now() - t) / 86400000);
  }

  /* 播放历史由 07-playlist 维护，这里只读不算；1 秒内的重复读取走内存缓存 */
  function getPlayHistory() {
    const now = Date.now();
    if (playHistoryCache && now - playHistoryCacheAt < 1000) return playHistoryCache;
    playHistoryCache = readJson('lingxi_play_history', []);
    if (!Array.isArray(playHistoryCache)) playHistoryCache = [];
    playHistoryCacheAt = now;
    return playHistoryCache;
  }

  /* 起始播放权重：算「点开过」，权重故意低于完播，避免点开即划走的歌被当成喜欢 */
  function startWeightOf(name) {
    const target = artistKey(name);
    if (!target) return 0;
    let total = 0;
    getPlayHistory().forEach(function (item) {
      if (!item) return;
      const hit = splitArtists(item.artist).some(function (a) { return artistKey(a) === target; });
      if (!hit) return;
      const count = Math.min(8, Math.max(1, Number(item.playCount) || 1));
      total += count * decay(daysSince(item.playedAt), LINGXI_TASTE_HALF_LIFE_DAYS);
    });
    return total;
  }

  function bucketWeight(bucket, name, weightPerHit, halfLifeDays, cap) {
    const target = artistKey(name);
    if (!target) return 0;
    const row = bucket[target];
    if (!row) return 0;
    const hits = Math.max(0, Number(row.n) || 0);
    if (!hits) return 0;
    const value = hits * weightPerHit * decay(daysSince(row.ts), halfLifeDays);
    if (!cap) return value;
    return Math.min(value, cap);
  }

  function isBlocked(name) {
    const target = artistKey(name);
    if (!target) return false;
    return !!state.blocks[target];
  }

  function blockArtist(name) {
    let changed = false;
    splitArtists(name).forEach(function (one) {
      const key = artistKey(one);
      if (!key) return;
      state.blocks[key] = { ts: Date.now(), name: one };
      changed = true;
    });
    if (changed) saveState(true);
    return changed;
  }

  function unblockArtist(name) {
    const key = artistKey(name);
    if (!key || !state.blocks[key]) return false;
    delete state.blocks[key];
    saveState(true);
    return true;
  }

  function bumpBucket(bucket, name) {
    splitArtists(name).forEach(function (one) {
      const key = artistKey(one);
      if (!key) return;
      const row = bucket[key] || { n: 0, ts: 0, name: one };
      row.n = Math.min(200, (Number(row.n) || 0) + 1);
      row.ts = Date.now();
      row.name = one;
      bucket[key] = row;
    });
  }

  /* 单歌手口味分：完播权重最高，起始播放次之，提前切歌为负。
     量级刻意与 06 里曲库收藏 5 分、普通曲库 2 分对齐，便于直接相加。 */
  function artistWeight(name) {
    if (!name) return 0;
    if (isBlocked(name)) return -50;
    const starts = startWeightOf(name) * 0.5;
    const completes = bucketWeight(state.completes, name, 1.6, LINGXI_TASTE_HALF_LIFE_DAYS, 16);
    const skips = bucketWeight(state.skips, name, 1.4, LINGXI_SKIP_HALF_LIFE_DAYS, 8);
    const total = starts + completes - skips;
    return Math.max(-8, Math.min(24, total));
  }

  function rankedArtists(limit) {
    const seen = {};
    const rows = [];
    const push = function (name) {
      const key = artistKey(name);
      if (!key || seen[key]) return;
      seen[key] = true;
      const weight = artistWeight(name);
      if (weight <= 0) return;
      rows.push({ artist: name, score: weight });
    };

    Object.keys(state.completes).forEach(function (key) {
      const row = state.completes[key];
      if (row && row.name) push(row.name);
    });
    Object.keys(state.skips).forEach(function (key) {
      const row = state.skips[key];
      if (row && row.name) push(row.name);
    });
    getPlayHistory().forEach(function (item) {
      splitArtists(item && item.artist).forEach(push);
    });

    rows.sort(function (a, b) { return b.score - a.score; });
    const max = Math.max(1, Number(limit) || 24);
    return rows.slice(0, max);
  }

  function songKeyOf(song) {
    if (!song) return '';
    const title = String(song.title || song.name || '');
    const base = (typeof extractSongBaseKey === 'function') ? extractSongBaseKey(title) : title.toLowerCase();
    return artistKey(song.artist) + '|' + base;
  }

  function isUnheard(song) {
    if (!song) return false;
    const base = String((typeof extractSongBaseKey === 'function')
      ? extractSongBaseKey(song.title || song.name || '')
      : (song.title || song.name || '')).toLowerCase();
    if (!base) return false;
    return !getPlayHistory().some(function (item) {
      if (!item) return false;
      const itemBase = String((typeof extractSongBaseKey === 'function')
        ? extractSongBaseKey(item.title || '')
        : (item.title || '')).toLowerCase();
      return itemBase === base;
    });
  }

  function pruneExposure() {
    const now = Date.now();
    let changed = false;
    Object.keys(state.exposure).forEach(function (key) {
      const row = state.exposure[key];
      if (!row || !row.ts || now - row.ts > LINGXI_EXPOSURE_WINDOW_MS) {
        delete state.exposure[key];
        changed = true;
      }
    });
    if (changed) saveState();
  }

  function bumpExposure(songs) {
    const list = Array.isArray(songs) ? songs : [songs];
    let changed = false;
    list.forEach(function (song) {
      const key = songKeyOf(song);
      if (!key) return;
      const row = state.exposure[key] || { n: 0, ts: 0 };
      row.n = Math.min(50, (Number(row.n) || 0) + 1);
      row.ts = Date.now();
      state.exposure[key] = row;
      changed = true;
    });
    if (!changed) return;
    const keys = Object.keys(state.exposure);
    if (keys.length > 600) {
      keys.sort(function (a, b) { return (state.exposure[a].ts || 0) - (state.exposure[b].ts || 0); });
      keys.slice(0, keys.length - 600).forEach(function (key) { delete state.exposure[key]; });
    }
    pruneExposure();
    saveState();
  }

  /* 曝光疲劳：近 7 天推过几次就扣几分，推过一次就够，避免同一批歌反复霸屏 */
  function exposurePenalty(key) {
    const row = key && state.exposure[key];
    if (!row) return 0;
    const age = Date.now() - (Number(row.ts) || 0);
    if (age > LINGXI_EXPOSURE_WINDOW_MS) return 0;
    const hits = Math.max(0, Number(row.n) || 0);
    return Math.min(2.4, hits * 0.8);
  }

  /* ---- 播放行为判定：切歌瞬间结算上一首 ---- */
  let session = null;

  function readPlayedSec() {
    try {
      if (typeof isNativeAudioSupported !== 'undefined' && isNativeAudioSupported
        && window.AndroidBridge && window.AndroidBridge.getNativePosition) {
        const native = Number(window.AndroidBridge.getNativePosition());
        if (!isNaN(native) && native >= 0) return native;
      }
    } catch (e) {}
    return (typeof currentSec === 'number' && currentSec > 0) ? currentSec : 0;
  }

  function durationOf(song) {
    const raw = Number(song && song.duration);
    if (raw > 0) return raw;
    try {
      if (typeof audioPlayer !== 'undefined' && audioPlayer && !isNaN(audioPlayer.duration) && audioPlayer.duration > 0) {
        return audioPlayer.duration;
      }
    } catch (e) {}
    return 0;
  }

  function settleSession() {
    if (!session) return;
    const finished = session;
    session = null;
    const played = Math.max(Number(finished.playedSec) || 0, readPlayedSec());
    const duration = durationOf(finished.song);
    if (!finished.song || !played) return;
    /* 本地文件与短音频（铃声、提示音）不参与口味判定 */
    if (finished.song.isLocal) return;
    const ratio = duration > 0 ? played / duration : 0;
    if (duration > 0 && played >= duration - 8) {
      bumpBucket(state.completes, finished.song.artist);
      saveState();
      return;
    }
    if (duration > 0 && ratio >= 0.85) {
      bumpBucket(state.completes, finished.song.artist);
      saveState();
      return;
    }
    if (played < LINGXI_SKIP_SECONDS && duration > 60) {
      bumpBucket(state.skips, finished.song.artist);
      saveState();
    }
  }

  function beginSession(song) {
    if (!song) return;
    session = { song: song, playedSec: 0, startedAt: Date.now() };
  }

  function refreshSessionProgress() {
    if (!session) return;
    const played = readPlayedSec();
    if (played > 0) session.playedSec = played;
  }

  /* 切歌前先结算，再放行原函数；用包装而非改写，保证任何调用路径都被记录 */
  function installPlaybackHook() {
    if (typeof window.playSongAtQueue !== 'function') return;
    if (window._lingxiTasteHookInstalled) return;
    const original = window.playSongAtQueue;
    window.playSongAtQueue = function (idx) {
      try {
        refreshSessionProgress();
        settleSession();
      } catch (e) {}
      let result;
      try {
        result = original.apply(this, arguments);
      } finally {
        try {
          if (typeof currentPlaybackQueue !== 'undefined' && currentPlaybackQueue
            && typeof currentIndex !== 'undefined' && currentIndex >= 0) {
            beginSession(currentPlaybackQueue[currentIndex]);
          }
        } catch (e) {}
      }
      return result;
    };
    window._lingxiTasteHookInstalled = true;
  }

  /* 播完的瞬间先把进度记下来：单曲循环会先把 currentSec 归零再切歌，
     不提前记就会被当成一次 0 秒跳过，最后什么都学不到 */
  function installTrackEndHook() {
    if (typeof window.handleTrackEnd !== 'function') return;
    if (window._lingxiTrackEndHookInstalled) return;
    const originalEnd = window.handleTrackEnd;
    window.handleTrackEnd = function () {
      try {
        refreshSessionProgress();
      } catch (e) {}
      return originalEnd.apply(this, arguments);
    };
    window._lingxiTrackEndHookInstalled = true;
  }

  /* 关页时补一次结算，避免最后一首永远不结算；
     切后台不结算，原生服务在后台还会继续播，提前结算会把没播完的记成跳过 */
  function installExitHook() {
    const flush = function () {
      refreshSessionProgress();
      settleSession();
      saveState(true);
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        refreshSessionProgress();
        saveState(true);
      }
    });
  }

  /* 显式负反馈：不感兴趣 = 拉黑该歌手，并立刻从当前推荐流里清掉，不给重复出现的机会 */
  function markDislike(song) {
    if (!song) return;
    const artists = splitArtists(song.artist);
    if (artists.length === 0) {
      const title = String(song.title || song.name || '');
      if (title) blockArtist(title);
      return;
    }
    artists.forEach(blockArtist);
    try {
      if (typeof currentDiscoverSections !== 'undefined' && Array.isArray(currentDiscoverSections)
        && typeof currentDiscoverSongs !== 'undefined' && Array.isArray(currentDiscoverSongs)) {
        const blockedSongs = new Set(currentDiscoverSongs.filter(function (one) {
          return splitArtists(one && one.artist).some(function (a) { return isBlocked(a); });
        }));
        if (blockedSongs.size > 0) {
          currentDiscoverSections.forEach(function (sec) {
            if (sec && Array.isArray(sec.songs)) {
              sec.songs = sec.songs.filter(function (one) { return !blockedSongs.has(one); });
            }
          });
          /* 重新编号，否则卡片上的 _globalIdx 会指向错位的歌 */
          const flat = [];
          currentDiscoverSections.forEach(function (sec, secIdx) {
            (sec && sec.songs ? sec.songs : []).forEach(function (song) {
              song._globalIdx = flat.length;
              song._secIdx = secIdx;
              flat.push(song);
            });
          });
          currentDiscoverSongs = flat;
          if (typeof renderDiscoverPane === 'function') renderDiscoverPane();
        }
      }
    } catch (e) {}
  }

  function stats() {
    return {
      completes: Object.keys(state.completes).length,
      skips: Object.keys(state.skips).length,
      blocks: Object.keys(state.blocks).length,
      exposure: Object.keys(state.exposure).length,
      artists: rankedArtists(6)
    };
  }

  loadState();
  pruneExposure();
  /* playSongAtQueue 在 03 里已经声明，脚本顺序保证此刻可用；直接挂，不等 DOMContentLoaded，
     避免用户一进应用就点播时漏掉第一首的结算 */
  installPlaybackHook();
  installTrackEndHook();
  installExitHook();

  return {
    artistWeight: artistWeight,
    rankedArtists: rankedArtists,
    isBlocked: isBlocked,
    blockArtist: blockArtist,
    unblockArtist: unblockArtist,
    isUnheard: isUnheard,
    songKey: songKeyOf,
    bumpExposure: bumpExposure,
    exposurePenalty: exposurePenalty,
    markDislike: markDislike,
    settle: settleSession,
    stats: stats
  };
})();

window.lingxiTaste = lingxiTaste;
