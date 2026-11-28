/* 小芸音乐真实评论区：拉取、缓存与抽屉渲染
   接口结论实测存档（zcode-sandbox/netease-comment-api/工作记录.md）：
   - 裸 GET 通道 https://music.163.com/api/v1/resource/comments/{threadId}?limit=&offset= 匿名可用，
     无需任何自定义请求头与加密；匿名翻页上限 offset<=1000
   - threadId 规则：歌曲 R_SO_4_{id}，歌单 A_PL_0_{id}，专辑 R_AL_3_{id}
   - 响应：{ code, total, more, hotComments[], comments[] }
     单条含 commentId / content / timeStr / likedCount / user{nickname,avatarUrl} / ipLocation.location / beReplied[]
   - 无 CORS 头：Android 端走 universalFetch 原生桥直连；网页端浏览器 fetch 会被拦，
     失败时自动降级为预览样例评论（与真实评论同一渲染管线），方便在浏览器中调整 UI */

const COMMENT_LS_CACHE_KEY = 'lingxi_netease_comments_v1';
const COMMENT_LS_IDMAP_KEY = 'lingxi_netease_id_map_v1';
const COMMENT_CACHE_TTL = 30 * 60 * 1000;
const COMMENT_PAGE_SIZE = 20;
const COMMENT_IDMAP_CAP = 200;

const commentState = {
  seq: 0,
  threadId: '',
  songKey: '',
  targetSong: null,
  total: 0,
  more: false,
  sortMode: 'hot',
  hotList: [],
  latestList: [],
  loadedCommentIds: new Set(),
  rawLatestFetched: 0,
  loadingMore: false
};

function lsReadJsonComment(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : {};
  } catch (e) { return {}; }
}

function lsWriteJsonComment(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
}

function normalizeNeteaseThreadId(id) {
  const s = String(id || '');
  return s.includes('_') ? s : 'R_SO_4_' + s;
}

function getCommentPlayingSong() {
  if (typeof currentPlaybackQueue !== 'undefined' && currentPlaybackQueue && currentPlaybackQueue[currentIndex]) {
    return currentPlaybackQueue[currentIndex];
  }
  if (typeof currentSong !== 'undefined' && currentSong) return currentSong;
  return null;
}

/* 定位当前歌曲对应的小芸音乐歌曲 id：小芸音乐源直接用 onlineId，其余源按标题歌手反查并长期缓存映射 */
async function resolveNeteaseSongIdForComment(song) {
  if (!song) return null;
  const src = String(song.source || 'netease').toLowerCase();
  if ((src === 'netease' || src === '') && song.onlineId) return String(song.onlineId);

  const cleanTitle = (typeof formatCleanTitle === 'function') ? formatCleanTitle(song.title || '') : (song.title || '');
  const cleanArtist = (typeof formatCleanArtist === 'function') ? formatCleanArtist(song.artist || '') : (song.artist || '');
  if (!cleanTitle) return null;
  const sig = `${cleanTitle.trim().toLowerCase()}|${(cleanArtist || '').trim().toLowerCase()}`;

  const idMap = lsReadJsonComment(COMMENT_LS_IDMAP_KEY);
  if (idMap[sig]) return idMap[sig];

  try {
    if (typeof currentApiBase === 'undefined') return null;
    const q = encodeURIComponent(`${cleanTitle} ${cleanArtist}`.trim());
    const res = await universalFetch(`${currentApiBase}?types=search&source=netease&name=${q}&count=1&pages=1`, { timeout: 6000 });
    if (res && res.ok) {
      const arr = await res.json();
      if (Array.isArray(arr) && arr.length > 0) {
        const nid = String(arr[0].id || arr[0].url_id || '');
        if (nid && /^\d+$/.test(nid)) {
          const keys = Object.keys(idMap);
          if (keys.length >= COMMENT_IDMAP_CAP) {
            for (let i = 0; i < keys.length - COMMENT_IDMAP_CAP + 1; i++) delete idMap[keys[i]];
          }
          idMap[sig] = nid;
          lsWriteJsonComment(COMMENT_LS_IDMAP_KEY, idMap);
          return nid;
        }
      }
    }
  } catch (e) {}
  return null;
}

async function fetchNeteaseCommentPage(threadId, offset) {
  const url = `https://music.163.com/api/v1/resource/comments/${threadId}?limit=${COMMENT_PAGE_SIZE}&offset=${offset}`;
  let lastErr = null;
  /* 移动网络下小芸音乐偶发超时/405 频控，单次失败不再直接报错，退避后重试一次 */
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await universalFetch(url, { timeout: 12000 });
      if (!res || !res.ok) {
        const code = res ? res.status : 0;
        throw new Error(code === 405 ? '请求过于频繁' : ('网络异常' + (code ? ' ' + code : '')));
      }
      const data = JSON.parse(await res.text());
      if (!data || data.code !== 200) throw new Error('接口返回 ' + (data ? data.code : '空'));
      return data;
    } catch (e) {
      lastErr = e;
      if (attempt === 0) await new Promise(r => setTimeout(r, 450));
    }
  }
  throw lastErr || new Error('网络异常');
}

/* 网页端跨域受限时的预览样例（调 UI 用），结构与真实接口一致，走同一渲染管线 */
function buildCommentDemoData() {
  return {
    total: 32187,
    more: false,
    hotComments: [
      { commentId: 903, content: '夏至三十八年，长风穿过旧时廊檐。每当旋律响起，便像在故人信笺上落下一滴温热墨痕。', timeStr: '2024-05-18', likedCount: 16321, user: { nickname: '云村听风客' }, ipLocation: { location: '广东' }, beReplied: [{ user: { nickname: '墨雨听荷' }, content: '字字入心，信笺上的墨香仿佛犹在。' }] },
      { commentId: 901, content: '高中晚自习戴着单只耳机听这首歌的人，如今也在人海浮沉里成了独当一面的人了吧。', timeStr: '2024-06-02', likedCount: 8520, user: { nickname: '南城微凉' }, ipLocation: { location: '浙江' }, beReplied: [{ user: { nickname: '清池落雨' }, content: '青春在旋律里永不落幕。' }] },
      { commentId: 902, content: '这首歌的声线有种宿命感，一曲入魂，十年如梦。', timeStr: '2024-07-15', likedCount: 3429, user: { nickname: '山河远阔' }, ipLocation: { location: '四川' }, beReplied: [] }
    ],
    comments: [
      { commentId: 801, content: '每次听这首前奏眼眶就有点酸，有些旋律一响，整个人就被拉回十年前的那个夏天。', timeStr: '昨天 21:40', likedCount: 524, user: { nickname: '拾光漫步' }, ipLocation: { location: '江苏' }, beReplied: [{ user: { nickname: '晚风知意' }, content: '前奏一起，整个青春都在眼前掠过。' }] },
      { commentId: 802, content: '好音乐总能跨越时光，即使过了很久再听依然直击心房。', timeStr: '3天前', likedCount: 182, user: { nickname: '夜航星河' }, ipLocation: { location: '湖北' }, beReplied: [] }
    ]
  };
}

function formatNeteaseCount(n) {
  const num = Number(n) || 0;
  if (num >= 100000000) {
    const v = (num / 100000000).toFixed(1);
    return v.replace(/\.0$/, '') + '亿';
  }
  if (num >= 10000) {
    const v = (num / 10000).toFixed(1);
    return v.replace(/\.0$/, '') + 'w';
  }
  return String(num);
}

function escapeCommentHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function formatCommentContent(s) {
  return escapeCommentHtml(s).replace(/\r\n|\n|\r/g, '<br>');
}

function formatCommentTimeAndIp(timeStr, ipLoc) {
  const parts = [];
  if (timeStr) {
    parts.push(String(timeStr).replace(/[\u00b7\/]/g, '-').trim());
  }
  if (ipLoc) {
    const loc = String(ipLoc).replace(/^IP\s*/i, '').trim();
    if (loc) parts.push(loc);
  }
  return parts.join('   ');
}

const userLikedCommentIds = new Set();
function toggleCommentLike(commentId, btnEl, event) {
  if (event) event.stopPropagation();
  const cId = String(commentId || '');
  if (!cId) return;
  const countEl = btnEl ? btnEl.querySelector('.like-count') : null;
  const svgEl = btnEl ? btnEl.querySelector('.thumb-icon') : null;
  const isLiked = userLikedCommentIds.has(cId);
  let curCount = countEl ? (parseInt(countEl.getAttribute('data-raw-count')) || 0) : 0;

  if (isLiked) {
    userLikedCommentIds.delete(cId);
    if (btnEl) {
      btnEl.classList.remove('is-liked');
      if (typeof cancelHeartLikeAnim === 'function') cancelHeartLikeAnim(btnEl);
    }
    if (svgEl) svgEl.setAttribute('fill', 'none');
    curCount = Math.max(0, curCount - 1);
  } else {
    userLikedCommentIds.add(cId);
    if (btnEl) {
      btnEl.classList.add('is-liked');
      if (typeof triggerHeartLikeAnim === 'function') {
        triggerHeartLikeAnim(btnEl, {
          mode: 'clone',
          small: true,
          color: '#C6613F',
          sparks: ['#C6613F', '#E2A472', '#D97757']
        });
      }
    }
    if (svgEl) svgEl.setAttribute('fill', 'currentColor');
    curCount += 1;
  }
  if (countEl) {
    countEl.setAttribute('data-raw-count', curCount);
    countEl.textContent = curCount > 0 ? formatNeteaseCount(curCount) : '';
  }

  /* 登录小芸音乐后，点赞同步到云端；失败则回滚本地状态，避免出现「看起来赞了其实没赞」 */
  const nowLiked = userLikedCommentIds.has(cId);
  if (/^\d+$/.test(cId)
      && typeof syncNeteaseCommentLike === 'function'
      && typeof isNeteaseAccountLoggedIn === 'function'
      && isNeteaseAccountLoggedIn()) {
    const snapshotCount = curCount;
    syncNeteaseCommentLike(cId, nowLiked).then(function (ok) {
      if (ok) return;
      if (nowLiked) userLikedCommentIds.delete(cId);
      else userLikedCommentIds.add(cId);
      if (btnEl) {
        btnEl.classList.toggle('is-liked', !nowLiked);
        const rollbackSvg = btnEl.querySelector('.thumb-icon');
        if (rollbackSvg) rollbackSvg.setAttribute('fill', !nowLiked ? 'currentColor' : 'none');
      }
      if (countEl) {
        const back = Math.max(0, snapshotCount + (nowLiked ? -1 : 1));
        countEl.setAttribute('data-raw-count', back);
        countEl.textContent = back > 0 ? formatNeteaseCount(back) : '';
      }
    });
  }
}

const HHZNX_PRESET_AVATARS = ['data:image/webp;base64,UklGRoIZAABXRUJQVlA4IHYZAADQTgCdASp4AHgAPkkciUQioaEafDbkKASEsoBg4hgWMm70os/PqK3CnOj6dHvOvkzYLZvR+6+B/418u/hfy0/vfse/1veL6J8wv5H9v/z/92/cr++/N/9671/iH/dfbT8gX5X/PP8/+YP5kfVF9F2Qdkf+b6gvtP9X/2P+B/eb/U+jz/o+g/1y/4fuAfy3+df7D1R/0vhT/cv9T+znwBfzz+3/9H/D+7T/V/+7/Sf6H0y/Sn/o/0XwD/zb+yf8f/Cf5P/3/5L5y///7i/3L///uvfsb/8V/qzpvWuuY66J/kWO7NMJBj5pzj6cp08PpvOaN2CFCO5g3ZDSGFXMgEtsmOiBlZtcc8jniUNcN/oOismBydIkcOBKYrgUpUVeWEg89o+dJN401KLO0eIfy2v4mRP2QgB4m/g0NhCWNMxRk7XclK4MiAK7S4JjQmZPkg0x4phfIhGdYVgb1Qw8bd81r2L9AzYN3LnGMO/efGKBT/UKngxy3HDuPoINdSv9r8lTCauYVbaFED9z9YfBYYVfaqRkhi1Aq7bo/3hIX866gltpVlEZfQ42PBWtAvYGiLrSsnRK4o6d9Df+Wv81c/63yd7JQXXyCN3SmwU7A6eIfJCDhMHQCYbibX2x6UlnTYnGBEhm6zWboELxtRRWS7jTKzOuH4s7VIMJuxNYSMkqqgkuoJkbAPp0dhIB5E0KivHgtYVUJSXXCgyJLmS6X5XFoUXskr4GlIyFu6UZAczQPnAfu6a3J73wpy+cmujV1PUlom3PQZvtNZKDzaJ/+qDdsC397ZTMYwtPY1G4GD92rkmK4QEC+W74SMdZC9U93C8K3/bW+PWeWdIKvPG4kEAA/v/7oKz9lRHN/V0bJt/f9oJhqLIRCd9AIHUb7EztroY7P1ceCPIVIzwmX8pbKJYVecMigqpGZLXxCKmNmFEi7lVZZ+7G6AEg66K1bCLKIJOxx/KS+WAKP00Q4OQeJbSeIFfnd3Y9FkMcyL5ME1QJ0zOdp9e88wgyfADtXMjz/DBNWthlofM7xoV1bmum0Zfb1G/9pZtbF8Y3skQ6T4asDCYd+l5YB6EfePEUrod+kL9Ko6JkIdDUwx3P0bN7Al7Ijkic2PZwsLjj15W8TW8gerWxwD+YMFFvW5Hl7wcVfSQBCwX8C0oPn8fF5rkH2WFqWB2a8mw37kMq1MkI63vyi/sC1bxyLnfxleh74sg+TlrLBHgMgwN5IKAug//Hnly4dpSYZqpG86bnIFZL20oFOZiNcgmPqb0AxDL1qV8k/V3BYQcOWDoHcFgflzozaRGRp/lQcAQRUD69/zYFC6LaPp6bK4KJI1jadiR+dZEHmesQnb43CxbfkEQFywRIHieIqxolO5zIiG5H2GjE986WgULAFM9l57VOqz8knXxyDXnFgQH9XiKGnfFha09xHXoMhuAm6hYw1sa3pn+ke5rJhqYzqg2/kNbawcuAGn+cK9EOV1rVM3Qpi8BPy73UYRTz5m8G1mk1MXQHmXBY/jkgmYnf19y5dCC+yQvhZYREfLFRxq45+/uRwQ90ZfcL20QBtko+4SKMPZ8+psnVssqdU+4EprjkKu2D2ck3SWPCmXrA2P08Ijlz/Maq224bc8E+N7hfFtOdmTsVTMomMeg/FKBT8UtvfR+IFfNWG5FeV6I/QK4b2y3+ok9KehNwvVS1小秋GGAwaLL3MjOXCgRJwP5C8nJMcoffH1Dr44KyVb1wdblzhNXZ8YI/Nnq8IPC33ofQzNaCHeayS2+/yFxnFVnYggI5M4D7BVm4ov7aIwKofYzkq1SkMFvBN7LWL4kjI2Dxoj96O4C0Ju5DeBQuTc77gtut4LQR0WFYmZRNix/1joLlegj+qZrYI2rLj8quUswAvin6OnsXjXhX2gVqCydslO2exE/5+Uz0CQ+vKYcKByzqcs/ss7pUVHrG393lRFuV+w024PwZdYFIC5mf9y4UhFkaP6zixsMhOZgkLliuqxl/wk27L/+EwkxJpmhIOfww7Yf5joEPidr7r4ECaP/mg0zzKleC+GWE8MMwY0o7xGX0687CLzKBEbbykG6QLzviButM4npElXTFN8op5f5qmlzTvJ0PXMydO2ZE6wW2h+NuWeMUC4wXTv86dv5CZeAoBiPWy045JzTYLI4jCv9APCEosY/bRjaI+J9Cm4kuLwPy+e3iwwskkA1+Rvw93ybaVn6LCfaPPGFZ8K97/ZkxePixqiWpTwj7MJoIpLRViC1+too7HWaa+NJlzQVfqhTHRoCyTztT4FgXxeH+5LWyXQnWrCzIr9ojBPRzVUR+u/UH88H6UGj+NJUaa+jXzcYzIsUu4oXn9rjUi8eCz20wHcI7Pb8h2P6dvSgbhxCrnGL0/YkNcRRIveStavzZju7Lr4goZjHH3mraLbuA6wWwG7yFt+M4G+TWhDUd0UDdx0ZRFOug6MDnUIT6JKIhBfdffAIjTSxOyhP4EZWrA7AtLpzRgtSF5YloS8BKtj+8Ghmf5QxrZi21WkpezolwtxotBePRKSHgWvCouUDReOhKT9KvJB2QB2M1iFmnyi/oL3/pgRpTuU7o1O+eDvL/T82oDyy/wRtbk/6kMGMTZ2lbbJQ1VRTx7qNPlGAgvr0Hf2wUH1iEsoZ1QrCrgNTUVlg5/TMvKKBOKL6JVGm558+mukbj5vdTdkXuybRm+DDPcntL4ChS8Gb3dzHQwHtWy0isCl4MAJbBwcjUYaaxa2t4b5SSLMCXkZT0F/kVNt5rADMerqaFzL20CXl2pRVH33NX0Ok3BaK24etGSIEFF62vQ7LwUNt0dMAi5lnDym5kNX0mLhlK/VWrNBvycC1aKUPk/3ZynTMVzGf0IWsOmJoiavAk8WKFR7M1r3V/PPWhUq79i2BkSVdiAbku8dz4Hl3OjiircU+8O0ZAMjHZy+AD6ku+sf3W6saqO5P7EuyMH0RmfsUSz58dKV5lVX//HLeLDOP8925nsD6S/9w6F/adwTfqhnfPpOnPoAAQ40W+bmc1wlOd/Hg77kjlujPJbIkBTjX3Lzx0cQ8DvMbZuE5qVH2fj6mnvcY/UpmGU3jVO/uRbr1paR2gsz1ERI7rinTufzJi719XTAqNL5xVid/bgLtEPFuv5DL/Fm0IkTrYpFVIFhy8K8zrnRIgpi+i7gWWPHLcylC3YwmX762/dEh1TIRysHG5OcLl1sO+4ltoFnG1u+xIlJGG2XTWW7/bR+qKrfmcU8Yp+Tx36WkPnSKp6qBSIoeew6d9oS1rgOFhmntjQvyxG/KR/QWhf0qqvVQcMnxRbDtqIXohIYaxEMsywuuhjoMT5DLn+IZd11cN3N7GRqfKYzRhcP0vP27motR8fxsNPb5nwlf8X/3zGPRQyWV8yuHqVPFk0P53+icq1AqtSiJ025/nTiXye8bYIZ7GiXEzP/ylYn7fxo2Wp/L1LnGWBe0lu9kSrbjIANN2/F0vlBIRjefZmoQdoyP9eAE0Fsd2Em23d4Ufb+qXlaLl6KMxSR/1YIEYLXYACdmo1Jh3+F35bhFN6VE+z9pFKmqTEFYDYBCzrbIIkau+JvcYjQ+MVGMhs45KL9ZTpx6vf0GCvPApAwp3l5pzXTv3+I430t2ko0TqngwaooFsTZG8jXe1wwdXV86IlPohVy166+R/K8DG678h2yAsyTkEHw0bFSY5LZ1K+iQGZGqxUv/fMEvBb9CKihysC5SZQ3qPymeQLXr5dEANX8NbkvoKJ41ImLcyeY2JbUd3cS/g/39HoYSYzBpa6nFw7DZEVsHodHWP68P/7m02108au7gpMSoRBH+QYNFG9wmXv4TfQId1mq7vzo4wJwBsWBCdLlgaj+6PkEfG5yAJWPYvPmyWTsJI388BwNtT2tBr6Eccx0kMy3XeR9oCJG4lXGoXObxhu9juqu066avBZNLhnYEqBreUhiBDa6WzJyD4m+3Z+uNPdoLnB7/9CAZXlWzu1905BX9tW9U6B3CAp0M1o+y4cN5Ibqf8S4ZEnQjxqIEqpEvtwf63r2OMM4zmgHmK6HmUI7oNGnpu06C++bbC2L9mUFC6n7DBzpLpplmRrE8Fxm5ypl9U+Fc912wXeyf4RAnDolJZfoVsP9HTAj6wvAYHDpgPl/Ljq7ZHfFOCbj60/niHfJw1rsBSD5uRB1MqX43LwKH6ljTEnwH8hbpEBvDXVZ0cajybFAkQIyNuHQN0tx0F56Vw6EAfjwA9o9UO5ns7ZtsjAiM2T84Err+rvn4a5ub/QJkiHjbI6oqgIhdbE3NHXdVB7jnEt2WAGIPQL4Lx4E7weiWrn3E7fnctacie+XK3F91gi9nWg9uY2odv8sn2q3Nfa1orccyjPU1fzvLJY3HtTuoERQNrIph7JAWWzpun3M9HLDGORnWFiLIr7doD2Zof2yypfeEOwpu5e72YTt0gkZdOyQ5vY93flJidwhndUaeIAwDo6J7zd2fn5QeRbk7ogQtJfX4RB2v+IobqzptBQewGhIJENIFipaJMLPsU3EQthw7bWXvhEFKYd/XdXHSeI3rcHmlMdpwrtaeYe738uRidAm8MpIvIJudjyjrym7tK4Z5vPM7f+T8Sdkow6Cy9ZCP4XXly9VC3IfMYg/wb0pJoXBTO6R2xL2dZhthht3l+61PNOiVXgyV6S+tUiq9nFIPuTnRRMGCWempCHqjwDJb4dJWalv8Clfeg/kBWtazh6cOqYKfSZ5rYIOSin0eBvPoV+hmhYPmNlKQDeH08AuD+XJav6G6S7IY2IMXgCHXihpWomkhUS2wSeQrceKMoBFJvwtQZPll4VUym6vRxrVpp9W2u6+N/74h/Y+i3DcZHOFxYjw81ap3+/nUexAsXVIODluL1hgqXjmBhjO782+Gw29gg2R1+n1x9f39zWKCrYIbljXhHyRz6i+x4BvJf6/aefvtwtdO7qQuC5lHkqDMvGPegTmwvArtFqlw2Vfz4ZaSmxP10P55d/GrumYAERjwH5+5UjChFHHiAN7UOn0L4tPFg8MQwTr/Zgs0wFcrKyaSyOCNHoMkxpRH/SLr9c/wJicRlrwcer5X/RRCrZfBHp4PNKfNinGEXxYQG77lZsJ5t0OwROmBPca21/ggnYkT3fTIeXtlQogPy1oeUs/IaXFelVJR4hlLbA4Qj+ghAI+9+JdDQlUilx+/R4aMYizZm9uv/6WNiPBqU2Q/SiUh67Q/QYrgYcEdIFuRHKb8z9A3xv4y+QgNKTJr6LFkJw9ssxQZwNW5HaGaQosKhT6Zu/XkRb7l47ADijUXXD20ntfwMeKy9ueQ71s6c0nwbwIvS1OjhQ7cRw/UT8+vYa12lXL+REcEgDrphVl1qegqunki0fqvr6SZEWvcPt9fIyolhWKqljKBqPizl0Wc2lxRJ5lZZ/qO8mLtAvD1ova2Q987ceUhPyVP1EI1WLNi6gFiAsDjZzzXdiKJuRx+7krdOiaBpUU/LxS3cl53LxG+fOyomFQVT/ye+LYTTVxxiB95bU1joLLjtPnMx+i8jCWUr+Zwts1t2Gz+qsLXwpvLhaMaa0sQcCGeitv+J42XiI129ITnPpuzC8ZlczjMXXHKV+7qpQj4XVeETUZ4/81vRjDjuwrlH5lIKcQvvrzavIJsuwsKjM3tAVFUoXLCggqtRgn22Nii9fgn1R4Rb8ubjHluaDP6Xys28fRvpS7S4nXf3cj2lXiLJpesVmPauqF+wcEuGYXoH9ipJwXbMovcHqt0kZ0ol7vhlwnvyTodCWbeBBnhT7fxsIwOFPvHugFaiMHmENZ5RdYxoN29KkBfBB6/mqq6kPNIeLZcY1rFAZnz3zTWYQx6XTEfgUrl+oG2BhVod8HFZbbYFfTXpe8MqJw3NH+hu+Or7Xg/EkVbKGUy8PvHuUTs4NT/WAL9jJTerVd+JaDeA/16txG83bVd+LWfDWOuqubc18xBGvl8On1ltOFD1Y8gBB9Uos1kC2QBqHiYn0qpghkfi2du0qfebslVTcEpLP0O25cF/ysfmUM3mNM3R/S1XWBBvTep+TUsVhkY5uqZHjJCKQvPhV0lP1YjO6IX2xuGNbCxwcCETlAtgmWs8yPmZmKIslBYeEr4mTgJqVBCUKh0ThlvCV6+uKr+VeR3Io+nzBz3R9pn1loyxxU2XTVYIb+e1/jWxXv/2G9b2+n0ikWsesUQixgdMTP4+IjgyfWftKxbv8NBmwOdFznp9cMhUiy5BsKZGx/FxgC7mi2I4l9eVAqKcZ80irPp3MGa22Up3DJxy7n6dt4y2UTJgCOtY5VevtPB3jQ4gRgYc+h19K84S2iP2pLW8xKxdw6DUjMn+ecMJnjAM5gtlx8Th1Hukv+JK8zv4fWjSVC96F46SHCmGo8+gtfxYizTjm0UAH7RTnn8q3INnX09M0IGbT2FfLlqJfB1tzYx1LamK09LM9X6K/CR55glJxXoQO4iJXabamZgjdJ+QNCMchpv7EpdUbYWcdwwWe0caJgI9zBYxW1vqLJ+9Ql2MjQcPY8SSc0Cv+VB4kMfI7u74R/uuBX2oXZdm+TsfcDasS29mst7BdcHO79wQe3sGNBxHrc6Fcz67De6ZD3x7tH+58jC/yqrEUOH06AfHZdb3ap7BFadRT+dHw/HUp/Z8ahP+ptY1a43zFIspue0ytR+sLt3/khZUNw2jxhrW2RaThtrMz4rQ6M3P+VcdKI54ZMUxmhMW+smpnl/MCFQ/bjeNCtsGPJokbp4h4la+sdQk+a+niqUD6regwPQGeNo/Nr603BgrdQB9p2r3lgHSGh1R8+ZczBulq0oVzZf/p6c9xWY88jw1Ipom45lEyG+iraAVdYfp2hj07AHgEx+To2bSe8Osp6A6Ysgq8oOUkEIIDH3cjo/C0jxQjlh9GSB8ArUotFj7Y23GC2FrtwlH8qwnzlFqIonaqKXi4iRfL9IjP4e+qnY7syRJPwn/nu5qddlFweOLBMDgEuaY+sA5/+q/IEXFtDwEd4NN8opeXWE89bpTFHc+UiJoVq7cOjRVvZSLye2u9jhBa/VJE+JDItUtAr9fFqKPZkHI9vhYwYRl5Zt5igboytHqvZ2fRErW+84Rp7KlY+klO+eKpamaXpiypB1E4JHlEGEkEqgN0C40K24f2c8Tr3xnNo1nGt2G+2bTTVPkZQNaWXCvYdSLeSSfONoKjbnYvlgSL/7vMz9uQyosbacKBWSmMS852VvSF8umph/yt8rTSS3nfS47qt2jiPP4nfs1ehFPEqe50LiUgqq8LzDQj4VeaYcOS4ssabRXiqmvWoN8xWSbr25wfmmdXIx1GiVOPZD2B1urqB0mW+Bv6xLh6XNg/hIXKlLg7IbVMd9uZLJ4IKXgbw222C/xdtsJ5PjBZBiRq5R3VudQ+vBLPpQlIIVbGSXgq7VzeAMFfMNgxyweJ81CMR8INUjjPNGAABC8CvScVZwaedgWp37G9w1U6rvAfQsjT/5z3WM4BYPD3PpfmnFpXOcPmjTCRU6ilPPndGCw/Vr1CA1F8d5LOf8641nWQ207B7JjVRZsrqYDopSevFXunePRNbqkdpu6iyWyUkkukUKzgF2OFxVaVCuphMGd6XfOPPvIp5YzusJBZ06dzHSp69MEo4HH/JfxJY86aDQ2bD1/uIYW9asrIuHZgHt9Ey5Y78E/LCuHsaOePjU+26JycIocMZLxp73sBq33Ig8ZpHL4y1XW+qedF6tLRpdVJiz7/rqDLchGqWSA0LxJ1pqdvHnS+GzSJTCiQYi+lsuV9MZKRFrkF9CwzaYqyPOl9QaSAm4JhX8kZ4B4kInz1m9tkdJeYw8Eadume2LtAXooPgIryuk7KZ2cjes+zpUNtHVzAuROFyxI3FnonE7PGW9kKMHHIMA5e2dqx+uifkJwa3uEiySeabsj06/J51nnJZLLs9XTHePc6dcoIXWQ+kGGLtI7o+c6W9qf+1lVur27aIBe1joEZGdPlVBXnkV/tDa6lYHPjJkW1z0Vv7scgrZdLU07bmtGPKsE52i01u7ZVxyu7UXAMwpP4fvENAWa1BkkgRZgScX+DWEWKuxn5QhXmyJfDIViBxLmmCOYyoyOBA4Nw0xy9kZp/uH+j9NfQoiRC4tYnjmc02ubsgHUpvlkm7F9nVZ08bUOu5hlbLfp7wtXnjmTbNOF6lX5TCF9AFAL2ZWHq6hNno/6fMQFbT2WZCO2Du9oAAI9MbBLoiuYmUOqelU7jmBEIGJ3RGXZGTAhrC5idMbtLeGiM9wcmFq1ICmuk1bpXMP64wtG7g4aznz2dEdBxEk5XTVbRaY1n6Fj/zaHEytlqnJOPSOVIKwxy3IFiQcbeodmZlPCpAcGnN/GoTNj0Iz5BzhR4N/ffe3WmldMyIcdue/KkzijU5eogmRg/FOxJjTMUhkOG5VAqP5rJV2yTOHpbUT/7qhZa2acR0k/L6MOaQehITyAdljOhiz7lpKZ+BM9rpoPdwu2202wM34DZGZQY2tRWsoIKs3ZPqOB9sxualSUNWDm1S5unahIU2h1zZ8K6FLKBHBsvCeoCyarSbZ2fpvnitj7Sd/HBpeo0Ys/pg7fAqwoHwtY20C/2moEWGwxf/HT/W9YLRtjQOSAYn8A7rwjY8cAE+l3QYABPjKj+IVI71U7XM3s6P+i/SFTUiBKNMmyof//BrI8H/iLV8fDAugTjNZePkcFpRP8ISl7j9wJxCGfoBNkAOWD4AAA==', 'data:image/webp;base64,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小秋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小秋UmWuTFyujO7fxqlGR1cAYau84aKHJtr9BX6rSCoHozrRs1LyH69uvsv1RjAQuDnLQT2GXY1CtfBRBviENy+61R0rWKY1Oo0ziEg8Bw+jFhVEgnT9k3IImopGLjV89jvvxqKDevKRW0l+lyzPYAZ+obt8oUezAg40b9BHcpRKowd8Ywdx5JATTmF2qC1ogyGdHTlwy7f2KxjpZloCNrI/O+NvE6Kp3a+hugnlO89/My+JXLMcNvd6LH5ORzPJz96PG/F1SiKnInaGfSyZvra+tJ0zV77pla43fUxabCG6s0r/ZqRZ2mPs/KyoxvvG4pKtOayIuWxo46DxyhZvRvsx01Tb+7wPBLTgoehViSJuuFC8UvUdiccyUnfWA2wuiIJvfqLkDSoNPCtuQEmHCl0/12dypp0xOfR2IOX5sklx9c+V5TC++VMtojBB74cbjmdHzHKK9f8A+O8IwyPeJhJHKzQ6CCpleyPXXJgQw7N3NYzKXq4wXAvCqdvwLe1cTDgUKLt2seXYjsOugSPioBv7cxDRGXCyc2QqgJwr232d9H/c5GU86hIyLdtheVvf3O91s0M0VYuNfMy0tTAWoft3qm7GQZYZ5SvJl2o2hWnEVb6NRSlnJSSRBEhU+EwdBRqaat7d/xU0QP5VbNpp9lF6QjvmhNOkMtNxMLHqHFynU9tAxow3RvAFqHwBbgvq5Nf63gVdms4AAA', 'data:image/webp;base64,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小秋5Rx+frweSXFhPViVPzzd0kg7Yw03peGmSELFvGplyIHYBaxbaQ1FB3jrnx+p10OBD1YmcHfdUjHys3aMxJlR61J5nyrrGAK6ISLJE5JVdn/AgjaZgjisIVxOPn0sMzrf0x2FokOaWzWvNggvWVXdhlGfR+6zsVoSHDTly5uAz+LkYT0p6QNL9RAVpLBIRT8egzFa3bYKy+aB8KYb3emSIXB3rjrDPXLFb2lSsiUvKeSSIeIXkuqPpJu3Ryuh15H7oBxvDqT72osX+jQyZq+PYUDgh+SQ7rjZgc9gHrFTTY63037zL9+F04d3QD9Q8E3ad5JQx0SS/ZYSG8reC892P9T6eETyZ6JbiiVNXWdoLzcdIB7pzdtaWrzKZKm6ClmbP9SOGrAZTRADmP/A7y/kySQdK372jJeOWIhiVzNEfLJhzqLMaqW+mkWOIL9ugHxn9/iECD8E0bftmwt+ZOjbWHdWcwbTFvrae9vaKp1bvmqg73GXQcEN/ybqamm90ZjvJBtwX6211IsiTaVC3sOv5GFCIXtQqVBASeDgZGrg1QN9qVt4COUEGnXmZLKKhSNPlvcPYQnUjoMuojsMYRf1pSeQfanyJvCJo7S6Liy7jNCMpL6nrqvcAnGf9Che2BMCjvn5ZSrBluJjIr0PGkTSMnbaZ3RSPB+PR49rw1tboRHZ5gdAhcL8IUzCTF0pqG6KyIdX34hDyXfKxGCn4lC48WfZf9VgvkFmFAhXv7x0QlluN8b1Lzr5zuRGIpeG24Z3AaxETqOynux9PWZ8fw/8irbBuAwAAA', 'data:image/webp;base64,UklGRsoUAABXRUJQVlA4IL4UAADQRQCdASp4AHgAPk0eikQioaEZPMY4KATEsoBheB82hqi85gJr7x8b08bhDncvS7/kd9y9DnpaK6k/IeB/ix9lfuH7of3f2ysSfV9qEfK/w5/F/v/oT33/GHUF9jbwba7/qf2n2CPdf7V/1fDu1L/C3sAfrT6Yd8z6X7AX6I9Ev/08tH1V/8v9l8BH8+/vvWc/eX2aP29c8HINmKy7//vELVPVaASetbo0jIbfZsYziC6UZKAW2RzTY/um7P+uCLwtGzOhbpL291QF2Xz7k1zOABfZvg057N8ME5Au98o60o/t4AVibiPRYhyAO5G3xO/firIG8YCWS6xFzRSYaFBTe6cjRyMkkuzQZuYpGYN7skKw8eWYSUxc2mSldHZ3ln8QaovSaWwVVU6vjB9kDH7qeHz3D71+ELwQlpSYHKm0bRW7A2MiVLMnLQgEMi9Q6BwyOs8mQp+Fa7X4/nkwVJ7HDFkotcBPuiInKbBvu/v2qIjObkOiBDIN3AdVvi5lrAF0RTa2fle1hvimGFD/IXtZJ//bnS3RyTfo0C8JCVQSBbGv7plQ0aJbsKl9KRSOtrAGR0Y0bZw+C9ht9ELMPgPnr6wNX/rSSH09YUmzGljdRLmsynTBbj9+2aUTdGQu3AXXC9NgboBPOP3bX/MaQ4k40vw8/L2kuz6zAm9HTxwh9IEo1PQ4TjuSLLa8z7fhNFdBJs4pFxK12fR5Pk8ueiAyZPdBXNgvMHXDdt7U4hwHLOtYi/yhi4AA/v70frHA/ZRmNj8y3wWy6xG2IezNyEutuBPgNCp1plMJmQk0IoOAv2Lp6Ik/0iV717cbG/KMJahyt6NIek1Uz4KH38XDzew03nAGN7VYGo9Jf35LZeT/M6yj3NNuCyL1C5wlkt7bej4Cs4SZEkt1x6lCZmKQJ3r397YeO4G3o/hRv5l8X/OJTQAe/dEBwFKNDA8G39FXVVeXnfi7j1H58mIzilsep4BNwOXHxbhiWIE1QvJgqH2OWEs8L14rjMO2P2oCh1hZSzAPh+kH1anyMtfFf4rAV1R6NGlVFM6fPQ0y1kElBdugYndYAdZWgw/u0Um8YbsQxng6VzPTj8tUEgoRncI8VEP7yotZgEUKiarrbXMDstYKeBoBZRBi5e8VVpjfPEKzqf7nW18W83TcYN9R8qKtkU71RSqQLPIDvd3TXiuopd+wgAQky5MyV+5x0r/xLLHEFeizrnwzlx5svL3rWtP1L3GAmZP6nk8kSvNiCJTUBmqF27bUwNtHY/AX5ClwhYjG8mEeIqNiJpZ66Ag2HupM7g3qn/hTOJZkIhSAiyzEXNexVlKXpF4WP1KzIDmPZU7M/gG/D/taClCumtpYufWmaoOdUVWRTD4c10NQMjFjhrdrs70QZ7e2yY1i2b5eK/8lplsyZv3DInXJubhYmIaRtraUa7YkPlGCvXPfkHl1G43c9yZ1NlRhYTJoI/DOGxX+O029X1Tkfnk2EcMMNx/bC8EoW5+mbdB/ueYWmYYJEU5jYwshuoGRSfgOUfytgh3RHgUeGZIa8EaKDGEmicwfXqLMppCY2I6ObSyxBjcrTyktoiXM8U6D9eWThsgRu5EUbEJPUB/HHXPhy0jUZHT4NvidPJ4werOg6eX5zP8fPi6x0/bJtNDxjaw8uvr1RsYoN6Yhi0pja/vX+doMoii4Nd0whrWNzto0小秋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小秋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', 'data:image/webp;base64,UklGRmAYAABXRUJQVlA4IFQYAACQTQCdASp4AHgAPk0eikQioaEZO3bMKATEswBYj20AF+V8zvknuXzXa7v8/8r1V/2fdb+Y/9w/WD/6Hq5/zXqAf4XqWvQW/bf1nP/l7LH97/7Xph+oB//8ZL/B+Bf4/8z/lPzR9VvDv1d6hHy372fv/8L6I96vwx/0/UI9ieCbs5tl/1P7GewR7o/fO/l1OPBXsAfrX6b/77w0fUvYC/Tf/h9VrPR9af/H3Cv1+/7vY69JkPdf3XJdl6Mz63ifnF67yqFtJD6T+TPNHfrb9b7HwbL7/55pVgH9SSvG00fkpok5b3odvIfTRLdsERLswBJFkEg0Z2K8ZnJWCfw2nNh0np50pTZ8+Fz+DxP4ulFwvtfD4knaP5TeyT91gf2+l4ZNyWROVb1wd2nQ7v/R3QV81TP00YPcaVg67TJURpVuD7eJHJbr4jF+Dx/87noDPmlDcEPeIxan0nD/PGyOBkLt/mVCZ6o3anxo6v7BJ8k5NiHmGXJQhSIAHwuVxCyNT1CuH7FynUxdmuVMis6pObRECnvmz3zkUBJ2/w4LZzbXqiRxht1gEUwPdE4IOdivg2nl8qtsz63pyTnkjw6rNN16vVwf5VXIGVbowg1aJSCtcjlfVwpgH33TfPsIlkBE8O/XoCKoLN+xp3lq2M0gBAnClLwYZoL0yJOkJEUa5+23BDZ7EHzDPs0zf94OLTarK4hQFhMuGQfW7iXRGdISH4cDkhC105nDCM+HcovR9dvXZWLrh9RF0wi3/xVEvSC1STHndENqCNu8TynT327+2LMtcfvUuve532sxO3ddWmuI13mpNGP+Qgt4nR/y6Dn6vDvhvbeKKAD+/TuS5ixPVijsFFqYHLe+hh0an/IvwdhFgvrn77KI8+YBlsH5BXLQy1p5NCnPQS69vhrDhYZbBQDHoKqRiGsZ/zTR4t87qSBvSAZEu5/QAjmZ19b1jcU7VDTm9K+NG6FmLoUD964Zgg1XMMjB1QbE97lU0YJwbbDxMSKm/e0DVZtaHt8Aq3pRJhGjKqjJ0dbQ3TKOZxPMAXlmsMaYnuUOWxQBJ6x7lgLNxPmX0etkKzHYKn2jp1I3SMj65yDA5LxYHAqSk1lzO5小秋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小秋V/txu5A/uKgiIUK/Zs08dXGlesL8V+FSTblebG/jKzCuTa62IVJpgqO9kqTKuaPwDUmVuzzRO0Tsy+BVpHUTgwgfwG+nEvmGvclqTIHZMIT4rsdAtjHTkXIYhOrfQ9iatFdtNNeztbht5pI9a2NaFqTASNUO+Wfx6xUAZ9XO03GvOTMFvgmfN96eGXnAu+bzhPiMXGrGNof4Rp0h+xd55fDuCnlt5cKrDpRDgW6pBmD8ysYZfy3J9/rKNXuzHdcxyja1o9Pjj8r0NA/06rv30CPBuJlumoTTxuxPuDXAd小秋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小秋QnvJM7GMG3qBuscAIBbDb23akuHYrV0aWiSebhLDAqLp33A/iA5xaMSTXlm7Tpcfjojiy9GRw9XWzIDS73u/H10FJS+vQt8pV7AjGnrNF/GmKh1FaqhWlI7O02UZpGjkNNmPZjYDAaXP小秋hVdWfLvnt88ptLkRIWPcG6lB+0ZjmHEiyvFRpL1HbBBh4/+vuLYvk/qP9aYBWiOJz/yokUYnhyCz3mqDesPBAyipDfwgYf9Zw8m7jPz6VnF+1P2Fuk6Sew9hN6PD5ORAlGhYepomrkuUEAr9ea3ZehAAjX3N4l119Zbd/8d1m6DGR5tNJ9cpEC+IA66y+kZ6q8vbcm/KkMgyHqv+nPUtqC2ifWY101b0WwScf+L6A0NOOmOQ4J1ZF8HodywwDFrU0lk5W3WXtWYIOQuUUJSridhXPwyez7ZNVrJNL0CMBZ4cy650aA/bsqQhGeIw2wy6XGRmS7R4HWu/NOHvTiOkipGe99SfvzLZQnDlr/JjCMZecG/mB30k2Q+1tYiTHy6FHtUYwuXrL2hWgpl+S6Gt/Jql/oSNyHX5vE/fBqmdLiimaI9lXvb9DjuqH6CpKOOiutyBnLcte4sSc20lvmUdVDpYmLE33WVC42Z4sIk1zTXzJXZZtPiR9Iai+EG/cQ91gRhQdMNDDP3ufya8xJx5Rn9rC3hCVsN1jVISnBb36mSLjmzvQpdYOF/bBk7m2FfD1uYRC/liL2x/3HOD/fvxvuvJhN0ZPN3Dz0s7m+L9dz/JaioFj77c60yLt3/PG2kFnZhRbe6n2s5mcNCJNN11+FNB/K3G+XcGnqSOPGI0VJiVIxda0nJEH03Fv3pPMdtamQ2eUIKWsrDcensNglwolKPT76BD7bptigUAxMHXhSbgSapZJ+YXD4ar+/bJ28GYPCGQqe/Bp4805mM6x+c/cAEk9TbvGERO/OR7Cv76JmGkP6JC0t41xuxQvHx4zAmiqjVSrmtbPrrjsp++KiC8zjO9/WyMdMfeHlRmmwSeXh7KsocHYeXVqdpvHOcbxbP3UgG65HvkMTXXE9bhAv1F7ZpR7BrlrC1qWpj0YrMdQiiMC9K/2ig4+qxiVIFZLKdzKwT3HFyhajT/t++dCzV7PE+53Zg0gzRQZ2ZtBXdFib4F3Jk9rodmTWUPVc0w8lfXYuJmWcBxFhUx1zuAgcDorqk+RxUP8bUV9phGpGMsrH0aXyILxLhzRyV3oRBj/IGYtCfZr7JnULVTmJ80oXY9kkyMkTkGGsYDHbWuWGOerJSZjBkb02ezQSQZ89nz72NMf2VGgRwqYNe5wqxgAAA=', 'data:image/webp;base64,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小秋1pQSQ59I2rdGI+j9mpV7ut5mRls1amyj8tJ00MWoGtHowTINyQEeYpTHcHskzwVBKxIjjNF/v50AjkGU000sWVQlFZAjPZ9TjEklV1eal7f5FsiIGzXoBDpeSlhr/mKoPaH9E9R/r/yTN6D8IAoRcVP2HeafwYjsHt+FNq55zZ8yyoM0g5DB454H0G/tTMZMOboYudxRWydZDhJBQ3nHYmP0v8oOuAwGUV896PZgJEA7vR8/2ndzvxXRWY4a0sXPjBIdNjJdQ54AuPXNN4eTBysorEcU4i4eYKeEr9530X/dMxmrWMKr9mS7o/Go8904dyFRfFpvicFmvzVuLlwnq7W1Kw09BvC84nL6Jk9VKJJytFBxuxH95ex5iR+gf0zUG17JpAVpmW5k3iNJM7Z47aM5DKs3SEEg9tt5gZO4i3Q0ReNwBYA3htbrWZ7+QurKhwIgonQr2b99jyKngH5iM/tIv1LDq5e+FVjYQkYFL7s5Qx3AcJAjFbrI72bB8slEQdCyj0AA6/PhaEmbXSr6zAotqol9ivIfsj+eKwjDpq2RlTBtqKiCNl3ikTzpafUz1Dryn9ophF1ZPbH9bkwcvPSCNKJeN0y8zLQVnjLaQds7ba8kPN57NCxx4VlD4fYzZb5k9fC3vK/3jIhBpTjQq/d1Fgw7ILOg9EGrNc/uf6z54bT+jDPxW6wg995b86tMT0NOTIsibozJdVbCp99j3Ez/E5Eb78rum/haKv5Ewdesz/3lgZbjzSzEH6ZvXL0v/NqNGWcGvMku0gYPVJF0ijPLY0QjUw8eo7a8yGu97zIqdF8bc+e73oK4MFI5e7eti3VI+2nnyle8b+Zr6I3qZtMWS2WILmqNyjkMmGz6wfrAFEIhWKfXWuZR6cg0novCgA6OwPQvwPeYzNx7v8sqP/5XNm7Pio/p1dyO/9hq9ilbsKATQ0zjvaLh4Cs1gUH+ypc7Juh8tP9bVRKemwds3YPDQ66Li/iAqB34VB2EDqVlQw8pVw5+m40L7D6sDDRhoeZIvt+nMggG9CGjC1tc+qLQkvxkxncFp9e7ZjYeXOL4bC7DmHmpCJULqm+SXY3ir6小秋gsl691w9iaDFoxiScOMUIMBd6s4+Qs8YjSGCNjKSRwvNTTk3OH+iqhorfuZRhfGCfHxHfzRDcMF3BAs/y4aiaRSX33iwODSdsG0COlkL5DXmCnPgt+aKUDgdyAjsL4Zr0Nt75UrSRsDTc89d16mIxQFkBK3MM6+Xiv4NDaKQnvxUsQbxIhrj14ZgJvvKmIFycVKIk/f+puZHjvhj/SKxIeidcc6vYSGonsGTUbe0ViLx4pGE1XTcDSqeyqk8tZCPNfN8wugwFSjKOt1pj27ij1JQY5Fqn/CMDBj2t6Q1H3oDEJxUDbmCIEgAOs+iAvJ1cWvLgnotXs5nQE7jfJhD15GN+9yi8NnLdtq9aHpLKlw90Kq3p0P6RR1eE+LuBvFxbGyWIBloFL7mf/p00mB7CaFcrlXk/+VUM7adQUQkH/gJIMyYHm7uixMr/PM94/9MdOzxwiZF/jeMLC9ZmeIvAYwxfqYkFxeip8+LEaYO3qd5JXIENaeHW4dHlOw/v4alb5XNpgfVdcTU6NT6iDyJEWEEDP0qQ3FsgNQNEH6/4Wr2+KABwp6gVPL5hDUOj/YIUetO68DoPz0FaIPscBenKx9hBZL4bs75GDfLGJM058lOZxurqRvFctW7dwqihiJOD7EfXNvqnMvAdP8dUPzvijIINMOAfFpZ+LBevjqi5XAcd0V+GmRwYwrgY40Pg32eVNXxtAAAA=', 'data:image/webp;base64,UklGRm4OAABXRUJQVlA4IGIOAACQPACdASp4AHgAPk0gjEQioiEXytbIKATEoAyYZJfx3Uqhy9V53tw74sdTte/Y+tD0v7d3zKfs7+x3ug/671oegf+2HWzegB+2HW0/ud+2Ps5Vj7m79++5/sK5z7Tvrp+z89PA/5Ef5XqKe0P9bwlF3niGaqHgnlufGx9K9gn+hf3v0Rf/HzSfVfsH/rr1m/3I9mj9oFfVPqsT1CR944ngwHHYH5dTjGM1RgY+db0Bu9SFP+8Ro0Azvr3xPZ1YYxvAkRf0NP5JB2vKMQRhe++LdBuJZogxuHUine3LA7pVlcYiFXQvZVeYnG6Hek9Xrsi/t9uzmRg0nbIrcwhdw2PR8FuNKr6zxw+AMfCEX4Yz010zHlTG3GWUXPrLzRpnaB/53wwqdtBS3el9QdyyS0KpM+GMmLs853thHAFbwLigmqD+ggUGLoBoi5qoPX3zWyc9trj5n8NuAh3bvLN2UFAmu2WTnNJQ0KTvCmZ//f/6uPUbcBifRgi/tsxAm4EQXAkxZgLqUVNhumPGd0n0MnG3eb9Lo1+juZkxsHlf8nF9upDQRYUZW/9pNRV2NeN+Hm/zl1XuhaGpRtfP7fzSOegHE2uwqLMhRz1小秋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', 'data:image/webp;base64,UklGRsIbAABXRUJQVlA4ILYbAAAQUQCdASp4AHgAPk0eikQioaEZvVVIKATEsgBSWVxhukRW9/c7SYWW3Z/t/Vb/a/UI53vmc/ZX9t/eD9IP9x9QD+x9S/6IHnPerr/j6+D+4fjp5k/jHyX95/u37bf3n2Fv8DvA9DeYn8o+2H5j+4fu3+Y/xD/w/A/3/f3n929gX8n/mv+Y/uP7i/4H4OfoOyD1j/KegR7SfW/+H/if3l847/X9Cf0H++ewF/L/6J/w/Vv/YeDD93/4XsA/0X+8/+P7ufpi/sP/p/ovPL9M/+b/U/AR/O/7N/zv8b7b3sg/db//+7f+47V5uD5BucVq3n/oRh9nyjMiD96q3+6jC5J1Hty9iX07HGAKrZD25MtM6fCGMqvCAkUj5OW82ixxPN3lDQJoO9GeWqkGphAVMWZ3xxYLq5nQOE1gpFx4JB3小秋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小秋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小秋a+NbDKwr3ib6CNqvSpT6zyVo5gGxiT0XIG/1VshZnafax+sZXke6lg6OhoAbg6Cpp7siW6gXs3gmmc+ZGD5kZ6U4/hIAdD40YnVGUEZIRln3/tW5JTwoLQNRAM7MrX5Grd7e3Y4wcsNF+X54NoDFMp46usrarimArIlJIHokVP+CRawAOGuwGUb0kfnAkX21D96oFoPSlLxIMfRJhfgTBs3O1XaDajU9AyIV3bgMpwo+HmIa7ETIQYGxP6iYQjmXK8dzBEKL/XsO4vCfe2hlAQd/Lf1Y2nuou0+pOC/KghEmCqQUk7xdXxDDi4S3H1IgiPLtKWWmx8itGn++fcGgOchPNcL6A+5rjOVbI/+kZ//fhEin2Nau51uPXz7gfnYU/x6vi+XimtFm13OwBUNp3N+NnfH2o6DEMrKZbIbpe+jYR8faOo5o3if/FwTFT3WqLYMFFwSgiEoHjLlAssqgPMMJdhh0GTfhIs5fzT3HtF7hA+PSZUui7k5SoYFnK1zAty+E7Yi/9V6Jew5aP4QGWSYP8G/INRpuM9nsvxgv0YHQBhQRdwWyBp6UVxZXJO33PxQPVkk6MLo/LJyqoNrrnxUeBSXucv5+d5ZqghnEyEFm0fB+zP4c1KQCazbsNCefNt7uQxZItJ5/JcxH/6FKQexs1fImIOxcGEkTgRlAAPuM+hwq5T/BrDAB2dtb+vmCv2Edbv6fVgFTg9pK6EqXLey9T9GBnljjQ6veqF0fmnxVfVpOeb1ZKY120vtS/mRPxy+AqmnbrAM665X+StNZinngFR/dRDv28+6k9+1mQwrX5MjSSub8I0yjs8y1bAoFrqV4bnH1gpZxbz96+s4ToOeW0o/DSWEk6SpOqO2bnTXp16lm1xQV8q6m35VZbQhN8GgKmhaudx8EoBArk6BY5BFqr/sHCfBv02H5YeG51tGi+06DVmPOexx5XgMvXEDAQI1tgbWO8sisGGdibj8kWLkFsbO3J6+z4E3vMHEswmDNapEZFewjHTmOKSeRDrD7xSzpwFMTqdTGJ1S27cktJv8yK/miFlVRS9I7eb/1AHpfT/IShY3x7JaN5LkgXMWna3LjitKryJded+xXJtZYV++a/gEss2Zu52o2Flt6HDLAu+t3NAJiNtaJNvnS6SgnZ6ZZTyaDPyh4z9CsIhPot0CvwCXZenmgqDL/Q2VA4HCLNVi4nJzUT9dt/Xwy93wR8RvyBwUSh7VMKkEy7dUhTNG3JM8LV79K8uUgKoIA/WyhUeMVxNhAkGAqfHN5kFpf8ss//BRbooszSPeGXDj6QHcvLXOVEascBdfmuaBVv6rpS1jxZs/zSBT26g5K9/xDos小秋rInDVsjM1S5L/NOUCH1+BWBBMviFoFsFwEfauxxoQrkfUrKtwL7lZbv2h/4g8ttY68VkACD+iL4NVlt9vz813xhnsQV+vrBgHenfX5ivadw785mZw5mAuHDwSEECzZncYBfIDisp1mAk5uhwtz1yV/eU03UZpcS//IcBbuA0PmeiRaOTRr/U4KEZo57sGKoXNvDtfx/iXuWNRpgc+MwncMpNWb48h91Y5BWCVC97Z1uSd7AxkDUBRjPx6D5p8q7gKS1OFTeWD9cVUGtUCe7br+nhtRk9KAhf/xjhPgfP6qhReThdHhFYb1cvfIyqW51roks1IwWE6/hRpdBymu/IeTuZ1pf/g0Hd4v/VDowjPF6XLqKx+mrMdqqGxcr2HajLDd1CF5VBRrOIFiOs0ammFY4K+/JcodL251+5Ztr3GtRmF4FL4ssIcXVZBMnOUHC4zkmuEMReff+6SOZKWmBb5XiTZBTmihehDRSC+hjkYbT6TCTKzNctScQElAoAU8sgBSBsgKLv/fHolx7HETC4JCjQoTK8Ielltdt3/SX8Dt73At0NteyQltxQgE+vmUx3VcuPHO54xjvVKMlNviH9isbXeK0MOr1qOhFGDuv3hh56SsQyCOOyKQJJ+5woh0Yi93QB2QLOdif0/0/jC3glwAS5/4zx9jC6iO+qsr9ld73nAl88HZpGPZPDoe+Ugzi7KfSutVWDxmWcB8avyHk/UfjIvzUW+aKIIicALBSWnWQsYAha7BZNxD1LlEHdxANdJXp6v2NPhl2va9EfKxueUPOv4NsfGFLrrwjUIvNk4UvwQCVSOW+IZjRZsE8sVCDLT4hLQEv1SqltYAVJqfSJ4jp/xmppFmKl+kbuVII1FbqtDqXSBEHmVV3GwDLku2+TDkFlD2ff6SRnL2+8BtosEQjxsl9qYo8EQBXdtut7ZBkYIZ4RjzbsgCwu75UQYucS+wyTfH74FKxLKqDa/zMD33Nt8ZU7vuxE+7tw0L/B6ZkngSCsWMFWNT+s5XgUERIAAAAA==', 'data:image/webp;base64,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小秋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小秋HgP0LXBws+CbgDZ/jrlsG1iY2w4uY4SoYmqvibQIitOS03ImxQqJDE3gMmZY68+5zvAwL1H7F1TBppLQM7iVi3lG34QN7SBVAeZMS2457WA44s8xJRq+sJN3u+wqoogrkSiy7Bx/mgZGjQZY6WYLxn5RyIXLCDBehrCdfE8ajxc1wnIK28MOaH2NnUApaCGuqUDKmV0/EpWHWKTHja+e14o2lCm03kT/wjqO7zxXNYjSIg72tyO+KZM9kQVQ94sSgdkVx2j9otraURiCOJ9AeSoMVHdyXOfjg8Hqq427Gr6JedbCcG9hG4tVmb/P5rpFyZ0MlsejABKUW35M0oD+0zpOBQ7IF52qJIsPYY4Durmn0IZp2M+vUSnemI4pmDLhYZhh/idUtHiPm7Z5waiRV/7JRYiixBPL0ljET6TZCNv5Jz1ed0frvFViQzXem+qpab5+52AkKZl52YTeRrgpZaq8tYzLEiWVPYIAAVgB6Z0Rd/YvImMbhPpj3FoVfaLp+4CopuQ3SDLBQLcL+rRZbaHH6QgjWP6d8UnqlwnVuuxGts6AaqkhB2Tpkv1/ZMGHI6YWSaRhsfcLK2OMgJA9n1CHfn7E+kWbR0ieZBKwHIU0rQAlqCK7Fs7vpFVWBruZw5KO/LatQaj2LOCjLdmVmyihWZsSYXGi8d9QmsDDXfXevryeHdkkK3tukkHJfmckoEf1UhGQRa5z6X9eZn7esrQSIEEg4PEWFhl4l37x1e5r2Z4qrxumcygyL/jp9HYIkf91BN0ssLRoxX9zL/V7tj/k7S7mykHuu+hneNuBrUeRPs0U8vRR8RcsvDZy+k/LyDJc7ekcFY95aJMsPizQ0gkwFQte05x7yPE/e/XF4L41+3uK/pwPeMzbMeiN3CIi1e2C5uKKIYSHXHzsFGh/cMhNutDFIFHII84c04y6f5+dIL78QYM6ZJgKOp3AN小秋rqcyvsQqKANEb7fuxv3nqgOLeCetWxSNOYGPhDfGVrungGotrwSZhTxg3xLHHMOKu6KmCQ8FbLCZc3NG+50E6GZaYjPU0pXDpb5XBKvrpo5ix/KxSU/lj/GNDDaIBIHPmfMKEd60w2AJF0ZovUeLpH3x3KAyaCtcPbHWcMpdbIQIKv5iv+FBWWmEDGVnkVP5pcbzJO+RUm49Zx99QTWppLnUm+NrRV8tV9w+ODVjwBbFj0jlvXBnkxNAnk0Xu9F1TEZLWx9u1b4ZLuVLQjrRFyUHmQgoaPG7kQlWkQ2L9JEvVEPrOjxouOqenIWGb1e50GBewpCzcQd1chMbdEZyVe3IK3LyEDI+bWRQW/n7LjIxdiuLZHgxOEtix5oVEWhw/BdM78a8dfTrA3m5E8ZylXsvnpYlPd0ge8e5ttGccCCaEVkZQqEr1AGmV1ZjpCseW3upTzRRMXJxnTOCXEQJb7SVXa/9LqMNHwi3vbCsD3hkdpw9JAkQBMHc5Cay+zzSaWNSybJ2AmwKI/gNBEUUVsUi5rxh0O+STHOnHVTj21Zwx3TD/DVYPcF79R+5CaskYRdVr4lnWgsoX+C6wKAv2KVVP1kQhRMsO9EjCksE4UWj0g/JVSmDCfhMZfO5JzHuRFcmDkUDLbgpOIEJipQgmsg81Y6Sg3HQfFnJQYtvBv/RK4jWU9r+PgtGv2OJLwg5ayU0K1p/ararnWSi7JHucZgD8aAsnT/KRi3qYFSTXAsagSp3SSV/r4zqUfGeNbGHSo2uG/tKBT+XlijZRkMIRVwVkwMFTfW2yHm9+8sTsTAjHP8miMTNnCdEaU+GtVF9QIZfM3eFVJjGwovremLbie63MI1q5FvtDdtbsJmIEnDGakCLTTUNyrcxYJMdnPfqC4aPU/rF0SSvVEVzViBjj0H2aUJeMWATk/AUFH6d0b3/wNmuI3T/1gWn4xVA/faFoKlnJjN28yZngfg/cd+bPz6isi478dYFEodpjVH5p1kWRGZSWJPwvfVsbB3tvrH89I4hdrOo/DFJBNRyaE4FPYMzR9DN2J39YFgxF33lc8umtqXvwfRnfcivWy6N5T2dHFF+FCt22I4s2pi26fl4IndmRFheCwzBs5Rfvgi421VXLd5nd+qFuBXjm4p482UYqWNuWHqPjo27tOsN41kftKvK1H1h2Mk2n9czyVnfSMSiwuOhFsNTb9tNAKFjWRCejIUIcEVMN75JiwXJrpWXYWTnSxzp2HPlFWVfslWQ7vzu2PYKF2Q7QIcjQ/SXoQ3uHm/Bg3kxkKO6KnrfaWCKRJp/RcFhit5x7l5NLU5/E+PDkAsCDEQc5q6gC9h4A10xJWdcIt7Ci0KyJcxi3swRigCWKYDv01LfM4t5xony0UiN//iVZU7x3BHLlivysTY6VvPmHaOWeZVime9kArzlz8v9KwpdJG+vZd07RQBvery4xHafjx9XOsLYf2NBC7Ae1tGVB50QLzlT/ggLqHh2rUth4PxBRZ9D6vwJGDtGVJHfU+wuZdUhde3z2fixx5OfuLgklh2ZUNg0ZZDwY2cZggaCITVAYTyVI8rIT2gmcOdpQsrSwENVIiCrDxhIMEDXxSWjMe3mcIi4azB1N7Q67/yLONZRok37W0haoUul718Wj9xdVd7BgSL0lVzw6zoMSkodBzEevwbylzzjnV7/eP17m4TnZRqIALljzzJIoQV8PyJ1+mtkmF0RM5L8nVNhngzPkrHP0hY9Zt94eK3o6pPBE4zazr1tnYe9+eKYqa1xguBnQHINEzomKJ6WZWFMKMH7Vdonku1Vg6VCzcdnRCOgRiQ/X4+j/AU0fxVE5b7Ccj977MY1e3TjhpqQ16KYqx32AFgixKcw05ilAAA=', 'data:image/webp;base64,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'];

function getHhznxAvatarUrl(seed) {
  const palettes = [
    ['#EAE7DF', '#7A7870'],
    ['#E6E3DC', '#6C6B65'],
    ['#ECEAE2', '#73716A'],
    ['#E4E2DB', '#666560']
  ];
  let hash = 0;
  const str = String(seed || '');
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) & 0x7fffffff;
  }
  const pair = palettes[hash % palettes.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${pair[0]}"/><circle cx="32" cy="25" r="10" fill="none" stroke="${pair[1]}" stroke-width="2.6"/><path d="M15 54c2.8-9.5 9.4-14 17-14s14.2 4.5 17 14" fill="none" stroke="${pair[1]}" stroke-width="2.6" stroke-linecap="round"/></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}


const expandedCommentThreadIds = new Set();

function renderYtThumbSvg() {
  return `<svg class="thumb-icon" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10v11"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>`;
}

function renderYtReplyBubbleSvg() {
  return `<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="13" x2="13" y2="13"/></svg>`;
}

function renderYtInlineReplyNodeHtml(r, isLast, parentCommentId) {
  const nick = (r.user && r.user.nickname) ? String(r.user.nickname) : '云村村民';
  const seed = r.replyId || nick;
  const fallbackAvatar = getHhznxAvatarUrl(seed);
  const avatarUrl = (r.user && r.user.avatarUrl) ? String(r.user.avatarUrl).replace(/^http:\/\//, 'https://') : fallbackAvatar;
  const timeAndIp = formatCommentTimeAndIp(r.timeStr, r.location);
  const rawLikedCount = Number(r.likedCount) || 0;
  const likedText = rawLikedCount > 0 ? formatNeteaseCount(rawLikedCount) : '';
  const isLiked = userLikedCommentIds.has(String(r.replyId));
  const replyTargetHtml = r.replyTo
    ? `<span class="yt-reply-prefix">回复</span><span class="yt-reply-target">@${escapeCommentHtml(r.replyTo)}</span><span class="yt-reply-prefix"> </span>`
    : '';

  return `
    <div class="yt-reply-node ${isLast ? 'is-last-node' : ''}">
      <div class="yt-comment-row" onclick="openCommentReplyTo('${escapeCommentHtml(parentCommentId)}', '${escapeCommentHtml(nick)}')">
        <div class="yt-avatar-col">
          <div class="yt-avatar-box">
            <img class="comment-avatar-img" src="${escapeCommentHtml(avatarUrl)}" onerror="this.onerror=null;this.src='${fallbackAvatar}'" referrerpolicy="no-referrer" loading="lazy" alt="">
          </div>
        </div>
        <div class="yt-comment-body">
          <div class="yt-meta-line">
            <span class="yt-username">@${escapeCommentHtml(nick)}</span>
            <span class="yt-time">${escapeCommentHtml(timeAndIp)}</span>
          </div>
          <div class="yt-content">${replyTargetHtml}${formatCommentContent(r.content)}</div>
          <div class="yt-actions-row">
            <button type="button" class="yt-action-btn ${isLiked ? 'is-liked' : ''}" onpointerdown="event.stopPropagation()" onclick="toggleCommentLike('${r.replyId}', this, event)" title="赞">
              ${renderYtThumbSvg()}
              <span class="like-count" data-raw-count="${rawLikedCount}">${likedText}</span>
            </button>
            <button type="button" class="yt-action-btn" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); openCommentReplyTo('${escapeCommentHtml(parentCommentId)}', this.getAttribute('data-nick'))" data-nick="${escapeCommentHtml(nick)}" title="回复">
              ${renderYtReplyBubbleSvg()}
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderYtRepliesTreeHtml(c) {
  /* 小芸音乐公开列表里 beReplied 表示「这条评论回复了谁」，不是它下面的楼层列表，
     拿它当楼层渲染会让昵称与内容全部错位，这里不再渲染楼层树 */
  return '';
}

function getYtQuoteRef(c) {
  if (!c || !Array.isArray(c.beReplied) || !c.beReplied.length) return null;
  const ref = c.beReplied[0];
  if (!ref) return null;
  const nick = (ref.user && ref.user.nickname) ? String(ref.user.nickname) : '';
  const avatarUrl = (ref.user && ref.user.avatarUrl) ? String(ref.user.avatarUrl).replace(/^http:\/\//, 'https://') : '';
  const text = String(ref.content || '').replace(/^\s+|\s+$/g, '');
  if (!nick && !text) return null;
  const rid = (ref.beRepliedCommentId !== undefined && ref.beRepliedCommentId !== null)
    ? String(ref.beRepliedCommentId)
    : ((ref.commentId !== undefined && ref.commentId !== null) ? String(ref.commentId) : '');
  return { nick: nick, avatarUrl: avatarUrl, text: text, id: /^\d+$/.test(rid) ? rid : String(c.commentId || '') };
}

/* 回复前缀与方案二双行柔纸引文卡 */
function renderYtQuotePrefixHtml(c) {
  const ref = getYtQuoteRef(c);
  if (!ref || !ref.nick || ref.text) return '';
  return `<span class="yt-reply-prefix">回复</span><span class="yt-reply-target">${escapeCommentHtml(ref.nick)}</span>`;
}

function renderCommentQuoteBlockHtml(c) {
  const ref = getYtQuoteRef(c);
  if (!ref || !ref.text) return '';
  const quoteMarkSvg = '<svg class="cm-quote-mark" viewBox="0 0 24 18" aria-hidden="true"><path d="M5.6 17.2C2.3 17.2 0 14.8 0 11.1 0 5.5 3.6 1.6 9.3.2l1.1 2.4C6.9 3.8 5.2 5.9 4.9 8.6c.4-.2 1-.3 1.6-.3 2.5 0 4.4 1.9 4.4 4.4 0 2.6-2 4.5-5.3 4.5zm12.9 0c-3.3 0-5.6-2.4-5.6-6.1 0-5.6 3.6-9.5 9.3-10.9l1.1 2.4c-3.5 1.2-5.2 3.3-5.5 6 .4-.2 1-.3 1.6-.3 2.5 0 4.4 1.9 4.4 4.4 0 2.6-2 4.5-5.3 4.5z"/></svg>';
  const fallbackAv = getHhznxAvatarUrl(ref.nick || ref.id || 'q');
  const avSrc = ref.avatarUrl || fallbackAv;
  const avatarHtml = ref.nick
    ? `<img class="cm-quote-avatar" src="${escapeCommentHtml(avSrc)}" onerror="this.onerror=null;this.src='${fallbackAv}'" referrerpolicy="no-referrer" loading="lazy" alt="">`
    : '';
  const nickHtml = ref.nick
    ? `<span class="cm-quote-nick">${escapeCommentHtml(ref.nick)}</span>`
    : '';
  return `<div class="cm-quote-block"><div class="cm-quote-head">${quoteMarkSvg}${avatarHtml}${nickHtml}</div><div class="cm-quote-text">${formatCommentContent(ref.text)}</div></div>`;
}

function updateCommentCountDisplay(total) {
  const wrap = document.getElementById('commentDrawerCountWrap');
  const chip = document.getElementById('commentDrawerCount');
  const num = Number(total) || 0;
  if (chip) chip.textContent = num > 0 ? formatNeteaseCount(num) : '0';
  if (wrap) wrap.style.display = num > 0 ? 'inline' : 'none';
}

function syncCommentSortTabsUI() {
  const isLatest = commentState.sortMode === 'latest';
  const hotBtn = document.getElementById('commentSortHotBtn');
  const latestBtn = document.getElementById('commentSortLatestBtn');
  if (hotBtn) hotBtn.classList.toggle('is-active', !isLatest);
  if (latestBtn) latestBtn.classList.toggle('is-active', isLatest);
  const legacyBtn = document.getElementById('commentSortToggleBtn');
  if (legacyBtn) legacyBtn.classList.toggle('is-latest', isLatest);
}

function toggleCommentRepliesExpand(commentId) {
  const cId = String(commentId || '');
  if (!cId) return;
  if (expandedCommentThreadIds.has(cId)) {
    expandedCommentThreadIds.delete(cId);
  } else {
    expandedCommentThreadIds.add(cId);
  }
  const c = (commentState.allCommentsMap && commentState.allCommentsMap.get(cId)) || null;
  const oldTree = document.getElementById(`ytRepliesTree_${cId}`);
  if (c && oldTree) {
    oldTree.outerHTML = renderYtRepliesTreeHtml(c);
  } else {
    renderSortedCommentList();
  }
}
window.toggleCommentRepliesExpand = toggleCommentRepliesExpand;

function renderCommentCardHtml(c) {
  if (!c) return '';
  const nick = (c.user && c.user.nickname) ? String(c.user.nickname) : '云村村民';
  const seed = (c.user && (c.user.userId || c.user.nickname)) || c.commentId || 0;
  const fallbackAvatar = getHhznxAvatarUrl(seed);
  const avatarUrl = (c.user && c.user.avatarUrl) ? String(c.user.avatarUrl).replace(/^http:\/\//, 'https://') : fallbackAvatar;
  const timeAndIp = formatCommentTimeAndIp(c.timeStr, c.ipLocation && c.ipLocation.location);
  const rawLikedCount = Number(c.likedCount) || 0;
  const likedText = rawLikedCount > 0 ? formatNeteaseCount(rawLikedCount) : '';
  const isLiked = userLikedCommentIds.has(String(c.commentId));
  const quoteBlockHtml = renderCommentQuoteBlockHtml(c);

  return `
    <div class="yt-thread-group">
      <div class="yt-comment-row" data-nick="${escapeCommentHtml(nick)}" onclick="openCommentReplyTo('${c.commentId}', this.getAttribute('data-nick'))">
        <div class="yt-avatar-col">
          <div class="yt-avatar-box">
            <img class="comment-avatar-img" src="${escapeCommentHtml(avatarUrl)}" onerror="this.onerror=null;this.src='${fallbackAvatar}'" referrerpolicy="no-referrer" loading="lazy" alt="">
          </div>
        </div>
        <div class="yt-comment-body">
          <div class="cm-item-header">
            <div class="cm-author-stack">
              <span class="yt-username">${escapeCommentHtml(nick)}</span>
              ${timeAndIp ? `<span class="yt-time">${escapeCommentHtml(timeAndIp)}</span>` : ''}
            </div>
            <button type="button" class="cm-like-btn ${isLiked ? 'is-liked' : ''}" onpointerdown="event.stopPropagation()" onclick="toggleCommentLike('${c.commentId}', this, event)" title="赞">
              <span class="like-count" data-raw-count="${rawLikedCount}">${likedText}</span>
              ${renderYtThumbSvg()}
            </button>
          </div>
          <div class="yt-content">${renderYtQuotePrefixHtml(c)}${formatCommentContent(c.content)}</div>
          ${quoteBlockHtml}
        </div>
      </div>
    </div>
  `;
}

function setCommentNotice(text, visible) {
  const box = document.getElementById('commentNoticeBox');
  const txt = document.getElementById('commentNoticeText');
  if (box) box.style.display = visible ? 'flex' : 'none';
  if (txt && text !== null && text !== undefined) txt.textContent = text;
}

/* 单条评论渲染兜底：小芸音乐偶尔返回字段残缺的数据，
   不能让一条脏数据把整页评论一起拖挂（历史上就这样整页报过错） */
function safeRenderCommentCard(c) {
  try {
    return renderCommentCardHtml(c);
  } catch (e) {
    console.warn('单条评论渲染失败，已跳过:', e);
    return '';
  }
}

function renderSortedCommentList() {
  const box = document.getElementById('commentListContainer');
  if (!box) return;
  const hot = Array.isArray(commentState.hotList) ? commentState.hotList : [];
  const latest = Array.isArray(commentState.latestList) ? commentState.latestList : [];
  const ordered = (commentState.sortMode === 'latest') ? [...latest, ...hot] : [...hot, ...latest];

  if (!ordered.length) {
    box.innerHTML = `<div class="comment-state-row">暂无评论，来写下第一条听歌感受吧</div>`;
    return;
  }
  box.innerHTML = ordered.map(safeRenderCommentCard).join('');

  if (commentState.more) {
    box.insertAdjacentHTML('beforeend', appendLoadMoreBtnHtml());
    const endArt = document.getElementById('commentEndArtBox');
    if (endArt) endArt.style.display = 'none';
  } else if (commentState.total > 0) {
    const endArt = document.getElementById('commentEndArtBox');
    if (endArt) endArt.style.display = 'flex';
  }
}

/* 发布成功后本地先落一条，避免评论接口缓存导致自己刚发的评论迟迟不出现 */
function prependOwnCommentLocally(remoteComment, content, replyToId) {
  if (typeof commentState === 'undefined' || !content) return;
  const account = (typeof getNeteaseAccountState === 'function') ? getNeteaseAccountState() : null;
  const remoteUser = remoteComment && remoteComment.user ? remoteComment.user : null;
  const commentId = (remoteComment && remoteComment.commentId)
    ? String(remoteComment.commentId)
    : ('local_' + Date.now().toString(36));
  if (commentState.loadedCommentIds && commentState.loadedCommentIds.has(commentId)) return;

  /* 自己发的回复也要带上被回复对象，本地立刻能看到“回复 @某人”的引用条 */
  let quoteRef = null;
  if (replyToId && commentState.allCommentsMap && commentState.allCommentsMap.get) {
    const parent = commentState.allCommentsMap.get(String(replyToId));
    if (parent) {
      quoteRef = {
        beRepliedCommentId: String(replyToId),
        content: String(parent.content || ''),
        user: {
          nickname: (parent.user && parent.user.nickname) ? String(parent.user.nickname) : '云村村民',
          avatarUrl: (parent.user && parent.user.avatarUrl) ? String(parent.user.avatarUrl).replace(/^http:\/\//, 'https://') : ''
        }
      };
    }
  }
  let ownText = String(content);
  if (quoteRef && quoteRef.user.nickname) {
    ownText = ownText.replace(new RegExp('^@' + quoteRef.user.nickname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+'), '');
  }

  const entry = {
    commentId: commentId,
    content: ownText,
    time: Number(remoteComment && remoteComment.time) || Math.floor(Date.now() / 1000),
    timeStr: (remoteComment && remoteComment.timeStr) ? String(remoteComment.timeStr) : '',
    likedCount: Number(remoteComment && remoteComment.likedCount) || 0,
    liked: false,
    ipLocation: { location: (remoteComment && remoteComment.ipLocation && remoteComment.ipLocation.location) ? String(remoteComment.ipLocation.location) : '' },
    beReplied: quoteRef ? [quoteRef] : [],
    user: {
      userId: remoteUser && remoteUser.userId ? remoteUser.userId : (account && account.uid ? account.uid : ''),
      nickname: remoteUser && remoteUser.nickname ? String(remoteUser.nickname) : ((account && account.nickname) || '我'),
      avatarUrl: remoteUser && remoteUser.avatarUrl
        ? String(remoteUser.avatarUrl).replace(/^http:\/\//, 'https://')
        : ((account && account.avatarUrl) || '')
    }
  };

  if (!commentState.latestList) commentState.latestList = [];
  if (!commentState.allCommentsMap) commentState.allCommentsMap = new Map();
  if (!commentState.loadedCommentIds) commentState.loadedCommentIds = new Set();
  commentState.latestList.unshift(entry);
  commentState.allCommentsMap.set(String(commentId), entry);
  commentState.loadedCommentIds.add(String(commentId));
  commentState.total = (Number(commentState.total) || 0) + 1;
  updateCommentCountDisplay(commentState.total);

  /* 自己刚发的评论属于最新，切到最新排序立刻可见 */
  commentState.sortMode = 'latest';
  syncCommentSortTabsUI();
  renderSortedCommentList();
  const scrollEl = document.getElementById('commentScrollContainer');
  if (scrollEl) scrollEl.scrollTop = 0;
}
window.prependOwnCommentLocally = prependOwnCommentLocally;

/* 软键盘弹起时把整页锁到可视视口，避免整页上顶把顶栏推到状态栏后面 */
function syncCommentViewportBox() {
  const view = document.getElementById('viewCommentFull');
  if (!view) return;
  if (!view.classList.contains('active')) {
    view.style.top = '';
    view.style.bottom = '';
    view.style.height = '';
    return;
  }
  const vv = window.visualViewport;
  if (!vv) return;
  const keyboardOpen = (window.innerHeight - vv.height) > 120;
  if (!keyboardOpen) {
    view.style.top = '';
    view.style.bottom = '';
    view.style.height = '';
    return;
  }
  view.style.top = Math.max(0, vv.offsetTop || 0) + 'px';
  view.style.bottom = 'auto';
  view.style.height = vv.height + 'px';
}

let commentViewportSyncBound = false;
function bindCommentViewportSync() {
  if (!window.visualViewport || commentViewportSyncBound) {
    syncCommentViewportBox();
    return;
  }
  commentViewportSyncBound = true;
  window.visualViewport.addEventListener('resize', syncCommentViewportBox);
  window.visualViewport.addEventListener('scroll', syncCommentViewportBox);
  syncCommentViewportBox();
}

/* 评论滑到接近底部时自动续拉，不用再手点加载更多 */
let commentAutoLoadBound = false;
function bindCommentAutoLoad() {
  const scrollEl = document.getElementById('commentScrollContainer');
  if (!scrollEl || commentAutoLoadBound) return;
  commentAutoLoadBound = true;
  let lastAt = 0;
  scrollEl.addEventListener('scroll', () => {
    if (!commentState || !commentState.more || commentState.loadingMore) return;
    const remain = scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight;
    if (remain > 260) return;
    if (Date.now() - lastAt < 600) return;
    lastAt = Date.now();
    if (typeof loadMoreNeteaseComments === 'function') loadMoreNeteaseComments();
  }, { passive: true });
}

function setCommentSortMode(mode) {
  const next = mode === 'latest' ? 'latest' : 'hot';
  if (commentState.sortMode === next) return;
  commentState.sortMode = next;
  syncCommentSortTabsUI();
  renderSortedCommentList();
}
window.setCommentSortMode = setCommentSortMode;

function toggleCommentSortMode() {
  setCommentSortMode(commentState.sortMode === 'hot' ? 'latest' : 'hot');
}
window.toggleCommentSortMode = toggleCommentSortMode;

function buildCommentListHtml(data) {
  const hot = Array.isArray(data.hotComments) ? data.hotComments : [];
  const latestRaw = Array.isArray(data.comments) ? data.comments : [];
  const hotIds = new Set(hot.map(c => c.commentId));
  const latestDeduped = latestRaw.filter(c => !hotIds.has(c.commentId) && !commentState.loadedCommentIds.has(c.commentId));

  let html = '';
  if (hot.length > 0) {
    html += hot.map(safeRenderCommentCard).join('');
  }
  if (latestDeduped.length > 0) {
    html += latestDeduped.map(safeRenderCommentCard).join('');
  }
  return { html, hot, latestDeduped };
}

function appendLoadMoreBtnHtml() {
  if (!commentState.more) return '';
  return `<button class="comment-load-more-btn" id="commentLoadMoreBtn" onclick="loadMoreNeteaseComments()">加载更多评论</button>`;
}

function renderCommentsStateRow(text) {
  const box = document.getElementById('commentListContainer');
  if (box) box.innerHTML = `<div class="comment-state-row">${escapeCommentHtml(text)}</div>`;
  const endArt = document.getElementById('commentEndArtBox');
  if (endArt) endArt.style.display = 'none';
}

function applyCommentData(data, append) {
  const box = document.getElementById('commentListContainer');
  if (!box) return;

  if (!append) {
    commentState.loadedCommentIds = new Set();
    commentState.allCommentsMap = new Map();
    commentState.hotList = [];
    commentState.latestList = [];
    commentState.rawLatestFetched = 0;
  }
  const built = buildCommentListHtml(data);
  commentState.rawLatestFetched += (Array.isArray(data.comments) ? data.comments.length : 0);

  for (const c of built.hot) {
    if (!commentState.loadedCommentIds.has(c.commentId)) {
      commentState.hotList.push(c);
      commentState.loadedCommentIds.add(c.commentId);
    }
    commentState.allCommentsMap.set(String(c.commentId), c);
  }
  for (const c of built.latestDeduped) {
    if (!commentState.loadedCommentIds.has(c.commentId)) {
      commentState.latestList.push(c);
      commentState.loadedCommentIds.add(c.commentId);
    }
    commentState.allCommentsMap.set(String(c.commentId), c);
  }

  if (!append) {
    renderSortedCommentList();
    return;
  }

  const moreBtn = document.getElementById('commentLoadMoreBtn');
  if (moreBtn) moreBtn.remove();
  box.insertAdjacentHTML('beforeend', built.latestDeduped.map(safeRenderCommentCard).join(''));

  if (commentState.more) {
    box.insertAdjacentHTML('beforeend', appendLoadMoreBtnHtml());
  } else if (commentState.total > 0) {
    const endArt = document.getElementById('commentEndArtBox');
    if (endArt) endArt.style.display = 'flex';
  }
}

async function loadCommentsForCurrentSong(force, explicitSong) {
  const song = explicitSong || commentState.targetSong || getCommentPlayingSong();
  const seq = ++commentState.seq;

  commentState.threadId = '';
  commentState.total = 0;
  commentState.more = false;
  commentState.rawLatestFetched = 0;
  commentState.loadingMore = false;
  commentState.songKey = song ? String(song.id || song.title || '') : '';

  syncCommentSongCard(song);
  syncCommentSortTabsUI();
  updateCommentCountDisplay(0);

  if (!song) {
    setCommentNotice(null, false);
    renderCommentsStateRow('请先挑选一首心仪的歌曲，再来聆听云村故事');
    return;
  }

  setCommentNotice(null, false);
  renderCommentsStateRow('正在加载评论...');

  let threadId = null;
  try {
    const nid = await resolveNeteaseSongIdForComment(song);
    if (nid) threadId = normalizeNeteaseThreadId(nid);
  } catch (e) {}

  if (seq !== commentState.seq) return;
  if (!threadId) {
    setCommentNotice(null, false);
    renderCommentsStateRow('这首歌暂未收录云村评论');
    return;
  }
  commentState.threadId = threadId;

  const cache = lsReadJsonComment(COMMENT_LS_CACHE_KEY)[threadId];
  if (!force && cache && cache.data && (Date.now() - cache.ts) < COMMENT_CACHE_TTL) {
    commentState.total = cache.data.total || 0;
    commentState.more = !!cache.data.more;
    updateCommentCountDisplay(commentState.total);
    setCommentNotice(null, false);
    applyCommentData(cache.data, false);
    return;
  }

  try {
    const data = await fetchNeteaseCommentPage(threadId, 0);
    if (seq !== commentState.seq) return;
    commentState.total = data.total || 0;
    commentState.more = !!data.more;
    updateCommentCountDisplay(commentState.total);
    setCommentNotice(null, false);
    applyCommentData(data, false);

    const store = lsReadJsonComment(COMMENT_LS_CACHE_KEY);
    const cacheKeys = Object.keys(store);
    if (cacheKeys.length >= 40) {
      cacheKeys.sort((a, b) => (store[a].ts || 0) - (store[b].ts || 0));
      for (let i = 0; i < cacheKeys.length - 39; i++) delete store[cacheKeys[i]];
    }
    store[threadId] = { ts: Date.now(), data: { total: data.total, more: data.more, hotComments: data.hotComments, comments: data.comments } };
    lsWriteJsonComment(COMMENT_LS_CACHE_KEY, store);
  } catch (err) {
    if (seq !== commentState.seq) return;
    /* 纯网页环境无原生桥，music.163.com 无 CORS 头必然被拦：降级为预览样例，保证浏览器端可调 UI */
    const isWebEnv = !(window.AndroidBridge && window.AndroidBridge.fetchHttpAsync);
    if (isWebEnv) {
      const demo = buildCommentDemoData();
      commentState.total = demo.total;
      commentState.more = false;
      updateCommentCountDisplay(commentState.total);
      setCommentNotice('当前为网页预览样例，真机环境将展示小芸音乐实时评论', true);
      applyCommentData(demo, false);
      return;
    }
    setCommentNotice(null, false);
    const box = document.getElementById('commentListContainer');
    const reason = (err && err.message) ? String(err.message) : '网络异常';
    if (box) box.innerHTML = `<div class="comment-state-row">评论加载失败（${escapeCommentHtml(reason)}）<button class="comment-retry-btn" onclick="loadCommentsForCurrentSong(true)">重试</button></div>`;
  }
}

async function loadMoreNeteaseComments() {
  if (!commentState.threadId || commentState.loadingMore || !commentState.more) return;
  commentState.loadingMore = true;
  const btn = document.getElementById('commentLoadMoreBtn');
  if (btn) { btn.textContent = '正在加载...'; btn.disabled = true; }
  try {
    const data = await fetchNeteaseCommentPage(commentState.threadId, commentState.rawLatestFetched);
    if (data.code === 200) {
      commentState.total = data.total || commentState.total;
      /* 裸通道匿名翻页实测上限 offset<=1000，越界后返回空列表，此时判定到底 */
      if (!Array.isArray(data.comments) || data.comments.length === 0) commentState.more = false;
      else commentState.more = !!data.more;
      applyCommentData({ hotComments: [], comments: data.comments }, true);
    }
  } catch (e) {
    if (btn) { btn.textContent = '加载失败，点击重试'; }
  }
  commentState.loadingMore = false;
  const btnAfter = document.getElementById('commentLoadMoreBtn');
  if (btnAfter) { btnAfter.disabled = false; if (btnAfter.textContent === '正在加载...') btnAfter.textContent = '加载更多评论'; }
}

/* 歌曲评论独立全屏子页开闭与状态栏深浅自适应 */
function openCommentView(targetSong) {
  const view = document.getElementById('viewCommentFull');
  if (view) {
    view.classList.add('active');
  }
  bindCommentViewportSync();
  bindCommentAutoLoad();
  syncCommentViewportBox();
  if (window.AndroidBridge && window.AndroidBridge.setSystemBarsDarkBackground) {
    try {
      const isNight = document.body && document.body.classList.contains('night');
      window.AndroidBridge.setSystemBarsDarkBackground(!!isNight);
    } catch (e) {}
  }
  commentState.targetSong = targetSong || null;
  const song = targetSong || getCommentPlayingSong();
  syncCommentSongCard(song);
  syncCommentSortTabsUI();
  const songKey = song ? String(song.id || song.title || '') : '';
  if (songKey !== commentState.songKey || !commentState.threadId) {
    loadCommentsForCurrentSong(false, song);
  }
}

function closeCommentView() {
  const view = document.getElementById('viewCommentFull');
  if (view) {
    view.classList.remove('active');
    view.style.top = '';
    view.style.bottom = '';
    view.style.height = '';
  }
  if (typeof closeCommentActiveSheet === 'function') {
    closeCommentActiveSheet();
  }
  if (window.AndroidBridge && window.AndroidBridge.setSystemBarsDarkBackground) {
    try {
      const playerFull = document.getElementById('viewPlayerFull');
      const isPlayerOpen = !!(playerFull && playerFull.classList.contains('active'));
      const isNight = document.body && document.body.classList.contains('night');
      window.AndroidBridge.setSystemBarsDarkBackground(isPlayerOpen || !!isNight);
    } catch (e) {}
  }
}

function handleSendComment() {
  const input = document.getElementById('commentTextInput') || document.getElementById('commentComposerInput');
  const val = input ? (input.value || '').trim() : '';
  if (!val) {
    if (input) input.focus();
    return;
  }
  if (typeof isNeteaseAccountLoggedIn === 'function' && isNeteaseAccountLoggedIn()
      && typeof submitNeteaseComment === 'function') {
    submitNeteaseComment(val, null, input);
    return;
  }
  if (typeof toast === 'function') {
    toast('发布评论需登录小芸音乐账号，可在「我的」页连接账号');
  }
  if (input) input.value = '';
}

/* 兼容旧抽屉接口别名，确保播放器按钮与外部调用点无缝平滑切到全屏页 */
window.openCommentView = openCommentView;
window.closeCommentView = closeCommentView;
window.handleSendComment = handleSendComment;
window.openCommentPreviewDrawer = openCommentView;
window.closeCommentPreviewDrawer = closeCommentView;
window.loadCommentsForCurrentSong = loadCommentsForCurrentSong;
window.loadMoreNeteaseComments = loadMoreNeteaseComments;


let currentSubReplyTargetNick = null;
let currentReplyCommentId = null;

function getSubRepliesForComment(c) {
  /* 公开评论接口不返回某条评论下的楼层列表，只有「回复了谁」这一条引用关系。
     为避免昵称与楼层错位，这里不再伪造子回复列表，楼层视图只展示主评论与引用条。 */
  return [];
}

function renderSubRepliesMainCardHtml(c) {
  const nick = (c.user && c.user.nickname) ? String(c.user.nickname) : '云村村民';
  const seed = (c.user && (c.user.userId || c.user.nickname)) || c.commentId || 0;
  const fallbackAvatar = getHhznxAvatarUrl(seed);
  const avatarUrl = (c.user && c.user.avatarUrl) ? String(c.user.avatarUrl).replace(/^http:\/\//, 'https://') : fallbackAvatar;
  const timeAndIp = formatCommentTimeAndIp(c.timeStr, c.ipLocation && c.ipLocation.location);
  const rawLikedCount = Number(c.likedCount) || 0;
  const likedText = rawLikedCount > 0 ? formatNeteaseCount(rawLikedCount) : '';
  const isLiked = userLikedCommentIds.has(String(c.commentId));
  const quoteRef = getYtQuoteRef(c);
  const subCardQuotePrefix = (quoteRef && quoteRef.nick)
    ? `<span class="sub-reply-prefix">回复</span><span class="sub-reply-target">${escapeCommentHtml(quoteRef.nick)}</span><span class="sub-reply-prefix">：</span>`
    : '';

  return `
    <div class="comment-card ripple-btn" data-nick="${escapeCommentHtml(nick)}" onclick="openCommentReplyTo('${c.commentId}', this.getAttribute('data-nick'))">
      <div class="comment-avatar-box">
        <img class="comment-avatar-img" src="${escapeCommentHtml(avatarUrl)}" onerror="this.src='${fallbackAvatar}'" referrerpolicy="no-referrer" loading="lazy" alt="">
      </div>
      <div class="comment-card-body">
        <div class="comment-card-top">
          <span class="comment-username">${escapeCommentHtml(nick)}</span>
          <div class="comment-top-right">
            <span class="comment-time">${escapeCommentHtml(timeAndIp)}</span>
            <button type="button" class="comment-right-like ${isLiked ? 'is-liked' : ''}" onpointerdown="event.stopPropagation()" onclick="toggleCommentLike('${c.commentId}', this, event)" title="赞">
              <svg class="thumb-icon" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
              </svg>
              <span class="like-count" data-raw-count="${rawLikedCount}">${likedText}</span>
            </button>
          </div>
        </div>
        <div class="comment-content">${subCardQuotePrefix}${formatCommentContent(c.content)}</div>
      </div>
    </div>
  `;
}

function renderSubReplyItemHtml(r, mainC) {
  const nick = (r.user && r.user.nickname) ? String(r.user.nickname) : '云村村民';
  const seed = r.replyId || nick;
  const avatarUrl = (r.user && r.user.avatarUrl) ? r.user.avatarUrl : getHhznxAvatarUrl(seed);
  const fallbackAvatar = getHhznxAvatarUrl(seed);
  const isLiked = userLikedCommentIds.has(String(r.replyId));
  const rawLikedCount = Number(r.likedCount) || 0;
  const likedText = rawLikedCount > 0 ? formatNeteaseCount(rawLikedCount) : '';
  const timeAndIp = formatCommentTimeAndIp(r.timeStr, r.location);
  const replyTargetHtml = r.replyTo
    ? `<span class="sub-reply-prefix">回复</span><span class="sub-reply-target">${escapeCommentHtml(r.replyTo)}</span><span class="sub-reply-prefix">：</span>`
    : '';

  return `
    <div class="sub-reply-item ripple-btn" data-nick="${escapeCommentHtml(nick)}" onclick="openCommentReplyTo('${/^\d+$/.test(String(r.replyId)) ? r.replyId : (currentReplyCommentId || '')}', this.getAttribute('data-nick'))">
      <div class="sub-reply-avatar-box">
        <img class="sub-reply-avatar-img" src="${escapeCommentHtml(avatarUrl)}" onerror="this.onerror=null;this.src='${fallbackAvatar}'" referrerpolicy="no-referrer" loading="lazy" alt="">
      </div>
      <div class="comment-card-body">
        <div class="comment-card-top">
          <span class="comment-username">${escapeCommentHtml(nick)}</span>
          <div class="comment-top-right">
            <span class="comment-time">${escapeCommentHtml(timeAndIp)}</span>
            <button type="button" class="comment-right-like ${isLiked ? 'is-liked' : ''}" onpointerdown="event.stopPropagation()" onclick="toggleCommentLike('${r.replyId}', this, event)" title="赞">
              <svg class="thumb-icon" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
              </svg>
              <span class="like-count" data-raw-count="${rawLikedCount}">${likedText}</span>
            </button>
          </div>
        </div>
        <div class="comment-content">${replyTargetHtml}${formatCommentContent(r.content)}</div>
      </div>
    </div>
  `;
}

function openCommentSubRepliesView(commentId) {
  const c = (commentState.allCommentsMap && commentState.allCommentsMap.get(String(commentId))) || null;
  if (!c) return;

  const mainNick = (c.user && c.user.nickname) ? c.user.nickname : '楼主';
  currentSubReplyTargetNick = mainNick;
  currentReplyCommentId = /^\d+$/.test(String(commentId)) ? String(commentId) : null;

  const subReplies = getSubRepliesForComment(c);

  const titleEl = document.getElementById('subRepliesNavTitle');
  if (titleEl) titleEl.textContent = subReplies.length ? `${subReplies.length} 条回复` : '回复';

  const mainCardEl = document.getElementById('subRepliesMainCard');
  if (mainCardEl) mainCardEl.innerHTML = renderSubRepliesMainCardHtml(c);

  const listEl = document.getElementById('subRepliesList');
  if (listEl) {
    listEl.innerHTML = subReplies.length
      ? subReplies.map(r => renderSubReplyItemHtml(r, c)).join('')
      : '<div class="sub-replies-empty-hint">还没有回复，来说第一句</div>';
  }

  const inputEl = document.getElementById('commentInlineInput');
  if (inputEl) {
    inputEl.placeholder = `回复 ${mainNick}...`;
  }

  const subView = document.getElementById('commentSubRepliesView');
  if (subView) {
    subView.classList.add('active');
  }
  const scrollEl = document.getElementById('subRepliesScroll');
  if (scrollEl) {
    scrollEl.scrollTop = 0;
  }
}
window.openCommentSubRepliesView = openCommentSubRepliesView;

function closeCommentSubRepliesView() {
  const subView = document.getElementById('commentSubRepliesView');
  if (subView) {
    subView.classList.remove('active');
  }
  const inputEl = document.getElementById('commentInlineInput');
  if (inputEl) {
    inputEl.placeholder = '说点什么...';
  }
  currentSubReplyTargetNick = null;
  currentReplyCommentId = null;
}
window.closeCommentSubRepliesView = closeCommentSubRepliesView;

function handleCommentInputChanged(inputEl) {
  const val = (inputEl ? inputEl.value : '').trim();
  const micBtn = document.getElementById('commentMicBtn');
  const sendBtn = document.getElementById('commentSendBtn');
  if (val.length > 0) {
    if (micBtn) micBtn.style.display = 'none';
    if (sendBtn) sendBtn.style.display = 'inline-flex';
  } else {
    if (micBtn) micBtn.style.display = 'inline-flex';
    if (sendBtn) sendBtn.style.display = 'none';
  }
}
window.handleCommentInputChanged = handleCommentInputChanged;


function applyCommentSongCoverImg(coverUrl) {
  const coverEl = document.getElementById('commentSongCover');
  const fallbackEl = document.getElementById('commentSongCoverFallback');
  if (!coverEl) return;
  const url = String(coverUrl || '').trim();
  if (url) {
    coverEl.onerror = function () {
      coverEl.style.display = 'none';
      if (fallbackEl) fallbackEl.style.display = 'flex';
    };
    coverEl.onload = function () {
      coverEl.style.display = 'block';
      if (fallbackEl) fallbackEl.style.display = 'none';
    };
    if (coverEl.getAttribute('src') !== url) {
      coverEl.src = url;
    } else if (coverEl.complete && coverEl.naturalWidth > 0) {
      coverEl.style.display = 'block';
      if (fallbackEl) fallbackEl.style.display = 'none';
    }
  } else {
    coverEl.onerror = null;
    coverEl.onload = null;
    coverEl.removeAttribute('src');
    coverEl.style.display = 'none';
    if (fallbackEl) fallbackEl.style.display = 'flex';
  }
}

function syncCommentSongCard(explicitSong) {
  const song = explicitSong || commentState.targetSong || getCommentPlayingSong();
  const nameEl = document.getElementById('commentSongTitle');
  const artistEl = document.getElementById('commentSongArtist');
  const rawTitle = (song && song.title) ? String(song.title).trim() : '';
  const cleanArtist = song
    ? ((typeof formatCleanArtist === 'function') ? formatCleanArtist(song.artist || '') : (song.artist || ''))
    : '';
  if (nameEl) nameEl.textContent = rawTitle || '灵犀音乐';
  if (artistEl) artistEl.textContent = cleanArtist || (song && song.artist) || '未知歌手';

  let coverUrl = song ? (song.cover || song.pic || '') : '';
  const playingSong = getCommentPlayingSong();
  const isSameAsPlaying = !!(song && playingSong && (
    (song.id && playingSong.id && String(song.id) === String(playingSong.id))
    || (song.title && playingSong.title && song.title === playingSong.title)
  ));
  if (!coverUrl && isSameAsPlaying && typeof currentAppliedCoverUrl === 'string' && currentAppliedCoverUrl) {
    coverUrl = currentAppliedCoverUrl;
  }
  if (coverUrl && typeof normalizeHighResCoverUrl === 'function' && !(song && song.isLocal)) {
    coverUrl = normalizeHighResCoverUrl(coverUrl);
  }
  applyCommentSongCoverImg(coverUrl);

  /* 若当前歌尚未拿到封面且支持异步补拉，则在后台静默取回后刷新小黑胶封面 */
  if (!coverUrl && song && typeof ensureSongCover === 'function') {
    const snapKey = String(song.id || song.title || '');
    Promise.resolve(ensureSongCover(song)).then(function (fetchedUrl) {
      if (!fetchedUrl) return;
      const nowSong = commentState.targetSong || getCommentPlayingSong();
      const nowKey = nowSong ? String(nowSong.id || nowSong.title || '') : '';
      if (nowKey === snapKey) {
        applyCommentSongCoverImg(fetchedUrl);
      }
    }).catch(function () {});
  }
}
window.syncCommentSongCard = syncCommentSongCard;



function syncCommentSelfAvatar() {
  try {
    const localProf = typeof getLocalUserProfile === 'function' ? getLocalUserProfile() : { avatarUrl: '' };
    const netease = typeof getNeteaseAccountState === 'function' ? getNeteaseAccountState() : { loggedIn: false };
    const displayAvatar = (netease && netease.loggedIn && netease.avatarUrl) ? netease.avatarUrl : (localProf && localProf.avatarUrl ? localProf.avatarUrl : '');
    const imgEl = document.getElementById('commentSelfAvatarImg');
    const fallbackEl = document.getElementById('commentSelfAvatarFallback');
    if (fallbackEl && !fallbackEl.innerHTML) {
      if (typeof getCleanListenerAvatarSvg === 'function') {
        fallbackEl.innerHTML = getCleanListenerAvatarSvg(18);
      } else {
        fallbackEl.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8.5" r="3.6"/><path d="M5.5 19.5c1.3-3.2 3.8-4.8 6.5-4.8s5.2 1.6 6.5 4.8"/></svg>';
      }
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
  } catch (e) {}
}

/* 明确指定回复对象：点某条评论后，发出的内容会挂到这条评论下面 */
function openCommentReplyTo(commentId, nick) {
  const cid = String(commentId || '');
  currentReplyCommentId = /^\d+$/.test(cid) ? cid : null;
  currentSubReplyTargetNick = nick ? String(nick) : null;
  openCommentActiveSheet(nick ? ('@' + nick) : '');
}
window.openCommentReplyTo = openCommentReplyTo;

function focusCommentComposer(prefix) {
  openCommentActiveSheet(prefix);
}
window.focusCommentComposer = focusCommentComposer;

/* 底部 1:1 hhznx 纯白悬浮单胶囊直输逻辑 */
function openCommentActiveSheet(replyPrefix) {
  const input = document.getElementById('commentInlineInput');
  if (!input) return;
  const prefix = replyPrefix ? String(replyPrefix) : '';
  const mention = prefix.indexOf('@') === 0 ? prefix.replace(/^@/, '').trim() : '';
  if (mention) {
    /* 真正把 @昵称 写进输入框，用户一眼能看到回复对象，发出时也会带上 beReplied 结构 */
    input.value = '@' + mention + ' ';
    try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}
    input.placeholder = '回复 ' + mention + '...';
  } else if (currentSubReplyTargetNick) {
    input.placeholder = '回复 ' + currentSubReplyTargetNick + '...';
  } else {
    input.placeholder = '说点什么...';
  }
  if (typeof handleInlineCommentInput === 'function') handleInlineCommentInput(input);
  try { input.focus(); } catch (e) {}
}

function closeCommentActiveSheet() {
  const input = document.getElementById('commentInlineInput');
  if (input) {
    try { input.blur(); } catch (e) {}
  }
}

function handleInlineCommentInput(el) {
  const btn = document.getElementById('commentInlineSendBtn');
  const raw = el ? (el.value || '') : '';
  const hasText = !!raw.trim().length;
  if (btn) btn.classList.toggle('has-text', hasText);
  /* 用户把内容全删掉，回复目标一并复位，避免下一条变成误回复 */
  if (!hasText) {
    currentReplyCommentId = null;
    currentSubReplyTargetNick = null;
    if (el) el.placeholder = '说点什么...';
  }
}

/* 手动在输入框敲 @昵称 也算指定回复对象 */
function resolveReplyTargetByMention(text) {
  const m = String(text || '').match(/^@([^\s@]{1,30})\s+/);
  if (!m) return null;
  const want = m[1].trim();
  if (!want) return null;
  let hit = null;
  try {
    if (commentState && commentState.allCommentsMap && commentState.allCommentsMap.forEach) {
      commentState.allCommentsMap.forEach(function (c) {
        if (hit || !c || !c.commentId) return;
        const nick = (c.user && c.user.nickname) ? String(c.user.nickname) : '';
        if (nick && nick === want) hit = c;
      });
    }
  } catch (e) {}
  if (!hit) return null;
  return { id: String(hit.commentId), nick: want };
}

function handleSendInlineComment() {
  const input = document.getElementById('commentInlineInput');
  const val = input ? (input.value || '').trim() : '';
  if (!val) return;
  let replyId = currentReplyCommentId;
  if (!replyId) {
    const hit = resolveReplyTargetByMention(val);
    if (hit) {
      replyId = hit.id;
      currentSubReplyTargetNick = hit.nick;
    }
  }
  if (typeof isNeteaseAccountLoggedIn === 'function' && isNeteaseAccountLoggedIn()
      && typeof submitNeteaseComment === 'function') {
    submitNeteaseComment(val, replyId, input);
    return;
  }
  if (typeof toast === 'function') {
    toast('发布评论需登录小芸音乐账号，可在「我的」页连接账号');
  }
  if (input) {
    input.value = '';
    handleInlineCommentInput(input);
    try { input.blur(); } catch (e) {}
  }
}

window.openCommentActiveSheet = openCommentActiveSheet;
window.closeCommentActiveSheet = closeCommentActiveSheet;
window.handleInlineCommentInput = handleInlineCommentInput;
window.handleSendInlineComment = handleSendInlineComment;
window.handleSheetInputChanged = handleInlineCommentInput;
window.handleSendSheetComment = handleSendInlineComment;

