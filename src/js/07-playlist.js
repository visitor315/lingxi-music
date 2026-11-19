/* ================== 光碟与歌单交互 ================== */
function getAlbumCover(alb) {
  if (!alb) return '';
  if (alb.customCover) return alb.customCover;
  if (alb.songs && alb.songs.length > 0) {
    const songWithCover = alb.songs.find(s => s && s.cover && typeof s.cover === 'string' && s.cover.startsWith('http'));
    if (songWithCover) return songWithCover.cover;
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
    const pauseSvg = '<svg viewBox="0 0 24 24"><rect x="5.8" y="4.5" width="3.6" height="15" rx="0.85" fill="currentColor"/><rect x="14.6" y="4.5" width="3.6" height="15" rx="0.85" fill="currentColor"/></svg>';
    const playSvg = '<svg viewBox="0 0 24 24"><path d="M7.5 6.2c0-.9.98-1.46 1.76-.98l9.4 5.8c.72.44.72 1.52 0 1.96l-9.4 5.8c-.78.48-1.76-.08-1.76-.98V6.2z" fill="currentColor"/></svg>';

    heroContainer.innerHTML = cards.map(c => {
      const showPause = (c.id === 'daily' && isDailyPlaying);
      return `
        <div class="discover-hero-card ${c.tone} ripple-btn" onclick='${c.onclick}'>
          <div class="hero-card-fallback">
            <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
          </div>
          ${c.cover ? `<img src="${normalizeHighResCoverUrl(c.cover)}" class="hero-card-img" alt="" onerror="this.style.display='none';">` : ''}
          <div class="hero-card-overlay"></div>
          ${c.badge ? `<span class="hero-card-badge">${escapeHtml(c.badge)}</span>` : ''}
          <div class="hero-card-bottom">
            <div class="hero-card-meta">
              <div class="hero-card-title">${escapeHtml(c.title)}</div>
              <div class="hero-card-sub">${escapeHtml(c.sub)}</div>
            </div>
            <div class="hero-card-play">${showPause ? pauseSvg : playSvg}</div>
          </div>
        </div>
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
  if (activeRadioIndex >= 0 && activeRadioIndex <= 2) libraryTabIndex = activeRadioIndex;
  renderLibraryAlbumPills();
  renderSongList();
}

function togglePlayCurrentLibraryAlbum() {
  if (typeof isGhostClickBlocked === 'function' && isGhostClickBlocked()) return;
  const overlay = document.getElementById('createPlaylistModalOverlay');
  if (overlay && overlay.classList.contains('active')) return;
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb || !alb.songs || alb.songs.length === 0) {
    toast('当前歌单暂无歌曲');
    return;
  }
  if (currentPlayingAlbumIndex === activeRadioIndex && isPlaying) {
    togglePlayState();
  } else {
    isDiscoverRecommendationQueue = false;
    currentPlayingAlbumIndex = activeRadioIndex;
    currentPlaybackQueue = [...alb.songs];
    openPlayerFull();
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

function enterHomeMultiSelectMode() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb || !alb.songs || alb.songs.length === 0) {
    toast('当前曲目库暂无歌曲可供多选');
    return;
  }
  isMultiSelectActive = true;
  selectedSongIndices.clear();
  const panel = document.querySelector('.song-list-panel');
  if (panel) panel.classList.add('multi-mode');
  /* 列表内标头（全部歌曲 + 播放按钮）在多选态保持可见，不隐藏 */
  /* 顶部 tab 行整行让位给多选操作栏（由 body class 驱动 CSS） */
  document.body.classList.add('home-multi-select-on');
  updateMultiSelectUI();
  syncMultiSelectRowsUi();
}

function exitHomeMultiSelectMode() {
  isMultiSelectActive = false;
  selectedSongIndices.clear();
  window._batchAddSongs = null;
  const panel = document.querySelector('.song-list-panel');
  if (panel) panel.classList.remove('multi-mode');
  document.body.classList.remove('home-multi-select-on');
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
      toast(`已全选 ${alb.songs.length} 首歌曲`);
    } else {
      // 态 1 -> 优先全选未整理歌曲
      if (unorganizedIndices.length > 0) {
        selectedSongIndices.clear();
        unorganizedIndices.forEach(idx => selectedSongIndices.add(idx));
        toast(`已勾选 ${unorganizedIndices.length} 首未整理歌曲`);
      } else {
        selectedSongIndices.clear();
        alb.songs.forEach((_, idx) => selectedSongIndices.add(idx));
        toast(`已全选 ${alb.songs.length} 首歌曲`);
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

  // 2. 首页私人专属曲目多选顶栏：已选数量 + 操作图标禁用态
  const homeCount = document.getElementById('homeMultiSelectCount');
  if (homeCount) homeCount.textContent = String(count);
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
        persistData();
        toast(`已移出 ${count} 首歌曲`);
      }
      exitMultiSelectMode();
      exitHomeMultiSelectMode();
      renderSongList();
      renderDrawerList();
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

  if (!alb.songs || alb.songs.length === 0) {
    if (alb.id === 'alb_local') {
      pSongsBox.innerHTML = `
        <div style="padding: 42px 20px; text-align: center; color: var(--ink-light);">
          <div style="font-size: 14.5px; font-weight: 500; margin-bottom: 8px; color: var(--ink-dark);">本地歌曲库暂空</div>
          <div style="font-size: 12px; line-height: 1.5; margin-bottom: 18px; color: var(--ink-gray);">可一键自动扫描手机内音频，或手动选取音频文件</div>
          <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
            <button onclick="scanDeviceLocalMusic()" style="background:var(--brand-blue); color:#FFFFFF; border:none; padding:8px 18px; border-radius:20px; font-size:12.5px; font-weight:500; cursor:pointer;">扫描手机音乐</button>
            <button onclick="triggerFileImport()" style="background:var(--pinned-bg, #EDEDEB); color:var(--ink-dark); border:none; padding:8px 18px; border-radius:20px; font-size:12.5px; font-weight:500; cursor:pointer;">手动选择文件</button>
          </div>
        </div>
      `;
    } else {
      pSongsBox.innerHTML = `
        <div style="padding: 42px 20px; text-align: center; color: var(--ink-light);">
          <div style="font-size: 14.5px; font-weight: 500; margin-bottom: 8px; color: var(--ink-dark);">歌单暂无曲目</div>
          <div style="font-size: 12px; line-height: 1.5; margin-bottom: 18px; color: var(--ink-gray);">可通过全网检索添加或粘贴外部歌单</div>
          <button onclick="openSearchView()" style="background:var(--brand-red); color:#FFFFFF; border:none; padding:8px 20px; border-radius:20px; font-size:12.5px; font-weight:500; cursor:pointer;">去搜索歌曲</button>
        </div>
      `;
    }
  } else {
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

function handlePlaylistThirdAction() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb) return;
  if (alb.id === 'alb_fav') {
    downloadCurrentPlaylist();
  } else if (alb.id === 'alb_local') {
    scanDeviceLocalMusic();
  } else {
    toast('歌单已收藏到我的曲库');
  }
}

const playlistHeroThemeCache = new Map();

function applyPlaylistCoverTheme(coverUrl) {
  const detailEl = document.getElementById('viewPlaylistDetail');
  if (!detailEl) return;

  const isNight = document.body.classList.contains('night');
  const cacheKey = (coverUrl || '') + (isNight ? '_night' : '_day');

  const setDefaultTheme = () => {
    const curNight = document.body.classList.contains('night');
    detailEl.style.setProperty('--playlist-hero-bg', curNight ? '#1E1D1B' : '#2C2B29');
  };

  if (!coverUrl) {
    setDefaultTheme();
    return;
  }

  if (playlistHeroThemeCache.has(cacheKey)) {
    detailEl.style.setProperty('--playlist-hero-bg', playlistHeroThemeCache.get(cacheKey));
    return;
  }

  setDefaultTheme();

  const probe = new Image();
  probe.crossOrigin = 'Anonymous';
  probe.onload = function() {
    try {
      const cvs = document.createElement('canvas');
      const size = 16;
      cvs.width = size; cvs.height = size;
      const ctx = cvs.getContext('2d');
      ctx.drawImage(probe, 0, 0, size, size);
      const imgData = ctx.getImageData(0, 0, size, size).data;
      let rSum = 0, gSum = 0, bSum = 0, count = 0;
      for (let i = 0; i < imgData.length; i += 4) {
        if (imgData[i + 3] < 128) continue;
        const r = imgData[i], g = imgData[i + 1], b = imgData[i + 2];
        if ((r > 245 && g > 245 && b > 245) || (r < 10 && g < 10 && b < 10)) continue;
        rSum += r; gSum += g; bSum += b; count++;
      }
      if (count > 0) {
        const avgR = rSum / count;
        const avgG = gSum / count;
        const avgB = bSum / count;
        const { h, s } = rgbToHslNormalized(avgR, avgG, avgB);
        const sat = Math.round(Math.min(26, Math.max(10, s * 42)));
        const dayColor = `hsl(${h}, ${sat}%, 30%)`;
        const nightColor = `hsl(${h}, ${sat}%, 18%)`;
        
        playlistHeroThemeCache.set((coverUrl || '') + '_day', dayColor);
        playlistHeroThemeCache.set((coverUrl || '') + '_night', nightColor);

        const curNight = document.body.classList.contains('night');
        detailEl.style.setProperty('--playlist-hero-bg', curNight ? nightColor : dayColor);
      }
    } catch(e) {
      // 保持默认
    }
  };
  probe.onerror = setDefaultTheme;
  probe.src = coverUrl;
}

function openPlaylistDetail(idx) {
  exitMultiSelectMode();
  exitHomeMultiSelectMode();
  activeRadioIndex = idx;
  const alb = VINYL_ALBUMS[idx];
  document.getElementById('heroTitle').textContent = alb.title;
  document.getElementById('heroAuthor').textContent = alb.author;
  const trackCountEl = document.getElementById('heroTrackCount');
  if (trackCountEl) trackCountEl.textContent = '(' + (alb.songs ? alb.songs.length : 0) + '首)';
  const totalCountEl = document.getElementById('playlistTotalCountLabel');
  if (totalCountEl) totalCountEl.textContent = '' + (alb.songs ? alb.songs.length : 0);
  const songTotal = alb.songs ? alb.songs.length : 0;
  const likeEl = document.getElementById('heroLikeCount');
  const commentEl = document.getElementById('heroCommentCount');
  const shareEl = document.getElementById('heroShareCount');
  if (likeEl) likeEl.textContent = String(songTotal * 12 + 36);
  if (commentEl) commentEl.textContent = String(Math.max(1, Math.floor(songTotal / 4)));
  if (shareEl) shareEl.textContent = String(songTotal * 3 + 8);
  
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
    descEl.textContent = alb.desc || '';
    descEl.style.display = alb.desc ? 'block' : 'none';
  }

  // 动态作者头像：100% 与「我的」页面共用（有自定义头像展示图片，默认展示陶土圆底白猫咪）
  const dotEl = document.getElementById('heroCreatorDot');
  if (dotEl) {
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
    
    if (isUserAlb && customAvatar) {
      dotEl.className = 'creator-avatar-dot user-custom';
      dotEl.innerHTML = `<img src="${customAvatar}" alt="avatar">`;
    } else {
      dotEl.className = 'creator-avatar-dot user';
      dotEl.innerHTML = getCleanListenerAvatarSvg(16);
    }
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
      artBox.innerHTML = '<svg class="cover-note-icon" viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
    }
  }

  renderPlaylistDetailSongsOnly();
  document.getElementById('viewPlaylistDetail').classList.add('active');
}
function closePlaylistDetail() {
  exitMultiSelectMode();
  closePlaylistMenu();
  document.getElementById('viewPlaylistDetail').classList.remove('active');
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
}

/* 歌单右上角下拉菜单 */

/* ================== 外观与主题弹窗管理（严格对齐新UI规范） ================== */
const PRESET_THEME_COLORS = [
  { id: 'terracotta', name: '陶土色',   desc: '默认经典', color: '#C6613F', nightColor: '#C6613F', light: 'rgba(198, 97, 63, 0.12)', shadow: 'rgba(198, 97, 63, 0.35)' },
  { id: 'blue',       name: '克莱因蓝', desc: '深海纯澈', color: '#234BB8', nightColor: '#4A76ED', light: 'rgba(35, 75, 184, 0.12)',  shadow: 'rgba(35, 75, 184, 0.35)' },
  { id: 'green',      name: '青翠绿',   desc: '自然清新', color: '#2E6B4F', nightColor: '#3FA375', light: 'rgba(46, 107, 79, 0.12)',  shadow: 'rgba(46, 107, 79, 0.35)' },
  { id: 'purple',     name: '深邃紫',   desc: '典雅华丽', color: '#6A1B9A', nightColor: '#A242E6', light: 'rgba(106, 27, 154, 0.12)', shadow: 'rgba(106, 27, 154, 0.35)' },
  { id: 'black',      name: '水墨黑',   desc: '纯粹极简', color: '#171715', nightColor: '#E8E7E3', light: 'rgba(23, 23, 21, 0.12)',   shadow: 'rgba(23, 23, 21, 0.35)' }
];
let currentThemeColorId = localStorage.getItem('yyrc_theme_color_id') || 'terracotta';
if (currentThemeColorId === 'cinnabar' || currentThemeColorId === 'blue') currentThemeColorId = 'terracotta';

function getActiveThemeColorHex() {
  const isNight = document.body && document.body.classList.contains('night');
  const item = PRESET_THEME_COLORS.find(c => c.id === currentThemeColorId) || PRESET_THEME_COLORS[0];
  return isNight ? (item.nightColor || item.color) : item.color;
}

function applyThemeColorStyles() {
  const isNight = document.body.classList.contains('night');
  const item = PRESET_THEME_COLORS.find(c => c.id === currentThemeColorId) || PRESET_THEME_COLORS[0];
  const activeColor = isNight ? (item.nightColor || item.color) : item.color;
  const activeSoft = isNight ? 'rgba(255, 255, 255, 0.12)' : item.light;

  const root = document.documentElement;
  const body = document.body;

  root.style.setProperty('--brand-blue', activeColor);
  root.style.setProperty('--brand-blue-press', activeColor);
  root.style.setProperty('--brand-blue-soft', activeSoft);

  body.style.setProperty('--brand-blue', activeColor);
  body.style.setProperty('--brand-blue-press', activeColor);
  body.style.setProperty('--brand-blue-soft', activeSoft);

  if (window.AndroidBridge && window.AndroidBridge.setDesktopThemeColor) {
    try {
      window.AndroidBridge.setDesktopThemeColor(activeColor);
    } catch(e) {}
  }
}

function openThemeSettingsSubpage() {
  document.getElementById('viewThemeSettings').classList.add('active');
  updateSettingsSummary();
}

function closeThemeSettingsSubpage() {
  document.getElementById('viewThemeSettings').classList.remove('active');
  updateSettingsSummary();
}

let currentAppFont = localStorage.getItem('yyrc_app_font') || 'lxgw';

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
    if (el) el.classList.remove('active');
  }
}

function selectAppFont(fontKey, rowEl) {
  document.querySelectorAll('#font-modal-overlay .color-option-row').forEach(r => r.classList.remove('selected'));
  if (rowEl) rowEl.classList.add('selected');

  currentAppFont = fontKey;
  localStorage.setItem('yyrc_app_font', fontKey);

  applyAppFont(fontKey);

  setTimeout(() => {
    const overlay = document.getElementById('font-modal-overlay');
    if (overlay) overlay.classList.remove('active');
  }, 120);
  toast('已切换字体为 ' + (fontKey === 'system' ? '系统自带' : '霞鹜文楷'));
}

function updateSettingsSummary() {
  const textMap = { system: '跟随系统', auto: '跟随系统', light: '浅色明亮', dark: '深色夜间' };
  const modeText = textMap[currentThemeMode] || '跟随系统';
  const cInfo = PRESET_THEME_COLORS.find(c => c.id === currentThemeColorId) || PRESET_THEME_COLORS[0];
  const sumEl = document.getElementById('themeSettingsSummary');
  if (sumEl) sumEl.textContent = `${modeText} - ${cInfo.name}`;

  const fontDisp = document.getElementById('main-font-display');
  if (fontDisp) fontDisp.textContent = (currentAppFont === 'system' ? '系统自带' : '霞鹜文楷');
  if (typeof updateDefaultHomeTabUI === 'function') updateDefaultHomeTabUI();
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
    if (el) el.classList.remove('active');
  }
}

function selectTheme(mode, rowEl) {
  document.querySelectorAll('#color-modal-overlay .color-option-row').forEach(r => r.classList.remove('selected'));
  if (rowEl) rowEl.classList.add('selected');

  currentThemeMode = mode;
  localStorage.setItem('yyrc_theme_mode', mode);

  applyThemeMode();
  updateSettingsSummary();

  const textMap = { system: '跟随系统', light: '浅色明亮', dark: '深色夜间' };
  const disp = document.getElementById('main-theme-display');
  if (disp) disp.textContent = textMap[mode] || '跟随系统';

  setTimeout(() => {
    const overlay = document.getElementById('color-modal-overlay');
    if (overlay) overlay.classList.remove('active');
  }, 120);
  toast('显示模式已切换为 ' + (textMap[mode] || mode));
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
    if (el) el.classList.remove('active');
  }
}

function selectThemeColor(colorId, colorHex, nameText, rowEl, notify = true) {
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
  localStorage.setItem('yyrc_theme_color_id', colorId);

  applyThemeColorStyles();

  const disp = document.getElementById('main-theme-color-display');
  if (disp) disp.textContent = nameText;

  updateSettingsSummary();

  setTimeout(() => {
    const overlay = document.getElementById('theme-color-modal-overlay');
    if (overlay) overlay.classList.remove('active');
  }, 120);
  if (notify) toast('已选用「' + nameText + '」配色');
}

function initThemeSettings() {
  const savedMode = localStorage.getItem('yyrc_theme_mode') || 'system';
  currentThemeMode = savedMode;
  applyThemeMode();

  let savedColorId = localStorage.getItem('yyrc_theme_color_id') || 'blue';
  if (savedColorId === 'cinnabar') savedColorId = 'blue';
  const cInfo = PRESET_THEME_COLORS.find(c => c.id === savedColorId) || PRESET_THEME_COLORS[0];
  selectThemeColor(cInfo.id, cInfo.color, cInfo.name, null, false);
  applyThemeColorStyles();
  applyAppFont(currentAppFont);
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
  const descEl = document.getElementById('exportModalDesc');
  const areaEl = document.getElementById('exportPlaylistTextArea');
  if (titleEl) titleEl.textContent = '导出歌单 - ' + title;
  if (descEl) descEl.textContent = '共 ' + count + ' 首歌曲，已复制到剪贴板，可直接粘贴分享。';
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

/* ================== 动态歌单右上角下拉菜单 ================== */
function renderPlaylistCornerMenu() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  const menu = document.getElementById('playlistCornerMenu');
  if (!menu || !alb) return;

  if (alb.id === 'alb_local') {
    menu.innerHTML = `
      <div class="popup-menu-item" onclick="closePlaylistMenu(); scanDeviceLocalMusic();">
        <div class="popup-item-icon">
          <svg viewBox="0 0 24 24"><path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
        </div>
        <span class="popup-item-text">扫描手机本地音频</span>
      </div>
      <div class="popup-menu-item" onclick="closePlaylistMenu(); triggerFileImport();">
        <div class="popup-item-icon">
          <svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
        </div>
        <span class="popup-item-text">导入本地音频文件</span>
      </div>
      <div class="popup-menu-item" onclick="closePlaylistMenu(); exportCurrentPlaylistText();">
        <div class="popup-item-icon">
          <svg viewBox="0 0 24 24"><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
        </div>
        <span class="popup-item-text">导出歌单文本</span>
      </div>
      <div class="popup-menu-item" onclick="closePlaylistMenu(); clearLocalSongs();">
        <div class="popup-item-icon" style="color: var(--brand-red);">
          <svg viewBox="0 0 24 24" stroke="currentColor"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </div>
        <span class="popup-item-text" style="color: var(--brand-red);">清空本地列表</span>
      </div>
    `;
  } else if (alb.id === 'alb_all' || alb.id === 'alb_fav' || alb.hasRose) {
    menu.innerHTML = `
      <div class="popup-menu-item" onclick="closePlaylistMenu(); exportCurrentPlaylistText();">
        <div class="popup-item-icon">
          <svg viewBox="0 0 24 24"><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
        </div>
        <span class="popup-item-text">导出歌单文本</span>
      </div>
    `;
  } else {
    menu.innerHTML = `
      <div class="popup-menu-item" onclick="handleEditPlaylistMenu()">
        <div class="popup-item-icon">
          <svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
        </div>
        <span class="popup-item-text">编辑歌单</span>
      </div>
      <div class="popup-menu-item" onclick="closePlaylistMenu(); exportCurrentPlaylistText();">
        <div class="popup-item-icon">
          <svg viewBox="0 0 24 24"><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
        </div>
        <span class="popup-item-text">导出歌单文本</span>
      </div>
      <div class="popup-menu-item" onclick="handleDeletePlaylistMenu()">
        <div class="popup-item-icon" style="color: var(--brand-red);">
          <svg viewBox="0 0 24 24" stroke="currentColor"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </div>
        <span class="popup-item-text" style="color: var(--brand-red);">删除歌单</span>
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
      renderPlaylistDetail(activeRadioIndex);
      toast('已清空本地歌曲列表');
    }
  });
}

function togglePlaylistMenu(e) {
  if (e) e.stopPropagation();
  renderPlaylistCornerMenu();
  const menu = document.getElementById('playlistCornerMenu');
  const backdrop = document.getElementById('playlistMenuBackdrop');
  const isAct = menu.classList.contains('active');
  menu.classList.toggle('active', !isAct);
  backdrop.classList.toggle('active', !isAct);
}
function closePlaylistMenu() {
  document.getElementById('playlistCornerMenu').classList.remove('active');
  document.getElementById('playlistMenuBackdrop').classList.remove('active');
}

/* 独立歌单编辑逻辑（移植自歌单.html） */
let tempEditCoverUrl = '';

function handleEditPlaylistMenu() {
  closePlaylistMenu();
  openEditPlaylistPage();
}

function openEditPlaylistPage() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  document.getElementById('editTitleInput').value = alb.title;
  document.getElementById('editDescInput').value = alb.desc || '';
  tempEditCoverUrl = alb.customCover || '';

  const thumb = document.getElementById('editCoverThumbnail');
  if (tempEditCoverUrl) {
    thumb.style.backgroundImage = `url('${tempEditCoverUrl}')`;
    thumb.innerHTML = '';
  } else {
    thumb.style.backgroundImage = '';
    if (alb.hasRose) {
      thumb.innerHTML = `<svg viewBox="0 0 512 512" style="width:20px;height:20px;fill:var(--brand-red);margin:auto;"><path d="${ROSE_SVG_PATH}"/></svg>`;
    } else {
      thumb.innerHTML = `<svg viewBox="0 0 24 24" style="width:20px;height:20px;stroke:currentColor;fill:none;margin:auto;"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`;
    }
  }

  document.getElementById('viewEditPlaylist').classList.add('active');
}

function closeEditPlaylistPage() {
  document.getElementById('viewEditPlaylist').classList.remove('active');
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

async function handleCoverImageUpload(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  toast('正在压缩处理封面...');
  const compressedUrl = await compressImageFile(file, 360, 360, 0.82);
  if (!compressedUrl) {
    toast('图片读取失败，请重试');
    return;
  }
  tempEditCoverUrl = compressedUrl;
  const thumb = document.getElementById('editCoverThumbnail');
  if (thumb) {
    thumb.style.backgroundImage = `url('${tempEditCoverUrl}')`;
    thumb.innerHTML = '';
  }
  toast('封面已更新，点击右上角保存生效');
}

function saveEditedPlaylist() {
  const title = document.getElementById('editTitleInput').value.trim();
  const desc = document.getElementById('editDescInput').value.trim();

  if (!title) {
    toast('歌单名称不能为空');
    return;
  }

  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb) return;
  alb.title = title;
  alb.desc = desc;
  // 将简介同步为副标题（在听歌页卡片中替换原本硬编码的“自建私享”）
  alb.sub = desc || (alb.id === 'alb_fav' ? '心选好歌 - 点击进入' : (alb.id === 'alb_local' ? '离线曲库 - 随心畅听' : (alb.id === 'alb_all' ? '包含所有听过的歌' : '自建私享 - 触碰进入')));
  if (tempEditCoverUrl) {
    alb.customCover = tempEditCoverUrl;
  }

  document.getElementById('heroTitle').textContent = alb.title;
  const descEl = document.getElementById('heroDesc');
  if (descEl) {
    descEl.textContent = alb.desc || '';
    descEl.style.display = alb.desc ? 'block' : 'none';
  }

  const box = document.getElementById('heroArtBox');
  if (alb.customCover) {
    box.style.backgroundImage = `url('${alb.customCover}')`;
    box.innerHTML = ``;
  }

  // 同步更新听歌主页卡片标题与副标题
  const cardTitle = document.getElementById('dynamicCardTitle');
  const cardSub = document.getElementById('dynamicCardSub');
  if (cardTitle) cardTitle.textContent = alb.title;
  if (cardSub) cardSub.textContent = alb.desc || alb.sub;

  renderVinylDiscs();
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
  openUniversalConfirm({
    title: '删除歌单',
    desc: `确定要删除自建歌单「${alb.title}」吗？其中的歌曲仍将保留在全部歌曲中。`,
    confirmText: '删除歌单',
    isDanger: true,
    onConfirm: () => {
      VINYL_ALBUMS.splice(activeRadioIndex, 1);
      activeRadioIndex = 0;
      persistData();
      renderLibraryAlbumPills();
      renderVinylDiscs();
      closePlaylistDetail();
      renderSongList();
      if (typeof renderDrawerList === 'function') renderDrawerList();
      toast(`已删除歌单「${alb.title}」`);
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
  avatarUrl: ''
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
          avatarUrl: (parsed.avatarUrl && String(parsed.avatarUrl).trim()) || ''
        };
      }
    }
  } catch (e) {}
  return Object.assign({}, DEFAULT_LINGXI_PROFILE);
}

function saveLocalUserProfile(profile) {
  try {
    localStorage.setItem(LINGXI_PROFILE_STORAGE_KEY, JSON.stringify({
      nickname: (profile && profile.nickname) || DEFAULT_LINGXI_PROFILE.nickname,
      bio: (profile && profile.bio) || DEFAULT_LINGXI_PROFILE.bio,
      avatarUrl: (profile && profile.avatarUrl) || ''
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

function renderMinePlaylists() {
  const container = document.getElementById('minePlaylistsContainer');
  const seeAllWrap = document.getElementById('mineSeeAllWrap');
  const seeAllBtn = document.getElementById('mineSeeAllBtn');
  if (!container) return;

  const albums = Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : [];
  
  // 1. 整理自建歌单候选（排除 alb_all）
  const customList = [];
  albums.forEach((alb, idx) => {
    if (alb && alb.id !== 'alb_all' && alb.id !== 'alb_fav' && alb.id !== 'alb_local') {
      customList.push({ album: alb, originalIndex: idx, isCustom: true });
    }
  });

  // 2. 构建公开歌单呈现流：优先自建歌单，不足 3 个时将「我喜欢」、「本地歌曲」、「灵犀精选」排入补齐至 3 个
  const combinedItems = [...customList];
  const favIdx = albums.findIndex(a => a && a.id === 'alb_fav');
  const localIdx = albums.findIndex(a => a && a.id === 'alb_local');
  const allIdx = albums.findIndex(a => a && a.id === 'alb_all');

  if (combinedItems.length < 3 && favIdx !== -1) {
    combinedItems.push({ album: albums[favIdx], originalIndex: favIdx, isCustom: false });
  }
  if (combinedItems.length < 3 && localIdx !== -1) {
    combinedItems.push({ album: albums[localIdx], originalIndex: localIdx, isCustom: false });
  }
  if (combinedItems.length < 3 && allIdx !== -1) {
    combinedItems.push({ album: albums[allIdx], originalIndex: allIdx, isCustom: false });
  }

  // 3. 歌单统计更新：展示曲库歌曲总数
  const allAlbumItem = albums.find(a => a && a.id === 'alb_all');
  const librarySongCount = (allAlbumItem && Array.isArray(allAlbumItem.songs)) ? allAlbumItem.songs.length : 0;
  const playlistCountEl = document.getElementById('mineStatPlaylistCount');
  if (playlistCountEl) {
    playlistCountEl.textContent = String(librarySongCount);
  }

  // 4. 若依然为空，渲染引导条目
  if (combinedItems.length === 0) {
    container.innerHTML = `
      <div class="mine-spotify-playlist-item ripple-btn" onclick="openCreatePlaylistPrompt(event)">
        <div class="mine-spotify-playlist-cover-placeholder">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </div>
        <div class="mine-spotify-playlist-info">
          <div class="mine-spotify-playlist-title">新建专属歌单</div>
          <div class="mine-spotify-playlist-sub">0首歌曲</div>
        </div>
      </div>
    `;
    if (seeAllWrap) seeAllWrap.style.display = 'none';
    return;
  }

  // 5. 按照 Spotify 参考图规则：默认截取前 3 项展示；展开后展示全部
  const totalCount = combinedItems.length;
  const itemsToRender = isMinePlaylistsExpanded ? combinedItems : combinedItems.slice(0, 3);

  container.innerHTML = itemsToRender.map(item => {
    const alb = item.album;
    const origIdx = item.originalIndex;
    let coverUrl = alb.customCover || (alb.songs && alb.songs[0] && alb.songs[0].cover) || '';
    if (coverUrl && coverUrl.startsWith('data:image/png;base64,iVBORw')) {
      coverUrl = (alb.songs && alb.songs[0] && alb.songs[0].cover) || '';
    }
    const subText = `${(alb.songs && alb.songs.length) ? alb.songs.length : 0}首歌曲`;

    return `
      <div class="mine-spotify-playlist-item ripple-btn" onclick="openPlaylistDetail(${origIdx})">
        ${coverUrl ? `<img class="mine-spotify-playlist-cover" src="${coverUrl}" alt="${alb.title}">` : `
          <div class="mine-spotify-playlist-cover-placeholder">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg>
          </div>
        `}
        <div class="mine-spotify-playlist-info">
          <div class="mine-spotify-playlist-title">${escapeHtml(alb.title)}</div>
          <div class="mine-spotify-playlist-sub">${escapeHtml(subText)}</div>
        </div>
      </div>
    `;
  }).join('');

  // 6. 控制「查看全部」按钮状态（原版 1:1 始终保留查看全部大留白入口）
  if (seeAllWrap && seeAllBtn) {
    seeAllWrap.style.display = 'block';
    if (totalCount > 3) {
      seeAllBtn.querySelector('span').textContent = isMinePlaylistsExpanded ? '收起' : '查看全部';
    } else {
      seeAllBtn.querySelector('span').textContent = '查看全部';
    }
  }
}

function renderMinePage() {
  const page = document.getElementById('paneSettings');
  if (!page) return;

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

  const badgeEl = document.getElementById('mineAccountBadge');
  if (badgeEl) {
    badgeEl.textContent = isLinked ? `已连接网易云 - ${neteaseState.playlists.length} 个云端歌单` : '网易云 待登录';
    badgeEl.classList.toggle('linked', isLinked);
  }

  const bioEl = document.getElementById('mineProfileBio');
  if (bioEl) bioEl.textContent = displayBio;

  const albums = Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : [];
  const favAlb = albums.find(a => a && a.id === 'alb_fav');
  const allAlb = albums.find(a => a && a.id === 'alb_all');
  const favCount = (favAlb && Array.isArray(favAlb.songs)) ? favAlb.songs.length : 0;
  const allCount = (allAlb && Array.isArray(allAlb.songs)) ? allAlb.songs.length : 0;
  const playlistCountEl = document.getElementById('mineStatPlaylistCount');
  if (playlistCountEl) playlistCountEl.textContent = String(allCount);

  const followersEl = document.getElementById('mineStatFollowers');
  if (followersEl) followersEl.textContent = '1';

  const followingEl = document.getElementById('mineStatFollowing');
  if (followingEl) followingEl.textContent = '82';

  const favCountEl = document.getElementById('mineStatFavCount');
  if (favCountEl) favCountEl.textContent = String(favCount);

  const allCountEl = document.getElementById('mineStatAllCount');
  if (allCountEl) allCountEl.textContent = String(allCount);

  // 更新置顶【我喜欢的音乐】副标与菜单副标
  const favSubEl = document.getElementById('mineFavSubText');
  if (favSubEl) {
    favSubEl.textContent = `${favCount}首 心选收藏`;
  }
  const sleepTimerSub = document.getElementById('mineSleepTimerSub');
  if (sleepTimerSub && typeof sleepTimerRemainingSec !== 'undefined') {
    sleepTimerSub.textContent = sleepTimerRemainingSec > 0 ? `将在 ${Math.ceil(sleepTimerRemainingSec / 60)} 分钟后停止播放` : '未开启';
  }
  const appVerSub = document.getElementById('mineAppVerSub');
  if (appVerSub && typeof APP_CONFIG !== 'undefined' && APP_CONFIG.version) {
    appVerSub.textContent = `当前版本 v${APP_CONFIG.version}`;
  }

  const hasValidAvatar = !!(displayAvatar && /^(https?:|data:image\/)/i.test(displayAvatar));
  const avatarImg = document.getElementById('mineProfileAvatarImg');
  const avatarFallback = document.getElementById('mineProfileAvatarFallback');
  if (avatarFallback) avatarFallback.innerHTML = getCleanListenerAvatarSvg(42);
  if (avatarImg && avatarFallback) {
    if (hasValidAvatar) {
      avatarImg.src = displayAvatar;
      avatarImg.style.display = 'block';
      avatarFallback.style.display = 'none';
      avatarImg.onerror = () => {
        avatarImg.style.display = 'none';
        avatarFallback.style.display = 'flex';
        applyMineHeroBackgroundFromAvatar(null);
      };
    } else {
      avatarImg.style.display = 'none';
      avatarFallback.style.display = 'flex';
    }
  }

  // 从头像自动提取主色并微调为渐变色背景
  applyMineHeroBackgroundFromAvatar(hasValidAvatar ? displayAvatar : null);

  // 渲染公开歌单列表
  renderMinePlaylists();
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

function openMineProfileEditModal() {
  const modal = document.getElementById('mineProfileEditModal');
  if (!modal) return;
  const profile = getLocalUserProfile();
  const nameInput = document.getElementById('mineEditNameInput');
  const bioInput = document.getElementById('mineEditBioInput');
  const avatarInput = document.getElementById('mineEditAvatarInput');
  if (nameInput) nameInput.value = profile.nickname || '';
  if (bioInput) bioInput.value = profile.bio || '';
  if (avatarInput) avatarInput.value = profile.avatarUrl || '';
  modal.classList.add('active');
}

function closeMineProfileEditModal(e) {
  const modal = document.getElementById('mineProfileEditModal');
  if (!modal) return;
  if (e && e.target !== modal && !e.target.closest('.modern-pill-cancel')) return;
  modal.classList.remove('active');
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
  const state = getNeteaseAccountState();
  const statusEl = document.getElementById('neteaseModalStatusText');
  if (statusEl) {
    statusEl.textContent = state.loggedIn
      ? `当前已连接：${state.nickname || state.uid}`
      : '当前状态：未登录（已预留网易云账号接口）';
  }
  modal.classList.add('active');
}

function closeNeteaseLoginModal(e) {
  const modal = document.getElementById('neteaseLoginModal');
  if (!modal) return;
  if (e && e.target !== modal && !e.target.closest('.modern-pill-cancel')) return;
  modal.classList.remove('active');
}

