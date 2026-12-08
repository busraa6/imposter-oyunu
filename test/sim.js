'use strict';
// Uçtan uca simülasyon: sunucuyu başlatır, sahte oyuncularla oyunlar oynatır.
const assert = require('assert');
const { io: ioc } = require('socket.io-client');
const crypto = require('crypto');
const { server, rooms, _test } = require('../server');

const PORT = 3999;
const URL = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client(name) {
  const s = ioc(URL, { transports: ['websocket'], forceNew: true });
  const c = { s, name, sid: crypto.randomUUID(), state: null, notices: [] };
  s.on('state', (st) => (c.state = st));
  s.on('notice', (n) => c.notices.push(n.text));
  c.emit = (ev, p = {}) => new Promise((res) => s.emit(ev, p, res));
  return c;
}
async function until(fn, ms = 3000, label = 'koşul') {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await sleep(20);
  }
  throw new Error('Zaman aşımı: ' + label);
}

async function main() {
  // ── Birim testleri
  const { norm, isCorrectGuess, leaksWord, maxImposters } = _test;
  assert.equal(norm('İSTANBUL'), 'istanbul');
  assert.equal(norm('Işık'), 'isik');
  assert.ok(isCorrectGuess('ornitorenk', 'Ornitorenk'));
  assert.ok(isCorrectGuess('ornitorek', 'Ornitorenk'), '1 harf hata tolere');
  assert.ok(isCorrectGuess('turk kahvesi', 'Türk Kahvesi'));
  assert.ok(!isCorrectGuess('kedi', 'Kaçış Odası'));
  assert.ok(!isCorrectGuess('', 'Mars'));
  assert.ok(leaksWord('kahve', 'Türk Kahvesi'));
  assert.ok(leaksWord('KAÇIŞ', 'Kaçış Odası'));
  assert.ok(!leaksWord('bulmaca', 'Kaçış Odası'));
  assert.ok(!leaksWord('ata', 'At'));
  assert.equal(maxImposters(3), 1);
  assert.equal(maxImposters(5), 2);
  assert.equal(maxImposters(7), 3);
  console.log('✓ birim testleri');

  await new Promise((r) => server.listen(PORT, r));

  // ── Oda kurma ve katılma
  const names = ['Ayşe', 'Burak', 'Can', 'Deniz', 'Ece'];
  const cs = names.map(client);
  await Promise.all(cs.map((c) => new Promise((r) => c.s.on('connect', r))));
  const [A, B, Cc, D, E] = cs;

  let r = await A.emit('createRoom', { name: 'A', sessionId: 'x' });
  assert.ok(!r.ok, 'geçersiz oturum reddedilmeli');
  r = await A.emit('createRoom', { name: '  ', sessionId: A.sid });
  assert.ok(!r.ok && /kullanıcı adı/i.test(r.error));
  r = await A.emit('createRoom', { name: 'Ayşe', sessionId: A.sid, avatar: '🦊' });
  assert.ok(r.ok);
  const code = r.code;
  assert.match(code, /^[A-Z2-9]{4}$/);

  r = await B.emit('joinRoom', { code: 'ZZZZ', name: 'Burak', sessionId: B.sid });
  assert.ok(!r.ok && /bulunamadı/.test(r.error));
  r = await B.emit('joinRoom', { code, name: 'ayşe', sessionId: B.sid });
  assert.ok(!r.ok && /kullanılıyor/.test(r.error), 'aynı isim reddedilmeli');
  for (const c of [B, Cc]) assert.ok((await c.emit('joinRoom', { code: code.toLowerCase(), name: c.name, sessionId: c.sid })).ok);
  await until(() => A.state?.players.length === 3, 2000, '3 oyuncu');

  // Yönetici olmayan ayar değiştiremez / başlatamaz
  r = await B.emit('startGame');
  assert.ok(!r.ok && /yönetici/i.test(r.error));
  // 2 imposter 3 kişiyle olmaz
  assert.ok((await A.emit('updateSettings', { settings: { imposterCount: 2, turnTime: 999, rounds: 2, categories: ['bilim', 'yok'] } })).ok);
  await until(() => A.state.settings.imposterCount === 2);
  assert.equal(A.state.settings.turnTime, 60, 'geçersiz süre yok sayılmalı');
  assert.deepEqual(A.state.settings.categories, ['bilim']);
  r = await A.emit('startGame');
  assert.ok(!r.ok && /en az 5/.test(r.error), r.error);
  for (const c of [D, E]) assert.ok((await c.emit('joinRoom', { code, name: c.name, sessionId: c.sid })).ok);
  await until(() => A.state.players.length === 5);
  console.log('✓ oda kurma/katılma ve doğrulamalar');

  // ── Oyun 1: 5 oyuncu, 2 imposter
  assert.ok((await A.emit('startGame')).ok);
  await until(() => cs.every((c) => c.state?.game?.phase === 'reveal'), 2000, 'reveal');
  const imps = cs.filter((c) => c.state.game.me.role === 'imposter');
  const crew = cs.filter((c) => c.state.game.me.role === 'crew');
  assert.equal(imps.length, 2);
  assert.ok(imps.every((c) => c.state.game.me.word === null), 'imposter kelimeyi görmemeli');
  const word = crew[0].state.game.me.word;
  assert.ok(crew.every((c) => c.state.game.me.word === word));
  assert.ok(!JSON.stringify(imps[0].state).includes(word), 'imposter durumunda kelime sızmamalı');
  assert.ok(!JSON.stringify(crew[0].state).includes('"imposters"'), 'masuma imposter listesi sızmamalı');
  const firstSpeaker = cs[0].state.game.speakOrder[0];
  assert.ok(crew.some((c) => c.state.meId === firstSpeaker), 'ilk konuşan imposter olmamalı');

  for (const c of cs) await c.emit('ready');
  await until(() => A.state.game.phase === 'clues', 2000, 'clues');
  const byId = Object.fromEntries(cs.map((c) => [c.state.meId, c]));

  let n = 0;
  while (A.state.game.phase === 'clues') {
    const g = A.state.game;
    const cur = byId[g.currentSpeaker];
    const other = cs.find((c) => c !== cur);
    r = await other.emit('submitClue', { text: 'deneme' });
    assert.ok(!r.ok && /Sıra sende değil/.test(r.error));
    if (cur.state.game.me.role === 'crew') {
      r = await cur.emit('submitClue', { text: word });
      assert.ok(!r.ok && /kelimeyi/.test(r.error), 'kelimenin kendisi reddedilmeli');
    }
    if (n === 1) {
      r = await cur.emit('submitClue', { text: 'ipucu0' });
      assert.ok(!r.ok && /zaten söylendi/.test(r.error), 'tekrar eden ipucu reddedilmeli');
    }
    r = await cur.emit('submitClue', { text: `ipucu${n}` });
    assert.ok(r.ok, r.error);
    n++;
    await until(() => A.state.game.clues.length === n || A.state.game.phase !== 'clues');
  }
  assert.equal(n, 10, '5 oyuncu x 2 tur = 10 ipucu');
  await until(() => A.state.game.phase === 'voting');
  assert.equal(A.state.game.voting.slots, 2);
  console.log('✓ ipucu turları (sıra, sızıntı, tekrar kontrolleri)');

  // Oylama: herkes iki imposter'ı seçsin (imposter'lar kendine oy veremez)
  const impIds = imps.map((c) => c.state.meId);
  r = await A.emit('vote', { targets: [A.state.meId, impIds[0]] });
  assert.ok(!r.ok);
  r = await A.emit('vote', { targets: [impIds[0]] });
  assert.ok(!r.ok && /Tam olarak 2/.test(r.error));
  for (const c of cs) {
    const me = c.state.meId;
    let targets = impIds.filter((x) => x !== me);
    if (targets.length < 2) targets.push(crew.find((x) => x.state.meId !== me).state.meId);
    r = await c.emit('vote', { targets });
    assert.ok(r.ok, r.error);
    // Oy kapanmadan önce oylar gizli olmalı
    if (c !== cs[cs.length - 1]) assert.ok(!JSON.stringify(B.state.game.voting || {}).includes('"votes"'));
  }
  await until(() => A.state.game.phase === 'voteResult', 2000, 'voteResult');
  const vr = A.state.game.voteRounds[0];
  assert.deepEqual([...vr.eliminatedNow].sort(), [...impIds].sort(), 'iki imposter elenmeli');
  assert.ok((await A.emit('continue')).ok);
  await until(() => A.state.game.phase === 'guess');
  r = await crew[0].emit('guess', { text: 'x' });
  assert.ok(!r.ok);
  await imps[0].emit('guess', { text: 'yanlış tahmin' });
  await imps[1].emit('guess', { text: 'yanlis' });
  await until(() => A.state.game.phase === 'end', 2000, 'end');
  assert.equal(A.state.game.result.crewWins, true);
  assert.ok(crew.every((c) => c.state.players.find((p) => p.id === c.state.meId).score === 1));
  console.log('✓ oylama, eleme, tahmin, masumlar kazandı');

  await sleep(3100); // hız sınırı penceresi sıfırlansın
  // ── Oyun 2: 1 imposter, beraberlik → tekrar oylama → kura
  assert.ok((await A.emit('resetGame')).ok);
  await until(() => A.state.game === null);
  r = await A.emit('updateSettings', { settings: { imposterCount: 1, rounds: 1 } });
  assert.ok(r.ok, r.error);
  assert.ok((await A.emit('startGame')).ok);
  await until(() => A.state.game?.phase === 'reveal');
  assert.ok((await A.emit('continue')).ok);
  await until(() => A.state.game.phase === 'clues');
  // Yönetici tüm sıraları geçsin
  for (let i = 0; i < 5; i++) {
    assert.ok((await A.emit('skipTurn')).ok);
  }
  await until(() => A.state.game.phase === 'voting');
  assert.ok(A.state.game.clues.every((c) => c.timedOut));
  const ids = cs.map((c) => c.state.meId);
  // 5 oy: A→B, B→A, C→A, D→B, E→C  => A:2 B:2 C:1 → beraberlik
  const plan = [ids[1], ids[0], ids[0], ids[1], ids[2]];
  for (let i = 0; i < 5; i++) assert.ok((await cs[i].emit('vote', { targets: [plan[i]] })).ok);
  await until(() => A.state.game.phase === 'voteResult');
  assert.ok(A.state.game.voteRounds[0].tie);
  assert.ok((await A.emit('continue')).ok);
  await until(() => A.state.game.phase === 'voting' && A.state.game.voting.revote);
  assert.deepEqual([...A.state.game.voting.candidates].sort(), [ids[0], ids[1]].sort());
  r = await Cc.emit('vote', { targets: [ids[2]] });
  assert.ok(!r.ok, 'aday olmayana oy verilemez');
  // tekrar beraberlik: A→B, B→A, C→A, D→B, E→A? → A:3... bilerek eşit yapalım: E çevrimdışı olsun
  await cs[0].emit('vote', { targets: [ids[1]] });
  await cs[1].emit('vote', { targets: [ids[0]] });
  await cs[2].emit('vote', { targets: [ids[0]] });
  await cs[3].emit('vote', { targets: [ids[1]] });
  E.s.disconnect(); // E bağlantısı koparsa oylama onu beklememeli
  await until(() => A.state.game.phase === 'voteResult', 3000, 'revote sonucu');
  const vr2 = A.state.game.voteRounds[1];
  assert.equal(vr2.lottery.length, 1, 'kura çekilmeli');
  assert.equal(A.state.game.eliminated.length, 1);
  console.log('✓ beraberlik → tekrar oylama → kura, çevrimdışı oyuncu beklenmez');

  // E geri bağlanır (aynı oturum) → koltuğunu geri alır
  const E2 = client('Ece');
  E2.sid = E.sid;
  await new Promise((r2) => E2.s.on('connect', r2));
  r = await E2.emit('joinRoom', { code, name: 'Ece', sessionId: E.sid });
  assert.ok(r.ok);
  await until(() => E2.state?.game);
  assert.equal(E2.state.meId, ids[4], 'aynı koltuğa dönmeli');
  cs[4] = E2;

  // Yönetici her an baştan başlatabilir
  assert.ok((await A.emit('resetGame')).ok);
  await until(() => cs.every((c) => c.state.game === null), 2000, 'reset');
  console.log('✓ yeniden bağlanma ve baştan başlatma');

  await sleep(3100);
  // ── Oyun 3: imposter oyundan ayrılırsa oyun iptal
  assert.ok((await A.emit('startGame')).ok);
  await until(() => cs.every((c) => c.state.game?.phase === 'reveal'));
  const imp = cs.find((c) => c.state.game.me.role === 'imposter');
  if (imp === A) {
    // yönetici imposter ise başka biri ayrılsın ve oyun devam etsin
    const leaver = cs.find((c) => c !== A);
    await leaver.emit('leave');
    await until(() => A.state.game?.participants.length === 4);
    await A.emit('leave');
    await until(() => B.state.game === null || Cc.state.game === null, 2000, 'iptal');
  } else {
    await imp.emit('leave');
    await until(() => A.state.game === null, 2000, 'iptal');
    assert.ok(A.notices.some((t) => /İMPOSTER/.test(t)));
  }
  console.log('✓ imposter ayrılınca oyun iptal');

  // Kick
  const room = rooms.get(code);
  const host = cs.find((c) => c.state?.meId === room.hostId);
  const victim = cs.find((c) => c !== host && room.players.has(c.state?.meId));
  let kicked = false;
  victim.s.on('kicked', () => (kicked = true));
  assert.ok((await host.emit('kick', { playerId: victim.state.meId })).ok);
  await until(() => kicked);
  console.log('✓ oyuncu atma');

  for (const c of cs) c.s.disconnect();
  E.s.disconnect();
  server.close();
  console.log('\n🎉 Tüm testler geçti');
  process.exit(0);
}

main().catch((e) => {
  console.error('❌', e);
  process.exit(1);
});
