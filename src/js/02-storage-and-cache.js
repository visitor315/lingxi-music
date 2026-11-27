/* ================== 全网搜歌引擎与持久化状态 ================== */
const DEFAULT_API_BASE = 'https://music-api.gdstudio.xyz/api.php';
let currentApiBase = localStorage.getItem('yyrc_api_base') || DEFAULT_API_BASE;
let currentAudioQuality = localStorage.getItem('yyrc_audio_quality') || '320';
let useExtractedCover = localStorage.getItem('yyrc_use_extracted_cover') !== 'false';
let searchHistory = [];
try {
  const savedHistory = localStorage.getItem('yyrc_search_history');
  searchHistory = savedHistory ? JSON.parse(savedHistory) : ['周杰伦', '起风了', '晴天', '陈奕迅'];
} catch(e) {
  searchHistory = ['周杰伦', '起风了', '晴天', '陈奕迅'];
}
let currentSearchResults = [];
let currentSearchPlaylists = [];
let currentSearchTab = 'all';
window._searchPlaylistMetaCache = window._searchPlaylistMetaCache || {};
let activeSearchResultMenuIdx = null;
let currentActionSong = null;

/* 当前播放队列：默认初始化为全曲库 */
let currentPlaybackQueue = [...ALL_LIBRARY_SONGS];
let currentIndex = 0;
let isPlaying = false;
let currentSec = 0;
let playMode = 'list';
/* 随机播放历史栈：记录已播放歌曲的队列索引与歌曲 id，供随机模式下一曲回退到上一首 */
let randomPlayHistory = [];
let skipRandomHistoryPush = false;
let playProgressTimer = null;
let islandEnabled = true;
let isPureLyrics = false;
let activeRadioIndex = 0;
/* 乐库顶部三个 tab（全部 / 收藏 / 本地）独立索引：与 activeRadioIndex（当前浏览的歌单）解耦，
   避免打开自建歌单详情时把乐库头部标题与 tab 高亮污染成歌单名 */
let libraryTabIndex = 0;
let librarySearchKeyword = '';
let currentPlayingAlbumIndex = -1;
let activeMenuIdx = null;

const audioPlayer = new Audio();
audioPlayer.preload = 'auto';
const RING_PERIMETER = 2 * Math.PI * 14;

/* 保持后台运行免休眠静音音频锚点（仅非 Android 原生环境使用） */
let bgMediaAnchor = null;
function keepBackgroundAlive() {
  if (isNativeAudioSupported) {
    if (bgMediaAnchor) {
      try { bgMediaAnchor.pause(); } catch(e) {}
      bgMediaAnchor = null;
    }
    return;
  }
  try {
    if (!bgMediaAnchor) {
      bgMediaAnchor = new Audio("data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA");
      bgMediaAnchor.loop = true;
      bgMediaAnchor.volume = 0.0001;
    }
    if (bgMediaAnchor.paused) {
      bgMediaAnchor.play().catch(() => {});
    }
  } catch(e) {}
}

let fetchCallbackSeq = 0;
const pendingFetchCallbacks = new Map();

window.__onFetchHttpCallback = function(callbackId, result) {
  const cb = pendingFetchCallbacks.get(callbackId);
  if (cb) {
    pendingFetchCallbacks.delete(callbackId);
    if (cb.timer) clearTimeout(cb.timer);
    cb.resolve({
      ok: !!result.ok,
      status: result.status,
      json: async () => {
        try {
          return typeof result.data === 'string' ? JSON.parse(result.data) : (result.data || {});
        } catch(e) {
          return {};
        }
      },
      text: async () => result.data || '',
      finalUrl: result.finalUrl || ''
    });
  }
};

/* 全平台通用安全网络请求：在 Android 原生环境下直通系统级 HttpURLConnection，非阻塞异步处理，彻底避开 Chromium JS 线程冻结 */
async function universalFetch(url, options = {}) {
  const timeoutMs = options.timeout || 6000;
  if (window.AndroidBridge && window.AndroidBridge.fetchHttpAsync) {
    return new Promise((resolve, reject) => {
      const callbackId = 'fetch_' + (++fetchCallbackSeq) + '_' + Date.now();
      const timer = setTimeout(() => {
        if (pendingFetchCallbacks.has(callbackId)) {
          pendingFetchCallbacks.delete(callbackId);
          fallbackFetch(url, options, timeoutMs).then(resolve).catch(reject);
        }
      }, timeoutMs + 2500);
      pendingFetchCallbacks.set(callbackId, { resolve, reject, timer });
      try {
        window.AndroidBridge.fetchHttpAsync(url, timeoutMs, callbackId);
      } catch (err) {
        clearTimeout(timer);
        pendingFetchCallbacks.delete(callbackId);
        fallbackFetch(url, options, timeoutMs).then(resolve).catch(reject);
      }
    });
  }
  if (window.AndroidBridge && window.AndroidBridge.fetchHttpSync) {
    try {
      const respStr = window.AndroidBridge.fetchHttpSync(url, timeoutMs);
      if (respStr) {
        const jsonResp = JSON.parse(respStr);
        return {
          ok: !!jsonResp.ok,
          status: jsonResp.status,
          json: async () => JSON.parse(jsonResp.data || '{}'),
          text: async () => jsonResp.data || '',
          finalUrl: jsonResp.finalUrl || url
        };
      }
    } catch(e) {
      console.warn("Native fetchHttpSync fallback to browser fetch:", e);
    }
  }
  return fallbackFetch(url, options, timeoutMs);
}

async function fallbackFetch(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timer);
    return res;
  } catch(err) {
    clearTimeout(timer);
    throw err;
  }
}

function calibrateSystemInsets() {
  let sbHeight = 38;
  let nbHeight = 0;
  if (window.AndroidBridge) {
    if (window.AndroidBridge.getStatusBarHeightDp) {
      try {
        const nativeH = window.AndroidBridge.getStatusBarHeightDp();
        if (nativeH && nativeH > 0) {
          sbHeight = nativeH;
        }
      } catch(e) {}
    }
    if (window.AndroidBridge.getNavigationBarHeightDp) {
      try {
        const nativeNb = window.AndroidBridge.getNavigationBarHeightDp();
        if (nativeNb !== undefined && nativeNb !== null && nativeNb >= 0) {
          nbHeight = nativeNb;
        }
      } catch(e) {}
    }
  }
  document.documentElement.style.setProperty('--status-bar-height', sbHeight + 'px');
  document.documentElement.style.setProperty('--nav-bar-height', nbHeight + 'px');
}
window.calibrateStatusBarPadding = calibrateSystemInsets;
window.onStatusBarHeightUpdated = function(h) {
  if (h && h > 0) {
    document.documentElement.style.setProperty('--status-bar-height', h + 'px');
  }
};
window.onSystemInsetsUpdated = function(topDp, bottomDp) {
  if (topDp && topDp > 0) {
    document.documentElement.style.setProperty('--status-bar-height', topDp + 'px');
  }
  if (bottomDp !== undefined && bottomDp !== null && bottomDp >= 0) {
    document.documentElement.style.setProperty('--nav-bar-height', bottomDp + 'px');
  }
};

function init() {
  calibrateSystemInsets();
  initNativeAudioEngine();
  initAudioEngine();

  const defTab = localStorage.getItem('lingxi_default_tab') || 'discover';
  defaultHomeTab = defTab;
  currentHomeTab = defTab;
  if (defTab === 'library') {
    if (typeof switchBottomTab === 'function') switchBottomTab('library');
  } else if (defTab === 'square') {
    if (typeof switchBottomTab === 'function') switchBottomTab('square');
    else switchHomeNavTab('square', true);
  } else if (defTab === 'settings') {
    if (typeof switchBottomTab === 'function') switchBottomTab('settings');
  } else {
    switchHomeNavTab('discover', true);
  }
  updateDefaultHomeTabUI();

  renderVinylDiscs();
  renderSongList();
  renderLibraryAlbumPills();
  renderDiscoverPane();
  if (typeof renderFavPane === 'function') renderFavPane();
  if (typeof renderPlaylistSquare === 'function') renderPlaylistSquare();
  if (typeof renderMinePage === 'function') renderMinePage();

  setTimeout(() => {
    const initNeedPicSongs = currentDiscoverSongs.filter(s => !s.cover && (s.pic_id || s.url_id));
    if (initNeedPicSongs.length > 0) {
      Promise.all(initNeedPicSongs.slice(0, 18).map(async song => {
        try {
          const url = await resolveSongCoverUrl(song);
          if (url) song.cover = url;
        } catch(e) {}
      })).then(() => {
        if (currentHomeTab === 'discover') renderDiscoverPane();
      });
    }
    if (typeof refreshRecommendations === 'function') refreshRecommendations(false);
  }, 100);
  const initialSong = currentPlaybackQueue[currentIndex];
  if (initialSong) {
    const initLrc = initialSong.lrc || (initialSong.isLocal ? '' : getCachedLyric(initialSong.title, initialSong.artist));
    if (initLrc) {
      const parsed = parseLrc(initLrc);
      // 仅当缓存拥有词级逐字时间轴（QRC / KRC）时才在上屏直接初始化，避免初始闪现单行长句
      if (parsed && parsed.length && parsed.some(l => l.words && l.words.length > 0)) {
        LYRICS_DATA = parsed;
        initLyricsList();
      }
    }
  }
  playMode = localStorage.getItem('yyrc_play_mode') || 'list';
  applyPlayModeUI(playMode);
  updateUI();
  updateClock();
  updateApiDescText();
  updateQualityDescText();
  updateCoverDisplayToggleUI();
  if (window.matchMedia) {
    try {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (currentThemeMode === 'auto') applyThemeMode();
      });
    } catch(e) {}
  }
  initThemeSettings();
  initGuideCarousel();
  initCardTapRipple();
  updateCacheStorageDisplay();
  updateDynamicAppVersion();
  initAudioFocusSetting();
  setInterval(updateClock, 1000);

  // APK 容器/真机手机打包自动适配：任何手机屏幕/打包容器均自动开启全屏沉浸纯净音乐应用，无需手动删改任何代码
  if (window.innerWidth <= 600 || window.location.search.includes('mode=apk') || window.IS_APK_MODE || window.Capacitor || window.cordova || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)) {
    document.body.classList.add('apk-mode');
    openXianyin();
  }
}

/* ================== 设置页卡片水墨温润触控（古风典雅、零阴影、无杂色微墨呼吸） ================== */
function initCardTapRipple() {
  let activeRow = null;
  let pressStartTime = 0;

  document.addEventListener('pointerdown', function(e) {
    const row = e.target.closest('.settings-item-row');
    if (!row) return;

    // 所有弹窗内彻底禁用高亮
    if (row.closest('.modal-overlay, .choose-playlist-modal, [class*="modal" i], [id*="modal" i]')) {
      return;
    }

    if (activeRow && activeRow !== row) {
      activeRow.classList.remove('is-pressed');
    }

    activeRow = row;
    pressStartTime = Date.now();
    row.classList.add('is-pressed');
  }, { passive: true });

  const handlePointerEnd = function() {
    if (activeRow) {
      const r = activeRow;
      activeRow = null;
      const elapsed = Date.now() - pressStartTime;
      // 轻点保留至少180ms让微墨舒缓渐现，随后以0.38s柔顺淡出，绝不突兀闪烁
      const remainDelay = Math.max(0, 180 - elapsed);
      setTimeout(() => {
        if (r) r.classList.remove('is-pressed');
      }, remainDelay);
    }
  };

  document.addEventListener('pointerup', handlePointerEnd, { passive: true });
  document.addEventListener('pointercancel', handlePointerEnd, { passive: true });
}

/* 统一空状态渲染：1:1 对齐 hhznx 世界书无条目格式（宣纸水墨线描插画 + 18px 深墨文案） */
function renderEmptyStateHtml(caption, opts) {
  const isCompact = !!(opts && opts.compact);
  const text = caption || '暂无内容';
  return `
    <div class="lx-empty-state${isCompact ? ' is-compact' : ''}">
      <svg class="lx-empty-svg" viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="35" cy="39" r="16.5" stroke-width="1.6"/>
        <circle cx="35" cy="39" r="5.2" stroke-width="1.4" opacity="0.45"/>
        <circle cx="35" cy="39" r="1.4" fill="currentColor" stroke="none" opacity="0.45"/>
        <path d="M24.5 31.5a13 13 0 0 1 11.5-5.5" stroke-width="1.3" stroke-dasharray="2.5 2" opacity="0.45"/>
        <path d="M44.5 47.5a13 13 0 0 1-11.5 4.5" stroke-width="1.3" stroke-dasharray="2.5 2" opacity="0.45"/>
        <circle cx="53.5" cy="34.5" r="8.5" fill="var(--bg-page)" stroke-width="1.6"/>
        <line x1="59.8" y1="40.8" x2="66" y2="47" stroke-width="1.8"/>
        <line x1="50.2" y1="34.5" x2="56.8" y2="34.5" stroke-width="1.2" opacity="0.35"/>
        <path d="M23 16l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z" fill="currentColor" stroke="none" opacity="0.35"/>
        <circle cx="60" cy="18" r="1.2" fill="currentColor" stroke="none" opacity="0.4"/>
      </svg>
      <div class="lx-empty-caption">${escapeHtml(text)}</div>
    </div>
  `;
}

/* 渲染私人专属曲目：随当前听/选中的歌单动态联动，红心歌单移除加收藏按钮 */
function renderSongList() {
  const container = document.getElementById('songsContainer');
  if (!container) return;

  if (!VINYL_ALBUMS[libraryTabIndex]) {
    libraryTabIndex = 0;
  }
  const curPlayingSong = currentPlaybackQueue[currentIndex];
  const activeAlb = VINYL_ALBUMS[libraryTabIndex] || VINYL_ALBUMS[0];
  const songs = (activeAlb && activeAlb.songs) || [];

  const titleEl = document.getElementById('songListPanelTitle');
  if (titleEl && activeAlb) {
    const defLabel = activeAlb.id === 'alb_all' ? '全部歌曲' : (activeAlb.id === 'alb_fav' ? '我喜欢的' : (activeAlb.id === 'alb_local' ? '本地歌曲' : activeAlb.title));
    titleEl.textContent = defLabel || '全部歌曲';
  }
  const countEl = document.getElementById('libraryTotalCountLabel');
  if (countEl) {
    countEl.textContent = String(songs.length);
  }
  const manageBtn = document.getElementById('libraryPlaylistManageBtn');
  if (manageBtn) {
    const isCustom = !!(activeAlb && activeAlb.id !== 'alb_all' && activeAlb.id !== 'alb_fav' && activeAlb.id !== 'alb_local' && !activeAlb.isOnlineNetease);
    manageBtn.style.display = isCustom ? 'inline-flex' : 'none';
  }

  if (songs.length === 0) {
    if (typeof syncLibrarySearchPlaceholder === 'function') syncLibrarySearchPlaceholder();
    if (activeAlb && activeAlb._songsLoading) {
      container.innerHTML = renderEmptyStateHtml('正在载入小芸音乐歌单...');
      if (typeof applyLibrarySearchFilter === 'function') applyLibrarySearchFilter({ keepScroll: true });
      return;
    }
    let emptyCaption = '曲库暂无曲目';
    if (activeAlb && activeAlb.id === 'alb_fav') emptyCaption = '暂无红心收藏曲目';
    else if (activeAlb && activeAlb.id === 'alb_local') emptyCaption = '暂无本地曲目';
    else if (activeAlb && activeAlb.id !== 'alb_all') emptyCaption = '该歌单暂无曲目';
    container.innerHTML = renderEmptyStateHtml(emptyCaption);
    if (typeof applyLibrarySearchFilter === 'function') applyLibrarySearchFilter({ keepScroll: true });
    return;
  }

  container.innerHTML = songs.map((song, idx) => {
    const isCurSong = curPlayingSong && (song.id === curPlayingSong.id);
    const isSelected = selectedSongIndices.has(idx);
    const coverUrl = song.cover || '';
    const searchText = [song.title || '', song.artist || '', song.album || ''].join(' ').toLowerCase();
    return `
      <div class="song-row ${isCurSong ? 'playing' : ''} ${isCurSong && !isPlaying ? 'is-paused' : ''} ${isSelected ? 'selected' : ''}" data-song-id="${escapeHtml(song.id || '')}" data-song-idx="${idx}" data-search-text="${escapeHtml(searchText)}" onclick="handleHomeSongClick(${idx})">
        <div class="multi-select-check-box" onclick="event.stopPropagation(); toggleSongSelection(${idx})">
          <svg viewBox="0 0 24 24" class="multi-check-svg"><polyline points="20 6 9 17 4 12"/></svg>
        </div>
        <div class="song-cover-mini" data-song-id="${escapeHtml(song.id || '')}" data-cover="${escapeHtml(coverUrl)}" onclick="event.stopPropagation(); if(isMultiSelectActive){toggleSongSelection(${idx});}else{playSongFromActiveAndOpenDetail(${idx});}" title="${isMultiSelectActive ? '勾选歌曲' : '点击查看详情'}">
          <div class="static-icon">
            <svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
          </div>
          ${(useExtractedCover && coverUrl) ? `
            <img src="${coverUrl}" class="song-cover-thumb" alt="cover" onerror="this.remove()">
          ` : ''}
          <div class="playing-bars ${isCurSong && !isPlaying ? 'paused' : ''}"><div class="bar"></div><div class="bar"></div><div class="bar"></div></div>
        </div>
        <div class="song-info">
          <div class="song-title">${escapeHtml(song.title)}</div>
          <div class="song-artist">${escapeHtml(song.artist)}</div>
        </div>
        <div class="song-actions-cluster">
          <div class="more-dots-btn" onclick="openSongMenu(event, ${idx})" title="更多操作">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="none">
              <circle cx="12" cy="5" r="1.75"></circle>
              <circle cx="12" cy="12" r="1.75"></circle>
              <circle cx="12" cy="19" r="1.75"></circle>
            </svg>
          </div>
        </div>
      </div>
    `;
  }).join('');

  if (typeof syncLibrarySearchPlaceholder === 'function') syncLibrarySearchPlaceholder();
  if (typeof applyLibrarySearchFilter === 'function') applyLibrarySearchFilter({ keepScroll: true });

  // 静默排查并补全无封面或低清失效封面的曲目
  if (useExtractedCover) {
    const needCovers = songs.filter(s => {
      if (!s) return false;
      if (s.cover) s.cover = normalizeHighResCoverUrl(s.cover);
      return isLowResCoverUrl(s.cover);
    });
    if (needCovers.length > 0) {
      setTimeout(() => {
        batchFillNetEaseCovers(needCovers.slice(0, 30));
      }, 300);
    }
  }
}

/* 渲染播放队列抽屉（1:1 对标参考图 2） */
function renderDrawerList() {
  const c = document.getElementById('drawerItemsList');
  if (!c) return;
  const countEl = document.getElementById('drawerCountText');
  if (countEl) countEl.textContent = currentPlaybackQueue.length;

  if (!currentPlaybackQueue.length) {
    c.innerHTML = `
      <div style="padding: 48px 20px; text-align: center; color: var(--ink-light);">
        <div style="font-size: 14.5px; font-weight: 500; margin-bottom: 6px; color: var(--ink-dark);">播放队列为空</div>
        <div style="font-size: 12px; color: var(--ink-gray);">去搜索或发现页点播喜欢的音乐吧</div>
      </div>
    `;
    return;
  }

  c.innerHTML = currentPlaybackQueue.map((song, idx) => {
    const isCurrent = (idx === currentIndex);
    const isCurPaused = (isCurrent && !isPlaying);
    const isFav = !!(song.isFav || (typeof ALL_LIBRARY_SONGS !== 'undefined' && ALL_LIBRARY_SONGS.some(s => s && s.id === song.id && s.isFav)));
    const safeArtist = escapeHtml(String(song.artist || '未知歌手').replace(/\s*[\/·]\s*/g, ' '));
    return `
      <div class="drawer-song-row ripple-btn ${isCurrent ? 'playing' : ''} ${isCurPaused ? 'is-paused' : ''}" data-song-id="${escapeHtml(song.id || '')}" data-song-idx="${idx}" onclick="playSongAtQueue(${idx})">
        <div class="drawer-song-index-col">
          ${isCurrent ? `
            <div class="drawer-playing-bars ${isCurPaused ? 'paused' : ''}">
              <span class="bar bar-1"></span>
              <span class="bar bar-2"></span>
              <span class="bar bar-3"></span>
            </div>
          ` : (idx + 1)}
        </div>
        <div class="drawer-song-text-wrap">
          <span class="drawer-song-title">${escapeHtml(song.title || '未知曲目')}</span>
          <span class="drawer-song-divider">-</span>
          <span class="drawer-song-artist">${safeArtist}</span>
        </div>
        <div class="drawer-song-actions-right">
          ${isCurrent ? `
            <div class="drawer-fav-btn fav-btn ${isFav ? 'active' : ''}" data-song-id="${escapeHtml(song.id || '')}" onclick="event.stopPropagation(); toggleQueueSongFav(${idx}, this, event)" title="${isFav ? '已收藏' : '收藏'}">
              <svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
            </div>
          ` : ''}
          <div class="drawer-remove-btn" onclick="event.stopPropagation(); removeSongFromQueueByIndex(${idx}, event)" title="删除">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.38" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function cyclePlaybackModeFromDrawer() {
  if (typeof togglePlayMode === 'function') {
    togglePlayMode();
  }
}

function promptClearPlaybackQueue() {
  if (!currentPlaybackQueue.length) {
    toast('当前播放列表已空');
    return;
  }
  showCustomConfirmModal({
    title: '清空播放列表',
    desc: '确定要清空当前的播放队列吗？',
    confirmText: '清空',
    danger: true,
    onConfirm: () => {
      currentPlaybackQueue = [];
      currentIndex = -1;
      isPlaying = false;
      if (typeof audioPlayer !== 'undefined' && audioPlayer) {
        try { audioPlayer.pause(); } catch(e) {}
      }
      renderDrawerList();
      toast('已清空播放列表');
    }
  });
}

function openAddToPlaylistFromDrawer() {
  if (!currentPlaybackQueue.length) {
    toast('当前播放列表暂无歌曲');
    return;
  }
  toast('已将当前播放队列收录');
}

function toggleQueueSongFav(idx, btn, event) {
  if (event && event.stopPropagation) {
    event.stopPropagation();
  }
  const song = currentPlaybackQueue[idx];
  if (!song) return;
  if (typeof toggleSongFav === 'function') {
    toggleSongFav(song.id, btn, event);
  }
}

function switchNavTab(tabIdx) {}

/* 从激活歌单点播某首歌曲（乐库行语境，跟随顶部 tab 索引而非当前浏览歌单） */
function playSongFromActivePlaylist(idx) {
  isDiscoverRecommendationQueue = false;
  currentPlayingAlbumIndex = libraryTabIndex;
  const activeAlb = VINYL_ALBUMS[libraryTabIndex] || VINYL_ALBUMS[0];
  currentPlaybackQueue = [...activeAlb.songs];
  playSongAtQueue(idx);
  if (typeof maybeAutoOpenPlayerOnSongTap === 'function') maybeAutoOpenPlayerOnSongTap();
}

/* 从主曲库点播某首歌曲 */
function playFromLibrary(idx) {
  isDiscoverRecommendationQueue = false;
  currentPlaybackQueue = [...ALL_LIBRARY_SONGS];
  playSongAtQueue(idx);
  if (typeof maybeAutoOpenPlayerOnSongTap === 'function') maybeAutoOpenPlayerOnSongTap();
}

