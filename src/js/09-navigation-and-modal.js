/* ================== 页面导航与弹窗控制 ================== */
function openXianyin() {
  collapseIslandCard();
  document.getElementById('viewXianyin').classList.add('active');
  updateUI();
}
function closeXianyin() {
  document.getElementById('viewXianyin').classList.remove('active');
  closePlaylistDetail();
  closePlayerFull();
  closeEditPlaylistPage();
  updateUI();
}

let openedPlayerFromSearch = false;

function openPlayerFull(options) {
  if (typeof forceResetViewportScroll === 'function') forceResetViewportScroll();
  collapseIslandCard();
  if (typeof setDragProgressState === 'function') setDragProgressState(false);
  const playerEl = document.getElementById('viewPlayerFull');
  if (playerEl) {
    const slideDir = options && options.slideDirection;
    const wasActive = playerEl.classList.contains('active');
    playerEl.classList.remove('player-enter-left', 'player-enter-right');
    if (slideDir === 'from-right' || slideDir === 'from-left') {
      const enterCls = slideDir === 'from-left' ? 'player-enter-left' : 'player-enter-right';
      if (!wasActive) {
        playerEl.style.transition = 'none';
        playerEl.classList.add(enterCls);
        void playerEl.offsetWidth;
        playerEl.style.transition = '';
      }
    } else if (!wasActive) {
      playerEl.style.transition = 'none';
      void playerEl.offsetWidth;
      playerEl.style.transition = '';
    }
    playerEl.classList.add('active');
  }
  document.body.classList.add('in-player-full');
  if (typeof syncPlayerScreenWakeLock === 'function') syncPlayerScreenWakeLock();
  if (typeof syncBottomNavActiveState === 'function') syncBottomNavActiveState();
  if (window.AndroidBridge && window.AndroidBridge.setSystemBarsDarkBackground) {
    try { window.AndroidBridge.setSystemBarsDarkBackground(true); } catch(e) {}
  }

  if (typeof updateUI === 'function') updateUI();
  syncProgress();
  if (typeof updateSleepTimerUI === 'function') updateSleepTimerUI();
  const song = currentPlaybackQueue[currentIndex];
  const isOnlineSong = song && !!(song.onlineId || (song.fileUrl && song.fileUrl.startsWith('http')));
  if (isOnlineSong && song.fileUrl && (!song.urlFetchedAt || (Date.now() - song.urlFetchedAt > 20 * 60 * 1000))) {
    delete song.fileUrl;
    delete song.urlFetchedAt;
    persistData();
  }
  if (song && !song.fileUrl && (song.onlineId || song.title)) {
    prefetchOnlineSongSource(song);
  }
}

async function prefetchOnlineSongSource(song) {
  if (!song || song.fileUrl || song._isPrefetching) return;
  song._isPrefetching = true;
  try {
    let targetOnlineId = song.onlineId;
    let targetSource = song.source || 'netease';
    let audioUrl = '';
    if (targetOnlineId) {
      const allowTrial = (typeof isAutoTrialFallbackEnabled === 'function') ? isAutoTrialFallbackEnabled() : true;
      if (typeof resolveAudioUrlViaSources === 'function') {
        audioUrl = await resolveAudioUrlViaSources(targetOnlineId, targetSource, currentAudioQuality, allowTrial);
      }
      if (!audioUrl && targetSource !== 'kuwo') {
        audioUrl = buildMetingAudioUrl(targetSource, targetOnlineId);
      }
    } else if (song.title) {
      const query = `${song.title} ${song.artist !== '未知歌手' ? song.artist : ''}`.trim();
      const matches = await requestOnlineSearch(query, 5);
      const item = pickBestAudioCandidate(matches, song.duration > 0 ? song.duration : 0, null, isDeliberateSpecialVersion(song));
      if (item) {
        song.onlineId = item.url_id || item.id;
        song.source = item.source || 'netease';
        if (item.cover && !song.cover) {
          song.cover = item.cover;
          applySongCoverToUI(song.cover);
        }
        if (song.source === 'kuwo' && typeof resolveAudioUrlViaSources === 'function') {
          audioUrl = await resolveAudioUrlViaSources(song.onlineId, 'kuwo', currentAudioQuality, true);
        } else {
          audioUrl = buildMetingAudioUrl(song.source, song.onlineId);
        }
      }
    }
    if (audioUrl) {
      song.fileUrl = audioUrl;
      song.urlFetchedAt = Date.now();
      if (isLowResCoverUrl(song.cover) && typeof ensureSongCover === 'function') {
        ensureSongCover(song);
      }
      persistData();
      updateUI();
      renderSongList();
      // prefetch audio only, lyrics managed exclusively by loadBestAvailableLyric
    }
  } catch(e) {
    console.warn("Prefetch error:", e);
  } finally {
    song._isPrefetching = false;
  }
}
function closePlayerFull(exitDirection) {
  const player = document.getElementById('viewPlayerFull');
  if (player) {
    player.classList.remove('player-enter-left', 'player-enter-right');
    if (exitDirection === 'to-right') {
      player.classList.add('player-enter-right');
    } else if (exitDirection === 'to-left') {
      player.classList.add('player-enter-left');
    }
    player.classList.remove('active');
  }
  document.body.classList.remove('in-player-full');
  if (typeof syncPlayerScreenWakeLock === 'function') syncPlayerScreenWakeLock();
  if (typeof syncBottomNavActiveState === 'function') syncBottomNavActiveState();
  if (window.AndroidBridge && window.AndroidBridge.setSystemBarsDarkBackground) {
    try {
      const isNight = document.body && document.body.classList.contains('night');
      window.AndroidBridge.setSystemBarsDarkBackground(!!isNight);
    } catch(e) {}
  }
  if (typeof setDragProgressState === 'function') setDragProgressState(false);
  if (isPureLyrics) closePureLyricsView();
  closePlaylistDrawer();
  if (typeof forceResetViewportScroll === 'function') forceResetViewportScroll();
  if (openedPlayerFromSearch) {
    openedPlayerFromSearch = false;
    // 搜索页始终在底层保持 active，绝不重复触发进入动画；若偶发未激活，则强制无动画瞬间归位
    const searchView = document.getElementById('viewSearchFull');
    if (searchView && !searchView.classList.contains('active')) {
      searchView.style.transition = 'none';
      searchView.classList.add('active');
      searchView.offsetHeight;
      searchView.style.transition = '';
    }
  }
}

function handleHeaderBackClick() {
  if (isPureLyrics) closePureLyricsView();
  else closePlayerFull();
}

function togglePlaylistDrawerExpand() {
  const drawer = document.getElementById('playlistDrawer');
  if (!drawer) return;
  drawer.classList.toggle('is-expanded');
}

let playlistDrawerGestureInited = false;
function initPlaylistDrawerGestures() {
  if (playlistDrawerGestureInited) return;
  const drawer = document.getElementById('playlistDrawer');
  const handleZone = document.getElementById('playlistDrawerHandleZone');
  if (!drawer || !handleZone) return;
  playlistDrawerGestureInited = true;

  let startY = 0;
  let moveY = 0;
  let isTouching = false;

  handleZone.addEventListener('touchstart', (e) => {
    if (!drawer.classList.contains('open')) return;
    const touch = e.touches ? e.touches[0] : e;
    startY = touch.clientY;
    moveY = startY;
    isTouching = true;
  }, { passive: true });

  handleZone.addEventListener('touchmove', (e) => {
    if (!isTouching) return;
    const touch = e.touches ? e.touches[0] : e;
    moveY = touch.clientY;
  }, { passive: true });

  handleZone.addEventListener('touchend', () => {
    if (!isTouching) return;
    isTouching = false;
    const diffY = moveY - startY;
    if (diffY < -32) {
      // 向上滑动 - 展开为全屏档位
      drawer.classList.add('is-expanded');
    } else if (diffY > 32) {
      // 向下滑动
      if (drawer.classList.contains('is-expanded')) {
        drawer.classList.remove('is-expanded');
      } else {
        closePlaylistDrawer();
      }
    }
  }, { passive: true });
}

function openPlaylistDrawer() {
  if (typeof forceResetViewportScroll === 'function') forceResetViewportScroll();
  const drawer = document.getElementById('playlistDrawer');
  const backdrop = document.getElementById('playlistDrawerBackdrop');
  if (drawer) {
    drawer.style.visibility = '';
    renderDrawerList();
    drawer.classList.add('open');
    initPlaylistDrawerGestures();
  }
  if (backdrop) backdrop.classList.add('open');

  // 打开抽屉时仅在抽屉列表容器内部平滑居中定位当前曲目，严禁调用 scrollIntoView 防止外层视口上浮移位
  requestAnimationFrame(() => {
    setTimeout(() => {
      const list = document.getElementById('drawerItemsList');
      if (list) {
        const activeRow = list.querySelector(`.drawer-song-row[data-song-idx="${currentIndex}"], .song-row[data-song-idx="${currentIndex}"]`);
        if (activeRow) {
          const listHeight = list.clientHeight;
          const targetTop = activeRow.offsetTop - (listHeight / 2) + (activeRow.clientHeight / 2);
          list.scrollTo({
            top: Math.max(0, targetTop),
            behavior: 'smooth'
          });
        }
      }
      if (typeof forceResetViewportScroll === 'function') forceResetViewportScroll();
    }, 120);
  });
}

function closePlaylistDrawer() {
  const drawer = document.getElementById('playlistDrawer');
  const backdrop = document.getElementById('playlistDrawerBackdrop');
  if (drawer) {
    drawer.classList.remove('open');
    drawer.classList.remove('is-expanded');
    setTimeout(() => {
      if (!drawer.classList.contains('open')) {
        drawer.style.visibility = 'hidden';
      }
    }, 280);
  }
  if (backdrop) backdrop.classList.remove('open');
  if (typeof forceResetViewportScroll === 'function') forceResetViewportScroll();
}

function expandIslandCard() {}
function collapseIslandCard(e) {
  if (e && e.stopPropagation) e.stopPropagation();
}

/* ================== 通用确认弹窗引擎（对标现代双药丸设计） ================== */
let universalConfirmCallback = null;

function openUniversalConfirm(options, legacyDesc, legacyCb) {
  let title = '', desc = '', confirmText = '确认', isDanger = true, onConfirm = null;
  if (typeof options === 'string') {
    title = options;
    desc = legacyDesc || '';
    onConfirm = legacyCb;
    confirmText = '确认';
    isDanger = true;
  } else if (options && typeof options === 'object') {
    title = options.title || '';
    desc = options.desc || '';
    confirmText = options.confirmText || '确认';
    isDanger = (options.isDanger !== undefined) ? options.isDanger : true;
    onConfirm = options.onConfirm;
  }
  const modal = document.getElementById('universalConfirmModal');
  const titleEl = document.getElementById('universalConfirmTitle');
  const descEl = document.getElementById('universalConfirmDesc');
  const actionBtn = document.getElementById('universalConfirmActionBtn');
  if (!modal || !titleEl || !descEl || !actionBtn) return;

  titleEl.textContent = title;
  descEl.textContent = desc;
  actionBtn.textContent = confirmText;
  actionBtn.className = `modern-pill-btn ${isDanger ? 'modern-pill-danger' : 'modern-pill-primary'}`;

  universalConfirmCallback = onConfirm;
  modal.classList.add('active');
}

function closeUniversalConfirmModal(e) {
  if (e && e.target !== document.getElementById('universalConfirmModal') && !e.target.closest('.modern-pill-cancel')) return;
  const modal = document.getElementById('universalConfirmModal');
  if (modal) modal.classList.remove('active');
  universalConfirmCallback = null;
}

function executeUniversalConfirm() {
  const cb = universalConfirmCallback;
  const modal = document.getElementById('universalConfirmModal');
  if (modal) modal.classList.remove('active');
  universalConfirmCallback = null;
  if (typeof cb === 'function') {
    cb();
  }
}

/* ================= 顶层物理隔离动态点赞特效引擎（对齐 hhznx 动态点赞特效，零重绘白闪） ================= */
function cancelHeartLikeAnim(btn) {
  if (!btn) return;
  if (btn._likeVisTimer) { clearTimeout(btn._likeVisTimer); btn._likeVisTimer = null; }
  if (btn._likeCleanTimer) { clearTimeout(btn._likeCleanTimer); btn._likeCleanTimer = null; }
  if (btn._likeBurst && btn._likeBurst.parentNode) {
    btn._likeBurst.remove();
    btn._likeBurst = null;
  }
  const svg = btn.querySelector('svg');
  if (svg) svg.style.visibility = '';
}

function triggerHeartLikeAnim(btn, opts) {
  if (!btn) return;
  cancelHeartLikeAnim(btn);
  const options = opts || {};
  const svg = btn.querySelector('svg');
  const targetRect = svg ? svg.getBoundingClientRect() : btn.getBoundingClientRect();
  if (!targetRect || targetRect.width <= 0) return;

  const cx = targetRect.left + targetRect.width / 2;
  const cy = targetRect.top + targetRect.height / 2;

  const burst = document.createElement('span');
  burst.className = 'like-spark-burst';
  burst.style.left = `${cx.toFixed(1)}px`;
  burst.style.top = `${cy.toFixed(1)}px`;

  const isSmall = Boolean(options.small);
  const primaryColor = options.color || 'var(--heart-red, #BA3B36)';
  const palette = options.sparks || ['#BA3B36', '#E2A472', '#D97757'];

  if (!options.sparksOnly) {
    const heartGhost = document.createElement('span');
    heartGhost.className = 'like-heart-ghost';
    heartGhost.style.width = `${targetRect.width.toFixed(1)}px`;
    heartGhost.style.height = `${targetRect.height.toFixed(1)}px`;
    heartGhost.style.color = primaryColor;
    if (options.mode === 'clone' && svg) {
      const cloned = svg.cloneNode(true);
      cloned.style.visibility = 'visible';
      cloned.setAttribute('fill', 'currentColor');
      heartGhost.appendChild(cloned);
    } else {
      heartGhost.innerHTML = `<svg viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`;
    }
    burst.appendChild(heartGhost);
  }

  const baseDist = options.baseDist || (isSmall ? 14 : 18);
  const sparks = [
    { angle: -78, dist: 1.05, size: 3.4, color: palette[0], delay: 0 },
    { angle: -22, dist: 0.92, size: 2.6, color: palette[1], delay: 20 },
    { angle: 32,  dist: 1.02, size: 3.2, color: palette[2], delay: 10 },
    { angle: 96,  dist: 0.90, size: 2.5, color: palette[1], delay: 25 },
    { angle: 152, dist: 1.04, size: 3.2, color: palette[0], delay: 8 },
    { angle: 214, dist: 0.94, size: 2.6, color: palette[2], delay: 18 }
  ];
  sparks.forEach(sp => {
    const dot = document.createElement('span');
    dot.className = 'like-spark-dot';
    const rad = (sp.angle * Math.PI) / 180;
    const r = baseDist * sp.dist;
    dot.style.setProperty('--tx', `${(Math.cos(rad) * r).toFixed(1)}px`);
    dot.style.setProperty('--ty', `${(Math.sin(rad) * r).toFixed(1)}px`);
    dot.style.setProperty('--spark-size', `${isSmall ? (sp.size * 0.85).toFixed(1) : sp.size}px`);
    dot.style.setProperty('--spark-color', sp.color);
    dot.style.setProperty('--spark-delay', `${sp.delay}ms`);
    burst.appendChild(dot);
  });

  if (!options.sparksOnly && svg) svg.style.visibility = 'hidden';
  document.body.appendChild(burst);
  btn._likeBurst = burst;

  if (!options.sparksOnly) {
    btn._likeVisTimer = setTimeout(() => {
      if (svg) svg.style.visibility = '';
      btn._likeVisTimer = null;
    }, 430);
  }
  btn._likeCleanTimer = setTimeout(() => {
    if (burst.parentNode) burst.remove();
    if (btn._likeBurst === burst) btn._likeBurst = null;
    btn._likeCleanTimer = null;
  }, 540);
}

function toggleFavCurrent() {
  const song = currentPlaybackQueue[currentIndex];
  if (!song) return;
  toggleSongFav(song.id, document.getElementById('topHeartBtn') || document.getElementById('bottomHeartBtn'));
}

window.toggleSongFavFromNotification = function() {
  toggleFavCurrent();
};

function toggleSongFav(id, triggerBtn, event) {
  if (event && event.stopPropagation) event.stopPropagation();

  let target = ALL_LIBRARY_SONGS.find(s => s.id === id);
  if (!target) {
    const qSong = currentPlaybackQueue.find(s => s.id === id) || (typeof currentSong !== 'undefined' && currentSong && currentSong.id === id ? currentSong : null);
    if (qSong) {
      target = { ...qSong, isFav: false };
      ALL_LIBRARY_SONGS.unshift(target);
    }
  }
  if (!target) return;

  target.isFav = !target.isFav;
  const newFav = target.isFav;

  // 同步当前播放队列中的对应歌曲状态
  const qSong = currentPlaybackQueue.find(s => s.id === id);
  if (qSong) qSong.isFav = newFav;

  // 同步系统「我喜欢的音乐」歌单
  const favAlb = VINYL_ALBUMS.find(a => a.id === 'alb_fav') || VINYL_ALBUMS[1];
  if (favAlb && favAlb.songs) {
    if (newFav) {
      if (!favAlb.songs.some(s => s.id === id)) {
        favAlb.songs.unshift(target);
      }
    } else {
      favAlb.songs = favAlb.songs.filter(s => s.id !== id);
    }
  }

  persistData();

  // 精准局部 DOM 更新：找到所有匹配 data-song-id 的爱心按钮，直接切换状态，绝不重构列表 DOM，彻底根除封面闪烁
  const matchingFavBtns = Array.from(document.querySelectorAll(`.fav-btn[data-song-id="${id}"]`));
  if (triggerBtn && !matchingFavBtns.includes(triggerBtn)) {
    matchingFavBtns.push(triggerBtn);
  }
  matchingFavBtns.forEach(btn => {
    btn.classList.toggle('active', newFav);
    btn.title = newFav ? '已收藏' : '收藏';
    const svg = btn.querySelector('svg');
    if (svg) {
      svg.setAttribute('fill', newFav ? 'currentColor' : 'none');
    }
  });

  if (triggerBtn && triggerBtn.id !== 'bottomHeartBtn' && triggerBtn.id !== 'topHeartBtn') {
    if (newFav) {
      triggerHeartLikeAnim(triggerBtn, { small: true });
    } else {
      cancelHeartLikeAnim(triggerBtn);
    }
  }

  // 若当前正在播放这首歌，同步全屏播放页与底栏/锁屏爱心
  const curPlaying = currentPlaybackQueue[currentIndex] || (typeof currentSong !== 'undefined' ? currentSong : null);
  if (curPlaying && curPlaying.id === id) {
    curPlaying.isFav = newFav;
    const heartBtn = document.getElementById('topHeartBtn') || document.getElementById('bottomHeartBtn');
    if (heartBtn) {
      heartBtn.classList.remove('fav-animating');
      if (heartBtn._favAnimTimer) {
        clearTimeout(heartBtn._favAnimTimer);
        heartBtn._favAnimTimer = null;
      }
      /* 先把 svg 的 transform 锁定在 scale(1)，再移除动画类：
         否则取消收藏时动画 forwards 的中间帧会瞬间跳回基础值，看起来像爱心放大一下 */
      const heartSvg = heartBtn.querySelector('.action-svg');
      if (heartSvg) {
        heartSvg.style.transition = 'none';
        heartSvg.style.transform = 'scale(1)';
        void heartSvg.offsetWidth;
        heartSvg.style.transition = '';
        heartSvg.style.transform = '';
      }
      heartBtn.classList.toggle('unfav', !newFav);
      if (newFav) {
        heartBtn.dataset.animSongId = String(id);
        void heartBtn.offsetWidth;
        heartBtn.classList.add('fav-animating');
        triggerHeartLikeAnim(heartBtn, { sparksOnly: true, baseDist: 22, sparks: ['#FF4D58', '#E2A472', '#BA3B36'] });
        heartBtn._favAnimTimer = setTimeout(() => {
          heartBtn.classList.remove('fav-animating');
          heartBtn._favAnimTimer = null;
        }, 1080);
      } else {
        cancelHeartLikeAnim(heartBtn);
      }
    }
    if (window.AndroidBridge && window.AndroidBridge.updateMediaCardFull) {
      try {
        const curSec = isNativeAudioSupported
          ? (window.AndroidBridge.getNativePosition ? window.AndroidBridge.getNativePosition() : currentSec)
          : ((typeof audioPlayer !== 'undefined' && audioPlayer) ? (audioPlayer.currentTime || 0) : 0);
        window.AndroidBridge.updateMediaCardFull(curPlaying.title || '灵犀音乐', curPlaying.artist || '随心听', curPlaying.cover || '', isPlaying, newFav, curSec, curPlaying.duration || 180);
      } catch(e) {}
    }
  }

  syncCurrentLyricToDesktop();
  /* 本地收藏身份变了，同步推一份到小芸音乐红心，保证两边是同一份「我喜欢的音乐」 */
  if (typeof syncFavToNeteaseQueued === 'function') {
    syncFavToNeteaseQueued(target, newFav, { silent: true });
  }
  toast(newFav ? `已收藏《${target.title}》` : `已取消收藏《${target.title}》`);
}

function updateSongMenuHeader(s) {
  if (!s) return;
  const title = s.title || s.name || '未知曲目';
  const titleEl = document.getElementById('sheetSongTitle');
  if (titleEl) {
    titleEl.textContent = title;
  }
}

function openSongMenu(e, idx) {
  if (e && e.stopPropagation) e.stopPropagation();
  activeMenuIdx = idx;
  window._isSearchResultMenu = false;
  window._isDrawerMenu = false;
  window._isRecommendExternalMenu = false;
  const activeAlb = VINYL_ALBUMS[activeRadioIndex] || VINYL_ALBUMS[0];
  const s = (activeAlb && activeAlb.songs && activeAlb.songs[idx]) ? activeAlb.songs[idx] : ALL_LIBRARY_SONGS[idx];
  currentActionSong = s;
  if (!s) return;
  updateSongMenuHeader(s);
  const isFav = !!(s && (s.isFav || ALL_LIBRARY_SONGS.some(item => (item.id === s.id || (item.title === s.title && item.artist === s.artist)) && item.isFav)));
  const favIconEl = document.getElementById('sheetFavIcon');
  const favTextEl = document.getElementById('sheetFavText');
  if (isFav) {
    if (favIconEl) favIconEl.classList.add('is-favorited');
    if (favTextEl) {
      favTextEl.classList.add('is-favorited');
      favTextEl.textContent = '已收藏歌曲';
    }
  } else {
    if (favIconEl) favIconEl.classList.remove('is-favorited');
    if (favTextEl) {
      favTextEl.classList.remove('is-favorited');
      favTextEl.textContent = '收藏歌曲';
    }
  }
  const isSpecificSubAlbum = (activeRadioIndex > 0 && activeAlb && activeAlb.id !== 'alb_all');
  const deleteTextEl = document.getElementById('sheetDeleteText');
  if (deleteTextEl) deleteTextEl.textContent = isSpecificSubAlbum ? '移出此歌曲' : '删除此歌曲';
  if (typeof syncNeteaseSongMenuRow === 'function') syncNeteaseSongMenuRow();
  document.getElementById('songMenuOverlay').classList.add('active');
}

function openSongMenuById(id, e) {
  if (e && e.stopPropagation) e.stopPropagation();
  window._isSearchResultMenu = false;
  window._isDrawerMenu = true;
  window._isRecommendExternalMenu = false;
  const s = currentPlaybackQueue.find(item => item.id === id) || ALL_LIBRARY_SONGS.find(item => item.id === id);
  if (!s) return;
  currentActionSong = s;
  updateSongMenuHeader(s);
  const isFav = !!(s && (s.isFav || ALL_LIBRARY_SONGS.some(item => (item.id === s.id || (item.title === s.title && item.artist === s.artist)) && item.isFav)));
  const favIconEl = document.getElementById('sheetFavIcon');
  const favTextEl = document.getElementById('sheetFavText');
  if (isFav) {
    if (favIconEl) favIconEl.classList.add('is-favorited');
    if (favTextEl) {
      favTextEl.classList.add('is-favorited');
      favTextEl.textContent = '已收藏歌曲';
    }
  } else {
    if (favIconEl) favIconEl.classList.remove('is-favorited');
    if (favTextEl) {
      favTextEl.classList.remove('is-favorited');
      favTextEl.textContent = '收藏歌曲';
    }
  }
  const deleteTextEl = document.getElementById('sheetDeleteText');
  if (deleteTextEl) deleteTextEl.textContent = '删除此歌曲';
  document.getElementById('songMenuOverlay').classList.add('active');
}

/* 统一歌曲操作抽屉入口（心选唱片机等场景直接传入歌曲对象）
   mode: library 曲库内歌曲 / drawer 播放队列 / recommend 未入库的推荐曲目 */
function openSongMenuForSong(s, e, mode) {
  if (e && e.stopPropagation) e.stopPropagation();
  if (!s) return;
  window._isSearchResultMenu = false;
  window._isDrawerMenu = (mode === 'drawer');
  window._isRecommendExternalMenu = (mode === 'recommend');
  currentActionSong = s;
  updateSongMenuHeader(s);
  const isFav = !!(s.isFav || ALL_LIBRARY_SONGS.some(item => (item.id === s.id || (item.title === s.title && item.artist === s.artist)) && item.isFav));
  const favIconEl = document.getElementById('sheetFavIcon');
  const favTextEl = document.getElementById('sheetFavText');
  if (favIconEl) favIconEl.classList.toggle('is-favorited', isFav);
  if (favTextEl) {
    favTextEl.classList.toggle('is-favorited', isFav);
    favTextEl.textContent = isFav ? '已收藏歌曲' : '收藏歌曲';
  }
  const deleteTextEl = document.getElementById('sheetDeleteText');
  if (deleteTextEl) {
    deleteTextEl.textContent = '删除此歌曲';
  }
  document.getElementById('songMenuOverlay').classList.add('active');
}

function closeSongMenu() { document.getElementById('songMenuOverlay').classList.remove('active'); }

/* 播控区底部三点：唤起当前播放歌曲的操作菜单 */
function openPlayingSongMenu(e) {
  if (e && e.stopPropagation) e.stopPropagation();
  const s = currentPlaybackQueue[currentIndex];
  if (!s) { if (typeof toast === 'function') toast('当前没有播放中的歌曲'); return; }
  openSongMenuForSong(s, e, 'drawer');
}

function removeSongFromQueueByIndex(idx, e) {
  if (e && e.stopPropagation) e.stopPropagation();
  if (idx < 0 || idx >= currentPlaybackQueue.length) return;
  const s = currentPlaybackQueue[idx];
  if (!s) return;

  // 已存入曲库的歌曲：这里直接走彻底删除，不再只把它挪出队列
  const inLibrary = ALL_LIBRARY_SONGS.some(item => isMatchingSongForDelete(item, s.id, s));
  if (inLibrary) {
    openUniversalConfirm({
      title: '删除歌曲',
      desc: `确定要将《${s.title}》从曲库中彻底删除吗？删除后会同步从所有歌单和当前播放队列移除。`,
      confirmText: '删除',
      isDanger: true,
      onConfirm: () => {
        deleteSong(s.id, null, -1, s);
      }
    });
    return;
  }

  // 未存入曲库的推荐或搜索曲目，只能从当前队列移除
  currentPlaybackQueue.splice(idx, 1);
  if (currentPlaybackQueue.length === 0) {
    currentIndex = 0;
    if (isNativeAudioSupported && window.AndroidBridge && window.AndroidBridge.pauseNativeAudio) {
      window.AndroidBridge.pauseNativeAudio();
    } else if (audioPlayer) {
      audioPlayer.pause();
    }
    isPlaying = false;
    if (typeof stopPlaybackLoop === 'function') stopPlaybackLoop();
  } else if (idx === currentIndex) {
    if (currentIndex >= currentPlaybackQueue.length) {
      currentIndex = 0;
    }
    if (typeof playSongAtQueue === 'function') {
      playSongAtQueue(currentIndex);
    }
  } else if (idx < currentIndex) {
    currentIndex--;
  }
  renderDrawerList();
  if (typeof updateUI === 'function') updateUI();
  toast(`《${s.title}》未存入曲库，已从播放队列移除`);
}
window.removeSongFromQueueByIndex = removeSongFromQueueByIndex;

function triggerSheetAction(action) {
  const s = currentActionSong;
  closeSongMenu();
  if (!s) return;

  if (action === 'delete') {
    if (window._isDrawerMenu) {
      const inLibrary = ALL_LIBRARY_SONGS.some(item => isMatchingSongForDelete(item, s.id, s));
      if (!inLibrary) {
        // 未存入曲库的推荐或搜索曲目，只能从当前播放队列移除
        const qIdx = currentPlaybackQueue.findIndex(item => item.id === s.id);
        if (qIdx !== -1) {
          currentPlaybackQueue.splice(qIdx, 1);
          if (currentIndex >= currentPlaybackQueue.length) {
            currentIndex = Math.max(0, currentPlaybackQueue.length - 1);
          }
          renderDrawerList();
          toast(`《${s.title}》未存入曲库，已从播放队列移除`);
        }
        return;
      }
      openUniversalConfirm({
        title: '删除歌曲',
        desc: `确定要将《${s.title}》从曲库中彻底删除吗？删除后会同步从所有歌单和当前播放队列移除。`,
        confirmText: '删除',
        isDanger: true,
        onConfirm: () => {
          deleteSong(s.id, null, -1, s);
        }
      });
      return;
    }

    if (window._isRecommendExternalMenu) {
      toast('该曲目尚未存入本地曲库，无需删除');
      return;
    }

    if (window._isSearchResultMenu) {
      toast('搜索结果未保存在本地，无需删除');
      return;
    }

    const currentAlb = VINYL_ALBUMS[activeRadioIndex];
    const isSpecificSubAlbum = (activeRadioIndex > 0 && currentAlb && currentAlb.id !== 'alb_all');
    const capturedAlbumId = isSpecificSubAlbum ? currentAlb.id : null;
    const capturedMenuIdx = (typeof activeMenuIdx === 'number') ? activeMenuIdx : -1;

    const descText = isSpecificSubAlbum
      ? `确定要将《${s.title}》从「${currentAlb.title}」歌单中移出吗？（全部歌曲中仍将保留）`
      : `确定要将《${s.title}》从曲库中彻底删除吗？此操作将同步从所有歌单中清理。`;

    openUniversalConfirm({
      title: isSpecificSubAlbum ? '移出歌单' : '删除歌曲',
      desc: descText,
      confirmText: isSpecificSubAlbum ? '移出' : '删除',
      isDanger: true,
      onConfirm: () => {
        deleteSong(s.id, capturedAlbumId, capturedMenuIdx, s);
      }
    });
    return;
  }

  if (action === 'playlist') {
    if (!ALL_LIBRARY_SONGS.some(item => item.id === s.id)) {
      ALL_LIBRARY_SONGS.unshift(s);
      persistData();
    }
    ensureSongCover(s);
    openChoosePlaylistModal();
    return;
  }

  if (action === 'fav') {
    const favAlb = VINYL_ALBUMS.find(a => a.id === 'alb_fav') || VINYL_ALBUMS[1];
    const alreadyInLib = ALL_LIBRARY_SONGS.some(item => item.id === s.id);
    if (!alreadyInLib) {
      s.isFav = true;
      ALL_LIBRARY_SONGS.unshift(s);
      if (favAlb && !favAlb.songs.some(item => item.id === s.id)) {
        favAlb.songs.unshift(s);
      }
      ensureSongCover(s);
      persistData();
      renderSongList();
      updateUI();
      syncCurrentLyricToDesktop();
      toast(`已收藏《${s.title}》`);
      /* 这条路径没走 toggleSongFav，单独补一次云端同步 */
      if (typeof syncFavToNeteaseQueued === 'function') {
        syncFavToNeteaseQueued(s, true, { silent: true });
      }
    } else {
      toggleSongFav(s.id);
      ensureSongCover(s);
    }
    return;
  }

  if (action === 'dislike') {
    if (window.lingxiTaste && typeof lingxiTaste.markDislike === 'function') {
      lingxiTaste.markDislike(s);
      toast('已减少这类推荐');
    } else {
      toast('当前暂不支持口味调整');
    }
    return;
  }

  if (action === 'share') {
    shareSong(s);
    return;
  }

  if (action === 'next') {
    currentPlaybackQueue.splice(currentIndex + 1, 0, s);
    renderDrawerList();
    toast(`《${s.title}》已插播至下一首`);
    return;
  }

  if (action === 'download') {
    downloadSongFile(s);
    return;
  }

  if (action === 'ringtone') {
    openChooseRingtoneModal(s);
    return;
  }

  if (action === 'extract_cover') {
    openCoverPreviewModal(s);
    return;
  }

  if (action === 'switch_source') {
    if (s.isLocal) {
      toast('本地歌曲无需切换在线音源');
      return;
    }
    const curPlayingSong = currentPlaybackQueue[currentIndex];
    if (!curPlayingSong || curPlayingSong.id !== s.id) {
      const qIdx = currentPlaybackQueue.findIndex(item => item.id === s.id);
      if (qIdx !== -1) {
        playSongAtQueue(qIdx);
      } else {
        currentPlaybackQueue.splice(currentIndex + 1, 0, s);
        playSongAtQueue(currentIndex + 1);
      }
    }
    openSourceSwitchModal();
    return;
  }
}

function openChooseRingtoneModal(song) {
  const modal = document.getElementById('chooseRingtoneModal');
  const titleEl = document.getElementById('chooseRingtoneSongTitle');
  if (titleEl && song) {
    titleEl.textContent = `设为系统铃声 - 《${song.title}》`;
  }
  if (modal) modal.classList.add('active');
}

function closeChooseRingtoneModal(e) {
  if (!e || e.target === e.currentTarget || (e.target && e.target.classList && e.target.classList.contains('choose-playlist-modal'))) {
    const modal = document.getElementById('chooseRingtoneModal');
    if (modal) modal.classList.remove('active');
  }
}

async function confirmSetRingtone(type) {
  const s = currentActionSong;
  closeChooseRingtoneModal();
  if (!s) return;

  if (!window.AndroidBridge || !window.AndroidBridge.setAsRingtone) {
    toast('当前为网页环境，请在 Android 手机客户端中使用设为铃声功能');
    return;
  }

  toast(`正在准备音频并配置系统铃声...`);

  let audioUrl = s.fileUrl || '';
  const onlineId = s.onlineId || (s.id && s.id.startsWith('online_') ? s.id.replace('online_', '') : null);

  if (onlineId) {
    try {
      const source = s.source || 'netease';
      if (typeof resolveAudioUrlViaSources === 'function') {
        const resolved = await resolveAudioUrlViaSources(onlineId, source, currentAudioQuality, true);
        if (resolved) audioUrl = resolved;
      }
    } catch(e) {
      console.warn("Resolve audio URL for ringtone failed, trying fallback", e);
    }
  }

  if (!audioUrl) {
    toast(`未能获取《${s.title}》的真实音频地址`);
    return;
  }

  window.AndroidBridge.setAsRingtone(audioUrl, s.title, s.artist || '未知歌手', type);
}

async function downloadSongFile(song) {
  if (!song) return;
  if (!song.fileUrl) {
    toast(`《${song.title}》为系统演示曲目，无实际音频源，请搜索网络歌曲下载`);
    return;
  }

  const safeTitle = (song.title || '未知歌曲').replace(/[\\/:*?"<>|]/g, '_');
  const safeArtist = (song.artist || '未知歌手').replace(/[\\/:*?"<>|]/g, '_');
  const filename = `${safeArtist} - ${safeTitle}.mp3`;

  toast(`正在下载《${song.title}》...`);
  if (typeof recordMineDownloadHistory === 'function') {
    recordMineDownloadHistory(song);
  }

  // 1. 获取真实支持 CORS 的 CDN 链接
  let downloadUrl = song.fileUrl;
  const onlineId = song.onlineId || (song.id && song.id.startsWith('online_') ? song.id.replace('online_', '') : null);

  if (onlineId) {
    try {
      const source = song.source || 'netease';
      let resolved = '';
      /* 下载优先要真实 CDN 直链（官方接口给的就是成品 mp3），拿不到再退回 Meting 302 */
      if (source === 'netease' && typeof resolveNeteaseOfficialAudioUrl === 'function') {
        resolved = await resolveNeteaseOfficialAudioUrl(onlineId, currentAudioQuality);
      }
      if (!resolved && typeof resolveAudioUrlViaSources === 'function') {
        resolved = await resolveAudioUrlViaSources(onlineId, source, currentAudioQuality, true);
      }
      if (resolved) downloadUrl = resolved;
    } catch(e) {
      console.warn("Resolve CDN URL for download failed, trying direct", e);
    }
  }

  // 2. Android App 原生系统下载通道（直接存入手机「下载 (Download)」目录与媒体库）
  if (window.AndroidBridge && window.AndroidBridge.downloadFile) {
    window.AndroidBridge.downloadFile(downloadUrl, filename);
    return;
  }

  // 3. 浏览器环境下的 Blob 下载尝试
  try {
    const res = await fetch(downloadUrl);
    if (!res.ok) throw new Error(`HTTP status ${res.status}`);
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    }, 2000);

    toast(`《${song.title}》已下载完成`);
    return;
  } catch(e) {
    console.warn("Direct blob download failed, falling back to hidden iframe", e);
  }

  // 3. 安全后备下载方式：采用隐藏 iframe 下载，杜绝 a.target = '_blank' 导致整页跳转为黑屏播放器！
  try {
    const ifr = document.createElement('iframe');
    ifr.style.display = 'none';
    ifr.src = downloadUrl;
    document.body.appendChild(ifr);
    setTimeout(() => {
      document.body.removeChild(ifr);
    }, 4000);
    toast(`已发起《${song.title}》下载`);
  } catch(err) {
    toast(`下载受限，请检查网络权限`);
  }
}

function exportCurrentPlaylistJson() {
  const alb = VINYL_ALBUMS[activeRadioIndex];
  if (!alb) return;
  const songsToExport = (alb.songs || []).map(s => ({
    id: s.id,
    onlineId: s.onlineId || undefined,
    source: s.source || undefined,
    title: s.title,
    artist: s.artist,
    album: s.album || '',
    duration: s.duration || 240,
    fileUrl: s.fileUrl || '',
    cover: s.cover || '',
    isFav: !!s.isFav
  }));

  const exportData = {
    app: 'YYRC灵犀音乐',
    version: '3.2',
    exportedAt: new Date().toISOString(),
    playlist: {
      id: alb.id,
      title: alb.title,
      author: alb.author || '灵犀音乐',
      desc: alb.desc || '',
      customCover: alb.customCover || '',
      songs: songsToExport
    }
  };

  const jsonStr = JSON.stringify(exportData, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (alb.title || '歌单').replace(/[\\/:*?"<>|]/g, '_');
  a.href = url;
  a.download = `歌单_${safeName}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  toast(`已导出歌单「${alb.title}」为 JSON 文件`);
}

const shareCurrentPlaylist = exportCurrentPlaylistJson;

function setPlaylistImportActiveField(el) {
  const modal = document.getElementById('playlistImportModal');
  if (!modal) return;
  modal.querySelectorAll('.claude-input-card, .claude-textarea-card').forEach(node => {
    node.classList.remove('is-active-field');
  });
  if (el) el.classList.add('is-active-field');
}

function openPlaylistImportDialog() {
  const modal = document.getElementById('playlistImportModal');
  if (!modal) return;
  const card = document.getElementById('playlistImportSheetCard');
  if (card) card.classList.remove('is-expanded');
  const nameInput = document.getElementById('importPlaylistNameInput');
  const descInput = document.getElementById('importPlaylistDescInput');
  const visibilitySelect = document.getElementById('importPlaylistVisibilitySelect');
  const textInput = document.getElementById('importPlaylistTextInput');
  if (nameInput) nameInput.value = '';
  if (descInput) descInput.value = '';
  if (visibilitySelect) visibilitySelect.value = 'public';
  if (typeof syncCustomSelectUI === 'function') syncCustomSelectUI('importPlaylistVisibilitySelect', 'public');
  if (textInput) textInput.value = '';
  setPlaylistImportActiveField(nameInput);
  updatePlaylistImportBtnState();
  modal.classList.add('active');
  if (nameInput) {
    setTimeout(() => nameInput.focus(), 160);
  }
}

function closePlaylistImportModal(e) {
  if (e && e.target !== document.getElementById('playlistImportModal') && !e.target.closest('.modern-pill-cancel') && !e.target.closest('.sheet-close-x')) return;
  const modal = document.getElementById('playlistImportModal');
  const card = document.getElementById('playlistImportSheetCard');
  if (card) card.classList.remove('is-expanded');
  if (modal) modal.classList.remove('active');
}

function togglePlaylistImportSheetExpand() {
  const card = document.getElementById('playlistImportSheetCard');
  if (card) card.classList.toggle('is-expanded');
}

function updatePlaylistImportBtnState() {
  const textInput = document.getElementById('importPlaylistTextInput');
  const btn = document.getElementById('playlistImportSubmitBtn');
  if (!btn) return;
  const hasText = !!(textInput && textInput.value.trim().length > 0);
  btn.classList.toggle('modified', hasText);
}

function executeTextPlaylistImport() {
  const nameInput = document.getElementById('importPlaylistNameInput');
  const descInput = document.getElementById('importPlaylistDescInput');
  const visibilitySelect = document.getElementById('importPlaylistVisibilitySelect');
  const textInput = document.getElementById('importPlaylistTextInput');
  const playlistName = (nameInput && nameInput.value.trim()) || `外部导入歌单 (${new Date().getMonth() + 1}月${new Date().getDate()}日)`;
  const playlistDesc = (descInput && descInput.value.trim()) || '';
  const isPrivate = !!(visibilitySelect && visibilitySelect.value === 'private');
  const rawText = (textInput && textInput.value.trim()) || '';

  if (!rawText) {
    toast('请先粘贴歌单文本');
    return;
  }

  const lines = rawText.split('\n');
  const songs = [];

  lines.forEach(line => {
    line = line.trim();
    if (!line) return;
    if (/^https?:\/\/\S+$/i.test(line)) return;

    // 剥离行内包含的 URL 链接
    line = line.replace(/https?:\/\/\S+/gi, '').trim();

    // 剥离各音乐平台常见分享套话。正则必须保留各平台的真实名称，
    // 因为这里匹配的是用户从对应 App 复制出来的原文（改成别名会导致导入失效）。
    line = line.replace(/(?:来自@?酷狗概念版|来自@?酷狗音乐|来自@?网易云音乐|来自@?QQ音乐|【来自酷狗音乐】|复制整段话打开酷狗[^）\)]*|完整版点击链接试听[:：]?|分享单曲[:：]?|分享歌单[:：]?|网页链接[:：]?|点击链接[^)]*|链接[:：]?)/gi, '').trim();
    line = line.replace(/[（\(][^）\)]*来自@[^）\)]*[）\)]/gi, '').trim();
    line = line.replace(/[（\(]@?[酷网Q][^）\)]*[）\)]/gi, '').trim();

    // 去除开头的序号 (例如 "1. ", "01、", "1 - ")
    let clean = line.replace(/^\d+[\.、\s\-]+/, '').trim();
    if (!clean) return;

    let title = '';
    let artist = '未知歌手';

    // 提取书名号中的歌名 《xxx》
    const bookMatch = clean.match(/《([^》]+)》/);
    if (bookMatch) {
      title = bookMatch[1].trim();
      let rest = clean.replace(/《[^》]+》/, '').replace(/^[-—/\s]+|[-—/\s]+$/g, '').trim();
      const sharePrefix = rest.match(/分享(.+?)的单曲/);
      if (sharePrefix) {
        artist = sharePrefix[1].trim();
      } else if (rest) {
        artist = rest;
      }
    } else if (clean.includes(' - ')) {
      const parts = clean.split(' - ');
      title = parts[0].trim();
      artist = parts.slice(1).join(' - ').trim();
    } else if (clean.includes(' — ')) {
      const parts = clean.split(' — ');
      title = parts[0].trim();
      artist = parts.slice(1).join(' — ').trim();
    } else if (/\s{2,}/.test(clean)) {
      const parts = clean.split(/\s{2,}/);
      title = parts[0].trim();
      artist = parts.slice(1).join(' ').trim();
    } else if (clean.includes('/')) {
      const parts = clean.split('/');
      title = parts[0].trim();
      artist = parts.slice(1).join('/').trim();
    } else {
      title = clean;
    }

    if (title) {
      title = title.replace(/[《》]/g, '').trim();
      artist = artist ? artist.replace(/[《》()（）]/g, '').replace(/链接[:：]?/g, '').trim() : '未知歌手';
      if (!artist) artist = '未知歌手';

      songs.push({
        id: 'txt_import_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
        title: title,
        artist: artist,
        duration: 210,
        isFav: false
      });
    }
  });

  if (!songs.length) {
    toast('未能识别出有效的歌曲内容，请检查文本格式');
    return;
  }

  const newAlbum = {
    id: 'alb_import_' + Date.now(),
    title: playlistName,
    author: '外部导入',
    desc: playlistDesc,
    isPrivate: isPrivate,
    sub: playlistDesc || `${songs.length}首好歌 - 点击进入`,
    hasRose: false,
    songs: songs
  };

  VINYL_ALBUMS.push(newAlbum);

  songs.forEach(track => {
    const exists = ALL_LIBRARY_SONGS.some(s => s.id === track.id || (s.title === track.title && s.artist === track.artist));
    if (!exists) {
      ALL_LIBRARY_SONGS.push(track);
    }
  });

  persistData();
  renderVinylDiscs();
  renderSongList();
  renderDrawerList();
  if (typeof renderPlaylistSquareContent === 'function') renderPlaylistSquareContent();

  const newIndex = VINYL_ALBUMS.length - 1;
  scrollVinylToAlbum(newIndex, true);
  closePlaylistImportModal();
  toast(`已成功导入歌单「${playlistName}」，共 ${songs.length} 首歌`);
  openPlaylistDetail(newIndex);
}

async function resolveAndPlayOnlineSong(song, isRetry = false, resumeSec = 0) {
  if (!song) return;
  if (!isRetry) {
    toast(`正在获取《${song.title}》播放源...`);
  }
  keepBackgroundAlive();
  try {
    let audioUrl = '';
    let targetOnlineId = song.onlineId;
    let targetSource = song.source || 'netease';

    // 1. 如果已有 onlineId，统一走多音源容灾解析（与搜索页、预取共用同一套逻辑）
    if (targetOnlineId) {
      const allowTrial = (typeof isAutoTrialFallbackEnabled === 'function') ? isAutoTrialFallbackEnabled() : true;
      if (typeof resolveAudioUrlViaSources === 'function') {
        audioUrl = await resolveAudioUrlViaSources(targetOnlineId, targetSource, currentAudioQuality, allowTrial);
      }
      if (!audioUrl) {
        audioUrl = buildMetingAudioUrl(targetSource, targetOnlineId);
      }
    }

    // 2. 仅当直连解析彻底失败时，才执行多源全网检索匹配（小秋/小芸/小枸跨平台互备）。
    //    关键修复：绝不因网络抖动重试就盲目跨源换候选！候选必须通过伴奏黑名单与时长对齐双重校验，
    //    否则宁可继续使用原曲直连地址，坚决拒绝随机匹配到伴奏版并永久污染曲库元数据。
    if (!audioUrl) {
      const query = `${song.title} ${song.artist !== '未知歌手' ? song.artist : ''}`.trim();
      try {
        const matches = await requestOnlineSearch(query, 8, 1, true, isRetry ? 'tencent' : '');
        const excludeKeys = new Set([`${targetSource || 'netease'}_${targetOnlineId || ''}`]);
        const candidate = pickBestAudioCandidate(matches, song.duration > 0 ? song.duration : 0, excludeKeys, isDeliberateSpecialVersion(song));
        if (candidate) {
          const candId = candidate.url_id || candidate.id;
          const candSource = candidate.source || 'netease';
          let candAudioUrl = '';
          const allowTrialCand = (typeof isAutoTrialFallbackEnabled === 'function') ? isAutoTrialFallbackEnabled() : true;
          if (typeof resolveAudioUrlViaSources === 'function') {
            try {
              candAudioUrl = await resolveAudioUrlViaSources(candId, candSource, currentAudioQuality, allowTrialCand);
            } catch(e) {}
          }
          if (!candAudioUrl && candSource !== 'kuwo') {
            candAudioUrl = buildMetingAudioUrl(candSource, candId);
          }
          if (candAudioUrl) {
            audioUrl = candAudioUrl;
            targetOnlineId = candId;
            targetSource = candSource;
            song.onlineId = targetOnlineId;
            song.source = targetSource;
            if (candidate.cover && !song.cover) song.cover = candidate.cover;
          }
        }
      } catch(e) {
        console.warn("在线检索匹配失败:", e);
      }
    }

    if (!audioUrl) {
      if (currentPlaybackQueue.length > 1) {
        toast(`《${song.title}》暂未获取到可用音源，自动播放下一首...`);
        setTimeout(() => playNext(), 1200);
      } else {
        toast(`《${song.title}》暂未获取到可用音源`);
        isPlaying = false;
        updateUI();
      }
      return;
    }

    // 3. 记录有效播放地址与获取时间戳
    song.fileUrl = audioUrl;
    song.urlFetchedAt = Date.now();
    persistData();

    // 4. 封面联动补全（歌词统一由 loadBestAvailableLyric 全权调度，严禁此处偷跑小芸音乐长句覆盖 QRC）
    if (isLowResCoverUrl(song.cover) && typeof ensureSongCover === 'function') {
      ensureSongCover(song);
    }

    // 5. 播放音频流
    stopPlaybackLoop();
    keepBackgroundAlive();
    const startSeek = (typeof resumeSec === 'number' && resumeSec > 0) ? resumeSec : 0;
    if (isNativeAudioSupported) {
      if (audioPlayer && !audioPlayer.paused) {
        try { audioPlayer.pause(); } catch(e) {}
      }
      window.AndroidBridge.playNativeAudio(audioUrl, startSeek);
      isPlaying = true;
      if (startSeek > 0) {
        currentSec = startSeek;
        syncProgress();
        updateLyricProgressSmooth();
      }
      songRetryCounts[song.id] = 0;
      updateUI();
    } else {
      audioPlayer.src = audioUrl;
      audioPlayer.load();
      audioPlayer.currentTime = startSeek;
      const playPromise = audioPlayer.play();
      if (playPromise !== undefined) {
        playPromise.then(() => {
          isPlaying = true;
          if (startSeek > 0) {
            currentSec = startSeek;
            syncProgress();
            updateLyricProgressSmooth();
          }
          songRetryCounts[song.id] = 0;
          updateUI();
        }).catch(err => {
          console.warn("Autoplay block or user interaction required:", err);
        });
      }
    }

    updateMediaSession(song);
    updateUI();
  } catch(err) {
    console.warn("Online resolve failed:", err);
    if (currentPlaybackQueue.length > 1) {
      toast(`《${song.title}》网络流解析异常，自动播放下一首...`);
      setTimeout(() => playNext(), 1200);
    } else {
      toast(`《${song.title}》网络流解析异常，可在设置中更换接口`);
      isPlaying = false;
      updateUI();
    }
  }
}

// 自动拦截试听片段并跨平台检索全长无损版本（小秋音乐/小枸备用源）
async function tryResolveAlternativeFullTrack(song) {
  if (!song || song.isLocal) return;
  toast(`检测到《${song.title}》为试听片段，正在跨平台匹配全长完整版...`);

  const currentSrc = song.source || 'netease';
  const alternativeServers = ['tencent', 'kugou', 'netease'].filter(s => s !== currentSrc);
  const query = `${song.title} ${song.artist !== '未知歌手' ? song.artist : ''}`.trim();

  for (const altServer of alternativeServers) {
    try {
      const list = await requestOnlineSearch(query, 10, 1, true, altServer);
      if (!Array.isArray(list) || list.length === 0) continue;

      // 严格双重校验：伴奏黑名单 + 时长对齐优选，绝不把伴奏版误当全长完整版
      // （歌名本身即伴奏等特殊版本时放行同类候选，尊重用户主动点播意图）
      const excludeKeys = new Set([`${currentSrc}_${song.onlineId || ''}`]);
      const candidate = pickBestAudioCandidate(list, song.duration > 0 ? song.duration : 0, excludeKeys, isDeliberateSpecialVersion(song));

      if (!candidate) continue;

      const altId = candidate.url_id || candidate.id;
      if (!altId || altId === song.onlineId) continue;

      let altAudioUrl = '';
      if (typeof resolveAudioUrlViaSources === 'function') {
        try {
          altAudioUrl = await resolveAudioUrlViaSources(altId, altServer, currentAudioQuality, false);
        } catch(e) {}
      }
      if (!altAudioUrl) {
        altAudioUrl = buildMetingAudioUrl(altServer, altId);
      }

      song.onlineId = altId;
      song.source = altServer;
      song.fileUrl = altAudioUrl;
      song.urlFetchedAt = Date.now();
      song._switchedToFull = true;
      if (candidate.cover && !song.cover) song.cover = candidate.cover;
      persistData();

      // 关键防抖：如果当前曲目已经有歌词在播放，切音源时保留歌词，绝不重拉重刷导致闪现“暂无歌词”！
      const alreadyHasLyrics = (song.lrc && song.lrc.includes('[')) ||
        (LYRICS_DATA && LYRICS_DATA.length > 0 && !LYRICS_DATA[0].text.includes('暂无同步歌词'));
      if (!alreadyHasLyrics) {
        loadBestAvailableLyric(song);
      }

      const curSec = (typeof currentSec === 'number' && currentSec > 0 && currentSec < 35) ? currentSec : 0;
      if (isNativeAudioSupported) {
        if (audioPlayer && !audioPlayer.paused) {
          try { audioPlayer.pause(); } catch(e) {}
        }
        keepBackgroundAlive();
        window.AndroidBridge.playNativeAudio(altAudioUrl, curSec);
        isPlaying = true;
        updateUI();
      } else {
        audioPlayer.src = altAudioUrl;
        audioPlayer.load();
        audioPlayer.currentTime = curSec;
        audioPlayer.play().catch(e => console.warn("Alt track play failed", e));
      }
      toast(`已成功为《${song.title}》切换至跨平台完整版`);
      return;
    } catch(err) {
      console.warn("Alternative track search failed for", altServer, err);
    }
  }

  toast(`《${song.title}》各平台均为试听片段，自动播放下一首...`);
  setTimeout(() => playNext(), 1500);
}

/* ================== 手动切换音源（用户听到伴奏版或劣质音源时一键自救） ================== */
let isManualSourceSwitching = false;

function openSourceSwitchModal() {
  const overlay = document.getElementById('sourceSwitchModal');
  if (!overlay) return;
  const song = currentPlaybackQueue[currentIndex];
  if (!song || song.isLocal) {
    toast('本地歌曲无需切换在线音源');
    return;
  }
  const curSource = song.source || 'netease';
  ['auto', 'netease', 'tencent', 'kugou', 'kuwo'].forEach(key => {
    const row = document.getElementById(`sourceOpt_${key}`);
    if (row) row.classList.toggle('selected', key === curSource);
  });
  const songTitleEl = document.getElementById('sourceSwitchSongTitle');
  if (songTitleEl) songTitleEl.textContent = `《${song.title}》当前音源：${SOURCE_DISPLAY_NAMES[curSource] || '小芸音乐'}`;
  overlay.classList.add('active');
}

function closeSourceSwitchModal(e) {
  if (!e || e.target === e.currentTarget) {
    const el = document.getElementById('sourceSwitchModal');
    if (el) {
      el.classList.remove('active');
      el.querySelectorAll('.m3-ripple-ink').forEach(r => r.remove());
    }
  }
}

function selectManualSource(sourceKey, rowEl) {
  closeSourceSwitchModal();
  document.querySelectorAll('#sourceSwitchModal .color-option-row').forEach(r => r.classList.remove('selected'));
  if (rowEl) rowEl.classList.add('selected');
  manualSwitchSongSource(sourceKey);
}

/* 手动按指定平台重新解析当前曲目：严格过滤伴奏劣质版本，保留播放进度与已加载歌词 */
async function manualSwitchSongSource(sourceKey) {
  const song = currentPlaybackQueue[currentIndex];
  if (!song || song.isLocal || !song.title) return;
  if (isManualSourceSwitching) {
    toast('正在切换音源，请稍候');
    return;
  }
  isManualSourceSwitching = true;
  const prevSource = song.source || 'netease';
  try {
    const targetName = SOURCE_DISPLAY_NAMES[sourceKey] || '更优';
    toast(`正在为《${song.title}》检索${targetName}音源...`);

    const query = `${song.title} ${song.artist && song.artist !== '未知歌手' ? song.artist : ''}`.trim();
    const matches = await requestOnlineSearch(query, 10, 1, true, sourceKey === 'auto' ? '' : sourceKey, sourceKey !== 'auto');
    /* 明确指定平台时只接受该平台自己的候选，绝不拿小芸音乐的结果冒充已切换 */
    const platformPool = (sourceKey === 'auto')
      ? matches
      : (matches || []).filter(m => (m.source || 'netease') === sourceKey);
    const freePool = platformPool.filter(m => !m.isPaid);
    const excludeKeys = new Set([`${song.source || 'netease'}_${song.onlineId || ''}`]);
    /* 付费曲目走民间后端也常常能取到完整音源，所以先排免费曲，再允许付费曲兜底 */
    const candidate = pickBestAudioCandidate(freePool.length ? freePool : platformPool, song.duration > 0 ? song.duration : 0, excludeKeys, isDeliberateSpecialVersion(song));

    if (!candidate) {
      toast(`《${song.title}》在${targetName}暂无可用音源，已保持原音源`);
      return;
    }

    const candId = candidate.url_id || candidate.id;
    const candSource = candidate.source || 'netease';
    /* 换源兜底需要曲名 / 歌手 / 时长做匹配，检索没写缓存时这里补一份 */
    const candMeta = { name: candidate.name || '', singer: candidate.artist || '', interval: Number(candidate.duration) || 0 };
    if (candSource === 'tencent' && typeof TENCENT_SONG_META_CACHE !== 'undefined') {
      if (!TENCENT_SONG_META_CACHE[String(candId)]) TENCENT_SONG_META_CACHE[String(candId)] = candMeta;
    }
    if (candSource === 'kugou' && typeof KUGOU_SONG_META_CACHE !== 'undefined') {
      if (!KUGOU_SONG_META_CACHE[String(candId)]) KUGOU_SONG_META_CACHE[String(candId)] = candMeta;
    }
    if (candSource === 'kuwo' && typeof KUWO_SONG_META_CACHE !== 'undefined') {
      if (!KUWO_SONG_META_CACHE[String(candId)]) KUWO_SONG_META_CACHE[String(candId)] = candMeta;
    }
    let candAudioUrl = '';
    if (typeof resolveAudioUrlViaSources === 'function') {
      try {
        candAudioUrl = await resolveAudioUrlViaSources(candId, candSource, currentAudioQuality, true);
      } catch(e) {}
    }
    if (!candAudioUrl) {
      /* 小秋 / 小枸 不再回落到 meting 空地址，直接如实告知该平台拿不到可播放流 */
      if (candSource === 'tencent' || candSource === 'kugou' || candSource === 'kuwo') {
        toast(`《${song.title}》在${SOURCE_DISPLAY_NAMES[candSource]}暂无免费可播放音源，已保持原音源`);
        return;
      }
      candAudioUrl = buildMetingAudioUrl(candSource, candId);
    }

    // 若新版本总时长短于当前进度，则从头播放，避免 seek 越界异常
    let resumeSec = (typeof currentSec === 'number' && currentSec > 3) ? currentSec : 0;
    const newDur = Number(candidate.duration) || 0;
    if (newDur > 0 && resumeSec > newDur - 3) {
      resumeSec = 0;
    }

    song.onlineId = String(candId);
    song.source = candSource;
    song.fileUrl = candAudioUrl;
    song.urlFetchedAt = Date.now();
    song._switchedToFull = false;
    if (newDur > 0) song.duration = Math.floor(newDur);
    if (candidate.cover && !song.cover) song.cover = candidate.cover;
    persistData();

    // 关键防抖：已加载歌词绝不重拉重刷，换源仅替换音频流
    stopPlaybackLoop();
    keepBackgroundAlive();
    if (isNativeAudioSupported) {
      if (audioPlayer && !audioPlayer.paused) {
        try { audioPlayer.pause(); } catch(e) {}
      }
      keepBackgroundAlive();
      window.AndroidBridge.playNativeAudio(candAudioUrl, resumeSec);
      isPlaying = true;
      if (resumeSec > 0) {
        currentSec = resumeSec;
        syncProgress();
        updateLyricProgressSmooth();
      }
      songRetryCounts[song.id] = 0;
    } else {
      audioPlayer.src = candAudioUrl;
      audioPlayer.load();
      audioPlayer.currentTime = resumeSec;
      audioPlayer.play().catch(e => console.warn("Manual switch play failed", e));
      isPlaying = true;
      if (resumeSec > 0) {
        currentSec = resumeSec;
        syncProgress();
        updateLyricProgressSmooth();
      }
      songRetryCounts[song.id] = 0;
    }

    updateMediaSession(song);
    updateUI();
    /* 换源后舞台高度可能因封面、时长、文案变化而重排，重算留白并让当前行回到正中 */
    if (typeof isPureLyrics !== 'undefined' && isPureLyrics) {
      if (typeof syncPureLyricsPadding === 'function') syncPureLyricsPadding();
      if (typeof scrollActiveLyricToCenter === 'function') setTimeout(() => scrollActiveLyricToCenter(), 50);
    }
    toast(`已切换至 ${SOURCE_DISPLAY_NAMES[candSource] || candSource} 音源`);
  } catch(e) {
    console.warn('Manual source switch failed:', e);
    song.source = prevSource;
    toast(`《${song.title}》音源切换失败，请稍后重试`);
  } finally {
    isManualSourceSwitching = false;
  }
}
