'use strict';
// Tek başına denemek için: node test/bots.js ODAKODU [botSayısı] [url]
// Botlar odaya katılır, hazır olur, ipucu yazar, oy verir ve tahmin eder.
const { io } = require('socket.io-client');
const crypto = require('crypto');

const code = (process.argv[2] || '').toUpperCase();
const count = Math.min(10, Number(process.argv[3]) || 3);
const url = process.argv[4] || 'http://localhost:3000';
if (!code) {
  console.log('Kullanım: node test/bots.js ODAKODU [botSayısı] [url]');
  process.exit(1);
}
const NAMES = ['Robo Ali', 'Bot Zeynep', 'Mekanik Mert', 'Çip Selin', 'Devre Can', 'Bit Elif', 'Bayt Emre', 'Kod Ayşe', 'Volt Deniz', 'Piksel Ece'];
const AV = ['🤖', '🐙', '🦖', '🐢', '🐝', '🦉', '🐹', '🦔', '🐳', '🦄'];
const CLUES = ['gizem', 'renkli', 'eğlenceli', 'büyük', 'sessiz', 'hızlı', 'eski', 'pahalı', 'tatlı', 'uzak', 'sıcak', 'parlak', 'yuvarlak', 'heyecan', 'kalabalık'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

for (let i = 0; i < count; i++) {
  const s = io(url, { transports: ['websocket'] });
  const sid = crypto.randomUUID();
  const done = new Set();
  const once = (key, ms, fn) => {
    if (done.has(key)) return;
    done.add(key);
    setTimeout(fn, ms);
  };
  s.on('connect', () =>
    s.emit('joinRoom', { code, name: NAMES[i], avatar: AV[i], sessionId: sid }, (r) => console.log(NAMES[i], r.ok ? 'katıldı' : r.error)),
  );
  s.on('state', (st) => {
    const g = st.game;
    if (!g || !g.me.participant) return;
    if (g.phase === 'reveal') once(g.id + 'r', 800 + Math.random() * 1500, () => s.emit('ready', {}, () => {}));
    if (g.phase === 'clues' && g.currentSpeaker === st.meId)
      once(`${g.id}c${g.round}`, 1500 + Math.random() * 2000, () => {
        const tryClue = (n) => s.emit('submitClue', { text: pick(CLUES) + (n > 3 ? n : '') }, (r) => !r.ok && n < 8 && tryClue(n + 1));
        tryClue(0);
      });
    if (g.phase === 'voting' && !g.voting.myVote)
      once(`${g.id}v${g.voteRounds.length}`, 1500 + Math.random() * 3000, () => {
        const c = g.voting.candidates.filter((x) => x !== st.meId).sort(() => Math.random() - 0.5);
        s.emit('vote', { targets: c.slice(0, g.voting.slots) }, () => {});
      });
    if (g.phase === 'guess' && g.me.role === 'imposter') once(g.id + 'g', 2500, () => s.emit('guess', { text: pick(CLUES) }, () => {}));
  });
  s.on('kicked', () => process.exit(0));
}
