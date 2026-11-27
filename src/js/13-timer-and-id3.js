/* ================== 定时关闭功能 ================== */
let currentSleepTimerType = 'off'; // 'off' | 'time' | 'track'
let sleepTimerTargetTime = 0;
let sleepTimerTotalMinutes = 0;
let sleepTimerIntervalId = null;
let isSleepFinishTrackEnabled = localStorage.getItem('lingxi_sleep_finish_track') === 'true';

function updateSleepFinishTrackUI() {
  const toggle = document.getElementById('prefSleepFinishTrackToggle');
  const desc = document.getElementById('prefSleepFinishTrackDesc');
  if (toggle) toggle.classList.toggle('active', isSleepFinishTrackEnabled);
  if (desc) {
    desc.textContent = isSleepFinishTrackEnabled
      ? '定时关闭倒计时结束时等待当前歌曲播完再暂停，避免中途截断'
      : '关闭后倒计时归零即刻暂停播放，不等待当前歌曲结束';
  }
}

function toggleSleepFinishTrackSetting() {
  isSleepFinishTrackEnabled = !isSleepFinishTrackEnabled;
  localStorage.setItem('lingxi_sleep_finish_track', isSleepFinishTrackEnabled ? 'true' : 'false');
  updateSleepFinishTrackUI();
  toast(isSleepFinishTrackEnabled ? '已开启定时结束后播完当前歌曲' : '已关闭定时结束后播完当前歌曲');
}

const SLEEP_TIMER_STOPS = [
  { type: 'off', mins: 0, label: '未开启' },
  { type: 'time', mins: 10, label: '10 分钟' },
  { type: 'time', mins: 20, label: '20 分钟' },
  { type: 'time', mins: 30, label: '30 分钟' },
  { type: 'time', mins: 45, label: '45 分钟' },
  { type: 'time', mins: 60, label: '60 分钟' },
  { type: 'time', mins: 90, label: '90 分钟' },
  { type: 'time', mins: 120, label: '120 分钟' },
  { type: 'time', mins: 180, label: '180 分钟' }
];
let sleepTimerDraftStep = 0;
let sleepTimerInitialStep = 0;

function openSleepTimerModal() {
  const modal = document.getElementById('sleepTimerModal');
  if (!modal) return;
  updateSleepTimerOptionSelection();
  modal.classList.add('active');
}

function closeSleepTimerModal(e) {
  if (!e || e.target === e.currentTarget || (e.target && e.target.classList && (e.target.classList.contains('sheet-modal-overlay') || e.target.classList.contains('voice-central-modal-overlay') || e.target.classList.contains('modern-dialog-backdrop') || e.target.classList.contains('modern-pill-cancel')))) {
    const modal = document.getElementById('sleepTimerModal');
    if (modal) {
      modal.classList.remove('active');
      modal.querySelectorAll('.m3-ripple-ink').forEach(r => r.remove());
    }
  }
}

function formatSleepCountdownMMSS(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function updateSleepTimerOptionSelection() {
  const optOff = document.getElementById('sleepOptOff');
  const opt15 = document.getElementById('sleepOpt15');
  const opt30 = document.getElementById('sleepOpt30');
  const opt60 = document.getElementById('sleepOpt60');
  const optTrack = document.getElementById('sleepOptTrack');
  const optCustom = document.getElementById('sleepOptCustom');
  const lbl15 = document.getElementById('sleepOpt15Label');
  const lbl30 = document.getElementById('sleepOpt30Label');
  const lbl60 = document.getElementById('sleepOpt60Label');
  const lblCustom = document.getElementById('sleepTimerCustomLabel');

  if (lbl15) lbl15.textContent = '15:00';
  if (lbl30) lbl30.textContent = '30:00';
  if (lbl60) lbl60.textContent = '60:00';
  if (lblCustom) lblCustom.textContent = '自定义';

  [optOff, opt15, opt30, opt60, optTrack, optCustom].forEach(el => {
    if (el) el.classList.remove('selected');
  });

  if (currentSleepTimerType === 'off') {
    if (optOff) optOff.classList.add('selected');
  } else if (currentSleepTimerType === 'track') {
    if (optTrack) optTrack.classList.add('selected');
  } else if (currentSleepTimerType === 'time') {
    const remainMs = Math.max(0, sleepTimerTargetTime - Date.now());
    const remainText = formatSleepCountdownMMSS(remainMs);
    if (sleepTimerTotalMinutes === 15) {
      if (opt15) opt15.classList.add('selected');
      if (lbl15) lbl15.textContent = remainText;
    } else if (sleepTimerTotalMinutes === 30) {
      if (opt30) opt30.classList.add('selected');
      if (lbl30) lbl30.textContent = remainText;
    } else if (sleepTimerTotalMinutes === 60) {
      if (opt60) opt60.classList.add('selected');
      if (lbl60) lbl60.textContent = remainText;
    } else {
      if (optCustom) optCustom.classList.add('selected');
      if (lblCustom) lblCustom.textContent = `自定义 (${remainText})`;
    }
  }
}

function selectSleepTimer(type, mins) {
  closeSleepTimerModal();
  if (type === 'off') {
    cancelSleepTimer(true);
    return;
  }
  if (type === 'track') {
    cancelSleepTimer(false);
    currentSleepTimerType = 'track';
    sleepTimerTargetTime = 0;
    sleepTimerTotalMinutes = 0;
    updateSleepTimerUI();
    toast('将在播完当前歌曲后停止播放');
    return;
  }
  if (type === 'time' && mins > 0) {
    startSleepTimerWithMinutes(mins);
  }
}

function selectSleepTimerCustom() {
  closeSleepTimerModal();
  const modal = document.getElementById('sleepTimerCustomModal');
  const input = document.getElementById('sleepTimerCustomInput');
  if (input) input.value = (sleepTimerTotalMinutes > 0 ? sleepTimerTotalMinutes : 20);
  onSleepTimerCustomInputChanged(input);
  if (modal) modal.classList.add('active');
  if (input) setTimeout(() => input.focus(), 80);
}

function onSleepTimerCustomInputChanged(input) {
  const btn = document.getElementById('btnConfirmSleepTimerCustom');
  if (!btn) return;
  const mins = parseInt(input ? input.value : '', 10);
  const isValid = !isNaN(mins) && mins >= 1 && mins <= 720;
  btn.classList.toggle('ready', isValid);
}
window.onSleepTimerCustomInputChanged = onSleepTimerCustomInputChanged;

function closeSleepTimerCustomModal(e) {
  if (e) {
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
    if (typeof e.preventDefault === 'function') e.preventDefault();
  }
  const modal = document.getElementById('sleepTimerCustomModal');
  const input = document.getElementById('sleepTimerCustomInput');
  if (input) input.blur();
  if (modal) modal.classList.remove('active');
  if (typeof forceResetViewportScroll === 'function') forceResetViewportScroll();
}

function confirmSleepTimerCustom() {
  const input = document.getElementById('sleepTimerCustomInput');
  const mins = parseInt(input ? input.value : '', 10);
  if (isNaN(mins) || mins <= 0 || mins > 720) {
    toast('请输入有效分钟数 (1 ~ 720)');
    return;
  }
  if (input) input.blur();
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
  if (customLabel) customLabel.textContent = '自定义';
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
  if (isSleepFinishTrackEnabled && isPlaying) {
    if (sleepTimerIntervalId) {
      clearInterval(sleepTimerIntervalId);
      sleepTimerIntervalId = null;
    }
    currentSleepTimerType = 'track';
    sleepTimerTargetTime = 0;
    sleepTimerTotalMinutes = 0;
    updateSleepTimerUI();
    toast('定时已到，将在播完当前歌曲后停止播放');
    return;
  }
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
  if (typeof updateSleepTimerOptionSelection === 'function') {
    updateSleepTimerOptionSelection();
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

function syncHomeSideDrawerState() {
  try {
    const localProf = typeof getLocalUserProfile === 'function' ? getLocalUserProfile() : { nickname: '灵犀听友', avatarUrl: '' };
    const netease = typeof getNeteaseAccountState === 'function' ? getNeteaseAccountState() : { loggedIn: false };
    const isLinked = !!(netease && netease.loggedIn);
    const displayName = (isLinked && netease.nickname) ? netease.nickname : (localProf.nickname || '灵犀听友');
    const displayAvatar = (isLinked && netease.avatarUrl) ? netease.avatarUrl : (localProf.avatarUrl || '');
    const nameEl = document.getElementById('sideDrawerProfileName');
    const imgEl = document.getElementById('sideDrawerAvatarImg');
    const fallbackEl = document.getElementById('sideDrawerAvatarFallback');
    if (nameEl) {
      nameEl.textContent = displayName;
    }
    if (fallbackEl && !fallbackEl.innerHTML && typeof getCleanListenerAvatarSvg === 'function') {
      fallbackEl.innerHTML = getCleanListenerAvatarSvg(28);
    }
    if (imgEl && fallbackEl) {
      if (displayAvatar && /^(https?:|data:image\/)/i.test(displayAvatar)) {
        imgEl.src = displayAvatar;
        imgEl.style.display = 'block';
        fallbackEl.style.display = 'none';
        imgEl.onerror = () => {
          imgEl.style.display = 'none';
          fallbackEl.style.display = 'flex';
        };
      } else {
        imgEl.removeAttribute('src');
        imgEl.style.display = 'none';
        fallbackEl.style.display = 'flex';
      }
    }
  } catch (e) {
    console.warn('syncHomeSideDrawerState error:', e);
  }
}

function handleSideDrawerProfileClick() {
  closeHomeSideDrawer();
  if (typeof switchBottomTab === 'function') switchBottomTab('mine');
}

let _sideDrawerSwipeBound = false;
function bindHomeSideDrawerSwipeClose() {
  if (_sideDrawerSwipeBound) return;
  const drawer = document.getElementById('homeSideDrawer');
  if (!drawer) return;
  _sideDrawerSwipeBound = true;
  let sx = 0, sy = 0, tracking = false;
  drawer.addEventListener('touchstart', (e) => {
    if (!drawer.classList.contains('open') || !e.touches || e.touches.length !== 1) return;
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    tracking = true;
  }, { passive: true });
  drawer.addEventListener('touchend', (e) => {
    if (!tracking || !e.changedTouches || !e.changedTouches.length) return;
    tracking = false;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (dx < -55 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      closeHomeSideDrawer();
    }
  }, { passive: true });
}

function openSettingsHubSubpage() {
  const el = document.getElementById('viewSettingsHub');
  if (el) el.classList.add('active');
  if (typeof updateSettingsSummary === 'function') updateSettingsSummary();
  if (typeof updateApiDescText === 'function') updateApiDescText();
  if (typeof updateCacheStorageDisplay === 'function') updateCacheStorageDisplay();
}

function closeSettingsHubSubpage() {
  const el = document.getElementById('viewSettingsHub');
  if (el) el.classList.remove('active');
}

function openHomeSideDrawer() {
  openSettingsHubSubpage();
}

function closeHomeSideDrawer() {
  const drawer = document.getElementById('homeSideDrawer');
  const backdrop = document.getElementById('homeSideDrawerBackdrop');
  if (drawer) drawer.classList.remove('open');
  if (backdrop) backdrop.classList.remove('open');
  document.body.classList.remove('home-sidebar-open');
}

function closeHomeSideDrawerSilent() {
  const drawer = document.getElementById('homeSideDrawer');
  const backdrop = document.getElementById('homeSideDrawerBackdrop');
  if (drawer) drawer.style.transition = 'none';
  if (backdrop) backdrop.style.transition = 'none';
  if (drawer) drawer.classList.remove('open');
  if (backdrop) backdrop.classList.remove('open');
  document.body.classList.remove('home-sidebar-open');
  if (drawer) void drawer.offsetWidth;
  requestAnimationFrame(() => {
    if (drawer) drawer.style.transition = '';
    if (backdrop) backdrop.style.transition = '';
  });
}

function handleSystemBack() {
  const sideDrawer = document.getElementById('homeSideDrawer');
  const activeSettingsSub = document.querySelector('#viewThemeSettings.active, #viewPreferencesSettings.active, #viewDataStorageSubpage.active, #viewApiSourcesSubpage.active');
  if (sideDrawer && sideDrawer.classList.contains('open') && !activeSettingsSub) {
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
  const mineAvatarSheetM = document.getElementById('mineAvatarActionSheet');
  const mineAvatarPrevM = document.getElementById('mineAvatarPreviewModal');
  const mineProfileSubP = document.getElementById('viewProfileSubpage');
  const mineProfileM = document.getElementById('mineProfileEditModal');
  const neteaseLoginM = document.getElementById('neteaseLoginModal');
  const createPlaylistM = document.getElementById('createPlaylistModalOverlay');
  const guideM = document.getElementById('beginnerGuideModal');
  const qualityM = document.getElementById('audioQualityModal');
  const sourceM = document.getElementById('sourceSwitchModal');
  const coverM = document.getElementById('coverPreviewModal');
  const uniConfirm = document.getElementById('universalConfirmModal');
  const apiSourceFormM = document.getElementById('apiSourceFormModal');
  const configM = document.getElementById('apiConfigModal');
  const customApiM = document.getElementById('customApiModal');
  const updateModal = document.getElementById('appUpdateModal');
  const backupModal = document.getElementById('libraryBackupModal');
  const chooseModal = document.getElementById('choosePlaylistModal');
  const menu = document.getElementById('songMenuOverlay');
  const playlistCoverSheet = document.getElementById('playlistCoverSheetModal');
  const playlistMenu = document.getElementById('playlistCornerMenu');
  const drawer = document.getElementById('playlistDrawer');
  const fullP = document.getElementById('viewPlayerFull');
  const themeP = document.getElementById('viewThemeSettings');
  const prefP = document.getElementById('viewPreferencesSettings');
  const dataStorageP = document.getElementById('viewDataStorageSubpage');
  const apiSourcesP = document.getElementById('viewApiSourcesSubpage');
  const settingsHubP = document.getElementById('viewSettingsHub');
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
  const openPageMenu = document.querySelector('#squareFilterMenu.open, #squareMoreMenu.open, #squareModeMenu.open, #discoverCategoryMenu.open, #librarySwitchMenu.open, #libraryMoreMenu.open');
  if (openPageMenu) {
    if (typeof closeAllPageMenus === 'function') closeAllPageMenus();
    return;
  }

  if (mineAvatarSheetM && mineAvatarSheetM.classList.contains('active')) closeMineAvatarActionSheet();
  else if (mineAvatarPrevM && mineAvatarPrevM.classList.contains('active')) closeMineAvatarPreviewModal();
  else if (mineProfileM && mineProfileM.classList.contains('active')) closeMineProfileEditModal();
  else if (neteaseLoginM && neteaseLoginM.classList.contains('active')) closeNeteaseLoginModal();
  else if (createPlaylistM && createPlaylistM.classList.contains('active')) closeCreatePlaylistModal();
  else if (guideM && guideM.classList.contains('active')) closeBeginnerGuideModal();
  else if (qualityM && qualityM.classList.contains('active')) closeQualityModal();
  else if (sourceM && sourceM.classList.contains('active')) closeSourceSwitchModal();
  else if (coverM && coverM.classList.contains('active')) closeCoverPreviewModal();
  else if (uniConfirm && uniConfirm.classList.contains('active')) closeUniversalConfirmModal();
  else if (apiSourceFormM && apiSourceFormM.classList.contains('active')) closeApiSourceFormModal();
  else if (customApiM && customApiM.classList.contains('active')) closeCustomApiModal();
  else if (configM && configM.classList.contains('active')) closeApiConfigModal();
  else if (updateModal && updateModal.classList.contains('active')) closeAppUpdateModalDirect();
  else if (backupModal && backupModal.classList.contains('active')) {
    if (typeof closeLibraryBackupModal === 'function') closeLibraryBackupModal();
  }
  else if (chooseModal && chooseModal.classList.contains('active')) chooseModal.classList.remove('active');
  else if (menu && menu.classList.contains('active')) closeSongMenu();
  else if (playlistCoverSheet && playlistCoverSheet.classList.contains('active')) closePlaylistCoverSheet();
  else if (playlistMenu && playlistMenu.classList.contains('active')) closePlaylistMenu();
  else if (drawer && drawer.classList.contains('open')) closePlaylistDrawer();
  else if (fullP && fullP.classList.contains('active')) handleHeaderBackClick();
  else if (apiSourcesP && apiSourcesP.classList.contains('active')) closeApiSourcesSubpage();
  else if (dataStorageP && dataStorageP.classList.contains('active')) closeDataStorageSubpage();
  else if (prefP && prefP.classList.contains('active')) closePreferencesSubpage();
  else if (themeP && themeP.classList.contains('active')) closeThemeSettingsSubpage();
  else if (mineProfileSubP && mineProfileSubP.classList.contains('active')) closeMineProfileSubpage();
  else if (settingsHubP && settingsHubP.classList.contains('active')) closeSettingsHubSubpage();
  else if (detailP && detailP.classList.contains('active') && detailP.classList.contains('above-search')) closePlaylistDetail();
  else if (searchP && searchP.classList.contains('active')) closeSearchView();
  else if (editP && editP.classList.contains('active')) closeEditPlaylistPage();
  else if (detailP && detailP.classList.contains('active')) closePlaylistDetail();
  else if (paneSettings && paneSettings.classList.contains('active')) {
    switchBottomTab('discover');
  } else if (document.getElementById('panePlaylistSquare') && document.getElementById('panePlaylistSquare').classList.contains('active')) {
    switchBottomTab('discover');
  } else if (typeof isLibrarySearchOpen === 'function' && isLibrarySearchOpen()) {
    if (typeof closeLibrarySearch === 'function') closeLibrarySearch();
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
  const apiSourceFormM = document.getElementById('apiSourceFormModal');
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
function toast(msg, duration) {
  const el = document.getElementById('toastMsg');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  /* 报错类文案通常更长，给足阅读时间；普通提示维持原来的轻快节奏 */
  const hold = Number(duration) > 0 ? Number(duration) : 1400;
  toastTimer = setTimeout(() => el.classList.remove('show'), hold);
}

let currentThemeMode = localStorage.getItem('yyrc_theme_mode') || 'auto'; // 'auto' | 'dark' | 'light'

function applyThemeMode() {
  const isSystemDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  let effectiveDark = false;
  if (currentThemeMode === 'auto' || currentThemeMode === 'system') {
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
  window._openingPlaylistFromSearch = false;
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
      if (typeof closeSearchView === 'function') closeSearchView(true);
    }
  }
  const detailView = document.getElementById('viewPlaylistDetail');
  if (detailView) {
    if (detailView._aboveSearchTimer) {
      clearTimeout(detailView._aboveSearchTimer);
      detailView._aboveSearchTimer = null;
    }
    if (detailView.classList.contains('active')) {
      dismissedAny = true;
      if (typeof closePlaylistDetail === 'function') closePlaylistDetail();
    }
    detailView.classList.remove('above-search');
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
  const prefView = document.getElementById('viewPreferencesSettings');
  if (prefView && prefView.classList.contains('active')) {
    dismissedAny = true;
    if (typeof closePreferencesSubpage === 'function') closePreferencesSubpage();
  }
  const dataStorageView = document.getElementById('viewDataStorageSubpage');
  if (dataStorageView && dataStorageView.classList.contains('active')) {
    dismissedAny = true;
    if (typeof closeDataStorageSubpage === 'function') closeDataStorageSubpage();
  }
  const apiSourcesView = document.getElementById('viewApiSourcesSubpage');
  if (apiSourcesView && apiSourcesView.classList.contains('active')) {
    dismissedAny = true;
    if (typeof closeApiSourcesSubpage === 'function') closeApiSourcesSubpage();
  }
  const settingsHubView = document.getElementById('viewSettingsHub');
  if (settingsHubView && settingsHubView.classList.contains('active')) {
    dismissedAny = true;
    closeSettingsHubSubpage();
  }
  const profileSubView = document.getElementById('viewProfileSubpage');
  if (profileSubView && profileSubView.classList.contains('active')) {
    dismissedAny = true;
    if (typeof closeMineProfileSubpage === 'function') closeMineProfileSubpage();
  }
  return dismissedAny;
}

let _lastMainTabKey = 'discover';
let _bottomNavPillInited = false;

function updateBottomNavPill(immediate) {
  const nav = document.querySelector('.xianyin-bottom-nav');
  const pill = document.getElementById('bottomNavPill');
  if (!nav || !pill) return;
  const items = Array.from(nav.querySelectorAll('.bottom-tab-item'));
  const activeIdx = items.findIndex(el => el.classList.contains('active'));
  if (activeIdx === -1) {
    pill.classList.remove('ready');
    return;
  }
  const navRect = nav.getBoundingClientRect();
  if (!navRect.width) return;

  // 4 格均分等宽，精确计算柔墨滑块落位
  const padX = 5;
  const innerWidth = Math.max(0, navRect.width - padX * 2);
  const pillWidth = innerWidth / items.length;
  const leftX = padX + activeIdx * pillWidth;

  if (immediate || !_bottomNavPillInited || !pill.classList.contains('ready')) {
    pill.classList.add('no-anim');
    pill.style.width = `${pillWidth.toFixed(1)}px`;
    pill.style.transform = `translate3d(${leftX.toFixed(1)}px, 0, 0)`;
    pill.classList.add('ready');
    void pill.offsetWidth;
    pill.classList.remove('no-anim');
    _bottomNavPillInited = true;
  } else {
    pill.style.width = `${pillWidth.toFixed(1)}px`;
    pill.style.transform = `translate3d(${leftX.toFixed(1)}px, 0, 0)`;
    pill.classList.add('ready');
  }
}

function triggerBottomTabFillAnim(tabBtn) {
  if (!tabBtn) return;
  tabBtn.classList.remove('tab-animating');
  void tabBtn.offsetWidth;
  tabBtn.classList.add('tab-animating');
  if (tabBtn._tabFillTimer) clearTimeout(tabBtn._tabFillTimer);
  tabBtn._tabFillTimer = setTimeout(() => {
    tabBtn.classList.remove('tab-animating');
    tabBtn._tabFillTimer = null;
  }, 400);
}

function getActiveHeaderLeftTitleContext() {
  const paneSquare = document.getElementById('panePlaylistSquare');
  const paneLibrary = document.getElementById('paneLibrary');
  const paneSettings = document.getElementById('paneSettings');
  if (paneSquare && paneSquare.classList.contains('active')) {
    const scroller = paneSquare.querySelector('.square-grid-scroll') || paneSquare;
    const titleEl = document.getElementById('squareCurrentModeTitle');
    return { scroller, text: titleEl ? titleEl.textContent.trim() : '歌单广场', isMine: false };
  }
  if (paneLibrary && paneLibrary.classList.contains('active')) {
    const scroller = paneLibrary.querySelector('.song-list-panel') || paneLibrary;
    const titleEl = document.getElementById('songListPanelTitle');
    return { scroller, text: titleEl ? titleEl.textContent.trim() : '全部歌曲', isMine: false };
  }
  if (paneSettings && paneSettings.classList.contains('active')) {
    const scroller = paneSettings.querySelector('.mine-space-body') || paneSettings;
    const nameEl = document.getElementById('mineProfileName');
    const nameText = nameEl && nameEl.textContent.trim() ? nameEl.textContent.trim() : '我的';
    return { scroller, text: nameText, isMine: true };
  }
  const paneDiscover = document.getElementById('paneDiscover');
  const titleEl = paneDiscover ? paneDiscover.querySelector('.discover-page-title') : null;
  return { scroller: paneDiscover, text: titleEl ? titleEl.textContent.trim() : '每日推荐', isMine: false };
}

function syncHeaderLeftAvatarForMine(show) {
  const avatarWrap = document.getElementById('headerLeftAvatar');
  const avatarImg = document.getElementById('headerLeftAvatarImg');
  const avatarFallback = document.getElementById('headerLeftAvatarFallback');
  if (!avatarWrap) return;
  if (!show) {
    avatarWrap.style.display = 'none';
    return;
  }
  avatarWrap.style.display = 'inline-flex';
  const srcImg = document.getElementById('mineProfileAvatarImg');
  const srcFallback = document.getElementById('mineProfileAvatarFallback');
  const hasRealImg = srcImg && srcImg.style.display !== 'none' && srcImg.getAttribute('src');
  if (hasRealImg && avatarImg) {
    if (avatarImg.getAttribute('src') !== srcImg.getAttribute('src')) {
      avatarImg.setAttribute('src', srcImg.getAttribute('src'));
    }
    avatarImg.style.display = 'block';
    if (avatarFallback) avatarFallback.style.display = 'none';
  } else {
    if (avatarImg) avatarImg.style.display = 'none';
    if (avatarFallback) {
      avatarFallback.style.display = 'flex';
      if (srcFallback && avatarFallback.innerHTML !== srcFallback.innerHTML) {
        avatarFallback.innerHTML = srcFallback.innerHTML;
      }
    }
  }
}

function syncHeaderLeftTitleByScroll() {
  const header = document.getElementById('listenHeaderBar');
  const leftTitle = document.getElementById('headerLeftTitle');
  const leftTitleText = document.getElementById('headerLeftTitleText');
  if (!header || !leftTitle) return;

  const ctx = getActiveHeaderLeftTitleContext();
  const scrollTop = ctx.scroller ? ctx.scroller.scrollTop : 0;

  if (scrollTop > 8) {
    header.classList.add('header-scrolled');
  } else {
    header.classList.remove('header-scrolled');
  }

  const textTarget = leftTitleText || leftTitle;
  if (textTarget.textContent !== ctx.text) {
    textTarget.textContent = ctx.text;
  }
  syncHeaderLeftAvatarForMine(Boolean(ctx.isMine));
  leftTitle.classList.toggle('visible', scrollTop > 32);
}

function scrollActiveMainPaneToTop() {
  const ctx = getActiveHeaderLeftTitleContext();
  if (ctx && ctx.scroller && ctx.scroller.scrollTop > 0) {
    ctx.scroller.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function bindMainPaneScrollHeaders() {
  if (window._mainPaneHeaderScrollBound) return;
  window._mainPaneHeaderScrollBound = true;
  const targets = [
    document.getElementById('paneDiscover'),
    document.querySelector('#panePlaylistSquare .square-grid-scroll'),
    document.querySelector('#paneLibrary .song-list-panel'),
    document.querySelector('#paneSettings .mine-space-body') || document.getElementById('paneSettings')
  ];
  targets.forEach(el => {
    if (!el) return;
    el.addEventListener('scroll', syncHeaderLeftTitleByScroll, { passive: true });
  });
}

if (typeof window !== 'undefined' && !window._bottomNavPillResizeBound) {
  window._bottomNavPillResizeBound = true;
  window.addEventListener('resize', () => updateBottomNavPill(true));
  const initNavPill = () => {
    bindMainPaneScrollHeaders();
    requestAnimationFrame(() => {
      updateBottomNavPill(true);
      syncHeaderLeftTitleByScroll();
    });
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initNavPill);
  } else {
    initNavPill();
  }
}

function syncBottomNavActiveState(triggerAnim) {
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

  const isDiscoverActive = !inPlayer && !inSettings && !inLibrary && !inSquare;
  const isSquareActive = !inPlayer && inSquare;
  const isLibraryActive = !inPlayer && inLibrary;
  const isSettingsActive = !inPlayer && inSettings;

  if (btnDiscover) btnDiscover.classList.toggle('active', isDiscoverActive);
  if (btnSquare) btnSquare.classList.toggle('active', isSquareActive);
  if (btnLibrary) btnLibrary.classList.toggle('active', isLibraryActive);
  if (btnSettings) btnSettings.classList.toggle('active', isSettingsActive);

  if (triggerAnim) {
    const activeBtn = isSquareActive ? btnSquare : (isLibraryActive ? btnLibrary : (isSettingsActive ? btnSettings : (isDiscoverActive ? btnDiscover : null)));
    triggerBottomTabFillAnim(activeBtn);
  }

  updateBottomNavPill(false);
  syncHeaderLeftTitleByScroll();
}

function switchBottomTab(tab, targetHomeTab) {
  const normalizedTab = (tab === 'square' || tab === 'library' || tab === 'settings')
    ? tab
    : (tab === 'mine' ? 'settings' : 'discover');
  const tabChanged = normalizedTab !== _lastMainTabKey;
  _lastMainTabKey = normalizedTab;

  const exitDir = (normalizedTab === 'settings') ? 'to-left' : 'to-right';
  /* 歌单页顶栏右侧只保留筛选按钮 */
  if (typeof closeAllPageMenus === 'function') closeAllPageMenus();
  const headerSearchBtn = document.getElementById('headerSearchBtn');
  if (headerSearchBtn) headerSearchBtn.style.display = '';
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

  if (normalizedTab === 'square') {
    if (typeof isLibrarySearchOpen === 'function' && isLibrarySearchOpen() && typeof closeLibrarySearch === 'function') {
      closeLibrarySearch({ skipScrollRestore: true });
    }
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
    syncBottomNavActiveState(tabChanged);
    if (typeof updateUI === 'function') updateUI();
  } else if (normalizedTab === 'library') {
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
    syncBottomNavActiveState(tabChanged);
    if (typeof updateUI === 'function') updateUI();
  } else if (normalizedTab === 'settings') {
    if (typeof isLibrarySearchOpen === 'function' && isLibrarySearchOpen() && typeof closeLibrarySearch === 'function') {
      closeLibrarySearch({ skipScrollRestore: true });
    }
    document.body.classList.remove('on-home-view');
    document.body.classList.remove('home-on-fav');
    document.body.classList.add('on-mine-view');
    if (typeof exitFavMultiSelectMode === 'function') exitFavMultiSelectMode();
    if (typeof exitHomeMultiSelectMode === 'function') exitHomeMultiSelectMode();
    if (homeTabSlider) homeTabSlider.style.display = 'none';
    if (panePlaylistSquare) panePlaylistSquare.classList.remove('active');
    if (paneLibrary) paneLibrary.classList.remove('active');
    if (paneSettings && tabChanged) {
      paneSettings.classList.add('mine-vinyl-tucked');
    }

    if (homeNavTitles) homeNavTitles.style.display = 'none';
    if (squareNavTitles) squareNavTitles.style.display = 'none';
    if (libraryAlbumPills) libraryAlbumPills.style.display = 'none';
    if (headerActions) headerActions.style.display = 'flex';

    updateCacheStorageDisplay();
    updateDynamicAppVersion();
    if (typeof updateSleepTimerUI === 'function') updateSleepTimerUI();
    if (typeof updateAudioFocusUI === 'function') updateAudioFocusUI();
    if (typeof updateVideoAutoPauseUI === 'function') updateVideoAutoPauseUI();
    if (typeof renderMinePage === 'function') renderMinePage();
    if (paneSettings) {
      paneSettings.classList.add('active');
    }
    syncBottomNavActiveState(tabChanged);
    if (tabChanged && typeof playMineDialIntro === 'function') playMineDialIntro();
    if (typeof updateUI === 'function') updateUI();
  } else {
    // 首页（纯粹单页发现视图，无多余心选与顶部 tab）
    if (typeof isLibrarySearchOpen === 'function' && isLibrarySearchOpen() && typeof closeLibrarySearch === 'function') {
      closeLibrarySearch({ skipScrollRestore: true });
    }
    document.body.classList.remove('on-mine-view');
    document.body.classList.remove('home-on-fav');
    document.body.classList.add('on-home-view');
    if (homeNavTitles) homeNavTitles.style.display = 'none';
    if (squareNavTitles) squareNavTitles.style.display = 'none';
    if (libraryAlbumPills) libraryAlbumPills.style.display = 'none';
    if (settingsNavTitles) settingsNavTitles.style.display = 'none';
    if (headerActions) headerActions.style.display = 'flex';

    if (panePlaylistSquare) panePlaylistSquare.classList.remove('active');
    if (paneSettings) paneSettings.classList.remove('active');
    if (paneLibrary) paneLibrary.classList.remove('active');
    triggerListenWaveTap();

    currentHomeTab = 'discover';
    if (homeTabSlider) homeTabSlider.style.display = 'block';
    if (typeof switchHomeNavTab === 'function') {
      switchHomeNavTab('discover', true);
    }
    syncBottomNavActiveState(tabChanged);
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
    const scroller = document.getElementById('paneDiscover');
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
  // 设置齿轮保持绝对静止，不再触发旋转动效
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

    // meta 必须声明在 try 块之外：块内 const 会让下方 lrc 取值直接抛 ReferenceError，导致本地导入静默失败
    let meta = null;
    try {
      meta = await extractID3CoverAndMetadata(file);
      if (meta.title) title = meta.title;
      if (meta.artist) artist = meta.artist;
      if (meta.coverUrl) coverUrl = meta.coverUrl;
    } catch(err) {
      console.warn('Extract ID3 failed for ' + file.name, err);
    }

    /* 文件名是「歌手 - 歌名」格式且没读到真实歌手时，自动拆出歌手与歌名（兰音Reine - 囍 这种） */
    if (artist === '本地乐曲' && title === defaultTitle && (!meta || !meta.title)) {
      const dashIdx = defaultTitle.indexOf(' - ');
      if (dashIdx > 0 && dashIdx < defaultTitle.length - 3) {
        artist = defaultTitle.slice(0, dashIdx).trim() || artist;
        title = defaultTitle.slice(dashIdx + 3).trim() || title;
      }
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
      lrcSource: (meta && meta.lrc) ? 'id3' : '',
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
