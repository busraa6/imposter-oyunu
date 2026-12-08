(() => {
  'use strict';

  // ───────────────────────── Sabitler & yardımcılar ─────────────────────────
  const AVATARS = ['🐱', '🐶', '🦊', '🐼', '🐸', '🐵', '🐰', '🐻', '🐨', '🐯', '🦁', '🐮', '🐷', '🐧', '🐤', '🦄', '🐙', '🦖', '🐢', '🐝', '🦉', '🐹', '🦔', '🐳'];
  const REACTIONS = ['😂', '🤔', '😱', '👀', '🤫', '👍', '😈', '❤️'];
  const $ = (s) => document.querySelector(s);

  /** Güvenli DOM üretici: metinler her zaman textContent olarak eklenir (XSS yok). */
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'text') el.textContent = v;
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem('imp_' + k);
        return v == null ? d : JSON.parse(v);
      } catch {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem('imp_' + k, JSON.stringify(v));
      } catch {}
    },
  };
  const ss = {
    get(k) {
      try {
        return sessionStorage.getItem('imp_' + k);
      } catch {
        return null;
      }
    },
    set(k, v) {
      try {
        if (v == null) sessionStorage.removeItem('imp_' + k);
        else sessionStorage.setItem('imp_' + k, v);
      } catch {}
    },
  };
  function genId() {
    if (window.crypto?.randomUUID) return crypto.randomUUID();
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Oturum kimliği sekmeye özel: sayfa yenilenince aynı koltuğa geri dönülür.
  let SID = ss.get('sid');
  if (!SID) {
    SID = genId();
    ss.set('sid', SID);
  }

  const fmtTime = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s));
  const fmtTurn = (s) => (s % 60 === 0 ? `${s / 60} dk` : s > 60 ? `${(s / 60).toString().replace('.', ',')} dk` : `${s} sn`);
  const maxImposters = (n) => Math.max(1, Math.min(4, Math.floor((n - 1) / 2)));

  // ───────────────────────── Durum ─────────────────────────
  let S = null; // sunucudan gelen son durum
  let myRoom = null;
  let clockOffset = 0;
  let voteSel = new Set();
  let voteKey = '';
  let cardShown = false;
  let miniShown = false;
  let lastPanelKey = '';
  let prevSpeaker = null;
  let prevPhase = null;
  let prevGameId = null;
  let prevClues = 0;
  let lastTickSec = null;
  const seenClues = new Set(); // masaya daha önce konmuş ipuçları (animasyon tekrar oynamasın)
  let lastArrowsKey = '';
  let muted = store.get('muted', false);
  let busy = false;

  // ───────────────────────── Socket ─────────────────────────
  const socket = io({ reconnectionDelayMax: 4000 });

  function whenConnected(ms) {
    return new Promise((res) => {
      if (socket.connected) return res(true);
      const f = () => {
        clearTimeout(t);
        res(true);
      };
      const t = setTimeout(() => {
        socket.off('connect', f);
        res(false);
      }, ms);
      socket.once('connect', f);
    });
  }

  async function emit(ev, payload = {}, waitMs = 6000) {
    if (!(await whenConnected(waitMs))) return { ok: false, error: 'Sunucuya bağlanılamadı. İnternet bağlantını kontrol et.' };
    return new Promise((res) => {
      socket.timeout(10000).emit(ev, payload, (err, r) => res(err ? { ok: false, error: 'Sunucu yanıt vermedi, tekrar dene.' } : r || { ok: false }));
    });
  }

  socket.on('connect', async () => {
    $('#conn-banner').classList.add('hidden');
    if (myRoom) {
      const r = await emit('joinRoom', { code: myRoom, name: store.get('name', ''), avatar: profile.avatar, sessionId: SID });
      if (!r.ok) goHome(r.error || 'Odaya yeniden bağlanılamadı.');
    }
  });
  socket.on('disconnect', () => {
    if (myRoom) $('#conn-banner').classList.remove('hidden');
  });
  socket.on('state', onState);
  socket.on('notice', (n) => toast(n.text, n.type));
  socket.on('reaction', showReaction);
  socket.on('kicked', () => goHome('Yönetici seni odadan çıkardı 😢'));
  socket.on('replaced', () => {
    myRoom = null;
    showScreen('home');
    showModal({
      title: '📱 Başka sekmede açıldı',
      text: 'Bu oyuncu ile başka bir sekmeden/cihazdan bağlanıldı. Burada devam etmek için sayfayı yenile.',
      buttons: [{ label: '↻ Yenile', cls: 'btn-primary', value: true }],
    }).then(() => location.reload());
  });

  // ───────────────────────── Giriş ekranı ─────────────────────────
  const params = new URLSearchParams(location.search);
  let linkCode = (params.get('oda') || params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  const profile = { avatar: store.get('avatar', null) };
  if (!AVATARS.includes(profile.avatar)) profile.avatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];
  const nameInput = $('#name-input');
  nameInput.value = store.get('name', '');

  function renderAvatarGrid() {
    $('#avatar-preview').textContent = profile.avatar;
    $('#avatar-grid').replaceChildren(
      ...AVATARS.map((a) =>
        h('button', {
          type: 'button',
          class: a === profile.avatar ? 'active' : '',
          'aria-label': 'Avatar ' + a,
          text: a,
          onclick: () => {
            profile.avatar = a;
            store.set('avatar', a);
            renderAvatarGrid();
          },
        }),
      ),
    );
  }
  $('#avatar-preview').addEventListener('click', () => {
    profile.avatar = AVATARS[(AVATARS.indexOf(profile.avatar) + 1) % AVATARS.length];
    store.set('avatar', profile.avatar);
    renderAvatarGrid();
  });

  function setJoinMode(code) {
    linkCode = code;
    const on = code && code.length === 4;
    $('#home-actions-join').classList.toggle('hidden', !on);
    $('#home-actions-default').classList.toggle('hidden', !!on);
    $('#join-banner').classList.toggle('hidden', !on);
    if (on) $('#join-banner').replaceChildren('🎉 Davet edildin! Oda: ', h('b', { text: code }));
  }

  function homeError(msg, info = false) {
    const el = $('#home-error');
    el.textContent = msg || '';
    el.style.color = info ? 'var(--ink-soft)' : '';
  }

  function validName() {
    const name = nameInput.value.replace(/\s+/g, ' ').trim();
    if (!name) return homeError('Önce bir kullanıcı adı yaz ✍️'), nameInput.classList.add('shake'), setTimeout(() => nameInput.classList.remove('shake'), 400), nameInput.focus(), null;
    if (name.length < 2) return homeError('Kullanıcı adı en az 2 karakter olmalı.'), null;
    return name;
  }

  async function enterRoom(kind, code) {
    if (busy) return;
    const name = validName();
    if (!name) return;
    if (kind === 'join' && (!code || code.length !== 4)) return homeError('Oda kodu 4 karakter olmalı.');
    store.set('name', name);
    busy = true;
    document.querySelectorAll('#screen-home button').forEach((b) => (b.disabled = true));
    const slowT = setTimeout(() => homeError('⏳ Sunucuya bağlanılıyor… (ilk açılış 1 dakika kadar sürebilir)', true), 1500);
    const r = await emit(kind === 'create' ? 'createRoom' : 'joinRoom', { code, name, avatar: profile.avatar, sessionId: SID }, 70000);
    clearTimeout(slowT);
    busy = false;
    document.querySelectorAll('#screen-home button').forEach((b) => (b.disabled = false));
    if (!r.ok) return homeError(r.error || 'Bir şeyler ters gitti.');
    homeError('');
    myRoom = r.code;
    ss.set('room', r.code);
    history.replaceState(null, '', '?oda=' + r.code);
    lastPanelKey = '';
    showScreen('room');
    if (S) render();
  }

  $('#btn-create').addEventListener('click', () => enterRoom('create'));
  $('#btn-join-code').addEventListener('click', () => enterRoom('join', $('#code-input').value.toUpperCase().replace(/[^A-Z0-9]/g, '')));
  $('#btn-join-link').addEventListener('click', () => enterRoom('join', linkCode));
  $('#btn-new-instead').addEventListener('click', () => {
    history.replaceState(null, '', location.pathname);
    setJoinMode('');
  });
  $('#code-input').addEventListener('input', (e) => (e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4)));
  $('#code-input').addEventListener('keydown', (e) => e.key === 'Enter' && $('#btn-join-code').click());
  nameInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (linkCode) $('#btn-join-link').click();
    else if ($('#code-input').value.length === 4) $('#btn-join-code').click();
    else $('#btn-create').click();
  });

  function showScreen(which) {
    $('#screen-home').classList.toggle('hidden', which !== 'home');
    $('#screen-room').classList.toggle('hidden', which !== 'room');
    window.scrollTo(0, 0);
  }

  function goHome(msg) {
    myRoom = null;
    S = null;
    ss.set('room', null);
    lastPanelKey = '';
    history.replaceState(null, '', location.pathname);
    setJoinMode('');
    $('#conn-banner').classList.add('hidden');
    showScreen('home');
    homeError(msg || '');
  }

  // ───────────────────────── Durum güncellemesi ─────────────────────────
  function onState(s) {
    if (!myRoom || s.code !== myRoom) return;
    clockOffset = s.serverNow - Date.now();
    S = s;
    const g = s.game;
    if ((g?.id || null) !== prevGameId) {
      prevGameId = g?.id || null;
      cardShown = false;
      miniShown = false;
      voteSel.clear();
      prevClues = 0;
      if (g) sfx('start');
    }
    if (g) {
      if (g.phase === 'clues' && g.currentSpeaker === s.meId && prevSpeaker !== s.meId) {
        sfx('turn');
        navigator.vibrate?.(200);
        toast('✍️ Sıra sende!', 'ok');
      }
      if (g.clues.length > prevClues) sfx('pop');
      prevClues = g.clues.length;
      if (g.phase === 'voting' && prevPhase !== 'voting') sfx('start');
      if (g.phase === 'voteResult' && prevPhase !== 'voteResult') sfx('reveal');
      if (g.phase === 'end' && prevPhase !== 'end') {
        const won = g.me.role === 'imposter' ? !g.result.crewWins : g.me.role === 'crew' ? g.result.crewWins : null;
        sfx(won === false ? 'lose' : 'win');
        if (won !== false) confetti();
      }
      const vk = g.id + '|' + g.voteRounds.length;
      if (vk !== voteKey) {
        voteKey = vk;
        voteSel.clear();
      }
    }
    prevSpeaker = g?.currentSpeaker || null;
    prevPhase = g?.phase || null;
    render();
  }

  const isHost = () => S && S.hostId === S.meId;
  function info(id) {
    const p = S.players.find((x) => x.id === id);
    const r = S.game?.roster?.[id];
    return {
      id,
      name: p?.name ?? r?.name ?? '?',
      avatar: p?.avatar ?? r?.avatar ?? '👤',
      color: p?.color ?? r?.color ?? '#ddd',
      connected: !!p?.connected,
      left: !p,
      score: p?.score ?? 0,
    };
  }
  const nameOf = (id) => info(id).name;

  function seatIds() {
    if (S.game) return S.game.participants;
    return S.players.filter((p) => !p.spectator).map((p) => p.id);
  }

  function layout(ids) {
    const n = ids.length;
    const meIdx = ids.indexOf(S.meId);
    const pos = {};
    ids.forEach((id, i) => {
      const rel = meIdx >= 0 ? (i - meIdx + n) % n : i;
      const a = Math.PI / 2 + (rel * 2 * Math.PI) / n;
      pos[id] = { a, x: 50 + 40 * Math.cos(a), y: 50 + 40 * Math.sin(a) };
    });
    return pos;
  }

  // ───────────────────────── Çizim ─────────────────────────
  function render() {
    if (!S) return;
    $('#room-code').textContent = S.code;
    $('#btn-restart').classList.toggle('hidden', !(isHost() && S.game && S.game.phase !== 'end'));
    $('#btn-sound').textContent = muted ? '🔇' : '🔊';
    renderTable();
    renderPanel();
    liveUpdate();
    renderLog();
    const specs = S.players.filter((p) => p.spectator);
    $('#spectators').textContent = specs.length ? `👀 İzleyenler (sonraki oyunda katılacak): ${specs.map((p) => p.name).join(', ')}` : '';
    tick();
  }

  function renderTable() {
    const g = S.game;
    const ids = seatIds();
    const pos = layout(ids);
    $('#table').classList.toggle('many', ids.length > 9);

    const lastRound = g?.voteRounds?.[g.voteRounds.length - 1];
    const showVotes = g && (g.phase === 'voteResult' || g.phase === 'end') && lastRound;
    const elimVisible = g && ['voteResult', 'guess', 'end'].includes(g.phase);

    // Koltuklar
    const seats = ids.map((id) => {
      const p = info(id);
      const { x, y } = pos[id];
      const cls = ['seat'];
      if (id === S.meId) cls.push('me');
      if (!p.connected) cls.push('offline');
      const speaking = g?.phase === 'clues' && g.currentSpeaker === id;
      if (speaking) cls.push('speaking');
      if (elimVisible && g.eliminated.includes(id)) cls.push('eliminated');
      if (g?.phase === 'end' && g.result.imposters.includes(id)) cls.push('imposter-reveal');
      const canVote = g?.phase === 'voting' && g.me.participant && !g.voting.myVote && id !== S.meId && g.voting.candidates.includes(id);
      if (canVote) cls.push('selectable');
      if (canVote && voteSel.has(id)) cls.push('selected');

      const badges = [];
      if (S.hostId === id) badges.push(h('span', { class: 'badge tl', title: 'Oda yöneticisi', text: '👑' }));
      if (!p.connected) badges.push(h('span', { class: 'badge tr', title: 'Çevrimdışı', text: '📴' }));
      else if (g?.phase === 'reveal' && g.readyIds.includes(id)) badges.push(h('span', { class: 'badge tr', text: '✅' }));
      else if (g?.phase === 'voting' && g.voting.votedIds.includes(id)) badges.push(h('span', { class: 'badge tr', title: 'Oy verdi', text: '🗳️' }));
      else if (g?.phase === 'end' && g.result.imposters.includes(id)) badges.push(h('span', { class: 'badge tr', text: '😈' }));
      if (g?.phase === 'clues') {
        const oi = g.speakOrder.indexOf(id);
        if (oi > -1) badges.push(h('span', { class: 'badge bl order', text: oi + 1 }));
      }
      if (showVotes && lastRound.counts[id] > 0) badges.push(h('span', { class: 'badge br votes', text: lastRound.counts[id] }));

      return h(
        'div',
        {
          class: cls.join(' '),
          style: `left:${x}%;top:${y}%`,
          'data-id': id,
          onclick: canVote ? () => toggleVote(id) : null,
        },
        h('div', { class: 'avatar', style: `--c:${p.color}` }, p.avatar, speaking ? h('div', { class: 'ring js-ring' }) : null, badges),
        h('div', { class: 'seat-name', title: p.name, text: id === S.meId ? `${p.name} (sen)` : p.name }),
      );
    });
    $('#seats').replaceChildren(...seats);

    // Masadaki ipucu kartları (her oyuncunun son ipucu)
    const clueEls = [];
    if (g) {
      const last = {};
      for (const c of g.clues) last[c.playerId] = c;
      for (const id of ids) {
        const c = last[id];
        if (!c) continue;
        const a = pos[id].a;
        const cr = window.innerWidth < 520 ? 21 : 27;
        const x = 50 + cr * Math.cos(a);
        const y = 50 + cr * Math.sin(a);
        const ck = `${g.id}|${id}|${c.round}`;
        const fresh = !seenClues.has(ck);
        seenClues.add(ck);
        clueEls.push(h('div', { class: 'table-clue' + (c.timedOut ? ' timeout' : '') + (fresh ? ' new' : ''), style: `left:${x}%;top:${y}%`, title: `${nameOf(id)} (${c.round}. tur)` }, c.timedOut ? '⏰ pas' : c.text));
      }
    }
    $('#table-clues').replaceChildren(...clueEls);

    // Oy okları
    const svg = $('#arrows');
    svg.replaceChildren();
    const ak = showVotes ? `${g.id}|${g.voteRounds.length}` : '';
    svg.classList.toggle('anim', !!ak && ak !== lastArrowsKey);
    lastArrowsKey = ak;
    if (showVotes) {
      const NS = 'http://www.w3.org/2000/svg';
      const defs = document.createElementNS(NS, 'defs');
      svg.append(defs);
      let i = 0;
      for (const [voter, targets] of Object.entries(lastRound.votes)) {
        if (!pos[voter]) continue;
        const color = info(voter).color;
        const mid = `ah${i++}`;
        const marker = document.createElementNS(NS, 'marker');
        for (const [k, v] of Object.entries({ id: mid, viewBox: '0 0 10 10', refX: '7', refY: '5', markerWidth: '4', markerHeight: '4', orient: 'auto' })) marker.setAttribute(k, v);
        const tri = document.createElementNS(NS, 'path');
        tri.setAttribute('d', 'M0,0 L10,5 L0,10 z');
        tri.setAttribute('fill', color);
        marker.append(tri);
        defs.append(marker);
        for (const t of targets) {
          if (!pos[t]) continue;
          const a = pos[voter];
          const b = pos[t];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy) || 1;
          const ux = dx / len;
          const uy = dy / len;
          const sx = a.x + ux * 6;
          const sy = a.y + uy * 6;
          const ex = b.x - ux * 7.5;
          const ey = b.y - uy * 7.5;
          const mx = (sx + ex) / 2;
          const my = (sy + ey) / 2;
          const cx = mx + (50 - mx) * 0.3 - uy * 5;
          const cy = my + (50 - my) * 0.3 + ux * 5;
          const path = document.createElementNS(NS, 'path');
          path.setAttribute('d', `M${sx},${sy} Q${cx},${cy} ${ex},${ey}`);
          path.setAttribute('stroke', color);
          path.setAttribute('marker-end', `url(#${mid})`);
          svg.append(path);
        }
      }
    }

    renderCenter();
  }

  function timerEl() {
    return h('div', { class: 'timer-big js-timer' }, h('span', { class: 'js-timer-text', text: '' }));
  }

  function renderCenter() {
    const g = S.game;
    const el = $('#table-center');
    const parts = [];
    if (!g) {
      const online = S.players.filter((p) => p.connected).length;
      parts.push(h('div', { class: 'tc-title', text: '🃏 Lobi' }));
      parts.push(h('div', { class: 'tc-sub', text: `${online} oyuncu masada` }));
      parts.push(h('div', { class: 'tc-sub', text: online < 3 ? 'En az 3 kişi gerekli' : 'Başlamaya hazır!' }));
    } else {
      if (g.category && g.phase !== 'end') parts.push(h('div', { class: 'tc-cat', text: `${g.category.emoji} ${g.category.name}` }));
      switch (g.phase) {
        case 'reveal':
          parts.push(h('div', { class: 'tc-title', text: 'Kartına bak! 🤫' }), timerEl(), h('div', { class: 'tc-sub', text: `${g.readyIds.length}/${g.participants.length} hazır` }));
          break;
        case 'clues': {
          const mine = g.currentSpeaker === S.meId;
          parts.push(
            h('div', { class: 'tc-sub', text: `Tur ${g.round}/${g.rounds}` }),
            h('div', { class: 'tc-title', text: mine ? 'Sıra sende! ✍️' : `${nameOf(g.currentSpeaker)} düşünüyor…` }),
            timerEl(),
          );
          break;
        }
        case 'voting':
          parts.push(
            h('div', { class: 'tc-title', text: g.voting.revote ? '⚖️ Tekrar Oylama' : '🗳️ Oylama' }),
            timerEl(),
            h('div', { class: 'tc-sub', text: `${g.voting.votedIds.length}/${g.participants.length} oy verdi` }),
          );
          break;
        case 'voteResult': {
          const lr = g.voteRounds[g.voteRounds.length - 1];
          parts.push(
            h('div', { class: 'tc-title', text: '📢 Oylar açıklandı!' }),
            h('div', { class: 'tc-sub', text: lr.tie ? 'Beraberlik!' : lr.eliminatedNow.length ? `Elenen: ${lr.eliminatedNow.map(nameOf).join(', ')}` : lr.note || 'Kimse elenmedi' }),
            timerEl(),
          );
          break;
        }
        case 'guess':
          parts.push(h('div', { class: 'tc-title', text: '🎯 Son Tahmin' }), timerEl(), h('div', { class: 'tc-sub', text: 'İmposter kelimeyi tahmin ediyor…' }));
          break;
        case 'end':
          parts.push(
            h('div', { class: 'tc-title', text: g.result.crewWins ? '🎉 Masumlar kazandı!' : '😈 İmposter kazandı!' }),
            h('div', { class: 'tc-sub', text: 'Kelime:' }),
            h('div', { class: 'tc-cat', text: g.result.word }),
          );
          break;
      }
    }
    el.replaceChildren(...parts);
  }

  // ───────────────────────── Panel ─────────────────────────
  function panelKey() {
    const g = S.game;
    const host = isHost();
    if (!g) return `lobby|${host}|${S.hostId}|${JSON.stringify(S.settings)}|${S.players.map((p) => p.id + p.name + p.connected + p.score + p.spectator).join(',')}`;
    switch (g.phase) {
      case 'reveal':
        return `reveal|${g.id}|${host}|${g.readyIds.includes(S.meId)}`;
      case 'clues':
        return `clues|${g.id}|${g.round}|${g.turnIndex}|${g.currentSpeaker}|${host}|${g.speakOrder.join()}|${miniShown}`;
      case 'voting':
        return `voting|${g.id}|${g.voteRounds.length}|${!!g.voting.myVote}|${g.voting.candidates.join()}|${host}|${miniShown}`;
      case 'voteResult':
        return `vr|${g.id}|${g.voteRounds.length}|${host}`;
      case 'guess':
        return `guess|${g.id}|${!!g.guess.mine}|${miniShown}`;
      case 'end':
        return `end|${g.id}|${host}|${S.players.map((p) => p.id + p.score + p.connected).join()}`;
    }
    return 'x';
  }

  function renderPanel(force) {
    const key = panelKey();
    if (!force && key === lastPanelKey) return;
    lastPanelKey = key;
    const g = S.game;
    let content;
    if (!g) content = buildLobby();
    else if (g.phase === 'reveal') content = buildReveal();
    else if (g.phase === 'clues') content = buildClues();
    else if (g.phase === 'voting') content = buildVoting();
    else if (g.phase === 'voteResult') content = buildVoteResult();
    else if (g.phase === 'guess') content = buildGuess();
    else content = buildEnd();
    const panel = $('#panel');
    const focused = document.activeElement?.id;
    panel.replaceChildren(content);
    if (focused) document.getElementById(focused)?.focus();
  }

  /** Paneli yeniden kurmadan değişen sayaçları günceller (tıklamalar kaybolmasın). */
  function liveUpdate() {
    const g = S.game;
    if (!g) return;
    if (g.phase === 'reveal') {
      document.querySelectorAll('.js-ready-count').forEach((el) => (el.textContent = `${g.readyIds.length}/${g.participants.length}`));
    }
    if (g.phase === 'voting') {
      const waiting = g.participants.filter((id) => !g.voting.votedIds.includes(id) && info(id).connected);
      document.querySelectorAll('.js-waiting').forEach((el) => (el.textContent = waiting.length ? `⏳ Beklenenler: ${waiting.map(nameOf).join(', ')}` : ''));
    }
  }

  async function act(ev, payload, okMsg) {
    const r = await emit(ev, payload);
    if (!r.ok && r.error) toast(r.error, 'error');
    else if (r.ok && okMsg) toast(okMsg, 'ok');
    return r;
  }

  function shareBox() {
    const url = `${location.origin}/?oda=${S.code}`;
    return h(
      'div',
      { class: 'share-box' },
      h('div', { class: 'link', title: url, text: url.replace(/^https?:\/\//, '') }),
      h('button', { class: 'btn btn-sm btn-primary', onclick: copyLink, text: '📋 Kopyala' }),
      navigator.share ? h('button', { class: 'btn btn-sm btn-pink', onclick: shareLink, text: '📤' }) : null,
    );
  }

  function buildLobby() {
    const host = isHost();
    const st = S.settings;
    const online = S.players.filter((p) => p.connected);
    const n = online.length;
    const maxImp = maxImposters(n);
    const set = (patch) => act('updateSettings', { settings: patch });
    const hostName = S.hostId ? nameOf(S.hostId) : '?';

    const catChips = [
      h('button', { class: 'chip' + (st.categories.length === 0 ? ' active' : ''), disabled: !host, onclick: () => set({ categories: [] }), text: '🎲 Karışık (hepsi)' }),
      ...S.categories.map((c) => {
        const on = st.categories.includes(c.key);
        return h('button', {
          class: 'chip' + (on ? ' active' : ''),
          disabled: !host,
          onclick: () => set({ categories: on ? st.categories.filter((k) => k !== c.key) : [...st.categories, c.key] }),
          text: `${c.emoji} ${c.name}`,
        });
      }),
    ];

    let problem = null;
    if (n < S.limits.min) problem = `Başlamak için en az ${S.limits.min} çevrimiçi oyuncu gerekli (şu an ${n}). Linki paylaş! 👇`;
    else if (st.imposterCount > maxImp) problem = `${st.imposterCount} imposter için en az ${st.imposterCount * 2 + 1} oyuncu gerekli. İmposter sayısını azalt.`;

    const players = S.players.map((p) =>
      h(
        'li',
        { class: p.connected ? '' : 'off' },
        h('span', { class: 'pl-av', style: `background:${p.color}`, text: p.avatar }),
        h('span', { class: 'pl-name', title: p.name }, p.name, p.id === S.meId ? ' (sen)' : '', S.hostId === p.id ? ' 👑' : '', p.connected ? '' : ' 📴', p.spectator ? ' 👀' : ''),
        h('span', { class: 'pl-score', title: 'Puan', text: `⭐ ${p.score}` }),
        host && p.id !== S.meId
          ? h('button', {
              class: 'kick',
              title: 'Odadan çıkar',
              text: '✕',
              onclick: async () => {
                if (await confirmBox(`${p.name} odadan çıkarılsın mı?`, 'Çıkar')) act('kick', { playerId: p.id });
              },
            })
          : null,
      ),
    );

    return h(
      'div',
      { class: 'stack' },
      h('h2', { text: '🎮 Oyun Lobisi' }),
      h('p', { class: 'hint', text: 'Arkadaşlarına bu linki gönder, isimlerini yazıp hemen katılsınlar:' }),
      shareBox(),
      h('h3', { text: `👥 Oyuncular (${S.players.length}/${S.limits.max})` }),
      h('ul', { class: 'player-list' }, players),
      h('h3', {}, '⚙️ Ayarlar ', host ? null : h('span', { class: 'hint', text: '(sadece yönetici değiştirebilir)' })),
      h('div', { class: 'field-label', style: 'margin-top:0', text: 'Kelime kategorisi' }),
      h('div', { class: 'chips' }, catChips),
      h(
        'div',
        { class: 'setting-row' },
        h('div', {}, h('b', { text: '😈 İmposter sayısı' }), h('div', { class: 'hint', text: `${n} oyuncu için en fazla ${maxImp}` })),
        h(
          'div',
          { class: 'stepper' },
          h('button', { disabled: !host || st.imposterCount <= 1, onclick: () => set({ imposterCount: st.imposterCount - 1 }), text: '−' }),
          h('b', { text: st.imposterCount }),
          h('button', { disabled: !host || st.imposterCount >= S.limits.maxImposters, onclick: () => set({ imposterCount: st.imposterCount + 1 }), text: '+' }),
        ),
      ),
      h('div', { class: 'field-label', text: '⏱️ Düşünme süresi (kişi başı)' }),
      h('div', { class: 'chips' }, S.limits.turnTimes.map((t) => h('button', { class: 'chip' + (st.turnTime === t ? ' active' : ''), disabled: !host, onclick: () => set({ turnTime: t }), text: fmtTurn(t) }))),
      h('div', { class: 'field-label', text: '🔁 İpucu turu sayısı' }),
      h('div', { class: 'chips' }, S.limits.rounds.map((r) => h('button', { class: 'chip' + (st.rounds === r ? ' active' : ''), disabled: !host, onclick: () => set({ rounds: r }), text: `${r} tur` }))),
      h(
        'label',
        { class: 'toggle' + (host ? '' : ' disabled'), style: 'margin-top:10px' },
        h('input', { type: 'checkbox', checked: st.imposterHint, disabled: !host, onchange: (e) => set({ imposterHint: e.target.checked }) }),
        h('span', { class: 'sw' }),
        h('span', { text: "İmposter kategoriyi görsün (ipucu)" }),
      ),
      problem ? h('div', { class: 'warn-box', text: '⚠️ ' + problem }) : null,
      host
        ? h('button', { class: 'btn btn-mint btn-lg', disabled: !!problem, onclick: () => act('startGame'), text: '🚀 Oyunu Başlat' })
        : h('div', { class: 'info-box', text: `⏳ Yönetici ${hostName} oyunu başlatınca kartlar dağıtılacak…` }),
      host && S.players.some((p) => p.score > 0)
        ? h('button', {
            class: 'btn-link',
            text: '🧹 Puanları sıfırla',
            onclick: async () => {
              if (await confirmBox('Tüm puanlar sıfırlansın mı?', 'Sıfırla')) act('resetScores');
            },
          })
        : null,
    );
  }

  function cardBack() {
    const g = S.game;
    if (g.me.role === 'imposter') {
      return h(
        'div',
        { class: 'flip-face flip-back imp' },
        h('div', { style: 'font-size:2.2rem', text: '😈' }),
        h('div', { class: 'word', text: "SEN İMPOSTER'SIN!" }),
        h('div', { style: 'font-weight:800;margin-top:6px', text: g.category ? `Kategori: ${g.category.emoji} ${g.category.name}` : 'Kategori ipucu yok 🙈' }),
        g.imposterCount > 1 ? h('div', { style: 'font-size:.85rem;margin-top:4px', text: `Bu oyunda ${g.imposterCount} imposter var.` }) : null,
      );
    }
    return h(
      'div',
      { class: 'flip-face flip-back' },
      h('div', { class: 'muted', style: 'font-weight:800', text: 'Gizli kelime' }),
      h('div', { class: 'word', text: g.me.word }),
      g.category ? h('div', { class: 'tc-cat', style: 'margin-top:8px;background:#efe8ff', text: `${g.category.emoji} ${g.category.name}` }) : null,
    );
  }

  function miniCard() {
    const g = S.game;
    if (!g.me.participant) return h('div', { class: 'mini-card' }, h('span', { text: '👀 İzleyicisin, kelimeyi göremezsin.' }));
    const imp = g.me.role === 'imposter';
    return h(
      'div',
      { class: 'mini-card' },
      h('span', { text: '🃏 Kartın:' }),
      h('span', { class: 'secret' + (imp ? ' imp' : '') + (miniShown ? '' : ' blur'), text: imp ? "İMPOSTER 😈" : g.me.word }),
      h('button', {
        class: 'btn btn-sm btn-secondary',
        text: miniShown ? '🙈 Gizle' : '👁️ Göster',
        onclick: () => {
          miniShown = !miniShown;
          renderPanel(true);
        },
      }),
    );
  }

  function buildReveal() {
    const g = S.game;
    if (!g.me.participant) {
      return h('div', { class: 'stack' }, h('h2', { text: '👀 Oyun başladı' }), h('p', { text: 'Bu oyunu izliyorsun. Bir sonraki oyunda sen de masaya oturacaksın!' }));
    }
    const ready = g.readyIds.includes(S.meId);
    const flip = h(
      'div',
      {
        class: 'flip' + (cardShown ? ' flipped' : ''),
        role: 'button',
        tabindex: '0',
        'aria-label': 'Kartı çevir',
        onclick: (e) => {
          cardShown = !cardShown;
          e.currentTarget.classList.toggle('flipped', cardShown);
          sfx('click');
        },
      },
      h('div', { class: 'flip-inner' }, h('div', { class: 'flip-face flip-front' }, h('div', { class: 'big', text: '🤫' }), h('div', { text: 'Bakmak için dokun' })), cardBack()),
    );
    return h(
      'div',
      { class: 'stack' },
      h('h2', { text: '🃏 Kartın geldi!' }),
      h('p', { class: 'hint', text: 'Karta dokun, gizlice bak, sonra tekrar dokunup kapat. Kimseye gösterme!' }),
      flip,
      h(
        'button',
        {
          class: 'btn btn-mint btn-lg',
          disabled: ready,
          onclick: (e) => {
            e.currentTarget.disabled = true;
            act('ready');
          },
        },
        ready ? '✅ Hazırsın — bekleniyor ' : '✅ Gördüm, hazırım! ',
        h('span', { class: 'js-ready-count' }),
      ),
      isHost() ? h('button', { class: 'btn-link', onclick: () => act('continue'), text: '⏩ Herkesi bekleme, ipucu turunu başlat' }) : null,
    );
  }

  function inputForm({ id, placeholder, max, button, onSubmit }) {
    const input = h('input', { id, class: 'input', maxlength: max, placeholder, autocomplete: 'off', enterkeyhint: 'send', spellcheck: 'false' });
    const err = h('p', { class: 'error-text' });
    const btn = h('button', { class: 'btn btn-pink', type: 'submit', text: button });
    const form = h(
      'form',
      {
        class: 'clue-form',
        onsubmit: async (e) => {
          e.preventDefault();
          const text = input.value.trim();
          if (!text) {
            err.textContent = 'Bir şey yazmalısın ✍️';
            input.classList.add('shake');
            setTimeout(() => input.classList.remove('shake'), 400);
            return;
          }
          btn.disabled = true;
          const r = await onSubmit(text);
          btn.disabled = false;
          if (!r.ok) {
            err.textContent = r.error || 'Gönderilemedi.';
            input.classList.add('shake');
            setTimeout(() => input.classList.remove('shake'), 400);
            input.focus();
          }
        },
      },
      input,
      btn,
    );
    setTimeout(() => input.focus({ preventScroll: true }), 50);
    return [form, err];
  }

  function buildClues() {
    const g = S.game;
    const mine = g.currentSpeaker === S.meId;
    const imp = g.me.role === 'imposter';
    const roundClues = new Set(g.clues.filter((c) => c.round === g.round).map((c) => c.playerId));
    const order = h(
      'div',
      { class: 'order-list' },
      g.speakOrder.map((id, i) => h('span', { class: id === g.currentSpeaker ? 'cur' : roundClues.has(id) ? 'done' : '', text: `${i + 1}. ${nameOf(id)}` })),
    );
    const parts = [miniCard()];
    if (mine) {
      parts.push(
        h(
          'div',
          { class: 'your-turn stack' },
          h('h2', { text: '✍️ Sıra sende!' }),
          h('p', {
            text: imp
              ? 'Belli etme 😈 Diğerlerinin ipuçlarına uyan, ama seni ele vermeyecek bir kelime yaz.'
              : 'Gizli kelimeyi çağrıştıran TEK bir kelime yaz. Çok açık verirsen imposter kelimeyi kapar!',
          }),
          ...inputForm({ id: 'clue-input', placeholder: 'İpucu kelimen…', max: 30, button: 'Gönder', onSubmit: (text) => emit('submitClue', { text }) }),
        ),
      );
    } else if (g.me.participant) {
      parts.push(h('h2', { text: `💭 ${nameOf(g.currentSpeaker)} düşünüyor…` }), h('p', { class: 'hint', text: 'İpuçlarını dikkatle takip et. Kim kelimeyi bilmiyor gibi?' }));
    } else {
      parts.push(h('h2', { text: `💭 ${nameOf(g.currentSpeaker)} düşünüyor…` }), h('p', { class: 'hint', text: 'İzleyicisin 👀 Sonraki oyunda katılacaksın.' }));
    }
    parts.push(h('h3', { text: `🔢 Konuşma sırası — Tur ${g.round}/${g.rounds}` }), order);
    if (isHost())
      parts.push(
        h('button', {
          class: 'btn btn-sm btn-secondary',
          style: 'margin-top:12px',
          text: '⏭ Sırayı geç',
          onclick: async () => {
            if (await confirmBox(`${nameOf(g.currentSpeaker)} sırası geçilsin mi?`, 'Geç')) act('skipTurn');
          },
        }),
      );
    return h('div', { class: 'stack' }, parts);
  }

  function toggleVote(id) {
    const g = S.game;
    if (!g || g.phase !== 'voting' || g.voting.myVote) return;
    const slots = g.voting.slots;
    if (voteSel.has(id)) voteSel.delete(id);
    else if (voteSel.size < slots) voteSel.add(id);
    else if (slots === 1) {
      voteSel.clear();
      voteSel.add(id);
    } else return toast(`En fazla ${slots} kişi seçebilirsin. Önce birini kaldır.`, 'warn');
    sfx('click');
    renderTable();
    renderPanel(true);
  }

  function buildVoting() {
    const g = S.game;
    const v = g.voting;
    const parts = [miniCard()];
    parts.push(h('h2', { text: v.revote ? '⚖️ Tekrar Oylama!' : '🗳️ Oylama Zamanı!' }));
    parts.push(
      h('p', {
        text: v.revote
          ? `Berabere kalanlar arasından ${v.slots} kişi seç.`
          : v.slots === 1
            ? 'İmposter olduğunu düşündüğün kişiyi seç.'
            : `Bu oyunda ${v.slots} imposter var: ${v.slots} kişi seçmelisin.`,
      }),
    );
    parts.push(h('p', { class: 'hint', text: '🗣️ Sesli tartışabilirsiniz! Oylar herkes kilitleyince aynı anda açıklanır. Masadaki avatarlara da dokunarak seçebilirsin.' }));

    if (g.me.participant && !v.myVote) {
      const cands = v.candidates.filter((id) => id !== S.meId);
      parts.push(
        h(
          'div',
          { class: 'cand-grid' },
          cands.map((id) => {
            const p = info(id);
            return h('button', { class: 'cand' + (voteSel.has(id) ? ' sel' : ''), onclick: () => toggleVote(id) }, h('span', { class: 'e', text: p.avatar }), h('span', { text: p.name }));
          }),
        ),
      );
      parts.push(
        h('button', {
          class: 'btn btn-pink btn-lg',
          disabled: voteSel.size !== v.slots,
          text: `🔒 Oyumu Kilitle (${voteSel.size}/${v.slots})`,
          onclick: async (e) => {
            e.currentTarget.disabled = true;
            const r = await act('vote', { targets: [...voteSel] });
            if (!r.ok) e.currentTarget.disabled = false;
          },
        }),
      );
    } else if (v.myVote) {
      parts.push(h('div', { class: 'info-box', text: `🔒 Oyun kilitlendi: ${v.myVote.map(nameOf).join(', ')}` }));
    } else {
      parts.push(h('div', { class: 'info-box', text: '👀 İzleyiciler oy veremez.' }));
    }
    parts.push(h('p', { class: 'hint js-waiting' }));
    return h('div', { class: 'stack' }, parts);
  }

  function tallyList(round) {
    const max = Math.max(1, ...Object.values(round.counts));
    const ids = [...round.candidates].sort((a, b) => round.counts[b] - round.counts[a]);
    return h(
      'ul',
      { class: 'tally' },
      ids.map((id) =>
        h(
          'li',
          { class: round.eliminatedNow.includes(id) ? 'out' : '' },
          h('span', { class: 'who', text: `${info(id).avatar} ${nameOf(id)}` }),
          h('span', { class: 'bar' }, h('i', { style: `width:${(round.counts[id] / max) * 100}%` })),
          h('b', { text: round.counts[id] }),
        ),
      ),
    );
  }

  function whoVotedWhom(round) {
    const entries = Object.entries(round.votes);
    if (!entries.length) return h('p', { class: 'hint', text: 'Kimse oy vermedi.' });
    return h(
      'ul',
      { class: 'player-list' },
      entries.map(([voter, ts]) => h('li', {}, h('span', { class: 'pl-av', style: `background:${info(voter).color}`, text: info(voter).avatar }), h('span', { class: 'pl-name', text: `${nameOf(voter)} ➜ ${ts.map(nameOf).join(', ')}` }))),
    );
  }

  function buildVoteResult() {
    const g = S.game;
    const lr = g.voteRounds[g.voteRounds.length - 1];
    const parts = [h('h2', { text: '📢 Oylar Açıklandı!' }), tallyList(lr)];
    if (lr.tie) parts.push(h('div', { class: 'warn-box', text: '⚖️ ' + lr.note }));
    else {
      if (lr.lottery?.length) parts.push(h('div', { class: 'warn-box', text: `🎲 ${lr.note} Kura: ${lr.lottery.map(nameOf).join(', ')}` }));
      else if (lr.note) parts.push(h('div', { class: 'warn-box', text: lr.note }));
      if (g.eliminated.length) parts.push(h('div', { class: 'info-box', text: `❌ Elenen${g.eliminated.length > 1 ? 'ler' : ''}: ${g.eliminated.map(nameOf).join(', ')}` }));
      parts.push(h('p', { class: 'hint', text: '🤫 İmposter kimdi? Önce imposter son tahminini yapacak, sonra her şey ortaya çıkacak!' }));
    }
    parts.push(h('h3', { text: '👉 Kim kimi gösterdi?' }), whoVotedWhom(lr));
    if (isHost()) parts.push(h('button', { class: 'btn btn-primary btn-block', style: 'margin-top:10px', onclick: () => act('continue'), text: '▶ Devam' }));
    return h('div', { class: 'stack' }, parts);
  }

  function buildGuess() {
    const g = S.game;
    const imp = g.me.role === 'imposter';
    if (imp && !g.guess.mine) {
      return h(
        'div',
        { class: 'stack' },
        h(
          'div',
          { class: 'your-turn stack' },
          h('h2', { text: '🎯 Son şansın!' }),
          h('p', { text: 'Gizli kelimeyi tahmin et! Bilirsen yakalanmış olsan bile kazanırsın 😈' }),
          g.category ? h('p', { class: 'hint', text: `Kategori: ${g.category.emoji} ${g.category.name}` }) : null,
          ...inputForm({ id: 'guess-input', placeholder: 'Bence kelime…', max: 40, button: 'Tahmin Et', onSubmit: (text) => emit('guess', { text }) }),
        ),
        h('h3', { text: '📝 İpuçlarını hatırla' }),
        h('div', { class: 'order-list' }, g.clues.filter((c) => !c.timedOut).map((c) => h('span', { text: c.text }))),
      );
    }
    if (imp) return h('div', { class: 'stack' }, h('h2', { text: '🎯 Tahminin alındı!' }), h('div', { class: 'info-box', text: `Tahminin: "${g.guess.mine.text}" — sonuç birazdan!` }));
    return h(
      'div',
      { class: 'stack' },
      miniCard(),
      h('h2', { text: '🤔 İmposter tahmin ediyor…' }),
      h('p', { text: g.imposterCount > 1 ? "İmposter'lar gizli kelimeyi tahmin etmeye çalışıyor. Nefesler tutuldu!" : 'İmposter gizli kelimeyi tahmin etmeye çalışıyor. Nefesler tutuldu!' }),
    );
  }

  function buildEnd() {
    const g = S.game;
    const r = g.result;
    const host = isHost();
    const innocentsOut = g.eliminated.filter((id) => !r.imposters.includes(id));
    const scores = [...S.players].sort((a, b) => b.score - a.score);
    return h(
      'div',
      { class: 'stack' },
      h('div', { class: 'banner ' + (r.crewWins ? 'crew' : 'imp') }, h('h2', { text: r.crewWins ? '🎉 Masumlar Kazandı!' : '😈 İmposter Kazandı!' }), h('p', { text: r.reason })),
      h('div', { class: 'reveal-word' }, h('div', { class: 'hint', text: 'Gizli kelime' }), h('div', { class: 'word', text: r.word }), g.category ? h('div', { class: 'hint', text: `${g.category.emoji} ${g.category.name}` }) : null),
      h('h3', { text: r.imposters.length > 1 ? "😈 İmposter'lar" : '😈 İmposter' }),
      h(
        'div',
        { class: 'imp-list' },
        r.imposters.map((id) => {
          const p = info(id);
          const caught = r.caught.includes(id);
          const gs = r.guesses[id];
          return h(
            'div',
            { class: 'imp-row' },
            h('span', { class: 'e', text: p.avatar }),
            h('div', { class: 'info' }, h('b', { text: p.name + (id === S.meId ? ' (sen)' : '') }), h('small', { text: gs ? `Tahmin: "${gs.text}" ${gs.correct ? '✅ doğru!' : '❌ yanlış'}` : 'Tahmin yapmadı ⏰' })),
            h('span', { class: 'tag ' + (caught ? 'ok' : 'bad'), text: caught ? '🚔 Yakalandı' : '🏃 Kaçtı' }),
          );
        }),
      ),
      innocentsOut.length ? h('div', { class: 'warn-box', text: `😇 Yanlışlıkla elenen masum${innocentsOut.length > 1 ? 'lar' : ''}: ${innocentsOut.map(nameOf).join(', ')}` }) : null,
      h('h3', { text: '⭐ Puan Tablosu' }),
      h(
        'ul',
        { class: 'player-list' },
        scores.map((p) =>
          h(
            'li',
            { class: p.connected ? '' : 'off' },
            h('span', { class: 'pl-av', style: `background:${p.color}`, text: p.avatar }),
            h('span', { class: 'pl-name', text: p.name + (p.id === S.meId ? ' (sen)' : '') }),
            r.points[p.id] ? h('span', { class: 'tag ok', text: `+${r.points[p.id]}` }) : null,
            h('span', { class: 'pl-score', text: `⭐ ${p.score}` }),
          ),
        ),
      ),
      h('p', { class: 'hint', text: 'Puanlar: masumlar kazanırsa her masuma +1 • kaçan imposter +2 • kelimeyi bilen imposter +1' }),
      host
        ? h(
            'div',
            { class: 'stack' },
            h('button', { class: 'btn btn-mint btn-lg', onclick: () => act('startGame'), text: '🔁 Yeni Oyun (aynı ayarlar)' }),
            h('button', { class: 'btn btn-secondary btn-block', onclick: () => act('resetGame'), text: '🏠 Lobiye dön / ayarları değiştir' }),
          )
        : h('div', { class: 'info-box', text: `⏳ Yönetici ${nameOf(S.hostId)} yeni oyunu başlatacak…` }),
    );
  }

  // ───────────────────────── İpucu günlüğü ─────────────────────────
  function renderLog() {
    const g = S.game;
    const el = $('#log');
    if (!g) {
      el.replaceChildren(
        h('h3', { text: '📖 Nasıl oynanır?' }),
        h(
          'ol',
          {},
          h('li', { text: 'Herkese aynı gizli kelime gösterilir — imposter hariç!' }),
          h('li', { text: 'Rastgele sırayla herkes kelimeyi çağrıştıran tek bir kelime yazar.' }),
          h('li', { text: 'Turlar bitince herkes aynı anda birini (imposter sayısı kadar kişiyi) gösterir.' }),
          h('li', { text: 'En çok oy alan(lar) elenir. Beraberlikte tekrar oylama, yine beraberlikte kura!' }),
          h('li', { text: 'Son olarak imposter 1 dakikada kelimeyi tahmin etmeye çalışır.' }),
          h('li', { text: 'Masumlar kazanır: tüm imposterlar yakalanır VE kelimeyi bilemezlerse.' }),
        ),
      );
      return;
    }
    const parts = [h('h3', { text: '📝 Söylenen kelimeler' })];
    if (!g.clues.length) parts.push(h('p', { class: 'hint', text: g.phase === 'reveal' ? 'Herkes kartına bakıyor…' : 'Henüz ipucu yok.' }));
    for (let r = 1; r <= g.rounds; r++) {
      const cl = g.clues.filter((c) => c.round === r);
      if (!cl.length) continue;
      parts.push(h('div', { class: 'round-h', text: `${r}. Tur` }));
      parts.push(h('ul', {}, cl.map((c) => h('li', { class: c.timedOut ? 'to' : '' }, h('span', { class: 'n', text: `${info(c.playerId).avatar} ${nameOf(c.playerId)}:` }), h('span', { class: 't', text: c.timedOut ? '⏰ süre doldu' : c.text })))));
    }
    if (g.voteRounds.length > 1 && g.phase === 'end') {
      parts.push(h('div', { class: 'round-h', text: 'İlk oylama' }), tallyList(g.voteRounds[0]));
    }
    el.replaceChildren(...parts);
  }

  // ───────────────────────── Zamanlayıcı ─────────────────────────
  function tick() {
    const g = S?.game;
    if (!g || !g.endsAt) return;
    const remMs = Math.max(0, g.endsAt - (Date.now() + clockOffset));
    const secs = Math.ceil(remMs / 1000);
    const p = g.duration ? Math.min(1, remMs / (g.duration * 1000)) : 0;
    const low = secs <= 10 && ['clues', 'voting', 'guess'].includes(g.phase);
    document.querySelectorAll('.js-timer').forEach((el) => {
      el.style.setProperty('--p', p);
      el.classList.toggle('low', low);
    });
    document.querySelectorAll('.js-timer-text').forEach((el) => (el.textContent = fmtTime(secs)));
    document.querySelectorAll('.js-ring').forEach((el) => el.style.setProperty('--p', p));
    const myMoment = (g.phase === 'clues' && g.currentSpeaker === S.meId) || (g.phase === 'guess' && g.me.role === 'imposter' && !g.guess.mine);
    if (myMoment && secs <= 5 && secs > 0 && secs !== lastTickSec) sfx('tick');
    lastTickSec = secs;
  }
  setInterval(tick, 250);

  // ───────────────────────── Tepkiler ─────────────────────────
  $('#reactions').replaceChildren(
    ...REACTIONS.map((e) =>
      h('button', {
        text: e,
        'aria-label': 'Tepki ' + e,
        onclick: () => emit('react', { emoji: e }),
      }),
    ),
  );
  function showReaction({ playerId, emoji }) {
    if (!S) return;
    const ids = seatIds();
    const pos = layout(ids)[playerId];
    if (!pos) return;
    const el = h('div', { class: 'float-emoji', style: `left:${pos.x}%;top:${pos.y - 4}%`, text: emoji });
    $('#table').append(el);
    setTimeout(() => el.remove(), 1900);
  }

  // ───────────────────────── Üst çubuk ─────────────────────────
  async function copyLink() {
    const url = `${location.origin}/?oda=${S?.code || myRoom}`;
    try {
      await navigator.clipboard.writeText(url);
      toast('🔗 Davet linki kopyalandı! Arkadaşlarına gönder.', 'ok');
    } catch {
      const input = h('input', { class: 'input', value: url, readonly: true, onfocus: (e) => e.target.select() });
      showModal({ title: '🔗 Davet linki', body: input, buttons: [{ label: 'Tamam', cls: 'btn-primary', value: true }] });
      setTimeout(() => input.select(), 50);
    }
  }
  async function shareLink() {
    const url = `${location.origin}/?oda=${S?.code || myRoom}`;
    try {
      await navigator.share({ title: 'İmposter 🕵️', text: 'Gel İmposter oynayalım! 🕵️ İçimizdeki sahtekârı bul:', url });
    } catch {}
  }
  $('#btn-room-code').addEventListener('click', copyLink);
  $('#btn-sound').addEventListener('click', () => {
    muted = !muted;
    store.set('muted', muted);
    $('#btn-sound').textContent = muted ? '🔇' : '🔊';
    if (!muted) sfx('click');
  });
  $('#btn-leave').addEventListener('click', async () => {
    const running = S?.game && S.game.phase !== 'end' && S.game.me.participant;
    if (!(await confirmBox(running ? 'Oyun devam ediyor! Ayrılırsan yerin boşalır. Emin misin?' : 'Odadan ayrılmak istediğine emin misin?', 'Ayrıl'))) return;
    await emit('leave');
    goHome('');
  });
  $('#btn-restart').addEventListener('click', async () => {
    if (await confirmBox('Oyun baştan başlatılsın mı? Mevcut oyun iptal edilip lobiye dönülecek.', '↺ Baştan Başlat')) act('resetGame');
  });

  // ───────────────────────── Toast & modal ─────────────────────────
  function toast(text, type = 'info') {
    const el = h('div', { class: 'toast ' + type, text });
    $('#toasts').append(el);
    while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 300);
    }, 3200);
  }

  function showModal({ title, text, body, buttons }) {
    return new Promise((resolve) => {
      const m = $('#modal');
      const close = (v) => {
        m.classList.add('hidden');
        m.replaceChildren();
        document.removeEventListener('keydown', onKey);
        resolve(v);
      };
      const onKey = (e) => e.key === 'Escape' && close(false);
      document.addEventListener('keydown', onKey);
      m.replaceChildren(
        h(
          'div',
          { class: 'card' },
          h('h3', { text: title }),
          text ? h('p', { text }) : null,
          body || null,
          h('div', { class: 'row' }, buttons.map((b) => h('button', { class: 'btn ' + (b.cls || 'btn-secondary'), onclick: () => close(b.value), text: b.label }))),
        ),
      );
      m.onclick = (e) => e.target === m && close(false);
      m.classList.remove('hidden');
    });
  }
  const confirmBox = (text, okLabel = 'Evet') =>
    showModal({
      title: 'Emin misin? 🤔',
      text,
      buttons: [
        { label: 'Vazgeç', cls: 'btn-secondary', value: false },
        { label: okLabel, cls: 'btn-danger', value: true },
      ],
    });

  // ───────────────────────── Ses efektleri ─────────────────────────
  const SOUNDS = {
    turn: [[660, 0, 0.15], [880, 0.15, 0.3]],
    pop: [[520, 0, 0.09, 'triangle', 0.12]],
    tick: [[1000, 0, 0.05, 'square', 0.04]],
    click: [[700, 0, 0.04, 'triangle', 0.06]],
    start: [[440, 0, 0.1], [660, 0.1, 0.2]],
    reveal: [[392, 0, 0.12], [523, 0.12, 0.12], [659, 0.24, 0.3]],
    win: [[523, 0, 0.12], [659, 0.12, 0.12], [784, 0.24, 0.12], [1047, 0.36, 0.45]],
    lose: [[392, 0, 0.2, 'triangle'], [330, 0.2, 0.2, 'triangle'], [262, 0.4, 0.5, 'triangle']],
  };
  let actx = null;
  function sfx(type) {
    if (muted || !SOUNDS[type]) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const now = actx.currentTime;
      for (const [f, t, d, wave = 'sine', vol = 0.14] of SOUNDS[type]) {
        const o = actx.createOscillator();
        const gn = actx.createGain();
        o.type = wave;
        o.frequency.value = f;
        gn.gain.setValueAtTime(0.0001, now + t);
        gn.gain.linearRampToValueAtTime(vol, now + t + 0.01);
        gn.gain.exponentialRampToValueAtTime(0.0001, now + t + d);
        o.connect(gn).connect(actx.destination);
        o.start(now + t);
        o.stop(now + t + d + 0.05);
      }
    } catch {}
  }

  // ───────────────────────── Konfeti ─────────────────────────
  function confetti() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = $('#confetti');
    const ctx = c.getContext('2d');
    c.width = innerWidth;
    c.height = innerHeight;
    const colors = ['#8b5cf6', '#ff6fa5', '#ffd166', '#34d399', '#6aa9ff'];
    const ps = Array.from({ length: 170 }, () => ({
      x: Math.random() * c.width,
      y: -20 - Math.random() * c.height * 0.5,
      vx: (Math.random() - 0.5) * 4,
      vy: 2 + Math.random() * 4,
      r: 5 + Math.random() * 6,
      c: colors[(Math.random() * colors.length) | 0],
      a: Math.random() * 6,
      va: (Math.random() - 0.5) * 0.3,
    }));
    const end = performance.now() + 3800;
    (function frame(t) {
      ctx.clearRect(0, 0, c.width, c.height);
      for (const p of ps) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.04;
        p.a += p.va;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.a);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 0.6);
        ctx.restore();
      }
      if (t < end) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, c.width, c.height);
    })(performance.now());
  }

  // ───────────────────────── Başlangıç ─────────────────────────
  renderAvatarGrid();
  setJoinMode(linkCode.length === 4 ? linkCode : '');
  // Sayfa yenilendiyse (aynı sekme, aynı oda) otomatik geri bağlan
  if (linkCode && ss.get('room') === linkCode && store.get('name', '')) {
    enterRoom('join', linkCode);
  } else if (linkCode) {
    nameInput.focus();
  }
})();
