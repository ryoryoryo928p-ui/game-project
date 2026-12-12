// 異種収容局 収容手順書 — 試作版
// ビルド不要。ブラウザで index.html を開けば動く。
(function () {
  'use strict';

  // ===== 定数 =====
  const SAVE_KEY = 'containment-protocol-save-v2';
  const STATS_KEY = 'containment-protocol-stats-v1';
  const MAX_DAMAGE = 10;      // 施設の耐久。被害がここに達すると崩壊
  const MAX_AGITATION = 6;    // 興奮がここに達すると脱走未遂
  const BREACH_RESET = 3;
  const RANK_KEY = 'containment-protocol-rank-v1';
  const ROSTER_KEY = 'containment-protocol-roster-v1'; // 職員名簿（業務をまたいで残る）
  const DEEP_OBSERVE = 3;      // 同じ怪物をこの回数目以降に観察すると、記録を照合して誤情報を暴ける
  const DEEP_AGITATION = 2;    // ただし照合つきの観察は興奮+2（通常は+1）

  // 異種レベル（怪物の危険度）。失敗したときの被害の大きさが変わる
  const LEVELS = {
    green:  { name: 'グリーン', note: '普通', cls: 'lv-green',  reverseDamage: 1, breachDamage: 1 },
    yellow: { name: 'イエロー', note: '危険', cls: 'lv-yellow', reverseDamage: 1, breachDamage: 2 },
    red:    { name: 'レッド',   note: '危険すぎ', cls: 'lv-red', reverseDamage: 2, breachDamage: 3 },
  };

  // 階級（昇進するほど怪物が難しくなり、できることも増える）
  // 新しい階級はこの配列の最後に足すだけでよい。
  //   lengths : 怪物ごとの手順の枚数（ここから毎回ランダムに選ぶ）
  //   observes: 観察回数（3体で共有）
  //   lies    : 1体あたりの誤情報の数
  //   verify  : 記録照合ができるか（3回目以降の観察で誤情報を暴く）
  //   chain   : 怪物同士が影響し合うか（騒ぎが待機中の怪物に伝わる）
  //   sedatives: 応急鎮静（手順とは別の対応カード。興奮−2）を1回の業務で何回使えるか
  //   suppress: 緊急鎮圧（興奮を0にする）を1回の業務で何回使えるか
  //   dummies : 手札に入る「正解の手順に使わないカード」の枚数
  //   record  : 収容記録に隠れたヒントの遠回しさ（0=はっきり、1=遠回し、2=かなり遠回し）
  //   level   : 担当する怪物の異種レベル（管理部長・施設長でレッドを追加予定）
  const RANKS = [
    { name: '新人研究員', lengths: [3], observes: 8, lies: 0, verify: false, chain: false, suppress: 0, sedatives: 3, level: 'green', dummies: 1, record: 0,
      intro: '担当は異種レベル・グリーン。手順は3枚、手がかりはすべて本物。失敗しても被害は小さい。',
      unlock: '' },
    { name: '若手研究員', lengths: [3, 4], observes: 10, lies: 1, verify: true, chain: false, suppress: 1, sedatives: 3, level: 'yellow', dummies: 2, record: 1,
      intro: '担当は異種レベル・イエロー。手順が4枚の個体が混ざり、記録に誤情報が1件ずつ紛れ込む。',
      unlock: '記録照合（同じ怪物の3回目以降の観察で誤情報を暴ける）と、緊急鎮圧（1回の業務で1度、対象の興奮を0にできる）。' },
    { name: '上級研究員', lengths: [4], observes: 12, lies: 1, verify: true, chain: true, suppress: 2, sedatives: 2, level: 'yellow', dummies: 3, record: 2,
      intro: '担当は異種レベル・イエロー。手順はすべて4枚。騒ぎは隣接区画の待機中の個体にも伝わる。',
      unlock: '緊急鎮圧が1回の業務で2度使える。観察回数も12回に増える。' },
  ];

  const CARDS = {
    sedate:  { name: '鎮静', icon: '💉', text: '薬剤で動きを鈍らせる' },
    isolate: { name: '隔離', icon: '🚪', text: '隔壁を閉じて閉じ込める' },
    feed:    { name: '給餌', icon: '🍖', text: '餌を与えて気をそらす' },
    dark:    { name: '遮光', icon: '🌑', text: '照明をすべて落とす' },
    sound:   { name: '音響', icon: '🔊', text: '低周波音を流す' },
    cold:    { name: '冷却', icon: '❄️', text: '区画を氷点下まで冷やす' },
    mirror:  { name: '鏡面', icon: '🪞', text: '壁を鏡板で覆う' },
    incense: { name: '焚香', icon: '🕯️', text: '香を焚いて気配を紛らす' },
  };
  const CARD_IDS = Object.keys(CARDS);

  // 怪物：key は必ず手順に含まれるカード（種族の個性）
  //       banned はこの怪物には使えないカード（手札に入らない）
  const MONSTERS = [
    {
      id: '異種No.017', name: '囁く肉塊', key: 'sound', banned: ['feed'],
      bannedWhy: '給餌は禁止。餌を差し入れた職員の腕が、そのまま取り込まれた。',
      desc: '概要：脈打つ肉塊。体積約0.8立方メートル。隔壁越しに職員の声を模倣する。<br>特記：模倣された声に応答した職員3名は所在不明。以後、応答を禁止する。',
    },
    {
      id: '異種No.042', name: '影喰い', key: 'dark', banned: ['sound'],
      bannedWhy: '音響は使用不可。音を立てた区画から順に照明が割られた。',
      desc: '概要：照明の届かない区画に出現する黒色の輪郭。<br>特記：直接照射すると形状を変えて逃走する。照射後、区画内の人数が1名減っていた事例が2件ある。',
    },
    {
      id: '異種No.108', name: '眠らない子供', key: 'sedate', banned: ['mirror'],
      // 潜在異常：作業中に本来の異常性が露呈し、異種レベルが上がる（この異種だけ）
      latent: {
        omen: '監視映像では、実体の背丈が記録ごとに少しずつ違って見える。',
        reveal: '手順の終盤、実体の輪郭が崩れ、少女ではない何かが現れかけた。',
      },
      bannedWhy: '鏡面は使用不可。鏡に映った姿が、収容室の外を歩いていた。',
      desc: '概要：少女の外見を持つ実体。収容室内を常時歩行している。<br>特記：閉眼の記録なし。監視映像の確認担当者から、睡眠障害の報告が続いている。',
    },
  ];

  // 手がかりの文面（「必要」「不要」はカードごとに2種類ずつ）
  const NEED_TEXT = {
    sedate:  ['麻酔の匂いに反応して動きが止まった。', '心拍が異常に速い。薬で落ち着かせる必要がありそうだ。'],
    isolate: ['扉の開閉音に強く怯えている。', '壁に囲まれると大人しくなる傾向がある。'],
    feed:    ['床を引っかき回している。何かを探しているようだ。', '過去の記録に「餌を与えると静かになる」とある。'],
    dark:    ['照明がちらつくたびに苛立っている。', '暗い隅にばかり身を寄せる。'],
    sound:   ['ある周波数の音に耳を澄ましている。', '無音の状態を嫌がっている。'],
    cold:    ['室温が上がると活動が活発になる。', '霜の降りた床の上でだけ動きを止める。'],
    mirror:  ['反射する物の前で長く立ち止まる。', '自分の姿が見えると落ち着くらしい。'],
    incense: ['職員の匂いを執拗に追っている。', '香の煙が流れた方向を避けた。'],
  };
  const NONEED_TEXT = {
    sedate:  ['薬物は代謝されてしまうらしい。鎮静は無意味だ。', '前任者の記録：「鎮静剤は効かなかった」'],
    isolate: ['隔壁の存在を気にも留めていない。', '閉じ込めても変化は見られなかった。'],
    feed:    ['食物にまったく興味を示さない。', '何かを食べた痕跡が一切ない。'],
    dark:    ['明るさの変化に反応しない。', '暗闇でも明所でも様子は同じだった。'],
    sound:   ['音にはまったく反応しない。', '聴覚器官らしきものが見当たらない。'],
    cold:    ['温度の変化に関心を示さない。', '冷却中も活動量は変わらなかった。'],
    mirror:  ['鏡には何も映らない。鏡面は意味をなさない。', '反射物を気にする様子はない。'],
    incense: ['嗅覚器官は確認されていない。', '香を焚いても行動に変化なし。'],
  };

  // 収容記録の「補遺」に隠すヒント用の言い回し（正解のカード1枚とその順番）
  //   act : 行為（〜を行う）  past: 〜して  sense: その場にいた者の体感（カード名を出さない）
  const RECORD_TEXT = {
    sedate:  { act: '鎮静剤の投与', past: '鎮静剤を投与して', sense: '注射器が空になる音がした' },
    isolate: { act: '隔壁の閉鎖',   past: '隔壁を閉じて',     sense: '背後で重い扉が閉まった' },
    feed:    { act: '給餌',         past: '餌を差し入れて',   sense: '生肉の匂いがした' },
    dark:    { act: '照明の消灯',   past: '照明を落として',   sense: '部屋が真っ暗になった' },
    sound:   { act: '低周波音の放射', past: '低周波音を流して', sense: '耳の奥で低い唸りが鳴った' },
    cold:    { act: '区画の冷却',   past: '区画を冷却して',   sense: '吐く息が白くなった' },
    mirror:  { act: '鏡板の設置',   past: '鏡板を立てて',     sense: '自分の顔がいくつも並んで見えた' },
    incense: { act: '焚香',         past: '香を焚いて',       sense: '甘い煙が立ちこめた' },
  };

  // ===== 手がかりの型 =====
  // 1. 所見（推論）：収容記録に書かれた行動の観察。カード名は出さないので、記録から「何が効きそうか」を推論する。
  //    所見は2つ並び、1つは本当に手順に必要なカード、もう1つは手札にあるが無関係なカードを指す。
  // 2. 検証（裏付け）：観察すると所見を1つずつ検証できる。結果は必ず本物で、必要か不要かがはっきりする。
  // 3. 観察記録：これまでの「必要／不要・位置・順番」の手がかり（誤情報が混じることがある）。
  // 文はカードごとに1つずつ。あとで増やすときはこの配列に足す。
  const SIGN_TEXT = {
    sedate:  { sign: ['心拍が常時異常に高い。休止状態が観測されたことは一度もない。'], yes: '投薬後、心拍がわずかに下がった', no: '投薬しても心拍は変わらなかった' },
    isolate: { sign: ['開けた空間に出すと落ち着きなく動き回る。'], yes: '隔壁で囲うと動きが止まった', no: '隔壁で囲っても動きは変わらなかった' },
    feed:    { sign: ['床や壁に、何かを齧った痕が増え続けている。'], yes: '餌を与えると齧る行動が止んだ', no: '餌には見向きもしなかった' },
    dark:    { sign: ['照明の点滅に合わせて、職員の負傷が集中している。'], yes: '消灯すると攻撃行動が止んだ', no: '消灯しても行動は変わらなかった' },
    sound:   { sign: ['無音の時間帯にだけ、壁を叩く音が記録される。'], yes: '低周波音を流すと叩く音が止んだ', no: '音を流しても叩く音は続いた' },
    cold:    { sign: ['体表温度が高く、収容室の室温が上がり続けている。'], yes: '冷却すると活動が鈍った', no: '冷却しても活動量は同じだった' },
    mirror:  { sign: ['観測窓に映った自分の姿を、長時間見つめていた。'], yes: '鏡板を立てるとその前から動かなくなった', no: '鏡板には関心を示さなかった' },
    incense: { sign: ['担当職員の匂いを辿るように、壁沿いを移動する。'], yes: '香を焚くと追跡行動が止んだ', no: '香を焚いても追跡は続いた' },
  };
  const SIGN_MARK = ['甲', '乙'];

  // 所見を2つ作る（必要なカード1つ＋無関係なカード1つ。並びはランダム）。補遺で分かるカードは避ける
  function makeSigns(protocol, hand, avoid) {
    const need = shuffle(protocol.filter((c) => c !== avoid))[0];
    const dummy = shuffle(hand.filter((c) => !protocol.includes(c)))[0];
    return shuffle([need, dummy].filter(Boolean)).map((c, i) => ({
      mark: SIGN_MARK[i], card: c, needed: protocol.includes(c), text: pick(SIGN_TEXT[c].sign), checked: false,
    }));
  }
  function verifyClue(sg) {
    const T = SIGN_TEXT[sg.card];
    return {
      kind: sg.needed ? 'need' : 'noneed', card: sg.card, verify: sg.mark,
      text: `所見${sg.mark}の検証：${sg.needed ? T.yes : T.no}。（→ ${cn(sg.card)}${sg.needed ? 'が必要' : 'は不要'}）`,
    };
  }

  // ===== 前任者の走り書き =====
  // 収容室に残されたメモ。役に立つこともあるが、誤っていることもある（新人の担当では必ず本物）。
  // 誤ったメモは誤情報として扱い、記録照合で暴ける。「信じるな」という警告が添えられていることがある。
  const MEMO_TRUE_RATE = 0.6;
  const MEMO_WARN_IF_FALSE = 0.6, MEMO_WARN_IF_TRUE = 0.2;
  const MEMO_WARNINGS = [
    'この部屋のメモは信じるな。俺のも含めて。',
    '前の奴のメモは間違ってた。たぶん。',
    'ここに書いたことを、今は思い出せない。',
  ];
  function memoText(kind, a, b, i, len) {
    if (kind === 'pos') return pick([
      `「${cn(a)}」は${posName(i, len)}。それだけは確かだ。`,
      `${posName(i, len)}に${cn(a)}。何度もやった。`,
    ]);
    return pick([
      `${cn(a)}が先。${cn(b)}はその後。逆にするな。`,
      `${cn(b)}の前に、必ず${cn(a)}。`,
    ]);
  }
  function makeMemos(protocol, honest) {
    const truth = honest || Math.random() < MEMO_TRUE_RATE;
    const len = protocol.length;
    const kind = pick(['pos', 'order']);
    let text;
    if (kind === 'pos') {
      const i = rand(len);
      const c = truth ? protocol[i] : pick(protocol.filter((x) => x !== protocol[i]));
      text = memoText('pos', c, null, i, len);
    } else {
      const i = rand(len - 1);
      const j = i + 1 + rand(len - 1 - i);
      text = truth ? memoText('order', protocol[i], protocol[j]) : memoText('order', protocol[j], protocol[i]);
    }
    const memos = [{ memo: true, lie: !truth, text: `走り書き：「${text}」` }];
    if (!honest && Math.random() < (truth ? MEMO_WARN_IF_TRUE : MEMO_WARN_IF_FALSE)) {
      memos.push({ memo: true, warn: true, text: `走り書き（別の筆跡）：「${pick(MEMO_WARNINGS)}」` });
    }
    return memos;
  }

  // ===== 職員 =====
  const SURNAMES = ['佐伯', '久住', '真壁', '槙野', '御影', '早瀬', '篠原', '宮守', '朽木', '芹沢', '氷室', '鳴海', '日下部', '葛城', '桐生', '高遠', '那須', '秋庭', '白石', '堂島', '五十嵐', '水無瀬', '宇佐見', '村雨'];
  const GIVEN = ['誠', '透', '玲', '実', '奏', '亘', '凛', '静', '司', '律', '陽', '環', '駿', '澪', '恵', '航', '詩織', '直人', '弥生', '一樹', '紗季', '修', '朔', '冬子'];
  const ROLES = ['投薬担当', '警備班', '記録係', '監視員', '搬入担当', '清掃員'];
  const STAFF_SIZE = 4;

  function makeStaff() {
    const names = new Set();
    const staff = [];
    while (staff.length < STAFF_SIZE) {
      const name = `${pick(SURNAMES)} ${pick(GIVEN)}`;
      if (names.has(name)) continue;
      names.add(name);
      staff.push({ name, role: pick(ROLES), status: '勤務中', note: '' });
    }
    return staff;
  }

  // 職員に起きたことを、淡々と記録する
  function staffEvent(state, kind) {
    if (!state.staff) return;
    const m = current(state);
    const active = state.staff.filter((p) => p.status === '勤務中' || p.status === '負傷');
    if (!active.length) return;
    if (kind === 'breach') {
      const healthy = active.filter((p) => p.status === '勤務中');
      const p = pick(healthy.length ? healthy : active);
      if (p.status === '勤務中') {
        p.status = '負傷';
        p.note = `${m.id} 収容室の隔壁破損時、破片により負傷。`;
      } else {
        p.status = '行方不明';
        p.note = `${m.id} 収容室の隔壁破損後、所在を確認できず。捜索は打ち切られた。`;
      }
      addLog(state, `職員記録：${p.name}（${p.role}）を「${p.status}」に変更。`, 'meh');
    } else if (kind === 'injury') {
      const p = pick(active);
      p.status = '殉職';
      p.note = `${m.id} の鎮圧作業中に死亡。遺体の一部は回収されていない。`;
      addLog(state, `職員記録：${p.name}（${p.role}）を「殉職」に変更。`, 'bad');
    } else if (kind === 'collapse') {
      active.forEach((p) => { p.status = '行方不明'; p.note = '第七収容区画の封鎖時、区画内に残留。以後の記録なし。'; });
    }
  }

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
  const posName = (i, len) => (i === 0 ? '最初' : i === len - 1 ? '最後' : `${i + 1}番目`);

  // ===== 生成 =====
  function makeProtocol(key, len, allowed) {
    const others = shuffle(allowed.filter((c) => c !== key)).slice(0, len - 1);
    return shuffle([key, ...others]);
  }

  // 収容記録の補遺：その回の正解からカード1枚と順番を選び、必ず本物のヒントとして書く
  function makeRecordHint(protocol, style, latent) {
    // 潜在異常をもつ異種では、露呈後に前半/後半が変わりうる「最後から2番目」は選ばない
    const idx = protocol.map((c, k) => k).filter((k) => !latent || k !== protocol.length - 2);
    const i = pick(idx);
    const c = protocol[i];
    const len = protocol.length;
    const T = RECORD_TEXT[c];
    let text;
    if (style <= 0) {
      text = `過去の収容記録では、手順の${posName(i, len)}に${T.act}を行った回のみ成功している。`;
    } else {
      // 遠回しな言い回しでは、順番は「前半か後半か」までしか分からない
      const early = i < len / 2;
      if (style === 1) {
        text = early ? `収容初期に${T.past}から接触した職員のみ、無事であった。`
          : `${T.past}から退出した職員のみ、無傷で戻っている。いずれも作業の終盤であった。`;
      } else {
        text = early ? `生還者の証言は「${T.sense}のは、まだ始まって間もない頃だった」で一致している。`
          : `生還者の証言は「${T.sense}のは、もう終わりに近い頃だった」で一致している。`;
      }
      return { card: c, half: early ? 0 : 1, text };
    }
    return { card: c, pos: i, text };
  }

  // 手札：正解の手順に必要なカード＋ダミー。必ず正解を作れる（詰まない）
  function makeHand(protocol, allowed, dummies) {
    const extra = shuffle(allowed.filter((c) => !protocol.includes(c))).slice(0, dummies);
    return CARD_IDS.filter((c) => protocol.includes(c) || extra.includes(c));
  }

  const needClue = (c) => ({ kind: 'need', card: c, text: pick(NEED_TEXT[c]) + `（→ ${cn(c)}が必要）` });
  const noneedClue = (c) => ({ kind: 'noneed', card: c, text: pick(NONEED_TEXT[c]) + `（→ ${cn(c)}は不要）` });
  const posClue = (c, i, len) => ({ kind: 'pos', text: `手順の${posName(i, len)}は「${cn(c)}」らしい。` });
  const orderClue = (a, b) => ({ kind: 'order', text: `「${cn(a)}」は「${cn(b)}」より先に行うべきだ。` });

  // 誤情報：本当の手順と食い違う手がかり。見た目は本物と同じ
  function makeLie(protocol, kind, hand) {
    const unused = hand.filter((c) => !protocol.includes(c));
    let lie;
    if (kind === 'need') lie = needClue(pick(unused));
    else if (kind === 'noneed') lie = noneedClue(pick(protocol));
    else if (kind === 'pos') {
      const i = rand(protocol.length);
      lie = posClue(pick(protocol.filter((c) => c !== protocol[i])), i, protocol.length);
    } else {
      const i = rand(protocol.length - 1);
      const j = i + 1 + rand(protocol.length - 1 - i);
      lie = orderClue(protocol[j], protocol[i]);
    }
    lie.lie = true;
    return lie;
  }

  function makeCluePool(protocol, hand) {
    const pool = [];
    for (const c of hand) pool.push(protocol.includes(c) ? needClue(c) : noneedClue(c));
    protocol.forEach((c, i) => pool.push(posClue(c, i, protocol.length)));
    for (let i = 0; i < protocol.length; i++) {
      for (let j = i + 1; j < protocol.length; j++) pool.push(orderClue(protocol[i], protocol[j]));
    }
    // 位置そのものの手がかりは強いので後ろ寄せに（4枚の手順は難しいので少し前に出す）
    const weak = shuffle(pool.filter((p) => p.kind !== 'pos'));
    const strong = shuffle(pool.filter((p) => p.kind === 'pos'));
    if (protocol.length > 3) return [...weak.slice(0, 2), ...shuffle([...strong, ...weak.slice(2, 5)]), ...weak.slice(5)];
    return [...weak.slice(0, 4), ...shuffle([...weak.slice(4), ...strong])];
  }

  function newRun(rankIndex) {
    const rank = Math.max(0, Math.min(RANKS.length - 1, rankIndex | 0));
    const R = RANKS[rank];
    const monsters = shuffle(MONSTERS).map((m) => {
      const allowed = CARD_IDS.filter((c) => !m.banned.includes(c));
      const protocol = makeProtocol(m.key, pick(R.lengths), allowed);
      // 潜在異常をもつ異種：露呈したときに足される1枚を最初に決めておく（手札には最初から入れる）
      const extra = m.latent ? pick(allowed.filter((c) => !protocol.includes(c))) : null;
      // ダミーは潜在異常の1枚とは別に確保する（新人でも所見が2つそろうように）
      const base = extra ? makeHand([...protocol, extra], allowed, R.dummies) : makeHand(protocol, allowed, R.dummies);
      const plainHand = base.filter((c) => c !== extra);
      // 使用禁止カードも手札に入る（罠）。手がかりの対象にはしない
      const hand = CARD_IDS.filter((c) => base.includes(c) || m.banned.includes(c));
      const record = makeRecordHint(protocol, R.record, !!m.latent);
      const signs = makeSigns(protocol, plainHand, record.card);
      // 所見で扱うカードの「必要／不要」は、検証の手がかりとして出す
      const pool = makeCluePool(protocol, plainHand)
        .filter((p) => !((p.kind === 'need' || p.kind === 'noneed') && signs.some((sg) => sg.card === p.card)));
      pool.push(pool.shift()); // 所見の検証で「必要／不要」は出るので、先頭の弱い手がかりは後ろへ回す
      // 検証：観察するたびに、通常の手がかりに加えて所見を1つずつ検証する（必ず本物）
      const verifyQueue = signs.map(verifyClue);
      // 予兆：観察1〜4回目のどこかで、露呈のときに要るカードが分かる（必ず本物）
      if (extra) pool.splice(rand(3), 0, { text: `予兆：作業が終わりに近づくと、対象は別の何かに変わりかける。そのときは「${cn(extra)}」が要る、と前任者の報告にある。` });
      // 誤情報：観察の1〜2回目のどちらかに必ず1件ずつ混ぜる（観察を減らしても避けられない）
      const kinds = shuffle(['need', 'noneed', 'pos', 'order']).slice(0, R.lies);
      for (const k of kinds) pool.splice(rand(2), 0, makeLie(protocol, k, plainHand));
      return {
        id: m.id,
        protocol,
        hand,
        clues: makeMemos(protocol, R.lies === 0),
        signs,
        verifyQueue: verifyQueue.map((p) => ({ text: p.text, verify: p.verify })),
        cluePool: pool.map((p) => ({ text: p.text, lie: !!p.lie })),
        observed: 0,
        agitation: 0,
        attempts: 0,
        record,
        extra,
        latent: !!extra,
      };
    });
    return {
      version: 11,
      stages: [],
      rank,
      monsters,
      observesLeft: R.observes,
      suppressLeft: R.suppress,
      sedativesLeft: R.sedatives,
      staff: makeStaff(),
      term: loadStats().runs + 1,
      index: 0,
      damage: 0,
      contained: 0,
      slots: [],
      log: [
        { cls: 'sys', text: `異種収容局 第七収容区画。${R.name}として業務を開始する。本日の対象は3体。` },
        { cls: 'sys', text: `観察できるのは3体合わせて${R.observes}回まで。${R.intro}` },
      ],
      status: 'playing',
    };
  }

  // ===== ゲームロジック（画面から独立） =====
  function current(state) { return state.monsters[state.index]; }
  function rankOf(state) { return RANKS[state.rank] || RANKS[0]; }
  const LEVEL_ORDER = ['green', 'yellow', 'red'];
  function levelOf(state, m) {
    const mm = m || current(state);
    return LEVELS[(mm && mm.level) || rankOf(state).level] || LEVELS.green;
  }
  function monsterDef(id) { return MONSTERS.find((m) => m.id === id); }

  function addLog(state, text, cls) {
    state.log.push({ text, cls: cls || '' });
    if (state.log.length > 200) state.log.shift();
  }

  function raiseAgitation(state, n) {
    const m = current(state);
    m.agitation = Math.max(0, m.agitation + n);
    if (m.agitation >= MAX_AGITATION) {
      const dmg = levelOf(state).breachDamage;
      m.agitation = BREACH_RESET;
      addLog(state, `⚠ 警報。${m.id} 収容室の隔壁に亀裂。館内放送「当該区画の職員は直ちに退避せよ」（被害+${dmg}）`, 'bad');
      addDamage(state, dmg);
      if (state.status === 'playing') staffEvent(state, 'breach');
      if (state.status === 'playing') spreadUnrest(state, '隔壁の損傷');
    }
  }

  // 上級以上：騒ぎが待機中の怪物に伝わる（待機中は脱走しないが、興奮した状態で搬入される）
  function spreadUnrest(state, why) {
    if (!rankOf(state).chain) return;
    const waiting = state.monsters.slice(state.index + 1);
    if (!waiting.length) return;
    waiting.forEach((w) => { w.agitation = Math.min(MAX_AGITATION - 1, w.agitation + 1); });
    addLog(state, `館内放送「${why}を確認。隣接区画の対象に動揺あり」（待機中の対象の興奮+1）`, 'meh');
  }

  // ===== 被害の段階：被害と引き換えに情報が開く =====
  // 一度起きた段階は、補修で被害が減っても元に戻らない
  const STAGES = [
    { at: 3, title: '監視系統に障害', text: '監視映像にノイズが混入。以後の観察記録は一部が判読しにくい。混乱の中、手順に不要なカードが1枚判明した。' },
    { at: 6, title: '職員負傷', text: '鎮圧班が負傷し、緊急鎮圧は実施できない。搬送された職員の証言から、手順の1枚の正しい位置が判明した。' },
    { at: 8, title: '隔壁の連鎖損傷', text: '隣接区画の隔壁にも亀裂。待機中の対象が騒いでいる（興奮+2）。破れた壁越しに、隣室の記録の一部が読める。' },
  ];

  function addDamage(state, n) {
    state.damage += n;
    checkCollapse(state);
    if (state.status !== 'playing') return;
    state.stages = state.stages || [];
    for (const st of STAGES) {
      if (state.damage >= st.at && !state.stages.includes(st.at)) {
        state.stages.push(st.at);
        triggerStage(state, st);
      }
    }
  }

  function stageNote(m, text) { m.clues.push({ sys: true, text }); }

  function triggerStage(state, st) {
    const m = current(state);
    addLog(state, `■ 区画状態更新（被害${st.at}）：${st.title}。${st.text}`, 'bad');
    if (st.at === 3) {
      // 不要カードの判明：手札にあるが手順に使わないカードを1枚、使えないように示す（使用禁止カードは除く）
      const cand = m.hand.filter((c) => !m.protocol.includes(c) && c !== m.taboo && c !== m.extra && !monsterDef(m.id).banned.includes(c));
      if (cand.length) {
        m.taboo = pick(cand);
        stageNote(m, `区画状態（被害3）：対象は「${cn(m.taboo)}」を受け付けない。不要として手札から外す。`);
      }
    } else if (st.at === 6) {
      state.suppressLeft = 0;
      staffEvent(state, 'injury');
      const known = m.record && m.record.pos !== undefined ? m.record.pos : -1;
      const cand = m.protocol.map((c, i) => i).filter((i) => i !== known && !(m.revealed || []).includes(i));
      if (cand.length) {
        const i = pick(cand);
        m.revealed = (m.revealed || []).concat(i);
        stageNote(m, `区画状態（被害6）：負傷者の証言。手順の${posName(i, m.protocol.length)}は「${cn(m.protocol[i])}」だった、と。`);
      }
    } else if (st.at === 8) {
      const waiting = state.monsters.slice(state.index + 1);
      waiting.forEach((w) => { w.agitation = Math.min(MAX_AGITATION - 1, w.agitation + 2); });
      const next = waiting[0];
      if (next) {
        const k = next.cluePool.findIndex((c) => !c.lie);
        if (k >= 0) {
          const c = next.cluePool.splice(k, 1)[0];
          next.clues.push({ sys: true, text: `隣室の記録（被害8で判読）：${c.text}` });
          addLog(state, `隣室 ${next.id} の記録を一部判読した。搬入されたら観察記録に載っている。`, 'meh');
        }
      }
    }
  }

  // 被害3以降：観察記録の一部が判読しにくくなる（カード名が2択になる）
  function addNoise(m, clue) {
    const named = m.hand.filter((c) => clue.text.includes(cn(c)));
    if (!named.length) return clue;
    const c = pick(named);
    const others = m.hand.filter((o) => o !== c && !clue.text.includes(cn(o)));
    if (!others.length) return clue;
    const pair = shuffle([cn(c), cn(pick(others))]).join('／');
    return Object.assign({}, clue, { noisy: true, text: clue.text.split(cn(c)).join(`${pair}（判読不能）`) });
  }

  // 潜在異常の露呈：異種レベルが1段上がり、残りの手順が1枚増える（最後の1枚の直前に差し込まれる）
  function revealLatent(state, m) {
    const def = monsterDef(m.id);
    const from = levelOf(state, m);
    const idx = LEVEL_ORDER.indexOf(m.level || rankOf(state).level);
    m.level = LEVEL_ORDER[Math.min(LEVEL_ORDER.length - 1, idx + 1)];
    const to = levelOf(state, m);
    const oldLast = m.protocol.length - 1;
    m.protocol.splice(oldLast, 0, m.extra);
    // 「最後」を指していた位置情報は、新しい最後に付け替える（文面はそのまま正しい）
    if (m.record && m.record.pos === oldLast) m.record.pos = oldLast + 1;
    if (m.revealed) m.revealed = m.revealed.map((k) => (k === oldLast ? oldLast + 1 : k));
    if (!m.hand.includes(m.extra)) m.hand.push(m.extra);
    m.reassessed = `作業中に本来の異常性が露呈。異種レベルを${from.name}から${to.name}に引き上げる。収容手順は${m.protocol.length}枚に改める（最後の1枚の直前に1枚追加）。`;
    addLog(state, `⚠ ${def.latent.reveal}`, 'bad');
    addLog(state, `■ 再評価：${m.id} ${m.reassessed} 実施中の手順は中断した。`, 'bad');
  }

  // 応急鎮静：手順の枠を使わない対応カード。興奮を2下げる（回数制限あり）
  const SEDATIVE_AMOUNT = 2;
  function sedative(state) {
    const m = current(state);
    if (state.status !== 'playing' || !(state.sedativesLeft > 0) || m.agitation === 0) return false;
    state.sedativesLeft--;
    m.agitation = Math.max(0, m.agitation - SEDATIVE_AMOUNT);
    addLog(state, `応急鎮静を実施。投薬班が対象に鎮静剤を撃ち込んだ。（興奮−${SEDATIVE_AMOUNT}）`, 'ok');
    return true;
  }

  function suppress(state) {
    const m = current(state);
    if (state.status !== 'playing' || !(state.suppressLeft > 0) || m.agitation === 0) return false;
    state.suppressLeft--;
    m.agitation = 0;
    addLog(state, '緊急鎮圧を実施。区画に鎮静ガスを充填した。対象の興奮が0になった。', 'ok');
    return true;
  }

  function checkCollapse(state) {
    if (state.damage >= MAX_DAMAGE && state.status === 'playing') {
      state.damage = MAX_DAMAGE;
      state.status = 'lost';
      staffEvent(state, 'collapse');
      addLog(state, '全区画の照明が落ちた。館内放送は途中で途切れ、以後、応答はない。', 'bad');
    }
  }

  const isDeep = (state, m) => rankOf(state).verify && m.observed + 1 >= DEEP_OBSERVE;
  function observeCost(state, m) { return isDeep(state, m) ? DEEP_AGITATION : 1; }

  function observe(state) {
    const m = current(state);
    if (state.status !== 'playing' || state.observesLeft <= 0 || m.cluePool.length === 0) return false;
    const cost = observeCost(state, m);
    const deep = isDeep(state, m);
    state.observesLeft--;
    m.observed++;
    let clue = m.cluePool.shift();
    if ((state.stages || []).includes(3)) clue = addNoise(m, clue);
    m.clues.push(clue);
    addLog(state, `観察：${clue.text}`, 'sys');
    if ((m.verifyQueue || []).length) {
      const v = m.verifyQueue.shift();
      m.clues.push(v);
      (m.signs || []).forEach((sg) => { if (sg.mark === v.verify) sg.checked = true; });
      addLog(state, `検証：${v.text}`, 'sys');
    }
    // 深い観察：これまでの記録を照合し、誤情報をすべて暴く
    if (deep) {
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
    const m = current(state);
    if (state.slots.length >= m.protocol.length || state.slots.includes(cardId) || !m.hand.includes(cardId) || cardId === m.taboo) return;
    state.slots.push(cardId);
  }

  function removeSlot(state, i) {
    state.slots.splice(i, 1);
  }

  // 手順を実行。結果の配列を返す（'ok' / 'reverse' / 'none'）
  function execute(state) {
    const m = current(state);
    if (state.status !== 'playing' || state.slots.length !== m.protocol.length) return null;
    const def = monsterDef(m.id);
    m.attempts++;
    addLog(state, `── 手順実行 #${m.attempts}：${state.slots.map(cn).join(' → ')}`, 'sys');
    const results = [];
    let revealed = false;
    state.slots.forEach((c, i) => {
      if (state.status !== 'playing' || revealed) return;
      if (m.protocol[i] === c) {
        results.push('ok');
        addLog(state, `${i + 1}. ${cn(c)}：有効。対象の活動が低下。（興奮−1）`, 'ok');
        raiseAgitation(state, -1);
        // 潜在異常の露呈：最後の1枚の直前まで正しく進むと発動する
        if (m.latent && !m.reassessed && i === m.protocol.length - 2 && results.every((r) => r === 'ok')) {
          revealLatent(state, m);
          revealed = true;
        }
      } else if (monsterDef(m.id).banned.includes(c)) {
        // 使用禁止カード：手札に紛れているが、使うと対象を激しく刺激する罠
        results.push('banned');
        const dmg = levelOf(state).reverseDamage + 1;
        addLog(state, `${i + 1}. ${cn(c)}：使用禁止の手順を実施。対象が激昂した。（興奮+3・被害+${dmg}）`, 'bad');
        addDamage(state, dmg);
        raiseAgitation(state, 3);
      } else if (m.protocol.includes(c)) {
        results.push('reverse');
        const dmg = levelOf(state).reverseDamage;
        addLog(state, `${i + 1}. ${cn(c)}：順番の誤り。逆効果。対象が激しく暴れている。（興奮+2・被害+${dmg}）`, 'bad');
        addDamage(state, dmg);
        raiseAgitation(state, 2);
      } else {
        results.push('none');
        addLog(state, `${i + 1}. ${cn(c)}：反応なし。対象が苛立っている。（興奮+2）`, 'meh');
        raiseAgitation(state, 2);
      }
    });
    if (state.status === 'playing' && (results.includes('reverse') || results.includes('banned'))) spreadUnrest(state, '手順の逸脱');
    const mark = { ok: '○', reverse: '×', none: '−', banned: '✖禁' };
    m.clues.push({ exp: true, text: `実験#${m.attempts}：${state.slots.map((c, i) => `${cn(c)}${mark[results[i]] || (revealed ? '（中断）' : '?')}`).join(' → ')}` });
    state.slots = [];

    if (state.status === 'playing' && results.length === m.protocol.length && results.every((r) => r === 'ok')) {
      state.contained++;
      const healed = state.damage > 0 ? 1 : 0;
      state.damage -= healed;
      addLog(state, `■ ${def.id}「${def.name}」収容完了。記録を更新した。${healed ? '損傷区画を補修（被害−1）' : ''}`, 'ok');
      if (state.index + 1 >= state.monsters.length) {
        state.status = 'won';
        addLog(state, '本日の収容業務を終了する。日誌には「異常なし」と記入しておく。', 'ok');
      } else {
        state.index++;
        const next = monsterDef(current(state).id);
        addLog(state, `次の対象 ${next.id}「${next.name}」を搬入。前任者の記録は一部が黒く塗り潰されている。`, 'sys');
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
      return s && s.version === 11 && s.status === 'playing' ? s : null;
    } catch (e) { return null; }
  }
  function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }
  function loadStats() {
    try { return JSON.parse(localStorage.getItem(STATS_KEY)) || { runs: 0, clears: 0, best: 0 }; }
    catch (e) { return { runs: 0, clears: 0, best: 0 }; }
  }
  function saveStats(s) { try { localStorage.setItem(STATS_KEY, JSON.stringify(s)); } catch (e) {} }
  function loadRoster() {
    try { return JSON.parse(localStorage.getItem(ROSTER_KEY)) || []; } catch (e) { return []; }
  }
  function saveRoster(r) { try { localStorage.setItem(ROSTER_KEY, JSON.stringify(r.slice(-300))); } catch (e) {} }

  // 到達した最高の階級（0 = 新人研究員）
  function loadRank() {
    try { const r = parseInt(localStorage.getItem(RANK_KEY), 10); return r >= 0 ? Math.min(r, RANKS.length - 1) : 0; }
    catch (e) { return 0; }
  }
  function saveRank(r) { try { localStorage.setItem(RANK_KEY, String(r)); } catch (e) {} }

  // ===== 画面 =====
  const $ = (id) => document.getElementById(id);
  let state = null;
  let selectedRank = loadRank();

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
    const maxRank = loadRank();
    selectedRank = Math.min(selectedRank, maxRank);
    $('rank-select').innerHTML = `<div class="muted">現在の階級：<b>${RANKS[maxRank].name}</b>（クリアすると昇進）</div>`
      + RANKS.map((r, i) => i <= maxRank
        ? `<button class="rank ${i === selectedRank ? 'selected' : ''}" data-rank="${i}">${r.name}</button>`
        : `<button class="rank" disabled>🔒 ${r.name}</button>`).join('')
      + `<div class="hint">${RANKS[selectedRank].intro}</div>`;
    const st = loadStats();
    $('stats').textContent = st.runs
      ? `これまでの記録：挑戦 ${st.runs}回 ／ クリア ${st.clears}回 ／ 最多収容 ${st.best}体`
      : '';
  }

  function render() {
    if (!state) return;
    const R = rankOf(state);
    $('facility').innerHTML = `<span class="muted">${R.name}　</span>施設被害 ${meter(state.damage, MAX_DAMAGE)} <span>${state.damage}/${MAX_DAMAGE}</span>`
      + `<span class="muted">　収容 ${state.contained}/${state.monsters.length}</span>`;

    const m = current(state);
    const def = monsterDef(m.id);
    const L = levelOf(state);
    $('monster-panel').innerHTML = `
      <h3>収容記録（対象 ${state.index + 1}/${state.monsters.length}）</h3>
      <div class="designation"><span class="idno ${L.cls}">${def.id}</span>　異種レベル：<span class="${L.cls}">${L.name}</span>（${L.note}）</div>
      <div class="mname">${def.name}</div>
      <div class="mdesc">${def.desc}${def.latent ? '<br>' + def.latent.omen : ''}${m.reassessed ? `<br><b class="bad">再評価：</b>${m.reassessed}` : ''}<br>補遺：${m.record ? m.record.text : ''}
      ${(m.signs || []).length ? '<div class="signs">行動所見（2つのうち、手順に関係するのは1つだけ。観察すると1つずつ検証できる）' + m.signs.map((sg) => `<div>所見${sg.mark}：${sg.text}${sg.checked ? ' <span class="checked">検証済み</span>' : ''}</div>`).join('') + '</div>' : ''}
      使用禁止：<b>${def.banned.map(cn).join('・')}</b>　${def.bannedWhy}</div>
      <div class="row">興奮 ${meter(m.agitation, MAX_AGITATION, 'agi')} <span>${m.agitation}/${MAX_AGITATION}</span></div>
      <div class="hint">興奮が${MAX_AGITATION}になると隔壁が破られかける（被害+${L.breachDamage}）。手順の順番の誤りは被害+${L.reverseDamage}</div>
      <div class="buttons">
      <button id="btn-sedative" ${state.sedativesLeft > 0 && m.agitation > 0 ? '' : 'disabled'}>応急鎮静 興奮−${SEDATIVE_AMOUNT}（残り${state.sedativesLeft || 0}回）</button>
      ${R.suppress ? ((state.stages || []).includes(6)
        ? '<button id="btn-suppress" disabled>緊急鎮圧（職員負傷のため実施不可）</button>'
        : `<button id="btn-suppress" ${state.suppressLeft > 0 && m.agitation > 0 ? '' : 'disabled'}>緊急鎮圧 興奮→0（残り${state.suppressLeft}回）</button>`) : ''}
      </div>
      ${waitingHtml(state)}`;

    $('clues').innerHTML = m.clues.map((c) => {
      if (c.exp) return `<li><span class="tag">${c.text.replace(/：.*/, '')}</span>：${c.text.replace(/^[^：]*：/, '')}</li>`;
      if (c.sys) return `<li class="sysnote">${c.text}</li>`;
      if (c.exposed) return `<li class="lie ${c.memo ? 'memo' : ''}"><s>${c.text}</s> <span class="liemark">誤情報</span></li>`;
      if (c.memo) return `<li class="memo">${c.text}</li>`;
      return `<li>${c.text}</li>`;
    }).join('');
    const canObserve = state.observesLeft > 0 && m.cluePool.length > 0;
    $('btn-observe').disabled = !canObserve;
    const cost = observeCost(state, m);
    $('btn-observe').textContent = state.observesLeft > 0
      ? `観察する（全体の残り${state.observesLeft}回・興奮+${cost}${isDeep(state, m) ? '・記録を照合' : ''}）`
      : '観察できない（回数切れ）';
    const left = state.monsters.length - state.index;
    $('observe-info').textContent = (m.verified
      ? 'この対象の記録は照合済み。'
      : `この対象は${m.observed}回観察済み。` + (R.verify ? `${DEEP_OBSERVE}回目の観察で記録を照合できる。` : ''))
      + (left > 1 ? `（残り${left - 1}体のぶんも残しておくこと）` : '');
    $('rules-hint').innerHTML = R.lies
      ? `観察回数は3体で共有。<b>誤情報</b>は観察の1〜2回目のどちらかに1体${R.lies}件、必ず混じる。走り書きも誤っていることがある（4割）。<br>同じ対象を3回目以降に観察すると、走り書きも含めて記録を照合し、誤情報を暴けるが興奮+${DEEP_AGITATION}。`
      : '観察回数は3体で共有。この階級では手がかりはすべて本物。';

    let slotHtml = '';
    $('slots-title').textContent = `実行する手順（${m.protocol.length}枚・左から順番に実行）`;
    for (let i = 0; i < m.protocol.length; i++) {
      const c = state.slots[i];
      slotHtml += `<div class="slot" data-slot="${i}"><div class="num">${i + 1}</div>${c ? cardHtml(c) : '空き'}</div>`;
    }
    $('slots').innerHTML = slotHtml;
    $('hand-title').textContent = `手札（${m.hand.length}枚）`;
    $('hand').innerHTML = m.hand.map((id) => cardHtml(id, id === m.taboo ? 'used taboo' : state.slots.includes(id) ? 'used' : '')).join('');
    $('staff').innerHTML = '<h3>配属職員（第' + (state.term || 1) + '期）</h3>' + (state.staff || []).map((p) =>
      `<span class="staff st-${p.status}">${p.name}<small>${p.role}・${p.status}</small></span>`).join('');
    const stages = STAGES.filter((st) => (state.stages || []).includes(st.at));
    $('sector').classList.toggle('hidden', !stages.length);
    $('sector').innerHTML = '<h3>区画状態</h3><ul>' + stages.map((st) => `<li><b>被害${st.at}：${st.title}</b>　${st.text}</li>`).join('') + '</ul>';
    $('btn-execute').disabled = state.slots.length !== m.protocol.length;

    $('log').innerHTML = state.log.map((l) => `<div class="${l.cls}">${l.text}</div>`).join('');
    $('log').scrollTop = $('log').scrollHeight;
  }

  function renderRoster() {
    const r = loadRoster().slice().reverse();
    const lost = r.filter((p) => p.status !== '異動').length;
    $('roster-body').innerHTML = r.length
      ? `<p class="muted">記載 ${r.length}名 ／ うち殉職・行方不明・負傷 ${lost}名</p><table class="roster"><tr><th>期</th><th>氏名</th><th>職務</th><th>状態</th><th>備考</th></tr>`
        + r.map((p) => `<tr class="st-${p.status}"><td>${p.term}</td><td>${p.name}</td><td>${p.role}</td><td>${p.status}</td><td>${p.note}</td></tr>`).join('') + '</table>'
      : '<p>記載なし。</p>';
  }

  function waitingHtml(state) {
    const waiting = state.monsters.slice(state.index + 1);
    if (!rankOf(state).chain || !waiting.length) return '';
    return '<div class="waiting"><div class="hint">隣接区画で待機中の対象（騒ぎが伝わる）</div>' + waiting.map((w) => {
      const d = monsterDef(w.id);
      return `<div class="row small"><span class="${levelOf(state, w).cls}">${d.id}</span> ${d.name} ${meter(w.agitation, MAX_AGITATION, 'agi')} <span>${w.agitation}/${MAX_AGITATION}</span></div>`;
    }).join('') + '</div>';
  }

  function finishRun() {
    const roster = loadRoster();
    (state.staff || []).forEach((p) => roster.push({ term: state.term, name: p.name, role: p.role,
      status: p.status === '勤務中' ? '異動' : p.status, note: p.status === '勤務中' ? '業務終了後、他区画へ異動。' : p.note }));
    saveRoster(roster);
    const st = loadStats();
    st.runs++;
    if (state.status === 'won') st.clears++;
    st.best = Math.max(st.best, state.contained);
    saveStats(st);
    clearSave();
    if (state.status === 'won') {
      $('result-title').innerHTML = '<span class="ok">業務終了</span>';
      let promo = '';
      const maxRank = loadRank();
      if (state.rank === maxRank && maxRank + 1 < RANKS.length) {
        const next = RANKS[maxRank + 1];
        saveRank(maxRank + 1);
        selectedRank = maxRank + 1;
        promo = `<p class="promo">辞令：本日付で<b>${next.name}</b>に任ずる。<br>${next.intro}`
          + (next.unlock ? `<br>新しくできること：${next.unlock}` : '') + '</p>';
      }
      $('result-text').innerHTML = `対象3体の収容を確認。施設被害 ${state.damage}/${MAX_DAMAGE}。<br>${rankOf(state).name}の業務日誌を受理した。明朝、次の対象が搬入される。${promo}`;
    } else {
      $('result-title').innerHTML = '<span class="bad">区画封鎖</span>';
      $('result-text').innerHTML = `被害が限界に達し、第七収容区画は外部から封鎖された。収容を確認できた対象は ${state.contained}体。<br>担当者の安否は記録されていない。この記録は次の担当者に引き継がれる。`;
    }
    show('result');
  }

  function update() {
    if (state.status === 'playing') { save(state); render(); }
    else { render(); finishRun(); }
  }

  function startNew() {
    state = newRun(selectedRank);
    save(state);
    show('game');
    render();
  }

  function bind() {
    $('btn-new').onclick = startNew;
    $('btn-again').onclick = startNew;
    $('btn-continue').onclick = () => { state = load(); if (state) { show('game'); render(); } };
    $('btn-totitle').onclick = () => { show('title'); renderTitle(); };
    $('rank-select').onclick = (e) => {
      const el = e.target.closest('button[data-rank]');
      if (el) { selectedRank = +el.dataset.rank; renderTitle(); }
    };
    $('monster-panel').onclick = (e) => {
      if (e.target.id === 'btn-suppress') { suppress(state); update(); }
      if (e.target.id === 'btn-sedative') { sedative(state); update(); }
    };
    $('btn-roster').onclick = () => { renderRoster(); $('roster').classList.remove('hidden'); };
    $('btn-roster-close').onclick = () => $('roster').classList.add('hidden');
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
  window.ContainmentGame = { CARDS, MONSTERS, RANKS, newRun, observe, suppress, sedative, placeCard, execute, makeProtocol, makeCluePool,
    getState: () => state, setState: (s) => { state = s; update(); } };

  bind();
  renderTitle();
  show('title');
})();
