/* ================== 定时关闭功能 ================== */
let currentSleepTimerType = 'off'; // 'off' | 'time' | 'track'
let sleepTimerTargetTime = 0;
let sleepTimerTotalMinutes = 0;
let sleepTimerIntervalId = null;

function openSleepTimerModal() {
  const modal = document.getElementById('sleepTimerModal');
  if (!modal) return;
  updateSleepTimerOptionSelection();
  modal.classList.add('active');
}

function closeSleepTimerModal(e) {
  if (!e || e.target === e.currentTarget || (e.target && e.target.classList && e.target.classList.contains('modal-overlay'))) {
    const modal = document.getElementById('sleepTimerModal');
    if (modal) modal.classList.remove('active');
  }
}

function updateSleepTimerOptionSelection() {
  document.querySelectorAll('#sleepTimerModal .color-option-row').forEach(r => r.classList.remove('selected'));
  if (currentSleepTimerType === 'off') {
    const opt = document.getElementById('sleepTimerOpt_off');
    if (opt) opt.classList.add('selected');
  } else if (currentSleepTimerType === 'track') {
    const opt = document.getElementById('sleepTimerOpt_track');
    if (opt) opt.classList.add('selected');
  } else if (currentSleepTimerType === 'time') {
    const standardMins = [15, 30, 45, 60, 90];
    if (standardMins.includes(sleepTimerTotalMinutes)) {
      const opt = document.getElementById(`sleepTimerOpt_${sleepTimerTotalMinutes}`);
      if (opt) opt.classList.add('selected');
    } else {
      const opt = document.getElementById('sleepTimerOpt_custom');
      if (opt) opt.classList.add('selected');
    }
  }
}

function selectSleepTimer(type, mins) {
  if (type === 'off') {
    cancelSleepTimer(true);
    setTimeout(closeSleepTimerModal, 120);
    return;
  }
  if (type === 'track') {
    cancelSleepTimer(false);
    currentSleepTimerType = 'track';
    sleepTimerTargetTime = 0;
    sleepTimerTotalMinutes = 0;
    updateSleepTimerUI();
    toast('将在播完当前歌曲后停止播放');
    setTimeout(closeSleepTimerModal, 120);
    return;
  }
  if (type === 'time' && mins > 0) {
    startSleepTimerWithMinutes(mins);
    setTimeout(closeSleepTimerModal, 120);
  }
}

function selectSleepTimerCustom() {
  closeSleepTimerModal();
  const modal = document.getElementById('sleepTimerCustomModal');
  const input = document.getElementById('sleepTimerCustomInput');
  if (input) input.value = (sleepTimerTotalMinutes > 0 ? sleepTimerTotalMinutes : '20');
  if (modal) modal.classList.add('active');
}

function closeSleepTimerCustomModal(e) {
  if (!e || e.target === e.currentTarget || (e.target && e.target.classList && e.target.classList.contains('modern-dialog-backdrop')) || (e.target && e.target.classList && e.target.classList.contains('modern-pill-cancel'))) {
    const modal = document.getElementById('sleepTimerCustomModal');
    if (modal) modal.classList.remove('active');
  }
}

function confirmSleepTimerCustom() {
  const input = document.getElementById('sleepTimerCustomInput');
  const mins = parseInt(input ? input.value : '', 10);
  if (isNaN(mins) || mins <= 0 || mins > 720) {
    toast('请输入有效分钟数 (1 ~ 720)');
    return;
  }
  closeSleepTimerCustomModal();
  const customLabel = document.getElementById('sleepTimerCustomLabel');
  if (customLabel) customLabel.textContent = `自定义 (${mins} 分钟)`;
  startSleepTimerWithMinutes(mins);
}

function startSleepTimerWithMinutes(mins) {
  cancelSleepTimer(false);
  currentSleepTimerType = 'time';
  sleepTimerTotalMinutes = mins;
  sleepTimerTargetTime = Date.now() + (mins * 60 * 1000);

  // 通知原生 Android MediaPlaybackService 持有唤醒锁并倒计时，保证息屏/后台依然生效
  if (window.AndroidBridge && window.AndroidBridge.setNativeSleepTimer) {
    try {
      window.AndroidBridge.setNativeSleepTimer(mins);
    } catch(e) {}
  }

  // 网页端每秒刷新倒计时文案与小胶囊
  if (sleepTimerIntervalId) clearInterval(sleepTimerIntervalId);
  sleepTimerIntervalId = setInterval(tickSleepTimer, 1000);

  updateSleepTimerUI();
  toast(`已设置 ${mins} 分钟后停止播放`);
}

function cancelSleepTimer(showToast = true) {
  currentSleepTimerType = 'off';
  sleepTimerTargetTime = 0;
  sleepTimerTotalMinutes = 0;
  if (sleepTimerIntervalId) {
    clearInterval(sleepTimerIntervalId);
    sleepTimerIntervalId = null;
  }
  if (window.AndroidBridge && window.AndroidBridge.setNativeSleepTimer) {
    try {
      window.AndroidBridge.setNativeSleepTimer(0);
    } catch(e) {}
  }
  const customLabel = document.getElementById('sleepTimerCustomLabel');
  if (customLabel) customLabel.textContent = '自定义分钟';
  updateSleepTimerUI();
  if (showToast) {
    toast('定时关闭已取消');
  }
}

function tickSleepTimer() {
  if (currentSleepTimerType !== 'time') {
    if (sleepTimerIntervalId) {
      clearInterval(sleepTimerIntervalId);
      sleepTimerIntervalId = null;
    }
    return;
  }
  const remainingMs = sleepTimerTargetTime - Date.now();
  if (remainingMs <= 0) {
    fireSleepTimer();
  } else {
    updateSleepTimerUI();
  }
}

function fireSleepTimer() {
  cancelSleepTimer(false);
  if (isNativeAudioSupported && window.AndroidBridge && window.AndroidBridge.pauseNativeAudio) {
    window.AndroidBridge.pauseNativeAudio();
  } else if (audioPlayer) {
    audioPlayer.pause();
  }
  isPlaying = false;
  stopPlaybackLoop();
  updateUI();
  toast('定时关闭时间已到，播放已停止');
}

window.onNativeSleepTimerFired = function() {
  fireSleepTimer();
};

function updateSleepTimerUI() {
  const descEl = document.getElementById('sleepTimerSettingsDesc');
  const badgeEl = document.getElementById('topSleepTimerBadge');
  const btnEl = document.getElementById('topSleepTimerBtn');

  if (currentSleepTimerType === 'off') {
    if (descEl) descEl.textContent = '未开启';
    if (badgeEl) badgeEl.style.display = 'none';
    if (btnEl) btnEl.style.color = 'var(--ink-dark)';
  } else if (currentSleepTimerType === 'track') {
    if (descEl) descEl.textContent = '播完当前歌曲后停止';
    if (badgeEl) {
      badgeEl.textContent = '单曲';
      badgeEl.style.display = 'block';
    }
    if (btnEl) btnEl.style.color = 'var(--brand-terracotta)';
  } else if (currentSleepTimerType === 'time') {
    const remainingSec = Math.max(0, Math.ceil((sleepTimerTargetTime - Date.now()) / 1000));
    const m = Math.floor(remainingSec / 60);
    const s = remainingSec % 60;
    const timeStr = `${m}:${String(s).padStart(2, '0')}`;
    if (descEl) descEl.textContent = `倒计时 ${timeStr} - 停止播放`;
    if (badgeEl) {
      badgeEl.textContent = `${m + 1}m`;
      badgeEl.style.display = 'block';
    }
    if (btnEl) btnEl.style.color = 'var(--brand-terracotta)';
  }
}

/* 系统与重置功能 */
function promptResetAppData() {
  openUniversalConfirm({
    title: '重置灵犀音乐',
    desc: '确定要重置应用吗？这将清空搜索历史、恢复默认歌单并重置已存曲库，便于重新测试或排查问题。',
    confirmText: '立即重置',
    isDanger: true,
    onConfirm: () => {
      executeResetAppData();
    }
  });
}

function executeResetAppData() {
  localStorage.removeItem('yyrc_lib_songs_v2');
  localStorage.removeItem('yyrc_albums_v2');
  localStorage.removeItem('yyrc_search_history');
  localStorage.removeItem('yyrc_api_base');
  localStorage.removeItem('yyrc_audio_quality');

  if ('caches' in window) {
    caches.keys().then(names => names.forEach(name => caches.delete(name))).catch(()=>{});
  }

  currentApiBase = DEFAULT_API_BASE;
  currentAudioQuality = '320';
  searchHistory = ['周杰伦', '起风了', '晴天', '陈奕迅'];
  ALL_LIBRARY_SONGS = JSON.parse(JSON.stringify(DEFAULT_LIBRARY_SONGS));
  initDefaultAlbums();

  audioPlayer.pause();
  audioPlayer.removeAttribute('src');
  isPlaying = false;
  stopPlaybackLoop();

  currentPlaybackQueue = [...ALL_LIBRARY_SONGS];
  currentIndex = 0;
  currentSec = 0;
  activeRadioIndex = 0;
  currentPlayingAlbumIndex = -1;

  renderVinylDiscs();
  scrollVinylToAlbum(0, false);
  updateApiDescText();
  updateQualityDescText();
  renderSearchHistory();
  renderSongList();
  renderDrawerList();
  updateUI();
  
  toast('已恢复初始出厂设置');
}

let _lastSideDrawerRecentSig = '';

function getHomeSideDrawerRecentSongs() {
  const result = [];
  const seen = new Set();
  const pushItem = (s) => {
    if (!s || !s.title || result.length >= 3) return;
    const key = `${s.title}__${s.artist || ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.push(s);
  };
  if (typeof getMinePlayHistoryList === 'function') {
    const hist = getMinePlayHistoryList();
    if (Array.isArray(hist)) hist.forEach(pushItem);
  }
  if (result.length < 3 && typeof currentPlaybackQueue !== 'undefined' && Array.isArray(currentPlaybackQueue)) {
    currentPlaybackQueue.forEach(pushItem);
  }
  if (result.length < 3 && typeof ALL_LIBRARY_SONGS !== 'undefined' && Array.isArray(ALL_LIBRARY_SONGS)) {
    ALL_LIBRARY_SONGS.forEach(pushItem);
  }
  if (result.length < 3 && typeof VINYL_ALBUMS !== 'undefined' && Array.isArray(VINYL_ALBUMS)) {
    for (let i = 0; i < VINYL_ALBUMS.length && result.length < 3; i++) {
      const alb = VINYL_ALBUMS[i];
      if (alb && Array.isArray(alb.songs)) alb.songs.forEach(pushItem);
    }
  }
  return result;
}

function renderHomeSideDrawerRecent() {
  const container = document.getElementById('sideDrawerRecentList');
  if (!container) return;
  const songs = getHomeSideDrawerRecentSongs();
  window._sideDrawerRecentSongs = songs;
  const sig = songs.map(s => `${s.title || ''}|${s.artist || ''}|${s.cover || ''}`).join(';;');
  if (sig === _lastSideDrawerRecentSig && container.childElementCount > 0) return;
  _lastSideDrawerRecentSig = sig;

  const esc = typeof escapeHtml === 'function'
    ? escapeHtml
    : (str) => String(str || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const placeholderSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/></svg>';

  container.innerHTML = songs.map((s, idx) => {
    const rawCover = s.cover ? (typeof normalizeHighResCoverUrl === 'function' ? normalizeHighResCoverUrl(s.cover) : s.cover) : '';
    const hasCover = rawCover && /^(https?:|data:image\/)/i.test(rawCover);
    const artistText = String(s.artist || '未知歌手').replace(/\s*[\/·]\s*/g, ' ');
    return `
      <div class="sidebar-recent-row ripple-btn" onclick="playSideDrawerRecentSong(${idx})">
        <div class="sidebar-recent-thumb-wrap">
          ${hasCover
            ? `<img class="sidebar-recent-cover" src="${esc(rawCover)}" alt="" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"><span style="display:none;align-items:center;justify-content:center;">${placeholderSvg}</span>`
            : placeholderSvg}
        </div>
        <div class="sidebar-recent-info">
          <div class="sidebar-recent-title">${esc(s.title)}</div>
          <div class="sidebar-recent-artist">${esc(artistText)}</div>
        </div>
      </div>
    `;
  }).join('');
}

function playSideDrawerRecentSong(idx) {
  const list = window._sideDrawerRecentSongs || [];
  const song = list[idx];
  if (!song) return;
  closeHomeSideDrawer();

  if (Array.isArray(currentPlaybackQueue) && currentPlaybackQueue.length > 0) {
    const existingIdx = currentPlaybackQueue.findIndex(item => item && item.title === song.title && (item.artist || '') === (song.artist || ''));
    if (existingIdx !== -1 && typeof playSongAtQueue === 'function') {
      playSongAtQueue(existingIdx);
      return;
    }
  }
  isDiscoverRecommendationQueue = false;
  currentPlaybackQueue = list.map(item => Object.assign({}, item));
  if (typeof playSongAtQueue === 'function') {
    playSongAtQueue(idx);
  }
}

function syncHomeSideDrawerState() {
  try {
    const qBadge = document.getElementById('sideDrawerQualityBadge');
    if (qBadge) {
      qBadge.textContent = currentAudioQuality === '320' ? '320K' : '128K';
    }
    const sBadge = document.getElementById('sideDrawerSleepBadge');
    if (sBadge) {
      if (currentSleepTimerType === 'off') {
        sBadge.textContent = '未开启';
      } else if (currentSleepTimerType === 'track') {
        sBadge.textContent = '播完当前曲';
      } else if (currentSleepTimerType === 'time') {
        const remainingSec = Math.max(0, Math.ceil((sleepTimerTargetTime - Date.now()) / 1000));
        const m = Math.floor(remainingSec / 60);
        sBadge.textContent = `剩${m}分钟`;
      }
    }
    const vBadge = document.getElementById('sideDrawerVersionBadge');
    if (vBadge && typeof APP_CONFIG !== 'undefined' && APP_CONFIG.version) {
      vBadge.textContent = `v${APP_CONFIG.version}`;
    }
    renderHomeSideDrawerRecent();
  } catch (e) {
    console.warn('syncHomeSideDrawerState error:', e);
  }
}

function openHomeSideDrawer() {
  syncHomeSideDrawerState();
  const drawer = document.getElementById('homeSideDrawer');
  const backdrop = document.getElementById('homeSideDrawerBackdrop');
  const vp = document.querySelector('.phone-viewport');
  const vpW = (vp && vp.offsetWidth) || window.innerWidth || 414;
  // 右侧留出约 64px 的浮起主页卡片边缘，呈现参考图黄金视觉比例
  const pushX = Math.max(240, vpW - 64);
  document.documentElement.style.setProperty('--sidebar-push-x', `${pushX}px`);
  if (drawer) drawer.classList.add('open');
  if (backdrop) backdrop.classList.add('open');
  document.body.classList.add('home-sidebar-open');
}

function closeHomeSideDrawer() {
  const drawer = document.getElementById('homeSideDrawer');
  const backdrop = document.getElementById('homeSideDrawerBackdrop');
  if (drawer) drawer.classList.remove('open');
  if (backdrop) backdrop.classList.remove('open');
  document.body.classList.remove('home-sidebar-open');
}

function handleSystemBack() {
  const sideDrawer = document.getElementById('homeSideDrawer');
  if (sideDrawer && sideDrawer.classList.contains('open')) {
    closeHomeSideDrawer();
    return;
  }
  const commentSheet = document.getElementById('commentActiveSheet');
  if (commentSheet && commentSheet.classList.contains('active')) {
    if (typeof closeCommentActiveSheet === 'function') closeCommentActiveSheet();
    return;
  }
  const subRepliesView = document.getElementById('commentSubRepliesView');
  if (subRepliesView && subRepliesView.classList.contains('active')) {
    if (typeof closeCommentSubRepliesView === 'function') closeCommentSubRepliesView();
    return;
  }
  const commentView = document.getElementById('viewCommentFull');
  if (commentView && commentView.classList.contains('active')) {
    closeCommentView();
    return;
  }
  const commentDrawer = document.getElementById('commentPreviewDrawer');
  if (commentDrawer && commentDrawer.classList.contains('open')) {
    closeCommentPreviewDrawer();
    return;
  }
  const mineProfileM = document.getElementById('mineProfileEditModal');
  const neteaseLoginM = document.getElementById('neteaseLoginModal');
  const createPlaylistM = document.getElementById('createPlaylistModalOverlay');
  const guideM = document.getElementById('beginnerGuideModal');
  const qualityM = document.getElementById('audioQualityModal');
  const sourceM = document.getElementById('sourceSwitchModal');
  const coverM = document.getElementById('coverPreviewModal');
  const uniConfirm = document.getElementById('universalConfirmModal');
  const configM = document.getElementById('apiConfigModal');
  const customApiM = document.getElementById('customApiModal');
  const updateModal = document.getElementById('appUpdateModal');
  const chooseModal = document.getElementById('choosePlaylistModal');
  const menu = document.getElementById('songMenuOverlay');
  const playlistMenu = document.getElementById('playlistCornerMenu');
  const drawer = document.getElementById('playlistDrawer');
  const fullP = document.getElementById('viewPlayerFull');
  const themeP = document.getElementById('viewThemeSettings');
  const searchP = document.getElementById('viewSearchFull');
  const editP = document.getElementById('viewEditPlaylist');
  const detailP = document.getElementById('viewPlaylistDetail');
  const paneSettings = document.getElementById('paneSettings');

  if (typeof isFavMultiSelectActive !== 'undefined' && isFavMultiSelectActive) {
    if (typeof exitFavMultiSelectMode === 'function') exitFavMultiSelectMode();
    return;
  }
  if (typeof isMultiSelectActive !== 'undefined' && isMultiSelectActive) {
    if (typeof exitMultiSelectMode === 'function') exitMultiSelectMode();
    if (typeof exitHomeMultiSelectMode === 'function') exitHomeMultiSelectMode();
    return;
  }
  const squareFilterMenu = document.getElementById('squareFilterMenu');
  if (squareFilterMenu && squareFilterMenu.classList.contains('open')) {
    if (typeof closeSquareFilterMenu === 'function') closeSquareFilterMenu();
    return;
  }

  if (mineProfileM && mineProfileM.classList.contains('active')) closeMineProfileEditModal();
  else if (neteaseLoginM && neteaseLoginM.classList.contains('active')) closeNeteaseLoginModal();
  else if (createPlaylistM && createPlaylistM.classList.contains('active')) closeCreatePlaylistModal();
  else if (guideM && guideM.classList.contains('active')) closeBeginnerGuideModal();
  else if (qualityM && qualityM.classList.contains('active')) closeQualityModal();
  else if (sourceM && sourceM.classList.contains('active')) closeSourceSwitchModal();
  else if (coverM && coverM.classList.contains('active')) closeCoverPreview();
  else if (uniConfirm && uniConfirm.classList.contains('active')) closeUniversalConfirm();
  else if (customApiM && customApiM.classList.contains('active')) closeCustomApiModal();
  else if (configM && configM.classList.contains('active')) closeApiConfigModal();
  else if (updateModal && updateModal.classList.contains('active')) closeAppUpdateModalDirect();
  else if (chooseModal && chooseModal.classList.contains('active')) chooseModal.classList.remove('active');
  else if (menu && menu.classList.contains('active')) closeSongMenu();
  else if (playlistMenu && playlistMenu.classList.contains('active')) closePlaylistMenu();
  else if (drawer && drawer.classList.contains('open')) closePlaylistDrawer();
  else if (fullP && fullP.classList.contains('active')) handleHeaderBackClick();
  else if (themeP && themeP.classList.contains('active')) closeThemeSettingsSubpage();
  else if (searchP && searchP.classList.contains('active')) closeSearchView();
  else if (editP && editP.classList.contains('active')) closeEditPlaylistPage();
  else if (detailP && detailP.classList.contains('active')) closePlaylistDetail();
  else if (paneSettings && paneSettings.classList.contains('active')) {
    switchBottomTab('discover');
  } else if (document.getElementById('panePlaylistSquare') && document.getElementById('panePlaylistSquare').classList.contains('active')) {
    switchBottomTab('discover');
  } else if (document.getElementById('paneLibrary') && document.getElementById('paneLibrary').classList.contains('active')) {
    switchBottomTab('discover');
  } else if (typeof currentHomeTab !== 'undefined' && currentHomeTab === 'fav') {
    if (typeof isFavPureLyrics !== 'undefined' && isFavPureLyrics) {
      closeFavPureLyricsView();
    } else {
      switchHomeNavTab('discover');
    }
  } else {
    // 已经位于应用主界面，按返回键直接退回手机桌面
    if (window.AndroidBridge && window.AndroidBridge.minimizeApp) {
      window.AndroidBridge.minimizeApp();
    }
  }
}

function handleSystemHome() {
  const guideM = document.getElementById('beginnerGuideModal');
  const qualityM = document.getElementById('audioQualityModal');
  const sourceM = document.getElementById('sourceSwitchModal');
  const coverM = document.getElementById('coverPreviewModal');
  const uniConfirm = document.getElementById('universalConfirmModal');
  const configM = document.getElementById('apiConfigModal');
  const customApiM = document.getElementById('customApiModal');
  const updateModal = document.getElementById('appUpdateModal');
  const searchP = document.getElementById('viewSearchFull');
  if (guideM) guideM.classList.remove('active');
  if (qualityM) qualityM.classList.remove('active');
  if (sourceM) sourceM.classList.remove('active');
  if (coverM) coverM.classList.remove('active');
  if (uniConfirm) uniConfirm.classList.remove('active');
  if (customApiM) customApiM.classList.remove('active');
  if (configM) configM.classList.remove('active');
  if (updateModal) updateModal.classList.remove('active');
  if (searchP) searchP.classList.remove('active');
  document.getElementById('choosePlaylistModal').classList.remove('active');
  closeSongMenu();
  closePlaylistMenu();
  closeHomeSideDrawer();
  closePlaylistDrawer();
  closeEditPlaylistPage();
  closePlayerFull();
  closePlaylistDetail();
  closeXianyin();
}

function seekAudio(e) {
  if (isDraggingProgressBar) return;
  const bar = e.currentTarget || document.getElementById('seekBarWrap');
  if (!bar) return;
  const rect = bar.getBoundingClientRect();
  const clientX = (e.clientX !== undefined) ? e.clientX : (e.touches && e.touches[0] ? e.touches[0].clientX : rect.left);
  const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  const curSong = currentPlaybackQueue[currentIndex];
  if (!curSong) return;
  const duration = (curSong && curSong.duration > 0) ? curSong.duration : (!isNaN(audioPlayer.duration) && audioPlayer.duration > 0 ? audioPlayer.duration : 180);
  currentSec = ratio * duration;
  if (typeof resetPlaybackClock === "function") resetPlaybackClock(currentSec);
  isSeekingAudio = true;
  if (!isNaN(audioPlayer.duration) && audioPlayer.duration > 0) {
    try {
      audioPlayer.currentTime = currentSec;
    } catch(err) {}
  }
  if (seekLockTimer) clearTimeout(seekLockTimer);
  seekLockTimer = setTimeout(() => { isSeekingAudio = false; }, 400);

  let targetIdx = 0;
  if (LYRICS_DATA && LYRICS_DATA.length > 0) {
    for (let i = 0; i < LYRICS_DATA.length; i++) {
      if (currentSec >= LYRICS_DATA[i].time) targetIdx = i;
    }
    lastActiveIdx = targetIdx;
    updateSimplePreviewLyricScrubbing(targetIdx);
    if (isPureLyrics) {
      scrollLyricItemToCenter(targetIdx);
    }
  }

  syncProgress();
  updateLyricProgressSmooth(targetIdx);
  syncCurrentLyricToDesktop();
}

function formatTime(sec) {
  sec = Math.floor(Number(sec) || 0);
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function updateClock() {
  const now = new Date();
  const str = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  const bigClock = document.getElementById('big-clock');
  if (bigClock) bigClock.textContent = str;
  const statusTime = document.getElementById('status-time');
  if (statusTime) statusTime.textContent = str;
}

let toastTimer = null;
function toast(msg) {
  const el = document.getElementById('toastMsg');
  el.textContent = msg;
  el.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1400);
}

let currentThemeMode = localStorage.getItem('yyrc_theme_mode') || 'auto'; // 'auto' | 'dark' | 'light'

function applyThemeMode() {
  const isSystemDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  let effectiveDark = false;
  if (currentThemeMode === 'auto') {
    effectiveDark = isSystemDark;
  } else if (currentThemeMode === 'dark') {
    effectiveDark = true;
  } else {
    effectiveDark = false;
  }

  document.body.classList.toggle('night', effectiveDark);
  applyThemeColorStyles();

  const mainThemeDisp = document.getElementById('main-theme-display');
  if (mainThemeDisp) {
    if (currentThemeMode === 'auto' || currentThemeMode === 'system') {
      mainThemeDisp.textContent = '跟随系统';
    } else if (currentThemeMode === 'dark') {
      mainThemeDisp.textContent = '深色夜间';
    } else {
      mainThemeDisp.textContent = '浅色明亮';
    }
  }
}

function cycleThemeMode() {
  if (currentThemeMode === 'auto') {
    currentThemeMode = 'dark';
  } else if (currentThemeMode === 'dark') {
    currentThemeMode = 'light';
  } else {
    currentThemeMode = 'auto';
  }
  localStorage.setItem('yyrc_theme_mode', currentThemeMode);
  applyThemeMode();
  toast(currentThemeMode === 'auto' ? '主题：跟随系统' : (currentThemeMode === 'dark' ? '主题：深色模式' : '主题：浅色模式'));
}

const toggleNightMode = cycleThemeMode;
function toggleIslandFeature() {
  islandEnabled = !islandEnabled;
  const toggle = document.getElementById('islandToggle');
  if (toggle) toggle.classList.toggle('active', islandEnabled);
  updateUI();
  toast(islandEnabled ? '灵动岛已开启' : '灵动岛已关闭');
}
function dismissSubpagesForBottomNav(keepSearchView, playerExitDir) {
  let dismissedAny = false;
  if (typeof openedPlayerFromSearch !== 'undefined') {
    openedPlayerFromSearch = false;
  }
  const player = document.getElementById('viewPlayerFull');
  if (player && player.classList.contains('active')) {
    dismissedAny = true;
    if (typeof closePlayerFull === 'function') closePlayerFull(playerExitDir);
  }
  if (!keepSearchView) {
    const searchView = document.getElementById('viewSearchFull');
    if (searchView && searchView.classList.contains('active')) {
      dismissedAny = true;
      if (typeof closeSearchView === 'function') closeSearchView();
    }
  }
  const detailView = document.getElementById('viewPlaylistDetail');
  if (detailView && detailView.classList.contains('active')) {
    dismissedAny = true;
    if (typeof closePlaylistDetail === 'function') closePlaylistDetail();
  }
  const editView = document.getElementById('viewEditPlaylist');
  if (editView && editView.classList.contains('active')) {
    dismissedAny = true;
    if (typeof closeEditPlaylistPage === 'function') closeEditPlaylistPage();
  }
  const themeView = document.getElementById('viewThemeSettings');
  if (themeView && themeView.classList.contains('active')) {
    dismissedAny = true;
    if (typeof closeThemeSettingsSubpage === 'function') closeThemeSettingsSubpage();
  }
  return dismissedAny;
}

function syncBottomNavActiveState() {
  const paneSettings = document.getElementById('paneSettings');
  const paneLibrary = document.getElementById('paneLibrary');
  const paneSquare = document.getElementById('panePlaylistSquare');
  const btnDiscover = document.getElementById('tabBtnDiscover') || document.getElementById('tabBtnListen');
  const btnSquare = document.getElementById('tabBtnSquare');
  const btnLibrary = document.getElementById('tabBtnLibrary');
  const btnSettings = document.getElementById('tabBtnSettings');

  const inSettings = paneSettings && paneSettings.classList.contains('active');
  const inLibrary = paneLibrary && paneLibrary.classList.contains('active');
  const inSquare = paneSquare && paneSquare.classList.contains('active');
  const playerEl = document.getElementById('viewPlayerFull');
  const inPlayer = Boolean(playerEl && playerEl.classList.contains('active'));
  const searchEl = document.getElementById('viewSearchFull');
  const inSearch = !inPlayer && Boolean(searchEl && searchEl.classList.contains('active'));

  if (btnDiscover) btnDiscover.classList.toggle('active', !inPlayer && !inSearch && !inSettings && !inLibrary && !inSquare);
  if (btnSquare) btnSquare.classList.toggle('active', !inPlayer && !inSearch && inSquare);
  if (btnLibrary) btnLibrary.classList.toggle('active', !inPlayer && !inSearch && inLibrary);
  if (btnSettings) btnSettings.classList.toggle('active', !inPlayer && !inSearch && inSettings);
}

function switchBottomTab(tab, targetHomeTab) {
  const exitDir = (tab === 'settings') ? 'to-left' : 'to-right';
  /* 歌单页顶栏右侧只保留筛选按钮 */
  const squareFilterBtn = document.getElementById('squareFilterBtn');
  const headerSearchBtn = document.getElementById('headerSearchBtn');
  if (squareFilterBtn) squareFilterBtn.style.display = (tab === 'square') ? 'flex' : 'none';
  if (headerSearchBtn) headerSearchBtn.style.display = (tab === 'square') ? 'none' : '';
  dismissSubpagesForBottomNav(false, exitDir);
  const panePlaylistSquare = document.getElementById('panePlaylistSquare');
  const paneLibrary = document.getElementById('paneLibrary');
  const paneSettings = document.getElementById('paneSettings');
  const headerBar = document.getElementById('listenHeaderBar');
  const homeNavTitles = document.getElementById('homeNavTitles');
  const squareNavTitles = document.getElementById('squareNavTitles');
  const libraryAlbumPills = document.getElementById('libraryAlbumPills');
  const settingsNavTitles = document.getElementById('settingsNavTitles');
  const headerActions = document.getElementById('headerRightActions') || document.querySelector('.listen-header-actions');
  const homeTabSlider = document.getElementById('homeTabSlider');

  if (headerBar) headerBar.style.display = 'flex';

  if (tab === 'square') {
    document.body.classList.remove('on-home-view');
    document.body.classList.remove('home-on-fav');
    document.body.classList.remove('on-mine-view');
    if (typeof exitFavMultiSelectMode === 'function') exitFavMultiSelectMode();
    if (typeof exitHomeMultiSelectMode === 'function') exitHomeMultiSelectMode();
    if (homeTabSlider) homeTabSlider.style.display = 'none';
    if (paneSettings) paneSettings.classList.remove('active');
    if (paneLibrary) paneLibrary.classList.remove('active');
    if (panePlaylistSquare) panePlaylistSquare.classList.add('active');

    if (homeNavTitles) homeNavTitles.style.display = 'none';
    if (squareNavTitles) squareNavTitles.style.display = 'flex';
    if (libraryAlbumPills) libraryAlbumPills.style.display = 'none';
    if (settingsNavTitles) settingsNavTitles.style.display = 'none';
    if (headerActions) headerActions.style.display = 'flex';

    if (typeof renderPlaylistSquare === 'function') renderPlaylistSquare();
    syncBottomNavActiveState();
    if (typeof updateUI === 'function') updateUI();
  } else if (tab === 'library') {
    document.body.classList.remove('on-home-view');
    document.body.classList.remove('home-on-fav');
    document.body.classList.remove('on-mine-view');
    if (typeof exitFavMultiSelectMode === 'function') exitFavMultiSelectMode();
    if (typeof exitHomeMultiSelectMode === 'function') exitHomeMultiSelectMode();
    if (homeTabSlider) homeTabSlider.style.display = 'none';
    if (panePlaylistSquare) panePlaylistSquare.classList.remove('active');
    if (paneSettings) paneSettings.classList.remove('active');
    if (paneLibrary) paneLibrary.classList.add('active');

    if (homeNavTitles) homeNavTitles.style.display = 'none';
    if (squareNavTitles) squareNavTitles.style.display = 'none';
    if (libraryAlbumPills) libraryAlbumPills.style.display = 'flex';
    if (settingsNavTitles) settingsNavTitles.style.display = 'none';
    if (headerActions) headerActions.style.display = 'flex';

    if (typeof renderLibraryAlbumPills === 'function') renderLibraryAlbumPills();
    if (typeof renderSongList === 'function') renderSongList();
    syncBottomNavActiveState();
    if (typeof updateUI === 'function') updateUI();
  } else if (tab === 'settings') {
    document.body.classList.remove('on-home-view');
    document.body.classList.remove('home-on-fav');
    document.body.classList.add('on-mine-view');
    if (typeof exitFavMultiSelectMode === 'function') exitFavMultiSelectMode();
    if (typeof exitHomeMultiSelectMode === 'function') exitHomeMultiSelectMode();
    if (homeTabSlider) homeTabSlider.style.display = 'none';
    if (panePlaylistSquare) panePlaylistSquare.classList.remove('active');
    if (paneLibrary) paneLibrary.classList.remove('active');
    if (paneSettings) paneSettings.classList.add('active');

    if (homeNavTitles) homeNavTitles.style.display = 'none';
    if (squareNavTitles) squareNavTitles.style.display = 'none';
    if (libraryAlbumPills) libraryAlbumPills.style.display = 'none';
    if (headerActions) headerActions.style.display = 'flex';

    syncBottomNavActiveState();
    triggerSettingsGearSpin();
    updateCacheStorageDisplay();
    updateDynamicAppVersion();
    if (typeof updateSleepTimerUI === 'function') updateSleepTimerUI();
    if (typeof updateAudioFocusUI === 'function') updateAudioFocusUI();
    if (typeof updateVideoAutoPauseUI === 'function') updateVideoAutoPauseUI();
    if (typeof renderMinePage === 'function') renderMinePage();
    if (typeof updateUI === 'function') updateUI();
  } else {
    // 首页（包含心选与发现）
    document.body.classList.remove('on-mine-view');
    document.body.classList.add('on-home-view');
    if (homeNavTitles) homeNavTitles.style.display = 'flex';
    if (squareNavTitles) squareNavTitles.style.display = 'none';
    if (libraryAlbumPills) libraryAlbumPills.style.display = 'none';
    if (settingsNavTitles) settingsNavTitles.style.display = 'none';
    if (headerActions) headerActions.style.display = 'flex';

    if (panePlaylistSquare) panePlaylistSquare.classList.remove('active');
    if (paneSettings) paneSettings.classList.remove('active');
    if (paneLibrary) paneLibrary.classList.remove('active');
    triggerListenWaveTap();

    if (targetHomeTab === 'fav' || targetHomeTab === 'discover') {
      currentHomeTab = targetHomeTab;
    } else if (currentHomeTab !== 'fav') {
      currentHomeTab = 'discover';
    }
    if (homeTabSlider) homeTabSlider.style.display = 'block';
    if (typeof switchHomeNavTab === 'function') {
      switchHomeNavTab(currentHomeTab, true);
    }
    syncBottomNavActiveState();
    if (typeof updateUI === 'function') updateUI();
  }
}

function handleDiscoverNavClick() {
  const leftOverlay = dismissSubpagesForBottomNav(false, 'to-right');
  triggerListenWaveTap();
  const paneSettings = document.getElementById('paneSettings');
  const paneLibrary = document.getElementById('paneLibrary');
  const paneSquare = document.getElementById('panePlaylistSquare');
  const inSettings = paneSettings && paneSettings.classList.contains('active');
  const inLibrary = paneLibrary && paneLibrary.classList.contains('active');
  const inSquare = paneSquare && paneSquare.classList.contains('active');

  if (inSettings || inLibrary || inSquare) {
    switchBottomTab('discover');
  } else if (!leftOverlay) {
    const activeId = (typeof currentHomeTab !== 'undefined' && currentHomeTab === 'fav')
      ? 'paneFav'
      : 'paneDiscover';
    const scroller = document.getElementById(activeId);
    if (scroller && scroller.scrollTop > 20) {
      scroller.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
  syncBottomNavActiveState();
}

function handleSquareNavClick() {
  const leftOverlay = dismissSubpagesForBottomNav(false, 'to-left');
  const paneSquare = document.getElementById('panePlaylistSquare');
  const inSquare = paneSquare && paneSquare.classList.contains('active');

  if (!inSquare) {
    switchBottomTab('square');
  } else if (!leftOverlay) {
    const scroller = paneSquare ? (paneSquare.querySelector('.square-grid-scroll') || paneSquare) : null;
    if (scroller && scroller.scrollTop > 20) {
      scroller.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
  syncBottomNavActiveState();
}

function handleLibraryNavClick() {
  const leftOverlay = dismissSubpagesForBottomNav(false, 'to-left');
  const paneLibrary = document.getElementById('paneLibrary');
  const inLibrary = paneLibrary && paneLibrary.classList.contains('active');

  if (!inLibrary) {
    switchBottomTab('library');
  } else if (!leftOverlay) {
    const scroller = document.getElementById('paneLibrary');
    if (scroller && scroller.scrollTop > 20) {
      scroller.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
  syncBottomNavActiveState();
}

function handleListenNavClick() {
  handleDiscoverNavClick();
}

function handleAudioRecognizeClick() {
  if (typeof toast === 'function') {
    toast('听歌识曲功能敬请期待，可先点搜索框输入歌词片段查找');
  }
}

function handleBrandHeaderClick() {
  const activeId = (typeof currentHomeTab !== 'undefined' && currentHomeTab === 'library')
    ? 'paneListen'
    : 'paneDiscover';
  const scroller = document.getElementById(activeId);
  if (scroller && scroller.scrollTop > 20) {
    scroller.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function triggerListenWaveTap() {
  const bars = document.getElementById('navWaveBars');
  if (!bars) return;
  bars.classList.remove('anim-wave-tap');
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      bars.classList.add('anim-wave-tap');
      bars.addEventListener('animationend', () => {
        bars.classList.remove('anim-wave-tap');
      }, { once: true });
    });
  });
}

function triggerSettingsGearSpin() {
  const settingsSvg = document.getElementById('navSettingsSvg');
  if (!settingsSvg) return;
  settingsSvg.classList.remove('anim-gear-spin');
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      settingsSvg.classList.add('anim-gear-spin');
      settingsSvg.addEventListener('animationend', () => {
        settingsSvg.classList.remove('anim-gear-spin');
      }, { once: true });
    });
  });
}

/* ================== 封面提取与预览保存 ================== */
let currentCoverPreviewSong = null;

async function openCoverPreviewModal(song) {
  currentCoverPreviewSong = song;
  const modal = document.getElementById('coverPreviewModal');
  const titleEl = document.getElementById('coverPreviewTitle');
  const imgEl = document.getElementById('coverPreviewImg');
  const placeholderEl = document.getElementById('coverPreviewPlaceholder');
  const saveBtn = document.getElementById('coverSaveBtn');

  if (!modal) return;
  if (titleEl) {
    titleEl.textContent = song ? `封面：${song.title}` : '歌曲封面';
  }

  modal.classList.add('active');

  // 若歌曲暂无封面但包含在线 ID 或图片 ID，自动向聚合引擎补拉真实图片
  if (song && !song.cover && (song.pic_id || song.onlineId)) {
    if (placeholderEl) {
      placeholderEl.textContent = '正在获取封面...';
      placeholderEl.style.display = 'block';
    }
    imgEl.style.display = 'none';
    if (saveBtn) saveBtn.style.display = 'none';

    try {
      const fetchedUrl = await resolveSongCoverUrl(song);
      if (fetchedUrl) {
        song.cover = fetchedUrl;
        const libSong = ALL_LIBRARY_SONGS.find(s => s.id === song.id);
        if (libSong) libSong.cover = fetchedUrl;
        persistData();
        applySongCoverToUI(fetchedUrl);
        renderSongList();
      }
    } catch(e) {
      console.warn('On-demand cover fetch failed', e);
    }
  }

  const coverUrl = song ? (song.cover || '') : '';
  if (coverUrl) {
    imgEl.src = coverUrl;
    imgEl.style.display = 'block';
    if (placeholderEl) placeholderEl.style.display = 'none';
    if (saveBtn) saveBtn.style.display = 'block';
  } else {
    imgEl.removeAttribute('src');
    imgEl.style.display = 'none';
    if (placeholderEl) {
      placeholderEl.textContent = '暂无独立封面';
      placeholderEl.style.display = 'block';
    }
    if (saveBtn) saveBtn.style.display = 'none';
  }
}

function triggerCustomSongCoverUpload() {
  const input = document.getElementById('songCoverFileInput');
  if (input) {
    input.value = '';
    input.click();
  }
}

async function handleCustomSongCoverUpload(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;

  toast('正在压缩处理封面...');
  const dataUrl = await compressImageFile(file, 360, 360, 0.82);
  if (!dataUrl || !currentCoverPreviewSong) return;

  currentCoverPreviewSong.cover = dataUrl;

    // 同步更新全部歌曲库
    const libSong = ALL_LIBRARY_SONGS.find(s => s.id === currentCoverPreviewSong.id);
    if (libSong) libSong.cover = dataUrl;

    // 同步更新播放队列
    const qSong = currentPlaybackQueue.find(s => s.id === currentCoverPreviewSong.id);
    if (qSong) qSong.cover = dataUrl;

    // 同步更新各大歌单中的该歌曲
    VINYL_ALBUMS.forEach(alb => {
      if (alb.songs) {
        const aSong = alb.songs.find(s => s.id === currentCoverPreviewSong.id);
        if (aSong) aSong.cover = dataUrl;
      }
    });

    persistData();

    // 刷新弹窗预览
    const imgEl = document.getElementById('coverPreviewImg');
    const placeholderEl = document.getElementById('coverPreviewPlaceholder');
    const saveBtn = document.getElementById('coverSaveBtn');
    if (imgEl) {
      imgEl.src = dataUrl;
      imgEl.style.display = 'block';
    }
    if (placeholderEl) placeholderEl.style.display = 'none';
    if (saveBtn) saveBtn.style.display = 'block';

    // 若正播放该曲目，实时刷新转盘外观
    const curSong = currentPlaybackQueue[currentIndex];
    if (curSong && curSong.id === currentCoverPreviewSong.id) {
      applySongCoverToUI(dataUrl);
    }

    renderSongList();
    renderDrawerList();
    if (document.getElementById('viewPlaylistDetail').classList.contains('active')) {
      openPlaylistDetail(activeRadioIndex);
    }

    toast('已成功更换歌曲封面');
}

function closeCoverPreviewModal(e) {
  if (e && e.target !== document.getElementById('coverPreviewModal') && !e.target.closest('.modern-pill-cancel')) return;
  const modal = document.getElementById('coverPreviewModal');
  if (modal) modal.classList.remove('active');
}

async function saveCoverImageToDevice() {
  if (!currentCoverPreviewSong || !currentCoverPreviewSong.cover) {
    toast('当前歌曲无有效封面可供保存');
    return;
  }
  const song = currentCoverPreviewSong;
  const coverUrl = song.cover;
  const safeTitle = (song.title || '未知歌曲').replace(/[\\/:*?"<>|]/g, '_');
  const safeArtist = (song.artist || '未知歌手').replace(/[\\/:*?"<>|]/g, '_');
  const filename = `${safeArtist} - ${safeTitle}_封面.jpg`;

  try {
    if (coverUrl.startsWith('blob:')) {
      const a = document.createElement('a');
      a.href = coverUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast(`已保存封面图片《${filename}》`);
      return;
    }

    const res = await fetch(coverUrl);
    if (!res.ok) throw new Error('Fetch cover failed');
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 3000);
    toast(`已保存封面图片《${filename}》`);
  } catch(err) {
    console.warn('Cover download fallback', err);
    try {
      const ifr = document.createElement('iframe');
      ifr.style.display = 'none';
      ifr.src = coverUrl;
      document.body.appendChild(ifr);
      setTimeout(() => document.body.removeChild(ifr), 3000);
      toast(`已发起封面图片保存`);
    } catch(e) {
      toast(`保存封面受限，请长按图片保存`);
    }
  }
}

/* ================== 原生 ID3v2 标签解析（提取内嵌 APIC 封面与信息） ================== */
function extractID3CoverAndMetadata(file) {
  return new Promise((resolve) => {
    if (!file) return resolve({ title: '', artist: '', coverUrl: '', coverBlob: null, lrc: '' });
    const slice = file.slice(0, 1024 * 1024);
    const reader = new FileReader();

    reader.onload = function(e) {
      const buffer = e.target.result;
      const view = new DataView(buffer);
      const result = {
        title: '',
        artist: '',
        coverUrl: '',
        coverBlob: null,
        lrc: ''
      };

      try {
        if (buffer.byteLength < 10) return resolve(result);

        const id3Tag = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2));
        if (id3Tag !== 'ID3') return resolve(result);

        const versionMajor = view.getUint8(3);
        const tagSize = ((view.getUint8(6) & 0x7f) << 21) |
                        ((view.getUint8(7) & 0x7f) << 14) |
                        ((view.getUint8(8) & 0x7f) << 7)  |
                        (view.getUint8(9) & 0x7f);

        let offset = 10;
        const maxOffset = Math.min(buffer.byteLength, 10 + tagSize);

        while (offset + 10 < maxOffset) {
          const frameId = String.fromCharCode(
            view.getUint8(offset),
            view.getUint8(offset + 1),
            view.getUint8(offset + 2),
            view.getUint8(offset + 3)
          );

          if (frameId.charCodeAt(0) === 0) break;

          let frameSize = 0;
          if (versionMajor === 4) {
            frameSize = ((view.getUint8(offset + 4) & 0x7f) << 21) |
                        ((view.getUint8(offset + 5) & 0x7f) << 14) |
                        ((view.getUint8(offset + 6) & 0x7f) << 7)  |
                        (view.getUint8(offset + 7) & 0x7f);
          } else {
            frameSize = view.getUint32(offset + 4, false);
          }

          if (frameSize <= 0 || offset + 10 + frameSize > buffer.byteLength) {
            break;
          }

          const frameBodyOffset = offset + 10;

          if (frameId === 'TIT2' && !result.title) {
            result.title = decodeTextFrame(view, frameBodyOffset, frameSize);
          } else if (frameId === 'TPE1' && !result.artist) {
            result.artist = decodeTextFrame(view, frameBodyOffset, frameSize);
          } else if (frameId === 'APIC' && !result.coverUrl) {
            const coverInfo = decodeApicFrame(buffer, frameBodyOffset, frameSize);
            if (coverInfo) {
              result.coverUrl = coverInfo.url;
              result.coverBlob = coverInfo.blob;
            }
          } else if (frameId === 'USLT' && !result.lrc) {
            result.lrc = decodeUsltFrame(view, frameBodyOffset, frameSize);
          }

          offset += 10 + frameSize;
        }
      } catch (err) {
        console.warn('ID3 parse error:', err);
      }

      resolve(result);
    };

    reader.onerror = function() {
      resolve({ title: '', artist: '', coverUrl: '', coverBlob: null });
    };

    reader.readAsArrayBuffer(slice);
  });
}

function decodeUsltFrame(view, offset, size) {
  if (size <= 5) return '';
  const encoding = view.getUint8(offset);
  let pos = offset + 4; // 跳过 1 字节编码 + 3 字节语言代码
  const maxPos = offset + size;

  // 跨过以 null 结尾的内容描述符（Content Descriptor）
  if (encoding === 1 || encoding === 2) {
    while (pos + 1 < maxPos) {
      if (view.getUint8(pos) === 0 && view.getUint8(pos + 1) === 0) {
        pos += 2;
        break;
      }
      pos += 2;
    }
  } else {
    while (pos < maxPos) {
      if (view.getUint8(pos) === 0) {
        pos += 1;
        break;
      }
      pos += 1;
    }
  }

  if (pos >= maxPos) return '';
  const bytes = new Uint8Array(view.buffer, pos, maxPos - pos);
  try {
    if (encoding === 0) {
      return new TextDecoder('latin1').decode(bytes).replace(/\0+$/, '').trim();
    } else if (encoding === 1) {
      return new TextDecoder('utf-16').decode(bytes).replace(/\0+$/, '').trim();
    } else if (encoding === 2) {
      return new TextDecoder('utf-16be').decode(bytes).replace(/\0+$/, '').trim();
    } else if (encoding === 3) {
      return new TextDecoder('utf-8').decode(bytes).replace(/\0+$/, '').trim();
    }
  } catch(e) {}
  return '';
}

function decodeTextFrame(view, offset, size) {
  if (size <= 1) return '';
  const encoding = view.getUint8(offset);
  const bytes = new Uint8Array(view.buffer, offset + 1, size - 1);
  try {
    if (encoding === 0) {
      return new TextDecoder('latin1').decode(bytes).replace(/\0+$/, '').trim();
    } else if (encoding === 1) {
      return new TextDecoder('utf-16').decode(bytes).replace(/\0+$/, '').trim();
    } else if (encoding === 2) {
      return new TextDecoder('utf-16be').decode(bytes).replace(/\0+$/, '').trim();
    } else if (encoding === 3) {
      return new TextDecoder('utf-8').decode(bytes).replace(/\0+$/, '').trim();
    }
  } catch(e) {}
  return '';
}

function decodeApicFrame(buffer, offset, size) {
  if (size < 10) return null;
  const view = new DataView(buffer, offset, size);
  const encoding = view.getUint8(0);
  let pos = 1;

  let mimeType = '';
  while (pos < size && view.getUint8(pos) !== 0) {
    mimeType += String.fromCharCode(view.getUint8(pos));
    pos++;
  }
  pos++;

  if (pos >= size) return null;
  pos++; // picture type

  if (encoding === 1 || encoding === 2) {
    while (pos + 1 < size && !(view.getUint8(pos) === 0 && view.getUint8(pos + 1) === 0)) {
      pos += 2;
    }
    pos += 2;
  } else {
    while (pos < size && view.getUint8(pos) !== 0) {
      pos++;
    }
    pos++;
  }

  if (pos >= size) return null;

  if (!mimeType || mimeType === '-->') {
    mimeType = 'image/jpeg';
  }

  const imgData = buffer.slice(offset + pos, offset + size);
  const blob = new Blob([imgData], { type: mimeType });
  const url = URL.createObjectURL(blob);
  return { url, blob };
}

function triggerFileImport() { document.getElementById('audioFileInput').click(); }
async function handleAudioImport(e) {
  const files = e.target.files;
  if (!files || !files.length) return;
  const localAlb = VINYL_ALBUMS.find(a => a.id === 'alb_local') || VINYL_ALBUMS[2];

  // 原生层注入的真实 content:// 地址（持久授权，原生引擎可直接播放）；仅在数量完全一致时采信
  const pickedUris = (window.__lastPickedAudioUris && Array.isArray(window.__lastPickedAudioUris)
    && window.__lastPickedAudioUris.length === files.length
    && window.__lastPickedAudioUris.every(u => typeof u === 'string' && u.startsWith('content://')))
      ? window.__lastPickedAudioUris : null;
  window.__lastPickedAudioUris = null;

  toast('正在解析本地音频与内嵌封面...');

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const defaultTitle = file.name.replace(/\.[^/.]+$/, '');
    let title = defaultTitle;
    let artist = '本地乐曲';
    let coverUrl = '';

    try {
      const meta = await extractID3CoverAndMetadata(file);
      if (meta.title) title = meta.title;
      if (meta.artist) artist = meta.artist;
      if (meta.coverUrl) coverUrl = meta.coverUrl;
    } catch(err) {
      console.warn('Extract ID3 failed for ' + file.name, err);
    }

    const newTrack = {
      id: 'local-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
      title: title,
      artist: artist,
      album: '本地导入',
      duration: 180,
      // 原生环境存系统持久授权的 content 地址（重启后仍可播放）；纯网页环境回退 blob（仅当次会话有效）
      fileUrl: (pickedUris && pickedUris[i]) ? pickedUris[i] : URL.createObjectURL(file),
      cover: coverUrl,
      lrc: (meta && meta.lrc) ? meta.lrc : '',
      isLocal: true,
      isFav: false
    };

    ALL_LIBRARY_SONGS.unshift(newTrack);
    if (localAlb && !localAlb.songs.some(s => s.id === newTrack.id)) {
      localAlb.songs.unshift(newTrack);
    }
    currentPlaybackQueue.unshift(newTrack);
  }

  persistData();
  playSongAtQueue(0);
  renderSongList();
  renderDrawerList();
  toast(`已成功导入 ${files.length} 首本地歌曲并解析封面`);
}

init();
if (typeof initProgressBarDrag === 'function') initProgressBarDrag();
if (typeof updateDesktopLyricsUI === 'function') updateDesktopLyricsUI();
