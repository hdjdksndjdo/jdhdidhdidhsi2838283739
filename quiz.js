/**
 * MUSIC ARCHIVE - 歌詞＆クイズ・ハイブリッドイントロドン Engine v1.0
 * 穴埋め / フラッシュカード / 歌詞→曲名4択 / イントロドン(Apple試聴 + YouTube 0秒イントロ) / 歌詞登録
 */
(function () {
  const LS_LYRICS_KEY = 'ma_lyrics_store_v1';
  const LS_PREVIEW_KEY = 'ma_apple_preview_cache_v2';
  const LS_AUDIO_OVR_KEY = 'ma_intro_audio_override_v1';

  function getDB() { return (typeof DB !== 'undefined' && DB) ? DB : null; }
  function getAppState() { return (typeof state !== 'undefined' && state) ? state : null; }

  const previewCache = JSON.parse(localStorage.getItem(LS_PREVIEW_KEY) || '{}');
  const audioOverrides = JSON.parse(localStorage.getItem(LS_AUDIO_OVR_KEY) || '{}');
  function saveAudioOverrides() { localStorage.setItem(LS_AUDIO_OVR_KEY, JSON.stringify(audioOverrides)); }

  const qz = {
    subTab: 'hub', // 'hub' | 'fill' | 'flash' | 'song_pick' | 'intro' | 'library'
    store: loadLocalStore(),
    // 穴埋め設定＆セッション
    fillScope: 'ALL',        // 'ALL' | song_id
    fillInputMode: 'choice', // 'choice' | 'typing'
    fillCount: 10,
    fillSession: null,
    // フラッシュカード
    flashSongId: '',
    flashSession: null,
    // 歌詞→曲名4択
    pickCount: 10,
    pickSession: null,
    // イントロドン
    introEngine: 'apple',    // 'apple' | 'youtube'
    introScope: 'all',       // 'all' | 'live' | 'fav' | 'lyrics'
    introDuration: 5,        // 1 | 3 | 5 | 10
    introCount: 10,
    introSession: null,
    // 歌詞ライブラリ検索
    libQuery: '',
    libFilter: 'all',        // 'all' | 'has' | 'none'
    // 音声制御
    audioEl: null,
    audioStopTimer: null,
    audioProgressTimer: null,
    audioPlaying: false,
    audioElapsed: 0,
    ytPlayer: null,
    ytReady: false,
    ytLoading: false
  };

  function loadLocalStore() {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_LYRICS_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        return { items: raw.items || {}, scores: raw.scores || {}, mastery: raw.mastery || {}, updated_at: raw.updated_at || '' };
      }
    } catch (e) {}
    return { items: {}, scores: {}, mastery: {}, updated_at: '' };
  }

  function saveLocalStore() {
    localStorage.setItem(LS_LYRICS_KEY, JSON.stringify(qz.store));
  }

  /* ===== クラウド同期（Code.gs type=lyrics） ===== */
  async function syncLyricsFromCloud(silent = true) {
    if (typeof GAS_API_URL === 'undefined') return;
    try {
      const res = await fetch(`${GAS_API_URL}?type=lyrics`, { method: 'GET', redirect: 'follow' });
      const json = await res.json();
      if (json && json.ok && json.data) {
        qz.store.items = Object.assign({}, qz.store.items, json.data.items || {});
        qz.store.scores = Object.assign({}, qz.store.scores, json.data.scores || {});
        if (json.data.updated_at) qz.store.updated_at = json.data.updated_at;
        saveLocalStore();
        if (!silent) { showToast('ドライブから歌詞・記録を同期しました'); refreshQuizView(); }
      }
    } catch (e) {
      if (!silent) showToast('同期エラー: ' + e.message);
    }
  }

  async function pushScoresToCloud(silent = true) {
    const appSt = getAppState();
    const pin = appSt && appSt.adminPin;
    if (!pin) return;
    try {
      await callGasPost({ action: 'saveQuizScores', pin, scores: qz.store.scores });
      if (!silent) showToast('ハイスコアをドライブへ保存しました');
    } catch (e) {}
  }

  /* ===== スコープ楽曲ヘルパー ===== */
  function getScopedOriginalSongs() {
    const db = getDB();
    if (!db) return [];
    const list = typeof getScopedItems === 'function' ? getScopedItems(db.songs) : db.songs;
    return list.filter(s => !s.version_type || s.version_type === 'original');
  }

  function getScopedLyricsSongs() {
    return getScopedOriginalSongs().filter(s => qz.store.items[s.song_id] && qz.store.items[s.song_id].text.trim().length > 0);
  }

  function getSongById(songId) {
    const db = getDB();
    return (db && db.songs) ? db.songs.find(s => s.song_id === songId) : null;
  }

  /* ===== 歌詞パーサー（[Chorus]見出し・[[指定穴埋め]]・行分割に対応） ===== */
  function parseLyricsLines(rawText) {
    const rawLines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
    const parsed = [];
    let currentSection = '';
    for (const raw of rawLines) {
      const line = raw.trim();
      if (!line) continue;
      const secMatch = line.match(/^[\[\【]([^\]\】]{1,24})[\]\】]$/);
      if (secMatch) {
        currentSection = secMatch[1].trim();
        continue;
      }
      // 明示的な [[穴埋め箇所]] を検出
      const manualMarks = [];
      const markRe = /\[\[([^\]]+)\]\]/g;
      let m;
      while ((m = markRe.exec(line)) !== null) {
        if (m[1].trim()) manualMarks.push(m[1].trim());
      }
      const clean = line.replace(/\[\[([^\]]+)\]\]/g, '$1').trim();
      if (clean.length < 3) continue;
      parsed.push({
        section: currentSection,
        raw: line,
        clean,
        manualMarks
      });
    }
    return parsed;
  }

  function extractBlankTarget(lineObj) {
    // 1. ユーザーが [[ここ]] で指定していれば最優先
    if (lineObj.manualMarks && lineObj.manualMarks.length > 0) {
      const target = lineObj.manualMarks[Math.floor(Math.random() * lineObj.manualMarks.length)];
      const idx = lineObj.clean.indexOf(target);
      if (idx >= 0) {
        return {
          before: lineObj.clean.slice(0, idx),
          answer: target,
          after: lineObj.clean.slice(idx + target.length),
          isManual: true
        };
      }
    }
    // 2. スペース区切りがあれば長めの塊を1つ選ぶ
    const text = lineObj.clean;
    const chunks = text.split(/[\s\u3000]+/).filter(c => c.length >= 2);
    if (chunks.length >= 2) {
      const cands = chunks.filter(c => c.length >= 3);
      const chosen = (cands.length > 0 ? cands : chunks)[Math.floor(Math.random() * (cands.length > 0 ? cands.length : chunks.length))];
      const idx = text.indexOf(chosen);
      return {
        before: text.slice(0, idx),
        answer: chosen,
        after: text.slice(idx + chosen.length),
        isManual: false
      };
    }
    // 3. 連続文なら後半〜中央の4〜7文字を切り出す
    const len = text.length;
    const maskLen = Math.min(7, Math.max(3, Math.floor(len * 0.42)));
    const start = Math.max(1, len - maskLen - (len > 10 ? 1 : 0));
    return {
      before: text.slice(0, start),
      answer: text.slice(start, start + maskLen),
      after: text.slice(start + maskLen),
      isManual: false
    };
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function normalizeForCompare(str) {
    return String(str || '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\u30a1-\u30f6]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60))
      .replace(/[\s\u3000・･.,、。!！?？「」『』"'`~〜\-ー]/g, '')
      .trim();
  }

  function getRank(pct) {
    if (pct >= 90) return 'S';
    if (pct >= 75) return 'A';
    if (pct >= 50) return 'B';
    return 'C';
  }

  function recordBestScore(modeKey, score, total, correct) {
    const appSt = getAppState();
    const artKey = (appSt && appSt.activeArtistId) || 'ALL';
    const key = `${artKey}::${modeKey}`;
    const prev = qz.store.scores[key];
    if (!prev || score > prev.score) {
      qz.store.scores[key] = { score, total, correct, date: new Date().toISOString().slice(0, 10) };
      saveLocalStore();
      pushScoresToCloud(true);
      return true;
    }
    return false;
  }

  /* ===== 音声再生エンジン（Apple Music 30秒試聴 + YouTube 0秒イントロ） ===== */
  function stopAllAudio() {
    clearTimeout(qz.audioStopTimer);
    clearInterval(qz.audioProgressTimer);
    qz.audioStopTimer = null;
    qz.audioProgressTimer = null;
    qz.audioPlaying = false;
    qz.audioElapsed = 0;
    if (qz.audioEl) {
      try { qz.audioEl.pause(); qz.audioEl.currentTime = 0; } catch (e) {}
    }
    if (qz.ytPlayer && typeof qz.ytPlayer.pauseVideo === 'function') {
      try { qz.ytPlayer.pauseVideo(); } catch (e) {}
    }
    updateIntroPlayVisual();
  }

  function updateIntroPlayVisual() {
    const v = document.getElementById('qz-vinyl-disc');
    if (v) v.classList.toggle('playing', qz.audioPlaying);
    const bar = document.getElementById('qz-audio-progress');
    if (bar && qz.introSession) {
      const dur = qz.introSession.currentMaxSec || qz.introDuration;
      const pct = Math.min(100, (qz.audioElapsed / Math.max(0.5, dur)) * 100);
      bar.style.width = `${pct}%`;
    }
    const lbl = document.getElementById('qz-audio-status');
    if (lbl && qz.introSession) {
      const dur = qz.introSession.currentMaxSec || qz.introDuration;
      lbl.textContent = qz.audioPlaying
        ? `再生中... ${qz.audioElapsed.toFixed(1)}秒 / ${dur}秒`
        : (qz.introSession.answered ? '答え合わせ中（続きも聴けます）' : '再生ボタンを押して聴いてみよう');
    }
  }

  const ARTIST_ALIAS_HINTS = {
    yuuri: ['優里', 'yuuri'],
    mrs_green_apple: ['mrs. green apple', 'mrs green apple', 'ミセス'],
    yoasobi: ['yoasobi', 'ヨアソビ']
  };

  function scoreAppleCandidate(cand, song, artistKeys) {
    if (!cand || !cand.previewUrl) return -999;
    const rawTrack = String(cand.trackName || '');
    const rawArtist = String(cand.artistName || '');
    const normTrack = normalizeForCompare(rawTrack);
    const normArtist = normalizeForCompare(rawArtist);
    const targetTitle = normalizeForCompare(song.title.replace(/\s*-.*ver\.-|\s*\(.*?\)/gi, ''));
    const lowerTrack = rawTrack.toLowerCase();

    // アーティスト名の一致チェック（完全不一致は強制除外して別人の曲の誤爆を防ぐ）
    const artistOk = artistKeys.some(k => normArtist.includes(k) || k.includes(normArtist));
    if (!artistOk) return -500;

    // 曲名の一致チェック
    let score = 0;
    if (normTrack === targetTitle) score += 100;
    else if (targetTitle.length >= 2 && normTrack.startsWith(targetTitle)) score += 75;
    else if (targetTitle.length >= 2 && normTrack.includes(targetTitle)) score += 55;
    else return -400; // 曲名が入っていない未配信曲の別曲誤爆を防止

    // カラオケ・インスト・オルゴール・カバー等を大幅減点
    if (/(karaoke|カラオケ|instrumental|インスト|off vocal|オフボーカル|オルゴール|music box|piano cover|cover|covered)/i.test(lowerTrack + ' ' + rawArtist)) {
      score -= 120;
    }
    // オリジナル曲なのにオーケストラ・英語・ピアノ版が当たった場合は減点
    if (!song.version_type || song.version_type === 'original') {
      if (/(オーケストラ|orchestra|piano ver|english ver|chinese ver|first take|acoustic)/i.test(lowerTrack)) {
        score -= 40;
      }
    }
    return score;
  }

  async function searchAppleCandidates(song) {
    const artistName = typeof getArtistName === 'function' ? getArtistName(song.artist_id) : '';
    const cleanTitle = song.title.replace(/\s*-.*ver\.-|\s*\(.*?\)/gi, '').trim();
    const term = encodeURIComponent(`${artistName} ${cleanTitle}`);
    try {
      const res = await fetch(`https://itunes.apple.com/search?term=${term}&country=jp&entity=song&limit=10`);
      if (!res.ok) return [];
      const json = await res.json();
      return (json.results || []).filter(r => r.previewUrl);
    } catch (e) {
      return [];
    }
  }

  async function fetchApplePreviewUrl(song) {
    if (!song) return null;
    const ovr = audioOverrides[song.song_id];
    if (ovr) {
      if (ovr.type === 'exclude' || ovr.type === 'youtube') return null;
      if (ovr.type === 'apple' && ovr.url) return ovr.url;
    }
    if (previewCache[song.song_id] !== undefined) {
      return previewCache[song.song_id] === 'NONE' ? null : previewCache[song.song_id];
    }
    const db = getDB();
    const artObj = db && db.artists ? db.artists.find(a => a.artist_id === song.artist_id) : null;
    const rawKeys = [
      artObj ? artObj.name : '',
      artObj ? artObj.short_name : '',
      ...(artObj && Array.isArray(artObj.aliases) ? artObj.aliases : []),
      ...(ARTIST_ALIAS_HINTS[song.artist_id] || [])
    ].filter(Boolean).map(normalizeForCompare);
    const artistKeys = Array.from(new Set(rawKeys));

    const results = await searchAppleCandidates(song);
    let best = null, bestScore = 10; // 10点未満は誤爆とみなして採用しない
    results.forEach(r => {
      const sc = scoreAppleCandidate(r, song, artistKeys);
      if (sc > bestScore) { bestScore = sc; best = r; }
    });
    if (best && best.previewUrl) {
      previewCache[song.song_id] = best.previewUrl;
      localStorage.setItem(LS_PREVIEW_KEY, JSON.stringify(previewCache));
      return best.previewUrl;
    }
    previewCache[song.song_id] = 'NONE';
    localStorage.setItem(LS_PREVIEW_KEY, JSON.stringify(previewCache));
    return null;
  }

  function getSongYoutubeVideoId(song) {
    if (!song || !song.links) return null;
    // 公式音源(yt_audio)を最優先（MV冒頭の無音・ドラマが少ないため）
    const url = song.links.yt_audio || song.links.yt_mv || song.links.yt_tft || (song.links.yt_lives && song.links.yt_lives[0] ? song.links.yt_lives[0].url : null);
    return typeof extractYtId === 'function' ? extractYtId(url) : null;
  }

  function ensureYoutubeApi() {
    return new Promise((resolve) => {
      if (qz.ytReady && qz.ytPlayer) { resolve(true); return; }
      if (!document.getElementById('qz-yt-host')) {
        const host = document.createElement('div');
        host.id = 'qz-yt-host';
        host.className = 'qz-yt-hidden';
        host.innerHTML = '<div id="qz-yt-iframe"></div>';
        document.body.appendChild(host);
      }
      const createPlayer = () => {
        if (qz.ytPlayer) { resolve(true); return; }
        qz.ytPlayer = new window.YT.Player('qz-yt-iframe', {
          height: '124',
          width: '220',
          playerVars: { playsinline: 1, controls: 0, rel: 0, modestbranding: 1 },
          events: {
            onReady: () => { qz.ytReady = true; resolve(true); }
          }
        });
      };
      if (window.YT && window.YT.Player) {
        createPlayer();
        return;
      }
      const prevCb = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prevCb === 'function') prevCb();
        createPlayer();
      };
      if (!qz.ytLoading) {
        qz.ytLoading = true;
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(tag);
      }
      setTimeout(() => resolve(qz.ytReady), 6000);
    });
  }

  async function playCurrentIntro(extraSeconds = 0, fullAfterAnswer = false) {
    const sess = qz.introSession;
    if (!sess) return;
    const item = sess.questions[sess.index];
    if (!item) return;

    stopAllAudio();
    const playSec = fullAfterAnswer ? 30 : Math.min(30, (sess.currentMaxSec || qz.introDuration) + extraSeconds);
    if (!fullAfterAnswer) sess.currentMaxSec = playSec;

    if (item.engine === 'apple') {
      let url = item.previewUrl;
      if (!url) {
        showToast('音源を読み込み中...');
        url = await fetchApplePreviewUrl(item.song);
        item.previewUrl = url;
      }
      if (!url) {
        showToast('この曲の試聴音源が見つかりません（スキップできます）');
        return;
      }
      if (!qz.audioEl) qz.audioEl = new Audio();
      qz.audioEl.src = url;
      qz.audioEl.currentTime = 0;
      try {
        await qz.audioEl.play();
        qz.audioPlaying = true;
        qz.audioElapsed = 0;
        const startAt = Date.now();
        updateIntroPlayVisual();
        qz.audioProgressTimer = setInterval(() => {
          qz.audioElapsed = (Date.now() - startAt) / 1000;
          updateIntroPlayVisual();
        }, 80);
        qz.audioStopTimer = setTimeout(() => {
          stopAllAudio();
        }, playSec * 1000);
      } catch (err) {
        showToast('再生がブロックされました。もう一度再生ボタンを押してください');
      }
    } else {
      // YouTube 0秒イントロモード
      const ok = await ensureYoutubeApi();
      if (!ok || !qz.ytPlayer) {
        showToast('YouTubeプレイヤーの読み込みに失敗しました');
        return;
      }
      const startSec = Number((qz.store.items[item.song.song_id] && qz.store.items[item.song.song_id].intro_start_sec) || 0);
      try {
        qz.ytPlayer.loadVideoById({ videoId: item.ytVideoId, startSeconds: startSec });
        qz.ytPlayer.playVideo();
        qz.audioPlaying = true;
        qz.audioElapsed = 0;
        const startAt = Date.now();
        updateIntroPlayVisual();
        qz.audioProgressTimer = setInterval(() => {
          qz.audioElapsed = (Date.now() - startAt) / 1000;
          updateIntroPlayVisual();
        }, 100);
        qz.audioStopTimer = setTimeout(() => {
          stopAllAudio();
        }, (playSec + 0.6) * 1000); // バッファ分少し余裕
      } catch (err) {
        showToast('YouTube再生エラー: ' + err.message);
      }
    }
  }

  /* ===== ① 穴埋めクイズ 開始・判定 ===== */
  function startFillQuiz() {
    const targets = qz.fillScope === 'ALL'
      ? getScopedLyricsSongs()
      : getScopedLyricsSongs().filter(s => s.song_id === qz.fillScope);

    if (targets.length === 0) {
      showToast('先に歌詞を1曲以上登録してください');
      qz.subTab = 'library';
      refreshQuizView();
      return;
    }

    const pool = [];
    const allBlankAnswers = [];
    targets.forEach(song => {
      const lines = parseLyricsLines(qz.store.items[song.song_id].text);
      lines.forEach((ln, idx) => {
        const blank = extractBlankTarget(ln);
        allBlankAnswers.push({ text: blank.answer, song_id: song.song_id });
        pool.push({
          song,
          section: ln.section,
          prevLine: idx > 0 ? lines[idx - 1].clean : '',
          nextLine: idx < lines.length - 1 ? lines[idx + 1].clean : '',
          fullLine: ln.clean,
          before: blank.before,
          answer: blank.answer,
          after: blank.after,
          isManual: blank.isManual
        });
      });
    });

    if (pool.length === 0) {
      showToast('出題できる歌詞行がありません');
      return;
    }

    // [[手動指定]] の行を優先しつつシャッフル
    const manualPool = shuffle(pool.filter(p => p.isManual));
    const autoPool = shuffle(pool.filter(p => !p.isManual));
    const ordered = [...manualPool, ...autoPool].slice(0, Math.min(qz.fillCount, pool.length));

    // 4択用のダミー選択肢生成
    const uniqAnswers = Array.from(new Set(allBlankAnswers.map(x => x.text)));
    ordered.forEach(q => {
      const dummies = shuffle(uniqAnswers.filter(a => a !== q.answer && normalizeForCompare(a) !== normalizeForCompare(q.answer))).slice(0, 3);
      q.choices = shuffle([q.answer, ...dummies]);
    });

    qz.fillSession = {
      questions: ordered,
      index: 0,
      score: 0,
      combo: 0,
      maxCombo: 0,
      correct: 0,
      answered: false,
      lastCorrect: false,
      lastInput: '',
      hintLevel: 0,
      mistakes: [],
      finished: false,
      isNewBest: false
    };
    qz.subTab = 'fill';
    refreshQuizView();
  }

  function answerFillChoice(choiceIdx) {
    const sess = qz.fillSession;
    if (!sess || sess.answered) return;
    const q = sess.questions[sess.index];
    const picked = q.choices[choiceIdx];
    finalizeFillAnswer(picked === q.answer, picked);
  }

  function answerFillTyping() {
    const sess = qz.fillSession;
    if (!sess || sess.answered) return;
    const q = sess.questions[sess.index];
    const input = (document.getElementById('qz-fill-input')?.value || '').trim();
    if (!input) { showToast('答えを入力してください'); return; }
    const ok = normalizeForCompare(input) === normalizeForCompare(q.answer);
    finalizeFillAnswer(ok, input);
  }

  function finalizeFillAnswer(isCorrect, userText) {
    const sess = qz.fillSession;
    const q = sess.questions[sess.index];
    sess.answered = true;
    sess.lastCorrect = isCorrect;
    sess.lastInput = userText;
    if (isCorrect) {
      sess.correct++;
      sess.combo++;
      if (sess.combo > sess.maxCombo) sess.maxCombo = sess.combo;
      const bonus = Math.max(0, 100 - sess.hintLevel * 30) + sess.combo * 20;
      sess.score += bonus;
    } else {
      sess.combo = 0;
      sess.mistakes.push(q);
    }
    refreshQuizView();
  }

  function acceptFillSelfCorrect() {
    const sess = qz.fillSession;
    if (!sess || !sess.answered || sess.lastCorrect) return;
    sess.lastCorrect = true;
    sess.correct++;
    sess.combo++;
    if (sess.combo > sess.maxCombo) sess.maxCombo = sess.combo;
    sess.score += 80;
    sess.mistakes.pop();
    showToast('ひらがな・表記揺れを正解扱いにしました！');
    refreshQuizView();
  }

  function nextFillQuestion() {
    const sess = qz.fillSession;
    if (!sess) return;
    if (sess.index + 1 >= sess.questions.length) {
      sess.finished = true;
      sess.isNewBest = recordBestScore(`fill_${qz.fillInputMode}`, sess.score, sess.questions.length, sess.correct);
    } else {
      sess.index++;
      sess.answered = false;
      sess.lastInput = '';
      sess.hintLevel = 0;
    }
    refreshQuizView();
  }

  /* ===== ② フラッシュカード ===== */
  function startFlashCards(songId) {
    const targetId = songId || qz.flashSongId || (getScopedLyricsSongs()[0] && getScopedLyricsSongs()[0].song_id);
    if (!targetId || !qz.store.items[targetId]) {
      showToast('先に歌詞を登録してください');
      qz.subTab = 'library';
      refreshQuizView();
      return;
    }
    qz.flashSongId = targetId;
    const song = getSongById(targetId);
    const lines = parseLyricsLines(qz.store.items[targetId].text);
    if (lines.length < 2) {
      showToast('フラッシュカードには2行以上の歌詞が必要です');
      return;
    }
    const cards = [];
    for (let i = 0; i < lines.length - 1; i++) {
      cards.push({
        id: i,
        section: lines[i + 1].section || lines[i].section,
        front: lines[i].clean,
        back: lines[i + 1].clean
      });
    }
    qz.flashSession = {
      song,
      allCards: cards,
      queue: cards.map((_, i) => i),
      knownSet: new Set(),
      reviewSet: new Set(),
      flipped: false,
      done: false
    };
    qz.subTab = 'flash';
    refreshQuizView();
  }

  function judgeFlashCard(known) {
    const sess = qz.flashSession;
    if (!sess || sess.queue.length === 0) return;
    const curIdx = sess.queue.shift();
    if (known) {
      sess.knownSet.add(curIdx);
      sess.reviewSet.delete(curIdx);
    } else {
      sess.reviewSet.add(curIdx);
      // 3枚後ろに戻して確実に覚え直す
      const insertPos = Math.min(sess.queue.length, 3);
      sess.queue.splice(insertPos, 0, curIdx);
    }
    sess.flipped = false;
    // マスター率更新
    const pct = Math.round((sess.knownSet.size / sess.allCards.length) * 100);
    qz.store.mastery[sess.song.song_id] = Math.max(qz.store.mastery[sess.song.song_id] || 0, pct);
    saveLocalStore();

    if (sess.queue.length === 0) sess.done = true;
    refreshQuizView();
  }

  /* ===== ③ 歌詞→曲名4択 ===== */
  function startSongPickQuiz() {
    const songs = getScopedLyricsSongs();
    if (songs.length < 2) {
      showToast('曲名当てクイズには2曲以上の歌詞登録が必要です（現在 ' + songs.length + '曲）');
      qz.subTab = 'library';
      refreshQuizView();
      return;
    }
    const allScoped = getScopedOriginalSongs();
    const pool = [];
    songs.forEach(song => {
      const lines = parseLyricsLines(qz.store.items[song.song_id].text);
      for (let i = 0; i < lines.length; i++) {
        const snippet = i + 1 < lines.length ? `${lines[i].clean}\n${lines[i + 1].clean}` : lines[i].clean;
        pool.push({ song, section: lines[i].section, snippet });
      }
    });
    const questions = shuffle(pool).slice(0, Math.min(qz.pickCount, pool.length)).map(item => {
      const others = shuffle(allScoped.filter(s => s.song_id !== item.song.song_id)).slice(0, 3);
      return {
        ...item,
        choices: shuffle([item.song, ...others])
      };
    });
    qz.pickSession = {
      questions,
      index: 0,
      score: 0,
      combo: 0,
      maxCombo: 0,
      correct: 0,
      answered: false,
      pickedId: null,
      startedAt: Date.now(),
      finished: false,
      isNewBest: false
    };
    qz.subTab = 'song_pick';
    refreshQuizView();
  }

  function answerSongPick(songId) {
    const sess = qz.pickSession;
    if (!sess || sess.answered) return;
    const q = sess.questions[sess.index];
    sess.answered = true;
    sess.pickedId = songId;
    if (songId === q.song.song_id) {
      sess.correct++;
      sess.combo++;
      if (sess.combo > sess.maxCombo) sess.maxCombo = sess.combo;
      const elapsedSec = (Date.now() - sess.startedAt) / 1000;
      const speedBonus = Math.max(0, Math.round((8 - elapsedSec) * 15));
      sess.score += 100 + speedBonus + sess.combo * 20;
    } else {
      sess.combo = 0;
    }
    refreshQuizView();
  }

  function nextSongPick() {
    const sess = qz.pickSession;
    if (!sess) return;
    if (sess.index + 1 >= sess.questions.length) {
      sess.finished = true;
      sess.isNewBest = recordBestScore('song_pick', sess.score, sess.questions.length, sess.correct);
    } else {
      sess.index++;
      sess.answered = false;
      sess.pickedId = null;
      sess.startedAt = Date.now();
    }
    refreshQuizView();
  }

  /* ===== ④ ハイブリッド・イントロドン ===== */
  async function startIntroQuiz() {
    stopAllAudio();
    const appSt = getAppState();
    let pool = getScopedOriginalSongs().filter(s => !(audioOverrides[s.song_id] && audioOverrides[s.song_id].type === 'exclude'));
    if (qz.introScope === 'fav' && appSt) {
      pool = pool.filter(s => appSt.favorites.songs.includes(s.song_id));
    } else if (qz.introScope === 'lyrics') {
      pool = pool.filter(s => qz.store.items[s.song_id] && qz.store.items[s.song_id].text.trim());
    } else if (qz.introScope === 'live' && typeof getSongLiveStats === 'function') {
      pool = pool.filter(s => getSongLiveStats(s.song_id).count > 0)
        .sort((a, b) => getSongLiveStats(b.song_id).count - getSongLiveStats(a.song_id).count)
        .slice(0, 22);
    }

    if (qz.introEngine === 'youtube') {
      pool = pool.filter(s => !!getSongYoutubeVideoId(s));
    } else {
      // 未配信が確定している曲（release_dateなし かつ キャッシュNONE かつ 手動設定なし）を優先除外
      pool = pool.filter(s => {
        const ovr = audioOverrides[s.song_id];
        if (ovr && ovr.type === 'apple' && ovr.url) return true;
        if (ovr && ovr.type === 'youtube') return !!getSongYoutubeVideoId(s);
        if (previewCache[s.song_id] === 'NONE') return !!getSongYoutubeVideoId(s);
        return true;
      });
    }

    if (pool.length < 4) {
      showToast('出題できる曲が4曲未満です。範囲を「全オリジナル曲」に変更してください');
      return;
    }

    showToast('音源を確認して問題を準備中...');
    const allScoped = getScopedOriginalSongs();
    const candidates = shuffle(pool);
    const questions = [];

    for (const song of candidates) {
      if (questions.length >= qz.introCount) break;
      const ovr = audioOverrides[song.song_id];
      const ytId = getSongYoutubeVideoId(song);
      let engine = (ovr && ovr.type === 'youtube') ? 'youtube' : qz.introEngine;
      let previewUrl = null;

      if (engine === 'apple') {
        previewUrl = await fetchApplePreviewUrl(song);
        if (!previewUrl) {
          // Apple未配信でもYouTube音源があれば自動フォールバック、無ければスキップ
          if (ytId) engine = 'youtube';
          else continue;
        }
      } else if (!ytId) {
        continue;
      }

      const others = shuffle(allScoped.filter(s => s.song_id !== song.song_id)).slice(0, 3);
      questions.push({
        song,
        engine,
        previewUrl,
        ytVideoId: ytId,
        choices: shuffle([song, ...others])
      });
    }

    if (questions.length === 0) {
      showToast('再生可能な音源が見つかりませんでした');
      return;
    }

    qz.introSession = {
      questions,
      index: 0,
      score: 0,
      combo: 0,
      maxCombo: 0,
      correct: 0,
      answered: false,
      pickedId: null,
      currentMaxSec: qz.introDuration,
      finished: false,
      isNewBest: false
    };
    qz.subTab = 'intro';
    if (questions.some(q => q.engine === 'youtube')) ensureYoutubeApi();
    refreshQuizView();
  }

  function answerIntro(songId) {
    const sess = qz.introSession;
    if (!sess || sess.answered) return;
    stopAllAudio();
    const q = sess.questions[sess.index];
    sess.answered = true;
    sess.pickedId = songId;
    if (songId === q.song.song_id) {
      sess.correct++;
      sess.combo++;
      if (sess.combo > sess.maxCombo) sess.maxCombo = sess.combo;
      const diffBonus = qz.introDuration <= 1 ? 200 : (qz.introDuration <= 3 ? 150 : 100);
      sess.score += diffBonus + sess.combo * 25;
    } else {
      sess.combo = 0;
    }
    refreshQuizView();
  }

  function nextIntroQuestion() {
    stopAllAudio();
    const sess = qz.introSession;
    if (!sess) return;
    if (sess.index + 1 >= sess.questions.length) {
      sess.finished = true;
      sess.isNewBest = recordBestScore(`intro_${qz.introEngine}_${qz.introDuration}s`, sess.score, sess.questions.length, sess.correct);
    } else {
      sess.index++;
      sess.answered = false;
      sess.pickedId = null;
      sess.currentMaxSec = qz.introDuration;
      const nxt = sess.questions[sess.index + 1];
      if (nxt && nxt.engine === 'apple' && !nxt.previewUrl) {
        fetchApplePreviewUrl(nxt.song).then(u => { nxt.previewUrl = u; });
      }
    }
    refreshQuizView();
  }

  /* ===== ⑤ 歌詞登録・編集モーダル（端末即時保存＋Googleドライブ同期） ===== */
  function openLyricsEditorModal(songId) {
    const song = getSongById(songId);
    if (!song) { showToast('楽曲が見つかりません'); return; }
    const existing = qz.store.items[songId] || { text: '', intro_start_sec: 0, memo: '' };
    const appSt = getAppState();
    const content = document.getElementById('center-modal-content');
    if (!content) return;

    content.innerHTML = `
      <div class="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="text-[10px] text-sky-400 font-bold">${escapeHtml(getArtistName(song.artist_id))}</div>
          <h2 class="text-sm font-bold truncate">歌詞登録・編集：${escapeHtml(song.title)}</h2>
        </div>
        <button onclick="closeCenterModal()" class="px-2.5 py-1 rounded bg-white/15 text-xs font-bold flex-shrink-0">閉じる</button>
      </div>
      <div class="p-4 overflow-y-auto space-y-3 flex-1 text-xs">
        <div class="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-[11px] text-slate-700 space-y-1 leading-relaxed">
          <div class="font-extrabold theme-text">クイズを面白くする入力コツ</div>
          <div>・<code>[Chorus]</code> や <code>[Verse 1]</code> のような見出し行は自動でパート名になります</div>
          <div>・特に覚えたい箇所を <code>[[譲れない旋律]]</code> のように二重カッコで囲むと、穴埋めクイズで優先出題されます！</div>
        </div>

        <div>
          <label class="text-[10px] font-bold text-slate-500 block mb-1">歌詞テキスト（改行で1フレーズずつ区切り）</label>
          <textarea id="qz-ed-text" rows="11" placeholder="[Intro]&#10;いざ何百回何千回&#10;全開で君を救うって救うって&#10;..." class="w-full p-2.5 border border-slate-200 rounded-xl text-xs bg-slate-50 focus:bg-white focus:outline-none leading-relaxed">${escapeHtml(existing.text || '')}</textarea>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-[10px] font-bold text-slate-500 block mb-1">YTイントロ開始秒（無音カット用）</label>
            <input id="qz-ed-intro" type="number" min="0" value="${existing.intro_start_sec || 0}" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs">
          </div>
          <div>
            <label class="text-[10px] font-bold text-slate-500 block mb-1">メモ（歌い方・ライブ演出等）</label>
            <input id="qz-ed-memo" value="${escapeHtml(existing.memo || '')}" placeholder="例: 1番と2番のBメロ注意" class="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs">
          </div>
        </div>

        <div class="pt-1 border-t border-slate-100 space-y-2">
          <div>
            <label class="text-[10px] font-bold text-slate-500 block mb-1">管理者PIN（Googleドライブへ同期する場合のみ入力）</label>
            <input id="qz-ed-pin" type="password" inputmode="numeric" value="${escapeHtml((appSt && appSt.adminPin) || '')}" oninput="if(typeof state!=='undefined') state.adminPin=this.value" placeholder="ドライブ保存時のみ4桁PIN" class="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs">
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button onclick="LyricsQuiz.saveEditor('${escapeJs(songId)}', false)" class="py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold">端末に保存（即反映）</button>
            <button id="qz-ed-cloud-btn" onclick="LyricsQuiz.saveEditor('${escapeJs(songId)}', true)" class="py-2.5 rounded-xl theme-bg text-white font-bold">☁ ドライブへ保存</button>
          </div>
          ${existing.text ? `<button onclick="LyricsQuiz.deleteLyrics('${escapeJs(songId)}')" class="w-full py-1.5 rounded-lg text-[11px] font-bold text-rose-600 hover:bg-rose-50">この曲の歌詞を削除</button>` : ''}
        </div>
      </div>
    `;
    showModal();
  }

  async function saveLyricsEditor(songId, toCloud) {
    const song = getSongById(songId);
    if (!song) return;
    const text = (document.getElementById('qz-ed-text')?.value || '').trim();
    const introStartSec = Number(document.getElementById('qz-ed-intro')?.value || 0);
    const memo = (document.getElementById('qz-ed-memo')?.value || '').trim();
    if (!text) { showToast('歌詞を入力してください'); return; }

    const rec = {
      song_id: songId,
      artist_id: song.artist_id,
      text,
      intro_start_sec: isNaN(introStartSec) ? 0 : introStartSec,
      memo,
      updated_at: new Date().toISOString().slice(0, 16).replace('T', ' ')
    };
    qz.store.items[songId] = rec;
    saveLocalStore();

    if (!toCloud) {
      closeCenterModal();
      showToast(`「${song.title}」の歌詞を端末へ保存しました`);
      refreshQuizView();
      return;
    }

    const pin = (document.getElementById('qz-ed-pin')?.value || '').trim();
    if (!pin) { showToast('ドライブ保存にはPINが必要です（端末には保存済み）'); return; }
    const btn = document.getElementById('qz-ed-cloud-btn');
    if (btn) { btn.disabled = true; btn.textContent = '同期中...'; }
    try {
      const res = await callGasPost({ action: 'saveSongLyrics', pin, songId, artistId: song.artist_id, text, introStartSec: rec.intro_start_sec, memo });
      if (res && res.ok) {
        if (res.data && res.data.items) qz.store.items = Object.assign({}, qz.store.items, res.data.items);
        saveLocalStore();
        closeCenterModal();
        showToast(`「${song.title}」をGoogleドライブへ保存しました`);
        refreshQuizView();
      } else {
        if (btn) { btn.disabled = false; btn.textContent = '☁ ドライブへ保存'; }
        showToast(res ? res.error : '保存エラー');
      }
    } catch (e) {
      if (btn) { btn.disabled = false; btn.textContent = '☁ ドライブへ保存'; }
      showToast('通信エラー: ' + e.message);
    }
  }

  async function deleteLyrics(songId) {
    if (!confirm('この曲の登録済み歌詞を削除しますか？')) return;
    delete qz.store.items[songId];
    saveLocalStore();
    const appSt = getAppState();
    const pin = (document.getElementById('qz-ed-pin')?.value || (appSt && appSt.adminPin) || '').trim();
    if (pin) {
      try { await callGasPost({ action: 'deleteSongLyrics', pin, songId }); } catch (e) {}
    }
    closeCenterModal();
    showToast('歌詞を削除しました');
    refreshQuizView();
  }

  /* ===== メインレンダリング ===== */
  function renderView() {
    const scopedAll = getScopedOriginalSongs();
    const scopedLyrics = getScopedLyricsSongs();

    return `
      <div id="quiz-root" class="space-y-3.5">
        <!-- サブナビ -->
        <div class="bg-white p-1 rounded-xl border border-slate-200 grid grid-cols-5 gap-1 text-[10px] sm:text-[11px] font-bold">
          ${[
            ['hub', 'ホーム'],
            ['fill', '穴埋め'],
            ['flash', '暗記カード'],
            ['intro', 'イントロ'],
            ['library', `歌詞(${scopedLyrics.length})`]
          ].map(([k, l]) => `
            <button type="button" onclick="LyricsQuiz.setSubTab('${k}')" class="py-2 rounded-lg transition ${qz.subTab === k || (k === 'hub' && qz.subTab === 'song_pick') ? 'theme-bg text-white' : 'text-slate-600 hover:bg-slate-50'}">${l}</button>
          `).join('')}
        </div>

        ${renderSubBody(scopedAll, scopedLyrics)}
      </div>
    `;
  }

  function renderSubBody(scopedAll, scopedLyrics) {
    if (qz.subTab === 'fill') return renderFillView(scopedLyrics);
    if (qz.subTab === 'flash') return renderFlashView(scopedLyrics);
    if (qz.subTab === 'song_pick') return renderSongPickView(scopedLyrics);
    if (qz.subTab === 'intro') return renderIntroView(scopedAll, scopedLyrics);
    if (qz.subTab === 'library') return renderLibraryView(scopedAll);
    return renderHubView(scopedAll, scopedLyrics);
  }

  /* ===== ハブ画面 ===== */
  function renderHubView(scopedAll, scopedLyrics) {
    const appSt = getAppState();
    const artKey = (appSt && appSt.activeArtistId) || 'ALL';
    const bestFill = qz.store.scores[`${artKey}::fill_choice`] || qz.store.scores[`${artKey}::fill_typing`];
    const bestPick = qz.store.scores[`${artKey}::song_pick`];
    const bestIntro = qz.store.scores[`${artKey}::intro_apple_5s`] || qz.store.scores[`${artKey}::intro_apple_3s`] || qz.store.scores[`${artKey}::intro_youtube_5s`];

    return `
      <section class="qz-card space-y-3">
        <div class="flex items-center justify-between gap-2">
          <div>
            <span class="qz-kicker block">LYRICS & MUSIC GAME</span>
            <h1 class="text-base font-extrabold text-slate-900">歌詞テスト ＆ イントロドン！</h1>
          </div>
          <button type="button" onclick="LyricsQuiz.syncCloud()" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-700">☁ ドライブ同期</button>
        </div>

        <div class="grid grid-cols-3 gap-2 text-center">
          <div class="qz-subcard py-2">
            <div class="text-[9px] font-bold text-slate-500">登録済み歌詞</div>
            <div class="text-lg font-extrabold theme-text mt-0.5">${scopedLyrics.length}<span class="text-[10px] text-slate-400">/${scopedAll.length}曲</span></div>
          </div>
          <div class="qz-subcard py-2">
            <div class="text-[9px] font-bold text-slate-500">穴埋め最高点</div>
            <div class="text-lg font-extrabold text-amber-600 mt-0.5">${bestFill ? bestFill.score : '-'}</div>
          </div>
          <div class="qz-subcard py-2">
            <div class="text-[9px] font-bold text-slate-500">イントロ最高</div>
            <div class="text-lg font-extrabold text-emerald-600 mt-0.5">${bestIntro ? bestIntro.score : '-'}</div>
          </div>
        </div>
      </section>

      <!-- 4つのゲームモードカード -->
      <section class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button type="button" onclick="LyricsQuiz.setSubTab('intro')" class="qz-card text-left hover:border-slate-400 space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-extrabold">歌詞登録不要・すぐ遊べる</span>
            <span class="text-xs font-bold theme-text">&gt;</span>
          </div>
          <div class="text-sm font-extrabold text-slate-900">🎧 イントロ / 曲当てドン！</div>
          <p class="text-[11px] text-slate-500 leading-relaxed">Apple公式30秒試聴（広告ゼロ爆速）＆ YouTube 0秒イントロの2方式で1秒〜10秒曲当て勝負！</p>
        </button>

        <button type="button" onclick="LyricsQuiz.setSubTab('fill')" class="qz-card text-left hover:border-slate-400 space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="px-2 py-0.5 rounded bg-sky-50 theme-text text-[10px] font-extrabold">4択 / 文字入力 切替</span>
            <span class="text-xs font-bold theme-text">&gt;</span>
          </div>
          <div class="text-sm font-extrabold text-slate-900">✍️ 歌詞穴埋めテスト</div>
          <p class="text-[11px] text-slate-500 leading-relaxed">自分で登録した正確な歌詞から出題！<code>[[ここ]]</code>指定で1番・2番の引っ掛け特訓もOK。</p>
        </button>

        <button type="button" onclick="LyricsQuiz.setSubTab('flash')" class="qz-card text-left hover:border-slate-400 space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="px-2 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-extrabold">苦手フレーズ反復</span>
            <span class="text-xs font-bold theme-text">&gt;</span>
          </div>
          <div class="text-sm font-extrabold text-slate-900">🃏 歌詞フラッシュカード</div>
          <p class="text-[11px] text-slate-500 leading-relaxed">前の行を見て次のフレーズを思い出す暗記カード。曖昧な行だけループ復習して100%制覇。</p>
        </button>

        <button type="button" onclick="LyricsQuiz.startSongPick()" class="qz-card text-left hover:border-slate-400 space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="px-2 py-0.5 rounded bg-rose-50 text-rose-600 text-[10px] font-extrabold">早押しボーナス${bestPick ? ` / 最高${bestPick.score}` : ''}</span>
            <span class="text-xs font-bold theme-text">&gt;</span>
          </div>
          <div class="text-sm font-extrabold text-slate-900">⚡ この歌詞どの曲？4択</div>
          <p class="text-[11px] text-slate-500 leading-relaxed">登録済み楽曲からワンフレーズを出題。スピード回答＆連続コンボで高スコアを狙おう。</p>
        </button>
      </section>

      <!-- まず歌詞を登録する導線 -->
      <section class="qz-card flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="text-xs font-extrabold text-slate-900">歌詞を追加してテストを増やす</div>
          <p class="text-[11px] text-slate-500 mt-0.5">優里でも他アーティストでも同じ仕組みで追加できます</p>
        </div>
        <button type="button" onclick="LyricsQuiz.setSubTab('library')" class="px-3.5 py-2 rounded-xl theme-bg text-white text-xs font-bold flex-shrink-0">歌詞を登録</button>
      </section>
    `;
  }

  /* ===== ① 穴埋めビュー ===== */
  function renderFillView(scopedLyrics) {
    const sess = qz.fillSession;
    if (!sess) {
      return `
        <section class="qz-card space-y-3.5">
          <div>
            <span class="qz-kicker block">FILL IN THE BLANK</span>
            <h2 class="text-sm font-extrabold text-slate-900">歌詞穴埋めテスト設定</h2>
          </div>
          ${scopedLyrics.length === 0 ? `
            <div class="qz-subcard text-center py-6 space-y-2.5">
              <div class="text-xs font-bold text-slate-700">まだ歌詞が登録されていません</div>
              <p class="text-[11px] text-slate-500">まずは『カーテンコール』など好きな1曲の歌詞を登録してみよう！</p>
              <button type="button" onclick="LyricsQuiz.setSubTab('library')" class="px-4 py-2 rounded-xl theme-bg text-white text-xs font-bold">歌詞登録へ進む</button>
            </div>
          ` : `
            <div class="space-y-3 text-xs">
              <div>
                <label class="text-[10px] font-bold text-slate-500 block mb-1">出題する曲</label>
                <select onchange="LyricsQuiz.setFillOpt('scope', this.value)" class="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold text-xs">
                  <option value="ALL" ${qz.fillScope === 'ALL' ? 'selected' : ''}>登録済みすべてミックス（${scopedLyrics.length}曲）</option>
                  ${scopedLyrics.map(s => `<option value="${s.song_id}" ${qz.fillScope === s.song_id ? 'selected' : ''}>${escapeHtml(s.title)}</option>`).join('')}
                </select>
              </div>
              <div class="space-y-1.5">
                <label class="text-[10px] font-bold text-slate-500 block">回答スタイル</label>
                <div class="grid grid-cols-2 gap-2">
                  <button type="button" onclick="LyricsQuiz.setFillOpt('mode','choice')" class="py-2 rounded-xl border text-xs font-bold ${qz.fillInputMode === 'choice' ? 'theme-bg text-white theme-border' : 'bg-white text-slate-700 border-slate-200'}">4択でサクサク</button>
                  <button type="button" onclick="LyricsQuiz.setFillOpt('mode','typing')" class="py-2 rounded-xl border text-xs font-bold ${qz.fillInputMode === 'typing' ? 'theme-bg text-white theme-border' : 'bg-white text-slate-700 border-slate-200'}">文字入力（ガチ）</button>
                </div>
              </div>
              <div class="space-y-1.5">
                <label class="text-[10px] font-bold text-slate-500 block">問題数</label>
                <div class="flex gap-1.5">
                  ${[5, 10, 20].map(n => `<button type="button" onclick="LyricsQuiz.setFillOpt('count', ${n})" class="qz-pill ${qz.fillCount === n ? 'active' : ''}">${n}問</button>`).join('')}
                </div>
              </div>
              <button type="button" onclick="LyricsQuiz.startFill()" class="w-full py-3 rounded-xl theme-bg text-white font-extrabold text-sm shadow-sm">テストスタート！</button>
            </div>
          `}
        </section>
      `;
    }

    if (sess.finished) {
      const pct = Math.round((sess.correct / sess.questions.length) * 100);
      const rank = getRank(pct);
      return `
        <section class="qz-card space-y-4 text-center">
          <div class="space-y-1">
            <span class="qz-kicker block">RESULT</span>
            <div class="inline-flex items-center justify-center w-16 h-16 rounded-2xl text-3xl font-black qz-rank-${rank} shadow-md">${rank}</div>
            <div class="text-2xl font-extrabold text-slate-900 pt-1">${sess.score.toLocaleString()}<span class="text-xs text-slate-400 ml-1">pts</span></div>
            ${sess.isNewBest ? `<span class="inline-block px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">🎉 NEW HIGH SCORE!</span>` : ''}
            <div class="text-xs font-bold text-slate-600">正解 ${sess.correct} / ${sess.questions.length}問（${pct}%） ・ 最大コンボ ${sess.maxCombo}</div>
          </div>

          ${sess.mistakes.length > 0 ? `
            <div class="text-left qz-subcard space-y-2">
              <div class="text-[11px] font-extrabold text-rose-600">復習ポイント（間違えたフレーズ ${sess.mistakes.length}件）</div>
              <div class="divide-y divide-slate-200 text-xs">
                ${sess.mistakes.map(m => `
                  <div class="py-2 space-y-0.5">
                    <div class="text-[10px] font-bold text-slate-400">${escapeHtml(m.song.title)} ${m.section ? `[${escapeHtml(m.section)}]` : ''}</div>
                    <div class="font-semibold text-slate-800">${escapeHtml(m.before)}<span class="px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 font-extrabold">${escapeHtml(m.answer)}</span>${escapeHtml(m.after)}</div>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : '<div class="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-extrabold">パーフェクト！全問正解です！</div>'}

          <div class="grid grid-cols-2 gap-2">
            <button type="button" onclick="LyricsQuiz.resetFill()" class="py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700">設定に戻る</button>
            <button type="button" onclick="LyricsQuiz.startFill()" class="py-2.5 rounded-xl theme-bg text-white text-xs font-bold">もう1回挑戦</button>
          </div>
        </section>
      `;
    }

    const q = sess.questions[sess.index];
    const hintText = sess.hintLevel > 0 ? `${q.answer.slice(0, sess.hintLevel)}${'〇'.repeat(Math.max(0, q.answer.length - sess.hintLevel))}（${q.answer.length}文字）` : '';

    return `
      <section class="qz-card space-y-3.5">
        <div class="flex items-center justify-between text-xs">
          <span class="font-extrabold text-slate-500">Q.${sess.index + 1} / ${sess.questions.length}</span>
          <div class="flex items-center gap-2">
            ${sess.combo >= 2 ? `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">🔥 ${sess.combo} COMBO</span>` : ''}
            <span class="font-extrabold theme-text">${sess.score} pts</span>
            <button type="button" onclick="LyricsQuiz.resetFill()" class="text-[10px] text-slate-400 font-bold">終了</button>
          </div>
        </div>

        <div class="qz-subcard space-y-2">
          <div class="flex items-center gap-2">
            <span class="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold">${escapeHtml(q.song.title)}</span>
            ${q.section ? `<span class="px-2 py-0.5 rounded bg-sky-100 theme-text text-[10px] font-bold">${escapeHtml(q.section)}</span>` : ''}
            ${q.isManual ? `<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-extrabold">★重点指定</span>` : ''}
          </div>
          ${q.prevLine ? `<div class="text-[11px] text-slate-400">${escapeHtml(q.prevLine)}</div>` : ''}
          <div class="text-sm sm:text-base font-extrabold text-slate-900 leading-loose">
            ${escapeHtml(q.before)}<span class="qz-blank ${sess.answered ? 'revealed' : ''}">${sess.answered ? escapeHtml(q.answer) : (hintText || '？？？')}</span>${escapeHtml(q.after)}
          </div>
          ${q.nextLine ? `<div class="text-[11px] text-slate-400">${escapeHtml(q.nextLine)}</div>` : ''}
        </div>

        ${qz.fillInputMode === 'choice' ? `
          <div class="space-y-2">
            ${q.choices.map((ch, idx) => {
              let cls = '';
              if (sess.answered) {
                if (ch === q.answer) cls = 'correct';
                else if (ch === sess.lastInput) cls = 'wrong';
              }
              return `
                <button type="button" ${sess.answered ? 'disabled' : ''} onclick="LyricsQuiz.answerFillChoice(${idx})" class="qz-choice ${cls}">
                  <span class="w-6 h-6 rounded-full bg-slate-100 text-slate-600 text-[11px] font-extrabold flex items-center justify-center flex-shrink-0">${idx + 1}</span>
                  <span>${escapeHtml(ch)}</span>
                </button>
              `;
            }).join('')}
          </div>
        ` : `
          <div class="space-y-2">
            ${!sess.answered ? `
              <div class="flex gap-1.5">
                <input id="qz-fill-input" type="text" autocomplete="off" onkeydown="if(event.key==='Enter') LyricsQuiz.answerFillTyping();" placeholder="空欄に入る言葉を入力..." class="flex-1 px-3 py-2.5 border border-slate-300 rounded-xl text-sm font-bold bg-white">
                <button type="button" onclick="LyricsQuiz.answerFillTyping()" class="px-4 py-2.5 rounded-xl theme-bg text-white text-xs font-extrabold">回答</button>
              </div>
              <div class="flex justify-between items-center text-[11px]">
                <button type="button" onclick="LyricsQuiz.fillHint()" class="text-amber-700 font-bold hover:underline">💡 1文字ヒントを見る</button>
                <button type="button" onclick="LyricsQuiz.giveUpFill()" class="text-slate-400 font-bold hover:underline">答えを見る</button>
              </div>
            ` : ''}
          </div>
        `}

        ${sess.answered ? `
          <div class="p-3 rounded-xl ${sess.lastCorrect ? 'bg-emerald-50 border border-emerald-200 text-emerald-900' : 'bg-rose-50 border border-rose-200 text-rose-900'} space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-extrabold">${sess.lastCorrect ? '⭕ 正解！ナイス記憶力！' : `❌ 正解は「${escapeHtml(q.answer)}」`}</span>
              ${!sess.lastCorrect && qz.fillInputMode === 'typing' && sess.lastInput ? `
                <button type="button" onclick="LyricsQuiz.acceptSelfCorrect()" class="px-2 py-1 rounded bg-white border border-rose-300 text-rose-700 text-[10px] font-bold">ひらがな等で正解扱いにする</button>
              ` : ''}
            </div>
            <button type="button" onclick="LyricsQuiz.nextFill()" class="w-full py-2.5 rounded-xl bg-slate-900 text-white text-xs font-extrabold">${sess.index + 1 >= sess.questions.length ? '結果を見る' : '次の問題へ &gt;'}</button>
          </div>
        ` : ''}
      </section>
    `;
  }

  /* ===== ② フラッシュカードビュー ===== */
  function renderFlashView(scopedLyrics) {
    if (scopedLyrics.length === 0) {
      return `
        <section class="qz-card text-center py-8 space-y-2.5">
          <div class="text-xs font-bold text-slate-700">暗記カードを使うには歌詞を1曲以上登録してください</div>
          <button type="button" onclick="LyricsQuiz.setSubTab('library')" class="px-4 py-2 rounded-xl theme-bg text-white text-xs font-bold">歌詞を登録する</button>
        </section>
      `;
    }
    const sess = qz.flashSession;
    const selSongId = (sess && sess.song.song_id) || qz.flashSongId || scopedLyrics[0].song_id;

    return `
      <section class="qz-card space-y-3">
        <div class="flex items-center gap-2">
          <select onchange="LyricsQuiz.startFlash(this.value)" class="flex-1 px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold text-xs">
            ${scopedLyrics.map(s => `<option value="${s.song_id}" ${selSongId === s.song_id ? 'selected' : ''}>${escapeHtml(s.title)}（暗記率 ${qz.store.mastery[s.song_id] || 0}%）</option>`).join('')}
          </select>
          <button type="button" onclick="LyricsQuiz.startFlash('${selSongId}')" class="px-3 py-2 rounded-xl theme-bg text-white text-xs font-bold flex-shrink-0">${sess ? '最初から' : '開始'}</button>
        </div>

        ${!sess ? `
          <div class="text-center py-6 space-y-2">
            <p class="text-xs text-slate-600">「前の行」を見て「次のフレーズ」を頭の中で歌い、カードをタップして答え合わせしよう！</p>
            <button type="button" onclick="LyricsQuiz.startFlash('${selSongId}')" class="px-5 py-2.5 rounded-xl theme-bg text-white text-xs font-extrabold">暗記カードをスタート</button>
          </div>
        ` : (sess.done ? `
          <div class="p-6 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-2.5">
            <div class="text-2xl">🎉</div>
            <div class="text-sm font-extrabold text-emerald-900">「${escapeHtml(sess.song.title)}」全${sess.allCards.length}フレーズ完走！</div>
            <p class="text-xs text-emerald-700">この曲の歌詞はもう完璧！そのまま穴埋めテストに挑戦してみよう。</p>
            <div class="grid grid-cols-2 gap-2 pt-2">
              <button type="button" onclick="LyricsQuiz.startFlash('${sess.song.song_id}')" class="py-2 rounded-xl bg-white border border-emerald-300 text-emerald-800 text-xs font-bold">もう1周する</button>
              <button type="button" onclick="LyricsQuiz.setFillOpt('scope','${sess.song.song_id}'); LyricsQuiz.startFill();" class="py-2 rounded-xl theme-bg text-white text-xs font-bold">この曲で穴埋め挑戦</button>
            </div>
          </div>
        ` : (() => {
          const card = sess.allCards[sess.queue[0]];
          const pct = Math.round((sess.knownSet.size / sess.allCards.length) * 100);
          return `
            <div class="space-y-2">
              <div class="flex justify-between text-[11px] font-bold text-slate-500">
                <span>覚えた: <strong class="theme-text">${sess.knownSet.size} / ${sess.allCards.length}</strong> (${pct}%)</span>
                <span>残り ${sess.queue.length}枚${sess.reviewSet.size > 0 ? `（復習${sess.reviewSet.size}）` : ''}</span>
              </div>
              <div class="h-2 rounded-full bg-slate-100 overflow-hidden"><div class="h-full theme-bg transition-all" style="width:${pct}%"></div></div>
            </div>

            <div class="qz-flip-wrap pt-1" onclick="LyricsQuiz.flipFlash()">
              <div class="qz-flip-card ${sess.flipped ? 'flipped' : ''}">
                <div class="qz-flip-face qz-flip-front space-y-2.5">
                  <span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold">${card.section ? escapeHtml(card.section) + ' ・ ' : ''}この次のフレーズは？</span>
                  <div class="text-base sm:text-lg font-extrabold text-slate-900 leading-relaxed">${escapeHtml(card.front)}</div>
                  <span class="text-[10px] font-bold theme-text pt-2">タップしてめくる ↻</span>
                </div>
                <div class="qz-flip-face qz-flip-back space-y-2.5">
                  <span class="px-2 py-0.5 rounded-full bg-white/15 text-sky-300 text-[10px] font-bold">NEXT LINE</span>
                  <div class="text-base sm:text-lg font-extrabold text-white leading-relaxed">${escapeHtml(card.back)}</div>
                  <span class="text-[10px] text-slate-400">前の行: ${escapeHtml(card.front)}</span>
                </div>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2.5 pt-1">
              <button type="button" onclick="LyricsQuiz.judgeFlash(false)" class="py-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-extrabold">🤔 まだあやしい（後で復習）</button>
              <button type="button" onclick="LyricsQuiz.judgeFlash(true)" class="py-3 rounded-xl bg-emerald-600 text-white text-xs font-extrabold">⭕ 完璧に覚えた！</button>
            </div>
          `;
        })())}
      </section>
    `;
  }

  /* ===== ③ 歌詞→曲名4択ビュー ===== */
  function renderSongPickView(scopedLyrics) {
    const sess = qz.pickSession;
    if (!sess) {
      return `<section class="qz-card text-center py-6"><button type="button" onclick="LyricsQuiz.startSongPick()" class="px-5 py-2.5 rounded-xl theme-bg text-white text-xs font-extrabold">この歌詞どの曲？スタート</button></section>`;
    }
    if (sess.finished) {
      const pct = Math.round((sess.correct / sess.questions.length) * 100);
      const rank = getRank(pct);
      return `
        <section class="qz-card text-center space-y-3.5">
          <span class="qz-kicker block">SONG PICK RESULT</span>
          <div class="inline-flex items-center justify-center w-16 h-16 rounded-2xl text-3xl font-black qz-rank-${rank}">${rank}</div>
          <div class="text-2xl font-extrabold text-slate-900">${sess.score.toLocaleString()} <span class="text-xs text-slate-400">pts</span></div>
          ${sess.isNewBest ? `<span class="inline-block px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">🎉 NEW HIGH SCORE!</span>` : ''}
          <div class="text-xs font-bold text-slate-600">正解 ${sess.correct} / ${sess.questions.length}問（${pct}%） ・ 最大コンボ ${sess.maxCombo}</div>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" onclick="LyricsQuiz.setSubTab('hub')" class="py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold">ホームへ</button>
            <button type="button" onclick="LyricsQuiz.startSongPick()" class="py-2.5 rounded-xl theme-bg text-white text-xs font-bold">もう1回</button>
          </div>
        </section>
      `;
    }
    const q = sess.questions[sess.index];
    return `
      <section class="qz-card space-y-3.5">
        <div class="flex items-center justify-between text-xs">
          <span class="font-extrabold text-slate-500">Q.${sess.index + 1} / ${sess.questions.length}</span>
          <div class="flex items-center gap-2">
            ${sess.combo >= 2 ? `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">🔥 ${sess.combo}</span>` : ''}
            <span class="font-extrabold theme-text">${sess.score} pts</span>
          </div>
        </div>
        <div class="qz-subcard space-y-1.5 text-center py-5">
          <span class="qz-kicker block">この歌詞はどの曲？</span>
          <div class="text-sm sm:text-base font-extrabold text-slate-900 whitespace-pre-line leading-relaxed pt-1">${escapeHtml(q.snippet)}</div>
        </div>
        <div class="space-y-2">
          ${q.choices.map((s, idx) => {
            let cls = '';
            if (sess.answered) {
              if (s.song_id === q.song.song_id) cls = 'correct';
              else if (s.song_id === sess.pickedId) cls = 'wrong';
            }
            return `
              <button type="button" ${sess.answered ? 'disabled' : ''} onclick="LyricsQuiz.answerSongPick('${s.song_id}')" class="qz-choice ${cls}">
                <span class="w-6 h-6 rounded-full bg-slate-100 text-slate-600 text-[11px] font-extrabold flex items-center justify-center flex-shrink-0">${idx + 1}</span>
                <span class="truncate">${escapeHtml(s.title)}</span>
              </button>
            `;
          }).join('')}
        </div>
        ${sess.answered ? `
          <button type="button" onclick="LyricsQuiz.nextSongPick()" class="w-full py-2.5 rounded-xl bg-slate-900 text-white text-xs font-extrabold">${sess.index + 1 >= sess.questions.length ? '結果を見る' : '次の問題へ &gt;'}</button>
        ` : ''}
      </section>
    `;
  }

  /* ===== ④ ハイブリッド・イントロドン ビュー ===== */
  function renderIntroView(scopedAll, scopedLyrics) {
    const sess = qz.introSession;
    if (!sess) {
      return `
        <section class="qz-card space-y-3.5">
          <div>
            <span class="qz-kicker block">AUDIO INTRO QUIZ</span>
            <h2 class="text-sm font-extrabold text-slate-900">🎧 イントロ / 曲当てドン！設定</h2>
          </div>

          <div class="space-y-1.5">
            <label class="text-[10px] font-bold text-slate-500 block">① 音源モード</label>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" onclick="LyricsQuiz.setIntroOpt('engine','apple')" class="p-2.5 rounded-xl border text-left transition ${qz.introEngine === 'apple' ? 'theme-bg text-white theme-border' : 'bg-white text-slate-700 border-slate-200'}">
                <div class="text-xs font-extrabold">爆速ドン！（推奨）</div>
                <div class="text-[10px] opacity-85 mt-0.5">Apple公式試聴・広告ゼロ</div>
              </button>
              <button type="button" onclick="LyricsQuiz.setIntroOpt('engine','youtube')" class="p-2.5 rounded-xl border text-left transition ${qz.introEngine === 'youtube' ? 'theme-bg text-white theme-border' : 'bg-white text-slate-700 border-slate-200'}">
                <div class="text-xs font-extrabold">0秒イントロ（YT）</div>
                <div class="text-[10px] opacity-85 mt-0.5">曲頭から再生・画面隠し</div>
              </button>
            </div>
          </div>

          <div class="space-y-1.5">
            <label class="text-[10px] font-bold text-slate-500 block">② 出題範囲</label>
            <div class="flex flex-wrap gap-1.5">
              ${[
                ['all', `全オリジナル(${scopedAll.length})`],
                ['live', 'ライブ定番曲'],
                ['fav', 'お気に入り'],
                ['lyrics', `歌詞登録済(${scopedLyrics.length})`]
              ].map(([k, l]) => `<button type="button" onclick="LyricsQuiz.setIntroOpt('scope','${k}')" class="qz-pill ${qz.introScope === k ? 'active' : ''}">${l}</button>`).join('')}
            </div>
          </div>

          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <label class="text-[10px] font-bold text-slate-500">③ 再生秒数（自由に調整OK・短いほど高得点）</label>
              <span class="text-xs font-extrabold theme-text">${qz.introDuration}秒</span>
            </div>
            <div class="flex flex-wrap gap-1.5">
              ${[
                [0.5, '0.5秒'],
                [1, '1秒'],
                [2, '2秒'],
                [3, '3秒'],
                [5, '5秒'],
                [10, '10秒'],
                [15, '15秒'],
                [30, '30秒(フル)']
              ].map(([sec, lbl]) => `<button type="button" onclick="LyricsQuiz.setIntroOpt('dur', ${sec})" class="qz-pill ${Number(qz.introDuration) === sec ? 'active' : ''}">${lbl}</button>`).join('')}
            </div>
            <input type="range" min="0.5" max="30" step="0.5" value="${qz.introDuration}" oninput="LyricsQuiz.setIntroOpt('dur', this.value)" class="w-full accent-[#005BAC]">
          </div>

          <div class="space-y-1.5">
            <label class="text-[10px] font-bold text-slate-500 block">④ 問題数</label>
            <div class="flex gap-1.5">
              ${[5, 10, 15, 20].map(n => `<button type="button" onclick="LyricsQuiz.setIntroOpt('count', ${n})" class="qz-pill ${qz.introCount === n ? 'active' : ''}">${n}問</button>`).join('')}
            </div>
          </div>

          <button type="button" onclick="LyricsQuiz.startIntro()" class="w-full py-3 rounded-xl theme-bg text-white font-extrabold text-sm shadow-sm">🎧 イントロクイズ開始（${qz.introDuration}秒）</button>
          <div class="text-right">
            <button type="button" onclick="LyricsQuiz.clearAudioCache()" class="text-[10px] text-slate-400 underline font-bold">音源キャッシュをリセットして再取得</button>
          </div>
        </section>
        `;
    }

    if (sess.finished) {
      const pct = Math.round((sess.correct / sess.questions.length) * 100);
      const rank = getRank(pct);
      return `
        <section class="qz-card text-center space-y-3.5">
          <span class="qz-kicker block">INTRO QUIZ RESULT</span>
          <div class="inline-flex items-center justify-center w-16 h-16 rounded-2xl text-3xl font-black qz-rank-${rank} shadow-md">${rank}</div>
          <div class="text-2xl font-extrabold text-slate-900">${sess.score.toLocaleString()} <span class="text-xs text-slate-400">pts</span></div>
          ${sess.isNewBest ? `<span class="inline-block px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">🎉 NEW HIGH SCORE!</span>` : ''}
          <div class="text-xs font-bold text-slate-600">正解 ${sess.correct} / ${sess.questions.length}問（${pct}%） ・ 最大コンボ ${sess.maxCombo}</div>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" onclick="LyricsQuiz.resetIntro()" class="py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold">設定へ戻る</button>
            <button type="button" onclick="LyricsQuiz.startIntro()" class="py-2.5 rounded-xl theme-bg text-white text-xs font-bold">もう1回挑戦</button>
          </div>
        </section>
      `;
    }

    const q = sess.questions[sess.index];
    return `
      <section class="qz-card space-y-4">
        <div class="flex items-center justify-between text-xs">
          <span class="font-extrabold text-slate-500">Q.${sess.index + 1} / ${sess.questions.length} <span class="text-[10px] font-normal">(${q.engine === 'apple' ? 'Apple試聴' : 'YT 0秒'})</span></span>
          <div class="flex items-center gap-2">
            ${sess.combo >= 2 ? `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">🔥 ${sess.combo}</span>` : ''}
            <span class="font-extrabold theme-text">${sess.score} pts</span>
            <button type="button" onclick="LyricsQuiz.resetIntro()" class="text-[10px] text-slate-400 font-bold">終了</button>
          </div>
        </div>

        <!-- 音声プレイヤー＆レコード盤 -->
        <div class="qz-subcard text-center space-y-3 py-4">
          ${sess.answered ? `
            <div class="flex items-center justify-center gap-3 text-left">
              ${typeof renderJacketHtml === 'function' ? renderJacketHtml(q.song, 'w-16 h-16') : ''}
              <div class="min-w-0">
                <div class="text-[10px] font-bold ${sess.pickedId === q.song.song_id ? 'text-emerald-600' : 'text-rose-600'}">${sess.pickedId === q.song.song_id ? '⭕ 正解！' : '❌ 残念！正解は…'}</div>
                <div class="text-sm font-extrabold text-slate-900 truncate">${escapeHtml(q.song.title)}</div>
                <div class="text-[10px] text-slate-500">${escapeHtml(q.song.album || '')}</div>
              </div>
            </div>
          ` : `
            <div id="qz-vinyl-disc" class="qz-vinyl ${qz.audioPlaying ? 'playing' : ''}"></div>
          `}

          <div class="max-w-xs mx-auto space-y-1">
            <div class="h-1.5 rounded-full bg-slate-200 overflow-hidden"><div id="qz-audio-progress" class="h-full theme-bg transition-all" style="width:0%"></div></div>
            <div id="qz-audio-status" class="text-[11px] font-bold text-slate-600">${sess.answered ? '答え合わせ中（続きも聴けます）' : '再生ボタンを押して聴いてみよう'}</div>
          </div>

          <div class="flex items-center justify-center gap-2 flex-wrap">
            ${!sess.answered ? `
              <button type="button" onclick="LyricsQuiz.playIntro(0, false)" class="px-5 py-2.5 rounded-full theme-bg text-white text-xs font-extrabold shadow-sm">▶ ${sess.currentMaxSec}秒 再生</button>
              <button type="button" onclick="LyricsQuiz.playIntro(3, false)" class="px-3 py-2 rounded-full border border-slate-300 bg-white text-slate-700 text-[11px] font-bold">+3秒</button>
              <button type="button" onclick="LyricsQuiz.stopAudio()" class="px-3 py-2 rounded-full border border-slate-200 bg-white text-slate-500 text-[11px] font-bold">■ 停止</button>
            ` : `
              <button type="button" onclick="LyricsQuiz.playIntro(0, true)" class="px-4 py-2 rounded-full border border-slate-300 bg-white text-slate-800 text-xs font-bold">♪ 答えの曲を聴く</button>
              <button type="button" onclick="LyricsQuiz.stopAudio()" class="px-3 py-2 rounded-full border border-slate-200 bg-white text-slate-500 text-xs font-bold">■ 停止</button>
              <button type="button" onclick="LyricsQuiz.openAudioFix('${escapeJs(q.song.song_id)}')" class="px-3 py-2 rounded-full border border-amber-300 bg-amber-50 text-amber-800 text-[11px] font-bold">音源が違う？修正</button>
            `}
          </div>

          ${!sess.answered ? `
            <div class="flex items-center justify-center gap-1 flex-wrap pt-1">
              <span class="text-[9px] font-bold text-slate-400 mr-1">秒数変更:</span>
              ${[0.5, 1, 2, 3, 5, 10, 20].map(sec => `
                <button type="button" onclick="LyricsQuiz.setIntroPlaySec(${sec})" class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${Number(sess.currentMaxSec) === sec ? 'theme-bg text-white theme-border' : 'bg-white text-slate-600 border-slate-200'}">${sec}s</button>
              `).join('')}
            </div>
          ` : ''}
        </div>

        <!-- 4択 -->
        <div class="space-y-2">
          ${q.choices.map((s, idx) => {
            let cls = '';
            if (sess.answered) {
              if (s.song_id === q.song.song_id) cls = 'correct';
              else if (s.song_id === sess.pickedId) cls = 'wrong';
            }
            return `
              <button type="button" ${sess.answered ? 'disabled' : ''} onclick="LyricsQuiz.answerIntro('${s.song_id}')" class="qz-choice ${cls}">
                <span class="w-6 h-6 rounded-full bg-slate-100 text-slate-600 text-[11px] font-extrabold flex items-center justify-center flex-shrink-0">${idx + 1}</span>
                <span class="truncate">${escapeHtml(s.title)}</span>
              </button>
            `;
          }).join('')}
        </div>

        ${sess.answered ? `
          <button type="button" onclick="LyricsQuiz.nextIntro()" class="w-full py-2.5 rounded-xl bg-slate-900 text-white text-xs font-extrabold">${sess.index + 1 >= sess.questions.length ? '結果を見る' : '次の曲へ &gt;'}</button>
        ` : `<div class="text-right"><button type="button" onclick="LyricsQuiz.answerIntro('__SKIP__')" class="text-[10px] text-slate-400 font-bold underline">音源が出ない / パスして答えを見る</button></div>`}
      </section>
    `;
  }

  /* ===== ⑤ 歌詞ライブラリ（登録・編集一覧） ===== */
  function renderLibraryView(scopedAll) {
    const q = (qz.libQuery || '').trim().toLowerCase();
    const list = scopedAll.filter(s => {
      const has = !!(qz.store.items[s.song_id] && qz.store.items[s.song_id].text.trim());
      if (qz.libFilter === 'has' && !has) return false;
      if (qz.libFilter === 'none' && has) return false;
      if (q && !s.title.toLowerCase().includes(q) && !(s.album || '').toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => {
      const ha = qz.store.items[a.song_id] ? 1 : 0;
      const hb = qz.store.items[b.song_id] ? 1 : 0;
      if (hb !== ha) return hb - ha;
      return (b.release_date || '').localeCompare(a.release_date || '');
    });

    return `
      <section class="qz-card space-y-3">
        <div class="flex items-center justify-between">
          <div>
            <span class="qz-kicker block">LYRICS LIBRARY</span>
            <h2 class="text-sm font-extrabold text-slate-900">歌詞の登録・管理（${scopedAll.length}曲）</h2>
          </div>
          <button type="button" onclick="LyricsQuiz.syncCloud()" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-700">☁ ドライブ同期</button>
        </div>

        <input type="search" value="${escapeHtml(qz.libQuery)}" onchange="LyricsQuiz.setLibQuery(this.value)" placeholder="曲名で検索（確定で絞り込み）" class="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 text-xs">
        <div class="flex gap-1.5">
          ${[['all', 'すべて'], ['has', '登録済み'], ['none', '未登録']].map(([k, l]) => `<button type="button" onclick="LyricsQuiz.setLibFilter('${k}')" class="qz-pill ${qz.libFilter === k ? 'active' : ''}">${l}</button>`).join('')}
        </div>

        <div class="divide-y divide-slate-100">
          ${list.map(s => {
            const item = qz.store.items[s.song_id];
            const has = !!(item && item.text.trim());
            const linesCount = has ? parseLyricsLines(item.text).length : 0;
            const mastery = qz.store.mastery[s.song_id] || 0;
            return `
              <div class="py-2.5 flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0">
                  ${typeof renderJacketHtml === 'function' ? renderJacketHtml(s, 'w-10 h-10') : ''}
                  <div class="min-w-0">
                    <div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(s.title)}</div>
                    <div class="text-[10px] text-slate-500">
                      ${has ? `<span class="text-emerald-700 font-bold">登録済 (${linesCount}行)</span> ・ 暗記 ${mastery}%` : '未登録'}
                    </div>
                  </div>
                </div>
                <div class="flex items-center gap-1 flex-shrink-0">
                  <button type="button" onclick="LyricsQuiz.openAudioFix('${escapeJs(s.song_id)}')" class="px-2 py-1 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-[10px] font-bold">音源</button>
                  ${has ? `<button type="button" onclick="LyricsQuiz.setFillOpt('scope','${s.song_id}'); LyricsQuiz.startFill();" class="px-2 py-1 rounded-lg bg-sky-50 theme-text text-[10px] font-bold">テスト</button>` : ''}
                  <button type="button" onclick="LyricsQuiz.openEditor('${s.song_id}')" class="px-2.5 py-1 rounded-lg ${has ? 'border border-slate-200 bg-white text-slate-700' : 'theme-bg text-white'} text-[10px] font-bold">${has ? '編集' : '＋ 登録'}</button>
                </div>
              </div>
            `;
          }).join('') || '<div class="py-6 text-center text-xs text-slate-400">該当する楽曲がありません</div>'}
        </div>
      </section>
    `;
  }

  function refreshQuizView() {
    const appSt = getAppState();
    if (appSt && appSt.activeTab === 'quiz' && typeof renderApp === 'function') {
      renderApp();
    }
  }

  /* ===== 外部公開API ===== */
  window.LyricsQuiz = {
    renderView,
    afterRender: () => {},
    openEditor: openLyricsEditorModal,
    saveEditor: saveLyricsEditor,
    deleteLyrics,
    syncCloud: () => syncLyricsFromCloud(false),
    setSubTab: t => { stopAllAudio(); qz.subTab = t; refreshQuizView(); },
    // 穴埋め
    setFillOpt: (k, v) => {
      if (k === 'scope') qz.fillScope = v;
      if (k === 'mode') qz.fillInputMode = v;
      if (k === 'count') qz.fillCount = Number(v);
      refreshQuizView();
    },
    startFill: startFillQuiz,
    resetFill: () => { qz.fillSession = null; refreshQuizView(); },
    answerFillChoice,
    answerFillTyping,
    acceptSelfCorrect: acceptFillSelfCorrect,
    fillHint: () => { if (qz.fillSession) { qz.fillSession.hintLevel++; refreshQuizView(); } },
    giveUpFill: () => { if (qz.fillSession) finalizeFillAnswer(false, ''); },
    nextFill: nextFillQuestion,
    // フラッシュカード
    startFlash: startFlashCards,
    flipFlash: () => { if (qz.flashSession) { qz.flashSession.flipped = !qz.flashSession.flipped; refreshQuizView(); } },
    judgeFlash: judgeFlashCard,
    // 曲名当て
    startSongPick: startSongPickQuiz,
    answerSongPick,
    nextSongPick,
    // イントロドン
    setIntroOpt: (k, v) => {
      if (k === 'engine') qz.introEngine = v;
      if (k === 'scope') qz.introScope = v;
      if (k === 'dur') qz.introDuration = Number(v);
      if (k === 'count') qz.introCount = Number(v);
      refreshQuizView();
    },
    setIntroPlaySec: sec => {
      qz.introDuration = Number(sec);
      if (qz.introSession) qz.introSession.currentMaxSec = Number(sec);
      refreshQuizView();
      playCurrentIntro(0, false);
    },
    startIntro: startIntroQuiz,
    resetIntro: () => { stopAllAudio(); qz.introSession = null; refreshQuizView(); },
    playIntro: playCurrentIntro,
    stopAudio: stopAllAudio,
    answerIntro,
    nextIntro: nextIntroQuestion,
    clearAudioCache: () => {
      Object.keys(previewCache).forEach(k => delete previewCache[k]);
      localStorage.removeItem(LS_PREVIEW_KEY);
      showToast('音源キャッシュをリセットしました（次回から高精度で再取得）');
    },
    openAudioFix: async songId => {
      stopAllAudio();
      const song = getSongById(songId);
      if (!song) return;
      const content = document.getElementById('center-modal-content');
      if (!content) return;
      content.innerHTML = `
        <div class="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
          <h2 class="text-sm font-bold truncate">音源を修正：${escapeHtml(song.title)}</h2>
          <button onclick="LyricsQuiz.stopAudio(); closeCenterModal();" class="px-2.5 py-1 rounded bg-white/15 text-xs font-bold">閉じる</button>
        </div>
        <div class="p-4 space-y-3 text-xs overflow-y-auto flex-1">
          <div class="grid grid-cols-2 gap-2">
            <button onclick="LyricsQuiz.applyAudioOverride('${escapeJs(songId)}','youtube','')" class="py-2 rounded-xl border border-sky-200 bg-sky-50 theme-text font-bold">YouTube音源に切替</button>
            <button onclick="LyricsQuiz.applyAudioOverride('${escapeJs(songId)}','exclude','')" class="py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-600 font-bold">出題から除外する</button>
          </div>
          <div class="text-[11px] font-bold text-slate-600">Apple Music 試聴候補から正しい曲を選ぶ：</div>
          <div class="flex gap-1.5">
            <input id="qz-fix-q" value="${escapeHtml(getArtistName(song.artist_id) + ' ' + song.title)}" placeholder="検索ワードを変更（例: ざらめ Heart beat）" class="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs">
            <button type="button" onclick="LyricsQuiz.searchAudioFix('${escapeJs(songId)}')" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-bold">再検索</button>
          </div>
          <div id="qz-fix-list" class="space-y-1.5 text-slate-500">候補を検索中...</div>
        </div>
      `;
      showModal();
      window.LyricsQuiz.searchAudioFix(songId);
    },
    searchAudioFix: async songId => {
      const box = document.getElementById('qz-fix-list');
      const qVal = (document.getElementById('qz-fix-q')?.value || '').trim();
      if (!box || !qVal) return;
      box.innerHTML = '候補を検索中...';
      let list = [];
      try {
        const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(qVal)}&country=jp&entity=song&limit=10`);
        if (res.ok) {
          const json = await res.json();
          list = (json.results || []).filter(r => r.previewUrl);
        }
      } catch (e) {}
      if (list.length === 0) {
        box.innerHTML = '<div class="p-3 rounded-lg bg-slate-50 text-center">候補が見つかりません。検索ワードを変えるか「YouTube音源に切替」を選んでください。</div>';
        return;
      }
      box.innerHTML = list.map(c => `
        <div class="p-2.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <div class="min-w-0 flex-1">
            <div class="font-bold text-slate-900 truncate">${escapeHtml(c.trackName)}</div>
            <div class="text-[10px] text-slate-500 truncate">${escapeHtml(c.artistName)} ・ ${escapeHtml(c.collectionName || '')}</div>
          </div>
          <div class="flex items-center gap-1 flex-shrink-0">
            <button type="button" onclick="LyricsQuiz.testAudioUrl('${escapeJs(c.previewUrl)}')" class="px-2 py-1 rounded bg-white border border-slate-300 text-[10px] font-bold">▶ 試聴</button>
            <button type="button" onclick="LyricsQuiz.applyAudioOverride('${escapeJs(songId)}','apple','${escapeJs(c.previewUrl)}')" class="px-2 py-1 rounded theme-bg text-white text-[10px] font-bold">決定</button>
          </div>
        </div>
      `).join('');
    },
    testAudioUrl: url => {
      stopAllAudio();
      if (!qz.audioEl) qz.audioEl = new Audio();
      qz.audioEl.src = url;
      qz.audioEl.play().catch(() => showToast('再生できませんでした'));
    },
    applyAudioOverride: (songId, type, url) => {
      stopAllAudio();
      if (type === 'clear') delete audioOverrides[songId];
      else audioOverrides[songId] = { type, url: url || null };
      saveAudioOverrides();
      if (type === 'apple' && url) {
        previewCache[songId] = url;
        localStorage.setItem(LS_PREVIEW_KEY, JSON.stringify(previewCache));
      }
      closeCenterModal();
      showToast(type === 'exclude' ? 'この曲をイントロ出題から除外しました' : (type === 'youtube' ? 'YouTube音源に切り替えました' : '正しい試聴音源を保存しました'));
    },
    // ライブラリ
    setLibQuery: v => { qz.libQuery = v; refreshQuizView(); },
    setLibFilter: v => { qz.libFilter = v; refreshQuizView(); }
  };

  window.addEventListener('DOMContentLoaded', () => syncLyricsFromCloud(true));
})();
