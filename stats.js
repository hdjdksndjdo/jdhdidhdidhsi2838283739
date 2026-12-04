/**
 * MUSIC ARCHIVE - MY STATS Analytics Engine v2
 * YouTube (HTML/JSON) + Spotify (JSON) / 多言語高精度名寄せ / 白ベースプロUI
 */
(function () {
  const IDB_NAME = 'MusicArchiveStatsDB_v1';
  const IDB_STORE = 'profiles';

  // 安全なグローバル参照ヘルパー（app.js の let DB / const state を確実に取得）
  function getDB() { return (typeof DB !== 'undefined' && DB) ? DB : null; }
  function getAppState() { return (typeof state !== 'undefined' && state) ? state : null; }

  // 多言語（日本語・英語・韓国語・ローマ字）アーティスト別名辞書
  const BUILTIN_ARTIST_ALIASES = {
    yuuri: ['優里', 'yuuri', 'ゆうり', '유우리', '優里ちゃんねる', 'yuurichannel'],
    mrs_green_apple: ['mrs. green apple', 'mrs green apple', 'mrsgreenapple', 'ミセスグリーンアップル', 'ミセス', 'mga', '미세스 그린 애플', '미세스그린애플'],
    yoasobi: ['yoasobi', 'ヨアソビ', '요아소비', 'ayase', 'ikura'],
    zarame: ['ざらめ', 'zarame', '자라메'],
    maruri: ['まるり', 'maruri', '마루리'],
    kokoa: ['心愛', 'kokoa', '코코아'],
    chimeraz: ['chimeraz', 'キメラズ', '키메라즈']
  };

  // CHIMERAZ ファミリー（チーム横断集計＆メンバー別内訳用）
  const CHIMERAZ_MEMBERS = [
    { id: 'yuuri', label: '優里', keys: ['優里', 'yuuri', 'ゆうり', '유우리', '優里ちゃんねる'] },
    { id: 'zarame', label: 'ざらめ', keys: ['ざらめ', 'zarame', '자라메'] },
    { id: 'maruri', label: 'まるり', keys: ['まるり', 'maruri', '마루리'] },
    { id: 'kokoa', label: '心愛', keys: ['心愛', 'kokoa', '코코아'] },
    { id: 'junta', label: 'じゅんた', keys: ['じゅんた', 'junta'] },
    { id: 'nari', label: 'NARI', keys: ['\\bnari\\b'], regex: true },
    { id: 'inoue_gen', label: '井上絃', keys: ['井上絃', 'inoue gen'] },
    { id: 'bak', label: 'BAK', keys: ['\\bbak\\b'], regex: true },
    { id: 'chimeraz_core', label: 'CHIMERAZ', keys: ['chimeraz', 'キメラズ', '키메라즈'] }
  ];

  // 主要曲の多言語・表記ゆれ別名辞書（日・英・韓・中・ローマ字）
  const BUILTIN_SONG_ALIASES = {
    dry_flower: ['dry flower', 'dried flowers', 'dryflower', 'どらいふらわー', '드라이플라워', '드라이 플라워', '乾燥花'],
    betelgeuse: ['betelgeuse', 'べてるぎうす', '베텔기우스', '베텔게우스', '參宿四'],
    kakurenbo: ['kakurenbo', 'hide and seek', 'かくれんぼ', '카쿠렌보', '숨바꼭질'],
    shutter: ['shutter', 'しゃったー', '셔터'],
    leo: ['leo', 'れお', '레오'],
    billimillion: ['billimillion', 'びりみりおん', '빌리밀리언'],
    peter_pan: ['peter pan', 'peterpan', 'ぴーたーぱん', '피터팬'],
    curtain_call: ['curtain call', 'curtaincall', 'かーてんこーる', '커튼콜', '커튼 콜'],
    infinity: ['infinity', 'いんふぃにてぃ', '인피니티'],
    sakurabare: ['sakurabare', 'さくらばれ', '사쿠라바레'],
    natsune: ['natsune', 'なつね', '나츠네'],
    hikousen: ['hikousen', 'ひこうせん', '비행선'],
    mizukiri: ['mizukiri', 'みずきり', '미즈키리'],
    onigokko: ['onigokko', 'おにごっこ', '오니곳코'],
    merry_go_round: ['merry go round', 'merrygoround', 'めりーごーらんど', '메리고라운드'],
    koibito_janakunatta_hi: ['koibito janakunatta hi', '연인이 아니게 된 날'],
    astronauts: ['astronauts', 'あすとろのーつ'],
    christmas_eve: ['christmas eve', 'くりすますいぶ'],
    sekai_ga_owarimashita: ['sekai ga owarimashita', '世界が終わりました'],
    thunderbolt: ['thunderbolt', 'さんだーぼると'],
    mrs_green_apple_ao_to_natsu: ['ao to natsu', 'blue and summer', 'あおとなつ', '푸름과 여름', '아오토나츠'],
    mrs_green_apple_lilac: ['lilac', 'らいらっく', '라일락'],
    mrs_green_apple_inferno: ['inferno', 'いんふぇるの', '인페르노'],
    mrs_green_apple_dance_hall: ['dance hall', 'dancehall', 'だんすほーる', '댄스홀'],
    mrs_green_apple_soranji: ['soranji', 'そらんじ', '소란지'],
    mrs_green_apple_que_sera_sera: ['que sera sera', 'けせらせら', '케세라세라'],
    mrs_green_apple_tenbyou_no_uta: ['tenbyou no uta', 'てんびょうのうた', '점묘의 노래'],
    mrs_green_apple_boku_no_koto: ['boku no koto', 'ぼくのこと', '나라는 것'],
    mrs_green_apple_magic: ['magic', 'まじっく', '매직'],
    mrs_green_apple_darling: ['darling', 'だーりん', '달링'],
    mrs_green_apple_kusushiki: ['kusushiki', 'くすしき'],
    mrs_green_apple_brand_new: ['brand new', 'brandnew'],
    yoasobi_yoru_ni_kakeru: ['racing into the night', 'into the night', 'yoru ni kakeru', '밤을 달리다', '요루니카케루'],
    yoasobi_idol: ['idol', 'あいどる', '아이돌'],
    yoasobi_gunjou: ['blue', 'gunjou', 'ぐんじょう', '군청'],
    yoasobi_kaibutsu: ['monster', 'かいぶつ', '괴물'],
    yoasobi_yusha: ['the brave', 'ゆうしゃ', '용사']
  };

  const VERSION_META = [
    { k: 'mv', label: '公式MV', cls: 'st-ver-mv', color: '#0284C7' },
    { k: 'live', label: 'ライブ映像', cls: 'st-ver-live', color: '#F59E0B' },
    { k: 'tft', label: 'THE FIRST TAKE', cls: 'st-ver-tft', color: '#0F172A' },
    { k: 'cover', label: '路上・弾き語り・カバー', cls: 'st-ver-cover', color: '#10B981' },
    { k: 'ytm', label: 'YT Music', cls: 'st-ver-ytm', color: '#E11D48' },
    { k: 'spotify', label: 'Spotify', cls: 'st-ver-spotify', color: '#16A34A' },
    { k: 'other', label: 'その他', cls: 'st-ver-other', color: '#94A3B8' }
  ];

  const st = {
    storageMode: localStorage.getItem('ma_stats_storage_mode') || 'cache',
    subTab: 'overview', // 'overview' | 'songs' | 'videos' | 'compare' | 'tools'
    sourceFilter: 'all', // 'all' | 'youtube' | 'spotify'
    periodType: 'total', // 'total' | 'year' | 'month'
    periodYear: '',
    periodMonth: '',
    songSearchQuery: '',
    songArtistSubFilter: 'ALL',
    activeProfileName: localStorage.getItem('ma_stats_active_profile') || '',
    localProfiles: {},
    cloudProfiles: {},
    cloudHistory: {},
    customAliases: JSON.parse(localStorage.getItem('ma_stats_custom_aliases_v1') || '{"artists":{},"songs":{}}'),
    previewData: null,
    selectedArtistIds: null, // null = 全アーティスト選択
    freeMode: false,
    selectedHeatmapDate: null,
    expandedSongId: null, // ランキング内で開いている曲別詳細
    compareMode: 'friend',
    compareProfileA: '',
    compareProfileB: '',
    compareYearA: String(new Date().getFullYear() - 1),
    compareYearB: String(new Date().getFullYear()),
    isParsing: false,
    parseProgressText: ''
  };

  /* ===== IndexedDB（スマホ大容量キャッシュ） ===== */
  function openIdb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE, { keyPath: 'name' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function idbGetAll() {
    try {
      const db = await openIdb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } catch (e) { return []; }
  }
  async function idbPut(name, data) {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put({ name, data });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }
  async function idbDelete(name) {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(name);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  /* ===== 初期化 ===== */
  async function initStats() {
    const rows = await idbGetAll();
    rows.forEach(r => { st.localProfiles[r.name] = r.data; });
    if (!st.activeProfileName) {
      const names = Object.keys(st.localProfiles);
      if (names.length > 0) st.activeProfileName = names[0];
    }
    // 楽曲一覧にも即座にバッジが反映されるよう再描画
    if (typeof renderApp === 'function' && getDB()) renderApp();
    loadCloudStats(true);
  }

  async function loadCloudStats(silent = false) {
    try {
      const res = await fetch(`${GAS_API_URL}?type=stats`, { method: 'GET', redirect: 'follow' });
      const json = await res.json();
      if (json && json.ok && json.data) {
        st.cloudProfiles = json.data.profiles || {};
        st.cloudHistory = json.data.history || {};
        if (json.data.custom_aliases && json.data.custom_aliases.artists) {
          st.customAliases = json.data.custom_aliases;
          localStorage.setItem('ma_stats_custom_aliases_v1', JSON.stringify(st.customAliases));
        }
        if (!st.activeProfileName) {
          const cn = Object.keys(st.cloudProfiles);
          if (cn.length > 0) {
            st.activeProfileName = cn[0];
            st.storageMode = 'cloud';
          }
        }
        if (!silent) { showToast('ドライブから分析データを同期しました'); refreshIfVisible(); }
        else if (typeof renderApp === 'function' && getDB()) renderApp();
      }
    } catch (e) {
      if (!silent) showToast('ドライブ読込エラー: ' + e.message);
    }
  }

  function getActiveProfilesMap() {
    return st.storageMode === 'cloud' ? st.cloudProfiles : st.localProfiles;
  }

  function getAllProfilesMergedForCompare() {
    const out = {};
    Object.keys(st.localProfiles).forEach(k => { out[`[端末] ${k}`] = st.localProfiles[k]; });
    Object.keys(st.cloudProfiles).forEach(k => { out[`[☁] ${k}`] = st.cloudProfiles[k]; });
    return out;
  }

  function getActiveProfileData() {
    if (st.previewData) return st.previewData;
    const map = getActiveProfilesMap();
    if (st.activeProfileName && map[st.activeProfileName]) return map[st.activeProfileName];
    if (st.activeProfileName && st.localProfiles[st.activeProfileName]) return st.localProfiles[st.activeProfileName];
    if (st.activeProfileName && st.cloudProfiles[st.activeProfileName]) return st.cloudProfiles[st.activeProfileName];
    return null;
  }

  /* ===== 高精度・多言語テキスト正規化（表記ゆれ・カタカナ/ひらがな・スペース差を吸収） ===== */
  function toHiragana(str) {
    return str.replace(/[\u30a1-\u30f6]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  }

  function normalizeText(str) {
    return toHiragana(
      String(str || '')
        .normalize('NFKC')
        .toLowerCase()
        .replace(/^watched\s+/i, '')
        .replace(/\s*を視聴しました$/g, '')
        .replace(/【[^】]*】|\[[^\]]*\]|（[^）]*）|\([^)]*\)/g, ' ')
        .replace(/(official\s*music\s*video|music\s*video|official\s*video|official\s*audio|lyric\s*video|the\s*first\s*take|acoustic\s*ver\.?|piano\s*ver\.?|orchestra\s*arrange\s*ver\.?|band\s*session|live\s*ver\.?|フル|歌詞|和訳|カナルビ|가사|번역|자막|발음|lyrics|mv|pv|hd|4k|shorts?|cover|カバー|歌ってみた)/gi, ' ')
        .replace(/[!！?？・･.,、。「」『』"'`~〜\-_/|｜#＃&＆+＋]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    );
  }

  function compactKey(str) {
    return normalizeText(str).replace(/\s+/g, '');
  }

  function getArtistMatchers() {
    const db = getDB();
    const dbArtists = (db && Array.isArray(db.artists)) ? db.artists : [];
    const list = dbArtists.map(a => {
      const built = BUILTIN_ARTIST_ALIASES[a.artist_id] || [];
      const dbAl = Array.isArray(a.aliases) ? a.aliases : [];
      const cust = (st.customAliases.artists && st.customAliases.artists[a.artist_id]) || [];
      const keys = Array.from(new Set([a.name, a.short_name, ...built, ...dbAl, ...cust].filter(Boolean).map(x => toHiragana(x.normalize('NFKC').toLowerCase()))));
      return { artist_id: a.artist_id, name: a.short_name || a.name, keys };
    });
    // CHIMERAZ ファミリー横断枠を常に用意
    if (!list.some(x => x.artist_id === 'chimeraz')) {
      const custC = (st.customAliases.artists && st.customAliases.artists.chimeraz) || [];
      const famKeys = CHIMERAZ_MEMBERS.flatMap(m => m.regex ? [] : m.keys);
      list.push({
        artist_id: 'chimeraz',
        name: 'CHIMERAZ(全員)',
        keys: Array.from(new Set([...BUILTIN_ARTIST_ALIASES.chimeraz, ...famKeys, ...custC].map(x => toHiragana(x.normalize('NFKC').toLowerCase()))))
      });
    }
    return list;
  }

  function getSongMatchers() {
    const db = getDB();
    const songs = (db && Array.isArray(db.songs)) ? db.songs : [];
    const matchers = [];
    songs.forEach(s => {
      const parentId = s.parent_song_id || s.song_id;
      const built = BUILTIN_SONG_ALIASES[s.song_id] || BUILTIN_SONG_ALIASES[parentId] || [];
      const cust = (st.customAliases.songs && (st.customAliases.songs[s.song_id] || st.customAliases.songs[parentId])) || [];
      const baseTitle = s.title.replace(/\s*-.*ver\.-|\s*\(.*?\)|\s*feat\..*$/gi, '').trim();
      const rawTerms = Array.from(new Set([s.title, baseTitle, ...built, ...cust].filter(Boolean)));
      rawTerms.forEach(term => {
        const norm = normalizeText(term);
        const comp = compactKey(term);
        if (!comp) return;
        matchers.push({
          song_id: s.song_id,
          parent_song_id: parentId,
          artist_id: s.artist_id,
          title: s.title,
          norm,
          comp,
          len: comp.length
        });
      });
    });
    return matchers.sort((a, b) => b.len - a.len);
  }

  function detectVersionTag(rawTitle, url, source) {
    if (source === 'spotify') return 'spotify';
    const t = String(rawTitle || '').toLowerCase();
    const u = String(url || '').toLowerCase();
    if (u.includes('music.youtube.com')) return 'ytm';
    if (t.includes('first take') || t.includes('ファーストテイク')) return 'tft';
    if (t.includes('live') || t.includes('ライブ') || t.includes('ツアー') || t.includes('tour') || t.includes('fes') || t.includes('フェス') || t.includes('公演') || t.includes('ドーム') || t.includes('アリーナ') || t.includes('富士急') || t.includes('国立')) return 'live';
    if (t.includes('路上') || t.includes('弾き語り') || t.includes('acoustic') || t.includes('アコースティック') || t.includes('piano') || t.includes('ピアノ') || t.includes('cover') || t.includes('カバー') || t.includes('歌ってみた') || t.includes('×') || t.includes('コラボ') || t.includes('with ')) return 'cover';
    if (t.includes('mv') || t.includes('music video') || t.includes('official') || t.includes('公式')) return 'mv';
    return 'other';
  }

  function toJstParts(isoStr) {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return null;
    const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
    const y = jst.getUTCFullYear();
    const m = String(jst.getUTCMonth() + 1).padStart(2, '0');
    const day = String(jst.getUTCDate()).padStart(2, '0');
    const h = jst.getUTCHours();
    const w = jst.getUTCDay();
    return { ts: d.getTime(), date: `${y}-${m}-${day}`, ym: `${y}-${m}`, year: String(y), hour: h, dow: w };
  }

  /* ===== Google Takeout HTML（watch-history.html）強化パーサー ===== */
  function decodeHtmlEntities(str) {
    return String(str || '')
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ');
  }

  function parseHtmlTimeToIso(rawTime) {
    const s = String(rawTime || '').replace(/\u3000/g, ' ').trim();
    if (!s) return null;
    const jp = s.match(/(\d{4})\s*[\/年\-]\s*(\d{1,2})\s*[\/月\-]\s*(\d{1,2})\s*日?[,\s]+(午前|午後)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(JST|UTC|GMT))?/i);
    if (jp) {
      let [, y, mo, d, ampm, h, mi, se, tz] = jp;
      let hour = Number(h);
      if (ampm === '午後' && hour < 12) hour += 12;
      if (ampm === '午前' && hour === 12) hour = 0;
      const offset = (tz && tz.toUpperCase() === 'UTC') ? 'Z' : '+09:00';
      return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}T${String(hour).padStart(2, '0')}:${mi}:${se || '00'}${offset}`;
    }
    const cleaned = s.replace(/\s+JST$/i, ' GMT+0900').replace(/,/g, ' ');
    const dt = new Date(cleaned);
    if (!isNaN(dt.getTime()) && dt.getFullYear() >= 2005 && dt.getFullYear() <= 2100) {
      return dt.toISOString();
    }
    return null;
  }

  function parseYoutubeHtmlToRecords(htmlText) {
    const chunks = htmlText.split('outer-cell');
    const records = [];
    for (let i = 1; i < chunks.length; i++) {
      const chunk = chunks[i];
      if (chunk.includes('Google Ads') || chunk.includes('Google 広告')) continue;
      const bodyMatch = chunk.match(/mdl-typography--body-1[^>]*>([\s\S]*?)<\/div>/i);
      if (!bodyMatch) continue;
      const bodyHtml = bodyMatch[1];
      if (bodyHtml.includes('/post/') || bodyHtml.includes('を表示しました')) continue;

      const links = [];
      const aRe = /<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      let m;
      while ((m = aRe.exec(bodyHtml)) !== null) {
        links.push({
          url: decodeHtmlEntities(m[1]),
          text: decodeHtmlEntities(m[2].replace(/<[^>]+>/g, '')).trim()
        });
      }
      if (links.length === 0) continue;
      const vidLink = links.find(l => /youtube\.com\/(watch|shorts)|youtu\.be\//i.test(l.url));
      if (!vidLink) continue;

      const chLink = links.find(l => l !== vidLink);
      const plain = decodeHtmlEntities(bodyHtml.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''));
      const lines = plain.split('\n').map(x => x.trim()).filter(Boolean);
      let isoTime = null;
      for (let j = lines.length - 1; j >= 0; j--) {
        isoTime = parseHtmlTimeToIso(lines[j]);
        if (isoTime) break;
      }
      if (!isoTime) continue;

      records.push({
        title: vidLink.text,
        titleUrl: vidLink.url,
        subtitles: chLink ? [{ name: chLink.text }] : [],
        time: isoTime
      });
    }
    return records;
  }

  /* ===== JSON / HTML ファイル解析（YouTube & Spotify 両対応） ===== */
  async function handleFilesUpload(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    st.isParsing = true;
    st.parseProgressText = 'ファイルを読み込んでいます...';
    refreshIfVisible();

    const db = getDB();
    const artistMatchers = getArtistMatchers();
    const songMatchers = getSongMatchers();
    // 登録済みYouTube動画（video_id -> song_id）マップも名寄せに活用
    const knownVideoMap = new Map();
    if (db && Array.isArray(db.youtube_videos)) {
      db.youtube_videos.forEach(v => {
        if (v.video_id) knownVideoMap.set(v.video_id, v);
      });
    }

    const baseEvents = st.previewData ? [...st.previewData.events] : (getActiveProfileData() ? [...(getActiveProfileData().events || [])] : []);
    const seenKeys = new Set(baseEvents.map(ev => ev.k));

    let totalScanned = 0;
    let addedCount = 0;

    for (const file of files) {
      st.parseProgressText = `${file.name} を解析中...`;
      refreshIfVisible();
      await new Promise(r => setTimeout(r, 25));

      let rawArr = null;
      try {
        const text = await file.text();
        const trimmed = text.trimStart();
        if (file.name.toLowerCase().endsWith('.html') || file.name.toLowerCase().endsWith('.htm') || trimmed.startsWith('<')) {
          rawArr = parseYoutubeHtmlToRecords(text);
          if (rawArr.length === 0) throw new Error('HTML内からYouTube再生履歴が見つかりませんでした');
        } else {
          rawArr = JSON.parse(text);
          if (!Array.isArray(rawArr)) throw new Error('JSON配列形式ではありません');
        }
      } catch (err) {
        showToast(`${file.name} の読込失敗: ${err.message}`);
        continue;
      }

      totalScanned += rawArr.length;
      const total = rawArr.length;
      for (let i = 0; i < total; i++) {
        if (i % 4000 === 0 && i > 0) {
          st.parseProgressText = `${file.name} 解析中... (${i.toLocaleString()} / ${total.toLocaleString()}件)`;
          refreshIfVisible();
          await new Promise(r => setTimeout(r, 0));
        }

        const rec = rawArr[i];
        if (!rec || typeof rec !== 'object') continue;

        // A: YouTube（watch-history.html / .json）
        if (rec.title !== undefined && rec.time !== undefined) {
          if (!rec.titleUrl) continue;
          if (Array.isArray(rec.details) && rec.details.some(d => d.name && String(d.name).includes('Google Ads'))) continue;

          const rawTitle = String(rec.title).replace(/^Watched\s+/i, '').replace(/\s*を視聴しました$/g, '').trim();
          const channel = (rec.subtitles && rec.subtitles[0] && rec.subtitles[0].name) ? String(rec.subtitles[0].name) : '';
          const timeInfo = toJstParts(rec.time);
          if (!timeInfo) continue;

          const uniqKey = `yt_${timeInfo.ts}_${rec.titleUrl}`;
          if (seenKeys.has(uniqKey)) continue;

          const hayHira = toHiragana(`${rawTitle} ${channel}`.normalize('NFKC').toLowerCase());
          const compTitle = compactKey(rawTitle);
          const compHay = compactKey(`${rawTitle} ${channel}`);
          const vidMatch = String(rec.titleUrl).match(/(?:v=|youtu\.be\/|shorts\/)([a-zA-Z0-9_-]{11})/);
          const vid = vidMatch ? vidMatch[1] : null;

          // 1) アーティスト判定
          const hitArtistIds = new Set();
          artistMatchers.forEach(am => {
            if (am.artist_id === 'chimeraz') return;
            if (am.keys.some(k => hayHira.includes(k))) hitArtistIds.add(am.artist_id);
          });

          // 2) CHIMERAZ ファミリーメンバー判定
          const hitChimerazMembers = [];
          CHIMERAZ_MEMBERS.forEach(mr => {
            const matched = mr.regex
              ? mr.keys.some(k => new RegExp(k, 'i').test(hayHira))
              : mr.keys.some(k => hayHira.includes(toHiragana(k.toLowerCase())));
            if (matched) {
              hitChimerazMembers.push(mr.id);
              hitArtistIds.add('chimeraz');
            }
          });

          // 3) 既存楽曲マスターとの高精度マッチング（長い曲名優先＋スペース/カナ無視＋登録済動画ID照合）
          let matchedSong = null;
          if (vid && knownVideoMap.has(vid)) {
            const kv = knownVideoMap.get(vid);
            if (kv.artist_id) hitArtistIds.add(kv.artist_id);
            const firstLinked = (kv.songs || []).find(s => s.song_id);
            if (firstLinked) {
              matchedSong = { parent_song_id: firstLinked.song_id, artist_id: kv.artist_id };
            }
          }
          if (!matchedSong) {
            for (const sm of songMatchers) {
              if (sm.len <= 2 && !hitArtistIds.has(sm.artist_id)) continue;
              if (compTitle.includes(sm.comp) || compHay.includes(sm.comp)) {
                if (hitArtistIds.size === 0 || hitArtistIds.has(sm.artist_id) || hitArtistIds.has('chimeraz')) {
                  matchedSong = sm;
                  hitArtistIds.add(sm.artist_id);
                  break;
                }
              }
            }
          }

          if (!st.freeMode && hitArtistIds.size === 0 && !matchedSong) continue;

          seenKeys.add(uniqKey);
          baseEvents.push({
            k: uniqKey,
            src: 'youtube',
            ts: timeInfo.ts,
            d: timeInfo.date,
            ym: timeInfo.ym,
            y: timeInfo.year,
            h: timeInfo.hour,
            w: timeInfo.dow,
            t: rawTitle.slice(0, 120),
            ch: channel.slice(0, 60),
            u: rec.titleUrl,
            vid,
            sid: matchedSong ? matchedSong.parent_song_id : null,
            aids: Array.from(hitArtistIds),
            cm: hitChimerazMembers,
            v: detectVersionTag(rawTitle, rec.titleUrl, 'youtube')
          });
          addedCount++;
        }

        // B: Spotify 履歴（拡張履歴 / 1年履歴）
        else if (rec.ts !== undefined || rec.endTime !== undefined) {
          const msPlayed = Number(rec.ms_played ?? rec.msPlayed ?? 0);
          if (msPlayed < 30000) continue;
          const trackName = String(rec.master_metadata_track_name || rec.trackName || '').trim();
          const artistName = String(rec.master_metadata_album_artist_name || rec.artistName || '').trim();
          if (!trackName) continue;

          const rawTime = rec.ts || String(rec.endTime).replace(' ', 'T') + ':00Z';
          const timeInfo = toJstParts(rawTime);
          if (!timeInfo) continue;

          const uniqKey = `sp_${timeInfo.ts}_${trackName}_${artistName}`;
          if (seenKeys.has(uniqKey)) continue;

          const hayHira = toHiragana(`${trackName} ${artistName}`.normalize('NFKC').toLowerCase());
          const compTrack = compactKey(trackName);

          const hitArtistIds = new Set();
          artistMatchers.forEach(am => {
            if (am.artist_id === 'chimeraz') return;
            if (am.keys.some(k => hayHira.includes(k))) hitArtistIds.add(am.artist_id);
          });
          const hitChimerazMembers = [];
          CHIMERAZ_MEMBERS.forEach(mr => {
            const matched = mr.regex
              ? mr.keys.some(k => new RegExp(k, 'i').test(hayHira))
              : mr.keys.some(k => hayHira.includes(toHiragana(k.toLowerCase())));
            if (matched) {
              hitChimerazMembers.push(mr.id);
              hitArtistIds.add('chimeraz');
            }
          });

          let matchedSong = null;
          for (const sm of songMatchers) {
            if (sm.len <= 2 && !hitArtistIds.has(sm.artist_id)) continue;
            if (compTrack === sm.comp || compTrack.includes(sm.comp)) {
              if (hitArtistIds.has(sm.artist_id) || hitArtistIds.size === 0) {
                matchedSong = sm;
                hitArtistIds.add(sm.artist_id);
                break;
              }
            }
          }

          if (!st.freeMode && hitArtistIds.size === 0 && !matchedSong) continue;

          seenKeys.add(uniqKey);
          baseEvents.push({
            k: uniqKey,
            src: 'spotify',
            ts: timeInfo.ts,
            d: timeInfo.date,
            ym: timeInfo.ym,
            y: timeInfo.year,
            h: timeInfo.hour,
            w: timeInfo.dow,
            t: `${trackName} - ${artistName}`.slice(0, 120),
            ch: artistName.slice(0, 60),
            u: rec.spotify_track_uri || '',
            vid: null,
            sid: matchedSong ? matchedSong.parent_song_id : null,
            aids: Array.from(hitArtistIds),
            cm: hitChimerazMembers,
            v: 'spotify'
          });
          addedCount++;
        }
      }
    }

    baseEvents.sort((a, b) => a.ts - b.ts);
    st.previewData = {
      events: baseEvents,
      updated_at: new Date().toISOString().slice(0, 16).replace('T', ' ')
    };
    st.isParsing = false;
    st.parseProgressText = '';
    showToast(`解析完了：全${totalScanned.toLocaleString()}件中 ${addedCount.toLocaleString()}件が一致（プレビュー中）`);
    refreshIfVisible();
  }

  /* ===== 保存・削除・ロールバック ===== */
  function filterEventsForSave(events, saveArtistIds) {
    if (!saveArtistIds || saveArtistIds.length === 0) return events;
    const set = new Set(saveArtistIds);
    return events.filter(ev => (ev.aids || []).some(id => set.has(id)));
  }

  async function saveCurrentStats(destination) {
    const data = getActiveProfileData();
    if (!data || !data.events || data.events.length === 0) {
      showToast('保存するデータがありません'); return;
    }
    const selName = document.getElementById('st-save-select')?.value || '';
    const newName = (document.getElementById('st-save-newname')?.value || '').trim();
    const profileName = selName === '__NEW__' ? newName : (selName || newName);
    if (!profileName) { showToast('保存する名前を選択または入力してください'); return; }

    const checked = Array.from(document.querySelectorAll('.st-save-artist-chk:checked')).map(el => el.value);
    const saveAll = document.getElementById('st-save-all-artists')?.checked;
    const filteredEvents = saveAll ? data.events : filterEventsForSave(data.events, checked);
    if (filteredEvents.length === 0) { showToast('選択されたアーティストの履歴が0件です'); return; }

    const payload = {
      events: filteredEvents,
      updated_at: new Date().toISOString().slice(0, 16).replace('T', ' ')
    };

    if (destination === 'cache') {
      await idbPut(profileName, payload);
      st.localProfiles[profileName] = payload;
      st.storageMode = 'cache';
      st.activeProfileName = profileName;
      st.previewData = null;
      localStorage.setItem('ma_stats_storage_mode', 'cache');
      localStorage.setItem('ma_stats_active_profile', profileName);
      showToast(`「${profileName}」をスマホ内キャッシュへ保存しました（${filteredEvents.length}件）`);
      refreshIfVisible();
    } else {
      const appSt = getAppState();
      const pin = (appSt && appSt.adminPin) || prompt('Googleドライブ保存用の管理者PINを入力してください');
      if (!pin) return;
      if (appSt) appSt.adminPin = pin;
      showToast('Googleドライブへ保存中...');
      try {
        const res = await callGasPost({
          action: 'saveUserStats',
          pin,
          profileName,
          profileData: payload,
          customAliases: st.customAliases
        });
        if (res && res.ok) {
          st.cloudProfiles = res.data.profiles || {};
          st.cloudHistory = res.data.history || {};
          st.storageMode = 'cloud';
          st.activeProfileName = profileName;
          st.previewData = null;
          localStorage.setItem('ma_stats_storage_mode', 'cloud');
          localStorage.setItem('ma_stats_active_profile', profileName);
          showToast(`「${profileName}」をGoogleドライブへ上書き保存しました`);
          refreshIfVisible();
        } else showToast(res ? res.error : '保存エラー');
      } catch (e) { showToast('通信エラー: ' + e.message); }
    }
  }

  async function deleteProfileOrArtist(artistId = null) {
    const name = st.activeProfileName;
    if (!name) { showToast('削除対象のプロファイルがありません'); return; }
    const msg = artistId ? `「${name}」からアーティスト(${artistId})の履歴だけを削除しますか？` : `プロファイル「${name}」を完全に削除しますか？`;
    if (!confirm(msg)) return;

    if (st.storageMode === 'cache') {
      if (artistId) {
        const p = st.localProfiles[name];
        if (p && p.events) {
          p.events = p.events.filter(ev => !(ev.aids || []).includes(artistId) || (ev.aids || []).length > 1);
          await idbPut(name, p);
        }
      } else {
        await idbDelete(name);
        delete st.localProfiles[name];
        st.activeProfileName = Object.keys(st.localProfiles)[0] || '';
      }
      st.previewData = null;
      showToast('キャッシュから削除しました');
      refreshIfVisible();
    } else {
      const appSt = getAppState();
      const pin = (appSt && appSt.adminPin) || prompt('管理者PINを入力してください');
      if (!pin) return;
      if (appSt) appSt.adminPin = pin;
      const res = await callGasPost({ action: 'deleteUserStats', pin, profileName: name, artistId });
      if (res && res.ok) {
        st.cloudProfiles = res.data.profiles || {};
        st.cloudHistory = res.data.history || {};
        if (!artistId) st.activeProfileName = Object.keys(st.cloudProfiles)[0] || '';
        st.previewData = null;
        showToast('Googleドライブから削除しました');
        refreshIfVisible();
      } else showToast(res ? res.error : '削除エラー');
    }
  }

  async function rollbackCloudProfile() {
    const name = st.activeProfileName;
    if (!name || st.storageMode !== 'cloud') return;
    if (!confirm(`「${name}」を1つ前の保存状態に戻しますか？`)) return;
    const appSt = getAppState();
    const pin = (appSt && appSt.adminPin) || prompt('管理者PINを入力してください');
    if (!pin) return;
    if (appSt) appSt.adminPin = pin;
    const res = await callGasPost({ action: 'rollbackUserStats', pin, profileName: name });
    if (res && res.ok) {
      st.cloudProfiles = res.data.profiles || {};
      st.cloudHistory = res.data.history || {};
      showToast('1つ前の履歴へ復元しました');
      refreshIfVisible();
    } else showToast(res ? res.error : '復元エラー');
  }

  /* ===== 集計・高度アナリティクス計算 ===== */
  function getFilteredEvents(profileData, overrideArtistIds = null, ignorePeriod = false) {
    if (!profileData || !Array.isArray(profileData.events)) return [];
    const targetIds = overrideArtistIds !== null ? overrideArtistIds : st.selectedArtistIds;
    return profileData.events.filter(ev => {
      if (st.sourceFilter !== 'all' && ev.src !== st.sourceFilter) return false;
      if (!ignorePeriod) {
        if (st.periodType === 'year' && st.periodYear && ev.y !== st.periodYear) return false;
        if (st.periodType === 'month' && st.periodMonth && ev.ym !== st.periodMonth) return false;
      }
      if (st.freeMode || !targetIds) return true;
      if (targetIds.length === 0) return false;
      return (ev.aids || []).some(id => targetIds.includes(id));
    });
  }

  function getSongObjById(songId) {
    const db = getDB();
    return (db && db.songs) ? db.songs.find(x => x.song_id === songId) : null;
  }

  function getSongTitleById(songId) {
    const s = getSongObjById(songId);
    return s ? s.title : songId;
  }

  function renderMiniJacket(songId, sizeClass = 'w-11 h-11') {
    const s = getSongObjById(songId);
    if (s && typeof renderJacketHtml === 'function') {
      return renderJacketHtml(s, sizeClass);
    }
    return `<div class="${sizeClass} rounded-lg bg-slate-200 flex items-center justify-center text-[9px] font-bold text-slate-500 flex-shrink-0">♪</div>`;
  }

  function computeAnalytics(events) {
    const totalPlays = events.length;
    const dayMap = {};
    const monthMap = {};
    const hourCounts = new Array(24).fill(0);
    const dowCounts = new Array(7).fill(0);
    // 曜日(7) × 2時間刻み(12) マトリクス
    const matrix = Array.from({ length: 7 }, () => new Array(12).fill(0));
    const artistCounts = {};
    const artistMonthMap = {};
    const songStats = {};
    const urlStats = {};
    const nonSongVideos = {};
    const chimerazCounts = {};
    let chimerazTotal = 0;
    let ytCount = 0, spCount = 0;
    let firstRecordDate = null, lastRecordDate = null;

    events.forEach(ev => {
      if (ev.src === 'spotify') spCount++; else ytCount++;
      if (!firstRecordDate || ev.d < firstRecordDate) firstRecordDate = ev.d;
      if (!lastRecordDate || ev.d > lastRecordDate) lastRecordDate = ev.d;
      if (!dayMap[ev.d]) dayMap[ev.d] = [];
      dayMap[ev.d].push(ev);
      monthMap[ev.ym] = (monthMap[ev.ym] || 0) + 1;
      hourCounts[ev.h]++;
      dowCounts[ev.w]++;
      matrix[ev.w][Math.floor(ev.h / 2)]++;

      if ((ev.aids || []).includes('chimeraz')) chimerazTotal++;
      (ev.aids || []).forEach(aid => {
        if (aid === 'chimeraz') return;
        artistCounts[aid] = (artistCounts[aid] || 0) + 1;
        if (!artistMonthMap[ev.ym]) artistMonthMap[ev.ym] = {};
        artistMonthMap[ev.ym][aid] = (artistMonthMap[ev.ym][aid] || 0) + 1;
      });
      (ev.cm || []).forEach(m => { chimerazCounts[m] = (chimerazCounts[m] || 0) + 1; });

      if (ev.src === 'youtube' && ev.u) {
        if (!urlStats[ev.u]) urlStats[ev.u] = { url: ev.u, vid: ev.vid, title: ev.t, ch: ev.ch, count: 0, sid: ev.sid, aids: ev.aids, lastDate: ev.d };
        urlStats[ev.u].count++;
        if (ev.d > urlStats[ev.u].lastDate) urlStats[ev.u].lastDate = ev.d;
        if (!ev.sid) {
          if (!nonSongVideos[ev.u]) nonSongVideos[ev.u] = { url: ev.u, vid: ev.vid, title: ev.t, ch: ev.ch, count: 0, aids: ev.aids };
          nonSongVideos[ev.u].count++;
        }
      }

      if (ev.sid) {
        if (!songStats[ev.sid]) {
          songStats[ev.sid] = {
            song_id: ev.sid, count: 0, yt: 0, sp: 0,
            versions: { mv: 0, live: 0, tft: 0, cover: 0, ytm: 0, spotify: 0, other: 0 },
            firstDate: ev.d, firstTitle: ev.t, lastDate: ev.d,
            months: {}, dayCounts: {}, hours: new Array(24).fill(0), urls: {}, dates: []
          };
        }
        const ss = songStats[ev.sid];
        ss.count++;
        if (ev.src === 'spotify') ss.sp++; else ss.yt++;
        ss.versions[ev.v] = (ss.versions[ev.v] || 0) + 1;
        if (ev.d < ss.firstDate) { ss.firstDate = ev.d; ss.firstTitle = ev.t; }
        if (ev.d > ss.lastDate) ss.lastDate = ev.d;
        ss.months[ev.ym] = (ss.months[ev.ym] || 0) + 1;
        ss.dayCounts[ev.d] = (ss.dayCounts[ev.d] || 0) + 1;
        ss.hours[ev.h]++;
        ss.dates.push(ev.d);
        if (ev.src === 'youtube' && ev.u) {
          if (!ss.urls[ev.u]) ss.urls[ev.u] = { url: ev.u, title: ev.t, count: 0, ver: ev.v };
          ss.urls[ev.u].count++;
        }
      }
    });

    const sortedDays = Object.keys(dayMap).sort();
    let maxStreak = 0, curStreak = 0, prevDayMs = null;
    let peakDay = { date: '-', count: 0, topTitle: '-' };
    sortedDays.forEach(dStr => {
      const ms = new Date(dStr + 'T00:00:00Z').getTime();
      if (prevDayMs !== null && (ms - prevDayMs) === 86400000) curStreak++;
      else curStreak = 1;
      if (curStreak > maxStreak) maxStreak = curStreak;
      prevDayMs = ms;

      const list = dayMap[dStr];
      if (list.length > peakDay.count) {
        const cntMap = {};
        list.forEach(x => { const l = x.sid ? getSongTitleById(x.sid) : x.t; cntMap[l] = (cntMap[l] || 0) + 1; });
        const top = Object.entries(cntMap).sort((a, b) => b[1] - a[1])[0];
        peakDay = { date: dStr, count: list.length, topTitle: top ? top[0] : '-' };
      }
    });

    const consecutiveBest = {};
    let runSid = null, runCnt = 0, runDate = '';
    events.forEach(ev => {
      if (ev.sid && ev.sid === runSid && ev.d === runDate) runCnt++;
      else { runSid = ev.sid; runCnt = ev.sid ? 1 : 0; runDate = ev.d; }
      if (runSid && (!consecutiveBest[runSid] || runCnt > consecutiveBest[runSid].count)) {
        consecutiveBest[runSid] = { count: runCnt, date: runDate };
      }
    });

    // 月別・全曲ランキング辞書（各曲が月間で何位だったかを算出するため）
    const monthlySongCounts = {};
    events.forEach(ev => {
      if (!ev.sid) return;
      if (!monthlySongCounts[ev.ym]) monthlySongCounts[ev.ym] = {};
      monthlySongCounts[ev.ym][ev.sid] = (monthlySongCounts[ev.ym][ev.sid] || 0) + 1;
    });
    const monthlyRankLookup = {}; // { ym: { song_id: rank } }
    const monthlySummaryList = Object.keys(monthMap).sort().reverse().map(ym => {
      const sEntries = Object.entries(monthlySongCounts[ym] || {}).sort((a, b) => b[1] - a[1]);
      monthlyRankLookup[ym] = {};
      sEntries.forEach(([sid], idx) => { monthlyRankLookup[ym][sid] = idx + 1; });
      const aEntries = Object.entries(artistMonthMap[ym] || {}).sort((a, b) => b[1] - a[1]);
      return {
        ym,
        total: monthMap[ym] || 0,
        topArtist: aEntries[0] ? { id: aEntries[0][0], name: getArtistName(aEntries[0][0]) || aEntries[0][0], count: aEntries[0][1] } : null,
        topSongs: sEntries.slice(0, 3).map(([sid, cnt]) => ({ song_id: sid, title: getSongTitleById(sid), count: cnt }))
      };
    });

    Object.values(songStats).forEach(ss => {
      ss.maxConsecutive = consecutiveBest[ss.song_id] || { count: 1, date: ss.firstDate };
      const uniqDates = Array.from(new Set(ss.dates)).sort();
      let maxGap = 0, revivalDate = null;
      for (let i = 1; i < uniqDates.length; i++) {
        const gap = Math.round((new Date(uniqDates[i]) - new Date(uniqDates[i - 1])) / 86400000);
        if (gap > maxGap) { maxGap = gap; revivalDate = uniqDates[i]; }
      }
      ss.maxBlankDays = maxGap;
      ss.revivalDate = revivalDate;

      // 一番多く聴いた日
      const peakDayEntry = Object.entries(ss.dayCounts).sort((a, b) => b[1] - a[1])[0];
      ss.peakDay = peakDayEntry ? { date: peakDayEntry[0], count: peakDayEntry[1] } : { date: ss.firstDate, count: 1 };

      // 最多バージョン
      const topVerEntry = VERSION_META.map(v => ({ ...v, count: ss.versions[v.k] || 0 })).sort((a, b) => b.count - a.count)[0];
      ss.topVersion = topVerEntry && topVerEntry.count > 0 ? topVerEntry : VERSION_META[6];

      // 月間ごとの順位と回数
      ss.monthlyRanks = Object.keys(ss.months).sort().reverse().map(ym => ({
        ym,
        count: ss.months[ym],
        rank: (monthlyRankLookup[ym] && monthlyRankLookup[ym][ss.song_id]) || '-'
      }));
    });

    const mvpList = Object.keys(monthlySongCounts).sort().reverse().map(ym => {
      const top = Object.entries(monthlySongCounts[ym]).sort((a, b) => b[1] - a[1])[0];
      return { ym, song_id: top[0], title: getSongTitleById(top[0]), count: top[1] };
    });

    const night = hourCounts[22] + hourCounts[23] + hourCounts[0] + hourCounts[1] + hourCounts[2];
    const morning = hourCounts[5] + hourCounts[6] + hourCounts[7] + hourCounts[8] + hourCounts[9];
    const daytime = hourCounts.slice(10, 17).reduce((a, b) => a + b, 0);
    const evening = hourCounts.slice(17, 22).reduce((a, b) => a + b, 0);
    let timeType = 'バランス型';
    const maxBand = Math.max(night, morning, daytime, evening);
    if (maxBand > 0) {
      if (maxBand === night) timeType = '深夜エモ浸り型';
      else if (maxBand === morning) timeType = '朝通勤・目覚め型';
      else if (maxBand === evening) timeType = '夕方リラックス型';
      else timeType = '日中・作業BGM型';
    }
    const peakHour = hourCounts.indexOf(Math.max(...hourCounts));

    return {
      totalPlays, ytCount, spCount, chimerazTotal,
      firstRecordDate, lastRecordDate,
      totalDays: sortedDays.length,
      avgPerDay: sortedDays.length ? (totalPlays / sortedDays.length).toFixed(1) : '0.0',
      maxStreak, peakDay, dayMap, monthMap, hourCounts, dowCounts, matrix,
      timeType, peakHour, artistCounts, artistMonthMap, chimerazCounts,
      songStats,
      songRanking: Object.values(songStats).sort((a, b) => b.count - a.count),
      repeatUrls: Object.values(urlStats).filter(x => x.count >= 3).sort((a, b) => b.count - a.count),
      allUrls: Object.values(urlStats).sort((a, b) => b.count - a.count),
      nonSongList: Object.values(nonSongVideos).sort((a, b) => b.count - a.count),
      mvpList,
      monthlySummaryList
    };
  }

  /* ===== 既存ページ（楽曲一覧・詳細）への連携フック ===== */
  function getSongPlayCount(songId) {
    const data = getActiveProfileData();
    if (!data || !data.events) return 0;
    const db = getDB();
    const song = db && db.songs ? db.songs.find(s => s.song_id === songId) : null;
    const targetId = (song && song.parent_song_id) ? song.parent_song_id : songId;
    let c = 0;
    for (const ev of data.events) if (ev.sid === targetId) c++;
    return c;
  }

  function renderSongBadgeHtml(songId) {
    const appSt = getAppState();
    if (appSt && appSt.showMyStatsInSongs === false) return '';
    const data = getActiveProfileData();
    if (!data) return '';
    const db = getDB();
    const song = db && db.songs ? db.songs.find(s => s.song_id === songId) : null;
    const targetId = (song && song.parent_song_id) ? song.parent_song_id : songId;
    const matched = (data.events || []).filter(ev => ev.sid === targetId);
    if (matched.length === 0) return '';
    const verCounts = {};
    matched.forEach(ev => { verCounts[ev.v] = (verCounts[ev.v] || 0) + 1; });
    const topV = VERSION_META.map(v => ({ ...v, c: verCounts[v.k] || 0 })).sort((a, b) => b.c - a.c)[0];
    const label = st.previewData ? 'プレビュー' : (st.activeProfileName || 'あなた');
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold">🎧 ${escapeHtml(label)}: ${matched.length}回${topV && topV.c > 0 ? ` (${topV.label}多)` : ''}</span>`;
  }

  function renderSongDetailCardHtml(song) {
    const data = getActiveProfileData();
    if (!data) return '';
    const targetId = song.parent_song_id || song.song_id;
    const allEvs = data.events || [];
    const targetEvents = allEvs.filter(ev => ev.sid === targetId);
    if (targetEvents.length === 0) return '';

    // 全曲データから月別順位も正確に算出
    const fullAn = computeAnalytics(allEvs);
    const ss = fullAn.songStats[targetId];
    if (!ss) return '';

    const artTotal = allEvs.filter(ev => (ev.aids || []).includes(song.artist_id)).length;
    const sharePct = artTotal > 0 ? ((ss.count / artTotal) * 100).toFixed(1) : '0.0';
    const daysAgo = Math.max(0, Math.floor((Date.now() - new Date(ss.lastDate + 'T00:00:00+09:00').getTime()) / 86400000));
    const peakH = ss.hours.indexOf(Math.max(...ss.hours));
    const maxHVal = Math.max(1, ...ss.hours);
    const mKeys = Object.keys(ss.months).sort().slice(-12);
    const maxMVal = Math.max(1, ...mKeys.map(k => ss.months[k]));
    const topUrls = Object.values(ss.urls).sort((a, b) => b.count - a.count).slice(0, 6);
    const pLabel = st.previewData ? 'プレビュー' : (st.activeProfileName || 'あなた');
    const activeVers = VERSION_META.filter(v => (ss.versions[v.k] || 0) > 0);

    return `
      <section class="stats-embed space-y-3.5 text-xs">
        <div class="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
          <div>
            <span class="text-[10px] font-bold theme-text tracking-wider uppercase block">MY SONG ANALYTICS</span>
            <h2 class="text-sm font-extrabold text-slate-900">${escapeHtml(pLabel)} の視聴カルテ</h2>
          </div>
          <div class="text-right">
            <span class="text-2xl font-extrabold theme-text">${ss.count}</span><span class="text-[10px] text-slate-500 ml-0.5 font-bold">回再生</span>
            <div class="text-[10px] text-slate-500">YouTube ${ss.yt} / Spotify ${ss.sp}</div>
          </div>
        </div>

        <!-- バージョン別内訳（最多バージョン強調） -->
        <div class="space-y-1.5">
          <div class="flex items-center justify-between text-[10px]">
            <span class="font-bold text-slate-500">聴き分けバージョン内訳</span>
            <span class="font-extrabold text-slate-800">最多: <span style="color:${ss.topVersion.color}">${ss.topVersion.label} (${ss.topVersion.count}回)</span></span>
          </div>
          <div class="st-ver-bar">
            ${activeVers.map(v => `<div class="${v.cls}" style="width:${(ss.versions[v.k] / ss.count) * 100}%"></div>`).join('')}
          </div>
          <div class="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-700">
            ${activeVers.map(v => `<span><span class="st-dot" style="background:${v.color}"></span>${v.label} <strong>${ss.versions[v.k]}回</strong> (${Math.round((ss.versions[v.k] / ss.count) * 100)}%)</span>`).join('')}
          </div>
        </div>

        <!-- コア記録（一番多く聴いた日・初聴き・最終再生・連続最高） -->
        <div class="grid grid-cols-2 gap-2 text-[11px]">
          <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-200">
            <div class="text-[9px] font-bold text-slate-500">一番多く聴いた日</div>
            <div class="font-extrabold theme-text mt-0.5">${ss.peakDay.date}</div>
            <div class="text-[9px] font-bold text-slate-700 mt-0.5">1日で ${ss.peakDay.count}回再生</div>
          </div>
          <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-200">
            <div class="text-[9px] font-bold text-slate-500">同日連続リピート最高</div>
            <div class="font-extrabold text-amber-600 mt-0.5">${ss.maxConsecutive.count}回連続</div>
            <div class="text-[9px] text-slate-500 mt-0.5">${ss.maxConsecutive.date}</div>
          </div>
          <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-200">
            <div class="text-[9px] font-bold text-slate-500">初聴き記念日</div>
            <div class="font-extrabold text-slate-900 mt-0.5">${ss.firstDate}</div>
            <div class="text-[9px] text-slate-500 truncate mt-0.5">${escapeHtml(ss.firstTitle)}</div>
          </div>
          <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-200">
            <div class="text-[9px] font-bold text-slate-500">最終再生日 / シェア</div>
            <div class="font-extrabold text-slate-900 mt-0.5">${ss.lastDate} <span class="text-[9px] theme-text">(${daysAgo === 0 ? '今日' : `${daysAgo}日前`})</span></div>
            <div class="text-[9px] text-slate-500 mt-0.5">アーティスト内 ${sharePct}%${ss.maxBlankDays >= 30 ? ` ・ ${ss.maxBlankDays}日ぶり再燃` : ''}</div>
          </div>
        </div>

        <!-- 月間ごとの順位＆再生回数履歴 -->
        ${ss.monthlyRanks.length > 0 ? `
          <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-200 space-y-1.5">
            <div class="text-[10px] font-bold text-slate-500">月間ごとの順位＆再生回数</div>
            <div class="max-h-36 overflow-y-auto divide-y divide-slate-200 text-[11px]">
              ${ss.monthlyRanks.map(mr => `
                <div class="py-1 flex items-center justify-between gap-2">
                  <span class="font-mono text-[10px] font-bold text-slate-500">${mr.ym}</span>
                  <span class="px-2 py-0.2 rounded-full text-[10px] font-extrabold ${mr.rank === 1 ? 'bg-amber-100 text-amber-800' : (mr.rank <= 3 ? 'bg-sky-100 theme-text' : 'bg-white text-slate-600 border border-slate-200')}">月間 ${mr.rank}位</span>
                  <span class="font-extrabold text-slate-900">${mr.count}回</span>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <!-- 魔の時間帯 & 月別トレンド -->
        <div class="grid grid-cols-2 gap-2.5">
          <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-200">
            <div class="flex justify-between text-[10px] mb-1.5"><span class="font-bold text-slate-500">魔の時間帯</span><span class="theme-text font-extrabold">${peakH}時台</span></div>
            <div class="flex items-end gap-[2px] h-11">
              ${ss.hours.map((v, h) => `<div class="st-bar-col ${h === peakH ? 'peak' : ''}" style="height:${Math.max(6, (v / maxHVal) * 100)}%" title="${h}時: ${v}回"></div>`).join('')}
            </div>
            <div class="flex justify-between text-[8px] text-slate-400 mt-1"><span>0h</span><span>12h</span><span>23h</span></div>
          </div>
          <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-200">
            <div class="flex justify-between text-[10px] mb-1.5"><span class="font-bold text-slate-500">月別推移</span><span class="text-slate-700 font-extrabold">直近${mKeys.length}ヶ月</span></div>
            <div class="flex items-end gap-[3px] h-11">
              ${mKeys.map(k => `<div class="st-bar-col ${ss.months[k] === maxMVal ? 'peak' : ''}" style="height:${Math.max(8, (ss.months[k] / maxMVal) * 100)}%" title="${k}: ${ss.months[k]}回"></div>`).join('')}
            </div>
            <div class="flex justify-between text-[8px] text-slate-400 mt-1"><span>${mKeys[0] || ''}</span><span>${mKeys[mKeys.length - 1] || ''}</span></div>
          </div>
        </div>

        <!-- よく聴いている関連YouTube動画 -->
        ${topUrls.length > 0 ? `
          <div class="space-y-1.5 pt-2 border-t border-slate-100">
            <div class="text-[10px] font-bold text-slate-500">あなたがよく聴いている関連YouTube動画（URL別）</div>
            ${topUrls.map(u => {
              const vm = VERSION_META.find(x => x.k === u.ver) || VERSION_META[6];
              return `
                <a href="${u.url}" target="_blank" rel="noopener noreferrer" class="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200">
                  <div class="min-w-0">
                    <span class="text-[9px] font-bold px-1.5 py-0.2 rounded text-white mr-1" style="background:${vm.color}">${vm.label}</span>
                    <span class="text-[11px] font-semibold text-slate-800 truncate">${escapeHtml(u.title)}</span>
                  </div>
                  <span class="text-[11px] font-extrabold theme-text flex-shrink-0">${u.count}回 &gt;</span>
                </a>
              `;
            }).join('')}
          </div>
        ` : ''}
      </section>
    `;
  }

  /* ===== MY STATS メインビュー（白ベース・プロ仕様） ===== */
  function renderView() {
    const map = getActiveProfilesMap();
    const profileNames = Object.keys(map);
    const data = getActiveProfileData();
    const allArtists = getArtistMatchers();
    const appSt = getAppState();

    if (st.selectedArtistIds === null) {
      if (appSt && appSt.activeArtistId && appSt.activeArtistId !== 'ALL') {
        st.selectedArtistIds = [appSt.activeArtistId];
      } else {
        st.selectedArtistIds = allArtists.map(a => a.artist_id);
      }
    }

    // 期間選択用の年・月リストを抽出
    const rawEventsAllPeriod = getFilteredEvents(data, null, true);
    const availYears = Array.from(new Set(rawEventsAllPeriod.map(e => e.y))).sort().reverse();
    const availMonths = Array.from(new Set(rawEventsAllPeriod.map(e => e.ym))).sort().reverse();
    if (!st.periodYear && availYears[0]) st.periodYear = availYears[0];
    if (!st.periodMonth && availMonths[0]) st.periodMonth = availMonths[0];

    const events = getFilteredEvents(data);
    const an = computeAnalytics(events);
    const canRollback = st.storageMode === 'cloud' && st.cloudHistory[st.activeProfileName] && st.cloudHistory[st.activeProfileName].length > 0;

    return `
      <div id="stats-root" class="space-y-3.5">
        <!-- コントロールパネル -->
        <section class="st-card space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <span class="st-kicker block">PERSONAL ANALYTICS</span>
              <h1 class="text-base font-extrabold text-slate-900">MY STATS <span class="text-[11px] font-semibold text-slate-400">YouTube & Spotify</span></h1>
            </div>
            <div class="inline-flex rounded-lg p-0.5 bg-slate-100 border border-slate-200 text-[10px] font-bold">
              <button type="button" onclick="MyStats.setStorageMode('cache')" class="px-2.5 py-1 rounded-md transition ${st.storageMode === 'cache' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}">🔒 キャッシュ</button>
              <button type="button" onclick="MyStats.setStorageMode('cloud')" class="px-2.5 py-1 rounded-md transition ${st.storageMode === 'cloud' ? 'theme-bg text-white shadow-sm' : 'text-slate-500'}">☁ ドライブ</button>
            </div>
          </div>

          <div class="flex items-center gap-1.5">
            <select onchange="MyStats.selectProfile(this.value)" class="st-select flex-1 font-bold">
              <option value="">プロファイルを選択（${profileNames.length}件）</option>
              ${profileNames.map(n => `<option value="${escapeHtml(n)}" ${st.activeProfileName === n ? 'selected' : ''}>${escapeHtml(n)}（${(map[n].events || []).length.toLocaleString()}件）</option>`).join('')}
            </select>
            ${st.activeProfileName ? `<button type="button" onclick="MyStats.deleteProfile()" class="st-btn st-btn-danger">削除</button>` : ''}
            ${canRollback ? `<button type="button" onclick="MyStats.rollback()" class="st-btn" title="1つ前に戻す">↩ 戻す</button>` : ''}
          </div>

          <!-- スマホ完全対応ファイル選択 -->
          <label class="relative block border-2 border-dashed border-slate-300 hover:border-slate-500 rounded-xl p-3.5 text-center cursor-pointer bg-slate-50 transition">
            <input type="file" multiple style="position:absolute;width:1px;height:1px;opacity:0;overflow:hidden;" onchange="const fs=Array.from(this.files||[]); this.value=''; if(fs.length) MyStats.uploadFiles(fs);">
            <div class="text-xs font-extrabold theme-text">${st.isParsing ? escapeHtml(st.parseProgressText) : '＋ YouTube / Spotify 履歴ファイルを読み込む'}</div>
            <div class="text-[10px] text-slate-500 mt-0.5">watch-history.html / .json / Spotify JSON（複数同時OK）</div>
          </label>

          <!-- プレビュー保存パネル -->
          ${st.previewData ? `
            <div class="p-3 rounded-xl bg-sky-50 border border-sky-200 space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-extrabold theme-text">● プレビュー中（未保存・一致 ${st.previewData.events.length.toLocaleString()}件）</span>
                <button type="button" onclick="MyStats.discardPreview()" class="text-[10px] text-slate-500 underline font-bold">破棄</button>
              </div>
              <div class="grid grid-cols-2 gap-1.5">
                <select id="st-save-select" onchange="document.getElementById('st-save-newname').style.display=(this.value==='__NEW__'?'block':'none')" class="st-select text-[11px] bg-white">
                  <option value="__NEW__">＋ 新しい名前で保存</option>
                  ${profileNames.map(n => `<option value="${escapeHtml(n)}" ${st.activeProfileName === n ? 'selected' : ''}>上書き: ${escapeHtml(n)}</option>`).join('')}
                </select>
                <input id="st-save-newname" placeholder="保存名（例: 太郎）" class="st-input text-[11px] bg-white" value="${escapeHtml(st.activeProfileName || '')}">
              </div>
              <div class="text-[10px] text-slate-700 space-y-1">
                <label class="flex items-center gap-1.5 font-bold cursor-pointer"><input id="st-save-all-artists" type="checkbox" checked onchange="document.getElementById('st-save-artist-list').classList.toggle('hidden', this.checked)"> 全アーティスト分をまとめて保存</label>
                <div id="st-save-artist-list" class="hidden flex flex-wrap gap-1.5 pt-1">
                  ${allArtists.map(a => `<label class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-slate-200"><input type="checkbox" class="st-save-artist-chk" value="${a.artist_id}" checked> ${escapeHtml(a.name)}</label>`).join('')}
                </div>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <button type="button" onclick="MyStats.save('cache')" class="st-btn st-btn-primary">🔒 キャッシュへ保存</button>
                <button type="button" onclick="MyStats.save('cloud')" class="st-btn st-btn-dark">☁ ドライブへ保存</button>
              </div>
            </div>
          ` : ''}

          <!-- 解析対象フィルター（アーティスト複数選択＋期間選択＋ソース切替） -->
          <div class="space-y-2.5 pt-2 border-t border-slate-100">
            <div class="flex items-center justify-between text-[10px]">
              <span class="st-kicker">① アーティスト絞り込み（複数選択可）</span>
              <button type="button" onclick="MyStats.toggleFreeMode()" class="px-2 py-0.5 rounded font-bold border ${st.freeMode ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-slate-50 border-slate-200 text-slate-500'}">${st.freeMode ? '★ 全履歴フリー解析 ON' : '全履歴フリー解析 OFF'}</button>
            </div>
            ${!st.freeMode ? `
              <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button type="button" onclick="MyStats.selectAllArtists()" class="st-pill ${st.selectedArtistIds.length === allArtists.length ? 'active' : ''}">全体</button>
                ${allArtists.map(a => `
                  <button type="button" onclick="MyStats.toggleArtistFilter('${a.artist_id}')" class="st-pill ${st.selectedArtistIds.includes(a.artist_id) ? 'active' : ''}">${escapeHtml(a.name)}</button>
                `).join('')}
              </div>
            ` : ''}

            <!-- 期間選択（トータル / 年間 / 月間） -->
            <div class="space-y-1.5 pt-1 border-t border-slate-100">
              <div class="flex items-center justify-between text-[10px]">
                <span class="st-kicker">② 集計期間</span>
                ${an.firstRecordDate ? `<span class="text-[10px] font-semibold text-slate-500">記録: ${an.firstRecordDate} 〜 ${an.lastRecordDate}</span>` : ''}
              </div>
              <div class="flex items-center gap-1.5 flex-wrap">
                <button type="button" onclick="MyStats.setPeriodType('total')" class="st-pill ${st.periodType === 'total' ? 'active' : ''}">トータル</button>
                <button type="button" onclick="MyStats.setPeriodType('year')" class="st-pill ${st.periodType === 'year' ? 'active' : ''}">年間</button>
                <button type="button" onclick="MyStats.setPeriodType('month')" class="st-pill ${st.periodType === 'month' ? 'active' : ''}">月間</button>
                ${st.periodType === 'year' && availYears.length > 0 ? `
                  <select onchange="MyStats.setPeriodYear(this.value)" class="st-select py-1 text-[11px] font-bold bg-white">
                    ${availYears.map(y => `<option value="${y}" ${st.periodYear === y ? 'selected' : ''}>${y}年</option>`).join('')}
                  </select>
                ` : ''}
                ${st.periodType === 'month' && availMonths.length > 0 ? `
                  <select onchange="MyStats.setPeriodMonth(this.value)" class="st-select py-1 text-[11px] font-bold bg-white">
                    ${availMonths.map(ym => `<option value="${ym}" ${st.periodMonth === ym ? 'selected' : ''}>${ym}</option>`).join('')}
                  </select>
                ` : ''}
              </div>
            </div>

            <div class="flex items-center gap-1.5 pt-1 border-t border-slate-100">
              ${[['all', 'YT + Spotify 合算'], ['youtube', 'YouTubeのみ'], ['spotify', 'Spotifyのみ']].map(([k, l]) => `
                <button type="button" onclick="MyStats.setSourceFilter('${k}')" class="st-pill ${st.sourceFilter === k ? 'active' : ''}">${l}</button>
              `).join('')}
            </div>
          </div>
        </section>

        <!-- サブタブ -->
        <div class="bg-white p-1 rounded-xl border border-slate-200 grid grid-cols-5 gap-1 text-[10px] sm:text-[11px] font-bold">
          ${[['overview', '総合分析'], ['songs', '曲・詳細'], ['videos', '動画・企画'], ['compare', '比較'], ['tools', '登録・辞書']].map(([k, l]) => `
            <button type="button" onclick="MyStats.setSubTab('${k}')" class="py-2 rounded-lg transition ${st.subTab === k ? 'theme-bg text-white' : 'text-slate-600 hover:bg-slate-50'}">${l}</button>
          `).join('')}
        </div>

        ${!data || events.length === 0 ? `
          <div class="st-card text-center py-10 space-y-2">
            <div class="text-sm font-bold text-slate-800">この条件に一致する解析データがありません</div>
            <p class="text-[11px] text-slate-500 leading-relaxed">期間やアーティスト絞り込みを変更するか、上のボックスから履歴ファイルを読み込んでください。</p>
          </div>
        ` : renderSubTabBody(an, events, data)}
      </div>
    `;
  }

  function renderSubTabBody(an, events, profileData) {
    if (st.subTab === 'overview') return renderOverviewSubTab(an);
    if (st.subTab === 'songs') return renderSongsSubTab(an);
    if (st.subTab === 'videos') return renderVideosSubTab(an);
    if (st.subTab === 'compare') return renderCompareSubTab(profileData);
    return renderToolsSubTab(an);
  }

  /* ===== サブタブ①：総合分析 ===== */
  function renderOverviewSubTab(an) {
    const maxH = Math.max(1, ...an.hourCounts);
    const maxD = Math.max(1, ...an.dowCounts);
    const maxMat = Math.max(1, ...an.matrix.flat());
    const dowLabels = ['日', '月', '火', '水', '木', '金', '土'];

    // 期間に応じたカレンダーヒートマップ生成
    let heatmapHtml = '';
    if (st.periodType === 'month' && st.periodMonth) {
      const [yy, mm] = st.periodMonth.split('-').map(Number);
      const firstDow = new Date(yy, mm - 1, 1).getDay();
      const daysInMonth = new Date(yy, mm, 0).getDate();
      const mCells = [];
      for (let b = 0; b < firstDow; b++) mCells.push('<div></div>');
      for (let d = 1; d <= daysInMonth; d++) {
        const key = `${yy}-${String(mm).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const cnt = (an.dayMap[key] || []).length;
        const lvl = cnt === 0 ? 'bg-slate-100 text-slate-400' : (cnt <= 2 ? 'bg-sky-100 text-sky-900' : cnt <= 6 ? 'bg-sky-300 text-sky-950' : cnt <= 14 ? 'bg-sky-600 text-white' : 'bg-slate-900 text-white');
        const sel = st.selectedHeatmapDate === key ? 'ring-2 ring-rose-500' : '';
        mCells.push(`<button type="button" onclick="MyStats.selectHeatmapDate('${key}')" class="h-10 rounded-lg ${lvl} ${sel} flex flex-col items-center justify-center text-[10px] font-bold"><span>${d}</span><span class="text-[8px] opacity-80">${cnt > 0 ? cnt : ''}</span></button>`);
      }
      heatmapHtml = `
        <div class="grid grid-cols-7 gap-1 text-center text-[9px] font-bold text-slate-400 mb-1">${dowLabels.map(l => `<div>${l}</div>`).join('')}</div>
        <div class="grid grid-cols-7 gap-1">${mCells.join('')}</div>
      `;
    } else {
      const endDate = st.periodType === 'year' && st.periodYear
        ? new Date(Number(st.periodYear), 11, 31)
        : (an.lastRecordDate ? new Date(an.lastRecordDate + 'T00:00:00') : new Date());
      const cells = [];
      for (let i = 364; i >= 0; i--) {
        const d = new Date(endDate.getTime() - i * 86400000);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const cnt = (an.dayMap[key] || []).length;
        const lvl = cnt === 0 ? '' : (cnt <= 2 ? 'st-hm-l1' : cnt <= 6 ? 'st-hm-l2' : cnt <= 14 ? 'st-hm-l3' : 'st-hm-l4');
        const sel = st.selectedHeatmapDate === key ? 'selected' : '';
        cells.push(`<div onclick="MyStats.selectHeatmapDate('${key}')" class="st-hm-cell ${lvl} ${sel}" title="${key}: ${cnt}回"></div>`);
      }
      heatmapHtml = `<div class="st-heatmap-wrap"><div class="st-heatmap-grid">${cells.join('')}</div></div>`;
    }

    const dayDetailEvents = st.selectedHeatmapDate ? (an.dayMap[st.selectedHeatmapDate] || []) : [];
    const topSong = an.songRanking[0] || null;
    const artEntries = Object.entries(an.artistCounts).sort((a, b) => b[1] - a[1]);
    const artSum = artEntries.reduce((s, x) => s + x[1], 0) || 1;
    const cmEntries = Object.entries(an.chimerazCounts).sort((a, b) => b[1] - a[1]);

    return `
      <!-- 4大KPIカード -->
      <section class="grid grid-cols-2 gap-2.5">
        <div class="st-card">
          <div class="st-kicker">総再生回数</div>
          <div class="st-kpi-num theme-text mt-1">${an.totalPlays.toLocaleString()}<span class="text-xs font-bold text-slate-400 ml-1">回</span></div>
          <div class="text-[10px] text-slate-500 mt-1">YT ${an.ytCount.toLocaleString()} / Spotify ${an.spCount.toLocaleString()}</div>
        </div>
        <div class="st-card">
          <div class="st-kicker">視聴日数 / 1日平均</div>
          <div class="st-kpi-num mt-1">${an.avgPerDay}<span class="text-xs font-bold text-slate-400 ml-1">回/日</span></div>
          <div class="text-[10px] text-slate-500 mt-1">視聴日数 <strong>${an.totalDays}日</strong></div>
        </div>
        <div class="st-card">
          <div class="st-kicker">最長連続ストリーク</div>
          <div class="st-kpi-num text-amber-600 mt-1">${an.maxStreak}<span class="text-xs font-bold text-slate-400 ml-1">日連続</span></div>
          <div class="text-[10px] text-slate-500 mt-1">毎日聴き続けた最高記録</div>
        </div>
        <div class="st-card">
          <div class="st-kicker">1日最大再生回数</div>
          <div class="st-kpi-num mt-1">${an.peakDay.count}<span class="text-xs font-bold text-slate-400 ml-1">回</span></div>
          <div class="text-[10px] text-slate-500 mt-1 truncate">${an.peakDay.date} (${escapeHtml(an.peakDay.topTitle)})</div>
        </div>
      </section>

      <!-- 一番聴いた曲（ジャケット付きハイライト） -->
      ${topSong ? `
        <section onclick="navigateTo('song_detail',{songId:'${topSong.song_id}'})" class="st-card cursor-pointer hover:border-slate-400 flex items-center gap-3">
          ${renderMiniJacket(topSong.song_id, 'w-14 h-14')}
          <div class="min-w-0 flex-1">
            <span class="st-kicker theme-text block">MOST PLAYED SONG</span>
            <div class="text-sm font-extrabold text-slate-900 truncate mt-0.5">${escapeHtml(getSongTitleById(topSong.song_id))}</div>
            <div class="text-[11px] text-slate-600 mt-0.5">
              <strong class="theme-text">${topSong.count}回再生</strong> ・ 最多: ${topSong.topVersion.label} ・ 最多日: ${topSong.peakDay.date} (${topSong.peakDay.count}回)
            </div>
          </div>
          <span class="text-xs font-bold theme-text flex-shrink-0">詳細 &gt;</span>
        </section>
      ` : ''}

      <!-- 日付ごとの視聴カレンダー（タップで何を見たか詳細展開） -->
      <section class="st-card space-y-2.5">
        <div class="flex items-center justify-between">
          <div>
            <span class="st-kicker block">ACTIVITY CALENDAR</span>
            <h2 class="st-title">日付ごとの視聴履歴（${st.periodType === 'month' ? st.periodMonth : (st.periodType === 'year' ? st.periodYear + '年' : '365日')}）</h2>
          </div>
          <span class="text-[10px] text-slate-500">タップで詳細</span>
        </div>
        ${heatmapHtml}
        ${st.selectedHeatmapDate ? `
          <div class="st-subcard space-y-1.5">
            <div class="flex items-center justify-between text-[11px]">
              <strong class="theme-text">${st.selectedHeatmapDate} に見た履歴（${dayDetailEvents.length}件）</strong>
              <button type="button" onclick="MyStats.selectHeatmapDate(null)" class="text-[10px] font-bold text-slate-500">閉じる</button>
            </div>
            <div class="max-h-52 overflow-y-auto divide-y divide-slate-200 text-[11px]">
              ${dayDetailEvents.length > 0 ? dayDetailEvents.map(ev => {
                const vm = VERSION_META.find(x => x.k === ev.v) || VERSION_META[6];
                return `
                  <div class="py-1.5 flex items-center justify-between gap-2">
                    <div class="min-w-0 flex-1">
                      <span class="text-slate-400 font-mono mr-1.5">${String(ev.h).padStart(2, '0')}時</span>
                      ${ev.u && ev.src === 'youtube'
                        ? `<a href="${ev.u}" target="_blank" rel="noopener noreferrer" class="text-slate-800 font-semibold hover:underline truncate">${escapeHtml(ev.t)}</a>`
                        : `<span class="text-slate-800 font-semibold truncate">${escapeHtml(ev.sid ? getSongTitleById(ev.sid) : ev.t)}</span>`}
                    </div>
                    <span class="text-[9px] font-bold px-1.5 py-0.2 rounded text-white flex-shrink-0" style="background:${vm.color}">${vm.label}</span>
                  </div>
                `;
              }).join('') : '<div class="py-2 text-slate-400">この日の再生履歴はありません</div>'}
            </div>
          </div>
        ` : ''}
      </section>

      <!-- 選択中アーティスト別合計 & CHIMERAZ全体合計 -->
      <section class="st-card space-y-3">
        <div>
          <span class="st-kicker block">ARTIST TOTALS</span>
          <h2 class="st-title">アーティスト別 再生回数合計</h2>
        </div>
        ${st.selectedArtistIds && st.selectedArtistIds.includes('chimeraz') && an.chimerazTotal > 0 ? `
          <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-extrabold text-amber-900">CHIMERAZ ファミリー全体合計</span>
              <span class="text-base font-extrabold text-amber-800">${an.chimerazTotal.toLocaleString()}回</span>
            </div>
            <div class="flex flex-wrap gap-1.5">
              ${cmEntries.map(([mid, cnt]) => {
                const rule = CHIMERAZ_MEMBERS.find(r => r.id === mid);
                return `<span class="px-2 py-0.5 rounded bg-white border border-amber-200 text-[10px] font-bold text-slate-800">${escapeHtml(rule ? rule.label : mid)} <span class="text-amber-700">${cnt}回</span></span>`;
              }).join('')}
            </div>
          </div>
        ` : ''}
        ${artEntries.length > 0 ? `
          <div class="space-y-2.5">
            ${artEntries.map(([aid, cnt]) => {
              const pct = Math.round((cnt / artSum) * 100);
              return `
                <div class="space-y-1">
                  <div class="flex justify-between text-xs"><span class="font-bold text-slate-800">${escapeHtml(getArtistName(aid) || aid)}</span><span class="font-extrabold theme-text">${cnt.toLocaleString()}回 <span class="text-slate-400 font-semibold">(${pct}%)</span></span></div>
                  <div class="h-2 rounded-full bg-slate-100 overflow-hidden"><div class="h-full theme-bg" style="width:${pct}%"></div></div>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}
      </section>

      <!-- 月ごとにどのアーティスト・どの曲をよく聴いたか -->
      ${an.monthlySummaryList.length > 0 ? `
        <section class="st-card space-y-2.5">
          <div>
            <span class="st-kicker block">MONTHLY BREAKDOWN</span>
            <h2 class="st-title">月ごとの最多アーティスト & よく聴いた曲</h2>
          </div>
          <div class="divide-y divide-slate-100 max-h-72 overflow-y-auto text-[11px]">
            ${an.monthlySummaryList.slice(0, 24).map(ms => `
              <div class="py-2 space-y-1">
                <div class="flex items-center justify-between">
                  <span class="font-mono font-extrabold text-slate-800">${ms.ym} <span class="text-[10px] font-normal text-slate-400">(計${ms.total}回)</span></span>
                  ${ms.topArtist ? `<span class="px-2 py-0.2 rounded-full bg-sky-50 theme-text text-[10px] font-bold">最多: ${escapeHtml(ms.topArtist.name)} (${ms.topArtist.count}回)</span>` : ''}
                </div>
                <div class="flex flex-wrap gap-1.5">
                  ${ms.topSongs.map((ts, i) => `
                    <button type="button" onclick="navigateTo('song_detail',{songId:'${ts.song_id}'})" class="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-[10px] font-semibold text-slate-700 hover:bg-slate-100">
                      ${i + 1}位 ${escapeHtml(ts.title)} <strong class="theme-text">${ts.count}</strong>
                    </button>
                  `).join('') || '<span class="text-[10px] text-slate-400">曲一致なし</span>'}
                </div>
              </div>
            `).join('')}
          </div>
        </section>
      ` : ''}

      <!-- 時間帯・曜日ライフサイクル -->
      <section class="st-card space-y-3">
        <div class="flex items-center justify-between">
          <div>
            <span class="st-kicker block">LISTENING RHYTHM</span>
            <h2 class="st-title">時間帯・曜日ライフサイクル</h2>
          </div>
          <span class="px-2.5 py-1 rounded-full bg-sky-50 theme-text text-[10px] font-extrabold">${an.timeType} (${an.peakHour}時ピーク)</span>
        </div>
        <div class="flex items-end gap-[3px] h-20 pt-2">
          ${an.hourCounts.map((c, h) => `
            <div class="flex-1 flex flex-col items-center justify-end h-full">
              <div class="w-full rounded-t ${h === an.peakHour ? 'theme-bg' : 'bg-slate-300'}" style="height:${Math.max(5, (c / maxH) * 100)}%" title="${h}時: ${c}回"></div>
            </div>
          `).join('')}
        </div>
        <div class="flex justify-between text-[9px] text-slate-400"><span>0時</span><span>6時</span><span>12時</span><span>18時</span><span>23時</span></div>
        <div class="grid grid-cols-7 gap-1.5 pt-3 border-t border-slate-100 text-center">
          ${an.dowCounts.map((c, i) => `
            <div class="space-y-1">
              <div class="h-10 flex items-end justify-center"><div class="w-3.5 rounded-t theme-bg opacity-80" style="height:${Math.max(8, (c / maxD) * 100)}%"></div></div>
              <div class="text-[10px] font-bold text-slate-500">${dowLabels[i]}</div>
              <div class="text-[10px] font-extrabold text-slate-800">${c}</div>
            </div>
          `).join('')}
        </div>
        <div class="pt-3 border-t border-slate-100 space-y-1">
          <div class="text-[10px] font-bold text-slate-500 mb-1.5">曜日 × 時間帯 密度マップ（2時間刻み）</div>
          ${dowLabels.map((lbl, wi) => `
            <div class="st-matrix-grid">
              <span class="text-[9px] font-bold text-slate-400">${lbl}</span>
              ${an.matrix[wi].map((val, bi) => {
                const alpha = val === 0 ? 0 : Math.min(1, 0.15 + (val / maxMat) * 0.85);
                const bg = val === 0 ? '#F1F5F9' : `rgba(2, 132, 199, ${alpha.toFixed(2)})`;
                return `<div class="st-matrix-cell" style="background:${bg}" title="${lbl}曜 ${bi * 2}〜${bi * 2 + 2}時: ${val}回"></div>`;
              }).join('')}
            </div>
          `).join('')}
          <div class="flex justify-between text-[8px] text-slate-400 pl-5 pt-0.5"><span>0時</span><span>6時</span><span>12時</span><span>18時</span><span>22時</span></div>
        </div>
      </section>
    `;
  }

  /* ===== サブタブ②：曲ランキング（ジャケット表示・検索＆アーティスト絞り込み・月別順位＆詳細展開） ===== */
  function renderSongsSubTab(an) {
    const db = getDB();
    const scopedSongs = (db && db.songs) ? db.songs.filter(s => (!s.version_type || s.version_type === 'original') && (st.freeMode || st.selectedArtistIds.includes(s.artist_id) || (st.selectedArtistIds.includes('chimeraz') && ['yuuri', 'zarame', 'maruri', 'kokoa'].includes(s.artist_id)))) : [];
    const playedIds = new Set(Object.keys(an.songStats));
    const unplayedSongs = scopedSongs.filter(s => !playedIds.has(s.song_id));
    const compRate = scopedSongs.length > 0 ? Math.round(((scopedSongs.length - unplayedSongs.length) / scopedSongs.length) * 100) : 0;

    // ランキング内検索＆アーティスト絞り込み
    const q = (st.songSearchQuery || '').trim().toLowerCase();
    const rankArtists = Array.from(new Set(an.songRanking.map(ss => {
      const so = getSongObjById(ss.song_id);
      return so ? so.artist_id : null;
    }).filter(Boolean)));

    const filteredRanking = an.songRanking.filter(ss => {
      const so = getSongObjById(ss.song_id);
      if (st.songArtistSubFilter !== 'ALL' && (!so || so.artist_id !== st.songArtistSubFilter)) return false;
      if (q) {
        const title = (so ? so.title : ss.song_id).toLowerCase();
        const art = so ? getArtistName(so.artist_id).toLowerCase() : '';
        if (!title.includes(q) && !art.includes(q)) return false;
      }
      return true;
    });

    const albumMap = {};
    scopedSongs.forEach(s => {
      const key = `${s.artist_id}::${s.album || 'その他'}`;
      if (!albumMap[key]) albumMap[key] = { album: s.album || 'その他', artist: getArtistName(s.artist_id), total: 0, played: 0, plays: 0 };
      albumMap[key].total++;
      if (an.songStats[s.song_id]) {
        albumMap[key].played++;
        albumMap[key].plays += an.songStats[s.song_id].count;
      }
    });
    const albumList = Object.values(albumMap).filter(a => a.plays > 0).sort((a, b) => b.plays - a.plays);

    return `
      <!-- 合算楽曲ランキング（ジャケット付き・検索＆絞り込み対応） -->
      <section class="st-card space-y-3">
        <div class="flex items-center justify-between">
          <div>
            <span class="st-kicker block">AGGREGATED TRACK RANKING</span>
            <h2 class="st-title">合算楽曲ランキング（${filteredRanking.length}曲）</h2>
          </div>
          <span class="text-[10px] text-slate-500">タップで詳細展開</span>
        </div>

        <!-- 検索＆アーティスト別絞り込み -->
        <div class="space-y-2">
          <input type="search" value="${escapeHtml(st.songSearchQuery)}" onchange="MyStats.setSongSearch(this.value)" placeholder="曲名・アーティスト名で絞り込み（確定で検索）" class="st-input w-full text-xs bg-white">
          ${rankArtists.length > 1 ? `
            <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button type="button" onclick="MyStats.setSongArtistSubFilter('ALL')" class="st-pill ${st.songArtistSubFilter === 'ALL' ? 'active' : ''}">全アーティスト</button>
              ${rankArtists.map(aid => `<button type="button" onclick="MyStats.setSongArtistSubFilter('${aid}')" class="st-pill ${st.songArtistSubFilter === aid ? 'active' : ''}">${escapeHtml(getArtistName(aid) || aid)}</button>`).join('')}
            </div>
          ` : ''}
        </div>

        <div class="flex flex-wrap gap-x-2.5 gap-y-1 text-[9px] text-slate-500 pb-1 border-b border-slate-100">
          ${VERSION_META.map(v => `<span><span class="st-dot" style="background:${v.color}"></span>${v.label}</span>`).join('')}
        </div>

        <div class="divide-y divide-slate-100">
          ${filteredRanking.slice(0, 50).map((ss, idx) => {
            const isOpen = st.expandedSongId === ss.song_id;
            const activeVers = VERSION_META.filter(v => (ss.versions[v.k] || 0) > 0);
            const topUrls = Object.values(ss.urls).sort((a, b) => b.count - a.count).slice(0, 4);
            const so = getSongObjById(ss.song_id);
            return `
              <div class="py-2.5 space-y-1.5">
                <div onclick="MyStats.toggleExpandSong('${ss.song_id}')" class="cursor-pointer flex items-center gap-2.5">
                  <span class="w-5 text-center text-xs font-extrabold flex-shrink-0 ${idx < 3 ? 'theme-text' : 'text-slate-400'}">${idx + 1}</span>
                  ${renderMiniJacket(ss.song_id, 'w-11 h-11')}
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex items-center justify-between gap-2">
                      <div class="min-w-0">
                        <div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(getSongTitleById(ss.song_id))}</div>
                        <div class="text-[10px] text-slate-400 truncate">${so ? escapeHtml(getArtistName(so.artist_id)) : ''} ・ 最多: ${ss.topVersion.label}</div>
                      </div>
                      <span class="text-xs font-extrabold theme-text flex-shrink-0">${ss.count}回 ${isOpen ? '▲' : '▼'}</span>
                    </div>
                    <div class="st-ver-bar">
                      ${activeVers.map(v => `<div class="${v.cls}" style="width:${(ss.versions[v.k] / ss.count) * 100}%"></div>`).join('')}
                    </div>
                  </div>
                </div>
                ${isOpen ? `
                  <div class="st-subcard mt-2 space-y-2.5 text-[11px]">
                    <div class="flex flex-wrap gap-x-2.5 gap-y-1 text-[10px]">
                      ${activeVers.map(v => `<span><span class="st-dot" style="background:${v.color}"></span>${v.label}: <strong>${ss.versions[v.k]}回</strong></span>`).join('')}
                    </div>
                    <div class="grid grid-cols-3 gap-1.5 text-center text-[10px]">
                      <div class="bg-white rounded-lg p-1.5 border border-slate-200"><span class="text-slate-400 block">一番聴いた日</span><strong class="theme-text">${ss.peakDay.date}</strong><span class="block text-[9px] text-slate-500">${ss.peakDay.count}回</span></div>
                      <div class="bg-white rounded-lg p-1.5 border border-slate-200"><span class="text-slate-400 block">連続最高</span><strong class="text-amber-600">${ss.maxConsecutive.count}回連続</strong><span class="block text-[9px] text-slate-500">${ss.maxConsecutive.date}</span></div>
                      <div class="bg-white rounded-lg p-1.5 border border-slate-200"><span class="text-slate-400 block">初聴き / 最終</span><strong>${ss.firstDate.slice(2)}</strong><span class="block text-[9px] text-slate-500">〜${ss.lastDate.slice(2)}</span></div>
                    </div>
                    ${ss.monthlyRanks.length > 0 ? `
                      <div class="bg-white rounded-lg p-2 border border-slate-200 space-y-1">
                        <div class="text-[9px] font-bold text-slate-400">月間ごとの順位＆回数</div>
                        <div class="flex flex-wrap gap-1.5">
                          ${ss.monthlyRanks.slice(0, 12).map(mr => `<span class="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-[10px] font-bold">${mr.ym}: <span class="theme-text">${mr.rank}位</span> (${mr.count}回)</span>`).join('')}
                        </div>
                      </div>
                    ` : ''}
                    ${topUrls.length > 0 ? `
                      <div class="space-y-1">
                        ${topUrls.map(u => `<a href="${u.url}" target="_blank" rel="noopener noreferrer" class="flex justify-between gap-2 px-2 py-1 rounded bg-white border border-slate-200 text-[10px]"><span class="truncate text-slate-700">${escapeHtml(u.title)}</span><strong class="theme-text flex-shrink-0">${u.count}回 &gt;</strong></a>`).join('')}
                      </div>
                    ` : ''}
                    <button type="button" onclick="navigateTo('song_detail',{songId:'${ss.song_id}'})" class="w-full py-1.5 rounded-lg theme-bg text-white text-[11px] font-bold">この曲の完全カルテ＆公式詳細ページを開く &gt;</button>
                  </div>
                ` : ''}
              </div>
            `;
          }).join('') || '<div class="py-6 text-center text-xs text-slate-400">条件に一致する楽曲がありません</div>'}
        </div>
      </section>

      <!-- 全曲制覇度 & アルバム別愛着ランキング -->
      <section class="st-card space-y-3">
        <div class="flex items-center justify-between">
          <div>
            <span class="st-kicker block">ALBUM COMPLETION</span>
            <h2 class="st-title">全曲制覇度 & アルバム別愛着</h2>
          </div>
          <span class="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-extrabold">制覇率 ${compRate}%</span>
        </div>
        <div class="space-y-2.5">
          ${albumList.slice(0, 12).map(a => {
            const pct = Math.round((a.played / a.total) * 100);
            return `
              <div class="space-y-1">
                <div class="flex justify-between text-[11px]">
                  <span class="font-bold text-slate-800 truncate">${escapeHtml(a.album)} <span class="text-[10px] text-slate-400">(${escapeHtml(a.artist)})</span></span>
                  <span class="text-slate-600 font-bold flex-shrink-0">${a.plays}回 ・ ${a.played}/${a.total}曲 (${pct}%)</span>
                </div>
                <div class="h-1.5 rounded-full bg-slate-100 overflow-hidden"><div class="h-full ${pct === 100 ? 'bg-amber-500' : 'theme-bg'}" style="width:${pct}%"></div></div>
              </div>
            `;
          }).join('')}
        </div>
        ${unplayedSongs.length > 0 ? `
          <details class="pt-2 border-t border-slate-100 text-[11px]">
            <summary class="cursor-pointer font-bold text-slate-500">まだ1回も聴いていない曲を見る（${unplayedSongs.length}曲）</summary>
            <div class="flex flex-wrap gap-1.5 mt-2">
              ${unplayedSongs.slice(0, 40).map(s => `<button type="button" onclick="navigateTo('song_detail',{songId:'${s.song_id}'})" class="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-[10px] font-semibold text-slate-700">${escapeHtml(s.title)}</button>`).join('')}
            </div>
          </details>
        ` : ''}
      </section>
    `;
  }

  /* ===== サブタブ③：リピート動画TOP20 ＆ その他・企画・ライブ出演動画一覧 ===== */
  function renderVideosSubTab(an) {
    return `
      <!-- 定着リピート動画 TOP20（3回以上再生） -->
      <section class="st-card space-y-2.5">
        <div>
          <span class="st-kicker block">REPEAT VIDEOS</span>
          <h2 class="st-title">定着リピート動画 TOP20（3回以上再生）</h2>
        </div>
        <div class="divide-y divide-slate-100 text-xs">
          ${an.repeatUrls.slice(0, 20).map((u, i) => `
            <a href="${u.url}" target="_blank" rel="noopener noreferrer" class="py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50">
              <div class="min-w-0">
                <div class="font-bold text-slate-900 truncate"><span class="theme-text mr-1.5">${i + 1}.</span>${escapeHtml(u.title)}</div>
                <div class="text-[10px] text-slate-500 mt-0.5">${escapeHtml(u.ch || '')} ${u.sid ? `・ 曲: ${escapeHtml(getSongTitleById(u.sid))}` : ''}</div>
              </div>
              <span class="px-2 py-0.5 rounded bg-sky-50 theme-text text-[11px] font-extrabold flex-shrink-0">${u.count}回 &gt;</span>
            </a>
          `).join('') || '<div class="py-4 text-slate-400 text-center text-xs">3回以上リピートした動画はまだありません</div>'}
        </div>
      </section>

      <!-- 曲名不明・ライブ映像・企画・その他出演動画一覧 -->
      <section class="st-card space-y-2.5">
        <div>
          <span class="st-kicker block">LIVE / VARIETY / OTHER VIDEOS</span>
          <h2 class="st-title">企画・ライブ映像・その他出演動画（${an.nonSongList.length}本）</h2>
          <p class="text-[10px] text-slate-500 mt-0.5">曲名一致外でも対象アーティスト・CHIMERAZにヒットした企画動画やフェス映像</p>
        </div>
        <div class="divide-y divide-slate-100 text-xs max-h-96 overflow-y-auto">
          ${an.nonSongList.slice(0, 40).map((u, i) => `
            <a href="${u.url}" target="_blank" rel="noopener noreferrer" class="py-2 flex items-center justify-between gap-2 hover:bg-slate-50">
              <div class="min-w-0">
                <div class="font-bold text-slate-800 truncate">${escapeHtml(u.title)}</div>
                <div class="text-[10px] text-slate-400">${escapeHtml(u.ch || '')}</div>
              </div>
              <span class="font-extrabold text-slate-700 flex-shrink-0">${u.count}回 &gt;</span>
            </a>
          `).join('') || '<div class="py-4 text-slate-400 text-center text-xs">該当動画はありません</div>'}
        </div>
      </section>
    `;
  }

  /* ===== サブタブ④：比較（オタ友比較＆去年vs今年） ===== */
  function renderCompareSubTab(currentData) {
    const allProfiles = getAllProfilesMergedForCompare();
    const pKeys = Object.keys(allProfiles);
    if (!st.compareProfileA && pKeys[0]) st.compareProfileA = pKeys[0];
    if (!st.compareProfileB && pKeys[1]) st.compareProfileB = pKeys[1];
    const years = Array.from(new Set((currentData.events || []).map(ev => ev.y))).sort();

    let bodyHtml = '';
    if (st.compareMode === 'friend') {
      const pA = allProfiles[st.compareProfileA];
      const pB = allProfiles[st.compareProfileB];
      if (!pA || !pB) {
        bodyHtml = `<div class="st-card text-center py-6 text-xs text-slate-500">比較するには2人以上のプロファイルを保存してください（キャッシュとドライブ横断で比較できます）。</div>`;
      } else {
        const anA = computeAnalytics(pA.events || []);
        const anB = computeAnalytics(pB.events || []);
        const topArt = an => Object.entries(an.artistCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, c]) => `${getArtistName(id) || id} ${Math.round((c / Math.max(1, an.totalPlays)) * 100)}%`).join(' / ') || '-';
        const peakMonth = an => {
          const e = Object.entries(an.monthMap).sort((a, b) => b[1] - a[1])[0];
          return e ? `${e[0]} (${e[1]}回)` : '-';
        };
        const commonSongs = Object.keys(anA.songStats).filter(id => anB.songStats[id]).map(id => ({
          id, title: getSongTitleById(id), a: anA.songStats[id].count, b: anB.songStats[id].count, sum: anA.songStats[id].count + anB.songStats[id].count
        })).sort((x, y) => y.sum - x.sum).slice(0, 5);

        bodyHtml = `
          <div class="grid grid-cols-2 gap-2">
            <select onchange="MyStats.setCompare('A', this.value)" class="st-select text-xs font-bold bg-white">${pKeys.map(k => `<option value="${escapeHtml(k)}" ${st.compareProfileA === k ? 'selected' : ''}>${escapeHtml(k)}</option>`).join('')}</select>
            <select onchange="MyStats.setCompare('B', this.value)" class="st-select text-xs font-bold bg-white">${pKeys.map(k => `<option value="${escapeHtml(k)}" ${st.compareProfileB === k ? 'selected' : ''}>${escapeHtml(k)}</option>`).join('')}</select>
          </div>
          <section class="st-card space-y-3 text-xs">
            <h2 class="st-title">推しスタイル & 時間帯シンクロ比較</h2>
            <div class="grid grid-cols-2 gap-2.5 text-[11px]">
              <div class="st-subcard space-y-1.5">
                <div class="font-extrabold theme-text truncate">${escapeHtml(st.compareProfileA)}</div>
                <div><span class="text-[9px] text-slate-400 block">総再生 / 連続記録</span><strong>${anA.totalPlays.toLocaleString()}回</strong> / ${anA.maxStreak}日</div>
                <div><span class="text-[9px] text-slate-400 block">時間帯スタイル</span><strong>${anA.timeType}</strong> (${anA.peakHour}時)</div>
                <div><span class="text-[9px] text-slate-400 block">推しアーティスト比率</span>${escapeHtml(topArt(anA))}</div>
                <div><span class="text-[9px] text-slate-400 block">熱量ピーク月</span>${peakMonth(anA)}</div>
              </div>
              <div class="st-subcard space-y-1.5">
                <div class="font-extrabold text-rose-600 truncate">${escapeHtml(st.compareProfileB)}</div>
                <div><span class="text-[9px] text-slate-400 block">総再生 / 連続記録</span><strong>${anB.totalPlays.toLocaleString()}回</strong> / ${anB.maxStreak}日</div>
                <div><span class="text-[9px] text-slate-400 block">時間帯スタイル</span><strong>${anB.timeType}</strong> (${anB.peakHour}時)</div>
                <div><span class="text-[9px] text-slate-400 block">推しアーティスト比率</span>${escapeHtml(topArt(anB))}</div>
                <div><span class="text-[9px] text-slate-400 block">熱量ピーク月</span>${peakMonth(anB)}</div>
              </div>
            </div>
            <div class="pt-2 border-t border-slate-100 space-y-1.5">
              <div class="text-[10px] font-bold text-slate-500">2人とも聴いている共通の神曲 TOP5</div>
              ${commonSongs.map((s, i) => `
                <div class="flex justify-between gap-2 py-1">
                  <span class="truncate font-bold text-slate-800">${i + 1}. ${escapeHtml(s.title)}</span>
                  <span class="text-[11px] font-bold flex-shrink-0"><span class="theme-text">${s.a}回</span> vs <span class="text-rose-600">${s.b}回</span></span>
                </div>
              `).join('') || '<div class="text-slate-400">共通楽曲なし</div>'}
            </div>
          </section>
        `;
      }
    } else {
      const evA = getFilteredEvents(currentData).filter(e => e.y === st.compareYearA);
      const evB = getFilteredEvents(currentData).filter(e => e.y === st.compareYearB);
      const anA = computeAnalytics(evA);
      const anB = computeAnalytics(evB);
      bodyHtml = `
        <div class="grid grid-cols-2 gap-2">
          <select onchange="MyStats.setCompareYear('A', this.value)" class="st-select text-xs font-bold bg-white">${years.map(y => `<option value="${y}" ${st.compareYearA === y ? 'selected' : ''}>${y}年</option>`).join('')}</select>
          <select onchange="MyStats.setCompareYear('B', this.value)" class="st-select text-xs font-bold bg-white">${years.map(y => `<option value="${y}" ${st.compareYearB === y ? 'selected' : ''}>${y}年</option>`).join('')}</select>
        </div>
        <section class="st-card grid grid-cols-2 gap-2.5 text-[11px]">
          <div class="st-subcard space-y-2">
            <div class="font-extrabold theme-text">${st.compareYearA}年（${anA.totalPlays}回）</div>
            <div class="text-[10px] text-slate-500">${anA.timeType} / 最長${anA.maxStreak}日</div>
            <div class="space-y-1 pt-1 border-t border-slate-200">
              ${anA.songRanking.slice(0, 10).map((s, i) => `<div class="truncate">${i + 1}. ${escapeHtml(getSongTitleById(s.song_id))} <strong class="theme-text">${s.count}</strong></div>`).join('') || '<span class="text-slate-400">データなし</span>'}
            </div>
          </div>
          <div class="st-subcard space-y-2">
            <div class="font-extrabold text-amber-700">${st.compareYearB}年（${anB.totalPlays}回）</div>
            <div class="text-[10px] text-slate-500">${anB.timeType} / 最長${anB.maxStreak}日</div>
            <div class="space-y-1 pt-1 border-t border-slate-200">
              ${anB.songRanking.slice(0, 10).map((s, i) => `<div class="truncate">${i + 1}. ${escapeHtml(getSongTitleById(s.song_id))} <strong class="text-amber-700">${s.count}</strong></div>`).join('') || '<span class="text-slate-400">データなし</span>'}
            </div>
          </div>
        </section>
      `;
    }

    return `
      <div class="grid grid-cols-2 gap-2">
        <button type="button" onclick="MyStats.setCompareMode('friend')" class="st-btn ${st.compareMode === 'friend' ? 'st-btn-primary' : ''}">オタ友比較バトル</button>
        <button type="button" onclick="MyStats.setCompareMode('year')" class="st-btn ${st.compareMode === 'year' ? 'st-btn-primary' : ''}">去年 vs 今年の自分</button>
      </div>
      ${bodyHtml}
    `;
  }

  /* ===== サブタブ⑤：未登録YouTube動画登録＆多言語別名辞書＆削除 ===== */
  function renderToolsSubTab(an) {
    const db = getDB();
    const existingVids = new Set(((db && db.youtube_videos) || []).map(v => v.video_id));
    const unregistered = an.allUrls.filter(u => u.vid && !existingVids.has(u.vid)).slice(0, 25);
    const dbArtists = (db && db.artists) || [];
    const dbSongs = (db && db.songs) || [];

    return `
      <section class="st-card space-y-3">
        <div>
          <span class="st-kicker block">AUTO DISCOVERY</span>
          <h2 class="st-title">未登録YouTube動画の一括登録（上位${unregistered.length}件）</h2>
          <p class="text-[10px] text-slate-500 mt-0.5">チェックした動画だけを「YouTube動画」タブへ登録します。秒数は空欄のまま登録して後から編集できます。</p>
        </div>
        <div class="space-y-2 max-h-80 overflow-y-auto">
          ${unregistered.map((u, idx) => {
            const defArt = (u.aids && u.aids.find(id => id !== 'chimeraz')) || (dbArtists[0] ? dbArtists[0].artist_id : 'yuuri');
            return `
              <div class="st-subcard space-y-1.5 text-[11px]">
                <label class="flex items-start gap-2 cursor-pointer">
                  <input type="checkbox" class="st-newvid-chk mt-0.5" data-idx="${idx}" ${u.sid ? 'checked' : ''}>
                  <div class="min-w-0 flex-1">
                    <div class="font-bold text-slate-900 line-clamp-1">${escapeHtml(u.title)}</div>
                    <div class="text-[10px] text-slate-500">${u.count}回再生 ・ ${u.sid ? `曲一致: ${escapeHtml(getSongTitleById(u.sid))}` : '曲名未一致（企画・その他枠）'}</div>
                  </div>
                </label>
                <div class="grid grid-cols-3 gap-1.5 pl-5">
                  <select id="st-nv-art-${idx}" class="st-select text-[10px] py-1 bg-white">
                    ${dbArtists.map(a => `<option value="${a.artist_id}" ${defArt === a.artist_id ? 'selected' : ''}>${escapeHtml(a.short_name)}</option>`).join('')}
                  </select>
                  <input id="st-nv-ts-${idx}" placeholder="秒数(例 02:15)" class="st-input text-[10px] py-1 bg-white">
                  <input id="st-nv-cat-${idx}" value="${u.sid ? 'ライブ・歌唱' : '企画・その他'}" class="st-input text-[10px] py-1 bg-white">
                </div>
              </div>
            `;
          }).join('') || '<div class="py-4 text-center text-xs text-slate-400">未登録のYouTube動画はありません</div>'}
        </div>
        ${unregistered.length > 0 ? `<button type="button" onclick="MyStats.registerSelectedVideos()" class="st-btn st-btn-primary w-full">選択した動画をYouTube動画一覧へ登録する</button>` : ''}
      </section>

      <section class="st-card space-y-2.5 text-[11px]">
        <div>
          <span class="st-kicker block">MULTI-LANGUAGE ALIAS</span>
          <h2 class="st-title">多言語・別表記の名寄せ辞書を追加</h2>
          <p class="text-[10px] text-slate-500 mt-0.5">韓国語・英語・略称などで別曲扱いされた場合、ここに追加して再読込すると同一曲に合算されます。</p>
        </div>
        <div class="grid grid-cols-3 gap-1.5">
          <select id="st-alias-type" onchange="MyStats.populateAliasTargets()" class="st-select text-[10px] bg-white">
            <option value="songs">楽曲の別名</option>
            <option value="artists">アーティスト別名</option>
          </select>
          <select id="st-alias-target" class="st-select col-span-2 text-[10px] bg-white">
            ${dbSongs.map(s => `<option value="${s.song_id}">[${s.artist_id}] ${escapeHtml(s.title)}</option>`).join('')}
          </select>
        </div>
        <div class="flex gap-1.5">
          <input id="st-alias-val" placeholder="別表記（例: 드라이플라워 / Dry Flower）" class="st-input flex-1 text-[11px] bg-white">
          <button type="button" onclick="MyStats.addCustomAlias()" class="st-btn st-btn-primary">追加</button>
        </div>
      </section>

      ${st.activeProfileName ? `
        <section class="st-card space-y-2 text-[11px]">
          <span class="st-kicker text-rose-600 block">DATA MANAGEMENT</span>
          <h2 class="st-title">「${escapeHtml(st.activeProfileName)}」から特定アーティストのみ削除</h2>
          <div class="flex flex-wrap gap-1.5">
            ${dbArtists.map(a => `<button type="button" onclick="MyStats.deleteProfile('${a.artist_id}')" class="st-btn st-btn-danger text-[10px] py-1">× ${escapeHtml(a.short_name)}のみ削除</button>`).join('')}
          </div>
        </section>
      ` : ''}
    `;
  }

  function refreshIfVisible() {
    const appSt = getAppState();
    if (appSt && appSt.activeTab === 'stats' && typeof renderApp === 'function') {
      renderApp();
    }
  }

  /* ===== 外部公開API ===== */
  window.MyStats = {
    renderView,
    afterRender: () => {},
    getSongPlayCount,
    renderSongBadgeHtml,
    renderSongDetailCardHtml,
    setStorageMode: mode => {
      st.storageMode = mode;
      localStorage.setItem('ma_stats_storage_mode', mode);
      const map = getActiveProfilesMap();
      if (!map[st.activeProfileName]) st.activeProfileName = Object.keys(map)[0] || '';
      if (mode === 'cloud' && Object.keys(st.cloudProfiles).length === 0) loadCloudStats(false);
      else refreshIfVisible();
    },
    selectProfile: name => {
      st.activeProfileName = name;
      st.previewData = null;
      localStorage.setItem('ma_stats_active_profile', name);
      refreshIfVisible();
    },
    uploadFiles: handleFilesUpload,
    save: saveCurrentStats,
    discardPreview: () => { st.previewData = null; refreshIfVisible(); },
    deleteProfile: deleteProfileOrArtist,
    rollback: rollbackCloudProfile,
    setSubTab: t => { st.subTab = t; refreshIfVisible(); },
    setSourceFilter: f => { st.sourceFilter = f; refreshIfVisible(); },
    setPeriodType: pt => { st.periodType = pt; st.selectedHeatmapDate = null; refreshIfVisible(); },
    setPeriodYear: y => { st.periodYear = y; st.selectedHeatmapDate = null; refreshIfVisible(); },
    setPeriodMonth: ym => { st.periodMonth = ym; st.selectedHeatmapDate = null; refreshIfVisible(); },
    setSongSearch: q => { st.songSearchQuery = q; refreshIfVisible(); },
    setSongArtistSubFilter: aid => { st.songArtistSubFilter = aid; refreshIfVisible(); },
    toggleFreeMode: () => { st.freeMode = !st.freeMode; refreshIfVisible(); },
    selectAllArtists: () => { st.selectedArtistIds = getArtistMatchers().map(a => a.artist_id); refreshIfVisible(); },
    toggleArtistFilter: id => {
      const set = new Set(st.selectedArtistIds || []);
      if (set.has(id)) set.delete(id); else set.add(id);
      st.selectedArtistIds = Array.from(set);
      refreshIfVisible();
    },
    selectHeatmapDate: d => { st.selectedHeatmapDate = (st.selectedHeatmapDate === d ? null : d); refreshIfVisible(); },
    toggleExpandSong: sid => { st.expandedSongId = (st.expandedSongId === sid ? null : sid); refreshIfVisible(); },
    setCompareMode: m => { st.compareMode = m; refreshIfVisible(); },
    setCompare: (slot, val) => { if (slot === 'A') st.compareProfileA = val; else st.compareProfileB = val; refreshIfVisible(); },
    setCompareYear: (slot, val) => { if (slot === 'A') st.compareYearA = val; else st.compareYearB = val; refreshIfVisible(); },
    populateAliasTargets: () => {
      const db = getDB();
      const type = document.getElementById('st-alias-type').value;
      const sel = document.getElementById('st-alias-target');
      if (!sel || !db) return;
      if (type === 'artists') sel.innerHTML = db.artists.map(a => `<option value="${a.artist_id}">${escapeHtml(a.name)}</option>`).join('');
      else sel.innerHTML = db.songs.map(s => `<option value="${s.song_id}">[${s.artist_id}] ${escapeHtml(s.title)}</option>`).join('');
    },
    addCustomAlias: () => {
      const type = document.getElementById('st-alias-type').value;
      const target = document.getElementById('st-alias-target').value;
      const val = (document.getElementById('st-alias-val').value || '').trim();
      if (!target || !val) { showToast('対象と別表記を入力してください'); return; }
      st.customAliases[type] = st.customAliases[type] || {};
      st.customAliases[type][target] = Array.from(new Set([...(st.customAliases[type][target] || []), val]));
      localStorage.setItem('ma_stats_custom_aliases_v1', JSON.stringify(st.customAliases));
      document.getElementById('st-alias-val').value = '';
      showToast(`別名「${val}」を辞書に追加しました（次回読込時から反映）`);
    },
    registerSelectedVideos: async () => {
      const db = getDB();
      const data = getActiveProfileData();
      if (!data || !db) return;
      const an = computeAnalytics(getFilteredEvents(data));
      const existingVids = new Set((db.youtube_videos || []).map(v => v.video_id));
      const unregistered = an.allUrls.filter(u => u.vid && !existingVids.has(u.vid)).slice(0, 25);
      const checkedEls = Array.from(document.querySelectorAll('.st-newvid-chk:checked'));
      if (checkedEls.length === 0) { showToast('登録する動画にチェックを入れてください'); return; }

      const appSt = getAppState();
      const pin = (appSt && appSt.adminPin) || prompt('マスターDB登録用の管理者PINを入力してください');
      if (!pin) return;
      if (appSt) appSt.adminPin = pin;

      const payload = checkedEls.map(el => {
        const idx = Number(el.getAttribute('data-idx'));
        const u = unregistered[idx];
        const artId = document.getElementById(`st-nv-art-${idx}`).value;
        const ts = (document.getElementById(`st-nv-ts-${idx}`).value || '').trim() || null;
        const cat = (document.getElementById(`st-nv-cat-${idx}`).value || '').trim() || 'その他';
        return {
          artist_id: artId,
          video_id: u.vid,
          title: u.title,
          url: `https://www.youtube.com/watch?v=${u.vid}`,
          published_at: '',
          views: null,
          duration: '',
          category: cat,
          guest: null,
          memo: 'MY STATS履歴より登録',
          songs: u.sid ? [{ song_id: u.sid, title: getSongTitleById(u.sid), original_artist: getArtistName(artId), timestamp: ts }] : []
        };
      });

      try {
        const res = await callGasPost({ action: 'addYoutubeVideosBatch', pin, videos: payload });
        if (res && res.ok) {
          DB = res.data;
          localStorage.setItem('ma_db_cache_v24', JSON.stringify(DB));
          showToast(`${res.count}本の動画をYouTube動画一覧へ登録しました`);
          refreshIfVisible();
        } else showToast(res ? res.error : '登録エラー');
      } catch (e) { showToast('通信エラー: ' + e.message); }
    }
  };

  window.addEventListener('DOMContentLoaded', initStats);
})();