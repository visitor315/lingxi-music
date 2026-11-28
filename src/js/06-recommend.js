/* ================== 灵犀推荐引擎与交互 ================== */
let currentDiscoverSeeds = [];
let isDiscoverLoading = false;

/* ================== 乐库歌单药丸长按删除交互 ================== */
let pillLongPressTimer = null;
let pillLongPressTriggered = false;
let pillTouchStartX = 0;
let pillTouchStartY = 0;

function handlePillTouchStart(e, idx) {
  pillLongPressTriggered = false;
  if (e.touches && e.touches.length > 0) {
    pillTouchStartX = e.touches[0].clientX;
    pillTouchStartY = e.touches[0].clientY;
  }
  if (pillLongPressTimer) clearTimeout(pillLongPressTimer);
  pillLongPressTimer = setTimeout(() => {
    pillLongPressTriggered = true;
    if (navigator.vibrate) {
      try { navigator.vibrate(30); } catch(err) {}
    }
    handlePillLongPress(idx);
    setTimeout(() => {
      pillLongPressTriggered = false;
    }, 600);
  }, 500);
}

function handlePillTouchMove(e) {
  if (!pillLongPressTimer) return;
  if (e.touches && e.touches.length > 0) {
    const dx = Math.abs(e.touches[0].clientX - pillTouchStartX);
    const dy = Math.abs(e.touches[0].clientY - pillTouchStartY);
    if (dx > 8 || dy > 8) {
      clearTimeout(pillLongPressTimer);
      pillLongPressTimer = null;
    }
  }
}

function handlePillTouchEnd() {
  if (pillLongPressTimer) {
    clearTimeout(pillLongPressTimer);
    pillLongPressTimer = null;
  }
}

function handlePillMouseDown(e, idx) {
  if (e.button !== 0) return;
  if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
  pillLongPressTriggered = false;
  pillTouchStartX = e.clientX;
  pillTouchStartY = e.clientY;
  if (pillLongPressTimer) clearTimeout(pillLongPressTimer);
  pillLongPressTimer = setTimeout(() => {
    pillLongPressTriggered = true;
    handlePillLongPress(idx);
    setTimeout(() => {
      pillLongPressTriggered = false;
    }, 600);
  }, 500);
}

function handlePillMouseMove(e) {
  if (!pillLongPressTimer) return;
  const dx = Math.abs(e.clientX - pillTouchStartX);
  const dy = Math.abs(e.clientY - pillTouchStartY);
  if (dx > 8 || dy > 8) {
    clearTimeout(pillLongPressTimer);
    pillLongPressTimer = null;
  }
}

function handlePillMouseUp() {
  if (pillLongPressTimer) {
    clearTimeout(pillLongPressTimer);
    pillLongPressTimer = null;
  }
}

function handlePillContextMenu(e, idx) {
  e.preventDefault();
  e.stopPropagation();
  if (pillLongPressTriggered) return false;
  handlePillLongPress(idx);
  return false;
}

function handlePillClick(e, idx) {
  if (pillLongPressTriggered) {
    pillLongPressTriggered = false;
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    return;
  }
  selectLibraryAlbum(idx);
}

function handlePillLongPress(idx) {
  if (typeof isHomeMultiSelectMode !== 'undefined' && isHomeMultiSelectMode) return;
  if (idx < 0 || idx >= VINYL_ALBUMS.length) return;
  const alb = VINYL_ALBUMS[idx];
  if (!alb) return;

  const isDefaultAlbum = (alb.id === 'alb_all' || alb.id === 'alb_fav' || alb.id === 'alb_local' || idx <= 2);
  if (isDefaultAlbum) {
    toast('系统默认歌单不可删除');
    return;
  }

  openUniversalConfirm({
    title: '删除歌单',
    desc: `确定要删除自建歌单「${alb.title}」吗？其中的歌曲仍将保留在全部歌曲中。`,
    confirmText: '删除歌单',
    isDanger: true,
    onConfirm: () => {
      const wasActive = (activeRadioIndex === idx);
      VINYL_ALBUMS.splice(idx, 1);
      if (libraryTabIndex === idx) {
        libraryTabIndex = 0;
      } else if (libraryTabIndex > idx) {
        libraryTabIndex--;
      }
      if (wasActive) {
        activeRadioIndex = 0;
      } else if (activeRadioIndex > idx) {
        activeRadioIndex--;
      }
      if (typeof saveLibrarySelection === 'function') saveLibrarySelection(libraryTabIndex);
      persistData();
      renderLibraryAlbumPills();
      renderVinylDiscs();
      renderSongList();
      if (typeof renderDrawerList === 'function') renderDrawerList();
      toast(`已删除歌单「${alb.title}」`);
    }
  });
}

const LIBRARY_SWITCH_ITEMS = [
  { key: 'all', idx: 0, label: '全部歌曲' },
  { key: 'fav', idx: 1, label: '我喜欢的' },
  { key: 'local', idx: 2, label: '本地歌曲' }
];

function closeAllPageMenus() {
  ['squareModeMenu', 'squareFilterMenu', 'squareMoreMenu', 'librarySwitchMenu', 'libraryMoreMenu', 'mineSwitchMenu', 'discoverCategoryMenu', 'apiSourceMenu'].forEach(function (id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  });
  const switchTrigger = document.getElementById('librarySwitchTrigger');
  if (switchTrigger) switchTrigger.classList.remove('open');
  const squareTrigger = document.getElementById('squareModeSwitchTrigger');
  if (squareTrigger) squareTrigger.classList.remove('open');
  const discoverCatTrigger = document.getElementById('discoverCategoryTrigger');
  if (discoverCatTrigger) discoverCatTrigger.classList.remove('open');
}

/* 乐库分组下拉里的「小芸音乐歌单」：已加载过的用专辑索引，没加载过的用歌单 id 现取 */
/* 乐库分组下拉的数据装配：统一按「自建歌单 / 收藏歌单」两类归组，
   云端歌单按 kind 落进对应组，不再单独占一个「小芸音乐歌单」分类。
   红心歌单（specialType 5）已由固定项「我喜欢的」承载，这里跳过避免重复。 */
function buildLibraryMenuGroups() {
  const custom = [];
  const collected = [];
  const seenPid = new Set();

  (Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : []).forEach(function (alb, idx) {
    if (!alb || alb.id === 'alb_all' || alb.id === 'alb_fav' || alb.id === 'alb_local') return;
    if (alb.isOnlineNetease) {
      const pid = String(alb.neteaseId || '');
      if (!pid || seenPid.has(pid)) return;
      seenPid.add(pid);
      (alb.isCollected === true ? collected : custom).push({
        title: alb.title || '小芸音乐歌单',
        action: 'selectLibraryAlbum(' + idx + ', event)',
        idx: idx
      });
    } else {
      custom.push({
        title: alb.title || '未命名歌单',
        action: 'selectLibraryAlbum(' + idx + ', event)',
        idx: idx
      });
    }
  });

  try {
    const st = (typeof getNeteaseAccountState === 'function') ? getNeteaseAccountState() : null;
    const playlists = (st && st.loggedIn && Array.isArray(st.playlists)) ? st.playlists : [];
    playlists.forEach(function (p) {
      if (!p || !p.id) return;
      if (p.kind === 'fav') return;
      const pid = String(p.id);
      if (seenPid.has(pid)) return;
      seenPid.add(pid);
      (p.kind === 'collected' ? collected : custom).push({
        title: p.name || '小芸音乐歌单',
        action: 'selectNeteaseLibraryPlaylist(\'' + pid + '\', event)',
        idx: -1
      });
    });
  } catch (e) {}

  return { custom: custom, collected: collected };
}

/* 在乐库直接把某个小芸音乐歌单当成当前分组来听，曲目按需拉取一次 */
async function selectNeteaseLibraryPlaylist(pid, event) {
  if (event) event.stopPropagation();
  closeAllPageMenus();
  if (typeof exitHomeMultiSelectMode === 'function') exitHomeMultiSelectMode();
  const pidStr = String(pid || '');
  if (!pidStr) return;

  let albIdx = VINYL_ALBUMS.findIndex(function (a) { return a && String(a.neteaseId) === pidStr; });
  if (albIdx === -1) {
    const meta = (typeof resolveNeteasePlaylistMeta === 'function') ? resolveNeteasePlaylistMeta(pidStr) : null;
    VINYL_ALBUMS.push({
      id: 'netease_pl_' + pidStr,
      neteaseId: pidStr,
      title: (meta && meta.name) || '小芸音乐歌单',
      author: (meta && meta.creator) || '小芸音乐',
      desc: (meta && meta.desc) || '',
      customCover: (meta && meta.cover) || resolveCloudPlaylistCover(pidStr),
      authorAvatar: resolveCloudPlaylistAuthorAvatar(pidStr),
      subscribedCount: 0,
      commentCount: 0,
      shareCount: 0,
      songs: [],
      isOnlineNetease: true,
      isCollected: false
    });
    albIdx = VINYL_ALBUMS.length - 1;
  }

  libraryTabIndex = albIdx;
  activeRadioIndex = albIdx;
  saveLibrarySelection(albIdx);
  const alb = VINYL_ALBUMS[albIdx];
  if (alb && (!alb.songs || alb.songs.length === 0)) alb._songsLoading = true;
  renderLibraryAlbumPills();
  renderSongList();

  if (!alb || (alb.songs && alb.songs.length > 0)) return;

  try {
    const result = await fetchNeteasePlaylistTracks(pidStr);
    const pl = result && result.playlist;
    alb.songs = (result && Array.isArray(result.songs)) ? result.songs : [];
    if (pl) {
      if (pl.name) alb.title = String(pl.name).replace(/[\u00b7\/]/g, ' ').trim();
      if (pl.creator && pl.creator.nickname) alb.author = String(pl.creator.nickname).replace(/[\u00b7\/]/g, ' ').trim();
      if (pl.creator && pl.creator.avatarUrl) rememberPlaylistAuthorAvatar(pidStr, pl.creator.avatarUrl);
      if (pl.coverImgUrl) alb.customCover = pl.coverImgUrl;
      if (pl.description) alb.desc = String(pl.description).replace(/[\u00b7\/]/g, ' ').trim();
    }
  } catch (e) {
    if (libraryTabIndex === albIdx) toast('小芸音乐歌单载入失败，请稍后再试');
  }
  delete alb._songsLoading;
  if (libraryTabIndex === albIdx) {
    renderLibraryAlbumPills();
    renderSongList();
  }
}
window.selectNeteaseLibraryPlaylist = selectNeteaseLibraryPlaylist;

function renderLibrarySwitchMenu() {
  const menu = document.getElementById('librarySwitchMenu');
  if (!menu) return;

  const defaultHtml = LIBRARY_SWITCH_ITEMS.map(function (item) {
    const on = (libraryTabIndex === item.idx);
    return '<div class="square-nav-option ripple-btn' + (on ? ' active' : '') + '" onclick="selectLibraryTab(\'' + item.key + '\', event)">' +
      '<span class="square-nav-option-text">' + escapeHtml(item.label) + '</span>' +
      '<svg class="square-nav-check" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' +
      '</div>';
  }).join('');

  const groups = buildLibraryMenuGroups();

  function buildGroupHtml(label, items) {
    if (!items || items.length === 0) return '';
    return '<div class="square-nav-divider"></div>' +
      '<div class="square-nav-option is-group-label" onclick="event.stopPropagation()">' +
        '<span class="square-nav-option-text">' + label + '</span>' +
      '</div>' +
      items.map(function (entry) {
        const on = (entry.idx >= 0 && libraryTabIndex === entry.idx);
        return '<div class="square-nav-option ripple-btn' + (on ? ' active' : '') + '" onclick="' + entry.action + '">' +
          '<span class="square-nav-option-text">' + escapeHtml(entry.title || '未命名歌单') + '</span>' +
          '<svg class="square-nav-check" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' +
          '</div>';
      }).join('');
  }

  menu.innerHTML = defaultHtml
    + buildGroupHtml('自建歌单', groups.custom)
    + buildGroupHtml('收藏歌单', groups.collected);
}

function renderLibraryMoreMenu() {
  const menu = document.getElementById('libraryMoreMenu');
  if (!menu) return;

  const activeAlb = (Array.isArray(VINYL_ALBUMS) && VINYL_ALBUMS[libraryTabIndex]) || null;
  const isSystem = !activeAlb || activeAlb.id === 'alb_all' || activeAlb.id === 'alb_fav' || activeAlb.id === 'alb_local';
  const isCollected = !isSystem && !!activeAlb.isOnlineNetease && activeAlb.isCollected === true;
  const isCustom = !isSystem && !activeAlb.isOnlineNetease;

  let html = '' +
    '<div class="square-nav-option has-leading-icon ripple-btn" onclick="closeAllPageMenus(); enterHomeMultiSelectMode()">' +
      '<svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>' +
      '<span class="square-nav-option-text">多选歌曲</span>' +
    '</div>' +
    '<div class="square-nav-divider"></div>' +
    '<div class="square-nav-option has-leading-icon ripple-btn" onclick="closeAllPageMenus(); openCreatePlaylistPrompt(event)">' +
      '<svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="3.5" x2="12" y2="20.5"/><line x1="3.5" y1="12" x2="20.5" y2="12"/></svg>' +
      '<span class="square-nav-option-text">新建歌单</span>' +
    '</div>' +
    '<div class="square-nav-option has-leading-icon ripple-btn" onclick="closeAllPageMenus(); openPlaylistImportDialog()">' +
      '<svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>' +
      '<span class="square-nav-option-text">导入歌单</span>' +
    '</div>';

  if (isCustom) {
    html += '<div class="square-nav-divider"></div>' +
      '<div class="square-nav-option has-leading-icon ripple-btn" onclick="closeAllPageMenus(); activeRadioIndex = libraryTabIndex; openEditPlaylistPage()">' +
        '<svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></svg>' +
        '<span class="square-nav-option-text">编辑歌单</span>' +
      '</div>' +
      '<div class="square-nav-option has-leading-icon is-danger ripple-btn" onclick="closeAllPageMenus(); activeRadioIndex = libraryTabIndex; handleDeletePlaylistMenu()">' +
        '<svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>' +
        '<span class="square-nav-option-text">删除歌单</span>' +
      '</div>';
  } else if (isCollected) {
    html += '<div class="square-nav-divider"></div>' +
      '<div class="square-nav-option has-leading-icon is-danger ripple-btn" onclick="closeAllPageMenus(); activeRadioIndex = libraryTabIndex; handleDeletePlaylistMenu()">' +
        '<svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>' +
        '<span class="square-nav-option-text">移除收藏</span>' +
      '</div>';
  }

  menu.innerHTML = html;
}

function toggleLibraryMoreMenu(event) {
  if (event) event.stopPropagation();
  const menu = document.getElementById('libraryMoreMenu');
  if (!menu) return;
  const willOpen = !menu.classList.contains('open');
  closeAllPageMenus();
  if (willOpen) {
    renderLibraryMoreMenu();
    menu.classList.add('open');
  }
}

function toggleLibrarySwitchMenu(event) {
  if (event) event.stopPropagation();
  const menu = document.getElementById('librarySwitchMenu');
  if (!menu) return;
  const willOpen = !menu.classList.contains('open');
  closeAllPageMenus();
  if (willOpen) {
    renderLibrarySwitchMenu();
    menu.classList.add('open');
    const trigger = document.getElementById('librarySwitchTrigger');
    if (trigger) trigger.classList.add('open');
  }
}

function selectLibraryTab(type, event) {
  if (event) event.stopPropagation();
  closeAllPageMenus();
  if (typeof exitHomeMultiSelectMode === 'function') exitHomeMultiSelectMode();
  let tabIdx = libraryTabIndex;
  if (type === 'all') {
    tabIdx = 0;
  } else if (type === 'fav') {
    tabIdx = 1;
  } else if (type === 'local') {
    tabIdx = 2;
  }
  libraryTabIndex = tabIdx;
  activeRadioIndex = tabIdx;
  saveLibrarySelection(tabIdx);
  renderLibraryAlbumPills();
  renderSongList();
}

/* 记住乐库上次选中的分组，重进应用后原样恢复（全部 / 我喜欢的 / 本地 / 自建 / 收藏歌单） */
const LIBRARY_LAST_ALBUM_KEY = 'lingxi_library_last_album';
let librarySelectionRestored = false;

function saveLibrarySelection(idx) {
  try {
    const alb = (Array.isArray(VINYL_ALBUMS) && VINYL_ALBUMS[idx]) ? VINYL_ALBUMS[idx] : null;
    const key = (alb && alb.id) ? String(alb.id) : 'alb_all';
    localStorage.setItem(LIBRARY_LAST_ALBUM_KEY, key);
  } catch (e) {}
}

function restoreLibrarySelection() {
  if (librarySelectionRestored) return;
  if (!Array.isArray(VINYL_ALBUMS) || !VINYL_ALBUMS.length) return;
  let key = '';
  try { key = localStorage.getItem(LIBRARY_LAST_ALBUM_KEY) || ''; } catch (e) {}
  if (!key) {
    librarySelectionRestored = true;
    return;
  }
  const idx = VINYL_ALBUMS.findIndex(function (a) { return a && String(a.id) === key; });
  /* 收藏歌单是异步补进来的，暂时找不到就先不锁死，等下一次渲染再对一次 */
  if (idx < 0) return;
  librarySelectionRestored = true;
  const alb = VINYL_ALBUMS[idx];
  if (alb && alb.isOnlineNetease && alb.neteaseId && (!alb.songs || !alb.songs.length)) {
    if (typeof selectNeteaseLibraryPlaylist === 'function') selectNeteaseLibraryPlaylist(alb.neteaseId);
    return;
  }
  libraryTabIndex = idx;
  activeRadioIndex = idx;
}

function renderLibraryAlbumPills() {
  restoreLibrarySelection();
  const panelTitle = document.getElementById('songListPanelTitle');
  const countLabel = document.getElementById('libraryTotalCountLabel');
  const manageBtn = document.getElementById('libraryPlaylistManageBtn');
  if (!Array.isArray(VINYL_ALBUMS) || !VINYL_ALBUMS[libraryTabIndex]) {
    libraryTabIndex = 0;
  }
  const activeAlb = Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS[libraryTabIndex] : null;
  const def = LIBRARY_SWITCH_ITEMS.find(function (i) { return i.idx === libraryTabIndex; });
  if (panelTitle) {
    const albTitle = (activeAlb && activeAlb.title) || '';
    panelTitle.textContent = (def ? def.label : albTitle) || '全部歌曲';
  }
  if (countLabel) {
    const songsLen = (activeAlb && Array.isArray(activeAlb.songs)) ? activeAlb.songs.length : 0;
    countLabel.textContent = String(songsLen);
  }
  if (manageBtn) {
    const isCustom = !!(activeAlb && activeAlb.id !== 'alb_all' && activeAlb.id !== 'alb_fav' && activeAlb.id !== 'alb_local' && !activeAlb.isOnlineNetease);
    manageBtn.style.display = isCustom ? 'inline-flex' : 'none';
  }
}

function selectLibraryAlbum(idx, event) {
  if (event) event.stopPropagation();
  closeAllPageMenus();
  if (typeof exitHomeMultiSelectMode === 'function') exitHomeMultiSelectMode();
  if (!Array.isArray(VINYL_ALBUMS) || idx < 0 || idx >= VINYL_ALBUMS.length) idx = 0;
  libraryTabIndex = idx;
  activeRadioIndex = idx;
  saveLibrarySelection(idx);
  renderLibraryAlbumPills();
  renderSongList();
}

let currentLibrarySortMode = 0;

function toggleLibrarySortOrder() {
  if (!Array.isArray(VINYL_ALBUMS) || !VINYL_ALBUMS[libraryTabIndex]) return;
  const alb = VINYL_ALBUMS[libraryTabIndex];
  if (!alb || !Array.isArray(alb.songs) || alb.songs.length <= 1) {
    toast('歌曲数量较少，无需排序');
    return;
  }
  currentLibrarySortMode = (currentLibrarySortMode + 1) % 3;
  if (currentLibrarySortMode === 1) {
    alb.songs.sort(function (a, b) {
      return (a.title || '').localeCompare(b.title || '', 'zh-CN');
    });
    toast('已按歌名排序');
  } else if (currentLibrarySortMode === 2) {
    alb.songs.sort(function (a, b) {
      return (a.artist || '').localeCompare(b.artist || '', 'zh-CN');
    });
    toast('已按歌手排序');
  } else {
    alb.songs.reverse();
    toast('已倒序排列');
  }
  if (typeof persistData === 'function') persistData();
  if (typeof renderSongList === 'function') renderSongList();
}

function openCurrentLibraryPlaylistMenu(event) {
  if (event) event.stopPropagation();
  if (typeof openMinePlaylistMenu === 'function') {
    openMinePlaylistMenu(libraryTabIndex, event);
  }
}

/* ================== 乐库右上角内联搜索 ================== */
let _libraryPreSearchScrollTop = 0;
let _libraryPreSearchTabIndex = -1;
let _librarySearchBaseViewportH = 0;
let _librarySearchUXBound = false;

function isLibrarySearchOpen() {
  const pane = document.getElementById('paneLibrary');
  return Boolean(pane && pane.classList.contains('library-search-open'));
}

function syncLibrarySearchPlaceholder() {
  const input = document.getElementById('librarySearchInput');
  if (!input) return;
  const alb = Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS[libraryTabIndex] : null;
  let ph = '搜索曲库歌曲或歌单';
  if (alb && alb.id === 'alb_fav') ph = '搜索我喜欢的歌曲或歌单';
  else if (alb && alb.id === 'alb_local') ph = '搜索本地歌曲或歌单';
  else if (alb && alb.id && alb.id !== 'alb_all') ph = '搜索当前歌单歌曲';
  input.placeholder = ph;
}

function findMatchingLibraryPlaylists(tokens) {
  if (!Array.isArray(tokens) || tokens.length === 0) return [];
  const matches = function (text) {
    const hay = String(text || '').toLowerCase();
    for (let i = 0; i < tokens.length; i++) {
      if (!hay.includes(tokens[i])) return false;
    }
    return true;
  };
  const results = [];
  const seenNetease = new Set();

  (Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : []).forEach(function (alb, idx) {
    if (!alb || alb.id === 'alb_all' || alb.id === 'alb_fav' || alb.id === 'alb_local') return;
    const text = [alb.title || '', alb.author || '', alb.desc || ''].join(' ');
    if (!matches(text)) return;
    const pid = alb.neteaseId ? String(alb.neteaseId) : '';
    if (pid) seenNetease.add(pid);
    const cover = (typeof getAlbumCover === 'function')
      ? getAlbumCover(alb)
      : (alb.customCover || alb.cover || '');
    results.push({
      localAlbumIdx: idx,
      neteaseId: pid,
      name: String(alb.title || '未命名歌单').replace(/[\u00b7\/]/g, ' ').trim(),
      creator: String(alb.author || '自建歌单').replace(/[\u00b7\/]/g, ' ').trim(),
      cover: cover,
      trackCount: Array.isArray(alb.songs) ? alb.songs.length : 0,
      playCountText: '',
      isLocalPlaylist: !alb.isOnlineNetease,
      isCollected: !!alb.isCollected
    });
  });

  try {
    const st = (typeof getNeteaseAccountState === 'function') ? getNeteaseAccountState() : null;
    const cloud = (st && Array.isArray(st.playlists)) ? st.playlists : [];
    cloud.forEach(function (p) {
      if (!p || !p.id || p.kind === 'fav') return;
      const pid = String(p.id);
      if (seenNetease.has(pid)) return;
      const text = [p.name || '', p.creator || ''].join(' ');
      if (!matches(text)) return;
      seenNetease.add(pid);
      results.push({
        localAlbumIdx: -1,
        neteaseId: pid,
        name: String(p.name || '云端歌单').replace(/[\u00b7\/]/g, ' ').trim(),
        creator: String(p.creator || '小芸音乐').replace(/[\u00b7\/]/g, ' ').trim(),
        cover: p.cover || '',
        trackCount: Number(p.trackCount) || 0,
        playCountText: '',
        isLocalPlaylist: false,
        isCollected: (p.kind === 'collected')
      });
    });
  } catch (e) {}

  return results;
}

function openLibrarySearchPlaylist(localIdx, neteaseId) {
  const libInput = document.getElementById('librarySearchInput');
  if (libInput && document.activeElement === libInput) {
    libInput.blur();
  }
  if (neteaseId && typeof openNeteaseOnlinePlaylistDetail === 'function') {
    openNeteaseOnlinePlaylistDetail(neteaseId);
    return;
  }
  if (typeof localIdx === 'number' && localIdx >= 0 && typeof openPlaylistDetail === 'function') {
    openPlaylistDetail(localIdx);
  }
}

function applyLibrarySearchFilter(opts) {
  const raw = typeof librarySearchKeyword === 'string' ? librarySearchKeyword : '';
  const trimmed = raw.trim();
  const tokens = trimmed ? trimmed.toLowerCase().split(/\s+/).filter(Boolean) : [];

  const clearBtn = document.getElementById('librarySearchClearBtn');
  if (clearBtn) clearBtn.classList.toggle('visible', raw.length > 0);

  const container = document.getElementById('songsContainer');
  const rows = container ? Array.from(container.querySelectorAll('.song-row')) : [];
  let matchedCount = 0;

  rows.forEach(function (row) {
    let matched = true;
    if (tokens.length > 0) {
      const hay = row.getAttribute('data-search-text') || '';
      for (let i = 0; i < tokens.length; i++) {
        if (!hay.includes(tokens[i])) {
          matched = false;
          break;
        }
      }
    }
    row.classList.toggle('library-search-hidden', !matched);
    if (matched) matchedCount++;
  });

  const matchedPlaylists = findMatchingLibraryPlaylists(tokens);
  const plBox = document.getElementById('librarySearchPlaylistsBox');
  if (plBox) {
    if (tokens.length > 0 && matchedPlaylists.length > 0 && typeof buildSearchPlaylistRowHtml === 'function') {
      let plHtml = '<div class="library-search-group-label">歌单</div>';
      plHtml += matchedPlaylists.map(function (pl) {
        const nid = pl.neteaseId ? `'${escapeHtml(pl.neteaseId)}'` : `''`;
        return buildSearchPlaylistRowHtml(pl, `openLibrarySearchPlaylist(${pl.localAlbumIdx}, ${nid})`, true);
      }).join('');
      plBox.innerHTML = plHtml;
      plBox.classList.toggle('is-only', matchedCount === 0);
      plBox.style.display = '';
    } else {
      plBox.innerHTML = '';
      plBox.classList.remove('is-only');
      plBox.style.display = 'none';
    }
  }

  const emptyEl = document.getElementById('librarySearchEmpty');
  if (emptyEl) {
    const hasSearchableContent = rows.length > 0 || (Array.isArray(VINYL_ALBUMS) && VINYL_ALBUMS.length > 3);
    if (hasSearchableContent && tokens.length > 0 && matchedCount === 0 && matchedPlaylists.length === 0) {
      if (!emptyEl.hasChildNodes() && typeof renderEmptyStateHtml === 'function') {
        emptyEl.innerHTML = renderEmptyStateHtml('未找到相关歌曲或歌单');
      }
      emptyEl.style.display = '';
    } else {
      emptyEl.style.display = 'none';
    }
  }

  const countEl = document.getElementById('librarySearchCount');
  if (countEl) {
    if (tokens.length > 0 && (matchedCount > 0 || matchedPlaylists.length > 0)) {
      if (matchedPlaylists.length > 0 && matchedCount > 0) {
        countEl.textContent = `${matchedPlaylists.length}歌单 ${matchedCount}首`;
      } else if (matchedPlaylists.length > 0) {
        countEl.textContent = `${matchedPlaylists.length}个歌单`;
      } else {
        countEl.textContent = `${matchedCount}首`;
      }
      countEl.classList.add('visible');
    } else {
      countEl.textContent = '';
      countEl.classList.remove('visible');
    }
  }

  if (!(opts && opts.keepScroll)) {
    const panel = document.querySelector('#paneLibrary .song-list-panel');
    if (panel && panel.scrollTop > 0) {
      panel.scrollTop = 0;
    }
  }
}

function bindLibrarySearchUXHelpers() {
  if (_librarySearchUXBound) return;
  _librarySearchUXBound = true;

  const panel = document.querySelector('#paneLibrary .song-list-panel');
  if (panel) {
    panel.addEventListener('touchmove', function () {
      const input = document.getElementById('librarySearchInput');
      if (input && document.activeElement === input) {
        input.blur();
      }
    }, { passive: true });
  }

  const checkKbd = function () {
    const input = document.getElementById('librarySearchInput');
    if (!input || document.activeElement !== input) {
      document.body.classList.remove('library-search-kbd-open');
      return;
    }
    const curH = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    document.body.classList.toggle(
      'library-search-kbd-open',
      _librarySearchBaseViewportH > 0 && (_librarySearchBaseViewportH - curH) > 120
    );
  };

  window.addEventListener('resize', checkKbd, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', checkKbd, { passive: true });
  }
}

function openLibrarySearch(event) {
  if (event && event.stopPropagation) event.stopPropagation();
  if (typeof closeAllPageMenus === 'function') closeAllPageMenus();
  if (typeof isMultiSelectActive !== 'undefined' && isMultiSelectActive && typeof exitHomeMultiSelectMode === 'function') {
    exitHomeMultiSelectMode();
  }
  const pane = document.getElementById('paneLibrary');
  if (!pane) return;
  const panel = pane.querySelector('.song-list-panel');
  if (!isLibrarySearchOpen()) {
    _libraryPreSearchScrollTop = panel ? panel.scrollTop : 0;
    _libraryPreSearchTabIndex = libraryTabIndex;
  }
  pane.classList.add('library-search-open');
  const bar = document.getElementById('librarySearchBar');
  if (bar) bar.setAttribute('aria-hidden', 'false');
  syncLibrarySearchPlaceholder();
  bindLibrarySearchUXHelpers();
  const input = document.getElementById('librarySearchInput');
  if (input) {
    try {
      input.focus({ preventScroll: true });
    } catch (e) {
      input.focus();
    }
  }
  requestAnimationFrame(function () {
    if (typeof forceResetViewportScroll === 'function') forceResetViewportScroll();
  });
}

function closeLibrarySearch(opts) {
  const wasOpen = isLibrarySearchOpen();
  librarySearchKeyword = '';
  const input = document.getElementById('librarySearchInput');
  if (input) {
    input.value = '';
    if (document.activeElement === input) input.blur();
  }
  const pane = document.getElementById('paneLibrary');
  if (pane) pane.classList.remove('library-search-open');
  const bar = document.getElementById('librarySearchBar');
  if (bar) bar.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('library-search-kbd-open');
  const openBtn = document.getElementById('librarySearchOpenBtn');
  if (openBtn) {
    openBtn.querySelectorAll('.m3-ripple-ink').forEach(function (r) { r.remove(); });
  }
  applyLibrarySearchFilter({ keepScroll: true });
  if (wasOpen && !(opts && opts.skipScrollRestore) && _libraryPreSearchTabIndex === libraryTabIndex && pane) {
    const panel = pane.querySelector('.song-list-panel');
    if (panel) panel.scrollTop = _libraryPreSearchScrollTop;
  }
  if (typeof forceResetViewportScroll === 'function') forceResetViewportScroll();
}

function handleLibrarySearchInput(el) {
  librarySearchKeyword = el ? el.value : '';
  applyLibrarySearchFilter();
}

function clearLibrarySearchInput() {
  librarySearchKeyword = '';
  const input = document.getElementById('librarySearchInput');
  if (input) {
    input.value = '';
    try {
      input.focus({ preventScroll: true });
    } catch (e) {
      input.focus();
    }
  }
  applyLibrarySearchFilter();
}

function handleLibrarySearchKeydown(event) {
  if (!event) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closeLibrarySearch();
  } else if (event.key === 'Enter') {
    event.preventDefault();
    if (event.target) event.target.blur();
  }
}

function handleLibrarySearchFocus() {
  const curH = window.visualViewport ? window.visualViewport.height : (window.innerHeight || 0);
  _librarySearchBaseViewportH = Math.max(_librarySearchBaseViewportH, curH);
}

function handleLibrarySearchBlur() {
  document.body.classList.remove('library-search-kbd-open');
  if (typeof forceResetViewportScroll === 'function') forceResetViewportScroll();
}

let isHomeTabAnimating = false;

/* ================== 心选唱片机独立体系（专属精选推荐曲库与独立播控） ================== */
const DEFAULT_FAV_RECOMMEND_SONGS = [
  {
    id: 'fav_rec_1',
    title: '水星记',
    artist: '郭顶',
    album: '飞行器的执行周期',
    onlineId: '441491828',
    source: 'netease',
    duration: 325,
    cover: 'https://p1.music.126.net/wSMfGvFzOAYRU_yVIfquAA==/2946691248081599.jpg?param=800y800',
    isFav: false
  },
  {
    id: 'fav_rec_2',
    title: '晴天',
    artist: '周杰伦',
    album: '叶惠美',
    onlineId: '186016',
    source: 'netease',
    duration: 269,
    cover: 'https://p2.music.126.net/ZGffiDQZrGj5s_hnR1CNbg==/109951165566379710.jpg?param=800y800',
    isFav: false
  },
  {
    id: 'fav_rec_3',
    title: '起风了',
    artist: '买辣椒也用券',
    album: '起风了',
    onlineId: '1330348068',
    source: 'netease',
    duration: 325,
    cover: 'https://p2.music.126.net/diGAyEmpymX8G7JcnElncQ==/109951163699673355.jpg?param=800y800',
    isFav: false
  },
  {
    id: 'fav_rec_4',
    title: '富士山下',
    artist: '陈奕迅',
    album: 'What\'s Going On...?',
    onlineId: '65766',
    source: 'netease',
    duration: 259,
    cover: 'https://p2.music.126.net/oSMs7RzJFx0TgWCqRC8XjA==/109951171844247587.jpg?param=800y800',
    isFav: false
  },
  {
    id: 'fav_rec_5',
    title: '空谷幽兰',
    artist: '阿鲲',
    album: '新萧十一郎 电视剧原声带',
    onlineId: '405485307',
    source: 'netease',
    duration: 186,
    cover: 'https://p2.music.126.net/V_91UwA85Pz9G3s2SBQTTQ==/109951169987201212.jpg?param=800y800',
    isFav: true
  }
];

let curatedFavRecommendSongs = JSON.parse(JSON.stringify(DEFAULT_FAV_RECOMMEND_SONGS));
let currentFavRecommendIndex = 0;

function getCurFavRecommendSong() {
  if (!curatedFavRecommendSongs || curatedFavRecommendSongs.length === 0) {
    curatedFavRecommendSongs = JSON.parse(JSON.stringify(DEFAULT_FAV_RECOMMEND_SONGS));
  }
  if (currentFavRecommendIndex < 0 || currentFavRecommendIndex >= curatedFavRecommendSongs.length) {
    currentFavRecommendIndex = 0;
  }
  return curatedFavRecommendSongs[currentFavRecommendIndex];
}

function isCurFavSongActivePlaying() {
  if (!isPlaying) return false;
  return isCurFavSongInPlayback();
}

function isCurFavSongInPlayback() {
  const curPlaying = currentPlaybackQueue[currentIndex];
  const favSong = typeof getCurFavRecommendSong === 'function' ? getCurFavRecommendSong() : null;
  if (!curPlaying || !favSong) return false;
  return (curPlaying.id === favSong.id || curPlaying.onlineId === favSong.onlineId || (curPlaying.title === favSong.title && curPlaying.artist === favSong.artist));
}

function renderFavTurntableUI() {
  const favSong = getCurFavRecommendSong();
  if (!favSong) return;

  if (typeof batchFillNetEaseCovers === 'function' && curatedFavRecommendSongs.some(s => !s.cover || (typeof isLowResCoverUrl === 'function' && isLowResCoverUrl(s.cover)))) {
    batchFillNetEaseCovers(curatedFavRecommendSongs);
  }

  const favTitle = document.getElementById('favFullPlayerSongTitle');
  if (favTitle) favTitle.textContent = favSong.title || '灵犀音乐';

  const favArtist = document.getElementById('favFullPlayerArtist');
  if (favArtist) favArtist.textContent = favSong.artist || '随心聆听';

  const favTotTime = document.getElementById('favTotalTime');
  if (favTotTime) favTotTime.textContent = formatTime(favSong.duration || 180);

  const favHeart = document.getElementById('favBottomHeartBtn');
  if (favHeart) favHeart.classList.toggle('unfav', !favSong.isFav);

  const favSrcTag = document.getElementById('favPlayerSourceTag');
  const favSrcLbl = document.getElementById('favPlayerSourceLabel');
  if (favSrcTag) {
    favSrcTag.style.display = 'inline-flex';
    if (favSrcLbl) favSrcLbl.textContent = '小芸音乐';
  }

  const favCenterEl = document.getElementById('favTurntableCenter');
  if (favCenterEl) {
    if (favSong.cover) {
      favCenterEl.style.background = `url('${favSong.cover}') center/cover no-repeat`;
      favCenterEl.innerHTML = '';
    } else {
      favCenterEl.style.background = '#222326';
      favCenterEl.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.78)" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
        <path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>
      </svg>`;
      if (favSong.onlineId && typeof fetchSongCoverAsync === 'function') {
        fetchSongCoverAsync(favSong, (url) => {
          if (url && getCurFavRecommendSong().id === favSong.id) {
            favSong.cover = url;
            favCenterEl.style.background = `url('${url}') center/cover no-repeat`;
            favCenterEl.innerHTML = '';
          }
        });
      }
    }
  }

  syncFavTurntableState();
}

function syncFavTurntableState() {
  const active = isCurFavSongActivePlaying();
  const pauseSvg = '<svg viewBox="0 0 24 24"><rect x="5.8" y="4.5" width="3.6" height="15" rx="0.85" fill="currentColor"/><rect x="14.6" y="4.5" width="3.6" height="15" rx="0.85" fill="currentColor"/></svg>';
  const playSvg = '<svg viewBox="0 0 24 24"><path d="M7.5 6.2c0-.9.98-1.46 1.76-.98l9.4 5.8c.72.44.72 1.52 0 1.96l-9.4 5.8c-.78.48-1.76-.08-1.76-.98V6.2z" fill="currentColor"/></svg>';

  const favPlayBtn = document.getElementById('favBigPlayBtn');
  if (favPlayBtn) favPlayBtn.innerHTML = active ? pauseSvg : playSvg;

  const favPlate = document.getElementById('favPlate');
  if (favPlate) favPlate.classList.toggle('paused', !active);

  const favTonearm = document.getElementById('favTonearm');
  if (favTonearm) favTonearm.classList.toggle('paused', !active);

  if (!isCurFavSongInPlayback() && !isDraggingProgressBar) {
    const favSeekFill = document.getElementById('favSeekFill');
    if (favSeekFill) favSeekFill.style.width = '0%';
    const favSeekThumb = document.getElementById('favSeekThumb');
    if (favSeekThumb) favSeekThumb.style.left = '0%';
    const favCurTime = document.getElementById('favCurTime');
    if (favCurTime) favCurTime.textContent = '00:00';
  }
}

function playCurFavSong() {
  const favSong = getCurFavRecommendSong();
  if (!favSong) return;

  const songToPlay = {
    id: favSong.id || ('fav_rec_' + Date.now()),
    onlineId: String(favSong.onlineId || favSong.id || '').replace('online_', ''),
    url_id: String(favSong.onlineId || favSong.id || '').replace('online_', ''),
    pic_id: favSong.pic_id || '',
    source: favSong.source || 'netease',
    title: favSong.title,
    artist: favSong.artist,
    album: favSong.album || '心选推荐',
    duration: favSong.duration || 240,
    fileUrl: '',
    urlFetchedAt: 0,
    cover: favSong.cover || '',
    isFav: !!favSong.isFav,
    isFavTrack: true
  };

  const existIdx = currentPlaybackQueue.findIndex(s => s && (s.id === songToPlay.id || s.onlineId === songToPlay.onlineId || (s.title === songToPlay.title && s.artist === songToPlay.artist)));
  if (existIdx !== -1) {
    currentIndex = existIdx;
  } else {
    currentPlaybackQueue.unshift(songToPlay);
    currentIndex = 0;
  }

  playSongAtQueue(currentIndex);
  syncFavTurntableState();
}

function toggleFavPlayState() {
  if (isCurFavSongInPlayback()) {
    togglePlayState();
    syncFavTurntableState();
  } else {
    playCurFavSong();
  }
}

function playFavPrev() {
  if (curatedFavRecommendSongs.length <= 1) return;
  currentFavRecommendIndex = (currentFavRecommendIndex - 1 + curatedFavRecommendSongs.length) % curatedFavRecommendSongs.length;
  renderFavTurntableUI();
  playCurFavSong();
}

function playFavNext() {
  if (curatedFavRecommendSongs.length <= 1) return;
  currentFavRecommendIndex = (currentFavRecommendIndex + 1) % curatedFavRecommendSongs.length;
  renderFavTurntableUI();
  playCurFavSong();
}

function toggleFavRecommendHeart() {
  const favSong = getCurFavRecommendSong();
  if (!favSong) return;
  favSong.isFav = !favSong.isFav;
  const favHeart = document.getElementById('favBottomHeartBtn');
  if (favHeart) {
    /* 与普通唱片页完全一致的两段式红心弹跳动效：先清残留动画，再重排触发 */
    if (favHeart._favAnimTimer) {
      clearTimeout(favHeart._favAnimTimer);
      favHeart._favAnimTimer = null;
    }
    favHeart.classList.remove('fav-animating');
    /* 取消收藏时先锁定 transform 再切换，避免弹跳动画 forwards 中间帧跳变放大 */
    const favSvg = favHeart.querySelector('.action-svg');
    if (favSvg) {
      favSvg.style.transition = 'none';
      favSvg.style.transform = 'scale(1)';
      void favSvg.offsetWidth;
      favSvg.style.transition = '';
      favSvg.style.transform = '';
    }
    favHeart.classList.toggle('unfav', !favSong.isFav);
    if (favSong.isFav) {
      void favHeart.offsetWidth;
      favHeart.classList.add('fav-animating');
      favHeart._favAnimTimer = setTimeout(() => {
        favHeart.classList.remove('fav-animating');
        favHeart._favAnimTimer = null;
      }, 1080);
    }
  }
  if (typeof syncFavToNeteaseQueued === 'function') {
    syncFavToNeteaseQueued(favSong, favSong.isFav, { silent: true });
  }
  toast(favSong.isFav ? '已收藏到心选好歌' : '已取消收藏');
}

function openFavCommentDrawer() {
  const favSong = getCurFavRecommendSong();
  if (!favSong) return;
  if (typeof openCommentPreviewDrawer === 'function') {
    openCommentPreviewDrawer(favSong);
  }
}

/* 心选唱片机三点菜单：打开当前唱片曲目的操作抽屉 */
function openFavSongMenu(e) {
  if (e && e.stopPropagation) e.stopPropagation();
  const favSong = getCurFavRecommendSong();
  if (!favSong) return;
  if (typeof openSongMenuForSong !== 'function') return;
  const inLibrary = ALL_LIBRARY_SONGS.some(item => item.id === favSong.id || (item.title === favSong.title && item.artist === favSong.artist));
  openSongMenuForSong(favSong, e, inLibrary ? 'library' : 'recommend');
}

function renderFavPane() {
  renderFavTurntableUI();
  if (typeof initProgressBarDrag === 'function') {
    initProgressBarDrag();
  }
}

function switchHomeNavTab(tab, immediate = false) {
  if (tab === 'square' || tab === 'playlistSquare') {
    if (typeof switchBottomTab === 'function') {
      switchBottomTab('square');
    }
    return;
  }

  if (tab === 'library') {
    if (typeof switchBottomTab === 'function') {
      switchBottomTab('library');
    }
    return;
  }

  currentHomeTab = 'discover';
  if (typeof exitFavMultiSelectMode === 'function') exitFavMultiSelectMode();
  if (typeof exitHomeMultiSelectMode === 'function') exitHomeMultiSelectMode();

  clearTimeout(window._miniPlayerRevealTimer);
  document.body.classList.remove('home-on-fav');
  document.body.classList.remove('delay-mini-player');

  renderDiscoverPane();
  if (typeof syncBottomNavActiveState === 'function') syncBottomNavActiveState();

  const homeTabTrack = document.getElementById('homeTabTrack');
  if (homeTabTrack) {
    homeTabTrack.style.transition = 'none';
    homeTabTrack.style.transform = 'none';
  }
}

function formatCleanTitle(title) {
  if (!title) return '';
  return String(title)
    .replace(/\s*[\(\[（【](?:Live|现场|伴奏|Inst|Instrumental|Remix|Cover|翻唱|改编|重制版|重置版|重录版|新版|原声|纯享版|纯音乐|DJ版|高品质|正式版|片段|超清|无损|精选|完整版|20\d\d|19\d\d).*?[\)\]）】]/gi, '')
    .replace(/\s*[-_—]\s*(?:电视剧|电影|网剧|橙光|游戏|动漫|动画|主题曲|片尾曲|插曲|推广曲|原声|官方版).*?$/gi, '')
    .replace(/\s*[-_—]\s*《.*?》.*?$/gi, '')
    .replace(/\s*[\(\[（【].*?[\)\]）】]$/gi, '')
    .trim();
}

function formatCleanArtist(artist) {
  if (!artist) return '未知歌手';
  let str = String(artist).replace(/\s*[\(\[（【].*?[\)\]）】]/g, '').replace(/[\u00b7]/g, '-').trim();
  const parts = str.split(/[\/,、&]/).map(p => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    return parts.slice(0, 2).join('、');
  }
  return str || '未知歌手';
}

let topRecommendedTracks = [];
let activeTopTrackIndex = 0;
let isDiscoverRecommendationQueue = false;
let isAppendingRecommendations = false;
let nextStreamSeedIndex = 0;

const STREAM_RECOMMEND_SEEDS = [
  '流行', '民谣', '治愈', '轻音乐', '经典流行', '摇滚', '爵士', '纯音乐', '粤语',
  '周杰伦', '陈奕迅', '林俊杰', '孙燕姿', '毛不易', '王菲', '李健', '薛之谦', '邓紫棋',
  '张学友', '朴树', '赵雷', '房东的猫', '郭顶', '梁静茹', '莫文蔚', '陶喆', '许巍',
  '五月天', '苏打绿', '郁可唯', '汪苏泷', '胡夏', '告五人', '落日飞车', '久石让', '阿鲲'
];

function isSameSongIdentifier(a, b) {
  if (!a || !b) return false;
  const aId = a.onlineId || (a.id ? String(a.id).replace('online_', '') : '');
  const bId = b.onlineId || (b.url_id || b.id ? String(b.url_id || b.id).replace('online_', '') : '');
  if (aId && bId && aId === bId) return true;
  const aTitle = (formatCleanTitle(a.title || a.name || '')).toLowerCase().trim();
  const bTitle = (formatCleanTitle(b.title || b.name || '')).toLowerCase().trim();
  const aArtist = (formatCleanArtist(a.artist || '')).toLowerCase().trim();
  const bArtist = (formatCleanArtist(b.artist || '')).toLowerCase().trim();
  if (aTitle && bTitle && aTitle === bTitle) {
    if (!aArtist || !bArtist || aArtist === bArtist || aArtist.includes(bArtist) || bArtist.includes(aArtist)) {
      return true;
    }
  }
  return false;
}

function convertSongToQueueTrack(song, topTrackIndex = -1) {
  const sTitle = song.name || song.title || '';
  const sArtist = song.artist || '';
  return {
    id: 'online_' + (song.id || song.url_id || Math.random().toString(36).slice(2)),
    onlineId: song.url_id || song.id,
    topTrackIndex: topTrackIndex,
    source: song.source || 'netease',
    title: sTitle,
    artist: sArtist,
    album: song.album || '',
    duration: song.duration || 240,
    fileUrl: song.fileUrl || '',
    urlFetchedAt: song.urlFetchedAt || 0,
    cover: song.cover || song.pic || '',
    pic_id: song.pic_id || song.url_id || song.id,
    lyric_id: song.lyric_id || song.url_id || song.id,
    isFav: ALL_LIBRARY_SONGS.some(s => 
      (s.id === 'online_' + song.id || s.onlineId === (song.url_id || song.id) || (s.title === sTitle && s.artist === sArtist)) && s.isFav
    )
  };
}

async function ensureMoreRecommendationsSilently(isTriggeredByScroll = false) {
  if (isAppendingRecommendations) return;
  if (!isDiscoverRecommendationQueue && !isTriggeredByScroll) return;

  const currentCount = topRecommendedTracks ? topRecommendedTracks.length : 0;
  const isNearEndInVinyl = activeTopTrackIndex >= currentCount - 3;
  const isNearEndInQueue = currentIndex >= currentPlaybackQueue.length - 3;

  if (!isNearEndInVinyl && !isNearEndInQueue && !isTriggeredByScroll) return;

  isAppendingRecommendations = true;

  try {
    // 阶段一：优先从发现页现有板块 currentDiscoverSongs 中查找尚未加入顶部卡片的歌曲
    const pendingFromDiscover = (currentDiscoverSongs || []).filter(dSong => {
      return !topRecommendedTracks.some(t => isSameSongIdentifier(t, dSong));
    });

    if (pendingFromDiscover.length > 0) {
      // 预加载几个（每次取 4 首）
      const batch = pendingFromDiscover.slice(0, 4);
      appendTracksToTopAndQueue(batch);
      return;
    }

    // 阶段二：发现页已有歌曲已全部加入顶部卡片，在线拉取新的推荐歌曲
    const newOnlineBatch = await fetchNextOnlineRecommendationBatch();
    if (newOnlineBatch && newOnlineBatch.length > 0) {
      appendTracksToTopAndQueue(newOnlineBatch);
    }
  } catch (err) {
    console.warn('静默预加载推荐曲目失败:', err);
  } finally {
    isAppendingRecommendations = false;
  }
}

function appendTracksToTopAndQueue(batch) {
  if (!batch || batch.length === 0) return;
  const container = document.getElementById('vinylDiscStream');

  batch.forEach(song => {
    const newTopIdx = topRecommendedTracks.length;
    topRecommendedTracks.push(song);

    // 保证在 currentDiscoverSongs 中也有记录
    if (!currentDiscoverSongs.some(s => isSameSongIdentifier(s, song))) {
      song._globalIdx = currentDiscoverSongs.length;
      currentDiscoverSongs.push(song);
    }

    // 增量同步队列并刷新顶部卡片封面
    if (container) {
      updateFixedRadioCardUI();
    }

    // 若当前播放队列处于推荐流，同步追加到当前播放队列
    if (isDiscoverRecommendationQueue) {
      const queueIdx = currentPlaybackQueue.findIndex(q => isSameSongIdentifier(q, song));
      if (queueIdx === -1) {
        currentPlaybackQueue.push(convertSongToQueueTrack(song, newTopIdx));
      } else {
        currentPlaybackQueue[queueIdx].topTrackIndex = newTopIdx;
      }
    }
  });

  // 如果抽屉已展开，局部更新抽屉计数和列表
  const drawerEl = document.getElementById('playlistDrawer');
  if (drawerEl && drawerEl.classList.contains('active')) {
    if (typeof renderDrawerList === 'function') renderDrawerList();
  }

  // 异步补齐封面
  fetchCoversForBatch(batch);
}

function updateStreamDiscCover(idx, coverUrl) {
  const disc = document.getElementById(`streamDisc${idx}`);
  if (!disc || !coverUrl) return;
  const core = disc.querySelector('.stream-disc-core');
  let img = disc.querySelector('.stream-disc-cover-img');
  if (!img) {
    img = document.createElement('img');
    img.className = 'stream-disc-cover-img';
    img.alt = '';
    img.style.cssText = 'position:absolute; inset:0; width:100%; height:100%; border-radius:50%; object-fit:cover; pointer-events:none; z-index:2;';
    img.onload = () => { if (core) core.style.display = 'none'; };
    img.onerror = () => { img.style.display = 'none'; if (core) core.style.display = 'flex'; };
    disc.appendChild(img);
  }
  img.src = coverUrl;
  img.style.display = 'block';
}

async function resolveSongCoverUrl(song) {
  if (!song) return '';
  if (song.cover) song.cover = normalizeHighResCoverUrl(song.cover);
  if (!isLowResCoverUrl(song.cover)) {
    return song.cover;
  }
  const source = song.source || 'netease';
  const rawSongId = song.onlineId || song.url_id || (song.id ? String(song.id).replace('online_', '').replace('init_', '') : '');
  const cleanSongId = (rawSongId && /^\d+$/.test(String(rawSongId))) ? String(rawSongId) : '';
  const picId = song.pic_id ? String(song.pic_id).replace('online_', '') : '';

  // 1. 对于小芸音乐，直接通过官方歌曲详情接口拉取真实专辑高清大图
  if ((!source || source === 'netease') && cleanSongId) {
    try {
      const detailRes = await universalFetch(`https://music.163.com/api/song/detail/?ids=%5B${cleanSongId}%5D`, { timeout: 2500 });
      if (detailRes.ok) {
        const detailData = await detailRes.json();
        const songs = detailData.songs || [];
        if (songs.length > 0 && songs[0].album && songs[0].album.picUrl) {
          const picUrl = normalizeHighResCoverUrl(songs[0].album.picUrl);
          if (picUrl && picUrl.startsWith('http')) {
            song.cover = picUrl;
            if (songs[0].album.picId) song.pic_id = String(songs[0].album.picId);
            return picUrl;
          }
        }
      }
    } catch(e) {}
  }

  // 2. 通过 GDStudio 获取 800x800 高清图直链（必须传 picId 与 size=800）
  if (picId && /^\d+$/.test(picId)) {
    try {
      const gdRes = await universalFetch(`https://music-api.gdstudio.xyz/api.php?types=pic&id=${picId}&source=${source}&size=800`, { timeout: 2500 });
      if (gdRes.ok) {
        const gdData = await gdRes.json();
        if (gdData && gdData.url && gdData.url.startsWith('http')) {
          const hdUrl = normalizeHighResCoverUrl(gdData.url);
          song.cover = hdUrl;
          return hdUrl;
        }
      }
    } catch(e) {}
  }

  // 3. 用户自建或备用聚合接口（仅当 picId 有效时）
  if (currentApiBase && !currentApiBase.includes('injahow') && picId) {
    try {
      const picApi = `${currentApiBase}?types=pic&id=${picId}&source=${source}`;
      const res = await universalFetch(picApi, { timeout: 2500 });
      if (res.ok) {
        const d = await res.json();
        if (d && d.url && d.url.startsWith('http')) {
          const hdUrl = normalizeHighResCoverUrl(d.url);
          song.cover = hdUrl;
          return hdUrl;
        }
      }
    } catch(e) {}
  }

  // 4. Fallback 到 Meting 直链（仅作最终兜底，小芸音乐会返回 90x90 缩略图）
  const finalId = picId || cleanSongId;
  if (finalId) {
    const metingUrl = `${METING_AUDIO_BASE}?server=${source}&type=pic&id=${finalId}`;
    song.cover = metingUrl;
    return metingUrl;
  }

  return song.cover || '';
}

function fetchCoversForBatch(batch) {
  const needPicSongs = (batch || []).filter(s => {
    if (!s) return false;
    if (s.cover) s.cover = normalizeHighResCoverUrl(s.cover);
    return isLowResCoverUrl(s.cover) && (s.pic_id || s.url_id || s.id);
  });
  if (needPicSongs.length === 0) return;

  Promise.all(needPicSongs.map(async song => {
    try {
      const url = normalizeHighResCoverUrl(await resolveSongCoverUrl(song));
      if (url) {
        song.cover = url;
        const idx = topRecommendedTracks.indexOf(song);
        if (idx !== -1) {
          updateStreamDiscCover(idx, url);
          if (typeof renderVinylDiscs === 'function') renderVinylDiscs();
        }
        const qItem = currentPlaybackQueue.find(q => isSameSongIdentifier(q, song));
        if (qItem) qItem.cover = url;
      }
    } catch(e) {}
  }));
}

async function fetchNextOnlineRecommendationBatch() {
  const seed = STREAM_RECOMMEND_SEEDS[nextStreamSeedIndex % STREAM_RECOMMEND_SEEDS.length];
  nextStreamSeedIndex++;

  try {
    const list = await requestOnlineSearch(seed, 15);
    if (!Array.isArray(list) || list.length === 0) return [];

    const result = [];
    for (const song of list) {
      const alreadyInTop = topRecommendedTracks.some(t => isSameSongIdentifier(t, song));
      const alreadyInQueue = currentPlaybackQueue.some(q => isSameSongIdentifier(q, song));
      const alreadyInLib = (ALL_LIBRARY_SONGS || []).some(s => isSameSongIdentifier(s, song));
      const blocked = discoverSongIsBlocked(song);
      if (!alreadyInTop && !alreadyInQueue && !alreadyInLib && !blocked) {
        song.reason = DISCOVER_NOTE_TEMPLATES[result.length % DISCOVER_NOTE_TEMPLATES.length];
        result.push(song);
        if (result.length >= 4) break;
      }
    }
    return result;
  } catch(e) {
    console.warn('获取在线推荐流异常:', e);
    return [];
  }
}

const DIVERSE_INITIAL_SONG_POOL = [
  { id: 'pool_1', name: '晴天', artist: '周杰伦', album: '叶惠美', source: 'netease', duration: 269, url_id: '186016', cover: 'https://p2.music.126.net/ZGffiDQZrGj5s_hnR1CNbg==/109951165566379710.jpg', reason: '经典流行' },
  { id: 'pool_2', name: '水星记', artist: '郭顶', album: '飞行器的执行周期', source: 'netease', duration: 325, url_id: '441491828', cover: 'https://p2.music.126.net/wSMfGvFzOAYRU_yVIfquAA==/2946691248081599.jpg', reason: '温润治愈' },
  { id: 'pool_3', name: '起风了', artist: '买辣椒也用券', album: '起风了', source: 'netease', duration: 325, url_id: '1330348068', cover: 'https://p2.music.126.net/diGAyEmpymX8G7JcnElncQ==/109951163699673355.jpg', reason: '清雅悠远' },
  { id: 'pool_4', name: '消愁', artist: '毛不易', album: '平凡的一天', source: 'netease', duration: 261, url_id: '569200213', cover: 'https://p2.music.126.net/vmCcDvD1H04e9gm97xsCqg==/109951163350929740.jpg', reason: '深情低语' },
  { id: 'pool_5', name: '那些年', artist: '胡夏', album: '那些年，我们一起追的女孩 电影原声带', source: 'netease', duration: 371, url_id: '97357', cover: 'https://p2.music.126.net/GyH5RG2HUo78PJ161NCY8A==/109951165966760453.jpg', reason: '青春回忆' },
  { id: 'pool_6', name: '像风一样', artist: '薛之谦', album: '渡', source: 'netease', duration: 255, url_id: '516657051', cover: 'https://p2.music.126.net/fNbj5uDwltSDLbETdnEYYQ==/109951163069265719.jpg', reason: '伴茶细酌' },
  { id: 'pool_7', name: '年轮', artist: '汪苏泷', album: '花千骨 电视原声带', source: 'netease', duration: 245, url_id: '32897777', cover: 'https://p2.music.126.net/5D4hfLdRezRlax4OWiPgnw==/2899412164997218.jpg', reason: '细腻婉转' },
  { id: 'pool_8', name: '平凡之路', artist: '朴树', album: '猎户星座', source: 'netease', duration: 302, url_id: '28815250', cover: 'https://p1.music.126.net/W_5XiCv3rGS1-J7EXpHSCQ==/18885211718782327.jpg', reason: '清亮自由' },
  { id: 'pool_9', name: '成都', artist: '赵雷', album: '成都', source: 'netease', duration: 328, url_id: '436514312', cover: 'https://p1.music.126.net/34YW1QtKxJ_3YnX9ZzKhzw==/2946691234868155.jpg', reason: '城市民谣' },
  { id: 'pool_10', name: '贝加尔湖畔', artist: '李健', album: '依然', source: 'netease', duration: 245, url_id: '109998', cover: 'https://p1.music.126.net/vSdrZFQn3uMetLL_j3AnQg==/109951163432562414.jpg', reason: '余韵悠长' },
  { id: 'pool_11', name: '红豆', artist: '王菲', album: '唱游', source: 'netease', duration: 256, url_id: '299936', cover: 'https://p1.music.126.net/W6MDlem6_FsymbnxKc_BKQ==/109951171530948990.jpg', reason: '经典流传' },
  { id: 'pool_12', name: '蓝莲花', artist: '许巍', album: '时光 - 漫步', source: 'netease', duration: 270, url_id: '168091', cover: 'https://p1.music.126.net/C6txAWMGlVmAcAD37RVutQ==/122045790684028.jpg', reason: '辽阔自由' },
  { id: 'pool_13', name: '下一站天后', artist: 'Twins', album: '我们相爱6年', source: 'netease', duration: 208, url_id: '382844', cover: 'https://p1.music.126.net/rmd1a0ljzRzSAujjTQb_-g==/109951169288319285.jpg', reason: '青春回忆' },
  { id: 'pool_14', name: '遇见', artist: '孙燕姿', album: 'The Moment', source: 'netease', duration: 210, url_id: '287035', cover: 'https://p1.music.126.net/UQo40hhzMpnP3bFvqIu16w==/109951166191908812.jpg', reason: '随心听赏' },
  { id: 'pool_15', name: '十年', artist: '陈奕迅', album: '黑白灰', source: 'netease', duration: 205, url_id: '66842', cover: 'https://p1.music.126.net/wECqsELfPFdVNLpW0QWhmA==/109951171836564936.jpg', reason: '岁月流声' },
  { id: 'pool_16', name: '江南', artist: '林俊杰', album: '第二天堂', source: 'netease', duration: 267, url_id: '108914', cover: 'https://p1.music.126.net/Gk4t93WwafRZtt9nTS77Iw==/109951171891430447.jpg', reason: '江南烟雨' },
  { id: 'pool_17', name: '暖暖', artist: '梁静茹', album: '亲亲', source: 'netease', duration: 243, url_id: '254141', cover: 'https://p1.music.126.net/OpFMH1NN5u3DaOUdruORlw==/109951168144462962.jpg', reason: '暖心陪伴' },
  { id: 'pool_18', name: '爱我还是他', artist: '陶喆', album: '太平盛世', source: 'netease', duration: 292, url_id: '150432', cover: 'https://p1.music.126.net/ZR6QuByWgej9-aRhZjLqHw==/109951163803188844.jpg', reason: '深情吟唱' },
  { id: 'pool_19', name: '慢慢喜欢你', artist: '莫文蔚', album: '我们在中场相遇', source: 'netease', duration: 221, url_id: '541687281', cover: 'https://p1.music.126.net/VYZejIv5M-K4RsHKkyXQFQ==/109951165958895028.jpg', reason: '温润人心' },
  { id: 'pool_20', name: '达尔文', artist: '蔡健雅', album: 'Goodbye & Hello', source: 'netease', duration: 265, url_id: '208933', cover: 'https://p1.music.126.net/AryQmM2GgfCk4C9XfwV5uQ==/109951168271384367.jpg', reason: '慢调品味' },
  { id: 'pool_21', name: '云烟成雨', artist: '房东的猫', album: '云烟成雨', source: 'netease', duration: 240, url_id: '513360721', cover: 'https://p1.music.126.net/DSTg1dR7yKsyGq4IK3NL8A==/109951163046050093.jpg', reason: '清澈温暖' },
  { id: 'pool_22', name: '爱人错过', artist: '告五人', album: '我肯定在几百年前就说过爱你', source: 'netease', duration: 292, url_id: '1368754688', cover: 'https://p1.music.126.net/awJUvRnQYOjyoUJbzfL-Ig==/109951172190059964.jpg', reason: '独立声动' },
  { id: 'pool_23', name: 'My Jinji', artist: '落日飞车', album: 'Jinji Kikko', source: 'netease', duration: 400, url_id: '438462713', cover: 'https://p1.music.126.net/UWWcyf4Q-7F-4cIUh5NE1w==/18825838091725130.jpg', reason: '复古浪漫' },
  { id: 'pool_24', name: 'Summer', artist: '久石让', album: 'ENCORE', source: 'netease', duration: 153, url_id: '443242', cover: 'https://p1.music.126.net/mRQX2v6Ha_uhzMsri8GS6Q==/109951166519120083.jpg', reason: '清灵纯音' },
  { id: 'pool_25', name: '风居住的街道', artist: '矶村由纪子', album: '风居住的街道', source: 'netease', duration: 285, url_id: '29539350', cover: 'https://p1.music.126.net/yVoD-1r8_eL135D_FmkwpQ==/2528876745028570.jpg', reason: '琴瑟共鸣' },
  { id: 'pool_26', name: '夜的钢琴曲五', artist: '石进', album: '夜的钢琴曲 Demo集', source: 'netease', duration: 130, url_id: '149297', cover: 'https://p1.music.126.net/BUGjlj2O8qY0mmHmVuer6Q==/109951168892676402.jpg', reason: '深夜静听' },
  { id: 'pool_27', name: '总有一天你会出现在我身边', artist: '棱镜', album: '一次有预谋的初次相遇', source: 'netease', duration: 270, url_id: '1303027499', cover: 'https://p1.music.126.net/RfUHXkanpxImcaGqFNWBeA==/109951163598901405.jpg', reason: '真挚释怀' },
  { id: 'pool_28', name: '夜空中最亮的星', artist: '逃跑计划', album: '世界', source: 'netease', duration: 252, url_id: '25706282', cover: 'https://p1.music.126.net/625-tE8OzdM-rWO37PgqlQ==/109951168111472442.jpg', reason: '辽远明亮' },
  { id: 'pool_29', name: '雨的印记', artist: '昼夜', album: '哄你入睡', source: 'netease', duration: 160, url_id: '415085696', cover: 'https://p1.music.126.net/XNYrZpX_AvvWcgHLMudh4w==/17806590812082087.jpg', reason: '指尖独奏' },
  { id: 'pool_30', name: '冬天的秘密', artist: '周传雄', album: '恋人创世纪', source: 'netease', duration: 272, url_id: '189545', cover: 'https://p1.music.126.net/RicH6-Q0z6lSerW1H5yWBw==/109951169200522014.jpg', reason: '深情低语' }
];

const DISCOVER_GENRE_TAG_CANDIDATES = [
  '流行', '治愈', '民谣', '华语', '经典', '慢调', '轻音', '宝藏', '纯音', '摇滚', '粤语', '深情', '清欢'
];

function extractGenreTagForSection(songs, usedTags = []) {
  const genreKeywords = [
    { tag: '民谣', regex: /(民谣|吉他|民歌|纯朴)/i },
    { tag: '古风', regex: /(古风|国风|古韵|仙侠|戏腔|中国风)/i },
    { tag: '治愈', regex: /(治愈|温润|温暖|阳光|释怀|解忧)/i },
    { tag: '慢调', regex: /(慢调|慢歌|深夜|静听|夜色|慢品)/i },
    { tag: '纯音', regex: /(纯音乐|纯音|独奏|钢琴|小提琴|器乐)/i },
    { tag: '轻音', regex: /(轻音|轻音乐|空灵|清澈|清灵)/i },
    { tag: '经典', regex: /(经典|岁月|回响|回忆|老歌|金曲)/i },
    { tag: '深情', regex: /(深情|抒情|吟唱|挚爱|心碎|低语)/i },
    { tag: '摇滚', regex: /(摇滚|乐队|朋克|金属|热血)/i },
    { tag: '粤语', regex: /(粤语|港乐)/i },
    { tag: '爵士', regex: /(爵士|布鲁斯|蓝调)/i },
    { tag: '欧美', regex: /(欧美|英文|english)/i },
    { tag: '宝藏', regex: /(宝藏|小众|独立|新锐)/i },
    { tag: '华语', regex: /(华语|华流)/i },
    { tag: '流行', regex: /(流行|流行榜|热歌)/i }
  ];

  if (Array.isArray(songs) && songs.length > 0) {
    const allText = songs.map(s => `${s.name || s.title || ''} ${s.album || ''} ${s.reason || ''} ${s.artist || ''}`).join(' ');
    for (const item of genreKeywords) {
      if (!usedTags.includes(item.tag) && item.regex.test(allText)) {
        return item.tag;
      }
    }
  }

  const available = DISCOVER_GENRE_TAG_CANDIDATES.filter(t => !usedTags.includes(t));
  if (available.length > 0) {
    return available[Math.floor(Math.random() * available.length)];
  }
  return '流行';
}

function generateRandomDiscoverSections() {
  const shuffledPool = [...DIVERSE_INITIAL_SONG_POOL].sort(() => 0.5 - Math.random());
  const selected = shuffledPool.slice(0, 18);

  const sec1Songs = selected.slice(0, 6);
  const sec2Songs = selected.slice(6, 12);
  const sec3Songs = selected.slice(12, 18);

  const tag2 = extractGenreTagForSection(sec2Songs, []);
  const tag3 = extractGenreTagForSection(sec3Songs, [tag2]);

  return [
    {
      title: '根据你喜爱的歌曲推荐',
      songs: sec1Songs
    },
    {
      title: `猜你喜欢${tag2}好歌`,
      songs: sec2Songs
    },
    {
      title: `猜你喜欢${tag3}好歌`,
      songs: sec3Songs
    }
  ];
}

function initTopRecommendedTracks() {
  if (topRecommendedTracks && topRecommendedTracks.length > 0) return;
  const allInitSongs = [];
  currentDiscoverSections.forEach(sec => {
    (sec.songs || []).forEach(s => allInitSongs.push(s));
  });
  const shuffled = [...allInitSongs].sort(() => 0.5 - Math.random());
  topRecommendedTracks = shuffled.slice(0, 10);
  activeTopTrackIndex = 0;
}

let currentDiscoverSections = generateRandomDiscoverSections();
let currentDiscoverSongs = [];
currentDiscoverSections.forEach((sec, secIdx) => {
  sec.songs.forEach(song => {
    song._globalIdx = currentDiscoverSongs.length;
    song._secIdx = secIdx;
    currentDiscoverSongs.push(song);
  });
});

setTimeout(() => {
  if (typeof batchFillNetEaseCovers === 'function') {
    batchFillNetEaseCovers(currentDiscoverSongs).then(() => {
      renderDiscoverPane();
      renderVinylDiscs();
      updateFixedRadioCardUI();
    });
  }
}, 500);

const DISCOVER_NOTE_TEMPLATES = [
  '古典意境',
  '空谷幽兰',
  '余韵悠长',
  '弦音入耳',
  '温润人心',
  '水墨诗画',
  '百转千回',
  '灵犀心选',
  '清欢静听',
  '深情治愈'
];

function extractSongBaseKey(title) {
  if (!title) return '';
  return title
    .replace(/\(.*?\)|\[.*?\]|（.*?）|【.*?】|《.*?》/g, '')
    .replace(/-?\s*20\d\d/g, '')
    .replace(/(live|现场版|翻唱|重制版|原版|伴奏|纯伴奏|remix|dj|版本)/gi, '')
    .replace(/[\s\-_/\u00b7]/g, '')
    .toLowerCase();
}

function checkUserListensToEnglish() {
  const songs = [...(ALL_LIBRARY_SONGS || [])];
  (VINYL_ALBUMS || []).forEach(a => {
    if (a.songs) songs.push(...a.songs);
  });
  if (songs.length === 0) return false;
  // 遍历用户所有曲目，只要有任意一首纯外文/英文歌（歌名与歌手均无汉字），判定为听英文歌
  return songs.some(s => {
    const title = (s.title || s.name || '').trim();
    const artist = (s.artist || '').trim();
    if (!title && !artist) return false;
    const hasChinese = /[\u4e00-\u9fa5]/.test(title) || /[\u4e00-\u9fa5]/.test(artist);
    return !hasChinese;
  });
}

function isQualityMusic(song, allowEnglish = true) {
  if (!song) return false;
  const name = (song.name || song.title || '').trim();
  const artist = (song.artist || '').trim();
  if (!name) return false;

  // 1. 严格过滤非正规音频、片段、试听、铃声、纯伴奏等杂音
  const lowName = name.toLowerCase();
  const lowArtist = artist.toLowerCase();
  const junkKws = ['试听', '片段', '铃声', '30s', '30秒', '副歌', '高潮版', '截取', '伴奏', '纯伴奏', 'inst', 'instrumental'];
  if (junkKws.some(k => lowName.includes(k) || lowArtist.includes(k))) return false;

  // 2. 动态语言过滤：检测用户听不听英文歌，不听就加校验（必须包含中文字符），听就不加校验
  if (!allowEnglish) {
    const hasChinese = /[\u4e00-\u9fa5]/.test(name) || /[\u4e00-\u9fa5]/.test(artist);
    if (!hasChinese) return false;
  }

  // 3. 统一消毒间隔号，确保UI遵循无间隔点规范
  if (song.name) song.name = song.name.replace(/[\u00b7]/g, '-');
  if (song.title) song.title = song.title.replace(/[\u00b7]/g, '-');
  if (song.artist) song.artist = song.artist.replace(/[\u00b7]/g, '-');

  return true;
}

/* ================== 个性排序：口味匹配 + 质量 + 新鲜度 - 曝光疲劳 ==================
   早先的推荐顺序完全由「种子轮询 + 随机打散」决定，等于没有排序。
   这里补一层可解释的打分与多样性重排：先说清楚每条歌为什么排在这个位置，再谈算法。
   打分口径：
     1. 歌手口味分直接从 18-taste-engine 取（完播加分、提前切歌减分、拉黑直接出局）
     2. 客观质量只做轻微校正，权重低于口味，避免退化成热歌榜
     3. 没听过的歌给一点新鲜度加成，但不足以压过明确的口味偏好
     4. 近 7 天推过几次就扣几次分，治「换一批还是那几张脸」 */

function discoverDiversityTag(song) {
  const text = `${(song && (song.name || song.title)) || ''} ${(song && song.album) || ''} ${(song && song.artist) || ''}`;
  if (/古风|国风|中国风|戏腔|仙侠/.test(text)) return '国风';
  if (/钢琴|纯音乐|轻音乐|器乐|独奏|吉他/.test(text)) return '纯音';
  if (/粤语|港乐/.test(text)) return '粤语';
  if (/民谣|folk/i.test(text)) return '民谣';
  if (/摇滚|乐队|rock/i.test(text)) return '摇滚';
  if (/说唱|嘻哈|rap/i.test(text)) return '说唱';
  return '流行';
}

function discoverTasteAffinity(song) {
  const taste = window.lingxiTaste;
  if (!taste || typeof taste.artistWeight !== 'function') return 0;
  const artists = String((song && song.artist) || '').split(/[\/,、&]/).map(a => a.trim()).filter(Boolean);
  let total = 0;
  for (const one of artists) {
    total += taste.artistWeight(one);
  }
  return total;
}

function discoverSongIsBlocked(song) {
  const taste = window.lingxiTaste;
  if (!taste || typeof taste.isBlocked !== 'function') return false;
  const artists = String((song && song.artist) || '').split(/[\/,、&]/).map(a => a.trim()).filter(Boolean);
  return artists.some(one => taste.isBlocked(one));
}

function discoverScoreOf(song) {
  const affinity = discoverTasteAffinity(song);
  const quality = Math.log10((Number(song.playCount) || 0) + 10) / 7;
  const fresh = (window.lingxiTaste && lingxiTaste.isUnheard && lingxiTaste.isUnheard(song)) ? 0.3 : 0;
  const fatigue = (window.lingxiTaste && lingxiTaste.exposurePenalty)
    ? lingxiTaste.exposurePenalty(lingxiTaste.songKey(song))
    : 0;
  return affinity + quality * 0.8 + fresh - fatigue + Math.random() * 0.2;
}

/* 贪心选歌：先按分数排，再受歌手与风格配额约束，保证头部不扎堆也不单调 */
function rerankDiscoverSongs(list, opts) {
  const source = Array.isArray(list) ? list.filter(Boolean) : [];
  if (source.length === 0) return [];
  const limit = Math.max(1, Number(opts && opts.limit) || source.length);

  const scored = source
    .filter(song => !discoverSongIsBlocked(song))
    .map(song => ({ song, score: discoverScoreOf(song), tag: discoverDiversityTag(song) }))
    .sort((a, b) => b.score - a.score);
  if (scored.length === 0) return [];

  const perArtistCap = Number(opts && opts.perArtistCap) || 2;
  const perTagCap = Math.max(3, Math.ceil(Math.min(limit, scored.length) * 0.55));
  const artistCount = {};
  const tagCount = {};
  const picked = [];
  const rest = [];

  for (const row of scored) {
    if (picked.length >= limit) break;
    const artist = String((row.song && row.song.artist) || '').toLowerCase();
    if ((artistCount[artist] || 0) >= perArtistCap || (tagCount[row.tag] || 0) >= perTagCap) {
      rest.push(row);
      continue;
    }
    artistCount[artist] = (artistCount[artist] || 0) + 1;
    tagCount[row.tag] = (tagCount[row.tag] || 0) + 1;
    picked.push(row.song);
  }
  /* 配额把池子卡得过短时才放行剩余候选，绝不让首屏变少 */
  for (const row of rest) {
    if (picked.length >= limit) break;
    picked.push(row.song);
  }
  return picked;
}

/* ================== 首页个性推荐与多渠道真实热歌榜配置（复用歌单广场同款胶囊与浮层） ================== */

/* 渠道清单：buttonLabel 与 label 完全一致，严禁显示无关旧字样、中点、斜杠与 Emoji */
const DISCOVER_CATEGORY_OPTIONS = [
  { key: 'personalized', label: '个性推荐', buttonLabel: '个性推荐', type: 'personalized' },
  { key: 'netease_hot', label: '小芸音乐热歌榜', buttonLabel: '小芸音乐热歌榜', type: 'chart', provider: 'netease', chartId: '3778678' },
  { key: 'netease_soar', label: '小芸音乐飙升榜', buttonLabel: '小芸音乐飙升榜', type: 'chart', provider: 'netease', chartId: '19723756' },
  { key: 'netease_new', label: '小芸音乐新歌榜', buttonLabel: '小芸音乐新歌榜', type: 'chart', provider: 'netease', chartId: '3779629' },
  { key: 'qq_hot', label: '小秋音乐热歌榜', buttonLabel: '小秋音乐热歌榜', type: 'chart', provider: 'tencent', chartId: '26' },
  { key: 'qq_soar', label: '小秋音乐飙升榜', buttonLabel: '小秋音乐飙升榜', type: 'chart', provider: 'tencent', chartId: '62' },
  { key: 'kugou_hot', label: '小枸音乐热歌榜', buttonLabel: '小枸音乐热歌榜', type: 'chart', provider: 'kugou', chartId: '8888' },
  { key: 'kugou_soar', label: '小枸音乐飙升榜', buttonLabel: '小枸音乐飙升榜', type: 'chart', provider: 'kugou', chartId: '6666' }
];

const DISCOVER_DEFAULT_CATEGORY_KEY = 'personalized';
const DISCOVER_CHART_FIRST_BATCH = 30;
const DISCOVER_CHART_LOAD_BATCH = 20;
const DISCOVER_INITIAL_BATCH = 36;   /* 个性推荐首屏曲目数 */
const DISCOVER_MAX_LEN = 400;        /* 单次会话个性推荐上限 */
const DISCOVER_CHART_TIMEOUT = 9000;

window._discoverCategoryKey = DISCOVER_DEFAULT_CATEGORY_KEY;
const discoverCategoryCache = {};

/* 旧版本缓存里可能残留 all 与 gufeng 这类已下线的 key，一律静默回退到个性推荐 */
(function restoreDiscoverCategoryKey() {
  try {
    const raw = localStorage.getItem('lingxi_discover_category_key');
    const valid = !!raw && DISCOVER_CATEGORY_OPTIONS.some(function (opt) { return opt.key === raw; });
    window._discoverCategoryKey = valid ? raw : DISCOVER_DEFAULT_CATEGORY_KEY;
    if (!valid) {
      localStorage.setItem('lingxi_discover_category_key', DISCOVER_DEFAULT_CATEGORY_KEY);
    }
  } catch (e) {
    window._discoverCategoryKey = DISCOVER_DEFAULT_CATEGORY_KEY;
  }
})();

function getDiscoverCategoryDef(key) {
  const target = key !== undefined && key !== null
    ? key
    : (window._discoverCategoryKey || DISCOVER_DEFAULT_CATEGORY_KEY);
  const hit = DISCOVER_CATEGORY_OPTIONS.find(function (opt) { return opt.key === target; });
  if (hit) return hit;
  return DISCOVER_CATEGORY_OPTIONS.find(function (opt) { return opt.key === DISCOVER_DEFAULT_CATEGORY_KEY; }) || DISCOVER_CATEGORY_OPTIONS[0];
}

function isDiscoverChartMode(category) {
  const def = (typeof category === 'string') ? getDiscoverCategoryDef(category) : (category || getDiscoverCategoryDef());
  return !!(def && def.type === 'chart');
}

function syncDiscoverCategoryTriggerUI() {
  const def = getDiscoverCategoryDef();
  const labelEl = document.getElementById('discoverCategoryLabel');
  if (labelEl) labelEl.textContent = def.buttonLabel;
  const triggerEl = document.getElementById('discoverCategoryTrigger');
  if (triggerEl) {
    triggerEl.title = isDiscoverChartMode(def) ? ('当前榜单 ' + def.label) : '切换推荐频道';
  }
}

function renderDiscoverCategoryMenu() {
  const menu = document.getElementById('discoverCategoryMenu');
  if (!menu) return;
  const curKey = getDiscoverCategoryDef().key;
  menu.innerHTML = DISCOVER_CATEGORY_OPTIONS.map(function (opt) {
    const on = (curKey === opt.key);
    return '<div class="square-nav-option ripple-btn' + (on ? ' active' : '') + '" onclick="selectDiscoverCategory(\'' + opt.key + '\', event)">' +
      '<span class="square-nav-option-text">' + escapeHtml(opt.label) + '</span>' +
      '<svg class="square-nav-check" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' +
      '</div>';
  }).join('');
}

function toggleDiscoverCategoryMenu(event) {
  if (event) event.stopPropagation();
  const menu = document.getElementById('discoverCategoryMenu');
  if (!menu) return;
  const willOpen = !menu.classList.contains('open');
  if (typeof closeAllPageMenus === 'function') closeAllPageMenus();
  if (willOpen) {
    renderDiscoverCategoryMenu();
    menu.classList.add('open');
    menu.scrollTop = 0;
    const trigger = document.getElementById('discoverCategoryTrigger');
    if (trigger) trigger.classList.add('open');
  }
}

function selectDiscoverCategory(key, event) {
  if (event) event.stopPropagation();
  const def = getDiscoverCategoryDef(key);
  const changed = def.key !== (window._discoverCategoryKey || DISCOVER_DEFAULT_CATEGORY_KEY);
  window._discoverCategoryKey = def.key;
  try { localStorage.setItem('lingxi_discover_category_key', def.key); } catch (e) {}
  if (typeof closeAllPageMenus === 'function') closeAllPageMenus();
  syncDiscoverCategoryTriggerUI();
  if (!changed) return;

  const discoverPane = document.getElementById('paneDiscover');
  if (discoverPane && discoverPane.scrollTop > 0) {
    discoverPane.scrollTop = 0;
  }

  // 抢占序号：让所有在途的旧频道请求（含榜单与个性推荐）立刻失效，旧结果绝不覆盖新频道
  discoverRefreshSeq++;

  // 清空上一频道的缓冲池与节流状态，避免上滑加载混入其它频道的曲目
  discoverPrefetchPool = [];
  discoverPrefetchPromise = null;
  discoverLoadMoreExhaustedAt = 0;
  discoverLoadMoreEmptyRounds = 0;
  isDiscoverLoadingMore = false;

  const cached = discoverCategoryCache[def.key];
  if (cached && Array.isArray(cached.sections) && cached.sections.length > 0) {
    isDiscoverLoading = false;
    currentDiscoverSections = cached.sections.map(function (sec) {
      return { title: sec.title, songs: (sec.songs || []).slice() };
    });
    currentDiscoverSongs = [];
    currentDiscoverSections.forEach(function (sec, secIdx) {
      sec.songs.forEach(function (song) {
        song._globalIdx = currentDiscoverSongs.length;
        song._secIdx = secIdx;
        currentDiscoverSongs.push(song);
      });
    });
    // 榜单把剩余曲目一并还原，切回来还能接着上滑；个性推荐沿用原有后台预取
    discoverPrefetchPool = Array.isArray(cached.prefetchPool) ? cached.prefetchPool.slice() : [];

    discoverRenderSignature = '';
    renderDiscoverPane();

    if (isDiscoverChartMode(def)) {
      applyDiscoverChartFooterState();
    } else if (discoverPrefetchPool.length < 20) {
      prefetchDiscoverPoolInBackground();
    }
    return;
  }

  refreshRecommendations(false, null, { force: true, categorySwitch: true });
}

/* ================== 榜单文本清洗与小工具 ================== */

/* 榜单文本统一消毒：中点与斜杠一律替换为单个空格后 trim */
function cleanChartText(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[\u00b7\/]/g, ' ').replace(/\s+/g, ' ').trim();
}

function upgradeChartCover(url) {
  let u = String(url || '').trim();
  if (!u) return '';
  if (/^http:\/\//i.test(u)) u = u.replace(/^http:\/\//i, 'https://');
  if (u.indexOf('?') === -1) u += '?param=300y300';
  return u;
}

function parseChartJsonLoose(text) {
  if (!text) return null;
  let raw = String(text).trim();
  if (!raw) return null;
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  if (raw.charAt(0) === '[' || raw.charAt(0) === '{') {
    try { return JSON.parse(raw); } catch (e) {}
  }
  // 兼容 callback({...}) 与 MusicJsonCallback({...}) 这类 JSONP 包裹
  const wrapped = raw.match(/^[^(]*\(([\s\S]*)\)\s*;?$/);
  if (wrapped) {
    try { return JSON.parse(wrapped[1]); } catch (e) {}
  }
  try { return JSON.parse(raw); } catch (e) {}
  return null;
}

async function fetchChartJson(url, timeout) {
  const res = await universalFetch(url, { timeout: timeout || DISCOVER_CHART_TIMEOUT });
  if (!res || !res.ok) throw new Error('HTTP ' + ((res && res.status) || 0));
  const text = await res.text();
  const json = parseChartJsonLoose(text);
  if (!json) throw new Error('返回数据解析失败');
  return json;
}

/* ================== 小芸音乐榜单 ================== */

async function fetchNeteaseChartPrimary(chartIdStr) {
  const url = 'https://music.163.com/api/v6/playlist/detail?id=' + encodeURIComponent(chartIdStr) + '&n=100&s=0';
  const json = await fetchChartJson(url, DISCOVER_CHART_TIMEOUT);
  if (json && json.code !== undefined && Number(json.code) !== 200) return [];
  const playlist = (json && json.playlist) || (json && json.data && json.data.playlist) || null;
  const tracks = (playlist && Array.isArray(playlist.tracks)) ? playlist.tracks : [];
  const out = [];
  tracks.forEach(function (t) {
    if (!t || !t.id) return;
    const tid = String(t.id);
    const arNames = (t.ar || t.artists || []).map(function (a) { return a && a.name; }).filter(Boolean).join(' ');
    const cover = upgradeChartCover((t.al && (t.al.picUrl || t.al.pic_url)) || '');
    const picRaw = (t.al && (t.al.pic_str || t.al.picId)) || t.id;
    out.push({
      id: tid,
      url_id: tid,
      name: cleanChartText(t.name),
      title: cleanChartText(t.name),
      artist: cleanChartText(arNames),
      album: cleanChartText(t.al && t.al.name),
      cover: cover,
      pic_id: String(picRaw),
      lyric_id: tid,
      duration: Math.floor((Number(t.dt) || 0) / 1000) || 240,
      source: 'netease',
      reason: ''
    });
  });
  return out;
}

async function fetchNeteaseChartMeting(chartIdStr) {
  const url = METING_AUDIO_BASE + '?server=netease&type=playlist&id=' + encodeURIComponent(chartIdStr);
  const json = await fetchChartJson(url, DISCOVER_CHART_TIMEOUT);
  const list = Array.isArray(json) ? json : (json && Array.isArray(json.data) ? json.data : []);
  const out = [];
  list.forEach(function (item) {
    if (!item) return;
    const matched = String(item.url || '').match(/[?&]id=(\d+)/);
    const sid = matched ? matched[1] : '';
    if (!sid) return;
    out.push({
      id: sid,
      url_id: sid,
      name: cleanChartText(item.name),
      title: cleanChartText(item.name),
      artist: cleanChartText(item.artist),
      album: '',
      cover: upgradeChartCover(item.pic || ''),
      pic_id: sid,
      lyric_id: sid,
      duration: 240,
      source: 'netease',
      reason: ''
    });
  });
  return out;
}

async function fetchNeteaseChartTracks(chartId) {
  const cid = String(chartId || '').trim();
  if (!cid) return [];
  try {
    const primary = await fetchNeteaseChartPrimary(cid);
    if (primary.length > 0) return primary;
  } catch (err) {
    console.warn('小芸音乐榜单主接口失败，尝试镜像降级:', err && err.message);
  }
  try {
    return await fetchNeteaseChartMeting(cid);
  } catch (err) {
    console.warn('小芸音乐榜单镜像接口失败:', err && err.message);
    return [];
  }
}

/* ================== 小秋音乐榜单 ================== */

async function fetchTencentChartTracks(chartId) {
  const cid = String(chartId || '').trim();
  if (!cid) return [];
  const path = 'c.y.qq.com/v8/fcg-bin/fcg_v8_toplist_cp.fcg?topid=' + encodeURIComponent(cid) + '&format=json&song_begin=0&song_num=100';
  const primaryUrl = (typeof qrcNetUrl === 'function') ? qrcNetUrl(path) : ('https://' + path);
  let json = null;
  try {
    json = await fetchChartJson(primaryUrl, DISCOVER_CHART_TIMEOUT);
  } catch (err) {
    // 原生端已走 HttpURLConnection，不再做第二次无谓请求
    if (window.AndroidBridge) {
      console.warn('小秋音乐榜单请求失败:', err && err.message);
      return [];
    }
    try {
      json = await fetchChartJson('https://' + path, DISCOVER_CHART_TIMEOUT);
    } catch (err2) {
      console.warn('小秋音乐榜单直连失败:', err2 && err2.message);
      return [];
    }
  }
  const rows = (json && Array.isArray(json.songlist)) ? json.songlist
    : ((json && json.data && Array.isArray(json.data.songlist)) ? json.data.songlist : []);
  const out = [];
  rows.forEach(function (row) {
    if (!row) return;
    const d = row.data || row;
    const mid = String((d && (d.songmid || d.songid)) || '');
    if (!mid) return;
    const singer = (d.singer || []).map(function (s) { return s && s.name; }).filter(Boolean).join(' ');
    const albumMid = String((d && d.albummid) || '');
    out.push({
      id: mid,
      url_id: mid,
      name: cleanChartText(d.songname),
      title: cleanChartText(d.songname),
      artist: cleanChartText(singer),
      album: cleanChartText(d.albumname),
      cover: albumMid ? ('https://y.gtimg.cn/music/photo_new/T002R300x300M000' + albumMid + '.jpg') : '',
      pic_id: String(albumMid || mid),
      lyric_id: String((d && (d.songmid || d.songid)) || mid),
      duration: Number(d.interval) || 240,
      source: 'tencent',
      reason: ''
    });
  });
  return out;
}

/* ================== 小枸音乐榜单 ================== */

async function fetchKugouChartTracks(chartId) {
  const cid = String(chartId || '').trim();
  if (!cid) return [];
  const path = 'mobilecdn.kugou.com/api/v3/rank/song?rankid=' + encodeURIComponent(cid) + '&page=1&pagesize=100';
  const primaryUrl = (typeof krcNetUrl === 'function') ? krcNetUrl(path) : ('http://' + path);
  let json = null;
  try {
    json = await fetchChartJson(primaryUrl, DISCOVER_CHART_TIMEOUT);
  } catch (err) {
    if (window.AndroidBridge) {
      console.warn('小枸音乐榜单请求失败:', err && err.message);
      return [];
    }
    try {
      json = await fetchChartJson('http://' + path, DISCOVER_CHART_TIMEOUT);
    } catch (err2) {
      console.warn('小枸音乐榜单直连失败:', err2 && err2.message);
      return [];
    }
  }
  const payload = json && json.data;
  const list = (payload && Array.isArray(payload.info)) ? payload.info
    : ((payload && payload.data && Array.isArray(payload.data.info)) ? payload.data.info : []);
  const out = [];
  list.forEach(function (item) {
    if (!item) return;
    const hash = String(item.hash || item.sqhash || '');
    if (!hash) return;

    const fileName = String(item.filename || '').trim();
    let artistFromFile = '';
    let nameFromFile = '';
    const dashIdx = fileName.indexOf(' - ');
    if (dashIdx > 0) {
      artistFromFile = fileName.slice(0, dashIdx).trim();
      nameFromFile = fileName.slice(dashIdx + 3).trim();
    }

    const authors = (item.authors || []).map(function (a) { return a && a.author_name; }).filter(Boolean).join(' ');
    const artist = authors || artistFromFile;

    let cover = String(
      item.album_sizable_cover ||
      (item.authors && item.authors[0] && item.authors[0].sizable_avatar) ||
      ''
    );
    cover = cover.replace(/\{size\}/g, '400').replace(/^http:\/\//i, 'https://');

    const rawName = item.songname || item.song_name || nameFromFile;

    out.push({
      id: hash,
      url_id: hash,
      name: cleanChartText(rawName),
      title: cleanChartText(rawName),
      artist: cleanChartText(artist),
      album: '',
      cover: cover,
      pic_id: hash,
      lyric_id: hash,
      duration: Number(item.duration) || 240,
      source: 'kugou',
      reason: ''
    });
  });
  return out;
}

/* ================== 榜单统一入口 ================== */

async function fetchDiscoverChartTracks(category) {
  const def = (typeof category === 'string') ? getDiscoverCategoryDef(category) : (category || getDiscoverCategoryDef());
  if (!def || def.type !== 'chart') return [];

  let tracks = [];
  if (def.provider === 'netease') {
    tracks = await fetchNeteaseChartTracks(def.chartId);
  } else if (def.provider === 'tencent') {
    tracks = await fetchTencentChartTracks(def.chartId);
  } else if (def.provider === 'kugou') {
    tracks = await fetchKugouChartTracks(def.chartId);
  } else {
    return [];
  }

  // 严格保留官方榜单原排序：只按 id 去重，绝不打乱顺序，也绝不因本地曲库已有而剔除
  const seen = new Set();
  const list = [];
  tracks.forEach(function (song) {
    if (!song) return;
    const songKey = String(song.source || '') + '_' + String(song.id || song.url_id || '');
    if (!song.id || seen.has(songKey)) return;
    seen.add(songKey);
    song.reason = def.label;
    list.push(song);
  });
  return list;
}

/* ================== 榜单视图装载 ================== */

/* 底部状态：缓冲池还有货就保持「上滑加载更多」，吃完则固定为榜单专属文案 */
function applyDiscoverChartFooterState() {
  const poolEmpty = !Array.isArray(discoverPrefetchPool) || discoverPrefetchPool.length === 0;
  if (poolEmpty) {
    setDiscoverLoadMoreFooterState('exhausted', '已展示全部榜单曲目');
    return;
  }
  setDiscoverLoadMoreFooterState('idle');
}

/* 榜单会话缓存同步：上滑消费后同步刷新，切走再切回来能接着上次的进度 */
function syncDiscoverChartCategoryCache(category) {
  if (!category || category.type !== 'chart') return;
  currentDiscoverSections = [{ title: category.label, songs: currentDiscoverSongs.slice() }];
  discoverCategoryCache[category.key] = {
    type: 'chart',
    sections: [{ title: category.label, songs: currentDiscoverSongs.slice() }],
    songs: currentDiscoverSongs.slice(),
    prefetchPool: discoverPrefetchPool.slice(),
    fetchedAt: Date.now()
  };
}

async function loadDiscoverChartIntoView(activeCategory, mySeq, opts) {
  const activeCatKey = activeCategory.key;
  const container = document.getElementById('discoverSectionsContainer');
  const songListEl = document.querySelector('#discoverSectionsContainer .discover-song-list');
  if (songListEl) songListEl.classList.add('is-refreshing');

  if (container && (!currentDiscoverSongs || currentDiscoverSongs.length === 0)) {
    container.innerHTML = `
      <div style="padding:56px 20px; text-align:center; color:var(--ink-light); font-size:13px; display:flex; flex-direction:column; align-items:center; gap:12px;">
        <div style="width:26px; height:26px; border:2px solid var(--border-input); border-top-color:var(--ink-dark); border-radius:50%; animation:iconSpin 0.8s linear infinite;"></div>
        <span>正在载入${escapeHtml(activeCategory.label)}...</span>
      </div>
    `;
  }

  let tracks = [];
  try {
    tracks = await fetchDiscoverChartTracks(activeCategory);
  } catch (err) {
    console.warn('榜单拉取异常:', err && err.message);
    tracks = [];
  }

  // 防竞态：连续快速切换榜单时，旧请求的结果一律丢弃
  if (mySeq !== discoverRefreshSeq) return;

  if (!tracks || tracks.length === 0) {
    toast('榜单加载失败，请稍后重试');
    // 已有旧列表时原样恢复，绝不清空变白
    if (currentDiscoverSongs && currentDiscoverSongs.length > 0) {
      discoverRenderSignature = '';
      renderDiscoverPane();
      applyDiscoverChartFooterState();
    } else if (container) {
      container.innerHTML = `
        <div style="padding:60px 20px; text-align:center; color:var(--ink-light); font-size:13px; display:flex; flex-direction:column; align-items:center; gap:12px;">
          <span>榜单暂时没有拉到数据，换个时间再试试</span>
          <button class="discover-btn-refresh" onclick="refreshRecommendations(true)" style="margin-top:6px;">
            <span>重新加载</span>
          </button>
        </div>
      `;
    }
    return;
  }

  const firstBatch = tracks.slice(0, DISCOVER_CHART_FIRST_BATCH);
  const restPool = tracks.slice(DISCOVER_CHART_FIRST_BATCH);

  currentDiscoverSections = [{ title: activeCategory.label, songs: firstBatch }];
  currentDiscoverSongs = [];
  firstBatch.forEach(function (song) {
    song._globalIdx = currentDiscoverSongs.length;
    song._secIdx = 0;
    currentDiscoverSongs.push(song);
  });

  discoverPrefetchPool = restPool.slice();
  discoverPrefetchPromise = null;
  discoverLoadMoreExhaustedAt = 0;
  discoverLoadMoreEmptyRounds = 0;
  isDiscoverLoadingMore = false;

  discoverCategoryCache[activeCatKey] = {
    type: 'chart',
    sections: [{ title: activeCategory.label, songs: firstBatch.slice() }],
    songs: currentDiscoverSongs.slice(),
    prefetchPool: restPool.slice(),
    fetchedAt: Date.now()
  };

  if (activeCategory.provider === 'netease' && typeof hydrateNeteaseSongCovers === 'function') {
    hydrateNeteaseSongCovers(firstBatch, { timeout: 3200 }).then(function () {
      if (mySeq === discoverRefreshSeq) patchDiscoverRenderedCovers(firstBatch);
    }).catch(function () {});
  }

  // 顶部黑胶唱片同步成榜单前 10 首，同样保持官方顺序
  topRecommendedTracks = currentDiscoverSongs.slice(0, 10);
  activeTopTrackIndex = 0;
  if (typeof renderVinylDiscs === 'function') renderVinylDiscs();
  if (typeof scrollVinylToTrack === 'function') {
    scrollVinylToTrack(0, false);
  } else if (typeof updateFixedRadioCardUI === 'function') {
    updateFixedRadioCardUI();
  }

  if (mySeq !== discoverRefreshSeq) return;

  discoverRenderSignature = '';
  renderDiscoverPane();
  applyDiscoverChartFooterState();

  // 刷新后回到顶部，避免用户停在旧内容中间误以为没有切换
  const discoverPane = document.getElementById('paneDiscover');
  const discoverVisible = (typeof currentHomeTab === 'undefined') || currentHomeTab === 'discover';
  if (discoverPane && discoverVisible && discoverPane.scrollTop > 0) {
    if (typeof discoverPane.scrollTo === 'function') {
      discoverPane.scrollTo({ top: 0, behavior: 'auto' });
    } else {
      discoverPane.scrollTop = 0;
    }
  }
}

async function refreshDiscoverChartMode(activeCategory, showToast, triggerBtn, opts) {
  const mySeq = ++discoverRefreshSeq;
  isDiscoverLoading = true;
  // 看门狗：任何异常挂起都不允许把刷新状态永久锁死
  const loadingWatchdog = setTimeout(function () {
    if (mySeq === discoverRefreshSeq) isDiscoverLoading = false;
  }, 10000);

  const activeBtn = triggerBtn || document.querySelector('#discoverRefreshBatchBtn, #discoverSectionsContainer .discover-refresh-batch-btn');
  if (showToast && activeBtn) {
    activeBtn.classList.add('is-loading');
    const lbl = activeBtn.querySelector('.discover-refresh-label');
    if (lbl) lbl.textContent = '刷新中';
  }

  try {
    await loadDiscoverChartIntoView(activeCategory, mySeq, opts || {});
  } catch (err) {
    if (mySeq === discoverRefreshSeq) {
      console.warn('榜单装载异常:', err && err.message);
      toast('榜单加载失败，请稍后重试');
    }
  } finally {
    clearTimeout(loadingWatchdog);
    if (mySeq === discoverRefreshSeq) {
      isDiscoverLoading = false;
      document.querySelectorAll('#discoverRefreshBatchBtn.is-loading, #discoverSectionsContainer .discover-refresh-batch-btn.is-loading').forEach(function (btn) {
        btn.classList.remove('is-loading');
        const lbl = btn.querySelector('.discover-refresh-label');
        if (lbl) lbl.textContent = '换一批';
      });
      document.querySelectorAll('#discoverSectionsContainer .discover-song-list.is-refreshing').forEach(function (el) {
        el.classList.remove('is-refreshing');
      });
    }
  }
}

/* 榜单上滑加载：只消费缓冲池里的剩余榜单曲目，吃完即收工，绝不掺入任何推荐歌 */
function loadMoreDiscoverChartSongs(activeCategory) {
  if (!Array.isArray(discoverPrefetchPool) || discoverPrefetchPool.length === 0) {
    applyDiscoverChartFooterState();
    return;
  }
  const batch = discoverPrefetchPool.splice(0, DISCOVER_CHART_LOAD_BATCH);
  appendDiscoverBatchToDom(batch);
  syncDiscoverChartCategoryCache(activeCategory);
  discoverRenderSignature = buildDiscoverRenderSignature();
  applyDiscoverChartFooterState();
}

let discoverRefreshSeq = 0;

async function refreshRecommendations(showToast = false, triggerBtn = null, opts = {}) {
  // 榜单频道：直接委派给独立榜单引擎，下面三百行个性推荐画像逻辑一行不动
  const bootCategory = getDiscoverCategoryDef();
  if (isDiscoverChartMode(bootCategory)) {
    return refreshDiscoverChartMode(bootCategory, showToast, triggerBtn, opts);
  }

  const isPullRefresh = !!(opts && opts.pull);
  const isCategorySwitch = !!(opts && opts.categorySwitch);
  const force = isPullRefresh || isCategorySwitch || !!(opts && opts.force);
  // 下拉刷新与分类切换必须「有响应」：即使上一轮还在跑也立刻抢占重开，
  // 否则 isDiscoverLoading 会让函数在第一行就 return，动画瞬间收回、看起来像没生效
  if (!showToast && isDiscoverLoading && !force) return;
  const activeCategory = getDiscoverCategoryDef();
  const activeCatKey = activeCategory.key;
  const mySeq = ++discoverRefreshSeq;
  isDiscoverLoading = true;
  // 看门狗：任何未预料的挂起都不允许把刷新状态永久锁死（锁死等于下拉和上滑全部失灵）
  const loadingWatchdog = setTimeout(() => {
    if (mySeq === discoverRefreshSeq) isDiscoverLoading = false;
  }, 9000);
  const startTs = Date.now();
  const activeBtn = triggerBtn || document.querySelector('#discoverRefreshBatchBtn, #discoverSectionsContainer .discover-refresh-batch-btn');
  const songListEl = document.querySelector('#discoverSectionsContainer .discover-song-list');
  if (showToast && activeBtn) {
    activeBtn.classList.add('is-loading');
    const lbl = activeBtn.querySelector('.discover-refresh-label');
    if (lbl) lbl.textContent = '刷新中';
  }
  if ((showToast || isPullRefresh || isCategorySwitch) && songListEl) {
    songListEl.classList.add('is-refreshing');
  }
  const container = document.getElementById('discoverSectionsContainer');
  if (container && (!currentDiscoverSections || currentDiscoverSections.length === 0)) {
    container.innerHTML = `
      <div style="padding:56px 20px; text-align:center; color:var(--ink-light); font-size:13px; display:flex; flex-direction:column; align-items:center; gap:12px;">
        <div style="width:26px; height:26px; border:2px solid var(--border-input); border-top-color:var(--ink-dark); border-radius:50%; animation:iconSpin 0.8s linear infinite;"></div>
        <span>正在为你探索精选好歌...</span>
      </div>
    `;
  }

  try {
    // 0. 检测使用者当前是否收听外文/英文歌曲（选欧美或轻音乐时自动放行英文曲目）
    const userListensEnglish = activeCategory.allowEnglish || checkUserListensToEnglish();
    const selectedSeeds = [];
    const usedSeedKeys = new Set();

    if (activeCatKey !== 'all' && Array.isArray(activeCategory.keywords) && activeCategory.keywords.length > 0) {
      // 指定分类模式：从该分类专属关键词与代表歌手池随机抽取 6 个种子
      const catPool = activeCategory.keywords.slice().sort(() => 0.5 - Math.random());
      for (const kw of catPool) {
        if (selectedSeeds.length >= 8) break;
        const low = String(kw).toLowerCase().trim();
        if (low && !usedSeedKeys.has(low)) {
          usedSeedKeys.add(low);
          selectedSeeds.push({
            keyword: kw,
            reason: activeCategory.label + '精选'
          });
        }
      }
    } else {
      // 1. 深度聚合使用者的真实多维偏好画像（喜爱歌手、收藏常听、搜索足迹）
      const artistScores = {};
      const searchCandidates = [];

      // 统计收藏与曲库歌曲中喜爱的歌手（收藏歌手权重更高）
      (ALL_LIBRARY_SONGS || []).forEach(s => {
        const weight = s.isFav ? 5 : 2;
        if (s.artist && s.artist !== '未知歌手') {
          const parts = s.artist.split(/[\/,、&]/).map(a => a.trim()).filter(Boolean);
          parts.forEach(a => {
            if (userListensEnglish || /[\u4e00-\u9fa5]/.test(a)) {
              artistScores[a] = (artistScores[a] || 0) + weight;
            }
          });
        }
      });

      // 统计自建歌单歌曲
      (VINYL_ALBUMS || []).forEach(alb => {
        (alb.songs || []).forEach(s => {
          if (s.artist && s.artist !== '未知歌手') {
            const parts = s.artist.split(/[\/,、&]/).map(a => a.trim()).filter(Boolean);
            parts.forEach(a => {
              if (userListensEnglish || /[\u4e00-\u9fa5]/.test(a)) {
                artistScores[a] = (artistScores[a] || 0) + 2;
              }
            });
          }
        });
      });

      // 统计搜索历史
      (searchHistory || []).forEach(kw => {
        const trimmed = (kw || '').trim();
        if (trimmed.length >= 2 && trimmed.length <= 20) {
          if (userListensEnglish || /[\u4e00-\u9fa5]/.test(trimmed)) {
            searchCandidates.push(trimmed);
            if (artistScores[trimmed] !== undefined) {
              artistScores[trimmed] += 4;
            }
          }
        }
      });

      // 按偏好权重降序排列喜爱歌手
      const preferredArtists = Object.keys(artistScores).sort((a, b) => artistScores[b] - artistScores[a]);

      // 2. 智能种子生成（严禁单一歌手扎堆，选出 6 个完全不同的种子）
      // 优先：从用户喜爱的歌手中随机抽取至多 6 位完全不同的歌手（绝不重复）
      if (preferredArtists.length > 0) {
        const topPool = preferredArtists.slice(0, 16).sort(() => 0.5 - Math.random());
        for (const art of topPool) {
          if (selectedSeeds.length >= 8) break;
          const low = art.toLowerCase().trim();
          if (!usedSeedKeys.has(low)) {
            usedSeedKeys.add(low);
            selectedSeeds.push({
              keyword: art,
              reason: `源自常听 - ${art}`
            });
          }
        }
      }

      // 补充：检查搜索历史中的关键词
      if (selectedSeeds.length < 8 && searchCandidates.length > 0) {
        const shuffledSearch = [...searchCandidates].sort(() => 0.5 - Math.random());
        for (const kw of shuffledSearch) {
          if (selectedSeeds.length >= 8) break;
          const low = kw.toLowerCase().trim();
          if (!usedSeedKeys.has(low)) {
            usedSeedKeys.add(low);
            selectedSeeds.push({
              keyword: kw,
              reason: '根据搜索偏好'
            });
          }
        }
      }

      // 冷启动兜底：若偏好数据不足 6 个，根据用户是否收听英文歌动态选择对应流派的歌手池
      const DIVERSE_FALLBACK_ARTISTS = userListensEnglish
        ? [
            '周杰伦', 'Taylor Swift', '林俊杰', 'Ed Sheeran', '毛不易',
            'Coldplay', '陈奕迅', 'Adele', '薛之谦', 'Billie Eilish',
            '王菲', 'Maroon 5', '许嵩', 'OneRepublic', '李健',
            'Michael Jackson', '朴树', 'Bruno Mars', '胡夏', 'Post Malone',
            '李荣浩', 'Avril Lavigne', '邓紫棋', 'Katy Perry', '汪苏泷'
          ]
        : [
            '周杰伦', '许嵩', '陈奕迅', '林俊杰', '薛之谦', '毛不易',
            '王菲', '李健', '朴树', '胡夏', '张学友', '刘若英', '邓紫棋',
            '汪苏泷', '郁可唯', '李荣浩', '房东的猫', '蔡健雅', '郭顶',
            '梁静茹', '孙燕姿', '张惠妹', '陶喆', '莫文蔚', '赵雷', '许巍'
          ];

      const shuffledFallbacks = [...DIVERSE_FALLBACK_ARTISTS].sort(() => 0.5 - Math.random());
      for (const fbArt of shuffledFallbacks) {
        if (selectedSeeds.length >= 8) break;
        if (window.lingxiTaste && lingxiTaste.isBlocked && lingxiTaste.isBlocked(fbArt)) continue;
        const low = fbArt.toLowerCase().trim();
        if (!usedSeedKeys.has(low)) {
          usedSeedKeys.add(low);
          selectedSeeds.push({
            keyword: fbArt,
            reason: `精选推荐 - ${fbArt}`
          });
        }
      }
    }

    currentDiscoverSeeds = selectedSeeds.map(s => s.keyword);

    // 3. 并行拉取线上曲目（随机翻页保证每次刷新换一批，单路 4.5s 超时防慢节点拖死整批）
    const randomPage = Math.floor(Math.random() * 3) + 1;
    const searchPromises = selectedSeeds.map(s => Promise.race([
      requestOnlineSearch(s.keyword, 30, randomPage, true).catch(() => []),
      new Promise(resolve => setTimeout(() => resolve([]), 4500))
    ]));
    const resultsLists = await Promise.all(searchPromises);
    if (mySeq !== discoverRefreshSeq) return;

    // 4. 构建排重与合并歌曲池
    // 本地曲库歌曲核心标题库（绝不向用户推荐本地已有曲目）
    const localBaseTitles = new Set(
      (ALL_LIBRARY_SONGS || []).map(s => extractSongBaseKey(s.title || s.name || ''))
    );

    const merged = [];
    const seenOnlineIds = new Set();
    const seenBaseSongTitles = new Set();
    const artistSongCount = {};
    const seedSongCount = {};

    const maxLen = Math.max(...resultsLists.map(list => (Array.isArray(list) ? list.length : 0)));

    for (let i = 0; i < maxLen; i++) {
      for (let sIdx = 0; sIdx < selectedSeeds.length; sIdx++) {
        // 单个种子最多贡献 6 首歌曲，保障不同偏好歌手均衡呈现
        if ((seedSongCount[sIdx] || 0) >= 6) {
          continue;
        }

        const list = resultsLists[sIdx];
        if (list && list[i]) {
          const song = list[i];
          const rawTitle = song.name || song.title || '';
          const baseTitleKey = extractSongBaseKey(rawTitle);
          const rawArtist = (song.artist || '未知').trim();
          const artists = rawArtist.split(/[\/,、&]/).map(a => a.trim().toLowerCase()).filter(Boolean);
          const songKey = `${song.source || ''}_${song.url_id || song.id}`;

          // 核心拦截 1：歌名去重，严禁同一首歌（包括翻唱、版本、同名曲）出现第二次！
          if (!baseTitleKey || seenBaseSongTitles.has(baseTitleKey) || localBaseTitles.has(baseTitleKey)) {
            continue;
          }

          // 核心拦截 2：单个歌手在整份推荐中最多出现 2 首歌
          const exceedsLimit = artists.some(a => (artistSongCount[a] || 0) >= 2);
          if (exceedsLimit) {
            continue;
          }

          if (!seenOnlineIds.has(songKey) && isQualityMusic(song, userListensEnglish)) {
            seenOnlineIds.add(songKey);
            seenBaseSongTitles.add(baseTitleKey);
            seedSongCount[sIdx] = (seedSongCount[sIdx] || 0) + 1;
            artists.forEach(a => {
              artistSongCount[a] = (artistSongCount[a] || 0) + 1;
            });
            song.reason = (selectedSeeds[sIdx].reason || '精选推荐').replace(/[\u00b7]/g, '-');
            merged.push(song);
          }
        }
      }
      if (merged.length >= 48) break;
    }

    // 若依然不足 36 首，循环使用优质词汇连续补充直至填满 18 首
    if (merged.length < 36) {
      const fallbackKws = userListensEnglish
        ? ['经典流行', '热门金曲', '悠扬旋律', '宝藏好歌', '流行榜单', '独立音乐', '深夜电台', '通勤歌单', '治愈系', '欧美经典']
        : ['流行金曲', '经典华语', '深情好歌', '温柔情歌', '清欢民谣', '华语金曲', '怀旧老歌', '温柔女声', '安静午后', '粤语经典'];
      // 兜底补歌单独设总预算，避免极端网络下把刷新拖到十几秒（用户会以为卡死）
      const fallbackDeadline = Date.now() + 3600;
      for (const fbKw of fallbackKws) {
        if (merged.length >= 36) break;
        if (Date.now() > fallbackDeadline) break;
        let fallbackList = [];
        try {
          fallbackList = await Promise.race([
            requestOnlineSearch(fbKw, 25, Math.floor(Math.random() * 3) + 1, true),
            new Promise(resolve => setTimeout(() => resolve([]), Math.max(700, fallbackDeadline - Date.now())))
          ]);
        } catch (e) {
          fallbackList = [];
        }
        if (Array.isArray(fallbackList)) {
          for (const fbSong of fallbackList) {
            const rawTitle = fbSong.name || fbSong.title || '';
            const baseTitleKey = extractSongBaseKey(rawTitle);
            const rawArtist = (fbSong.artist || '未知').trim();
            const artists = rawArtist.split(/[\/,、&]/).map(a => a.trim().toLowerCase()).filter(Boolean);
            const songKey = `${fbSong.source || ''}_${fbSong.url_id || fbSong.id}`;

            if (!baseTitleKey || seenBaseSongTitles.has(baseTitleKey) || localBaseTitles.has(baseTitleKey)) {
              continue;
            }

            const exceedsLimit = artists.some(a => (artistSongCount[a] || 0) >= 3);
            if (exceedsLimit) continue;

            if (!seenOnlineIds.has(songKey) && isQualityMusic(fbSong, userListensEnglish)) {
              seenOnlineIds.add(songKey);
              seenBaseSongTitles.add(baseTitleKey);
              artists.forEach(a => {
                artistSongCount[a] = (artistSongCount[a] || 0) + 1;
              });
              const template = DISCOVER_NOTE_TEMPLATES[(merged.length) % DISCOVER_NOTE_TEMPLATES.length];
              fbSong.reason = template.replace(/[\u00b7]/g, '-');
              merged.push(fbSong);
            }
            if (merged.length >= 48) break;
          }
        }
      }
    }

    // 极端离线或网络抖动（刚启动就被限流）时兜底补齐，避免首屏只剩两三首
    if (merged.length < DISCOVER_INITIAL_BATCH && Array.isArray(DIVERSE_INITIAL_SONG_POOL) && DIVERSE_INITIAL_SONG_POOL.length > 0) {
      const padUsed = new Set(merged.map(s => extractSongBaseKey(s.name || s.title || '')).filter(Boolean));
      const localShuffled = [...DIVERSE_INITIAL_SONG_POOL].sort(() => 0.5 - Math.random());
      for (const padSong of localShuffled) {
        if (merged.length >= DISCOVER_INITIAL_BATCH) break;
        const padKey = extractSongBaseKey(padSong.name || padSong.title || '');
        if (padKey && padUsed.has(padKey)) continue;
        if (padKey) padUsed.add(padKey);
        merged.push(Object.assign({}, padSong, { reason: '为你补充的常听口味' }));
      }
    }

    // 5. 个性排序后再切分首屏与缓冲池，不让「种子轮询顺序」直接决定用户看到什么
    const ordered = rerankDiscoverSongs(merged, { limit: merged.length, perArtistCap: 2 });
    const initialSongs = ordered.slice(0, DISCOVER_INITIAL_BATCH);
    discoverPrefetchPool = ordered.slice(DISCOVER_INITIAL_BATCH);
    if (window.lingxiTaste && lingxiTaste.bumpExposure) {
      lingxiTaste.bumpExposure(initialSongs);
    }

    currentDiscoverSections = [
      {
        title: '根据你喜爱的歌曲推荐',
        songs: initialSongs
      }
    ];

    // 同步展平为扁平数组供查找与播放
    currentDiscoverSongs = [];
    currentDiscoverSections.forEach((sec, secIdx) => {
      sec.songs.forEach(song => {
        song._globalIdx = currentDiscoverSongs.length;
        song._secIdx = secIdx;
        currentDiscoverSongs.push(song);
      });
    });

    // 写入会话渠道缓存，同会话切回已加载渠道时可 0ms 瞬切
    discoverCategoryCache[activeCatKey] = {
      type: 'personalized',
      sections: currentDiscoverSections.map(sec => ({
        title: sec.title,
        songs: sec.songs.slice()
      })),
      songs: currentDiscoverSongs.slice(),
      prefetchPool: discoverPrefetchPool.slice()
    };

    // 渲染后再补一轮（缓存命中即时返回，未命中的才发请求），确保极端网络下也能回填封面
    hydrateNeteaseSongCovers(currentDiscoverSongs, { timeout: 3200 }).then(() => {
      if (mySeq === discoverRefreshSeq) patchDiscoverRenderedCovers(currentDiscoverSongs);
    }).catch(() => {});
    // 同步在后台预热缓冲池，确保下滑一路丝滑
    if (discoverPrefetchPool.length < 20) {
      prefetchDiscoverPoolInBackground();
    }

    // 6. 更新顶部黑胶唱片的随机推荐曲目流，并自动滚动回第一张唱片
    const freshTop = [...currentDiscoverSongs].sort(() => 0.5 - Math.random()).slice(0, 10);
    topRecommendedTracks = freshTop;
    activeTopTrackIndex = 0;
    renderVinylDiscs();
    if (typeof scrollVinylToTrack === 'function') {
      scrollVinylToTrack(0, false);
    } else {
      updateFixedRadioCardUI();
    }

    if (showToast) {
      const elapsed = Date.now() - startTs;
      if (elapsed < 320) {
        await new Promise(resolve => setTimeout(resolve, 320 - elapsed));
      }
    }

    if (mySeq !== discoverRefreshSeq) return;
    renderDiscoverPane();

    // 刷新后回到顶部：用户若停在旧内容中间，新歌换掉了也看不见，会误以为「没反应」
    const discoverPane = document.getElementById('paneDiscover');
    const discoverVisible = (typeof currentHomeTab === 'undefined') || currentHomeTab === 'discover';
    if (discoverPane && discoverVisible && discoverPane.scrollTop > 0) {
      if (typeof discoverPane.scrollTo === 'function') {
        discoverPane.scrollTo({ top: 0, behavior: 'auto' });
      } else {
        discoverPane.scrollTop = 0;
      }
    }
  } catch (err) {
    if (mySeq !== discoverRefreshSeq) return;
    console.warn('推荐生成异常:', err);
  } finally {
    clearTimeout(loadingWatchdog);
    if (mySeq === discoverRefreshSeq) {
      isDiscoverLoading = false;
      document.querySelectorAll('#discoverRefreshBatchBtn.is-loading, #discoverSectionsContainer .discover-refresh-batch-btn.is-loading').forEach(btn => {
        btn.classList.remove('is-loading');
        const lbl = btn.querySelector('.discover-refresh-label');
        if (lbl) lbl.textContent = '换一批';
      });
      document.querySelectorAll('#discoverSectionsContainer .discover-song-list.is-refreshing').forEach(el => {
        el.classList.remove('is-refreshing');
      });
    }
  }
}

function formatCompactDiscoverTag(reason, idx) {
  const variedBadges = ['灵犀心选', '宝藏佳作', 'SQ无损', '常听推荐', '清欢慢调', '十万红心'];
  const raw = String(reason || '').replace(/[\u00b7\/]/g, '-').trim();
  const dashIdx = raw.indexOf(' - ');
  const concise = dashIdx > 0 ? raw.slice(0, dashIdx).trim() : raw;
  if (!concise || concise === '根据搜索偏好' || concise === '精选推荐') {
    return variedBadges[idx % variedBadges.length];
  }
  return concise.length > 7 ? concise.slice(0, 7) : concise;
}

function isDiscoverSongFavorited(song) {
  if (!song || typeof ALL_LIBRARY_SONGS === 'undefined') return false;
  const sTitle = song.name || song.title || '';
  const sArtist = song.artist || '';
  return ALL_LIBRARY_SONGS.some(s =>
    s && s.isFav && (
      s.id === 'online_' + song.id ||
      String(s.onlineId) === String(song.url_id || song.id) ||
      (sTitle && s.title === sTitle && s.artist === sArtist)
    )
  );
}

function formatDiscoverReasonLine(song, idx) {
  const subPhrases = [
    '旋律温柔入耳',
    '值得单曲循环',
    '越听越有味道',
    '治愈你的日常',
    '触动心弦之作',
    '伴你静享时光'
  ];
  const raw = String((song && song.reason) || '').replace(/[\u00b7\/]/g, '-').trim();
  const phrase = subPhrases[idx % subPhrases.length];
  if (!raw || raw === '根据搜索偏好' || raw === '精选推荐') {
    const tag = DISCOVER_NOTE_TEMPLATES[idx % DISCOVER_NOTE_TEMPLATES.length] || '灵犀心选';
    return `${tag} - ${phrase}`;
  }
  if (raw.includes('-')) return raw;
  return `${raw} - ${phrase}`;
}

function buildDiscoverSectionPlayPillHtml(secIdx) {
  return `
    <button class="discover-section-play-pill ripple-btn" onclick="event.stopPropagation(); playDiscoverSection(${secIdx})" title="播放全部">
      <svg viewBox="0 0 24 24"><path d="M7.5 6.2c0-.9.98-1.46 1.76-.98l9.4 5.8c.72.44.72 1.52 0 1.96l-9.4 5.8c-.78.48-1.76-.08-1.76-.98V6.2z"/></svg>
    </button>
  `;
}

function buildDiscoverSpotlightSectionHtml(sec, secIdx, curPlayingSong) {
  const cards = [];
  for (let i = 0; i < sec.songs.length; i += 3) {
    cards.push(sec.songs.slice(i, i + 3));
  }
  const hasMulti = cards.length > 1;
  const subPrompts = [
    '一起拥抱好音乐',
    '为你甄选的动听旋律'
  ];

  return `
    <div class="discover-section-block">
      <div class="discover-section-header">
        <div class="discover-section-title-wrap" onclick="playDiscoverSection(${secIdx})">
          <span class="discover-section-title">${escapeHtml(sec.title)}</span>
          ${buildDiscoverSectionPlayPillHtml(secIdx)}
        </div>
      </div>
      <div class="discover-spotlight-scroll ${hasMulti ? 'has-multi' : ''}">
        ${cards.map((chunkSongs, cardIdx) => {
          const leadSong = chunkSongs.find(s => s && (s.cover || s.pic)) || chunkSongs[0];
          const leadFullCover = normalizeHighResCoverUrl((leadSong && (leadSong.cover || leadSong.pic)) || '');
          const leadCover = resolveThumbCoverUrl(leadFullCover, 420) || buildCoverFallbackUrl(leadSong);
          const leadCoverFallback = buildCoverFallbackUrl(leadSong);
          const genreTag = typeof extractGenreTagForSection === 'function'
            ? extractGenreTagForSection(chunkSongs, cardIdx === 0 ? [] : [extractGenreTagForSection(cards[0], [])])
            : '精选';
          const leadGlobalIdx = leadSong ? leadSong._globalIdx : 0;
          const subText = cardIdx === 0
            ? `一起拥抱${genreTag}好时光`
            : subPrompts[cardIdx % subPrompts.length];

          return `
            <div class="discover-spotlight-card">
              <div class="discover-spotlight-cover-wrap" onclick="playDiscoverTrack(${leadGlobalIdx})">
                ${leadCover ? `
                  <img src="${leadCover}" class="discover-spotlight-cover" alt="cover" loading="lazy" decoding="async" data-cover-stage="0" data-cover-origin="${escapeHtml(leadFullCover || leadCover)}" data-cover-fb="${escapeHtml(leadCoverFallback)}" onerror="handleCoverImgFallback(this)">
                ` : ''}
                <div style="display:${leadCover ? 'none' : 'flex'}; width:100%; height:100%; align-items:center; justify-content:center; color:var(--ink-light); background:var(--claude-pill-bg);">
                  <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
                </div>
              </div>
              <div class="discover-spotlight-body">
                <div class="discover-spotlight-head" onclick="playDiscoverTrack(${leadGlobalIdx})">
                  <div class="discover-spotlight-tag">${escapeHtml(genreTag)}</div>
                  <div class="discover-spotlight-sub">${escapeHtml(subText)}</div>
                </div>
                <div class="discover-spotlight-songs">
                  ${chunkSongs.map(song => {
                    const globalIdx = song._globalIdx;
                    const isCurSong = curPlayingSong &&
                      (curPlayingSong.id === 'online_' + song.id || (curPlayingSong.title === song.name && curPlayingSong.artist === song.artist));
                    return `
                      <div class="discover-spotlight-song ${isCurSong ? 'playing' : ''}" data-song-id="${song.id}" onclick="playDiscoverTrack(${globalIdx})">
                        <div class="discover-spotlight-song-title">${escapeHtml(formatCleanTitle(song.name || song.title))}</div>
                        <div class="discover-spotlight-song-artist">${escapeHtml(formatCleanArtist(song.artist))}</div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function buildDiscoverSongRowHtml(song, curPlayingSong) {
  const globalIdx = song._globalIdx;
  const isCurSong = curPlayingSong &&
    (curPlayingSong.id === 'online_' + song.id || (curPlayingSong.title === song.name && curPlayingSong.artist === song.artist));
  const coverFullUrl = normalizeHighResCoverUrl(song.cover || song.pic || '');
  const coverUrl = resolveThumbCoverUrl(coverFullUrl, 200) || buildCoverFallbackUrl(song);
  const coverFallback = buildCoverFallbackUrl(song);
  const isFav = isDiscoverSongFavorited(song);

  return `
    <div class="discover-card-row ${isCurSong ? 'playing' : ''} ${isCurSong && !isPlaying ? 'is-paused' : ''}" data-song-id="${song.id}" onclick="playDiscoverTrack(${globalIdx})">
      <div class="discover-card-cover-wrap">
        ${coverUrl ? `
          <img src="${coverUrl}" class="discover-card-cover" alt="cover" loading="lazy" decoding="async" data-cover-stage="0" data-cover-origin="${escapeHtml(coverFullUrl || coverUrl)}" data-cover-fb="${escapeHtml(coverFallback)}" onerror="handleCoverImgFallback(this)">
        ` : ''}
        <div style="display:${coverUrl ? 'none' : 'flex'}; width:100%; height:100%; align-items:center; justify-content:center; color:var(--ink-light); background:var(--claude-pill-bg);">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
        </div>
        ${isCurSong ? `
          <div class="playing-bars ${!isPlaying ? 'paused' : ''}" style="z-index:4;"><div class="bar"></div><div class="bar"></div><div class="bar"></div></div>
        ` : ''}
      </div>
      <div class="discover-card-info">
        <div class="discover-card-title">${escapeHtml(formatCleanTitle(song.name || song.title))}</div>
        <div class="discover-card-meta">
          <span class="discover-card-artist">${escapeHtml(formatCleanArtist(song.artist))}</span>
        </div>
      </div>
      <div class="discover-card-play-btn discover-card-fav ${isFav ? 'active' : ''}" onclick="event.stopPropagation(); toggleDiscoverSongFav(${globalIdx})" title="${isFav ? '已收藏' : '收藏'}">
        <svg class="discover-song-heart" viewBox="0 0 24 24" fill="${isFav ? 'currentColor' : 'none'}"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
      </div>
    </div>
  `;
}

function buildDiscoverSectionHtml(sec, secIdx, curPlayingSong) {
  if (!sec || !sec.songs || sec.songs.length === 0) return '';
  if (secIdx === 0) {
    const pinnedTitle = document.getElementById('discoverPinnedTitle');
    if (pinnedTitle) {
      pinnedTitle.textContent = '每日推荐';
    }
    return `
      <div class="discover-section-block">
        <div class="discover-song-list">
          ${sec.songs.map((song) => buildDiscoverSongRowHtml(song, curPlayingSong)).join('')}
        </div>
      </div>
    `;
  }
  return `
    <div class="discover-section-block">
      <div class="discover-page-header">
        <div class="discover-page-title-wrap" onclick="playDiscoverSection(${secIdx})">
          <h1 class="discover-page-title">${escapeHtml(sec.title)}</h1>
          ${buildDiscoverSectionPlayPillHtml(secIdx)}
        </div>
        <button type="button" class="discover-section-text-action discover-refresh-batch-btn ripple-btn" onclick="refreshRecommendations(true, this)"><span class="discover-refresh-spinner" aria-hidden="true"></span><span class="discover-refresh-label">换一批</span></button>
      </div>
      <div class="discover-song-list">
        ${sec.songs.map((song) => buildDiscoverSongRowHtml(song, curPlayingSong)).join('')}
      </div>
    </div>
  `;
}

let discoverPrefetchPool = [];
let isDiscoverPrefetching = false;
let discoverPrefetchPromise = null;
let isDiscoverLoadingMore = false;
let discoverLoadMoreExhaustedAt = 0;
let discoverLoadMoreEmptyRounds = 0;
const DISCOVER_MORE_KEYWORDS = [
  '周杰伦', '林俊杰', '陈奕迅', '陶喆', '王菲', '邓紫棋', '薛之谦',
  '毛不易', '许嵩', '李荣浩', '方大同', '孙燕姿', '梁静茹', '林宥嘉',
  '郭顶', '朴树', '赵雷', '李健', '许巍', '告五人', '五月天', '蔡健雅'
];

function patchDiscoverRenderedCovers(songs) {
  if (!Array.isArray(songs) || songs.length === 0) return;
  const listEl = document.querySelector('#discoverSectionsContainer .discover-song-list');
  if (!listEl) return;
  songs.forEach(song => {
    const coverFullUrl = normalizeHighResCoverUrl(song.cover || song.pic || '');
    if (!coverFullUrl) return;
    const coverUrl = resolveThumbCoverUrl(coverFullUrl, 200);
    const row = listEl.querySelector(`.discover-card-row[data-song-id="${song.id}"]`);
    if (!row) return;
    const wrap = row.querySelector('.discover-card-cover-wrap');
    if (!wrap) return;
    let img = wrap.querySelector('img.discover-card-cover');
    if (img) {
      if ((img.getAttribute('src') || '') !== coverUrl) {
        img.src = coverUrl;
      }
      resetCoverImgState(img, coverFullUrl);
      if (img.nextElementSibling) img.nextElementSibling.style.display = 'none';
    } else {
      img = document.createElement('img');
      img.src = coverUrl;
      img.className = 'discover-card-cover';
      img.alt = 'cover';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.onerror = function() { handleCoverImgFallback(this); };
      resetCoverImgState(img, coverFullUrl);
      wrap.insertBefore(img, wrap.firstChild);
      if (img.nextElementSibling) img.nextElementSibling.style.display = 'none';
    }
  });
}

/* 追加流种子：优先用真实听歌画像里「还没出现过」的歌手，再补风格词做多样性，
   绝不固定两三个关键词，否则每批追加都是同一位歌手的歌。 */
function buildDiscoverAppendSeeds(need) {
  const activeCat = getDiscoverCategoryDef();
  if (activeCat.key !== 'all' && Array.isArray(activeCat.keywords) && activeCat.keywords.length > 0) {
    return activeCat.keywords.slice().sort(() => 0.5 - Math.random()).slice(0, Math.max(2, need));
  }

  const userEn = (typeof checkUserListensToEnglish === 'function') ? checkUserListensToEnglish() : false;
  const picked = [];
  const used = new Set();
  const add = (raw) => {
    const kw = String(raw || '').trim();
    if (!kw || kw.length > 20) return false;
    const key = kw.toLowerCase();
    if (used.has(key)) return false;
    used.add(key);
    picked.push(kw);
    return true;
  };

  // 已经出现在推荐流（含缓冲池）里的歌手，当作「老面孔」，排序时沉到最后
  const usedArtists = new Set();
  const collect = (list) => {
    (list || []).forEach(s => {
      discoverArtistKeys(s && s.artist).forEach(k => usedArtists.add(k));
    });
  };
  collect(currentDiscoverSongs);
  collect(discoverPrefetchPool);

  let taste = [];
  try {
    taste = (typeof buildSquareTasteArtists === 'function') ? buildSquareTasteArtists() : [];
  } catch (e) {
    taste = [];
  }
  const shuffledTaste = taste.slice(0, 24).sort(() => 0.5 - Math.random());
  const freshTaste = shuffledTaste.filter(a => !usedArtists.has(String(a).toLowerCase()));
  const staleTaste = shuffledTaste.filter(a => usedArtists.has(String(a).toLowerCase()));

  const artistQuota = Math.max(2, need - 2);
  for (const artist of freshTaste.concat(staleTaste)) {
    if (picked.length >= artistQuota) break;
    if (window.lingxiTaste && lingxiTaste.isBlocked && lingxiTaste.isBlocked(artist)) continue;
    add(artist);
  }
  if (picked.length < artistQuota) {
    const coldPool = DISCOVER_MORE_KEYWORDS.slice().sort(() => 0.5 - Math.random());
    for (const artist of coldPool) {
      if (picked.length >= artistQuota) break;
      if (window.lingxiTaste && lingxiTaste.isBlocked && lingxiTaste.isBlocked(artist)) continue;
      add(artist);
    }
  }

  const moodPool = (userEn
    ? ['欧美流行', 'R&B', '轻电子', '民谣', '独立摇滚']
    : ['华语流行', '民谣', '治愈', '轻音乐', '粤语经典']
  ).slice().sort(() => 0.5 - Math.random());
  for (const mood of moodPool) {
    if (picked.length >= need) break;
    add(mood);
  }
  return picked;
}

/* 单个歌手在整条推荐流里的上限，以及单批里的上限 */
const DISCOVER_FLOW_ARTIST_LIMIT = 4;
const DISCOVER_BATCH_ARTIST_CAP = 2;

function discoverArtistKeys(raw) {
  return String(raw || '')
    .split(/[\/,、&]/)
    // 去掉 ♚ . 中点 之类装饰字符：「周杰伦♚」和「周杰伦」要算同一个人，否则配额形同虚设
    .map(a => a.replace(/[^\u4e00-\u9fa5a-z0-9]/gi, '').toLowerCase())
    .filter(Boolean);
}

/* 把「每个种子各自挑好的候选」按轮次交错成一条列表：
   第一轮每个种子各出 1 首，第二轮再各出 1 首……同时限制单批同一歌手的数量，
   追加出来的顺序就是「甲、乙、丙、丁、甲、乙……」而不是整屏同一个人。 */
function interleaveDiscoverCandidates(perSeed, batchCap, counter) {
  const cap = Number(batchCap) || DISCOVER_BATCH_ARTIST_CAP;
  const maxRounds = (perSeed || []).reduce((m, list) => Math.max(m, Array.isArray(list) ? list.length : 0), 0);
  const added = [];
  const batchArtistCount = counter || {};
  for (let round = 0; round < maxRounds; round++) {
    for (const list of perSeed) {
      const song = list && list[round];
      if (!song) continue;
      const keys = discoverArtistKeys(song.artist);
      if (keys.some(k => (batchArtistCount[k] || 0) >= cap)) continue;
      keys.forEach(k => { batchArtistCount[k] = (batchArtistCount[k] || 0) + 1; });
      added.push(song);
    }
  }
  return added;
}

/* 单批目标首数：不够就再补一轮种子，避免每次上滑只蹦出三四首 */
const DISCOVER_APPEND_BATCH_TARGET = 24;
const DISCOVER_APPEND_SEED_QUOTA = 4;

/* 上滑轮换关键词：同一批种子反复取会全是已看过的歌，每轮补几个新口味词保证能刷出新歌 */
const DISCOVER_ROTATE_KEYWORDS = [
  '华语流行', '经典老歌', '粤语经典', '民谣', '摇滚', '爵士', '电子', '纯音乐',
  '轻音乐', 'R&B', '说唱', '国风', '二次元', '影视原声', '钢琴', '吉他',
  '治愈', '深夜电台', '通勤', '怀旧', '90年代', '00年代', '网络热歌', '小众宝藏',
  '温柔女声', '磁性男声', '合唱', 'Live现场', '经典翻唱', '宝藏歌手'
];
let discoverRotateCursor = 0;

async function prefetchDiscoverPoolInBackground() {
  // 榜单模式是有限集合，任何入口都不允许往榜单缓冲池里灌推荐歌
  if (isDiscoverChartMode(getDiscoverCategoryDef())) return discoverPrefetchPromise || Promise.resolve();
  // 已有预取在跑时复用同一个 Promise：上滑加载能真正等到结果落地，
  // 而不是拿到一个立刻 resolve 的空任务、池子还是空、屏幕毫无反应
  if (discoverPrefetchPromise) return discoverPrefetchPromise;
  if (discoverPrefetchPool.length >= 72) return;

  isDiscoverPrefetching = true;
  const startCatKey = getDiscoverCategoryDef().key;
  const startCatDef = getDiscoverCategoryDef(startCatKey);
  discoverPrefetchPromise = (async () => {
    const userListensEnglish = startCatDef.allowEnglish || checkUserListensToEnglish();
    const artistKeys = discoverArtistKeys;

    const seenIds = new Set([
      ...(currentDiscoverSongs || []).map(s => String(s.url_id || s.id || '')),
      ...discoverPrefetchPool.map(s => String(s.url_id || s.id || ''))
    ]);
    const seenBase = new Set([
      ...(currentDiscoverSongs || []).map(s => extractSongBaseKey(s.name || s.title || '')),
      ...discoverPrefetchPool.map(s => extractSongBaseKey(s.name || s.title || '')),
      ...(ALL_LIBRARY_SONGS || []).map(s => extractSongBaseKey(s.title || s.name || ''))
    ]);

    // 整条流（首屏 + 池子）的歌手出现次数，用于全局配额，避免越刷越是那几个人
    const artistCount = {};
    const bumpArtist = (raw) => artistKeys(raw).forEach(k => { artistCount[k] = (artistCount[k] || 0) + 1; });
    (currentDiscoverSongs || []).forEach(s => bumpArtist(s && s.artist));
    discoverPrefetchPool.forEach(s => bumpArtist(s && s.artist));

    const added = [];
    const batchArtistCount = {};
    const deadline = Date.now() + 6800;

    // 最多补三轮：第一轮 6 个种子，之后 4 个，凑够一批就收手
    for (let pass = 0; pass < 4; pass++) {
      if (added.length >= DISCOVER_APPEND_BATCH_TARGET) break;
      if (pass > 0 && Date.now() > deadline) break;
      const baseSeeds = buildDiscoverAppendSeeds(pass === 0 ? 8 : 5);
      const seeds = baseSeeds.slice();
      for (let rk = 0; rk < 3; rk++) {
        const kw = DISCOVER_ROTATE_KEYWORDS[discoverRotateCursor % DISCOVER_ROTATE_KEYWORDS.length];
        discoverRotateCursor++;
        if (seeds.indexOf(kw) === -1) seeds.push(kw);
      }
      if (seeds.length === 0) break;
      const randomPage = Math.floor(Math.random() * 4) + 1;
      const lists = await Promise.all(seeds.map(kw => Promise.race([
        requestOnlineSearch(kw, 20, randomPage, true).catch(() => []),
        new Promise(resolve => setTimeout(() => resolve([]), 3400))
      ])));

      // 每个种子各自先挑几首（同一种子的结果本来就高度集中在同一位歌手）
      const perSeed = lists.map(list => {
        const picked = [];
        if (!Array.isArray(list)) return picked;
        for (const item of list) {
          if (picked.length >= DISCOVER_APPEND_SEED_QUOTA) break;
          const key = String(item.url_id || item.id || '');
          const base = extractSongBaseKey(item.name || item.title || '');
          if (!key || !base || seenIds.has(key) || seenBase.has(base)) continue;
          if (!isQualityMusic(item, userListensEnglish)) continue;
          const keys = artistKeys(item.artist);
          if (keys.some(k => (artistCount[k] || 0) >= DISCOVER_FLOW_ARTIST_LIMIT)) continue;
          seenIds.add(key);
          seenBase.add(base);
          bumpArtist(item.artist);
          picked.push(item);
        }
        return picked;
      });

      // 交错后按同一份歌手计数累加，跨轮也不会出现同一个人扎堆
      added.push(...interleaveDiscoverCandidates(perSeed, DISCOVER_BATCH_ARTIST_CAP, batchArtistCount));
    }

    if (added.length > 0 && getDiscoverCategoryDef().key === startCatKey) {
      // 追加流同样过一遍口味排序与曝光记账，保证上滑出来的歌和首屏是同一套标准
      const orderedAppend = rerankDiscoverSongs(added, { limit: added.length, perArtistCap: DISCOVER_BATCH_ARTIST_CAP });
      if (window.lingxiTaste && lingxiTaste.bumpExposure) {
        lingxiTaste.bumpExposure(orderedAppend);
      }
      discoverPrefetchPool.push(...orderedAppend);
      batchFillNetEaseCovers(orderedAppend).catch(() => {});
    }
  })().catch(err => {
    console.warn('发现页后台预取异常:', err);
  }).then(() => {
    isDiscoverPrefetching = false;
    discoverPrefetchPromise = null;
  });

  return discoverPrefetchPromise;
}

function appendDiscoverBatchToDom(batch) {
  if (!batch || batch.length === 0) return;
  const listEl = document.querySelector('#discoverSectionsContainer .discover-song-list');
  if (!listEl) return;
  const curPlayingSong = currentPlaybackQueue[currentIndex];
  const appendedHtml = [];
  batch.forEach(song => {
    song._globalIdx = currentDiscoverSongs.length;
    song._secIdx = 0;
    currentDiscoverSongs.push(song);
    appendedHtml.push(buildDiscoverSongRowHtml(song, curPlayingSong));
  });
  listEl.insertAdjacentHTML('beforeend', appendedHtml.join(''));
  const neteaseBatch = batch.filter(s => s && (!s.source || s.source === 'netease'));
  if (neteaseBatch.length > 0 && typeof hydrateNeteaseSongCovers === 'function') {
    hydrateNeteaseSongCovers(neteaseBatch, { timeout: 3200 }).then(() => patchDiscoverRenderedCovers(neteaseBatch)).catch(() => {});
  }
}

/* 从缓冲池取一批：顺手过滤已被拉黑的歌手，拉黑后不会再从上滑流里冒出来 */
function takeFromDiscoverPrefetchPool(count) {
  const picked = [];
  const target = Math.max(1, Number(count) || 18);
  while (discoverPrefetchPool.length > 0 && picked.length < target) {
    const song = discoverPrefetchPool.shift();
    if (!song) continue;
    if (discoverSongIsBlocked(song)) continue;
    picked.push(song);
  }
  return picked;
}

async function loadMoreDiscoverSongs() {
  if (isDiscoverLoadingMore || isDiscoverLoading) return;
  if (!currentDiscoverSongs || currentDiscoverSongs.length === 0) return;

  // 榜单模式：只从缓冲池消费榜单剩余曲目，耗尽即到底，绝不触发无限推荐预取
  const activeCategory = getDiscoverCategoryDef();
  if (isDiscoverChartMode(activeCategory)) {
    loadMoreDiscoverChartSongs(activeCategory);
    return;
  }

  const maxDiscoverLen = DISCOVER_MAX_LEN;
  if (currentDiscoverSongs.length >= maxDiscoverLen) {
    setDiscoverLoadMoreFooterState('exhausted');
    return;
  }
  // 连续两轮都没拉到新歌时先冷静一段时间，避免用户反复上滑把接口打爆
  if (discoverLoadMoreExhaustedAt && Date.now() - discoverLoadMoreExhaustedAt < 12000) return;

  // 优先从内存缓冲池 0ms 秒出，全程无 loading 打断
  if (discoverPrefetchPool.length > 0) {
    const batch = takeFromDiscoverPrefetchPool(18);
    if (batch.length === 0) {
      prefetchDiscoverPoolInBackground();
      return;
    }
    appendDiscoverBatchToDom(batch);
    if (discoverPrefetchPool.length < 30) {
      prefetchDiscoverPoolInBackground();
    }
    return;
  }

  // 缓冲池空了：立刻亮起底部加载提示，并真正等待这一批网络结果落地
  isDiscoverLoadingMore = true;
  setDiscoverLoadMoreFooterState('loading');

  try {
    await prefetchDiscoverPoolInBackground();
    if (discoverPrefetchPool.length > 0) {
      const batch = takeFromDiscoverPrefetchPool(18);
      appendDiscoverBatchToDom(batch);
      discoverLoadMoreEmptyRounds = 0;
      if (discoverPrefetchPool.length < 30) {
        prefetchDiscoverPoolInBackground();
      }
    } else {
      discoverLoadMoreEmptyRounds++;
      if (discoverLoadMoreEmptyRounds >= 2) {
        discoverLoadMoreExhaustedAt = Date.now();
        discoverLoadMoreEmptyRounds = 0;
      }
    }
  } finally {
    isDiscoverLoadingMore = false;
    const done = currentDiscoverSongs.length >= maxDiscoverLen || !!discoverLoadMoreExhaustedAt;
    setDiscoverLoadMoreFooterState(done ? 'exhausted' : 'idle');
  }
}

/* 底部加载状态文案与动效统一入口：idle 上滑加载更多 - loading 加载中 - exhausted 到底了 */
function setDiscoverLoadMoreFooterState(state, customText) {
  const footer = document.getElementById('discoverLoadMoreFooter');
  if (!footer) return;
  const textEl = footer.querySelector('.discover-load-more-text');
  const nextState = state || 'idle';
  footer.classList.toggle('is-loading', nextState === 'loading');
  footer.classList.toggle('is-exhausted', nextState === 'exhausted');
  if (textEl) {
    if (customText) {
      textEl.textContent = customText;
    } else if (nextState === 'loading') {
      textEl.textContent = '正在加载更多';
    } else if (nextState === 'exhausted') {
      textEl.textContent = isDiscoverChartMode() ? '已展示全部榜单曲目' : '已经到底啦，换个关键词探索';
    } else {
      textEl.textContent = '上滑加载更多';
    }
  }
}
window.setDiscoverLoadMoreFooterState = setDiscoverLoadMoreFooterState;

/* ================== 歌单广场：画像驱动的个性化歌单推荐（不写死任何默认歌单，支持随时刷新） ================== */
const NETEASE_PLAYLIST_CACHE_KEY = 'lingxi_square_playlists_cache_v3';

// 冷启动歌手池：仅在完全没有任何听歌画像时，拿这些名字去搜真实歌单，本地绝不写死歌单内容
// 只放大众华语流行歌手，不预置任何小众审美指向（古风、独立、纯音一律不在这里）
const SQUARE_COLD_START_ARTISTS = [
  '周杰伦', '许嵩', '陈奕迅', '林俊杰', '薛之谦', '毛不易',
  '王菲', '李健', '朴树', '胡夏', '张学友', '刘若英', '邓紫棋',
  '汪苏泷', '郁可唯', '李荣浩', '房东的猫', '蔡健雅', '郭顶',
  '梁静茹', '孙燕姿', '张惠妹', '陶喆', '莫文蔚', '赵雷', '许巍'
];
const SQUARE_COLD_START_ARTISTS_EN = [
  'Taylor Swift', 'Ed Sheeran', 'Coldplay', 'Adele', 'Billie Eilish',
  'Bruno Mars', 'Maroon 5', 'OneRepublic', 'Michael Jackson', 'Post Malone'
];
const SQUARE_MOOD_KEYWORDS_CN = ['华语流行', '民谣', '治愈', '轻音乐', '粤语经典', '经典老歌', '温柔女声'];
const SQUARE_MOOD_KEYWORDS_EN = ['欧美流行', 'R&B', 'Acoustic', 'Indie Pop', '爵士'];

const SQUARE_PERSONALIZED_POOL = 30;   /* 个性推荐歌单常驻池：首屏展示与上滑共用 */
const SQUARE_PERSONALIZED_MIN = 8;     /* 低于该数量时放宽去重再补一轮 */
const SQUARE_PAGE_SIZE = 30;           /* 最热/精品/分类每次拉取的真实歌单条数 */
const SQUARE_RECOMMEND_PAGE = 12;      /* 推荐栏目每次展示 / 追加条数（正好四行三列） */
/* 推荐栏目的上滑分页状态：累积展示、池游标、是否已在补新一批 */
let squareRecommendItems = [];
let squareRecommendPoolCursor = 0;
let squareRecommendAppending = false;
let squareRecommendExhausted = false;
let squareRecommendLastAppendAt = 0;
const SQUARE_EXPLORE_TTL = 10 * 60 * 1000;

let currentNeteasePlaylists = [];
let squarePlaylistSeeds = [];
let squarePlaylistRound = 0;
let squarePlaylistRefreshSeq = 0;
let isRefreshingSquarePlaylists = false;
let squareLastFetchAt = 0;
let squarePlaylistCacheSavedAt = 0;
const squarePlaylistRecentIds = [];

(function restoreSquarePlaylistCache() {
  try {
    const raw = localStorage.getItem(NETEASE_PLAYLIST_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
      currentNeteasePlaylists = parsed.items;
      squarePlaylistSeeds = Array.isArray(parsed.seeds) ? parsed.seeds : [];
      squarePlaylistRound = Number(parsed.round) || 1;
      squarePlaylistCacheSavedAt = Number(parsed.savedAt) || 0;
      if (Array.isArray(parsed.recentIds)) {
        parsed.recentIds.slice(-2).forEach(ids => {
          if (Array.isArray(ids)) squarePlaylistRecentIds.push(ids.map(String));
        });
      }
    }
  } catch (e) {}
})();

function formatNeteasePlayCount(pc) {
  const n = Number(pc) || 0;
  if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '亿';
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  return String(n);
}

function cleanSquareText(value) {
  return String(value || '').replace(/[\u00b7]/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeSquareCover(url) {
  let cover = String(url || '');
  if (!cover) return '';
  if (cover.startsWith('http://')) cover = cover.replace('http://', 'https://');
  // 分类榜返回的封面自带 imageView/thumbnail 一长串参数，先清干净再统一加尺寸，避免出现两个问号
  if (cover.includes('?')) cover = cover.split('?')[0];
  /* 广场一行三张卡在 3 倍屏上要 320px 左右，原来只要 200y200 看着发虚，
     这里按 500 取，详情页头图也用同一张，不至于放大了糊 */
  if (cover) cover += '?param=500y500';
  return cover;
}

function mapNeteasePlaylistItem(p, seed) {
  if (!p || !p.id) return null;
  const name = cleanSquareText(p.name);
  if (!name) return null;
  const creator = cleanSquareText((p.creator && p.creator.nickname) || p.creatorName || '小芸音乐') || '小芸音乐';
  const creatorAvatar = normalizePlaylistAuthorAvatar(p.creator && p.creator.avatarUrl);
  /* 广场列表阶段就把作者头像同步进映射表与已存在的同 ID 歌单对象，保证首次进详情即可显示 */
  if (creatorAvatar) rememberPlaylistAuthorAvatar(String(p.id), creatorAvatar);
  const tagRaw = Array.isArray(p.tags) ? p.tags.join(' ') : (p.tag || '');
  return {
    id: String(p.id),
    name: name,
    cover: normalizeSquareCover(p.coverImgUrl || p.cover || p.picUrl),
    playCount: Number(p.playCount) || 0,
    playCountText: formatNeteasePlayCount(p.playCount),
    subscribedCount: Number(p.subscribedCount) || 0,
    commentCount: Number(p.commentCount) || 0,
    shareCount: Number(p.shareCount) || 0,
    trackCount: Number(p.trackCount) || 0,
    creator: creator,
    creatorAvatar: creatorAvatar,
    desc: cleanSquareText(p.description || ''),
    tags: cleanSquareText(tagRaw),
    seed: seed || ''
  };
}

/* 统计真实听歌画像：红心收藏权重最高，其次曲库与自建歌单，再叠加搜索足迹 */
function buildSquareTasteArtists() {
  const artistScores = {};
  const bump = (rawArtist, weight) => {
    const parts = String(rawArtist || '').split(/[\/,、&]/).map(a => a.trim()).filter(Boolean);
    parts.forEach(a => {
      if (!a || a === '未知歌手' || a === '群星' || a === '未知') return;
      if (a.length > 24) return;
      artistScores[a] = (artistScores[a] || 0) + weight;
    });
  };
  (ALL_LIBRARY_SONGS || []).forEach(s => {
    if (!s) return;
    bump(s.artist, s.isFav ? 5 : 2);
  });
  (VINYL_ALBUMS || []).forEach(alb => {
    (alb && alb.songs ? alb.songs : []).forEach(s => bump(s && s.artist, 2));
  });
  (searchHistory || []).forEach(kw => {
    const trimmed = String(kw || '').trim();
    if (trimmed.length < 2 || trimmed.length > 20) return;
    if (/[\u4e00-\u9fa5]/.test(trimmed) || /^[A-Za-z0-9\s.&'-]+$/.test(trimmed)) {
      artistScores[trimmed] = (artistScores[trimmed] || 0) + 4;
    }
  });
  /* 真实收听行为叠加：完播与重复点开加分，提前切歌减分，量级与上面的收藏 / 曲库权重对齐 */
  if (window.lingxiTaste && typeof lingxiTaste.rankedArtists === 'function') {
    lingxiTaste.rankedArtists(40).forEach(function (row) {
      if (!row || !row.artist) return;
      if (lingxiTaste.isBlocked && lingxiTaste.isBlocked(row.artist)) return;
      artistScores[row.artist] = (artistScores[row.artist] || 0) + row.score;
    });
  }
  /* 明确拉黑的歌手不再作为任何种子，连曲库里有的也剔除 */
  Object.keys(artistScores).forEach(function (name) {
    if (window.lingxiTaste && lingxiTaste.isBlocked && lingxiTaste.isBlocked(name)) {
      delete artistScores[name];
    }
  });
  return Object.keys(artistScores).sort((a, b) => artistScores[b] - artistScores[a]);
}

function pickSquarePlaylistSeeds(artistCount, moodCount) {
  const userEn = (typeof checkUserListensToEnglish === 'function') ? checkUserListensToEnglish() : false;
  const picked = [];
  const used = new Set();
  const tryAdd = (rawKw) => {
    const kw = String(rawKw || '').trim();
    if (!kw) return false;
    const key = kw.toLowerCase();
    if (used.has(key)) return false;
    used.add(key);
    picked.push(kw);
    return true;
  };

  const ranked = buildSquareTasteArtists();
  const topPool = ranked.slice(0, 16).sort(() => 0.5 - Math.random());
  for (let i = 0; i < topPool.length && picked.length < artistCount; i++) {
    tryAdd(topPool[i]);
  }
  if (picked.length < artistCount) {
    const coldPool = (userEn ? SQUARE_COLD_START_ARTISTS_EN : SQUARE_COLD_START_ARTISTS).slice().sort(() => 0.5 - Math.random());
    for (let i = 0; i < coldPool.length && picked.length < artistCount; i++) {
      if (window.lingxiTaste && lingxiTaste.isBlocked && lingxiTaste.isBlocked(coldPool[i])) continue;
      tryAdd(coldPool[i]);
    }
  }
  const moodPool = (userEn ? SQUARE_MOOD_KEYWORDS_EN : SQUARE_MOOD_KEYWORDS_CN).slice().sort(() => 0.5 - Math.random());
  let moodAdded = 0;
  for (let i = 0; i < moodPool.length && moodAdded < moodCount; i++) {
    if (tryAdd(moodPool[i])) moodAdded++;
  }
  return picked;
}

/* 歌单搜索：必须走 /api/search/get 或 /api/cloudsearch/pc。
   带 /web 后缀的旧接口会对无登录态请求直接返回 405「操作频繁」，等于永远搜不到。 */
async function requestSquarePlaylistsByKeyword(keyword, offset, limit) {
  const encoded = encodeURIComponent(keyword);
  const pageSize = Math.max(1, Math.min(50, Number(limit) || 10));
  const endpoints = [
    `https://music.163.com/api/search/get?s=${encoded}&type=1000&limit=${pageSize}&offset=${offset}`,
    `https://music.163.com/api/cloudsearch/pc?s=${encoded}&type=1000&limit=${pageSize}&offset=${offset}`
  ];
  for (const url of endpoints) {
    try {
      const res = await universalFetch(url, { timeout: 5200 });
      if (!res || !res.ok) continue;
      const data = await res.json();
      const rawList = (data && data.result && Array.isArray(data.result.playlists)) ? data.result.playlists : [];
      const mapped = rawList.map(p => mapNeteasePlaylistItem(p, keyword)).filter(Boolean);
      if (mapped.length > 0) return mapped;
    } catch (e) {
      // 换下一个通道
    }
  }
  return [];
}

async function requestSquarePlaylistsByCategory(cat, order, offset, limit) {
  const pageSize = Math.max(1, Math.min(50, Number(limit) || 30));
  const targetCat = String(cat || '全部') || '全部';
  const url = `https://music.163.com/api/playlist/list?cat=${encodeURIComponent(targetCat)}&order=${encodeURIComponent(order || 'hot')}&offset=${offset || 0}&limit=${pageSize}`;
  try {
    const res = await universalFetch(url, { timeout: 8000 });
    if (!res || !res.ok) return [];
    const data = await res.json();
    const rawList = (data && Array.isArray(data.playlists)) ? data.playlists : [];
    return rawList.map(p => mapNeteasePlaylistItem(p, targetCat)).filter(Boolean);
  } catch (e) {
    return [];
  }
}

function mergeSquarePlaylistResults(resultsLists, useRecentFilter, limit) {
  const targetLimit = Math.max(1, Number(limit) || 15);
  const recent = new Set();
  if (useRecentFilter) {
    squarePlaylistRecentIds.slice(-2).forEach(ids => ids.forEach(id => recent.add(String(id))));
  }
  const seenId = new Set();
  const seenName = new Set();
  const perSeedCount = {};
  const merged = [];
  const maxLen = resultsLists.reduce((max, list) => Math.max(max, Array.isArray(list) ? list.length : 0), 0);

  for (let i = 0; i < maxLen && merged.length < targetLimit; i++) {
    for (let s = 0; s < resultsLists.length && merged.length < targetLimit; s++) {
      if ((perSeedCount[s] || 0) >= 5) continue;
      const list = resultsLists[s];
      const item = list && list[i];
      if (!item) continue;
      const idKey = String(item.id);
      const nameKey = String(item.name || '').replace(/\s+/g, '').toLowerCase();
      if (!idKey || !nameKey) continue;
      // 播放量太低的多数是私人凑单歌单，别摆到广场上
      if ((Number(item.playCount) || 0) < 3000) continue;
      if (seenId.has(idKey) || seenName.has(nameKey)) continue;
      if (useRecentFilter && recent.has(idKey)) continue;
      seenId.add(idKey);
      seenName.add(nameKey);
      perSeedCount[s] = (perSeedCount[s] || 0) + 1;
      merged.push(item);
    }
  }
  return merged;
}

async function refreshPersonalizedSquarePlaylists(opts) {
  const force = !!(opts && opts.force);
  if (isRefreshingSquarePlaylists && !force) return false;
  isRefreshingSquarePlaylists = true;
  squareLastFetchAt = Date.now();
  const mySeq = ++squarePlaylistRefreshSeq;

  try {
    const seeds = pickSquarePlaylistSeeds(7, 3);
    const offset = Math.floor(Math.random() * 3) * 8;
    const resultsLists = await Promise.all(seeds.map(kw => Promise.race([
      requestSquarePlaylistsByKeyword(kw, offset, 15),
      new Promise(resolve => setTimeout(() => resolve([]), 5600))
    ])));
    if (mySeq !== squarePlaylistRefreshSeq) return false;

    let merged = mergeSquarePlaylistResults(resultsLists, true, 36);
    // 新一轮几乎全是上一轮见过的老面孔时，放开去重再补一次，保证「换一批」真的换得动
    if (merged.length < SQUARE_PERSONALIZED_MIN) {
      const relaxed = mergeSquarePlaylistResults(resultsLists, false, 36);
      if (relaxed.length > merged.length) merged = relaxed;
    }

    let nextSeeds = seeds;
    // 关键词通道全部失败时退到官方分类榜，依旧是真实歌单，绝不在本地编造
    if (merged.length === 0) {
      const userEn = (typeof checkUserListensToEnglish === 'function') ? checkUserListensToEnglish() : false;
      const catPool = userEn ? ['欧美', '流行', '轻音乐', '摇滚'] : ['华语', '流行', '民谣', '轻音乐', '治愈'];
      const cat = catPool[Math.floor(Math.random() * catPool.length)];
      const orderPool = ['hot', 'new'];
      const order = orderPool[Math.floor(Math.random() * orderPool.length)];
      const catList = await requestSquarePlaylistsByCategory(cat, order, offset, 30);
      if (mySeq !== squarePlaylistRefreshSeq) return false;
      if (catList.length > 0) {
        merged = catList;
        nextSeeds = [cat];
      }
    }

    if (merged.length === 0) {
      // 彻底拿不到真实数据：先解除刷新态，否则空列表会永远停在「正在挑选」的加载提示上
      isRefreshingSquarePlaylists = false;
      if (currentNeteasePlaylists.length === 0 && typeof renderPlaylistSquareContent === 'function') {
        renderPlaylistSquareContent();
      }
      return false;
    }

    /* 关键词搜歌单本来就会把标题带国风的歌单混进来（搜「华语流行」都能搜到），
       种子本身不含国风时统一沉到池尾，首屏不再被这类歌单占满 */
    if (!/国风|古风|戏腔|仙侠/.test(nextSeeds.join(' '))) {
      merged.sort((a, b) => (isGuofengPlaylist(a) ? 1 : 0) - (isGuofengPlaylist(b) ? 1 : 0));
    }

    currentNeteasePlaylists = merged.slice(0, SQUARE_PERSONALIZED_POOL);
    /* 上滑换批时保留已展示过的卡片，主动刷新（下拉/换栏目）才重置为第一页 */
    if (!(opts && opts.keepRecommendItems)) resetSquareRecommendItems();
    squarePlaylistSeeds = nextSeeds;
    squarePlaylistRound += 1;
    squarePlaylistRecentIds.push(currentNeteasePlaylists.map(p => String(p.id)));
    while (squarePlaylistRecentIds.length > 2) squarePlaylistRecentIds.shift();
    squarePlaylistCacheSavedAt = Date.now();

    try {
      localStorage.setItem(NETEASE_PLAYLIST_CACHE_KEY, JSON.stringify({
        items: currentNeteasePlaylists,
        seeds: squarePlaylistSeeds,
        round: squarePlaylistRound,
        recentIds: squarePlaylistRecentIds,
        savedAt: Date.now()
      }));
    } catch (e) {}

    if (typeof renderPlaylistSquareContent === 'function') renderPlaylistSquareContent();
    if (typeof updateDiscoverPlaylistShelfDom === 'function') updateDiscoverPlaylistShelfDom();
    return true;
  } catch (err) {
    console.warn('个性化歌单推荐异常:', err);
    isRefreshingSquarePlaylists = false;
    if (currentNeteasePlaylists.length === 0 && typeof renderPlaylistSquareContent === 'function') {
      renderPlaylistSquareContent();
    }
    return false;
  } finally {
    if (mySeq === squarePlaylistRefreshSeq) isRefreshingSquarePlaylists = false;
  }
}

/* ================== 歌单广场：真实最热/精品/分类分页数据源 ================== */
const squareExploreCache = {};

function getSquareExploreSpec() {
  const tabId = window._squareActiveTab || 'recommend';
  const def = getSquareTabDef(tabId);
  const cat = window._squareFilterCat || '';
  if (cat) {
    if (def.mode === 'highquality') return { type: 'highquality', cat: cat };
    return { type: 'list', cat: cat, order: 'hot' };
  }
  if (def.mode === 'hot') return { type: 'list', cat: '全部', order: 'hot' };
  if (def.mode === 'highquality') return { type: 'highquality', cat: '全部' };
  if (def.mode === 'cat') return { type: 'list', cat: def.cat, order: 'hot' };
  return { type: 'recommend' };
}

function getSquareExploreKey(spec) {
  if (spec.type === 'recommend') return 'recommend';
  if (spec.type === 'highquality') return 'hq:' + spec.cat;
  return 'list:' + spec.cat + ':' + spec.order;
}

/* 精品歌单：官方 highquality 流，按更新时间倒序、before 游标翻页（order=new 已被小芸音乐下线） */
async function requestSquareHighQualityPlaylists(cat, before, limit) {
  const pageSize = Math.max(1, Math.min(50, Number(limit) || 30));
  const targetCat = String(cat || '全部') || '全部';
  const cursor = Number(before) > 0 ? Number(before) : -1;
  const url = `https://music.163.com/api/playlist/highquality/list?cat=${encodeURIComponent(targetCat)}&limit=${pageSize}&lasttime=${cursor}&before=${cursor}`;
  try {
    const res = await universalFetch(url, { timeout: 9000 });
    if (!res || !res.ok) return [];
    const data = await res.json();
    const rawList = (data && Array.isArray(data.playlists)) ? data.playlists : [];
    return rawList.map(function (p) {
      const item = mapNeteasePlaylistItem(p, targetCat);
      if (item) item.before = Number(p.updateTime) || Number(p.createTime) || 0;
      return item;
    }).filter(Boolean);
  } catch (e) {
    return [];
  }
}

async function ensureSquareExploreLoaded(key, spec, force) {
  let cache = squareExploreCache[key];
  if (cache && cache.loading) return cache.promise;
  if (cache && !force && cache.items.length > 0 && Date.now() - cache.at < SQUARE_EXPLORE_TTL) return true;
  if (!cache || force) {
    cache = { items: [], offset: 0, exhausted: false, loading: false, at: 0, promise: null, spec: spec };
    squareExploreCache[key] = cache;
  }
  cache.loading = true;
  cache.promise = (async function () {
    try {
      if (spec.type === 'highquality') {
        const hqItems = await requestSquareHighQualityPlaylists(spec.cat, -1, SQUARE_PAGE_SIZE);
        if (squareExploreCache[key] !== cache) return;
        cache.items = hqItems;
        cache.offset = hqItems.length;
        cache.cursor = hqItems.length ? (hqItems[hqItems.length - 1].before || 0) : 0;
        cache.exhausted = hqItems.length < SQUARE_PAGE_SIZE || !cache.cursor;
        cache.at = Date.now();
        return;
      }
      const items = await requestSquarePlaylistsByCategory(spec.cat, spec.order, 0, SQUARE_PAGE_SIZE);
      if (squareExploreCache[key] !== cache) return;
      cache.items = items;
      cache.offset = items.length;
      cache.exhausted = items.length < SQUARE_PAGE_SIZE;
      cache.at = Date.now();
    } finally {
      cache.loading = false;
      cache.promise = null;
      if (!cache.items.length) cache.at = Date.now();
      if (squareExploreCache[key] === cache && typeof renderPlaylistSquareContent === 'function') {
        renderPlaylistSquareContent();
      }
    }
  })();
  return cache.promise;
}

/* 上滑加载：推荐走池内分页并自动换批，最热/精品/分类按真实游标继续翻页 */
async function loadMoreSquarePlaylists() {
  const spec = getSquareExploreSpec();
  if (spec.type === 'recommend') {
    return loadMoreSquareRecommendPlaylists();
  }
  const key = getSquareExploreKey(spec);
  const cache = squareExploreCache[key];
  if (!cache || cache.loading || cache.exhausted || cache.items.length === 0) return;
  cache.loading = true;
  cache.promise = (async function () {
    try {
      if (spec.type === 'highquality') {
        const hqItems = await requestSquareHighQualityPlaylists(spec.cat, cache.cursor || -1, SQUARE_PAGE_SIZE);
        if (squareExploreCache[key] !== cache) return;
        const hqSeen = new Set(cache.items.map(function (it) { return String(it.id); }));
        let hqAdded = 0;
        hqItems.forEach(function (it) {
          if (!hqSeen.has(String(it.id))) {
            hqSeen.add(String(it.id));
            cache.items.push(it);
            hqAdded++;
          }
        });
        const lastCursor = hqItems.length ? (hqItems[hqItems.length - 1].before || 0) : 0;
        cache.cursor = lastCursor || cache.cursor || 0;
        cache.offset += hqItems.length;
        cache.exhausted = hqItems.length < SQUARE_PAGE_SIZE || !lastCursor || hqAdded === 0;
        cache.at = Date.now();
        return;
      }
      const items = await requestSquarePlaylistsByCategory(spec.cat, spec.order, cache.offset, SQUARE_PAGE_SIZE);
      if (squareExploreCache[key] !== cache) return;
      const seen = new Set(cache.items.map(function (it) { return String(it.id); }));
      items.forEach(function (it) {
        if (!seen.has(String(it.id))) {
          seen.add(String(it.id));
          cache.items.push(it);
        }
      });
      cache.offset += items.length;
      cache.exhausted = items.length < SQUARE_PAGE_SIZE;
      cache.at = Date.now();
    } finally {
      cache.loading = false;
      cache.promise = null;
      if (squareExploreCache[key] === cache && typeof renderPlaylistSquareContent === 'function') {
        renderPlaylistSquareContent();
      }
    }
  })();
  return cache.promise;
}

function isSquareExploreNearBottom() {
  const pane = document.getElementById('panePlaylistSquare');
  const scroller = pane ? pane.querySelector('.square-grid-scroll') : null;
  if (!scroller) return false;
  return (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight) < 700;
}

/* 下拉刷新入口（由手势层调用）：按当前栏目重新拉取真实数据 */
async function pullRefreshPlaylistSquare() {
  if ((window._squareViewMode || 'square') !== 'square') {
    if (typeof isNeteaseAccountLoggedIn === 'function' && isNeteaseAccountLoggedIn()
        && typeof syncNeteaseAccount === 'function') {
      return syncNeteaseAccount({ force: true });
    }
    return false;
  }
  const spec = getSquareExploreSpec();
  if (spec.type === 'recommend') {
    resetSquareRecommendItems();
    return refreshPersonalizedSquarePlaylists({ force: true });
  }
  const key = getSquareExploreKey(spec);
  delete squareExploreCache[key];
  return ensureSquareExploreLoaded(key, spec, true);
}

/* 进入广场时的静默保鲜：无数据必拉，缓存超过 6 小时也悄悄换一批，绝不先摆假数据 */
function maybeAutoRefreshSquarePlaylists() {
  if (isRefreshingSquarePlaylists) return;
  const hasNothing = currentNeteasePlaylists.length === 0;
  const isStale = squarePlaylistCacheSavedAt > 0 && (Date.now() - squarePlaylistCacheSavedAt > 6 * 60 * 60 * 1000);
  if (!hasNothing && !isStale) return;
  if (Date.now() - squareLastFetchAt < 45000) return;
  refreshPersonalizedSquarePlaylists({ force: true });
}

const neteasePlaylistCacheMap = new Map();

/* 歌单详情接口在未登录时只返回前若干首，trackIds 才是完整曲目表：按 id 分批补全并保持原顺序 */
async function fetchNeteaseSongsByTrackIds(trackIds) {
  const ids = (Array.isArray(trackIds) ? trackIds : [])
    .map(function (it) { return (it && typeof it === 'object') ? it.id : it; })
    .filter(function (v) { return v !== undefined && v !== null && v !== ''; })
    .map(String);
  if (ids.length === 0) return [];
  const byId = new Map();
  const batchSize = 100;
  for (let i = 0; i < ids.length; i += batchSize) {
    const chunk = ids.slice(i, i + batchSize);
    const url = 'https://music.163.com/api/song/detail?ids=' + encodeURIComponent('[' + chunk.join(',') + ']');
    const res = await universalFetch(url, { timeout: 12000 });
    if (!res || !res.ok) throw new Error('曲目详情请求失败');
    const data = JSON.parse(await res.text());
    (Array.isArray(data.songs) ? data.songs : []).forEach(function (s) {
      if (s && s.id !== undefined && s.id !== null) byId.set(String(s.id), s);
    });
  }
  return ids.map(function (id) { return byId.get(id); }).filter(Boolean);
}

async function fetchNeteasePlaylistTracks(playlistId) {
  const pidStr = String(playlistId);
  if (neteasePlaylistCacheMap.has(pidStr)) {
    return neteasePlaylistCacheMap.get(pidStr);
  }
  const url = `https://music.163.com/api/v6/playlist/detail?id=${pidStr}&n=1000&s=0`;
  try {
    const res = await universalFetch(url, { timeout: 9000 });
    if (!res || !res.ok) throw new Error('网络请求异常');
    const text = await res.text();
    const data = JSON.parse(text);
    if (!data || data.code !== 200 || !data.playlist) throw new Error('歌单数据返回异常');
    const pl = data.playlist;
    const rawTracks = Array.isArray(pl.tracks) ? pl.tracks : [];
    const trackIds = Array.isArray(pl.trackIds) ? pl.trackIds : [];
    let fullTracks = rawTracks;
    if (trackIds.length > rawTracks.length) {
      try {
        const complete = await fetchNeteaseSongsByTrackIds(trackIds);
        if (complete.length > rawTracks.length) fullTracks = complete;
      } catch (e) {
        console.warn('补全歌单曲目失败，先使用接口返回的部分曲目:', e);
      }
    }
    const songs = fullTracks.map(t => {
      const arNames = (t.ar || t.artists || []).map(a => a.name).filter(Boolean).join(' ') || '群星';
      const albumObj = t.al || t.album || {};
      let cover = (albumObj && albumObj.picUrl) || pl.coverImgUrl || '';
      if (cover.startsWith('http://')) cover = cover.replace('http://', 'https://');
      if (cover && !cover.includes('?param=')) cover += '?param=300y300';
      return {
        id: 'online_' + t.id,
        onlineId: t.id,
        title: String(t.name || '').replace(/[\u00b7\/]/g, ' ').trim(),
        name: String(t.name || '').replace(/[\u00b7\/]/g, ' ').trim(),
        artist: String(arNames).replace(/[\u00b7\/]/g, ' ').trim(),
        album: String((albumObj && albumObj.name) || '').replace(/[\u00b7\/]/g, ' ').trim(),
        cover: cover,
        duration: Math.floor((t.dt || t.duration || 0) / 1000),
        source: 'netease',
        fileUrl: ''
      };
    });
    const result = { playlist: pl, songs };
    neteasePlaylistCacheMap.set(pidStr, result);
    return result;
  } catch (err) {
    if (!window.AndroidBridge && typeof DIVERSE_INITIAL_SONG_POOL !== 'undefined') {
      const meta = resolveNeteasePlaylistMeta(pidStr);
      const fallbackSongs = DIVERSE_INITIAL_SONG_POOL.slice(0, 8).map(s => ({
        id: 'online_' + (s.id || s.name),
        onlineId: s.id || '',
        title: s.name,
        name: s.name,
        artist: s.artist,
        album: (meta ? meta.name : '精选集'),
        cover: s.cover || (meta ? meta.cover : ''),
        duration: 240,
        source: 'netease',
        fileUrl: ''
      }));
      return {
        playlist: {
          name: meta ? meta.name : '小芸音乐精选歌单',
          description: meta ? meta.desc : '',
          creator: { nickname: meta ? meta.creator : '小芸音乐' },
          coverImgUrl: meta ? meta.cover : ''
        },
        songs: fallbackSongs
      };
    }
    throw err;
  }
}

function resolveNeteasePlaylistMeta(pidStr) {
  if (window._searchPlaylistMetaCache && window._searchPlaylistMetaCache[String(pidStr)]) {
    return window._searchPlaylistMetaCache[String(pidStr)];
  }
  if (typeof findNeteasePlaylistMetaById === 'function') {
    const resolved = findNeteasePlaylistMetaById(pidStr);
    if (resolved) return resolved;
  }
  return currentNeteasePlaylists.find(p => p.id === pidStr) || null;
}

/* 详情页封面兜底：账号列表里的歌单一定带封面，缓存里没元数据时用它 */
function resolveCloudPlaylistCover(pidStr) {
  const pid = String(pidStr || '');
  if (!pid) return '';
  try {
    const st = (typeof getNeteaseAccountState === 'function') ? getNeteaseAccountState() : null;
    const list = (st && Array.isArray(st.playlists)) ? st.playlists : [];
    const hit = list.find(function (p) { return p && String(p.id) === pid; });
    if (hit && hit.cover) return String(hit.cover);
  } catch (e) {}
  const local = (Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : []).find(function (a) {
    return a && String(a.neteaseId) === pid && a.customCover;
  });
  return local ? String(local.customCover) : '';
}

/* 歌单作者头像持久映射表：歌单 ID 到作者头像直链，抓到一次就本地落盘，下次进详情直接同步命中 */
const PLAYLIST_AUTHOR_AVATAR_KEY = 'yyrc_pl_author_avatar_v1';
let playlistAuthorAvatarMap = (function () {
  try {
    const raw = localStorage.getItem(PLAYLIST_AUTHOR_AVATAR_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (e) { return {}; }
})();

function normalizePlaylistAuthorAvatar(url) {
  let u = String(url || '');
  if (!u) return '';
  if (u.indexOf('http://') === 0) u = u.replace('http://', 'https://');
  return /^(https?:|data:image\/)/i.test(u) ? u : '';
}

function getStoredPlaylistAuthorAvatar(pidStr) {
  const pid = String(pidStr || '');
  if (!pid) return '';
  try {
    return normalizePlaylistAuthorAvatar(playlistAuthorAvatarMap[pid]);
  } catch (e) { return ''; }
}

/* 记下某个歌单的作者头像：写映射表、写同 ID 歌单对象，供详情页同步取用 */
function rememberPlaylistAuthorAvatar(pidStr, url) {
  const pid = String(pidStr || '');
  const av = normalizePlaylistAuthorAvatar(url);
  if (!pid || !av) return '';
  if (playlistAuthorAvatarMap[pid] !== av) {
    playlistAuthorAvatarMap[pid] = av;
    try { localStorage.setItem(PLAYLIST_AUTHOR_AVATAR_KEY, JSON.stringify(playlistAuthorAvatarMap)); } catch (e) {}
  }
  const alb = (Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : []).find(function (a) {
    return a && String(a.neteaseId) === pid;
  });
  if (alb && !alb.authorAvatar) alb.authorAvatar = av;
  return av;
}

/* 详情页作者头像兜底：本地映射表、账号列表、广场元数据、已加载歌单对象层层兜底 */
function resolveCloudPlaylistAuthorAvatar(pidStr) {
  const pid = String(pidStr || '');
  if (!pid) return '';
  const stored = getStoredPlaylistAuthorAvatar(pid);
  if (stored) return stored;
  try {
    const st = (typeof getNeteaseAccountState === 'function') ? getNeteaseAccountState() : null;
    const list = (st && Array.isArray(st.playlists)) ? st.playlists : [];
    const hit = list.find(function (p) { return p && String(p.id) === pid; });
    if (hit && hit.creatorAvatar) return normalizePlaylistAuthorAvatar(hit.creatorAvatar);
  } catch (e) {}
  try {
    const meta = (typeof resolveNeteasePlaylistMeta === 'function') ? resolveNeteasePlaylistMeta(pid) : null;
    if (meta && meta.creatorAvatar) return normalizePlaylistAuthorAvatar(meta.creatorAvatar);
  } catch (e) {}
  const local = (Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : []).find(function (a) {
    return a && String(a.neteaseId) === pid && a.authorAvatar;
  });
  return local ? String(local.authorAvatar) : '';
}

async function openNeteaseOnlinePlaylistDetail(playlistId) {
  const pidStr = String(playlistId);
  let albIdx = VINYL_ALBUMS.findIndex(a => a && a.neteaseId === pidStr);
  const meta = resolveNeteasePlaylistMeta(pidStr);

  if (albIdx === -1) {
    const newAlb = {
      id: 'netease_pl_' + pidStr,
      neteaseId: pidStr,
      title: meta ? meta.name : '精选歌单',
      author: meta ? meta.creator : '小芸音乐',
      desc: meta ? meta.desc : '',
      customCover: (meta && meta.cover) || resolveCloudPlaylistCover(pidStr),
      subscribedCount: (meta && typeof meta.subscribedCount === 'number') ? meta.subscribedCount : 0,
      commentCount: (meta && typeof meta.commentCount === 'number') ? meta.commentCount : 0,
      shareCount: (meta && typeof meta.shareCount === 'number') ? meta.shareCount : 0,
      authorAvatar: (meta && meta.creatorAvatar) ? meta.creatorAvatar : '',
      songs: [],
      isOnlineNetease: true,
      isCollected: false
    };
    VINYL_ALBUMS.push(newAlb);
    albIdx = VINYL_ALBUMS.length - 1;
  }

  const alb = VINYL_ALBUMS[albIdx];
  /* 早前建的歌单对象没有作者头像：先从账号列表补上，再看歌单广场的元数据 */
  if (!alb.authorAvatar) {
    const fallbackAvatar = resolveCloudPlaylistAuthorAvatar(pidStr) || ((meta && meta.creatorAvatar) || '');
    if (fallbackAvatar) alb.authorAvatar = fallbackAvatar;
  }
  /* 早前建的 alb 可能没存封面，进来先用账号列表里的封面补上，别显示成灰底音符 */
  if (!alb.customCover) {
    const fallbackCover = (meta && meta.cover) || resolveCloudPlaylistCover(pidStr);
    if (fallbackCover) alb.customCover = fallbackCover;
  }
  openPlaylistDetail(albIdx);

  if (!alb.songs || alb.songs.length === 0) {
    const pSongsBox = document.getElementById('playlistSongsBox');
    if (pSongsBox) {
      pSongsBox.innerHTML = `
        <div style="padding: 48px 20px; text-align: center; color: var(--ink-light); display:flex; flex-direction:column; align-items:center; gap:12px;">
          <div style="width:24px; height:24px; border:2px solid var(--border-input); border-top-color:var(--ink-dark); border-radius:50%; animation:iconSpin 0.8s linear infinite;"></div>
          <span style="font-size:13px;">正在载入小芸音乐歌单曲目...</span>
        </div>
      `;
    }
    try {
      const { playlist: pl, songs } = await fetchNeteasePlaylistTracks(pidStr);
      alb.songs = songs;
      if (pl.name) alb.title = String(pl.name).replace(/[\u00b7\/]/g, ' ').trim();
      if (pl.description) alb.desc = String(pl.description).replace(/[\u00b7\/]/g, ' ').trim();
      if (pl.creator && pl.creator.nickname) alb.author = String(pl.creator.nickname).replace(/[\u00b7\/]/g, ' ').trim();
      if (pl.creator && pl.creator.avatarUrl) alb.authorAvatar = normalizePlaylistAuthorAvatar(pl.creator.avatarUrl);
      if (pl.coverImgUrl) alb.customCover = pl.coverImgUrl;
      if (typeof pl.subscribedCount === 'number') alb.subscribedCount = pl.subscribedCount;
      if (typeof pl.commentCount === 'number') alb.commentCount = pl.commentCount;
      if (typeof pl.shareCount === 'number') alb.shareCount = pl.shareCount;
      /* 接口回来的作者头像是第一手数据：记进映射表、落盘，并立刻把详情页头像位换成作者本人 */
      if (pl.creator && pl.creator.avatarUrl) rememberPlaylistAuthorAvatar(pidStr, pl.creator.avatarUrl);
      if (typeof persistData === 'function') persistData();
      if (typeof refreshPlaylistCreatorDotIfActive === 'function') refreshPlaylistCreatorDotIfActive(alb);

      if (activeRadioIndex === albIdx) {
        document.getElementById('heroTitle').textContent = alb.title;
        document.getElementById('heroAuthor').textContent = alb.author;
        const trackCountEl = document.getElementById('heroTrackCount');
        if (trackCountEl) trackCountEl.textContent = '(' + alb.songs.length + '首)';
        const totalCountEl = document.getElementById('playlistTotalCountLabel');
        if (totalCountEl) totalCountEl.textContent = '' + alb.songs.length;
        const metaStatsEl = document.getElementById('heroMetaStats');
        if (metaStatsEl && meta) {
          metaStatsEl.textContent = `${meta.playCountText || ''}播放`;
        }
        if (typeof syncPlaylistHeroCounts === 'function') syncPlaylistHeroCounts(alb);
        /* 曲目接口回来的封面是最新的一手数据，补进头图，避免进来时还是灰底 */
        if (alb.customCover && typeof refreshCurrentPlaylistCoverDisplay === 'function') {
          refreshCurrentPlaylistCoverDisplay();
        }
        renderPlaylistDetailSongsOnly();
      }
    } catch (err) {
      console.warn('获取小芸音乐歌单曲目失败:', err);
      if (activeRadioIndex === albIdx) {
        toast('网络连接较慢，歌单加载失败');
        renderPlaylistDetailSongsOnly();
      }
    }
  }
}

async function playNeteaseOnlinePlaylistFast(playlistId) {
  const pidStr = String(playlistId);
  let albIdx = VINYL_ALBUMS.findIndex(a => a && a.neteaseId === pidStr);
  const meta = resolveNeteasePlaylistMeta(pidStr);

  if (albIdx === -1) {
    const newAlb = {
      id: 'netease_pl_' + pidStr,
      neteaseId: pidStr,
      title: meta ? meta.name : '精选歌单',
      author: meta ? meta.creator : '小芸音乐',
      desc: meta ? meta.desc : '',
      customCover: meta ? meta.cover : '',
      subscribedCount: (meta && typeof meta.subscribedCount === 'number') ? meta.subscribedCount : 0,
      commentCount: (meta && typeof meta.commentCount === 'number') ? meta.commentCount : 0,
      shareCount: (meta && typeof meta.shareCount === 'number') ? meta.shareCount : 0,
    authorAvatar: (meta && meta.creatorAvatar) ? meta.creatorAvatar : '',
      songs: [],
      isOnlineNetease: true,
      isCollected: false
    };
    VINYL_ALBUMS.push(newAlb);
    albIdx = VINYL_ALBUMS.length - 1;
  }

  const alb = VINYL_ALBUMS[albIdx];
  if (alb.songs && alb.songs.length > 0) {
    currentPlayingAlbumIndex = albIdx;
    activeRadioIndex = albIdx;
    currentPlaybackQueue = [...alb.songs];
    currentIndex = 0;
    isPlaying = true;
    playSongAtQueue(0);
    toast('开始播放：' + alb.title);
    return;
  }

  toast('正在解析小芸音乐歌单曲目...');
  try {
    const { playlist: pl, songs } = await fetchNeteasePlaylistTracks(pidStr);
    alb.songs = songs;
    if (pl.name) alb.title = String(pl.name).replace(/[\u00b7\/]/g, ' ').trim();
    if (pl.description) alb.desc = String(pl.description).replace(/[\u00b7\/]/g, ' ').trim();
    if (pl.creator && pl.creator.nickname) alb.author = String(pl.creator.nickname).replace(/[\u00b7\/]/g, ' ').trim();
    if (pl.creator && pl.creator.avatarUrl) rememberPlaylistAuthorAvatar(pidStr, pl.creator.avatarUrl);
    if (pl.coverImgUrl) alb.customCover = pl.coverImgUrl;

    if (alb.songs.length > 0) {
      currentPlayingAlbumIndex = albIdx;
      activeRadioIndex = albIdx;
      currentPlaybackQueue = [...alb.songs];
      currentIndex = 0;
      isPlaying = true;
      playSongAtQueue(0);
      toast('开始播放：' + alb.title);
    } else {
      toast('该歌单暂无可用曲目');
    }
  } catch (err) {
    toast('歌单获取超时，请稍后重试');
  }
}

window.openNeteaseOnlinePlaylistDetail = openNeteaseOnlinePlaylistDetail;
window.playNeteaseOnlinePlaylistFast = playNeteaseOnlinePlaylistFast;

function renderNeteasePlaylistCardsHtml(list) {
  if (!Array.isArray(list) || list.length === 0) return '';
  return list.slice(0, 3).map(item => `
    <div class="square-card" onclick="openNeteaseOnlinePlaylistDetail('${item.id}')">
      <div class="square-cover-wrap">
        ${item.cover ? `<img src="${item.cover}" class="square-cover" alt="" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">` : ''}
        <div class="square-cover-fallback" style="display:${item.cover ? 'none' : 'flex'};">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
        </div>
      </div>
      <div class="square-card-title">${escapeHtml(item.name)}</div>
    </div>
  `).join('');
}

function updateDiscoverPlaylistShelfDom() {
  const scroller = document.getElementById('discoverPlaylistsScrollContainer');
  if (scroller && currentNeteasePlaylists && currentNeteasePlaylists.length > 0) {
    scroller.innerHTML = renderNeteasePlaylistCardsHtml(currentNeteasePlaylists);
  }
}

function buildDiscoverPlaylistShelfHtml() {
  if (!currentNeteasePlaylists || currentNeteasePlaylists.length === 0) return '';

  return `
    <div class="discover-section-block discover-playlist-block">
      <div class="discover-section-header">
        <div class="discover-section-title-wrap" onclick="switchHomeNavTab('square')">
          <span class="discover-section-title">推荐歌单</span>
        </div>
        <button type="button" class="discover-section-text-action" onclick="switchHomeNavTab('square')">全部</button>
      </div>
      <div class="square-grid-container discover-playlists-grid" id="discoverPlaylistsScrollContainer">
        ${renderNeteasePlaylistCardsHtml(currentNeteasePlaylists)}
      </div>
    </div>
  `;
}

let discoverRenderSignature = '';

function buildDiscoverRenderSignature() {
  const catKey = getDiscoverCategoryDef().key;
  const secSig = (currentDiscoverSections || [])
    .map(sec => (sec && sec.title ? sec.title : '') + ':' + ((sec && sec.songs && sec.songs.length) || 0))
    .join('|');
  const songSig = (currentDiscoverSongs || [])
    .map(s => String((s && (s.id || s.url_id)) || ''))
    .join(',');
  return catKey + '@' + secSig + '#' + songSig;
}

function renderDiscoverPane() {
  if (typeof syncDiscoverCategoryTriggerUI === 'function') {
    syncDiscoverCategoryTriggerUI();
  }
  const container = document.getElementById('discoverSectionsContainer');
  if (!container) return;

  if (!currentDiscoverSections || currentDiscoverSections.length === 0 || currentDiscoverSongs.length === 0) {
    discoverRenderSignature = '';
    container.innerHTML = `
      <div style="padding:60px 20px; text-align:center; color:var(--ink-light); font-size:13px; display:flex; flex-direction:column; align-items:center; gap:12px;">
        <span>暂无推荐歌曲，点击下方刷新探索</span>
        <button class="discover-btn-refresh" onclick="refreshRecommendations(true)" style="margin-top:6px;">
          <span>探索好歌</span>
        </button>
      </div>
    `;
    return;
  }

  // 数据完全一致时绝不重建整块列表：仅做播放态与封面的增量补丁，
  // 彻底根除切回首页时封面重新加载导致的闪烁与列表多余位移
  const nextSignature = buildDiscoverRenderSignature();
  if (nextSignature === discoverRenderSignature && container.querySelector('.discover-sections-wrap')) {
    updateDiscoverCardPlayingStates();
    if (typeof patchDiscoverRenderedCovers === 'function') {
      patchDiscoverRenderedCovers(currentDiscoverSongs);
    }
    return;
  }
  discoverRenderSignature = nextSignature;

  const curPlayingSong = currentPlaybackQueue[currentIndex];
  const unifiedRecommendHtml = buildDiscoverSectionHtml(
    { title: '每日推荐', songs: currentDiscoverSongs },
    0,
    curPlayingSong
  );

  container.innerHTML = `
    <div class="discover-sections-wrap">
      ${unifiedRecommendHtml}
      <div class="discover-load-more-footer" id="discoverLoadMoreFooter">
        <span class="discover-load-more-spinner" aria-hidden="true"></span>
        <span class="discover-load-more-text">上滑加载更多</span>
      </div>
    </div>
  `;

  // 刷新出新歌时给列表一个轻盈的入场，避免内容「啪」地整块替换显得没反应
  const freshList = container.querySelector('.discover-song-list');
  if (freshList) {
    freshList.classList.add('discover-list-enter');
    freshList.addEventListener('animationend', () => {
      freshList.classList.remove('discover-list-enter');
    }, { once: true });
  }
  discoverLoadMoreExhaustedAt = 0;
  if (isDiscoverChartMode() && (!Array.isArray(discoverPrefetchPool) || discoverPrefetchPool.length === 0)) {
    setDiscoverLoadMoreFooterState('exhausted', '已展示全部榜单曲目');
  } else {
    setDiscoverLoadMoreFooterState('idle');
  }
}

function updateDiscoverCardPlayingStates() {
  const curPlayingSong = currentPlaybackQueue[currentIndex];
  const isTrackMatch = (sId) => curPlayingSong && sId && (
    curPlayingSong.id === 'online_' + sId ||
    String(curPlayingSong.onlineId) === sId ||
    String(curPlayingSong.id).replace('online_', '') === sId
  );

  document.querySelectorAll('.discover-spotlight-song').forEach(item => {
    const sId = item.getAttribute('data-song-id');
    item.classList.toggle('playing', !!isTrackMatch(sId));
  });

  const rows = document.querySelectorAll('.discover-card-row');
  rows.forEach(row => {
    const sId = row.getAttribute('data-song-id');
    const isThisTrack = isTrackMatch(sId);
    row.classList.toggle('playing', !!isThisTrack);
    row.classList.toggle('is-paused', !!(isThisTrack && !isPlaying));
    let bars = row.querySelector('.playing-bars');
    if (isThisTrack) {
      if (!bars) {
        const coverWrap = row.querySelector('.discover-card-cover-wrap');
        if (coverWrap) {
          bars = document.createElement('div');
          bars.className = 'playing-bars' + (!isPlaying ? ' paused' : '');
          bars.style.zIndex = '4';
          bars.innerHTML = '<div class="bar"></div><div class="bar"></div><div class="bar"></div>';
          coverWrap.appendChild(bars);
        }
      } else {
        bars.classList.toggle('paused', !isPlaying);
      }
    } else {
      if (bars) bars.remove();
    }
  });
}

function updateAllPlayingRowStates() {
  const curPlayingSong = currentPlaybackQueue[currentIndex];
  const curId = curPlayingSong ? (curPlayingSong.id || '') : '';
  const curOnlineId = curPlayingSong ? (curPlayingSong.onlineId || (curId.startsWith('online_') ? curId.replace('online_', '') : '')) : '';

  // 1. 更新主页、曲库及歌单详情页中的 .song-row
  const rows = document.querySelectorAll('.song-row');
  rows.forEach(row => {
    if (row.closest('#drawerItemsList')) return;
    const sId = row.getAttribute('data-song-id');
    let isCurSong = false;
    if (curPlayingSong && sId && curId && (sId === curId || (curOnlineId && (sId === curOnlineId || sId === 'online_' + curOnlineId)))) {
      isCurSong = true;
    }
    row.classList.toggle('playing', isCurSong);
    row.classList.toggle('is-paused', isCurSong && !isPlaying);
    const bars = row.querySelector('.playing-bars');
    if (bars) {
      bars.classList.toggle('paused', isCurSong && !isPlaying);
    }
  });

  // 2. 动态更新当前播放抽屉中的 .drawer-song-row（切歌时无缝切换音波与序号，实时响应暂停与播放）
  const drawerList = document.getElementById('drawerItemsList');
  if (drawerList) {
    const drawerRows = drawerList.querySelectorAll('.drawer-song-row');
    drawerRows.forEach(row => {
      const sIdxStr = row.getAttribute('data-song-idx');
      if (sIdxStr === null) return;
      const rowIdx = parseInt(sIdxStr, 10);
      const isCurrentRow = (rowIdx === currentIndex);
      const isCurPaused = (isCurrentRow && !isPlaying);

      row.classList.toggle('playing', isCurrentRow);
      row.classList.toggle('is-paused', isCurPaused);

      // 左侧序号列：当前播放显示起伏音波，非当前播放显示数字序号
      const col = row.querySelector('.drawer-song-index-col');
      if (col) {
        if (isCurrentRow) {
          const hasBars = col.querySelector('.drawer-playing-bars');
          if (!hasBars) {
            col.innerHTML = `
              <div class="drawer-playing-bars ${isCurPaused ? 'paused' : ''}">
                <span class="bar bar-1"></span>
                <span class="bar bar-2"></span>
                <span class="bar bar-3"></span>
              </div>
            `;
          } else {
            hasBars.classList.toggle('paused', isCurPaused);
          }
        } else {
          col.textContent = String(rowIdx + 1);
        }
      }

      // 右侧操作区：当前播放曲目显示收藏心形按钮，非当前曲目移除非必要心形
      const actionsRight = row.querySelector('.drawer-song-actions-right');
      if (actionsRight) {
        let favBtn = actionsRight.querySelector('.drawer-fav-btn');
        if (isCurrentRow) {
          const song = currentPlaybackQueue[rowIdx];
          const isFav = !!(song && (song.isFav || (typeof ALL_LIBRARY_SONGS !== 'undefined' && ALL_LIBRARY_SONGS.some(s => s && s.id === song.id && s.isFav))));
          if (!favBtn) {
            favBtn = document.createElement('div');
            favBtn.className = 'drawer-fav-btn fav-btn' + (isFav ? ' active' : '');
            favBtn.setAttribute('data-song-id', song ? (song.id || '') : '');
            favBtn.title = isFav ? '已收藏' : '收藏';
            favBtn.onclick = function(e) { e.stopPropagation(); toggleQueueSongFav(rowIdx, favBtn, e); };
            favBtn.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`;
            const removeBtn = actionsRight.querySelector('.drawer-remove-btn');
            if (removeBtn) actionsRight.insertBefore(favBtn, removeBtn);
            else actionsRight.appendChild(favBtn);
          } else {
            favBtn.className = 'drawer-fav-btn fav-btn' + (isFav ? ' active' : '');
            favBtn.setAttribute('data-song-id', song ? (song.id || '') : '');
            favBtn.title = isFav ? '已收藏' : '收藏';
            const svg = favBtn.querySelector('svg');
            if (svg) svg.setAttribute('fill', isFav ? 'currentColor' : 'none');
          }
        } else if (favBtn) {
          favBtn.remove();
        }
      }
    });
  }
}

function playDiscoverSection(secIdx) {
  const sec = currentDiscoverSections[secIdx];
  if (!sec || !sec.songs || sec.songs.length === 0) return;

  isDiscoverRecommendationQueue = true;

  // 当前板块歌曲排在最前，随后连接顶部卡片与发现页余下歌曲
  const queue = (sec.songs || []).map(song => convertSongToQueueTrack(song, -1));

  (topRecommendedTracks || []).forEach((song, sIdx) => {
    if (!queue.some(q => isSameSongIdentifier(q, song))) {
      queue.push(convertSongToQueueTrack(song, sIdx));
    }
  });

  (currentDiscoverSongs || []).forEach(dSong => {
    if (!queue.some(q => isSameSongIdentifier(q, dSong))) {
      queue.push(convertSongToQueueTrack(dSong, -1));
    }
  });

  currentPlaybackQueue = queue;
  currentIndex = 0;
  if (typeof maybeAutoOpenPlayerOnSongTap === 'function') maybeAutoOpenPlayerOnSongTap();
  else openPlayerFull();
  playSongAtQueue(0);
  toast(`开始播放「${sec.title}」`);

  if (currentPlaybackQueue.length <= 3) {
    ensureMoreRecommendationsSilently();
  }
}

function playDiscoverTrack(idx) {
  const item = currentDiscoverSongs[idx];
  if (!item) return;

  isDiscoverRecommendationQueue = true;

  // 构建包含全部推荐歌曲的队列
  const queue = (topRecommendedTracks || []).map((song, sIdx) => convertSongToQueueTrack(song, sIdx));

  (currentDiscoverSongs || []).forEach(dSong => {
    const exists = queue.some(q => isSameSongIdentifier(q, dSong));
    if (!exists) {
      queue.push(convertSongToQueueTrack(dSong, -1));
    }
  });

  let targetIdx = queue.findIndex(q => isSameSongIdentifier(q, item));
  if (targetIdx === -1) {
    queue.push(convertSongToQueueTrack(item, -1));
    targetIdx = queue.length - 1;
  }

  currentPlaybackQueue = queue;
  currentIndex = targetIdx;

  if (typeof maybeAutoOpenPlayerOnSongTap === 'function') maybeAutoOpenPlayerOnSongTap();
  else openPlayerFull();
  playSongAtQueue(currentIndex);

  if (currentIndex >= currentPlaybackQueue.length - 3) {
    ensureMoreRecommendationsSilently();
  }
}

function playAllDiscoverTracks() {
  if (!currentDiscoverSongs || currentDiscoverSongs.length === 0) {
    toast('暂无可播放的推荐歌曲');
    return;
  }

  const activeCat = getDiscoverCategoryDef();
  const chartMode = isDiscoverChartMode(activeCat);

  isDiscoverRecommendationQueue = true;
  const queue = [];
  // 严格按当前展示顺序入队：榜单第 1 名就是播放队列第 1 首
  (currentDiscoverSongs || []).forEach(dSong => {
    if (!queue.some(q => isSameSongIdentifier(q, dSong))) {
      queue.push(convertSongToQueueTrack(dSong, -1));
    }
  });
  if (queue.length === 0) {
    toast('暂无可播放的推荐歌曲');
    return;
  }

  currentPlaybackQueue = queue;
  currentIndex = 0;
  if (typeof maybeAutoOpenPlayerOnSongTap === 'function') maybeAutoOpenPlayerOnSongTap();
  else openPlayerFull();
  playSongAtQueue(0);

  if (chartMode) {
    toast(`开始播放${activeCat.label}`);
    return;
  }

  toast(`开始播放${activeCat.label}`);

  if (currentPlaybackQueue.length <= 3) {
    ensureMoreRecommendationsSilently();
  }
}

function toggleDiscoverSongFav(idx) {
  const item = currentDiscoverSongs[idx];
  if (!item) return;

  let targetInLib = ALL_LIBRARY_SONGS.find(s => 
    s.id === 'online_' + item.id || 
    s.onlineId === (item.url_id || item.id) || 
    (s.title === item.name && s.artist === item.artist)
  );

  let isNowFav = false;

  if (targetInLib) {
    targetInLib.isFav = !targetInLib.isFav;
    isNowFav = targetInLib.isFav;
    const favAlb = VINYL_ALBUMS.find(a => a.id === 'alb_fav') || VINYL_ALBUMS[1];
    if (favAlb && favAlb.songs) {
      if (isNowFav) {
        if (!favAlb.songs.some(s => s.id === targetInLib.id)) {
          favAlb.songs.unshift(targetInLib);
        }
      } else {
        favAlb.songs = favAlb.songs.filter(s => s.id !== targetInLib.id);
      }
    }
  } else {
    isNowFav = true;
    targetInLib = {
      id: 'online_' + item.id,
      onlineId: item.url_id || item.id,
      source: item.source || 'netease',
      title: item.name,
      artist: item.artist,
      album: item.album || '',
      duration: item.duration || 240,
      fileUrl: '',
      urlFetchedAt: 0,
      cover: item.cover || item.pic || '',
      pic_id: item.pic_id || item.url_id || item.id,
      lyric_id: item.lyric_id || item.url_id || item.id,
      isFav: true
    };
    ALL_LIBRARY_SONGS.unshift(targetInLib);
    const favAlb = VINYL_ALBUMS.find(a => a.id === 'alb_fav') || VINYL_ALBUMS[1];
    if (favAlb && !favAlb.songs.some(s => s.id === targetInLib.id)) {
      favAlb.songs.unshift(targetInLib);
    }
    ensureSongCover(targetInLib);
  }

  // 同步当前播放队列状态
  const qSong = currentPlaybackQueue.find(s => s.id === targetInLib.id || (s.title === targetInLib.title && s.artist === targetInLib.artist));
  if (qSong) qSong.isFav = isNowFav;

  persistData();

  // 100% 精准局部更新发现页爱心图标，绝不重绘发现页，绝不刷新正方形卡片
  const cardRow = document.querySelector(`.discover-card-row[data-song-id="${item.id}"]`);
  if (cardRow) {
    const favBtn = cardRow.querySelector('.discover-card-fav');
    if (favBtn) {
      favBtn.classList.toggle('active', isNowFav);
      const svg = favBtn.querySelector('svg');
      if (svg) svg.setAttribute('fill', isNowFav ? 'currentColor' : 'none');
      if (isNowFav && typeof triggerHeartLikeAnim === 'function') {
        triggerHeartLikeAnim(favBtn, { small: true });
      } else if (!isNowFav && typeof cancelHeartLikeAnim === 'function') {
        cancelHeartLikeAnim(favBtn);
      }
    }
  }

  // 同步曲库列表（如果存在）
  const libFavBtns = document.querySelectorAll(`.fav-btn[data-song-id="${targetInLib.id}"]`);
  libFavBtns.forEach(btn => {
    btn.classList.toggle('active', isNowFav);
    const svg = btn.querySelector('svg');
    if (svg) svg.setAttribute('fill', isNowFav ? 'currentColor' : 'none');
  });

  if (typeof syncFavToNeteaseQueued === 'function') {
    syncFavToNeteaseQueued(targetInLib, isNowFav, { silent: true });
  }
  toast(isNowFav ? `已收藏《${item.name}》` : `已取消收藏《${item.name}》`);
}

function openDiscoverSongMenu(e, idx) {
  if (e && e.stopPropagation) e.stopPropagation();
  const item = currentDiscoverSongs[idx];
  if (!item) return;

  window._isSearchResultMenu = true;
  currentActionSong = {
    id: 'online_' + item.id,
    onlineId: item.url_id || item.id,
    pic_id: item.pic_id || '',
    source: item.source || 'netease',
    title: item.name,
    artist: item.artist,
    album: item.album || '',
    duration: 240,
    fileUrl: '',
    cover: item.cover || '',
    isFav: false
  };

  if (!currentActionSong.cover && (currentActionSong.pic_id || currentActionSong.onlineId)) {
    ensureSongCover(currentActionSong);
  }

  const isFav = ALL_LIBRARY_SONGS.some(itemInLib => 
    (itemInLib.id === currentActionSong.id || 
     (itemInLib.title === currentActionSong.title && itemInLib.artist === currentActionSong.artist)) && 
    itemInLib.isFav
  );

  currentActionSong.isFav = isFav;
  if (typeof updateSongMenuHeader === 'function') {
    updateSongMenuHeader(currentActionSong);
  } else {
    const legacyEl = document.getElementById('sheetSongTitle');
    if (legacyEl) legacyEl.textContent = `歌曲：${item.name}`;
  }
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
  document.getElementById('songMenuOverlay').classList.add('active');
}

/* 多音源管理引擎、连通测速与独立子页逻辑 */
const API_SOURCES_STORAGE_KEY = 'lingxi_api_sources_v1';
const API_PRIMARY_ID_KEY = 'lingxi_api_primary_source_id';
const API_FAILOVER_KEY = 'lingxi_api_failover_enabled';

const BUILTIN_API_SOURCES = [
  {
    id: 'qijieya',
    name: 'Qijieya 音源',
    desc: 'Meting 实时 302 直链，当前实测可用',
    url: 'https://api.qijieya.cn/meting/',
    protocol: 'meting',
    builtin: true
  },
  {
    id: 'gdstudio',
    name: 'GDStudio聚合解析',
    desc: '支持小芸音乐、小秋与小枸音乐搜索及高音质直链',
    url: 'https://music-api.gdstudio.xyz/api.php',
    protocol: 'gdstudio',
    builtin: true
  },
  {
    id: 'injahow',
    name: 'Injahow镜像',
    desc: 'Meting实时鉴权302播放直链',
    url: 'https://api.injahow.cn/meting/',
    protocol: 'meting',
    builtin: true
  }
];

const API_CHANNELS = {
  injahow: { title: 'Injahow镜像', desc: 'Meting实时鉴权302播放直链', url: 'https://api.injahow.cn/meting/' },
  gdstudio: { title: 'GDStudio聚合解析', desc: '多平台聚合解析通道', url: 'https://music-api.gdstudio.xyz/api.php' },
  custom: { title: '自定义音源', desc: '自建或第三方兼容接口', url: '' }
};

let apiSourceLatencyMap = {};
let editingCustomApiSourceId = null;
let isTestingApiSources = false;
let currentResolvedSourceId = '';

/* 音源健康缓存：某个源取流出错后，10 分钟内排到队尾，避免死源把每次起播都拖死。
   只记时间戳不记错误详情，成功起播或手动检测通过后立即清除。 */
const API_SOURCE_HEALTH_KEY = 'lingxi_api_source_health_v1';
const API_SOURCE_FAIL_TTL = 10 * 60 * 1000;
let apiSourceHealthMap = null;

function loadApiSourceHealthMap() {
  if (apiSourceHealthMap) return apiSourceHealthMap;
  apiSourceHealthMap = {};
  try {
    const raw = localStorage.getItem(API_SOURCE_HEALTH_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      Object.keys(parsed).forEach(id => {
        const expireAt = Number(parsed[id]) || 0;
        if (expireAt > Date.now()) apiSourceHealthMap[id] = expireAt;
      });
    }
  } catch (e) {}
  return apiSourceHealthMap;
}

function saveApiSourceHealthMap() {
  try {
    localStorage.setItem(API_SOURCE_HEALTH_KEY, JSON.stringify(loadApiSourceHealthMap()));
  } catch (e) {}
}

function isApiSourceUnhealthy(sourceId) {
  if (!sourceId) return false;
  const map = loadApiSourceHealthMap();
  const expireAt = Number(map[sourceId]) || 0;
  if (!expireAt) return false;
  if (expireAt <= Date.now()) {
    delete map[sourceId];
    saveApiSourceHealthMap();
    return false;
  }
  return true;
}

function markApiSourceUnhealthy(sourceId) {
  if (!sourceId) return;
  const map = loadApiSourceHealthMap();
  map[sourceId] = Date.now() + API_SOURCE_FAIL_TTL;
  saveApiSourceHealthMap();
}

function markApiSourceHealthy(sourceId) {
  if (!sourceId) return;
  const map = loadApiSourceHealthMap();
  if (!map[sourceId]) return;
  delete map[sourceId];
  saveApiSourceHealthMap();
}

function markCurrentApiSourceUnhealthy() {
  markApiSourceUnhealthy(currentResolvedSourceId);
}

function markCurrentApiSourceHealthy() {
  markApiSourceHealthy(currentResolvedSourceId);
}

function detectApiSourceProtocol(url, explicitProto) {
  if (explicitProto === 'gdstudio' || explicitProto === 'meting') return explicitProto;
  const u = String(url || '').toLowerCase();
  if (u.includes('api.php') || u.includes('gdstudio') || u.includes('types=')) return 'gdstudio';
  return 'meting';
}

/* 卡片副标题只放一条真实信息：接口域名。外部接口没有统一的版本号字段，
   不再用 v1.0 这类编出来的值占位；只有导入配置里显式写了 version 才展示。 */
function getApiSourceHostLabel(sourceObj) {
  if (!sourceObj) return '';
  if (sourceObj.version) return 'v' + String(sourceObj.version);
  try {
    return new URL(String(sourceObj.url || '')).hostname.replace(/^www\./i, '') || '地址无效';
  } catch (e) {
    return '地址无效';
  }
}

function getCustomApiSources() {
  try {
    const raw = localStorage.getItem(API_SOURCES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      return parsed.filter(s => s && s.id && s.url && typeof s.url === 'string');
    }
  } catch (e) {}
  return [];
}

function saveCustomApiSources(list) {
  try {
    localStorage.setItem(API_SOURCES_STORAGE_KEY, JSON.stringify(Array.isArray(list) ? list : []));
  } catch (e) {}
}

/* 音源地址归一化：忽略大小写与结尾斜杠，用于判断两条配置是否指同一个接口 */
function normalizeApiSourceUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '').toLowerCase();
}

function findBuiltinSourceByUrl(url) {
  const key = normalizeApiSourceUrl(url);
  if (!key) return null;
  return BUILTIN_API_SOURCES.find(s => normalizeApiSourceUrl(s.url) === key) || null;
}

/* 老版本会把主接口地址同时写进 yyrc_api_base，迁移后就成了与内置源重复的一张
   「私有音源」卡。这里把地址与内置源完全一致的自定义项清掉，主源指回内置项。 */
function pruneDuplicateCustomApiSources() {
  const list = getCustomApiSources();
  if (!list.length) return;
  const keep = [];
  const idRemap = {};
  list.forEach(s => {
    const dup = findBuiltinSourceByUrl(s.url);
    if (dup) idRemap[s.id] = dup.id;
    else keep.push(s);
  });
  if (keep.length === list.length) return;
  saveCustomApiSources(keep);
  const primaryId = localStorage.getItem(API_PRIMARY_ID_KEY);
  if (primaryId && idRemap[primaryId]) {
    localStorage.setItem(API_PRIMARY_ID_KEY, idRemap[primaryId]);
  }
  const legacyUrl = String(localStorage.getItem('yyrc_api_base') || '').trim();
  if (legacyUrl && findBuiltinSourceByUrl(legacyUrl)) {
    localStorage.removeItem('yyrc_api_base');
  }
}

const API_LEGACY_SOURCE_MIGRATED_KEY = 'lingxi_api_legacy_source_migrated_v1';

function ensureMigratedCustomApiSource() {
  if (localStorage.getItem(API_LEGACY_SOURCE_MIGRATED_KEY) === '1') return;
  const customList = getCustomApiSources();
  const legacyUrl = String(localStorage.getItem('yyrc_api_base') || '').trim();
  if (
    legacyUrl &&
    /^https?:\/\//i.test(legacyUrl) &&
    !legacyUrl.includes('injahow') &&
    !legacyUrl.includes('gdstudio') &&
    !findBuiltinSourceByUrl(legacyUrl) &&
    !customList.some(s => normalizeApiSourceUrl(s.url) === normalizeApiSourceUrl(legacyUrl))
  ) {
    const migrated = {
      id: 'custom_' + Date.now().toString(36),
      name: '私有音源',
      url: legacyUrl,
      protocol: 'auto',
      builtin: false
    };
    customList.push(migrated);
    saveCustomApiSources(customList);
    if (!localStorage.getItem(API_PRIMARY_ID_KEY)) {
      localStorage.setItem(API_PRIMARY_ID_KEY, migrated.id);
    }
  }
  try {
    localStorage.setItem(API_LEGACY_SOURCE_MIGRATED_KEY, '1');
  } catch (e) {}
}

function getAllApiSources() {
  pruneDuplicateCustomApiSources();
  ensureMigratedCustomApiSource();
  const customs = getCustomApiSources().map(s => Object.assign({}, s, { builtin: false }));
  return [...BUILTIN_API_SOURCES.map(s => Object.assign({}, s)), ...customs];
}

/* 老版本默认主源是已失效的 gdstudio / injahow，一次性迁到当前可用源，
   否则每次起播都要先等主源超时再切，播放会一直卡在「网络抖动」重连 */
const API_PRIMARY_MIGRATED_KEY = 'lingxi_api_primary_migrated_v2';

function migrateDeadPrimaryApiSource() {
  try {
    if (localStorage.getItem(API_PRIMARY_MIGRATED_KEY) === '1') return;
    const storedId = localStorage.getItem(API_PRIMARY_ID_KEY);
    const deadIds = ['gdstudio', 'injahow'];
    if (storedId && deadIds.includes(storedId)) {
      localStorage.setItem(API_PRIMARY_ID_KEY, 'qijieya');
      currentApiBase = METING_AUDIO_BASE;
      localStorage.setItem('yyrc_api_base', currentApiBase);
    } else if (!storedId) {
      const base = String(currentApiBase || '');
      if (!base || base.includes('gdstudio') || base.includes('injahow')) {
        currentApiBase = METING_AUDIO_BASE;
        localStorage.setItem('yyrc_api_base', currentApiBase);
      }
    }
    localStorage.setItem(API_PRIMARY_MIGRATED_KEY, '1');
  } catch (e) {}
}

function getPrimaryApiSourceId() {
  migrateDeadPrimaryApiSource();
  const all = getAllApiSources();
  const storedId = localStorage.getItem(API_PRIMARY_ID_KEY);
  if (storedId && all.some(s => s.id === storedId)) return storedId;
  const base = String(currentApiBase || localStorage.getItem('yyrc_api_base') || '');
  if (base.includes('injahow')) return 'injahow';
  if (base.includes('gdstudio') || !base) return 'gdstudio';
  const matched = all.find(s => s.url === base);
  return matched ? matched.id : 'qijieya';
}

function getPrimaryApiSource() {
  const all = getAllApiSources();
  const pid = getPrimaryApiSourceId();
  return all.find(s => s.id === pid) || all[0];
}

function isApiFailoverEnabled() {
  const val = localStorage.getItem(API_FAILOVER_KEY);
  return val === null ? true : val === '1';
}

function toggleApiFailoverSetting() {
  const next = !isApiFailoverEnabled();
  localStorage.setItem(API_FAILOVER_KEY, next ? '1' : '0');
  syncApiFailoverToggleUI();
  toast(next ? '已开启主源失败自动切换备用源' : '已关闭多源自动切换');
}

function syncApiFailoverToggleUI() {
  const sw = document.getElementById('apiFailoverToggle');
  if (sw) sw.classList.toggle('active', isApiFailoverEnabled());
}

function getOrderedActiveApiSources() {
  const all = getAllApiSources();
  const pid = getPrimaryApiSourceId();
  const primary = all.find(s => s.id === pid) || all[0];
  if (!isApiFailoverEnabled()) return primary ? [primary] : [];
  const ordered = [primary, ...all.filter(s => s.id !== primary.id)].filter(Boolean);
  const healthy = ordered.filter(s => !isApiSourceUnhealthy(s.id));
  return healthy.length ? healthy : ordered;
}

function buildApiSearchUrl(sourceObj, platform, keyword, count, page) {
  if (!sourceObj || !sourceObj.url) return '';
  const base = sourceObj.url.trim();
  const sep = base.includes('?') ? '&' : '?';
  const proto = detectApiSourceProtocol(base, sourceObj.protocol);
  const kw = encodeURIComponent(keyword || '');
  const srv = platform || 'netease';
  if (proto === 'gdstudio') {
    const safeCount = Math.min(50, Math.max(1, Number(count) || 30));
    return `${base}${sep}types=search&count=${safeCount}&source=${srv}&pages=${page || 1}&name=${kw}`;
  }
  return `${base}${sep}server=${srv}&type=search&id=${kw}`;
}

/* 用 audio 元素只取元数据来验证真实可播性：302 跳转与跨域都不影响，
   不会把整首音频读进内存（原生 fetch 会读完整个响应，不能拿来探测音频）。 */
function probeAudioPlayable(url, timeoutMs) {
  return new Promise(resolve => {
    if (!url) {
      resolve({ ok: false, duration: 0 });
      return;
    }
    let settled = false;
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    const finish = (ok, duration) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch (e) {}
      resolve({ ok: !!ok, duration: Number(duration) || 0 });
    };
    const timer = setTimeout(() => finish(false, 0), timeoutMs || 5000);
    audio.addEventListener('loadedmetadata', () => finish(true, audio.duration));
    audio.addEventListener('error', () => finish(false, 0));
    try {
      audio.src = url;
      audio.load();
    } catch (e) {
      finish(false, 0);
    }
  });
}

async function probeAudioPlayableReliable(url, timeoutMs) {
  const first = await probeAudioPlayable(url, timeoutMs);
  if (first.ok) return first;
  await new Promise(resolve => setTimeout(resolve, 300));
  return probeAudioPlayable(url, timeoutMs);
}

/* 探测一个音源的真实能力：能否搜索、能否取到可解码的音频流。
   auto 协议先按 Meting 试，再按 GDStudio 试，返回实际可用的协议。 */
async function probeApiSourceCapabilities(sourceObj, options) {
  const opts = options || {};
  const base = String(sourceObj && sourceObj.url || '').trim();
  const result = {
    ok: false,
    searchable: false,
    streamable: false,
    protocol: '',
    ms: 0,
    reason: ''
  };
  if (!/^https?:\/\//i.test(base)) {
    result.reason = '接口地址格式不正确';
    return result;
  }

  const tryProtocol = async (proto) => {
    const src = { url: base, protocol: proto };
    const t0 = performance.now();
    let searchable = false;
    let sample = null;
    try {
      const searchUrl = buildApiSearchUrl(src, 'netease', opts.keyword || '起风了', 3, 1);
      const res = await universalFetch(searchUrl, { timeout: opts.searchTimeout || 5000 });
      if (res && res.ok) {
        const text = await res.text();
        let data = null;
        try { data = JSON.parse(text); } catch (e) {}
        if (Array.isArray(data) && data.length > 0) {
          searchable = true;
          sample = data[0];
        }
      }
    } catch (e) {}
    const ms = Math.max(1, Math.round(performance.now() - t0));

    let streamable = false;
    if (opts.stream !== false) {
      try {
        const sep = base.includes('?') ? '&' : '?';
        let audioUrl = '';
        if (proto === 'meting') {
          audioUrl = `${base}${sep}server=netease&type=url&id=1330348068`;
        } else {
          const urlApi = `${base}${sep}types=url&id=1330348068&source=netease&br=320`;
          const uRes = await universalFetch(urlApi, { timeout: opts.searchTimeout || 5000 });
          if (uRes && uRes.ok) {
            const uData = await uRes.json();
            if (uData && typeof uData.url === 'string' && /^https?:\/\//i.test(uData.url)) {
              audioUrl = uData.url;
            }
          }
        }
        if (audioUrl) {
          const probe = await probeAudioPlayableReliable(audioUrl, opts.streamTimeout || 5000);
          streamable = probe.ok && (!probe.duration || probe.duration > 35);
        }
      } catch (e) {}
    }

    if (searchable || streamable) {
      return { searchable, streamable, ms, protocol: proto, sample };
    }
    return null;
  };

  if (sourceObj.protocol === 'meting' || sourceObj.protocol === 'gdstudio') {
    const one = await tryProtocol(sourceObj.protocol);
    if (one) {
      result.ok = true;
      result.searchable = one.searchable;
      result.streamable = one.streamable;
      result.protocol = one.protocol;
      result.ms = one.ms;
      result.reason = one.searchable ? '' : '该音源不支持搜索，仅可用于取流';
      return result;
    }
    result.reason = '接口无响应或返回内容不可用';
    return result;
  }

  const meting = await tryProtocol('meting');
  if (meting) {
    result.ok = true;
    result.searchable = meting.searchable;
    result.streamable = meting.streamable;
    result.protocol = 'meting';
    result.ms = meting.ms;
    result.reason = meting.searchable ? '' : '该音源不支持搜索，仅可用于取流';
    return result;
  }
  const gd = await tryProtocol('gdstudio');
  if (gd) {
    result.ok = true;
    result.searchable = gd.searchable;
    result.streamable = gd.streamable;
    result.protocol = 'gdstudio';
    result.ms = gd.ms;
    result.reason = gd.searchable ? '' : '该音源不支持搜索，仅可用于取流';
    return result;
  }
  result.reason = '搜索与取流都失败，请检查地址或协议';
  return result;
}

/* 官方直连补位：匿名/登录态都能取到完整曲目（免费曲给 320k，版权受限曲直接空）
   只认完整曲目：带 freeTrialInfo 或码率低于 128k 的试听残片一律拒绝 */
const NETEASE_QUALITY_BR = { '128': 128000, '192': 192000, '320': 320000 };

async function resolveNeteaseOfficialAudioUrl(songId, quality) {
  const br = NETEASE_QUALITY_BR[String(quality || '320')] || 320000;
  const path = '/api/song/enhance/player/url?ids=%5B' + encodeURIComponent(String(songId)) + '%5D&br=' + br;
  let data = null;
  try {
    if (typeof neteaseAuthedGet === 'function') data = await neteaseAuthedGet(path, 6000);
  } catch (e) {}
  if (!data) {
    try {
      const res = await universalFetch('https://music.163.com' + path, { timeout: 6000 });
      if (res && res.ok) data = await res.json();
    } catch (e) {}
  }
  const item = data && Array.isArray(data.data) ? data.data[0] : null;
  if (!item || !item.url || typeof item.url !== 'string' || !item.url.startsWith('http')) return '';
  if (item.freeTrialInfo) return '';
  const realBr = Number(item.br) || 0;
  if (realBr && realBr < 128000) return '';
  return item.url.replace(/^http:\/\//i, 'https://');
}

async function resolveAudioUrlViaSources(songId, platform, quality, allowTrialFallback) {
  if (!songId) return '';
  currentResolvedSourceId = '';
  const ordered = getOrderedActiveApiSources();
  const srv = platform || 'netease';
  const br = quality || (typeof currentAudioQuality !== 'undefined' ? currentAudioQuality : 320);

  /* 小蜗（酷我）：星海 kw 通道直出 320k 整曲，失败再退官方 anti 整曲，绝不返回试听片段 */
  if (srv === 'kuwo') {
    const meta = (typeof KUWO_SONG_META_CACHE !== 'undefined' && KUWO_SONG_META_CACHE[String(songId)]) || {};
    if (typeof resolveKuwoMingjianUrl === 'function') {
      const kwUrl = await resolveKuwoMingjianUrl(String(songId), meta.name, meta.singer, meta.interval, br);
      if (kwUrl) return kwUrl;
    }
    if (typeof resolveKuwoAntiUrl === 'function') {
      const antiUrl = await resolveKuwoAntiUrl(String(songId));
      if (antiUrl) return antiUrl;
    }
    return '';
  }

  /* 小秋 / 小枸：优先走民间后端取完整音源（官方通道只对免费曲签名，常是试听或空地址） */
  if (srv === 'tencent' && typeof resolveTencentMingjianUrl === 'function') {
    const meta = (typeof TENCENT_SONG_META_CACHE !== 'undefined' && TENCENT_SONG_META_CACHE[String(songId)]) || {};
    const mjUrl = await resolveTencentMingjianUrl(String(songId), meta.name, meta.singer, meta.interval, br);
    if (mjUrl) return mjUrl;
  }
  if (srv === 'kugou' && typeof resolveKugouMingjianUrl === 'function') {
    const albumId = (typeof KUGOU_ALBUM_ID_CACHE !== 'undefined' && KUGOU_ALBUM_ID_CACHE[String(songId)]) || '';
    const mjUrl = await resolveKugouMingjianUrl(String(songId), albumId, br);
    if (mjUrl) return mjUrl;
  }

  /* 民间后端不可用时再退官方直连（仅免费曲目有流） */
  if (srv === 'tencent' && typeof resolveTencentAudioUrl === 'function') {
    const tencentUrl = await resolveTencentAudioUrl(String(songId));
    if (tencentUrl) return tencentUrl;
  }
  if (srv === 'kugou' && typeof resolveKugouAudioUrl === 'function') {
    const kugouUrl = await resolveKugouAudioUrl(String(songId));
    if (kugouUrl) return kugouUrl;
  }

  /* 最后兜底：同名整曲换源（酷狗现成整曲走星海 320k），再退酷我民间通道 */
  if ((srv === 'tencent' || srv === 'kugou') && typeof resolveSwappedFullTrackUrl === 'function') {
    const meta = srv === 'tencent'
      ? ((typeof TENCENT_SONG_META_CACHE !== 'undefined' && TENCENT_SONG_META_CACHE[String(songId)]) || {})
      : ((typeof KUGOU_SONG_META_CACHE !== 'undefined' && KUGOU_SONG_META_CACHE[String(songId)]) || {});
    const swappedUrl = await resolveSwappedFullTrackUrl(meta.name, meta.singer, meta.interval);
    if (swappedUrl) return swappedUrl;
  }

  for (const src of ordered) {
    const base = String(src.url || '').trim();
    if (!base) continue;
    const sep = base.includes('?') ? '&' : '?';
    const proto = detectApiSourceProtocol(base, src.protocol);

    if (proto === 'gdstudio') {
      try {
        const urlApi = `${base}${sep}types=url&id=${songId}&source=${srv}&br=${br}`;
        const uRes = await universalFetch(urlApi, { timeout: 2800 });
        if (uRes && uRes.ok) {
          const uData = await uRes.json();
          if (uData && uData.url && typeof uData.url === 'string' && uData.url.startsWith('http')) {
            if (!allowTrialFallback || !uData.url.includes('musicrep-ts')) {
              currentResolvedSourceId = src.id;
              return uData.url;
            }
          }
        }
      } catch (e) {}
    } else {
      currentResolvedSourceId = src.id;
      return `${base}${sep}server=${srv}&type=url&id=${encodeURIComponent(String(songId))}`;
    }
  }

  /* 民间音源全部不可用时，退官方直连（仅小芸音乐） */
  if (srv === 'netease') {
    try {
      const official = await resolveNeteaseOfficialAudioUrl(songId, br);
      if (official) {
        currentResolvedSourceId = '';
        return official;
      }
    } catch (e) {}
  }

  currentResolvedSourceId = '';
  return buildMetingAudioUrl(srv, songId);
}

function selectPrimaryApiSource(id) {
  const all = getAllApiSources();
  const target = all.find(s => s.id === id);
  if (!target) return;
  markApiSourceHealthy(target.id);
  localStorage.setItem(API_PRIMARY_ID_KEY, target.id);
  currentApiBase = target.url;
  localStorage.setItem('yyrc_api_base', currentApiBase);
  updateApiDescText();
  const stack = document.getElementById('apiSourceCardsStack');
  const cards = stack ? stack.querySelectorAll('.api-source-card[data-source-id]') : null;
  if (cards && cards.length === all.length) {
    cards.forEach(card => {
      const active = card.getAttribute('data-source-id') === target.id;
      card.classList.toggle('is-active', active);
      const sw = card.querySelector('.blue-toggle-switch');
      if (sw) sw.classList.toggle('active', active);
    });
  } else {
    renderApiSourcesSubpage();
  }
}

function getApiSourceLatencyText(sourceId) {
  const info = apiSourceLatencyMap[sourceId];
  if (!info) return '';
  if (info.state === 'testing') return '检测中';
  if (info.state === 'ok') return `${Math.max(1, Number(info.ms) || 0)}ms`;
  if (info.state === 'stream') return '仅取流';
  if (info.state === 'fail') return '不可用';
  return '';
}

function renderApiSourcesSubpage() {
  const stack = document.getElementById('apiSourceCardsStack');
  const primaryId = getPrimaryApiSourceId();
  const all = getAllApiSources();

  if (stack) {
    stack.innerHTML = all.map(s => {
      const isSelected = s.id === primaryId;
      const subText = getApiSourceHostLabel(s);
      const statusText = getApiSourceLatencyText(s.id);
      const statusHtml = statusText ? `<span class="api-source-card-status">（${escapeHtml(statusText)}）</span>` : '';
      const editBtnHtml = s.builtin ? '' : `
        <button type="button" class="api-source-icon-btn ripple-btn" onclick="event.stopPropagation(); openApiSourceFormModal('${escapeHtml(s.id)}')" title="编辑音源" aria-label="编辑音源">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        </button>
      `;
      const deleteBtnHtml = s.builtin ? '' : `
        <button type="button" class="api-source-icon-btn is-delete ripple-btn" onclick="event.stopPropagation(); confirmDeleteCustomApiSource('${escapeHtml(s.id)}')" title="删除音源" aria-label="删除音源">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
        </button>
      `;

      return `
        <div class="api-source-card ripple-btn ${isSelected ? 'is-active' : ''}" data-source-id="${escapeHtml(s.id)}" title="${escapeHtml(s.url || '')}" onclick="selectPrimaryApiSource('${escapeHtml(s.id)}')">
          <div class="api-card-texts">
            <span class="api-source-card-title">${escapeHtml(s.name)}${statusHtml}</span>
            <span class="api-source-card-sub">${escapeHtml(subText)}</span>
          </div>
          <div class="api-card-right">
            ${editBtnHtml}
            ${deleteBtnHtml}
            <div class="blue-toggle-switch ${isSelected ? 'active' : ''}" onclick="event.stopPropagation(); selectPrimaryApiSource('${escapeHtml(s.id)}')"></div>
          </div>
        </div>
      `;
    }).join('');
  }
}

function deriveApiSourceNameFromUrl(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./i, '');
    const main = host.split('.')[0] || '自定义音源';
    return main.charAt(0).toUpperCase() + main.slice(1) + '音源';
  } catch (e) {
    return '自定义音源';
  }
}

function quickAddApiSourceFromInput() {
  const input = document.getElementById('apiQuickUrlInput');
  const url = input ? input.value.trim() : '';
  if (!url) {
    openApiSourceFormModal(null);
    return;
  }
  if (!/^https?:\/\/.+/i.test(url)) {
    toast('请输入以http或https开头的接口地址');
    return;
  }
  const list = getCustomApiSources();
  if (list.some(s => s.url === url)) {
    toast('该音源地址已存在');
    return;
  }
  const newItem = {
    id: 'custom_' + Date.now().toString(36),
    name: deriveApiSourceNameFromUrl(url),
    url: url,
    protocol: 'auto',
    builtin: false
  };
  list.push(newItem);
  saveCustomApiSources(list);
  localStorage.setItem(API_PRIMARY_ID_KEY, newItem.id);
  currentApiBase = url;
  localStorage.setItem('yyrc_api_base', currentApiBase);
  if (input) input.value = '';
  renderApiSourcesSubpage();
  updateApiDescText();
  toast(`已添加并启用「${newItem.name}」`);
}

function triggerApiSourceJsonImport() {
  const input = document.getElementById('apiSourceJsonFileInput');
  if (input) {
    input.value = '';
    input.click();
  }
}

function handleApiSourceJsonImport(event) {
  const file = event && event.target && event.target.files && event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || ''));
      const rawItems = Array.isArray(parsed)
        ? parsed
        : (Array.isArray(parsed && parsed.sources) ? parsed.sources : [parsed]);
      const list = getCustomApiSources();
      let addedCount = 0;
      let firstAdded = null;
      rawItems.forEach((item, idx) => {
        if (!item || typeof item.url !== 'string') return;
        const url = item.url.trim();
        if (!/^https?:\/\/.+/i.test(url)) return;
        if (findBuiltinSourceByUrl(url)) return;
        const urlKey = normalizeApiSourceUrl(url);
        if (list.some(s => normalizeApiSourceUrl(s.url) === urlKey)) return;
        const name = String(item.name || item.title || deriveApiSourceNameFromUrl(url)).trim().slice(0, 24);
        const protocol = (item.protocol === 'gdstudio' || item.protocol === 'meting') ? item.protocol : 'auto';
        const rawVersion = String(item.version || '').trim().replace(/^v/i, '');
        const version = /^\d+(\.\d+){0,3}$/.test(rawVersion) ? rawVersion : '';
        const entry = {
          id: 'custom_' + Date.now().toString(36) + '_' + idx,
          name: name || '自定义音源',
          url,
          protocol,
          version,
          builtin: false
        };
        list.push(entry);
        if (!firstAdded) firstAdded = entry;
        addedCount += 1;
      });
      if (addedCount === 0) {
        toast('没有可导入的新音源，配置可能已存在或指向内置地址');
        return;
      }
      saveCustomApiSources(list);
      if (firstAdded) {
        localStorage.setItem(API_PRIMARY_ID_KEY, firstAdded.id);
        currentApiBase = firstAdded.url;
        localStorage.setItem('yyrc_api_base', currentApiBase);
      }
      renderApiSourcesSubpage();
      updateApiDescText();
      toast(`已导入${addedCount}个音源，已启用「${firstAdded ? firstAdded.name : ''}」`);
    } catch (e) {
      toast('JSON文件格式不正确');
    }
  };
  reader.readAsText(file, 'utf-8');
}

function exportApiSourceConfig() {
  const list = getCustomApiSources();
  if (!list.length) {
    toast('还没有自定义音源可导出');
    return;
  }
  const payload = {
    type: 'lingxi-api-sources',
    version: 1,
    exportedAt: new Date().toISOString(),
    sources: list.map(s => ({
      name: s.name,
      url: s.url,
      protocol: s.protocol || 'auto',
      version: s.version || ''
    }))
  };
  const json = JSON.stringify(payload, null, 2);
  if (window.AndroidBridge && typeof window.AndroidBridge.exportBackupWithPicker === 'function') {
    window.AndroidBridge.exportBackupWithPicker(json, 'lingxi-api-sources.json');
    toast('已打开保存位置，选择目录即可导出');
    return;
  }
  try {
    const blob = new Blob([json], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'lingxi-api-sources.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    toast('音源配置已导出');
  } catch (e) {
    toast('导出失败，请重试');
  }
}

/* 恢复曲库备份后立即刷新主源，避免 currentApiBase 还停留在旧地址 */
function refreshApiSourceStateAfterRestore() {
  const primary = getPrimaryApiSource();
  if (primary && primary.url) {
    currentApiBase = primary.url;
    localStorage.setItem('yyrc_api_base', currentApiBase);
  }
  apiSourceLatencyMap = {};
  updateApiDescText();
  renderApiSourcesSubpage();
}

function openApiSourcesSubpage() {
  const el = document.getElementById('viewApiSourcesSubpage');
  if (!el) return;
  closeApiSourceMenu();
  renderApiSourcesSubpage();
  el.classList.add('active');
  // 首次进入自动测一轮，卡片上直接给出真实延迟；之后可点「重新检测」
  if (!isTestingApiSources && !Object.keys(apiSourceLatencyMap).length) {
    setTimeout(() => {
      if (document.getElementById('viewApiSourcesSubpage').classList.contains('active')) {
        testAllApiSourcesLatency();
      }
    }, 120);
  }
}

/* 音源接口右上角菜单：1:1 复用全站 .square-nav-menu + has-leading-icon 规范 */
function renderApiSourceMenu() {
  const menu = document.getElementById('apiSourceMenu');
  if (!menu) return;
  const busy = isTestingApiSources;
  menu.innerHTML = '' +
    '<div class="square-nav-option has-leading-icon ripple-btn" onclick="closeAllPageMenus(); openApiSourceFormModal(null)">' +
      '<svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="3.5" x2="12" y2="20.5"/><line x1="3.5" y1="12" x2="20.5" y2="12"/></svg>' +
      '<span class="square-nav-option-text">新建音源</span>' +
    '</div>' +
    '<div class="square-nav-divider"></div>' +
    '<div class="square-nav-option has-leading-icon ripple-btn" onclick="closeAllPageMenus(); triggerApiSourceJsonImport()">' +
      '<svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>' +
      '<span class="square-nav-option-text">导入配置</span>' +
    '</div>' +
    '<div class="square-nav-option has-leading-icon ripple-btn" onclick="closeAllPageMenus(); exportApiSourceConfig()">' +
      '<svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>' +
      '<span class="square-nav-option-text">导出配置</span>' +
    '</div>' +
    '<div class="square-nav-divider"></div>' +
    '<div class="square-nav-option has-leading-icon ripple-btn" onclick="closeAllPageMenus(); testAllApiSourcesLatency()">' +
      '<svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>' +
      '<span class="square-nav-option-text">' + (busy ? '正在检测' : '重新检测') + '</span>' +
    '</div>';
}
window.renderApiSourceMenu = renderApiSourceMenu;

function toggleApiSourceMenu(ev) {
  if (ev) ev.stopPropagation();
  const menu = document.getElementById('apiSourceMenu');
  const btn = document.getElementById('apiSourceMoreBtn');
  if (!menu) return;
  const willOpen = !menu.classList.contains('open');
  closeAllPageMenus();
  if (!willOpen) return;
  renderApiSourceMenu();
  menu.classList.add('open');
  if (btn) btn.classList.add('active');
}

function closeApiSourceMenu() {
  const menu = document.getElementById('apiSourceMenu');
  const btn = document.getElementById('apiSourceMoreBtn');
  if (menu) menu.classList.remove('open');
  if (btn) btn.classList.remove('active');
}

function closeApiSourcesSubpage() {
  closeAllPageMenus();
  const el = document.getElementById('viewApiSourcesSubpage');
  if (el) el.classList.remove('active');
  updateApiDescText();
}

function openApiConfigModal() {
  openApiSourcesSubpage();
}

function closeApiConfigModal(e) {
  const el = document.getElementById('apiConfigModal');
  if (el) el.classList.remove('active');
}

/* 全站通用自定义下拉选择框控制器（1:1 对齐 hhznx，彻底替代原生 select） */
function closeAllCustomSelects(exceptId) {
  document.querySelectorAll('.custom-select-menu.open').forEach(menu => {
    if (exceptId && menu.id === exceptId + 'Menu') return;
    menu.classList.remove('open', 'open-upward');
  });
  document.querySelectorAll('.custom-select-card.active').forEach(card => {
    if (exceptId && card.id === exceptId + 'Trigger') return;
    card.classList.remove('active');
  });
}

function syncCustomSelectUI(selectId, value) {
  const input = document.getElementById(selectId);
  const label = document.getElementById(selectId + 'Label');
  const menu = document.getElementById(selectId + 'Menu');
  const val = String(value || (input ? input.value : '') || '');
  if (input) input.value = val;
  if (menu) {
    let matchedLabel = '';
    menu.querySelectorAll('.custom-select-item').forEach(item => {
      const isSelected = item.getAttribute('data-value') === val;
      item.classList.toggle('selected', isSelected);
      const check = item.querySelector('.custom-select-check');
      if (check) check.style.display = isSelected ? 'block' : 'none';
      if (isSelected) {
        const textEl = item.querySelector('.custom-select-item-text');
        if (textEl) matchedLabel = textEl.textContent.trim();
      }
    });
    if (label && matchedLabel) label.textContent = matchedLabel;
  }
}

function toggleCustomSelect(selectId, ev) {
  if (ev) ev.stopPropagation();
  const menu = document.getElementById(selectId + 'Menu');
  const trigger = document.getElementById(selectId + 'Trigger');
  if (!menu || !trigger) return;
  const wasOpen = menu.classList.contains('open');
  closeAllCustomSelects();
  if (wasOpen) return;
  if (document.activeElement && document.activeElement !== trigger && typeof document.activeElement.blur === 'function') {
    try { document.activeElement.blur(); } catch (e) {}
  }

  // 若下方空间不足 165px 自动向上展开，防止在底部抽屉内被裁切
  const rect = trigger.getBoundingClientRect();
  const sheetCard = trigger.closest('.sheet-modal-card');
  const limitBottom = sheetCard ? sheetCard.getBoundingClientRect().bottom - 72 : window.innerHeight - 20;
  const spaceBelow = limitBottom - rect.bottom;
  menu.classList.toggle('open-upward', spaceBelow < 165);
  menu.classList.add('open');
  trigger.classList.add('active');
  if (selectId === 'editPlaylistVisibilitySelect' && typeof setEditPlaylistActiveField === 'function') {
    setEditPlaylistActiveField(trigger);
  }
}

function selectCustomSelectOption(selectId, val, displayLabel) {
  syncCustomSelectUI(selectId, val);
  const label = document.getElementById(selectId + 'Label');
  if (label && displayLabel) label.textContent = displayLabel;
  closeAllCustomSelects();
  if (selectId === 'apiSourceProtoSelect') {
    updateApiSourceFormBtnState();
  } else if (selectId === 'editPlaylistVisibilitySelect' && typeof updateEditPlaylistBtnState === 'function') {
    updateEditPlaylistBtnState();
  }
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('.custom-select-wrapper')) {
    closeAllCustomSelects();
  }
});

function openApiSourceFormModal(sourceId) {
  const overlay = document.getElementById('apiSourceFormModal');
  const titleEl = document.getElementById('apiSourceFormTitle');
  const nameInput = document.getElementById('apiSourceNameInput');
  const urlInput = document.getElementById('apiSourceUrlInput');
  const protoSelect = document.getElementById('apiSourceProtoSelect');
  if (!overlay) return;

  closeAllCustomSelects();
  editingCustomApiSourceId = sourceId || null;
  const existing = sourceId ? getCustomApiSources().find(s => s.id === sourceId) : null;
  if (titleEl) titleEl.textContent = existing ? '编辑自定义音源' : '添加自定义音源';
  if (nameInput) nameInput.value = existing ? (existing.name || '') : '';
  if (urlInput) urlInput.value = existing ? (existing.url || '') : '';
  const protoVal = existing ? (existing.protocol || 'auto') : 'auto';
  if (protoSelect) protoSelect.value = protoVal;
  syncCustomSelectUI('apiSourceProtoSelect', protoVal);

  updateApiSourceFormBtnState();
  overlay.classList.add('active');
  if (nameInput) {
    try { nameInput.focus(); } catch (e) {}
  }
}

function closeApiSourceFormModal(e) {
  const overlay = document.getElementById('apiSourceFormModal');
  if (!overlay) return;
  if (e && e.target !== overlay && !e.target.closest('.sheet-close-x')) return;
  closeAllCustomSelects();
  if (document.activeElement && overlay.contains(document.activeElement)) {
    try { document.activeElement.blur(); } catch (err) {}
  }
  overlay.classList.remove('active');
}

function updateApiSourceFormBtnState() {
  const nameInput = document.getElementById('apiSourceNameInput');
  const urlInput = document.getElementById('apiSourceUrlInput');
  const btn = document.getElementById('apiSourceSubmitBtn');
  if (!btn) return;
  const nameVal = nameInput ? nameInput.value.trim() : '';
  const urlVal = urlInput ? urlInput.value.trim() : '';
  const valid = nameVal.length > 0 && /^https?:\/\/.+/i.test(urlVal);
  btn.classList.toggle('modified', valid);
}

function persistApiSourceEntry(options) {
  const opts = options || {};
  const name = opts.name;
  const url = opts.url;
  const protocol = opts.protocol || 'auto';
  const enable = !!opts.enable;
  const wasEditing = !!editingCustomApiSourceId;

  const list = getCustomApiSources();
  let savedId = editingCustomApiSourceId;
  if (savedId) {
    const idx = list.findIndex(s => s.id === savedId);
    if (idx !== -1) {
      list[idx] = Object.assign({}, list[idx], { name, url, protocol });
      delete apiSourceLatencyMap[savedId];
      markApiSourceHealthy(savedId);
    }
  } else {
    savedId = 'custom_' + Date.now().toString(36);
    list.push({ id: savedId, name, url, protocol, builtin: false });
  }
  saveCustomApiSources(list);

  // 只有检测通过且是新增或正在使用的源才自动切主源；检测失败只保存不启用
  if (enable && (!wasEditing || getPrimaryApiSourceId() === savedId)) {
    localStorage.setItem(API_PRIMARY_ID_KEY, savedId);
    currentApiBase = url;
    localStorage.setItem('yyrc_api_base', currentApiBase);
    if (opts.searchable !== false && Number(opts.probeMs) > 0) {
      apiSourceLatencyMap[savedId] = { state: 'ok', ms: Math.max(1, Number(opts.probeMs)) };
    } else if (opts.searchable === false) {
      apiSourceLatencyMap[savedId] = { state: 'stream' };
    }
  } else if (!enable && getPrimaryApiSourceId() === savedId) {
    // 编辑的是当前主源但没通过检测，退回第一个内置源，避免继续拿坏地址起播
    const fallback = BUILTIN_API_SOURCES[0];
    localStorage.setItem(API_PRIMARY_ID_KEY, fallback.id);
    currentApiBase = fallback.url;
    localStorage.setItem('yyrc_api_base', currentApiBase);
  }

  const suffix = opts.searchable === false ? '，该源仅用于取流' : '';
  editingCustomApiSourceId = null;
  closeApiSourceFormModal();
  renderApiSourcesSubpage();
  updateApiDescText();
  if (wasEditing) {
    toast(enable ? `已更新音源「${name}」${suffix}` : `已保存音源「${name}」，未启用`);
  } else {
    toast(enable ? `已添加并切换至「${name}」${suffix}` : `已保存音源「${name}」，未启用`);
  }
}

async function saveApiSourceForm() {
  const nameInput = document.getElementById('apiSourceNameInput');
  const urlInput = document.getElementById('apiSourceUrlInput');
  const protoSelect = document.getElementById('apiSourceProtoSelect');
  const name = nameInput ? nameInput.value.trim() : '';
  const url = urlInput ? urlInput.value.trim() : '';
  const protocol = protoSelect ? protoSelect.value : 'auto';

  if (!name) {
    toast('请输入音源名称');
    return;
  }
  if (!/^https?:\/\/.+/i.test(url)) {
    toast('请输入以http或https开头的接口地址');
    return;
  }

  const builtinDup = findBuiltinSourceByUrl(url);
  if (builtinDup && !editingCustomApiSourceId) {
    selectPrimaryApiSource(builtinDup.id);
    closeApiSourceFormModal();
    toast(`该地址与内置音源重复，已直接选用「${builtinDup.name}」`);
    return;
  }

  const key = normalizeApiSourceUrl(url);
  const customDup = getCustomApiSources().find(s => s.id !== editingCustomApiSourceId && normalizeApiSourceUrl(s.url) === key);
  if (customDup) {
    toast(`该音源地址已存在「${customDup.name}」`);
    return;
  }

  const btn = document.getElementById('apiSourceSubmitBtn');
  const oldText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = '正在检测';
  }
  let probe = null;
  try {
    probe = await probeApiSourceCapabilities({ url, protocol }, { stream: true });
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = oldText || '保存音源';
    }
  }

  const formEl = document.getElementById('apiSourceFormModal');
  if (!formEl || !formEl.classList.contains('active')) return;

  if (!probe || !probe.ok) {
    const reason = (probe && probe.reason) ? probe.reason : '接口无响应';
    if (typeof openUniversalConfirm === 'function') {
      openUniversalConfirm({
        title: '音源未通过检测',
        desc: `${reason}。仍要保存吗？保存后不会自动启用，避免影响当前播放。`,
        confirmText: '仍然保存',
        isDanger: false,
        onConfirm: () => {
          persistApiSourceEntry({
            name,
            url,
            protocol: protocol === 'auto' ? 'auto' : protocol,
            enable: false
          });
        }
      });
    } else {
      persistApiSourceEntry({ name, url, protocol, enable: false });
    }
    return;
  }

  persistApiSourceEntry({
    name,
    url,
    protocol: probe.protocol || protocol,
    enable: true,
    searchable: probe.searchable,
    probeMs: probe.ms
  });
}

function confirmDeleteCustomApiSource(sourceId) {
  const list = getCustomApiSources();
  const target = list.find(s => s.id === sourceId);
  if (!target) return;
  const doDelete = () => {
    const next = getCustomApiSources().filter(s => s.id !== sourceId);
    saveCustomApiSources(next);
    delete apiSourceLatencyMap[sourceId];
    markApiSourceHealthy(sourceId);
    if (getPrimaryApiSourceId() === sourceId) {
      const fallback = BUILTIN_API_SOURCES[0];
      localStorage.setItem(API_PRIMARY_ID_KEY, fallback.id);
      currentApiBase = fallback.url;
      localStorage.setItem('yyrc_api_base', currentApiBase);
    }
    renderApiSourcesSubpage();
    updateApiDescText();
    toast(`已删除音源「${target.name}」`);
  };
  if (typeof openUniversalConfirm === 'function') {
    openUniversalConfirm({
      title: '删除自定义音源',
      desc: `确定要删除音源「${target.name}」吗？`,
      confirmText: '删除',
      isDanger: true,
      onConfirm: doDelete
    });
  } else {
    doDelete();
  }
}

async function testAllApiSourcesLatency() {
  if (isTestingApiSources) return;
  isTestingApiSources = true;
  renderApiSourceMenu();

  const all = getAllApiSources();
  all.forEach(s => {
    apiSourceLatencyMap[s.id] = { state: 'testing' };
  });
  renderApiSourcesSubpage();

  const rows = await Promise.all(all.map(async (src) => {
    try {
      const probe = await probeApiSourceCapabilities(src, { stream: false, searchTimeout: 4200 });
      return { src, probe };
    } catch (e) {
      return { src, probe: null };
    }
  }));

  rows.forEach(({ src, probe }) => {
    if (probe && probe.ok && probe.searchable) {
      apiSourceLatencyMap[src.id] = { state: 'ok', ms: probe.ms };
      markApiSourceHealthy(src.id);
    }
  });
  renderApiSourcesSubpage();

  // 搜索不通过的源再单独验一次取流，区分「仅取流」和「完全不可用」
  for (const row of rows) {
    const src = row.src;
    if (row.probe && row.probe.ok && row.probe.searchable) continue;
    try {
      const streamProbe = await probeApiSourceCapabilities(src, {
        stream: true,
        searchTimeout: 2800,
        streamTimeout: 4500
      });
      if (streamProbe && streamProbe.streamable) {
        apiSourceLatencyMap[src.id] = { state: 'stream' };
        markApiSourceHealthy(src.id);
      } else {
        apiSourceLatencyMap[src.id] = { state: 'fail' };
      }
    } catch (e) {
      apiSourceLatencyMap[src.id] = { state: 'fail' };
    }
    renderApiSourcesSubpage();
  }

  isTestingApiSources = false;
  renderApiSourceMenu();
  toast('音源连通性检测完成');
}

function closeCustomApiModal(e) {
  const modal = document.getElementById('customApiModal');
  if (modal) modal.classList.remove('active');
}

function updateApiDescText() {
  const primary = getPrimaryApiSource();
  const descEl = document.getElementById('currentApiServerDesc');
  if (descEl && primary) {
    descEl.textContent = primary.name;
  }
  const hubSubEl = document.getElementById('settingsHubApiDesc');
  if (hubSubEl && primary) {
    hubSubEl.textContent = primary.name;
  }
}

// 动态注入并呈现应用实际版本号（从 Android 系统 PackageInfo 动态获取）
function updateDynamicAppVersion(ver) {
  if (!ver && window.AndroidBridge && window.AndroidBridge.getAppVersion) {
    try {
      ver = window.AndroidBridge.getAppVersion();
    } catch(e) {}
  }
  if (!ver) ver = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.version) ? APP_CONFIG.version : '2.6.8';
  APP_CONFIG.version = ver;
  const descEl = document.getElementById('aboutAppVersionDesc');
  if (descEl) {
    descEl.textContent = '当前版本 v' + ver;
  }
}
window.updateDynamicAppVersion = updateDynamicAppVersion;

let isAudioFocusEnabled = true;
let isVideoAutoPauseEnabled = localStorage.getItem('lingxi_video_auto_pause') !== 'false';

function initAudioFocusSetting() {
  isAudioFocusEnabled = true;
  updateAudioFocusUI();
  updateVideoAutoPauseUI();
  if (window.AndroidBridge) {
    if (window.AndroidBridge.setAudioFocusEnabled) {
      try { window.AndroidBridge.setAudioFocusEnabled(true); } catch(e) {}
    }
    if (window.AndroidBridge.setVideoAutoPauseEnabled) {
      try { window.AndroidBridge.setVideoAutoPauseEnabled(isVideoAutoPauseEnabled); } catch(e) {}
    }
  }
}

function updateAudioFocusUI() {
  const toggle = document.getElementById('audioFocusToggle');
  if (toggle) {
    toggle.classList.add('active');
  }
}

function toggleAudioFocusSetting() {
  toast('通话与录音自动暂停已强制开启，确保通话清晰与录音纯净');
}

function updateVideoAutoPauseUI() {
  const toggle = document.getElementById('videoAutoPauseToggle');
  const desc = document.getElementById('videoAutoPauseDesc');
  if (toggle) {
    toggle.classList.toggle('active', isVideoAutoPauseEnabled);
  }
  if (desc) {
    desc.textContent = isVideoAutoPauseEnabled
      ? '其他应用播放视频时自动暂停音乐，避免声音互相干扰'
      : '关闭后允许与其他应用视频声音并存，不再自动暂停';
  }
}

function toggleVideoAutoPauseSetting() {
  isVideoAutoPauseEnabled = !isVideoAutoPauseEnabled;
  localStorage.setItem('lingxi_video_auto_pause', isVideoAutoPauseEnabled ? 'true' : 'false');
  if (window.AndroidBridge && window.AndroidBridge.setVideoAutoPauseEnabled) {
    try {
      window.AndroidBridge.setVideoAutoPauseEnabled(isVideoAutoPauseEnabled);
    } catch(e) {}
  }
  updateVideoAutoPauseUI();
  toast(isVideoAutoPauseEnabled ? '已开启播放视频时自动暂停' : '已关闭播放视频时自动暂停');
}

async function updateCacheStorageDisplay() {
  const descEl = document.getElementById('cacheStorageDesc');
  if (!descEl) return;
  let totalBytes = 0;
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const estimate = await navigator.storage.estimate();
      if (estimate && estimate.usage) {
        totalBytes = estimate.usage;
      }
    }
  } catch(e) {}

  try {
    const lrcCache = localStorage.getItem('yyrc_lyrics_cache');
    if (lrcCache) totalBytes += (lrcCache.length * 2);
  } catch(e) {}

  let sizeStr = '0 KB';
  if (totalBytes > 1024 * 1024) {
    sizeStr = (totalBytes / (1024 * 1024)).toFixed(1) + ' MB';
  } else if (totalBytes > 0) {
    sizeStr = Math.max(1, Math.round(totalBytes / 1024)) + ' KB';
  }
  descEl.textContent = `当前已占用 ${sizeStr} 临时缓存`;
}

async function clearCachedMedia() {
  let freedBytes = 0;

  // 1. 估算清理前实际占用
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const estimate = await navigator.storage.estimate();
      if (estimate && estimate.usage) freedBytes += estimate.usage;
    }
  } catch(e) {}

  // 2. 真实清理浏览器 Cache Storage
  try {
    if ('caches' in window) {
      const names = await caches.keys();
      for (const name of names) {
        await caches.delete(name);
      }
    }
  } catch(e) {}

  // 3. 真实清理已缓存歌词 (yyrc_lyrics_cache)
  try {
    const lrcCache = localStorage.getItem('yyrc_lyrics_cache');
    if (lrcCache) {
      freedBytes += (lrcCache.length * 2);
      localStorage.removeItem('yyrc_lyrics_cache');
    }
  } catch(e) {}

  // 4. 释放正在缓冲的音频 blob 内存
  try {
    if (audioPlayer && audioPlayer.src && audioPlayer.src.startsWith('blob:')) {
      URL.revokeObjectURL(audioPlayer.src);
    }
  } catch(e) {}

  // 5. 格式化真实释放的容量
  let freedStr = '';
  if (freedBytes > 1024 * 1024) {
    freedStr = (freedBytes / (1024 * 1024)).toFixed(1) + ' MB';
  } else if (freedBytes > 0) {
    freedStr = Math.max(1, Math.round(freedBytes / 1024)) + ' KB';
  }

  // 6. 动态更新设置描述文案
  const descEl = document.getElementById('cacheStorageDesc');
  if (descEl) descEl.textContent = '当前已占用 0 KB 临时缓存';

  if (freedStr && freedBytes > 1024) {
    toast(`已清理临时媒体与歌词缓存，释放 ${freedStr}`);
  } else {
    toast('已清理全部临时媒体与歌词缓存');
  }
}

const PLAY_MODES = [
  {
    key: 'list',
    name: '列表循环',
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M 16.0 5.0 H 9.2 A 6.0 6.0 0 0 0 3.2 11.0 V 13.8 A 6.0 6.0 0 0 0 9.2 19.8 H 14.2 A 6.0 6.0 0 0 0 20.2 13.8" fill="none"/><path d="M 15.4 2.1 L 21.4 5.0 L 15.4 7.9 Z" fill="currentColor" stroke="none"/></svg>`
  },
  {
    key: 'single',
    name: '单曲循环',
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M 16.0 5.0 H 9.2 A 6.0 6.0 0 0 0 3.2 11.0 V 13.8 A 6.0 6.0 0 0 0 9.2 19.8 H 14.2 A 6.0 6.0 0 0 0 20.2 13.8" fill="none"/><path d="M 15.4 2.1 L 21.4 5.0 L 15.4 7.9 Z" fill="currentColor" stroke="none"/><path d="M 10.2 10.6 L 11.8 9.3 V 15.5" fill="none"/></svg>`
  },
  {
    key: 'random',
    name: '随机播放',
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M 3.4 17.5 H 6.2 C 9.8 17.5 12.2 6.5 15.8 6.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M 3.4 6.5 H 6.2 C 7.24 6.5 8.19 7.43 9.09 8.74" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M 12.91 15.26 C 13.81 16.58 14.76 17.5 15.8 17.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M 15.4 4.15 Q 15.4 3.5 15.96 3.83 L 20.04 6.17 Q 20.6 6.5 20.04 6.83 L 15.96 9.17 Q 15.4 9.5 15.4 8.85 Z" fill="currentColor" stroke="none"/><path d="M 15.4 15.15 Q 15.4 14.5 15.96 14.83 L 20.04 17.17 Q 20.6 17.5 20.04 17.83 L 15.96 20.17 Q 15.4 20.5 15.4 19.85 Z" fill="currentColor" stroke="none"/></svg>`
  }
];

/* 全屏播放页歌名/歌手：文本溢出时以两个点分隔并自动横向滚动 */
function setSongMetaMarquee(el, text) {
  if (!el) return;
  const raw = (text === null || text === undefined) ? '' : String(text);
  if (el._marqueeRaw === raw && el.querySelector('.marquee-inner')) {
    if (typeof el._marqueeMeasure === 'function') el._marqueeMeasure();
    return;
  }
  el._marqueeRaw = raw;
  el._marqueeDone = false;
  el._marqueeAvail = 0;
  el.classList.remove('is-marquee');
  el.style.removeProperty('--marquee-shift');
  el.style.removeProperty('--marquee-duration');
  el.innerHTML = '<span class="marquee-inner"></span>';
  const inner = el.firstElementChild;
  if (!inner) return;
  inner.textContent = raw;
  el._marqueeMeasure = function (force) {
    const avail = el.clientWidth;
    if (!avail) return;
    // 同一文本、同一可用宽度下不重复重算，避免 updateUI 反复调用把滚动动画打回起点
    if (!force && el._marqueeDone && el._marqueeAvail === avail) return;
    el._marqueeAvail = avail;
    el._marqueeDone = true;
    el.classList.remove('is-marquee');
    el.style.removeProperty('--marquee-shift');
    el.style.removeProperty('--marquee-duration');
    inner.textContent = raw;
    if (inner.scrollWidth <= avail + 1) return;
    inner.textContent = raw + '  ..  ' + raw;
    const total = inner.scrollWidth;
    const segPx = total / 2;
    const durSec = Math.max(8, segPx / 22);
    el.style.setProperty('--marquee-shift', (-segPx).toFixed(1) + 'px');
    el.style.setProperty('--marquee-duration', durSec.toFixed(2) + 's');
    el.classList.add('is-marquee');
  };
  el._marqueeMeasure();
  setTimeout(function () {
    if (typeof el._marqueeMeasure === 'function') el._marqueeMeasure();
  }, 80);
  if (!window._songMetaMarqueeResizeBound) {
    window._songMetaMarqueeResizeBound = true;
    let resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        ['fullPlayerSongTitle', 'fullPlayerArtist'].forEach(function (id) {
          const node = document.getElementById(id);
          if (node && typeof node._marqueeMeasure === 'function') node._marqueeMeasure();
        });
      }, 200);
    });
  }
}

function applyPlayModeUI(modeKey) {
  const modeObj = PLAY_MODES.find(m => m.key === modeKey) || PLAY_MODES[0];
  const playBtn = document.getElementById('playModeBtn');
  if (playBtn) {
    playBtn.innerHTML = modeObj.svg;
    playBtn.title = `播放模式: ${modeObj.name}`;
  }
  const favPlayBtn = document.getElementById('favPlayModeBtn');
  if (favPlayBtn) {
    favPlayBtn.innerHTML = modeObj.svg;
    favPlayBtn.title = `播放模式: ${modeObj.name}`;
  }
  const drawerIcon = document.getElementById('drawerPlayModeIcon');
  const drawerModeWrap = document.getElementById('drawerModeIconWrap');
  const drawerText = document.getElementById('drawerPlayModeText');
  if (drawerIcon) {
    drawerIcon.innerHTML = modeObj.svg;
    const s = drawerIcon.querySelector('svg');
    if (s) { s.style.width = '14px'; s.style.height = '14px'; }
  }
  if (drawerModeWrap) {
    drawerModeWrap.innerHTML = modeObj.svg;
    const s = drawerModeWrap.querySelector('svg');
    if (s) { s.setAttribute('width', '17'); s.setAttribute('height', '17'); }
  }
  if (drawerText) {
    drawerText.textContent = modeObj.name;
  }
  const islandBtn = document.getElementById('islandModeBtn');
  if (islandBtn) {
    islandBtn.innerHTML = modeObj.svg;
    islandBtn.title = `播放模式: ${modeObj.name}`;
  }
}

function togglePlayMode() {
  const curIdx = PLAY_MODES.findIndex(m => m.key === playMode);
  const nextIdx = (curIdx + 1) % PLAY_MODES.length;
  playMode = PLAY_MODES[nextIdx].key;
  localStorage.setItem('yyrc_play_mode', playMode);
  applyPlayModeUI(playMode);
  toast(PLAY_MODES[nextIdx].name);
}

function playPrev() {
  if (!currentPlaybackQueue.length) return;
  const curSong = currentPlaybackQueue[currentIndex];
  if (curSong && curSong.isFavTrack && typeof playFavPrev === 'function') {
    playFavPrev();
    return;
  }
  if (playMode === 'random') {
    // 随机模式：优先从播放历史栈回退到上一首实际听过的歌，栈空时才随机兜底
    const histIdx = popRandomPlayHistory();
    if (histIdx >= 0) {
      skipRandomHistoryPush = true;
      playSongAtQueue(histIdx);
      skipRandomHistoryPush = false;
    } else {
      playSongAtQueue(pickRandomQueueIndex());
    }
  } else if (playMode === 'order') {
    if (currentIndex > 0) {
      playSongAtQueue(currentIndex - 1);
    } else {
      toast('已是列表第一首');
    }
  } else {
    let prev = currentIndex - 1;
    if (prev < 0) prev = currentPlaybackQueue.length - 1;
    playSongAtQueue(prev);
  }
}

function playNext() {
  if (!currentPlaybackQueue.length) return;
  const curSong = currentPlaybackQueue[currentIndex];
  if (curSong && curSong.isFavTrack && typeof playFavNext === 'function') {
    playFavNext();
    return;
  }
  if (isDiscoverRecommendationQueue && currentIndex >= currentPlaybackQueue.length - 3) {
    if (typeof ensureMoreRecommendationsSilently === 'function') {
      ensureMoreRecommendationsSilently();
    }
  }
  if (playMode === 'random') {
    playSongAtQueue(pickRandomQueueIndex());
  } else if (playMode === 'order') {
    if (currentIndex < currentPlaybackQueue.length - 1) {
      playSongAtQueue(currentIndex + 1);
    } else {
      toast('已是列表最后一首');
    }
  } else {
    let next = currentIndex + 1;
    if (next >= currentPlaybackQueue.length) next = 0;
    playSongAtQueue(next);
  }
}

function syncProgress(sampledSec) {
  if (isDraggingProgressBar) return;
  if (document.hidden) return; // 切后台彻底跳过 DOM 刷新与样式重绘！
  const song = currentPlaybackQueue[currentIndex];
  let duration = (song && song.duration > 0) ? song.duration : 180;
  if (isNativeAudioSupported) {
    const nowPerf = performance.now();
    if (!window._lastNativeCheckPerf || nowPerf - window._lastNativeCheckPerf > 500) {
      window._lastNativeCheckPerf = nowPerf;
      const nd = window.AndroidBridge.getNativeDuration ? window.AndroidBridge.getNativeDuration() : 0;
      if (nd > 0) {
        window._cachedNativeDuration = Math.floor(nd);
      }
      window._cachedNativePrepared = window.AndroidBridge.isNativePrepared ? window.AndroidBridge.isNativePrepared() : false;
    }
    const realDur = window._cachedNativeDuration || 0;
    if (realDur > 0) {
      if (song && Math.abs(song.duration - realDur) >= 1) {
        song.duration = realDur;
        const totalTimeEl = document.getElementById('totalTime');
        if (totalTimeEl) totalTimeEl.textContent = formatTime(realDur);
      }
      duration = realDur;
    }
    if (!isSeekingAudio) {
      const np = (typeof sampledSec === 'number' && sampledSec >= 0)
        ? sampledSec
        : ((typeof getAccuratePlaybackSec === 'function') ? getAccuratePlaybackSec() : currentSec);
      if (typeof np === 'number' && np >= 0) {
        const hasPrepared = (typeof window._cachedNativePrepared === 'boolean') ? window._cachedNativePrepared : true;
        if (hasPrepared || np <= duration) {
          currentSec = np;
        } else {
          currentSec = 0;
        }
      }
    }
  } else {
    if (!isNaN(audioPlayer.duration) && audioPlayer.duration > 0) {
      const realDur = Math.floor(audioPlayer.duration);
      if (song && Math.abs(song.duration - realDur) >= 1) {
        song.duration = realDur;
        const totalTimeEl = document.getElementById('totalTime');
        if (totalTimeEl) totalTimeEl.textContent = formatTime(realDur);
      }
      duration = realDur;
    }
    if ((isPlaying || !audioPlayer.paused) && !isNaN(audioPlayer.currentTime) && audioPlayer.currentTime >= 0 && !isSeekingAudio) {
      currentSec = audioPlayer.currentTime;
    }
  }

  if (song && (!song.duration || song.duration <= 0) && duration > 0) {
    song.duration = Math.floor(duration);
    const totalTimeEl = document.getElementById('totalTime');
    if (totalTimeEl) totalTimeEl.textContent = formatTime(song.duration);
  }

  // 严格校准：仅在底层真实准备就绪且时长确实偏大时才动态调整
  const isReallyPrepared = !isNativeAudioSupported || (window.AndroidBridge.isNativePrepared && window.AndroidBridge.isNativePrepared());
  if (isReallyPrepared && currentSec > duration && duration > 0) {
    duration = Math.ceil(currentSec);
    if (song) {
      song.duration = duration;
      const totalTimeEl = document.getElementById('totalTime');
      if (totalTimeEl) totalTimeEl.textContent = formatTime(duration);
    }
  }

  // 严格钳位：当前播放进度绝不允许大于总时间
  if (duration > 0 && currentSec > duration) {
    currentSec = duration;
  }

  const ratio = Math.min(1, Math.max(0, currentSec / (duration > 0 ? duration : 1)));
  const pct = (ratio * 100).toFixed(1);

  const seekFill = document.getElementById('seekFill');
  if (seekFill) seekFill.style.width = pct + '%';
  const seekThumb = document.getElementById('seekThumb');
  if (seekThumb) seekThumb.style.left = pct + '%';
  const curTime = document.getElementById('curTime');
  if (curTime) curTime.textContent = formatTime(Math.min(currentSec, duration));

  // 仅在当前处于心选曲目队列时，同步心选页面独立进度条（拖动期间加锁不被覆盖）
  if (typeof isCurFavSongInPlayback === 'function' && isCurFavSongInPlayback() && !isDraggingProgressBar) {
    const favSeekFill = document.getElementById('favSeekFill');
    if (favSeekFill) favSeekFill.style.width = pct + '%';
    const favSeekThumb = document.getElementById('favSeekThumb');
    if (favSeekThumb) favSeekThumb.style.left = pct + '%';
    const favCurTime = document.getElementById('favCurTime');
    if (favCurTime) favCurTime.textContent = formatTime(Math.min(currentSec, duration));
  }

  const ring = document.getElementById('bottomDiscRing');
  if (ring) {
    ring.style.strokeDashoffset = RING_PERIMETER * (1 - ratio);
    ring.style.opacity = ratio > 0.002 ? '1' : '0';
  }

  // 播放页底部爱心/评论徽标：评论数取真实 total，同一首歌只请求一次
  if (typeof refreshPlayerRealStats === 'function') refreshPlayerRealStats(song);
}

function updateUI() {
  const song = currentPlaybackQueue[currentIndex] || ALL_LIBRARY_SONGS[0];
  applySongCoverToUI(song ? (song.cover || '') : '');
  const pauseSvg = '<svg viewBox="0 0 24 24"><rect x="5.8" y="4.5" width="3.6" height="15" rx="0.85" fill="currentColor"/><rect x="14.6" y="4.5" width="3.6" height="15" rx="0.85" fill="currentColor"/></svg>';
  const playSvg = '<svg viewBox="0 0 24 24"><path d="M7.5 6.2c0-.9.98-1.46 1.76-.98l9.4 5.8c.72.44.72 1.52 0 1.96l-9.4 5.8c-.78.48-1.76-.08-1.76-.98V6.2z" fill="currentColor"/></svg>';

  const bigPlayBtn = document.getElementById('bigPlayBtn');
  if (bigPlayBtn) bigPlayBtn.innerHTML = isPlaying ? pauseSvg : playSvg;
  const plate = document.getElementById('plate');
  if (plate) plate.classList.toggle('paused', !isPlaying);
  const tonearm = document.getElementById('tonearm');
  if (tonearm) tonearm.classList.toggle('paused', !isPlaying);

  const bDisc = document.getElementById('bottomDisc');
  if (bDisc) bDisc.classList.toggle('playing', isPlaying);
  const miniTitle = document.getElementById('miniPlayerTitle');
  if (miniTitle) miniTitle.textContent = (song && song.title) ? song.title : '灵犀音乐';
  const miniArtist = document.getElementById('miniPlayerArtist');
  if (miniArtist) miniArtist.textContent = song ? formatCleanArtist(song.artist) : '随心听';
  const miniPlayGlyph = document.getElementById('miniPlayGlyph');
  if (miniPlayGlyph) miniPlayGlyph.innerHTML = isPlaying ? pauseSvg : playSvg;
  const heroStats = document.getElementById('settingsHeroStats');
  if (heroStats && Array.isArray(ALL_LIBRARY_SONGS) && Array.isArray(VINYL_ALBUMS)) {
    heroStats.textContent = `曲库 ${ALL_LIBRARY_SONGS.length} 首 - ${VINYL_ALBUMS.length} 个歌单`;
  }
  // 双重系统媒体卡片同步 (Web MediaSession + Android 原生通知栏播控卡片)
  if ('mediaSession' in navigator && song) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: song.title || '灵犀音乐',
        artist: song.artist || '随心听',
        album: '灵犀音乐',
        artwork: [{ src: song.cover || 'icon.png', sizes: '512x512', type: 'image/png' }]
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    } catch(e) {}
  }
  if (window.AndroidBridge && song) {
    try {
      const curSec = isNativeAudioSupported
        ? (window.AndroidBridge.getNativePosition ? window.AndroidBridge.getNativePosition() : currentSec)
        : ((typeof audioPlayer !== 'undefined' && audioPlayer) ? (audioPlayer.currentTime || 0) : 0);
      const durSec = song.duration || 180;
      const isFav = !!song.isFav;
      if (window.AndroidBridge.updateMediaCardFull) {
        window.AndroidBridge.updateMediaCardFull(song.title || '灵犀音乐', song.artist || '随心听', song.cover || '', isPlaying, isFav, curSec, durSec);
      } else if (window.AndroidBridge.updateMediaCardWithCover) {
        window.AndroidBridge.updateMediaCardWithCover(song.title || '灵犀音乐', song.artist || '随心听', song.cover || '', isPlaying);
      } else if (window.AndroidBridge.updateMediaCard) {
        window.AndroidBridge.updateMediaCard(song.title || '灵犀音乐', song.artist || '随心听', isPlaying);
      }
    } catch(e) {}
  }
  if (typeof syncCurrentLyricToDesktop === 'function') {
    syncCurrentLyricToDesktop();
  }

  const fullTitle = document.getElementById('fullPlayerSongTitle');
  if (fullTitle && song) setSongMetaMarquee(fullTitle, song.title);
  const fullArtist = document.getElementById('fullPlayerArtist');
  if (fullArtist && song) setSongMetaMarquee(fullArtist, song.artist);
  const totTime = document.getElementById('totalTime');
  if (totTime && song) totTime.textContent = formatTime(song.duration);

  // 严格同步心选唱片机界面的歌曲元数据 (歌名、歌手、时长、音源标签、封面与红心状态)
  const favFullTitle = document.getElementById('favFullPlayerSongTitle');
  const favFullArtist = document.getElementById('favFullPlayerArtist');
  const favTotTime = document.getElementById('favTotalTime');
  const favBottomHeart = document.getElementById('favBottomHeartBtn');
  const favSrcTag = document.getElementById('favPlayerSourceTag');
  const favSrcLbl = document.getElementById('favPlayerSourceLabel');
  const favCenterEl = document.getElementById('favTurntableCenter');

  if (song && (song.isFavTrack || isCurFavSongInPlayback() || document.body.classList.contains('home-on-fav'))) {
    if (favFullTitle) favFullTitle.textContent = song.title || '灵犀音乐';
    if (favFullArtist) favFullArtist.textContent = song.artist || '随心聆听';
    if (favTotTime) favTotTime.textContent = formatTime(song.duration || 180);
    if (favBottomHeart) favBottomHeart.classList.toggle('unfav', !song.isFav);
    if (favSrcTag) {
      if (!song.isLocal && song.title) {
        favSrcTag.style.display = 'inline-flex';
        const srcTxt = (typeof SOURCE_DISPLAY_NAMES !== 'undefined' && SOURCE_DISPLAY_NAMES[song.source]) ? SOURCE_DISPLAY_NAMES[song.source] : '小芸音乐';
        if (favSrcLbl) favSrcLbl.textContent = srcTxt;
        else favSrcTag.textContent = srcTxt;
      } else {
        favSrcTag.style.display = 'none';
      }
    }
    if (favCenterEl && song.cover) {
      favCenterEl.style.background = `url('${song.cover}') center/cover no-repeat`;
      favCenterEl.innerHTML = '';
    }
    if (Array.isArray(curatedFavRecommendSongs)) {
      const matchIdx = curatedFavRecommendSongs.findIndex(s => s && (s.id === song.id || s.onlineId === song.onlineId || (s.title === song.title && s.artist === song.artist)));
      if (matchIdx !== -1) {
        currentFavRecommendIndex = matchIdx;
      }
    }
  }

  if (typeof syncFavTurntableState === 'function') {
    syncFavTurntableState();
  }
  const heartBtn = document.getElementById('topHeartBtn') || document.getElementById('bottomHeartBtn');
  if (heartBtn) heartBtn.classList.toggle('unfav', !song.isFav);
  /* 切歌同一帧立即刷新播放页爱心与评论徽标（内部有同曲守卫）：缓存命中当帧直出，杜绝旧数字残留与分两跳 */
  if (song && typeof refreshPlayerRealStats === 'function') refreshPlayerRealStats(song);
  const bHeart = document.getElementById('bottomHeartBtn');
  if (bHeart) {
    if (bHeart.dataset.animSongId && bHeart.dataset.animSongId !== String(song.id)) {
      bHeart.classList.remove('fav-animating');
      if (bHeart._favAnimTimer) {
        clearTimeout(bHeart._favAnimTimer);
        bHeart._favAnimTimer = null;
      }
    }
    bHeart.classList.toggle('unfav', !song.isFav);
  }
  const pSrcTag = document.getElementById('playerSourceTag');
  const pSrcLbl = document.getElementById('playerSourceLabel');
  if (pSrcTag) {
    if (song && !song.isLocal && song.title) {
      pSrcTag.style.display = 'inline-flex';
      const srcTxt = (typeof SOURCE_DISPLAY_NAMES !== 'undefined' && SOURCE_DISPLAY_NAMES[song.source]) ? SOURCE_DISPLAY_NAMES[song.source] : '小芸音乐';
      if (pSrcLbl) pSrcLbl.textContent = srcTxt;
      else pSrcTag.textContent = srcTxt;
    } else {
      pSrcTag.style.display = 'none';
    }
  }

  if (typeof updateFixedRadioCardUI === 'function') {
    updateFixedRadioCardUI();
  }

  // 动态同步当前播放列表抽屉内正在播放歌曲的音波跳跃律动
  const drawerBars = document.querySelectorAll('.playlist-items .drawer-playing-bars');
  drawerBars.forEach(b => {
    b.classList.toggle('paused', !isPlaying);
  });

  for (let i = 0; i < (topRecommendedTracks || []).length; i++) {
    const d = document.getElementById('streamDisc' + i);
    const track = topRecommendedTracks[i];
    const isThisPlaying = track && isPlaying && song && isSameSongIdentifier(song, track);
    if (d) d.classList.toggle('playing', !!isThisPlaying);
  }

  const radioCard = document.querySelector('.fixed-radio-card');
  if (radioCard) {
    radioCard.classList.toggle('playing', isPlaying);
  }
  const waveBars = document.getElementById('navWaveBars');
  if (waveBars) {
    waveBars.classList.toggle('playing', isPlaying);
  }
  const minePane = document.getElementById('paneSettings');
  if (minePane) {
    minePane.classList.toggle('is-playing', !!isPlaying);
  }

  syncProgress();
  const songsCont = document.getElementById('songsContainer');
  if (!songsCont || !songsCont.children.length) {
    renderSongList();
  }
  const drawerCont = document.getElementById('drawerItemsList');
  if (!drawerCont || !drawerCont.children.length) {
    renderDrawerList();
  }
  const detailView = document.getElementById('viewPlaylistDetail');
  if (detailView && detailView.classList.contains('active')) {
    const pSongsBox = document.getElementById('playlistSongsBox');
    if (!pSongsBox || !pSongsBox.children.length) {
      renderPlaylistDetailSongsOnly();
    }
  }

  updateAllPlayingRowStates();

  if (currentHomeTab === 'discover' && currentDiscoverSongs && currentDiscoverSongs.length > 0) {
    const dContainer = document.getElementById('discoverSectionsContainer');
    if (!dContainer || !dContainer.children.length) {
      renderDiscoverPane();
    } else {
      updateDiscoverCardPlayingStates();
    }
  }
}

/* ================== 歌单广场业务逻辑与动态渲染 ================== */
window._squareItemsCache = [];

/* 依据歌单标题、官方标签与简介判断分类，比只认标题准得多 */
function inferSquareCategory(item) {
  const text = `${(item && item.name) || ''} ${(item && item.tags) || ''} ${(item && item.desc) || ''}`;
  if (/古风|国风|中国风|诗词|戏腔|汉服|武侠/.test(text)) return '古风';
  if (/民谣|folk|吉他弹唱/i.test(text)) return '民谣';
  if (/摇滚|rock|乐队|金属|朋克/i.test(text)) return '摇滚';
  if (/轻音乐|纯音|轻音|钢琴|器乐|bgm|背景音乐/i.test(text)) return '轻音乐';
  if (/治愈|安眠|助眠|舒缓|放松/.test(text)) return '治愈';
  if (/粤语|港乐|华语|国语|中文|内地/i.test(text)) return '华语';
  if (/R&B|说唱|嘻哈|电音|舞曲|流行|pop/i.test(text)) return '流行';
  return '精选';
}

function isGuofengPlaylist(item) {
  const text = `${(item && item.name) || ''} ${(item && item.tags) || ''}`;
  return /古风|国风|中国风|古韵|仙侠|戏腔/.test(text);
}

/* 把个性推荐池里某一段映射成广场卡片数据，供首屏与上滑分页共用 */
function mapSquareRecommendPool(start, count) {
  const pool = Array.isArray(currentNeteasePlaylists) ? currentNeteasePlaylists : [];
  const out = [];
  for (let i = Math.max(0, start); i < pool.length && out.length < count; i++) {
    const item = pool[i];
    if (!item || !item.id) continue;
    const rawPlay = Number(item.playCount) || 0;
    out.push({
      id: `sq_netease_${item.id}`,
      neteaseId: String(item.id),
      title: item.name || '小芸音乐歌单',
      author: item.creator || '小芸音乐',
      sub: `${item.creator || '小芸音乐'} - 为你推荐`,
      category: inferSquareCategory(item),
      playCount: rawPlay,
      playCountText: item.playCountText
        || (rawPlay > 0 && typeof formatNeteasePlayCount === 'function' ? formatNeteasePlayCount(rawPlay) : ''),
      songCount: item.trackCount || 0,
      cover: item.cover,
      action: () => {
        openNeteaseOnlinePlaylistDetail(item.id);
      }
    });
  }
  return out;
}

function resetSquareRecommendItems() {
  squareRecommendItems = [];
  squareRecommendPoolCursor = 0;
  squareRecommendAppending = false;
  squareRecommendExhausted = false;
  squareRecommendLastAppendAt = 0;
}

function ensureSquareRecommendItems() {
  if (squareRecommendItems.length > 0) return squareRecommendItems;
  const pool = Array.isArray(currentNeteasePlaylists) ? currentNeteasePlaylists : [];
  if (pool.length === 0) return squareRecommendItems;
  /* 首屏把常驻池一次铺满，上滑再从新一批里追加，别让首屏比之前更少 */
  const first = mapSquareRecommendPool(0, SQUARE_PERSONALIZED_POOL);
  squareRecommendItems = first;
  squareRecommendPoolCursor = Math.min(pool.length, Math.max(1, first.length));
  return squareRecommendItems;
}

/* 推荐栏目上滑：先从常驻池继续翻页，池用完就换一批真实歌单继续追加 */
async function loadMoreSquareRecommendPlaylists() {
  if (squareRecommendAppending) return;
  if (squareRecommendExhausted && Date.now() - squareRecommendLastAppendAt < 60000) return;
  if (ensureSquareRecommendItems().length === 0) return;

  const pool = Array.isArray(currentNeteasePlaylists) ? currentNeteasePlaylists : [];
  if (squareRecommendPoolCursor < pool.length) {
    const more = mapSquareRecommendPool(squareRecommendPoolCursor, SQUARE_RECOMMEND_PAGE);
    if (more.length > 0) {
      squareRecommendPoolCursor += more.length;
      squareRecommendItems = squareRecommendItems.concat(more);
      squareRecommendLastAppendAt = Date.now();
      if (typeof renderPlaylistSquareContent === 'function') renderPlaylistSquareContent();
      return;
    }
  }

  /* 池已消费完：换一批新的真实歌单，只追加此前没出现过的 */
  squareRecommendAppending = true;
  if (typeof renderPlaylistSquareContent === 'function') renderPlaylistSquareContent();
  try {
    const ok = await refreshPersonalizedSquarePlaylists({ force: true, keepRecommendItems: true });
    squareRecommendLastAppendAt = Date.now();
    if (!ok) {
      squareRecommendExhausted = true;
      return;
    }
    const nextPool = Array.isArray(currentNeteasePlaylists) ? currentNeteasePlaylists : [];
    const seen = new Set(squareRecommendItems.map(function (it) { return String(it.neteaseId); }));
    const fresh = [];
    let cursor = 0;
    for (let i = 0; i < nextPool.length && fresh.length < SQUARE_RECOMMEND_PAGE; i++) {
      cursor = i + 1;
      const one = mapSquareRecommendPool(i, 1);
      if (!one.length) continue;
      if (seen.has(String(one[0].neteaseId))) continue;
      seen.add(String(one[0].neteaseId));
      fresh.push(one[0]);
    }
    squareRecommendPoolCursor = cursor;
    if (fresh.length === 0) {
      squareRecommendExhausted = true;
    } else {
      squareRecommendExhausted = false;
      squareRecommendItems = squareRecommendItems.concat(fresh);
    }
  } catch (e) {
    squareRecommendExhausted = true;
  } finally {
    squareRecommendAppending = false;
    if (typeof renderPlaylistSquareContent === 'function') renderPlaylistSquareContent();
  }
}

function getPlaylistSquareDatasets() {
  return ensureSquareRecommendItems();
}

/* ---- 歌单广场栏目 tab、栏目设置与检索 ---- */
window._squareSearchKeyword = '';

const SQUARE_TAB_CATALOG = [
  { id: 'recommend', label: '推荐', mode: 'all' },
  { id: 'classic', label: '精选', mode: 'cat', cat: '精选' },
  { id: 'hot', label: '最热', mode: 'hot' },
  { id: 'fresh', label: '精品', mode: 'highquality' },
  { id: 'gufeng', label: '古风', mode: 'cat', cat: '古风' },
  { id: 'huayu', label: '华语', mode: 'cat', cat: '华语' },
  { id: 'pop', label: '流行', mode: 'cat', cat: '流行' },
  { id: 'folk', label: '民谣', mode: 'cat', cat: '民谣' },
  { id: 'rock', label: '摇滚', mode: 'cat', cat: '摇滚' },
  { id: 'light', label: '轻音乐', mode: 'cat', cat: '轻音乐' },
  { id: 'cure', label: '治愈', mode: 'cat', cat: '治愈' }
];

const SQUARE_DEFAULT_TAB_IDS = ['recommend', 'hot', 'fresh'];
window._squareTabIds = SQUARE_DEFAULT_TAB_IDS.slice();
window._squareActiveTab = 'recommend';

/* 右上角筛选浮层的分类清单：空字符串代表「全部」 */
const SQUARE_FILTER_CATS = [
  { cat: '', label: '全部' },
  { cat: '精选', label: '精选' },
  { cat: '古风', label: '古风' },
  { cat: '华语', label: '华语' },
  { cat: '流行', label: '流行' },
  { cat: '民谣', label: '民谣' },
  { cat: '摇滚', label: '摇滚' },
  { cat: '轻音乐', label: '轻音乐' },
  { cat: '治愈', label: '治愈' }
];
window._squareFilterCat = '';

(function restoreSquareFilterCat() {
  try {
    const raw = localStorage.getItem('lingxi_square_filter_cat');
    if (raw === null) return;
    const valid = SQUARE_FILTER_CATS.some(function (c) { return c.cat === raw; });
    if (valid) window._squareFilterCat = raw;
  } catch (e) {}
})();

function getSquareTabDef(id) {
  for (let i = 0; i < SQUARE_TAB_CATALOG.length; i++) {
    if (SQUARE_TAB_CATALOG[i].id === id) return SQUARE_TAB_CATALOG[i];
  }
  return SQUARE_TAB_CATALOG[0];
}

function persistSquareTabIds() {
  try { localStorage.setItem('lingxi_square_tab_ids', JSON.stringify(window._squareTabIds)); } catch (e) {}
}

function parseSquarePlayCount(value) {
  const raw = String(value || '').trim();
  if (!raw) return 0;
  const num = parseFloat(raw);
  if (isNaN(num)) return 0;
  if (raw.indexOf('亿') !== -1) return num * 100000000;
  if (raw.indexOf('万') !== -1) return num * 10000;
  return num;
}

function getSquareItemsForTab(items, tabId) {
  const base = (items || []).slice();
  const def = getSquareTabDef(tabId);
  let list = base;
  if (def.mode === 'cat') {
    list = base.filter(function (item) { return item && (item.category || '') === def.cat; });
  } else if (def.mode === 'hot') {
    list = base.sort(function (a, b) { return parseSquarePlayCount(b.playCount) - parseSquarePlayCount(a.playCount); });
  } else if (def.mode === 'fresh') {
    list = base.reverse();
  }
  const cat = window._squareFilterCat || '';
  if (cat) {
    list = list.filter(function (item) { return item && (item.category || '') === cat; });
  }
  return list;
}

/* 更新歌单页标题行右侧筛选按钮（原位轻盈交叉淡入淡出，退回默认后延迟回收占位宽） */
let _squareFilterResetTimer = null;
function renderSquareTabs() {
  const triggerEl = document.getElementById('squareSortFilterTrigger');
  const labelEl = document.getElementById('squareSortFilterLabel');
  if (!triggerEl || !labelEl) return;
  const sortDef = getSquareTabDef(window._squareActiveTab || 'recommend');
  const cat = window._squareFilterCat || '';
  const isFiltered = (sortDef.id !== 'recommend') || !!cat;

  if (_squareFilterResetTimer) {
    clearTimeout(_squareFilterResetTimer);
    _squareFilterResetTimer = null;
  }

  if (isFiltered) {
    const activeText = cat
      ? ((sortDef.id === 'recommend') ? cat : (sortDef.label + ' ' + cat))
      : sortDef.label;
    labelEl.textContent = activeText;
    triggerEl.title = '当前筛选 ' + activeText;
  } else {
    triggerEl.title = '排序与分类';
    _squareFilterResetTimer = setTimeout(function () {
      if (!triggerEl.classList.contains('is-filter-active')) {
        labelEl.textContent = '筛选';
      }
      _squareFilterResetTimer = null;
    }, 170);
  }
  triggerEl.classList.toggle('is-filter-active', isFiltered);
}

function syncSquareTabInk() {}

function switchSquareTab(id, event) {
  if (event) event.stopPropagation();
  if (window._squareTabIds.indexOf(id) === -1) return;
  const changed = id !== window._squareActiveTab;
  window._squareActiveTab = id;
  closeAllPageMenus();
  renderSquareTabs();
  renderPlaylistSquare();
  if (changed) {
    const scroller = document.querySelector('.square-grid-scroll');
    if (scroller) scroller.scrollTop = 0;
  }
}

function switchSquareTabByOffset(offset) {
  const ids = window._squareTabIds || [];
  if (ids.length < 2) return;
  const idx = ids.indexOf(window._squareActiveTab);
  const next = ids[(idx + offset + ids.length) % ids.length];
  if (next && next !== window._squareActiveTab) switchSquareTab(next);
}

/* 歌单页标题行右侧轻浮层：合并排序（推荐 最热 最新）与分类筛选 */
function renderSquareFilterMenu() {
  const menu = document.getElementById('squareFilterMenu');
  if (!menu) return;
  const sortCaption = '<div class="square-nav-menu-caption">排序</div>';
  const sortHtml = (window._squareTabIds || ['recommend', 'hot', 'fresh']).map(function (id) {
    const def = getSquareTabDef(id);
    const on = (window._squareActiveTab || 'recommend') === def.id;
    return '<div class="square-nav-option ripple-btn' + (on ? ' active' : '') + '" onclick="switchSquareTab(\'' + def.id + '\', event)">' +
      '<span class="square-nav-option-text">' + escapeHtml(def.label) + '</span>' +
      '<svg class="square-nav-check" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' +
      '</div>';
  }).join('');

  const catCaption = '<div class="square-nav-divider"></div><div class="square-nav-menu-caption">分类</div>';
  const catHtml = SQUARE_FILTER_CATS.map(function (def) {
    const on = (window._squareFilterCat || '') === def.cat;
    return '<div class="square-nav-option ripple-btn' + (on ? ' active' : '') + '" onclick="selectSquareFilterCat(\'' + def.cat + '\', event)">' +
      '<span class="square-nav-option-text">' + escapeHtml(def.label) + '</span>' +
      '<svg class="square-nav-check" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' +
      '</div>';
  }).join('');

  menu.innerHTML = sortCaption + sortHtml + catCaption + catHtml;
}

function toggleSquareFilterMenu(event) {
  if (event) event.stopPropagation();
  const menu = document.getElementById('squareFilterMenu');
  if (!menu) return;
  const willOpen = !menu.classList.contains('open');
  closeAllPageMenus();
  if (willOpen) {
    renderSquareFilterMenu();
    menu.classList.add('open');
    menu.scrollTop = 0;
  }
}

function closeSquareFilterMenu() {
  closeAllPageMenus();
}

function selectSquareFilterCat(cat, event) {
  if (event) event.stopPropagation();
  window._squareFilterCat = cat || '';
  try { localStorage.setItem('lingxi_square_filter_cat', window._squareFilterCat); } catch (e) {}
  closeAllPageMenus();
  const scroller = document.querySelector('.square-grid-scroll');
  if (scroller) scroller.scrollTop = 0;
  renderPlaylistSquare();
}

document.addEventListener('click', function () {
  if (typeof closeAllPageMenus === 'function') closeAllPageMenus();
});

/* 顶栏栏目 tab 已禁用左右滑动切换，只保留点击切换 */

function getSquareAuthorName(item) {
  if (!item) return '灵犀音乐';
  if (item.author) return item.author;
  if (item.creator) return item.creator;
  const raw = (item.sub) ? String(item.sub).trim() : '';
  if (!raw) return '灵犀音乐';
  const parts = raw.split(/\s*-\s*/);
  const p0 = (parts[0] || '').trim();
  if (p0 && p0 !== '灵犀专属精选集' && p0 !== '热门歌单') {
    return p0;
  }
  return '灵犀音乐';
}

const SQUARE_VIEW_MODES = [
  { key: 'square', label: '精选歌单' },
  { key: 'collected', label: '收藏歌单' },
  { key: 'custom', label: '自建歌单' }
];

window._squareViewMode = 'square';

function getSquareViewModeLabel(mode) {
  const def = SQUARE_VIEW_MODES.find(function (m) { return m.key === mode; });
  return def ? def.label : '精选歌单';
}

function renderSquareModeMenu() {
  const menu = document.getElementById('squareModeMenu');
  if (!menu) return;
  const cur = window._squareViewMode || 'square';
  menu.innerHTML = SQUARE_VIEW_MODES.map(function (m) {
    const on = (cur === m.key);
    return '<div class="square-nav-option ripple-btn' + (on ? ' active' : '') + '" onclick="switchSquareViewMode(\'' + m.key + '\', event)">' +
      '<span class="square-nav-option-text">' + escapeHtml(m.label) + '</span>' +
      '<svg class="square-nav-check" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' +
      '</div>';
  }).join('');
}

function toggleSquareModeMenu(event) {
  if (event) event.stopPropagation();
  const menu = document.getElementById('squareModeMenu');
  if (!menu) return;
  const willOpen = !menu.classList.contains('open');
  closeAllPageMenus();
  if (willOpen) {
    renderSquareModeMenu();
    menu.classList.add('open');
    const trigger = document.getElementById('squareModeSwitchTrigger');
    if (trigger) trigger.classList.add('open');
  }
}

function switchSquareViewMode(mode, event) {
  if (event) event.stopPropagation();
  const valid = SQUARE_VIEW_MODES.some(function (m) { return m.key === mode; });
  window._squareViewMode = valid ? mode : 'square';
  closeAllPageMenus();
  const scroller = document.querySelector('.square-grid-scroll');
  if (scroller) scroller.scrollTop = 0;
  renderPlaylistSquareContent();
}

/* ================== 歌单广场三点菜单（新建歌单、导入歌单） ================== */
function renderSquareMoreMenu() {
  const menu = document.getElementById('squareMoreMenu');
  if (!menu) return;
  let html = '' +
    '<div class="square-nav-option has-leading-icon ripple-btn" onclick="closeAllPageMenus(); openCreatePlaylistPrompt(event)">' +
      '<svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="3.5" x2="12" y2="20.5"/><line x1="3.5" y1="12" x2="20.5" y2="12"/></svg>' +
      '<span class="square-nav-option-text">新建歌单</span>' +
    '</div>' +
    '<div class="square-nav-option has-leading-icon ripple-btn" onclick="closeAllPageMenus(); openPlaylistImportDialog()">' +
      '<svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>' +
      '<span class="square-nav-option-text">导入歌单</span>' +
    '</div>';

  /* 已连接小芸音乐时，把同步入口放进这里，顶栏少一个图标位 */
  const linked = (typeof isNeteaseAccountLoggedIn === 'function') && isNeteaseAccountLoggedIn();
  if (linked) {
    html += '<div class="square-nav-divider"></div>' +
      '<div class="square-nav-option has-leading-icon ripple-btn" onclick="closeAllPageMenus(); handleSquareNeteaseSync(event)">' +
        '<svg class="square-nav-option-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 8.6h11.6"/><path d="m14.1 5.6 3 3-3 3"/><path d="M18.5 15.4H6.9"/><path d="m9.9 12.4-3 3 3 3"/></svg>' +
        '<span class="square-nav-option-text">同步小芸音乐歌单</span>' +
      '</div>';
  }

  menu.innerHTML = html;
}

function toggleSquareMoreMenu(event) {
  if (event) event.stopPropagation();
  const menu = document.getElementById('squareMoreMenu');
  if (!menu) return;
  const willOpen = !menu.classList.contains('open');
  closeAllPageMenus();
  if (willOpen) {
    renderSquareMoreMenu();
    menu.classList.add('open');
  }
}

function renderPlaylistSquare() {
  renderPlaylistSquareContent();
}

/* 卡片封面统一走一次「小芸音乐图床放大」：很多老歌单里存的还是当年 200y200 的地址，
   不清参数重取的话换多少次渲染都还是糊的 */
function upgradeSquareCoverUrl(url) {
  const u = String(url || '');
  if (!u) return '';
  if (!/music\.126\.net/.test(u)) return u;
  return u.split('?')[0] + '?param=500y500';
}

function buildSquareCardHtml(item, idx) {
  if (!item) return '';
  const cover = upgradeSquareCoverUrl(item.cover);
  return `
    <div class="square-card" onclick="handleSquareCardClick(${idx})">
      <div class="square-cover-wrap">
        ${cover ? `<img src="${escapeHtml(cover)}" class="square-cover" alt="" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">` : ''}
        <div class="square-cover-fallback" style="display:${cover ? 'none' : 'flex'};">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12c0-1.7.7-3.2 1.8-4.2"/><path d="M18 12c0 1.7-.7 3.2-1.8 4.2"/></svg>
        </div>
      </div>
      <div class="square-card-info">
        <div class="square-card-title">${escapeHtml(item.title || '')}</div>
        <div class="square-card-author">${escapeHtml(item.subLine || '')}</div>
      </div>
    </div>
  `;
}

function buildSquareLoadMoreFooter(state) {
  const loading = state === 'loading';
  const exhausted = state === 'exhausted' || state === 'empty';
  const text = loading
    ? '正在加载更多歌单'
    : (state === 'empty' ? '暂时没有更多歌单' : (exhausted ? '已经到底了' : '上滑加载更多歌单'));
  return `
    <div class="discover-load-more-footer square-load-more-footer ${loading ? 'is-loading' : ''} ${exhausted ? 'is-exhausted' : ''}">
      <span class="discover-load-more-spinner" aria-hidden="true"></span>
      <span class="discover-load-more-text">${text}</span>
    </div>
  `;
}

/* 歌单广场探索流：真实最热 / 最新 / 分类分页 */
function renderSquareExploreGrid(container) {
  const spec = getSquareExploreSpec();

  if (spec.type === 'recommend') {
    const items = getPlaylistSquareDatasets();
    if (items.length === 0) {
      maybeAutoRefreshSquarePlaylists();
      window._squareItemsCache = [];
      if (isRefreshingSquarePlaylists) {
        container.innerHTML = `
          <div class="square-loading-state">
            <span class="square-loading-spinner" aria-hidden="true"></span>
            <span>正在按你的口味挑选歌单</span>
          </div>`;
        return;
      }
      const hasNativeBridge = !!(window.AndroidBridge && (window.AndroidBridge.fetchHttpAsync || window.AndroidBridge.fetchHttpSync));
      const emptyTip = hasNativeBridge ? '歌单没加载出来，下拉再试一次' : '网页版受跨域限制，歌单要在 App 里才能加载';
      container.innerHTML = (typeof renderEmptyStateHtml === 'function')
        ? renderEmptyStateHtml(emptyTip)
        : `<div class="square-empty-state">${emptyTip}</div>`;
      return;
    }
    maybeAutoRefreshSquarePlaylists();
    window._squareItemsCache = items;
    const recommendFooter = squareRecommendAppending ? 'loading' : (squareRecommendExhausted ? 'empty' : 'idle');
    container.innerHTML = items.map(function (item, idx) {
      const author = getSquareAuthorName(item);
      const subLine = item.songCount ? `${author}  ${item.songCount}首` : author;
      const rawPlay = (typeof item.playCount === 'number')
        ? item.playCount
        : parseSquarePlayCount(item.playCount);
      return buildSquareCardHtml({
        title: item.title,
        cover: item.cover,
        playCount: rawPlay,
        playCountText: item.playCountText || (rawPlay > 0
          ? (typeof formatNeteasePlayCount === 'function' ? formatNeteasePlayCount(rawPlay) : '')
          : ''),
        subLine: subLine
      }, idx);
    }).join('') + buildSquareLoadMoreFooter(recommendFooter);
    return;
  }

  const key = getSquareExploreKey(spec);
  let cache = squareExploreCache[key];
  const recentlyFailed = !!(cache && !cache.loading && cache.items.length === 0 && cache.at && (Date.now() - cache.at < 20000));
  if (!cache || (cache.items.length === 0 && !cache.loading && !recentlyFailed)) {
    ensureSquareExploreLoaded(key, spec);
    container.innerHTML = `
      <div class="square-loading-state">
        <span class="square-loading-spinner" aria-hidden="true"></span>
        <span>正在拉取${spec.type === 'highquality' ? '精品' : '最热'}歌单</span>
      </div>`;
    return;
  }
  if (cache.items.length === 0) {
    container.innerHTML = (typeof renderEmptyStateHtml === 'function')
      ? renderEmptyStateHtml('这个分类暂时没有歌单')
      : '<div class="square-empty-state">这个分类暂时没有歌单</div>';
    return;
  }

  const items = cache.items.map(function (item) {
    return Object.assign({}, item, {
      title: item.name || item.title || '小芸音乐歌单',
      action: item.action || function () { openNeteaseOnlinePlaylistDetail(item.id); },
      subLine: `${getSquareAuthorName(item)}  ${item.trackCount || 0}首`
    });
  });
  window._squareItemsCache = items;

  const footerState = cache.loading ? 'loading' : (cache.exhausted ? 'exhausted' : 'idle');
  container.innerHTML = items.map(buildSquareCardHtml).join('') + buildSquareLoadMoreFooter(footerState);
}

/* 收藏 / 自建：本地歌单与小芸音乐云端歌单合并展示 */
function buildLibraryPlaylistItems(viewMode) {
  const list = [];
  const albums = Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : [];
  const loggedIn = (typeof isNeteaseAccountLoggedIn === 'function') && isNeteaseAccountLoggedIn();
  const cloud = (loggedIn && typeof getNeteaseCloudPlaylists === 'function') ? getNeteaseCloudPlaylists() : [];
  const cloudIdSet = new Set(cloud.map(function (p) { return String(p.id); }));

  albums.forEach(function (alb, idx) {
    if (!alb || alb.id === 'alb_all' || alb.id === 'alb_fav' || alb.id === 'alb_local') return;
    if (alb.isOnlineNetease && cloudIdSet.has(String(alb.neteaseId))) return;
    const isCollected = !!alb.isOnlineNetease && alb.isCollected === true;
    const isCustom = !alb.isOnlineNetease;
    if ((viewMode === 'collected' && isCollected) || (viewMode === 'custom' && isCustom)) {
      const songs = Array.isArray(alb.songs) ? alb.songs : [];
      let cover = (typeof getAlbumCover === 'function') ? getAlbumCover(alb) : '';
      if (!cover && alb.cover && /^(https?:|data:image\/)/i.test(String(alb.cover))) {
        cover = String(alb.cover);
      }
      if (!cover) {
        for (let i = songs.length - 1; i >= 0; i--) {
          if (songs[i] && songs[i].cover && /^(https?:|data:image\/)/i.test(String(songs[i].cover))) {
            cover = String(songs[i].cover);
            break;
          }
        }
      }
      list.push({
        albumIdx: idx,
        title: alb.title || (viewMode === 'collected' ? '收藏歌单' : '未命名歌单'),
        cover: cover,
        playCount: 0,
        playCountText: '',
        songCount: songs.length,
        author: alb.creator || alb.author || (viewMode === 'collected' ? '收藏歌单' : '自建歌单'),
        badge: '',
        action: function () {
          if (typeof openPlaylistDetail === 'function') openPlaylistDetail(idx);
        }
      });
    }
  });

  // 云端歌单：按真实归属直接并进「自建」与「收藏」，不再单开一个小芸音乐分类
  cloud.forEach(function (pl) {
    /* 红心歌单就是本地「我喜欢的」，不作为一个收藏歌单重复出现在广场 */
    if (pl.kind === 'fav') return;
    const want = (viewMode === 'custom') ? (pl.kind === 'created') : (pl.kind !== 'created');
    if (!want) return;
    list.push({
      albumIdx: -1,
      title: pl.name || '小芸音乐歌单',
      cover: pl.cover || '',
      playCount: Number(pl.playCount) || 0,
      playCountText: (Number(pl.playCount) > 0 && typeof formatNeteasePlayCount === 'function')
        ? formatNeteasePlayCount(pl.playCount) : '',
      songCount: Number(pl.trackCount) || 0,
      author: pl.creator || '小芸音乐',
      badge: 'cloud',
      action: function () {
        if (typeof openNeteaseOnlinePlaylistDetail === 'function') openNeteaseOnlinePlaylistDetail(String(pl.id));
      }
    });
  });

  return list;
}

function renderLibraryPlaylistGrid(container, viewMode) {
  const list = buildLibraryPlaylistItems(viewMode);
  window._squareItemsCache = list;
  if (list.length === 0) {
    const emptyTip = viewMode === 'collected' ? '暂无收藏歌单' : '暂无自建歌单';
    container.innerHTML = (typeof renderEmptyStateHtml === 'function')
      ? renderEmptyStateHtml(emptyTip)
      : `<div class="square-empty-state">${emptyTip}</div>`;
    return;
  }
  container.innerHTML = list.map(function (item, idx) {
    const subLine = `${item.songCount}首` + (item.badge === 'cloud' && item.author ? ' - ' + item.author : '');
    return buildSquareCardHtml({
      title: item.title,
      cover: item.cover,
      playCount: item.playCount,
      playCountText: item.playCountText,
      subLine: subLine
    }, idx);
  }).join('');
}

function renderPlaylistSquareContent() {
  const container = document.getElementById('squareGridContainer');
  if (!container) return;

  const viewMode = window._squareViewMode || 'square';
  const modeLabelEl = document.getElementById('squareModeSwitchLabel');
  if (modeLabelEl) modeLabelEl.textContent = getSquareViewModeLabel(viewMode);
  const actionsWrap = document.getElementById('squareHeaderActions');
  const filterBtn = document.getElementById('squareSortFilterTrigger');
  const moreBtn = document.getElementById('squareMoreActionBtn');
  const isLibraryMode = (viewMode === 'custom' || viewMode === 'collected');
  if (actionsWrap) {
    const showFilter = (viewMode === 'square');
    const showMore = isLibraryMode;
    /* 同步入口已并入三点菜单，顶栏不再单独占一个图标位 */
    const showAny = showFilter || showMore;
    if (filterBtn) filterBtn.style.display = showFilter ? 'inline-flex' : 'none';
    if (moreBtn) moreBtn.style.display = showMore ? 'inline-flex' : 'none';
    actionsWrap.style.display = 'inline-flex';
    actionsWrap.style.visibility = showAny ? 'visible' : 'hidden';
    actionsWrap.style.pointerEvents = showAny ? 'auto' : 'none';
  }

  if (isLibraryMode) {
    renderLibraryPlaylistGrid(container, viewMode);
    return;
  }

  if (window._squareTabIds.indexOf(window._squareActiveTab) === -1) {
    window._squareActiveTab = window._squareTabIds[0] || 'recommend';
  }
  renderSquareTabs();
  renderSquareExploreGrid(container);
}

function handleSquareCardClick(idx) {
  const item = window._squareItemsCache && window._squareItemsCache[idx];
  if (item && typeof item.action === 'function') {
    item.action();
  }
}

function handleSquarePlayClick(idx) {
  const item = window._squareItemsCache && window._squareItemsCache[idx];
  if (item && typeof item.action === 'function') {
    item.action();
  }
}

