/**
 * MUSIC ARCHIVE - 裏側API専用 GAS Backend (Schema v2.4 / 安全化・個別編集・バックアップ対応)
 */
const DATA_FILENAME = 'music_archive_master_v24.json';
const BACKUP_FILENAME = 'music_archive_master_v24_backup.json';
const STATS_FILENAME = 'music_archive_stats_v1.json';
const PRED_FILENAME = 'music_archive_predictions_v1.json';
const ADMIN_PIN = '1234'; // 管理画面用PIN（現在設定中の番号に合わせてください）

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getFileByName_(name) {
  const files = DriveApp.getFilesByName(name);
  return files.hasNext() ? files.next() : null;
}

function getMasterFile_() {
  return getFileByName_(DATA_FILENAME);
}

function backupCurrentMaster_(file) {
  if (!file) return;
  try {
    const currentText = file.getBlob().getDataAsString('UTF-8');
    const bak = getFileByName_(BACKUP_FILENAME);
    if (bak) {
      bak.setContent(currentText);
    } else {
      DriveApp.createFile(BACKUP_FILENAME, currentText, MimeType.PLAIN_TEXT);
    }
  } catch (e) {
    // バックアップ失敗でも本処理は継続
  }
}

function saveMasterData_(data, skipBackup) {
  data.updated_at = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm');
  const jsonStr = JSON.stringify(data);
  const file = getMasterFile_();
  if (file) {
    if (!skipBackup) backupCurrentMaster_(file);
    file.setContent(jsonStr);
  } else {
    DriveApp.createFile(DATA_FILENAME, jsonStr, MimeType.PLAIN_TEXT);
  }
  return data;
}

/**
 * GET: マスターデータの読み込み
 */
function doGet(e) {
  try {
    const reqType = (e && e.parameter && e.parameter.type) ? String(e.parameter.type) : 'master';
    if (reqType === 'stats') {
      return jsonResponse_({ ok: true, data: loadAuxJson_(STATS_FILENAME, { profiles: {}, history: {}, custom_aliases: {} }) });
    }
    if (reqType === 'predictions') {
      return jsonResponse_({ ok: true, data: loadAuxJson_(PRED_FILENAME, { items: [] }) });
    }
    const file = getMasterFile_();
    if (!file) {
      return jsonResponse_({ ok: true, exists: false, data: null });
    }
    const text = file.getBlob().getDataAsString('UTF-8');
    return jsonResponse_({ ok: true, exists: true, data: JSON.parse(text) });
  } catch (e) {
    return jsonResponse_({ ok: false, error: '読み込みエラー: ' + e.message });
  }
}

/**
 * POST: 初期化・JSON合体・画像変更・個別編集・削除・バックアップ復元
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const req = JSON.parse(e.postData.contents);
    const action = req.action;

    // 1. 初回起動時の自動初期化
    if (action === 'init') {
      const existing = getMasterFile_();
      if (existing) {
        return jsonResponse_({ ok: true, data: JSON.parse(existing.getBlob().getDataAsString('UTF-8')) });
      }
      const saved = saveMasterData_(req.initialData, true);
      return jsonResponse_({ ok: true, data: saved });
    }

    // 以下はPIN認証必須
    if (String(req.pin) !== String(ADMIN_PIN)) {
      return jsonResponse_({ ok: false, error: 'PINコードが正しくありません。' });
    }

    // バックアップからの復元（マスター破損時でも戻せるようマスター読込より前に配置）
    if (action === 'restoreBackup') {
      const bak = getFileByName_(BACKUP_FILENAME);
      if (!bak) {
        return jsonResponse_({ ok: false, error: 'バックアップファイルが見つかりません。' });
      }
      const bakData = JSON.parse(bak.getBlob().getDataAsString('UTF-8'));
      const saved = saveMasterData_(bakData, true);
      return jsonResponse_({ ok: true, data: saved });
    }

    const file = getMasterFile_();
    if (!file) {
      return jsonResponse_({ ok: false, error: 'マスターデータが見つかりません。' });
    }
    const db = JSON.parse(file.getBlob().getDataAsString('UTF-8'));
    db.artists = db.artists || [];
    db.songs = db.songs || [];
    db.lives = db.lives || [];
    db.awards = db.awards || [];
    db.media_appearances = db.media_appearances || [];
    db.youtube_videos = db.youtube_videos || [];

    // 2. 統一JSON（v2.4）の合体保存
    if (action === 'applyJsonUpdate') {
      const cleaned = String(req.rawJsonText || '').replace(/```json/gi, '').replace(/```/g, '').trim();
      const payload = JSON.parse(cleaned);
      const summary = [];

      if (payload.mode === 'init_artist') {
        const defaultArtistId = (payload.artist && payload.artist.artist_id) ? payload.artist.artist_id : null;
        if (payload.artist && payload.artist.artist_id) {
          const idx = db.artists.findIndex(a => a.artist_id === payload.artist.artist_id);
          if (idx >= 0) {
            const prev = db.artists[idx];
            db.artists[idx] = assignDefined_(prev, payload.artist);
            if (Array.isArray(payload.artist.timeline) && payload.artist.timeline.length > 0) {
              db.artists[idx].timeline = mergeUniqueByKey_(prev.timeline || [], payload.artist.timeline, t => t.date + '_' + t.text);
            }
            if (Array.isArray(payload.artist.official_links) && payload.artist.official_links.length > 0) {
              db.artists[idx].official_links = mergeUniqueByKey_(prev.official_links || [], payload.artist.official_links, l => l.url);
            }
            summary.push('アーティスト更新: ' + db.artists[idx].name);
          } else {
            db.artists.push(payload.artist);
            summary.push('新規アーティスト追加: ' + payload.artist.name);
          }
        }
        if (Array.isArray(payload.songs) && payload.songs.length > 0) {
          const items = ensureArtistId_(payload.songs, defaultArtistId);
          summary.push('楽曲: ' + upsertArray_(db.songs, items, 'song_id') + '曲');
        }
        if (Array.isArray(payload.lives) && payload.lives.length > 0) {
          const items = ensureArtistId_(payload.lives, defaultArtistId);
          summary.push('ライブ: ' + upsertArray_(db.lives, items, 'event_id') + '公演');
        }
        if (Array.isArray(payload.awards) && payload.awards.length > 0) {
          const items = ensureArtistId_(payload.awards, defaultArtistId);
          db.awards = mergeUniqueByKey_(db.awards, items, a => a.artist_id + '_' + a.ym + '_' + a.name);
          summary.push('アワード: ' + items.length + '件');
        }
        if (Array.isArray(payload.media_appearances) && payload.media_appearances.length > 0) {
          const items = ensureArtistId_(payload.media_appearances, defaultArtistId);
          db.media_appearances = mergeUniqueByKey_(db.media_appearances, items, m => m.artist_id + '_' + m.date + '_' + m.program);
          summary.push('TV・CM: ' + items.length + '件');
        }
        if (Array.isArray(payload.youtube_videos) && payload.youtube_videos.length > 0) {
          const items = ensureArtistId_(payload.youtube_videos, defaultArtistId);
          summary.push('動画: ' + upsertArray_(db.youtube_videos, items, 'video_id') + '本');
        }

      } else if (payload.mode === 'patch_update') {
        if (Array.isArray(payload.artist_updates)) {
          payload.artist_updates.forEach(upd => {
            const target = db.artists.find(a => a.artist_id === upd.artist_id);
            if (target) {
              if (upd.image_yt_id !== null && upd.image_yt_id !== undefined) target.image_yt_id = upd.image_yt_id;
              if (upd.image_url !== null && upd.image_url !== undefined) target.image_url = upd.image_url;
              if (upd.tagline !== null && upd.tagline !== undefined) target.tagline = upd.tagline;
              summary.push('アーティスト更新: ' + target.name);
            }
          });
        }
        if (Array.isArray(payload.new_songs) && payload.new_songs.length > 0) {
          summary.push('新曲: ' + upsertArray_(db.songs, payload.new_songs, 'song_id') + '曲');
        }
        if (Array.isArray(payload.song_patches) && payload.song_patches.length > 0) {
          let patched = 0;
          payload.song_patches.forEach(p => {
            const song = db.songs.find(s => s.song_id === p.song_id);
            if (!song) return;
            if (p.album) song.album = p.album;
            if (p.cover_url !== null && p.cover_url !== undefined) song.cover_url = p.cover_url;
            if (p.metrics) {
              song.metrics = song.metrics || {};
              ['bb_streams_oku', 'spotify_streams', 'yt_mv_views', 'yt_tft_views'].forEach(k => {
                if (p.metrics[k] !== null && p.metrics[k] !== undefined) song.metrics[k] = p.metrics[k];
              });
            }
            if (p.update_links) {
              song.links = song.links || {};
              ['yt_mv', 'yt_audio', 'yt_tft', 'spotify', 'ytm'].forEach(k => {
                if (p.update_links[k] !== null && p.update_links[k] !== undefined) song.links[k] = p.update_links[k];
              });
            }
            if (Array.isArray(p.add_yt_lives) && p.add_yt_lives.length > 0) {
              song.links = song.links || {};
              song.links.yt_lives = mergeUniqueByKey_(song.links.yt_lives || [], p.add_yt_lives, x => x.url);
            }
            if (Array.isArray(p.add_records) && p.add_records.length > 0) {
              song.records = Array.from(new Set([...(song.records || []), ...p.add_records]));
            }
            if (Array.isArray(p.add_tieup) && p.add_tieup.length > 0) {
              const cur = Array.isArray(song.tieup) ? song.tieup : (song.tieup ? [{ category: 'その他', work_title: song.tieup, role: '', year: null }] : []);
              song.tieup = mergeUniqueByKey_(cur, p.add_tieup, x => x.work_title + '_' + x.role);
            }
            patched++;
          });
          summary.push('曲パッチ: ' + patched + '曲');
        }
        if (Array.isArray(payload.lives) && payload.lives.length > 0) summary.push('ライブ: ' + upsertArray_(db.lives, payload.lives, 'event_id') + '公演');
        if (Array.isArray(payload.awards) && payload.awards.length > 0) {
          db.awards = mergeUniqueByKey_(db.awards, payload.awards, a => a.artist_id + '_' + a.ym + '_' + a.name);
          summary.push('アワード: ' + payload.awards.length + '件');
        }
        if (Array.isArray(payload.media_appearances) && payload.media_appearances.length > 0) {
          db.media_appearances = mergeUniqueByKey_(db.media_appearances, payload.media_appearances, m => m.artist_id + '_' + m.date + '_' + m.program);
          summary.push('TV・CM: ' + payload.media_appearances.length + '件');
        }
        if (Array.isArray(payload.youtube_videos) && payload.youtube_videos.length > 0) summary.push('動画: ' + upsertArray_(db.youtube_videos, payload.youtube_videos, 'video_id') + '本');
        if (Array.isArray(payload.add_timeline) && payload.add_timeline.length > 0) {
          payload.add_timeline.forEach(item => {
            const art = db.artists.find(a => a.artist_id === item.artist_id);
            if (art) art.timeline = mergeUniqueByKey_([item], art.timeline || [], t => t.date + '_' + t.text);
          });
          summary.push('お知らせ: ' + payload.add_timeline.length + '件');
        }
      } else {
        return jsonResponse_({ ok: false, error: '未対応のmodeです。' });
      }
      autoLinkSongIds_(db);
      const saved = saveMasterData_(db);
      return jsonResponse_({ ok: true, summary: summary.join(' / ') || '更新なし', data: saved });
    }

    // 3. 画像クイック更新
    if (action === 'updateQuickImage') {
      if (req.targetType === 'artist') {
        const art = db.artists.find(a => a.artist_id === req.targetId);
        if (!art) return jsonResponse_({ ok: false, error: 'アーティストが見つかりません。' });
        art.image_url = req.imageUrl || null;
        art.image_yt_id = req.ytId || art.image_yt_id || null;
      } else if (req.targetType === 'song') {
        const song = db.songs.find(s => s.song_id === req.targetId);
        if (!song) return jsonResponse_({ ok: false, error: '楽曲が見つかりません。' });
        song.cover_url = req.imageUrl || null;
      }
      const saved = saveMasterData_(db);
      return jsonResponse_({ ok: true, data: saved });
    }

    // 4. 個別クイック編集
    if (action === 'updateRecord') {
      const t = req.targetType;
      const key = req.origKey;
      const rec = req.record;
      if (!rec || typeof rec !== 'object') {
        return jsonResponse_({ ok: false, error: '更新データが不正です。' });
      }
      if (t === 'song') {
        const idx = db.songs.findIndex(s => s.song_id === key);
        if (idx < 0) return jsonResponse_({ ok: false, error: '対象楽曲が見つかりません。' });
        db.songs[idx] = Object.assign({}, db.songs[idx], rec);
      } else if (t === 'live') {
        const idx = db.lives.findIndex(l => l.event_id === key);
        if (idx < 0) return jsonResponse_({ ok: false, error: '対象ライブが見つかりません。' });
        db.lives[idx] = Object.assign({}, db.lives[idx], rec);
      } else if (t === 'artist') {
        const idx = db.artists.findIndex(a => a.artist_id === key);
        if (idx < 0) return jsonResponse_({ ok: false, error: '対象アーティストが見つかりません。' });
        db.artists[idx] = Object.assign({}, db.artists[idx], rec);
      } else if (t === 'award') {
        const idx = db.awards.findIndex(a => (a.artist_id + '_' + a.ym + '_' + a.name) === key);
        if (idx < 0) return jsonResponse_({ ok: false, error: '対象アワードが見つかりません。' });
        db.awards[idx] = Object.assign({}, db.awards[idx], rec);
      } else if (t === 'media') {
        const idx = db.media_appearances.findIndex(m => (m.artist_id + '_' + m.date + '_' + m.program) === key);
        if (idx < 0) return jsonResponse_({ ok: false, error: '対象TV・CMデータが見つかりません。' });
        db.media_appearances[idx] = Object.assign({}, db.media_appearances[idx], rec);
      } else if (t === 'youtube') {
        const idx = db.youtube_videos.findIndex(v => v.video_id === key);
        if (idx < 0) return jsonResponse_({ ok: false, error: '対象動画が見つかりません。' });
        db.youtube_videos[idx] = Object.assign({}, db.youtube_videos[idx], rec);
      } else {
        return jsonResponse_({ ok: false, error: '未対応の編集対象です。' });
      }
      autoLinkSongIds_(db);
      const saved = saveMasterData_(db);
      return jsonResponse_({ ok: true, data: saved });
    }

    // 5. 重複・不要レコード削除
    if (action === 'deleteRecord') {
      const t = req.targetType, id = req.targetId;
      if (t === 'artist') {
        db.artists = db.artists.filter(a => a.artist_id !== id);
        db.songs = db.songs.filter(s => s.artist_id !== id);
        db.lives = db.lives.filter(l => l.artist_id !== id);
        db.awards = db.awards.filter(a => a.artist_id !== id);
        db.media_appearances = db.media_appearances.filter(m => m.artist_id !== id);
        db.youtube_videos = db.youtube_videos.filter(v => v.artist_id !== id);
      } else if (t === 'song') {
        db.songs = db.songs.filter(s => s.song_id !== id);
      } else if (t === 'live') {
        db.lives = db.lives.filter(l => l.event_id !== id);
      } else if (t === 'youtube') {
        db.youtube_videos = db.youtube_videos.filter(v => v.video_id !== id);
      } else if (t === 'award') {
        db.awards = db.awards.filter(a => (a.artist_id + '_' + a.ym + '_' + a.name) !== id);
      } else if (t === 'media') {
        db.media_appearances = db.media_appearances.filter(m => (m.artist_id + '_' + m.date + '_' + m.program) !== id);
      }
      const saved = saveMasterData_(db);
      return jsonResponse_({ ok: true, data: saved });
    }

    // 6. かんたん新規アーティスト作成（重複上書き防止・別名対応）
    if (action === 'createArtistQuick') {
      const art = req.artist;
      if (!art || !art.artist_id || !art.name) {
        return jsonResponse_({ ok: false, error: 'artist_id とアーティスト名は必須です。' });
      }
      const idx = db.artists.findIndex(a => a.artist_id === art.artist_id);
      if (idx >= 0 && !req.allowOverwrite) {
        return jsonResponse_({ ok: false, error: '同じ artist_id（' + art.artist_id + '）が既に存在します。上書きする場合は許可チェックを入れてください。' });
      }
      const newObj = {
        artist_id: art.artist_id,
        name: art.name,
        short_name: art.short_name || art.name,
        theme_color: art.theme_color || '#005BAC',
        image_yt_id: art.image_yt_id || null,
        image_url: art.image_url || null,
        tagline: art.tagline || '',
        aliases: Array.isArray(art.aliases) ? art.aliases : [],
        timeline: idx >= 0 ? (db.artists[idx].timeline || []) : [],
        official_links: idx >= 0 ? (db.artists[idx].official_links || []) : []
      };
      if (idx >= 0) db.artists[idx] = assignDefined_(db.artists[idx], newObj);
      else db.artists.push(newObj);
      const saved = saveMasterData_(db);
      return jsonResponse_({ ok: true, data: saved });
    }

    // 7. 未登録YouTube動画の一括登録（MY STATS連携）
    if (action === 'addYoutubeVideosBatch') {
      const vids = Array.isArray(req.videos) ? req.videos : [];
      if (vids.length === 0) return jsonResponse_({ ok: false, error: '登録する動画がありません。' });
      const count = upsertArray_(db.youtube_videos, vids, 'video_id');
      autoLinkSongIds_(db);
      const saved = saveMasterData_(db);
      return jsonResponse_({ ok: true, count: count, data: saved });
    }

    // 8. MY STATS クラウド保存（プロファイル上書き・ロールバック履歴自動保存）
    if (action === 'saveUserStats') {
      const name = String(req.profileName || '').trim();
      if (!name || !req.profileData) return jsonResponse_({ ok: false, error: 'プロファイル名とデータが必要です。' });
      const store = loadAuxJson_(STATS_FILENAME, { profiles: {}, history: {}, custom_aliases: {} });
      store.profiles = store.profiles || {};
      store.history = store.history || {};
      if (store.profiles[name]) {
        store.history[name] = store.history[name] || [];
        store.history[name].unshift({
          saved_at: store.profiles[name].updated_at || Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm'),
          data: store.profiles[name]
        });
        store.history[name] = store.history[name].slice(0, 5);
      }
      const pData = req.profileData;
      pData.updated_at = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm');
      store.profiles[name] = pData;
      if (req.customAliases && typeof req.customAliases === 'object') {
        store.custom_aliases = req.customAliases;
      }
      saveAuxJson_(STATS_FILENAME, store);
      return jsonResponse_({ ok: true, data: store });
    }

    // 9. MY STATS 削除（プロファイル単位 or 特定アーティスト単位）
    if (action === 'deleteUserStats') {
      const name = String(req.profileName || '').trim();
      const targetArtistId = req.artistId || null;
      const store = loadAuxJson_(STATS_FILENAME, { profiles: {}, history: {}, custom_aliases: {} });
      if (!store.profiles || !store.profiles[name]) {
        return jsonResponse_({ ok: false, error: '指定プロファイルが見つかりません。' });
      }
      if (targetArtistId) {
        const p = store.profiles[name];
        if (p.events && Array.isArray(p.events)) {
          p.events = p.events.filter(ev => !(ev.aids || []).includes(targetArtistId) || (ev.aids || []).length > 1);
          p.events.forEach(ev => { if (Array.isArray(ev.aids)) ev.aids = ev.aids.filter(id => id !== targetArtistId); });
        }
        p.updated_at = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm');
      } else {
        delete store.profiles[name];
        if (store.history) delete store.history[name];
      }
      saveAuxJson_(STATS_FILENAME, store);
      return jsonResponse_({ ok: true, data: store });
    }

    // 10. MY STATS 履歴ロールバック（1つ前の状態に戻す）
    if (action === 'rollbackUserStats') {
      const name = String(req.profileName || '').trim();
      const store = loadAuxJson_(STATS_FILENAME, { profiles: {}, history: {}, custom_aliases: {} });
      const hist = (store.history && store.history[name]) ? store.history[name] : [];
      if (hist.length === 0) return jsonResponse_({ ok: false, error: '戻せる過去履歴がありません。' });
      const prev = hist.shift();
      store.profiles[name] = prev.data;
      store.history[name] = hist;
      saveAuxJson_(STATS_FILENAME, store);
      return jsonResponse_({ ok: true, data: store });
    }

    // 11. マイライブ予想セトリのクラウド保存・削除
    if (action === 'savePredictions') {
      const store = { items: Array.isArray(req.items) ? req.items : [], updated_at: Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm') };
      saveAuxJson_(PRED_FILENAME, store);
      return jsonResponse_({ ok: true, data: store });
    }

    return jsonResponse_({ ok: false, error: '不明なアクションです。' });
  } catch (e) {
    return jsonResponse_({ ok: false, error: '処理エラー: ' + e.message });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function assignDefined_(prev, incoming) {
  const out = Object.assign({}, prev);
  Object.keys(incoming || {}).forEach(k => {
    const v = incoming[k];
    if (v !== null && v !== undefined && v !== '') {
      out[k] = v;
    }
  });
  return out;
}

function ensureArtistId_(arr, defaultArtistId) {
  if (!defaultArtistId) return arr;
  return arr.map(item => (item && !item.artist_id) ? Object.assign({ artist_id: defaultArtistId }, item) : item);
}

function deepMergeRecord_(prev, incoming) {
  const merged = Object.assign({}, prev);
  Object.keys(incoming || {}).forEach(k => {
    const val = incoming[k];
    if (val === null || val === undefined) return;
    if ((k === 'metrics' || k === 'links') && typeof val === 'object' && !Array.isArray(val)) {
      const sub = Object.assign({}, prev[k] || {});
      Object.keys(val).forEach(sk => {
        if (val[sk] !== null && val[sk] !== undefined) sub[sk] = val[sk];
      });
      merged[k] = sub;
    } else {
      merged[k] = val;
    }
  });
  return merged;
}

function upsertArray_(targetArr, incomingArr, keyName) {
  let count = 0;
  incomingArr.forEach(item => {
    if (!item || !item[keyName]) return;
    const idx = targetArr.findIndex(x => x[keyName] === item[keyName]);
    if (idx >= 0) targetArr[idx] = deepMergeRecord_(targetArr[idx], item);
    else targetArr.push(item);
    count++;
  });
  return count;
}

function mergeUniqueByKey_(arrA, arrB, keyFn) {
  const map = new Map();
  arrA.forEach(item => map.set(keyFn(item), item));
  arrB.forEach(item => map.set(keyFn(item), item));
  return Array.from(map.values());
}

/**
 * 曲名から song_id を自動名寄せしてリンク切れを修復
 */
function autoLinkSongIds_(db) {
  const validIds = new Set((db.songs || []).map(s => s.song_id));
  const titleMap = {};
  (db.songs || []).forEach(s => {
    const key = (s.artist_id || '') + '::' + String(s.title || '').trim().toLowerCase();
    if (!titleMap[key]) titleMap[key] = s.song_id;
  });

  (db.lives || []).forEach(ev => {
    (ev.setlist || []).forEach(it => {
      if (!it.song_id || !validIds.has(it.song_id)) {
        const hit = titleMap[(ev.artist_id || '') + '::' + String(it.name || '').trim().toLowerCase()];
        if (hit) it.song_id = hit;
      }
    });
  });

  (db.awards || []).forEach(aw => {
    if (!aw.song_id || !validIds.has(aw.song_id)) {
      const hit = titleMap[(aw.artist_id || '') + '::' + String(aw.target || '').trim().toLowerCase()];
      if (hit) aw.song_id = hit;
    }
  });

  (db.media_appearances || []).forEach(m => {
    if (Array.isArray(m.songs) && m.songs.length > 0) {
      m.song_ids = m.song_ids || [];
      m.songs.forEach((sn, idx) => {
        if (!m.song_ids[idx] || !validIds.has(m.song_ids[idx])) {
          const hit = titleMap[(m.artist_id || '') + '::' + String(sn || '').trim().toLowerCase()];
          m.song_ids[idx] = hit || m.song_ids[idx] || null;
        }
      });
    }
  });
}
function loadAuxJson_(filename, defaultObj) {
  const file = getFileByName_(filename);
  if (!file) return defaultObj;
  try {
    return JSON.parse(file.getBlob().getDataAsString('UTF-8'));
  } catch (e) {
    return defaultObj;
  }
}

function saveAuxJson_(filename, obj) {
  const str = JSON.stringify(obj);
  const file = getFileByName_(filename);
  if (file) file.setContent(str);
  else DriveApp.createFile(filename, str, MimeType.PLAIN_TEXT);
}