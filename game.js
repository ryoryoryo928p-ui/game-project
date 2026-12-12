// 収容手順書 — 試作版
// ビルド不要。ブラウザで index.html を開けば動く。
(function () {
  'use strict';

  // ===== 定数 =====
  const SAVE_KEY = 'containment-protocol-save-v2';
  const STATS_KEY = 'containment-protocol-stats-v1';
  const MAX_DAMAGE = 10;      // 施設の耐久。被害がここに達すると崩壊
  const MAX_AGITATION = 6;    // 興奮がここに達すると脱走未遂
  const BREACH_DAMAGE = 2;
  const BREACH_RESET = 3;
  const TOTAL_OBSERVES = 8;    // 観察は3体で共有の回数。誰にどれだけ使うかを選ぶ
  const DEEP_OBSERVE = 3;      // 同じ怪物をこの回数目以降に観察すると、記録を照合して誤情報を暴ける
  const DEEP_AGITATION = 2;    // ただし深い観察は興奮+2（通常は+1）
  const LIES_MIN = 1, LIES_MAX = 1; // 1体あたりの誤情報の数
  const PROTOCOL_LENGTH = 3;

  const CARDS = {
    sedate:  { name: '鎮静', icon: '💉', text: '薬剤で動きを鈍らせる' },
    isolate: { name: '隔離', icon: '🚪', text: '隔壁を閉じて閉じ込める' },
    feed:    { name: '給餌', icon: '🍖', text: '餌を与えて気をそらす' },
    dark:    { name: '遮光', icon: '🌑', text: '照明をすべて落とす' },
    sound:   { name: '音響', icon: '🔊', text: '低周波音を流す' },
  };
  const CARD_IDS = Object.keys(CARDS);

  // 怪物：key は必ず手順に含まれるカード（種族の個性）
  const MONSTERS = [
    {
      id: 'K-017', name: '囁く肉塊', key: 'sound',
      desc: '壁越しに職員の声を真似る、脈打つ肉の塊。声に応えた者は二度と戻らない。',
    },
    {
      id: 'K-042', name: '影喰い', key: 'dark',
      desc: '照明の届かない隅に現れる黒い輪郭。光を当てると形を変えて逃げる。',
    },
    {
      id: 'K-108', name: '眠らない子供', key: 'sedate',
      desc: '収容室の中で延々と歩き回る少女の姿をした何か。目を閉じた記録は一度もない。',
    },
  ];

  // 手がかりの文面（「必要」「不要」はカードごとに2種類ずつ）
  const NEED_TEXT = {
    sedate:  ['麻酔の匂いに反応して動きが止まった。', '心拍が異常に速い。薬で落ち着かせる必要がありそうだ。'],
    isolate: ['扉の開閉音に強く怯えている。', '壁に囲まれると大人しくなる傾向がある。'],
    feed:    ['床を引っかき回している。何かを探しているようだ。', '過去の記録に「餌を与えると静かになる」とある。'],
    dark:    ['照明がちらつくたびに苛立っている。', '暗い隅にばかり身を寄せる。'],
    sound:   ['ある周波数の音に耳を澄ましている。', '無音の状態を嫌がっている。'],
  };
  const NONEED_TEXT = {
    sedate:  ['薬物は代謝されてしまうらしい。鎮静は無意味だ。', '前任者の記録：「鎮静剤は効かなかった」'],
    isolate: ['隔壁の存在を気にも留めていない。', '閉じ込めても変化は見られなかった。'],
    feed:    ['食物にまったく興味を示さない。', '何かを食べた痕跡が一切ない。'],
    dark:    ['明るさの変化に反応しない。', '暗闇でも明所でも様子は同じだった。'],
    sound:   ['音にはまったく反応しない。', '聴覚器官らしきものが見当たらない。'],
  };

  // ===== ユーティリティ =====
  const rand = (n) => Math.floor(Math.random() * n);
  const pick = (arr) => arr[rand(arr.length)];
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = rand(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const cn = (id) => CARDS[id].name;
  const POS = ['最初', '2番目', '最後'];

  // ===== 生成 =====
  function makeProtocol(key) {
    const others = shuffle(CARD_IDS.filter((c) => c !== key)).slice(0, PROTOCOL_LENGTH - 1);
    return shuffle([key, ...others]);
  }

  const needClue = (c) => ({ kind: 'need', text: pick(NEED_TEXT[c]) + `（→ ${cn(c)}が必要）` });
  const noneedClue = (c) => ({ kind: 'noneed', text: pick(NONEED_TEXT[c]) + `（→ ${cn(c)}は不要）` });
  const posClue = (c, i) => ({ kind: 'pos', text: `手順の${POS[i]}は「${cn(c)}」らしい。` });
  const orderClue = (a, b) => ({ kind: 'order', text: `「${cn(a)}」は「${cn(b)}」より先に行うべきだ。` });

  // 誤情報：本当の手順と食い違う手がかり。見た目は本物と同じ
  function makeLie(protocol, kind) {
    const unused = CARD_IDS.filter((c) => !protocol.includes(c));
    let lie;
    if (kind === 'need') lie = needClue(pick(unused));
    else if (kind === 'noneed') lie = noneedClue(pick(protocol));
    else if (kind === 'pos') {
      const i = rand(PROTOCOL_LENGTH);
      lie = posClue(pick(protocol.filter((c) => c !== protocol[i])), i);
    } else {
      const i = rand(PROTOCOL_LENGTH - 1);
      const j = i + 1 + rand(PROTOCOL_LENGTH - 1 - i);
      lie = orderClue(protocol[j], protocol[i]);
    }
    lie.lie = true;
    return lie;
  }

  function makeCluePool(protocol) {
    const pool = [];
    for (const c of CARD_IDS) pool.push(protocol.includes(c) ? needClue(c) : noneedClue(c));
    protocol.forEach((c, i) => pool.push(posClue(c, i)));
    for (let i = 0; i < protocol.length; i++) {
      for (let j = i + 1; j < protocol.length; j++) pool.push(orderClue(protocol[i], protocol[j]));
    }
    // 位置そのものの手がかりは強いので後ろ寄せに
    const weak = shuffle(pool.filter((p) => p.kind !== 'pos'));
    const strong = shuffle(pool.filter((p) => p.kind === 'pos'));
    return [...weak.slice(0, 4), ...shuffle([...weak.slice(4), ...strong])];
  }

  function newRun() {
    const monsters = shuffle(MONSTERS).map((m) => {
      const protocol = makeProtocol(m.key);
      const pool = makeCluePool(protocol);
      // 最初の手がかりは「必要/不要」系を1つ
      const firstIdx = pool.findIndex((p) => p.kind === 'need' || p.kind === 'noneed');
      const first = pool.splice(firstIdx, 1)[0];
      // 誤情報を観察1〜4回目あたりに混ぜる（最初から見えている手がかりは本物）
      const nLies = LIES_MIN + rand(LIES_MAX - LIES_MIN + 1);
      const kinds = shuffle(['need', 'noneed', 'pos', 'order']).slice(0, nLies);
      for (const k of kinds) pool.splice(rand(4), 0, makeLie(protocol, k));
      return {
        id: m.id,
        protocol,
        clues: [{ text: first.text }],
        cluePool: pool.map((p) => ({ text: p.text, lie: !!p.lie })),
        observed: 0,
        agitation: 0,
        attempts: 0,
      };
    });
    return {
      version: 2,
      monsters,
      observesLeft: TOTAL_OBSERVES,
      index: 0,
      damage: 0,
      contained: 0,
      slots: [],
      log: [
        { cls: 'sys', text: '収容業務を開始する。今日の対象は3体。' },
        { cls: 'sys', text: `観察できるのは3体合わせて${TOTAL_OBSERVES}回まで。記録には誤情報も混じっている。` },
      ],
      status: 'playing',
    };
  }

  // ===== ゲームロジック（画面から独立） =====
  function current(state) { return state.monsters[state.index]; }
  function monsterDef(id) { return MONSTERS.find((m) => m.id === id); }

  function addLog(state, text, cls) {
    state.log.push({ text, cls: cls || '' });
    if (state.log.length > 200) state.log.shift();
  }

  function raiseAgitation(state, n) {
    const m = current(state);
    m.agitation = Math.max(0, m.agitation + n);
    if (m.agitation >= MAX_AGITATION) {
      state.damage += BREACH_DAMAGE;
      m.agitation = BREACH_RESET;
      addLog(state, `⚠ 脱走未遂！ 収容室の壁が破られかけた。被害+${BREACH_DAMAGE}`, 'bad');
      checkCollapse(state);
    }
  }

  function checkCollapse(state) {
    if (state.damage >= MAX_DAMAGE && state.status === 'playing') {
      state.damage = MAX_DAMAGE;
      state.status = 'lost';
      addLog(state, '施設の機能が停止した。収容違反が連鎖している……', 'bad');
    }
  }

  function observeCost(m) { return m.observed + 1 >= DEEP_OBSERVE ? DEEP_AGITATION : 1; }

  function observe(state) {
    const m = current(state);
    if (state.status !== 'playing' || state.observesLeft <= 0 || m.cluePool.length === 0) return false;
    const cost = observeCost(m);
    state.observesLeft--;
    m.observed++;
    const clue = m.cluePool.shift();
    m.clues.push(clue);
    addLog(state, `観察：${clue.text}`, 'sys');
    // 深い観察：これまでの記録を照合し、誤情報をすべて暴く
    if (m.observed >= DEEP_OBSERVE) {
      const lies = m.clues.filter((c) => c.lie && !c.exposed);
      lies.forEach((c) => { c.exposed = true; });
      if (lies.length) addLog(state, `照合：記録のうち${lies.length}件が誤情報だと判明した。`, 'ok');
      else addLog(state, '照合：ここまでの記録に誤りは見つからなかった。', 'ok');
      m.verified = true;
    }
    raiseAgitation(state, cost);
    return true;
  }

  function placeCard(state, cardId) {
    if (state.status !== 'playing') return;
    if (state.slots.length >= PROTOCOL_LENGTH || state.slots.includes(cardId)) return;
    state.slots.push(cardId);
  }

  function removeSlot(state, i) {
    state.slots.splice(i, 1);
  }

  // 手順を実行。結果の配列を返す（'ok' / 'reverse' / 'none'）
  function execute(state) {
    if (state.status !== 'playing' || state.slots.length !== PROTOCOL_LENGTH) return null;
    const m = current(state);
    const def = monsterDef(m.id);
    m.attempts++;
    addLog(state, `── 手順実行 #${m.attempts}：${state.slots.map(cn).join(' → ')}`, 'sys');
    const results = [];
    state.slots.forEach((c, i) => {
      if (state.status !== 'playing') return;
      if (m.protocol[i] === c) {
        results.push('ok');
        addLog(state, `${i + 1}. ${cn(c)}：成功。${def.name}の動きが鈍った。（興奮−1）`, 'ok');
        raiseAgitation(state, -1);
      } else if (m.protocol.includes(c)) {
        results.push('reverse');
        state.damage += 1;
        addLog(state, `${i + 1}. ${cn(c)}：順番違い！ 逆効果で暴れ出した。（興奮+2・被害+1）`, 'bad');
        checkCollapse(state);
        raiseAgitation(state, 2);
      } else {
        results.push('none');
        addLog(state, `${i + 1}. ${cn(c)}：効果なし。対象は苛立っている。（興奮+2）`, 'meh');
        raiseAgitation(state, 2);
      }
    });
    const mark = { ok: '○', reverse: '×', none: '−' };
    m.clues.push({ exp: true, text: `実験#${m.attempts}：${state.slots.map((c, i) => `${cn(c)}${mark[results[i]] || '?'}`).join(' → ')}` });
    state.slots = [];

    if (state.status === 'playing' && results.length === PROTOCOL_LENGTH && results.every((r) => r === 'ok')) {
      state.contained++;
      const healed = state.damage > 0 ? 1 : 0;
      state.damage -= healed;
      addLog(state, `■ ${def.id}「${def.name}」の収容に成功。${healed ? '施設を補修した（被害−1）' : ''}`, 'ok');
      if (state.index + 1 >= state.monsters.length) {
        state.status = 'won';
        addLog(state, '本日の収容業務はすべて完了した。', 'ok');
      } else {
        state.index++;
        const next = monsterDef(current(state).id);
        addLog(state, `次の対象 ${next.id}「${next.name}」が搬入された。`, 'sys');
      }
    }
    return results;
  }

  // ===== セーブ =====
  function save(state) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) { /* 保存できない環境は無視 */ }
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      return s && s.version === 2 && s.status === 'playing' ? s : null;
    } catch (e) { return null; }
  }
  function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }
  function loadStats() {
    try { return JSON.parse(localStorage.getItem(STATS_KEY)) || { runs: 0, clears: 0, best: 0 }; }
    catch (e) { return { runs: 0, clears: 0, best: 0 }; }
  }
  function saveStats(s) { try { localStorage.setItem(STATS_KEY, JSON.stringify(s)); } catch (e) {} }

  // ===== 画面 =====
  const $ = (id) => document.getElementById(id);
  let state = null;

  function show(screen) {
    for (const s of ['title', 'game', 'result']) $('screen-' + s).classList.toggle('hidden', s !== screen);
  }

  function meter(n, max, cls) {
    let h = `<div class="meter ${cls || ''}">`;
    for (let i = 0; i < max; i++) h += `<span class="${i < n ? 'on' : ''}"></span>`;
    return h + '</div>';
  }

  function cardHtml(id, extra) {
    const c = CARDS[id];
    return `<div class="card ${extra || ''}" data-card="${id}">
      <div class="icon">${c.icon}</div><div class="cname">${c.name}</div><div class="ctext">${c.text}</div></div>`;
  }

  function renderTitle() {
    $('btn-continue').classList.toggle('hidden', !load());
    $('facility').innerHTML = '';
    const st = loadStats();
    $('stats').textContent = st.runs
      ? `これまでの記録：挑戦 ${st.runs}回 ／ クリア ${st.clears}回 ／ 最多収容 ${st.best}体`
      : '';
  }

  function render() {
    if (!state) return;
    $('facility').innerHTML = `施設被害 ${meter(state.damage, MAX_DAMAGE)} <span>${state.damage}/${MAX_DAMAGE}</span>`
      + `<span class="muted">　収容 ${state.contained}/${state.monsters.length}</span>`;

    const m = current(state);
    const def = monsterDef(m.id);
    $('monster-panel').innerHTML = `
      <h3>収容対象（${state.index + 1}/${state.monsters.length}）</h3>
      <div class="designation">${def.id}</div>
      <div class="mname">${def.name}</div>
      <div class="mdesc">${def.desc}</div>
      <div class="row">興奮 ${meter(m.agitation, MAX_AGITATION, 'agi')} <span>${m.agitation}/${MAX_AGITATION}</span></div>
      <div class="hint">興奮が${MAX_AGITATION}になると脱走未遂（被害+${BREACH_DAMAGE}）</div>`;

    $('clues').innerHTML = m.clues.map((c) => {
      if (c.exp) return `<li><span class="tag">${c.text.replace(/：.*/, '')}</span>：${c.text.replace(/^[^：]*：/, '')}</li>`;
      if (c.exposed) return `<li class="lie"><s>${c.text}</s> <span class="liemark">誤情報</span></li>`;
      return `<li>${c.text}</li>`;
    }).join('');
    const canObserve = state.observesLeft > 0 && m.cluePool.length > 0;
    $('btn-observe').disabled = !canObserve;
    const cost = observeCost(m);
    $('btn-observe').textContent = state.observesLeft > 0
      ? `観察する（全体の残り${state.observesLeft}回・興奮+${cost}${m.observed + 1 >= DEEP_OBSERVE ? '・記録を照合' : ''}）`
      : '観察できない（回数切れ）';
    const left = state.monsters.length - state.index;
    $('observe-info').textContent = m.verified
      ? 'この対象の記録は照合済み。'
      : `この対象は${m.observed}回観察済み。${DEEP_OBSERVE}回目の観察で記録を照合できる。`
        + (left > 1 ? `（残り${left - 1}体のぶんも残しておくこと）` : '');

    let slotHtml = '';
    for (let i = 0; i < PROTOCOL_LENGTH; i++) {
      const c = state.slots[i];
      slotHtml += `<div class="slot" data-slot="${i}"><div class="num">${i + 1}</div>${c ? cardHtml(c) : '空き'}</div>`;
    }
    $('slots').innerHTML = slotHtml;
    $('hand').innerHTML = CARD_IDS.map((id) => cardHtml(id, state.slots.includes(id) ? 'used' : '')).join('');
    $('btn-execute').disabled = state.slots.length !== PROTOCOL_LENGTH;

    $('log').innerHTML = state.log.map((l) => `<div class="${l.cls}">${l.text}</div>`).join('');
    $('log').scrollTop = $('log').scrollHeight;
  }

  function finishRun() {
    const st = loadStats();
    st.runs++;
    if (state.status === 'won') st.clears++;
    st.best = Math.max(st.best, state.contained);
    saveStats(st);
    clearSave();
    if (state.status === 'won') {
      $('result-title').innerHTML = '<span class="ok">業務完了</span>';
      $('result-text').innerHTML = `3体すべての収容に成功した。施設被害 ${state.damage}/${MAX_DAMAGE}。<br>よくやった、担当官。明日もまた新しい対象が届く。`;
    } else {
      $('result-title').innerHTML = '<span class="bad">施設崩壊</span>';
      $('result-text').innerHTML = `被害が限界に達し、施設は放棄された。収容できたのは ${state.contained}体。<br>あなたの記録は、次の担当官への手がかりになるだろう。`;
    }
    show('result');
  }

  function update() {
    if (state.status === 'playing') { save(state); render(); }
    else { render(); finishRun(); }
  }

  function startNew() {
    state = newRun();
    save(state);
    show('game');
    render();
  }

  function bind() {
    $('btn-new').onclick = startNew;
    $('btn-again').onclick = startNew;
    $('btn-continue').onclick = () => { state = load(); if (state) { show('game'); render(); } };
    $('btn-totitle').onclick = () => { show('title'); renderTitle(); };
    $('btn-howto').onclick = () => $('howto').classList.remove('hidden');
    $('btn-howto-close').onclick = () => $('howto').classList.add('hidden');
    $('btn-observe').onclick = () => { observe(state); update(); };
    $('btn-clear').onclick = () => { state.slots = []; update(); };
    $('btn-execute').onclick = () => {
      const before = state.damage;
      execute(state);
      if (state.damage > before) {
        document.body.classList.remove('shake'); void document.body.offsetWidth; document.body.classList.add('shake');
      }
      update();
    };
    $('hand').onclick = (e) => {
      const el = e.target.closest('.card');
      if (el && !el.classList.contains('used')) { placeCard(state, el.dataset.card); update(); }
    };
    $('slots').onclick = (e) => {
      const el = e.target.closest('.slot');
      if (el && state.slots[+el.dataset.slot]) { removeSlot(state, +el.dataset.slot); update(); }
    };
  }

  // テストやデバッグ用に公開
  window.ContainmentGame = { CARDS, MONSTERS, newRun, observe, placeCard, execute, makeProtocol, makeCluePool,
    getState: () => state, setState: (s) => { state = s; update(); } };

  bind();
  renderTitle();
  show('title');
})();
