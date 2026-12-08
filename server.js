'use strict';
const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const { CATEGORIES } = require('./words');

const PORT = process.env.PORT || 3000;

// ───────────────────────── Sabitler ─────────────────────────
const C = {
  MIN_PLAYERS: 3,
  MAX_PLAYERS: 15,
  MAX_ROOMS: 2000,
  MAX_IMPOSTERS: 4,
  TURN_TIMES: [30, 45, 60, 90, 120], // saniye (en fazla 2 dk)
  ROUND_OPTIONS: [1, 2, 3],
  REVEAL_TIME: 30,      // kartlara bakma süresi
  VOTE_TIME: 90,        // tartışma + oylama
  RESULT_TIME: 12,      // oylama sonucu gösterimi
  GUESS_TIME: 60,       // imposter'ın kelime tahmini (1 dk)
  OFFLINE_TURN: 10,     // sırası gelen oyuncu çevrimdışıysa bekleme
  DISCONNECT_TURN: 20,  // sıradaki oyuncu bağlantısını kaybederse kalan süre
  LOBBY_OFFLINE_KICK: 60_000,
  HOST_OFFLINE_TRANSFER: 30_000,
  EMPTY_ROOM_TTL: 20 * 60_000,
  NAME_MAX: 16,
  CLUE_MAX: 30,
  GUESS_MAX: 40,
};

const AVATARS = ['🐱', '🐶', '🦊', '🐼', '🐸', '🐵', '🐰', '🐻', '🐨', '🐯', '🦁', '🐮', '🐷', '🐧', '🐤', '🦄', '🐙', '🦖', '🐢', '🐝', '🦉', '🐹', '🦔', '🐳'];
const COLORS = ['#ff8fab', '#ffb86b', '#ffd166', '#8ed081', '#5ec8c8', '#6aa9ff', '#a78bfa', '#f78fd8', '#ff7b7b', '#4fd1a5', '#c3a6ff', '#7cc6fe', '#f6a6b2', '#9bd770', '#ffa94d'];
const REACTIONS = ['😂', '🤔', '😱', '👀', '🤫', '👍', '😈', '❤️'];
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CAT_BY_KEY = Object.fromEntries(CATEGORIES.map((c) => [c.key, c]));
const CATEGORY_META = CATEGORIES.map((c) => ({ key: c.key, name: c.name, emoji: c.emoji, count: c.words.length }));

// ───────────────────────── Sunucu ─────────────────────────
const app = express();
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10_000, pingTimeout: 8_000, maxHttpBufferSize: 1e4 });

app.disable('x-powered-by');
app.get('/health', (_req, res) => res.type('text').send('ok'));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.use((_req, res) => res.status(404).sendFile(path.join(__dirname, 'public', 'index.html')));

/** @type {Map<string, any>} */
const rooms = new Map();

// ───────────────────────── Yardımcılar ─────────────────────────
const rid = (n = 6) => crypto.randomBytes(n).toString('hex');
const pick = (a) => a[crypto.randomInt(a.length)];
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const TR_MAP = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
function norm(s) {
  return String(s || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşüâîû]/g, (c) => TR_MAP[c])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}
function cleanText(s, max) {
  if (typeof s !== 'string') return '';
  return s
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}
function lev(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}
/** İmposter tahmini: Türkçe karakter/boşluk/büyük-küçük harf farkı ve ufak yazım hatası tolere edilir. */
function isCorrectGuess(guess, word) {
  const g = norm(guess);
  const w = norm(word);
  if (!g) return false;
  if (g === w) return true;
  const d = lev(g, w);
  if (w.length >= 5 && d <= 1) return true;
  if (w.length >= 9 && d <= 2) return true;
  return false;
}
/** Masum oyuncu ipucu olarak kelimenin kendisini ya da bir parçasını yazamaz. */
function leaksWord(clue, word) {
  const c = norm(clue);
  const w = norm(word);
  if (!c || !w) return false;
  if (c === w) return true;
  if (w.length >= 4 && c.includes(w)) return true;
  if (c.length >= 4 && w.includes(c)) return true;
  const parts = String(word).split(/\s+/).map(norm).filter((p) => p.length >= 4);
  return parts.some((p) => c.includes(p));
}
const maxImposters = (n) => Math.max(1, Math.min(C.MAX_IMPOSTERS, Math.floor((n - 1) / 2)));

// ───────────────────────── Oda yönetimi ─────────────────────────
function newRoom() {
  let code;
  let tries = 0;
  do {
    code = Array.from({ length: 4 }, () => ROOM_CHARS[crypto.randomInt(ROOM_CHARS.length)]).join('');
  } while (rooms.has(code) && ++tries < 200);
  if (rooms.has(code)) return null;
  const room = {
    code,
    hostId: null,
    players: new Map(),
    seatOrder: [],
    settings: { categories: [], imposterCount: 1, turnTime: 60, rounds: 2, imposterHint: true },
    game: null,
    timer: null,
    usedWords: new Set(),
    emptySince: null,
    lastReaction: new Map(),
  };
  rooms.set(code, room);
  return room;
}

function freeColor(room) {
  const used = new Set([...room.players.values()].map((p) => p.color));
  return COLORS.find((c) => !used.has(c)) || pick(COLORS);
}

function connectedPlayers(room) {
  return room.seatOrder.map((id) => room.players.get(id)).filter((p) => p && p.connected);
}

function notice(room, text, type = 'info') {
  io.to(room.code).emit('notice', { text, type });
}

function buildState(room, viewerId) {
  const g = room.game;
  const state = {
    serverNow: Date.now(),
    code: room.code,
    hostId: room.hostId,
    meId: viewerId,
    settings: room.settings,
    categories: CATEGORY_META,
    limits: { min: C.MIN_PLAYERS, max: C.MAX_PLAYERS, turnTimes: C.TURN_TIMES, rounds: C.ROUND_OPTIONS, maxImposters: C.MAX_IMPOSTERS },
    players: room.seatOrder
      .map((id) => room.players.get(id))
      .filter(Boolean)
      .map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, color: p.color, connected: p.connected, score: p.score, spectator: p.spectator })),
    game: null,
  };
  if (!g) return state;

  const participant = g.participants.includes(viewerId);
  const imposter = g.imposters.includes(viewerId);
  const ended = g.phase === 'end';
  const cat = CAT_BY_KEY[g.category];
  const showCat = g.hint || (participant && !imposter);

  state.game = {
    id: g.id,
    phase: g.phase,
    round: g.round,
    rounds: g.rounds,
    turnTime: g.turnTime,
    speakOrder: g.speakOrder,
    turnIndex: g.turnIndex,
    participants: g.participants,
    roster: g.roster,
    currentSpeaker: g.phase === 'clues' ? g.speakOrder[g.turnIndex] || null : null,
    endsAt: g.endsAt,
    duration: g.duration,
    clues: g.clues,
    readyIds: g.phase === 'reveal' ? [...g.ready] : [],
    imposterCount: g.imposters.length,
    category: showCat || ended ? { name: cat.name, emoji: cat.emoji } : null,
    me: {
      participant,
      role: !participant ? 'spectator' : imposter ? 'imposter' : 'crew',
      word: participant && !imposter ? g.word : null,
    },
    voting:
      g.phase === 'voting'
        ? {
            candidates: g.voteCandidates,
            slots: g.voteSlots,
            revote: g.revote,
            votedIds: Object.keys(g.votes),
            myVote: g.votes[viewerId] || null,
          }
        : null,
    voteRounds: g.voteRounds,
    eliminated: g.eliminated,
    guess:
      g.phase === 'guess'
        ? { mine: imposter ? g.guesses[viewerId] || null : null, done: Object.keys(g.guesses).length }
        : null,
    result: ended ? g.result : null,
  };
  return state;
}

function broadcast(room) {
  for (const p of room.players.values()) {
    if (p.connected && p.socketId) io.to(p.socketId).emit('state', buildState(room, p.id));
  }
}

function clearTimer(room) {
  if (room.timer) clearTimeout(room.timer);
  room.timer = null;
}

function setTimer(room, secs, fn) {
  clearTimer(room);
  const g = room.game;
  g.endsAt = Date.now() + secs * 1000;
  g.duration = secs;
  const gameId = g.id;
  room.timer = setTimeout(() => {
    room.timer = null;
    if (!room.game || room.game.id !== gameId) return;
    try {
      fn();
    } catch (e) {
      console.error('timer error', e);
    }
    broadcast(room);
  }, secs * 1000);
}

function transferHost(room, quiet = false) {
  const next = connectedPlayers(room).find((p) => p.id !== room.hostId) || [...room.players.values()].find((p) => p.id !== room.hostId);
  if (!next) {
    room.hostId = null;
    return;
  }
  room.hostId = next.id;
  if (!quiet) notice(room, `👑 ${next.name} artık oda yöneticisi.`);
}

function removePlayer(room, id, reasonText) {
  const p = room.players.get(id);
  if (!p) return;
  room.players.delete(id);
  room.seatOrder = room.seatOrder.filter((x) => x !== id);
  if (p.socketId) {
    const s = io.sockets.sockets.get(p.socketId);
    if (s) {
      s.leave(room.code);
      s.data.roomCode = null;
      s.data.playerId = null;
    }
  }
  if (reasonText) notice(room, reasonText);
  if (room.hostId === id) transferHost(room);

  const g = room.game;
  if (!g || g.phase === 'end' || !g.participants.includes(id)) return;

  if (g.imposters.includes(id)) {
    return abortGame(room, `🙈 ${p.name} oyundan ayrıldı… ve o bir İMPOSTER'dı! Oyun iptal edildi. Gizli kelime: "${g.word}"`);
  }
  g.participants = g.participants.filter((x) => x !== id);
  if (g.participants.length < C.MIN_PLAYERS) {
    return abortGame(room, 'Yeterli oyuncu kalmadı, oyun iptal edildi. Lobiye dönüldü.');
  }
  g.ready.delete(id);

  if (g.phase === 'reveal') {
    g.speakOrder = g.speakOrder.filter((x) => x !== id);
    checkAllReady(room);
  } else if (g.phase === 'clues') {
    const idx = g.speakOrder.indexOf(id);
    g.speakOrder = g.speakOrder.filter((x) => x !== id);
    if (idx > -1 && idx < g.turnIndex) g.turnIndex--;
    else if (idx === g.turnIndex) startTurn(room);
  } else {
    g.speakOrder = g.speakOrder.filter((x) => x !== id);
  }
  if (g.phase === 'voting') {
    delete g.votes[id];
    g.voteCandidates = g.voteCandidates.filter((x) => x !== id);
    for (const v of Object.keys(g.votes)) g.votes[v] = g.votes[v].filter((t) => t !== id);
    g.voteSlots = Math.max(1, Math.min(g.voteSlots, g.voteCandidates.length - 1));
    checkVotingDone(room);
  }
}

function abortGame(room, text) {
  clearTimer(room);
  room.game = null;
  for (const p of room.players.values()) p.spectator = false;
  notice(room, text, 'warn');
}

// ───────────────────────── Oyun akışı ─────────────────────────
function chooseWord(room) {
  const keys = room.settings.categories.length ? room.settings.categories : CATEGORIES.map((c) => c.key);
  let pool = [];
  for (const k of keys) for (const w of CAT_BY_KEY[k].words) pool.push({ k, w });
  let fresh = pool.filter((x) => !room.usedWords.has(x.w));
  if (!fresh.length) {
    for (const x of pool) room.usedWords.delete(x.w);
    fresh = pool;
  }
  // Önce kategori, sonra kelime seç (kategoriler eşit şansla gelsin)
  const freshKeys = [...new Set(fresh.map((x) => x.k))];
  const k = pick(freshKeys);
  const choice = pick(fresh.filter((x) => x.k === k));
  room.usedWords.add(choice.w);
  return choice;
}

function startGame(room) {
  const participants = connectedPlayers(room).map((p) => p.id);
  const n = participants.length;
  const k = room.settings.imposterCount;
  if (n < C.MIN_PLAYERS) return `Oyunu başlatmak için en az ${C.MIN_PLAYERS} çevrimiçi oyuncu gerekli (şu an ${n}).`;
  if (n > C.MAX_PLAYERS) return `En fazla ${C.MAX_PLAYERS} oyuncu oynayabilir.`;
  if (k > maxImposters(n)) {
    const need = 2 * k + 1;
    return `${k} imposter için en az ${need} oyuncu gerekli. İmposter sayısını azalt ya da arkadaş çağır!`;
  }
  clearTimer(room);
  const { k: category, w: word } = chooseWord(room);
  const imposters = shuffle(participants).slice(0, k);
  let order = shuffle(participants);
  // İlk konuşan imposter olmasın (konvansiyonel kural)
  const firstCrew = order.findIndex((id) => !imposters.includes(id));
  if (firstCrew > 0) order = [...order.slice(firstCrew), ...order.slice(0, firstCrew)];

  const roster = {};
  for (const id of participants) {
    const p = room.players.get(id);
    roster[id] = { name: p.name, avatar: p.avatar, color: p.color };
  }
  for (const p of room.players.values()) p.spectator = !participants.includes(p.id);

  room.game = {
    id: rid(4),
    phase: 'reveal',
    word,
    category,
    hint: room.settings.imposterHint,
    participants,
    imposters,
    roster,
    speakOrder: order,
    round: 1,
    rounds: room.settings.rounds,
    turnIndex: 0,
    turnTime: room.settings.turnTime,
    clues: [],
    ready: new Set(),
    votes: {},
    voteCandidates: [],
    voteSlots: 0,
    revote: false,
    voteRounds: [],
    eliminated: [],
    next: null,
    guesses: {},
    result: null,
    endsAt: null,
    duration: 0,
  };
  setTimer(room, C.REVEAL_TIME, () => startClues(room));
  return null;
}

function checkAllReady(room) {
  const g = room.game;
  if (!g || g.phase !== 'reveal') return;
  const pending = g.participants.filter((id) => room.players.get(id)?.connected && !g.ready.has(id));
  if (!pending.length) startClues(room);
}

function startClues(room) {
  const g = room.game;
  g.phase = 'clues';
  g.round = 1;
  g.turnIndex = 0;
  startTurn(room);
}

function startTurn(room) {
  const g = room.game;
  if (g.turnIndex >= g.speakOrder.length) {
    g.round++;
    g.turnIndex = 0;
  }
  if (g.round > g.rounds || !g.speakOrder.length) {
    g.round = g.rounds;
    return startVoting(room, null, null, false);
  }
  const sid = g.speakOrder[g.turnIndex];
  const p = room.players.get(sid);
  const secs = p && p.connected ? g.turnTime : C.OFFLINE_TURN;
  setTimer(room, secs, () => {
    recordClue(room, sid, '', true);
    g.turnIndex++;
    startTurn(room);
  });
}

function recordClue(room, playerId, text, timedOut) {
  const g = room.game;
  g.clues.push({ playerId, text, round: g.round, timedOut: !!timedOut });
}

function startVoting(room, candidates, slots, revote) {
  const g = room.game;
  g.phase = 'voting';
  g.votes = {};
  g.revote = revote;
  g.voteCandidates = candidates || [...g.participants];
  g.voteSlots = slots || Math.min(g.imposters.length, g.voteCandidates.length - 1);
  setTimer(room, C.VOTE_TIME, () => finishVoting(room));
}

function checkVotingDone(room) {
  const g = room.game;
  if (!g || g.phase !== 'voting') return;
  const pending = g.participants.filter((id) => room.players.get(id)?.connected && !g.votes[id]);
  if (!pending.length) finishVoting(room);
}

function finishVoting(room) {
  const g = room.game;
  clearTimer(room);
  const counts = {};
  for (const c of g.voteCandidates) counts[c] = 0;
  for (const targets of Object.values(g.votes)) for (const t of targets) if (t in counts) counts[t]++;
  const sorted = [...g.voteCandidates].sort((a, b) => counts[b] - counts[a]);
  const slots = g.voteSlots;

  let eliminatedNow = [];
  let tie = null;
  let lottery = [];
  let note = '';
  if (!sorted.length || counts[sorted[0]] === 0) {
    note = 'Kimse oy vermedi, kimse elenmedi! 😶';
  } else {
    const threshold = counts[sorted[Math.min(slots, sorted.length) - 1]];
    if (threshold === 0) {
      eliminatedNow = sorted.filter((id) => counts[id] > 0);
    } else {
      const above = sorted.filter((id) => counts[id] > threshold);
      const tied = sorted.filter((id) => counts[id] === threshold);
      const remaining = slots - above.length;
      if (tied.length <= remaining) eliminatedNow = [...above, ...tied];
      else {
        eliminatedNow = above;
        tie = { tied, remaining };
      }
    }
  }

  if (tie && g.revote) {
    lottery = shuffle(tie.tied).slice(0, tie.remaining);
    eliminatedNow = [...eliminatedNow, ...lottery];
    note = 'Yine beraberlik! Kura çekildi 🎲';
    tie = null;
  } else if (tie) {
    note = 'Beraberlik! Berabere kalanlar arasında tekrar oylama yapılacak ⚖️';
  }

  g.eliminated = [...new Set([...g.eliminated, ...eliminatedNow])];
  g.voteRounds.push({ votes: g.votes, counts, candidates: g.voteCandidates, slots, revote: g.revote, eliminatedNow, lottery, tie: !!tie, note });
  g.votes = {};
  g.phase = 'voteResult';
  g.next = tie ? { type: 'revote', candidates: tie.tied, slots: tie.remaining } : { type: 'guess' };
  setTimer(room, C.RESULT_TIME, () => afterResult(room));
}

function afterResult(room) {
  const g = room.game;
  if (g.next?.type === 'revote') return startVoting(room, g.next.candidates, g.next.slots, true);
  startGuess(room);
}

function startGuess(room) {
  const g = room.game;
  g.phase = 'guess';
  g.guesses = {};
  const anyOnline = g.imposters.some((id) => room.players.get(id)?.connected);
  setTimer(room, anyOnline ? C.GUESS_TIME : C.OFFLINE_TURN, () => finishGame(room));
}

function checkGuessDone(room) {
  const g = room.game;
  if (!g || g.phase !== 'guess') return;
  const pending = g.imposters.filter((id) => room.players.get(id)?.connected && !g.guesses[id]);
  if (!pending.length) finishGame(room);
}

function finishGame(room) {
  const g = room.game;
  clearTimer(room);
  const caught = g.imposters.filter((id) => g.eliminated.includes(id));
  const allCaught = caught.length === g.imposters.length;
  const anyGuessed = g.imposters.some((id) => g.guesses[id]?.correct);
  const crewWins = allCaught && !anyGuessed;

  let reason;
  if (crewWins) reason = g.imposters.length > 1 ? 'Tüm imposter\'lar yakalandı ve kelimeyi bilemediler!' : 'İmposter yakalandı ve kelimeyi bilemedi!';
  else if (!allCaught && anyGuessed) reason = 'İmposter hem kaçtı hem de kelimeyi bildi! 😱';
  else if (!allCaught) reason = caught.length ? 'Bir imposter yakalandı ama diğeri kaçtı!' : 'İmposter aranızda gizlenmeyi başardı!';
  else reason = 'İmposter yakalandı ama son anda kelimeyi bildi! 🧠';

  const points = {};
  for (const id of g.participants) {
    let pts = 0;
    if (g.imposters.includes(id)) {
      if (!g.eliminated.includes(id)) pts += 2;
      if (g.guesses[id]?.correct) pts += 1;
    } else if (crewWins) pts += 1;
    points[id] = pts;
    const p = room.players.get(id);
    if (p) p.score += pts;
  }

  g.result = {
    word: g.word,
    imposters: g.imposters,
    caught,
    crewWins,
    reason,
    guesses: g.guesses,
    points,
  };
  g.phase = 'end';
  g.endsAt = null;
  for (const p of room.players.values()) p.spectator = false;
}

// ───────────────────────── Socket olayları ─────────────────────────
function validProfile(payload) {
  const name = cleanText(payload.name, C.NAME_MAX);
  if (!name) return { error: 'Lütfen bir kullanıcı adı gir.' };
  if (name.length < 2) return { error: 'Kullanıcı adı en az 2 karakter olmalı.' };
  if (!/[\p{L}\p{N}]/u.test(name)) return { error: 'Kullanıcı adında en az bir harf ya da rakam olmalı.' };
  const sessionId = typeof payload.sessionId === 'string' && /^[a-zA-Z0-9-]{16,64}$/.test(payload.sessionId) ? payload.sessionId : null;
  if (!sessionId) return { error: 'Oturum hatası, sayfayı yenile.' };
  const avatar = AVATARS.includes(payload.avatar) ? payload.avatar : pick(AVATARS);
  return { name, sessionId, avatar };
}

function attach(socket, room, player) {
  if (player.socketId && player.socketId !== socket.id) {
    const old = io.sockets.sockets.get(player.socketId);
    if (old) {
      old.emit('replaced');
      old.leave(room.code);
      old.data.roomCode = null;
      old.data.playerId = null;
    }
  }
  socket.join(room.code);
  socket.data.roomCode = room.code;
  socket.data.playerId = player.id;
  player.socketId = socket.id;
  player.connected = true;
  player.disconnectedAt = null;
  room.emptySince = null;
}

io.on('connection', (socket) => {
  socket.data.roomCode = null;
  socket.data.playerId = null;
  let bucket = { t: Date.now(), n: 0 };

  const ctx = () => {
    const room = rooms.get(socket.data.roomCode);
    const player = room && room.players.get(socket.data.playerId);
    if (!room || !player || player.socketId !== socket.id) return null;
    return { room, player };
  };

  const on = (ev, handler, needRoom = true) =>
    socket.on(ev, (payload, cb) => {
      if (typeof payload === 'function') {
        cb = payload;
        payload = {};
      }
      if (typeof cb !== 'function') cb = () => {};
      if (!payload || typeof payload !== 'object') payload = {};
      const now = Date.now();
      if (now - bucket.t > 3000) bucket = { t: now, n: 0 };
      if (++bucket.n > 40) return cb({ ok: false, error: 'Çok hızlı gidiyorsun, biraz yavaşla 🙂' });
      let c = null;
      if (needRoom) {
        c = ctx();
        if (!c) return cb({ ok: false, error: 'Odaya bağlı değilsin. Sayfayı yenile.', code: 'NO_ROOM' });
      }
      try {
        handler(payload, cb, c);
      } catch (e) {
        console.error(`[${ev}]`, e);
        cb({ ok: false, error: 'Beklenmeyen bir sunucu hatası oluştu.' });
      }
    });

  const requireHost = (c, cb) => {
    if (c.room.hostId !== c.player.id) {
      cb({ ok: false, error: 'Bunu sadece oda yöneticisi (👑) yapabilir.' });
      return false;
    }
    return true;
  };

  const leaveCurrent = () => {
    const c = ctx();
    if (!c) return;
    c.player.connected = false;
    c.player.disconnectedAt = Date.now();
    c.player.socketId = null;
    socket.leave(c.room.code);
    socket.data.roomCode = null;
    socket.data.playerId = null;
    broadcast(c.room);
  };

  on(
    'createRoom',
    (payload, cb) => {
      const prof = validProfile(payload);
      if (prof.error) return cb({ ok: false, error: prof.error });
      if (rooms.size >= C.MAX_ROOMS) return cb({ ok: false, error: 'Sunucu şu an çok dolu, biraz sonra tekrar dene.' });
      leaveCurrent();
      const room = newRoom();
      if (!room) return cb({ ok: false, error: 'Oda oluşturulamadı, tekrar dene.' });
      const player = { id: rid(5), sessionId: prof.sessionId, name: prof.name, avatar: prof.avatar, color: freeColor(room), socketId: null, connected: false, disconnectedAt: null, score: 0, spectator: false };
      room.players.set(player.id, player);
      room.seatOrder.push(player.id);
      room.hostId = player.id;
      attach(socket, room, player);
      cb({ ok: true, code: room.code });
      broadcast(room);
    },
    false,
  );

  on(
    'joinRoom',
    (payload, cb) => {
      const code = String(payload.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      if (code.length !== 4) return cb({ ok: false, error: 'Oda kodu 4 karakter olmalı.' });
      const room = rooms.get(code);
      if (!room) return cb({ ok: false, error: `"${code}" kodlu oda bulunamadı. Kod yanlış olabilir ya da oda kapanmış olabilir.`, code: 'NOT_FOUND' });
      const prof = validProfile(payload);
      if (prof.error) return cb({ ok: false, error: prof.error });
      if (socket.data.roomCode && socket.data.roomCode !== code) leaveCurrent();

      // 1) Aynı oturum → yeniden bağlan
      let player = [...room.players.values()].find((p) => p.sessionId === prof.sessionId);
      const nameOwner = [...room.players.values()].find((p) => norm(p.name) === norm(prof.name) && p !== player);
      if (player) {
        const inGame = room.game && room.game.phase !== 'end' && room.game.participants.includes(player.id);
        if (!inGame && player.name !== prof.name) {
          if (nameOwner) return cb({ ok: false, error: `"${prof.name}" ismi bu odada zaten kullanılıyor.` });
          player.name = prof.name;
          player.avatar = prof.avatar;
        }
      } else if (nameOwner) {
        // 2) İsim alınmış: sahibi çevrimdışıysa (ör. telefon değişti) yerini al
        if (nameOwner.connected) return cb({ ok: false, error: `"${prof.name}" ismi bu odada zaten kullanılıyor. Başka bir isim dene.` });
        player = nameOwner;
        player.sessionId = prof.sessionId;
      } else {
        // 3) Yeni oyuncu
        if (room.players.size >= C.MAX_PLAYERS) return cb({ ok: false, error: `Oda dolu (en fazla ${C.MAX_PLAYERS} kişi).` });
        const gameRunning = room.game && room.game.phase !== 'end';
        player = { id: rid(5), sessionId: prof.sessionId, name: prof.name, avatar: prof.avatar, color: freeColor(room), socketId: null, connected: false, disconnectedAt: null, score: 0, spectator: !!gameRunning };
        room.players.set(player.id, player);
        room.seatOrder.push(player.id);
        notice(room, gameRunning ? `👀 ${player.name} odaya katıldı (sonraki oyunu bekliyor).` : `👋 ${player.name} odaya katıldı!`);
      }
      const wasOffline = !player.connected;
      attach(socket, room, player);
      if (!room.hostId || !room.players.has(room.hostId)) room.hostId = player.id;
      cb({ ok: true, code: room.code });

      // Sırası gelmişken bağlanan oyuncuya tam süre ver
      const g = room.game;
      if (wasOffline && g && g.phase === 'clues' && g.speakOrder[g.turnIndex] === player.id) {
        const left = (g.endsAt - Date.now()) / 1000;
        if (left < g.turnTime / 2) {
          const tIdx = g.turnIndex;
          const round = g.round;
          setTimer(room, Math.ceil(g.turnTime / 2), () => {
            if (g.phase !== 'clues' || g.turnIndex !== tIdx || g.round !== round) return;
            recordClue(room, player.id, '', true);
            g.turnIndex++;
            startTurn(room);
          });
        }
      }
      broadcast(room);
    },
    false,
  );

  on('updateSettings', (payload, cb, c) => {
    if (!requireHost(c, cb)) return;
    const { room } = c;
    if (room.game && room.game.phase !== 'end') return cb({ ok: false, error: 'Oyun sürerken ayarlar değiştirilemez.' });
    const s = payload.settings || {};
    const next = { ...room.settings };
    if (Array.isArray(s.categories)) next.categories = [...new Set(s.categories.filter((k) => typeof k === 'string' && CAT_BY_KEY[k]))];
    if (Number.isInteger(s.imposterCount)) next.imposterCount = Math.max(1, Math.min(C.MAX_IMPOSTERS, s.imposterCount));
    if (C.TURN_TIMES.includes(s.turnTime)) next.turnTime = s.turnTime;
    if (C.ROUND_OPTIONS.includes(s.rounds)) next.rounds = s.rounds;
    if (typeof s.imposterHint === 'boolean') next.imposterHint = s.imposterHint;
    room.settings = next;
    cb({ ok: true });
    broadcast(room);
  });

  on('startGame', (_p, cb, c) => {
    if (!requireHost(c, cb)) return;
    const { room } = c;
    if (room.game && room.game.phase !== 'end') return cb({ ok: false, error: 'Oyun zaten devam ediyor.' });
    const err = startGame(room);
    if (err) return cb({ ok: false, error: err });
    cb({ ok: true });
    notice(room, '🎲 Yeni oyun başladı! Kartına bak, kimseye gösterme 🤫');
    broadcast(room);
  });

  on('ready', (_p, cb, c) => {
    const g = c.room.game;
    if (!g || g.phase !== 'reveal' || !g.participants.includes(c.player.id)) return cb({ ok: false });
    g.ready.add(c.player.id);
    cb({ ok: true });
    checkAllReady(c.room);
    broadcast(c.room);
  });

  on('submitClue', (payload, cb, c) => {
    const { room, player } = c;
    const g = room.game;
    if (!g || g.phase !== 'clues') return cb({ ok: false, error: 'Şu an ipucu zamanı değil.' });
    if (g.speakOrder[g.turnIndex] !== player.id) return cb({ ok: false, error: 'Sıra sende değil.' });
    const text = cleanText(payload.text, C.CLUE_MAX);
    if (!text) return cb({ ok: false, error: 'Bir şey yazmalısın ✍️' });
    if (!/[\p{L}\p{N}]/u.test(text)) return cb({ ok: false, error: 'İpucu en az bir harf içermeli.' });
    if (!g.imposters.includes(player.id) && leaksWord(text, g.word)) {
      return cb({ ok: false, error: 'Gizli kelimeyi (ya da bir parçasını) yazamazsın! 🙊' });
    }
    if (g.clues.some((cl) => !cl.timedOut && norm(cl.text) === norm(text))) {
      return cb({ ok: false, error: 'Bu kelime zaten söylendi, başka bir şey dene!' });
    }
    recordClue(room, player.id, text, false);
    g.turnIndex++;
    startTurn(room);
    cb({ ok: true });
    broadcast(room);
  });

  on('skipTurn', (_p, cb, c) => {
    if (!requireHost(c, cb)) return;
    const { room } = c;
    const g = room.game;
    if (!g || g.phase !== 'clues') return cb({ ok: false, error: 'Şu an geçilecek bir sıra yok.' });
    const sid = g.speakOrder[g.turnIndex];
    recordClue(room, sid, '', true);
    g.turnIndex++;
    startTurn(room);
    cb({ ok: true });
    notice(room, `⏭ Yönetici ${g.roster[sid]?.name || 'oyuncunun'} sırasını geçti.`);
    broadcast(room);
  });

  on('vote', (payload, cb, c) => {
    const { room, player } = c;
    const g = room.game;
    if (!g || g.phase !== 'voting') return cb({ ok: false, error: 'Şu an oylama yok.' });
    if (!g.participants.includes(player.id)) return cb({ ok: false, error: 'İzleyiciler oy veremez.' });
    if (g.votes[player.id]) return cb({ ok: false, error: 'Oyunu zaten kullandın.' });
    const targets = Array.isArray(payload.targets) ? [...new Set(payload.targets.filter((t) => typeof t === 'string'))] : [];
    if (targets.length !== g.voteSlots) return cb({ ok: false, error: `Tam olarak ${g.voteSlots} kişi seçmelisin.` });
    if (targets.includes(player.id)) return cb({ ok: false, error: 'Kendine oy veremezsin 😄' });
    if (!targets.every((t) => g.voteCandidates.includes(t))) return cb({ ok: false, error: 'Geçersiz seçim, tekrar dene.' });
    g.votes[player.id] = targets;
    cb({ ok: true });
    checkVotingDone(room);
    broadcast(room);
  });

  on('guess', (payload, cb, c) => {
    const { room, player } = c;
    const g = room.game;
    if (!g || g.phase !== 'guess') return cb({ ok: false, error: 'Şu an tahmin zamanı değil.' });
    if (!g.imposters.includes(player.id)) return cb({ ok: false, error: 'Sadece imposter tahmin edebilir.' });
    if (g.guesses[player.id]) return cb({ ok: false, error: 'Tahminini zaten yaptın.' });
    const text = cleanText(payload.text, C.GUESS_MAX);
    if (!text) return cb({ ok: false, error: 'Bir tahmin yazmalısın.' });
    g.guesses[player.id] = { text, correct: isCorrectGuess(text, g.word) };
    cb({ ok: true });
    checkGuessDone(room);
    broadcast(room);
  });

  on('continue', (_p, cb, c) => {
    if (!requireHost(c, cb)) return;
    const { room } = c;
    const g = room.game;
    if (!g) return cb({ ok: false });
    if (g.phase === 'reveal') startClues(room);
    else if (g.phase === 'voteResult') afterResult(room);
    else return cb({ ok: false, error: 'Şu an atlanacak bir aşama yok.' });
    cb({ ok: true });
    broadcast(room);
  });

  on('resetGame', (_p, cb, c) => {
    if (!requireHost(c, cb)) return;
    const { room } = c;
    if (!room.game) return cb({ ok: true });
    const wasRunning = room.game.phase !== 'end';
    const word = room.game.word;
    abortGame(room, wasRunning ? `↺ Yönetici oyunu baştan başlattı. (Kelime "${word}" idi)` : '🏠 Lobiye dönüldü.');
    cb({ ok: true });
    broadcast(room);
  });

  on('resetScores', (_p, cb, c) => {
    if (!requireHost(c, cb)) return;
    for (const p of c.room.players.values()) p.score = 0;
    cb({ ok: true });
    notice(c.room, '🧹 Puanlar sıfırlandı.');
    broadcast(c.room);
  });

  on('kick', (payload, cb, c) => {
    if (!requireHost(c, cb)) return;
    const { room, player } = c;
    const target = room.players.get(payload.playerId);
    if (!target) return cb({ ok: false, error: 'Oyuncu bulunamadı.' });
    if (target.id === player.id) return cb({ ok: false, error: 'Kendini atamazsın.' });
    if (target.socketId) io.to(target.socketId).emit('kicked');
    removePlayer(room, target.id, `🚪 ${target.name} odadan çıkarıldı.`);
    cb({ ok: true });
    broadcast(room);
  });

  on('leave', (_p, cb, c) => {
    const { room, player } = c;
    removePlayer(room, player.id, `👋 ${player.name} odadan ayrıldı.`);
    cb({ ok: true });
    broadcast(room);
  });

  on('react', (payload, cb, c) => {
    const { room, player } = c;
    if (!REACTIONS.includes(payload.emoji)) return cb({ ok: false });
    const last = room.lastReaction.get(player.id) || 0;
    if (Date.now() - last < 600) return cb({ ok: false });
    room.lastReaction.set(player.id, Date.now());
    io.to(room.code).emit('reaction', { playerId: player.id, emoji: payload.emoji });
    cb({ ok: true });
  });

  socket.on('disconnect', () => {
    const c = ctx();
    if (!c) return;
    const { room, player } = c;
    player.connected = false;
    player.disconnectedAt = Date.now();
    player.socketId = null;
    const g = room.game;
    if (g) {
      if (g.phase === 'clues' && g.speakOrder[g.turnIndex] === player.id) {
        const left = (g.endsAt - Date.now()) / 1000;
        if (left > C.DISCONNECT_TURN) {
          const sid = player.id;
          setTimer(room, C.DISCONNECT_TURN, () => {
            recordClue(room, sid, '', true);
            g.turnIndex++;
            startTurn(room);
          });
        }
      }
      checkAllReady(room);
      checkVotingDone(room);
      checkGuessDone(room);
    }
    broadcast(room);
  });
});

// ───────────────────────── Periyodik temizlik ─────────────────────────
setInterval(() => {
  const now = Date.now();
  for (const room of [...rooms.values()]) {
    let changed = false;
    const online = connectedPlayers(room);
    if (!online.length) {
      room.emptySince ??= now;
      if (now - room.emptySince > C.EMPTY_ROOM_TTL) {
        clearTimer(room);
        rooms.delete(room.code);
      }
      continue;
    }
    room.emptySince = null;
    const g = room.game;
    for (const p of [...room.players.values()]) {
      const inActiveGame = g && g.phase !== 'end' && g.participants.includes(p.id);
      if (!p.connected && p.disconnectedAt && now - p.disconnectedAt > C.LOBBY_OFFLINE_KICK && !inActiveGame) {
        removePlayer(room, p.id, `📴 ${p.name} bağlantısı koptuğu için odadan çıkarıldı.`);
        changed = true;
      }
    }
    const host = room.players.get(room.hostId);
    if (!host || (!host.connected && now - (host.disconnectedAt || now) > C.HOST_OFFLINE_TRANSFER)) {
      transferHost(room);
      changed = true;
    }
    if (changed && rooms.has(room.code)) broadcast(room);
  }
}, 5000).unref();

if (require.main === module) {
  server.listen(PORT, () => console.log(`🕵️  İmposter sunucusu çalışıyor: http://localhost:${PORT}`));
}

module.exports = { server, io, rooms, C, _test: { norm, isCorrectGuess, leaksWord, maxImposters } };
