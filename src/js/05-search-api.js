/* ================== 全网音乐搜索业务核心逻辑 ================== */
let _searchFocusTimer = null;
let _searchRequestSeq = 0;
let _searchSongsLoading = false;
let _searchPlaylistsLoading = false;
const SEARCH_SONGS_PAGE_SIZE = 50;
const SEARCH_ALL_SONG_PREVIEW_LIMIT = 35;
let _searchActiveKeyword = '';
let _searchSongsPage = 1;
let _searchSongsHasMore = false;
let _searchSongsLoadingMore = false;

function openSearchView() {
  const player = document.getElementById('viewPlayerFull');
  if (player && player.classList.contains('active')) {
    if (typeof openedPlayerFromSearch !== 'undefined') openedPlayerFromSearch = false;
    if (typeof closePlayerFull === 'function') closePlayerFull('to-right');
  }
  const searchEl = document.getElementById('viewSearchFull');
  const alreadyOpen = Boolean(searchEl && searchEl.classList.contains('active'));
  if (searchEl) searchEl.classList.add('active');
  document.body.classList.add('in-search-full');
  if (!alreadyOpen) {
    renderSearchHistory();
  } else {
    const scroller = searchEl ? searchEl.querySelector('.search-scroll-content') : null;
    if (scroller && scroller.scrollTop > 20) {
      scroller.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
}

function closeSearchView() {
  if (_searchFocusTimer) {
    clearTimeout(_searchFocusTimer);
    _searchFocusTimer = null;
  }
  window._openingPlaylistFromSearch = false;
  const detailEl = document.getElementById('viewPlaylistDetail');
  if (detailEl) detailEl.classList.remove('above-search');
  const input = document.getElementById('searchKeywordInput');
  if (input && document.activeElement === input) input.blur();
  document.getElementById('viewSearchFull').classList.remove('active');
  document.body.classList.remove('in-search-full');
  if (typeof forceResetViewportScroll === 'function') forceResetViewportScroll();
}

function handleSearchInputChange(el) {
  const hasValue = !!(el && el.value.trim());
  const clearBtn = document.getElementById('searchClearBtn');
  if (clearBtn) clearBtn.classList.toggle('visible', hasValue);
  if (!hasValue) {
    _searchRequestSeq++;
    _searchSongsLoading = false;
    _searchPlaylistsLoading = false;
    _searchActiveKeyword = '';
    _searchSongsPage = 1;
    _searchSongsHasMore = false;
    _searchSongsLoadingMore = false;
    currentSearchResults = [];
    currentSearchPlaylists = [];
    currentSearchTab = 'all';
    if (typeof syncSearchScopeTabUI === 'function') syncSearchScopeTabUI();
    const resultsBox = document.getElementById('searchResultsBox');
    const emptyState = document.getElementById('searchEmptyState');
    const loadingState = document.getElementById('searchLoadingState');
    const discoverSec = document.getElementById('searchDiscoverSection');
    if (resultsBox) resultsBox.style.display = 'none';
    if (emptyState) emptyState.classList.remove('active');
    if (loadingState) loadingState.classList.remove('active');
    if (discoverSec) discoverSec.style.display = '';
  }
}

function clearSearchInput() {
  _searchRequestSeq++;
  _searchSongsLoading = false;
  _searchPlaylistsLoading = false;
  _searchActiveKeyword = '';
  _searchSongsPage = 1;
  _searchSongsHasMore = false;
  _searchSongsLoadingMore = false;
  currentSearchResults = [];
  currentSearchPlaylists = [];
  currentSearchTab = 'all';
  if (typeof syncSearchScopeTabUI === 'function') syncSearchScopeTabUI();
  const input = document.getElementById('searchKeywordInput');
  if (input) {
    input.value = '';
    input.focus();
  }
  const clearBtn = document.getElementById('searchClearBtn');
  if (clearBtn) clearBtn.classList.remove('visible');
  document.getElementById('searchResultsBox').style.display = 'none';
  document.getElementById('searchEmptyState').classList.remove('active');
  document.getElementById('searchLoadingState').classList.remove('active');
  document.getElementById('searchDiscoverSection').style.display = '';
}

function quickSearch(kw) {
  const input = document.getElementById('searchKeywordInput');
  if (input) input.value = kw;
  handleSearchInputChange(input);
  triggerExecuteSearch();
}

function triggerExecuteSearch() {
  const input = document.getElementById('searchKeywordInput');
  const kw = input ? input.value.trim() : '';
  if (!kw) {
    toast('请输入要搜索的歌曲、歌手或歌单');
    return;
  }
  executeSearch(kw);
}

function renderSearchHistory() {
  const historySec = document.getElementById('searchHistorySection');
  const container = document.getElementById('searchHistoryTags');
  if (!historySec || !container) return;

  if (!searchHistory.length) {
    historySec.style.display = 'none';
    return;
  }
  historySec.style.display = 'flex';
  container.innerHTML = searchHistory.slice(0, 8).map(kw => `
    <button type="button" class="search-history-chip" onclick="quickSearch('${escapeHtml(kw)}')">${escapeHtml(kw)}</button>
  `).join('');
}

function saveSearchHistory(kw) {
  if (!kw) return;
  searchHistory = searchHistory.filter(item => item !== kw);
  searchHistory.unshift(kw);
  if (searchHistory.length > 12) searchHistory.pop();
  try {
    localStorage.setItem('yyrc_search_history', JSON.stringify(searchHistory));
  } catch(e) {}
  renderSearchHistory();
}

function clearSearchHistory() {
  searchHistory = [];
  try {
    localStorage.removeItem('yyrc_search_history');
  } catch(e) {}
  renderSearchHistory();
  toast('已清空搜索历史');
}

/* 热门搜索推荐词库与一键换一批 */
const HOT_SEARCH_POOL = [
  '周杰伦', '林俊杰', '陈奕迅', '起风了', '晴天', '七里香',
  '陶喆', '王菲', '邓紫棋', '薛之谦', '单车', '稻香',
  '海阔天空', '牵丝戏', '匆匆那年', '天下有情人', '夜曲', '告白气球',
  '富士山下', '如愿', '花海', '青花瓷', '爱在西元前', '光年之外'
];

function refreshHotSearchKeywords() {
  const container = document.getElementById('hotSearchTagsContainer');
  const btn = (typeof event !== 'undefined' && event && event.currentTarget) ? event.currentTarget : document.querySelector('.search-action-icon-btn[title="换一批推荐"]');
  if (btn) {
    btn.style.transition = 'transform 0.4s ease';
    btn.style.transform = 'rotate(360deg)';
    setTimeout(() => {
      btn.style.transition = 'none';
      btn.style.transform = 'none';
    }, 420);
  }
  if (!container) return;
  const shuffled = [...HOT_SEARCH_POOL].sort(() => 0.5 - Math.random()).slice(0, 10);
  container.innerHTML = shuffled.map((kw, i) => `
    <button type="button" class="search-hot-item" onclick="quickSearch('${escapeHtml(kw)}')"><span class="search-hot-num">${String(i + 1).padStart(2, '0')}</span><span class="search-hot-text">${escapeHtml(kw)}</span></button>
  `).join('');
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const searchResultCache = new Map();

/* ============ 伴奏与劣质版本统一防御（自动换源匹配时严格拦截） ============ */
/* 标题黑名单：伴奏、无人声、纯音乐器乐版、翻唱、现场版与试听残片等。
   仅拦截自动匹配场景；用户搜索词本身包含此类字样时自动放行，保证主动搜索伴奏不受影响 */
const BAD_AUTO_MATCH_KEYWORDS = [
  '伴奏', '无人声', '纯音乐', '钢琴版', '吉他版', '八音盒', '哼唱版', '消音版', '翻唱', '现场版',
  'instrumental', 'karaoke', '卡拉ok', 'offvocal', 'backingtrack', 'minustrack',
  '试听', '片段', '铃声', '30s', '30秒', '副歌', '高潮版', '截取'
];

function isBadAutoMatchTitle(name) {
  if (!name) return false;
  const n = String(name).toLowerCase().replace(/[\s\-_—~]/g, '');
  return BAD_AUTO_MATCH_KEYWORDS.some(k => n.includes(k.toLowerCase().replace(/[\s\-_—~]/g, '')));
}

/* 音源平台展示名映射（严禁使用间隔号，一律使用半角减号） */
const SOURCE_DISPLAY_NAMES = { netease: '小芸音乐', tencent: '小秋音乐', kugou: '小枸音乐', kuwo: '小蜗音乐', auto: '智能' };

/* ================== 小秋音乐（QQ音乐）与小枸音乐（酷狗）官方直连音源 ==================
   第三方聚合站（gdstudio）已下线 tencent / kugou 的检索与取流，过去点「切换音源」
   会静默回落到小芸音乐。这里改成直连官方接口：
   - 小秋：c.y.qq.com 检索 + u.y.qq.com vkey 取流（免费曲目可播，付费曲目官方不签名）
   - 小枸：mobilecdn.kugou.com 检索 + m.kugou.com 播放信息取流（免费曲目可播） */
const TENCENT_SEARCH_ENDPOINT = 'https://c.y.qq.com/soso/fcgi-bin/search_for_qq_cp';
const TENCENT_VKEY_ENDPOINT = 'https://u.y.qq.com/cgi-bin/musicu.fcg';
const KUGOU_SEARCH_ENDPOINT = 'http://mobilecdn.kugou.com/api/v3/search/song';
const KUGOU_PLAYINFO_ENDPOINT = 'http://m.kugou.com/app/i/getSongInfo.php';

/* 民间音源后端（星海公开接口）：酷狗可取到 320k 完整音源，
   小秋需该站卡密认证，未授权时返回 403，由官方免费通道兜底 */
const MINGJIAN_BACKEND_BASES = ['https://yy1.zddyr.top/lx/api/', 'https://zrcdy.dpdns.org/lx/api/'];

/* 民间后端取流需要专辑号与曲名辅助，检索时顺手记下来，避免取流阶段再查一次 */
const KUGOU_ALBUM_ID_CACHE = {};
const KUGOU_SONG_META_CACHE = {};
const TENCENT_SONG_META_CACHE = {};
const KUWO_SONG_META_CACHE = {};

async function requestMingjianBackend(params) {
  const query = Object.keys(params).map(k => `${encodeURIComponent(k)}=${encodeURIComponent(params[k] == null ? '' : params[k])}`).join('&');
  for (const base of MINGJIAN_BACKEND_BASES) {
    try {
      const res = await universalFetch(`${base}?${query}`, { timeout: 6000 });
      if (!res || !res.ok) continue;
      const data = await res.json();
      if (data && data.code === 200 && typeof data.url === 'string' && /^https?:\/\//i.test(data.url)) {
        return data.url.replace(/^http:\/\//i, 'https://');
      }
    } catch (e) {}
  }
  return '';
}

async function resolveKugouMingjianUrl(songHash, albumId, quality) {
  if (!songHash) return '';
  return requestMingjianBackend({
    source: 'kg',
    quality: quality || 320,
    songmid: songHash,
    albumId: albumId || '',
    mainHash: songHash
  });
}

async function resolveTencentMingjianUrl(songMid, name, singer, interval, quality) {
  if (!songMid) return '';
  return requestMingjianBackend({
    source: 'qq',
    name: name || '',
    singer: singer || '',
    songmid: songMid,
    interval: interval || '',
    quality: quality || 320
  });
}

/* 酷我民间换源：anti.s 无需任何鉴权，按曲名 + 歌手 + 时长匹配后直接下发整曲音频。
   小秋（QQ）的付费曲官方不签名、星海后端又要卡密，这里作为最终兜底保证「点了就能完整放」 */
const KUWO_SEARCH_ENDPOINT = 'http://search.kuwo.cn/r.s';
const KUWO_ANTI_ENDPOINT = 'http://antiserver.kuwo.cn/anti.s';
const KUWO_URL_CACHE = {};

function normalizeSongMatchKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/&nbsp;/g, '')
    .replace(/[\s\-_/()（）\[\]【】,.!?、'"“”]/g, '');
}

function decodeKuwoText(str) {
  return String(str || '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();
}

async function resolveKuwoFullUrl(name, singer, intervalSec) {
  const wantName = normalizeSongMatchKey(name);
  if (!wantName) return '';
  const firstSinger = String(singer || '').split(/\s*\/\s*/)[0];
  const cacheKey = `${wantName}|${normalizeSongMatchKey(firstSinger)}`;
  if (KUWO_URL_CACHE[cacheKey]) return KUWO_URL_CACHE[cacheKey];
  try {
    const keyword = [name, firstSinger].filter(Boolean).join(' ');
    const searchUrl = `${KUWO_SEARCH_ENDPOINT}?all=${encodeURIComponent(keyword)}&ft=music&itemset=web_2013&client=kt&pn=0&rn=10&rformat=json&encoding=utf8`;
    const res = await universalFetch(searchUrl, { timeout: 6000 });
    if (!res || !res.ok) return '';
    const text = await res.text();
    const blocks = String(text).split('},{');
    const wantSec = Number(intervalSec) || 0;
    const wantSpecial = /伴奏|纯音乐|remix|dj|live|现场/i.test(String(name));
    let best = null;
    for (const block of blocks) {
      const ridMatch = block.match(/'DC_TARGETID':\s*'(\d+)'/);
      const nameMatch = block.match(/'NAME':\s*'([^']*)'/);
      const artistMatch = block.match(/'ARTIST':\s*'([^']*)'/);
      const durMatch = block.match(/'DURATION':\s*'(\d+)'/);
      if (!ridMatch || !nameMatch) continue;
      const itemName = decodeKuwoText(nameMatch[1]);
      const itemKey = normalizeSongMatchKey(itemName);
      const itemDur = Number(durMatch && durMatch[1]) || 0;
      const itemArtist = decodeKuwoText(artistMatch && artistMatch[1]);
      if (!itemKey || !itemKey.includes(wantName) && !wantName.includes(itemKey)) continue;
      if (!wantSpecial && /伴奏|纯音乐|remix|dj版|live|现场/i.test(itemName)) continue;
      let score = itemKey === wantName ? 100 : 60;
      if (firstSinger && normalizeSongMatchKey(itemArtist).includes(normalizeSongMatchKey(firstSinger))) score += 20;
      if (wantSec > 0 && itemDur > 0) {
        const diff = Math.abs(itemDur - wantSec);
        score += diff <= 3 ? 30 : (diff <= 8 ? 10 : -40);
      }
      if (!best || score > best.score) best = { rid: ridMatch[1], score };
    }
    if (!best || best.score < 100) return '';
    const antiUrl = `${KUWO_ANTI_ENDPOINT}?type=convert_url&format=mp3&response=url&rid=MUSIC_${best.rid}`;
    const antiRes = await universalFetch(antiUrl, { timeout: 6000 });
    if (!antiRes || !antiRes.ok) return '';
    const raw = String(await antiRes.text()).trim();
    const urlMatch = raw.match(/https?:\/\/[^\s'"]+/);
    if (!urlMatch) return '';
    const finalUrl = urlMatch[0].replace(/^http:\/\//i, 'https://');
    KUWO_URL_CACHE[cacheKey] = finalUrl;
    return finalUrl;
  } catch (e) {
    return '';
  }
}

/* 小蜗音乐（酷我）直连检索：search.kuwo.cn 返回单引号伪 JSON，按块提取字段 */
async function searchKuwoDirect(keyword, limit, page) {
  const rn = Math.max(1, Math.min(30, Number(limit) || 10));
  const pn = Math.max(0, (Math.max(1, Number(page) || 1) - 1) * rn);
  const url = `${KUWO_SEARCH_ENDPOINT}?all=${encodeURIComponent(keyword)}&ft=music&itemset=web_2013&client=kt&pn=${pn}&rn=${rn}&rformat=json&encoding=utf8`;
  try {
    const res = await universalFetch(url, { timeout: 6000 });
    if (!res || !res.ok) return [];
    const text = String(await res.text());
    return text.split('},{').map(block => {
      const ridMatch = block.match(/'DC_TARGETID':\s*'(\d+)'/);
      const nameMatch = block.match(/'NAME':\s*'([^']*)'/);
      if (!ridMatch || !nameMatch) return null;
      const artistMatch = block.match(/'ARTIST':\s*'([^']*)'/);
      const albumMatch = block.match(/'ALBUM':\s*'([^']*)'/);
      const durMatch = block.match(/'DURATION':\s*'(\d+)'/);
      const picMatch = block.match(/'web_albumpic_short':\s*'([^']*)'/);
      const pic = picMatch ? picMatch[1] : '';
      return {
        id: ridMatch[1],
        url_id: ridMatch[1],
        name: decodeKuwoText(nameMatch[1]),
        artist: decodeKuwoText(artistMatch && artistMatch[1]) || '未知歌手',
        album: decodeKuwoText(albumMatch && albumMatch[1]),
        duration: Number(durMatch && durMatch[1]) || 0,
        source: 'kuwo',
        cover: pic ? `https://img1.kuwo.cn/star/albumcover/300/${pic}` : ''
      };
    }).filter(item => item && item.name && item.name !== '未知歌曲');
  } catch (e) {
    return [];
  }
}

/* 小蜗民间取流（星海 kw 通道）：按酷我 rid 直接换 320k 完整音频，不返回试听片段 */
async function resolveKuwoMingjianUrl(rid, name, singer, interval, quality) {
  if (!rid) return '';
  return requestMingjianBackend({
    source: 'kw',
    quality: quality || 320,
    songmid: rid,
    name: name || '',
    singer: singer || '',
    interval: interval || ''
  });
}

/* 小蜗官方兜底：convert_url3 直接给整曲 mp3 地址（128k），同样不是试听片段 */
async function resolveKuwoAntiUrl(rid) {
  if (!rid) return '';
  const cacheKey = `anti|${rid}`;
  if (KUWO_URL_CACHE[cacheKey]) return KUWO_URL_CACHE[cacheKey];
  try {
    const res = await universalFetch(`${KUWO_ANTI_ENDPOINT}?type=convert_url3&rid=MUSIC_${encodeURIComponent(String(rid))}&format=mp3&br=320kmp3`, { timeout: 6000 });
    if (!res || !res.ok) return '';
    const raw = String(await res.text()).trim();
    let url = '';
    try {
      const data = JSON.parse(raw);
      if (data && typeof data.url === 'string') url = data.url;
    } catch (e) {}
    if (!url) {
      const m = raw.match(/https?:\/\/[^\s'"]+/);
      if (m) url = m[0];
    }
    if (!url) return '';
    const finalUrl = url.replace(/^http:\/\//i, 'https://');
    KUWO_URL_CACHE[cacheKey] = finalUrl;
    return finalUrl;
  } catch (e) {
    return '';
  }
}

/* 同名整曲换源：按曲名 + 歌手 + 时长到小枸（酷狗）库里找同一首歌，命中后走星海民间后端取 320k 整曲。
   小秋的付费曲目官方不签名，星海 QQ 通道又要卡密，这里保证「点了小秋也能放出完整整曲」 */
const SWAP_URL_CACHE = {};

function pickSwapCandidate(list, name, singer, intervalSec) {
  const wantName = normalizeSongMatchKey(name);
  if (!wantName) return null;
  const firstSinger = String(singer || '').split(/\s*\/\s*/)[0];
  const wantSec = Number(intervalSec) || 0;
  const wantSpecial = /伴奏|纯音乐|remix|dj|live|现场/i.test(String(name));
  let best = null;
  (list || []).forEach(item => {
    const itemName = String(item.name || '');
    const itemKey = normalizeSongMatchKey(itemName);
    if (!itemKey) return;
    if (!wantSpecial && /伴奏|纯音乐|remix|dj版/i.test(itemName)) return;
    let score = itemKey === wantName ? 100 : (itemKey.startsWith(wantName) || itemKey.endsWith(wantName) ? 55 : 0);
    if (!score) return;
    if (firstSinger && normalizeSongMatchKey(item.artist).includes(normalizeSongMatchKey(firstSinger))) score += 25;
    const dur = Number(item.duration) || 0;
    if (wantSec > 0 && dur > 0) {
      const diff = Math.abs(dur - wantSec);
      score += diff <= 3 ? 35 : (diff <= 8 ? 8 : -20);
    }
    if (!best || score > best.score) best = { item, score };
  });
  return (best && best.score >= 100) ? best.item : null;
}

async function resolveSwappedFullTrackUrl(name, singer, intervalSec) {
  const wantName = normalizeSongMatchKey(name);
  if (!wantName) return '';
  const cacheKey = `${wantName}|${normalizeSongMatchKey(String(singer || '').split(/\s*\/\s*/)[0])}|${Number(intervalSec) || 0}`;
  if (SWAP_URL_CACHE[cacheKey]) return SWAP_URL_CACHE[cacheKey];
  try {
    const firstSinger = String(singer || '').split(/\s*\/\s*/)[0];
    const keyword = [name, firstSinger].filter(Boolean).join(' ');
    const list = await searchKugouDirect(keyword, 10, 1);
    const picked = pickSwapCandidate(list, name, singer, intervalSec);
    if (!picked) return '';
    const hash = String(picked.id || '');
    const albumId = (KUGOU_ALBUM_ID_CACHE[hash]) || String(picked.albumId || '');
    let url = await resolveKugouMingjianUrl(hash, albumId, 320);
    if (!url) url = await resolveKugouAudioUrl(hash);
    if (!url && typeof resolveKuwoFullUrl === 'function') {
      url = await resolveKuwoFullUrl(name, singer, intervalSec);
    }
    if (url) SWAP_URL_CACHE[cacheKey] = url;
    return url || '';
  } catch (e) {
    return '';
  }
}

function buildTencentAlbumCover(albumMid) {  if (!albumMid) return '';
  return `https://y.qq.com/music/photo_new/T002R300x300M000${albumMid}.jpg`;
}

async function searchTencentDirect(keyword, count = 10, page = 1) {
  if (!keyword) return [];
  try {
    const url = `${TENCENT_SEARCH_ENDPOINT}?w=${encodeURIComponent(keyword)}&format=json&p=${page}&n=${count}&cr=1&g_tk=5381&t=0`;
    const res = await universalFetch(url, { timeout: 5000 });
    if (!res || !res.ok) return [];
    const data = await res.json();
    const list = (data && data.data && data.data.song && Array.isArray(data.data.song.list)) ? data.data.song.list : [];
    return list.filter(s => s && s.songmid).map(s => {
      const singers = Array.isArray(s.singer) ? s.singer.map(x => x && x.name).filter(Boolean).join(' / ') : '';
      const payPlay = (s.pay && typeof s.pay.payplay === 'number') ? s.pay.payplay : 0;
      TENCENT_SONG_META_CACHE[String(s.songmid)] = {
        name: s.songname || '',
        singer: Array.isArray(s.singer) ? s.singer.map(x => x && x.name).filter(Boolean).join(' / ') : '',
        interval: Number(s.interval) || 0
      };
      return {
        id: s.songmid,
        url_id: s.songmid,
        name: s.songname || s.title || '未知歌曲',
        artist: singers || '未知歌手',
        album: s.albumname || '',
        albumMid: s.albummid || '',
        cover: buildTencentAlbumCover(s.albummid),
        source: 'tencent',
        duration: Number(s.interval) || 0,
        isPaid: payPlay === 1
      };
    });
  } catch (e) {
    console.warn('Tencent direct search failed:', e);
    return [];
  }
}

/* 小秋取流：免费曲目官方会下发带 vkey 的 purl，付费曲目 purl 为空（需登录态，不做绕过） */
async function resolveTencentAudioUrl(songMid) {
  if (!songMid) return '';
  try {
    const payload = {
      req_0: {
        module: 'vkey.GetVkeyServer',
        method: 'CgiGetVkey',
        param: { guid: '10000', songmid: [String(songMid)], songtype: [0], uin: '0', loginflag: 1, platform: '20' }
      },
      comm: { uin: 0, format: 'json', ct: 24, cv: 0 }
    };
    const url = `${TENCENT_VKEY_ENDPOINT}?format=json&data=${encodeURIComponent(JSON.stringify(payload))}`;
    const res = await universalFetch(url, { timeout: 5000 });
    if (!res || !res.ok) return '';
    const data = await res.json();
    const midInfo = data && data.req_0 && data.req_0.data && Array.isArray(data.req_0.data.midurlinfo) ? data.req_0.data.midurlinfo[0] : null;
    const purl = (midInfo && typeof midInfo.purl === 'string') ? midInfo.purl : '';
    if (!purl) return '';
    if (/^https?:\/\//i.test(purl)) return purl.replace(/^http:\/\//i, 'https://');
    return 'https://ws.stream.qqmusic.qq.com/' + purl;
  } catch (e) {
    return '';
  }
}

async function searchKugouDirect(keyword, count = 10, page = 1) {
  if (!keyword) return [];
  try {
    const url = `${KUGOU_SEARCH_ENDPOINT}?format=json&keyword=${encodeURIComponent(keyword)}&page=${page}&pagesize=${count}&showtype=1`;
    const res = await universalFetch(url, { timeout: 5000 });
    if (!res || !res.ok) return [];
    const data = await res.json();
    const list = (data && data.data && Array.isArray(data.data.info)) ? data.data.info : [];
    return list.filter(s => s && s.hash).map(s => {
      const payType = typeof s.pay_type === 'number' ? s.pay_type : 0;
      if (s.album_id) KUGOU_ALBUM_ID_CACHE[String(s.hash)] = String(s.album_id);
      KUGOU_SONG_META_CACHE[String(s.hash)] = {
        name: s.songname || '',
        singer: s.singername || s.singer_name || '',
        interval: Number(s.duration) || 0
      };
      return {
        id: s.hash,
        url_id: s.hash,
        name: s.songname || '未知歌曲',
        artist: s.singername || s.singer_name || '未知歌手',
        album: s.album_name || '',
        albumId: s.album_id || '',
        cover: '',
        source: 'kugou',
        duration: Number(s.duration) || 0,
        isPaid: payType !== 0
      };
    });
  } catch (e) {
    console.warn('Kugou direct search failed:', e);
    return [];
  }
}

/* 小枸取流：免费曲目播放信息接口直接给出 CDN 直链，付费曲目返回空 */
async function resolveKugouAudioUrl(songHash) {
  if (!songHash) return '';
  try {
    const url = `${KUGOU_PLAYINFO_ENDPOINT}?cmd=playInfo&hash=${encodeURIComponent(String(songHash))}`;
    const res = await universalFetch(url, { timeout: 5000 });
    if (!res || !res.ok) return '';
    const data = await res.json();
    const playUrl = (data && typeof data.url === 'string') ? data.url : '';
    if (!/^http/i.test(playUrl)) return '';
    return playUrl.replace(/^http:\/\//i, 'https://');
  } catch (e) {
    return '';
  }
}

/* 从多源检索结果中挑选最优候选：
   1. 严格过滤伴奏与劣质版本标题（allowBadVersion 为 true 时放行，用于用户主动聆听伴奏等场景）；
   2. 优先时长与原曲对齐的母带（±8 秒，其次 ±15 秒），坚决拒绝随机匹配到伴奏版；
   3. excludeKeys 中的「源_id」组合将被排除（通常是当前已验证异常的音源组合） */
function pickBestAudioCandidate(matches, refDurationSec, excludeKeys, allowBadVersion) {
  if (!Array.isArray(matches) || matches.length === 0) return null;
  const clean = matches.filter(item => {
    if (!item) return false;
    const candId = String(item.url_id || item.id || '');
    if (!candId) return false;
    const candSource = item.source || 'netease';
    if (excludeKeys && excludeKeys.has(candSource + '_' + candId)) return false;
    if (item.duration > 0 && item.duration < 50) return false;
    if (!allowBadVersion && isBadAutoMatchTitle(item.name || item.title || '')) return false;
    return true;
  });
  if (clean.length === 0) return null;
  if (refDurationSec > 0) {
    const byWindow = (win) => clean.find(item => item.duration > 0 && Math.abs(item.duration - refDurationSec) <= win);
    return byWindow(8) || byWindow(15) || clean[0];
  }
  return clean[0];
}

/* 判定用户是否正在主动聆听伴奏等特殊版本：以歌曲自身标题包含黑名单字样为准，
   此时自动换源匹配必须放行同类候选，绝不允许把用户故意点播的伴奏版切走 */
function isDeliberateSpecialVersion(song) {
  return !!(song && !song.isLocal && isBadAutoMatchTitle(song.title || ''));
}

function syncSearchScopeTabUI() {
  const tabs = document.querySelectorAll('#searchScopeTabs .search-scope-tab');
  tabs.forEach(function (btn) {
    const isActive = (btn.getAttribute('data-tab') === currentSearchTab);
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
  });
}

function switchSearchTab(tab) {
  currentSearchTab = (tab === 'song' || tab === 'playlist') ? tab : 'all';
  syncSearchScopeTabUI();
  renderSearchResults();
  const scroller = document.querySelector('#viewSearchFull .search-scroll-content');
  if (scroller) scroller.scrollTop = 0;
}

function collectLocalSearchPlaylists(keyword, includeSquareCache) {
  const tokens = String(keyword || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const matchesTokens = function (text) {
    const hay = String(text || '').toLowerCase();
    for (let i = 0; i < tokens.length; i++) {
      if (!hay.includes(tokens[i])) return false;
    }
    return true;
  };
  const out = [];
  const seenNetease = new Set();

  (Array.isArray(VINYL_ALBUMS) ? VINYL_ALBUMS : []).forEach(function (alb, idx) {
    if (!alb || alb.id === 'alb_all' || alb.id === 'alb_fav' || alb.id === 'alb_local') return;
    const text = [alb.title || '', alb.author || '', alb.desc || ''].join(' ');
    if (!matchesTokens(text)) return;
    const pid = alb.neteaseId ? String(alb.neteaseId) : '';
    if (pid) seenNetease.add(pid);
    const cover = (typeof getAlbumCover === 'function')
      ? getAlbumCover(alb)
      : (alb.customCover || alb.cover || '');
    out.push({
      id: pid || ('local_alb_' + idx),
      neteaseId: pid,
      localAlbumIdx: idx,
      name: String(alb.title || '未命名歌单').replace(/[\u00b7\/]/g, ' ').trim(),
      creator: String(alb.author || '自建歌单').replace(/[\u00b7\/]/g, ' ').trim(),
      cover: cover,
      trackCount: Array.isArray(alb.songs) ? alb.songs.length : 0,
      playCount: 0,
      playCountText: '',
      desc: String(alb.desc || '').replace(/[\u00b7\/]/g, ' ').trim(),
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
      if (!matchesTokens(text)) return;
      seenNetease.add(pid);
      out.push({
        id: pid,
        neteaseId: pid,
        localAlbumIdx: -1,
        name: String(p.name || '云端歌单').replace(/[\u00b7\/]/g, ' ').trim(),
        creator: String(p.creator || '小芸音乐').replace(/[\u00b7\/]/g, ' ').trim(),
        cover: p.cover || '',
        trackCount: Number(p.trackCount) || 0,
        playCount: Number(p.playCount) || 0,
        playCountText: (p.playCount > 0 && typeof formatNeteasePlayCount === 'function') ? formatNeteasePlayCount(p.playCount) : '',
        desc: '',
        isLocalPlaylist: false,
        isCollected: (p.kind === 'collected')
      });
    });
  } catch (e) {}

  if (includeSquareCache && typeof currentNeteasePlaylists !== 'undefined' && Array.isArray(currentNeteasePlaylists)) {
    currentNeteasePlaylists.forEach(function (p) {
      if (!p || !p.id) return;
      const pid = String(p.id);
      if (seenNetease.has(pid)) return;
      const text = [p.name || '', p.creator || '', p.tags || '', p.desc || ''].join(' ');
      if (!matchesTokens(text)) return;
      seenNetease.add(pid);
      out.push({
        id: pid,
        neteaseId: pid,
        localAlbumIdx: -1,
        name: String(p.name || '精选歌单').replace(/[\u00b7\/]/g, ' ').trim(),
        creator: String(p.creator || '小芸音乐').replace(/[\u00b7\/]/g, ' ').trim(),
        cover: p.cover || '',
        trackCount: Number(p.trackCount) || 0,
        playCount: Number(p.playCount) || 0,
        playCountText: p.playCountText || ((p.playCount > 0 && typeof formatNeteasePlayCount === 'function') ? formatNeteasePlayCount(p.playCount) : ''),
        creatorAvatar: p.creatorAvatar || '',
        desc: String(p.desc || '').replace(/[\u00b7\/]/g, ' ').trim(),
        isLocalPlaylist: false
      });
    });
  }

  return out;
}

async function requestOnlinePlaylistSearch(keyword, limit, offset) {
  const kw = String(keyword || '').trim();
  if (!kw) return [];
  const pageSize = Math.max(1, Math.min(40, Number(limit) || 24));
  const off = Math.max(0, Number(offset) || 0);

  const normalizeMapped = function (list) {
    if (!Array.isArray(list)) return [];
    return list.filter(Boolean).map(function (item) {
      const pid = String(item.id || '');
      const playCnt = Number(item.playCount) || 0;
      const playTxt = item.playCountText || ((playCnt > 0 && typeof formatNeteasePlayCount === 'function') ? formatNeteasePlayCount(playCnt) : '');
      return {
        id: pid,
        neteaseId: pid,
        localAlbumIdx: -1,
        name: String(item.name || '').replace(/[\u00b7\/]/g, ' ').trim(),
        creator: String(item.creator || '小芸音乐').replace(/[\u00b7\/]/g, ' ').trim(),
        creatorAvatar: item.creatorAvatar || '',
        cover: item.cover || '',
        trackCount: Number(item.trackCount) || 0,
        playCount: playCnt,
        playCountText: playTxt,
        subscribedCount: Number(item.subscribedCount) || 0,
        commentCount: Number(item.commentCount) || 0,
        shareCount: Number(item.shareCount) || 0,
        desc: String(item.desc || '').replace(/[\u00b7\/]/g, ' ').trim(),
        isLocalPlaylist: false
      };
    }).filter(function (p) { return Boolean(p.neteaseId && p.name); });
  };

  if (typeof requestSquarePlaylistsByKeyword === 'function') {
    try {
      const list1 = await requestSquarePlaylistsByKeyword(kw, off, pageSize);
      const mapped1 = normalizeMapped(list1);
      if (mapped1.length > 0) return mapped1;
    } catch (e) {}
  }

  const encoded = encodeURIComponent(kw);
  try {
    const webUrl = `https://music.163.com/api/search/get/web?csrf_token=&s=${encoded}&type=1000&offset=${off}&total=true&limit=${pageSize}`;
    const res = await universalFetch(webUrl, { timeout: 5500 });
    if (res && res.ok) {
      const data = await res.json();
      const rawList = (data && data.result && Array.isArray(data.result.playlists)) ? data.result.playlists : [];
      if (rawList.length > 0 && typeof mapNeteasePlaylistItem === 'function') {
        const mapped2 = normalizeMapped(rawList.map(function (p) { return mapNeteasePlaylistItem(p, kw); }));
        if (mapped2.length > 0) return mapped2;
      }
    }
  } catch (e) {}

  try {
    if (typeof neteaseWeapi === 'function') {
      const data = await neteaseWeapi('/cloudsearch/get/web', {
        s: kw, type: '1000', limit: String(pageSize), offset: String(off), total: 'true'
      }, 9000);
      const rawList = (data && data.result && Array.isArray(data.result.playlists)) ? data.result.playlists : [];
      if (rawList.length > 0 && typeof mapNeteasePlaylistItem === 'function') {
        const mapped3 = normalizeMapped(rawList.map(function (p) { return mapNeteasePlaylistItem(p, kw); }));
        if (mapped3.length > 0) return mapped3;
      }
    }
  } catch (e) {}

  return [];
}

function openSearchPlaylistItem(idx) {
  const item = currentSearchPlaylists[idx];
  if (!item) return;
  const input = document.getElementById('searchKeywordInput');
  if (input && document.activeElement === input) input.blur();
  window._openingPlaylistFromSearch = true;
  if (item.neteaseId) {
    window._searchPlaylistMetaCache = window._searchPlaylistMetaCache || {};
    window._searchPlaylistMetaCache[String(item.neteaseId)] = item;
    if (typeof openNeteaseOnlinePlaylistDetail === 'function') {
      openNeteaseOnlinePlaylistDetail(item.neteaseId);
      return;
    }
  }
  if (typeof item.localAlbumIdx === 'number' && item.localAlbumIdx >= 0 && typeof openPlaylistDetail === 'function') {
    openPlaylistDetail(item.localAlbumIdx);
  }
}

/* 核心异步搜索请求：融合本地曲库/歌单与全网单曲/歌单并发检索 */
async function executeSearch(keyword) {
  const reqId = ++_searchRequestSeq;
  saveSearchHistory(keyword);
  document.getElementById('searchDiscoverSection').style.display = 'none';
  document.getElementById('searchEmptyState').classList.remove('active');

  const lowerKw = keyword.toLowerCase().trim();
  const trialKeywords = ['试听', '片段', '铃声', '30s', '30秒', '副歌', '高潮版', '截取'];
  const localMatches = ALL_LIBRARY_SONGS.filter(s => {
    if (s.duration > 0 && s.duration < 50) return false;
    const title = (s.title || '').toLowerCase();
    if (trialKeywords.some(k => title.includes(k))) return false;
    return (title && title.includes(lowerKw)) || (s.artist && s.artist.toLowerCase().includes(lowerKw));
  }).map(s => ({
    id: s.id,
    name: s.title,
    artist: s.artist,
    album: '本地已存音频',
    cover: s.cover || '',
    isLocal: true,
    fileUrl: s.fileUrl,
    duration: s.duration,
    lrc: s.lrc
  }));

  const localPlaylists = collectLocalSearchPlaylists(keyword, false);
  _searchActiveKeyword = keyword;
  _searchSongsPage = 1;
  _searchSongsHasMore = false;
  _searchSongsLoadingMore = false;
  currentSearchResults = [...localMatches];
  currentSearchPlaylists = [...localPlaylists];
  _searchSongsLoading = true;
  _searchPlaylistsLoading = true;

  const loadingEl = document.getElementById('searchLoadingState');
  const resultsBox = document.getElementById('searchResultsBox');
  const emptyEl = document.getElementById('searchEmptyState');

  if (localMatches.length > 0 || localPlaylists.length > 0) {
    if (loadingEl) loadingEl.classList.remove('active');
    renderSearchResults();
  } else {
    if (resultsBox) resultsBox.style.display = 'none';
    if (loadingEl) loadingEl.classList.add('active');
  }

  const refreshAfterSettlement = function () {
    if (reqId !== _searchRequestSeq) return;
    if (currentSearchResults.length > 0 || currentSearchPlaylists.length > 0) {
      if (loadingEl) loadingEl.classList.remove('active');
      if (emptyEl) emptyEl.classList.remove('active');
      renderSearchResults();
    } else if (!_searchSongsLoading && !_searchPlaylistsLoading) {
      if (loadingEl) loadingEl.classList.remove('active');
      if (resultsBox) resultsBox.style.display = 'none';
      const emptyMsg = document.getElementById('searchEmptyMsg');
      if (emptyMsg) emptyMsg.textContent = `未找到「${keyword}」，可尝试换个关键词`;
      if (emptyEl) emptyEl.classList.add('active');
    }
  };

  const songPromise = requestOnlineSearch(keyword, SEARCH_SONGS_PAGE_SIZE, 1).then(function (onlineResults) {
    if (reqId !== _searchRequestSeq) return;
    _searchSongsLoading = false;
    const onlineArr = Array.isArray(onlineResults) ? onlineResults : [];
    _searchSongsHasMore = onlineArr.length >= 20;
    currentSearchResults = [...localMatches, ...onlineArr];
    refreshAfterSettlement();
    if (_searchSongsHasMore) {
      appendSearchSongsPage(keyword, reqId, 2, true);
    }
  }).catch(function (err) {
    if (reqId !== _searchRequestSeq) return;
    console.warn('网络单曲搜索异常:', err);
    _searchSongsLoading = false;
    if (localMatches.length > 0 && currentSearchPlaylists.length === 0) {
      toast(`网络波动，已为您呈现本地${localMatches.length}首匹配曲目`);
    }
    refreshAfterSettlement();
  });

  const playlistPromise = requestOnlinePlaylistSearch(keyword, 24, 0).then(function (onlinePlaylists) {
    if (reqId !== _searchRequestSeq) return;
    _searchPlaylistsLoading = false;
    const merged = [...localPlaylists];
    const seenPid = new Set(localPlaylists.map(function (p) { return String(p.neteaseId || p.id); }));
    const list = Array.isArray(onlinePlaylists) ? onlinePlaylists : [];
    list.forEach(function (pl) {
      const pid = String(pl.neteaseId || pl.id || '');
      if (!pid || seenPid.has(pid)) return;
      seenPid.add(pid);
      window._searchPlaylistMetaCache = window._searchPlaylistMetaCache || {};
      window._searchPlaylistMetaCache[pid] = pl;
      merged.push(pl);
    });
    if (merged.length === 0) {
      const cached = collectLocalSearchPlaylists(keyword, true);
      cached.forEach(function (pl) {
        const pid = String(pl.neteaseId || pl.id || '');
        if (!pid || seenPid.has(pid)) return;
        seenPid.add(pid);
        merged.push(pl);
      });
    }
    currentSearchPlaylists = merged;
    refreshAfterSettlement();
  }).catch(function (err) {
    if (reqId !== _searchRequestSeq) return;
    console.warn('网络歌单搜索异常:', err);
    _searchPlaylistsLoading = false;
    refreshAfterSettlement();
  });

  await Promise.allSettled([songPromise, playlistPromise]);
}

// 小芸音乐原生高速批量高清封面获取服务（批量接口直达官方最新图床，自动升级小尺寸参数并支持 GDStudio 800px 补全）
async function batchFillNetEaseCovers(songList) {
  if (!Array.isArray(songList) || songList.length === 0) return;
  songList.forEach(s => {
    if (!s || !s.cover) return;
    const upgraded = normalizeHighResCoverUrl(s.cover);
    if (upgraded && upgraded !== s.cover) {
      s.cover = upgraded;
      updateSongRowCover(s);
    }
  });

  const targetSongs = songList.filter(s => {
    if (!s) return false;
    const isNetease = (!s.source || s.source === 'netease');
    const rawId = s.onlineId || s.url_id || (s.id ? String(s.id).replace('online_', '').replace('init_', '') : '');
    const hasNumericSongId = Boolean(rawId && /^\d+$/.test(String(rawId)));
    const hasNumericPicId = Boolean(s.pic_id && /^\d+$/.test(String(s.pic_id)));
    return isNetease && isLowResCoverUrl(s.cover) && (hasNumericSongId || hasNumericPicId);
  });

  if (targetSongs.length === 0) return;

  for (let i = 0; i < targetSongs.length; i += 30) {
    const chunk = targetSongs.slice(i, i + 30);
    const ids = chunk.map(s => {
      const rawId = s.onlineId || s.url_id || (s.id ? String(s.id).replace('online_', '').replace('init_', '') : '');
      return Number(rawId);
    }).filter(id => !isNaN(id) && id > 0);
    if (ids.length > 0) {
      const idsParam = '%5B' + ids.join('%2C') + '%5D';
      const url = `https://music.163.com/api/song/detail/?ids=${idsParam}`;
      try {
        const res = await universalFetch(url, { timeout: 3500 });
        if (res.ok) {
          const data = await res.json();
          const songs = data.songs || [];
          const coverMap = new Map();
          const picIdMap = new Map();
          songs.forEach(item => {
            if (item && item.id && item.album && item.album.picUrl) {
              coverMap.set(String(item.id), normalizeHighResCoverUrl(item.album.picUrl));
              if (item.album.picId) picIdMap.set(String(item.id), String(item.album.picId));
            }
          });
          chunk.forEach(s => {
            const sid = String(s.onlineId || s.url_id || (s.id ? String(s.id).replace('online_', '').replace('init_', '') : ''));
            if (coverMap.has(sid)) {
              s.cover = coverMap.get(sid);
              if (picIdMap.has(sid)) s.pic_id = picIdMap.get(sid);
              updateSongRowCover(s);
            }
          });
        }
      } catch(e) {
        console.warn('Batch cover resolution error:', e);
      }
    }

    const stillMissing = chunk.filter(s => isLowResCoverUrl(s.cover) && s.pic_id && /^\d+$/.test(String(s.pic_id)));
    if (stillMissing.length > 0) {
      // 限制并发为 4，避免一次性并发几十个图源请求被限流导致后半段封面全部补全失败
      for (let j = 0; j < stillMissing.length; j += 4) {
        const wave = stillMissing.slice(j, j + 4);
        await Promise.all(wave.map(async s => {
          try {
            const gdRes = await universalFetch(`https://music-api.gdstudio.xyz/api.php?types=pic&id=${s.pic_id}&source=netease&size=800`, { timeout: 2500 });
            if (gdRes.ok) {
              const gdData = await gdRes.json();
              if (gdData && gdData.url && gdData.url.startsWith('http')) {
                s.cover = normalizeHighResCoverUrl(gdData.url);
                updateSongRowCover(s);
              }
            }
          } catch(e) {}
        }));
      }
    }
  }
}

// 小芸封面数据层补全：搜索接口只回 pic_id 不回图片地址，必须在渲染前批量换取真实封面，
// 否则发现页首屏会出现大片无图（这也是此前只有前几张有封面的根本原因）
function getSongNeteaseId(song) {
  if (!song) return '';
  return String(
    song.url_id || song.onlineId ||
    (song.id ? String(song.id).replace('online_', '').replace('init_', '') : '') || ''
  ).trim();
}

/* 封面补全调度器：同一时间窗内的所有请求合并成一次接口调用。
   历史问题：曾用全局串行队列逐个等接口返回，发现页 6 路并发搜索会排成 6 次串行请求，
   排在后面的任务还没发出去就到了截止时间，直接 break，于是后半段歌曲永久没有封面；
   同时把整体刷新拖过 4.5s 超时线，表现就是「等很久才出新歌，还只出一部分封面」。
   现在改为：窗口内所有 id 去重合并 -> 50 首一批 -> 最多 3 批并发，总耗时稳定在一次请求量级。 */
const COVER_BATCH_SIZE = 50;
const COVER_BATCH_CONCURRENCY = 3;
let coverAggTimer = null;
let coverAggWaiters = [];

function requestNeteaseCoverMapShared(ids) {
  const uniq = [];
  const seen = new Set();
  (ids || []).forEach(raw => {
    const id = String(raw || '').trim();
    if (!/^\d+$/.test(id) || seen.has(id)) return;
    seen.add(id);
    uniq.push(id);
  });
  if (uniq.length === 0) return Promise.resolve(new Map());

  return new Promise(resolve => {
    let settled = false;
    const done = (m) => {
      if (settled) return;
      settled = true;
      resolve(m || new Map());
    };
    coverAggWaiters.push({ ids: uniq, resolve: done });
    if (!coverAggTimer) {
      coverAggTimer = setTimeout(flushCoverAggregator, 18);
    }
    // 兜底：底层桥/网络任何一环丢回调都不允许把上层刷新永久挂住
    setTimeout(() => done(new Map()), 4200);
  });
}

async function flushCoverAggregator() {
  coverAggTimer = null;
  const waiters = coverAggWaiters;
  coverAggWaiters = [];
  if (waiters.length === 0) return;

  const mergedMap = new Map();
  try {
    const allIds = [];
    const seen = new Set();
    waiters.forEach(w => {
      w.ids.forEach(id => {
        if (seen.has(id)) return;
        seen.add(id);
        allIds.push(id);
      });
    });

    const batches = [];
    for (let i = 0; i < allIds.length; i += COVER_BATCH_SIZE) {
      batches.push(allIds.slice(i, i + COVER_BATCH_SIZE));
    }

    let cursor = 0;
    const worker = async () => {
      while (cursor < batches.length) {
        const batch = batches[cursor++];
        try {
          const part = await fetchNeteaseCoverMap(batch, 2600);
          part.forEach((v, k) => mergedMap.set(k, v));
        } catch (e) {}
      }
    };
    const workerCount = Math.min(COVER_BATCH_CONCURRENCY, batches.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  } catch (e) {
    // 任何异常都不能让等待方永远挂着
  } finally {
    waiters.forEach(w => {
      const sub = new Map();
      try {
        w.ids.forEach(id => {
          if (mergedMap.has(id)) sub.set(id, mergedMap.get(id));
        });
      } catch (e) {}
      try { w.resolve(sub); } catch (e) {}
    });
  }
}

async function fetchNeteaseCoverMap(ids, timeoutMs) {
  const cleanIds = ids
    .map(id => String(id || '').trim())
    .filter(id => /^\d+$/.test(id))
    .map(Number)
    .filter(id => id > 0);
  if (cleanIds.length === 0) return new Map();

  const idsParam = '%5B' + cleanIds.join('%2C') + '%5D';
  const url = `https://music.163.com/api/song/detail/?ids=${idsParam}`;
  const res = await universalFetch(url, { timeout: Math.max(900, timeoutMs || 2500) });
  if (!res.ok) return new Map();

  const data = await res.json();
  const map = new Map();
  (data && data.songs || []).forEach(item => {
    if (item && item.id && item.album && item.album.picUrl) {
      map.set(String(item.id), {
        cover: normalizeHighResCoverUrl(item.album.picUrl),
        picId: item.album.picId ? String(item.album.picId) : ''
      });
    }
  });
  return map;
}

// 返回本次实际补到封面的歌曲数量；失败静默，不阻塞主流程
const neteaseCoverMemCache = new Map();

function rememberNeteaseCover(id, cover) {
  if (!id || !cover) return;
  if (neteaseCoverMemCache.size > 800) {
    const firstKey = neteaseCoverMemCache.keys().next().value;
    neteaseCoverMemCache.delete(firstKey);
  }
  neteaseCoverMemCache.set(String(id), cover);
}

async function hydrateNeteaseSongCovers(songList, opts = {}) {
  if (!Array.isArray(songList) || songList.length === 0) return 0;

  // 进程内封面缓存优先命中，避免反复刷新时重复请求官方详情接口
  songList.forEach(s => {
    if (!s) return;
    const sid = getSongNeteaseId(s);
    if (sid && neteaseCoverMemCache.has(sid) && isLowResCoverUrl(s.cover)) {
      s.cover = neteaseCoverMemCache.get(sid);
    }
  });

  const targets = songList.filter(s => {
    if (!s) return false;
    const isNetease = !s.source || s.source === 'netease';
    if (!isNetease) return false;
    if (!/^\d+$/.test(getSongNeteaseId(s))) return false;
    return isLowResCoverUrl(s.cover);
  });
  if (targets.length === 0) return 0;

  // 同一 id 可能对应多条记录（多分区/多批次），统一归组后一起回填
  const idToSongs = new Map();
  targets.forEach(s => {
    const sid = getSongNeteaseId(s);
    if (!idToSongs.has(sid)) idToSongs.set(sid, []);
    idToSongs.get(sid).push(s);
  });

  let filled = 0;
  let coverMap = new Map();
  try {
    coverMap = await requestNeteaseCoverMapShared(Array.from(idToSongs.keys()));
  } catch (e) {
    coverMap = new Map();
  }

  coverMap.forEach((info, sid) => {
    if (!info || !info.cover) return;
    const group = idToSongs.get(sid) || [];
    group.forEach(s => {
      s.cover = info.cover;
      if (info.picId) s.pic_id = info.picId;
      filled++;
    });
    rememberNeteaseCover(sid, info.cover);
  });

  // 官方详情接口仍未给出的，用 pic_id 走图源接口补齐（限 24 首，4 路并发，独立预算不挤占主链路）
  const stillMissing = targets
    .filter(s => isLowResCoverUrl(s.cover) && /^\d+$/.test(String(s.pic_id || '')))
    .slice(0, 24);

  for (let i = 0; i < stillMissing.length; i += 4) {
    await Promise.all(stillMissing.slice(i, i + 4).map(async s => {
      try {
        const picId = String(s.pic_id);
        const r = await universalFetch(
          `https://music-api.gdstudio.xyz/api.php?types=pic&id=${picId}&source=netease&size=800`,
          { timeout: 1900 }
        );
        if (!r.ok) return;
        const d = await r.json();
        if (d && typeof d.url === 'string' && d.url.startsWith('http')) {
          s.cover = normalizeHighResCoverUrl(d.url);
          rememberNeteaseCover(getSongNeteaseId(s), s.cover);
          filled++;
        }
      } catch (e) {}
    }));
  }

  return filled;
}

// 多源高可用全网音乐检索服务（智能级联：用户自建API -> Meting官方云源 -> 多平台备用源，全异步无阻塞）
/* 搜索并发闸门：小芸音乐与镜像都会对并发突发限流（8 路并发直接返回空），
   这里限制同时最多 3 个搜索在飞，其余排队，保证结果稳定拿得到 */
const SEARCH_MAX_CONCURRENCY = 3;
let searchActiveCount = 0;
const searchWaitQueue = [];

function acquireSearchSlot() {
  return new Promise(function (resolve) {
    const tryRun = function () {
      if (searchActiveCount < SEARCH_MAX_CONCURRENCY) {
        searchActiveCount++;
        resolve();
      } else {
        searchWaitQueue.push(tryRun);
      }
    };
    tryRun();
  });
}

function releaseSearchSlot() {
  searchActiveCount = Math.max(0, searchActiveCount - 1);
  const next = searchWaitQueue.shift();
  if (next) next();
}

async function requestOnlineSearch(keyword, count = 30, page = 1, bypassCache = false, preferredSource = '', strictSource = false) {
  await acquireSearchSlot();
  try {
    return await requestOnlineSearchThrottled(keyword, count, page, bypassCache, preferredSource, strictSource);
  } finally {
    releaseSearchSlot();
  }
}

async function requestOnlineSearchThrottled(keyword, count = 30, page = 1, bypassCache = false, preferredSource = '', strictSource = false) {
  const cacheKey = `${keyword.toLowerCase().trim()}_c${count}_p${page}_${preferredSource}`;
  if (!bypassCache && searchResultCache.has(cacheKey)) {
    const cached = searchResultCache.get(cacheKey);
    if (cached && cached.length > 0) return cached;
  }

  const encodedKw = encodeURIComponent(keyword);
  const gdCount = Math.min(50, Math.max(1, Number(count) || 30));
  const candidates = [];

  const neteaseCandidate = {
    url: `https://music-api.gdstudio.xyz/api.php?types=search&count=${gdCount}&source=netease&pages=${page}&name=${encodedKw}`,
    defaultSource: 'netease',
    timeout: 3600
  };

  const injahowCandidate = {
    url: `${METING_AUDIO_BASE}?server=netease&type=search&id=${encodedKw}`,
    defaultSource: 'netease',
    timeout: 3600
  };

  const tencentCandidate = {
    url: `https://music-api.gdstudio.xyz/api.php?types=search&count=${gdCount}&source=tencent&pages=${page}&name=${encodedKw}`,
    defaultSource: 'tencent',
    timeout: 3600
  };

  const kugouCandidate = {
    url: `https://music-api.gdstudio.xyz/api.php?types=search&count=${gdCount}&source=kugou&pages=${page}&name=${encodedKw}`,
    defaultSource: 'kugou',
    timeout: 3600
  };

  if (preferredSource === 'tencent') {
    candidates.push(tencentCandidate, neteaseCandidate, injahowCandidate);
  } else if (preferredSource === 'kugou') {
    candidates.push(kugouCandidate, tencentCandidate, neteaseCandidate, injahowCandidate);
  } else {
    candidates.push(neteaseCandidate, injahowCandidate, tencentCandidate);
  }

  // 用户搜索词本身即包含伴奏等字样时，视为主动想听伴奏版本，结果过滤自动放行
  const kwWantsBadVersion = BAD_AUTO_MATCH_KEYWORDS.some(k => keyword.toLowerCase().includes(k.toLowerCase()));

  const filterResults = function (list) {
    const trialKw = ['试听', '片段', '铃声', '30s', '30秒', '副歌', '高潮版', '截取'];
    return list.filter(function (s) {
      if (!s.name || !s.url_id) return false;
      if (s.duration > 0 && s.duration < 50) return false;
      const lowName = String(s.name).toLowerCase();
      if (trialKw.some(k => lowName.includes(k))) return false;
      if (!kwWantsBadVersion && typeof isBadAutoMatchTitle === 'function' && isBadAutoMatchTitle(s.name)) return false;
      return true;
    });
  };

  const cacheAndReturn = function (list) {
    if (searchResultCache.size > 50) {
      const firstKey = searchResultCache.keys().next().value;
      searchResultCache.delete(firstKey);
    }
    searchResultCache.set(cacheKey, list);
    if (typeof batchFillNetEaseCovers === 'function') batchFillNetEaseCovers(list);
    return list;
  };

  /* 用户明确指定小秋 / 小枸时，先走对应平台的官方直连检索；
     strictSource 为真则绝不静默回落到小芸音乐，避免「点了换源却提示切到小芸」 */
  if (preferredSource === 'tencent' || preferredSource === 'kugou' || preferredSource === 'kuwo') {
    const directRaw = preferredSource === 'tencent'
      ? await searchTencentDirect(keyword, count, page)
      : (preferredSource === 'kugou'
        ? await searchKugouDirect(keyword, count, page)
        : await searchKuwoDirect(keyword, count, page));
    const directList = filterResults(directRaw);
    if (directList.length > 0) return cacheAndReturn(directList);
    if (strictSource) return [];
  }

  /* 官方直连优先：镜像站经常 503 或超额，官方反而最快最稳，先问它 */
  if (!preferredSource || preferredSource === 'netease') {
    try {
      const officialRaw = await requestNeteaseOfficialSearch(keyword, count, page);
      const official = filterResults(officialRaw);
      if (official.length > 0) {
        await Promise.race([
          hydrateNeteaseSongCovers(official, { timeout: 2000 }).catch(() => {}),
          new Promise(resolve => setTimeout(resolve, 1500))
        ]);
        return cacheAndReturn(official);
      }
    } catch (e) {
      console.warn('Netease official search first-try error:', e);
    }
  }

  if (strictSource) return [];
  // 用户自建与多音源候选通道（若首选为自定义源则提前优先检索）
  if (typeof getOrderedActiveApiSources === 'function') {
    const customSources = getOrderedActiveApiSources().filter(s => s && !s.builtin && s.url);
    customSources.forEach((src, idx) => {
      const candidate = {
        url: buildApiSearchUrl(src, preferredSource || 'netease', keyword, count, page),
        defaultSource: preferredSource || 'netease',
        timeout: 3200
      };
      if (idx === 0 && typeof getPrimaryApiSourceId === 'function' && getPrimaryApiSourceId() === src.id) {
        candidates.unshift(candidate);
      } else {
        candidates.push(candidate);
      }
    });
  } else if (currentApiBase && !currentApiBase.includes('injahow') && !currentApiBase.includes('gdstudio')) {
    candidates.push({
      url: `${currentApiBase}?types=search&count=${gdCount}&source=netease&pages=${page}&name=${encodedKw}`,
      defaultSource: 'netease',
      timeout: 3200
    });
  }

  for (const c of candidates) {
    try {
      const res = await universalFetch(c.url, { timeout: c.timeout || 3600 });
      if (!res.ok) continue;
      const data = await res.json();
      if (!Array.isArray(data) || data.length === 0) continue;

      const normalized = data.map(item => {
        let songId = item.url_id || item.id;
        if (!songId && item.url) {
          const m = item.url.match(/[?&]id=([^&]+)/);
          if (m) songId = m[1];
        }
        let server = item.source || c.defaultSource || 'netease';
        if (item.url) {
          const m = item.url.match(/[?&]server=([^&]+)/);
          if (m) server = m[1];
        }
        const name = item.name || item.title || '未知歌曲';
        let artist = item.artist || item.author || '未知歌手';
        if (Array.isArray(artist)) artist = artist.join(' / ');
        const picId = item.pic_id || songId;
        let cover = normalizeHighResCoverUrl(item.pic || item.cover || '');
        if (!cover && picId && server !== 'netease') {
          cover = `${METING_AUDIO_BASE}?server=${server}&type=pic&id=${picId}`;
        }
        const dur = Number(item.duration || item.interval || item.length) || 0;
        return {
          id: String(songId || Math.random().toString(36).slice(2)),
          name: name,
          artist: artist,
          album: item.album || '',
          cover: cover,
          duration: dur,
          pic_id: item.pic_id || String(songId || ''),
          url_id: String(songId || ''),
          lyric_id: item.lyric_id || String(songId || ''),
          source: server
        };
      }).filter(s => {
        // 自动屏蔽 50 秒以下或带有试听/片段/铃声标签的音源；用户明确搜伴奏时放行
        if (!s.name || !s.url_id) return false;
        if (s.duration > 0 && s.duration < 50) return false;
        const lowName = s.name.toLowerCase();
        const trialKw = ['试听', '片段', '铃声', '30s', '30秒', '副歌', '高潮版', '截取'];
        if (trialKw.some(k => lowName.includes(k))) return false;
        if (!kwWantsBadVersion && isBadAutoMatchTitle(s.name)) return false;
        return true;
      });

      if (normalized.length > 0) {
        // 关键：先把封面补齐再返回，保证发现页与搜索页首屏拿到数据时就有完整封面。
        // 合并调度后 6 路并发搜索共享同一批请求，通常 200~400ms 即可返回；
        // 再加 1500ms 硬上限，接口异常时也不会拖死刷新（超时后补全仍在后台继续回填）。
        await Promise.race([
          hydrateNeteaseSongCovers(normalized, { timeout: 2000 }).catch(() => {}),
          new Promise(resolve => setTimeout(resolve, 1500))
        ]);
        return cacheAndReturn(normalized);
      }
    } catch(e) {
      console.warn("Search attempt error:", c.url, e);
    }
  }

  /* 镜像全灭时再问一次官方（前面已优先试过，这里兜住 preferedSource 非 netease 的情况） */
  if (preferredSource && preferredSource !== 'netease') {
    try {
      const official = filterResults(await requestNeteaseOfficialSearch(keyword, count, page));
      if (official.length > 0) return cacheAndReturn(official);
    } catch (e) {
      console.warn('Netease official search fallback error:', e);
    }
  }
  return [];
}

/* 小芸音乐官方搜索（无需登录）：/api/search/get 会对同一出口 IP 直接 405 频控，
   /api/search/get/web 走的是网页端通道，不触发这套频控；两条都空再退到 weapi 云搜索 */
async function requestNeteaseOfficialSearch(keyword, count, page) {
  const limit = Math.max(1, Math.min(100, Number(count) || 30));
  const offset = (Math.max(1, Number(page) || 1) - 1) * limit;
  const q = encodeURIComponent(keyword);

  const normalize = function (songs) {
    return songs.map(function (s) {
      /* 兼容旧结构 artists/album/duration 与新版 ar/al/dt */
      const artistList = s.artists || s.ar || [];
      const artist = artistList.map(function (a) { return a && a.name; }).filter(Boolean).join(' / ') || '未知歌手';
      const alb = s.album || s.al || {};
      const album = alb.name || '';
      let cover = alb.picUrl || '';
      if (cover.indexOf('http://') === 0) cover = cover.replace('http://', 'https://');
      const durMs = Number(s.duration || s.dt) || 0;
      return {
        id: String(s.id),
        name: s.name || '未知歌曲',
        artist: artist,
        album: album,
        cover: cover,
        duration: Math.round(durMs / 1000),
        pic_id: String(s.id),
        url_id: String(s.id),
        lyric_id: String(s.id),
        source: 'netease'
      };
    }).filter(s => s.name && s.url_id && s.name !== '未知歌曲');
  };

  const urls = [
    `https://music.163.com/api/search/get/web?csrf_token=&s=${q}&type=1&offset=${offset}&total=true&limit=${limit}`,
    `https://music.163.com/api/search/get?type=1&s=${q}&limit=${limit}&offset=${offset}`
  ];
  for (const url of urls) {
    try {
      const res = await universalFetch(url, { timeout: 6000 });
      if (!res || !res.ok) continue;
      const data = await res.json();
      const songs = (data && data.result && Array.isArray(data.result.songs)) ? data.result.songs : [];
      const list = normalize(songs);
      if (list.length > 0) return list;
    } catch (e) {
      console.warn('Netease official search channel error:', e);
    }
  }

  /* 最后一道：加密云搜索，带登录态时最稳 */
  try {
    if (typeof neteaseWeapi === 'function') {
      const data = await neteaseWeapi('/cloudsearch/get/web', {
        s: keyword, type: '1', limit: String(limit), offset: String(offset), total: 'true'
      }, 9000);
      const songs = (data && data.result && Array.isArray(data.result.songs)) ? data.result.songs : [];
      const list = normalize(songs);
      if (list.length > 0) return list;
    }
  } catch (e) {
    console.warn('Netease weapi search error:', e);
  }
  return [];
}

const SEARCH_PLAYLIST_FALLBACK_SVG = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.2"/></svg>';

function buildSearchSongRowHtml(song, idx) {
  const artistText = escapeHtml(String(song.artist || '未知歌手').replace(/\s*[\/·]\s*/g, ' '));
  const albumText = song.album ? escapeHtml(String(song.album).replace(/\s*[\/·]\s*/g, ' ')) : '';
  return `
    <div class="song-row" onclick="playOnlineTrack(${idx})">
      <div class="song-cover-mini" onclick="event.stopPropagation(); playOnlineTrack(${idx}); openPlayerFull();" title="点击查看详情">
        <div class="static-icon">
          <svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
        </div>
        ${(useExtractedCover && song.cover) ? `
          <img src="${escapeHtml(song.cover)}" class="song-cover-thumb" alt="cover" onerror="this.remove()">
        ` : ''}
      </div>
      <div class="song-info">
        <div class="song-title">${escapeHtml(song.name)}</div>
        <div class="song-artist">${artistText}${albumText ? ' - ' + albumText : ''}</div>
      </div>
      <div class="song-actions-cluster">
        <div class="more-dots-btn" onclick="openSearchResultMenu(event, ${idx})" title="更多选项">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="none">
            <circle cx="12" cy="5" r="1.75"></circle>
            <circle cx="12" cy="12" r="1.75"></circle>
            <circle cx="12" cy="19" r="1.75"></circle>
          </svg>
        </div>
      </div>
    </div>
  `;
}

function buildSearchPlayAllBarHtml() {
  return `
    <div class="search-play-all-bar">
      <button type="button" class="library-group-select-btn search-play-all-trigger ripple-btn" onclick="playAllSearchSongs()" title="播放全部">
        <span class="search-play-all-text">播放全部</span>
        <span class="library-play-circle-badge" aria-hidden="true">
          <svg class="library-group-leading-icon" viewBox="4 4 16 16" width="12" height="12" fill="currentColor" stroke="none">
            <path d="M7.5 6.2c0-.9.98-1.46 1.76-.98l9.4 5.8c.72.44.72 1.52 0 1.96l-9.4 5.8c-.78.48-1.76-.08-1.76-.98V6.2z"/>
          </svg>
        </span>
      </button>
    </div>
  `;
}

function playAllSearchSongs() {
  const list = Array.isArray(currentSearchResults) ? currentSearchResults : [];
  if (list.length === 0) {
    toast('暂无可播放的搜索歌曲');
    return;
  }
  const queue = list.map(function (item) {
    if (item.isLocal) {
      const localSong = ALL_LIBRARY_SONGS.find(function (s) { return s.id === item.id; });
      if (localSong) return localSong;
      return {
        id: item.id,
        title: item.name || item.title || '未知曲目',
        artist: item.artist || '未知歌手',
        album: item.album || '本地已存音频',
        cover: item.cover || '',
        isLocal: true,
        fileUrl: item.fileUrl || '',
        duration: item.duration || 240,
        lrc: item.lrc || ''
      };
    }
    const cleanOnlineId = String(item.url_id || item.id || '').replace('online_', '');
    return {
      id: 'online_' + cleanOnlineId,
      onlineId: cleanOnlineId,
      url_id: cleanOnlineId,
      pic_id: item.pic_id || '',
      source: item.source || 'netease',
      title: item.name || '未知曲目',
      artist: item.artist || '未知歌手',
      album: item.album || '',
      duration: item.duration || 240,
      fileUrl: '',
      urlFetchedAt: 0,
      cover: item.cover || '',
      isFav: false
    };
  });
  isDiscoverRecommendationQueue = false;
  currentPlaybackQueue = queue;
  currentIndex = 0;
  const shouldOpenFull = (typeof isAutoOpenPlayerOnTapEnabled === 'function') ? isAutoOpenPlayerOnTapEnabled() : true;
  if (shouldOpenFull) {
    openedPlayerFromSearch = true;
    openPlayerFull();
  }
  playSongAtQueue(0);
  toast('开始播放全部搜索单曲');
}

function buildSearchPlaylistRowHtml(pl, onclickExpr, compact) {
  const title = escapeHtml(pl.name || '精选歌单');
  const cover = pl.cover || '';
  const mainStat = (typeof pl.trackCount === 'number' && pl.trackCount > 0) ? `${pl.trackCount}首` : '';
  const subStat = pl.playCountText
    ? `${pl.playCountText}播放`
    : (pl.isLocalPlaylist ? '本地歌单' : (pl.isCollected ? '已收藏' : ''));
  const descText = pl.desc ? String(pl.desc).replace(/[\u00b7\/]/g, ' ').trim() : '';
  const metaParts = [];
  if (mainStat) metaParts.push(mainStat);
  if (subStat) metaParts.push(subStat);
  if (metaParts.length === 0 && descText) metaParts.push(descText);
  return `
    <div class="search-playlist-row${compact ? ' is-compact' : ''} ripple-btn" onclick="${onclickExpr}">
      <div class="search-playlist-cover">
        ${SEARCH_PLAYLIST_FALLBACK_SVG}
        ${(useExtractedCover && cover) ? `<img src="${escapeHtml(cover)}" alt="cover" loading="lazy" onerror="this.remove()">` : ''}
      </div>
      <div class="search-playlist-info">
        <div class="search-playlist-title">${title}</div>
        ${metaParts.length > 0 ? `
          <div class="search-playlist-sub">${metaParts.map(function (p) { return `<span class="search-playlist-sub-item">${escapeHtml(p)}</span>`; }).join('')}</div>
        ` : ''}
      </div>
    </div>
  `;
}

function buildSearchInlineLoadingHtml(text) {
  return `
    <div class="search-inline-loading">
      <span class="search-loading-wave" aria-hidden="true">
        <span class="search-wave-bar"></span>
        <span class="search-wave-bar"></span>
        <span class="search-wave-bar"></span>
      </span>
      <span>${escapeHtml(text || '正在检索...')}</span>
    </div>
  `;
}

async function appendSearchSongsPage(keyword, reqId, nextPage, isSilent) {
  if (_searchSongsLoadingMore || _searchSongsLoading || !_searchSongsHasMore || !keyword || reqId !== _searchRequestSeq) return;
  _searchSongsLoadingMore = true;

  const btn = document.getElementById('searchLoadMoreSongsBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '正在加载更多...';
  }

  try {
    const onlineMore = await requestOnlineSearch(keyword, SEARCH_SONGS_PAGE_SIZE, nextPage);
    if (reqId !== _searchRequestSeq) return;
    const seenKeys = new Set(currentSearchResults.map(function (s) {
      return s && s.isLocal
        ? 'local_' + s.id
        : ((s && s.source ? s.source : 'netease') + '_' + (s && (s.url_id || s.id) ? (s.url_id || s.id) : ''));
    }));
    const added = [];
    (Array.isArray(onlineMore) ? onlineMore : []).forEach(function (item) {
      if (!item) return;
      const key = (item.source || 'netease') + '_' + (item.url_id || item.id || '');
      if (!key || seenKeys.has(key)) return;
      seenKeys.add(key);
      added.push(item);
    });

    _searchSongsLoadingMore = false;
    if (added.length > 0) {
      const prevLen = currentSearchResults.length;
      const startIdx = prevLen;
      currentSearchResults.push(...added);
      _searchSongsPage = nextPage;
      _searchSongsHasMore = Array.isArray(onlineMore) && onlineMore.length >= 20;

      if (currentSearchTab === 'song') {
        const wrap = document.getElementById('searchSongListWrap');
        if (wrap) {
          const addedHtml = added.map(function (song, offset) {
            return buildSearchSongRowHtml(song, startIdx + offset);
          }).join('');
          wrap.insertAdjacentHTML('beforeend', addedHtml);
        }
        const curBtn = document.getElementById('searchLoadMoreSongsBtn');
        if (curBtn) {
          if (_searchSongsHasMore) {
            curBtn.disabled = false;
            curBtn.textContent = '加载更多单曲';
          } else {
            curBtn.remove();
          }
        }
      } else if (currentSearchTab === 'all') {
        const allMoreBtn = document.querySelector('#searchResultsContainer .search-res-section:first-child .search-section-more-footer');
        if (allMoreBtn) {
          allMoreBtn.textContent = `查看全部${currentSearchResults.length}首单曲`;
        } else if ((prevLen <= SEARCH_ALL_SONG_PREVIEW_LIMIT && currentSearchResults.length > SEARCH_ALL_SONG_PREVIEW_LIMIT) || currentSearchPlaylists.length === 0) {
          renderSearchResults();
        }
      }
    } else {
      _searchSongsHasMore = false;
      const curBtn = document.getElementById('searchLoadMoreSongsBtn');
      if (curBtn) curBtn.remove();
    }
  } catch (e) {
    if (reqId !== _searchRequestSeq) return;
    _searchSongsLoadingMore = false;
    const curBtn = document.getElementById('searchLoadMoreSongsBtn');
    if (curBtn) {
      curBtn.disabled = false;
      curBtn.textContent = '加载更多单曲';
    }
    if (!isSilent) {
      toast('加载更多单曲失败，请稍后重试');
    }
  }
}

function loadMoreSearchSongs() {
  return appendSearchSongsPage(_searchActiveKeyword, _searchRequestSeq, _searchSongsPage + 1, false);
}

function renderSearchResults() {
  const container = document.getElementById('searchResultsContainer');
  const countText = document.getElementById('searchResultCountText');
  const box = document.getElementById('searchResultsBox');
  if (!container || !box) return;

  syncSearchScopeTabUI();
  box.style.display = 'block';

  const songs = Array.isArray(currentSearchResults) ? currentSearchResults : [];
  const playlists = Array.isArray(currentSearchPlaylists) ? currentSearchPlaylists : [];

  if (countText) {
    if (currentSearchTab === 'playlist') {
      countText.textContent = playlists.length > 0 ? `${playlists.length}个歌单` : '';
    } else {
      countText.textContent = '';
    }
  }

  if (currentSearchTab === 'song') {
    if (songs.length > 0) {
      const loadMoreHtml = _searchSongsHasMore
        ? `<button type="button" id="searchLoadMoreSongsBtn" class="search-section-more-footer" onclick="loadMoreSearchSongs()"${_searchSongsLoadingMore ? ' disabled' : ''}>${_searchSongsLoadingMore ? '正在加载更多...' : '加载更多单曲'}</button>`
        : '';
      container.innerHTML = `
        <section class="search-res-section">
          ${buildSearchPlayAllBarHtml()}
          <div id="searchSongListWrap">${songs.map(buildSearchSongRowHtml).join('')}</div>
          ${loadMoreHtml}
        </section>
      `;
    } else if (_searchSongsLoading) {
      container.innerHTML = `<section class="search-res-section">${buildSearchInlineLoadingHtml('正在检索单曲...')}</section>`;
    } else {
      container.innerHTML = (typeof renderEmptyStateHtml === 'function')
        ? renderEmptyStateHtml('未找到相关歌曲', { compact: true })
        : '';
    }
    return;
  }

  if (currentSearchTab === 'playlist') {
    if (playlists.length > 0) {
      container.innerHTML = `<div class="search-playlist-list">${playlists.map(function (pl, idx) {
        return buildSearchPlaylistRowHtml(pl, `openSearchPlaylistItem(${idx})`, false);
      }).join('')}</div>`;
    } else if (_searchPlaylistsLoading) {
      container.innerHTML = buildSearchInlineLoadingHtml('正在检索歌单...');
    } else {
      container.innerHTML = (typeof renderEmptyStateHtml === 'function')
        ? renderEmptyStateHtml('未找到相关歌单', { compact: true })
        : '';
    }
    return;
  }

  // 综合视图：先显示「播放全部」歌曲列表，再往下滑展示竖排歌单
  let html = '';
  const previewLimit = SEARCH_ALL_SONG_PREVIEW_LIMIT;
  if (songs.length > 0) {
    const previewSongs = playlists.length > 0 ? songs.slice(0, previewLimit) : songs;
    const songRows = previewSongs.map(buildSearchSongRowHtml).join('');
    html += `
      <section class="search-res-section">
        ${buildSearchPlayAllBarHtml()}
        <div>${songRows}</div>
        ${(playlists.length > 0 && songs.length > previewLimit) ? `
          <button type="button" class="search-section-more-footer" onclick="switchSearchTab('song')">查看全部${songs.length}首单曲</button>
        ` : ''}
      </section>
    `;
  } else if (_searchSongsLoading) {
    html += `
      <section class="search-res-section">
        ${buildSearchInlineLoadingHtml('正在检索单曲...')}
      </section>
    `;
  }

  if (playlists.length > 0) {
    const previewPlaylists = playlists.slice(0, 5);
    const playlistRows = previewPlaylists.map(function (pl, idx) {
      return buildSearchPlaylistRowHtml(pl, `openSearchPlaylistItem(${idx})`, false);
    }).join('');
    html += `
      <section class="search-res-section">
        <div class="search-res-section-head">
          <span class="search-res-section-title">歌单</span>
        </div>
        <div class="search-playlist-list">${playlistRows}</div>
        ${playlists.length > 5 ? `
          <button type="button" class="search-section-more-footer" onclick="switchSearchTab('playlist')">查看全部${playlists.length}个歌单</button>
        ` : ''}
      </section>
    `;
  }

  container.innerHTML = html;
}

/* 核心：点播全网检索曲目（点击瞬间即刻滑出全屏详情页，后台异步拉取真实音频与歌词） */
async function playOnlineTrack(idx) {
  const item = currentSearchResults[idx];
  if (!item) return;

  if (item.isLocal) {
    const localSong = ALL_LIBRARY_SONGS.find(s => s.id === item.id) || item;
    if (!currentPlaybackQueue.some(s => s.id === localSong.id)) {
      currentPlaybackQueue.unshift(localSong);
      currentIndex = 0;
    } else {
      currentIndex = currentPlaybackQueue.findIndex(s => s.id === localSong.id);
    }
    if (typeof isAutoOpenPlayerOnTapEnabled !== 'function' || isAutoOpenPlayerOnTapEnabled()) {
      openedPlayerFromSearch = true;
      openPlayerFull();
    }
    playSongAtQueue(currentIndex);
    return;
  }

  // 1. 立即构建歌曲对象并入队，瞬间展开全屏播放页，提供丝滑即时反馈
  const initialCover = item.cover || '';
  const cleanOnlineId = String(item.url_id || item.id || '').replace('online_', '');
  const trackObj = {
    id: 'online_' + cleanOnlineId,
    onlineId: cleanOnlineId,
    url_id: cleanOnlineId,
    pic_id: item.pic_id || '',
    source: item.source || 'netease',
    title: item.name,
    artist: item.artist,
    album: item.album || '',
    duration: item.duration || 240,
    fileUrl: '',
    urlFetchedAt: 0,
    cover: initialCover,
    isFav: false
  };

  // 插入曲库与播放队列
  const existingIdx = ALL_LIBRARY_SONGS.findIndex(s => s.id === trackObj.id || (s.title === trackObj.title && s.artist === trackObj.artist));
  let libSong = trackObj;
  if (existingIdx !== -1) {
    const [removed] = ALL_LIBRARY_SONGS.splice(existingIdx, 1);
    Object.assign(removed, trackObj);
    ALL_LIBRARY_SONGS.unshift(removed);
    libSong = removed;
  } else {
    ALL_LIBRARY_SONGS.unshift(trackObj);
  }
  if (VINYL_ALBUMS[0]) {
    VINYL_ALBUMS[0].songs = ALL_LIBRARY_SONGS;
  }

  let qIdx = currentPlaybackQueue.findIndex(s => s.id === trackObj.id || (s.title === trackObj.title && s.artist === trackObj.artist));
  let queueSong = trackObj;
  if (qIdx !== -1) {
    const [removed] = currentPlaybackQueue.splice(qIdx, 1);
    Object.assign(removed, trackObj);
    currentPlaybackQueue.unshift(removed);
    queueSong = removed;
  } else {
    currentPlaybackQueue.unshift(trackObj);
  }
  currentIndex = 0;

  // 立即滑出全屏播放页与黑胶唱片（受偏好设置「点歌后自动展开播放页」控制）
  const shouldOpenFull = (typeof isAutoOpenPlayerOnTapEnabled === 'function') ? isAutoOpenPlayerOnTapEnabled() : true;
  if (typeof resetLyricStateOnSongSwitch === 'function') resetLyricStateOnSongSwitch(trackObj);
  if (typeof showLyricTransitionAnimation === 'function') showLyricTransitionAnimation(trackObj);
  if (shouldOpenFull) {
    openedPlayerFromSearch = true;
    openPlayerFull();
  }
  updateUI();
  if (initialCover) {
    applySongCoverToUI(initialCover);
  }

  toast(`正在加载《${item.name}》...`);

  // 2. 异步拉取真实音频播放 URL（走多音源顺序与容灾引擎）
  let realAudioUrl = '';
  const allowTrialFallback = (typeof isAutoTrialFallbackEnabled === 'function') ? isAutoTrialFallbackEnabled() : true;
  if (typeof resolveAudioUrlViaSources === 'function') {
    realAudioUrl = await resolveAudioUrlViaSources(item.url_id || item.id, item.source || 'netease', currentAudioQuality, allowTrialFallback);
  }
  if (!realAudioUrl) {
    realAudioUrl = buildMetingAudioUrl(item.source || 'netease', item.url_id || item.id);
  }

  // 3. 异步获取真实高清封面
  let coverUrl = normalizeHighResCoverUrl(initialCover);
  if (isLowResCoverUrl(coverUrl)) {
    coverUrl = normalizeHighResCoverUrl(await resolveSongCoverUrl(libSong)) || coverUrl;
  }

  // 4. 更新歌曲数据并启动播放
  item.cover = coverUrl;
  trackObj.fileUrl = realAudioUrl;
  trackObj.urlFetchedAt = Date.now();
  libSong.fileUrl = realAudioUrl;
  libSong.urlFetchedAt = Date.now();
  queueSong.fileUrl = realAudioUrl;
  queueSong.urlFetchedAt = Date.now();
  if (coverUrl) {
    trackObj.cover = coverUrl;
    libSong.cover = coverUrl;
    queueSong.cover = coverUrl;
    updateSongRowCover(libSong);
  }

  persistData();
  renderSongList();
  renderVinylDiscs();
  renderDrawerList();

  if (coverUrl) {
    applySongCoverToUI(coverUrl);
    updateUI();
  }

  // 开始播放歌曲
  playSongAtQueue(0);
}

/* ============ 小秋 音乐 QRC 商业级逐字歌词引擎（免签直连 + 3DES 解密） ============ */
const QRC_DES_BLOCK_SIZE = 8;
const QRC_KEY_1 = new TextEncoder().encode("!@#)(*$%");
const QRC_KEY_2 = new TextEncoder().encode("123ZXC!@");
const QRC_KEY_3 = new TextEncoder().encode("!@#)(NHL");

const QRC_S_BOXES = [
  [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
  [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
  [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
  [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
  [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
  [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
  [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
  [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11]
];

function qrcPermuteFromKeyBytes(e) {
  const t = new Uint8Array(48);
  for (let r = 0; r < 48; ++r) {
    const o = 8 * Math.floor(r / 6);
    const n = Math.floor(r / 6) % 2 == 0 ? 1 : 2;
    const a = (r + n) % 6;
    const s = 1 << a;
    t[r] = (e[o + a] & s) >> a;
  }
  return t;
}

class QrcSingleDesCodec {
  constructor(keyBytes) {
    this.keys = new Uint8Array(768);
    for (let r = 0; r < 16; ++r) {
      const o = qrcPermuteFromKeyBytes(keyBytes);
      this.keys.set(o, 48 * r);
    }
  }
  decryptBlock(src, out) {
    const l = new Uint8Array(4);
    const r = new Uint8Array(4);
    l.set(src.subarray(0, 4));
    r.set(src.subarray(4, 8));
    for (let round = 15; round >= 0; --round) {
      const roundKey = this.keys.subarray(round * 48, (round + 1) * 48);
      const f = this._feistel(r, roundKey);
      const nextR = new Uint8Array(4);
      for (let j = 0; j < 4; ++j) nextR[j] = l[j] ^ f[j];
      l.set(r);
      r.set(nextR);
    }
    out.set(r, 0);
    out.set(l, 4);
  }
  encryptBlock(src, out) {
    const l = new Uint8Array(4);
    const r = new Uint8Array(4);
    l.set(src.subarray(0, 4));
    r.set(src.subarray(4, 8));
    for (let round = 0; round < 16; ++round) {
      const roundKey = this.keys.subarray(round * 48, (round + 1) * 48);
      const f = this._feistel(r, roundKey);
      const nextR = new Uint8Array(4);
      for (let j = 0; j < 4; ++j) nextR[j] = l[j] ^ f[j];
      l.set(r);
      r.set(nextR);
    }
    out.set(r, 0);
    out.set(l, 4);
  }
  _feistel(halfBlock, roundKey) {
    const expanded = new Uint8Array(48);
    for (let i = 0; i < 48; ++i) {
      const byteIdx = Math.floor(i / 8);
      const bitIdx = i % 8;
      expanded[i] = ((halfBlock[byteIdx] >> (7 - bitIdx)) & 1) ^ roundKey[i];
    }
    const sBoxOut = new Uint8Array(4);
    for (let s = 0; s < 8; ++s) {
      const chunk = expanded.subarray(s * 6, (s + 1) * 6);
      const row = (chunk[0] << 1) | chunk[5];
      const col = (chunk[1] << 3) | (chunk[2] << 2) | (chunk[3] << 1) | chunk[4];
      const val = QRC_S_BOXES[s][row * 16 + col];
      if (s % 2 === 0) sBoxOut[Math.floor(s / 2)] |= (val << 4);
      else sBoxOut[Math.floor(s / 2)] |= (val & 0x0f);
    }
    return sBoxOut;
  }
}

class QrcTripleDesCodec {
  constructor(k1, k2, k3) {
    this.c1 = new QrcSingleDesCodec(k1);
    this.c2 = new QrcSingleDesCodec(k2);
    this.c3 = new QrcSingleDesCodec(k3);
  }
  decryptBlock(src, out) {
    const tmp1 = new Uint8Array(8);
    const tmp2 = new Uint8Array(8);
    this.c3.decryptBlock(src, tmp1);
    this.c2.encryptBlock(tmp1, tmp2);
    this.c1.decryptBlock(tmp2, out);
  }
}

const QRC_CODEC = new QrcTripleDesCodec(QRC_KEY_1, QRC_KEY_2, QRC_KEY_3);

function qrcHexToUint8Array(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

async function decryptQrcString(encryptedHexString) {
  if (!encryptedHexString || typeof encryptedHexString !== 'string') return '';
  const encryptedBytes = qrcHexToUint8Array(encryptedHexString);
  if (encryptedBytes.length % QRC_DES_BLOCK_SIZE !== 0) return '';
  const decryptedData = new Uint8Array(encryptedBytes.length);
  for (let i = 0; i < encryptedBytes.length; i += QRC_DES_BLOCK_SIZE) {
    const chunk = encryptedBytes.subarray(i, i + QRC_DES_BLOCK_SIZE);
    const outChunk = decryptedData.subarray(i, i + QRC_DES_BLOCK_SIZE);
    QRC_CODEC.decryptBlock(chunk, outChunk);
  }
  let trailingZeros = 0;
  for (let i = decryptedData.length - 1; i >= 0; i--) {
    if (decryptedData[i] === 0) trailingZeros++;
    else break;
  }
  const trimmed = decryptedData.subarray(0, decryptedData.length - trailingZeros);
  try {
    const stream = new Blob([trimmed]).stream().pipeThrough(new DecompressionStream('deflate'));
    return await new Response(stream).text();
  } catch(e) {
    console.warn('QRC DecompressionStream failed:', e);
    return '';
  }
}

/* 将 QRC 文本格式（每字自带绝对时间戳）标准化转换为内部兼容的 KRC 逐字格式 */
function convertQrcToKrcFormat(qrcText) {
  if (!qrcText) return '';
  const lines = qrcText.split('\n');
  const out = [];

  for (let rawLine of lines) {
    let line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('<Lyric_') && line.includes('LyricContent="')) {
      line = line.slice(line.indexOf('LyricContent="') + 'LyricContent="'.length);
    }
    if (line.endsWith('"/>') || line.endsWith('</LyricInfo>') || line.endsWith('</QrcInfos>')) {
      line = line.replace(/\"\/>$|<\/LyricInfo>$|<\/QrcInfos>$/, '').trim();
    }
    if (!line || line.startsWith('<?xml') || line.startsWith('<Qrc') || line.startsWith('<Lyric')) continue;

    const lm = line.match(/^\[(\d+),(\d+)\](.*)$/);
    if (!lm) {
      out.push(line);
      continue;
    }
    const lineStart = parseInt(lm[1], 10);
    const lineDur = parseInt(lm[2], 10);
    const rest = lm[3];

    // QRC 每字格式: word(wordStartMs,wordDurMs)
    const wordRegex = /([^(]+)\((\d+),(\d+)\)/g;
    let wm;
    let newWords = '';
    let hasWords = false;

    while ((wm = wordRegex.exec(rest)) !== null) {
      hasWords = true;
      const wordText = wm[1];
      const wordStart = parseInt(wm[2], 10);
      const wordDur = parseInt(wm[3], 10);
      const offset = Math.max(0, wordStart - lineStart);
      newWords += `<${offset},${wordDur},0>${wordText}`;
    }

    if (hasWords) {
      out.push(`[${lineStart},${lineDur}]${newWords}`);
    } else {
      out.push(line);
    }
  }

  return out.join('\n');
}

/* 原生直连 / 浏览器代理 小秋 音乐 API 路径统一封装 */
function qrcNetUrl(hostAndPath) {
  if (window.AndroidBridge && window.AndroidBridge.fetchHttpAsync) {
    return `https://${hostAndPath}`;
  }
  return `/krcp/${hostAndPath}`;
}

/* 官方免签 小秋 音乐商业逐字歌词拉取全链路 */
async function fetchQrcWordLyric(title, artist, durationSec) {
  try {
    const cleanTitle = (typeof formatCleanTitle === 'function') ? formatCleanTitle(title || '') : (title || '');
    const cleanArtist = (typeof formatCleanArtist === 'function') ? formatCleanArtist(artist || '') : (artist || '');
    if (!cleanTitle) return '';

    const q = encodeURIComponent(`${cleanTitle} ${cleanArtist}`.trim());
    const searchUrl = qrcNetUrl(`c.y.qq.com/soso/fcgi-bin/client_search_cp?p=1&n=10&w=${q}&format=json`);
    const sRes = await universalFetch(searchUrl, {
      timeout: 3000,
      headers: { 'Referer': 'https://y.qq.com/' }
    });
    if (!sRes || !sRes.ok) return '';
    const sData = await sRes.json();
    const list = (sData && sData.data && sData.data.song && sData.data.song.list) || [];
    if (!list.length) return '';

    // 智能选取最匹配母带版本的歌曲 mid（过滤旧版/伴奏/翻唱，优先按真实时长严格对齐录音母带）
    const norm = (s) => (s || '').replace(/[\s'’‘""“”（）()\[\]【】\-—~～,，.。!！?？:：;；、\u00b7]/g, '').toLowerCase();
    const nt = norm(cleanTitle);
    const na = norm(cleanArtist);

    let cleanCandidates = list.filter(s => {
      const sn = s.songname || '';
      if (/旧版|伴奏|翻唱|伤感版|片段|铃声/i.test(sn)) return false;
      return true;
    });
    if (!cleanCandidates.length) cleanCandidates = list;

    // 强规则过滤：必须满足歌名与歌手归一化匹配，坚决拒绝与歌名完全无关的曲目！
    const titleHintMatch = String(title || '').match(/[\(（]([^\)）]{2,8})[\)）]/);
    const titleHint = titleHintMatch ? norm(titleHintMatch[1]) : '';

    const validCandidates = cleanCandidates.filter(s => {
      const sn = norm(s.songname || '');
      const sa = norm((s.singer || []).map(x => x.name).join(''));
      const isTitleMatch = (sn === nt) || (sn.includes(nt)) || (nt.includes(sn));
      const isArtistMatch = !na || (sa.includes(na)) || (na.includes(sa)) ||
                            (titleHint && (sa.includes(titleHint) || titleHint.includes(sa)));
      return isTitleMatch && isArtistMatch;
    });
    if (!validCandidates.length) return '';

    let picked = null;
    if (durationSec > 0) {
      picked = validCandidates.find(s => Math.abs((s.interval || 0) - durationSec) <= 6) ||
               validCandidates.find(s => Math.abs((s.interval || 0) - durationSec) <= 12);
    }
    if (!picked) {
      picked = validCandidates[0];
    }

    if (!picked || !picked.songmid) return '';

    const payload = JSON.stringify({
      'music.musichallSong.PlayLyricInfo': {
        method: 'GetPlayLyricInfo',
        module: 'music.musichallSong.PlayLyricInfo',
        param: { songMID: picked.songmid, qrc: 1, crc: 1, type: 1 }
      }
    });

    const lyricUrl = qrcNetUrl(`u.y.qq.com/cgi-bin/musicu.fcg?data=${encodeURIComponent(payload)}`);
    const lRes = await universalFetch(lyricUrl, {
      timeout: 3500,
      headers: { 'Referer': 'https://y.qq.com/' }
    });
    if (!lRes || !lRes.ok) return '';
    const lData = await lRes.json();
    const hex = lData && lData['music.musichallSong.PlayLyricInfo'] && lData['music.musichallSong.PlayLyricInfo'].data && lData['music.musichallSong.PlayLyricInfo'].data.lyric;
    if (!hex) return '';

    const rawQrc = await decryptQrcString(hex);
    if (!rawQrc) return '';

    return convertQrcToKrcFormat(rawQrc);
  } catch(e) {
    console.warn('fetchQrcWordLyric failed:', e);
    return '';
  }
}

/* ============ 小枸 KRC 词级逐字歌词引擎（毫秒级词时间轴，公开接口免鉴权） ============ */
const KRC_XOR_KEY = [0x40, 0x47, 0x61, 0x77, 0x5E, 0x32, 0x74, 0x47, 0x51, 0x36, 0x31, 0x2D, 0xCE, 0xD2, 0x6E, 0x69];

// 原生桥直连小枸（无 CORS 限制）；纯浏览器环境走本地开发服务器的 /krcp 代理规避跨域
function krcNetUrl(hostAndPath) {
  if (window.AndroidBridge && window.AndroidBridge.fetchHttpAsync) {
    return `http://${hostAndPath}`;
  }
  return `/krcp/${hostAndPath}`;
}

async function decodeKrcContent(base64Content) {
  if (typeof DecompressionStream !== 'function') return '';
  try {
    const bin = atob(base64Content);
    // 跳过 4 字节 krc1 魔数，余下按 16 字节密钥循环异或后 zlib 解压
    const bytes = new Uint8Array(bin.length - 4);
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = bin.charCodeAt(i + 4) ^ KRC_XOR_KEY[i % 16];
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    return await new Response(stream).text();
  } catch(e) {
    console.warn('KRC decode failed:', e);
    return '';
  }
}

async function fetchKrcWordLyric(title, artist, durationSec) {
  try {
    const cleanTitle = (typeof formatCleanTitle === 'function') ? formatCleanTitle(title || '') : (title || '');
    const cleanArtist = (typeof formatCleanArtist === 'function') ? formatCleanArtist(artist || '') : (artist || '');
    if (!cleanTitle) return '';
    const keyword = (cleanArtist && cleanArtist !== '未知歌手') ? `${cleanTitle} ${cleanArtist}` : cleanTitle;
    const searchRes = await universalFetch(krcNetUrl('mobilecdn.kugou.com/api/v3/search/song?format=json&keyword=' + encodeURIComponent(keyword) + '&page=1&pagesize=8'), { timeout: 3000 });
    if (!searchRes || !searchRes.ok) return '';
    const searchData = await searchRes.json();
    const norm = (s) => (s || '').replace(/[\s'’‘""“”（）()\[\]【】\-—~～,，.。!！?？:：;；、\u00b7]/g, '').toLowerCase();
    const nt = norm(cleanTitle);
    const na = norm(cleanArtist);

    const allInfo = (searchData.data || {}).info || [];
    if (!allInfo.length) return '';

    // 强规则过滤：歌名与歌手归一化双重核验，彻底拦截小枸把《演员》等无关热门推荐当做歌词源！
    const titleHintMatch = String(title || '').match(/[\(（]([^\)）]{2,8})[\)）]/);
    const titleHint = titleHintMatch ? norm(titleHintMatch[1]) : '';

    const validCandidates = allInfo.filter(s => {
      const sn = norm(s.songname || '');
      const sa = norm(s.singername || '');
      const isTitleMatch = (sn === nt) || (sn.includes(nt)) || (nt.includes(sn));
      const isArtistMatch = !na || (sa.includes(na)) || (na.includes(sa)) ||
                            (titleHint && (sa.includes(titleHint) || titleHint.includes(sa)));
      const isNotBadRemix = !/伴奏|dj|remix/i.test(s.songname || '');
      return isTitleMatch && isArtistMatch && isNotBadRemix;
    });
    if (!validCandidates.length) return '';

    // 优先过滤 live/现场，若过滤后还有满足候选则优先使用非 live
    let studioCandidates = validCandidates.filter(s => !/live|现场/i.test(s.songname || ''));
    if (!studioCandidates.length) studioCandidates = validCandidates;

    let candidate = null;
    if (durationSec > 0) {
      candidate = studioCandidates.find(s => Math.abs((s.duration || 0) - durationSec) <= 8) ||
                  studioCandidates.find(s => Math.abs((s.duration || 0) - durationSec) <= 15);
    }
    if (!candidate) candidate = studioCandidates[0];
    await new Promise(r => setTimeout(r, 250));
    const krcSearch = await universalFetch(krcNetUrl(`krcs.kugou.com/search?ver=1&man=yes&client=mobi&keyword=&duration=${(candidate.duration || 0) * 1000}&hash=${candidate.hash}`), { timeout: 3000 });
    if (!krcSearch || !krcSearch.ok) return '';
    const krcData = await krcSearch.json();
    const krcCand = (krcData.candidates || [])[0];
    if (!krcCand || !krcCand.id) return '';
    await new Promise(r => setTimeout(r, 250));
    const dl = await universalFetch(krcNetUrl(`krcs.kugou.com/download?ver=1&client=pc&id=${krcCand.id}&accesskey=${krcCand.accesskey}&fmt=krc&alpha=0`), { timeout: 3000 });
    if (!dl || !dl.ok) return '';
    const dlData = await dl.json();
    if (!dlData || !dlData.content || dlData.fmt !== 'krc') return '';
    const krcText = await decodeKrcContent(dlData.content);
    return (krcText && /\[\d+,\d+\]/.test(krcText)) ? krcText : '';
  } catch(e) {
    console.warn('KRC word lyric fetch failed:', e);
    return '';
  }
}

/* 存量普通 LRC 后台升级：拉取商业/词级逐字歌词（QRC 优先，KRC 备选），与小芸音乐锚点逐行对齐后无缝替换当前歌词与缓存 */
async function upgradeLyricToWordLevel(song, anchorRawHint) {
  if (!song || !song.title) return;
  if (isKrcRecentlyAttempted(song)) {
    if (anchorRawHint) {
      const fallbackParsed = parseLrc(anchorRawHint);
      if (fallbackParsed && fallbackParsed.length) {
        isLyricLoadingTransition = false;
        LYRICS_DATA = fallbackParsed;
        lastActiveIdx = -1;
        displayedPreviewIdx = -1;
        initLyricsList();
        syncCurrentLyricToDesktop();
        return;
      }
    }
    setNoLyricsState(song);
    return;
  }

  // 1. 优先尝试 小秋 音乐商业级 QRC 歌词（真发声轴，含小节发音留白，彻底杜绝首字冒头）
  let wordLrcText = await fetchQrcWordLyric(song.title, song.artist, song.duration || 0);
  // 2. 备选尝试小枸 KRC 词级逐字歌词
  if (!wordLrcText) {
    wordLrcText = await fetchKrcWordLyric(song.title, song.artist, song.duration || 0);
  }

  // 3. 两种逐字源均落空时才记入冷却表并安全回退
  if (!wordLrcText) {
    markKrcAttempt(song);
    if (anchorRawHint) {
      const fallbackParsed = parseLrc(anchorRawHint);
      if (fallbackParsed && fallbackParsed.length) {
        isLyricLoadingTransition = false;
        LYRICS_DATA = fallbackParsed;
        lastActiveIdx = -1;
        displayedPreviewIdx = -1;
        initLyricsList();
        syncCurrentLyricToDesktop();
        return;
      }
    }
    setNoLyricsState(song);
    return;
  }

  const parsed = parseLrc(wordLrcText);
  if (!parsed || !parsed.length || !parsed.some(l => l.words && l.words.length > 0)) {
    if (anchorRawHint) {
      const fallbackParsed = parseLrc(anchorRawHint);
      if (fallbackParsed && fallbackParsed.length) {
        isLyricLoadingTransition = false;
        LYRICS_DATA = fallbackParsed;
        lastActiveIdx = -1;
        displayedPreviewIdx = -1;
        initLyricsList();
        syncCurrentLyricToDesktop();
        return;
      }
    }
    setNoLyricsState(song);
    return;
  }

  const curSong = currentPlaybackQueue[currentIndex];
  if (!curSong || (curSong.id !== song.id && curSong.title !== song.title)) return;
  const anchorRaw = anchorRawHint || await fetchAnchorRawLrc(song);
  const merged = anchorRaw ? mergeKrcWithAnchorLyric(wordLrcText, anchorRaw, song.duration || 0) : { text: wordLrcText, matched: 0 };
  const finalText = merged.matched > 0 ? '[krc-anchor:8]\n' + merged.text : wordLrcText;
  isLyricLoadingTransition = false;
  LYRICS_DATA = parseLrc(finalText) || parsed;
  lastActiveIdx = -1;
  displayedPreviewIdx = -1;
  initLyricsList();
  syncCurrentLyricToDesktop();
  saveLyricToCache(song.title, song.artist, finalText);
  curSong.lrc = finalText;
  persistData();
}

/* 存量行级歌词静默升级为官方逐字轴：只在当前仍是同一首歌且拿到有效逐字数据时才替换，绝不打断已上屏歌词 */
async function tryUpgradeLyricWithNeteaseYrc(song) {
  if (!song || !song.onlineId) return false;
  if (String(song.source || 'netease') !== 'netease') return false;
  const yrcText = await fetchNeteaseYrcLyric(String(song.onlineId));
  if (!yrcText) return false;
  const parsed = parseLrc(yrcText);
  if (!parsed || !parsed.length || !parsed.some(l => l.words && l.words.length > 0)) return false;
  const cur = currentPlaybackQueue[currentIndex];
  if (!cur || (cur.id !== song.id && cur.title !== song.title)) return false;
  isLyricLoadingTransition = false;
  LYRICS_DATA = parsed;
  lastActiveIdx = -1;
  displayedPreviewIdx = -1;
  initLyricsList();
  syncCurrentLyricToDesktop();
  cur.lrc = yrcText;
  saveLyricToCache(cur.title, cur.artist, yrcText);
  persistData();
  return true;
}

/* 最优歌词一次性定稿装载：直源极速拉取优先，逐字备选，一次定案绝不二次刷屏跳动 */
async function loadBestAvailableLyric(song) {
  if (!song) return;
  const currentSongSnapshot = song;

  try {
    // 1. 若当前歌曲已经具备有效歌词（例如换源时已有歌词），直接保持，绝不重拉重刷！
    const existingLrc = currentSongSnapshot.lrc || (currentSongSnapshot.isLocal ? '' : getCachedLyric(currentSongSnapshot.title, currentSongSnapshot.artist));
    if (existingLrc) {
      const parsed = parseLrc(existingLrc);
      if (parsed && parsed.length) {
        isLyricLoadingTransition = false;
        LYRICS_DATA = parsed;
        lastActiveIdx = -1;
        displayedPreviewIdx = -1;
        initLyricsList();
        syncCurrentLyricToDesktop();
        /* 存量缓存多为行级长句：当前小芸音乐曲目若已有官方逐字轴，静默升级一次 */
        if (!parsed.some(l => l.words && l.words.length > 0) && currentSongSnapshot.onlineId && String(currentSongSnapshot.source || 'netease') === 'netease') {
          tryUpgradeLyricWithNeteaseYrc(currentSongSnapshot).catch(function () {});
        }
        return;
      }
    }

    // 2. 优先拉取直源歌词：普通 LRC 与官方逐字 yrc 并行请求，逐字可用时优先用逐字
    let directLrc = '';
    let yrcLrc = '';
    if (currentSongSnapshot.onlineId) {
      try {
        const isNeteaseSource = String(currentSongSnapshot.source || 'netease') === 'netease';
        const tasks = [fetchRawLrcFromNet(currentSongSnapshot.onlineId, currentSongSnapshot.title, currentSongSnapshot.source || 'netease', currentSongSnapshot.artist)];
        if (isNeteaseSource) tasks.push(fetchNeteaseYrcLyric(String(currentSongSnapshot.onlineId)));
        const results = await Promise.all(tasks);
        directLrc = results[0] || '';
        yrcLrc = results[1] || '';
      } catch(e) {}
    }

    const curSong = currentPlaybackQueue[currentIndex];
    if (!curSong || (curSong.id !== currentSongSnapshot.id && curSong.title !== currentSongSnapshot.title)) {
      return;
    }

    // 官方逐字轴优先：拿到有效逐字行就直接定稿，滚动与逐字填色都按真声轴走
    if (yrcLrc) {
      const parsedYrc = parseLrc(yrcLrc);
      if (parsedYrc && parsedYrc.length && parsedYrc.some(l => l.words && l.words.length > 0)) {
        isLyricLoadingTransition = false;
        LYRICS_DATA = parsedYrc;
        lastActiveIdx = -1;
        displayedPreviewIdx = -1;
        initLyricsList();
        syncCurrentLyricToDesktop();
        curSong.lrc = yrcLrc;
        saveLyricToCache(curSong.title, curSong.artist, yrcLrc);
        persistData();
        return;
      }
    }

    // 若直源歌词拉取成功，一次定稿直接上屏，绝不在后台再次触发二次刷屏！
    if (directLrc) {
      const parsedDirect = parseLrc(directLrc);
      if (parsedDirect && parsedDirect.length) {
        isLyricLoadingTransition = false;
        LYRICS_DATA = parsedDirect;
        lastActiveIdx = -1;
        displayedPreviewIdx = -1;
        initLyricsList();
        syncCurrentLyricToDesktop();
        curSong.lrc = directLrc;
        saveLyricToCache(curSong.title, curSong.artist, directLrc);
        persistData();
        return;
      }
    }

    // 3. 若直源无歌词，尝试快速检索 小秋 音乐 / 小枸商业逐字词轴
    if (currentSongSnapshot.title && !isKrcRecentlyAttempted(currentSongSnapshot)) {
      let wordLrcText = await fetchQrcWordLyric(currentSongSnapshot.title, currentSongSnapshot.artist, currentSongSnapshot.duration || 0);
      if (!wordLrcText) {
        wordLrcText = await fetchKrcWordLyric(currentSongSnapshot.title, currentSongSnapshot.artist, currentSongSnapshot.duration || 0);
      }
      const stillActive = currentPlaybackQueue[currentIndex];
      if (wordLrcText && stillActive && (stillActive.id === currentSongSnapshot.id || stillActive.title === currentSongSnapshot.title)) {
        const parsed = parseLrc(wordLrcText);
        if (parsed && parsed.length && parsed.some(l => l.words && l.words.length > 0)) {
          isLyricLoadingTransition = false;
          LYRICS_DATA = parsed;
          lastActiveIdx = -1;
          displayedPreviewIdx = -1;
          initLyricsList();
          syncCurrentLyricToDesktop();
          if (stillActive.isLocal) {
            /* 本地歌匹配成功的词只挂在歌曲对象上（带 match 标记），绝不写入全局词库的按名缓存，杜绝同名歌互串 */
            stillActive.lrc = wordLrcText;
            stillActive.lrcSource = 'match';
          } else {
            saveLyricToCache(stillActive.title, stillActive.artist, wordLrcText);
            stillActive.lrc = wordLrcText;
          }
          persistData();
          return;
        }
      }
    }

    // 3.5 本地歌曲：按 歌名+歌手 在小芸音乐检索真实曲目，歌手核验通过后直接取其歌词
    if (currentSongSnapshot.isLocal && typeof requestOnlineSearch === 'function') {
      try {
        const rawArtist = String(currentSongSnapshot.artist || '');
        const knownArtist = rawArtist && rawArtist !== '本地乐曲' && rawArtist !== '未知歌手';
        let matchTitle = currentSongSnapshot.title;
        let matchArtist = knownArtist ? formatCleanArtist(rawArtist) : '';
        /* 文件名是「歌手 - 歌名」格式且没读到真实歌手时，自动拆分（兰音Reine - 囍 这种） */
        if (!matchArtist) {
          const dashIdx = matchTitle.indexOf(' - ');
          if (dashIdx > 0 && dashIdx < matchTitle.length - 3) {
            matchArtist = formatCleanArtist(matchTitle.slice(0, dashIdx));
            matchTitle = formatCleanTitle(matchTitle.slice(dashIdx + 3));
          }
        }
        if (matchTitle && matchArtist) {
          const matches = await requestOnlineSearch(`${matchTitle} ${matchArtist}`.trim(), 8, 1, true, 'netease');
          const nT = (typeof formatCleanTitle === 'function') ? formatCleanTitle(matchTitle).toLowerCase() : matchTitle.toLowerCase();
          const nA = matchArtist.toLowerCase();
          const cand = (matches || []).find(m => {
            const mn = String(m.name || '').toLowerCase();
            const ma = String(m.artist || '').toLowerCase();
            const tOk = mn === nT || mn.includes(nT) || nT.includes(mn);
            const aOk = ma.includes(nA) || nA.includes(ma);
            const srcOk = /^(netease)?$/.test(String(m.source || 'netease'));
            return tOk && aOk && srcOk;
          });
          if (cand && cand.id && /^\d+$/.test(String(cand.id).replace(/^online_/, ''))) {
            const rawLrc = await fetchRawLrcFromNet(String(cand.id).replace(/^online_/, ''), matchTitle, 'netease', matchArtist);
            const parsed = rawLrc ? parseLrc(rawLrc) : null;
            if (parsed && parsed.length) {
              isLyricLoadingTransition = false;
              LYRICS_DATA = parsed;
              lastActiveIdx = -1;
              initLyricsList();
              currentSongSnapshot.lrc = rawLrc;
              currentSongSnapshot.lrcSource = 'match';
              if (isLowResCoverUrl(currentSongSnapshot.cover) && typeof ensureSongCover === 'function') {
                ensureSongCover(currentSongSnapshot);
              }
              persistData();
              return;
            }
          }
        }
      } catch (e) {
        console.warn('Local lyric netease match failed:', e);
      }
    }

    // 4. 兜底全网反查（例如歌名反查小芸音乐）
    if (currentSongSnapshot.title) {
      await fetchLyricForSong(currentSongSnapshot.onlineId || '', currentSongSnapshot.title, currentSongSnapshot.source || 'netease', currentSongSnapshot.artist);
    } else {
      setNoLyricsState(curSong, '此歌曲暂无同步歌词');
    }
  } catch(e) {
    console.warn('loadBestAvailableLyric error:', e);
    // 晚归竞态守卫：仅当当前仍是发起加载的那首歌时才落暂无歌词，防止覆盖切歌后已上屏的新歌词
    const cur = currentPlaybackQueue[currentIndex];
    if (!cur || cur.id === currentSongSnapshot.id || cur.title === currentSongSnapshot.title) {
      setNoLyricsState(cur || currentSongSnapshot, '此歌曲暂无同步歌词');
    }
  } finally {
    if (isLyricLoadingTransition) {
      const cur = currentPlaybackQueue[currentIndex];
      if (!cur || cur.id === currentSongSnapshot.id || cur.title === currentSongSnapshot.title) {
        setNoLyricsState(cur || currentSongSnapshot, '此歌曲暂无同步歌词');
      }
    }
  }
}

/* 小芸音乐官方逐字歌词 yrc：接口返回的行级真声逐字轴（[start,dur](tok,dur,0)字），
   比普通 LRC 的行级打轴精确得多，优先于普通长句歌词使用；无逐字数据时返回空串安全回退 */
async function fetchNeteaseYrcLyric(songId) {
  if (!songId) return '';
  try {
    const url = `https://music.163.com/api/song/lyric/v1?id=${songId}&lv=-1&kv=-1&tv=1&rv=-1&yv=1&ytv=-1&yrv=-1`;
    const res = await universalFetch(url, { timeout: 4000 });
    if (!res || !res.ok) return '';
    const data = await res.json();
    const yrc = (data && data.yrc && typeof data.yrc.lyric === 'string') ? data.yrc.lyric : '';
    if (!yrc) return '';
    const wordLines = yrc.split('\n').map(l => l.trim()).filter(l => /^\[\d+,\d+\]/.test(l));
    if (wordLines.length < 3) return '';
    const tLyric = (data.tlyric && typeof data.tlyric.lyric === 'string' && data.tlyric.lyric.includes('[')) ? data.tlyric.lyric : '';
    return wordLines.join('\n') + (tLyric ? '\n[lingxi-tlyric-sep]\n' + tLyric : '');
  } catch (e) {
    return '';
  }
}

/* 纯净抓取小芸音乐系普通 LRC 原文（短超时、防阻塞），同步保留外语中文译文 tlyric */
async function fetchRawLrcFromNet(songId, songTitle, source = 'netease', artistName = '') {
  const combineMainAndTrans = (mainLrc, transLrc) => {
    if (!mainLrc || typeof mainLrc !== 'string' || !mainLrc.includes('[')) return '';
    if (transLrc && typeof transLrc === 'string' && transLrc.includes('[')) {
      return mainLrc + '\n[lingxi-tlyric-sep]\n' + transLrc;
    }
    return mainLrc;
  };
  let rawLrc = '';
  if (songId) {
    try {
      const apiLrcUrl = `${currentApiBase}?types=lyric&id=${songId}&source=${source}`;
      const res = await universalFetch(apiLrcUrl, { timeout: 2500 });
      if (res && res.ok) {
        const data = await res.json();
        if (data && data.lyric && typeof data.lyric === 'string' && data.lyric.includes('[')) {
          rawLrc = combineMainAndTrans(data.lyric, data.tlyric || '');
        }
      }
    } catch(e) {}

    if (!rawLrc) {
      try {
        const lyricApi = `https://music.163.com/api/song/lyric?id=${songId}&lv=1&kv=1&tv=-1`;
        const res = await universalFetch(lyricApi, { timeout: 2000 });
        if (res && res.ok) {
          const data = await res.json();
          if (data && data.lrc && data.lrc.lyric && data.lrc.lyric.includes('[')) {
            const tStr = (data.tlyric && typeof data.tlyric.lyric === 'string') ? data.tlyric.lyric : '';
            rawLrc = combineMainAndTrans(data.lrc.lyric, tStr);
          }
        }
      } catch(e) {}
    }
  }

  // 关键兜底：如果直查无果（或 songId 缺失/失效/小众翻唱源），按歌名与歌手全网反查小芸音乐对应歌词！
  if (!rawLrc && songTitle) {
    try {
      const cleanTitle = (typeof formatCleanTitle === 'function') ? formatCleanTitle(songTitle) : songTitle;
      const cleanArtist = (typeof formatCleanArtist === 'function') ? formatCleanArtist(artistName || '') : (artistName || '');
      const titleHintMatch = String(songTitle || '').match(/[\(（]([^\)）]{2,8})[\)）]/);
      const titleHint = titleHintMatch ? titleHintMatch[1] : '';

      const queryStr = `${cleanTitle} ${cleanArtist}`.trim();
      const q = encodeURIComponent(queryStr);
      const searchUrl = `${currentApiBase}?types=search&source=netease&name=${q}&count=3&pages=1`;
      const sRes = await universalFetch(searchUrl, { timeout: 2500 });
      if (sRes && sRes.ok) {
        const list = await sRes.json();
        if (Array.isArray(list) && list.length > 0) {
          for (const item of list.slice(0, 2)) {
            const candId = item.id || item.url_id;
            if (candId) {
              try {
                const candLrcUrl = `${currentApiBase}?types=lyric&id=${candId}&source=netease`;
                const cRes = await universalFetch(candLrcUrl, { timeout: 2000 });
                if (cRes && cRes.ok) {
                  const cData = await cRes.json();
                  if (cData && cData.lyric && typeof cData.lyric === 'string' && cData.lyric.includes('[')) {
                    rawLrc = combineMainAndTrans(cData.lyric, cData.tlyric || '');
                    break;
                  }
                }
              } catch(e) {}
            }
          }
        }
      }

      // 若带副标（如后弦）且前次未找到，尝试按副标极速反查一次
      if (!rawLrc && titleHint) {
        const q2 = encodeURIComponent(`${cleanTitle} ${titleHint}`.trim());
        const sRes2 = await universalFetch(`${currentApiBase}?types=search&source=netease&name=${q2}&count=2&pages=1`, { timeout: 2000 });
        if (sRes2 && sRes2.ok) {
          const list2 = await sRes2.json();
          if (Array.isArray(list2) && list2.length > 0) {
            const candId = list2[0].id || list2[0].url_id;
            if (candId) {
              try {
                const cRes = await universalFetch(`${currentApiBase}?types=lyric&id=${candId}&source=netease`, { timeout: 2000 });
                if (cRes && cRes.ok) {
                  const cData = await cRes.json();
                  if (cData && cData.lyric && typeof cData.lyric === 'string' && cData.lyric.includes('[')) {
                    rawLrc = combineMainAndTrans(cData.lyric, cData.tlyric || '');
                  }
                }
              } catch(e) {}
            }
          }
        }
      }
    } catch(e) {}
  }

  return rawLrc;
}

/* 获取对齐锚点歌词：优先曲目自带小芸音乐 id，缺失时按标题歌手反查小芸音乐曲目 id */
async function fetchAnchorRawLrc(song) {
  if (!song) return '';
  if (song.onlineId) {
    const direct = await fetchRawLrcFromNet(song.onlineId, song.title, song.source || 'netease');
    if (direct) return direct;
  }
  try {
    const cleanTitle = (typeof formatCleanTitle === 'function') ? formatCleanTitle(song.title || '') : (song.title || '');
    const cleanArtist = (typeof formatCleanArtist === 'function') ? formatCleanArtist(song.artist || '') : (song.artist || '');
    if (!cleanTitle) return '';
    const q = encodeURIComponent(`${cleanTitle} ${cleanArtist}`.trim());
    const res = await universalFetch(`${currentApiBase}?types=search&source=netease&name=${q}&count=1&pages=1`, { timeout: 3000 });
    if (res && res.ok) {
      const arr = await res.json();
      if (arr && arr[0] && arr[0].id) {
        return await fetchRawLrcFromNet(arr[0].id, song.title, 'netease');
      }
    }
  } catch(e) {}
  return '';
}

/* KRC 双源智能锚点对齐合并：
   1. 过滤假演职员打点，支持前后半句拆分匹配；
   2. 智能母带一致性识别：若为同一官方母带，保护 KRC 真实真声发声轴心，拒绝向手工打轴的吸气声提前跑；
   3. 若为异母带（如版本翻录/前奏长短不同），启动逐段平滑插值对齐，保证全曲合拍 */
function mergeKrcWithAnchorLyric(krcText, anchorRaw, audioDurSec) {
  if (!anchorRaw) return { text: krcText, matched: 0 };
  const stripSingerPrefix = (s) => (s || '')
    .replace(/^[\(（\[【]\s*[^()（）\[\]【】]{1,8}\s*[\)）\]】]\s*[:：]?/g, '')
    .replace(/^[^\s:：]{1,8}[:：]\s*/g, '')
    .trim();
  const norm = (s) => stripSingerPrefix(s).replace(/[\s'’‘""“”（）()\[\]【】\-—~～,，.。!！?？:：;；、\u00b7]/g, '').toLowerCase();
  const isCreditOrMeta = (s) => /^(作词|作曲|编曲|混音|吉他|贝斯|鼓|录音|制作|发行|出品|策划|文案|母带|演唱|原唱|翻唱|伴唱|和声|题字|美工|海报|特别支持|曲绘|pv)/.test(s);
  const timeTagRe = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  // 1. 严格只收集真实演唱歌词行作锚点，彻底排除演职员假时间戳
  const anchorLines = [];
  anchorRaw.split('\n').forEach(line => {
    line = line.trim();
    if (!line) return;
    timeTagRe.lastIndex = 0;
    let m, times = [], lastEnd = 0;
    while ((m = timeTagRe.exec(line)) !== null) {
      times.push(parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + (m[3] ? parseInt(String(m[3]).padEnd(3, '0'), 10) / 1000 : 0));
      lastEnd = timeTagRe.lastIndex;
    }
    if (!times.length) return;
    const text = line.slice(lastEnd).trim();
    const nk = norm(text);
    if (!nk || isCreditOrMeta(nk)) return;
    anchorLines.push({ time: times[0], text, nk });
  });

  if (!anchorLines.length) return { text: krcText, matched: 0 };

  // 2. 解析 KRC 原始行
  const rawLines = krcText.split('\n');
  const parsedLines = [];
  for (let rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line) continue;
    const km = line.match(/^\[(\d+),(\d+)\](.*)$/);
    if (!km) {
      parsedLines.push({ isMeta: true, raw: line });
      continue;
    }
    const origStart = parseInt(km[1], 10);
    const origDur = parseInt(km[2], 10);
    const content = km[3];
    const cleanText = content.replace(/<[^>]*>/g, '').trim();
    const nk = norm(cleanText);
    const isCredit = isCreditOrMeta(nk);
    parsedLines.push({
      isMeta: false,
      isCredit,
      origStart,
      origDur,
      content,
      cleanText,
      nk,
      anchorSec: null,
      newStart: null
    });
  }

  // 3. 演唱歌词对位（同时支持完整匹配与前后半句拆分匹配）
  for (let p of parsedLines) {
    if (p.isMeta || p.isCredit || !p.nk) continue;
    for (let j = 0; j < anchorLines.length; j++) {
      const a = anchorLines[j];
      const deltaSec = a.time - p.origStart / 1000;
      if (Math.abs(deltaSec) > 10) continue;

      if (a.nk === p.nk || a.nk.startsWith(p.nk) || p.nk.startsWith(a.nk)) {
        p.anchorSec = a.time;
        p.newStart = Math.round(a.time * 1000);
        break;
      }
    }
  }

  const matchedEntries = parsedLines.map((p, idx) => ({ p, idx })).filter(x => !x.p.isMeta && x.p.anchorSec !== null);
  if (matchedEntries.length < 3) {
    return { text: krcText, matched: matchedEntries.length };
  }

  // 4. 智能母带一致性与吸气声抢拍判定：
  // 提取 KRC 音频时长
  const totalM = krcText.match(/\[total:(\d+)\]/);
  const krcDurSec = totalM ? Math.round(parseInt(totalM[1], 10) / 1000) : 0;
  const audioDur = Math.round(audioDurSec || 0);
  const durDiff = (audioDur > 0 && krcDurSec > 0) ? Math.abs(audioDur - krcDurSec) : 0;

  const rawDeltas = matchedEntries.map(m => (m.p.origStart - m.p.newStart) / 1000);
  const minD = Math.min(...rawDeltas);
  const maxD = Math.max(...rawDeltas);
  const spread = maxD - minD;

  // 若音频时长高度一致（3秒内）且各行差值极差很小（小于2.0秒）：
  // 确认为同一录音母带！此时手工打轴提前的0.5-0.8秒纯属吸气声抢跑，必须坚决保留 KRC 真实真声发声轴！
  if (durDiff <= 3 && spread < 2.0) {
    return { text: krcText, matched: matchedEntries.length };
  }

  // 若时长差大或跨句严重漂移（如起风了不同版本），启动精准逐段插值对齐
  for (let i = 0; i < parsedLines.length; i++) {
    const p = parsedLines[i];
    if (p.isMeta || p.newStart !== null) continue;
    const prev = matchedEntries.filter(x => x.idx < i).pop();
    const next = matchedEntries.find(x => x.idx > i);
    if (prev && next) {
      const denom = (next.p.origStart - prev.p.origStart);
      const ratio = denom > 0 ? (p.origStart - prev.p.origStart) / denom : 0;
      p.newStart = Math.round(prev.p.newStart + ratio * (next.p.newStart - prev.p.newStart));
    } else if (prev) {
      const delta = prev.p.origStart - prev.p.newStart;
      p.newStart = Math.max(0, p.origStart - delta);
    } else if (next) {
      const delta = next.p.origStart - next.p.newStart;
      p.newStart = Math.max(0, p.origStart - delta);
    } else {
      p.newStart = p.origStart;
    }
  }

  const outLines = [];
  for (const p of parsedLines) {
    if (p.isMeta) {
      outLines.push(p.raw);
    } else {
      outLines.push(`[${p.newStart},${p.origDur}]${p.content}`);
    }
  }
  return { text: outLines.join('\n'), matched: matchedEntries.length };
}

/* KRC 拉取失败冷却表：同一曲目 3 天内不重复尝试，避免每次播放空跑请求 */
function krcAttemptKey(song) {
  return ((song.title || '') + '_' + (song.artist || '')).toLowerCase().trim();
}
function isKrcRecentlyAttempted(song) {
  try {
    const m = JSON.parse(localStorage.getItem('krc_attempt_ttl_v8') || '{}');
    const ts = m[krcAttemptKey(song)];
    return ts && (Date.now() - ts < 3 * 24 * 3600 * 1000);
  } catch(e) { return false; }
}
function markKrcAttempt(song) {
  try {
    const m = JSON.parse(localStorage.getItem('krc_attempt_ttl_v8') || '{}');
    m[krcAttemptKey(song)] = Date.now();
    localStorage.setItem('krc_attempt_ttl_v8', JSON.stringify(m));
  } catch(e) {}
}

async function fetchLyricForSong(songId, songTitle, source = 'netease', songArtist = '') {
  const curSong = currentPlaybackQueue[currentIndex];
  const targetSong = curSong || { title: songTitle, artist: songArtist };
  // 晚归竞态守卫：仅当当前播放的仍是发起请求的那首歌时才允许落暂无歌词，防止覆盖新歌已上屏的歌词
  const isRequestSongStillCurrent = () => {
    const nowSong = currentPlaybackQueue[currentIndex];
    if (!nowSong || !curSong) return nowSong === curSong;
    return nowSong.id === curSong.id || nowSong.title === curSong.title;
  };
  try {
    // 严禁逆向降级：若当前歌曲已拥有高质量商业/逐字词轴（QRC / KRC），坚决禁止普通长句覆盖！
    if (curSong && curSong.lrc && curSong.lrc.includes('<') && (curSong.lrc.includes('[krc-anchor:') || (LYRICS_DATA && LYRICS_DATA.some(l => l.words && l.words.length > 0)))) {
      isLyricLoadingTransition = false;
      return;
    }
    const rawLrc = await fetchRawLrcFromNet(songId, songTitle, source, songArtist || (curSong ? curSong.artist : ''));
    if (rawLrc) {
      const activeSong = currentPlaybackQueue[currentIndex];
      if (!activeSong) {
        if (isRequestSongStillCurrent()) setNoLyricsState(targetSong, '此歌曲暂无同步歌词');
        return;
      }
      const cleanActiveTitle = (typeof formatCleanTitle === 'function') ? formatCleanTitle(activeSong.title || '') : (activeSong.title || '');
      const cleanReqTitle = (typeof formatCleanTitle === 'function') ? formatCleanTitle(songTitle || '') : (songTitle || '');
      if (cleanReqTitle && cleanActiveTitle && cleanActiveTitle.toLowerCase().trim() !== cleanReqTitle.toLowerCase().trim()) {
        // 歌名对不上说明请求晚归且当前已切歌：直接丢弃本次结果，绝不覆盖当前歌词
        return;
      }
      if (activeSong && activeSong.lrc && activeSong.lrc.includes('<') && activeSong.lrc.includes('[krc-anchor:')) {
        isLyricLoadingTransition = false;
        return;
      }
      const parsed = parseLrc(rawLrc);
      if (parsed && parsed.length) {
        isLyricLoadingTransition = false;
        LYRICS_DATA = parsed;
        lastActiveIdx = -1;
        initLyricsList();
        activeSong.lrc = rawLrc;
        if (isLowResCoverUrl(activeSong.cover) && typeof ensureSongCover === 'function') {
          ensureSongCover(activeSong);
        }
        saveLyricToCache(activeSong.title, activeSong.artist, rawLrc);
        persistData();
        return;
      }
    }

    // 确定性无歌词安全状态：立即呈现“此歌曲暂无同步歌词”（仅当当前仍是发起请求的那首歌）
    if (isRequestSongStillCurrent()) {
      setNoLyricsState(targetSong, '此歌曲暂无同步歌词');
    }
  } catch(err) {
    console.warn("fetchLyricForSong error:", err);
    if (isRequestSongStillCurrent()) {
      setNoLyricsState(targetSong, '此歌曲暂无同步歌词');
    }
  } finally {
    isLyricLoadingTransition = false;
  }
}

let currentAppliedCoverUrl = null;
const playerBgPaletteCache = new Map();
const pendingCoverColorCallbacks = new Map();

if (typeof window !== 'undefined' && !window.__onFetchCoverDataCallback) {
  window.__onFetchCoverDataCallback = function(callbackId, dataUri) {
    const cb = pendingCoverColorCallbacks.get(callbackId);
    if (cb) {
      pendingCoverColorCallbacks.delete(callbackId);
      cb(dataUri || '');
    }
  };
}

function rgbToHslNormalized(r, g, b) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn: h = (gn - bn) / d + (gn < bn ? 6 : 0); break;
      case gn: h = (bn - rn) / d + 2; break;
      case bn: h = (rn - gn) / d + 4; break;
    }
    h = Math.round(h * 60);
  }
  return { h, s, l };
}

function buildMoodyPlayerPalette(imgEl) {
  const size = 24;
  const cvs = document.createElement('canvas');
  cvs.width = size;
  cvs.height = size;
  const ctx = cvs.getContext('2d');
  ctx.drawImage(imgEl, 0, 0, size, size);
  const data = ctx.getImageData(2, 2, size - 4, size - 4).data;

  // 对内裁区域进行 RGB 8x8x8 分桶聚类，找出封面占比最高的主色块
  const buckets = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 128) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const isExtremeEdge = (r > 242 && g > 242 && b > 242) || (r < 15 && g < 15 && b < 15);
    const weight = isExtremeEdge ? 0.25 : 1.0;
    const key = ((r >> 5) << 10) | ((g >> 5) << 5) | (b >> 5);
    let bkt = buckets.get(key);
    if (!bkt) {
      bkt = { weight: 0, count: 0, rSum: 0, gSum: 0, bSum: 0 };
      buckets.set(key, bkt);
    }
    bkt.weight += weight;
    bkt.count += 1;
    bkt.rSum += r;
    bkt.gSum += g;
    bkt.bSum += b;
  }

  let best = null;
  for (const bkt of buckets.values()) {
    if (!best || bkt.weight > best.weight) best = bkt;
  }
  if (!best || !best.count) return null;

  const avgR = best.rSum / best.count;
  const avgG = best.gSum / best.count;
  const avgB = best.bSum / best.count;
  const { h, s } = rgbToHslNormalized(avgR, avgG, avgB);

  if (s < 0.08) {
    const graySat = Math.round(s * 100);
    return {
      top: `hsl(${h}, ${graySat}%, 26%)`,
      mid: `hsl(${h}, ${graySat}%, 20%)`,
      bot: `hsl(${h}, ${graySat}%, 13%)`,
      topNight: `hsl(${h}, ${graySat}%, 21%)`,
      midNight: `hsl(${h}, ${graySat}%, 16%)`,
      botNight: `hsl(${h}, ${graySat}%, 11%)`
    };
  }

  // 压低饱和度与明度（最高不超过 34%），确保任何鲜艳封面都化成耐看不刺眼的深色背景
  const sat = Math.round(Math.min(34, Math.max(16, s * 42 + 10)));
  const lumShift = (h >= 45 && h <= 165) ? -3 : ((h >= 215 && h <= 275) ? 2 : 0);
  const satNight = Math.max(12, sat - 3);
  return {
    top: `hsl(${h}, ${sat}%, ${29 + lumShift}%)`,
    mid: `hsl(${h}, ${Math.min(38, sat + 2)}%, ${22 + lumShift}%)`,
    bot: `hsl(${h}, ${Math.min(40, sat + 4)}%, ${14 + lumShift}%)`,
    topNight: `hsl(${h}, ${satNight}%, ${23 + lumShift}%)`,
    midNight: `hsl(${h}, ${Math.min(34, satNight + 2)}%, ${17 + lumShift}%)`,
    botNight: `hsl(${h}, ${Math.min(36, satNight + 3)}%, ${11 + lumShift}%)`
  };
}

function setFullPlayerBgPalette(palette) {
  const player = document.getElementById('viewPlayerFull') || document.getElementById('paneFav');
  const props = [
    ['--player-bg-top', 'top'],
    ['--player-bg-mid', 'mid'],
    ['--player-bg-bot', 'bot'],
    ['--player-bg-top-night', 'topNight'],
    ['--player-bg-mid-night', 'midNight'],
    ['--player-bg-bot-night', 'botNight']
  ];
  for (const [cssVar, key] of props) {
    if (palette && palette[key]) {
      if (player) player.style.setProperty(cssVar, palette[key]);
      document.documentElement.style.setProperty(cssVar, palette[key]);
    } else {
      if (player) player.style.removeProperty(cssVar);
      document.documentElement.style.removeProperty(cssVar);
    }
  }
}

function updatePlayerBackgroundFromCover(coverUrl) {
  if (!useExtractedCover || !coverUrl) {
    setFullPlayerBgPalette(null);
    return;
  }
  if (playerBgPaletteCache.has(coverUrl)) {
    setFullPlayerBgPalette(playerBgPaletteCache.get(coverUrl));
    return;
  }

  const processDataOrImageUrl = (sampleUrl, useCorsAttr) => {
    if (!sampleUrl) {
      if (currentAppliedCoverUrl === coverUrl) setFullPlayerBgPalette(null);
      return;
    }
    const probe = new Image();
    if (useCorsAttr) probe.crossOrigin = 'Anonymous';
    probe.onload = function() {
      try {
        const palette = buildMoodyPlayerPalette(probe);
        if (palette) {
          if (playerBgPaletteCache.size > 48) {
            const firstKey = playerBgPaletteCache.keys().next().value;
            playerBgPaletteCache.delete(firstKey);
          }
          playerBgPaletteCache.set(coverUrl, palette);
        }
        if (currentAppliedCoverUrl === coverUrl) {
          setFullPlayerBgPalette(palette);
        }
      } catch (e) {
        if (currentAppliedCoverUrl === coverUrl) setFullPlayerBgPalette(null);
      }
    };
    probe.onerror = function() {
      if (currentAppliedCoverUrl === coverUrl) setFullPlayerBgPalette(null);
    };
    probe.src = sampleUrl;
  };

  if (coverUrl.startsWith('data:') || coverUrl.startsWith('blob:')) {
    processDataOrImageUrl(coverUrl, false);
    return;
  }

  // Android WebView 下通过原生桥接先取 32x32 缩略 Base64，彻底绕开 file:// 域下的 Canvas 跨域限制
  if (window.AndroidBridge && window.AndroidBridge.fetchCoverDataAsync && /^https?:\/\//i.test(coverUrl)) {
    const cbId = 'cov_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    pendingCoverColorCallbacks.set(cbId, (dataUri) => {
      if (currentAppliedCoverUrl !== coverUrl) return;
      if (dataUri) {
        processDataOrImageUrl(dataUri, false);
      } else {
        processDataOrImageUrl(coverUrl, true);
      }
    });
    try {
      window.AndroidBridge.fetchCoverDataAsync(coverUrl, cbId);
      return;
    } catch (e) {
      pendingCoverColorCallbacks.delete(cbId);
    }
  }

  processDataOrImageUrl(coverUrl, /^https?:\/\//i.test(coverUrl));
}

function applySongCoverToUI(coverUrl) {
  if (useExtractedCover && coverUrl && coverUrl === currentAppliedCoverUrl) {
    return;
  }
  currentAppliedCoverUrl = (useExtractedCover && coverUrl) ? coverUrl : '';

  const plate = document.getElementById('plate');
  const bottomDiscCover = document.getElementById('bottomDiscCover');
  const centerEl = document.getElementById('playerTurntableCenter') || document.querySelector('#viewPlayerFull .turntable-center');

  function renderDefaultSvg() {
    if (plate) plate.style.background = '';
    if (centerEl) {
      centerEl.style.background = '#222326';
      centerEl.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.78)" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
        <path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>
      </svg>`;
    }
    if (bottomDiscCover) {
      bottomDiscCover.style.background = '#222326';
      bottomDiscCover.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="rgba(255,255,255,0.72)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`;
    }
    if (typeof isCurFavSongActivePlaying === 'function' && isCurFavSongActivePlaying()) {
      const favCenter = document.getElementById('favTurntableCenter');
      if (favCenter) {
        favCenter.style.background = '#222326';
        favCenter.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.78)" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>
        </svg>`;
      }
    }
    setFullPlayerBgPalette(null);
  }

  function renderCover(url) {
    if (plate) {
      plate.style.background = '';
    }
    if (centerEl) {
      centerEl.style.background = `url('${url}') center/cover no-repeat`;
      centerEl.innerHTML = '';
    }
    if (bottomDiscCover) {
      bottomDiscCover.style.background = `url('${url}') center/cover no-repeat`;
      bottomDiscCover.innerHTML = '';
    }
    if (typeof isCurFavSongActivePlaying === 'function' && isCurFavSongActivePlaying()) {
      const favCenter = document.getElementById('favTurntableCenter');
      if (favCenter) {
        favCenter.style.background = `url('${url}') center/cover no-repeat`;
        favCenter.innerHTML = '';
      }
    }
    updatePlayerBackgroundFromCover(url);
  }

  if (useExtractedCover && coverUrl) {
    renderCover(coverUrl);
    const testImg = new Image();
    testImg.referrerPolicy = 'no-referrer';
    testImg.onerror = function() {
      if (currentAppliedCoverUrl === coverUrl) {
        renderDefaultSvg();
      }
    };
    testImg.src = coverUrl;
  } else {
    renderDefaultSvg();
  }
  const commentViewEl = document.getElementById('viewCommentFull');
  if (commentViewEl && commentViewEl.classList.contains('active') && typeof syncCommentSongCard === 'function') {
    syncCommentSongCard();
  }
}

function toggleCoverDisplayMode() {
  useExtractedCover = !useExtractedCover;
  currentAppliedCoverUrl = null;
  localStorage.setItem('yyrc_use_extracted_cover', useExtractedCover ? 'true' : 'false');
  updateCoverDisplayToggleUI();
  const curSong = currentPlaybackQueue[currentIndex];
  if (curSong) {
    applySongCoverToUI(curSong.cover || '');
  }
  renderSongList();
  renderDrawerList();
  if (document.getElementById('viewPlaylistDetail').classList.contains('active')) {
    openPlaylistDetail(activeRadioIndex);
  }
  toast(useExtractedCover ? '外观：展示提取封面' : '外观：恢复原版黑胶');
}

function updateCoverDisplayToggleUI() {
  const toggle = document.getElementById('coverDisplayToggle');
  const desc = document.getElementById('coverDisplayModeDesc');
  if (toggle) {
    toggle.classList.toggle('active', useExtractedCover);
  }
  if (desc) {
    desc.textContent = useExtractedCover ? '真实封面 (显示提取的专辑画作)' : '原版经典 (保持纯净黑胶质感)';
  }
}

function openSearchResultMenu(e, idx) {
  e.stopPropagation();
  activeSearchResultMenuIdx = idx;
  const item = currentSearchResults[idx];
  if (!item) return;
  window._isSearchResultMenu = true;
  const cleanOnlineId = String(item.url_id || item.id || '').replace('online_', '');
  currentActionSong = {
    id: 'online_' + cleanOnlineId,
    onlineId: cleanOnlineId,
    url_id: cleanOnlineId,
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

