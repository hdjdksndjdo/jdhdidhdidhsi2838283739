/**
 * MUSIC ARCHIVE - MY STATS Analytics Engine (YouTube + Spotify / Multi-Language / Hybrid Storage)
 */
(function () {
  const IDB_NAME = 'MusicArchiveStatsDB_v1';
  const IDB_STORE = 'profiles';

  // 内蔵：多言語（日本語・英語・韓国語・ローマ字）アーティスト＆主要曲別名辞書
  const BUILTIN_ARTIST_ALIASES = {
    yuuri: ['優里', 'yuuri', 'ゆうり', '유우리', '優里ちゃんねる', 'yuurichannel'],
    mrs_green_apple: ['mrs. green apple', 'mrs green apple', 'ミセスグリーンアップル', 'ミセス', 'mga', '미세스 그린 애플', '미세스그린애플'],
    yoasobi: ['yoasobi', 'ヨアソビ', '요아소비', 'ayase', 'ikura'],
    zarame: ['ざらめ', 'zarame', '자라메'],
    maruri: ['まるり', 'maruri', '마루리'],
    kokoa: ['心愛', 'kokoa', '코코아'],
    chimeraz: ['chimeraz', 'キメラズ', '키메라즈', 'じゅんた', 'junta', 'nari', '井上絃', '優里', 'yuuri', 'ざらめ', 'zarame', 'まるり', 'maruri', '心愛', 'kokoa']
  };

  const CHIMERAZ_MEMBER_RULES = [
    { id: 'yuuri', label: '優里', keys: ['優里', 'yuuri', '유우리', '優里ちゃんねる'] },
    { id: 'zarame', label: 'ざらめ', keys: ['ざらめ', 'zarame', '자라메'] },
    { id: 'maruri', label: 'まるり', keys: ['まるり', 'maruri', '마루리'] },
    { id: 'kokoa', label: '心愛', keys: ['心愛', 'kokoa', '코코아'] },
    { id: 'junta', label: 'じゅんた', keys: ['じゅんた', 'junta'] },
    { id: 'nari', label: 'NARI', keys: ['\\bnari\\b'], regex: true },
    { id: 'inoue_gen', label: '井上絃', keys: ['井上絃'] },
    { id: 'chimeraz_core', label: 'CHIMERAZ', keys: ['chimeraz', 'キメラズ', '키메라즈'] }
  ];

  // 主要曲の英語・韓国語・中国語別名（曲IDまたは正規化曲名に紐づけ）
  const BUILTIN_SONG_ALIASES = {
    dry_flower: ['dry flower', 'dried flowers', '드라이플라워', '드라이 플라워', '乾燥花'],
    betelgeuse: ['betelgeuse', '베텔기우스', '베텔게우스'],
    kakurenbo: ['kakurenbo', 'hide and seek', '카쿠렌보', '숨바꼭질'],
    shutter: ['shutter', '셔터'],
    leo: ['leo', '레오'],
    billimillion: ['billimillion', '빌리밀리언'],
    peter_pan: ['peter pan', '피터팬'],
    curtain_call: ['curtain call', '커튼콜', '커튼 콜'],
    mrs_green_apple_ao_to_natsu: ['ao to natsu', 'blue and summer', '푸름과 여름', '아오토나츠'],
    mrs_green_apple_lilac: ['lilac', '라일락'],
    mrs_green_apple_inferno: ['inferno', '인페르노'],
    mrs_green_apple_dance_hall: ['dance hall', '댄스홀'],
    mrs_green_apple_soranji: ['soranji', '소란지'],
    mrs_green_apple_que_sera_sera: ['que sera sera', '케세라세라'],
    mrs_green_apple_tenbyou_no_uta: ['tenbyou no uta', '점묘의 노래'],
    mrs_green_apple_boku_no_koto: ['boku no koto', '나라는 것'],
    yoasobi_yoru_ni_kakeru: ['racing into the night', 'into the night', '밤을 달리다', '요루니카케루'],
    yoasobi_idol: ['idol', '아이돌'],
    yoasobi_gunjou: ['blue', 'gunjou', '군청'],
    yoasobi_kaibutsu: ['monster', '괴물'],
    yoasobi_yusha: ['the brave', '용사']
  };

  const st = {
    storageMode: localStorage.getItem('ma_stats_storage_mode') || 'cache', // 'cache' | 'cloud'
    subTab: 'overview', // 'overview' | 'songs' | 'compare' | 'tools'
    sourceFilter: 'all', // 'all' | 'youtube' | 'spotify'
    activeProfileName: localStorage.getItem('ma_stats_active_profile') || '',
    localProfiles: {}, // { name: { events: [...], updated_at } }
    cloudProfiles: {},
    cloudHistory: {},
    customAliases: JSON.parse(localStorage.getItem('ma_stats_custom_aliases_v1') || '{"artists":{},"songs":{}}'),
    previewData: null, // 読み込み直後（未保存プレビュー）
    selectedArtistIds: null, // null = 全選択 or 配列
    freeMode: false, // アーティスト絞り込みなしの全履歴解析モード
    selectedHeatmapDate: null,
    compareMode: 'friend', // 'friend' | 'year'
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
    // クラウド分もバックグラウンドで取得（失敗してもキャッシュで動く）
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
        if (!silent) { showToast('クラウドから分析データを同期しました'); refreshIfVisible(); }
        else if (typeof renderApp === 'function' && window.DB) renderApp();
      }
    } catch (e) {
      if (!silent) showToast('クラウド読込エラー: ' + e.message);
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
    // フォールバック：もう一方にあれば使う
    if (st.activeProfileName && st.localProfiles[st.activeProfileName]) return st.localProfiles[st.activeProfileName];
    if (st.activeProfileName && st.cloudProfiles[st.activeProfileName]) return st.cloudProfiles[st.activeProfileName];
    return null;
  }

  /* ===== テキスト正規化＆多言語名寄せエンジン ===== */
  function normalizeText(str) {
    return String(str || '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/^watched\s+/i, '')
      .replace(/\s*を視聴しました$/g, '')
      .replace(/【[^】]*】|\[[^\]]*\]|（[^）]*）|\([^)]*\)/g, ' ')
      .replace(/(official\s*music\s*video|music\s*video|official\s*video|official\s*audio|lyric\s*video|the\s*first\s*take|acoustic\s*ver\.?|piano\s*ver\.?|band\s*session|live\s*ver\.?|フル|歌詞|和訳|カナルビ|가사|번역|자막|발음|lyrics|mv|pv|hd|4k|shorts?|cover|カバー|歌ってみた)/gi, ' ')
      .replace(/[!！?？・･.,、。「」『』"'`~〜\-_/|｜#＃]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function getArtistMatchers() {
    const dbArtists = (window.DB && DB.artists) ? DB.artists : [];
    const list = dbArtists.map(a => {
      const built = BUILTIN_ARTIST_ALIASES[a.artist_id] || [];
      const dbAl = Array.isArray(a.aliases) ? a.aliases : [];
      const cust = (st.customAliases.artists && st.customAliases.artists[a.artist_id]) || [];
      const keys = Array.from(new Set([a.name, a.short_name, ...built, ...dbAl, ...cust].filter(Boolean).map(x => x.normalize('NFKC').toLowerCase())));
      return { artist_id: a.artist_id, name: a.short_name || a.name, keys };
    });
    // CHIMERAZ 仮想グループがDBになければ追加
    if (!list.some(x => x.artist_id === 'chimeraz')) {
      const custC = (st.customAliases.artists && st.customAliases.artists.chimeraz) || [];
      list.push({
        artist_id: 'chimeraz',
        name: 'CHIMERAZ',
        keys: Array.from(new Set([...BUILTIN_ARTIST_ALIASES.chimeraz, ...custC].map(x => x.normalize('NFKC').toLowerCase())))
      });
    }
    return list;
  }

  function getSongMatchers() {
    const songs = (window.DB && DB.songs) ? DB.songs : [];
    const matchers = [];
    songs.forEach(s => {
      const built = BUILTIN_SONG_ALIASES[s.song_id] || [];
      const cust = (st.customAliases.songs && st.customAliases.songs[s.song_id]) || [];
      const baseTitle = s.title.replace(/\s*-.*ver\.-|\s*\(.*?\)/gi, '').trim();
      const rawTerms = Array.from(new Set([s.title, baseTitle, ...built, ...cust].filter(Boolean)));
      rawTerms.forEach(term => {
        const norm = normalizeText(term);
        if (!norm) return;
        matchers.push({
          song_id: s.song_id,
          parent_song_id: s.parent_song_id || s.song_id,
          artist_id: s.artist_id,
          title: s.title,
          norm,
          len: norm.length
        });
      });
    });
    // 長い曲名から先に判定（部分一致の誤爆防止）
    return matchers.sort((a, b) => b.len - a.len);
  }

  function detectVersionTag(rawTitle, url, source) {
    if (source === 'spotify') return 'spotify';
    const t = String(rawTitle || '').toLowerCase();
    const u = String(url || '').toLowerCase();
    if (u.includes('music.youtube.com')) return 'ytm';
    if (t.includes('first take') || t.includes('ファーストテイク')) return 'tft';
    if (t.includes('live') || t.includes('ライブ') || t.includes('ツアー') || t.includes('tour') || t.includes('fes') || t.includes('フェス') || t.includes('公演') || t.includes('ドーム') || t.includes('アリーナ')) return 'live';
    if (t.includes('路上') || t.includes('弾き語り') || t.includes('acoustic') || t.includes('アコースティック') || t.includes('cover') || t.includes('カバー') || t.includes('歌ってみた') || t.includes('×') || t.includes('コラボ')) return 'cover';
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
    const w = jst.getUTCDay(); // 0=Sun..6=Sat
    return { ts: d.getTime(), date: `${y}-${m}-${day}`, ym: `${y}-${m}`, year: String(y), hour: h, dow: w };
  }

  /* ===== Google Takeout HTML（watch-history.html）高速パーサー ===== */
  function decodeHtmlEntities(str) {
    return String(str || '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ');
  }

  function parseHtmlTimeToIso(rawTime) {
    const s = String(rawTime || '').trim();
    const jp = s.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2}):(\d{2})(?:\s*(JST|UTC|GMT))?/i);
    if (jp) {
      const [, y, mo, d, h, mi, se, tz] = jp;
      const offset = (tz && tz.toUpperCase() === 'UTC') ? 'Z' : '+09:00';
      return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}T${h.padStart(2, '0')}:${mi}:${se}${offset}`;
    }
    const cleaned = s.replace(/\s+JST$/i, ' GMT+0900');
    const dt = new Date(cleaned);
    if (!isNaN(dt.getTime())) return dt.toISOString();
    return null;
  }

  function parseYoutubeHtmlToRecords(htmlText) {
    const chunks = htmlText.split('class="outer-cell');
    const records = [];
    for (let i = 1; i < chunks.length; i++) {
      const chunk = chunks[i];
      if (chunk.includes('Google Ads') || chunk.includes('Google 広告')) continue;
      const bodyMatch = chunk.match(/class="content-cell[^"]*mdl-typography--body-1">([\s\S]*?)<\/div>/);
      if (!bodyMatch) continue;
      const bodyHtml = bodyMatch[1];
      if (bodyHtml.includes('/post/') || bodyHtml.includes('を表示しました')) continue;

      const links = [];
      const aRe = /<a\s+href="([^"]+)">([\s\S]*?)<\/a>/gi;
      let m;
      while ((m = aRe.exec(bodyHtml)) !== null) {
        links.push({ url: decodeHtmlEntities(m[1]), text: decodeHtmlEntities(m[2].replace(/<[^>]+>/g, '')) });
      }
      if (links.length === 0) continue;
      const vidLink = links[0];
      if (!vidLink.url.includes('youtube.com/watch') && !vidLink.url.includes('youtu.be/')) continue;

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
        subtitles: links[1] ? [{ name: links[1].text }] : [],
        time: isoTime
      });
    }
    return records;
  }

  /* ===== JSON / HTML ファイル解析（YouTube & Spotify 自動判別・高速処理） ===== */
  async function handleFilesUpload(fileList) {
    if (!fileList || fileList.length === 0) return;
    st.isParsing = true;
    st.parseProgressText = 'ファイルを読み込んでいます...';
    refreshIfVisible();

    const artistMatchers = getArtistMatchers();
    const songMatchers = getSongMatchers();
    const baseEvents = st.previewData ? [...st.previewData.events] : (getActiveProfileData() ? [...(getActiveProfileData().events || [])] : []);
    const seenKeys = new Set(baseEvents.map(ev => ev.k));

    let addedCount = 0;
    let skippedAds = 0;

    for (const file of Array.from(fileList)) {
      st.parseProgressText = `${file.name} を解析中...`;
      refreshIfVisible();
      await new Promise(r => setTimeout(r, 30));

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

      const total = rawArr.length;
      for (let i = 0; i < total; i++) {
        if (i % 4000 === 0 && i > 0) {
          st.parseProgressText = `${file.name} 解析中... (${i.toLocaleString()} / ${total.toLocaleString()}件)`;
          refreshIfVisible();
          await new Promise(r => setTimeout(r, 0));
        }

        const rec = rawArr[i];
        if (!rec || typeof rec !== 'object') continue;

        // パターンA: Google Takeout YouTube 再生履歴
        if (rec.title !== undefined && rec.time !== undefined) {
          if (!rec.titleUrl) { skippedAds++; continue; }
          if (Array.isArray(rec.details) && rec.details.some(d => d.name && String(d.name).includes('Google Ads'))) {
            skippedAds++; continue;
          }
          const rawTitle = String(rec.title).replace(/^Watched\s+/i, '').replace(/\s*を視聴しました$/g, '').trim();
          const channel = (rec.subtitles && rec.subtitles[0] && rec.subtitles[0].name) ? String(rec.subtitles[0].name) : '';
          const timeInfo = toJstParts(rec.time);
          if (!timeInfo) continue;

          const uniqKey = `yt_${timeInfo.ts}_${rec.titleUrl}`;
          if (seenKeys.has(uniqKey)) continue;

          const hayLower = `${rawTitle} ${channel}`.normalize('NFKC').toLowerCase();
          const normTitle = normalizeText(rawTitle);

          // アーティスト判定（複数ヒット可）
          const hitArtistIds = new Set();
          artistMatchers.forEach(am => {
            if (am.keys.some(k => hayLower.includes(k))) hitArtistIds.add(am.artist_id);
          });
          // CHIMERAZ メンバー判定
          const hitChimerazMembers = [];
          CHIMERAZ_MEMBER_RULES.forEach(mr => {
            const matched = mr.regex
              ? mr.keys.some(k => new RegExp(k, 'i').test(hayLower))
              : mr.keys.some(k => hayLower.includes(k));
            if (matched) {
              hitChimerazMembers.push(mr.id);
              hitArtistIds.add('chimeraz');
            }
          });

          // 既存楽曲マスターとのマッチング（長い曲名優先・2文字以下はアーティスト一致必須）
          let matchedSong = null;
          for (const sm of songMatchers) {
            if (sm.len <= 2 && !hitArtistIds.has(sm.artist_id)) continue;
            if (normTitle.includes(sm.norm) || hayLower.includes(sm.norm)) {
              // 誤爆ガード：他アーティスト明確動画でないか
              if (hitArtistIds.size === 0 || hitArtistIds.has(sm.artist_id) || hitArtistIds.has('chimeraz')) {
                matchedSong = sm;
                hitArtistIds.add(sm.artist_id);
                break;
              }
            }
          }

          // フリーモードでない場合、対象アーティスト無関係の動画は即破棄（軽量化）
          if (!st.freeMode && hitArtistIds.size === 0 && !matchedSong) continue;

          const vidMatch = String(rec.titleUrl).match(/(?:v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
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
            vid: vidMatch ? vidMatch[1] : null,
            sid: matchedSong ? matchedSong.parent_song_id : null,
            aids: Array.from(hitArtistIds),
            cm: hitChimerazMembers,
            v: detectVersionTag(rawTitle, rec.titleUrl, 'youtube')
          });
          addedCount++;
        }

        // パターンB: Spotify 履歴（拡張履歴 or 過去1年履歴の両対応）
        else if (rec.ts !== undefined || rec.endTime !== undefined) {
          const msPlayed = Number(rec.ms_played ?? rec.msPlayed ?? 0);
          if (msPlayed < 30000) continue; // 30秒未満のスキップは除外
          const trackName = String(rec.master_metadata_track_name || rec.trackName || '').trim();
          const artistName = String(rec.master_metadata_album_artist_name || rec.artistName || '').trim();
          if (!trackName) continue;

          const rawTime = rec.ts || String(rec.endTime).replace(' ', 'T') + ':00Z';
          const timeInfo = toJstParts(rawTime);
          if (!timeInfo) continue;

          const uniqKey = `sp_${timeInfo.ts}_${trackName}_${artistName}`;
          if (seenKeys.has(uniqKey)) continue;

          const hayLower = `${trackName} ${artistName}`.normalize('NFKC').toLowerCase();
          const normTrack = normalizeText(trackName);

          const hitArtistIds = new Set();
          artistMatchers.forEach(am => {
            if (am.keys.some(k => hayLower.includes(k))) hitArtistIds.add(am.artist_id);
          });

          let matchedSong = null;
          for (const sm of songMatchers) {
            if (sm.len <= 2 && !hitArtistIds.has(sm.artist_id)) continue;
            if (normTrack === sm.norm || normTrack.includes(sm.norm)) {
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
            cm: [],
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
    showToast(`解析完了：新規 ${addedCount.toLocaleString()}件を取り込み（プレビュー中）`);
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

    // 保存対象アーティスト（チェックボックスで選択されたものだけ保存可能）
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
      if (typeof renderApp === 'function') renderApp();
    } else {
      const pin = state.adminPin || prompt('Googleドライブ保存用の管理者PINを入力してください');
      if (!pin) return;
      state.adminPin = pin;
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
      const pin = state.adminPin || prompt('管理者PINを入力してください');
      if (!pin) return;
      state.adminPin = pin;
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
    const pin = state.adminPin || prompt('管理者PINを入力してください');
    if (!pin) return;
    state.adminPin = pin;
    const res = await callGasPost({ action: 'rollbackUserStats', pin, profileName: name });
    if (res && res.ok) {
      st.cloudProfiles = res.data.profiles || {};
      st.cloudHistory = res.data.history || {};
      showToast('1つ前の履歴へ復元しました');
      refreshIfVisible();
    } else showToast(res ? res.error : '復元エラー');
  }

  /* ===== 集計・高度アナリティクス計算エンジン ===== */
  function getFilteredEvents(profileData, overrideArtistIds = null) {
    if (!profileData || !Array.isArray(profileData.events)) return [];
    const targetIds = overrideArtistIds !== null ? overrideArtistIds : st.selectedArtistIds;
    return profileData.events.filter(ev => {
      if (st.sourceFilter !== 'all' && ev.src !== st.sourceFilter) return false;
      if (st.freeMode || !targetIds) return true;
      if (targetIds.length === 0) return false;
      return (ev.aids || []).some(id => targetIds.includes(id));
    });
  }

  function computeAnalytics(events) {
    const totalPlays = events.length;
    const dayMap = {};
    const monthMap = {};
    const hourCounts = new Array(24).fill(0);
    const dowCounts = new Array(7).fill(0);
    const artistCounts = {};
    const artistMonthMap = {};
    const songStats = {};
    const urlStats = {};
    const chimerazCounts = {};

    events.forEach(ev => {
      // 日別・月別・時間帯・曜日
      if (!dayMap[ev.d]) dayMap[ev.d] = [];
      dayMap[ev.d].push(ev);
      monthMap[ev.ym] = (monthMap[ev.ym] || 0) + 1;
      hourCounts[ev.h]++;
      dowCounts[ev.w]++;

      // アーティスト別
      (ev.aids || []).forEach(aid => {
        if (aid === 'chimeraz') return;
        artistCounts[aid] = (artistCounts[aid] || 0) + 1;
        if (!artistMonthMap[ev.ym]) artistMonthMap[ev.ym] = {};
        artistMonthMap[ev.ym][aid] = (artistMonthMap[ev.ym][aid] || 0) + 1;
      });
      (ev.cm || []).forEach(m => { chimerazCounts[m] = (chimerazCounts[m] || 0) + 1; });

      // 動画URL単体
      if (ev.src === 'youtube' && ev.u) {
        if (!urlStats[ev.u]) urlStats[ev.u] = { url: ev.u, vid: ev.vid, title: ev.t, ch: ev.ch, count: 0, sid: ev.sid, aids: ev.aids };
        urlStats[ev.u].count++;
      }

      // 曲別詳細集計
      if (ev.sid) {
        if (!songStats[ev.sid]) {
          songStats[ev.sid] = {
            song_id: ev.sid, count: 0, yt: 0, sp: 0,
            versions: { mv: 0, live: 0, tft: 0, cover: 0, ytm: 0, spotify: 0, other: 0 },
            firstDate: ev.d, firstTitle: ev.t, lastDate: ev.d,
            months: {}, hours: new Array(24).fill(0), urls: {}, dates: []
          };
        }
        const ss = songStats[ev.sid];
        ss.count++;
        if (ev.src === 'spotify') ss.sp++; else ss.yt++;
        ss.versions[ev.v] = (ss.versions[ev.v] || 0) + 1;
        if (ev.d < ss.firstDate) { ss.firstDate = ev.d; ss.firstTitle = ev.t; }
        if (ev.d > ss.lastDate) ss.lastDate = ev.d;
        ss.months[ev.ym] = (ss.months[ev.ym] || 0) + 1;
        ss.hours[ev.h]++;
        ss.dates.push(ev.d);
        if (ev.src === 'youtube' && ev.u) {
          if (!ss.urls[ev.u]) ss.urls[ev.u] = { url: ev.u, title: ev.t, count: 0 };
          ss.urls[ev.u].count++;
        }
      }
    });

    // B-12: 最長連続視聴ストリーク & B-13: 1日最大再生記録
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
        list.forEach(x => { const l = x.sid ? (getSongTitleById(x.sid) || x.t) : x.t; cntMap[l] = (cntMap[l] || 0) + 1; });
        const top = Object.entries(cntMap).sort((a, b) => b[1] - a[1])[0];
        peakDay = { date: dStr, count: list.length, topTitle: top ? top[0] : '-' };
      }
    });

    // A-3（連続リピート最高記録）＆ A-9（最長ブランクからの再燃）を各曲に算出
    const consecutiveBest = {};
    let runSid = null, runCnt = 0, runDate = '';
    events.forEach(ev => {
      if (ev.sid && ev.sid === runSid && ev.d === runDate) {
        runCnt++;
      } else {
        runSid = ev.sid; runCnt = ev.sid ? 1 : 0; runDate = ev.d;
      }
      if (runSid && (!consecutiveBest[runSid] || runCnt > consecutiveBest[runSid].count)) {
        consecutiveBest[runSid] = { count: runCnt, date: runDate };
      }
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
    });

    // B-18: 月間MVP曲カレンダー
    const monthlyMvp = {};
    events.forEach(ev => {
      if (!ev.sid) return;
      if (!monthlyMvp[ev.ym]) monthlyMvp[ev.ym] = {};
      monthlyMvp[ev.ym][ev.sid] = (monthlyMvp[ev.ym][ev.sid] || 0) + 1;
    });
    const mvpList = Object.keys(monthlyMvp).sort().reverse().map(ym => {
      const top = Object.entries(monthlyMvp[ym]).sort((a, b) => b[1] - a[1])[0];
      return { ym, song_id: top[0], title: getSongTitleById(top[0]), count: top[1] };
    });

    // C-19: 時間帯タイプ判定
    const night = hourCounts[22] + hourCounts[23] + hourCounts[0] + hourCounts[1] + hourCounts[2];
    const morning = hourCounts[5] + hourCounts[6] + hourCounts[7] + hourCounts[8] + hourCounts[9];
    const daytime = hourCounts.slice(10, 17).reduce((a, b) => a + b, 0);
    const evening = hourCounts.slice(17, 22).reduce((a, b) => a + b, 0);
    let timeType = 'バランス型';
    const maxBand = Math.max(night, morning, daytime, evening);
    if (maxBand > 0) {
      if (maxBand === night) timeType = '深夜エモ浸り型';
      else if (maxBand === morning) timeType = '朝通勤・目覚め型';
      else if (maxBand === evening) timeType = '夕方・帰宅リラックス型';
      else timeType = '日中・作業BGM型';
    }
    const peakHour = hourCounts.indexOf(Math.max(...hourCounts));

    return {
      totalPlays,
      totalDays: sortedDays.length,
      avgPerDay: sortedDays.length ? (totalPlays / sortedDays.length).toFixed(1) : '0.0',
      maxStreak,
      peakDay,
      dayMap,
      monthMap,
      hourCounts,
      dowCounts,
      timeType,
      peakHour,
      artistCounts,
      artistMonthMap,
      chimerazCounts,
      songStats,
      songRanking: Object.values(songStats).sort((a, b) => b.count - a.count),
      repeatUrls: Object.values(urlStats).filter(x => x.count >= 3).sort((a, b) => b.count - a.count),
      allUrls: Object.values(urlStats).sort((a, b) => b.count - a.count),
      mvpList
    };
  }

  function getSongTitleById(songId) {
    const s = (window.DB && DB.songs) ? DB.songs.find(x => x.song_id === songId) : null;
    return s ? s.title : songId;
  }

  /* ===== 既存画面へのフック（楽曲一覧バッジ＆楽曲詳細カルテ） ===== */
  function getSongPlayCount(songId) {
    const data = getActiveProfileData();
    if (!data || !data.events) return 0;
    let c = 0;
    for (const ev of data.events) if (ev.sid === songId) c++;
    return c;
  }

  function renderSongBadgeHtml(songId) {
    const data = getActiveProfileData();
    if (!data) return '';
    const count = getSongPlayCount(songId);
    if (count === 0) return '';
    const label = st.previewData ? 'プレビュー' : (st.activeProfileName || 'あなた');
    return `<span class="inline-block px-2 py-0.5 rounded bg-slate-900 text-sky-300 text-[10px] font-bold">🎧 ${escapeHtml(label)}: ${count}回</span>`;
  }

  function renderSongDetailCardHtml(song) {
    const data = getActiveProfileData();
    if (!data) return '';
    const targetEvents = (data.events || []).filter(ev => ev.sid === song.song_id);
    if (targetEvents.length === 0) return '';

    const an = computeAnalytics(targetEvents);
    const ss = an.songStats[song.song_id];
    if (!ss) return '';

    // A-8: アーティスト内シェア率
    const artTotal = (data.events || []).filter(ev => (ev.aids || []).includes(song.artist_id)).length;
    const sharePct = artTotal > 0 ? ((ss.count / artTotal) * 100).toFixed(1) : '0.0';

    // A-2: 最終再生からの経過日数
    const daysAgo = Math.max(0, Math.floor((Date.now() - new Date(ss.lastDate + 'T00:00:00+09:00').getTime()) / 86400000));

    // A-5: 魔の時間帯
    const peakH = ss.hours.indexOf(Math.max(...ss.hours));
    const maxHVal = Math.max(1, ...ss.hours);

    // A-4: 月別トレンド（直近12ヶ月）
    const mKeys = Object.keys(ss.months).sort().slice(-12);
    const maxMVal = Math.max(1, ...mKeys.map(k => ss.months[k]));

    // A-7: 動画URLランキング TOP5
    const topUrls = Object.values(ss.urls).sort((a, b) => b.count - a.count).slice(0, 5);

    const pLabel = st.previewData ? 'プレビュー' : (st.activeProfileName || 'あなた');
    const verItems = [
      { k: 'mv', l: 'MV', cls: 'st-ver-mv' },
      { k: 'live', l: 'Live', cls: 'st-ver-live' },
      { k: 'tft', l: 'TFT', cls: 'st-ver-tft' },
      { k: 'cover', l: '路上/カバー', cls: 'st-ver-cover' },
      { k: 'ytm', l: 'YTM', cls: 'st-ver-ytm' },
      { k: 'spotify', l: 'Spotify', cls: 'st-ver-spotify' },
      { k: 'other', l: '他', cls: 'st-ver-other' }
    ].filter(x => (ss.versions[x.k] || 0) > 0);

    return `
      <section class="stats-embed space-y-3.5 text-xs">
        <div class="flex items-center justify-between gap-2">
          <div>
            <span class="text-[10px] font-bold text-sky-400 tracking-wider uppercase block">MY SONG ANALYTICS</span>
            <h2 class="text-sm font-extrabold text-white">${escapeHtml(pLabel)} の曲別カルテ</h2>
          </div>
          <div class="text-right">
            <span class="text-xl font-extrabold text-amber-200">${ss.count}</span><span class="text-[10px] text-slate-400 ml-0.5">回再生</span>
            <div class="text-[10px] text-slate-400">YT ${ss.yt} / Spotify ${ss.sp}</div>
          </div>
        </div>

        <!-- A-1: バージョン別比率バー -->
        <div class="space-y-1">
          <div class="st-ver-bar">
            ${verItems.map(v => `<div class="${v.cls}" style="width:${(ss.versions[v.k] / ss.count) * 100}%"></div>`).join('')}
          </div>
          <div class="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] text-slate-300">
            ${verItems.map(v => `<span>${v.l} <strong>${Math.round((ss.versions[v.k] / ss.count) * 100)}%</strong></span>`).join('')}
          </div>
        </div>

        <!-- A-2, A-3, A-8, A-9: コア指標 -->
        <div class="grid grid-cols-2 gap-2 text-[11px]">
          <div class="bg-slate-800/70 rounded-lg p-2.5 border border-slate-700/60">
            <div class="text-[9px] text-slate-400">初聴き記念日</div>
            <div class="font-bold text-white mt-0.5">${ss.firstDate}</div>
            <div class="text-[9px] text-slate-400 truncate mt-0.5">${escapeHtml(ss.firstTitle)}</div>
          </div>
          <div class="bg-slate-800/70 rounded-lg p-2.5 border border-slate-700/60">
            <div class="text-[9px] text-slate-400">最終再生日</div>
            <div class="font-bold text-white mt-0.5">${ss.lastDate}</div>
            <div class="text-[9px] text-sky-300 mt-0.5">${daysAgo === 0 ? '今日再生' : `${daysAgo}日前`}</div>
          </div>
          <div class="bg-slate-800/70 rounded-lg p-2.5 border border-slate-700/60">
            <div class="text-[9px] text-slate-400">同日連続リピート最高</div>
            <div class="font-bold text-amber-200 mt-0.5">${ss.maxConsecutive.count}回連続</div>
            <div class="text-[9px] text-slate-400 mt-0.5">${ss.maxConsecutive.date}</div>
          </div>
          <div class="bg-slate-800/70 rounded-lg p-2.5 border border-slate-700/60">
            <div class="text-[9px] text-slate-400">アーティスト内シェア / 再燃</div>
            <div class="font-bold text-white mt-0.5">${sharePct}%</div>
            <div class="text-[9px] text-slate-400 mt-0.5">${ss.maxBlankDays >= 30 ? `${ss.maxBlankDays}日ぶりに再燃` : '安定して継続再生'}</div>
          </div>
        </div>

        <!-- A-5: 魔の時間帯 & A-4: 月別トレンド -->
        <div class="grid grid-cols-2 gap-2.5">
          <div class="bg-slate-800/50 rounded-lg p-2.5 border border-slate-700/50">
            <div class="flex justify-between text-[10px] mb-1.5"><span class="text-slate-400">魔の時間帯</span><span class="text-amber-200 font-bold">${peakH}時台</span></div>
            <div class="flex items-end gap-[2px] h-10">
              ${ss.hours.map((v, h) => `<div class="st-bar-col ${h === peakH ? 'peak' : ''}" style="height:${Math.max(6, (v / maxHVal) * 100)}%" title="${h}時: ${v}回"></div>`).join('')}
            </div>
            <div class="flex justify-between text-[8px] text-slate-500 mt-1"><span>0h</span><span>12h</span><span>23h</span></div>
          </div>
          <div class="bg-slate-800/50 rounded-lg p-2.5 border border-slate-700/50">
            <div class="flex justify-between text-[10px] mb-1.5"><span class="text-slate-400">月別推移</span><span class="text-sky-300 font-bold">直近${mKeys.length}ヶ月</span></div>
            <div class="flex items-end gap-[3px] h-10">
              ${mKeys.map(k => `<div class="st-bar-col ${ss.months[k] === maxMVal ? 'peak' : ''}" style="height:${Math.max(8, (ss.months[k] / maxMVal) * 100)}%" title="${k}: ${ss.months[k]}回"></div>`).join('')}
            </div>
            <div class="flex justify-between text-[8px] text-slate-500 mt-1"><span>${mKeys[0] || ''}</span><span>${mKeys[mKeys.length - 1] || ''}</span></div>
          </div>
        </div>

        <!-- A-7: よく聴いている関連YouTube動画 -->
        ${topUrls.length > 0 ? `
          <div class="space-y-1.5 pt-1 border-t border-slate-800">
            <div class="text-[10px] font-bold text-slate-400">あなたがよく聴いている関連YouTube動画</div>
            ${topUrls.map((u, idx) => `
              <a href="${u.url}" target="_blank" rel="noopener noreferrer" class="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700/60">
                <span class="text-[11px] text-slate-200 truncate"><strong class="text-sky-400 mr-1">${idx + 1}.</strong>${escapeHtml(u.title)}</span>
                <span class="text-[10px] font-bold text-amber-200 flex-shrink-0">${u.count}回 &gt;</span>
              </a>
            `).join('')}
          </div>
        ` : ''}
      </section>
    `;
  }

  /* ===== MY STATS メインビュー描画 ===== */
  function renderView() {
    const map = getActiveProfilesMap();
    const profileNames = Object.keys(map);
    const data = getActiveProfileData();
    const allArtists = getArtistMatchers();
    if (st.selectedArtistIds === null) {
      // 上部バーと初期連動（ALLなら全員、特定アーティストならその人）
      if (window.state && state.activeArtistId !== 'ALL') st.selectedArtistIds = [state.activeArtistId];
      else st.selectedArtistIds = allArtists.map(a => a.artist_id);
    }

    const events = getFilteredEvents(data);
    const an = computeAnalytics(events);
    const canRollback = st.storageMode === 'cloud' && st.cloudHistory[st.activeProfileName] && st.cloudHistory[st.activeProfileName].length > 0;

    return `
      <div id="stats-root" class="space-y-4">
        <!-- ヘッダーコントロール（保存先切替・プロファイル・読込） -->
        <section class="st-card space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <span class="st-label st-accent block">PERSONAL ANALYTICS</span>
              <h1 class="text-base font-extrabold text-white">MY STATS <span class="text-[10px] font-normal text-slate-400">YouTube & Spotify</span></h1>
            </div>
            <div class="inline-flex rounded-lg p-0.5 bg-slate-900 border border-slate-700 text-[10px] font-bold">
              <button onclick="MyStats.setStorageMode('cache')" class="px-2.5 py-1 rounded-md transition ${st.storageMode === 'cache' ? 'bg-sky-400 text-slate-950' : 'text-slate-400'}">🔒 キャッシュ</button>
              <button onclick="MyStats.setStorageMode('cloud')" class="px-2.5 py-1 rounded-md transition ${st.storageMode === 'cloud' ? 'bg-amber-300 text-slate-950' : 'text-slate-400'}">☁ ドライブ</button>
            </div>
          </div>

          <div class="flex items-center gap-1.5">
            <select onchange="MyStats.selectProfile(this.value)" class="st-select flex-1">
              <option value="">プロファイルを選択（${profileNames.length}件）</option>
              ${profileNames.map(n => `<option value="${escapeHtml(n)}" ${st.activeProfileName === n ? 'selected' : ''}>${escapeHtml(n)} (${(map[n].events || []).length}件)</option>`).join('')}
            </select>
            ${st.activeProfileName ? `<button onclick="MyStats.deleteProfile()" class="st-btn st-btn-danger">削除</button>` : ''}
            ${canRollback ? `<button onclick="MyStats.rollback()" class="st-btn st-btn-gold" title="1つ前に戻す">↩ 戻す</button>` : ''}
          </div>

          <!-- JSON / HTML 読み込みエリア -->
          <label class="block border border-dashed border-slate-600 hover:border-sky-400 rounded-xl p-3 text-center cursor-pointer bg-slate-900/50 transition">
            <input type="file" accept=".json,.html,.htm,application/json,text/html" multiple class="hidden" onchange="MyStats.uploadFiles(this.files); this.value='';">
            <div class="text-xs font-bold text-sky-300">${st.isParsing ? escapeHtml(st.parseProgressText) : '＋ YouTube / Spotify の履歴ファイルを読み込む（複数可）'}</div>
            <div class="text-[10px] text-slate-400 mt-0.5">watch-history.html / .json / Spotify JSON に自動対応</div>
          </label>

          <!-- プレビュー保存バー（見てから保存・対象アーティスト指定可能） -->
          ${st.previewData ? `
            <div class="p-3 rounded-xl bg-sky-950/60 border border-sky-400/50 space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-extrabold text-sky-300">● プレビュー中（未保存・全${st.previewData.events.length}件）</span>
                <button onclick="MyStats.discardPreview()" class="text-[10px] text-slate-400 underline">破棄</button>
              </div>
              <div class="grid grid-cols-2 gap-1.5">
                <select id="st-save-select" onchange="document.getElementById('st-save-newname').style.display=(this.value==='__NEW__'?'block':'none')" class="st-select text-[11px]">
                  <option value="__NEW__">＋ 新しい名前で保存</option>
                  ${profileNames.map(n => `<option value="${escapeHtml(n)}" ${st.activeProfileName === n ? 'selected' : ''}>上書き: ${escapeHtml(n)}</option>`).join('')}
                </select>
                <input id="st-save-newname" placeholder="保存名（例: 太郎）" class="st-input text-[11px]" value="${escapeHtml(st.activeProfileName || '')}">
              </div>
              <div class="text-[10px] text-slate-300 space-y-1">
                <label class="flex items-center gap-1.5 font-bold"><input id="st-save-all-artists" type="checkbox" checked onchange="document.getElementById('st-save-artist-list').classList.toggle('hidden', this.checked)"> 解析した全アーティストをまとめて保存</label>
                <div id="st-save-artist-list" class="hidden flex flex-wrap gap-1.5 pt-1">
                  ${allArtists.map(a => `<label class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-700"><input type="checkbox" class="st-save-artist-chk" value="${a.artist_id}" checked> ${escapeHtml(a.name)}</label>`).join('')}
                </div>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <button onclick="MyStats.save('cache')" class="st-btn st-btn-primary">🔒 キャッシュへ保存</button>
                <button onclick="MyStats.save('cloud')" class="st-btn st-btn-gold">☁ ドライブへ保存</button>
              </div>
            </div>
          ` : ''}

          <!-- 解析対象フィルター（複数アーティスト自由チェック＆ソース切替） -->
          <div class="space-y-2 pt-1 border-t border-slate-800">
            <div class="flex items-center justify-between text-[10px]">
              <span class="st-label">解析対象フィルター（複数選択可）</span>
              <button onclick="MyStats.toggleFreeMode()" class="font-bold ${st.freeMode ? 'text-amber-300' : 'text-slate-400'}">${st.freeMode ? '★ 全履歴フリー解析 ON' : '全履歴フリー解析 OFF'}</button>
            </div>
            ${!st.freeMode ? `
              <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button onclick="MyStats.selectAllArtists()" class="st-pill ${st.selectedArtistIds.length === allArtists.length ? 'active' : ''}">全員</button>
                ${allArtists.map(a => `
                  <button onclick="MyStats.toggleArtistFilter('${a.artist_id}')" class="st-pill ${st.selectedArtistIds.includes(a.artist_id) ? 'active' : ''}">${escapeHtml(a.name)}</button>
                `).join('')}
              </div>
            ` : ''}
            <div class="flex items-center gap-1.5 text-[10px]">
              ${[['all', 'YT + Spotify 合算'], ['youtube', 'YouTubeのみ'], ['spotify', 'Spotifyのみ']].map(([k, l]) => `
                <button onclick="MyStats.setSourceFilter('${k}')" class="st-pill ${st.sourceFilter === k ? 'active' : ''}">${l}</button>
              `).join('')}
            </div>
          </div>
        </section>

        <!-- サブタブナビゲーション -->
        <div class="grid grid-cols-4 gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800 text-[11px] font-bold">
          ${[['overview', '総合・波形'], ['songs', '曲・アルバム'], ['compare', '比較バトル'], ['tools', '動画・辞書']].map(([k, l]) => `
            <button onclick="MyStats.setSubTab('${k}')" class="py-2 rounded-lg transition ${st.subTab === k ? 'bg-slate-800 text-sky-300 border border-sky-500/30' : 'text-slate-400'}">${l}</button>
          `).join('')}
        </div>

        ${!data || events.length === 0 ? `
          <div class="st-card text-center py-10 space-y-2">
            <div class="text-sm font-bold text-slate-200">解析データがありません</div>
            <p class="text-[11px] text-slate-400 leading-relaxed">上のボックスから Google Takeout の再生履歴JSON（またはSpotify履歴JSON）を読み込むと、全分析ダッシュボードが表示されます。</p>
          </div>
        ` : renderSubTabBody(an, events, data)}
      </div>
    `;
  }

  function renderSubTabBody(an, events, profileData) {
    if (st.subTab === 'overview') return renderOverviewSubTab(an);
    if (st.subTab === 'songs') return renderSongsSubTab(an);
    if (st.subTab === 'compare') return renderCompareSubTab(profileData);
    return renderToolsSubTab(an);
  }

  /* ===== サブタブ①：総合・ヒートマップ・時間帯・曜日・アーティスト推移 ===== */
  function renderOverviewSubTab(an) {
    const maxH = Math.max(1, ...an.hourCounts);
    const maxD = Math.max(1, ...an.dowCounts);
    const dowLabels = ['日', '月', '火', '水', '木', '金', '土'];

    // 過去365日ヒートマップ
    const today = new Date();
    const cells = [];
    for (let i = 364; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86400000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const cnt = (an.dayMap[key] || []).length;
      const lvl = cnt === 0 ? '' : (cnt <= 2 ? 'st-hm-l1' : cnt <= 6 ? 'st-hm-l2' : cnt <= 14 ? 'st-hm-l3' : 'st-hm-l4');
      cells.push(`<div onclick="MyStats.selectHeatmapDate('${key}')" class="st-hm-cell ${lvl}" title="${key}: ${cnt}回"></div>`);
    }

    const dayDetailEvents = st.selectedHeatmapDate ? (an.dayMap[st.selectedHeatmapDate] || []) : [];

    // C-31: 推しアーティスト比率
    const artEntries = Object.entries(an.artistCounts).sort((a, b) => b[1] - a[1]);
    const artSum = artEntries.reduce((s, x) => s + x[1], 0) || 1;

    // C-33: アーティスト別ハマり期推移（直近8ヶ月）
    const ymKeys = Object.keys(an.artistMonthMap).sort().slice(-8);

    // CHIMERAZ メンバー別貢献度
    const cmEntries = Object.entries(an.chimerazCounts).sort((a, b) => b[1] - a[1]);

    return `
      <!-- B-12, B-13: コアサマリー -->
      <section class="grid grid-cols-2 gap-2.5">
        <div class="st-card">
          <div class="st-label">総再生回数</div>
          <div class="st-val st-accent mt-1">${an.totalPlays.toLocaleString()}<span class="text-xs font-normal text-slate-400 ml-1">回</span></div>
          <div class="text-[10px] text-slate-400 mt-1">視聴日数 ${an.totalDays}日 / 平均 ${an.avgPerDay}回</div>
        </div>
        <div class="st-card">
          <div class="st-label">最長連続ストリーク</div>
          <div class="st-val st-gold mt-1">${an.maxStreak}<span class="text-xs font-normal text-slate-400 ml-1">日連続</span></div>
          <div class="text-[10px] text-slate-400 mt-1 truncate">1日最大: ${an.peakDay.count}回 (${an.peakDay.date})</div>
        </div>
      </section>

      <!-- 365日ヒートマップ -->
      <section class="st-card space-y-2.5">
        <div class="flex items-center justify-between">
          <span class="st-label">365日 視聴カレンダー（タップで詳細）</span>
          <span class="text-[10px] text-slate-400">最大日: ${an.peakDay.date}</span>
        </div>
        <div class="st-heatmap-wrap"><div class="st-heatmap-grid">${cells.join('')}</div></div>
        ${st.selectedHeatmapDate ? `
          <div class="st-card-subtle space-y-1.5 mt-2">
            <div class="flex items-center justify-between text-[11px]">
              <strong class="text-sky-300">${st.selectedHeatmapDate} の視聴ログ（${dayDetailEvents.length}件）</strong>
              <button onclick="MyStats.selectHeatmapDate(null)" class="text-[10px] text-slate-400">閉じる</button>
            </div>
            <div class="max-h-40 overflow-y-auto divide-y divide-slate-800 text-[11px]">
              ${dayDetailEvents.length > 0 ? dayDetailEvents.map(ev => `
                <div class="py-1 flex items-center justify-between gap-2">
                  <span class="truncate text-slate-200"><span class="text-slate-500 mr-1">${String(ev.h).padStart(2, '0')}時</span>${escapeHtml(ev.sid ? getSongTitleById(ev.sid) : ev.t)}</span>
                  <span class="text-[9px] text-slate-400 flex-shrink-0">${ev.v.toUpperCase()}</span>
                </div>
              `).join('') : '<div class="py-2 text-slate-500">この日の再生履歴はありません</div>'}
            </div>
          </div>
        ` : ''}
      </section>

      <!-- C-19, C-20: 24時間ライフサイクル＆曜日傾向 -->
      <section class="st-card space-y-3">
        <div class="flex items-center justify-between">
          <span class="st-label">24時間ライフサイクル & 曜日傾向</span>
          <span class="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[10px] font-bold">${an.timeType} (ピーク ${an.peakHour}時)</span>
        </div>
        <div class="flex items-end gap-[3px] h-16 pt-2">
          ${an.hourCounts.map((c, h) => `
            <div class="flex-1 flex flex-col items-center justify-end h-full">
              <div class="w-full rounded-t ${h === an.peakHour ? 'bg-amber-300' : 'bg-sky-400/60'}" style="height:${Math.max(4, (c / maxH) * 100)}%" title="${h}時: ${c}回"></div>
            </div>
          `).join('')}
        </div>
        <div class="flex justify-between text-[9px] text-slate-500"><span>0時</span><span>6時</span><span>12時</span><span>18時</span><span>23時</span></div>
        <div class="grid grid-cols-7 gap-1.5 pt-2 border-t border-slate-800 text-center">
          ${an.dowCounts.map((c, i) => `
            <div class="space-y-1">
              <div class="h-8 flex items-end justify-center"><div class="w-3 rounded-t bg-sky-400/70" style="height:${Math.max(8, (c / maxD) * 100)}%"></div></div>
              <div class="text-[10px] text-slate-400">${dowLabels[i]}</div>
              <div class="text-[9px] font-bold text-slate-200">${c}</div>
            </div>
          `).join('')}
        </div>
      </section>

      <!-- C-31, C-33: 推しアーティスト比率＆時期推移 -->
      ${artEntries.length > 0 ? `
        <section class="st-card space-y-3">
          <span class="st-label">推しアーティスト比率 & 月別ハマり推移</span>
          <div class="space-y-2">
            ${artEntries.map(([aid, cnt]) => {
              const pct = Math.round((cnt / artSum) * 100);
              return `
                <div class="space-y-1">
                  <div class="flex justify-between text-[11px]"><span class="font-bold text-slate-100">${escapeHtml(getArtistName(aid) || aid)}</span><span class="text-sky-300 font-bold">${pct}% (${cnt}回)</span></div>
                  <div class="h-1.5 rounded-full bg-slate-800 overflow-hidden"><div class="h-full bg-sky-400" style="width:${pct}%"></div></div>
                </div>
              `;
            }).join('')}
          </div>
          ${ymKeys.length > 1 ? `
            <div class="pt-2 border-t border-slate-800 space-y-1.5">
              <div class="text-[10px] text-slate-400">月別の最多アーティスト変遷</div>
              <div class="space-y-1 text-[11px]">
                ${ymKeys.slice().reverse().map(ym => {
                  const sorted = Object.entries(an.artistMonthMap[ym]).sort((a, b) => b[1] - a[1]);
                  const summary = sorted.slice(0, 3).map(([aid, c]) => `${getArtistName(aid) || aid}:${c}`).join(' / ');
                  return `<div class="flex justify-between gap-2"><span class="text-slate-400 font-mono text-[10px]">${ym}</span><span class="text-slate-200 truncate">${escapeHtml(summary)}</span></div>`;
                }).join('')}
              </div>
            </div>
          ` : ''}
        </section>
      ` : ''}

      <!-- CHIMERAZ メンバー別貢献度 -->
      ${cmEntries.length > 0 && st.selectedArtistIds.includes('chimeraz') ? `
        <section class="st-card space-y-2">
          <span class="st-label st-gold">CHIMERAZ ファミリー別視聴内訳</span>
          <div class="flex flex-wrap gap-1.5">
            ${cmEntries.map(([mid, cnt]) => {
              const rule = CHIMERAZ_MEMBER_RULES.find(r => r.id === mid);
              return `<span class="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-bold text-slate-200">${escapeHtml(rule ? rule.label : mid)} <span class="text-amber-300">${cnt}回</span></span>`;
            }).join('')}
          </div>
        </section>
      ` : ''}
    `;
  }

  /* ===== サブタブ②：合算楽曲ランキング・アルバム制覇・月間MVP・純粋リピート ===== */
  function renderSongsSubTab(an) {
    // B-15: 楽曲コンプリート率 & B-17: アルバム別愛着ランキング
    const scopedSongs = (window.DB && DB.songs) ? DB.songs.filter(s => (!s.version_type || s.version_type === 'original') && (st.freeMode || st.selectedArtistIds.includes(s.artist_id))) : [];
    const playedIds = new Set(Object.keys(an.songStats));
    const unplayedSongs = scopedSongs.filter(s => !playedIds.has(s.song_id));
    const compRate = scopedSongs.length > 0 ? Math.round(((scopedSongs.length - unplayedSongs.length) / scopedSongs.length) * 100) : 0;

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
      <!-- 合算楽曲ランキング TOP25 -->
      <section class="st-card space-y-3">
        <div class="flex items-center justify-between">
          <span class="st-label">合算楽曲ランキング（MV/Live/TFT/Spotify合算）</span>
          <span class="text-[10px] text-slate-400">タップで曲詳細カルテ</span>
        </div>
        <div class="divide-y divide-slate-800">
          ${an.songRanking.slice(0, 25).map((ss, idx) => {
            const vItems = [
              ['mv', 'st-ver-mv'], ['live', 'st-ver-live'], ['tft', 'st-ver-tft'],
              ['cover', 'st-ver-cover'], ['ytm', 'st-ver-ytm'], ['spotify', 'st-ver-spotify'], ['other', 'st-ver-other']
            ];
            return `
              <div onclick="navigateTo('song_detail',{songId:'${ss.song_id}'})" class="py-2.5 cursor-pointer space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <div class="min-w-0 flex items-center gap-2">
                    <span class="w-5 text-[11px] font-extrabold ${idx < 3 ? 'st-gold' : 'text-slate-500'}">${idx + 1}</span>
                    <span class="text-xs font-bold text-slate-100 truncate">${escapeHtml(getSongTitleById(ss.song_id))}</span>
                  </div>
                  <span class="text-xs font-extrabold text-sky-300 flex-shrink-0">${ss.count}回</span>
                </div>
                <div class="st-ver-bar">
                  ${vItems.map(([k, cls]) => ss.versions[k] ? `<div class="${cls}" style="width:${(ss.versions[k] / ss.count) * 100}%"></div>` : '').join('')}
                </div>
              </div>
            `;
          }).join('') || '<div class="py-4 text-center text-xs text-slate-500">楽曲一致データがありません</div>'}
        </div>
      </section>

      <!-- B-15 & B-17: コンプリート率＆アルバム別ランキング -->
      <section class="st-card space-y-3">
        <div class="flex items-center justify-between">
          <span class="st-label">全曲制覇度 & アルバム別愛着</span>
          <span class="text-xs font-extrabold st-gold">制覇率 ${compRate}% (${scopedSongs.length - unplayedSongs.length}/${scopedSongs.length}曲)</span>
        </div>
        <div class="space-y-2">
          ${albumList.slice(0, 10).map(a => {
            const pct = Math.round((a.played / a.total) * 100);
            return `
              <div class="space-y-1">
                <div class="flex justify-between text-[11px]">
                  <span class="font-bold text-slate-200 truncate">${escapeHtml(a.album)} <span class="text-[9px] text-slate-400">(${escapeHtml(a.artist)})</span></span>
                  <span class="text-slate-300 flex-shrink-0">${a.plays}回 ・ ${a.played}/${a.total}曲 (${pct}%)</span>
                </div>
                <div class="h-1.5 rounded-full bg-slate-800 overflow-hidden"><div class="h-full ${pct === 100 ? 'bg-amber-300' : 'bg-sky-400'}" style="width:${pct}%"></div></div>
              </div>
            `;
          }).join('')}
        </div>
        ${unplayedSongs.length > 0 ? `
          <details class="pt-2 border-t border-slate-800 text-[11px]">
            <summary class="cursor-pointer text-slate-400 font-bold">まだ聴いていない曲を見る（${unplayedSongs.length}曲）</summary>
            <div class="flex flex-wrap gap-1.5 mt-2">
              ${unplayedSongs.slice(0, 30).map(s => `<button onclick="navigateTo('song_detail',{songId:'${s.song_id}'})" class="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-slate-300">${escapeHtml(s.title)}</button>`).join('')}
            </div>
          </details>
        ` : ''}
      </section>

      <!-- B-18: 月間MVP曲カレンダー -->
      <section class="st-card space-y-2">
        <span class="st-label">月間MVP曲の変遷</span>
        <div class="divide-y divide-slate-800 max-h-56 overflow-y-auto text-[11px]">
          ${an.mvpList.slice(0, 18).map(m => `
            <div onclick="navigateTo('song_detail',{songId:'${m.song_id}'})" class="py-1.5 flex items-center justify-between gap-2 cursor-pointer">
              <span class="font-mono text-[10px] text-slate-400">${m.ym}</span>
              <span class="font-bold text-slate-100 truncate flex-1">${escapeHtml(m.title)}</span>
              <span class="text-amber-200 font-bold flex-shrink-0">${m.count}回</span>
            </div>
          `).join('')}
        </div>
      </section>

      <!-- C-44: 純粋リピート率ランキング（3回以上再生された定着動画） -->
      <section class="st-card space-y-2">
        <span class="st-label">定着リピート動画 TOP15（3回以上再生）</span>
        <div class="divide-y divide-slate-800 text-[11px]">
          ${an.repeatUrls.slice(0, 15).map((u, i) => `
            <a href="${u.url}" target="_blank" rel="noopener noreferrer" class="py-2 flex items-center justify-between gap-2">
              <span class="truncate text-slate-200"><strong class="text-sky-400 mr-1.5">${i + 1}.</strong>${escapeHtml(u.title)}</span>
              <span class="font-bold text-amber-200 flex-shrink-0">${u.count}回 &gt;</span>
            </a>
          `).join('') || '<div class="py-3 text-slate-500 text-center">3回以上リピートした動画はまだありません</div>'}
        </div>
      </section>
    `;
  }

  /* ===== サブタブ③：オタ友比較（推し比率・時間帯・ピーク月重視）＆ 去年vs今年 ===== */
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
        bodyHtml = `<div class="st-card text-center py-6 text-xs text-slate-400">比較するには2人以上のプロファイルを保存してください（キャッシュとドライブ横断で比較できます）。</div>`;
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
            <select onchange="MyStats.setCompare('A', this.value)" class="st-select text-[11px]">${pKeys.map(k => `<option value="${escapeHtml(k)}" ${st.compareProfileA === k ? 'selected' : ''}>${escapeHtml(k)}</option>`).join('')}</select>
            <select onchange="MyStats.setCompare('B', this.value)" class="st-select text-[11px]">${pKeys.map(k => `<option value="${escapeHtml(k)}" ${st.compareProfileB === k ? 'selected' : ''}>${escapeHtml(k)}</option>`).join('')}</select>
          </div>
          <section class="st-card space-y-3 text-[11px]">
            <div class="st-label st-gold">推しスタイル＆時間帯シンクロ比較</div>
            <div class="grid grid-cols-2 gap-2">
              <div class="st-card-subtle space-y-1.5">
                <div class="font-extrabold text-sky-300 truncate">${escapeHtml(st.compareProfileA)}</div>
                <div><span class="text-[9px] text-slate-400 block">総再生 / 連続記録</span><strong>${anA.totalPlays}回</strong> / ${anA.maxStreak}日</div>
                <div><span class="text-[9px] text-slate-400 block">聴く時間帯スタイル</span><strong class="text-amber-200">${anA.timeType}</strong> (${anA.peakHour}時)</div>
                <div><span class="text-[9px] text-slate-400 block">推しアーティスト比率</span>${escapeHtml(topArt(anA))}</div>
                <div><span class="text-[9px] text-slate-400 block">熱量ピーク月</span>${peakMonth(anA)}</div>
              </div>
              <div class="st-card-subtle space-y-1.5">
                <div class="font-extrabold text-rose-300 truncate">${escapeHtml(st.compareProfileB)}</div>
                <div><span class="text-[9px] text-slate-400 block">総再生 / 連続記録</span><strong>${anB.totalPlays}回</strong> / ${anB.maxStreak}日</div>
                <div><span class="text-[9px] text-slate-400 block">聴く時間帯スタイル</span><strong class="text-amber-200">${anB.timeType}</strong> (${anB.peakHour}時)</div>
                <div><span class="text-[9px] text-slate-400 block">推しアーティスト比率</span>${escapeHtml(topArt(anB))}</div>
                <div><span class="text-[9px] text-slate-400 block">熱量ピーク月</span>${peakMonth(anB)}</div>
              </div>
            </div>
            <div class="pt-2 border-t border-slate-800 space-y-1.5">
              <div class="text-[10px] text-slate-400 font-bold">2人とも聴いている共通の神曲 TOP5</div>
              ${commonSongs.map((s, i) => `
                <div class="flex justify-between gap-2">
                  <span class="truncate text-slate-100">${i + 1}. ${escapeHtml(s.title)}</span>
                  <span class="text-[10px] flex-shrink-0"><span class="text-sky-300">${s.a}回</span> vs <span class="text-rose-300">${s.b}回</span></span>
                </div>
              `).join('') || '<div class="text-slate-500">共通楽曲なし</div>'}
            </div>
          </section>
        `;
      }
    } else {
      // C-42: 過去と現在の自分比較（年別）
      const evA = getFilteredEvents(currentData).filter(e => e.y === st.compareYearA);
      const evB = getFilteredEvents(currentData).filter(e => e.y === st.compareYearB);
      const anA = computeAnalytics(evA);
      const anB = computeAnalytics(evB);
      bodyHtml = `
        <div class="grid grid-cols-2 gap-2">
          <select onchange="MyStats.setCompareYear('A', this.value)" class="st-select text-xs">${years.map(y => `<option value="${y}" ${st.compareYearA === y ? 'selected' : ''}>${y}年</option>`).join('')}</select>
          <select onchange="MyStats.setCompareYear('B', this.value)" class="st-select text-xs">${years.map(y => `<option value="${y}" ${st.compareYearB === y ? 'selected' : ''}>${y}年</option>`).join('')}</select>
        </div>
        <section class="st-card grid grid-cols-2 gap-2.5 text-[11px]">
          <div class="space-y-2">
            <div class="font-extrabold text-sky-300">${st.compareYearA}年 (${anA.totalPlays}回)</div>
            <div class="text-[10px] text-slate-400">${anA.timeType} / 最長${anA.maxStreak}日</div>
            <div class="space-y-1 pt-1 border-t border-slate-800">
              ${anA.songRanking.slice(0, 8).map((s, i) => `<div class="truncate">${i + 1}. ${escapeHtml(getSongTitleById(s.song_id))} <span class="text-sky-300">${s.count}</span></div>`).join('') || '<span class="text-slate-500">データなし</span>'}
            </div>
          </div>
          <div class="space-y-2">
            <div class="font-extrabold text-amber-200">${st.compareYearB}年 (${anB.totalPlays}回)</div>
            <div class="text-[10px] text-slate-400">${anB.timeType} / 最長${anB.maxStreak}日</div>
            <div class="space-y-1 pt-1 border-t border-slate-800">
              ${anB.songRanking.slice(0, 8).map((s, i) => `<div class="truncate">${i + 1}. ${escapeHtml(getSongTitleById(s.song_id))} <span class="text-amber-200">${s.count}</span></div>`).join('') || '<span class="text-slate-500">データなし</span>'}
            </div>
          </div>
        </section>
      `;
    }

    return `
      <div class="grid grid-cols-2 gap-2">
        <button onclick="MyStats.setCompareMode('friend')" class="st-btn ${st.compareMode === 'friend' ? 'st-btn-primary' : ''}">オタ友比較バトル</button>
        <button onclick="MyStats.setCompareMode('year')" class="st-btn ${st.compareMode === 'year' ? 'st-btn-primary' : ''}">去年 vs 今年の自分</button>
      </div>
      ${bodyHtml}
    `;
  }

  /* ===== サブタブ④：未登録YouTube動画発掘＆多言語カスタム辞書＆アーティスト単位削除 ===== */
  function renderToolsSubTab(an) {
    const existingVids = new Set(((window.DB && DB.youtube_videos) || []).map(v => v.video_id));
    const unregistered = an.allUrls.filter(u => u.vid && !existingVids.has(u.vid)).slice(0, 20);
    const dbArtists = (window.DB && DB.artists) || [];
    const dbSongs = (window.DB && DB.songs) || [];

    return `
      <!-- 未登録YouTube動画の自動検出＆ワンタップ登録 -->
      <section class="st-card space-y-3">
        <div>
          <span class="st-label st-gold">未登録YouTube動画の自動発掘（上位${unregistered.length}件）</span>
          <p class="text-[10px] text-slate-400 mt-0.5">チェックした動画だけをサイトの「YouTube動画」一覧へ登録できます（秒数は後から編集可能）</p>
        </div>
        <div class="space-y-2 max-h-72 overflow-y-auto">
          ${unregistered.map((u, idx) => {
            const defArt = (u.aids && u.aids.find(id => id !== 'chimeraz')) || (dbArtists[0] ? dbArtists[0].artist_id : 'yuuri');
            return `
              <div class="st-card-subtle space-y-1.5 text-[11px]">
                <label class="flex items-start gap-2 cursor-pointer">
                  <input type="checkbox" class="st-newvid-chk mt-0.5" data-idx="${idx}" ${u.sid ? 'checked' : ''}>
                  <div class="min-w-0 flex-1">
                    <div class="font-bold text-slate-100 line-clamp-1">${escapeHtml(u.title)}</div>
                    <div class="text-[10px] text-slate-400">${u.count}回再生 ・ ${u.sid ? `曲一致: ${escapeHtml(getSongTitleById(u.sid))}` : '曲名未一致（企画・その他枠）'}</div>
                  </div>
                </label>
                <div class="grid grid-cols-3 gap-1.5 pl-5">
                  <select id="st-nv-art-${idx}" class="st-select text-[10px] py-1">
                    ${dbArtists.map(a => `<option value="${a.artist_id}" ${defArt === a.artist_id ? 'selected' : ''}>${escapeHtml(a.short_name)}</option>`).join('')}
                  </select>
                  <input id="st-nv-ts-${idx}" placeholder="秒数(例 02:15)" class="st-input text-[10px] py-1">
                  <input id="st-nv-cat-${idx}" value="${u.sid ? 'ライブ・歌唱' : '企画・その他'}" class="st-input text-[10px] py-1">
                </div>
              </div>
            `;
          }).join('') || '<div class="py-3 text-center text-xs text-slate-500">未登録のYouTube動画はありません</div>'}
        </div>
        ${unregistered.length > 0 ? `<button onclick="MyStats.registerSelectedVideos()" class="st-btn st-btn-gold w-full">選択した動画をマスターのYouTube一覧へ登録する</button>` : ''}
      </section>

      <!-- 多言語・別表記カスタム辞書（韓国語・英語の表記ゆれを自分で追加） -->
      <section class="st-card space-y-2.5 text-[11px]">
        <span class="st-label st-accent">多言語・別名名寄せ辞書（韓国語・英語など追加）</span>
        <p class="text-[10px] text-slate-400">履歴で別表記（例：韓国語タイトルや略称）が漏れていた場合、ここに追加してから再読込すると同一曲・アーティストとして合算されます。</p>
        <div class="grid grid-cols-3 gap-1.5">
          <select id="st-alias-type" onchange="MyStats.populateAliasTargets()" class="st-select text-[10px]">
            <option value="songs">楽曲の別名</option>
            <option value="artists">アーティスト別名</option>
          </select>
          <select id="st-alias-target" class="st-select col-span-2 text-[10px]">
            ${dbSongs.map(s => `<option value="${s.song_id}">[${s.artist_id}] ${escapeHtml(s.title)}</option>`).join('')}
          </select>
        </div>
        <div class="flex gap-1.5">
          <input id="st-alias-val" placeholder="別表記を入力（例: 드라이플라워 / Dry Flower）" class="st-input flex-1 text-[11px]">
          <button onclick="MyStats.addCustomAlias()" class="st-btn st-btn-primary">追加</button>
        </div>
      </section>

      <!-- 特定アーティスト分だけ簡単削除 -->
      ${st.activeProfileName ? `
        <section class="st-card space-y-2 text-[11px]">
          <span class="st-label text-rose-300">プロファイル「${escapeHtml(st.activeProfileName)}」から特定アーティストだけ削除</span>
          <div class="flex flex-wrap gap-1.5">
            ${dbArtists.map(a => `<button onclick="MyStats.deleteProfile('${a.artist_id}')" class="st-btn st-btn-danger text-[10px] py-1">× ${escapeHtml(a.short_name)}のみ削除</button>`).join('')}
          </div>
        </section>
      ` : ''}
    `;
  }

  function refreshIfVisible() {
    if (window.state && state.activeTab === 'stats' && typeof renderApp === 'function') {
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
    toggleFreeMode: () => { st.freeMode = !st.freeMode; refreshIfVisible(); },
    selectAllArtists: () => { st.selectedArtistIds = getArtistMatchers().map(a => a.artist_id); refreshIfVisible(); },
    toggleArtistFilter: id => {
      const set = new Set(st.selectedArtistIds || []);
      if (set.has(id)) set.delete(id); else set.add(id);
      st.selectedArtistIds = Array.from(set);
      refreshIfVisible();
    },
    selectHeatmapDate: d => { st.selectedHeatmapDate = d; refreshIfVisible(); },
    setCompareMode: m => { st.compareMode = m; refreshIfVisible(); },
    setCompare: (slot, val) => { if (slot === 'A') st.compareProfileA = val; else st.compareProfileB = val; refreshIfVisible(); },
    setCompareYear: (slot, val) => { if (slot === 'A') st.compareYearA = val; else st.compareYearB = val; refreshIfVisible(); },
    populateAliasTargets: () => {
      const type = document.getElementById('st-alias-type').value;
      const sel = document.getElementById('st-alias-target');
      if (!sel || !window.DB) return;
      if (type === 'artists') sel.innerHTML = DB.artists.map(a => `<option value="${a.artist_id}">${escapeHtml(a.name)}</option>`).join('');
      else sel.innerHTML = DB.songs.map(s => `<option value="${s.song_id}">[${s.artist_id}] ${escapeHtml(s.title)}</option>`).join('');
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
      showToast(`別名「${val}」を辞書に追加しました（次回JSON読込時から反映）`);
    },
    registerSelectedVideos: async () => {
      const data = getActiveProfileData();
      if (!data) return;
      const an = computeAnalytics(getFilteredEvents(data));
      const existingVids = new Set(((window.DB && DB.youtube_videos) || []).map(v => v.video_id));
      const unregistered = an.allUrls.filter(u => u.vid && !existingVids.has(u.vid)).slice(0, 20);
      const checkedEls = Array.from(document.querySelectorAll('.st-newvid-chk:checked'));
      if (checkedEls.length === 0) { showToast('登録する動画にチェックを入れてください'); return; }

      const pin = state.adminPin || prompt('マスターDB登録用の管理者PINを入力してください');
      if (!pin) return;
      state.adminPin = pin;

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
          showToast(`${res.count}本の動画をYouTube一覧へ登録しました`);
          refreshIfVisible();
        } else showToast(res ? res.error : '登録エラー');
      } catch (e) { showToast('通信エラー: ' + e.message); }
    }
  };

  window.addEventListener('DOMContentLoaded', initStats);
})();
