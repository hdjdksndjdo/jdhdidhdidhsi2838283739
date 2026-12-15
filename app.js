/**
 * MUSIC ARCHIVE - Frontend Application Logic (GitHub Pages + GAS API / Schema v2.4)
 */
const GAS_API_URL = 'https://script.google.com/macros/s/AKfycbwcbk3SyPdkARq5OhDIFOa83xJ_XxYM1fQwD1Cy-8kQ0I5___d0BUTlP0MGyqf0R1zJFg/exec';

let DB = null;

const state = {
  activeTab: 'home',
  activeArtistId: localStorage.getItem('ma_active_artist') || 'yuuri',
  visibleArtistIds: JSON.parse(localStorage.getItem('ma_visible_artists') || 'null'),
  preferredPlayer: localStorage.getItem('ma_preferred_player') || 'spotify',
  selectedSongId: null,
  carouselIndex: 0,
  homeTimelineFilter: 'ALL',
  songQuery: '',
  songAlbumFilter: 'ALL',
  songOriginalOnly: true,
  songFilterAward: false,
  songFilterTieup: false,
  songFilterTft: false,
  songFilterLiveVideo: false,
  songSort: 'release_desc',
  setlistSubTab: 'events',
  setlistSongFilter: '',
  setlistVenueQuery: '',
  setlistTypeFilter: 'ALL',
  compareEventA: '',
  compareEventB: '',
  awardsSubTab: 'awards',
  awardsQuery: '',
  ytQuery: '',
  ytCategory: 'ALL',
  ytSort: 'views_desc',
  ytFilterGuest: false,
  ytFilterFav: false,
  ytFilterTimestamp: false,
  favorites: {
    songs: JSON.parse(localStorage.getItem('ma_fav_songs') || '["dry_flower","betelgeuse"]'),
    videos: JSON.parse(localStorage.getItem('ma_fav_videos') || '["w0aMENa7niY"]'),
    lives: JSON.parse(localStorage.getItem('ma_fav_lives') || '["2026-09-06-fujiq-d2"]')
  },
  adminPin: '',
  customLogoUrl: localStorage.getItem('ma_custom_logo_url') || '',
  myPredictions: JSON.parse(localStorage.getItem('ma_my_predictions_v1') || '[]'),
  predictionMode: 'my', // ← ここにカンマを足す
  showMyStatsInSongs: localStorage.getItem('ma_show_mystats_songs') !== 'false' // ← この1行を追加
};

const coverCache = JSON.parse(localStorage.getItem('ma_apple_cover_cache_v1') || '{}');
const coverFetchQueue = new Set();
let isFetchingCovers = false;

async function callGasPost(bodyObj) {
  if (!GAS_API_URL || !GAS_API_URL.startsWith('http')) {
    return { ok: false, error: 'app.js の1行目に GAS_API_URL を設定してください。' };
  }
  const res = await fetch(GAS_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(bodyObj)
  });
  return await res.json();
}

async function initApp() {
  const cachedStr = localStorage.getItem('ma_db_cache_v24');
  if (cachedStr) {
    try { onDataLoaded(JSON.parse(cachedStr)); } catch (e) {}
  }

  try {
    const res = await fetch(GAS_API_URL, { method: 'GET', redirect: 'follow' });
    const json = await res.json();
    if (json && json.ok && json.exists && json.data) {
      localStorage.setItem('ma_db_cache_v24', JSON.stringify(json.data));
      onDataLoaded(json.data);
    } else if (json && json.ok && !json.exists) {
      const initial = getInitialMasterData();
      const initRes = await callGasPost({ action: 'init', initialData: initial });
      const finalData = (initRes && initRes.ok && initRes.data) ? initRes.data : initial;
      localStorage.setItem('ma_db_cache_v24', JSON.stringify(finalData));
      onDataLoaded(finalData);
    } else if (!DB) {
      onDataLoaded(getInitialMasterData());
    }
  } catch (e) {
    if (!DB) onDataLoaded(getInitialMasterData());
  }
}

function onDataLoaded(data) {
  DB = data;
  if (!state.visibleArtistIds || !Array.isArray(state.visibleArtistIds) || state.visibleArtistIds.length === 0) {
    state.visibleArtistIds = DB.artists.map(a => a.artist_id);
  }
  if (state.activeArtistId !== 'ALL' && !DB.artists.some(a => a.artist_id === state.activeArtistId)) {
    state.activeArtistId = DB.artists[0] ? DB.artists[0].artist_id : 'ALL';
  }
  const loader = document.getElementById('loading-overlay');
  if (loader) loader.style.display = 'none';

  updateHeaderUI();
  updateFavBadge();
  renderApp();
  startCarouselAutoPlay();
}

function getVisibleArtists() {
  const ids = state.visibleArtistIds || [];
  const list = DB.artists.filter(a => ids.includes(a.artist_id));
  return list.length > 0 ? list : DB.artists;
}
function getActiveArtistObj() {
  if (state.activeArtistId === 'ALL') return null;
  return DB.artists.find(a => a.artist_id === state.activeArtistId) || null;
}
function getScopedItems(arr) {
  if (!Array.isArray(arr)) return [];
  if (state.activeArtistId === 'ALL') {
    const visible = new Set(getVisibleArtists().map(a => a.artist_id));
    return arr.filter(item => visible.has(item.artist_id));
  }
  return arr.filter(item => item.artist_id === state.activeArtistId);
}
function getArtistName(artistId) {
  const a = DB.artists.find(x => x.artist_id === artistId);
  return a ? a.name : '';
}
function getArtistImage(artist) {
  if (!artist) return null;
  if (artist.image_url) return artist.image_url;
  if (artist.image_yt_id) return `https://i.ytimg.com/vi/${artist.image_yt_id}/hqdefault.jpg`;
  return null;
}
function extractYtId(url) {
  if (!url) return null;
  const m = url.match(/(?:v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}
function getSongCoverUrl(song) {
  if (song.cover_url) return song.cover_url;
  if (coverCache[song.song_id] && coverCache[song.song_id] !== 'NONE') return coverCache[song.song_id];
  const l = song.links || {};
  const candidate = l.yt_mv || l.yt_tft || l.yt_audio || (l.yt_lives && l.yt_lives[0] ? l.yt_lives[0].url : null);
  const vid = extractYtId(candidate);
  return vid ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : null;
}

function queueAppleCoverFetch(song) {
  if (!song || song.cover_url || coverCache[song.song_id] || coverFetchQueue.has(song.song_id)) return;
  coverFetchQueue.add(song.song_id);
  processCoverQueue();
}

async function processCoverQueue() {
  if (isFetchingCovers || coverFetchQueue.size === 0) return;
  isFetchingCovers = true;
  while (coverFetchQueue.size > 0) {
    const songId = coverFetchQueue.values().next().value;
    coverFetchQueue.delete(songId);
    const song = DB.songs.find(s => s.song_id === songId);
    if (!song || song.cover_url || coverCache[songId]) continue;

    const artistName = getArtistName(song.artist_id);
    const cleanTitle = song.title.replace(/\s*-.*ver\.-|\s*\(.*?\)/gi, '').trim();
    const term = encodeURIComponent(`${artistName} ${cleanTitle}`);
    try {
      const res = await fetch(`https://itunes.apple.com/search?term=${term}&country=jp&entity=song&limit=1`);
      if (res.ok) {
        const json = await res.json();
        if (json.results && json.results[0] && json.results[0].artworkUrl100) {
          const hq = json.results[0].artworkUrl100.replace('100x100bb', '600x600bb');
          coverCache[songId] = hq;
          localStorage.setItem('ma_apple_cover_cache_v1', JSON.stringify(coverCache));
          document.querySelectorAll(`img[data-cover-song="${songId}"]`).forEach(img => {
            img.src = hq;
            img.style.display = 'block';
            if (img.nextElementSibling) img.nextElementSibling.style.display = 'none';
          });
        } else {
          coverCache[songId] = 'NONE';
          localStorage.setItem('ma_apple_cover_cache_v1', JSON.stringify(coverCache));
        }
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 350));
  }
  isFetchingCovers = false;
}

function renderJacketHtml(song, sizeClass = 'w-20 h-20') {
  queueAppleCoverFetch(song);
  const url = getSongCoverUrl(song);
  return `
    <div class="${sizeClass} rounded-lg overflow-hidden bg-slate-100 border border-slate-200 flex-shrink-0 relative">
      <img data-cover-song="${song.song_id}" src="${url || ''}" alt="${escapeHtml(song.title)}"
           class="w-full h-full object-cover" style="${url ? '' : 'display:none;'}"
           onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
      <div style="${url ? 'display:none;' : 'display:flex;'}" class="w-full h-full items-center justify-center bg-slate-800 text-white p-2 text-center flex-col">
        <span class="text-[9px] font-bold leading-tight line-clamp-2">${escapeHtml(song.title)}</span>
      </div>
    </div>
  `;
}

function getSpotifyUrl(song) {
  return (song.links && song.links.spotify) || `https://open.spotify.com/search/${encodeURIComponent(getArtistName(song.artist_id) + ' ' + song.title)}`;
}
function getYtmUrl(song) {
  return (song.links && song.links.ytm) || `https://music.youtube.com/search?q=${encodeURIComponent(getArtistName(song.artist_id) + ' ' + song.title)}`;
}
function getPreferredAudioUrl(song) {
  return state.preferredPlayer === 'ytm' ? getYtmUrl(song) : getSpotifyUrl(song);
}
function getYoutubePrimaryUrl(song) {
  const l = song.links || {};
  return l.yt_mv || l.yt_tft || l.yt_audio || (l.yt_lives && l.yt_lives[0] ? l.yt_lives[0].url : `https://www.youtube.com/results?search_query=${encodeURIComponent(getArtistName(song.artist_id) + ' ' + song.title)}`);
}
function formatTieupText(tieup) {
  if (!tieup) return '';
  if (typeof tieup === 'string') return tieup;
  if (Array.isArray(tieup)) return tieup.map(t => `${t.work_title || ''}${t.role ? ' ' + t.role : ''}`).filter(Boolean).join(' / ');
  return '';
}
function formatNumberJa(num) {
  if (num === null || num === undefined) return '---';
  if (num >= 100000000) return (num / 100000000).toFixed(2) + '億回';
  if (num >= 10000) return Math.round(num / 10000).toLocaleString() + '万回';
  return Number(num).toLocaleString() + '回';
}
function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
function escapeJs(str) {
  return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;').replace(/\r?\n/g, ' ');
}
function timestampToSeconds(ts) {
  if (!ts || ts === '00:00') return 0;
  const p = ts.split(':').map(Number);
  if (p.length === 2) return p[0] * 60 + p[1];
  if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
  return 0;
}

function getSongLiveStats(songId) {
  const song = DB.songs.find(s => s.song_id === songId);
  const artistLives = DB.lives.filter(l => l.status === 'completed' && (!song || l.artist_id === song.artist_id));
  const total = artistLives.length;
  const matchedEvents = [];
  artistLives.forEach(ev => {
    (ev.setlist || []).forEach(item => {
      if (item.song_id === songId) {
        matchedEvents.push({ event_id: ev.event_id, date: ev.date, title: ev.title, type: ev.type, venue: ev.venue, no: item.no, note: item.note });
      }
    });
  });
  const count = matchedEvents.length;
  const rate = total > 0 ? Math.round((count / total) * 100) : 0;
  const onemanTotal = artistLives.filter(e => e.type === 'ワンマン' || e.type === 'ツアー').length;
  const fesTotal = artistLives.filter(e => e.type === 'フェス').length;
  const overseasTotal = artistLives.filter(e => e.type === '海外').length;
  return {
    count, total, rate, matchedEvents,
    onemanRate: onemanTotal ? Math.round((matchedEvents.filter(e => e.type === 'ワンマン' || e.type === 'ツアー').length / onemanTotal) * 100) : 0,
    fesRate: fesTotal ? Math.round((matchedEvents.filter(e => e.type === 'フェス').length / fesTotal) * 100) : 0,
    overseasRate: overseasTotal ? Math.round((matchedEvents.filter(e => e.type === '海外').length / overseasTotal) * 100) : 0
  };
}

function updateHeaderUI() {
  const activeArt = getActiveArtistObj();
  const color = activeArt ? (activeArt.theme_color || '#005BAC') : '#0F172A';
  document.documentElement.style.setProperty('--theme-color', color);

  const badge = document.getElementById('header-brand-badge');
  const title = document.getElementById('header-brand-title');
  const upd = document.getElementById('header-updated-at');
  if (badge) {
    if (state.customLogoUrl) {
      badge.innerHTML = `<img src="${escapeHtml(state.customLogoUrl)}" class="w-full h-full object-cover rounded-md" onerror="this.remove();">`;
    } else {
      badge.textContent = activeArt ? activeArt.short_name.slice(0, 2).toUpperCase() : 'ALL';
    }
  }
  if (title) title.textContent = activeArt ? `${activeArt.name} ARCHIVE` : 'MUSIC ARCHIVE';
  if (upd) upd.textContent = `UPDATED ${DB.updated_at || ''}`;

  const pDot = document.getElementById('player-toggle-dot');
  const pLbl = document.getElementById('player-toggle-label');
  if (pDot && pLbl) {
    if (state.preferredPlayer === 'ytm') {
      pDot.className = 'w-2 h-2 rounded-full bg-rose-600';
      pLbl.textContent = 'YT Music';
    } else {
      pDot.className = 'w-2 h-2 rounded-full bg-emerald-500';
      pLbl.textContent = 'Spotify';
    }
  }

  const bar = document.getElementById('artist-switcher-bar');
  const visibleArtists = getVisibleArtists();
  if (bar) {
    const allActive = state.activeArtistId === 'ALL';
    bar.innerHTML = `
      <button onclick="switchArtist('ALL')" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap border transition ${allActive ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'}">
        <span>ALL (${visibleArtists.length})</span>
      </button>
      ${visibleArtists.map(a => {
        const isAct = state.activeArtistId === a.artist_id;
        const img = getArtistImage(a);
        return `
          <button onclick="switchArtist('${a.artist_id}')" class="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap border transition ${isAct ? 'text-white' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'}"
                  style="${isAct ? `background-color:${a.theme_color || '#005BAC'};border-color:${a.theme_color || '#005BAC'};` : ''}">
            ${img ? `<img src="${img}" alt="" class="w-5 h-5 rounded-full object-cover bg-slate-200 flex-shrink-0">` : `<span class="w-5 h-5 rounded-full bg-slate-200 text-slate-700 text-[9px] flex items-center justify-center font-extrabold">${a.short_name.slice(0,1)}</span>`}
            <span>${escapeHtml(a.short_name)}</span>
          </button>
        `;
      }).join('')}
    `;
  }

  const ytTab = document.getElementById('nav-tab-youtube');
  if (ytTab) ytTab.style.display = 'inline-block';
}

function switchArtist(artistId) {
  state.activeArtistId = artistId;
  localStorage.setItem('ma_active_artist', artistId);
  state.songAlbumFilter = 'ALL';
  state.setlistSongFilter = '';
  state.carouselIndex = 0;
  if (state.activeTab === 'song_detail') state.activeTab = 'songs';
  updateHeaderUI();
  renderApp();
}

function togglePreferredPlayer() {
  state.preferredPlayer = state.preferredPlayer === 'spotify' ? 'ytm' : 'spotify';
  localStorage.setItem('ma_preferred_player', state.preferredPlayer);
  updateHeaderUI();
  renderApp();
  showToast(`メイン再生を ${state.preferredPlayer === 'ytm' ? 'YouTube Music' : 'Spotify'} に切り替えました`);
}

function saveFavorites() {
  localStorage.setItem('ma_fav_songs', JSON.stringify(state.favorites.songs));
  localStorage.setItem('ma_fav_videos', JSON.stringify(state.favorites.videos));
  localStorage.setItem('ma_fav_lives', JSON.stringify(state.favorites.lives));
  updateFavBadge();
}
function updateFavBadge() {
  const total = state.favorites.songs.length + state.favorites.videos.length + state.favorites.lives.length;
  const el = document.getElementById('fav-badge-count');
  if (el) el.textContent = total;
}
function toggleFav(category, id, e) {
  if (e) e.stopPropagation();
  const arr = state.favorites[category];
  const idx = arr.indexOf(id);
  if (idx >= 0) { arr.splice(idx, 1); showToast('お気に入りから解除しました'); }
  else { arr.push(id); showToast('お気に入りに追加しました'); }
  saveFavorites();
  renderApp();
}

let toastTimer = null;
function showToast(msg) {
  const box = document.getElementById('toast-box');
  const text = document.getElementById('toast-text');
  text.textContent = msg;
  box.classList.remove('opacity-0'); box.classList.add('opacity-100');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.classList.remove('opacity-100'); box.classList.add('opacity-0'); }, 2400);
}

function copyTextToClipboard(text, label) {
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); showToast(label || 'コピーしました'); }
  catch (err) { showToast('コピーに失敗しました'); }
  document.body.removeChild(ta);
}

function navigateTo(tab, options = {}) {
  state.activeTab = tab;
  if (tab !== 'song_detail') state.selectedSongId = null;
  if (options.songId) { state.activeTab = 'song_detail'; state.selectedSongId = options.songId; }
  if (options.setlistSongFilter !== undefined) { state.setlistSongFilter = options.setlistSongFilter; state.setlistSubTab = 'events'; }
  if (options.openLiveId) openLiveModal(options.openLiveId);

  document.querySelectorAll('.nav-btn').forEach(btn => {
    const btnTab = btn.getAttribute('data-tab');
    const isActive = (state.activeTab === btnTab) || (state.activeTab === 'song_detail' && btnTab === 'songs');
    btn.className = `nav-btn whitespace-nowrap px-3.5 py-2.5 text-xs transition ${isActive ? 'nav-tab-active' : 'nav-tab-inactive'}`;
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
  renderApp();
}

/**
 * ホーム画面
 */
let carouselTimer = null;
function getScopedTimeline() {
  const arts = state.activeArtistId === 'ALL' ? getVisibleArtists() : [getActiveArtistObj()].filter(Boolean);
  const items = [];
  arts.forEach(a => {
    (a.timeline || []).forEach(t => items.push(Object.assign({ artist_id: a.artist_id, artist_name: a.short_name, theme_color: a.theme_color }, t)));
  });
  return items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

function resolveSlideImage(item) {
  if (item.target_type === 'song' && item.target_id) {
    const s = DB.songs.find(x => x.song_id === item.target_id);
    if (s) { queueAppleCoverFetch(s); return getSongCoverUrl(s); }
  }
  if (item.target_type === 'youtube' && item.target_id) return `https://i.ytimg.com/vi/${item.target_id}/hqdefault.jpg`;
  if (item.target_type === 'live' && item.target_id) {
    const l = DB.lives.find(x => x.event_id === item.target_id);
    if (l && l.video_links && l.video_links[0]) {
      const vid = extractYtId(l.video_links[0].url);
      if (vid) return `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
    }
  }
  const art = DB.artists.find(a => a.artist_id === item.artist_id);
  return getArtistImage(art);
}

function startCarouselAutoPlay() {
  clearInterval(carouselTimer);
  carouselTimer = setInterval(() => {
    if (state.activeTab === 'home') {
      const slides = getScopedTimeline().slice(0, 5);
      if (slides.length > 1) {
        state.carouselIndex = (state.carouselIndex + 1) % slides.length;
        updateCarouselDOM();
      }
    }
  }, 4500);
}
function setCarouselSlide(idx) {
  const len = Math.max(1, getScopedTimeline().slice(0, 5).length);
  state.carouselIndex = (idx + len) % len;
  updateCarouselDOM();
  startCarouselAutoPlay();
}
function updateCarouselDOM() {
  const container = document.getElementById('hero-carousel-track');
  if (container) container.style.transform = `translateX(-${state.carouselIndex * 100}%)`;
  document.querySelectorAll('.carousel-dot').forEach((d, i) => {
    d.className = `carousel-dot h-1.5 rounded-full transition-all ${i === state.carouselIndex ? 'w-6 theme-bg' : 'w-1.5 bg-slate-300'}`;
  });
}
function handleTimelineClick(type, id) {
  if (type === 'song' && id) navigateTo('song_detail', { songId: id });
  else if (type === 'live' && id) navigateTo('setlists', { openLiveId: id });
  else if (type === 'youtube') navigateTo('youtube');
}

function renderHomeView() {
  const timeline = getScopedTimeline();
  const slides = timeline.slice(0, 5);
  const filteredTimeline = timeline.filter(item => state.homeTimelineFilter === 'ALL' || item.tag === state.homeTimelineFilter);
  const activeArt = getActiveArtistObj();
  const scopedSongs = getScopedItems(DB.songs);
  const hasSeries = scopedSongs.some(s => s.series);

  return `
    <div class="space-y-5 pt-3 px-3.5">
      ${slides.length > 0 ? `
      <section class="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div class="flex items-center justify-between px-3.5 py-2 border-b border-slate-100 bg-slate-50/70">
          <span class="text-[11px] font-bold tracking-wider text-slate-700 uppercase">LATEST HIGHLIGHTS</span>
          <span class="text-[10px] text-slate-500 font-medium">${DB.updated_at || ''} 更新</span>
        </div>
        <div class="relative overflow-hidden">
          <div id="hero-carousel-track" class="flex transition-transform duration-500 ease-out" style="transform: translateX(-${state.carouselIndex * 100}%);">
            ${slides.map(slide => {
              const imgUrl = resolveSlideImage(slide);
              return `
                <div onclick="handleTimelineClick('${slide.target_type || ''}', '${slide.target_id || ''}')" class="w-full flex-shrink-0 cursor-pointer group">
                  <div class="relative h-48 sm:h-56 bg-slate-900 overflow-hidden">
                    ${imgUrl ? `<img src="${imgUrl}" alt="" class="w-full h-full object-cover opacity-80 group-hover:scale-105 transition duration-500">` : `
                      <div class="w-full h-full flex items-center justify-center" style="background:linear-gradient(135deg, #0F172A, ${slide.theme_color || '#005BAC'});">
                        <span class="text-white/20 font-extrabold text-2xl tracking-widest">${escapeHtml(slide.artist_name || 'ARCHIVE')}</span>
                      </div>
                    `}
                    <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/40 to-transparent"></div>
                    <div class="absolute bottom-0 inset-x-0 p-4 text-white">
                      <div class="flex items-center gap-1.5 mb-1.5">
                        <span class="inline-block px-2 py-0.5 rounded theme-bg text-white text-[10px] font-bold tracking-wider">${escapeHtml(slide.tag || 'NEWS')}</span>
                        <span class="text-[10px] text-slate-300 font-semibold">${escapeHtml(slide.date || '')}</span>
                      </div>
                      <h2 class="text-sm sm:text-base font-bold leading-snug line-clamp-2">${escapeHtml(slide.text)}</h2>
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          ${slides.length > 1 ? `
            <button onclick="setCarouselSlide(state.carouselIndex - 1)" class="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 text-slate-800 shadow flex items-center justify-center">&lt;</button>
            <button onclick="setCarouselSlide(state.carouselIndex + 1)" class="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 text-slate-800 shadow flex items-center justify-center">&gt;</button>
          ` : ''}
        </div>
        <div class="flex items-center justify-center gap-1.5 py-2.5 bg-white">
          ${slides.map((_, i) => `<button onclick="setCarouselSlide(${i})" class="carousel-dot h-1.5 rounded-full transition-all ${i === state.carouselIndex ? 'w-6 theme-bg' : 'w-1.5 bg-slate-300'}"></button>`).join('')}
        </div>
      </section>
      ` : ''}

      ${activeArt && activeArt.tagline ? `
        <section class="portal-card p-3.5 flex items-center gap-3">
          ${getArtistImage(activeArt) ? `<img src="${getArtistImage(activeArt)}" class="w-12 h-12 rounded-full object-cover border border-slate-200 flex-shrink-0">` : ''}
          <div class="min-w-0">
            <div class="text-xs font-extrabold text-slate-900">${escapeHtml(activeArt.name)}</div>
            <p class="text-[11px] text-slate-600 leading-relaxed mt-0.5">${escapeHtml(activeArt.tagline)}</p>
          </div>
        </section>
      ` : ''}

      <section>
        <div class="flex items-center justify-between mb-2.5 px-0.5">
          <h2 class="text-sm font-bold text-slate-900">ピックアップ機能</h2>
          <span class="text-[11px] text-slate-500">全データ相互リンク対応</span>
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <button onclick="state.setlistSubTab='prediction'; navigateTo('setlists');" class="portal-card p-3.5 text-left flex flex-col justify-between">
            <div><span class="inline-block px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold mb-1.5">PREDICTION</span><div class="text-xs font-bold text-slate-900 leading-snug">ライブ予想＆採用率</div></div>
            <div class="text-[10px] text-slate-500 mt-2 flex items-center justify-between"><span>全公演の披露率統計</span><span class="text-emerald-700 font-bold">&gt;</span></div>
          </button>
          <button onclick="state.setlistSubTab='compare'; navigateTo('setlists');" class="portal-card p-3.5 text-left flex flex-col justify-between">
            <div><span class="inline-block px-2 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-bold mb-1.5">COMPARE</span><div class="text-xs font-bold text-slate-900 leading-snug">2公演セトリ比較</div></div>
            <div class="text-[10px] text-slate-500 mt-2 flex items-center justify-between"><span>Day1・Day2差分抽出</span><span class="text-amber-700 font-bold">&gt;</span></div>
          </button>
          <button onclick="navigateTo('favorites')" class="portal-card p-3.5 text-left flex flex-col justify-between">
            <div><span class="inline-block px-2 py-0.5 rounded bg-rose-50 text-rose-600 text-[10px] font-bold mb-1.5">MY ARCHIVE</span><div class="text-xs font-bold text-slate-900 leading-snug">お気に入り＆参戦集計</div></div>
            <div class="text-[10px] text-slate-500 mt-2 flex items-center justify-between"><span>生で聴いた曲を自動集計</span><span class="text-rose-600 font-bold">&gt;</span></div>
          </button>
          ${hasSeries ? `
            <button onclick="navigateTo('story_guide')" class="portal-card p-3.5 text-left flex flex-col justify-between">
              <div><span class="inline-block px-2 py-0.5 rounded bg-sky-50 theme-text text-[10px] font-bold mb-1.5">STORY GUIDE</span><div class="text-xs font-bold text-slate-900 leading-snug">ストーリー時系列ガイド</div></div>
              <div class="text-[10px] text-slate-500 mt-2 flex items-center justify-between"><span>シリーズ楽曲を章順に解説</span><span class="theme-text font-bold">&gt;</span></div>
            </button>
          ` : `
            <button onclick="navigateTo('songs')" class="portal-card p-3.5 text-left flex flex-col justify-between">
              <div><span class="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold mb-1.5">DISCOGRAPHY</span><div class="text-xs font-bold text-slate-900 leading-snug">全楽曲データベース</div></div>
              <div class="text-[10px] text-slate-500 mt-2 flex items-center justify-between"><span>収録 ${scopedSongs.length}曲を検索</span><span class="theme-text font-bold">&gt;</span></div>
            </button>
          `}
        </div>
      </section>

      <section class="portal-card overflow-hidden">
        <div class="px-3.5 pt-3.5 pb-2 border-b border-slate-100">
          <div class="flex items-center justify-between mb-2.5">
            <h2 class="text-sm font-bold text-slate-900">更新情報・アーカイブ履歴</h2>
            <span class="text-[10px] text-slate-400">タップで詳細へ移動</span>
          </div>
          <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            ${['ALL', 'LIVE', 'RECORD', 'RELEASE', 'YOUTUBE'].map(tag => {
              const lbl = { ALL: 'すべて', LIVE: 'ライブ', RECORD: '記録達成', RELEASE: 'リリース', YOUTUBE: 'YouTube' }[tag];
              const act = state.homeTimelineFilter === tag;
              return `<button onclick="state.homeTimelineFilter='${tag}'; renderApp();" class="px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition ${act ? 'theme-bg text-white' : 'bg-slate-100 text-slate-600'}">${lbl}</button>`;
            }).join('')}
          </div>
        </div>
        <div class="divide-y divide-slate-100">
          ${filteredTimeline.length > 0 ? filteredTimeline.map(item => `
            <button onclick="handleTimelineClick('${item.target_type || ''}', '${item.target_id || ''}')" class="w-full px-3.5 py-3 text-left hover:bg-slate-50 transition flex items-start justify-between gap-3">
              <div class="space-y-1">
                <div class="flex items-center gap-2">
                  <span class="text-[11px] font-semibold text-slate-400">${escapeHtml(item.date || '')}</span>
                  <span class="px-1.5 py-0.2 rounded border border-slate-200 bg-slate-50 text-slate-700 text-[9px] font-bold">${escapeHtml(item.tag || 'INFO')}</span>
                  ${state.activeArtistId === 'ALL' ? `<span class="text-[10px] font-bold theme-text">${escapeHtml(item.artist_name)}</span>` : ''}
                </div>
                <p class="text-xs font-medium text-slate-800 leading-relaxed">${escapeHtml(item.text)}</p>
              </div>
              <span class="text-slate-400 text-xs mt-2 font-bold">&gt;</span>
            </button>
          `).join('') : `<div class="p-6 text-center text-xs text-slate-400">表示できる更新情報はありません。</div>`}
        </div>
      </section>

      ${activeArt && activeArt.official_links && activeArt.official_links.length > 0 ? `
        <section class="portal-card p-3.5">
          <h2 class="text-sm font-bold text-slate-900 mb-2.5">公式リンク・配信プラットフォーム</h2>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            ${activeArt.official_links.map(link => `
              <a href="${link.url}" target="_blank" rel="noopener noreferrer" class="flex items-center justify-between px-3 py-2.5 rounded-lg border border-slate-200 bg-slate-50/60 hover:bg-slate-100 text-xs font-medium text-slate-800 transition">
                <span class="truncate pr-2">${escapeHtml(link.label)}</span>
                <span class="text-slate-400 text-[10px] font-bold">&gt;</span>
              </a>
            `).join('')}
          </div>
        </section>
      ` : ''}
    </div>
  `;
}

/**
 * 楽曲一覧・詳細
 */
function getFilteredSongs() {
  const scoped = getScopedItems(DB.songs);
  let filtered = scoped.filter(song => {
    if (state.songOriginalOnly && song.version_type && song.version_type !== 'original' && state.songAlbumFilter === 'ALL' && !state.songQuery) return false;
    if (state.songQuery) {
      const q = state.songQuery.toLowerCase();
      const hit = (song.title || '').toLowerCase().includes(q)
        || formatTieupText(song.tieup).toLowerCase().includes(q)
        || (song.description || '').toLowerCase().includes(q)
        || getArtistName(song.artist_id).toLowerCase().includes(q);
      if (!hit) return false;
    }
    if (state.songAlbumFilter !== 'ALL' && song.album !== state.songAlbumFilter) return false;
    if (state.songFilterAward && (!song.records || song.records.length === 0)) return false;
    if (state.songFilterTieup && !formatTieupText(song.tieup)) return false;
    if (state.songFilterTft && !(song.links && song.links.yt_tft)) return false;
    if (state.songFilterLiveVideo && !(song.links && song.links.yt_lives && song.links.yt_lives.length > 0)) return false;
    return true;
  });

  return [...filtered].sort((a, b) => {
    const ma = a.metrics || {}, mb = b.metrics || {};
    if (state.songSort === 'release_desc') return (b.release_date || '0000').localeCompare(a.release_date || '0000');
    if (state.songSort === 'bb_desc') return (mb.bb_streams_oku || 0) - (ma.bb_streams_oku || 0);
    if (state.songSort === 'spotify_desc') return (mb.spotify_streams || 0) - (ma.spotify_streams || 0);
    if (state.songSort === 'yt_desc') return (mb.yt_mv_views || 0) - (ma.yt_mv_views || 0);
    if (state.songSort === 'live_desc') return getSongLiveStats(b.song_id).count - getSongLiveStats(a.song_id).count;
    if (state.songSort === 'my_plays_desc' && window.MyStats) return window.MyStats.getSongPlayCount(b.song_id) - window.MyStats.getSongPlayCount(a.song_id);
    return 0;
  });
}

function renderSongsListItemsHtml(filtered) {
  if (filtered.length === 0) return `<div class="portal-card p-8 text-center text-xs text-slate-500">条件に一致する楽曲が見つかりませんでした。</div>`;
  const audioLabel = state.preferredPlayer === 'ytm' ? 'YT Music' : 'Spotify';
  const audioCls = state.preferredPlayer === 'ytm' ? 'bg-slate-900 text-white' : 'bg-emerald-50 text-emerald-700';

  return filtered.map(song => {
    const liveStats = getSongLiveStats(song.song_id);
    const year = song.release_date ? song.release_date.slice(0, 4) : '未配信';
    const isFav = state.favorites.songs.includes(song.song_id);
    const m = song.metrics || {};
    const tieupStr = formatTieupText(song.tieup);

    return `
      <article onclick="navigateTo('song_detail', { songId: '${song.song_id}' })" class="portal-card p-3 cursor-pointer hover:border-slate-400">
        <div class="flex gap-3">
          ${renderJacketHtml(song, 'w-20 h-20 sm:w-24 sm:h-24')}
          <div class="flex-1 min-w-0 flex flex-col justify-between">
            <div>
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <span class="text-[10px] font-semibold text-slate-400 block truncate">
                    ${state.activeArtistId === 'ALL' ? escapeHtml(getArtistName(song.artist_id)) + ' ・ ' : ''}${year} ・ ${escapeHtml(song.album || '')}
                  </span>
                  <h3 class="text-sm font-bold text-slate-900 leading-snug mt-0.5">${escapeHtml(song.title)}</h3>
                </div>
                <button onclick="toggleFav('songs', '${song.song_id}', event)" class="p-1 rounded-full hover:bg-slate-100 flex-shrink-0">
                  <svg class="w-4 h-4 ${isFav ? 'text-rose-500 fill-current' : 'text-slate-300'}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"/>
                  </svg>
                </button>
              </div>
              ${tieupStr ? `<p class="text-[10px] text-slate-500 truncate mt-0.5">${escapeHtml(tieupStr)}</p>` : ''}
              <div class="mt-1.5 space-y-1">
                ${m.bb_streams_oku ? `<span class="inline-block px-2 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-900 text-[10px] font-extrabold">Billboard累計 ${m.bb_streams_oku}億回突破</span>` : ''}
                <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                  <span>Spotify: <strong class="text-slate-800">${formatNumberJa(m.spotify_streams)}</strong></span>
                  <span>YouTube: <strong class="text-slate-800">${formatNumberJa(m.yt_mv_views)}</strong></span>
                </div>
                <div class="flex flex-wrap items-center gap-1.5">
                  ${liveStats.total > 0 ? `<span class="inline-block px-2 py-0.5 rounded bg-sky-50 theme-text text-[10px] font-bold">ライブ採用: ${liveStats.count}/${liveStats.total}公演 (${liveStats.rate}%)</span>` : ''}
                  ${window.MyStats ? window.MyStats.renderSongBadgeHtml(song.song_id) : ''}
                </div>
              </div>
            </div>
            <div class="flex items-center gap-2 mt-2 pt-2 border-t border-slate-100" onclick="event.stopPropagation()">
              <a href="${getYoutubePrimaryUrl(song)}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold">YouTube</a>
              <a href="${getPreferredAudioUrl(song)}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1 rounded ${audioCls} text-[10px] font-bold">${audioLabel}</a>
              <span class="ml-auto text-[11px] font-bold theme-text">詳細 &gt;</span>
            </div>
          </div>
        </div>
      </article>
    `;
  }).join('');
}

function updateSongsListPartial() {
  const filtered = getFilteredSongs();
  const c = document.getElementById('songs-result-count');
  const l = document.getElementById('songs-list-container');
  if (c) c.textContent = filtered.length;
  if (l) l.innerHTML = renderSongsListItemsHtml(filtered);
}

function renderSongsListView() {
  const scoped = getScopedItems(DB.songs);
  const albums = ['ALL', ...Array.from(new Set(scoped.map(s => s.album).filter(Boolean)))];
  const filtered = getFilteredSongs();

  return `
    <div class="pt-3 px-3.5 space-y-3">
      <section class="portal-card p-3.5 space-y-3">
        <div class="flex items-center justify-between">
          <h1 class="text-sm font-bold text-slate-900">楽曲データベース</h1>
          <button onclick="resetSongFilters()" class="text-[11px] font-semibold theme-text hover:underline">条件をクリア</button>
        </div>
        <input type="search" autocomplete="off" value="${escapeHtml(state.songQuery)}"
               oninput="state.songQuery=this.value; updateSongsListPartial();"
               placeholder="曲名・タイアップ・解説で検索"
               class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm sm:text-xs focus:outline-none focus:bg-white">
        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          ${albums.map(alb => {
            const act = state.songAlbumFilter === alb;
            return `<button onclick="state.songAlbumFilter='${alb.replace(/'/g, "\\'")}'; renderApp();" class="px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap border transition ${act ? 'theme-bg text-white theme-border' : 'bg-white text-slate-600 border-slate-200'}">${alb === 'ALL' ? '全作品' : escapeHtml(alb)}</button>`;
          }).join('')}
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button onclick="state.songOriginalOnly=!state.songOriginalOnly; renderApp();" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border ${state.songOriginalOnly ? 'theme-bg text-white theme-border' : 'bg-slate-50 text-slate-600 border-slate-200'}">オリジナル曲のみ</button>
          <button onclick="state.songFilterAward=!state.songFilterAward; renderApp();" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border ${state.songFilterAward ? 'bg-amber-500 text-white border-amber-500' : 'bg-slate-50 text-slate-600 border-slate-200'}">記録・受賞あり</button>
          <button onclick="state.songFilterTieup=!state.songFilterTieup; renderApp();" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border ${state.songFilterTieup ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 text-slate-600 border-slate-200'}">タイアップあり</button>
          <button onclick="state.songFilterTft=!state.songFilterTft; renderApp();" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border ${state.songFilterTft ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-600 border-slate-200'}">THE FIRST TAKE</button>
          <button onclick="state.showMyStatsInSongs=!state.showMyStatsInSongs; localStorage.setItem('ma_show_mystats_songs', state.showMyStatsInSongs); if(!state.showMyStatsInSongs && state.songSort==='my_plays_desc'){ state.songSort='release_desc'; } renderApp();" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border ${state.showMyStatsInSongs ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-600 border-slate-200'}">🎧 自分の再生分析: ${state.showMyStatsInSongs ? 'ON' : 'OFF'}</button>
        </div>
        <div class="flex items-center justify-between pt-2 border-t border-slate-100">
          <span class="text-xs font-bold text-slate-700"><span id="songs-result-count" class="theme-text text-sm">${filtered.length}</span>件 表示</span>
          <select onchange="state.songSort=this.value; updateSongsListPartial();" class="text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-2 py-1">
            <option value="release_desc" ${state.songSort === 'release_desc' ? 'selected' : ''}>リリース新しい順</option>
            <option value="bb_desc" ${state.songSort === 'bb_desc' ? 'selected' : ''}>Billboard累計順</option>
            <option value="spotify_desc" ${state.songSort === 'spotify_desc' ? 'selected' : ''}>Spotify再生数順</option>
            <option value="yt_desc" ${state.songSort === 'yt_desc' ? 'selected' : ''}>YouTube MV順</option>
            <option value="live_desc" ${state.songSort === 'live_desc' ? 'selected' : ''}>ライブ採用回数順</option>
            ${state.showMyStatsInSongs ? `<option value="my_plays_desc" ${state.songSort === 'my_plays_desc' ? 'selected' : ''}>自分の再生回数順</option>` : ''}
          </select>
        </div>
      </section>
      <section id="songs-list-container" class="space-y-2.5">${renderSongsListItemsHtml(filtered)}</section>
    </div>
  `;
}

function resetSongFilters() {
  state.songQuery = ''; state.songAlbumFilter = 'ALL'; state.songOriginalOnly = true;
  state.songFilterAward = false; state.songFilterTieup = false; state.songFilterTft = false; state.songFilterLiveVideo = false;
  renderApp();
}

function renderSongDetailView(songId) {
  const song = DB.songs.find(s => s.song_id === songId);
  if (!song) return `<div class="p-6 text-center text-xs text-slate-500">楽曲が見つかりません。</div>`;

  const isFav = state.favorites.songs.includes(song.song_id);
  const liveStats = getSongLiveStats(song.song_id);
  const m = song.metrics || {};
  const l = song.links || {};
  const tieupStr = formatTieupText(song.tieup);
  const relatedVideos = DB.youtube_videos.filter(v => (v.songs || []).some(s => s.song_id === song.song_id || s.title === song.title));
  const altVersions = DB.songs.filter(s => s.parent_song_id === song.song_id || (song.parent_song_id && (s.song_id === song.parent_song_id || s.parent_song_id === song.parent_song_id) && s.song_id !== song.song_id));
  const prevSong = song.series && song.series.prev ? DB.songs.find(s => s.song_id === song.series.prev) : null;
  const nextSong = song.series && song.series.next ? DB.songs.find(s => s.song_id === song.series.next) : null;

  return `
    <div class="bg-white min-h-screen">
      <div class="sticky top-[125px] z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-3.5 py-2.5 flex items-center justify-between">
        <button onclick="navigateTo('songs')" class="text-xs font-bold theme-text hover:underline">&lt; 楽曲一覧へ戻る</button>
        <div class="flex items-center gap-1.5">
          <button onclick="if(window.LyricsQuiz){LyricsQuiz.openEditor('${escapeJs(song.song_id)}');}else{showToast('quiz.js追加後に使えます');}" class="px-2 py-1 rounded border border-sky-200 bg-sky-50 text-[10px] font-bold theme-text hover:bg-sky-100">歌詞</button>
          <button onclick="openQuickEditModal('song', '${escapeJs(song.song_id)}')" class="px-2 py-1 rounded border border-slate-200 text-[10px] font-bold text-slate-600 hover:bg-slate-50">編集</button>
          <button onclick="openQuickImageModal('song', '${escapeJs(song.song_id)}')" class="px-2 py-1 rounded border border-slate-200 text-[10px] font-bold text-slate-600 hover:bg-slate-50">ジャケ写</button>
          <button onclick="toggleFav('songs', '${song.song_id}', event)" class="px-2 py-1 rounded border ${isFav ? 'border-rose-200 bg-rose-50 text-rose-600' : 'border-slate-200 text-slate-600'} text-[11px] font-bold">${isFav ? '登録済' : 'お気に入り'}</button>
        </div>
      </div>

      <div class="p-4 space-y-6">
        <section class="space-y-3">
          <div class="flex gap-3.5 items-start">
            ${renderJacketHtml(song, 'w-24 h-24 sm:w-28 sm:h-28')}
            <div class="flex-1 min-w-0">
              <div class="flex flex-wrap gap-1.5 mb-1">
                <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">${escapeHtml(getArtistName(song.artist_id))}</span>
                <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">${escapeHtml(song.album || '')}</span>
              </div>
              <h1 class="text-lg sm:text-xl font-extrabold text-slate-900 leading-snug">${escapeHtml(song.title)}</h1>
              <p class="text-[11px] text-slate-500 mt-1">作詞: ${escapeHtml(song.lyrics || '-')} / 作曲: ${escapeHtml(song.music || '-')}</p>
            </div>
          </div>
          ${song.description ? `<p class="text-xs text-slate-700 leading-relaxed bg-slate-50 p-3.5 rounded-xl border border-slate-100">${escapeHtml(song.description)}</p>` : ''}

          ${song.series ? `
            <div class="p-3.5 rounded-xl border border-sky-200 bg-sky-50/60 space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-bold theme-text">シリーズ関係（${escapeHtml(song.series.name)}）</span>
                <button onclick="navigateTo('story_guide')" class="text-[10px] font-bold theme-text underline">全体を見る</button>
              </div>
              <div class="grid grid-cols-2 gap-2">
                ${prevSong ? `<button onclick="navigateTo('song_detail', { songId: '${prevSong.song_id}' })" class="p-2 rounded-lg bg-white border border-sky-200 text-left"><span class="text-[9px] text-slate-400 font-bold block">PREV</span><span class="text-xs font-bold text-slate-800 truncate block">&lt; ${escapeHtml(prevSong.title)}</span></button>` : `<div class="p-2 rounded-lg bg-white/50 text-[10px] text-slate-400">最初の楽曲</div>`}
                ${nextSong ? `<button onclick="navigateTo('song_detail', { songId: '${nextSong.song_id}' })" class="p-2 rounded-lg bg-white border border-sky-200 text-right"><span class="text-[9px] text-slate-400 font-bold block">NEXT</span><span class="text-xs font-bold text-slate-800 truncate block">${escapeHtml(nextSong.title)} &gt;</span></button>` : `<div class="p-2 rounded-lg bg-white/50 text-[10px] text-slate-400 text-right">最終章</div>`}
              </div>
            </div>
          ` : ''}
        </section>

        <section class="grid grid-cols-2 gap-2">
          <a href="${getYoutubePrimaryUrl(song)}" target="_blank" rel="noopener noreferrer" class="py-2.5 px-3 rounded-xl bg-rose-600 text-white text-xs font-bold text-center">YouTube（公式）</a>
          <a href="${getYtmUrl(song)}" target="_blank" rel="noopener noreferrer" class="py-2.5 px-3 rounded-xl bg-slate-900 text-white text-xs font-bold text-center">YouTube Music</a>
          <a href="${getSpotifyUrl(song)}" target="_blank" rel="noopener noreferrer" class="py-2.5 px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold text-center">Spotify で聴く</a>
          ${l.yt_tft ? `<a href="${l.yt_tft}" target="_blank" rel="noopener noreferrer" class="py-2.5 px-3 rounded-xl border-2 border-slate-900 text-slate-900 text-xs font-extrabold text-center">THE FIRST TAKE</a>` : `<button onclick="navigateTo('setlists', { setlistSongFilter: '${song.song_id}' })" class="py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold">採用ライブ検索</button>`}
        </section>

        ${window.MyStats ? window.MyStats.renderSongDetailCardHtml(song) : ''}

        <section class="space-y-2">
          <h2 class="text-sm font-bold text-slate-900">基本情報・獲得記録</h2>
          <div class="border border-slate-200 rounded-xl overflow-hidden text-xs">
            <div class="grid grid-cols-3 border-b border-slate-200"><div class="bg-slate-50 px-3 py-2.5 font-bold text-slate-600">作詞・作曲</div><div class="col-span-2 px-3 py-2.5">作詞: ${escapeHtml(song.lyrics || '-')} / 作曲: ${escapeHtml(song.music || '-')}</div></div>
            <div class="grid grid-cols-3 border-b border-slate-200"><div class="bg-slate-50 px-3 py-2.5 font-bold text-slate-600">編曲</div><div class="col-span-2 px-3 py-2.5">${escapeHtml(song.arrangement || '-')}</div></div>
            <div class="grid grid-cols-3 border-b border-slate-200"><div class="bg-slate-50 px-3 py-2.5 font-bold text-slate-600">収録作品</div><div class="col-span-2 px-3 py-2.5">${escapeHtml(song.album || '-')}（${escapeHtml(song.release_date || '未確認')}）</div></div>
            <div class="grid grid-cols-3 border-b border-slate-200"><div class="bg-slate-50 px-3 py-2.5 font-bold text-slate-600">タイアップ</div><div class="col-span-2 px-3 py-2.5">${escapeHtml(tieupStr || 'なし')}</div></div>
            <div class="grid grid-cols-3 border-b border-slate-200">
              <div class="bg-slate-50 px-3 py-2.5 font-bold text-slate-600">再生回数</div>
              <div class="col-span-2 px-3 py-2.5 space-y-1">
                ${m.bb_streams_oku ? `<div class="font-extrabold text-amber-800">Billboard累計: ${m.bb_streams_oku}億回突破</div>` : ''}
                <div>Spotify: <strong>${formatNumberJa(m.spotify_streams)}</strong></div>
                <div>YouTube MV: <strong>${formatNumberJa(m.yt_mv_views)}</strong></div>
              </div>
            </div>
            <div class="grid grid-cols-3">
              <div class="bg-slate-50 px-3 py-2.5 font-bold text-slate-600">獲得記録</div>
              <div class="col-span-2 px-3 py-2.5">${(song.records && song.records.length > 0) ? song.records.map(r => `<div class="px-2 py-1 mb-1 rounded bg-amber-50 text-amber-800 font-bold text-[11px]">${escapeHtml(r)}</div>`).join('') : '<span class="text-slate-400">なし</span>'}</div>
            </div>
          </div>
        </section>

        ${altVersions.length > 0 ? `
          <section class="space-y-2">
            <h2 class="text-sm font-bold text-slate-900">関連・別バージョン（${altVersions.length}曲）</h2>
            <div class="space-y-1.5">
              ${altVersions.map(v => `
                <button onclick="navigateTo('song_detail', { songId: '${v.song_id}' })" class="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-left">
                  <span class="text-xs font-bold text-slate-800 truncate">${escapeHtml(v.title)}</span>
                  <span class="text-[10px] font-bold theme-text flex-shrink-0 ml-2">${escapeHtml(v.album || '')} &gt;</span>
                </button>
              `).join('')}
            </div>
          </section>
        ` : ''}

        ${liveStats.total > 0 ? `
          <section class="space-y-2.5">
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-bold text-slate-900">ライブ採用実績（${liveStats.count}/${liveStats.total}公演）</h2>
              <span class="px-2 py-0.5 rounded theme-bg text-white text-[11px] font-bold">採用率 ${liveStats.rate}%</span>
            </div>
            <div class="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-center">
              <div><span class="text-[10px] text-slate-500 block">ワンマン/ツアー</span><span class="text-sm font-extrabold">${liveStats.onemanRate}%</span></div>
              <div class="border-x border-slate-200"><span class="text-[10px] text-slate-500 block">フェス</span><span class="text-sm font-extrabold">${liveStats.fesRate}%</span></div>
              <div><span class="text-[10px] text-slate-500 block">海外</span><span class="text-sm font-extrabold">${liveStats.overseasRate}%</span></div>
            </div>
            ${liveStats.matchedEvents.length > 0 ? `
              <div class="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                ${liveStats.matchedEvents.map(ev => `
                  <div class="p-3 bg-white flex items-center justify-between gap-2">
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5"><span class="text-[11px] font-bold text-slate-500">${ev.date}</span><span class="px-1.5 rounded bg-sky-50 theme-text text-[10px] font-bold">${ev.no}曲目</span></div>
                      <p class="text-xs font-bold text-slate-900 truncate mt-0.5">${escapeHtml(ev.title)}</p>
                    </div>
                    <button onclick="openLiveModal('${ev.event_id}')" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[10px] font-bold flex-shrink-0">セトリ</button>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </section>
        ` : ''}

        ${relatedVideos.length > 0 ? `
          <section class="space-y-2">
            <h2 class="text-sm font-bold text-slate-900">関連YouTube動画（${relatedVideos.length}件）</h2>
            <div class="space-y-2">
              ${relatedVideos.map(v => {
                const entry = (v.songs || []).find(s => s.song_id === song.song_id || s.title === song.title);
                const sec = entry ? timestampToSeconds(entry.timestamp) : 0;
                const jumpUrl = sec > 0 ? `${v.url}&t=${sec}s` : v.url;
                return `
                  <a href="${jumpUrl}" target="_blank" rel="noopener noreferrer" class="flex gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50">
                    <img src="https://i.ytimg.com/vi/${v.video_id}/hqdefault.jpg" class="w-24 h-14 rounded-lg object-cover flex-shrink-0">
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5 mb-0.5">
                        <span class="px-1.5 rounded bg-slate-100 text-[9px] font-bold">${escapeHtml(v.category)}</span>
                        ${entry && entry.timestamp ? `<span class="px-1.5 rounded bg-rose-50 text-rose-700 text-[9px] font-bold">${entry.timestamp}〜</span>` : ''}
                      </div>
                      <div class="text-xs font-bold text-slate-900 line-clamp-2">${escapeHtml(v.title)}</div>
                    </div>
                  </a>
                `;
              }).join('')}
            </div>
          </section>
        ` : ''}
      </div>
    </div>
  `;
}

/**
 * セトリ一覧（部分更新対応・キーボードが閉じない）
 */
function getFilteredSetlistEvents() {
  const lives = getScopedItems(DB.lives);
  return lives.filter(ev => {
    if (state.setlistTypeFilter !== 'ALL') {
      if (state.setlistTypeFilter === '開催予定' && ev.status !== 'upcoming') return false;
      if (state.setlistTypeFilter !== '開催予定' && ev.type !== state.setlistTypeFilter) return false;
    }
    if (state.setlistVenueQuery) {
      const q = state.setlistVenueQuery.toLowerCase();
      if (!`${ev.venue} ${ev.prefecture} ${ev.title} ${ev.guest || ''}`.toLowerCase().includes(q)) return false;
    }
    if (state.setlistSongFilter && !(ev.setlist || []).some(s => s.song_id === state.setlistSongFilter)) return false;
    return true;
  }).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

function renderSetlistEventsItemsHtml(filtered) {
  return filtered.map(ev => {
    const isAtt = state.favorites.lives.includes(ev.event_id);
    return `
      <article onclick="openLiveModal('${ev.event_id}')" class="portal-card p-3.5 cursor-pointer flex items-start justify-between gap-2">
        <div class="min-w-0 space-y-1">
          <div class="flex items-center gap-1.5">
            <span class="text-xs font-extrabold">${ev.date}</span>
            <span class="px-2 py-0.5 rounded text-[10px] font-bold ${ev.status === 'upcoming' ? 'bg-amber-100 text-amber-800' : 'bg-sky-50 theme-text'}">${ev.status === 'upcoming' ? '開催予定' : escapeHtml(ev.type)}</span>
          </div>
          <h3 class="text-xs sm:text-sm font-bold text-slate-900">${escapeHtml(ev.title)}</h3>
          <p class="text-[11px] text-slate-500">${escapeHtml(ev.venue)}（${escapeHtml(ev.prefecture)}）</p>
        </div>
        <div class="flex flex-col items-end gap-2 flex-shrink-0">
          <button onclick="toggleFav('lives', '${ev.event_id}', event)" class="px-2 py-1 rounded border text-[10px] font-bold ${isAtt ? 'bg-rose-50 border-rose-200 text-rose-600' : 'bg-slate-50 border-slate-200 text-slate-500'}">${isAtt ? '参戦済' : '+ 参戦'}</button>
          <span class="text-[11px] font-bold theme-text">${ev.status === 'upcoming' ? '詳細' : `全${(ev.setlist || []).length}曲`} &gt;</span>
        </div>
      </article>
    `;
  }).join('');
}

function updateSetlistEventsPartial() {
  const filtered = getFilteredSetlistEvents();
  const c = document.getElementById('setlist-events-count');
  const l = document.getElementById('setlist-events-container');
  if (c) c.textContent = filtered.length;
  if (l) l.innerHTML = renderSetlistEventsItemsHtml(filtered);
}

function renderSetlistsView() {
  const lives = getScopedItems(DB.lives);
  if (lives.length === 0) return `<div class="pt-6 px-4"><div class="portal-card p-8 text-center text-xs text-slate-500">このアーティストのライブ・セトリデータはまだ登録されていません。</div></div>`;
  const completed = lives.filter(l => l.status === 'completed');
  if (!state.compareEventA && completed[0]) state.compareEventA = completed[0].event_id;
  if (!state.compareEventB && completed[1]) state.compareEventB = completed[1].event_id;

  let body = '';
  if (state.setlistSubTab === 'events') {
    const filtered = getFilteredSetlistEvents();
    const filterSongObj = state.setlistSongFilter ? DB.songs.find(s => s.song_id === state.setlistSongFilter) : null;
    body = `
      <section class="portal-card p-3.5 space-y-2.5">
        <input type="search" autocomplete="off" value="${escapeHtml(state.setlistVenueQuery)}" oninput="state.setlistVenueQuery=this.value; updateSetlistEventsPartial();" placeholder="会場・公演名・ゲストで検索" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm sm:text-xs focus:outline-none focus:bg-white">
        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          ${['ALL', 'ワンマン', 'ツアー', 'フェス', '対バン', '海外', '開催予定'].map(t => `<button onclick="state.setlistTypeFilter='${t}'; renderApp();" class="px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap border ${state.setlistTypeFilter === t ? 'theme-bg text-white theme-border' : 'bg-white text-slate-600 border-slate-200'}">${t === 'ALL' ? '全種別' : t}</button>`).join('')}
        </div>
        ${state.setlistSongFilter ? `
          <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-[11px]">
            <span class="font-bold theme-text truncate">曲で絞り込み中: ${escapeHtml(filterSongObj ? filterSongObj.title : state.setlistSongFilter)}</span>
            <button onclick="state.setlistSongFilter=''; renderApp();" class="px-2 py-0.5 rounded bg-white border border-sky-300 theme-text font-bold flex-shrink-0">解除</button>
          </div>
        ` : ''}
        <div class="text-[11px] font-bold text-slate-600">該当公演: <span id="setlist-events-count" class="theme-text">${filtered.length}</span>件</div>
      </section>
      <section id="setlist-events-container" class="space-y-2">
        ${renderSetlistEventsItemsHtml(filtered)}
      </section>
    `;
  }
  else if (state.setlistSubTab === 'prediction') {
    const ranking = getScopedItems(DB.songs).map(s => ({ song: s, stats: getSongLiveStats(s.song_id) })).filter(x => x.stats.count > 0).sort((a, b) => b.stats.count - a.stats.count);
    body = `
      <div class="flex items-center gap-1.5">
        <button onclick="state.predictionMode='my'; renderApp();" class="flex-1 py-2 rounded-xl text-xs font-bold border transition ${state.predictionMode === 'my' ? 'theme-bg text-white theme-border' : 'bg-white text-slate-600 border-slate-200'}">マイ予想セトリ作成</button>
        <button onclick="state.predictionMode='rate'; renderApp();" class="flex-1 py-2 rounded-xl text-xs font-bold border transition ${state.predictionMode === 'rate' ? 'theme-bg text-white theme-border' : 'bg-white text-slate-600 border-slate-200'}">過去ライブ採用率</button>
      </div>
      ${state.predictionMode === 'my' ? renderMyPredictionsSection() : `
        <section class="portal-card p-3.5 divide-y divide-slate-100">
          ${ranking.map((item, idx) => `
            <div onclick="navigateTo('song_detail', { songId: '${item.song.song_id}' })" class="py-2.5 flex items-center gap-3 cursor-pointer">
              <span class="w-6 text-center font-extrabold text-xs ${idx < 3 ? 'theme-text' : 'text-slate-400'}">${idx + 1}</span>
              <div class="flex-1 min-w-0">
                <div class="flex justify-between gap-2"><span class="text-xs font-bold truncate">${escapeHtml(item.song.title)}</span><span class="text-xs font-extrabold theme-text whitespace-nowrap">${item.stats.count}/${item.stats.total} (${item.stats.rate}%)</span></div>
                <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1"><div class="h-full theme-bg" style="width:${item.stats.rate}%"></div></div>
              </div>
            </div>
          `).join('') || '<div class="py-6 text-center text-xs text-slate-400">集計できる公演データがありません</div>'}
        </section>
      `}
    `;
  } else {
    const evA = completed.find(e => e.event_id === state.compareEventA) || completed[0];
    const evB = completed.find(e => e.event_id === state.compareEventB) || completed[1] || completed[0];
    const setlistA = evA ? (evA.setlist || []) : [];
    const setlistB = evB ? (evB.setlist || []) : [];

    // song_id があれば ID で比較（なければ曲名で比較）
    const getKey = s => s.song_id || s.name;
    const keysA = new Set(setlistA.map(getKey));
    const keysB = new Set(setlistB.map(getKey));
    const mapB = new Map();
    setlistB.forEach(s => {
      const k = getKey(s);
      if (!mapB.has(k)) mapB.set(k, s);
    });

    const onlyA = setlistA.filter(s => !keysB.has(getKey(s)));
    const onlyB = setlistB.filter(s => !keysA.has(getKey(s)));

    // 共通の曲を抽出（A・Bそれぞれの曲順も保持）
    const seenCommon = new Set();
    const common = [];
    setlistA.forEach(s => {
      const k = getKey(s);
      if (keysB.has(k) && !seenCommon.has(k)) {
        seenCommon.add(k);
        const matchB = mapB.get(k);
        common.push({
          song_id: s.song_id || (matchB ? matchB.song_id : null),
          name: s.name,
          noA: s.no,
          noB: matchB ? matchB.no : null
        });
      }
    });

    // song_id が未設定でも曲名が一致すれば詳細へ飛べるように補完
    const resolveSongId = s => {
      if (s.song_id) return s.song_id;
      const hit = DB.songs.find(x => x.title === s.name);
      return hit ? hit.song_id : null;
    };

    const renderSongRow = s => {
      const sid = resolveSongId(s);
      return `
        <div class="py-1 flex items-start gap-1">
          <span class="text-slate-400 font-bold flex-shrink-0">${s.no}.</span>
          ${sid
            ? `<button onclick="navigateTo('song_detail',{songId:'${sid}'})" class="font-bold theme-text hover:underline text-left leading-snug">${escapeHtml(s.name)} &gt;</button>`
            : `<span class="font-semibold text-slate-700 leading-snug">${escapeHtml(s.name)}</span>`
          }
        </div>
      `;
    };

    body = `
      <section class="portal-card p-3.5 space-y-3">
        <select onchange="state.compareEventA=this.value; renderApp();" class="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold">${completed.map(e => `<option value="${e.event_id}" ${evA && e.event_id === evA.event_id ? 'selected' : ''}>A: ${e.date} ${escapeHtml(e.title)}</option>`).join('')}</select>
        <select onchange="state.compareEventB=this.value; renderApp();" class="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold">${completed.map(e => `<option value="${e.event_id}" ${evB && e.event_id === evB.event_id ? 'selected' : ''}>B: ${e.date} ${escapeHtml(e.title)}</option>`).join('')}</select>

        <div class="grid grid-cols-2 gap-2.5 text-xs">
          <div class="p-2.5 rounded-xl border border-sky-200 bg-sky-50/40">
            <div class="font-bold theme-text mb-1.5">Aのみ (${onlyA.length}曲)</div>
            ${onlyA.length > 0 ? onlyA.map(renderSongRow).join('') : '<span class="text-slate-400">なし</span>'}
          </div>
          <div class="p-2.5 rounded-xl border border-rose-200 bg-rose-50/40">
            <div class="font-bold text-rose-600 mb-1.5">Bのみ (${onlyB.length}曲)</div>
            ${onlyB.length > 0 ? onlyB.map(renderSongRow).join('') : '<span class="text-slate-400">なし</span>'}
          </div>
        </div>

        <div class="p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/40 text-xs">
          <div class="font-bold text-emerald-700 mb-1.5">共通の曲 (${common.length}曲)</div>
          ${common.length > 0 ? `
            <div class="divide-y divide-emerald-100">
              ${common.map(s => {
                const sid = resolveSongId(s);
                return `
                  <div class="py-1.5 flex items-center justify-between gap-2">
                    ${sid
                      ? `<button onclick="navigateTo('song_detail',{songId:'${sid}'})" class="font-bold theme-text hover:underline text-left truncate">${escapeHtml(s.name)} &gt;</button>`
                      : `<span class="font-semibold text-slate-800 truncate">${escapeHtml(s.name)}</span>`
                    }
                    <span class="text-[10px] font-bold text-slate-500 whitespace-nowrap flex-shrink-0">A:${s.noA}曲目 / B:${s.noB}曲目</span>
                  </div>
                `;
              }).join('')}
            </div>
          ` : '<span class="text-slate-400">なし</span>'}
        </div>
      </section>
    `;
  }

  
  return `
    <div class="pt-3 px-3.5 space-y-3">
      <div class="bg-white p-1 rounded-xl border border-slate-200 grid grid-cols-3 gap-1">
        <button onclick="state.setlistSubTab='events'; renderApp();" class="py-2 rounded-lg text-[11px] font-bold ${state.setlistSubTab === 'events' ? 'theme-bg text-white' : 'text-slate-600'}">公演一覧</button>
        <button onclick="state.setlistSubTab='prediction'; renderApp();" class="py-2 rounded-lg text-[11px] font-bold ${state.setlistSubTab === 'prediction' ? 'theme-bg text-white' : 'text-slate-600'}">ライブ予想</button>
        <button onclick="state.setlistSubTab='compare'; renderApp();" class="py-2 rounded-lg text-[11px] font-bold ${state.setlistSubTab === 'compare' ? 'theme-bg text-white' : 'text-slate-600'}">2公演比較</button>
      </div>
      ${body}
    </div>
  `;
}

function openLiveModal(eventId) {
  const ev = DB.lives.find(e => e.event_id === eventId);
  if (!ev) return;
  const isAtt = state.favorites.lives.includes(ev.event_id);
  const content = document.getElementById('center-modal-content');
  content.innerHTML = `
    <div class="px-4 py-3.5 bg-slate-900 text-white flex items-start justify-between gap-3">
      <div class="min-w-0">
        <div class="text-xs font-extrabold text-sky-400">${ev.date} ・ ${escapeHtml(ev.status === 'upcoming' ? '開催予定' : ev.type)}</div>
        <h2 class="text-sm font-bold leading-snug mt-1">${escapeHtml(ev.title)}</h2>
      </div>
      <div class="flex items-center gap-1.5 flex-shrink-0">
        <button onclick="openQuickEditModal('live', '${escapeJs(ev.event_id)}')" class="px-2 py-1 rounded bg-white/15 hover:bg-white/25 text-white text-xs font-bold">編集</button>
        <button onclick="closeCenterModal()" class="px-2 py-1 rounded bg-white/10 text-white text-xs font-bold">閉じる</button>
      </div>
    </div>
    <div class="p-4 overflow-y-auto space-y-4 flex-1 text-xs">
      <div class="bg-slate-50 rounded-xl p-3 border border-slate-200 space-y-1.5">
        <div class="flex justify-between"><span class="text-slate-500">会場</span><span class="font-bold">${escapeHtml(ev.venue)}（${escapeHtml(ev.prefecture)}）</span></div>
        <div class="flex justify-between"><span class="text-slate-500">ゲスト</span><span class="font-bold">${escapeHtml(ev.guest || 'なし')}</span></div>
        <div class="flex justify-between items-center pt-1 border-t border-slate-200">
          <span class="text-slate-500">参戦記録</span>
          <button onclick="toggleFav('lives','${ev.event_id}'); openLiveModal('${ev.event_id}');" class="px-2.5 py-1 rounded border font-bold ${isAtt ? 'bg-rose-50 border-rose-200 text-rose-600' : 'bg-white border-slate-300'}">${isAtt ? '参戦済' : '参戦済みにする'}</button>
        </div>
      </div>
      <div class="border border-slate-200 rounded-xl divide-y divide-slate-100">
        ${(ev.setlist || []).length > 0 ? ev.setlist.map(item => `
          <div class="px-3 py-2 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-5 text-right font-extrabold text-slate-400">${item.no}.</span>
              <div class="min-w-0">
                ${item.song_id ? `<button onclick="closeCenterModal(); navigateTo('song_detail',{songId:'${item.song_id}'});" class="font-bold theme-text hover:underline truncate block">${escapeHtml(item.name)}</button>` : `<span class="font-bold text-slate-800 truncate block">${escapeHtml(item.name)}</span>`}
                ${item.note ? `<span class="text-[10px] text-amber-700 block">${escapeHtml(item.note)}</span>` : ''}
              </div>
            </div>
          </div>
        `).join('') : `<div class="p-4 text-center text-amber-800 bg-amber-50">セットリストは開催後に更新されます。</div>`}
      </div>
    </div>
  `;
  showModal();
}

/**
 * アワード＆TV（部分更新対応・キーボードが閉じない）
 */
function renderAwardsListContentHtml() {
  const awards = getScopedItems(DB.awards).filter(a => !state.awardsQuery || `${a.name} ${a.target} ${a.ym}`.toLowerCase().includes(state.awardsQuery.toLowerCase()));
  const media = getScopedItems(DB.media_appearances).filter(m => !state.awardsQuery || `${m.program} ${(m.songs || []).join(' ')} ${m.note || ''}`.toLowerCase().includes(state.awardsQuery.toLowerCase()));

  if (state.awardsSubTab === 'awards') {
    return awards.map(aw => `<div class="p-3.5 space-y-1"><div class="flex items-center gap-2"><span class="text-[11px] font-extrabold theme-text">${escapeHtml(aw.ym)}</span>${aw.song_id ? `<button onclick="navigateTo('song_detail',{songId:'${aw.song_id}'})" class="px-2 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px] font-bold">${escapeHtml(aw.target)} &gt;</button>` : `<span class="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">${escapeHtml(aw.target)}</span>`}</div><p class="text-xs font-bold text-slate-900">${escapeHtml(aw.name)}</p></div>`).join('') || '<div class="p-6 text-center text-xs text-slate-400">データがありません</div>';
  }
  return media.map(tv => `<div class="p-3.5 space-y-1"><div class="flex justify-between text-[10px] text-slate-500"><span class="font-bold">${escapeHtml(tv.date)}</span><span>${escapeHtml(tv.note || '')}</span></div><h3 class="text-xs font-bold text-slate-900">${escapeHtml(tv.program)}</h3><div class="flex flex-wrap gap-1.5 pt-0.5">${(tv.songs || []).map((sn, i) => tv.song_ids && tv.song_ids[i] ? `<button onclick="navigateTo('song_detail',{songId:'${tv.song_ids[i]}'})" class="px-2 py-0.5 rounded bg-sky-50 theme-text text-[11px] font-bold">${escapeHtml(sn)} &gt;</button>` : `<span class="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-bold">${escapeHtml(sn)}</span>`).join('')}</div></div>`).join('') || '<div class="p-6 text-center text-xs text-slate-400">データがありません</div>';
}

function updateAwardsListPartial() {
  const c = document.getElementById('awards-list-container');
  if (c) c.innerHTML = renderAwardsListContentHtml();
}

function renderAwardsView() {
  const awardsCount = getScopedItems(DB.awards).length;
  const mediaCount = getScopedItems(DB.media_appearances).length;

  return `
    <div class="pt-3 px-3.5 space-y-3">
      <div class="bg-white p-1 rounded-xl border border-slate-200 grid grid-cols-2 gap-1">
        <button onclick="state.awardsSubTab='awards'; renderApp();" class="py-2 rounded-lg text-xs font-bold ${state.awardsSubTab === 'awards' ? 'theme-bg text-white' : 'text-slate-600'}">獲得アワード (${awardsCount})</button>
        <button onclick="state.awardsSubTab='tv'; renderApp();" class="py-2 rounded-lg text-xs font-bold ${state.awardsSubTab === 'tv' ? 'theme-bg text-white' : 'text-slate-600'}">TV・CM出演 (${mediaCount})</button>
      </div>
      <section class="portal-card p-3"><input type="search" autocomplete="off" value="${escapeHtml(state.awardsQuery)}" oninput="state.awardsQuery=this.value; updateAwardsListPartial();" placeholder="賞名・曲名・番組名で検索" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm sm:text-xs focus:outline-none focus:bg-white"></section>
      <section id="awards-list-container" class="portal-card divide-y divide-slate-100">
        ${renderAwardsListContentHtml()}
      </section>
    </div>
  `;
}

/**
 * YouTube動画（部分更新対応・キーボードが閉じない）
 */
function getFilteredYoutubeVideos() {
  const vids = getScopedItems(DB.youtube_videos).filter(v => {
    if (state.ytCategory !== 'ALL' && v.category !== state.ytCategory) return false;
    if (state.ytFilterGuest && !v.guest) return false;
    if (state.ytFilterFav && !state.favorites.videos.includes(v.video_id)) return false;
    if (state.ytFilterTimestamp && !(v.songs || []).some(s => timestampToSeconds(s.timestamp) > 0)) return false;
    if (state.ytQuery) {
      const q = state.ytQuery.toLowerCase();
      if (!`${v.title} ${v.guest || ''} ${v.memo || ''} ${v.category || ''} ${(v.songs || []).map(s => s.title + ' ' + (s.original_artist || '')).join(' ')}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  return [...vids].sort((a, b) => {
    if (state.ytSort === 'views_desc') return (b.views || 0) - (a.views || 0);
    if (state.ytSort === 'date_desc') return (b.published_at || '0000').localeCompare(a.published_at || '0000');
    if (state.ytSort === 'date_asc') return (a.published_at || '9999').localeCompare(b.published_at || '9999');
    if (state.ytSort === 'songs_desc') return (b.songs || []).length - (a.songs || []).length;
    if (state.ytSort === 'title_asc') return (a.title || '').localeCompare(b.title || '', 'ja');
    return 0;
  });
}

function renderYoutubeVideosItemsHtml(vids) {
  const list = vids || getFilteredYoutubeVideos();
  if (list.length === 0) {
    return `
      <div class="portal-card p-6 text-center space-y-2.5">
        <p class="text-xs font-bold text-slate-700">条件に一致するYouTube動画がありません</p>
        <p class="text-[11px] text-slate-500 leading-relaxed">検索条件をクリアするか、「MY STATS」や設定画面から動画を追加できます。</p>
        <div class="flex justify-center gap-2">
          <button onclick="resetYtFilters()" class="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold">条件をクリア</button>
          <button onclick="navigateTo('stats')" class="px-3.5 py-2 rounded-xl theme-bg text-white text-xs font-bold">MY STATSで発掘</button>
        </div>
      </div>
    `;
  }
  return list.map(v => {
    const isFav = state.favorites.videos.includes(v.video_id);
    return `
    <article class="portal-card p-3 space-y-2">
      <div class="flex gap-3">
        <a href="${v.url}" target="_blank" rel="noopener noreferrer" class="relative w-32 h-20 rounded-lg overflow-hidden bg-slate-900 flex-shrink-0">
          <img src="https://i.ytimg.com/vi/${v.video_id}/hqdefault.jpg" class="w-full h-full object-cover">
          <span class="absolute bottom-1 right-1 px-1 rounded bg-black/80 text-white text-[9px] font-bold">${escapeHtml(v.duration || '')}</span>
        </a>
        <div class="flex-1 min-w-0">
          <div class="flex items-center justify-between gap-1">
            <span class="px-1.5 rounded bg-sky-50 theme-text text-[9px] font-bold truncate">${escapeHtml(v.category || '動画')}</span>
            <div class="flex items-center gap-1 flex-shrink-0">
              <button onclick="openQuickEditModal('youtube', '${escapeJs(v.video_id)}')" class="px-2 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-bold text-slate-600">編集・秒数</button>
              <button onclick="toggleFav('videos', '${escapeJs(v.video_id)}', event)" class="p-1 rounded-full hover:bg-slate-100" title="お気に入り">
                <svg class="w-4 h-4 ${isFav ? 'text-rose-500 fill-current' : 'text-slate-300'}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"/>
                </svg>
              </button>
            </div>
          </div>
          <a href="${v.url}" target="_blank" rel="noopener noreferrer" class="text-xs font-bold text-slate-900 line-clamp-2 mt-1 block">${escapeHtml(v.title)}</a>
          <div class="text-[10px] text-slate-500 mt-1">${formatNumberJa(v.views)}再生 ・ ${escapeHtml(v.published_at || '日付未設定')}${v.guest ? ` ・ ゲスト: ${escapeHtml(v.guest)}` : ''}</div>
        </div>
      </div>
      ${(v.songs || []).length > 0 ? `
        <div class="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
          ${(v.songs || []).map(s => {
            const sec = timestampToSeconds(s.timestamp);
            const jumpUrl = sec > 0 ? `${v.url}&t=${sec}s` : v.url;
            return `
              <div class="inline-flex items-center rounded-md border border-slate-200 overflow-hidden text-[11px]">
                ${s.song_id ? `<button onclick="navigateTo('song_detail',{songId:'${s.song_id}'})" class="px-2 py-1 bg-sky-50 theme-text font-bold">${escapeHtml(s.title)}</button>` : `<span class="px-2 py-1 bg-slate-100 text-slate-800 font-semibold">${escapeHtml(s.title)}</span>`}
                <a href="${jumpUrl}" target="_blank" rel="noopener noreferrer" class="px-2 py-1 bg-rose-50 text-rose-700 font-bold border-l border-slate-200">${sec > 0 ? s.timestamp + '〜再生' : '再生'}</a>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}
    </article>
  `;
  }).join('');
}

function updateYoutubeVideosPartial() {
  const vids = getFilteredYoutubeVideos();
  const cnt = document.getElementById('yt-result-count');
  const c = document.getElementById('yt-videos-container');
  if (cnt) cnt.textContent = vids.length;
  if (c) c.innerHTML = renderYoutubeVideosItemsHtml(vids);
}

function resetYtFilters() {
  state.ytQuery = '';
  state.ytCategory = 'ALL';
  state.ytFilterGuest = false;
  state.ytFilterFav = false;
  state.ytFilterTimestamp = false;
  renderApp();
}

function renderYoutubeVideosView() {
  const scoped = getScopedItems(DB.youtube_videos);
  const categories = ['ALL', ...Array.from(new Set(scoped.map(v => v.category).filter(Boolean)))];
  const vids = getFilteredYoutubeVideos();

  return `
    <div class="pt-3 px-3.5 space-y-3">
      <section class="portal-card p-3.5 space-y-3">
        <div class="flex items-center justify-between">
          <h1 class="text-sm font-bold text-slate-900">YouTube動画データベース</h1>
          <button onclick="resetYtFilters()" class="text-[11px] font-semibold theme-text hover:underline">条件をクリア</button>
        </div>
        <input type="search" autocomplete="off" value="${escapeHtml(state.ytQuery)}" oninput="state.ytQuery=this.value; updateYoutubeVideosPartial();" placeholder="曲名・原曲アーティスト・ゲスト・メモで検索" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm sm:text-xs focus:outline-none focus:bg-white">
        <div class="flex gap-1.5 overflow-x-auto no-scrollbar">
          ${categories.map(c => `<button onclick="state.ytCategory='${escapeJs(c)}'; renderApp();" class="px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap border ${state.ytCategory === c ? 'theme-bg text-white theme-border' : 'bg-white text-slate-600 border-slate-200'}">${c === 'ALL' ? 'すべて' : escapeHtml(c)}</button>`).join('')}
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button onclick="state.ytFilterGuest=!state.ytFilterGuest; renderApp();" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border ${state.ytFilterGuest ? 'theme-bg text-white theme-border' : 'bg-slate-50 text-slate-600 border-slate-200'}">コラボ・ゲストあり</button>
          <button onclick="state.ytFilterTimestamp=!state.ytFilterTimestamp; renderApp();" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border ${state.ytFilterTimestamp ? 'bg-amber-500 text-white border-amber-500' : 'bg-slate-50 text-slate-600 border-slate-200'}">秒数ジャンプあり</button>
          <button onclick="state.ytFilterFav=!state.ytFilterFav; renderApp();" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border ${state.ytFilterFav ? 'bg-rose-500 text-white border-rose-500' : 'bg-slate-50 text-slate-600 border-slate-200'}">お気に入りのみ</button>
        </div>
        <div class="flex items-center justify-between pt-2 border-t border-slate-100">
          <span class="text-xs font-bold text-slate-700"><span id="yt-result-count" class="theme-text text-sm">${vids.length}</span>本 表示</span>
          <select onchange="state.ytSort=this.value; updateYoutubeVideosPartial();" class="text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-2 py-1">
            <option value="views_desc" ${state.ytSort === 'views_desc' ? 'selected' : ''}>再生回数が多い順</option>
            <option value="date_desc" ${state.ytSort === 'date_desc' ? 'selected' : ''}>公開日が新しい順</option>
            <option value="date_asc" ${state.ytSort === 'date_asc' ? 'selected' : ''}>公開日が古い順</option>
            <option value="songs_desc" ${state.ytSort === 'songs_desc' ? 'selected' : ''}>収録曲が多い順</option>
            <option value="title_asc" ${state.ytSort === 'title_asc' ? 'selected' : ''}>タイトル順</option>
          </select>
        </div>
      </section>
      <section id="yt-videos-container" class="space-y-2.5">
        ${renderYoutubeVideosItemsHtml(vids)}
      </section>
    </div>
  `;
}

function renderStoryGuideView() {
  const seriesSongs = getScopedItems(DB.songs).filter(s => s.series && s.version_type === 'original').sort((a, b) => (a.series.chapter || 0) - (b.series.chapter || 0));
  return `
    <div class="pt-3 px-3.5 space-y-3">
      <section class="portal-card p-3.5">
        <button onclick="navigateTo('home')" class="text-xs font-bold theme-text mb-2 block">&lt; ホームへ戻る</button>
        <h1 class="text-sm font-bold text-slate-900">ストーリー時系列ガイド</h1>
      </section>
      <section class="space-y-2.5">
        ${seriesSongs.map(s => `
          <article onclick="navigateTo('song_detail',{songId:'${s.song_id}'})" class="portal-card p-3.5 cursor-pointer flex gap-3">
            ${renderJacketHtml(s, 'w-16 h-16')}
            <div class="min-w-0">
              <span class="px-2 py-0.5 rounded bg-sky-50 theme-text text-[10px] font-bold">${escapeHtml(s.series.name)} 第${s.series.chapter}章</span>
              <h2 class="text-sm font-bold text-slate-900 mt-1">${escapeHtml(s.title)}</h2>
              <p class="text-[11px] text-slate-600 mt-1 line-clamp-2">${escapeHtml(s.description || '')}</p>
            </div>
          </article>
        `).join('')}
      </section>
    </div>
  `;
}

function renderFavoritesView() {
  const favSongs = DB.songs.filter(s => state.favorites.songs.includes(s.song_id));
  const attendedLives = DB.lives.filter(l => state.favorites.lives.includes(l.event_id));
  const heardMap = {};
  attendedLives.forEach(ev => (ev.setlist || []).forEach(it => {
    const k = it.song_id || it.name;
    if (!heardMap[k]) heardMap[k] = { song_id: it.song_id, name: it.name, count: 0 };
    heardMap[k].count++;
  }));
  const heardRanking = Object.values(heardMap).sort((a, b) => b.count - a.count);

  return `
    <div class="pt-3 px-3.5 space-y-4">
      <section class="portal-card p-3.5 space-y-2.5">
        <h2 class="text-xs font-bold text-slate-900">参戦ライブ（${attendedLives.length}公演）で生で聴いた曲</h2>
        <div class="flex flex-wrap gap-1.5">
          ${heardRanking.map(h => `<button ${h.song_id ? `onclick="navigateTo('song_detail',{songId:'${h.song_id}'})"` : ''} class="px-2 py-1 rounded bg-slate-100 text-slate-800 text-[11px] font-bold">${escapeHtml(h.name)} <span class="theme-text">×${h.count}</span></button>`).join('') || '<span class="text-xs text-slate-400">参戦公演を追加すると自動集計されます</span>'}
        </div>
      </section>
      <section class="portal-card p-3.5 space-y-2">
        <h2 class="text-xs font-bold text-slate-900">お気に入り楽曲（${favSongs.length}曲）</h2>
        <div class="divide-y divide-slate-100">
          ${favSongs.map(s => `<div onclick="navigateTo('song_detail',{songId:'${s.song_id}'})" class="py-2 flex items-center justify-between cursor-pointer"><div class="flex items-center gap-2.5 min-w-0">${renderJacketHtml(s,'w-10 h-10')}<span class="text-xs font-bold truncate">${escapeHtml(s.title)}</span></div><button onclick="toggleFav('songs','${s.song_id}',event)" class="text-[10px] font-bold text-rose-500">解除</button></div>`).join('') || '<span class="text-xs text-slate-400">登録なし</span>'}
        </div>
      </section>
    </div>
  `;
}

/**
 * 設定・管理モーダル
 */
function openSettingsModal() {
  const content = document.getElementById('center-modal-content');
  content.innerHTML = `
    <div class="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
      <h2 class="text-sm font-bold">設定・データベース管理</h2>
      <button onclick="closeCenterModal()" class="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-xs font-bold">閉じる</button>
    </div>
    <div class="p-4 overflow-y-auto space-y-5 flex-1 text-xs">
      <section class="space-y-2">
        <div class="flex items-center justify-between border-b border-slate-100 pb-1">
          <h3 class="font-bold text-slate-900">表示するアーティスト（この端末に保存）</h3>
          <button onclick="openQuickAddArtistModal()" class="px-2.5 py-1 rounded-lg theme-bg text-white text-[10px] font-bold">＋ かんたん追加</button>
        </div>
        <div class="space-y-1.5">
          ${DB.artists.map(a => {
            const checked = (state.visibleArtistIds || []).includes(a.artist_id);
            return `
              <div class="flex items-center justify-between p-2 rounded-lg border border-slate-200 bg-slate-50 gap-2">
                <label class="flex items-center gap-2 cursor-pointer font-bold min-w-0">
                  <input type="checkbox" value="${escapeHtml(a.artist_id)}" ${checked ? 'checked' : ''} onchange="toggleVisibleArtist('${escapeJs(a.artist_id)}', this.checked)">
                  <span class="truncate">${escapeHtml(a.name)}</span>
                </label>
                <div class="flex items-center gap-1 flex-shrink-0">
                  <button onclick="openQuickEditModal('artist', '${escapeJs(a.artist_id)}')" class="px-2 py-1 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-600">編集</button>
                  <button onclick="openQuickImageModal('artist', '${escapeJs(a.artist_id)}')" class="px-2 py-1 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-600">画像変更</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </section>

      <section class="space-y-2 pt-2 border-t border-slate-200">
        <h3 class="font-bold text-slate-900">ヘッダーロゴ画像カスタマイズ（この端末）</h3>
        <div class="flex gap-1.5">
          <input id="custom-logo-input" type="url" value="${escapeHtml(state.customLogoUrl)}" placeholder="ロゴ画像URL（空欄で初期バッジに戻す）" class="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs">
          <button onclick="saveCustomLogoUrl()" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-bold">適用</button>
        </div>
      </section>

      <section class="space-y-3 pt-2 border-t border-slate-200">
        <h3 class="font-bold text-slate-900">管理者メニュー（GASマスター更新）</h3>
        <div>
          <label class="text-[10px] font-bold text-slate-500 block mb-1">管理者PIN（Code.gsで設定した番号）</label>
          <input id="admin-pin-input" type="password" inputmode="numeric" value="${escapeHtml(state.adminPin)}" oninput="state.adminPin=this.value" placeholder="4桁PINを入力" class="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm sm:text-xs">
        </div>

        <div class="space-y-2">
          <label class="text-[10px] font-bold text-slate-500 block">統一JSON（v2.4：init_artist / patch_update）を貼り付け</label>
          <textarea id="json-update-textarea" rows="5" placeholder='{"schema_version":"2.4","mode":"init_artist",...}' class="w-full p-2.5 border border-slate-200 rounded-lg font-mono text-xs sm:text-[10px] bg-slate-50"></textarea>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" onclick="previewJsonUpdate()" class="py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold">取り込み前チェック</button>
            <button id="json-apply-btn" onclick="submitJsonUpdate()" class="py-2.5 rounded-xl theme-bg text-white font-bold">Googleドライブへ合体保存</button>
          </div>
          <div id="json-preview-area" class="hidden rounded-xl border p-3 space-y-2 text-[11px]"></div>
        </div>

        <div class="pt-2 border-t border-slate-100 space-y-2">
          <div class="font-bold text-slate-900">自分の文字で新規追加（JSON不要・自動リンク対応）</div>
          <div class="grid grid-cols-3 gap-1.5">
            <button onclick="openManualAddModal('song')" class="py-2 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 theme-text font-bold text-[11px]">＋ 楽曲</button>
            <button onclick="openManualAddModal('live')" class="py-2 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 theme-text font-bold text-[11px]">＋ ライブ</button>
            <button onclick="openManualAddModal('timeline')" class="py-2 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 theme-text font-bold text-[11px]">＋ お知らせ</button>
            <button onclick="openManualAddModal('award')" class="py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-[11px]">＋ アワード</button>
            <button onclick="openManualAddModal('media')" class="py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-[11px]">＋ TV・CM</button>
            <button onclick="openManualAddModal('youtube')" class="py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-[11px]">＋ YouTube</button>
          </div>
        </div>

        <div class="pt-2 border-t border-slate-100 space-y-2">
          <div class="font-bold text-slate-900">個別クイック編集（JSON不要で直接修正）</div>          <div class="grid grid-cols-3 gap-1.5">
            <select id="edit-type-select" onchange="populateEditTargets()" class="px-2 py-1.5 border border-slate-200 rounded-lg text-[11px] bg-white">
              <option value="song">楽曲</option>
              <option value="live">ライブ・セトリ</option>
              <option value="artist">アーティスト</option>
              <option value="award">アワード</option>
              <option value="media">TV・CM出演</option>
              <option value="youtube">YouTube動画</option>
            </select>
            <select id="edit-target-select" class="col-span-2 px-2 py-1.5 border border-slate-200 rounded-lg text-[11px] bg-white"></select>
          </div>
          <button onclick="openSelectedQuickEdit()" class="w-full py-2 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 theme-text font-bold text-[11px]">選択したデータの編集フォームを開く</button>
        </div>

        <div class="pt-2 border-t border-slate-100 space-y-2">
          <button onclick="copyWeeklyTaskPrompt()" class="w-full py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold text-slate-800">
            登録済み全アーティストの週次TASKプロンプトをコピー
          </button>
          <button onclick="copyInitArtistPrompt()" class="w-full py-2 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 font-bold theme-text">
            新規アーティスト初期登録プロンプト（1回出力版）をコピー
          </button>
        </div>

        <div class="pt-2 border-t border-slate-100 space-y-2">
          <div class="font-bold text-rose-700">重複・不要データの削除</div>
          <div class="grid grid-cols-3 gap-1.5">
            <select id="del-type-select" onchange="populateDeleteTargets()" class="px-2 py-1.5 border border-slate-200 rounded-lg text-[11px] bg-white">
              <option value="song">楽曲</option>
              <option value="live">ライブ</option>
              <option value="artist">アーティスト</option>
              <option value="youtube">YouTube動画</option>
              <option value="award">アワード</option>
              <option value="media">TV・CM出演</option>
            </select>
            <select id="del-target-select" class="col-span-2 px-2 py-1.5 border border-slate-200 rounded-lg text-[11px] bg-white"></select>
          </div>
          <button onclick="executeDeleteRecord()" class="w-full py-2 rounded-lg bg-rose-600 text-white font-bold text-[11px]">選択したデータを削除する</button>
        </div>

        <div class="pt-2 border-t border-slate-100 space-y-1.5">
          <div class="font-bold text-slate-700">緊急復旧（直前の状態に戻す）</div>
          <button onclick="restoreBackupData()" class="w-full py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-[11px]">直前の自動バックアップから復元する</button>
        </div>
      </section>
    </div>
  `;
  showModal();
  populateEditTargets();
  populateDeleteTargets();
}

function toggleVisibleArtist(artistId, isChecked) {
  let set = new Set(state.visibleArtistIds || DB.artists.map(a => a.artist_id));
  if (isChecked) set.add(artistId); else set.delete(artistId);
  if (set.size === 0) { showToast('最低1組は選択してください'); openSettingsModal(); return; }
  state.visibleArtistIds = Array.from(set);
  localStorage.setItem('ma_visible_artists', JSON.stringify(state.visibleArtistIds));
  updateHeaderUI(); renderApp();
}

async function submitJsonUpdate() {
  const pin = document.getElementById('admin-pin-input').value.trim();
  const raw = document.getElementById('json-update-textarea').value.trim();
  if (!pin || !raw) { showToast('PINとJSONを入力してください'); return; }
  const btn = document.getElementById('json-apply-btn');
  btn.disabled = true; btn.textContent = '合体保存中...';

  try {
    const res = await callGasPost({ action: 'applyJsonUpdate', pin, rawJsonText: raw });
    btn.disabled = false; btn.textContent = 'Googleドライブへ合体保存する';
    if (res && res.ok) {
      DB = res.data;
      localStorage.setItem('ma_db_cache_v24', JSON.stringify(DB));
      state.visibleArtistIds = DB.artists.map(a => a.artist_id);
      localStorage.setItem('ma_visible_artists', JSON.stringify(state.visibleArtistIds));
      updateHeaderUI(); renderApp(); closeCenterModal();
      showToast('更新完了: ' + res.summary);
    } else {
      showToast(res ? res.error : 'エラーが発生しました');
    }
  } catch (err) {
    btn.disabled = false; btn.textContent = 'Googleドライブへ合体保存する';
    showToast('通信エラー: ' + err.message);
  }
}

function populateDeleteTargets() {
  const type = document.getElementById('del-type-select').value;
  const sel = document.getElementById('del-target-select');
  if (!sel) return;
  let items = [];
  if (type === 'song') items = DB.songs.map(s => ({ id: s.song_id, label: `[${s.artist_id}] ${s.title} (${s.song_id})` }));
  else if (type === 'live') items = DB.lives.map(l => ({ id: l.event_id, label: `[${l.artist_id}] ${l.date} ${l.title}` }));
  else if (type === 'artist') items = DB.artists.map(a => ({ id: a.artist_id, label: `${a.name} (${a.artist_id})` }));
  else if (type === 'youtube') items = DB.youtube_videos.map(v => ({ id: v.video_id, label: `[${v.artist_id}] ${v.title}` }));
  else if (type === 'award') items = DB.awards.map(a => ({ id: `${a.artist_id}_${a.ym}_${a.name}`, label: `[${a.artist_id}] ${a.ym} ${a.name}` }));
  else if (type === 'media') items = DB.media_appearances.map(m => ({ id: `${m.artist_id}_${m.date}_${m.program}`, label: `[${m.artist_id}] ${m.date} ${m.program}` }));
  sel.innerHTML = items.map(it => `<option value="${escapeHtml(it.id)}">${escapeHtml(it.label)}</option>`).join('');
}

function cleanupLocalStateAfterSync_() {
  const validArtists = new Set(DB.artists.map(a => a.artist_id));
  const validSongs = new Set(DB.songs.map(s => s.song_id));
  const validLives = new Set(DB.lives.map(l => l.event_id));
  const validVideos = new Set(DB.youtube_videos.map(v => v.video_id));

  state.visibleArtistIds = (state.visibleArtistIds || []).filter(id => validArtists.has(id));
  if (state.visibleArtistIds.length === 0) state.visibleArtistIds = DB.artists.map(a => a.artist_id);
  localStorage.setItem('ma_visible_artists', JSON.stringify(state.visibleArtistIds));

  if (state.activeArtistId !== 'ALL' && !validArtists.has(state.activeArtistId)) {
    state.activeArtistId = DB.artists[0] ? DB.artists[0].artist_id : 'ALL';
    localStorage.setItem('ma_active_artist', state.activeArtistId);
  }
  if (state.selectedSongId && !validSongs.has(state.selectedSongId)) {
    state.selectedSongId = null;
    if (state.activeTab === 'song_detail') state.activeTab = 'songs';
  }
  if (state.setlistSongFilter && !validSongs.has(state.setlistSongFilter)) {
    state.setlistSongFilter = '';
  }

  state.favorites.songs = state.favorites.songs.filter(id => validSongs.has(id));
  state.favorites.lives = state.favorites.lives.filter(id => validLives.has(id));
  state.favorites.videos = state.favorites.videos.filter(id => validVideos.has(id));
  saveFavorites();
}

async function executeDeleteRecord() {
  const pin = document.getElementById('admin-pin-input').value.trim();
  const type = document.getElementById('del-type-select').value;
  const id = document.getElementById('del-target-select').value;
  if (!pin || !id) { showToast('PINと削除対象を選択してください'); return; }
  if (!confirm('選択したデータを削除します。よろしいですか？')) return;
  try {
    const res = await callGasPost({ action: 'deleteRecord', pin, targetType: type, targetId: id });
    if (res && res.ok) {
      DB = res.data;
      localStorage.setItem('ma_db_cache_v24', JSON.stringify(DB));
      cleanupLocalStateAfterSync_();
      updateHeaderUI(); renderApp();
      populateEditTargets();
      populateDeleteTargets();
      showToast('削除して保存しました');
    } else { showToast(res ? res.error : '削除エラー'); }
  } catch (err) { showToast('通信エラー: ' + err.message); }
}


function openQuickImageModal(targetType, targetId) {
  const content = document.getElementById('center-modal-content');
  content.innerHTML = `
    <div class="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
      <h2 class="text-sm font-bold">画像の変更（${targetType === 'artist' ? 'アーティスト' : '曲ジャケ写'}）</h2>
      <button onclick="closeCenterModal()" class="px-2.5 py-1 rounded bg-white/15 text-xs font-bold">閉じる</button>
    </div>
    <div class="p-4 space-y-3 text-xs">
      <input id="qi-pin" type="password" inputmode="numeric" value="${escapeHtml(state.adminPin)}" oninput="state.adminPin=this.value" placeholder="管理者PIN" class="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm sm:text-xs">
      <input id="qi-url" type="url" placeholder="画像URL（https://...）または空欄で自動取得に戻す" class="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm sm:text-xs">
      ${targetType === 'artist' ? `<input id="qi-yt" type="text" placeholder="またはYouTube動画ID（11桁）" class="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm sm:text-xs">` : ''}
      <button onclick="submitQuickImage('${targetType}','${targetId}')" class="w-full py-2.5 rounded-xl theme-bg text-white font-bold">保存する</button>
    </div>
  `;
  showModal();
}

async function submitQuickImage(targetType, targetId) {
  const pin = document.getElementById('qi-pin').value.trim();
  const url = document.getElementById('qi-url').value.trim();
  const ytEl = document.getElementById('qi-yt');
  const ytId = ytEl ? ytEl.value.trim() : '';
  if (!pin) { showToast('PINを入力してください'); return; }
  try {
    const res = await callGasPost({ action: 'updateQuickImage', pin, targetType, targetId, imageUrl: url, ytId });
    if (res && res.ok) {
      DB = res.data;
      localStorage.setItem('ma_db_cache_v24', JSON.stringify(DB));
      updateHeaderUI(); renderApp(); closeCenterModal();
      showToast('画像を更新しました');
    } else { showToast(res ? res.error : '更新エラー'); }
  } catch (err) { showToast('通信エラー: ' + err.message); }
}

/**
 * 取り込み前チェック＆プレビュー
 */
function previewJsonUpdate() {
  const area = document.getElementById('json-preview-area');
  const rawInput = (document.getElementById('json-update-textarea').value || '').trim();
  if (!area) return;
  area.classList.remove('hidden');

  if (!rawInput) {
    area.className = 'rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] text-rose-800 font-bold';
    area.innerHTML = 'JSONテキストが入力されていません。';
    return;
  }

  let cleaned = rawInput.replace(/```json/gi, '').replace(/```/g, '').trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  let payload = null;
  try {
    payload = JSON.parse(cleaned);
  } catch (err) {
    let hint = '';
    const posMatch = String(err.message).match(/position\s+(\d+)/i);
    if (posMatch) {
      const pos = Number(posMatch[1]);
      const start = Math.max(0, pos - 40);
      const end = Math.min(cleaned.length, pos + 40);
      const lineNum = cleaned.slice(0, pos).split('\n').length;
      hint = `<div class="mt-1.5 text-[10px] text-slate-700">おおよその位置: <strong>${lineNum}行目付近（${pos}文字目）</strong></div>
              <pre class="mt-1 p-2 rounded bg-white border border-rose-200 text-[10px] overflow-x-auto whitespace-pre-wrap">${escapeHtml(cleaned.slice(start, end))}</pre>`;
    }
    const truncated = !cleaned.endsWith('}') ? '<div class="mt-1 text-rose-700 font-bold">※ 末尾が "}" で終わっていません。AI出力が途中で切れている可能性が高いです。</div>' : '';
    area.className = 'rounded-xl border border-rose-300 bg-rose-50 p-3 space-y-1 text-[11px] text-rose-900';
    area.innerHTML = `
      <div class="font-extrabold text-rose-700">JSON構文エラー（このままでは保存できません）</div>
      <div class="font-mono text-[10px]">${escapeHtml(err.message)}</div>
      ${truncated}${hint}
    `;
    return;
  }

  const errors = [];
  const warnings = [];
  const mode = payload.mode;
  if (mode !== 'init_artist' && mode !== 'patch_update') {
    errors.push(`modeが不正です（"${escapeHtml(mode || '未指定')}"）。"init_artist" または "patch_update" が必要です。`);
  }

  const existingSongIds = new Set(DB.songs.map(s => s.song_id));
  const existingLiveIds = new Set(DB.lives.map(l => l.event_id));
  const existingVideoIds = new Set(DB.youtube_videos.map(v => v.video_id));
  const existingArtistIds = new Set(DB.artists.map(a => a.artist_id));

  const incomingSongs = mode === 'init_artist' ? (payload.songs || []) : (payload.new_songs || []);
  const incomingLives = payload.lives || [];
  const incomingAwards = payload.awards || [];
  const incomingMedia = payload.media_appearances || [];
  const incomingVideos = payload.youtube_videos || [];
  const incomingPatches = payload.song_patches || [];
  const incomingTimeline = payload.add_timeline || [];

  const defaultArtistId = (payload.artist && payload.artist.artist_id) ? payload.artist.artist_id : null;
  if (mode === 'init_artist' && payload.artist && !payload.artist.artist_id) {
    errors.push('artist.artist_id が空です。');
  }

  // 今回含まれる曲IDと曲名マップ（既存＋新規）
  const combinedSongIds = new Set(existingSongIds);
  const combinedTitleMap = new Map();
  DB.songs.forEach(s => combinedTitleMap.set(`${s.artist_id}::${String(s.title || '').trim().toLowerCase()}`, s.song_id));

  const seenIncomingSongIds = new Set();
  let newSongsCount = 0, updSongsCount = 0, missingArtistIdCount = 0;
  incomingSongs.forEach((s, i) => {
    if (!s.song_id) errors.push(`songs[${i}] に song_id がありません（曲名: ${s.title || '不明'}）。`);
    if (!s.title) errors.push(`songs[${i}] に title がありません（id: ${s.song_id || '不明'}）。`);
    if (!s.artist_id) missingArtistIdCount++;
    if (s.song_id) {
      if (seenIncomingSongIds.has(s.song_id)) warnings.push(`JSON内で song_id "${s.song_id}" が重複しています。`);
      seenIncomingSongIds.add(s.song_id);
      if (existingSongIds.has(s.song_id)) updSongsCount++; else newSongsCount++;
      combinedSongIds.add(s.song_id);
      const aid = s.artist_id || defaultArtistId || '';
      combinedTitleMap.set(`${aid}::${String(s.title || '').trim().toLowerCase()}`, s.song_id);
    }
    if (s.release_date && !/^\d{4}-\d{2}-\d{2}$/.test(s.release_date)) {
      warnings.push(`曲「${s.title}」のリリース日形式が YYYY-MM-DD ではありません（${s.release_date}）。`);
    }
  });

  let newLivesCount = 0, updLivesCount = 0, brokenLinks = 0, autoFixableLinks = 0;
  incomingLives.forEach((l, i) => {
    if (!l.event_id) errors.push(`lives[${i}] に event_id がありません（公演名: ${l.title || '不明'}）。`);
    if (!l.artist_id) missingArtistIdCount++;
    if (l.event_id) {
      if (existingLiveIds.has(l.event_id)) updLivesCount++; else newLivesCount++;
    }
    const aid = l.artist_id || defaultArtistId || '';
    (l.setlist || []).forEach(it => {
      if (it.song_id && !combinedSongIds.has(it.song_id)) {
        const hit = combinedTitleMap.get(`${aid}::${String(it.name || '').trim().toLowerCase()}`);
        if (hit) autoFixableLinks++;
        else brokenLinks++;
      } else if (!it.song_id && it.name) {
        const hit = combinedTitleMap.get(`${aid}::${String(it.name || '').trim().toLowerCase()}`);
        if (hit) autoFixableLinks++;
      }
    });
  });

  incomingPatches.forEach(p => {
    if (!existingSongIds.has(p.song_id) && !combinedSongIds.has(p.song_id)) {
      warnings.push(`song_patches の対象 song_id "${p.song_id}" が既存DBに見つかりません（無視されます）。`);
    }
  });

  if (missingArtistIdCount > 0) {
    if (defaultArtistId) {
      warnings.push(`artist_id が未設定のレコードが ${missingArtistIdCount} 件あります（保存時に "${defaultArtistId}" で自動補完されます）。`);
    } else {
      errors.push(`artist_id が未設定のレコードが ${missingArtistIdCount} 件あります。`);
    }
  }
  if (autoFixableLinks > 0) {
    warnings.push(`セトリ内の song_id 未一致・空欄 ${autoFixableLinks} 件は、曲名一致により保存時に自動修復されます。`);
  }
  if (brokenLinks > 0) {
    warnings.push(`セトリ内に未登録の song_id 参照が ${brokenLinks} 件あります（カバー曲・未発表曲でなければIDズレの可能性）。`);
  }

  const artLabel = payload.artist
    ? `${escapeHtml(payload.artist.name || '名称なし')}（${existingArtistIds.has(payload.artist.artist_id) ? '既存更新' : '新規追加'}）`
    : (mode === 'patch_update' ? '差分パッチモード' : 'アーティスト情報なし');

  const isError = errors.length > 0;
  area.className = `rounded-xl border p-3 space-y-2.5 text-[11px] ${isError ? 'border-rose-300 bg-rose-50' : (warnings.length > 0 ? 'border-amber-300 bg-amber-50/70' : 'border-emerald-300 bg-emerald-50/70')}`;
  area.innerHTML = `
    <div class="flex items-center justify-between">
      <span class="font-extrabold ${isError ? 'text-rose-700' : (warnings.length > 0 ? 'text-amber-800' : 'text-emerald-800')}">
        ${isError ? 'エラーあり（修正が必要）' : (warnings.length > 0 ? 'チェック完了（警告あり・保存可能）' : 'チェックOK（問題なし）')}
      </span>
      <span class="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-600">${escapeHtml(mode || '-')}</span>
    </div>

    <div class="bg-white rounded-lg border border-slate-200 p-2.5 space-y-1 text-[11px]">
      <div><strong>対象:</strong> ${artLabel}</div>
      <div class="grid grid-cols-2 gap-x-2 gap-y-0.5 pt-1 text-[10px] text-slate-700">
        <div>楽曲: <strong>${incomingSongs.length}曲</strong>（新規${newSongsCount} / 更新${updSongsCount}）</div>
        <div>ライブ: <strong>${incomingLives.length}公演</strong>（新規${newLivesCount} / 更新${updLivesCount}）</div>
        <div>アワード: <strong>${incomingAwards.length}件</strong></div>
        <div>TV・CM: <strong>${incomingMedia.length}件</strong></div>
        <div>YouTube: <strong>${incomingVideos.length}本</strong>（新規${incomingVideos.filter(v => !existingVideoIds.has(v.video_id)).length}）</div>
        ${mode === 'patch_update' ? `<div>曲パッチ: <strong>${incomingPatches.length}曲</strong> / お知らせ: <strong>${incomingTimeline.length}件</strong></div>` : ''}
      </div>
    </div>

    ${incomingSongs.length > 0 ? `
      <div class="text-[10px] text-slate-600">
        <span class="font-bold">取り込み曲サンプル:</span> ${incomingSongs.slice(0, 5).map(s => escapeHtml(s.title)).join(' / ')}${incomingSongs.length > 5 ? ` …他${incomingSongs.length - 5}曲` : ''}
      </div>
    ` : ''}
    ${incomingLives.length > 0 ? `
      <div class="text-[10px] text-slate-600">
        <span class="font-bold">取り込み公演サンプル:</span> ${incomingLives.slice(0, 3).map(l => `${escapeHtml(l.date || '')} ${escapeHtml(l.title)}`).join(' / ')}${incomingLives.length > 3 ? ` …他${incomingLives.length - 3}公演` : ''}
      </div>
    ` : ''}

    ${errors.length > 0 ? `
      <div class="p-2 rounded-lg bg-rose-100/80 text-rose-900 space-y-1">
        <div class="font-bold">エラー（${errors.length}件）</div>
        ${errors.slice(0, 8).map(e => `<div>・${escapeHtml(e)}</div>`).join('')}
      </div>
    ` : ''}
    ${warnings.length > 0 ? `
      <div class="p-2 rounded-lg bg-amber-100/80 text-amber-900 space-y-1">
        <div class="font-bold">注意・自動修復（${warnings.length}件）</div>
        ${warnings.slice(0, 8).map(w => `<div>・${escapeHtml(w)}</div>`).join('')}
      </div>
    ` : ''}

    ${!isError ? `
      <button onclick="submitJsonUpdate()" class="w-full py-2 rounded-lg theme-bg text-white font-bold text-xs">内容を確認して合体保存する</button>
    ` : ''}
  `;
}

/**
 * 直前のバックアップから復元
 */
async function restoreBackupData() {
  const pin = document.getElementById('admin-pin-input').value.trim();
  if (!pin) { showToast('PINを入力してください'); return; }
  if (!confirm('直前の保存前の状態へデータベースを巻き戻します。よろしいですか？')) return;
  try {
    const res = await callGasPost({ action: 'restoreBackup', pin });
    if (res && res.ok) {
      DB = res.data;
      localStorage.setItem('ma_db_cache_v24', JSON.stringify(DB));
      cleanupLocalStateAfterSync_();
      updateHeaderUI(); renderApp(); closeCenterModal();
      showToast('直前のバックアップから復元しました');
    } else {
      showToast(res ? res.error : '復元エラー');
    }
  } catch (err) {
    showToast('通信エラー: ' + err.message);
  }
}

/**
 * 個別クイック編集（管理画面プルダウン＆各画面からの直接起動）
 */
function populateEditTargets() {
  const typeEl = document.getElementById('edit-type-select');
  const sel = document.getElementById('edit-target-select');
  if (!typeEl || !sel) return;
  const type = typeEl.value;
  let items = [];
  if (type === 'song') items = DB.songs.map(s => ({ id: s.song_id, label: `[${s.artist_id}] ${s.title} (${s.song_id})` }));
  else if (type === 'live') items = DB.lives.map(l => ({ id: l.event_id, label: `[${l.artist_id}] ${l.date} ${l.title}` }));
  else if (type === 'artist') items = DB.artists.map(a => ({ id: a.artist_id, label: `${a.name} (${a.artist_id})` }));
  else if (type === 'award') items = DB.awards.map(a => ({ id: `${a.artist_id}_${a.ym}_${a.name}`, label: `[${a.artist_id}] ${a.ym} ${a.name}` }));
  else if (type === 'media') items = DB.media_appearances.map(m => ({ id: `${m.artist_id}_${m.date}_${m.program}`, label: `[${m.artist_id}] ${m.date} ${m.program}` }));
  else if (type === 'youtube') items = DB.youtube_videos.map(v => ({ id: v.video_id, label: `[${v.artist_id}] ${v.title}` }));
  sel.innerHTML = items.map(it => `<option value="${escapeHtml(it.id)}">${escapeHtml(it.label)}</option>`).join('');
}

function openSelectedQuickEdit() {
  const type = document.getElementById('edit-type-select').value;
  const id = document.getElementById('edit-target-select').value;
  if (!id) { showToast('編集対象を選択してください'); return; }
  openQuickEditModal(type, id);
}

function openQuickEditModal(targetType, targetId) {
  const content = document.getElementById('center-modal-content');
  let titleLabel = '';
  let formHtml = '';

  if (targetType === 'song') {
    const s = DB.songs.find(x => x.song_id === targetId);
    if (!s) { showToast('楽曲が見つかりません'); return; }
    titleLabel = `楽曲編集: ${s.title}`;
    const m = s.metrics || {};
    const l = s.links || {};
    formHtml = `
      <div class="grid grid-cols-2 gap-2">
        <div class="col-span-2"><label class="text-[10px] font-bold text-slate-500">曲名</label><input id="qe-title" value="${escapeHtml(s.title)}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">収録アルバム</label><input id="qe-album" value="${escapeHtml(s.album || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">リリース日</label><input id="qe-release" value="${escapeHtml(s.release_date || '')}" placeholder="YYYY-MM-DD" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">種別</label>
          <select id="qe-vtype" class="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white">
            ${['original', 'cover', 'orchestra', 'piano', 'english', 'collab', 'other'].map(vt => `<option value="${vt}" ${(s.version_type || 'original') === vt ? 'selected' : ''}>${vt}</option>`).join('')}
          </select>
        </div>
        <div><label class="text-[10px] font-bold text-slate-500">作詞 / 作曲 / 編曲</label><div class="grid grid-cols-3 gap-1">
          <input id="qe-lyrics" value="${escapeHtml(s.lyrics || '')}" placeholder="作詞" class="px-1.5 py-1.5 border border-slate-200 rounded text-[11px]">
          <input id="qe-music" value="${escapeHtml(s.music || '')}" placeholder="作曲" class="px-1.5 py-1.5 border border-slate-200 rounded text-[11px]">
          <input id="qe-arr" value="${escapeHtml(s.arrangement || '')}" placeholder="編曲" class="px-1.5 py-1.5 border border-slate-200 rounded text-[11px]">
        </div></div>
        <div class="col-span-2"><label class="text-[10px] font-bold text-slate-500">タイアップ</label><input id="qe-tieup" value="${escapeHtml(formatTieupText(s.tieup))}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div class="col-span-2"><label class="text-[10px] font-bold text-slate-500">解説</label><textarea id="qe-desc" rows="3" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs">${escapeHtml(s.description || '')}</textarea></div>
        <div><label class="text-[10px] font-bold text-slate-500">Billboard累計(億回)</label><input id="qe-bb" type="number" step="0.1" value="${m.bb_streams_oku ?? ''}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">Spotify再生数</label><input id="qe-sp-num" type="number" value="${m.spotify_streams ?? ''}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">YouTube MV再生数</label><input id="qe-yt-num" type="number" value="${m.yt_mv_views ?? ''}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">TFT再生数</label><input id="qe-tft-num" type="number" value="${m.yt_tft_views ?? ''}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div class="col-span-2"><label class="text-[10px] font-bold text-slate-500">YouTube MV URL</label><input id="qe-yt-mv" value="${escapeHtml(l.yt_mv || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div class="col-span-2"><label class="text-[10px] font-bold text-slate-500">YouTube Audio URL</label><input id="qe-yt-audio" value="${escapeHtml(l.yt_audio || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div class="col-span-2"><label class="text-[10px] font-bold text-slate-500">THE FIRST TAKE URL</label><input id="qe-yt-tft" value="${escapeHtml(l.yt_tft || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">Spotify URL</label><input id="qe-sp-url" value="${escapeHtml(l.spotify || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">YT Music URL</label><input id="qe-ytm-url" value="${escapeHtml(l.ytm || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div class="col-span-2"><label class="text-[10px] font-bold text-slate-500">獲得記録（1行につき1件）</label><textarea id="qe-records" rows="3" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs">${escapeHtml((s.records || []).join('\n'))}</textarea></div>
      </div>
    `;
  } else if (targetType === 'live') {
    const ev = DB.lives.find(x => x.event_id === targetId);
    if (!ev) { showToast('ライブが見つかりません'); return; }
    titleLabel = `ライブ編集: ${ev.title}`;
    const setlistText = (ev.setlist || []).map(it => `${it.name || ''} | ${it.song_id || ''} | ${it.note || ''}`).join('\n');
    formHtml = `
      <div class="grid grid-cols-2 gap-2">
        <div><label class="text-[10px] font-bold text-slate-500">公演日</label><input id="qe-date" value="${escapeHtml(ev.date || '')}" placeholder="YYYY-MM-DD" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">ステータス</label>
          <select id="qe-status" class="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white">
            <option value="completed" ${ev.status === 'completed' ? 'selected' : ''}>開催済 (completed)</option>
            <option value="upcoming" ${ev.status === 'upcoming' ? 'selected' : ''}>開催予定 (upcoming)</option>
          </select>
        </div>
        <div class="col-span-2"><label class="text-[10px] font-bold text-slate-500">公演名</label><input id="qe-title" value="${escapeHtml(ev.title || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">種別</label>
          <select id="qe-type" class="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white">
            ${['ワンマン', 'ツアー', 'フェス', '対バン', '海外'].map(tp => `<option value="${tp}" ${ev.type === tp ? 'selected' : ''}>${tp}</option>`).join('')}
          </select>
        </div>
        <div><label class="text-[10px] font-bold text-slate-500">都道府県・国</label><input id="qe-pref" value="${escapeHtml(ev.prefecture || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">会場</label><input id="qe-venue" value="${escapeHtml(ev.venue || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">ゲスト</label><input id="qe-guest" value="${escapeHtml(ev.guest || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div class="col-span-2">
          <label class="text-[10px] font-bold text-slate-500 block">セットリスト（1行1曲：「曲名 | song_id | 備考」 ※ID空欄でも曲名一致で自動補完）</label>
          <textarea id="qe-setlist" rows="8" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono text-[11px] bg-slate-50">${escapeHtml(setlistText)}</textarea>
        </div>
      </div>
    `;
  } else if (targetType === 'artist') {
    const a = DB.artists.find(x => x.artist_id === targetId);
    if (!a) { showToast('アーティストが見つかりません'); return; }
    titleLabel = `アーティスト編集: ${a.name}`;
    formHtml = `
      <div class="space-y-2">
        <div><label class="text-[10px] font-bold text-slate-500">正式アーティスト名</label><input id="qe-name" value="${escapeHtml(a.name || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div class="grid grid-cols-2 gap-2">
          <div><label class="text-[10px] font-bold text-slate-500">短縮名</label><input id="qe-short" value="${escapeHtml(a.short_name || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
          <div><label class="text-[10px] font-bold text-slate-500">テーマカラー</label><input id="qe-color" value="${escapeHtml(a.theme_color || '#005BAC')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        </div>
        <div><label class="text-[10px] font-bold text-slate-500">紹介文（tagline）</label><textarea id="qe-tagline" rows="2" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs">${escapeHtml(a.tagline || '')}</textarea></div>
        <div><label class="text-[10px] font-bold text-slate-500">画像URL</label><input id="qe-imgurl" value="${escapeHtml(a.image_url || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">またはYouTube動画ID（11桁）</label><input id="qe-imgyt" value="${escapeHtml(a.image_yt_id || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
      </div>
    `;
  } else if (targetType === 'award') {
    const aw = DB.awards.find(a => `${a.artist_id}_${a.ym}_${a.name}` === targetId);
    if (!aw) { showToast('アワードが見つかりません'); return; }
    titleLabel = 'アワード編集';
    formHtml = `
      <div class="space-y-2">
        <div><label class="text-[10px] font-bold text-slate-500">年月（YYYY-MM）</label><input id="qe-ym" value="${escapeHtml(aw.ym || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">賞・記録名</label><input id="qe-name" value="${escapeHtml(aw.name || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">対象（曲名や全体）</label><input id="qe-target" value="${escapeHtml(aw.target || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">紐づけ song_id（空欄でも対象曲名一致で自動補完）</label><input id="qe-songid" value="${escapeHtml(aw.song_id || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
      </div>
    `;
  } else if (targetType === 'media') {
    const m = DB.media_appearances.find(x => `${x.artist_id}_${x.date}_${x.program}` === targetId);
    if (!m) { showToast('TV・CMデータが見つかりません'); return; }
    titleLabel = 'TV・CM出演編集';
    formHtml = `
      <div class="space-y-2">
        <div class="grid grid-cols-2 gap-2">
          <div><label class="text-[10px] font-bold text-slate-500">放送日</label><input id="qe-date" value="${escapeHtml(m.date || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
          <div><label class="text-[10px] font-bold text-slate-500">種別</label><input id="qe-mtype" value="${escapeHtml(m.media_type || 'TV音楽番組')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        </div>
        <div><label class="text-[10px] font-bold text-slate-500">番組・CM名</label><input id="qe-program" value="${escapeHtml(m.program || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">披露曲（カンマ区切り・曲名一致で自動リンク）</label><input id="qe-songs" value="${escapeHtml((m.songs || []).join(', '))}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">備考</label><input id="qe-note" value="${escapeHtml(m.note || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
      </div>
    `;
  } else if (targetType === 'youtube') {
    const v = DB.youtube_videos.find(x => x.video_id === targetId);
    if (!v) { showToast('動画が見つかりません'); return; }
    titleLabel = 'YouTube動画・秒数編集';
    const songsText = (v.songs || []).map(s => `${s.title || ''} | ${s.song_id || ''} | ${s.timestamp || ''} | ${s.original_artist || ''}`).join('\n');
    formHtml = `
      <div class="space-y-2">
        <div><label class="text-[10px] font-bold text-slate-500">タイトル</label><input id="qe-title" value="${escapeHtml(v.title || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">URL</label><input id="qe-url" value="${escapeHtml(v.url || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div class="grid grid-cols-2 gap-2">
          <div><label class="text-[10px] font-bold text-slate-500">公開日</label><input id="qe-pub" value="${escapeHtml(v.published_at || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
          <div><label class="text-[10px] font-bold text-slate-500">再生数</label><input id="qe-views" type="number" value="${v.views ?? ''}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
          <div><label class="text-[10px] font-bold text-slate-500">長さ</label><input id="qe-dur" value="${escapeHtml(v.duration || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
          <div><label class="text-[10px] font-bold text-slate-500">カテゴリ</label><input id="qe-cat" value="${escapeHtml(v.category || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        </div>
        <div><label class="text-[10px] font-bold text-slate-500">ゲスト</label><input id="qe-guest" value="${escapeHtml(v.guest || '')}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">メモ</label><textarea id="qe-memo" rows="2" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs">${escapeHtml(v.memo || '')}</textarea></div>
        <div>
          <label class="text-[10px] font-bold text-slate-500 block">収録曲＆タイムスタンプ（1行1曲：「曲名 | song_id | 03:20 | 原曲者」）</label>
          <textarea id="qe-yt-songs" rows="4" placeholder="ドライフラワー | dry_flower | 02:24 | 優里" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono text-[11px] bg-slate-50">${escapeHtml(songsText)}</textarea>
        </div>
      </div>
    `;
  }

  content.innerHTML = `
    <div class="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
      <h2 class="text-sm font-bold truncate">${escapeHtml(titleLabel)}</h2>
      <button onclick="closeCenterModal()" class="px-2.5 py-1 rounded bg-white/15 text-xs font-bold flex-shrink-0">閉じる</button>
    </div>
    <div class="p-4 overflow-y-auto space-y-3 flex-1 text-xs">
      <div>
        <label class="text-[10px] font-bold text-slate-500 block mb-1">管理者PIN</label>
        <input id="qe-pin" type="password" inputmode="numeric" value="${escapeHtml(state.adminPin)}" oninput="state.adminPin=this.value" placeholder="4桁PINを入力" class="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm sm:text-xs">
      </div>
      ${formHtml}
      <button id="qe-save-btn" onclick="submitQuickEdit('${escapeJs(targetType)}', '${escapeJs(targetId)}')" class="w-full py-2.5 rounded-xl theme-bg text-white font-bold">変更を保存する</button>
    </div>
  `;
  showModal();
}

async function submitQuickEdit(targetType, origKey) {
  const pin = document.getElementById('qe-pin').value.trim();
  if (!pin) { showToast('PINを入力してください'); return; }
  const numOrNull = id => {
    const v = document.getElementById(id).value.trim();
    return v === '' ? null : Number(v);
  };
  const strOrNull = id => {
    const v = document.getElementById(id).value.trim();
    return v === '' ? null : v;
  };

  let record = {};
  if (targetType === 'song') {
    const cur = DB.songs.find(s => s.song_id === origKey) || {};
    record = {
      title: document.getElementById('qe-title').value.trim(),
      album: document.getElementById('qe-album').value.trim(),
      release_date: strOrNull('qe-release'),
      version_type: document.getElementById('qe-vtype').value,
      lyrics: document.getElementById('qe-lyrics').value.trim(),
      music: document.getElementById('qe-music').value.trim(),
      arrangement: document.getElementById('qe-arr').value.trim(),
      tieup: strOrNull('qe-tieup'),
      description: document.getElementById('qe-desc').value.trim(),
      records: document.getElementById('qe-records').value.split('\n').map(x => x.trim()).filter(Boolean),
      metrics: Object.assign({}, cur.metrics || {}, {
        bb_streams_oku: numOrNull('qe-bb'),
        spotify_streams: numOrNull('qe-sp-num'),
        yt_mv_views: numOrNull('qe-yt-num'),
        yt_tft_views: numOrNull('qe-tft-num')
      }),
      links: Object.assign({}, cur.links || {}, {
        yt_mv: strOrNull('qe-yt-mv'),
        yt_audio: strOrNull('qe-yt-audio'),
        yt_tft: strOrNull('qe-yt-tft'),
        spotify: strOrNull('qe-sp-url'),
        ytm: strOrNull('qe-ytm-url')
      })
    };
  } else if (targetType === 'live') {
    const lines = document.getElementById('qe-setlist').value.split('\n').map(x => x.trim()).filter(Boolean);
    const setlist = lines.map((line, i) => {
      const parts = line.split('|').map(p => p.trim());
      return {
        no: i + 1,
        name: parts[0] || '',
        song_id: parts[1] || null,
        note: parts[2] || ''
      };
    });
    record = {
      date: document.getElementById('qe-date').value.trim(),
      status: document.getElementById('qe-status').value,
      title: document.getElementById('qe-title').value.trim(),
      type: document.getElementById('qe-type').value,
      prefecture: document.getElementById('qe-pref').value.trim(),
      venue: document.getElementById('qe-venue').value.trim(),
      guest: strOrNull('qe-guest'),
      setlist
    };
  } else if (targetType === 'artist') {
    record = {
      name: document.getElementById('qe-name').value.trim(),
      short_name: document.getElementById('qe-short').value.trim(),
      theme_color: document.getElementById('qe-color').value.trim() || '#005BAC',
      tagline: document.getElementById('qe-tagline').value.trim(),
      image_url: strOrNull('qe-imgurl'),
      image_yt_id: strOrNull('qe-imgyt')
    };
  } else if (targetType === 'award') {
    record = {
      ym: document.getElementById('qe-ym').value.trim(),
      name: document.getElementById('qe-name').value.trim(),
      target: document.getElementById('qe-target').value.trim(),
      song_id: strOrNull('qe-songid')
    };
  } else if (targetType === 'media') {
    const songs = document.getElementById('qe-songs').value.split(',').map(x => x.trim()).filter(Boolean);
    record = {
      date: document.getElementById('qe-date').value.trim(),
      media_type: document.getElementById('qe-mtype').value.trim(),
      program: document.getElementById('qe-program').value.trim(),
      songs,
      song_ids: songs.map(() => null),
      note: document.getElementById('qe-note').value.trim()
    };
  } else if (targetType === 'youtube') {
    const songLines = (document.getElementById('qe-yt-songs').value || '').split('\n').map(x => x.trim()).filter(Boolean);
    const ytSongs = songLines.map(line => {
      const p = line.split('|').map(x => x.trim());
      return {
        title: p[0] || '',
        song_id: p[1] || null,
        timestamp: p[2] || null,
        original_artist: p[3] || ''
      };
    });
    record = {
      title: document.getElementById('qe-title').value.trim(),
      url: document.getElementById('qe-url').value.trim(),
      published_at: document.getElementById('qe-pub').value.trim(),
      views: numOrNull('qe-views'),
      duration: document.getElementById('qe-dur').value.trim(),
      category: document.getElementById('qe-cat').value.trim(),
      guest: strOrNull('qe-guest'),
      memo: document.getElementById('qe-memo').value.trim(),
      songs: ytSongs
    };
  }

  const btn = document.getElementById('qe-save-btn');
  if (btn) { btn.disabled = true; btn.textContent = '保存中...'; }
  try {
    const res = await callGasPost({ action: 'updateRecord', pin, targetType, origKey, record });
    if (btn) { btn.disabled = false; btn.textContent = '変更を保存する'; }
    if (res && res.ok) {
      DB = res.data;
      localStorage.setItem('ma_db_cache_v24', JSON.stringify(DB));
      updateHeaderUI(); renderApp(); closeCenterModal();
      showToast('個別に保存しました');
    } else {
      showToast(res ? res.error : '保存エラー');
    }
  } catch (err) {
    if (btn) { btn.disabled = false; btn.textContent = '変更を保存する'; }
    showToast('通信エラー: ' + err.message);
  }
}

function copyWeeklyTaskPrompt() {
  const today = new Date().toISOString().slice(0, 10);
  const lastUpdated = (DB.updated_at || '').slice(0, 10) || '前回確認日';
  const listText = DB.artists.map(a => {
    const artistSongs = DB.songs
      .filter(s => s.artist_id === a.artist_id)
      .map(s => `${s.song_id}:${s.title}`)
      .join(', ');
    const upcomingLives = DB.lives
      .filter(l => l.artist_id === a.artist_id && (l.status === 'upcoming' || !(l.setlist && l.setlist.length > 0)))
      .map(l => `${l.event_id}(${l.date} ${l.title})`)
      .join(', ');
    const recentLives = DB.lives
      .filter(l => l.artist_id === a.artist_id && l.status === 'completed')
      .sort((x, y) => (y.date || '').localeCompare(x.date || ''))
      .slice(0, 5)
      .map(l => `${l.event_id}(${l.date})`)
      .join(', ');
    return `- ${a.name} (artist_id: "${a.artist_id}")\n  既存song_id一覧: ${artistSongs || 'なし'}\n  セトリ未登録・開催予定event_id（開催済なら必ずこのIDを使いstatusを"completed"へ更新）: ${upcomingLives || 'なし'}\n  直近の登録済ライブ（重複追加禁止）: ${recentLives || 'なし'}`;
  }).join('\n');

  const prompt = `あなたは音楽データベースの厳密なデータエンジニアです。
以下の登録済みアーティストについて、${lastUpdated} 以降〜${today} までの最新情報・更新点のみを調査し、schema_version: 2.4 / mode: patch_update の純粋なJSONのみを出力してください。

【厳守ルール】
- 前置き・解説・Markdownコードブロック外の文章は一切出力しない。
- 未確認・変更なしの項目は推測せず必ず null にする。
- 既存曲の更新やセトリ・アワード紐づけには、下記の既存 song_id を厳密に使用し、既存曲を new_songs に別IDで二重登録しない。
- 「セトリ未登録・開催予定event_id」の公演が開催された場合は、必ず記載の event_id を使って status:"completed" と setlist を出力する。
- 文字列値の中に生改行を入れず、ダブルクォートは必ず \\" でエスケープする。

【対象アーティストと既存ID一覧】
${listText}
${(() => {
  const noTs = (DB.youtube_videos || []).filter(v => !(v.songs && v.songs.length > 0) || v.songs.some(s => !s.timestamp));
  if (noTs.length === 0) return '';
  return `\n【タイムスタンプ調査希望の登録済みYouTube動画（概要欄等から歌唱開始秒数が分かれば youtube_videos に含めて上書き）】\n` + noTs.slice(0, 15).map(v => `- ${v.video_id} | ${v.title} | ${v.url}`).join('\n');
})()}

【出力JSONテンプレート（キー名厳守・該当なしの配列は [] のまま）】
{"schema_version":"2.4","mode":"patch_update","generated_at":"${today}","artist_updates":[{"artist_id":"id","image_yt_id":null,"image_url":null,"tagline":null}],"new_songs":[{"artist_id":"id","song_id":"id_new_song","parent_song_id":null,"version_type":"original","title":"新曲名","cover_url":null,"release_date":"YYYY-MM-DD","album":"配信限定","lyrics":"作詞","music":"作曲","arrangement":"編曲","tieup":[{"category":"アニメ","work_title":"作品名","role":"主題歌","year":2026}],"description":"80文字以内の解説","series":null,"records":[],"metrics":{"bb_streams_oku":null,"spotify_streams":null,"yt_mv_views":null,"yt_tft_views":null},"links":{"yt_mv":null,"yt_audio":null,"yt_tft":null,"yt_lives":[],"spotify":null,"ytm":null}}],"song_patches":[{"song_id":"既存song_id","album":null,"cover_url":null,"metrics":{"bb_streams_oku":null,"spotify_streams":null,"yt_mv_views":null,"yt_tft_views":null},"update_links":{"yt_mv":null,"yt_audio":null,"yt_tft":null,"spotify":null,"ytm":null},"add_yt_lives":[{"label":"ライブ映像タイトル","url":"https://..."}],"add_records":["新規達成記録"],"add_tieup":[{"category":"CM","work_title":"作品名","role":"CMソング","year":2026}]}],"lives":[{"artist_id":"id","event_id":"id-YYYY-MM-DD-name","date":"YYYY-MM-DD","title":"公演名","type":"ワンマン","venue":"会場","prefecture":"都道府県","guest":null,"status":"completed","video_links":[],"setlist":[{"no":1,"song_id":"既存または新曲song_id","name":"曲名","note":""}]}],"awards":[{"artist_id":"id","ym":"YYYY-MM","name":"賞・記録名","target":"対象曲名またはアーティスト全体","song_id":null}],"media_appearances":[{"artist_id":"id","date":"YYYY-MM-DD","media_type":"TV音楽番組","program":"番組名","songs":["曲名"],"song_ids":["song_id"],"note":""}],"youtube_videos":[],"add_timeline":[{"artist_id":"id","date":"YYYY-MM-DD","tag":"RELEASE","text":"見出し","target_type":"song","target_id":"song_id"}]}`;
  copyTextToClipboard(prompt, '週次TASK用プロンプトをコピーしました');
}

function copyInitArtistPrompt() {
  const today = new Date().toISOString().slice(0, 10);
  const prompt = `あなたは音楽データベースの厳密なデータエンジニアです。
以下の【対象アーティスト】について、Web上の最新・正確な公開情報を調査し、音楽アーカイブサイトへ1回で直接取り込むための「純粋なJSONデータのみ」を出力してください。

【対象アーティスト】
- 正式アーティスト名: 【正式名（例: Mrs. GREEN APPLE）】
- artist_id: 【半角英数スネークケース（例: mrs_green_apple）】
- short_name: 【短縮名（例: ミセス）】
- theme_color: 【#カラーコード（例: #009944）】

【収録範囲とエラー防止ルール（厳守）】
- 分割せず、1回の出力で最後まで完結する有効なJSONを出力すること（前置き・解説は禁止）。
- 全ディスコグラフィ（オリジナル曲・主要別ver.）、2025年以降の全公演とセトリ、デビュー〜現在の主要受賞歴・億回突破記録、2025年以降のTV音楽番組・CM出演を網羅すること。
- 途中切れを防ぐため、description は80文字以内で簡潔に書き、JSONは余計な空白を減らしてコンパクトに出力すること。
- 推測・創作は厳禁。URLや再生数・セトリなど未確認の項目は必ず null にすること。
- 全レコード（songs / lives / awards / media_appearances / youtube_videos）に必ず "artist_id" を付与すること。
- songs で定義した "song_id" を、lives[].setlist・awards・media_appearances でも完全に一致させること。
- 文字列内に生改行を入れず、ダブルクォートは必ず \\" でエスケープすること。

【出力JSONテンプレート】
{"schema_version":"2.4","mode":"init_artist","generated_at":"${today}","artist":{"artist_id":"id","name":"名前","short_name":"短縮","theme_color":"#005BAC","image_yt_id":null,"image_url":null,"tagline":"60文字以内の紹介","timeline":[{"date":"YYYY-MM-DD","tag":"RELEASE","text":"見出し","target_type":"song","target_id":"song_id"}],"official_links":[{"label":"公式サイト","url":"https://..."}]},"songs":[{"artist_id":"id","song_id":"id_song","parent_song_id":null,"version_type":"original","title":"曲名","cover_url":null,"release_date":"YYYY-MM-DD","album":"アルバム名または配信限定","lyrics":"作詞","music":"作曲","arrangement":"編曲","tieup":[{"category":"アニメ","work_title":"作品名","role":"主題歌","year":2026}],"description":"80文字以内の解説","series":null,"records":[],"metrics":{"bb_streams_oku":null,"spotify_streams":null,"yt_mv_views":null,"yt_tft_views":null},"links":{"yt_mv":null,"yt_audio":null,"yt_tft":null,"yt_lives":[],"spotify":null,"ytm":null}}],"lives":[{"artist_id":"id","event_id":"id-YYYY-MM-DD-name","date":"YYYY-MM-DD","title":"公演名","type":"ワンマン","venue":"会場","prefecture":"都道府県","guest":null,"status":"completed","video_links":[],"setlist":[{"no":1,"song_id":"id_song","name":"曲名","note":""}]}],"awards":[{"artist_id":"id","ym":"YYYY-MM","name":"賞名","target":"対象","song_id":null}],"media_appearances":[{"artist_id":"id","date":"YYYY-MM-DD","media_type":"TV音楽番組","program":"番組名","songs":["曲名"],"song_ids":["id_song"],"note":""}],"youtube_videos":[]}`;
  copyTextToClipboard(prompt, '新規アーティスト登録用プロンプト（1回出力版）をコピーしました');
}

function showModal() { const m = document.getElementById('center-modal'); m.classList.remove('hidden'); m.classList.add('flex'); }
function closeCenterModal() { const m = document.getElementById('center-modal'); m.classList.add('hidden'); m.classList.remove('flex'); }
function handleBackdropClick(e) { if (e.target.id === 'center-modal') closeCenterModal(); }

function renderApp() {
  const main = document.getElementById('app-main');
  if (!main || !DB) return;
  switch (state.activeTab) {
    case 'home': main.innerHTML = renderHomeView(); break;
    case 'songs': main.innerHTML = renderSongsListView(); break;
    case 'song_detail': main.innerHTML = renderSongDetailView(state.selectedSongId); break;
    case 'setlists': main.innerHTML = renderSetlistsView(); break;
    case 'awards': main.innerHTML = renderAwardsView(); break;
    case 'youtube': main.innerHTML = renderYoutubeVideosView(); break;
    case 'stats':
      main.innerHTML = window.MyStats ? window.MyStats.renderView() : '<div class="p-6 text-center text-xs text-slate-500">stats.js が読み込まれていません。</div>';
      if (window.MyStats) window.MyStats.afterRender();
      break;
    case 'quiz':
      main.innerHTML = window.LyricsQuiz ? window.LyricsQuiz.renderView() : '<div class="p-6 text-center text-xs text-slate-500">quiz.js を追加すると「歌詞＆クイズ」が使えます。</div>';
      if (window.LyricsQuiz && window.LyricsQuiz.afterRender) window.LyricsQuiz.afterRender();
      break;
    case 'story_guide': main.innerHTML = renderStoryGuideView(); break;
    case 'favorites': main.innerHTML = renderFavoritesView(); break;
    default: main.innerHTML = renderHomeView();
  }
}

/* ===== 追加機能：ロゴカスタマイズ / かんたんアーティスト作成 / マイライブ予想セトリ ===== */
function saveCustomLogoUrl() {
  const el = document.getElementById('custom-logo-input');
  state.customLogoUrl = el ? el.value.trim() : '';
  localStorage.setItem('ma_custom_logo_url', state.customLogoUrl);
  updateHeaderUI();
  showToast(state.customLogoUrl ? 'ロゴ画像を適用しました' : 'ロゴ画像を初期状態に戻しました');
}

function openQuickAddArtistModal() {
  const content = document.getElementById('center-modal-content');
  content.innerHTML = `
    <div class="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
      <h2 class="text-sm font-bold">かんたんアーティスト作成</h2>
      <button onclick="openSettingsModal()" class="px-2.5 py-1 rounded bg-white/15 text-xs font-bold">戻る</button>
    </div>
    <div class="p-4 overflow-y-auto space-y-3 flex-1 text-xs">
      <p class="text-[11px] text-slate-500 leading-relaxed">先にアーティスト枠だけ簡単に作成できます。後から一括JSON（init_artist）を同じ artist_id で取り込めば、楽曲やセトリが安全に合体上書きされます。</p>
      <div><label class="text-[10px] font-bold text-slate-500">管理者PIN</label><input id="qa-pin" type="password" inputmode="numeric" value="${escapeHtml(state.adminPin)}" oninput="state.adminPin=this.value" placeholder="4桁PIN" class="w-full px-3 py-2 border border-slate-200 rounded-lg"></div>
      <div><label class="text-[10px] font-bold text-slate-500">正式アーティスト名（必須）</label><input id="qa-name" oninput="checkQuickArtistSimilarity()" placeholder="例: ざらめ / CHIMERAZ" class="w-full px-3 py-2 border border-slate-200 rounded-lg"></div>
      <div class="grid grid-cols-2 gap-2">
        <div><label class="text-[10px] font-bold text-slate-500">artist_id（半角英数・必須）</label><input id="qa-id" oninput="checkQuickArtistSimilarity()" placeholder="例: zarame / chimeraz" class="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"></div>
        <div><label class="text-[10px] font-bold text-slate-500">短縮名</label><input id="qa-short" placeholder="例: ざらめ" class="w-full px-3 py-2 border border-slate-200 rounded-lg"></div>
      </div>
      <div id="qa-dup-warn" class="hidden p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-[11px] space-y-1"></div>
      <div class="grid grid-cols-2 gap-2">
        <div><label class="text-[10px] font-bold text-slate-500">テーマカラー</label><input id="qa-color" type="color" value="#005BAC" class="w-full h-9 border border-slate-200 rounded-lg p-1 bg-white"></div>
        <div><label class="text-[10px] font-bold text-slate-500">画像URL（任意）</label><input id="qa-img" type="url" placeholder="https://..." class="w-full px-3 py-2 border border-slate-200 rounded-lg"></div>
      </div>
      <div><label class="text-[10px] font-bold text-slate-500">別名・英語・韓国語表記（カンマ区切り・分析名寄せ用）</label><input id="qa-aliases" placeholder="例: zarame, ざらめ, 자라메" class="w-full px-3 py-2 border border-slate-200 rounded-lg"></div>
      <label class="flex items-center gap-2 text-[11px] text-slate-700"><input id="qa-overwrite" type="checkbox"> 同じ artist_id が既にある場合は上書き更新を許可する</label>
      <button id="qa-submit-btn" onclick="submitQuickAddArtist()" class="w-full py-2.5 rounded-xl theme-bg text-white font-bold">Googleドライブへ作成する</button>
    </div>
  `;
  showModal();
}

function checkQuickArtistSimilarity() {
  const name = (document.getElementById('qa-name')?.value || '').trim().toLowerCase();
  const id = (document.getElementById('qa-id')?.value || '').trim().toLowerCase();
  const box = document.getElementById('qa-dup-warn');
  if (!box) return;
  const msgs = [];
  const exactId = DB.artists.find(a => a.artist_id.toLowerCase() === id && id);
  if (exactId) msgs.push(`⚠️ 既存 artist_id「${exactId.artist_id}（${exactId.name}）」と完全一致しています。`);
  const similarName = DB.artists.find(a => name && (a.name.toLowerCase().includes(name) || name.includes(a.name.toLowerCase()) || a.short_name.toLowerCase() === name) && a.artist_id.toLowerCase() !== id);
  if (similarName) msgs.push(`💡 名前が似ている既存アーティスト「${similarName.name}（ID: ${similarName.artist_id}）」があります。二重作成にならないか確認してください。`);
  if (msgs.length > 0) { box.classList.remove('hidden'); box.innerHTML = msgs.map(m => `<div>${escapeHtml(m)}</div>`).join(''); }
  else box.classList.add('hidden');
}

async function submitQuickAddArtist() {
  const pin = document.getElementById('qa-pin').value.trim();
  const name = document.getElementById('qa-name').value.trim();
  const artist_id = document.getElementById('qa-id').value.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const short_name = document.getElementById('qa-short').value.trim() || name;
  const theme_color = document.getElementById('qa-color').value || '#005BAC';
  const image_url = document.getElementById('qa-img').value.trim() || null;
  const aliases = (document.getElementById('qa-aliases').value || '').split(',').map(x => x.trim()).filter(Boolean);
  const allowOverwrite = document.getElementById('qa-overwrite').checked;
  if (!pin || !name || !artist_id) { showToast('PIN・正式名・artist_idを入力してください'); return; }
  const btn = document.getElementById('qa-submit-btn');
  btn.disabled = true; btn.textContent = '作成中...';
  try {
    const res = await callGasPost({ action: 'createArtistQuick', pin, allowOverwrite, artist: { artist_id, name, short_name, theme_color, image_url, aliases } });
    btn.disabled = false; btn.textContent = 'Googleドライブへ作成する';
    if (res && res.ok) {
      DB = res.data;
      localStorage.setItem('ma_db_cache_v24', JSON.stringify(DB));
      state.visibleArtistIds = Array.from(new Set([...(state.visibleArtistIds || []), artist_id]));
      localStorage.setItem('ma_visible_artists', JSON.stringify(state.visibleArtistIds));
      updateHeaderUI(); renderApp(); closeCenterModal();
      showToast(`「${name}」を登録しました`);
    } else showToast(res ? res.error : '作成エラー');
  } catch (err) {
    btn.disabled = false; btn.textContent = 'Googleドライブへ作成する';
    showToast('通信エラー: ' + err.message);
  }
}

/* ===== マイライブ予想セトリ作成＆答え合わせ ===== */
function renderMyPredictionsSection() {
  const scoped = state.myPredictions.filter(p => state.activeArtistId === 'ALL' || p.artist_id === state.activeArtistId);
  return `
    <section class="portal-card p-3.5 space-y-3">
      <div class="flex items-center justify-between gap-2">
        <div>
          <h2 class="text-xs font-bold text-slate-900">マイライブ予想セトリ（${scoped.length}件）</h2>
          <p class="text-[10px] text-slate-500">予想セトリを作って本番後に的中率を採点できます</p>
        </div>
        <button onclick="openPredictionEditorModal(null)" class="px-3 py-1.5 rounded-xl theme-bg text-white text-[11px] font-bold flex-shrink-0">＋ 予想を作る</button>
      </div>
      <div class="flex items-center gap-2 text-[10px]">
        <button onclick="syncPredictionsCloud('load')" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 font-bold text-slate-700">☁ ドライブから読込</button>
        <button onclick="syncPredictionsCloud('save')" class="px-2.5 py-1 rounded-lg border border-sky-200 bg-sky-50 font-bold theme-text">☁ ドライブへ保存</button>
      </div>
      ${scoped.length === 0 ? `<div class="py-6 text-center text-xs text-slate-400">まだ予想セトリがありません。「＋ 予想を作る」から作成しましょう！</div>` : `
        <div class="space-y-2.5">
          ${scoped.map(p => `
            <div class="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <span class="text-[10px] font-bold theme-text">${escapeHtml(getArtistName(p.artist_id) || p.artist_id)} ・ 全${(p.songs || []).length}曲</span>
                  <h3 class="text-xs font-extrabold text-slate-900 truncate">${escapeHtml(p.title)}</h3>
                </div>
                <div class="flex items-center gap-1 flex-shrink-0">
                  <button onclick="openPredictionCheckModal('${escapeJs(p.id)}')" class="px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-bold">答え合わせ</button>
                  <button onclick="openPredictionEditorModal('${escapeJs(p.id)}')" class="px-2 py-1 rounded border border-slate-200 bg-white text-[10px] font-bold text-slate-700">編集</button>
                  <button onclick="deleteMyPrediction('${escapeJs(p.id)}')" class="px-2 py-1 rounded border border-rose-200 bg-rose-50 text-[10px] font-bold text-rose-600">削除</button>
                </div>
              </div>
              <div class="text-[11px] text-slate-700 space-y-0.5 max-h-36 overflow-y-auto bg-white p-2 rounded-lg border border-slate-100">
                ${(p.songs || []).map((s, i) => `<div><span class="text-slate-400 font-bold">${i + 1}.</span> ${escapeHtml(s.name)} ${s.note ? `<span class="text-[10px] text-amber-700">(${escapeHtml(s.note)})</span>` : ''}</div>`).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      `}
    </section>
  `;
}

let predDraft = { id: null, artist_id: '', title: '', songs: [] };
function openPredictionEditorModal(predId) {
  const existing = predId ? state.myPredictions.find(p => p.id === predId) : null;
  const defArtist = state.activeArtistId !== 'ALL' ? state.activeArtistId : (DB.artists[0] ? DB.artists[0].artist_id : 'yuuri');
  predDraft = existing ? JSON.parse(JSON.stringify(existing)) : { id: 'pred_' + Date.now(), artist_id: defArtist, title: '', songs: [] };
  renderPredictionEditorModalContent();
  showModal();
}

function renderPredictionEditorModalContent() {
  const artSongs = DB.songs.filter(s => s.artist_id === predDraft.artist_id && (!s.version_type || s.version_type === 'original'));
  const upcoming = DB.lives.filter(l => l.artist_id === predDraft.artist_id && l.status === 'upcoming');
  const content = document.getElementById('center-modal-content');
  content.innerHTML = `
    <div class="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
      <h2 class="text-sm font-bold">ライブ予想セトリ作成</h2>
      <button onclick="closeCenterModal()" class="px-2.5 py-1 rounded bg-white/15 text-xs font-bold">閉じる</button>
    </div>
    <div class="p-4 overflow-y-auto space-y-3 flex-1 text-xs">
      <div class="grid grid-cols-2 gap-2">
        <div>
          <label class="text-[10px] font-bold text-slate-500">アーティスト</label>
          <select onchange="predDraft.artist_id=this.value; predDraft.songs=[]; renderPredictionEditorModalContent();" class="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white text-xs">
            ${DB.artists.map(a => `<option value="${a.artist_id}" ${predDraft.artist_id === a.artist_id ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="text-[10px] font-bold text-slate-500">開催予定から選ぶ（任意）</label>
          <select onchange="if(this.value){predDraft.title=this.value; document.getElementById('pred-title-in').value=this.value;}" class="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white text-xs">
            <option value="">自由入力</option>
            ${upcoming.map(l => `<option value="${escapeHtml(l.title)}">${escapeHtml(l.date + ' ' + l.title)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div>
        <label class="text-[10px] font-bold text-slate-500">予想タイトル（例：2026年 最後の単独公演 予想）</label>
        <input id="pred-title-in" value="${escapeHtml(predDraft.title)}" oninput="predDraft.title=this.value" placeholder="公演名やテーマを入力" class="w-full px-3 py-2 border border-slate-200 rounded-lg">
      </div>
      <div class="space-y-1.5">
        <label class="text-[10px] font-bold text-slate-500">曲を追加（タップで順番に追加）</label>
        <div class="flex gap-1.5">
          <select id="pred-song-add" class="flex-1 px-2 py-1.5 border border-slate-200 rounded-lg bg-white text-xs">
            ${artSongs.map(s => `<option value="${s.song_id}">${escapeHtml(s.title)}</option>`).join('')}
          </select>
          <input id="pred-note-add" placeholder="備考(En等)" class="w-20 px-2 py-1.5 border border-slate-200 rounded-lg text-xs">
          <button onclick="addSongToPredDraft()" class="px-3 py-1.5 rounded-lg theme-bg text-white font-bold">追加</button>
        </div>
      </div>
      <div class="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-52 overflow-y-auto">
        ${predDraft.songs.length === 0 ? '<div class="p-4 text-center text-slate-400">曲を追加してください</div>' : predDraft.songs.map((s, idx) => `
          <div class="px-2.5 py-2 flex items-center justify-between gap-2 bg-white">
            <span class="truncate"><strong class="text-slate-400 mr-1">${idx + 1}.</strong> ${escapeHtml(s.name)} ${s.note ? `<span class="text-[10px] text-amber-700">[${escapeHtml(s.note)}]</span>` : ''}</span>
            <div class="flex items-center gap-1 flex-shrink-0">
              <button onclick="movePredSong(${idx}, -1)" class="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-bold">↑</button>
              <button onclick="movePredSong(${idx}, 1)" class="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-bold">↓</button>
              <button onclick="predDraft.songs.splice(${idx},1); renderPredictionEditorModalContent();" class="px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 text-[10px] font-bold">×</button>
            </div>
          </div>
        `).join('')}
      </div>
      <button onclick="savePredDraft()" class="w-full py-2.5 rounded-xl theme-bg text-white font-bold">予想セトリを保存する</button>
    </div>
  `;
}

function addSongToPredDraft() {
  const sel = document.getElementById('pred-song-add');
  const note = (document.getElementById('pred-note-add')?.value || '').trim();
  const s = DB.songs.find(x => x.song_id === sel.value);
  if (!s) return;
  predDraft.songs.push({ song_id: s.song_id, name: s.title, note });
  renderPredictionEditorModalContent();
}
function movePredSong(idx, dir) {
  const to = idx + dir;
  if (to < 0 || to >= predDraft.songs.length) return;
  const tmp = predDraft.songs[idx];
  predDraft.songs[idx] = predDraft.songs[to];
  predDraft.songs[to] = tmp;
  renderPredictionEditorModalContent();
}
function savePredDraft() {
  if (!predDraft.title.trim()) { showToast('タイトルを入力してください'); return; }
  const idx = state.myPredictions.findIndex(p => p.id === predDraft.id);
  if (idx >= 0) state.myPredictions[idx] = predDraft; else state.myPredictions.unshift(predDraft);
  localStorage.setItem('ma_my_predictions_v1', JSON.stringify(state.myPredictions));
  closeCenterModal(); renderApp();
  showToast('予想セトリを保存しました');
}
function deleteMyPrediction(id) {
  if (!confirm('この予想セトリを削除しますか？')) return;
  state.myPredictions = state.myPredictions.filter(p => p.id !== id);
  localStorage.setItem('ma_my_predictions_v1', JSON.stringify(state.myPredictions));
  renderApp(); showToast('削除しました');
}
function openPredictionCheckModal(predId) {
  const pred = state.myPredictions.find(p => p.id === predId);
  if (!pred) return;
  const lives = DB.lives.filter(l => l.artist_id === pred.artist_id && l.status === 'completed' && (l.setlist || []).length > 0);
  const content = document.getElementById('center-modal-content');
  content.innerHTML = `
    <div class="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
      <h2 class="text-sm font-bold">本番セトリと答え合わせ</h2>
      <button onclick="closeCenterModal()" class="px-2.5 py-1 rounded bg-white/15 text-xs font-bold">閉じる</button>
    </div>
    <div class="p-4 overflow-y-auto space-y-3 flex-1 text-xs">
      <select id="pred-check-live" onchange="renderPredictionCheckResult('${escapeJs(predId)}')" class="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-slate-50 font-bold text-xs">
        ${lives.map(l => `<option value="${l.event_id}">${l.date} ${escapeHtml(l.title)}</option>`).join('')}
      </select>
      <div id="pred-check-result"></div>
    </div>
  `;
  showModal();
  if (lives.length > 0) renderPredictionCheckResult(predId);
  else document.getElementById('pred-check-result').innerHTML = '<p class="text-center text-slate-400 py-4">比較できる開催済み公演がありません。</p>';
}
function renderPredictionCheckResult(predId) {
  const pred = state.myPredictions.find(p => p.id === predId);
  const liveId = document.getElementById('pred-check-live').value;
  const live = DB.lives.find(l => l.event_id === liveId);
  const box = document.getElementById('pred-check-result');
  if (!pred || !live || !box) return;
  const actualMap = new Map();
  (live.setlist || []).forEach(it => actualMap.set(it.song_id || it.name, it.no));
  let hitCount = 0, exactOrderCount = 0;
  const rows = (pred.songs || []).map((s, idx) => {
    const k = s.song_id || s.name;
    const actualNo = actualMap.get(k);
    const hit = actualNo !== undefined;
    const exact = hit && actualNo === (idx + 1);
    if (hit) hitCount++;
    if (exact) exactOrderCount++;
    return `<div class="py-1.5 flex items-center justify-between gap-2 ${hit ? 'text-slate-900' : 'text-slate-400 line-through'}">
      <span><strong>${idx + 1}.</strong> ${escapeHtml(s.name)}</span>
      <span class="text-[10px] font-extrabold ${exact ? 'text-amber-600' : (hit ? 'text-emerald-600' : 'text-slate-400')}">${exact ? '🎯 曲順ピタリ!' : (hit ? `〇 的中(本番${actualNo}曲目)` : '✕ 外れ')}</span>
    </div>`;
  }).join('');
  const rate = pred.songs.length ? Math.round((hitCount / pred.songs.length) * 100) : 0;
  box.innerHTML = `
    <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-center space-y-1 mb-3">
      <div class="text-[11px] font-bold text-emerald-800">的中率</div>
      <div class="text-2xl font-extrabold text-emerald-700">${rate}% <span class="text-xs">(${hitCount}/${pred.songs.length}曲的中)</span></div>
      <div class="text-[11px] font-bold text-amber-700">曲順ピタリ賞: ${exactOrderCount}曲</div>
    </div>
    <div class="divide-y divide-slate-100 border border-slate-200 rounded-xl px-3 bg-white">${rows}</div>
  `;
}
async function syncPredictionsCloud(mode) {
  if (mode === 'load') {
    try {
      const res = await fetch(`${GAS_API_URL}?type=predictions`, { method: 'GET', redirect: 'follow' });
      const json = await res.json();
      if (json && json.ok && json.data && Array.isArray(json.data.items)) {
        state.myPredictions = json.data.items;
        localStorage.setItem('ma_my_predictions_v1', JSON.stringify(state.myPredictions));
        renderApp(); showToast(`ドライブから${state.myPredictions.length}件読み込みました`);
      }
    } catch (e) { showToast('読み込みエラー: ' + e.message); }
  } else {
    const pin = state.adminPin || prompt('管理者PINを入力してください');
    if (!pin) return;
    state.adminPin = pin;
    try {
      const res = await callGasPost({ action: 'savePredictions', pin, items: state.myPredictions });
      if (res && res.ok) showToast('予想セトリをGoogleドライブへ保存しました');
      else showToast(res ? res.error : '保存エラー');
    } catch (e) { showToast('通信エラー: ' + e.message); }
  }
}
/* ===== 自分の文字で新規追加（曲・ライブ・お知らせ・アワード・TV・YouTube） ===== */
function openManualAddModal(targetType) {
  const defArtist = state.activeArtistId !== 'ALL' ? state.activeArtistId : (DB.artists[0] ? DB.artists[0].artist_id : '');
  const today = new Date().toISOString().slice(0, 10);
  const labels = { song: '楽曲を追加', live: 'ライブ・セトリを追加', timeline: 'お知らせを追加', award: 'アワード・記録を追加', media: 'TV・CM出演を追加', youtube: 'YouTube動画を追加' };
  const artistSelect = `
    <div>
      <label class="text-[10px] font-bold text-slate-500">アーティスト</label>
      <select id="ma-artist" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white">
        ${DB.artists.map(a => `<option value="${a.artist_id}" ${defArtist === a.artist_id ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}
      </select>
    </div>
  `;

  let bodyHtml = '';
  if (targetType === 'song') {
    bodyHtml = `
      <div class="grid grid-cols-2 gap-2">
        <div class="col-span-2"><label class="text-[10px] font-bold text-slate-500">曲名（必須）</label><input id="ma-title" placeholder="例: 新曲タイトル" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">収録作品</label><input id="ma-album" value="配信限定" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">リリース日</label><input id="ma-release" value="${today}" placeholder="YYYY-MM-DD" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">種別</label>
          <select id="ma-vtype" class="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white">
            <option value="original">original（オリジナル）</option><option value="cover">cover</option><option value="orchestra">orchestra</option><option value="piano">piano</option><option value="collab">collab</option><option value="other">other</option>
          </select>
        </div>
        <div><label class="text-[10px] font-bold text-slate-500">song_id（空欄で自動生成）</label><input id="ma-id" placeholder="半角英数(任意)" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-mono"></div>
        <div class="col-span-2"><label class="text-[10px] font-bold text-slate-500">タイアップ（任意）</label><input id="ma-tieup" placeholder="例: ドラマ主題歌" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div class="col-span-2"><label class="text-[10px] font-bold text-slate-500">解説メモ（任意）</label><textarea id="ma-desc" rows="2" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></textarea></div>
        <div class="col-span-2"><label class="text-[10px] font-bold text-slate-500">YouTube URL（MVまたは公式音源・任意）</label><input id="ma-yt" placeholder="https://www.youtube.com/watch?v=..." class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div class="col-span-2"><label class="text-[10px] font-bold text-slate-500">Spotify URL（任意）</label><input id="ma-sp" placeholder="https://open.spotify.com/track/..." class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
      </div>
    `;
  } else if (targetType === 'live') {
    bodyHtml = `
      <div class="grid grid-cols-2 gap-2">
        <div><label class="text-[10px] font-bold text-slate-500">公演日（必須）</label><input id="ma-date" value="${today}" placeholder="YYYY-MM-DD" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">状態</label>
          <select id="ma-status" class="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white">
            <option value="completed">開催済 (completed)</option><option value="upcoming">開催予定 (upcoming)</option>
          </select>
        </div>
        <div class="col-span-2"><label class="text-[10px] font-bold text-slate-500">公演名（必須）</label><input id="ma-title" placeholder="例: 2027年アリーナツアー 横浜公演" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">種別</label>
          <select id="ma-type" class="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white">
            <option value="ワンマン">ワンマン</option><option value="ツアー">ツアー</option><option value="フェス">フェス</option><option value="対バン">対バン</option><option value="海外">海外</option>
          </select>
        </div>
        <div><label class="text-[10px] font-bold text-slate-500">都道府県・国</label><input id="ma-pref" placeholder="例: 神奈川県" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">会場</label><input id="ma-venue" placeholder="例: Kアリーナ横浜" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">ゲスト（任意）</label><input id="ma-guest" placeholder="なしなら空欄" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div class="col-span-2">
          <label class="text-[10px] font-bold text-slate-500 block">セットリスト（1行1曲：曲名だけでOK！備考は「曲名 | アンコール」形式で入力・既存曲へ自動リンク）</label>
          <textarea id="ma-setlist" rows="7" placeholder="サンダーボルト&#10;カーテンコール&#10;ドライフラワー | 弾き語り&#10;ベテルギウス | アンコール" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-slate-50"></textarea>
        </div>
      </div>
    `;
  } else if (targetType === 'timeline') {
    bodyHtml = `
      <div class="grid grid-cols-2 gap-2">
        <div><label class="text-[10px] font-bold text-slate-500">日付</label><input id="ma-date" value="${today}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">タグ</label>
          <select id="ma-tag" class="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white">
            <option value="LIVE">LIVE</option><option value="RELEASE">RELEASE</option><option value="RECORD">RECORD</option><option value="YOUTUBE">YOUTUBE</option><option value="INFO">INFO</option>
          </select>
        </div>
        <div class="col-span-2"><label class="text-[10px] font-bold text-slate-500">お知らせ見出し（必須）</label><textarea id="ma-text" rows="3" placeholder="例: 2027年アリーナツアー開催決定！" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></textarea></div>
      </div>
    `;
  } else if (targetType === 'award') {
    bodyHtml = `
      <div class="space-y-2">
        <div><label class="text-[10px] font-bold text-slate-500">年月（YYYY-MM）</label><input id="ma-ym" value="${today.slice(0, 7)}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">賞・記録名（必須）</label><input id="ma-name" placeholder="例: Billboardストリーミング累計〇億回突破" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">対象曲名または「アーティスト全体」（曲名一致で自動リンク）</label><input id="ma-target" placeholder="例: ベテルギウス" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
      </div>
    `;
  } else if (targetType === 'media') {
    bodyHtml = `
      <div class="space-y-2">
        <div class="grid grid-cols-2 gap-2">
          <div><label class="text-[10px] font-bold text-slate-500">放送日</label><input id="ma-date" value="${today}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
          <div><label class="text-[10px] font-bold text-slate-500">種別</label><input id="ma-mtype" value="TV音楽番組" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        </div>
        <div><label class="text-[10px] font-bold text-slate-500">番組・CM名（必須）</label><input id="ma-program" placeholder="例: CDTVライブ!ライブ!" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">披露曲（カンマ区切り・既存曲へ自動リンク）</label><input id="ma-songs" placeholder="例: カーテンコール, ビリミリオン" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">備考（任意）</label><input id="ma-note" placeholder="例: フルサイズ生披露" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
      </div>
    `;
  } else if (targetType === 'youtube') {
    bodyHtml = `
      <div class="space-y-2">
        <div><label class="text-[10px] font-bold text-slate-500">YouTube URL（必須・ID自動抽出）</label><input id="ma-url" placeholder="https://www.youtube.com/watch?v=..." class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">動画タイトル（必須）</label><input id="ma-title" placeholder="動画タイトルを入力" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div class="grid grid-cols-2 gap-2">
          <div><label class="text-[10px] font-bold text-slate-500">カテゴリ</label><input id="ma-cat" value="コラボ歌唱" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
          <div><label class="text-[10px] font-bold text-slate-500">公開日</label><input id="ma-pub" value="${today}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        </div>
        <div><label class="text-[10px] font-bold text-slate-500">ゲスト（任意）</label><input id="ma-guest" placeholder="例: 川崎鷹也" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"></div>
        <div><label class="text-[10px] font-bold text-slate-500">収録曲（1行1曲：「曲名 | 開始秒数」 既存曲へ自動リンク）</label><textarea id="ma-yt-songs" rows="3" placeholder="ベテルギウス | 00:00&#10;ドライフラワー | 04:15" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-slate-50"></textarea></div>
      </div>
    `;
  }

  const content = document.getElementById('center-modal-content');
  content.innerHTML = `
    <div class="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
      <h2 class="text-sm font-bold">${labels[targetType] || '新規追加'}</h2>
      <button onclick="openSettingsModal()" class="px-2.5 py-1 rounded bg-white/15 text-xs font-bold">戻る</button>
    </div>
    <div class="p-4 overflow-y-auto space-y-3 flex-1 text-xs">
      <div>
        <label class="text-[10px] font-bold text-slate-500 block mb-1">管理者PIN</label>
        <input id="ma-pin" type="password" inputmode="numeric" value="${escapeHtml(state.adminPin)}" oninput="state.adminPin=this.value" placeholder="4桁PINを入力" class="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm sm:text-xs">
      </div>
      ${artistSelect}
      ${bodyHtml}
      <button id="ma-save-btn" onclick="submitManualAdd('${targetType}')" class="w-full py-2.5 rounded-xl theme-bg text-white font-bold">Googleドライブへ追加する</button>
    </div>
  `;
  showModal();
}

async function submitManualAdd(targetType) {
  const pin = document.getElementById('ma-pin').value.trim();
  const artist_id = document.getElementById('ma-artist').value;
  if (!pin) { showToast('PINを入力してください'); return; }
  const val = id => (document.getElementById(id)?.value || '').trim();
  let record = { artist_id };

  if (targetType === 'song') {
    const title = val('ma-title');
    if (!title) { showToast('曲名を入力してください'); return; }
    const ytUrl = val('ma-yt') || null;
    record = {
      artist_id,
      song_id: val('ma-id').toLowerCase().replace(/[^a-z0-9_]/g, '_') || null,
      parent_song_id: null,
      version_type: val('ma-vtype') || 'original',
      title,
      cover_url: null,
      release_date: val('ma-release') || null,
      album: val('ma-album') || '配信限定',
      lyrics: getArtistName(artist_id),
      music: getArtistName(artist_id),
      arrangement: '',
      tieup: val('ma-tieup') || null,
      description: val('ma-desc'),
      series: null,
      records: [],
      metrics: { bb_streams_oku: null, spotify_streams: null, yt_mv_views: null, yt_tft_views: null },
      links: { yt_mv: ytUrl, yt_audio: null, yt_tft: null, yt_lives: [], spotify: val('ma-sp') || null, ytm: null }
    };
  } else if (targetType === 'live') {
    const title = val('ma-title'), date = val('ma-date');
    if (!title || !date) { showToast('公演日と公演名を入力してください'); return; }
    const setlist = val('ma-setlist').split('\n').map(x => x.trim()).filter(Boolean).map((line, i) => {
      const p = line.split('|').map(s => s.trim());
      return { no: i + 1, song_id: null, name: p[0], note: p[1] || '' };
    });
    record = {
      artist_id,
      event_id: null,
      date, title,
      type: val('ma-type') || 'ワンマン',
      venue: val('ma-venue'),
      prefecture: val('ma-pref'),
      guest: val('ma-guest') || null,
      status: val('ma-status') || 'completed',
      video_links: [],
      setlist
    };
  } else if (targetType === 'timeline') {
    const text = val('ma-text');
    if (!text) { showToast('見出しを入力してください'); return; }
    record = { artist_id, date: val('ma-date'), tag: val('ma-tag') || 'INFO', text, target_type: '', target_id: '' };
  } else if (targetType === 'award') {
    const name = val('ma-name');
    if (!name) { showToast('賞・記録名を入力してください'); return; }
    record = { artist_id, ym: val('ma-ym'), name, target: val('ma-target') || 'アーティスト全体', song_id: null };
  } else if (targetType === 'media') {
    const program = val('ma-program');
    if (!program) { showToast('番組名を入力してください'); return; }
    const songs = val('ma-songs').split(',').map(x => x.trim()).filter(Boolean);
    record = { artist_id, date: val('ma-date'), media_type: val('ma-mtype') || 'TV音楽番組', program, songs, song_ids: songs.map(() => null), note: val('ma-note') };
  } else if (targetType === 'youtube') {
    const url = val('ma-url'), title = val('ma-title');
    const vid = extractYtId(url);
    if (!vid || !title) { showToast('正しいYouTube URLとタイトルを入力してください'); return; }
    const songs = val('ma-yt-songs').split('\n').map(x => x.trim()).filter(Boolean).map(line => {
      const p = line.split('|').map(s => s.trim());
      return { song_id: null, title: p[0], timestamp: p[1] || null, original_artist: getArtistName(artist_id) };
    });
    record = { artist_id, video_id: vid, title, url: `https://www.youtube.com/watch?v=${vid}`, published_at: val('ma-pub'), views: null, duration: '', category: val('ma-cat') || '動画', guest: val('ma-guest') || null, memo: '', songs };
  }

  const btn = document.getElementById('ma-save-btn');
  if (btn) { btn.disabled = true; btn.textContent = '追加保存中...'; }
  try {
    const res = await callGasPost({ action: 'addRecord', pin, targetType, record });
    if (btn) { btn.disabled = false; btn.textContent = 'Googleドライブへ追加する'; }
    if (res && res.ok) {
      DB = res.data;
      localStorage.setItem('ma_db_cache_v24', JSON.stringify(DB));
      updateHeaderUI(); renderApp(); closeCenterModal();
      showToast('追加して保存しました（自動リンク完了）');
    } else {
      showToast(res ? res.error : '追加エラー');
    }
  } catch (err) {
    if (btn) { btn.disabled = false; btn.textContent = 'Googleドライブへ追加する'; }
    showToast('通信エラー: ' + err.message);
  }
}

window.addEventListener('DOMContentLoaded', initApp);
