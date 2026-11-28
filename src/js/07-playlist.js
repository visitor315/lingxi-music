/* ================== 光碟与歌单交互 ================== */
function getAlbumCover(alb) {
  if (!alb) return '';
  /* 老歌单里存的可能是多年前的 200y200 地址，取的时候统一抬一次分辨率，
     否则详情页头图铺满整屏会明显发虚 */
  const upgrade = function (url) {
    const s = String(url);
    return (typeof upgradeSquareCoverUrl === 'function') ? upgradeSquareCoverUrl(s) : s;
  };
  if (alb.customCover && /^(https?:|data:image\/)/i.test(String(alb.customCover))) return upgrade(alb.customCover);
  if (alb.cover && /^(https?:|data:image\/)/i.test(String(alb.cover))) return upgrade(alb.cover);
  if (Array.isArray(alb.songs) && alb.songs.length > 0) {
    for (let i = alb.songs.length - 1; i >= 0; i--) {
      const s = alb.songs[i];
      if (s && s.cover && /^(https?:|data:image\/)/i.test(String(s.cover))) {
        return upgrade(s.cover);
      }
    }
  }
  return '';
}

function pickFirstValidCover(list, excludeSet) {
  if (!Array.isArray(list)) return '';
  const item = list.find(s => {
    const c = s && (s.cover || s.pic);
    return c && String(c).startsWith('http') && (!excludeSet || !excludeSet.has(c));
  });
  if (item) return item.cover || item.pic;
  if (excludeSet) return '';
  const fallback = list.find(s => s && (s.cover || s.pic) && String(s.cover || s.pic).startsWith('http'));
  return fallback ? (fallback.cover || fallback.pic) : '';
}

function getDiscoverHeroCardConfigs() {
  if (!topRecommendedTracks || topRecommendedTracks.length === 0) {
    if (typeof initTopRecommendedTracks === 'function') initTopRecommendedTracks();
  }
  const allAlb = (VINYL_ALBUMS || []).find(a => a.id === 'alb_all') || (VINYL_ALBUMS || [])[0];
  const favAlb = (VINYL_ALBUMS || []).find(a => a.id === 'alb_fav');
  const sec1 = Array.isArray(currentDiscoverSections) ? currentDiscoverSections[1] : null;
  const sec2 = Array.isArray(currentDiscoverSections) ? currentDiscoverSections[2] : null;
  const target = (topRecommendedTracks && topRecommendedTracks[activeTopTrackIndex]) || (topRecommendedTracks && topRecommendedTracks[0]);

  const used = new Set();
  const dailyCover = (target && (target.cover || target.pic)) || pickFirstValidCover(topRecommendedTracks);
  if (dailyCover) used.add(dailyCover);

  const radarCover = pickFirstValidCover(allAlb && allAlb.songs, used)
    || pickFirstValidCover(topRecommendedTracks, used)
    || getAlbumCover(allAlb)
    || dailyCover;
  if (radarCover) used.add(radarCover);

  const heartCover = pickFirstValidCover(favAlb && favAlb.songs, used)
    || pickFirstValidCover(sec1 && sec1.songs, used)
    || pickFirstValidCover(topRecommendedTracks, used)
    || getAlbumCover(favAlb)
    || dailyCover;
  if (heartCover) used.add(heartCover);

  const nightCover = pickFirstValidCover(sec2 && sec2.songs, used)
    || pickFirstValidCover(topRecommendedTracks, used)
    || dailyCover;

  const dailySub = (target && (target.name || target.title))
    ? `今日精选 - ${formatCleanTitle(target.name || target.title)}`
    : '今天限定好歌推荐';

  return [
    {
      id: 'daily',
      badge: '',
      title: '每日推荐',
      sub: dailySub,
      cover: dailyCover,
      tone: 'tone-warm',
      onclick: 'handleHeroCardClick("daily")'
    },
    {
      id: 'radar',
      badge: '',
      title: '雷达歌单',
      sub: '反复聆听你爱的歌',
      cover: radarCover,
      tone: 'tone-emerald',
      onclick: 'handleHeroCardClick("radar")'
    },
    {
      id: 'heart',
      badge: '',
      title: '心动模式',
      sub: '红心歌曲和相似推荐',
      cover: heartCover,
      tone: 'tone-plum',
      onclick: 'handleHeroCardClick("heart")'
    },
    {
      id: 'night',
      badge: '',
      title: '深夜私享',
      sub: '静谧时光沉浸聆听',
      cover: nightCover,
      tone: 'tone-slate',
      onclick: 'handleHeroCardClick("night")'
    }
  ];
}

function handleHeroCardClick(mode) {
  if (mode === 'daily') {
    togglePlayCurrentRadioAlbum();
    return;
  }
  if (mode === 'radar') {
    const allIdx = VINYL_ALBUMS.findIndex(a => a.id === 'alb_all');
    const targetAlb = VINYL_ALBUMS[allIdx !== -1 ? allIdx : 0];
    if (targetAlb && targetAlb.songs && targetAlb.songs.length > 0) {
      isDiscoverRecommendationQueue = false;
      currentPlayingAlbumIndex = (allIdx !== -1 ? allIdx : 0);
      currentPlaybackQueue = [...targetAlb.songs];
      currentIndex = 0;
      playSongAtQueue(0);
      toast('开启雷达歌单漫游');
    } else {
      playDiscoverSection(0);
    }
    return;
  }
  if (mode === 'heart') {
    const favAlb = VINYL_ALBUMS.find(a => a.id === 'alb_fav');
    if (favAlb && favAlb.songs && favAlb.songs.length > 0) {
      isDiscoverRecommendationQueue = false;
      currentPlayingAlbumIndex = VINYL_ALBUMS.indexOf(favAlb);
      currentPlaybackQueue = [...favAlb.songs];
      currentIndex = 0;
      playSongAtQueue(0);
      toast('已开启心动红心模式');
    } else if (Array.isArray(currentDiscoverSections) && currentDiscoverSections[1]) {
      playDiscoverSection(1);
    } else {
      playDiscoverSection(0);
    }
    return;
  }
  if (mode === 'night') {
    if (Array.isArray(currentDiscoverSections) && currentDiscoverSections[2]) {
      playDiscoverSection(2);
    } else {
      playDiscoverSection(0);
    }
  }
}

function openDiscoverFavoritePlaylist() {
  const favIdx = VINYL_ALBUMS.findIndex(a => a.id === 'alb_fav');
  if (favIdx !== -1) {
    openPlaylistDetail(favIdx);
  } else if (typeof switchBottomTab === 'function') {
    switchBottomTab('library');
  }
}

function renderVinylDiscs() {
  const heroContainer = document.getElementById('discoverHeroCards');
  if (heroContainer) {
    const cards = getDiscoverHeroCardConfigs();
    const curPlayingSong = currentPlaybackQueue[currentIndex];
    const target = topRecommendedTracks[activeTopTrackIndex];
    const isDailyPlaying = isPlaying && curPlayingSong && target && isSameSongIdentifier(curPlayingSong, target);
    const pillIcons = {
      daily: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>',
      radar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>',
      heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
      night: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>'
    };

    heroContainer.innerHTML = cards.map(c => {
      const isActive = (c.id === 'daily' && isDailyPlaying);
      const iconSvg = pillIcons[c.id] || pillIcons.daily;
      return `
        <button type="button" class="discover-quick-pill ripple-btn ${isActive ? 'playing' : ''}" onclick='${c.onclick}'>
          <span class="discover-quick-pill-icon">${iconSvg}</span>
          <span class="discover-quick-pill-label">${escapeHtml(c.title)}</span>
        </button>
      `;
    }).join('');
    heroContainer.scrollLeft = 0;
  }
}

function updateFixedRadioCardUI() {
  renderVinylDiscs();
}

function extractCardGlowColor(imgUrl) {
  const card = document.querySelector('.fixed-radio-card');
  if (!card) return;
  const setDefaultGlow = () => {
    card.style.setProperty('--card-glow-1', 'rgba(75, 180, 220, 0.85)');
    card.style.setProperty('--card-glow-2', 'rgba(245, 165, 125, 0.78)');
    card.style.setProperty('--card-glow-3', 'rgba(145, 205, 250, 0.72)');
  };

  if (!imgUrl) {
    setDefaultGlow();
    return;
  }

  const img = new Image();
  img.crossOrigin = 'Anonymous';
  img.onload = function() {
    try {
      const cvs = document.createElement('canvas');
      cvs.width = 16; cvs.height = 16;
      const ctx = cvs.getContext('2d');
      ctx.drawImage(img, 0, 0, 16, 16);
      const data = ctx.getImageData(0, 0, 16, 16).data;
      let rSum = 0, gSum = 0, bSum = 0, count = 0;
      for (let i = 0; i < data.length; i += 16) {
        rSum += data[i]; gSum += data[i+1]; bSum += data[i+2]; count++;
      }
      const r = rSum / count;
      const g = gSum / count;
      const b = bSum / count;

      // 转换为 HSL 并校准饱和度与高明度，确保呈现纯净、通透的宣纸水粉轻云质感，绝不浑浊
      const rNorm = r / 255, gNorm = g / 255, bNorm = b / 255;
      const max = Math.max(rNorm, gNorm, bNorm), min = Math.min(rNorm, gNorm, bNorm);
      let h = 0, s = 0, l = (max + min) / 2;
      if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
          case rNorm: h = (gNorm - bNorm) / d + (gNorm < bNorm ? 6 : 0); break;
          case gNorm: h = (bNorm - rNorm) / d + 2; break;
          case bNorm: h = (rNorm - gNorm) / d + 4; break;
        }
        h = Math.round(h * 60);
      }

      // 保持清透雅致的浅云色温
      const hue1 = h;
      const hue2 = (h + 38) % 360;
      const hue3 = (h + 312) % 360;
      const sat = Math.max(65, Math.min(90, Math.round(s * 100) || 75));
      const light = 66; // 66% 饱满通透明亮，流转流动感极强

      card.style.setProperty('--card-glow-1', `hsla(${hue1}, ${sat}%, ${light}%, 0.88)`);
      card.style.setProperty('--card-glow-2', `hsla(${hue2}, ${sat}%, ${light + 4}%, 0.78)`);
      card.style.setProperty('--card-glow-3', `hsla(${hue3}, ${sat}%, ${light - 2}%, 0.72)`);
    } catch(e) {
      setDefaultGlow();
    }
  };
  img.onerror = setDefaultGlow;
  img.src = imgUrl;
}

let isProgrammaticVinylScroll = false;
let programmaticVinylScrollTimer = null;

function scrollVinylToTrack(idx, smooth = true) {
  const count = topRecommendedTracks ? topRecommendedTracks.length : 1;
  const validIdx = Math.min(count - 1, Math.max(0, idx));
  activeTopTrackIndex = validIdx;
  updateFixedRadioCardUI();
}

function handleStreamCardClick(idx) {
  playTopRecommendedTrack(idx, false);
}

function handleVinylScroll(el) {
  if (isProgrammaticVinylScroll) return;
  const step = 108;
  const count = topRecommendedTracks ? topRecommendedTracks.length : 1;
  const newIdx = Math.min(count - 1, Math.max(0, Math.round(el.scrollLeft / step)));
  if (newIdx !== activeTopTrackIndex) {
    activeTopTrackIndex = newIdx;
    updateFixedRadioCardUI();
  }
  if (newIdx >= count - 3) {
    if (typeof ensureMoreRecommendationsSilently === 'function') {
      ensureMoreRecommendationsSilently(true);
    }
  }
}

function openCurrentRadioAlbum() {
  const target = topRecommendedTracks[activeTopTrackIndex];
  if (!target) return;
  const curPlayingSong = currentPlaybackQueue[currentIndex];
  const isCurrentTarget = curPlayingSong && isSameSongIdentifier(curPlayingSong, target);

  if (isCurrentTarget) {
    openPlayerFull();
  } else {
    playTopRecommendedTrack(activeTopTrackIndex, true);
  }
}

function togglePlayCurrentRadioAlbum() {
  const target = topRecommendedTracks[activeTopTrackIndex];
  if (!target) return;
  const curPlayingSong = currentPlaybackQueue[currentIndex];
  const isCurrentTarget = curPlayingSong && isSameSongIdentifier(curPlayingSong, target);

  if (isCurrentTarget) {
    togglePlayState();
  } else {
    playTopRecommendedTrack(activeTopTrackIndex, false);
  }
}

function playTopRecommendedTrack(idx, openFull = true) {
  if (!topRecommendedTracks || !topRecommendedTracks[idx]) return;
  scrollVinylToTrack(idx, true);

  isDiscoverRecommendationQueue = true;

  // 将顶部推荐曲目与发现页所有板块歌曲合并，构建完整播放队列
  const queue = topRecommendedTracks.map((song, sIdx) => convertSongToQueueTrack(song, sIdx));

  (currentDiscoverSongs || []).forEach(dSong => {
    const exists = queue.some(q => isSameSongIdentifier(q, dSong));
    if (!exists) {
      queue.push(convertSongToQueueTrack(dSong, -1));
    }
  });

  currentPlaybackQueue = queue;
  currentIndex = idx;
  if (openFull) {
    openPlayerFull();
  }
  playSongAtQueue(idx);

  // 接近末尾时静默预加载
  if (idx >= currentPlaybackQueue.length - 3 || idx >= (topRecommendedTracks.length - 3)) {
    if (typeof ensureMoreRecommendationsSilently === 'function') {
      ensureMoreRecommendationsSilently();
    }
  }
}

/* ================== 乐库歌单切换与播放（第二页：我的曲库） ================== */
function scrollVinylToAlbum(idx, smooth = true) {
  activeRadioIndex = Math.min(VINYL_ALBUMS.length - 1, Math.max(0, idx));
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (alb && !alb.isOnlineNetease) {
    libraryTabIndex = activeRadioIndex;
  }
  renderLibraryAlbumPills();
  renderSongList();
}

function togglePlayCurrentLibraryAlbum() {
  if (typeof isGhostClickBlocked === 'function' && isGhostClickBlocked()) return;
  const overlay = document.getElementById('createPlaylistModalOverlay');
  if (overlay && overlay.classList.contains('active')) return;
  const targetIdx = (VINYL_ALBUMS[libraryTabIndex] ? libraryTabIndex : activeRadioIndex);
  activeRadioIndex = targetIdx;
  const alb = VINYL_ALBUMS[targetIdx];
  if (!alb || !alb.songs || alb.songs.length === 0) {
    toast('当前歌单暂无歌曲');
    return;
  }
  if (currentPlayingAlbumIndex === targetIdx && isPlaying) {
    togglePlayState();
  } else {
    isDiscoverRecommendationQueue = false;
    currentPlayingAlbumIndex = targetIdx;
    currentPlaybackQueue = [...alb.songs];
    if (typeof maybeAutoOpenPlayerOnSongTap === 'function') maybeAutoOpenPlayerOnSongTap();
    else openPlayerFull();
    playSongAtQueue(0);
    toast(`开始播放「${alb.title}」`);
  }
}

function playCurrentRadioAlbum() {
  togglePlayCurrentLibraryAlbum();
}

function playCuratedPlaylist() {
  togglePlayCurrentLibraryAlbum();
}

function shufflePlayCuratedPlaylist() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb || !alb.songs || alb.songs.length === 0) {
    if (typeof toast === 'function') toast('当前歌单暂无歌曲');
    return;
  }
  const randomIdx = Math.floor(Math.random() * alb.songs.length);
  if (typeof playMode !== 'undefined') {
    playMode = 2;
    if (typeof updatePlayModeUI === 'function') updatePlayModeUI();
  }
  playSongFromAlbum(randomIdx);
}

/* ================== 歌单多选管理系统（方框复选，绝无圆形选中效果） ================== */
let isMultiSelectActive = false;
let selectedSongIndices = new Set();

function enterMultiSelectMode() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb || !alb.songs || alb.songs.length === 0) {
    toast('歌单暂无歌曲可供多选');
    return;
  }
  isMultiSelectActive = true;
  selectedSongIndices.clear();
  const detailView = document.getElementById('viewPlaylistDetail');
  if (detailView) detailView.classList.add('multi-mode');
  const normalBar = document.getElementById('playlistNormalControlBar');
  if (normalBar) normalBar.style.display = 'none';
  const multiBar = document.getElementById('playlistMultiControlBar');
  if (multiBar) multiBar.style.display = 'flex';
  updateMultiSelectUI();
  syncMultiSelectRowsUi();
}

function exitMultiSelectMode() {
  isMultiSelectActive = false;
  selectedSongIndices.clear();
  window._batchAddSongs = null;
  const detailView = document.getElementById('viewPlaylistDetail');
  if (detailView) detailView.classList.remove('multi-mode');
  const normalBar = document.getElementById('playlistNormalControlBar');
  if (normalBar) normalBar.style.display = 'flex';
  const multiBar = document.getElementById('playlistMultiControlBar');
  if (multiBar) multiBar.style.display = 'none';
  const dock = document.getElementById('multiSelectActionDock');
  if (dock) dock.classList.remove('active');
  syncMultiSelectRowsUi();
}

let _homeMultiScrollComp = 0;

function enterHomeMultiSelectMode() {
  if (typeof isLibrarySearchOpen === 'function' && isLibrarySearchOpen() && typeof closeLibrarySearch === 'function') {
    closeLibrarySearch({ skipScrollRestore: true });
  }
  activeRadioIndex = (VINYL_ALBUMS[libraryTabIndex] ? libraryTabIndex : 0);
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb || !alb.songs || alb.songs.length === 0) {
    toast('当前曲目库暂无歌曲可供多选');
    return;
  }
  const panel = document.querySelector('#paneLibrary .song-list-panel');
  const subBar = document.getElementById('librarySubBar');
  const subBarH = subBar ? subBar.offsetHeight : 0;
  const prevScrollTop = panel ? panel.scrollTop : 0;
  isMultiSelectActive = true;
  selectedSongIndices.clear();
  if (panel) panel.classList.add('multi-mode');
  /* 单行顶栏替换「乐库」大标题，同步隐藏副栏并在已滚动时补偿位移 */
  document.body.classList.add('home-multi-select-on');
  if (panel && subBarH > 0 && prevScrollTop > 0) {
    _homeMultiScrollComp = Math.min(prevScrollTop, subBarH);
    panel.scrollTop = Math.max(0, prevScrollTop - _homeMultiScrollComp);
  } else {
    _homeMultiScrollComp = 0;
  }
  updateMultiSelectUI();
  syncMultiSelectRowsUi();
}

function exitHomeMultiSelectMode() {
  isMultiSelectActive = false;
  selectedSongIndices.clear();
  window._batchAddSongs = null;
  const panel = document.querySelector('#paneLibrary .song-list-panel');
  const comp = _homeMultiScrollComp;
  _homeMultiScrollComp = 0;
  if (panel) panel.classList.remove('multi-mode');
  document.body.classList.remove('home-multi-select-on');
  if (panel && comp > 0 && panel.scrollTop > 0) {
    panel.scrollTop += comp;
  }
  syncMultiSelectRowsUi();
}

function isSongUnorganized(song) {
  if (!song) return false;
  if (song.isFav) return false;
  const favAlb = VINYL_ALBUMS.find(a => a.id === 'alb_fav');
  if (favAlb && favAlb.songs && favAlb.songs.some(s => s.id === song.id || (s.title === song.title && s.artist === song.artist))) {
    return false;
  }
  const customAlbums = VINYL_ALBUMS.filter(a => a.id !== 'alb_all' && a.id !== 'alb_fav');
  for (const a of customAlbums) {
    if (a.songs && a.songs.some(s => s.id === song.id || (s.title === song.title && s.artist === song.artist))) {
      return false;
    }
  }
  return true;
}

function getUnorganizedSongIndices(alb) {
  if (!alb || !alb.songs) return [];
  const indices = [];
  alb.songs.forEach((s, idx) => {
    if (isSongUnorganized(s)) indices.push(idx);
  });
  return indices;
}

function toggleSelectAllSongs() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb || !alb.songs || alb.songs.length === 0) return;

  const isAllAlbum = (alb.id === 'alb_all');
  const unorganizedIndices = isAllAlbum ? getUnorganizedSongIndices(alb) : [];

  if (isAllAlbum) {
    const allSelected = (selectedSongIndices.size === alb.songs.length);
    const unorganizedAllSelected = (unorganizedIndices.length > 0 &&
      selectedSongIndices.size === unorganizedIndices.length &&
      unorganizedIndices.every(idx => selectedSongIndices.has(idx)));

    if (allSelected) {
      // 态 3 -> 取消全选
      selectedSongIndices.clear();
      toast('已取消全选');
    } else if (unorganizedAllSelected) {
      // 态 2 -> 全选全部歌曲
      selectedSongIndices.clear();
      alb.songs.forEach((_, idx) => selectedSongIndices.add(idx));
      toast(`已全选${alb.songs.length}首歌曲`);
    } else {
      // 态 1 -> 优先全选未整理歌曲
      if (unorganizedIndices.length > 0) {
        selectedSongIndices.clear();
        unorganizedIndices.forEach(idx => selectedSongIndices.add(idx));
        toast(`已勾选${unorganizedIndices.length}首未整理歌曲`);
      } else {
        selectedSongIndices.clear();
        alb.songs.forEach((_, idx) => selectedSongIndices.add(idx));
        toast(`已全选${alb.songs.length}首歌曲`);
      }
    }
  } else {
    // 普通歌单：常规全选 / 取消全选
    if (selectedSongIndices.size === alb.songs.length) {
      selectedSongIndices.clear();
    } else {
      selectedSongIndices.clear();
      alb.songs.forEach((_, idx) => selectedSongIndices.add(idx));
    }
  }

  updateMultiSelectUI();
  syncMultiSelectRowsUi();
}

const toggleHomeSelectAllSongs = toggleSelectAllSongs;

function syncMultiSelectRowsUi() {
  const containers = [
    document.getElementById('songsContainer'),
    document.getElementById('playlistSongsBox'),
    document.getElementById('playlistDetailSongsList'),
    document.getElementById('songListContainer')
  ].filter(Boolean);
  containers.forEach(container => {
    const rows = container.querySelectorAll('.song-row');
    rows.forEach(row => {
      const sIdxStr = row.getAttribute('data-song-idx');
      if (sIdxStr === null) return;
      const sIdx = parseInt(sIdxStr, 10);
      const isSelected = selectedSongIndices.has(sIdx);
      row.classList.toggle('selected', isSelected);
      const cb = row.querySelector('.multi-select-check-box');
      if (cb) cb.classList.toggle('checked', isSelected);
    });
  });
}
window.syncMultiSelectRowsUi = syncMultiSelectRowsUi;

function toggleSongSelection(sIdx) {
  if (selectedSongIndices.has(sIdx)) {
    selectedSongIndices.delete(sIdx);
  } else {
    selectedSongIndices.add(sIdx);
  }
  updateMultiSelectUI();
  syncMultiSelectRowsUi();
}

function updateMultiSelectUI() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  const count = selectedSongIndices.size;
  const isAll = (alb && alb.id === 'alb_all');
  const removeLabel = isAll ? '删除歌曲' : '移出歌单';
  const hasSelection = count > 0;
  const unorganizedIndices = isAll ? getUnorganizedSongIndices(alb) : [];

  let selectBtnLabel = '全选';
  if (alb && alb.songs && alb.songs.length > 0) {
    if (count === alb.songs.length) {
      selectBtnLabel = '取消全选';
    } else if (isAll) {
      const isUnorgSelected = (unorganizedIndices.length > 0 &&
        count === unorganizedIndices.length &&
        unorganizedIndices.every(idx => selectedSongIndices.has(idx)));
      if (isUnorgSelected) {
        selectBtnLabel = '全选';
      } else {
        selectBtnLabel = (unorganizedIndices.length > 0) ? '选未整理' : '全选';
      }
    }
  }

  const isAllSelected = (alb && alb.songs && alb.songs.length > 0 && count === alb.songs.length);
  const playlistHeaderBox = document.getElementById('playlistHeaderSelectAllBox');
  if (playlistHeaderBox) playlistHeaderBox.classList.toggle('checked', isAllSelected);

  // 1. 歌单详情页内多选控件
  const toggleBtn = document.getElementById('multiSelectAllToggleBtn');
  if (toggleBtn) toggleBtn.textContent = selectBtnLabel;
  const removeBtnText = document.getElementById('multiDockRemoveBtnText');
  if (removeBtnText) removeBtnText.textContent = removeLabel;
  const nextBtn = document.getElementById('multiDockPlayNextBtn');
  const addBtn = document.getElementById('multiDockAddPlaylistBtn');
  const downloadBtn = document.getElementById('multiDockDownloadBtn');
  const removeBtn = document.getElementById('multiDockRemoveBtn');
  if (nextBtn) nextBtn.classList.toggle('disabled', !hasSelection);
  if (addBtn) addBtn.classList.toggle('disabled', !hasSelection);
  if (downloadBtn) downloadBtn.classList.toggle('disabled', !hasSelection);
  if (removeBtn) removeBtn.classList.toggle('disabled', !hasSelection);

  // 2. 首页私人专属曲目多选顶栏：已选数量 + 全选态 + 操作图标禁用态
  const homeCount = document.getElementById('homeMultiSelectCount');
  if (homeCount) homeCount.textContent = String(count);
  const homeSelectAllBtn = document.getElementById('homeMultiSelectAllBtn');
  if (homeSelectAllBtn) {
    homeSelectAllBtn.title = selectBtnLabel;
    homeSelectAllBtn.setAttribute('aria-label', selectBtnLabel);
    homeSelectAllBtn.classList.toggle('is-all-selected', !!isAllSelected);
  }
  const homeNextBtn = document.getElementById('homeMultiDockPlayNextBtn');
  const homeAddBtn = document.getElementById('homeMultiDockAddPlaylistBtn');
  const homeDownloadBtn = document.getElementById('homeMultiDockDownloadBtn');
  const homeRemoveBtn = document.getElementById('homeMultiDockRemoveBtn');
  if (homeNextBtn) homeNextBtn.classList.toggle('disabled', !hasSelection);
  if (homeAddBtn) homeAddBtn.classList.toggle('disabled', !hasSelection);
  if (homeDownloadBtn) homeDownloadBtn.classList.toggle('disabled', !hasSelection);
  if (homeRemoveBtn) homeRemoveBtn.classList.toggle('disabled', !hasSelection);

  // 3. 歌单详情页多选顶栏：已选数量 + 批量操作图标禁用态
  const playlistTopCount = document.getElementById('playlistMultiSelectCount');
  if (playlistTopCount) playlistTopCount.textContent = String(count);
  const playlistTopNextBtn = document.getElementById('playlistMultiPlayNextBtn');
  const playlistTopAddBtn = document.getElementById('playlistMultiAddPlaylistBtn');
  const playlistTopDownloadBtn = document.getElementById('playlistMultiDownloadBtn');
  const playlistTopRemoveBtn = document.getElementById('playlistMultiRemoveBtn');
  if (playlistTopNextBtn) playlistTopNextBtn.classList.toggle('disabled', !hasSelection);
  if (playlistTopAddBtn) playlistTopAddBtn.classList.toggle('disabled', !hasSelection);
  if (playlistTopDownloadBtn) playlistTopDownloadBtn.classList.toggle('disabled', !hasSelection);
  if (playlistTopRemoveBtn) playlistTopRemoveBtn.classList.toggle('disabled', !hasSelection);
}

function handleHomeSongClick(sIdx) {
  const libInput = document.getElementById('librarySearchInput');
  if (libInput && document.activeElement === libInput) {
    libInput.blur();
  }
  if (isMultiSelectActive) {
    toggleSongSelection(sIdx);
  } else {
    playSongFromActivePlaylist(sIdx);
  }
}

function handlePlaylistSongClick(sIdx) {
  if (isMultiSelectActive) {
    toggleSongSelection(sIdx);
  } else {
    playSongFromAlbum(sIdx);
  }
}

function executeBatchPlayNext() {
  if (typeof isFavMultiSelectActive !== 'undefined' && isFavMultiSelectActive) {
    if (selectedFavSongIndices.size === 0) {
      toast('请先选择要操作的歌曲');
      return;
    }
    const songs = (typeof getSortedFavSongs === 'function') ? getSortedFavSongs() : [];
    const selectedSongs = Array.from(selectedFavSongIndices).sort((a,b)=>a-b).map(i => convertSongToQueueTrack(songs[i], i)).filter(Boolean);
    currentPlaybackQueue.splice(currentIndex + 1, 0, ...selectedSongs);
    if (typeof renderDrawerList === 'function') renderDrawerList();
    toast(`已将 ${selectedSongs.length} 首歌曲添加至下一首播放`);
    if (typeof exitFavMultiSelectMode === 'function') exitFavMultiSelectMode();
    return;
  }
  if (selectedSongIndices.size === 0) {
    toast('请先选择要操作的歌曲');
    return;
  }
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb || !alb.songs) return;
  const selectedSongs = Array.from(selectedSongIndices).sort((a,b)=>a-b).map(i => alb.songs[i]).filter(Boolean);
  currentPlaybackQueue.splice(currentIndex + 1, 0, ...selectedSongs);
  renderDrawerList();
  toast(`已将 ${selectedSongs.length} 首歌曲添加至下一首播放`);
  exitMultiSelectMode();
  exitHomeMultiSelectMode();
}

function executeBatchAddToPlaylist() {
  if (typeof isFavMultiSelectActive !== 'undefined' && isFavMultiSelectActive) {
    if (selectedFavSongIndices.size === 0) {
      toast('请先选择要操作的歌曲');
      return;
    }
    const songs = (typeof getSortedFavSongs === 'function') ? getSortedFavSongs() : [];
    window._batchAddSongs = Array.from(selectedFavSongIndices).sort((a,b)=>a-b).map(i => convertSongToQueueTrack(songs[i], i)).filter(Boolean);
    openChoosePlaylistModal();
    return;
  }
  if (selectedSongIndices.size === 0) {
    toast('请先选择要操作的歌曲');
    return;
  }
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb || !alb.songs) return;
  window._batchAddSongs = Array.from(selectedSongIndices).sort((a,b)=>a-b).map(i => alb.songs[i]).filter(Boolean);
  openChoosePlaylistModal();
}

async function executeBatchDownload() {
  if (typeof isFavMultiSelectActive !== 'undefined' && isFavMultiSelectActive) {
    if (selectedFavSongIndices.size === 0) {
      toast('请先选择要操作的歌曲');
      return;
    }
    const songs = (typeof getSortedFavSongs === 'function') ? getSortedFavSongs() : [];
    const selectedSongs = Array.from(selectedFavSongIndices).sort((a,b)=>a-b).map(i => songs[i]).filter(Boolean);
    toast(`开始批量下载选中的 ${selectedSongs.length} 首歌曲`);
    for (const s of selectedSongs) {
      if (typeof downloadSongFile === 'function') {
        try {
          await downloadSongFile(s);
        } catch(e) {
          console.warn('Batch download item error:', e);
        }
      }
    }
    if (typeof exitFavMultiSelectMode === 'function') exitFavMultiSelectMode();
    return;
  }
  if (selectedSongIndices.size === 0) {
    toast('请先选择要操作的歌曲');
    return;
  }
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb || !alb.songs) return;
  const selectedSongs = Array.from(selectedSongIndices).sort((a,b)=>a-b).map(i => alb.songs[i]).filter(Boolean);
  toast(`开始批量下载选中的 ${selectedSongs.length} 首歌曲`);
  for (const s of selectedSongs) {
    if (typeof downloadSongFile === 'function') {
      try {
        await downloadSongFile(s);
      } catch(e) {
        console.warn('Batch download item error:', e);
      }
    }
  }
}

function executeBatchRemoveFromPlaylist() {
  if (typeof isFavMultiSelectActive !== 'undefined' && isFavMultiSelectActive) {
    toast('心选推荐歌曲不支持从曲库中移除');
    return;
  }
  if (selectedSongIndices.size === 0) {
    toast('请先选择要操作的歌曲');
    return;
  }
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb || !alb.songs) return;
  const count = selectedSongIndices.size;
  const isAll = (alb.id === 'alb_all');

  openUniversalConfirm({
    title: isAll ? '批量删除歌曲' : '批量移出歌曲',
    desc: isAll
      ? `确定要将选中的 ${count} 首歌曲从全部曲库中彻底删除吗？此操作将同步从所有歌单中清理。`
      : `确定要将选中的 ${count} 首歌曲从「${alb.title}」中移出吗？（全部歌曲中仍将保留）`,
    confirmText: isAll ? '删除' : '移出',
    isDanger: true,
    onConfirm: () => {
      const toRemoveIndices = new Set(selectedSongIndices);
      const toRemoveSongs = Array.from(toRemoveIndices).map(i => alb.songs[i]).filter(Boolean);
      if (isAll) {
        const toRemoveIds = new Set(toRemoveSongs.map(s => s.id));
        ALL_LIBRARY_SONGS = ALL_LIBRARY_SONGS.filter(s => !toRemoveIds.has(s.id));
        VINYL_ALBUMS.forEach(a => {
          if (a.songs) a.songs = a.songs.filter(s => !toRemoveIds.has(s.id));
        });
        currentPlaybackQueue = currentPlaybackQueue.filter(s => !toRemoveIds.has(s.id));
        persistData();
        toast(`已从曲库删除 ${count} 首歌曲`);
      } else {
        alb.songs = alb.songs.filter((s, idx) => !toRemoveIndices.has(idx));
        if (alb.id === 'alb_fav') {
          toRemoveSongs.forEach(rem => {
            ALL_LIBRARY_SONGS.forEach(ls => {
              if (!ls || !rem) return;
              const same = (ls.id && rem.id && ls.id === rem.id)
                || (typeof isSameSongIdentifier === 'function' && isSameSongIdentifier(ls, rem))
                || (ls.title === rem.title && (ls.artist || '') === (rem.artist || ''));
              if (same) ls.isFav = false;
            });
          });
        }
        persistData();
        toast(`已移出 ${count} 首歌曲`);
      }
      exitMultiSelectMode();
      exitHomeMultiSelectMode();
      renderSongList();
      renderDrawerList();
      if (typeof renderPlaylistSquareContent === 'function') renderPlaylistSquareContent();
      const detailEl = document.getElementById('viewPlaylistDetail');
      if (detailEl && detailEl.classList.contains('active')) {
        openPlaylistDetail(activeRadioIndex);
      }
      updateUI();
    }
  });
}

/* 打开歌单详情：根据是否包含玫瑰花动态切换封面展示 */
function renderPlaylistDetailSongsOnly() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  const pSongsBox = document.getElementById('playlistSongsBox');
  if (!alb || !pSongsBox) return;

  const curPlayingSong = currentPlaybackQueue[currentIndex];

  const normalControlBar = document.getElementById('playlistNormalControlBar');
  if (normalControlBar) {
    normalControlBar.style.display = (alb.songs && alb.songs.length > 0) ? 'flex' : 'none';
  }

  if (!alb.songs || alb.songs.length === 0) {
    pSongsBox.classList.add('is-empty');
    const emptyCenterHtml = (typeof renderEmptyStateHtml === 'function')
      ? renderEmptyStateHtml('暂无内容', { compact: true })
      : '<div class="playlist-empty-text">暂无内容</div>';
    if (alb.id === 'alb_local') {
      pSongsBox.innerHTML = `
        <div class="playlist-empty-state">
          <div class="playlist-empty-center">${emptyCenterHtml}</div>
          <div class="playlist-empty-bottom">
            <button type="button" class="playlist-empty-primary-btn ripple-btn" onclick="scanDeviceLocalMusic()">扫描本地音乐</button>
            <button type="button" class="playlist-empty-sub-btn" onclick="triggerFileImport()">手动选择音频文件</button>
          </div>
        </div>
      `;
    } else {
      pSongsBox.innerHTML = `
        <div class="playlist-empty-state">
          <div class="playlist-empty-center">${emptyCenterHtml}</div>
          <div class="playlist-empty-bottom">
            <button type="button" class="playlist-empty-primary-btn ripple-btn" onclick="openSearchView()">添加歌曲</button>
          </div>
        </div>
      `;
    }
  } else {
    pSongsBox.classList.remove('is-empty');
    pSongsBox.innerHTML = alb.songs.map((s, sIdx) => {
      const isCurSong = curPlayingSong && (s.id === curPlayingSong.id);
      const isSelected = selectedSongIndices.has(sIdx);
      const coverUrl = s.cover || '';
      const safeArtist = escapeHtml(String(s.artist || '未知歌手').replace(/\s*[\/·]\s*/g, ' '));
      const safeAlbum = s.album ? escapeHtml(String(s.album).replace(/\s*[\/·]\s*/g, ' ')) : '';
      
      const isRecommendPlaylist = Boolean(
        alb.isCurated ||
        alb.id === 'alb_recommend' ||
        alb.isOnlineNetease ||
        alb.isRecommend ||
        (alb.id && String(alb.id).startsWith('netease_')) ||
        (alb.id && String(alb.id).startsWith('rec_'))
      );
      const albTitleClean = String(alb.title || '').trim().toLowerCase();
      const songAlbumClean = String(s.album || '').trim().toLowerCase();
      const isAlbumSameAsPlaylist = Boolean(albTitleClean && songAlbumClean && (albTitleClean === songAlbumClean || albTitleClean.includes(songAlbumClean) || songAlbumClean.includes(albTitleClean)));

      // 推荐歌单严格只展示歌手名；自建歌单专辑名若与歌单名撞车也坚决不拼接
      let metaText = safeArtist;
      if (!isRecommendPlaylist && !isAlbumSameAsPlaylist && safeAlbum) {
        metaText = `${safeArtist}-${safeAlbum}`;
      }
      return `
        <div class="song-row ${isCurSong ? 'playing' : ''} ${isCurSong && !isPlaying ? 'is-paused' : ''} ${isSelected ? 'selected' : ''}" data-song-id="${escapeHtml(s.id || '')}" data-song-idx="${sIdx}" onclick="handlePlaylistSongClick(${sIdx})">
          <div class="multi-select-check-box" onclick="event.stopPropagation(); toggleSongSelection(${sIdx})">
            <svg viewBox="0 0 24 24" class="multi-check-svg"><polyline points="20 6 9 17 4 12"/></svg>
          </div>
          <div class="song-index-col">
            <span class="song-index-num">${sIdx + 1}</span>
            <div class="playing-bars ${isCurSong && !isPlaying ? 'paused' : ''}"><div class="bar"></div><div class="bar"></div><div class="bar"></div></div>
          </div>
          <div class="song-info">
            <div class="song-title">${escapeHtml(s.title || '未知曲目')}</div>
            <div class="song-meta-line">
              <div class="song-artist">${metaText}</div>
            </div>
          </div>
          <div class="song-actions-cluster">
            <div class="more-dots-btn" onclick="openSongMenu(event, ${sIdx})">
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
  }
}

function openPlaylistDetailInMultiSelect() {
  openPlaylistDetail(activeRadioIndex);
  enterMultiSelectMode();
}

let currentPlaylistSortMode = 0; // 0: 默认, 1: 歌名, 2: 歌手
function togglePlaylistSortOrder() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb || !Array.isArray(alb.songs) || alb.songs.length <= 1) {
    toast('歌曲数量较少，无需排序');
    return;
  }
  currentPlaylistSortMode = (currentPlaylistSortMode + 1) % 3;
  if (currentPlaylistSortMode === 1) {
    alb.songs.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'zh-CN'));
    toast('已按歌名排序');
  } else if (currentPlaylistSortMode === 2) {
    alb.songs.sort((a, b) => (a.artist || '').localeCompare(b.artist || '', 'zh-CN'));
    toast('已按歌手排序');
  } else {
    toast('恢复默认排序');
  }
  renderPlaylistDetailSongsOnly();
}

function formatPlaylistActionCount(val) {
  const n = Math.max(0, Number(val) || 0);
  if (typeof formatNeteasePlayCount === 'function') return formatNeteasePlayCount(n);
  if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '亿';
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  return String(n);
}

function syncPlaylistHeroCounts(alb) {
  const target = alb || VINYL_ALBUMS[activeRadioIndex];
  if (!target) return;
  const likeEl = document.getElementById('heroLikeCount');
  const commentEl = document.getElementById('heroCommentCount');
  const shareEl = document.getElementById('heroShareCount');
  if (likeEl) likeEl.textContent = target.likeCountText || formatPlaylistActionCount(target.subscribedCount);
  if (commentEl) commentEl.textContent = target.commentCountText || formatPlaylistActionCount(target.commentCount);
  if (shareEl) shareEl.textContent = target.shareCountText || formatPlaylistActionCount(target.shareCount);
}

function syncPlaylistHeroCollectBtn() {
  const btn = document.getElementById('heroCollectPlaylistBtn');
  if (!btn) return;
  if (typeof cancelHeartLikeAnim === 'function') cancelHeartLikeAnim(btn);
  const alb = VINYL_ALBUMS[activeRadioIndex];
  const isSystemDefault = !alb || alb.id === 'alb_fav' || alb.id === 'alb_local' || alb.id === 'alb_all';
  if (isSystemDefault) {
    btn.style.display = 'none';
    return;
  }
  const isOnline = !!alb.isOnlineNetease;
  btn.style.display = 'inline-flex';
  const collected = isOnline ? (alb.isCollected === true) : !!alb.isSelfCollected;
  btn.classList.toggle('is-collected', collected);
  btn.title = collected ? '取消收藏歌单' : '收藏歌单';
  const svg = btn.querySelector('svg');
  if (svg) svg.setAttribute('fill', collected ? 'currentColor' : 'none');
  syncPlaylistHeroCounts(alb);
}

function handlePlaylistCommentAction() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (alb && alb.isOnlineNetease) {
    toast('歌单评论将在接入小芸音乐账号后开放');
  } else {
    handleEditPlaylistMenu();
  }
}

function toggleCollectCurrentPlaylist() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb) return;
  const btn = document.getElementById('heroCollectPlaylistBtn');
  if (!alb.isOnlineNetease) {
    alb.isSelfCollected = !alb.isSelfCollected;
    alb.subscribedCount = Math.max(0, (Number(alb.subscribedCount) || 0) + (alb.isSelfCollected ? 1 : -1));
    syncPlaylistHeroCollectBtn();
    if (btn) {
      if (alb.isSelfCollected && typeof triggerHeartLikeAnim === 'function') {
        triggerHeartLikeAnim(btn, { small: true });
      } else if (!alb.isSelfCollected && typeof cancelHeartLikeAnim === 'function') {
        cancelHeartLikeAnim(btn);
      }
    }
    persistData();
    toast(alb.isSelfCollected ? `已收藏歌单「${alb.title}」` : `已取消收藏「${alb.title}」`);
    return;
  }
  alb.isCollected = !(alb.isCollected === true);
  alb.subscribedCount = Math.max(0, (Number(alb.subscribedCount) || 0) + (alb.isCollected ? 1 : -1));
  if (!alb.isCollected && libraryTabIndex === activeRadioIndex) {
    libraryTabIndex = 0;
  }
  persistData();
  syncPlaylistHeroCollectBtn();
  if (btn) {
    if (alb.isCollected && typeof triggerHeartLikeAnim === 'function') {
      triggerHeartLikeAnim(btn, { small: true });
    } else if (!alb.isCollected && typeof cancelHeartLikeAnim === 'function') {
      cancelHeartLikeAnim(btn);
    }
  }
  if (typeof renderLibraryAlbumPills === 'function') renderLibraryAlbumPills();
  if (typeof renderSongList === 'function') renderSongList();
  if (typeof renderPlaylistSquareContent === 'function') renderPlaylistSquareContent();
  if (typeof renderMinePage === 'function') renderMinePage();
  toast(alb.isCollected ? `已收藏歌单「${alb.title}」` : `已取消收藏「${alb.title}」`);
}

function handlePlaylistThirdAction() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb) return;
  if (alb.id === 'alb_fav') {
    downloadCurrentPlaylist();
  } else if (alb.id === 'alb_local') {
    scanDeviceLocalMusic();
  } else {
    toggleCollectCurrentPlaylist();
  }
}

const playlistHeroThemeCache = new Map();

function setPlaylistBgPalette(palette) {
  const detailEl = document.getElementById('viewPlaylistDetail');
  const rootEl = document.documentElement;
  if (!detailEl) return;
  const props = [
    ['--playlist-bg-top', 'top'],
    ['--playlist-bg-mid', 'mid'],
    ['--playlist-bg-bot', 'bot'],
    ['--playlist-bg-top-night', 'topNight'],
    ['--playlist-bg-mid-night', 'midNight'],
    ['--playlist-bg-bot-night', 'botNight']
  ];
  for (const [cssVar, key] of props) {
    if (palette && palette[key]) {
      detailEl.style.setProperty(cssVar, palette[key]);
      if (rootEl) rootEl.style.setProperty(cssVar, palette[key]);
    } else {
      detailEl.style.removeProperty(cssVar);
      if (rootEl) rootEl.style.removeProperty(cssVar);
    }
  }
}

function applyPlaylistCoverTheme() {
  setPlaylistBgPalette(null);
}

/* 渲染歌单详情页作者头像位：在线歌单优先作者本人头像，数据未到时先占中性圆底，绝不先画成本人头像或默认猫 */
function renderPlaylistCreatorDot(alb) {
  const dotEl = document.getElementById('heroCreatorDot');
  if (!dotEl || !alb) return;

  let customAvatar = '';
  try {
    const stored = localStorage.getItem('user_profile');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed && parsed.avatar && /^(https?:|data:image\/)/i.test(parsed.avatar)) {
        customAvatar = parsed.avatar;
      }
    }
  } catch (e) {}

  const isUserAlb = (alb.id === 'alb_fav' || alb.id === 'alb_local' || (alb.id && alb.id.startsWith('alb_custom_')) || (alb.id && alb.id.startsWith('alb_user_')) || alb.author === '我' || alb.author === '灵犀听友');
  const authorAvatar = (alb.authorAvatar && /^(https?:|data:image\/)/i.test(alb.authorAvatar)) ? alb.authorAvatar : '';

  if (authorAvatar) {
    /* 在线歌单：展示歌单作者本人的小芸音乐头像，加载失败时退回默认猫兜底 */
    dotEl.className = 'creator-avatar-dot user-custom';
    dotEl.innerHTML = `<img src="${escapeHtml(authorAvatar)}" alt="avatar">`;
    const imgEl = dotEl.querySelector('img');
    if (imgEl) {
      imgEl.onerror = function () {
        dotEl.className = 'creator-avatar-dot user';
        dotEl.innerHTML = getCleanListenerAvatarSvg(16);
      };
    }
  } else if (!isUserAlb && alb.isOnlineNetease && alb.neteaseId) {
    /* 在线歌单作者头像尚未就位：中性圆底占位，等接口回来再换作者本人头像 */
    dotEl.className = 'creator-avatar-dot is-loading';
    dotEl.innerHTML = '';
  } else if (isUserAlb && customAvatar) {
    dotEl.className = 'creator-avatar-dot user-custom';
    dotEl.innerHTML = `<img src="${customAvatar}" alt="avatar">`;
  } else {
    dotEl.className = 'creator-avatar-dot user';
    dotEl.innerHTML = getCleanListenerAvatarSvg(16);
  }
}

/* 只有当详情页仍停留在这个歌单上时才刷新头像位，避免把别的歌单头像写串 */
function refreshPlaylistCreatorDotIfActive(alb) {
  const det = document.getElementById('viewPlaylistDetail');
  if (!det || !det.classList.contains('active')) return;
  if (!Array.isArray(VINYL_ALBUMS) || VINYL_ALBUMS[activeRadioIndex] !== alb) return;
  renderPlaylistCreatorDot(alb);
}

function openPlaylistDetail(idx) {
  exitMultiSelectMode();
  exitHomeMultiSelectMode();
  const detailEl = document.getElementById('viewPlaylistDetail');
  if (detailEl) {
    if (detailEl._aboveSearchTimer) {
      clearTimeout(detailEl._aboveSearchTimer);
      detailEl._aboveSearchTimer = null;
    }
    if (window._openingPlaylistFromSearch) {
      detailEl.classList.add('above-search');
      window._openingPlaylistFromSearch = false;
    } else {
      detailEl.classList.remove('above-search');
    }
  }
  activeRadioIndex = idx;
  const alb = VINYL_ALBUMS[idx];
  document.getElementById('heroTitle').textContent = alb.title;
  document.getElementById('heroAuthor').textContent = alb.author;
  const creatorRow = document.querySelector('#viewPlaylistDetail .album-creator-row');
  if (creatorRow) {
    creatorRow.style.display = (alb.id === 'alb_local' || alb.id === 'alb_fav') ? 'none' : 'flex';
  }
  const trackCountEl = document.getElementById('heroTrackCount');
  if (trackCountEl) trackCountEl.textContent = '(' + (alb.songs ? alb.songs.length : 0) + '首)';
  const totalCountEl = document.getElementById('playlistTotalCountLabel');
  if (totalCountEl) totalCountEl.textContent = '' + (alb.songs ? alb.songs.length : 0);
  syncPlaylistHeroCollectBtn();
  
  const metaStatsEl = document.getElementById('heroMetaStats');
  if (metaStatsEl) {
    const songCount = (alb.songs ? alb.songs.length : 0);
    const mockPlays = songCount > 0 ? (songCount * 3 + 7) : 0;
    metaStatsEl.textContent = mockPlays > 0 ? `${mockPlays}次播放` : '暂无播放';
  }

  const badgeTextEl = document.getElementById('heroCoverBadgeText');
  if (badgeTextEl) {
    if (alb.id === 'alb_fav') badgeTextEl.textContent = '心选';
    else if (alb.id === 'alb_local') badgeTextEl.textContent = '离线';
    else badgeTextEl.textContent = '精选';
  }

  const actionTextEl = document.getElementById('heroPillActionText');
  const actionSvgEl = document.getElementById('heroPillActionSvg');
  if (actionTextEl) {
    if (alb.id === 'alb_fav') {
      actionTextEl.textContent = '下载';
      if (actionSvgEl) {
        actionSvgEl.innerHTML = '<line x1="12" y1="3.5" x2="12" y2="14"/><polyline points="8.5 10.5 12 14 15.5 10.5"/><path d="M4.5 8a8.2 8.2 0 1 0 15 0"/>';
      }
    } else if (alb.id === 'alb_local') {
      actionTextEl.textContent = '扫描';
      if (actionSvgEl) {
        actionSvgEl.innerHTML = '<circle cx="11" cy="11" r="7"/><line x1="16.5" y1="16.5" x2="20.5" y2="20.5"/>';
      }
    } else {
      actionTextEl.textContent = '收藏';
      if (actionSvgEl) {
        actionSvgEl.innerHTML = '<line x1="7" y1="3.5" x2="17" y2="3.5"/><path d="M5.5 7h13a2.2 2.2 0 0 1 2.2 2l-.8 9.5a2.5 2.5 0 0 1-2.5 2.5H6.6a2.5 2.5 0 0 1-2.5-2.5l-.8-9.5A2.2 2.2 0 0 1 5.5 7z"/><line x1="12" y1="10.5" x2="12" y2="17.5"/><line x1="8.5" y1="14" x2="15.5" y2="14"/>';
      }
    }
  }

  const descEl = document.getElementById('heroDesc');
  if (descEl) {
    const isSelfCreated = alb.id !== 'alb_fav' && alb.id !== 'alb_local' && alb.id !== 'alb_all' && !alb.isOnlineNetease;
    if (alb.desc) {
      descEl.textContent = alb.desc;
      descEl.style.display = 'block';
      descEl.style.cursor = isSelfCreated ? 'pointer' : '';
      descEl.onclick = isSelfCreated ? () => { if (typeof openEditPlaylistPage === 'function') openEditPlaylistPage(); } : null;
    } else if (isSelfCreated) {
      descEl.textContent = '点击添加描述';
      descEl.style.display = 'block';
      descEl.style.cursor = 'pointer';
      descEl.onclick = () => { if (typeof openEditPlaylistPage === 'function') openEditPlaylistPage(); };
    } else {
      descEl.textContent = '';
      descEl.style.display = 'none';
      descEl.onclick = null;
    }
  }

  /* 作者头像位：提前用本地映射表与账号列表兜底，尽量在首帧就拿到作者本人头像 */
  if (!alb.authorAvatar && alb.isOnlineNetease && alb.neteaseId && typeof resolveCloudPlaylistAuthorAvatar === 'function') {
    const knownAvatar = resolveCloudPlaylistAuthorAvatar(alb.neteaseId);
    if (knownAvatar) alb.authorAvatar = knownAvatar;
  }
  renderPlaylistCreatorDot(alb);

  /* 在线歌单缺作者头像时补抓一次歌单头信息，抓到即落库并就地刷新头像位（覆盖曲库、收藏等所有入口） */
  if (alb.isOnlineNetease && alb.neteaseId && !alb.authorAvatar && typeof fetchNeteasePlaylistTracks === 'function') {
    const targetAlb = alb;
    fetchNeteasePlaylistTracks(alb.neteaseId).then(function (res) {
      const pl = res && res.playlist;
      if (!pl || !pl.creator || !pl.creator.avatarUrl) return;
      if (typeof rememberPlaylistAuthorAvatar === 'function') {
        rememberPlaylistAuthorAvatar(targetAlb.neteaseId, pl.creator.avatarUrl);
      }
      if (!targetAlb.authorAvatar) targetAlb.authorAvatar = String(pl.creator.avatarUrl).replace('http://', 'https://');
      persistData();
      refreshPlaylistCreatorDotIfActive(targetAlb);
    }).catch(function (e) { console.warn('Playlist author avatar backfill failed:', e); });
  }

  const artBox = document.getElementById('heroArtBox');
  const backdropEl = document.getElementById('playlistHeroBgBackdrop');
  const albumCover = getAlbumCover(alb);
  applyPlaylistCoverTheme(albumCover);
  if (backdropEl) {
    if (albumCover) {
      backdropEl.style.backgroundImage = `url("${albumCover}")`;
      backdropEl.classList.add('has-cover');
    } else {
      backdropEl.style.backgroundImage = '';
      backdropEl.classList.remove('has-cover');
    }
  }
  if (albumCover) {
    artBox.style.backgroundImage = `url("${albumCover}")`;
    artBox.style.backgroundSize = 'cover';
    artBox.style.backgroundPosition = 'center';
    artBox.innerHTML = '';
  } else {
    artBox.style.backgroundImage = '';
    const isRose = alb.hasRose || alb.id === 'alb_fav';
    if (isRose) {
      artBox.innerHTML = '<svg class="cover-rose-icon" viewBox="0 0 512 512"><path d="' + ROSE_SVG_PATH + '"/></svg>';
    } else {
      artBox.innerHTML = '<svg class="cover-note-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12c0-1.7.7-3.2 1.8-4.2"/><path d="M18 12c0 1.7-.7 3.2-1.8 4.2"/></svg>';
    }
  }

  renderPlaylistDetailSongsOnly();
  const detailScroller = document.getElementById('playlistPageScroll');
  if (detailScroller) detailScroller.scrollTop = 0;
  bindPlaylistHeaderScroll();
  document.getElementById('viewPlaylistDetail').classList.add('active');
  document.body.classList.add('on-playlist-detail');
}

/* 顶栏改成悬浮层后，内容上滚时要给它补一层底，否则标题会从按钮中间穿过去 */
function bindPlaylistHeaderScroll() {
  const scroller = document.getElementById('playlistPageScroll');
  const nav = document.querySelector('#viewPlaylistDetail .playlist-header-nav');
  if (!scroller || !nav) return;
  if (!nav._lxScrollBound) {
    nav._lxScrollBound = true;
    let raf = 0;
    scroller.addEventListener('scroll', function () {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        nav.classList.toggle('is-scrolled', scroller.scrollTop > 34);
      });
    }, { passive: true });
  }
  nav.classList.toggle('is-scrolled', scroller.scrollTop > 34);
}
function closePlaylistDetail() {
  exitMultiSelectMode();
  closePlaylistMenu();
  const detailEl = document.getElementById('viewPlaylistDetail');
  if (detailEl) {
    detailEl.classList.remove('active');
    if (detailEl.classList.contains('above-search')) {
      if (detailEl._aboveSearchTimer) clearTimeout(detailEl._aboveSearchTimer);
      detailEl._aboveSearchTimer = setTimeout(function () {
        detailEl._aboveSearchTimer = null;
        if (!detailEl.classList.contains('active')) {
          detailEl.classList.remove('above-search');
        }
      }, 340);
    }
  }
  document.body.classList.remove('on-playlist-detail');
  /* 退出歌单详情后把当前索引交还给乐库 tab，杜绝歌单标题与 tab 高亮被歌单索引带偏 */
  activeRadioIndex = libraryTabIndex;
  if (typeof renderLibraryAlbumPills === 'function') renderLibraryAlbumPills();
  if (typeof renderSongList === 'function') renderSongList();
}

function playSongFromAlbum(sIdx) {
  currentPlayingAlbumIndex = activeRadioIndex;
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb || !alb.songs || !alb.songs[sIdx]) return;
  currentPlaybackQueue = [...alb.songs];
  currentIndex = sIdx;
  isPlaying = true;
  renderPlaylistDetailSongsOnly();
  playSongAtQueue(sIdx);
  if (typeof maybeAutoOpenPlayerOnSongTap === 'function') maybeAutoOpenPlayerOnSongTap();
}

/* 歌单右上角下拉菜单 */

/* ================== 外观与主题弹窗管理（严格对齐新UI规范） ================== */
const PRESET_THEME_COLORS = [
  {
    id: 'terracotta', name: '宣纸陶土', desc: '默认经典',
    color: '#C6613F', nightColor: '#C6613F', light: 'rgba(198, 97, 63, 0.12)', shadow: 'rgba(198, 97, 63, 0.35)',
    day:   { bgPage: '#F5F5F2', bgRgb: '245, 245, 242', settingsBg: '#F9F9F7', cardBg: '#FFFFFF', sidebarBg: '#F0EFEC', sidebarHeaderBg: '#EAE9E4', pillBg: '#EEEEEB', inkBlack: '#161718', inkDark: '#353738', inkGray: '#747779' },
    night: { bgPage: '#141413', bgRgb: '20, 20, 19',    settingsBg: '#141413', cardBg: '#20201F', sidebarBg: '#1A1A19', sidebarHeaderBg: '#21211F', pillBg: '#272724', inkBlack: '#FAF9F5', inkDark: '#C7C5BB', inkGray: '#8F8D84' }
  },
  {
    id: 'green', name: '青瓷竹韵', desc: '淡雅青瓷',
    color: '#2E6B4F', nightColor: '#46A679', light: 'rgba(46, 107, 79, 0.12)', shadow: 'rgba(46, 107, 79, 0.35)',
    day:   { bgPage: '#EEF3EF', bgRgb: '238, 243, 239', settingsBg: '#F3F7F4', cardBg: '#FBFDFB', sidebarBg: '#E7EFE9', sidebarHeaderBg: '#DFE9E2', pillBg: '#E4ECE6', inkBlack: '#15221C', inkDark: '#30443B', inkGray: '#64796F' },
    night: { bgPage: '#101714', bgRgb: '16, 23, 20',    settingsBg: '#101714', cardBg: '#19241F', sidebarBg: '#141D19', sidebarHeaderBg: '#1B2722', pillBg: '#202E28', inkBlack: '#F1F7F3', inkDark: '#BACCC2', inkGray: '#7B9186' }
  },
  {
    id: 'blue', name: '霁蓝烟雨', desc: '天青淡纸',
    color: '#2859B8', nightColor: '#5485EE', light: 'rgba(40, 89, 184, 0.12)', shadow: 'rgba(40, 89, 184, 0.35)',
    day:   { bgPage: '#EFF3F8', bgRgb: '239, 243, 248', settingsBg: '#F4F7FB', cardBg: '#FAFBFD', sidebarBg: '#E7EDF5', sidebarHeaderBg: '#DFE7F2', pillBg: '#E4EBF4', inkBlack: '#151E2C', inkDark: '#303E52', inkGray: '#677487' },
    night: { bgPage: '#10141C', bgRgb: '16, 20, 28',    settingsBg: '#10141C', cardBg: '#19202D', sidebarBg: '#141A24', sidebarHeaderBg: '#1B2331', pillBg: '#212A3A', inkBlack: '#F2F5FA', inkDark: '#BDC6D6', inkGray: '#7D889B' }
  },
  {
    id: 'amber', name: '琥珀古卷', desc: '羊皮暖纸',
    color: '#B56A2B', nightColor: '#D88F4E', light: 'rgba(181, 106, 43, 0.12)', shadow: 'rgba(181, 106, 43, 0.35)',
    day:   { bgPage: '#F5EFE4', bgRgb: '245, 239, 228', settingsBg: '#F9F5EC', cardBg: '#FFFDF8', sidebarBg: '#EFE7D9', sidebarHeaderBg: '#E8DEC9', pillBg: '#ECE3D3', inkBlack: '#241C13', inkDark: '#473A2B', inkGray: '#827361' },
    night: { bgPage: '#181410', bgRgb: '24, 20, 16',    settingsBg: '#181410', cardBg: '#241E18', sidebarBg: '#1E1914', sidebarHeaderBg: '#27211B', pillBg: '#2E261E', inkBlack: '#FAF4EB', inkDark: '#CFC3B4', inkGray: '#918373' }
  },
  {
    id: 'rose', name: '海棠胭脂', desc: '微粉玉宣',
    color: '#B54B64', nightColor: '#DF748C', light: 'rgba(181, 75, 100, 0.12)', shadow: 'rgba(181, 75, 100, 0.35)',
    day:   { bgPage: '#F7F0F2', bgRgb: '247, 240, 242', settingsBg: '#FAF5F6', cardBg: '#FFFDFE', sidebarBg: '#F1E8EB', sidebarHeaderBg: '#EADEE2', pillBg: '#EFE4E8', inkBlack: '#26181D', inkDark: '#4A343C', inkGray: '#846D75' },
    night: { bgPage: '#191215', bgRgb: '25, 18, 21',    settingsBg: '#191215', cardBg: '#251B1F', sidebarBg: '#1F171A', sidebarHeaderBg: '#281E22', pillBg: '#302328', inkBlack: '#FAF2F4', inkDark: '#D1BEC4', inkGray: '#947E86' }
  },
  {
    id: 'black', name: '极简水墨', desc: '纯粹极简',
    color: '#181818', nightColor: '#E8E8E4', light: 'rgba(24, 24, 24, 0.10)', shadow: 'rgba(24, 24, 24, 0.30)',
    day:   { bgPage: '#F2F2F2', bgRgb: '242, 242, 242', settingsBg: '#F7F7F7', cardBg: '#FFFFFF', sidebarBg: '#ECECEC', sidebarHeaderBg: '#E4E4E4', pillBg: '#E8E8E8', inkBlack: '#121212', inkDark: '#333333', inkGray: '#737373' },
    night: { bgPage: '#0C0C0C', bgRgb: '12, 12, 12',    settingsBg: '#0C0C0C', cardBg: '#181818', sidebarBg: '#121212', sidebarHeaderBg: '#1B1B1B', pillBg: '#222222', inkBlack: '#FAFAFA', inkDark: '#C8C8C8', inkGray: '#8A8A8A' }
  }
];
const THEME_PALETTE_STORAGE_KEY = 'yyrc_theme_palette_v2';
let currentThemeColorId = localStorage.getItem(THEME_PALETTE_STORAGE_KEY) || 'terracotta';
if (!PRESET_THEME_COLORS.some(c => c.id === currentThemeColorId)) currentThemeColorId = 'terracotta';

function getActiveThemeColorHex() {
  const isNight = document.body && document.body.classList.contains('night');
  const item = PRESET_THEME_COLORS.find(c => c.id === currentThemeColorId) || PRESET_THEME_COLORS[0];
  return isNight ? (item.nightColor || item.color) : item.color;
}

/* 由强调色派生：叠加在强调色之上的前景色（深 / 浅）与柔和描边色 */
function parseThemeHex(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return { r: 198, g: 97, b: 63 };
  return {
    r: parseInt(m[1].slice(0, 2), 16),
    g: parseInt(m[1].slice(2, 4), 16),
    b: parseInt(m[1].slice(4, 6), 16)
  };
}

function getThemeOnAccent(hex) {
  const c = parseThemeHex(hex);
  const lum = (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
  return lum > 0.62 ? '#141413' : '#FFFFFF';
}

function getThemeAccentLine(hex, alpha) {
  const c = parseThemeHex(hex);
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${alpha})`;
}

/* 由卡片底色与页面底色混合出「温润纸卡」色：让大面积纸卡始终跟随当前皮肤，
   既不刺眼纯白，也不脱离底色（ratio 为页面底色占比） */
function mixThemeHex(hexA, hexB, ratio) {
  const a = parseThemeHex(hexA);
  const b = parseThemeHex(hexB);
  const r = Math.round(a.r + (b.r - a.r) * ratio);
  const g = Math.round(a.g + (b.g - a.g) * ratio);
  const bl = Math.round(a.b + (b.b - a.b) * ratio);
  return '#' + [r, g, bl].map(v => v.toString(16).padStart(2, '0')).join('');
}

function applyThemeColorStyles() {
  const isNight = document.body.classList.contains('night');
  const item = PRESET_THEME_COLORS.find(c => c.id === currentThemeColorId) || PRESET_THEME_COLORS[0];
  const palette = isNight ? item.night : item.day;
  const activeColor = isNight ? (item.nightColor || item.color) : item.color;
  const activeSoft = isNight ? 'rgba(255, 255, 255, 0.12)' : item.light;
  const activeLine = getThemeAccentLine(activeColor, isNight ? 0.52 : 0.42);
  const onAccent = getThemeOnAccent(activeColor);
  /* 纸卡底色：卡片色向页面底色靠拢 34%，随皮肤整体变化（大卡不再固定纯白） */
  const paperCard = mixThemeHex(palette.cardBg, palette.bgPage, isNight ? 0.42 : 0.34);

  const targets = [document.documentElement, document.body];
  targets.forEach(el => {
    el.style.setProperty('--bg-page', palette.bgPage);
    el.style.setProperty('--bg-page-rgb', palette.bgRgb);
    el.style.setProperty('--paper-bg', palette.bgPage);
    el.style.setProperty('--settings-bg', palette.settingsBg);
    el.style.setProperty('--card-bg', palette.cardBg);
    el.style.setProperty('--paper-card', paperCard);
    el.style.setProperty('--sidebar-bg', palette.sidebarBg);
    el.style.setProperty('--sidebar-header-bg', palette.sidebarHeaderBg);
    el.style.setProperty('--claude-pill-bg', palette.pillBg);
    el.style.setProperty('--ink-black', palette.inkBlack);
    el.style.setProperty('--ink-dark', palette.inkDark);
    el.style.setProperty('--ink-gray', palette.inkGray);
    el.style.setProperty('--brand-blue', activeColor);
    el.style.setProperty('--brand-blue-press', activeColor);
    el.style.setProperty('--brand-blue-soft', activeSoft);
    el.style.setProperty('--brand-blue-line', activeLine);
    el.style.setProperty('--brand-terracotta', activeColor);
    el.style.setProperty('--brand-on-accent', onAccent);
    el.style.setProperty('--sound-wave-color', activeColor);
    el.style.setProperty('--modal-input-focus', activeColor);
  });

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute('content', palette.bgPage);

  if (window.AndroidBridge && window.AndroidBridge.setDesktopThemeColor) {
    try {
      window.AndroidBridge.setDesktopThemeColor(activeColor);
    } catch(e) {}
  }
}

function openThemeSettingsSubpage(fromSidebar) {
  const el = document.getElementById('viewThemeSettings');
  if (el) el.classList.add('active');
  updateSettingsSummary();
  if (fromSidebar || document.body.classList.contains('home-sidebar-open')) {
    setTimeout(() => {
      if (typeof closeHomeSideDrawerSilent === 'function') closeHomeSideDrawerSilent();
    }, 340);
  }
}

function closeThemeSettingsSubpage() {
  const el = document.getElementById('viewThemeSettings');
  if (el) el.classList.remove('active');
  updateSettingsSummary();
}

function openPreferencesSubpage(fromSidebar) {
  const el = document.getElementById('viewPreferencesSettings');
  if (el) el.classList.add('active');
  if (typeof updatePreferenceSettingsUI === 'function') updatePreferenceSettingsUI();
  if (typeof updateSleepFinishTrackUI === 'function') updateSleepFinishTrackUI();
  updateSettingsSummary();
  if (fromSidebar || document.body.classList.contains('home-sidebar-open')) {
    setTimeout(() => {
      if (typeof closeHomeSideDrawerSilent === 'function') closeHomeSideDrawerSilent();
    }, 340);
  }
}

function closePreferencesSubpage() {
  const el = document.getElementById('viewPreferencesSettings');
  if (el) el.classList.remove('active');
  updateSettingsSummary();
}

function openDataStorageSubpage() {
  const el = document.getElementById('viewDataStorageSubpage');
  if (el) el.classList.add('active');
  if (typeof updateCacheStorageDisplay === 'function') updateCacheStorageDisplay();
}

function closeDataStorageSubpage() {
  const el = document.getElementById('viewDataStorageSubpage');
  if (el) el.classList.remove('active');
}

/* ================== 偏好设置核心功能（试听换全曲、自动展开播放页、歌词翻译、常亮、备份恢复） ================== */
const PREF_KEY_TRIAL_FALLBACK = 'lingxi_pref_trial_fallback';
const PREF_KEY_AUTO_OPEN_PLAYER = 'lingxi_pref_auto_open_player';
const PREF_KEY_LYRIC_TRANS = 'lingxi_pref_lyric_trans';
const PREF_KEY_KEEP_SCREEN_ON = 'lingxi_pref_keep_screen_on';

let prefTrialFallbackEnabled = localStorage.getItem(PREF_KEY_TRIAL_FALLBACK) !== 'false';
let prefAutoOpenPlayerEnabled = localStorage.getItem(PREF_KEY_AUTO_OPEN_PLAYER) !== 'false';
let prefLyricTransEnabled = localStorage.getItem(PREF_KEY_LYRIC_TRANS) !== 'false';
let prefKeepScreenOnEnabled = localStorage.getItem(PREF_KEY_KEEP_SCREEN_ON) === 'true';
let playerScreenWakeLock = null;

function isAutoTrialFallbackEnabled() {
  return !!prefTrialFallbackEnabled;
}

function isAutoOpenPlayerOnTapEnabled() {
  return !!prefAutoOpenPlayerEnabled;
}

function maybeAutoOpenPlayerOnSongTap() {
  if (isAutoOpenPlayerOnTapEnabled() && typeof openPlayerFull === 'function') {
    openPlayerFull();
  }
}

function isLyricTranslationEnabled() {
  return !!prefLyricTransEnabled;
}

function isKeepScreenOnEnabled() {
  return !!prefKeepScreenOnEnabled;
}

function updatePreferenceSettingsUI() {
  const trialToggle = document.getElementById('prefTrialFallbackToggle');
  const trialDesc = document.getElementById('prefTrialFallbackDesc');
  if (trialToggle) trialToggle.classList.toggle('active', prefTrialFallbackEnabled);
  if (trialDesc) {
    trialDesc.textContent = prefTrialFallbackEnabled
      ? '检测到 30 秒试听残片时自动跨源匹配完整版，防止中途切歌'
      : '关闭后保留原平台音频流直接播放，不对试听片段做跨源替换';
  }

  const autoOpenToggle = document.getElementById('prefAutoOpenPlayerToggle');
  const autoOpenDesc = document.getElementById('prefAutoOpenPlayerDesc');
  if (autoOpenToggle) autoOpenToggle.classList.toggle('active', prefAutoOpenPlayerEnabled);
  if (autoOpenDesc) {
    autoOpenDesc.textContent = prefAutoOpenPlayerEnabled
      ? '点击列表歌曲播放时自动展开全屏播放页，方便随时查看歌词'
      : '关闭后点歌仅在底部播控栏播放，留在当前歌单列表继续浏览';
  }

  const lyricTransToggle = document.getElementById('prefLyricTransToggle');
  const lyricTransDesc = document.getElementById('prefLyricTransDesc');
  if (lyricTransToggle) lyricTransToggle.classList.toggle('active', prefLyricTransEnabled);
  if (lyricTransDesc) {
    lyricTransDesc.textContent = prefLyricTransEnabled
      ? '外语歌词附带中文译文时自动同步展示双语内容，方便理解词意'
      : '关闭后仅显示原语种歌词正文，隐藏外语歌曲附带的中文翻译';
  }
  if (document.body) {
    document.body.classList.toggle('hide-lyric-trans', !prefLyricTransEnabled);
  }

  const keepScreenToggle = document.getElementById('prefKeepScreenOnToggle');
  const keepScreenDesc = document.getElementById('prefKeepScreenOnDesc');
  if (keepScreenToggle) keepScreenToggle.classList.toggle('active', prefKeepScreenOnEnabled);
  if (keepScreenDesc) {
    keepScreenDesc.textContent = prefKeepScreenOnEnabled
      ? '停留在全屏播放页欣赏歌词或唱片时保持屏幕常亮，退出后恢复'
      : '关闭后跟随系统默认息屏策略，全屏播放页不再额外保持常亮';
  }
}

function toggleTrialFallbackSetting() {
  prefTrialFallbackEnabled = !prefTrialFallbackEnabled;
  try { localStorage.setItem(PREF_KEY_TRIAL_FALLBACK, prefTrialFallbackEnabled ? 'true' : 'false'); } catch (e) {}
  updatePreferenceSettingsUI();
  toast(prefTrialFallbackEnabled ? '已开启试听片段自动换全曲' : '已关闭试听片段自动换全曲');
}

function toggleAutoOpenPlayerSetting() {
  prefAutoOpenPlayerEnabled = !prefAutoOpenPlayerEnabled;
  try { localStorage.setItem(PREF_KEY_AUTO_OPEN_PLAYER, prefAutoOpenPlayerEnabled ? 'true' : 'false'); } catch (e) {}
  updatePreferenceSettingsUI();
  toast(prefAutoOpenPlayerEnabled ? '点歌后将自动展开播放页' : '点歌后将留在当前列表播放');
}

function toggleLyricTranslationSetting() {
  prefLyricTransEnabled = !prefLyricTransEnabled;
  try { localStorage.setItem(PREF_KEY_LYRIC_TRANS, prefLyricTransEnabled ? 'true' : 'false'); } catch (e) {}
  updatePreferenceSettingsUI();
  toast(prefLyricTransEnabled ? '已开启外语歌词翻译显示' : '已关闭外语歌词翻译显示');
}

async function syncPlayerScreenWakeLock() {
  const playerEl = document.getElementById('viewPlayerFull');
  const shouldKeepOn = !!(prefKeepScreenOnEnabled && playerEl && playerEl.classList.contains('active') && !document.hidden);

  if (window.AndroidBridge && typeof window.AndroidBridge.setKeepScreenOn === 'function') {
    try { window.AndroidBridge.setKeepScreenOn(shouldKeepOn); } catch (e) {}
  }

  if (typeof navigator !== 'undefined' && navigator.wakeLock && typeof navigator.wakeLock.request === 'function') {
    if (shouldKeepOn) {
      if (!playerScreenWakeLock) {
        try {
          playerScreenWakeLock = await navigator.wakeLock.request('screen');
          if (playerScreenWakeLock && typeof playerScreenWakeLock.addEventListener === 'function') {
            playerScreenWakeLock.addEventListener('release', () => {
              playerScreenWakeLock = null;
            });
          }
        } catch (e) {}
      }
    } else if (playerScreenWakeLock) {
      try { await playerScreenWakeLock.release(); } catch (e) {}
      playerScreenWakeLock = null;
    }
  }
}

function toggleKeepScreenOnSetting() {
  prefKeepScreenOnEnabled = !prefKeepScreenOnEnabled;
  try { localStorage.setItem(PREF_KEY_KEEP_SCREEN_ON, prefKeepScreenOnEnabled ? 'true' : 'false'); } catch (e) {}
  updatePreferenceSettingsUI();
  syncPlayerScreenWakeLock();
  toast(prefKeepScreenOnEnabled ? '已开启播放页屏幕常亮' : '已恢复系统默认息屏');
}

if (typeof document !== 'undefined' && !window._lingxiWakeLockListenerBound) {
  window._lingxiWakeLockListenerBound = true;
  document.addEventListener('visibilitychange', () => {
    syncPlayerScreenWakeLock();
  });
}

function openLibraryBackupModal() {
  const overlay = document.getElementById('libraryBackupModal');
  if (overlay) overlay.classList.add('active');
}

function closeLibraryBackupModal(e) {
  if (!e || e.target === e.currentTarget) {
    const overlay = document.getElementById('libraryBackupModal');
    if (overlay) overlay.classList.remove('active');
  }
}

/* 可随备份迁移的设置项白名单在 01-config-and-constants.js 中统一定义 */
function collectBackupSettings() {
  const out = {};
  LINGXI_BACKUP_SETTING_KEYS.forEach(k => {
    try {
      const v = localStorage.getItem(k);
      if (v !== null) out[k] = v;
    } catch (e) {}
  });
  return out;
}

function buildLibraryBackupJson() {
  const albumsToSave = (VINYL_ALBUMS || []).filter(alb => alb && (!alb.isOnlineNetease || alb.isCollected === true));
  const payload = {
    app: 'lingxi-music',
    backupVersion: 3,
    exportedAt: new Date().toISOString(),
    songs: Array.isArray(ALL_LIBRARY_SONGS) ? ALL_LIBRARY_SONGS : [],
    albums: albumsToSave,
    playHistory: (typeof getMinePlayHistoryList === 'function') ? getMinePlayHistoryList() : [],
    downloadHistory: (typeof getMineDownloadHistoryList === 'function') ? getMineDownloadHistoryList() : [],
    searchHistory: Array.isArray(searchHistory) ? searchHistory : [],
    listenSeconds: (typeof getMineListenSeconds === 'function') ? getMineListenSeconds() : 0,
    settings: collectBackupSettings()
  };
  return JSON.stringify(payload, null, 2);
}

function exportFullLibraryBackup() {
  closeLibraryBackupModal();
  try {
    const jsonStr = buildLibraryBackupJson();
    const songCount = Array.isArray(ALL_LIBRARY_SONGS) ? ALL_LIBRARY_SONGS.length : 0;
    const now = new Date();
    const stamp = String(now.getFullYear()) + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0')
      + '_' + String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0');

    // 优先走系统文件选择器：文件归属 DocumentsUI，卸载应用不会被系统连带清理，换签名重装时唯一可靠的落盘方式
    if (window.AndroidBridge && typeof window.AndroidBridge.exportBackupWithPicker === 'function') {
      window.AndroidBridge.exportBackupWithPicker(jsonStr, `lingxi-music-backup-${stamp}.json`);
      return;
    }

    if (window.AndroidBridge && typeof window.AndroidBridge.backupLibraryToFile === 'function') {
      window.AndroidBridge.backupLibraryToFile(jsonStr);
      toast(`已导出完整备份至下载目录 (${songCount} 首歌曲)`);
      return;
    }

    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lingxi-music-backup-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 300);
    toast(`已导出曲库完整备份 (${songCount} 首歌曲)`);
  } catch (e) {
    console.warn('Export full backup failed:', e);
    toast('导出备份失败，请稍后重试');
  }
}

/* 系统文件选择器保存结果回调：ok=true 表示用户已选定位置并写入成功 */
window.onBackupExportResult = function(ok, fileName) {
  if (ok) {
    toast(`备份已保存：${fileName || 'lingxi-music-backup.json'}`);
  } else {
    toast('未保存备份，已取消');
  }
  if (typeof window.onMigrationBackupExported === 'function') {
    window.onMigrationBackupExported(!!ok, fileName);
  }
};

function triggerLibraryBackupImport() {
  closeLibraryBackupModal();
  const input = document.getElementById('libraryBackupFileInput');
  if (input) {
    input.value = '';
    input.click();
  }
}

function applyRestoredLibraryBackup(data) {
  if (!data || typeof data !== 'object') return;
  if (Array.isArray(data.songs)) {
    ALL_LIBRARY_SONGS = data.songs.filter(s => s && s.title);
  }
  if (Array.isArray(data.albums) && data.albums.length > 0) {
    VINYL_ALBUMS = data.albums.filter(a => a && a.title);
  }
  if (VINYL_ALBUMS[0]) {
    VINYL_ALBUMS[0].songs = ALL_LIBRARY_SONGS;
  }
  if (VINYL_ALBUMS[1]) {
    VINYL_ALBUMS[1].songs = ALL_LIBRARY_SONGS.filter(s => s.isFav);
  }
  if (Array.isArray(data.playHistory)) {
    try { localStorage.setItem('lingxi_play_history', JSON.stringify(data.playHistory.slice(0, 100))); } catch (e) {}
  }
  if (Array.isArray(data.downloadHistory)) {
    try { localStorage.setItem('lingxi_download_history', JSON.stringify(data.downloadHistory.slice(0, 100))); } catch (e) {}
  }
  if (Array.isArray(data.searchHistory)) {
    searchHistory = data.searchHistory.slice(0, 30);
    try { localStorage.setItem('yyrc_search_history', JSON.stringify(searchHistory)); } catch (e) {}
  }
  if (typeof data.listenSeconds === 'number' && data.listenSeconds >= 0) {
    try { localStorage.setItem('lingxi_listen_seconds', String(Math.floor(data.listenSeconds))); } catch (e) {}
  }
  let restoredSettingCount = 0;
  if (data.settings && typeof data.settings === 'object') {
    Object.keys(data.settings).forEach(k => {
      if (LINGXI_BACKUP_SETTING_KEYS.indexOf(k) < 0) return;
      try {
        localStorage.setItem(k, String(data.settings[k]));
        restoredSettingCount++;
      } catch (e) {}
    });
  }
  if (typeof refreshApiSourceStateAfterRestore === 'function') refreshApiSourceStateAfterRestore();
  if (typeof persistData === 'function') persistData();
  if (typeof renderVinylDiscs === 'function') renderVinylDiscs();
  if (typeof renderLibraryAlbumPills === 'function') renderLibraryAlbumPills();
  if (typeof renderSongList === 'function') renderSongList();
  if (typeof renderMinePage === 'function') renderMinePage();
  if (typeof renderPlaylistSquare === 'function') renderPlaylistSquare();
  if (typeof updateUI === 'function') updateUI();
  updatePreferenceSettingsUI();
  if (restoredSettingCount > 0) {
    toast(`已恢复 ${ALL_LIBRARY_SONGS.length} 首歌曲与 ${restoredSettingCount} 项设置，重新打开应用后全部生效`);
  } else {
    toast(`已成功恢复 ${ALL_LIBRARY_SONGS.length} 首曲库歌曲`);
  }
}

function handleLibraryBackupImport(event) {
  const file = event && event.target && event.target.files && event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(ev) {
    try {
      const parsed = JSON.parse(String(ev.target && ev.target.result || ''));
      const songCount = Array.isArray(parsed.songs) ? parsed.songs.length : 0;
      const albumCount = Array.isArray(parsed.albums) ? parsed.albums.length : 0;
      if (!parsed || (!Array.isArray(parsed.songs) && !Array.isArray(parsed.albums))) {
        toast('所选文件不是有效的灵犀音乐备份');
        return;
      }
      openUniversalConfirm({
        title: '恢复曲库备份',
        desc: `检测到备份包含 ${songCount} 首歌曲与 ${albumCount} 个歌单。恢复将覆盖当前本地曲库与歌单，确定继续吗？`,
        confirmText: '确认恢复',
        isDanger: false,
        onConfirm: () => {
          applyRestoredLibraryBackup(parsed);
        }
      });
    } catch (e) {
      toast('备份文件解析失败，请检查 JSON 格式');
    }
  };
  reader.readAsText(file, 'utf-8');
}

function initPreferenceSettings() {
  updatePreferenceSettingsUI();
  syncPlayerScreenWakeLock();
}

let currentAppFont = localStorage.getItem('yyrc_app_font') || 'lxgw';
let currentAppFontScale = parseFloat(localStorage.getItem('yyrc_font_scale') || '1') || 1;
if (currentAppFontScale < 0.85 || currentAppFontScale > 1.25) currentAppFontScale = 1;

function updateAppFontScale(val, persist = true) {
  let scale = parseFloat(val);
  if (isNaN(scale)) scale = 1;
  scale = Math.max(0.85, Math.min(1.25, Math.round(scale * 20) / 20));
  currentAppFontScale = scale;

  document.documentElement.style.setProperty('--app-font-scale', String(scale));
  if (document.body) document.body.style.setProperty('--app-font-scale', String(scale));

  if (persist) {
    try {
      localStorage.setItem('yyrc_font_scale', scale.toFixed(2));
    } catch (e) {}
  }

  const slider = document.getElementById('app-font-scale-slider');
  if (slider) slider.value = scale.toFixed(2);

  const display = document.getElementById('font-scale-display');
  if (display) display.textContent = Math.round(scale * 100) + '%';

  const totalSteps = 8;
  const currStep = Math.max(0, Math.min(totalSteps, Math.round((scale - 0.85) / 0.05)));

  const segLeft = document.getElementById('font-scale-seg-left');
  const segRight = document.getElementById('font-scale-seg-right');
  const thumb = document.getElementById('font-scale-thumb');

  if (currStep === 0) {
    if (segLeft) { segLeft.style.display = 'none'; segLeft.style.width = '0px'; }
    if (segRight) { segRight.style.display = 'block'; segRight.style.left = '12px'; segRight.style.right = '0px'; }
    if (thumb) thumb.style.left = '6px';
  } else if (currStep === totalSteps) {
    if (segLeft) { segLeft.style.display = 'block'; segLeft.style.width = 'calc(100% - 12px)'; }
    if (segRight) segRight.style.display = 'none';
    if (thumb) thumb.style.left = 'calc(100% - 6px)';
  } else {
    const ratio = '(' + currStep + ' / ' + totalSteps + ')';
    if (segLeft) { segLeft.style.display = 'block'; segLeft.style.width = 'calc((100% - 12px) * ' + ratio + ')'; }
    if (segRight) { segRight.style.display = 'block'; segRight.style.left = 'calc((100% - 12px) * ' + ratio + ' + 12px)'; segRight.style.right = '0px'; }
    if (thumb) thumb.style.left = 'calc((100% - 12px) * ' + ratio + ' + 6px)';
  }

  const ticks = document.querySelectorAll('#font-scale-ticks .custom-tts-tick');
  ticks.forEach((tick, idx) => {
    const isLeft = idx < currStep;
    tick.classList.toggle('filled', isLeft);
    const posExpr = 'calc((100% - 12px) * (' + (idx + 0.5) + ' / ' + totalSteps + ')' + (isLeft ? '' : ' + 12px') + ')';
    tick.style.left = posExpr;
  });
}

function resetAppFontScale() {
  if (Math.abs(currentAppFontScale - 1) < 0.001) return;
  updateAppFontScale(1, true);
  toast('已恢复默认字体大小');
}

function applyAppFont(fontKey) {
  currentAppFont = fontKey || 'lxgw';
  if (currentAppFont === 'system') {
    document.body.classList.add('font-system');
  } else {
    document.body.classList.remove('font-system');
  }
  const disp = document.getElementById('main-font-display');
  if (disp) disp.textContent = (currentAppFont === 'system' ? '系统自带' : '霞鹜文楷');
}

function openFontModal() {
  const overlay = document.getElementById('font-modal-overlay');
  if (!overlay) return;
  const rows = overlay.querySelectorAll('.color-option-row');
  rows.forEach(r => {
    const f = r.getAttribute('data-font');
    r.classList.toggle('selected', f === currentAppFont);
  });
  overlay.classList.add('active');
}

function closeFontModal(e) {
  if (!e || e.target === e.currentTarget) {
    const el = document.getElementById('font-modal-overlay');
    if (el) {
      el.classList.remove('active');
      el.querySelectorAll('.m3-ripple-ink').forEach(r => r.remove());
    }
  }
}

function selectAppFont(fontKey, rowEl) {
  closeFontModal();
  document.querySelectorAll('#font-modal-overlay .color-option-row').forEach(r => r.classList.remove('selected'));
  if (rowEl) rowEl.classList.add('selected');

  currentAppFont = fontKey;
  localStorage.setItem('yyrc_app_font', fontKey);

  applyAppFont(fontKey);
  syncAppearanceVisualPickers();
  updateAppFontScale(currentAppFontScale, false);

  toast('已切换字体为' + (fontKey === 'system' ? '系统自带' : '霞鹜文楷'));
}

function syncAppearanceVisualPickers() {
  document.querySelectorAll('#appearanceThemeGrid .theme-palette-option').forEach(btn => {
    btn.classList.toggle('selected', btn.getAttribute('data-color-id') === currentThemeColorId);
  });
}

function updateSettingsSummary() {
  const textMap = { system: '跟随系统', auto: '跟随系统', light: '浅色明亮', dark: '深色夜间' };
  const modeText = textMap[currentThemeMode] || '跟随系统';
  const cInfo = PRESET_THEME_COLORS.find(c => c.id === currentThemeColorId) || PRESET_THEME_COLORS[0];
  const sumEl = document.getElementById('themeSettingsSummary');
  if (sumEl) sumEl.textContent = `${modeText} - ${cInfo.name}`;

  const themeDisp = document.getElementById('main-theme-display');
  if (themeDisp) themeDisp.textContent = modeText;

  const colorDisp = document.getElementById('main-theme-color-display');
  if (colorDisp) colorDisp.textContent = cInfo.name;

  const fontDisp = document.getElementById('main-font-display');
  if (fontDisp) fontDisp.textContent = (currentAppFont === 'system' ? '系统自带' : '霞鹜文楷');

  syncAppearanceVisualPickers();
  updateAppFontScale(currentAppFontScale, false);

  if (typeof updateDefaultHomeTabUI === 'function') updateDefaultHomeTabUI();
  if (typeof updateQualityDescText === 'function') updateQualityDescText();
  if (typeof updateSleepTimerUI === 'function') updateSleepTimerUI();
  if (typeof updateApiDescText === 'function') updateApiDescText();
  if (typeof updateVideoAutoPauseUI === 'function') updateVideoAutoPauseUI();
  if (typeof updateCoverDisplayToggleUI === 'function') updateCoverDisplayToggleUI();
  if (typeof updateDesktopLyricsUI === 'function') updateDesktopLyricsUI();
  if (typeof updateLyricOffsetSettingUI === 'function') updateLyricOffsetSettingUI();
  if (typeof updateCacheStorageDisplay === 'function') updateCacheStorageDisplay();
  if (typeof updateDynamicAppVersion === 'function') updateDynamicAppVersion();
}

function openColorModal() {
  const overlay = document.getElementById('color-modal-overlay');
  if (!overlay) return;
  const rows = overlay.querySelectorAll('.color-option-row');
  const effMode = (currentThemeMode === 'auto') ? 'system' : currentThemeMode;
  rows.forEach(r => {
    const m = r.getAttribute('data-mode');
    r.classList.toggle('selected', m === effMode);
  });
  overlay.classList.add('active');
}

function closeColorModal(e) {
  if (!e || e.target === e.currentTarget) {
    const el = document.getElementById('color-modal-overlay');
    if (el) {
      el.classList.remove('active');
      el.querySelectorAll('.m3-ripple-ink').forEach(r => r.remove());
    }
  }
}

function selectTheme(mode, rowEl) {
  closeColorModal();
  document.querySelectorAll('#color-modal-overlay .color-option-row').forEach(r => r.classList.remove('selected'));
  if (rowEl) rowEl.classList.add('selected');

  currentThemeMode = mode;
  localStorage.setItem('yyrc_theme_mode', mode);

  applyThemeMode();
  updateSettingsSummary();

  const textMap = { system: '跟随系统', light: '浅色明亮', dark: '深色夜间' };
  const disp = document.getElementById('main-theme-display');
  if (disp) disp.textContent = textMap[mode] || '跟随系统';

  toast('显示模式已切换为' + (textMap[mode] || mode));
}

function openThemeColorModal() {
  const overlay = document.getElementById('theme-color-modal-overlay');
  if (!overlay) return;
  const rows = overlay.querySelectorAll('.color-option-row');
  rows.forEach(r => {
    const cid = r.getAttribute('data-color-id');
    const isCur = (cid === currentThemeColorId);
    r.classList.toggle('selected', isCur);
    const tag = r.querySelector('.theme-cur-tag');
    if (tag) tag.remove();
    if (isCur) {
      const item = PRESET_THEME_COLORS.find(c => c.id === cid);
      const curTag = document.createElement('span');
      curTag.className = 'theme-cur-tag';
      curTag.style.color = item ? (document.body.classList.contains('night') ? item.nightColor : item.color) : 'var(--brand-blue)';
      curTag.textContent = '当前';
      r.appendChild(curTag);
    }
  });
  overlay.classList.add('active');
}

function closeThemeColorModal(e) {
  if (!e || e.target === e.currentTarget) {
    const el = document.getElementById('theme-color-modal-overlay');
    if (el) {
      el.classList.remove('active');
      el.querySelectorAll('.m3-ripple-ink').forEach(r => r.remove());
    }
  }
}

function selectThemeColor(colorId, colorHex, nameText, rowEl, notify = true) {
  closeThemeColorModal();
  document.querySelectorAll('#theme-color-modal-overlay .color-option-row').forEach(r => {
    r.classList.remove('selected');
    const tag = r.querySelector('.theme-cur-tag');
    if (tag) tag.remove();
  });
  if (rowEl) {
    rowEl.classList.add('selected');
    const curTag = document.createElement('span');
    curTag.className = 'theme-cur-tag';
    curTag.style.color = colorHex;
    curTag.textContent = '当前';
    rowEl.appendChild(curTag);
  }

  currentThemeColorId = colorId;
  localStorage.setItem(THEME_PALETTE_STORAGE_KEY, colorId);

  applyThemeColorStyles();

  const disp = document.getElementById('main-theme-color-display');
  if (disp) disp.textContent = nameText;

  updateSettingsSummary();

  if (notify) toast('已选用「' + nameText + '」配色');
}

function initThemeSettings() {
  const savedMode = localStorage.getItem('yyrc_theme_mode') || 'system';
  currentThemeMode = savedMode;
  applyThemeMode();

  let savedColorId = localStorage.getItem(THEME_PALETTE_STORAGE_KEY) || 'terracotta';
  const cInfo = PRESET_THEME_COLORS.find(c => c.id === savedColorId) || PRESET_THEME_COLORS[0];
  selectThemeColor(cInfo.id, cInfo.color, cInfo.name, null, false);
  applyThemeColorStyles();
  applyAppFont(currentAppFont);
  updateAppFontScale(currentAppFontScale, false);
  syncAppearanceVisualPickers();
  initPreferenceSettings();
  updateSettingsSummary();
}

/* ================== 点击歌曲封面直达全屏详情页 ================== */
function playSongFromActiveAndOpenDetail(idx) {
  playSongFromActivePlaylist(idx);
  openPlayerFull();
}
function playSongFromAlbumAndOpenDetail(sIdx) {
  playSongFromAlbum(sIdx);
  openPlayerFull();
}
function playSongAtQueueAndOpenDetail(idx) {
  playSongAtQueue(idx);
  openPlayerFull();
}

/* ================== 纯文本歌单导出与专用弹窗 ================== */
function exportCurrentPlaylistText() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb || !alb.songs || !alb.songs.length) {
    toast('当前歌单内暂无歌曲');
    return;
  }
  const lines = alb.songs.map(s => (s.title || '未知曲目') + ' - ' + (s.artist || '未知歌手'));
  const textContent = lines.join('\n');
  openExportPlaylistModal(alb.title, textContent, alb.songs.length);
}

function openExportPlaylistModal(title, textContent, count) {
  const modal = document.getElementById('playlistExportTextModal');
  const titleEl = document.getElementById('exportModalTitle');
  const areaEl = document.getElementById('exportPlaylistTextArea');
  if (titleEl) titleEl.textContent = '导出歌单文本';
  if (areaEl) areaEl.value = textContent;
  if (modal) modal.classList.add('active');

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(textContent).then(() => {
      toast('歌单文本已复制到剪贴板');
    }).catch(() => {});
  }
}

function closeExportPlaylistModal(e) {
  if (e && e.target !== document.getElementById('playlistExportTextModal') && !e.target.closest('.modern-pill-cancel')) return;
  const modal = document.getElementById('playlistExportTextModal');
  if (modal) modal.classList.remove('active');
}

function copyExportedText() {
  const areaEl = document.getElementById('exportPlaylistTextArea');
  if (areaEl && areaEl.value) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(areaEl.value).then(() => {
        toast('已复制全部歌单文本');
      }).catch(() => {
        areaEl.select();
        document.execCommand('copy');
        toast('已复制全部歌单文本');
      });
    } else {
      areaEl.select();
      document.execCommand('copy');
      toast('已复制全部歌单文本');
    }
  }
}

/* ================== 动态歌单右上角下拉菜单（1:1 统一 .square-nav-menu 规范） ================== */
function renderPlaylistCornerMenu() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  const menu = document.getElementById('playlistCornerMenu');
  if (!menu || !alb) return;

  if (alb.id === 'alb_local') {
    menu.innerHTML = `
      <div class="square-nav-option has-leading-icon ripple-btn" onclick="closePlaylistMenu(); scanDeviceLocalMusic();">
        <svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <span class="square-nav-option-text">扫描手机本地音频</span>
      </div>
      <div class="square-nav-option has-leading-icon ripple-btn" onclick="closePlaylistMenu(); triggerFileImport();">
        <svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
        <span class="square-nav-option-text">导入本地音频文件</span>
      </div>
      <div class="square-nav-option has-leading-icon ripple-btn" onclick="closePlaylistMenu(); exportCurrentPlaylistText();">
        <svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
        <span class="square-nav-option-text">导出歌单文本</span>
      </div>
      <div class="square-nav-divider"></div>
      <div class="square-nav-option has-leading-icon is-danger ripple-btn" onclick="closePlaylistMenu(); clearLocalSongs();">
        <svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
        <span class="square-nav-option-text">清空本地列表</span>
      </div>
    `;
  } else if (alb.id === 'alb_all' || alb.id === 'alb_fav' || alb.hasRose) {
    menu.innerHTML = `
      <div class="square-nav-option has-leading-icon ripple-btn" onclick="closePlaylistMenu(); exportCurrentPlaylistText();">
        <svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
        <span class="square-nav-option-text">导出歌单文本</span>
      </div>
    `;
  } else if (alb.isOnlineNetease) {
    const cloudMeta = (typeof findNeteaseCloudMetaById === 'function') ? findNeteaseCloudMetaById(alb.neteaseId) : null;
    const isMine = (typeof isNeteasePlaylistMine === 'function') ? isNeteasePlaylistMine(alb) : false;
    const isFavAlbum = !!(cloudMeta && cloudMeta.kind === 'fav');
    const canSubscribe = !isMine && (typeof isNeteaseAccountLoggedIn === 'function') && isNeteaseAccountLoggedIn();
    menu.innerHTML = `
      <div class="square-nav-option has-leading-icon ripple-btn" onclick="closePlaylistMenu(); exportCurrentPlaylistText();">
        <svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
        <span class="square-nav-option-text">导出歌单文本</span>
      </div>
      ${(isMine && !isFavAlbum) ? `
      <div class="square-nav-option has-leading-icon ripple-btn" onclick="handleNeteasePlaylistEditMenu()">
        <svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></svg>
        <span class="square-nav-option-text">编辑歌单信息</span>
      </div>` : ''}
      ${canSubscribe ? `
      <div class="square-nav-option has-leading-icon ripple-btn" onclick="handleNeteaseSubscribeMenu()">
        <svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
        <span class="square-nav-option-text">${alb.isCollected ? '取消收藏此歌单' : '收藏到我的小芸音乐'}</span>
      </div>` : ''}
      ${(alb.isCollected && !canSubscribe) ? `
      <div class="square-nav-option has-leading-icon ripple-btn" onclick="handleDeletePlaylistMenu()">
        <svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
        <span class="square-nav-option-text">取消收藏</span>
      </div>` : ''}
      ${isMine ? `
      <div class="square-nav-divider"></div>
      <div class="square-nav-option has-leading-icon is-danger ripple-btn" onclick="handleNeteasePlaylistDeleteMenu()">
        <svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
        <span class="square-nav-option-text">删除小芸音乐歌单</span>
      </div>` : ''}
    `;
  } else {
    menu.innerHTML = `
      <div class="square-nav-option has-leading-icon ripple-btn" onclick="handleEditPlaylistMenu()">
        <svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></svg>
        <span class="square-nav-option-text">编辑歌单</span>
      </div>
      <div class="square-nav-option has-leading-icon ripple-btn" onclick="closePlaylistMenu(); exportCurrentPlaylistText();">
        <svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
        <span class="square-nav-option-text">导出歌单文本</span>
      </div>
      ${(typeof isNeteaseAccountLoggedIn === 'function' && isNeteaseAccountLoggedIn()) ? `
      <div class="square-nav-option has-leading-icon ripple-btn" onclick="uploadCurrentPlaylistToNetease()">
        <svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19a4.5 4.5 0 0 0 .5-8.97A6 6 0 0 0 6.3 9.5 4.5 4.5 0 0 0 6.5 19z"/><polyline points="12 12 12 20"/><polyline points="9 15 12 12 15 15"/></svg>
        <span class="square-nav-option-text">上传到小芸音乐歌单</span>
      </div>` : ''}
      <div class="square-nav-divider"></div>
      <div class="square-nav-option has-leading-icon is-danger ripple-btn" onclick="handleDeletePlaylistMenu()">
        <svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
        <span class="square-nav-option-text">删除歌单</span>
      </div>
    `;
  }
}

function clearLocalSongs() {
  const alb = VINYL_ALBUMS.find(a => a.id === 'alb_local');
  if (!alb || !alb.songs || !alb.songs.length) {
    toast('本地歌曲列表已是空的');
    return;
  }
  openUniversalConfirm({
    title: '清空本地列表',
    desc: '确定清空本地歌曲歌单中的全部 ' + alb.songs.length + ' 首歌曲吗？',
    confirmText: '清空列表',
    isDanger: true,
    onConfirm: () => {
      alb.songs = [];
      persistData();
      renderSongList();
      renderDrawerList();
      if (typeof openPlaylistDetail === 'function') openPlaylistDetail(activeRadioIndex);
      toast('已清空本地歌曲列表');
    }
  });
}

function openPlaylistCoverSheet() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  const modal = document.getElementById('playlistCoverSheetModal');
  if (!modal || !alb) return;
  const hasCustomCover = !!(
    (alb.customCover && /^(https?:|data:image\/)/i.test(String(alb.customCover))) ||
    (alb.cover && /^(https?:|data:image\/)/i.test(String(alb.cover)))
  );
  const uploadLabel = document.getElementById('playlistCoverUploadLabel');
  if (uploadLabel) uploadLabel.textContent = hasCustomCover ? '更换封面' : '设置封面';
  modal.classList.add('active');
}

function closePlaylistCoverSheet(e) {
  const modal = document.getElementById('playlistCoverSheetModal');
  if (!modal) return;
  if (e && e.target !== modal && !e.target.closest('.add-sheet-close-btn')) return;
  modal.classList.remove('active');
}

function handlePlaylistCoverClick(e) {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  const isSelfCreated = !!(alb && alb.id !== 'alb_fav' && alb.id !== 'alb_local' && alb.id !== 'alb_all' && !alb.isOnlineNetease);
  if (!isSelfCreated) {
    playCuratedPlaylist();
    return;
  }
  if (e) e.stopPropagation();
  closePlaylistMenu();
  openPlaylistCoverSheet();
}

function refreshCurrentPlaylistCoverDisplay() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb) return;
  const artBox = document.getElementById('heroArtBox');
  const backdropEl = document.getElementById('playlistHeroBgBackdrop');
  const albumCover = getAlbumCover(alb);
  if (typeof applyPlaylistCoverTheme === 'function') applyPlaylistCoverTheme(albumCover);
  if (backdropEl) {
    if (albumCover) {
      backdropEl.style.backgroundImage = `url("${albumCover}")`;
      backdropEl.classList.add('has-cover');
    } else {
      backdropEl.style.backgroundImage = '';
      backdropEl.classList.remove('has-cover');
    }
  }
  if (artBox) {
    if (albumCover) {
      artBox.style.backgroundImage = `url("${albumCover}")`;
      artBox.style.backgroundSize = 'cover';
      artBox.style.backgroundPosition = 'center';
      artBox.innerHTML = '';
    } else {
      artBox.style.backgroundImage = '';
      const isRose = alb.hasRose || alb.id === 'alb_fav';
      if (isRose) {
        artBox.innerHTML = '<svg class="cover-rose-icon" viewBox="0 0 512 512"><path d="' + ROSE_SVG_PATH + '"/></svg>';
      } else {
        artBox.innerHTML = '<svg class="cover-note-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12c0-1.7.7-3.2 1.8-4.2"/><path d="M18 12c0 1.7-.7 3.2-1.8 4.2"/></svg>';
      }
    }
  }
  if (typeof renderVinylDiscs === 'function') renderVinylDiscs();
  if (typeof renderPlaylistSquareContent === 'function') renderPlaylistSquareContent();
  if (typeof renderMinePage === 'function') renderMinePage();
}

function resetCurrentPlaylistCover() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  const isSelfCreated = !!(alb && alb.id !== 'alb_fav' && alb.id !== 'alb_local' && alb.id !== 'alb_all' && !alb.isOnlineNetease);
  if (!isSelfCreated) return;
  const hadCustom = !!(
    (alb.customCover && String(alb.customCover).trim()) ||
    (alb.cover && String(alb.cover).trim())
  );
  if (!hadCustom) {
    toast('当前已是默认封面');
    return;
  }
  alb.customCover = '';
  alb.cover = '';
  persistData();
  refreshCurrentPlaylistCoverDisplay();
  toast('已恢复默认封面');
}

function togglePlaylistMenu(e) {
  if (e) e.stopPropagation();
  renderPlaylistCornerMenu();
  const menu = document.getElementById('playlistCornerMenu');
  const backdrop = document.getElementById('playlistMenuBackdrop');
  if (!menu) return;
  menu.style.top = '';
  menu.style.right = '';
  const isAct = menu.classList.contains('active') || menu.classList.contains('open');
  menu.classList.toggle('active', !isAct);
  menu.classList.toggle('open', !isAct);
  if (backdrop) backdrop.classList.toggle('active', !isAct);
}
function closePlaylistMenu() {
  const menu = document.getElementById('playlistCornerMenu');
  const backdrop = document.getElementById('playlistMenuBackdrop');
  if (menu) menu.classList.remove('active', 'open');
  if (backdrop) backdrop.classList.remove('active');
}

/* 独立歌单编辑逻辑（移植自歌单.html） */
function handleEditPlaylistMenu() {
  closePlaylistMenu();
  openEditPlaylistPage();
}

let editPlaylistInitialSnap = { title: '', desc: '', visibility: 'public' };

function setEditPlaylistActiveField(el) {
  const modal = document.getElementById('viewEditPlaylist');
  if (!modal) return;
  modal.querySelectorAll('.is-active-field').forEach(node => node.classList.remove('is-active-field'));
  if (el) el.classList.add('is-active-field');
}

function toggleEditPlaylistSheetExpand() {
  const card = document.getElementById('editPlaylistSheetCard');
  if (card) card.classList.toggle('is-expanded');
}

function updateEditPlaylistBtnState() {
  const titleEl = document.getElementById('editTitleInput');
  const descEl = document.getElementById('editDescInput');
  const visEl = document.getElementById('editPlaylistVisibilitySelect');
  const btn = document.getElementById('editPlaylistSubmitBtn');
  if (!btn) return;
  const curTitle = (titleEl && titleEl.value.trim()) || '';
  const curDesc = (descEl && descEl.value.trim()) || '';
  const curVis = (visEl && visEl.value) || 'public';
  const isChanged = curTitle !== editPlaylistInitialSnap.title
    || curDesc !== editPlaylistInitialSnap.desc
    || curVis !== editPlaylistInitialSnap.visibility;
  btn.classList.toggle('modified', !!(curTitle && isChanged));
}

function openEditPlaylistPage() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb) return;
  const card = document.getElementById('editPlaylistSheetCard');
  if (card) card.classList.remove('is-expanded');

  const titleEl = document.getElementById('editTitleInput');
  const descEl = document.getElementById('editDescInput');
  const visEl = document.getElementById('editPlaylistVisibilitySelect');
  const initTitle = alb.title || '';
  const initDesc = alb.desc || '';
  const initVis = alb.isPrivate ? 'private' : 'public';

  editPlaylistInitialSnap = {
    title: initTitle.trim(),
    desc: initDesc.trim(),
    visibility: initVis
  };

  if (titleEl) titleEl.value = initTitle;
  if (descEl) descEl.value = initDesc;
  if (visEl) visEl.value = initVis;
  if (typeof syncCustomSelectUI === 'function') syncCustomSelectUI('editPlaylistVisibilitySelect', initVis);
  setEditPlaylistActiveField(titleEl);
  updateEditPlaylistBtnState();

  const modal = document.getElementById('viewEditPlaylist');
  if (modal) {
    modal.classList.add('active');
    void modal.offsetWidth;
  }
  if (titleEl) {
    const focusTitleForEntry = () => {
      try {
        titleEl.focus({ preventScroll: true });
        const endPos = titleEl.value.length;
        if (typeof titleEl.setSelectionRange === 'function') {
          titleEl.setSelectionRange(endPos, endPos);
        }
      } catch (e) {}
    };
    focusTitleForEntry();
    setTimeout(() => {
      if (modal && modal.classList.contains('active') && document.activeElement !== titleEl) {
        focusTitleForEntry();
      }
    }, 60);
  }
}

function closeEditPlaylistPage(e) {
  const modal = document.getElementById('viewEditPlaylist');
  if (!modal) return;
  if (e && e.target !== modal && !e.target.closest('.sheet-close-x')) return;
  if (document.activeElement && modal.contains(document.activeElement)) {
    try { document.activeElement.blur(); } catch (err) {}
  }
  const card = document.getElementById('editPlaylistSheetCard');
  if (card) card.classList.remove('is-expanded');
  modal.classList.remove('active');
}

function compressImageFile(file, maxWidth = 360, maxHeight = 360, quality = 0.82) {
  return new Promise((resolve) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      resolve(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxWidth || h > maxHeight) {
          if (w > h) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
          } else {
            w = Math.round((w * maxHeight) / h);
            h = maxHeight;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl);
      };
      img.onerror = () => resolve(e.target.result);
      img.src = e.target.result;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

function triggerCoverImageUpload() {
  const input = document.getElementById('coverImageFileInput');
  if (input) {
    input.value = '';
    input.click();
  }
}

function triggerCoverCameraCapture() {
  const input = document.getElementById('coverCameraFileInput');
  if (input) {
    input.value = '';
    input.click();
  }
}

async function handleCoverImageUpload(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const alb = VINYL_ALBUMS[activeRadioIndex];
  const isSelfCreated = !!(alb && alb.id !== 'alb_fav' && alb.id !== 'alb_local' && alb.id !== 'alb_all' && !alb.isOnlineNetease);
  if (!isSelfCreated) return;
  toast('正在压缩处理封面...');
  const compressedUrl = await compressImageFile(file, 360, 360, 0.82);
  if (!compressedUrl) {
    toast('图片读取失败，请重试');
    return;
  }
  alb.customCover = compressedUrl;
  persistData();
  refreshCurrentPlaylistCoverDisplay();
  toast('歌单封面已更新');
}

function saveEditedPlaylist() {
  const title = document.getElementById('editTitleInput').value.trim();
  const desc = document.getElementById('editDescInput').value.trim();
  const visSelect = document.getElementById('editPlaylistVisibilitySelect');
  const isPrivate = !!(visSelect && visSelect.value === 'private');

  if (!title) {
    toast('歌单名称不能为空');
    return;
  }

  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb) return;
  alb.title = title;
  alb.desc = desc;
  alb.isPrivate = isPrivate;
  // 将简介同步为副标题（在听歌页卡片中替换原本硬编码的“自建私享”）
  alb.sub = desc || (alb.id === 'alb_fav' ? '心选好歌 - 点击进入' : (alb.id === 'alb_local' ? '离线曲库 - 随心畅听' : (alb.id === 'alb_all' ? '包含所有听过的歌' : '自建私享 - 触碰进入')));

  document.getElementById('heroTitle').textContent = alb.title;
  const descEl = document.getElementById('heroDesc');
  if (descEl) {
    const isSelfCreated = alb.id !== 'alb_fav' && alb.id !== 'alb_local' && alb.id !== 'alb_all' && !alb.isOnlineNetease;
    if (alb.desc) {
      descEl.textContent = alb.desc;
      descEl.style.display = 'block';
      descEl.style.cursor = isSelfCreated ? 'pointer' : '';
      descEl.onclick = isSelfCreated ? () => { if (typeof openEditPlaylistPage === 'function') openEditPlaylistPage(); } : null;
    } else if (isSelfCreated) {
      descEl.textContent = '点击添加描述';
      descEl.style.display = 'block';
      descEl.style.cursor = 'pointer';
      descEl.onclick = () => { if (typeof openEditPlaylistPage === 'function') openEditPlaylistPage(); };
    } else {
      descEl.textContent = '';
      descEl.style.display = 'none';
      descEl.onclick = null;
    }
  }

  // 同步更新听歌主页卡片标题与副标题
  const cardTitle = document.getElementById('dynamicCardTitle');
  const cardSub = document.getElementById('dynamicCardSub');
  if (cardTitle) cardTitle.textContent = alb.title;
  if (cardSub) cardSub.textContent = alb.desc || alb.sub;

  renderLibraryAlbumPills();
  renderVinylDiscs();
  if (typeof renderPlaylistSquareContent === 'function') renderPlaylistSquareContent();
  if (typeof renderMinePage === 'function') renderMinePage();
  persistData();
  closeEditPlaylistPage();
  toast('保存成功');
}

function handleDeletePlaylistMenu() {
  closePlaylistMenu();
  if (activeRadioIndex >= 0 && activeRadioIndex <= 2) {
    toast('系统默认歌单不可删除');
    return;
  }
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb) return;
  const isCollected = !!alb.isOnlineNetease;
  openUniversalConfirm({
    title: isCollected ? '移除收藏歌单' : '删除歌单',
    desc: isCollected
      ? `确定要从乐库移除收藏歌单「${alb.title}」吗？`
      : `确定要删除自建歌单「${alb.title}」吗？其中的歌曲仍将保留在全部歌曲中。`,
    confirmText: isCollected ? '移除收藏' : '删除歌单',
    isDanger: true,
    onConfirm: () => {
      const delIdx = activeRadioIndex;
      VINYL_ALBUMS.splice(delIdx, 1);
      if (libraryTabIndex === delIdx) {
        libraryTabIndex = 0;
      } else if (libraryTabIndex > delIdx) {
        libraryTabIndex--;
      }
      activeRadioIndex = libraryTabIndex;
      if (typeof saveLibrarySelection === 'function') saveLibrarySelection(libraryTabIndex);
      persistData();
      renderLibraryAlbumPills();
      renderVinylDiscs();
      closePlaylistDetail();
      renderSongList();
      if (typeof renderDrawerList === 'function') renderDrawerList();
      toast(isCollected ? `已移除收藏「${alb.title}」` : `已删除歌单「${alb.title}」`);
    }
  });
}

/* 新建歌单功能 */
let lastOpenCreatePlaylistTime = 0;

function openCreatePlaylistPrompt(e) {
  if (e) {
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
    if (typeof e.preventDefault === 'function') e.preventDefault();
  }
  const now = Date.now();
  if (now - lastOpenCreatePlaylistTime < 350) return;
  lastOpenCreatePlaylistTime = now;

  // 严防全屏播放页与当前播放列表抽屉被夹带在下方
  if (typeof closePlayerFull === 'function') closePlayerFull();
  if (typeof closePlaylistDrawer === 'function') closePlaylistDrawer();

  const drawer = document.getElementById('playlistDrawer');
  const drawerBackdrop = document.getElementById('playlistDrawerBackdrop');
  if (drawer) {
    drawer.classList.remove('open');
    drawer.style.visibility = 'hidden';
  }
  if (drawerBackdrop) {
    drawerBackdrop.classList.remove('open');
  }
  const overlay = document.getElementById('createPlaylistModalOverlay');
  const input = document.getElementById('createPlaylistInput');
  const confirmBtn = document.getElementById('btnConfirmCreatePlaylist');
  if (!overlay || !input) return;
  input.value = '';
  if (confirmBtn) confirmBtn.classList.remove('ready');
  overlay.classList.add('active');
  setTimeout(() => input.focus(), 80);
}

function onPlaylistNameInputChanged(input) {
  const confirmBtn = document.getElementById('btnConfirmCreatePlaylist');
  if (!confirmBtn) return;
  if (input && input.value && input.value.trim().length > 0) {
    confirmBtn.classList.add('ready');
  } else {
    confirmBtn.classList.remove('ready');
  }
}
window.onPlaylistNameInputChanged = onPlaylistNameInputChanged;

function closeCreatePlaylistModal(e) {
  if (e) {
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
    if (typeof e.preventDefault === 'function') e.preventDefault();
  }
  closeCreatePlaylistModalDirect();
}

function closeCreatePlaylistModalDirect() {
  if (typeof blockGhostClicks === 'function') blockGhostClicks(450);
  const input = document.getElementById('createPlaylistInput');
  if (input) input.blur();
  const overlay = document.getElementById('createPlaylistModalOverlay');
  if (overlay) overlay.classList.remove('active');
  if (typeof closePlaylistDrawer === 'function') closePlaylistDrawer();
  if (typeof forceResetViewportScroll === 'function') forceResetViewportScroll();
}

function submitCreatePlaylistModal() {
  const input = document.getElementById('createPlaylistInput');
  if (input) input.blur();
  if (!input) return;
  const name = input.value.trim();
  if (!name) {
    toast('请输入歌单名称');
    return;
  }
  closeCreatePlaylistModal();
  const newAlb = {
    id: 'alb_custom_' + Date.now(),
    title: name,
    author: '我',
    sub: '自建私享 - 触碰进入',
    hasRose: false,
    songs: []
  };
  VINYL_ALBUMS.push(newAlb);
  persistData();
  renderLibraryAlbumPills();
  if (typeof renderPlaylistSquareContent === 'function') renderPlaylistSquareContent();
  const newIdx = VINYL_ALBUMS.length - 1;
  scrollVinylToAlbum(newIdx, true);
  toast(`已创建歌单「${name}」`);

  const chooseModal = document.getElementById('choosePlaylistModal');
  if (chooseModal && chooseModal.classList.contains('active')) {
    if (typeof addSongToSpecificPlaylist === 'function') {
      addSongToSpecificPlaylist(newIdx);
    } else {
      closeChoosePlaylistModalDirect();
    }
  } else {
    openPlaylistDetail(newIdx);
  }
}

/* ================== 个人资料头部与统计数据 ================== */
const LINGXI_PROFILE_STORAGE_KEY = 'lingxi_user_profile_v1';
const LINGXI_NETEASE_ACCOUNT_KEY = 'lingxi_netease_account_v1';

const DEFAULT_LINGXI_PROFILE = {
  nickname: '灵犀听友',
  bio: '净享纯音',
  avatarUrl: '',
  gender: 'female'
};

function getDefaultNeteaseAccountState() {
  return {
    loggedIn: false,
    uid: '',
    nickname: '',
    avatarUrl: '',
    signature: '',
    vipType: 0,
    playlists: []
  };
}

function getLocalUserProfile() {
  try {
    const raw = localStorage.getItem(LINGXI_PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          nickname: (parsed.nickname && String(parsed.nickname).trim()) || DEFAULT_LINGXI_PROFILE.nickname,
          bio: (parsed.bio && String(parsed.bio).trim()) || DEFAULT_LINGXI_PROFILE.bio,
          avatarUrl: (parsed.avatarUrl && String(parsed.avatarUrl).trim()) || '',
          gender: parsed.gender === 'male' ? 'male' : 'female'
        };
      }
    }
  } catch (e) {}
  return Object.assign({}, DEFAULT_LINGXI_PROFILE);
}

function saveLocalUserProfile(profile) {
  const current = getLocalUserProfile();
  try {
    localStorage.setItem(LINGXI_PROFILE_STORAGE_KEY, JSON.stringify({
      nickname: (profile && profile.nickname) || DEFAULT_LINGXI_PROFILE.nickname,
      bio: (profile && profile.bio) || DEFAULT_LINGXI_PROFILE.bio,
      avatarUrl: (profile && typeof profile.avatarUrl === 'string') ? profile.avatarUrl : current.avatarUrl,
      gender: (profile && profile.gender) ? (profile.gender === 'male' ? 'male' : 'female') : current.gender
    }));
  } catch (e) {}
}

function getNeteaseAccountState() {
  try {
    const raw = localStorage.getItem(LINGXI_NETEASE_ACCOUNT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return Object.assign(getDefaultNeteaseAccountState(), parsed, {
          playlists: Array.isArray(parsed.playlists) ? parsed.playlists : []
        });
      }
    }
  } catch (e) {}
  return getDefaultNeteaseAccountState();
}

function saveNeteaseAccountState(accountState) {
  try {
    const normalized = Object.assign(getDefaultNeteaseAccountState(), accountState || {});
    if (!Array.isArray(normalized.playlists)) normalized.playlists = [];
    localStorage.setItem(LINGXI_NETEASE_ACCOUNT_KEY, JSON.stringify(normalized));
  } catch (e) {}
  if (typeof renderMinePage === 'function') renderMinePage();
}

function getCleanListenerAvatarSvg(size) {
  const s = size || 34;
  const sw = s <= 24 ? '1.6' : '1.45';
  return `<svg width="${s}" height="${s}" viewBox="1.5 4.2 21 16.2" fill="none" stroke="#FFFFFF" stroke-width="${sw}" stroke-linecap="round" style="display:block;"><path d="M19.0993 10.6602C20.2113 11.9744 19.98 13.5815 19.9801 15C19.9801 18.9062 14.7132 20 12 20C9.28677 20 4.01994 18.9062 4.01994 15C4.01995 13.5815 3.78875 11.9744 4.90066 10.6602M19.0993 10.6602C18.9048 10.4303 18.6692 10.2094 18.384 10M19.0993 10.6602C19.7993 11.0634 19.9781 9.55469 19.9801 9.0625V7.18761C19.9801 5.56261 18.8629 5.00011 17.9053 5.00011C16.9477 5.00011 15.0324 6.5625 14.394 6.5625C13.6279 6.5625 13.4804 6.40636 12 6.40636C10.5197 6.40636 10.3721 6.5625 9.60601 6.5625C8.9676 6.5625 7.05236 5 6.09476 5C5.13715 5 4.01995 5.5625 4.01995 7.1875V9.0625C4.02188 9.55469 4.20072 11.0634 4.90066 10.6602M4.90066 10.6602C5.09519 10.4303 5.33082 10.2094 5.61599 10"/><path d="M12.8258 16C12.8258 16.1726 12.4647 16.3125 12.0193 16.3125C11.574 16.3125 11.2129 16.1726 11.2129 16C11.2129 15.8274 11.574 15.6875 12.0193 15.6875C12.4647 15.6875 12.8258 15.8274 12.8258 16Z"/><path d="M15.5 13.5938C15.5 14.0252 15.2834 14.375 15.0161 14.375C14.7489 14.375 14.5323 14.0252 14.5323 13.5938C14.5323 13.1623 14.7489 12.8125 15.0161 12.8125C15.2834 12.8125 15.5 13.1623 15.5 13.5938Z"/><path d="M9.5 13.5938C9.5 14.0252 9.28336 14.375 9.01613 14.375C8.74889 14.375 8.53226 14.0252 8.53226 13.5938C8.53226 13.1623 8.74889 12.8125 9.01613 12.8125C9.28336 12.8125 9.5 13.1623 9.5 13.5938Z"/><path d="M22.0004 15.4688C21.5165 15.1562 19.4197 14.375 18.6133 14.375"/><path d="M20.3871 17.9688C19.9033 17.6562 18.7742 16.875 17.9678 16.875"/><path d="M2 15.4688C2.48387 15.1562 4.58065 14.375 5.3871 14.375"/><path d="M3.61279 17.9688C4.09667 17.6562 5.2257 16.875 6.03215 16.875"/></svg>`;
}

let currentMinePlaylistSubTab = 'created';

function switchMinePlaylistSubTab(tab) {
  currentMinePlaylistSubTab = tab;
  const createdChip = document.getElementById('subTabCreated');
  const favChip = document.getElementById('subTabFav');
  if (createdChip) createdChip.classList.toggle('active', tab === 'created');
  if (favChip) favChip.classList.toggle('active', tab === 'collected');
  renderMinePlaylists();
}

function scrollToMinePlaylists() {
  const sheet = document.getElementById('mineCloudSheet');
  const scrollContainer = document.getElementById('paneSettings');
  if (sheet && scrollContainer) {
    const topOffset = sheet.offsetTop - 50;
    scrollContainer.scrollTo({ top: Math.max(0, topOffset), behavior: 'smooth' });
  }
}

function handleMineBack() {
  if (typeof switchBottomTab === 'function') {
    switchBottomTab('listen');
  }
}

function scrollToMinePlaylists() {
  const section = document.getElementById('minePlaylistsSection');
  const scrollContainer = document.getElementById('paneSettings');
  if (section && scrollContainer) {
    const topOffset = section.offsetTop - 50;
    scrollContainer.scrollTo({ top: Math.max(0, topOffset), behavior: 'smooth' });
  }
}

let isMinePlaylistsExpanded = false;

function toggleMinePlaylistsExpanded() {
  const albums = Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : [];
  const customCount = albums.filter(a => a && a.id !== 'alb_all' && a.id !== 'alb_fav' && a.id !== 'alb_local').length;
  if (customCount > 0) {
    isMinePlaylistsExpanded = !isMinePlaylistsExpanded;
    renderMinePlaylists();
  } else {
    toast('已展示全部公开歌单');
  }
}

function openMineLocalPlaylist() {
  const localIdx = (Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : []).findIndex(a => a && a.id === 'alb_local');
  if (localIdx !== -1 && typeof openPlaylistDetail === 'function') {
    openPlaylistDetail(localIdx);
  } else {
    toast('本地歌曲列表未就绪');
  }
}

function playMineFavoriteSongs() {
  const favAlb = (Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : []).find(a => a && a.id === 'alb_fav');
  if (!favAlb || !Array.isArray(favAlb.songs) || favAlb.songs.length === 0) {
    toast('我喜欢的音乐还是空的，先去红心收藏一些好歌吧');
    return;
  }
  const favIdx = VINYL_ALBUMS.indexOf(favAlb);
  if (typeof isGhostClickBlocked === 'function' && isGhostClickBlocked()) return;
  isDiscoverRecommendationQueue = false;
  activeRadioIndex = favIdx;
  currentPlayingAlbumIndex = favIdx;
  currentPlaybackQueue = [...favAlb.songs];
  if (typeof openPlayerFull === 'function') openPlayerFull();
  if (typeof playSongAtQueue === 'function') playSongAtQueue(0);
  toast(`开始播放「我喜欢的音乐」共 ${favAlb.songs.length} 首`);
}

function toggleMineSettingsPanel() {
  const panel = document.getElementById('mineSettingsPanel');
  const toggle = document.querySelector('.mine-settings-toggle');
  if (!panel || !toggle) return;
  const isOpening = panel.style.display === 'none';
  panel.style.display = isOpening ? 'block' : 'none';
  toggle.classList.toggle('open', isOpening);
}

function openMinePlaylistMenu(albumIdx, e) {
  if (e) {
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
    if (typeof e.preventDefault === 'function') e.preventDefault();
  }
  if (albumIdx < 0 || albumIdx >= VINYL_ALBUMS.length) return;
  activeRadioIndex = albumIdx;
  renderPlaylistCornerMenu();
  const menu = document.getElementById('playlistCornerMenu');
  const backdrop = document.getElementById('playlistMenuBackdrop');
  if (menu && backdrop) {
    if (e && e.currentTarget) {
      const rect = e.currentTarget.getBoundingClientRect();
      menu.style.top = `${Math.min(window.innerHeight - 200, rect.bottom + 4)}px`;
      menu.style.right = `${Math.max(12, window.innerWidth - rect.right)}px`;
    }
    menu.classList.add('active');
    backdrop.classList.add('active');
  }
}

let currentMineTab = 'created';
let mineRecommendOffset = 0;

function getMineListenSeconds() {
  const raw = parseInt(localStorage.getItem('lingxi_listen_seconds') || '0', 10);
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

function getLocalDateKey(dateObj) {
  const d = dateObj || new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getTimePeriodKey(dateObj) {
  const h = (dateObj || new Date()).getHours();
  if (h >= 6 && h < 12) return 'morning';
  if (h >= 12 && h < 18) return 'afternoon';
  if (h >= 18 && h < 23) return 'evening';
  return 'night';
}

function getMineDailyListenMap() {
  try {
    const obj = JSON.parse(localStorage.getItem('lingxi_daily_listen_log') || '{}');
    return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : {};
  } catch (e) {
    return {};
  }
}

function getMinePeriodListenMap() {
  try {
    const obj = JSON.parse(localStorage.getItem('lingxi_period_listen_log') || '{}');
    return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : {};
  } catch (e) {
    return {};
  }
}

function addMineListenDelta(deltaSec) {
  const inc = Number(deltaSec) || 0;
  if (inc <= 0) return;
  const now = new Date();
  const dateKey = getLocalDateKey(now);
  const dailyMap = getMineDailyListenMap();
  dailyMap[dateKey] = (Number(dailyMap[dateKey]) || 0) + inc;
  // 仅保留最近 30 天，防止本地存储无限增长
  const keys = Object.keys(dailyMap).sort();
  while (keys.length > 30) {
    const oldKey = keys.shift();
    delete dailyMap[oldKey];
  }
  try {
    localStorage.setItem('lingxi_daily_listen_log', JSON.stringify(dailyMap));
  } catch (e) {}

  const periodKey = getTimePeriodKey(now);
  const periodMap = getMinePeriodListenMap();
  periodMap[periodKey] = (Number(periodMap[periodKey]) || 0) + inc;
  try {
    localStorage.setItem('lingxi_period_listen_log', JSON.stringify(periodMap));
  } catch (e) {}
}

function getMinePlayHistoryList() {
  try {
    const arr = JSON.parse(localStorage.getItem('lingxi_play_history') || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function recordMinePlayHistory(song) {
  if (!song || !song.title) return;
  const list = getMinePlayHistoryList();
  const key = `${song.title}__${song.artist || ''}`;
  const prevItem = list.find(item => item && `${item.title}__${item.artist || ''}` === key);
  const nextCount = prevItem ? ((Number(prevItem.playCount) || 1) + 1) : 1;
  const filtered = list.filter(item => item && `${item.title}__${item.artist || ''}` !== key);
  filtered.unshift({
    id: song.id || `hist_${Date.now()}`,
    title: song.title,
    artist: song.artist || '未知歌手',
    album: song.album || '',
    cover: song.cover || '',
    fileUrl: song.fileUrl || '',
    onlineId: song.onlineId || '',
    source: song.source || 'netease',
    duration: song.duration || 0,
    isLocal: !!song.isLocal,
    playCount: nextCount,
    playedAt: Date.now()
  });
  try {
    localStorage.setItem('lingxi_play_history', JSON.stringify(filtered.slice(0, 100)));
  } catch (e) {}
  const page = document.getElementById('paneSettings');
  if (page && page.classList.contains('active')) {
    renderMineStatsDashboard();
  }
}

function getMineDownloadHistoryList() {
  try {
    const arr = JSON.parse(localStorage.getItem('lingxi_download_history') || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function recordMineDownloadHistory(song) {
  if (!song || !song.title) return;
  const list = getMineDownloadHistoryList();
  const key = `${song.title}__${song.artist || ''}`;
  const filtered = list.filter(item => item && `${item.title}__${item.artist || ''}` !== key);
  filtered.unshift({
    id: song.id || `dl_${Date.now()}`,
    title: song.title,
    artist: song.artist || '未知歌手',
    album: song.album || '',
    cover: song.cover || '',
    fileUrl: song.fileUrl || '',
    onlineId: song.onlineId || '',
    source: song.source || 'netease',
    duration: song.duration || 0,
    downloadedAt: Date.now()
  });
  try {
    localStorage.setItem('lingxi_download_history', JSON.stringify(filtered.slice(0, 100)));
  } catch (e) {}
  if (currentMineTab === 'downloads') {
    const page = document.getElementById('paneSettings');
    if (page && page.classList.contains('active')) renderMineDownloads();
  }
}

if (!window._lingxiListenTimerStarted) {
  window._lingxiListenTimerStarted = true;
  setInterval(() => {
    if (typeof isPlaying !== 'undefined' && isPlaying) {
      const next = getMineListenSeconds() + 5;
      try {
        localStorage.setItem('lingxi_listen_seconds', String(next));
      } catch (e) {}
      addMineListenDelta(5);
      const page = document.getElementById('paneSettings');
      if (page && page.classList.contains('active')) {
        renderMineStatsDashboard();
      } else {
        const minEl = document.getElementById('mineListenMinutes');
        if (minEl) minEl.textContent = String(Math.floor(next / 60));
      }
    }
  }, 5000);
}

function showMineListenDetail() {
  const totalSec = getMineListenSeconds();
  const mins = Math.floor(totalSec / 60);
  const histCount = getMinePlayHistoryList().length;
  const hoursText = mins >= 60 ? `${Math.floor(mins / 60)} 小时 ${mins % 60} 分钟` : `${mins} 分钟`;
  toast(`累计聆听 ${hoursText} 已记录 ${histCount} 首足迹`);
}

const MINE_SWITCH_ITEMS = [
  { key: 'frequent', label: '常听歌曲' },
  { key: 'history', label: '最近播放' }
];

function renderMineSwitchMenu() {
  const menu = document.getElementById('mineSwitchMenu');
  if (!menu) return;
  menu.innerHTML = MINE_SWITCH_ITEMS.map(function (item) {
    const on = (currentMineTab === item.key);
    return '<div class="square-nav-option ripple-btn' + (on ? ' active' : '') + '" onclick="switchMineTab(\'' + item.key + '\', event)">' +
      '<span class="square-nav-option-text">' + escapeHtml(item.label) + '</span>' +
      '<svg class="square-nav-check" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' +
      '</div>';
  }).join('');
}

function toggleMineSwitchMenu(event) {
  if (event) event.stopPropagation();
  const menu = document.getElementById('mineSwitchMenu');
  if (!menu) return;
  const willOpen = !menu.classList.contains('open');
  if (typeof closeAllPageMenus === 'function') closeAllPageMenus();
  if (willOpen) {
    renderMineSwitchMenu();
    menu.classList.add('open');
  }
}

function getMineFrequentSongs() {
  const hist = getMinePlayHistoryList().slice();
  if (hist.length > 0) {
    return hist.sort(function (a, b) {
      const ca = Number(a.playCount) || 1;
      const cb = Number(b.playCount) || 1;
      if (cb !== ca) return cb - ca;
      return (Number(b.playedAt) || 0) - (Number(a.playedAt) || 0);
    }).slice(0, 20);
  }
  const albums = Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : [];
  const favAlb = albums.find(a => a && a.id === 'alb_fav');
  if (favAlb && Array.isArray(favAlb.songs) && favAlb.songs.length > 0) {
    return favAlb.songs.slice(0, 20);
  }
  if (Array.isArray(ALL_LIBRARY_SONGS) && ALL_LIBRARY_SONGS.length > 0) {
    return ALL_LIBRARY_SONGS.slice(0, 20);
  }
  return [];
}

function renderMineFrequent() {
  const container = document.getElementById('mineFrequentContainer');
  if (!container) return;
  const list = getMineFrequentSongs();
  if (list.length === 0) {
    container.innerHTML = (typeof renderEmptyStateHtml === 'function')
      ? renderEmptyStateHtml('常听的旋律会记录在这里', { compact: true })
      : '<div class="mine-empty-hint">常听的旋律会记录在这里</div>';
    return;
  }
  window._mineFrequentSongs = list;
  container.innerHTML = list.map((s, idx) => {
    const cover = s.cover ? normalizeHighResCoverUrl(s.cover) : '';
    const artistText = String(s.artist || '未知歌手').replace(/\s*[\/·]\s*/g, ' ');
    return `
      <div class="mine-list-row ripple-btn" onclick="playMineSongFromList('frequent', ${idx})">
        ${cover ? `<img class="mine-row-thumb" src="${escapeHtml(cover)}" alt="">` : `
          <div class="mine-row-thumb mine-row-thumb-ink">
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
          </div>
        `}
        <div class="mine-row-info">
          <div class="mine-row-title">${escapeHtml(s.title)}</div>
          <div class="mine-row-sub">${escapeHtml(artistText)}</div>
        </div>
      </div>
    `;
  }).join('');
}

function playMineFrequentList() {
  const list = getMineFrequentSongs();
  if (!list || list.length === 0) {
    toast('暂无常听歌曲');
    return;
  }
  window._mineFrequentSongs = list;
  playMineSongFromList('frequent', 0);
}

function switchMineTab(tab, event) {
  if (event) event.stopPropagation();
  if (typeof closeAllPageMenus === 'function') closeAllPageMenus();
  currentMineTab = (tab === 'history') ? 'history' : 'frequent';
  const titleEl = document.getElementById('mineCurrentSectionTitle');
  const def = MINE_SWITCH_ITEMS.find(function (i) { return i.key === currentMineTab; });
  if (titleEl && def) titleEl.textContent = def.label;
  const panelMap = {
    frequent: 'minePanelFrequent',
    history: 'minePanelHistory'
  };
  Object.keys(panelMap).forEach(k => {
    const el = document.getElementById(panelMap[k]);
    if (el) el.classList.toggle('active', k === currentMineTab);
  });
  if (currentMineTab === 'history') {
    renderMineHistory();
  } else {
    renderMineFrequent();
  }
  const actFreq = document.getElementById('mineTabsActionsFrequent');
  const actHistory = document.getElementById('mineTabsActionsHistory');
  if (actFreq) actFreq.style.display = (currentMineTab === 'history') ? 'none' : 'inline-flex';
  if (actHistory) actHistory.style.display = (currentMineTab === 'history') ? 'inline-flex' : 'none';
}

function renderMineHeroCollage() {
  const collage = document.getElementById('mineHeroCollage');
  if (!collage) return;
  const covers = [];
  const seen = new Set();
  const pushCover = (c) => {
    if (c && typeof c === 'string' && /^(https?:|data:image\/)/i.test(c) && !seen.has(c)) {
      seen.add(c);
      covers.push(c);
    }
  };
  (Array.isArray(ALL_LIBRARY_SONGS) ? ALL_LIBRARY_SONGS : []).forEach(s => pushCover(s && s.cover));
  (Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : []).forEach(a => {
    if (a) {
      pushCover(a.customCover);
      if (Array.isArray(a.songs)) a.songs.forEach(s => pushCover(s && s.cover));
    }
  });
  const tiles = [];
  for (let i = 0; i < 8; i++) {
    const bg = covers.length > 0 ? covers[i % covers.length] : '';
    tiles.push(`<div class="mine-hero-tile"${bg ? ` style="background-image:url('${escapeHtml(bg)}')"` : ''}></div>`);
  }
  collage.innerHTML = tiles.join('');
}

function renderMinePlaylists() {
  const container = document.getElementById('minePlaylistsContainer');
  if (!container) return;

  const albums = Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : [];
  const favIdx = albums.findIndex(a => a && a.id === 'alb_fav');
  const favAlb = favIdx !== -1 ? albums[favIdx] : null;
  const favCount = (favAlb && Array.isArray(favAlb.songs)) ? favAlb.songs.length : 0;

  const rows = [];

  // 1. 置顶「我喜欢的」（对接小芸音乐后对应我喜欢的音乐）
  rows.push(`
    <div class="mine-list-row ripple-btn" onclick="${favIdx !== -1 ? `openPlaylistDetail(${favIdx})` : 'playMineFavoriteSongs()'}">
      <div class="mine-row-thumb mine-row-thumb-fav">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
      </div>
      <div class="mine-row-info">
        <div class="mine-row-title">我喜欢的</div>
        <div class="mine-row-sub">${favCount} 首</div>
      </div>
    </div>
  `);

  // 2. 仅展示真实自建歌单（不再重复堆放「本地歌曲」与凑数「导入外部歌单」卡片）
  albums.forEach((alb, idx) => {
    if (!alb || alb.id === 'alb_all' || alb.id === 'alb_fav' || alb.id === 'alb_local' || alb.isOnlineNetease) return;
    let coverUrl = alb.customCover || (alb.songs && alb.songs[0] && alb.songs[0].cover) || '';
    if (coverUrl && coverUrl.startsWith('data:image/png;base64,iVBORw')) {
      coverUrl = (alb.songs && alb.songs[0] && alb.songs[0].cover) || '';
    }
    const count = (alb.songs && alb.songs.length) ? alb.songs.length : 0;
    rows.push(`
      <div class="mine-list-row ripple-btn" onclick="openPlaylistDetail(${idx})">
        ${coverUrl ? `<img class="mine-row-thumb" src="${escapeHtml(coverUrl)}" alt="${escapeHtml(alb.title)}">` : `
          <div class="mine-row-thumb mine-row-thumb-ink">
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
          </div>
        `}
        <div class="mine-row-info">
          <div class="mine-row-title">${escapeHtml(alb.title)}</div>
          <div class="mine-row-sub">${count} 首</div>
        </div>
      </div>
    `);
  });

  container.innerHTML = rows.join('');
}

/* 收藏歌单里缺作者头像的，进「我的」列表时就悄悄预取一次，等真正点进详情页映射表已就绪，首帧直接出作者头像 */
let playlistAvatarPrefetchSeen = {};
function prefetchPlaylistAuthorAvatars(albums) {
  try {
    if (typeof fetchNeteasePlaylistTracks !== 'function' || typeof rememberPlaylistAuthorAvatar !== 'function') return;
    const targets = (Array.isArray(albums) ? albums : []).filter(function (alb) {
      if (!alb || !alb.isOnlineNetease || !alb.neteaseId) return false;
      if (alb.authorAvatar) return false;
      if (typeof getStoredPlaylistAuthorAvatar === 'function' && getStoredPlaylistAuthorAvatar(alb.neteaseId)) return false;
      return !playlistAvatarPrefetchSeen[String(alb.neteaseId)];
    });
    targets.slice(0, 4).forEach(function (alb, seq) {
      const pid = String(alb.neteaseId);
      playlistAvatarPrefetchSeen[pid] = true;
      setTimeout(function () {
        fetchNeteasePlaylistTracks(pid).then(function (res) {
          const pl = res && res.playlist;
          if (pl && pl.creator && pl.creator.avatarUrl) rememberPlaylistAuthorAvatar(pid, pl.creator.avatarUrl);
        }).catch(function () {});
      }, seq * 350);
    });
  } catch (e) {}
}

function renderMineCollectedPlaylists() {
  const container = document.getElementById('mineCollectedPlaylistsContainer');
  if (!container) return;
  const albums = Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : [];
  const collected = [];
  albums.forEach((alb, idx) => {
    if (alb && alb.isOnlineNetease && alb.isCollected === true) {
      collected.push({ alb, idx });
    }
  });
  if (collected.length > 0 && typeof prefetchPlaylistAuthorAvatars === 'function') {
    prefetchPlaylistAuthorAvatars(collected.map(item => item.alb));
  }
  if (collected.length === 0) {
    container.innerHTML = (typeof renderEmptyStateHtml === 'function')
      ? renderEmptyStateHtml('暂无收藏歌单')
      : '<div class="mine-empty-hint">暂无收藏歌单</div>';
    return;
  }
  container.innerHTML = collected.map(({ alb, idx }) => {
    const coverUrl = alb.customCover || (alb.songs && alb.songs[0] && alb.songs[0].cover) || '';
    const count = (alb.songs && alb.songs.length) ? alb.songs.length : 0;
    const subText = count > 0 ? `${count} 首` : (alb.author || '精选歌单');
    return `
      <div class="mine-list-row ripple-btn" onclick="openPlaylistDetail(${idx})">
        ${coverUrl ? `<img class="mine-row-thumb" src="${escapeHtml(coverUrl)}" alt="${escapeHtml(alb.title)}">` : `
          <div class="mine-row-thumb mine-row-thumb-ink">
            <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/></svg>
          </div>
        `}
        <div class="mine-row-info">
          <div class="mine-row-title">${escapeHtml(alb.title)}</div>
          <div class="mine-row-sub">${escapeHtml(subText)}</div>
        </div>
      </div>
    `;
  }).join('');
}

function getMineRecommendPool() {
  const pool = [];
  if (typeof topRecommendedTracks !== 'undefined' && Array.isArray(topRecommendedTracks) && topRecommendedTracks.length > 0) {
    topRecommendedTracks.forEach(t => {
      if (t && (t.name || t.title)) {
        pool.push({
          id: t.id ? `online_${t.id}` : `rec_${pool.length}`,
          title: t.name || t.title,
          artist: t.artist || '未知歌手',
          cover: t.cover || t.pic || '',
          fileUrl: t.url || t.fileUrl || '',
          onlineId: t.id || '',
          source: t.source || 'netease',
          duration: t.duration || 0
        });
      }
    });
  }
  if (pool.length === 0 && Array.isArray(ALL_LIBRARY_SONGS)) {
    ALL_LIBRARY_SONGS.slice(0, 8).forEach(s => {
      if (s && s.title) pool.push(s);
    });
  }
  return pool;
}

function renderMineRecommendations() {
  const container = document.getElementById('mineRecommendContainer');
  if (!container) return;
  const pool = getMineRecommendPool();
  if (pool.length === 0) {
    container.innerHTML = `<div class="mine-empty-hint">去发现页逛逛，这里会为你推荐合拍的旋律</div>`;
    return;
  }
  const start = mineRecommendOffset % pool.length;
  const picks = [];
  for (let i = 0; i < Math.min(4, pool.length); i++) {
    picks.push(pool[(start + i) % pool.length]);
  }
  window._mineRecommendPicks = picks;
  container.innerHTML = picks.map((song, idx) => {
    const cover = song.cover ? normalizeHighResCoverUrl(song.cover) : '';
    const artistText = String(song.artist || '灵犀推荐').replace(/\s*\/\s*/g, ' ');
    return `
      <div class="mine-list-row ripple-btn" onclick="playMineSongFromList('recommend', ${idx})">
        ${cover ? `<img class="mine-row-thumb" src="${escapeHtml(cover)}" alt="">` : `
          <div class="mine-row-thumb mine-row-thumb-ink">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/></svg>
          </div>
        `}
        <div class="mine-row-info">
          <div class="mine-row-title">${escapeHtml(song.title)}</div>
          <div class="mine-row-sub">${escapeHtml(artistText)}</div>
        </div>
        <button type="button" class="mine-row-play-btn ripple-btn" onclick="event.stopPropagation(); playMineSongFromList('recommend', ${idx})" title="立即播放">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M7.5 6.2c0-.9.98-1.46 1.76-.98l9.4 5.8c.72.44.72 1.52 0 1.96l-9.4 5.8c-.78.48-1.76-.08-1.76-.98V6.2z"/></svg>
        </button>
      </div>
    `;
  }).join('');
}

function refreshMineRecommendations() {
  const pool = getMineRecommendPool();
  if (pool.length > 0) {
    mineRecommendOffset = (mineRecommendOffset + 4) % pool.length;
  }
  renderMineRecommendations();
}

function renderMineDownloads() {
  const container = document.getElementById('mineDownloadsContainer');
  if (!container) return;
  const albums = Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : [];
  const localAlb = albums.find(a => a && a.id === 'alb_local');
  const localSongs = (localAlb && Array.isArray(localAlb.songs)) ? localAlb.songs : [];
  const dlHistory = getMineDownloadHistoryList();

  const merged = [];
  const seen = new Set();
  localSongs.forEach(s => {
    if (!s || !s.title) return;
    const k = `${s.title}__${s.artist || ''}`;
    if (!seen.has(k)) {
      seen.add(k);
      merged.push({ song: s, tag: '本地音频' });
    }
  });
  dlHistory.forEach(s => {
    if (!s || !s.title) return;
    const k = `${s.title}__${s.artist || ''}`;
    if (!seen.has(k)) {
      seen.add(k);
      merged.push({ song: s, tag: '已下载' });
    }
  });

  if (merged.length === 0) {
    container.innerHTML = `<div class="mine-empty-hint">暂无下载与本地歌曲，可点击右上角导入音频</div>`;
    return;
  }
  window._mineDownloadSongs = merged.map(m => m.song);
  container.innerHTML = merged.map((entry, idx) => {
    const s = entry.song;
    const cover = s.cover ? normalizeHighResCoverUrl(s.cover) : '';
    return `
      <div class="mine-list-row ripple-btn" onclick="playMineSongFromList('downloads', ${idx})">
        ${cover ? `<img class="mine-row-thumb" src="${escapeHtml(cover)}" alt="">` : `
          <div class="mine-row-thumb mine-row-thumb-ink">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          </div>
        `}
        <div class="mine-row-info">
          <div class="mine-row-title">${escapeHtml(s.title)}</div>
          <div class="mine-row-sub">${escapeHtml(s.artist || '未知歌手')} - ${entry.tag}</div>
        </div>
        <button type="button" class="mine-row-play-btn ripple-btn" onclick="event.stopPropagation(); playMineSongFromList('downloads', ${idx})" title="播放">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M7.5 6.2c0-.9.98-1.46 1.76-.98l9.4 5.8c.72.44.72 1.52 0 1.96l-9.4 5.8c-.78.48-1.76-.08-1.76-.98V6.2z"/></svg>
        </button>
      </div>
    `;
  }).join('');
}

function renderMineHistory() {
  const container = document.getElementById('mineHistoryContainer');
  if (!container) return;
  const list = getMinePlayHistoryList();
  if (list.length === 0) {
    container.innerHTML = (typeof renderEmptyStateHtml === 'function')
      ? renderEmptyStateHtml('还没有播放记录', { compact: true })
      : '<div class="mine-empty-hint">还没有播放记录</div>';
    return;
  }
  window._mineHistorySongs = list;
  container.innerHTML = list.map((s, idx) => {
    const cover = s.cover ? normalizeHighResCoverUrl(s.cover) : '';
    const artistText = String(s.artist || '未知歌手').replace(/\s*[\/·]\s*/g, ' ');
    return `
      <div class="mine-list-row ripple-btn" onclick="playMineSongFromList('history', ${idx})">
        ${cover ? `<img class="mine-row-thumb" src="${escapeHtml(cover)}" alt="">` : `
          <div class="mine-row-thumb mine-row-thumb-ink">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>
          </div>
        `}
        <div class="mine-row-info">
          <div class="mine-row-title">${escapeHtml(s.title)}</div>
          <div class="mine-row-sub">${escapeHtml(artistText)}</div>
        </div>
      </div>
    `;
  }).join('');
}

function clearMinePlayHistory() {
  const list = getMinePlayHistoryList();
  if (list.length === 0) {
    toast('播放历史已经是空的');
    return;
  }
  localStorage.removeItem('lingxi_play_history');
  const histStatEl = document.getElementById('mineStatHistoryCount');
  if (histStatEl) histStatEl.textContent = '0';
  renderMineHistory();
  if (typeof renderMineSpaceContent === 'function') renderMineSpaceContent();
  toast('已清空播放历史');
}

function renderMineShare() {
  const container = document.getElementById('mineShareContainer');
  if (!container) return;
  const albums = (Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : []).filter(a => a && Array.isArray(a.songs) && a.songs.length > 0);
  if (albums.length === 0) {
    container.innerHTML = `<div class="mine-empty-hint">歌单里还没有歌曲，收藏或添加歌曲后即可一键分享</div>`;
    return;
  }
  container.innerHTML = albums.map(alb => {
    const realIdx = VINYL_ALBUMS.indexOf(alb);
    const cover = alb.customCover || (alb.songs[0] && alb.songs[0].cover) || '';
    return `
      <div class="mine-list-row ripple-btn" onclick="shareMinePlaylist(${realIdx})">
        ${cover ? `<img class="mine-row-thumb" src="${escapeHtml(cover)}" alt="">` : `
          <div class="mine-row-thumb mine-row-thumb-ink">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
          </div>
        `}
        <div class="mine-row-info">
          <div class="mine-row-title">${escapeHtml(alb.title)}</div>
          <div class="mine-row-sub">共 ${alb.songs.length} 首 - 点击复制歌单口令</div>
        </div>
      </div>
    `;
  }).join('');
}

function shareMinePlaylist(albumIdx) {
  const alb = VINYL_ALBUMS[albumIdx];
  if (!alb || !Array.isArray(alb.songs) || alb.songs.length === 0) return;
  const lines = alb.songs.map((s, i) => `${i + 1}. ${s.title} - ${s.artist || '未知歌手'}`);
  const text = `【${alb.title}】共 ${alb.songs.length} 首\n` + lines.join('\n');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      toast(`已复制歌单「${alb.title}」分享文本`);
    }).catch(() => {
      toast('复制失败，请检查剪贴板权限');
    });
  } else {
    toast(`歌单「${alb.title}」共 ${alb.songs.length} 首`);
  }
}

function playMineSongFromList(listType, idx) {
  let list = [];
  if (listType === 'recommend') list = window._mineRecommendPicks || [];
  else if (listType === 'downloads') list = window._mineDownloadSongs || [];
  else if (listType === 'history') list = window._mineHistorySongs || [];
  else if (listType === 'frequent') list = window._mineFrequentSongs || [];
  if (!Array.isArray(list) || idx < 0 || idx >= list.length) return;
  isDiscoverRecommendationQueue = false;
  currentPlaybackQueue = list.map(s => Object.assign({}, s));
  if (typeof playSongAtQueue === 'function') {
    playSongAtQueue(idx);
  }
  if (typeof maybeAutoOpenPlayerOnSongTap === 'function') {
    maybeAutoOpenPlayerOnSongTap();
  } else if (typeof openPlayerFull === 'function') {
    openPlayerFull();
  }
}

function formatMineDurationBrief(sec) {
  const mins = Math.floor((Number(sec) || 0) / 60);
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${h}小时${rem}分钟` : `${h}小时`;
  }
  return `${mins}分钟`;
}

function renderMineStatsDashboard() {
  const totalSec = getMineListenSeconds();
  const totalMins = Math.floor(totalSec / 60);
  const heroLine = document.getElementById('mineHeroDurationLine');
  if (heroLine) {
    if (totalMins >= 60) {
      const hoursVal = (totalMins / 60).toFixed(1).replace(/\.0$/, '');
      heroLine.innerHTML =
        `<span class="mine-summary-num" id="mineListenMinutes">${hoursVal}</span>` +
        `<span class="mine-summary-unit">小时</span>`;
    } else {
      heroLine.innerHTML =
        `<span class="mine-summary-num" id="mineListenMinutes">${totalMins}</span>` +
        `<span class="mine-summary-unit">分钟</span>`;
    }
  }

  // 1. 近七日趋势柱状图
  const dailyMap = getMineDailyListenMap();
  const weekDays = ['日', '一', '二', '三', '四', '五', '六'];
  const now = new Date();
  const sevenDays = [];
  let weekTotalSec = 0;
  let maxDaySec = 0;
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = getLocalDateKey(d);
    const sec = Math.max(0, Number(dailyMap[key]) || 0);
    weekTotalSec += sec;
    if (sec > maxDaySec) maxDaySec = sec;
    sevenDays.push({
      key,
      label: i === 0 ? '今' : weekDays[d.getDay()],
      sec,
      isToday: i === 0
    });
  }
  const todaySec = sevenDays.length ? sevenDays[sevenDays.length - 1].sec : 0;
  const weekSummaryEl = document.getElementById('mineWeekSummaryText');
  if (weekSummaryEl) {
    weekSummaryEl.textContent = weekTotalSec > 0
      ? `本周${formatMineDurationBrief(weekTotalSec)}`
      : `今日${formatMineDurationBrief(todaySec)}`;
  }

  const weekChart = document.getElementById('mineWeekChart');
  if (weekChart) {
    weekChart.innerHTML = sevenDays.map(day => {
      const ratio = maxDaySec > 0 ? Math.max(0.12, day.sec / maxDaySec) : 0;
      const pct = day.sec > 0 ? Math.round(ratio * 100) : 9;
      const cls = [
        'mine-week-col',
        day.isToday ? 'is-today' : '',
        day.sec === 0 ? 'is-empty' : '',
        (maxDaySec > 0 && day.sec === maxDaySec) ? 'is-peak' : ''
      ].filter(Boolean).join(' ');
      return `
        <div class="${cls}">
          <div class="mine-week-bar-track">
            <div class="mine-week-bar-fill" style="height:${pct}%"></div>
          </div>
          <span class="mine-week-day">${day.label}</span>
        </div>
      `;
    }).join('');
  }

  // 2. 四项核心指标卡片
  const hist = getMinePlayHistoryList();
  const dlList = getMineDownloadHistoryList();
  const albums = Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : [];
  const favAlb = albums.find(a => a && a.id === 'alb_fav');
  const allAlb = albums.find(a => a && a.id === 'alb_all');
  const favCount = (favAlb && Array.isArray(favAlb.songs)) ? favAlb.songs.length : 0;
  const allSongs = (allAlb && Array.isArray(allAlb.songs)) ? allAlb.songs : (Array.isArray(ALL_LIBRARY_SONGS) ? ALL_LIBRARY_SONGS : []);
  const allCount = allSongs.length;
  const customAlbumCount = albums.filter(a => a && a.id !== 'alb_all' && a.id !== 'alb_fav' && a.id !== 'alb_local').length;
  const totalPlays = hist.reduce((sum, item) => sum + (Math.max(1, Number(item && item.playCount) || 1)), 0);
  const localSongsCount = allSongs.filter(s => s && s.isLocal).length;
  const offlineCount = localSongsCount + dlList.length;

  const totalPlaysEl = document.getElementById('mineTotalPlaysCount');
  if (totalPlaysEl) totalPlaysEl.textContent = String(totalPlays);
  const histCountEl = document.getElementById('mineStatHistoryCount');
  if (histCountEl) histCountEl.textContent = String(hist.length);
  const favCountEl = document.getElementById('mineStatFavCount');
  if (favCountEl) favCountEl.textContent = String(favCount);
  const favRatioEl = document.getElementById('mineFavRatioText');
  if (favRatioEl) {
    if (favCount > 0 && allCount > 0) {
      const ratio = Math.min(100, Math.round((favCount / allCount) * 100));
      favRatioEl.textContent = `占曲库 ${ratio}% 轻点畅听`;
    } else {
      favRatioEl.textContent = '轻点畅听红心';
    }
  }
  const allCountEl = document.getElementById('mineStatAllCount');
  if (allCountEl) allCountEl.textContent = String(allCount);
  const albumSubEl = document.getElementById('mineAlbumCountSub');
  if (albumSubEl) {
    albumSubEl.textContent = customAlbumCount > 0 ? `含 ${customAlbumCount} 个自建歌单` : '点击进入曲库';
  }
  const offlineEl = document.getElementById('mineOfflineCount');
  if (offlineEl) offlineEl.textContent = String(offlineCount);
  const localCountEl = document.getElementById('mineLibLocalCount');
  if (localCountEl) localCountEl.textContent = `${localSongsCount}首`;
  const favLabelEl = document.getElementById('mineLibFavCount');
  if (favLabelEl) favLabelEl.textContent = `${favCount}首`;
  const customLabelEl = document.getElementById('mineLibCustomCount');
  if (customLabelEl) customLabelEl.textContent = `${customAlbumCount}个`;
  const summaryEl = document.getElementById('mineSleeveSummary');
  if (summaryEl) {
    summaryEl.textContent = totalPlays > 0 ? `累计听过${totalPlays}次` : '播放记录';
  }
  const usedSleeveCovers = new Set();
  const pickDistinctCover = (songs, preferredUrl) => {
    if (preferredUrl && /^(https?:|data:image\/)/i.test(String(preferredUrl))) {
      const norm = normalizeHighResCoverUrl(String(preferredUrl));
      if (!usedSleeveCovers.has(norm)) {
        usedSleeveCovers.add(norm);
        return norm;
      }
    }
    if (Array.isArray(songs)) {
      for (let i = 0; i < songs.length; i++) {
        const s = songs[i];
        if (s && s.cover && /^(https?:|data:image\/)/i.test(String(s.cover))) {
          const norm = normalizeHighResCoverUrl(String(s.cover));
          if (!usedSleeveCovers.has(norm)) {
            usedSleeveCovers.add(norm);
            return norm;
          }
        }
      }
    }
    return '';
  };
  const applySleeveCover = (elId, coverUrl) => {
    const box = document.getElementById(elId);
    if (!box) return;
    const curImg = box.querySelector('img');
    if (!coverUrl) {
      if (curImg) curImg.remove();
      return;
    }
    const safeUrl = escapeHtml(normalizeHighResCoverUrl(coverUrl));
    if (curImg && curImg.getAttribute('src') === safeUrl) return;
    if (curImg) {
      curImg.src = safeUrl;
    } else {
      const img = document.createElement('img');
      img.src = safeUrl;
      img.alt = '';
      img.onerror = function() { this.remove(); };
      box.appendChild(img);
    }
  };
  applySleeveCover('mineShelfFavCover', favAlb && pickDistinctCover(favAlb.songs));
  applySleeveCover('mineShelfRecentCover', pickDistinctCover(hist) || pickDistinctCover(allSongs));
  const firstCustomAlb = albums.find(a => a && a.id !== 'alb_all' && a.id !== 'alb_fav' && a.id !== 'alb_local');
  applySleeveCover('mineShelfCustomCover', firstCustomAlb ? pickDistinctCover(firstCustomAlb.songs, firstCustomAlb.cover) : '');
  const localAlb = albums.find(a => a && a.id === 'alb_local');
  applySleeveCover('mineShelfLocalCover', localAlb && pickDistinctCover(localAlb.songs));
  const offlineSubEl = document.getElementById('mineOfflineSubText');
  if (offlineSubEl) {
    if (localSongsCount > 0 && dlList.length > 0) {
      offlineSubEl.textContent = `本地 ${localSongsCount} 首 下载 ${dlList.length} 首`;
    } else if (localSongsCount > 0) {
      offlineSubEl.textContent = `本地导入 ${localSongsCount} 首`;
    } else if (dlList.length > 0) {
      offlineSubEl.textContent = `已缓存下载 ${dlList.length} 首`;
    } else {
      offlineSubEl.textContent = '随身离线保存';
    }
  }

  // 3. 偏爱歌手 TOP 3 墨条分布（优先取真实播放记录，无历史时回退至曲库构成）
  const artistMap = new Map();
  const useHistorySource = hist.length > 0;
  const sourceSongs = useHistorySource ? hist : allSongs;
  sourceSongs.forEach(item => {
    if (!item) return;
    const rawArtist = String(item.artist || '').trim();
    if (!rawArtist || rawArtist === '未知歌手' || rawArtist === '未知艺术家') return;
    const primary = rawArtist.split(/\s*[\/·,，、&]\s*/)[0].trim();
    if (!primary) return;
    const weight = useHistorySource ? Math.max(1, Number(item.playCount) || 1) : 1;
    artistMap.set(primary, (artistMap.get(primary) || 0) + weight);
  });
  const topArtists = Array.from(artistMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  const artistMetaEl = document.getElementById('mineArtistMetaText');
  if (artistMetaEl) {
    artistMetaEl.textContent = useHistorySource ? '常听' : '曲库';
  }
  const artistListEl = document.getElementById('mineArtistRankList');
  if (artistListEl) {
    if (topArtists.length === 0) {
      artistListEl.innerHTML = '<div class="mine-insight-empty">多听几首歌，这里会记下你的口味</div>';
    } else {
      const topVal = topArtists[0][1] || 1;
      const unitLabel = useHistorySource ? '次' : '首';
      artistListEl.innerHTML = topArtists.map((entry, idx) => {
        const pct = Math.max(14, Math.round((entry[1] / topVal) * 100));
        return `
          <div class="mine-artist-item">
            <div class="mine-artist-top">
              <div class="mine-artist-left">
                <span class="mine-artist-rank">0${idx + 1}</span>
                <span class="mine-artist-name">${escapeHtml(entry[0])}</span>
              </div>
              <span class="mine-artist-stat">${entry[1]}${unitLabel}</span>
            </div>
            <div class="mine-artist-bar-track">
              <div class="mine-artist-bar-fill" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  // 4. 听歌节律四时段分布（优先实时计时分布，不足时用历史播放时间戳补充）
  const periodDefs = [
    { key: 'morning', label: '晨间', title: '最常在晨间听歌' },
    { key: 'afternoon', label: '午后', title: '最常在午后听歌' },
    { key: 'evening', label: '傍晚', title: '最常在傍晚听歌' },
    { key: 'night', label: '深夜', title: '最常在深夜听歌' }
  ];
  const storedPeriodMap = getMinePeriodListenMap();
  const periodWeights = { morning: 0, afternoon: 0, evening: 0, night: 0 };
  let totalPeriodWeight = 0;
  periodDefs.forEach(p => {
    const val = Math.max(0, Number(storedPeriodMap[p.key]) || 0);
    periodWeights[p.key] = val;
    totalPeriodWeight += val;
  });
  if (totalPeriodWeight === 0 && hist.length > 0) {
    hist.forEach(item => {
      if (!item || !item.playedAt) return;
      const pk = getTimePeriodKey(new Date(Number(item.playedAt)));
      const w = Math.max(1, Number(item.playCount) || 1);
      periodWeights[pk] += w;
      totalPeriodWeight += w;
    });
  }

  let dominantKey = '';
  let maxPeriodVal = 0;
  periodDefs.forEach(p => {
    if (periodWeights[p.key] > maxPeriodVal) {
      maxPeriodVal = periodWeights[p.key];
      dominantKey = p.key;
    }
  });

  const rhythmSummaryEl = document.getElementById('mineRhythmSummaryText');
  if (rhythmSummaryEl) {
    const domDef = periodDefs.find(p => p.key === dominantKey);
    rhythmSummaryEl.textContent = (totalPeriodWeight > 0 && domDef) ? domDef.title : '静候开播';
  }
  const rhythmGridEl = document.getElementById('mineRhythmGrid');
  if (rhythmGridEl) {
    rhythmGridEl.innerHTML = periodDefs.map(p => {
      const val = periodWeights[p.key];
      const pct = totalPeriodWeight > 0 ? Math.round((val / totalPeriodWeight) * 100) : 0;
      const isDom = totalPeriodWeight > 0 && p.key === dominantKey;
      const isMuted = totalPeriodWeight === 0 || val === 0;
      const fillWidth = totalPeriodWeight > 0 ? (val > 0 ? Math.max(12, pct) : 0) : 0;
      return `
        <div class="mine-rhythm-cell${isDom ? ' is-dominant' : ''}${isMuted ? ' is-muted' : ''}">
          <span class="mine-rhythm-pct">${totalPeriodWeight > 0 ? `${pct}%` : '0%'}</span>
          <div class="mine-rhythm-track">
            <div class="mine-rhythm-fill" style="width:${fillWidth}%"></div>
          </div>
          <span class="mine-rhythm-label">${p.label}</span>
        </div>
      `;
    }).join('');
  }
}

function renderMinePage() {
  const page = document.getElementById('paneSettings');
  if (!page) return;

  /* 每次进「我的」都顺手对一次云端头像/昵称，外部改过的头像能跟上来（内部 45s 节流） */
  if (typeof refreshNeteaseProfileQuiet === 'function') refreshNeteaseProfileQuiet();

  const localProfile = getLocalUserProfile();
  const neteaseState = getNeteaseAccountState();
  const isLinked = !!(neteaseState && neteaseState.loggedIn);

  const displayName = (isLinked && neteaseState.nickname) ? neteaseState.nickname : localProfile.nickname;
  const displayBio = (isLinked && neteaseState.signature)
    ? neteaseState.signature
    : (localProfile.bio || DEFAULT_LINGXI_PROFILE.bio);
  const displayAvatar = (isLinked && neteaseState.avatarUrl) ? neteaseState.avatarUrl : localProfile.avatarUrl;

  const nameEl = document.getElementById('mineProfileName');
  if (nameEl) nameEl.textContent = displayName;

  const loginPill = document.getElementById('mineLoginPill');
  if (loginPill) {
    loginPill.textContent = isLinked ? '已登录' : '未登录';
  }

  const badgeEl = document.getElementById('mineAccountBadge');
  if (badgeEl) {
    badgeEl.textContent = isLinked ? `已连接小芸音乐 - ${neteaseState.playlists.length} 个云端歌单` : '小芸音乐 待登录';
    badgeEl.classList.toggle('linked', isLinked);
  }

  const bioEl = document.getElementById('mineProfileBio');
  if (bioEl) bioEl.textContent = displayBio;

  const albums = Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : [];
  const allAlb = albums.find(a => a && a.id === 'alb_all');
  const allCount = (allAlb && Array.isArray(allAlb.songs)) ? allAlb.songs.length : 0;
  const playlistCountEl = document.getElementById('mineStatPlaylistCount');
  if (playlistCountEl) playlistCountEl.textContent = String(allCount);

  const hasValidAvatar = !!(displayAvatar && /^(https?:|data:image\/)/i.test(displayAvatar));
  const avatarImg = document.getElementById('mineProfileAvatarImg');
  const avatarFallback = document.getElementById('mineProfileAvatarFallback');
  if (avatarFallback) avatarFallback.innerHTML = getCleanListenerAvatarSvg(34);
  if (avatarImg && avatarFallback) {
    if (hasValidAvatar) {
      avatarImg.src = displayAvatar;
      avatarImg.style.display = 'block';
      avatarFallback.style.display = 'none';
      avatarImg.onerror = () => {
        avatarImg.style.display = 'none';
        avatarFallback.style.display = 'flex';
      };
    } else {
      avatarImg.style.display = 'none';
      avatarFallback.style.display = 'flex';
    }
  }

  renderMineStatsDashboard();
  renderMineSpaceContent();
}

function getMineFirstCoverUrl(songs) {
  if (!Array.isArray(songs)) return '';
  for (let i = 0; i < songs.length; i++) {
    const s = songs[i];
    if (s && s.cover && /^(https?:|data:image\/)/i.test(String(s.cover))) {
      return String(s.cover);
    }
  }
  return '';
}

const MINE_JOURNAL_FALLBACK_COLORS = [
  'linear-gradient(145deg, #8B5E4B, #4A3127)',
  'linear-gradient(145deg, #4E6B56, #283A2D)',
  'linear-gradient(145deg, #4A5D6E, #24303B)'
];
const MINE_JOURNAL_PERIODS = [
  { key: 'morning', label: '晨间', insight: '此刻是晨间', x: 40 },
  { key: 'afternoon', label: '午后', insight: '此刻是午后', x: 120 },
  { key: 'evening', label: '傍晚', insight: '此刻是傍晚', x: 200 },
  { key: 'night', label: '深夜', insight: '此刻是深夜', x: 280 }
];
const MINE_JOURNAL_IDLE_WEIGHTS = { morning: 4, afternoon: 46, evening: 6, night: 88 };
let mineVinylTracksCache = [];
let mineJournalSelectedPeriod = null;
let mineJournalLastPoints = [];

function animateMineNumber(el, targetVal, duration, fromZero) {
  if (!el) return;
  const startVal = fromZero ? 0 : (parseInt(el.textContent, 10) || 0);
  const endVal = Math.max(0, Math.round(Number(targetVal) || 0));
  if (el._numRaf) cancelAnimationFrame(el._numRaf);
  if (startVal === endVal) { el.textContent = String(endVal); return; }
  const t0 = performance.now();
  const dur = duration || 480;
  const tick = (now) => {
    const p = Math.min(1, (now - t0) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = String(Math.round(startVal + (endVal - startVal) * eased));
    el._numRaf = p < 1 ? requestAnimationFrame(tick) : null;
  };
  el._numRaf = requestAnimationFrame(tick);
}

function getMineVinylShelfTracks() {
  const result = [];
  const seen = new Set();
  const pushTrack = (s, sourceTag) => {
    if (!s || !(s.title || s.name) || result.length >= 5) return;
    const titleStr = String(s.title || s.name || '未知曲目').trim();
    const artistStr = String(s.artist || '未知歌手').replace(/\s*[\/·]\s*/g, ' ').trim() || '未知歌手';
    const key = `${titleStr.toLowerCase()}__${artistStr.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    const coverRaw = s.cover || s.pic || '';
    const onlineId = s.onlineId || s.url_id || '';
    const rawObj = Object.assign({}, s, {
      id: s.id || (onlineId ? `online_${onlineId}` : `recent_${result.length}`),
      title: titleStr,
      artist: artistStr,
      cover: coverRaw,
      onlineId: onlineId,
      source: s.source || 'netease',
      fileUrl: s.fileUrl || (onlineId ? buildMetingAudioUrl(s.source || 'netease', onlineId) : '')
    });
    result.push({
      id: rawObj.id,
      title: titleStr,
      artist: artistStr,
      cover: (coverRaw && /^(https?:|data:image\/)/i.test(String(coverRaw))) ? normalizeHighResCoverUrl(String(coverRaw)) : '',
      playCount: Math.max(0, Number(s.playCount) || 0),
      sourceTag: sourceTag || '',
      raw: rawObj
    });
  };
  /* 常听旋律按真实播放次数排序（次数相同再按最近时间），绝不是最近播放列表 */
  const hist = getMinePlayHistoryList().slice().sort(function (a, b) {
    const ca = Math.max(1, Number(a && a.playCount) || 1);
    const cb = Math.max(1, Number(b && b.playCount) || 1);
    if (cb !== ca) return cb - ca;
    return (Number(b && b.playedAt) || 0) - (Number(a && a.playedAt) || 0);
  });
  hist.forEach(s => pushTrack(s, '常听'));
  const albums = Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : [];
  const favAlb = albums.find(a => a && a.id === 'alb_fav');
  if (favAlb && Array.isArray(favAlb.songs)) {
    favAlb.songs.forEach(s => pushTrack(s, '私藏'));
  }
  if (Array.isArray(ALL_LIBRARY_SONGS)) {
    ALL_LIBRARY_SONGS.forEach(s => pushTrack(s, '曲库'));
  }
  if (result.length < 5 && typeof DIVERSE_INITIAL_SONG_POOL !== 'undefined' && Array.isArray(DIVERSE_INITIAL_SONG_POOL)) {
    for (let i = 0; i < DIVERSE_INITIAL_SONG_POOL.length && result.length < 5; i++) {
      pushTrack(DIVERSE_INITIAL_SONG_POOL[i], '精选');
    }
  }
  return result;
}

function getMineJournalMetrics() {
  const dailyMap = typeof getMineDailyListenMap === 'function' ? getMineDailyListenMap() : {};
  const periodMap = typeof getMinePeriodListenMap === 'function' ? getMinePeriodListenMap() : {};
  const now = new Date();
  let weekSec = 0;
  for (let offset = 0; offset < 7; offset++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const key = typeof getLocalDateKey === 'function' ? getLocalDateKey(d) : '';
    weekSec += Math.max(0, Number(dailyMap[key]) || 0);
  }
  const totalSec = typeof getMineListenSeconds === 'function' ? getMineListenSeconds() : 0;
  const weekMins = weekSec > 0 ? Math.floor(weekSec / 60) : Math.floor(totalSec / 60);

  let streakDays = 0;
  for (let offset = 0; offset < 30; offset++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const key = typeof getLocalDateKey === 'function' ? getLocalDateKey(d) : '';
    if (Number(dailyMap[key]) > 0) streakDays += 1;
    else if (offset > 0) break;
  }

  const hist = getMinePlayHistoryList();
  const totalPlays = hist.reduce((sum, item) => sum + Math.max(1, Number(item && item.playCount) || 1), 0);
  const trackCount = hist.length > 0 ? hist.length : mineVinylTracksCache.length;

  const realWeights = { morning: 0, afternoon: 0, evening: 0, night: 0 };
  let totalPeriodW = 0;
  MINE_JOURNAL_PERIODS.forEach(p => {
    const v = Math.max(0, Number(periodMap[p.key]) || 0);
    realWeights[p.key] = v;
    totalPeriodW += v;
  });
  if (totalPeriodW === 0 && hist.length > 0 && typeof getTimePeriodKey === 'function') {
    hist.forEach(item => {
      if (!item || !item.playedAt) return;
      const pk = getTimePeriodKey(new Date(Number(item.playedAt)));
      const w = Math.max(1, Number(item.playCount) || 1);
      if (realWeights[pk] !== undefined) {
        realWeights[pk] += w;
        totalPeriodW += w;
      }
    });
  }

  const hasRealPeriods = totalPeriodW > 0;
  const weights = hasRealPeriods ? realWeights : MINE_JOURNAL_IDLE_WEIGHTS;
  let peakKey = 'night';
  let peakVal = -1;
  MINE_JOURNAL_PERIODS.forEach(p => {
    if (weights[p.key] > peakVal) {
      peakVal = weights[p.key];
      peakKey = p.key;
    }
  });

  return { weekMins, totalPlays, trackCount, streakDays, weights, hasRealPeriods, totalPeriodW, peakKey };
}

function buildSmoothSplineSvgPath(pts) {
  if (!pts || pts.length < 2) return '';
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

/* 当前所处时段：进听歌节奏页默认就落在当下这个点 */
function getCurrentJournalPeriodKey() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

function renderMineJournalWave(metrics) {
  const linePath = document.getElementById('mineWaveLinePath');
  const dot = document.getElementById('mineWaveDot');
  const insightEl = document.getElementById('mineJournalInsight');
  if (!linePath) return;

  const vals = MINE_JOURNAL_PERIODS.map(p => metrics.weights[p.key] || 0);
  const maxVal = Math.max(1, ...vals);
  const baselineY = 44;
  const topY = 10;

  const corePts = MINE_JOURNAL_PERIODS.map(p => {
    const ratio = (metrics.weights[p.key] || 0) / maxVal;
    const y = baselineY - ratio * (baselineY - topY);
    return { key: p.key, label: p.label, insight: p.insight, x: p.x, y, val: metrics.weights[p.key] || 0 };
  });
  mineJournalLastPoints = corePts;

  const fullPts = [
    { x: 6, y: Math.min(baselineY, corePts[0].y + 1.5) },
    ...corePts,
    { x: 314, y: Math.min(baselineY, Math.max(corePts[corePts.length - 1].y + 26, 36)) }
  ];
  const curveD = buildSmoothSplineSvgPath(fullPts);
  linePath.setAttribute('d', curveD);

  const nowKey = getCurrentJournalPeriodKey();
  const activeKey = mineJournalSelectedPeriod
    || (corePts.some(pt => pt.key === nowKey) ? nowKey : metrics.peakKey);
  const activePt = corePts.find(pt => pt.key === activeKey) || corePts[3];
  if (dot && activePt) {
    dot.setAttribute('cx', activePt.x.toFixed(1));
    dot.setAttribute('cy', activePt.y.toFixed(1));
  }

  document.querySelectorAll('#mineJournalPeriods .mine-period-btn').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.period === activeKey);
  });

  if (insightEl && activePt) {
    if (mineJournalSelectedPeriod && metrics.hasRealPeriods && metrics.totalPeriodW > 0) {
      const pct = Math.round((activePt.val / metrics.totalPeriodW) * 100);
      insightEl.textContent = `${activePt.label}占比${pct}%`;
    } else if (metrics.hasRealPeriods) {
      insightEl.textContent = activePt.insight;
    } else {
      insightEl.textContent = mineJournalSelectedPeriod ? `${activePt.label}静听时刻` : '静候开启旋律';
    }
  }
}

function selectMineJournalPeriod(periodKey) {
  mineJournalSelectedPeriod = (mineJournalSelectedPeriod === periodKey) ? null : periodKey;
  const metrics = getMineJournalMetrics();
  renderMineJournalWave(metrics);
}

function renderMineRecentCoverGrid() {
  const grid = document.getElementById('mineRecentCoverGrid');
  if (!grid) return;
  grid.innerHTML = mineVinylTracksCache.slice(0, 5).map((t, idx) => {
    const bg = MINE_JOURNAL_FALLBACK_COLORS[idx % MINE_JOURNAL_FALLBACK_COLORS.length];
    const initial = (t.title || '乐').slice(0, 1);
    const countHtml = t.playCount > 0 ? `<span class="mine-track-plays">${t.playCount}次</span>` : '';
    return `
      <div class="mine-track-row ripple-btn" onclick="playMineJournalTrack(${idx})">
        <div class="mine-track-art" style="background:${bg};">
          ${t.cover
            ? `<img src="${escapeHtml(t.cover)}" alt="" onerror="this.style.display='none';">`
            : `<span class="mine-track-art-initial">${escapeHtml(initial)}</span>`}
        </div>
        <div class="mine-track-meta">
          <div class="mine-track-name">${escapeHtml(t.title)}</div>
          <div class="mine-track-artist">${escapeHtml(t.artist)}</div>
        </div>
        ${countHtml}
      </div>
    `;
  }).join('');
}

function playMineJournalTrack(idx) {
  const t = mineVinylTracksCache[idx];
  if (!t || !t.raw) return;
  const hist = getMinePlayHistoryList();
  window._mineHistorySongs = hist;
  const hIdx = hist.findIndex(s => s && ((s.id && s.id === t.id) || (s.title === t.title && s.artist === t.raw.artist)));
  if (hIdx !== -1 && typeof playMineSongFromList === 'function') {
    playMineSongFromList('history', hIdx);
    return;
  }
  if (Array.isArray(ALL_LIBRARY_SONGS)) {
    const libIdx = ALL_LIBRARY_SONGS.findIndex(s => s && ((s.id && s.id === t.id) || (s.title === t.title)));
    if (libIdx !== -1 && typeof playLibrarySongByIndex === 'function') {
      playLibrarySongByIndex(libIdx);
      return;
    }
  }
  isDiscoverRecommendationQueue = false;
  currentPlaybackQueue = mineVinylTracksCache.map(item => Object.assign({}, item.raw));
  if (typeof playSongAtQueue === 'function') {
    playSongAtQueue(idx);
    if (typeof maybeAutoOpenPlayerOnSongTap === 'function') {
      maybeAutoOpenPlayerOnSongTap();
    } else if (typeof openPlayerFull === 'function') {
      openPlayerFull();
    }
  }
}

function playMineDialIntro() {
  const pane = document.getElementById('paneSettings');
  const linePath = document.getElementById('mineWaveLinePath');
  if (!pane) return;
  if (window._mineVinylIntroRaf1) cancelAnimationFrame(window._mineVinylIntroRaf1);
  if (window._mineVinylIntroRaf2) cancelAnimationFrame(window._mineVinylIntroRaf2);

  pane.classList.add('mine-vinyl-tucked');
  if (linePath && typeof linePath.getTotalLength === 'function') {
    try {
      const len = linePath.getTotalLength();
      if (len > 0) {
        linePath.style.strokeDasharray = `${len.toFixed(1)}`;
        linePath.style.strokeDashoffset = `${len.toFixed(1)}`;
      }
    } catch (e) {}
  }
  void pane.offsetWidth;
  window._mineVinylIntroRaf1 = requestAnimationFrame(() => {
    window._mineVinylIntroRaf1 = null;
    window._mineVinylIntroRaf2 = requestAnimationFrame(() => {
      window._mineVinylIntroRaf2 = null;
      pane.classList.remove('mine-vinyl-tucked');
      if (linePath) linePath.style.strokeDashoffset = '0';
    });
  });

  const m = getMineJournalMetrics();
  animateMineNumber(document.getElementById('mineOdoMin'), m.weekMins, 560, true);
  animateMineNumber(document.getElementById('mineOdoPlay'), m.totalPlays, 480, true);
  animateMineNumber(document.getElementById('mineOdoTrack'), m.trackCount, 420, true);
  animateMineNumber(document.getElementById('mineOdoStreak'), m.streakDays, 420, true);
}

function renderMineSpaceContent() {
  const minePane = document.getElementById('paneSettings');
  if (minePane) {
    minePane.classList.toggle('is-playing', !!(typeof isPlaying !== 'undefined' && isPlaying));
  }

  const nextTracks = getMineVinylShelfTracks();
  const prevSig = mineVinylTracksCache.map(t => t.id + ':' + t.title + ':' + t.cover).join('|');
  const nextSig = nextTracks.map(t => t.id + ':' + t.title + ':' + t.cover).join('|');
  mineVinylTracksCache = nextTracks;

  if (!document.querySelector('#mineRecentCoverGrid .mine-track-row') || prevSig !== nextSig) {
    renderMineRecentCoverGrid();
  }

  const m = getMineJournalMetrics();
  const minEl = document.getElementById('mineOdoMin');
  const playEl = document.getElementById('mineOdoPlay');
  const trackEl = document.getElementById('mineOdoTrack');
  const streakEl = document.getElementById('mineOdoStreak');
  if (minEl) minEl.textContent = String(m.weekMins);
  if (playEl) playEl.textContent = String(m.totalPlays);
  if (trackEl) trackEl.textContent = String(m.trackCount);
  if (streakEl) streakEl.textContent = String(m.streakDays);

  renderMineJournalWave(m);

  const recentDescEl = document.getElementById('mineRecentOpenDesc');
  if (recentDescEl) {
    const histCount = getMinePlayHistoryList().length;
    recentDescEl.textContent = histCount > 0 ? `全部${histCount}首` : '精选曲目';
  }

  // 定时关闭实时状态
  const timerLbl = document.getElementById('mineSleepTimerSub');
  if (timerLbl) {
    let timerText = '未开启';
    if (typeof currentSleepTimerType !== 'undefined') {
      if (currentSleepTimerType === 'track') {
        timerText = '播完当前歌曲';
      } else if (currentSleepTimerType === 'time' && typeof sleepTimerTargetTime === 'number' && sleepTimerTargetTime > Date.now()) {
        const remainText = typeof formatSleepCountdownMMSS === 'function'
          ? formatSleepCountdownMMSS(sleepTimerTargetTime - Date.now())
          : `${Math.ceil((sleepTimerTargetTime - Date.now()) / 60000)}分钟`;
        timerText = `剩余${remainText}`;
      }
    }
    timerLbl.textContent = timerText;
  }
}

function openMineFavPlaylist() {
  /* 进「我喜欢的音乐」前先与小芸音乐红心对齐，保证看到的就是云端同一份 */
  if (typeof reconcileNeteaseFavorites === 'function') {
    try { reconcileNeteaseFavorites().catch(function () {}); } catch (e) {}
  }
  const favIdx = (Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : []).findIndex(a => a && a.id === 'alb_fav');
  if (favIdx !== -1 && typeof openPlaylistDetail === 'function') {
    openPlaylistDetail(favIdx);
  } else {
    toast('我喜欢的歌单未就绪');
  }
}

function openMineLocalPlaylist() {
  const localIdx = (Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : []).findIndex(a => a && a.id === 'alb_local');
  if (localIdx !== -1 && typeof openPlaylistDetail === 'function') {
    openPlaylistDetail(localIdx);
  }
}

function openMineCustomPlaylists() {
  if (typeof switchBottomTab === 'function') switchBottomTab('square');
  if (typeof switchSquareViewMode === 'function') switchSquareViewMode('custom');
}

function applyMineHeroBackgroundFromAvatar(imgSrc) {
  const page = document.getElementById('paneSettings');
  if (page) {
    page.style.removeProperty('background');
  }
}

function openMineLibraryTab() {
  if (typeof switchBottomTab === 'function') switchBottomTab('library');
}

function openMineAllSongsPlaylist() {
  const allIdx = (Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : []).findIndex(a => a && a.id === 'alb_all');
  if (allIdx !== -1 && typeof openPlaylistDetail === 'function') {
    openPlaylistDetail(allIdx);
  } else {
    openMineLibraryTab();
  }
}

function getProfileGenderSvg(gender) {
  if (gender === 'male') {
    return '<svg class="gender-male" viewBox="0 0 24 24" fill="none"><g class="gender-stroke-bg"><circle cx="10" cy="14" r="5"/><line x1="13.8" y1="10.2" x2="20" y2="4"/><polyline points="15 4 20 4 20 9"/></g><g class="gender-stroke-fg"><circle cx="10" cy="14" r="5"/><line x1="13.8" y1="10.2" x2="20" y2="4"/><polyline points="15 4 20 4 20 9"/></g></svg>';
  }
  return '<svg class="gender-female" viewBox="0 0 24 24" fill="none"><g class="gender-stroke-bg"><circle cx="12" cy="9" r="5"/><line x1="12" y1="14" x2="12" y2="21"/><line x1="9" y1="18" x2="15" y2="18"/></g><g class="gender-stroke-fg"><circle cx="12" cy="9" r="5"/><line x1="12" y1="14" x2="12" y2="21"/><line x1="9" y1="18" x2="15" y2="18"/></g></svg>';
}

function getMineDisplayProfile() {
  const local = getLocalUserProfile();
  const ne = (typeof getNeteaseAccountState === 'function') ? getNeteaseAccountState() : null;
  const linked = !!(ne && ne.loggedIn);
  if (!linked) {
    return {
      linked: false,
      nickname: local.nickname,
      avatarUrl: local.avatarUrl,
      bio: local.bio,
      gender: local.gender
    };
  }
  return {
    linked: true,
    nickname: ne.nickname || local.nickname,
    avatarUrl: ne.avatarUrl || local.avatarUrl,
    bio: ne.signature || '',
    gender: local.gender
  };
}

function hydrateMineProfileSubpage() {
  const profile = getMineDisplayProfile();
  const avatarEl = document.getElementById('profileUserAvatarDisplay');
  const genderBadge = document.getElementById('profileGenderBadge');
  const genderIcon = document.getElementById('profileGenderIcon');
  const nameInput = document.getElementById('profileFieldNickname');
  const bioInput = document.getElementById('profileFieldBio');
  const editAvatarBtn = document.querySelector('.profile-avatar-edit-btn');
  const helperEl = document.querySelector('.profile-bio-group .claude-field-helper');

  const hasImg = !!(profile.avatarUrl && /^(https?:|data:image\/)/i.test(profile.avatarUrl));
  if (avatarEl) {
    if (hasImg) {
      avatarEl.innerHTML = `<img src="${escapeHtml(profile.avatarUrl)}" alt="">`;
      const imgNode = avatarEl.querySelector('img');
      if (imgNode) {
        imgNode.onerror = () => {
          avatarEl.innerHTML = getCleanListenerAvatarSvg(50);
        };
      }
    } else {
      avatarEl.innerHTML = getCleanListenerAvatarSvg(50);
    }
  }
  if (genderBadge && genderIcon) {
    const g = profile.gender === 'male' ? 'male' : 'female';
    genderBadge.classList.toggle('gender-male', g === 'male');
    genderBadge.classList.toggle('gender-female', g !== 'male');
    genderIcon.innerHTML = getProfileGenderSvg(g);
  }
  if (nameInput) nameInput.value = profile.nickname || DEFAULT_LINGXI_PROFILE.nickname;
  if (bioInput) bioInput.value = profile.bio || '';
  const nameHelperEl = document.getElementById('profileNicknameHelper');
  if (nameHelperEl) {
    nameHelperEl.textContent = profile.linked
      ? '将写入你的小芸音乐账号。小芸音乐对昵称修改有频率限制，改不动时会提示具体原因。'
      : '展示在「我的」主页头像下方。';
  }
  if (editAvatarBtn) {
    /* 两种状态都是可点的入口，文字保持同一层级的中性墨色，不做置灰 */
    editAvatarBtn.textContent = profile.linked ? '修改小芸音乐头像' : '修改头像';
    editAvatarBtn.classList.remove('is-linked');
  }
  if (helperEl) {
    helperEl.textContent = profile.linked
      ? '这里的昵称与签名会同步写入你的小芸音乐账号。'
      : '展示在「我的」主页头像下方，记录此刻听歌心境。';
  }
  updateMineProfileBtnStates();
}

function updateMineProfileBtnStates() {
  const profile = getMineDisplayProfile();
  const nameInput = document.getElementById('profileFieldNickname');
  const bioInput = document.getElementById('profileFieldBio');
  const nameBtn = document.getElementById('btnSaveProfileName');
  const bioBtn = document.getElementById('btnSaveProfileBio');
  if (nameInput && nameBtn) {
    const val = nameInput.value.trim();
    nameBtn.classList.toggle('modified', !!(val && val !== profile.nickname));
  }
  if (bioInput && bioBtn) {
    const val = bioInput.value.trim();
    bioBtn.classList.toggle('modified', val !== (profile.bio || ''));
  }
}

function openMineProfileSubpage() {
  const page = document.getElementById('viewProfileSubpage');
  if (!page) return;
  if (typeof refreshNeteaseProfileQuiet === 'function') refreshNeteaseProfileQuiet();
  hydrateMineProfileSubpage();
  page.classList.add('active');
}

function closeMineProfileSubpage() {
  const page = document.getElementById('viewProfileSubpage');
  if (!page) return;
  if (document.activeElement && page.contains(document.activeElement)) {
    try { document.activeElement.blur(); } catch (e) {}
  }
  page.classList.remove('active');
}

function toggleMineProfileGender() {
  const profile = getLocalUserProfile();
  const nextGender = profile.gender === 'male' ? 'female' : 'male';
  saveLocalUserProfile(Object.assign({}, profile, { gender: nextGender }));
  hydrateMineProfileSubpage();
  toast(nextGender === 'male' ? '性别已切换为男' : '性别已切换为女');
}

/* 同步按钮的忙碌态：改小芸音乐昵称要等云端回话，期间不能让用户重复点 */
function setProfileSaveBusy(btn, busy, idleText, busyText) {
  if (!btn) return;
  if (busy) {
    if (!btn.dataset.idleText) btn.dataset.idleText = idleText || btn.textContent || '';
    btn.dataset.busy = '1';
    btn.textContent = busyText || '正在同步...';
    btn.disabled = true;
    btn.style.opacity = '0.55';
  } else {
    btn.dataset.busy = '';
    btn.textContent = btn.dataset.idleText || idleText || '';
    btn.disabled = false;
    btn.style.opacity = '';
  }
}

async function saveMineProfileName() {
  const nameInput = document.getElementById('profileFieldNickname');
  const nickname = nameInput ? nameInput.value.trim() : '';
  if (!nickname) {
    toast('昵称不能为空');
    return;
  }
  const nameBtn = document.getElementById('btnSaveProfileName');
  if (nameBtn && nameBtn.dataset.busy === '1') return;
  const displayed = getMineDisplayProfile();
  if (nickname === displayed.nickname) return;
  const profile = getLocalUserProfile();

  /* 已连接小芸音乐：先让云端点头，再落本地，避免出现「本地显示改了、小芸音乐里没变」 */
  if (displayed.linked && typeof syncProfileToNetease === 'function') {
    const bioInput = document.getElementById('profileFieldBio');
    const signature = bioInput ? bioInput.value.trim() : (displayed.bio || '');
    setProfileSaveBusy(nameBtn, true, '更新昵称', '正在同步...');
    const res = await syncProfileToNetease({ nickname: nickname, signature: signature }, { quiet: true });
    setProfileSaveBusy(nameBtn, false, '更新昵称');
    if (!res || !res.ok) {
      toast((res && res.message) || '昵称修改失败，请稍后再试', 2800);
      /* 云端没改成，就把输入框还原成当前真实的小芸音乐昵称 */
      if (nameInput) nameInput.value = displayed.nickname || '';
      updateMineProfileBtnStates();
      return;
    }
    saveLocalUserProfile(Object.assign({}, profile, { nickname: nickname, bio: signature }));
    renderMinePage();
    hydrateMineProfileSubpage();
    toast('昵称已更新');
    return;
  }

  saveLocalUserProfile(Object.assign({}, profile, { nickname }));
  renderMinePage();
  hydrateMineProfileSubpage();
  toast('昵称已更新');
}

async function saveMineProfileBio() {
  const bioInput = document.getElementById('profileFieldBio');
  const bio = (bioInput && bioInput.value.trim()) || '';
  const bioBtn = document.getElementById('btnSaveProfileBio');
  if (bioBtn && bioBtn.dataset.busy === '1') return;
  const displayed = getMineDisplayProfile();
  if (bio === displayed.bio) return;
  const profile = getLocalUserProfile();
  const nameInput = document.getElementById('profileFieldNickname');
  const nickname = (nameInput && nameInput.value.trim()) || displayed.nickname;

  if (displayed.linked && typeof syncProfileToNetease === 'function') {
    setProfileSaveBusy(bioBtn, true, '保存个性签名', '正在同步...');
    const res = await syncProfileToNetease({ nickname: nickname, signature: bio }, { quiet: true });
    setProfileSaveBusy(bioBtn, false, '保存个性签名');
    if (!res || !res.ok) {
      toast((res && res.message) || '个性签名保存失败，请稍后再试', 2800);
      if (bioInput) bioInput.value = displayed.bio || '';
      updateMineProfileBtnStates();
      return;
    }
    saveLocalUserProfile(Object.assign({}, profile, { bio }));
    renderMinePage();
    hydrateMineProfileSubpage();
    toast('个性签名已保存');
    return;
  }

  saveLocalUserProfile(Object.assign({}, profile, { bio }));
  renderMinePage();
  hydrateMineProfileSubpage();
  toast('个性签名已保存');
}

function triggerMineLogout() {
  const state = getNeteaseAccountState();
  if (!state || !state.loggedIn) {
    toast('当前尚未登录账号');
    return;
  }
  const doLogout = () => {
    if (typeof clearNeteaseCookieSilently === 'function') clearNeteaseCookieSilently();
    saveNeteaseAccountState(getDefaultNeteaseAccountState());
    hydrateMineProfileSubpage();
    toast('已退出登录');
  };
  if (typeof showUniversalConfirm === 'function') {
    showUniversalConfirm('退出登录', '确定要退出当前小芸音乐账号吗？你的本地歌单与听歌记录不会受到影响。', doLogout, '退出登录');
  } else {
    doLogout();
  }
}

function triggerMineProfileReset() {
  const doReset = () => {
    saveLocalUserProfile(Object.assign({}, DEFAULT_LINGXI_PROFILE));
    renderMinePage();
    hydrateMineProfileSubpage();
    toast('个人资料已恢复默认');
  };
  if (typeof showUniversalConfirm === 'function') {
    showUniversalConfirm('重置个人资料', '将恢复默认猫猫头像、默认昵称与个性签名，不会清除你的歌单与听歌记录。', doReset, '恢复默认');
  } else {
    doReset();
  }
}

function openMineAvatarPreviewModal() {
  const overlay = document.getElementById('mineAvatarPreviewModal');
  const display = document.getElementById('mineAvatarPreviewDisplay');
  if (!overlay || !display) return;
  const profile = getMineDisplayProfile();
  const hasImg = !!(profile.avatarUrl && /^(https?:|data:image\/)/i.test(profile.avatarUrl));
  if (hasImg) {
    display.innerHTML = `<img src="${escapeHtml(profile.avatarUrl)}" alt="">`;
  } else {
    display.innerHTML = getCleanListenerAvatarSvg(140);
  }
  overlay.classList.add('active');
}

function closeMineAvatarPreviewModal(e) {
  const overlay = document.getElementById('mineAvatarPreviewModal');
  if (!overlay) return;
  if (e && e.target !== overlay && !e.target.closest('.user-avatar-preview-nav-btn') && !e.target.closest('.user-avatar-preview-stage')) return;
  overlay.classList.remove('active');
}

function openMineAvatarActionSheet() {
  const overlay = document.getElementById('mineAvatarActionSheet');
  if (!overlay) return;
  const displayed = getMineDisplayProfile();
  const profile = getLocalUserProfile();
  const resetItem = document.getElementById('mineAvatarResetItem');
  if (resetItem) {
    /* 头像在小芸音乐上时没有「恢复默认」这一说，避免误以为能一键还原。
       行本身带 display:flex !important，必须用 important 才能真的藏起来 */
    const showReset = !displayed.linked && !!profile.avatarUrl;
    resetItem.style.setProperty('display', showReset ? 'flex' : 'none', 'important');
  }
  const titleEl = document.getElementById('mineAvatarSheetTitle');
  if (titleEl) {
    titleEl.textContent = displayed.linked ? '修改小芸音乐头像' : '修改头像';
  }
  overlay.classList.add('active');
}

function closeMineAvatarActionSheet(e) {
  const overlay = document.getElementById('mineAvatarActionSheet');
  if (!overlay) return;
  if (e && e.target !== overlay && !e.target.closest('.add-sheet-close-btn')) return;
  overlay.classList.remove('active');
}

function triggerMineAvatarCamera() {
  closeMineAvatarActionSheet();
  const input = document.getElementById('mineAvatarCameraInput');
  if (input) {
    input.value = '';
    input.click();
  }
}

function triggerMineAvatarFileUpload() {
  closeMineAvatarActionSheet();
  const input = document.getElementById('mineAvatarFileInput');
  if (input) {
    input.value = '';
    input.click();
  }
}

let mineAvatarUploading = false;

async function handleMineAvatarFileChange(event) {
  const file = event && event.target && event.target.files && event.target.files[0];
  if (!file) return;
  if (mineAvatarUploading) return;
  const displayed = getMineDisplayProfile();

  /* 已连接小芸音乐：图片直接换成云端头像，成功才更新本地展示 */
  if (displayed.linked && typeof uploadAvatarToNetease === 'function') {
    mineAvatarUploading = true;
    try {
      const compressed = typeof compressImageFile === 'function'
        ? await compressImageFile(file, 480, 480, 0.9)
        : null;
      if (!compressed) {
        toast('图片读取失败，请换一张图片');
        return;
      }
      toast('正在上传头像到小芸音乐');
      const res = await uploadAvatarToNetease(compressed, { quiet: true });
      if (!res || !res.ok) {
        toast((res && res.message) || '头像修改失败，请稍后再试', 2800);
        return;
      }
      const profile = getLocalUserProfile();
      saveLocalUserProfile(Object.assign({}, profile, { avatarUrl: res.avatarUrl }));
      renderMinePage();
      hydrateMineProfileSubpage();
      toast('头像已更新到小芸音乐');
    } catch (e) {
      toast('头像上传失败，请稍后再试', 2800);
    } finally {
      mineAvatarUploading = false;
    }
    return;
  }

  try {
    const compressed = typeof compressImageFile === 'function'
      ? await compressImageFile(file, 400, 400, 0.86)
      : null;
    if (!compressed) {
      toast('图片读取失败，请换一张图片');
      return;
    }
    const profile = getLocalUserProfile();
    saveLocalUserProfile(Object.assign({}, profile, { avatarUrl: compressed }));
    renderMinePage();
    hydrateMineProfileSubpage();
    toast('头像已更新');
  } catch (e) {
    toast('头像处理失败');
  }
}

function resetMineAvatarToDefault() {
  closeMineAvatarActionSheet();
  const profile = getLocalUserProfile();
  saveLocalUserProfile(Object.assign({}, profile, { avatarUrl: '' }));
  renderMinePage();
  hydrateMineProfileSubpage();
  toast('已恢复默认头像');
}

function openMineProfileEditModal() {
  openMineProfileSubpage();
}

function closeMineProfileEditModal(e) {
  const modal = document.getElementById('mineProfileEditModal');
  if (modal) {
    if (!e || e.target === modal || e.target.closest('.modern-pill-cancel')) {
      modal.classList.remove('active');
    }
  }
  closeMineProfileSubpage();
}

function saveMineProfileEdit() {
  const nameInput = document.getElementById('mineEditNameInput');
  const bioInput = document.getElementById('mineEditBioInput');
  const avatarInput = document.getElementById('mineEditAvatarInput');
  const nickname = (nameInput && nameInput.value.trim()) || DEFAULT_LINGXI_PROFILE.nickname;
  const bio = (bioInput && bioInput.value.trim()) || DEFAULT_LINGXI_PROFILE.bio;
  const avatarUrl = (avatarInput && avatarInput.value.trim()) || '';
  if (avatarUrl && !/^(https?:\/\/|data:image\/)/i.test(avatarUrl)) {
    toast('头像链接需以 http 或 https 开头');
    return;
  }
  saveLocalUserProfile({ nickname, bio, avatarUrl });
  if (typeof syncProfileToNetease === 'function'
      && typeof isNeteaseAccountLoggedIn === 'function' && isNeteaseAccountLoggedIn()) {
    const rawBio = bioInput ? bioInput.value.trim() : '';
    syncProfileToNetease({ nickname: nickname, signature: rawBio });
  }
  closeMineProfileEditModal();
  renderMinePage();
  toast('个人资料已更新');
}

function handleMineNeteaseEntry() {
  openNeteaseLoginModal();
}

function openNeteaseLoginModal() {
  const modal = document.getElementById('neteaseLoginModal');
  if (!modal) return;
  if (typeof refreshNeteaseLoginModal === 'function') {
    refreshNeteaseLoginModal();
  } else {
    const state = getNeteaseAccountState();
    const descEl = document.getElementById('neteaseModalDesc');
    if (descEl) {
      descEl.textContent = state.loggedIn
        ? `当前已登录「${state.nickname || state.uid}」。`
        : '登录后可同步云端歌单与喜欢列表。';
    }
  }
  modal.classList.add('active');
}

function closeNeteaseLoginModal(e) {
  const modal = document.getElementById('neteaseLoginModal');
  if (!modal) return;
  if (e && e.target !== modal) return;
  modal.classList.remove('active');
}

