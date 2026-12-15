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
  const ADDENDA_KEY = 'containment-protocol-contained-v1'; // 個体ごとの収容成功回数（補遺の開示に使う）
  const ROSTER_KEY = 'containment-protocol-roster-v1'; // 職員名簿（業務をまたいで残る）
  const DEEP_OBSERVE = 3;      // 同じ怪物をこの回数目以降に観察すると、記録を照合して誤情報を暴ける
  const FROG_FIRST_RATE = 0.2; // 新人で最初の個体が殿様ガエルになる確率（それ以外は通常の抽選）
  const DEEP_AGITATION = 2;    // ただし照合つきの観察は興奮+2（通常は+1）

  // 異種レベル（怪物の危険度）。失敗したときの被害の大きさが変わる
  const LEVELS = {
    green:  { name: 'グリーン', note: '普通', cls: 'lv-green',  reverseDamage: 1, breachDamage: 1 },
    yellow: { name: 'イエロー', note: '危険', cls: 'lv-yellow', reverseDamage: 1, breachDamage: 2 },
    red:    { name: 'レッド',   note: '危険すぎ', cls: 'lv-red', reverseDamage: 2, breachDamage: 3 },
  };

  // 階級（昇進するほど怪物が難しくなり、できることも増える）
  // 新しい階級はこの配列の最後に足すだけでよい。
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
    { name: '新人研究員', observes: 8, lies: 0, verify: false, chain: false, suppress: 0, sedatives: 3, level: 'green', dummies: 1, record: 0,
      intro: '担当は異種レベル・グリーンの8体から3体。手がかりは基本的に本物（嘘をつく個体を除く）。失敗しても被害は小さい。',
      unlock: '' },
    { name: '若手研究員', observes: 10, lies: 1, verify: true, chain: false, suppress: 1, sedatives: 3, level: 'yellow', dummies: 2, record: 1,
      intro: '担当はイエローを中心とした8体から3体。記録に誤情報が1件ずつ紛れ込む。',
      unlock: '記録照合（同じ怪物の3回目以降の観察で誤情報を暴ける）と、緊急鎮圧（1回の業務で1度、対象の興奮を0にできる）。' },
    { name: '上級研究員', observes: 12, lies: 1, verify: true, chain: true, suppress: 2, sedatives: 2, level: 'yellow', dummies: 3, record: 2,
      intro: 'イエローに加え、4枚の手順の個体やレッドの個体を含む12体から3体。騒ぎは隣接区画の待機中の個体にも伝わる。',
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

  // 異種：手順と使用禁止カードは個体ごとに固定。収容記録の概要・特記から、正解の手順と順序を推論できるように書く。
  //   level   : 異種レベル  ranks: 担当する階級（0=新人 1=若手 2=上級）
  //   protocol: 正解の手順（固定）  banned: 使用禁止カード（手札に紛れ込む罠）
  //   obs     : この個体ならではの観察記録（必ず本物）
  //   special : 手順の枠の外で使える特別対応（1体につき1回。必ず代償か条件つき）
  //   trait   : 固有の性質（count / wet / love / escalate / nodamage）
  //   latent  : 潜在異常（作業中に本来の異常性が露呈し、異種レベルが上がる）
  //   variants: 型（手順・禁忌・特記の別の組み合わせ）。毎回、元の型か variants のどれかを引く
  //   addenda : 補遺。この個体の収容に成功するたび1行ずつ開示される（3行目で落ち）
  //   lies    : 階級に関係なく混じる誤情報の数（嘘をつく個体）  initAgitation: 搬入時の興奮
  const MONSTERS = [
    {
      id: '異種No.031', ordered: true, name: '数える者', level: 'green', ranks: [0],
      protocol: ['isolate', 'feed', 'sedate'], banned: ['sound'],
      desc: '概要：石膏様の材質からなる老人の座像。高さ約90cm。収容室内の在室人数を、小声で数え続けている。<br>特記：入室者数が奇数の回に限り、数え声が乱れ、像の位置が移動する。隔壁を閉鎖して在室人数を確定させると、数え声は停止する。停止後に差し入れた食物は「一人分」として受け取られる。受け取りの完了後に限り、鎮静剤の効果が確認されている。<br>固有：職員数が減少すると数え直しを始め、興奮が上昇する。',
      bannedWhy: '音響は使用不可。反響音を在室者として数える行動が確認された。同日、職員1名の退室記録がない。',
      obs: { card: 'isolate', need: true, text: '隔壁を閉じると、数え声が一定の数で止まった。' },
      special: { id: 'even', name: '数を揃える', text: '興奮−2', cost: '観察回数−1' },
      trait: 'count',
    },
    {
      id: '異種No.044', name: '濡れた図書室', level: 'green', ranks: [0],
      protocol: ['cold', 'dark', 'incense'], banned: ['mirror'],
      desc: '概要：書架を備えた収容室全体が対象である。室内では常時、水の滴下音が記録される。書架の本を開くと、頁の文字が消失する。<br>固有：連続して観察を行うと、記録用紙が湿潤し判読不能となる。',
      facts: {'cold': '室温を下げると滴下が凍結し、滴下音が停止する。', 'dark': '照明を落とすと、消失した文字が暗所に浮かび上がる。', 'incense': '香の煙に触れた文字は、紙面に再び定着する。'},
      bannedWhy: '鏡面は使用不可。鏡面に映った頁から文字が離脱し、壁面を伝って隣室へ移動した事例がある。',
      obs: { card: 'cold', need: true, text: '冷却を始めると、滴りの音が途切れた。' },
      special: { id: 'close', name: '頁を閉じる', text: '観察回数+1', cost: '次の実行で興奮+1' },
      trait: 'wet',
    },
    {
      id: '異種No.061', name: '灰を吐く炉守', level: 'green', ranks: [0],
      protocol: ['incense', 'cold', 'sedate'], banned: ['dark'],
      desc: '概要：老年男性の外見を持つ人型実体。咳嗽のたびに灰を吐出し、収容室の室温が上昇する。照度の高い環境では活動量が低い。',
      facts: {'incense': '煙の多い環境では咳嗽が停止する。', 'cold': '冷却により体内の熱源の温度が低下する。冷却の時機を誤った回では、熱源の活動が急激に増大した。', 'sedate': '鎮静剤の投与により、睡眠状態へ移行した記録がある。'},
      bannedWhy: '遮光は使用不可。暗所では体内の燃焼が増大する。',
      obs: { card: 'incense', need: true, text: '焚香を焚くと、灰の量が目に見えて減った。' },
      variants: [{
        protocol: ['cold', 'feed', 'sedate'], banned: ['incense'],
        facts: { cold: '冷却により、体内の熱源の温度が低下する。', feed: '木片を燃料として与えると、灰の吐出が止まる。', sedate: '鎮静剤の投与により、睡眠状態へ移行した記録がある。' },
        bannedWhy: '焚香は使用不可。本記録の時点では、煙を吸入すると体内の燃焼が増大する。前版の記述とは異なる。',
      }],
      special: { id: 'sweep', name: '灰を掃く', text: '興奮−2', cost: '手がかり1つが灰で判読不能になる' },
    },
    {
      id: '異種No.077', name: '鏡裏の配達員', level: 'green', ranks: [0],
      protocol: ['mirror', 'isolate', 'dark'], banned: ['sound'],
      desc: '概要：視認できない実体。収容室の扉を内側から叩き、職員の声に酷似した音声で職員の氏名を呼ぶ。',
      facts: {'mirror': '鏡面上にのみ、対象の像が記録される。', 'isolate': '区画を閉鎖すると、音声の到達範囲が縮小する。', 'dark': '照明を落とすと、気配の計測値が低下する。'},
      bannedWhy: '音響は使用不可。拡声を行った回では、全収容室の扉から同一の音声が記録された。',
      obs: { card: 'sound', need: false, text: '録音を再生したら、声が一つ増えた。' },
      variants: [{
        protocol: ['sound', 'dark', 'mirror'], banned: ['isolate'],
        facts: { sound: '別の氏名を館内放送すると、呼びかけが途切れる。', dark: '照明を落とすと、気配の計測値が低下する。', mirror: '鏡面上にのみ、対象の像が記録される。' },
        bannedWhy: '隔離は使用不可。本記録の時点では、閉鎖すると隔壁の内側から職員の声で開扉を求め続ける。',
      }],
      special: { id: 'callback', name: '名前を呼び返す', text: '手順の1枚の位置が確定', cost: '興奮+2' },
    },
    {
      id: '異種No.089', name: '飢えた温室', level: 'green', ranks: [0],
      protocol: ['feed', 'dark', 'cold'], banned: ['incense'],
      desc: '概要：植物の群生体。光を受けると蔓が伸長する。空腹時には職員の方向へ蔓を伸ばす行動が確認されている。',
      facts: {'feed': '給餌後は蔓を引き戻す。', 'dark': '暗所では蔓の伸長が停止する。', 'cold': '冷気により休眠状態へ移行する。'},
      bannedWhy: '焚香は使用不可。煙を吸入すると開花し、胞子を散布する。',
      obs: { card: 'dark', need: true, text: '照明を当てると、蔓の伸びる速度が上がった。' },
      variants: [{
        protocol: ['isolate', 'cold', 'feed'], banned: ['dark'],
        facts: { isolate: '区画を閉鎖すると、蔓が隔壁の外へ伸びなくなる。', cold: '冷気により休眠状態へ移行する。', feed: '肥料を与えると、蔓の動きが止まる。' },
        bannedWhy: '遮光は使用不可。本記録の株は暗所で根を伸ばし、床下の配管に侵入した。',
      }],
      special: { id: 'prune', name: '蔓を剪定する', text: '観察回数+1', cost: '次の実行で興奮+1' },
    },
    {
      id: '異種No.062', name: '眠らない子供', level: 'yellow', ranks: [1, 2],
      protocol: ['dark', 'sound', 'sedate'], banned: ['incense'],
      desc: '概要：10歳前後の少女の外見を持つ人型実体。収容室内を常時歩行している。閉眼状態の記録はない。<br>監視映像上の身長は、記録ごとに数センチずつ異なる。',
      facts: {'dark': '照明を落とすと、歩行速度が低下する。', 'sound': '子守唄の録音を再生すると、歩行を停止することがある。', 'sedate': '鎮静剤が到達すれば、睡眠状態へ移行する。'},
      lore: ['対象の睡眠中、同一区画にいる者も睡眠状態へ移行する。'],
      bannedWhy: '焚香は使用不可。香の煙を吸入した職員から順に睡眠状態へ移行し、うち2名は覚醒していない。',
      obs: { card: 'dark', need: true, text: '照明を落とすと、歩く速さが目に見えて落ちた。' },
      special: { id: 'lullaby', name: '子守唄', text: '興奮−3', cost: '施設被害+1' },
      latent: {
        extra: 'isolate',
        reveal: '手順の終盤、実体の輪郭が崩れ、少女ではない何かが現れかけた。',
      },
    },
    {
      id: '異種No.079', name: '恋する乙女', level: 'yellow', ranks: [1, 2],
      protocol: ['mirror', 'isolate', 'feed'], banned: ['incense'],
      desc: '概要：フランス人形の外見を持つ実体。全高約60cm。男性職員を視認すると、活動量が著しく増大する。<br>固有：男性職員が配属されている場合、手順を実行するたびに興奮が上昇する。',
      facts: {'mirror': '鏡に映った自身の像を注視している間、男性職員への反応が低下する。', 'isolate': '区画を閉鎖した回では、職員の負傷が記録されていない。', 'feed': '菓子を差し入れると、活動が停止する。'},
      bannedWhy: '焚香は使用不可。香の匂いを来客の合図として扱う行動が確認されている。',
      obs: { card: 'mirror', need: true, text: '手鏡を差し入れると、扉の前から離れた。' },
      special: { id: 'dress', name: '人形を着替えさせる', text: '手順の1枚の位置が確定', cost: '興奮+2' },
      trait: 'love',
    },
    {
      id: '異種No.093', name: '三秒遅れの影', level: 'yellow', ranks: [1, 2],
      protocol: ['sound', 'mirror', 'isolate'], banned: ['sedate'],
      desc: '概要：人型実体。対象の影は、本体の動作より約3秒遅れて追従する。',
      facts: {'sound': '一定周期の音を流すと、影の遅延が短縮する。', 'mirror': '鏡に映した影は、その位置に留まる。', 'isolate': '影を含めて区画を閉鎖した回に限り、収容が記録されている。'},
      bannedWhy: '鎮静は使用不可。本体の睡眠中、影のみが単独で移動する。',
      obs: { card: 'sound', need: true, text: 'メトロノームを鳴らすと、影の遅れが一秒まで縮んだ。' },
      special: { id: 'step', name: '影を踏む', text: '手順の1枚の位置が確定', cost: '次に収容する個体の初期興奮+1', needNext: true },
    },
    {
      id: '異種No.115', name: '溺れた合唱団', level: 'yellow', ranks: [2],
      protocol: ['cold', 'dark', 'sound', 'sedate'], banned: ['feed'],
      desc: '概要：複数の声で歌唱する実体。声の数は記録ごとに異なる。歌唱を聴取した職員が、無意識に水場へ移動した事例が複数ある。',
      facts: {'cold': '冷水を浴びせると、声量が低下する。', 'dark': '暗所では、声の数が一つずつ減少する。', 'sound': '歌唱を逆再生した音で、歌唱を相殺できる。', 'sedate': '歌唱の停止後は、鎮静剤により睡眠状態へ移行する。'},
      bannedWhy: '給餌は使用不可。喉が潤い、声量が増大する。',
      obs: { card: 'dark', need: true, text: '照明を落とすと、合唱の声が一つ減った。' },
      special: { id: 'sing', name: '一緒に歌う', text: '興奮−3', cost: '応急鎮静の残り−1' },
    },
    {
      id: '異種No.103', name: '消えない影', level: 'red', ranks: [2],
      protocol: ['dark', 'incense', 'cold', 'sedate'], banned: ['mirror'],
      desc: '概要：床面に投影された影のみからなる実体。光源を向けるほど、影の濃度が上がる。<br>固有：収容に失敗するたび、区画の損傷が拡大する。',
      facts: {'dark': '照明を落とすと、輪郭が不明瞭になる。', 'incense': '煙の流れに沿って、影の形状が崩れる。', 'cold': '冷気を当てると、影が床面に固着する。', 'sedate': '鎮静剤が浸透すると、影の移動が停止する。'},
      bannedWhy: '鏡面は使用不可。鏡に映った影が、別個の実体として計数された。',
      obs: { card: 'dark', need: true, text: '照明を一段落とすごとに、影の濃さが一段下がった。' },
      special: { id: 'cutlight', name: '照明を絶つ', text: '興奮を0にする', cost: '次に収容する個体の初期興奮+2', needNext: true },
      trait: 'escalate',
    },
    {
      id: '異種No.008', ordered: true, name: '殿様ガエル', level: 'green', ranks: [0],
      protocol: ['feed', 'isolate', 'sedate'], banned: ['mirror'],
      desc: '概要：体長約10cmのトノサマガエル。頭部に髷を結っている。人語を解し、職員に対して命令口調で発話する。命令に従わない場合、「打首」「切腹」等の語を連呼する。発話以外の異常性は確認されていない。<br>特記：最初に献上品（餌）を差し出すと、発話が穏やかになる。穏やかなうちに、隔壁で囲った区画へ「御殿でございます」と案内すると、自ら入室する。入室後に鎮静剤を勧めると「苦しゅうない」と発話し、睡眠状態へ移行する。順序を違えた場合は「無礼者」と発話し、宣告の語を連呼する。',
      bannedWhy: '鏡面は使用不可。鏡に映った自身の髷を視認し、約12時間にわたり「打首」と発話し続けた。同日、担当職員1名が配置転換を申請した。',
      obs: { card: 'feed', need: true, text: '蠅を差し入れると、「苦しゅうない」と言って命令をやめた。' },
      special: { id: 'audience', name: '謁見する', text: '手がかり1件（興奮は上がらない）', cost: '観察回数−1' },
      trait: 'nodamage',
      addenda: [
        '「打首」「切腹」「市中引き回し」等の宣告が頻繁に行われる。職員への威嚇発言は、収容作業中も継続する。',
        '宣告の実行は、現在まで確認されていない。',
        '打首の宣告は計214件、執行は0件である。宣告の最中に謁見を申し出た職員は、通常より長く話を聞くことができた。',
      ],
    },
    {
      id: '異種No.056', name: 'おしゃべりドクロ', level: 'green', ranks: [0],
      protocol: ['sound', 'dark', 'isolate'], banned: ['sedate'],
      desc: '概要：台座に安置された人間の頭蓋骨。関西方言で常時発話している。人の接近を感知すると、発話速度が約3倍となる。<br>固有：この個体の観察記録には、新人の担当でも嘘が混じる。',
      facts: {'sound': '音を流すと、発話量が減少する。', 'dark': '照明を落とすと、眼窩内部の発光が消失する。', 'isolate': '区画を閉鎖した回では、翌朝まで発話が記録されなかった。'},
      lore: ['発話内容の約3分の1は虚偽である（観察の1〜2回目のどちらかに、必ず虚偽が1件混じる）。'],
      bannedWhy: '鎮静は使用不可。骨に薬剤は作用せず、注射時の痛みについて約6時間発話し続けた。',
      obs: { card: 'sound', need: true, text: 'ラジオを流すと、「ええ曲やな」と言ったきり黙った。' },
      special: { id: 'nod', name: '相槌を打つ', text: '手がかり1件（観察回数を使わない）', cost: '興奮+2' },
      lies: 1,
    },
    {
      id: '異種No.024', name: '幸せの青い鳥', level: 'green', ranks: [0, 1],
      protocol: ['dark', 'isolate', 'sedate'], banned: ['mirror'],
      desc: '概要：体長約30cmの鳥類。羽色は青。収容室内の樹木に営巣し、常時在室。給餌を行った場合、宝石または装飾品を職員へ引き渡す行動が確認されている。<br>監視映像では、巣の中の羽が青ではない色に記録されることがある。',
      facts: {'dark': '照度を下げると、巣へ戻る。', 'isolate': '区画を閉鎖すると、外部へ出ようとする行動が見られない。', 'sedate': '鎮静剤の投与により、睡眠状態へ移行する。'},
      lore: ['引き渡された宝石を所持し続けた職員は、対象を屋外へ放ちたいという衝動を訴える。放たれた個体の行方を、記録は追っていない。'],
      bannedWhy: '鏡面は使用不可。鏡像を同種個体と認識し、鳴き声で群れを呼ぶ行動が確認されている。',
      obs: { card: 'dark', need: true, text: '照明を落とすと、鳥は巣に戻って動かなくなった。' },
      addenda: [
        '引き渡された宝石は、鑑定の結果いずれも本物であった。',
        '宝石を受け取った職員のうち3名が、収容室の扉を開けようとして制止された。',
        '対象の興奮が見られない状態で受け取った宝石については、所持した職員から衝動の訴えがない。',
      ],
      special: { id: 'trade', name: '餌と宝石を交換する', text: '観察回数+2 か 被害−1', cost: '収容後に「放つ」の誘惑が残る（押すと被害+3）' },
      latent: {
        extra: 'feed',
        reveal: '手順の終盤、羽の青が剥がれ落ち、下から別の色が覗いた。鳥は空腹を訴えるように鳴いている。',
      },
    },
    {
      id: '異種No.012', name: '今なお動く古時計', level: 'yellow', ranks: [1, 2],
      protocol: ['cold', 'dark', 'isolate'], banned: ['sound'],
      desc: '概要：老年男性の外見を持つ人型実体。揺り椅子に着座した状態で睡眠を継続している。椅子の揺れは正確に1秒間隔である。',
      facts: {'cold': '冷却すると、揺れの間隔が延長する。', 'dark': '対象は照度により時刻を判断している。照明を落とすと、時刻の判断ができなくなる。', 'isolate': '区画を閉鎖した回では、12時の鐘の発生が記録されなかった。'},
      lore: ['室内の時計が12時を指すと活性化し、「ボーン」という音声を12回発する。聴取した職員から、時間感覚の喪失が報告されている。'],
      bannedWhy: '音響は使用不可。外部の周期音に揺れが同調し、鐘が13回発せられた。13回目を聴取した職員の勤務記録は、同日付で途絶えている。',
      obs: { card: 'cold', need: true, text: '区画を冷やすと、揺れの間隔が1秒から3秒に伸びた。' },
      special: { id: 'rewind', name: '針を戻す', text: '興奮−3', cost: '次の観察記録が判読不能になる' },
    },
    {
      id: '異種No.120', name: 'タウロスミノ', level: 'yellow', ranks: [2],
      protocol: ['feed', 'incense', 'sedate', 'isolate'], banned: ['mirror'],
      desc: '概要：上半身が成人男性、下半身がホルスタイン種の牛からなる実体。常時落涙している。意思疎通は可能。情緒が不安定で、赤色の物体を視認すると暴れる。<br>固有：収容室の赤色警告灯のため、搬入時から興奮している（初期興奮2）。',
      facts: {'feed': '空腹のうちは落涙が止まらない。', 'incense': '香を焚くと、泣き声が小さくなる。', 'sedate': '鎮静剤の投与を受け入れることがある。', 'isolate': '区画を閉鎖した回では、隔壁に蹄の痕が残っていない。'},
      bannedWhy: '鏡面は使用不可。自身の像を視認して泣き崩れ、4日間にわたり落涙が続いた。',
      obs: { card: 'incense', need: true, text: '香を焚くと、しゃくり上げる間隔が長くなった。' },
      special: { id: 'listen', name: '話を聞く', text: '興奮−3', cost: '観察回数−1' },
      initAgitation: 2,
    },
    {
      id: '異種No.131', name: '終電の車掌', level: 'yellow', ranks: [1, 2],
      protocol: ['mirror', 'sound', 'isolate'], banned: ['feed'],
      desc: '概要：制帽と制服を着用した人型実体。収容室内を往復しながら、実在しない駅名を一定の間隔で読み上げる。<br>発見経緯：廃止された深夜バスの乗り場で、存在しない路線の終電を待つ乗客が毎晩増加していた。乗客はいずれも、乗車券を所持していなかった。<br>事故記録：読み上げられた駅名はいずれも実在しない地名であるが、乗車した職員は翌朝、その地名を記した標識の下で発見された。',
      facts: { mirror: '窓に見立てた鏡面に自身の姿が映ると、車掌は検札の手を止める。', sound: '発車ベルの録音を流すと、駅名の読み上げが中断する。', isolate: '区画を閉鎖した回では、翌朝の所在不明者が出ていない。' },
      bannedWhy: '給餌は使用不可。差し入れた食物を車内での飲食とみなし、居合わせた職員を次の停車駅で降車させようとした。',
      special: { id: 'pass', name: '定期券を見せる', text: '手がかり1件（観察回数を使わない）', cost: '興奮+1。対象の興奮が3以上だと検札に応じない' },
      addenda: [
        '駅名の数は、記録のたびに1つずつ増えている。',
        '増えた駅名は、いずれも過去に収容事故のあった土地の名である。',
        '定期券を提示された回では、車掌は興奮の有無にかかわらず検札を行った。現在の停車駅リストの最後には、この施設の名前が記載されている。',
      ],
    },
    {
      id: '異種No.142', name: '赤い糸の老婆', level: 'yellow', ranks: [2],
      protocol: ['mirror', 'cold', 'isolate', 'sedate'], banned: ['incense'],
      desc: '概要：和装の老年女性の外見を持つ人型実体。十本の指から赤い糸が伸び、収容室の壁の内側へ続いている。<br>発見経緯：縁結びで知られる神社の境内で、参拝客同士が指の糸で繋がり、離れられなくなっていた。<br>事故記録：糸で結ばれた二名は、心拍と体温が同期する。片方が負傷すると、もう片方にも同じ位置に同じ傷が現れた。',
      facts: { mirror: '糸は鏡越しに見ると、張り具合まで確認できる。', cold: '冷却すると糸が硬化し、張力が伝わらなくなる。', isolate: '区画を閉鎖すると、壁の向こうへ続く糸の張りが緩む。', sedate: '鎮静剤の投与で対象が眠ると、結ばれた者同士の心拍の同期が止まる。' },
      bannedWhy: '焚香は使用不可。煙が糸を伝って広がり、糸で結ばれた職員全員が同時に咳込み、倒れた。',
      special: { id: 'cut', name: '糸を切る', text: '興奮−3', cost: '施設被害+1（糸の先の誰かが負傷する）' },
      addenda: [
        '老婆の十本の指すべてに糸が結ばれている。',
        '糸の先を辿る試みは、収容室の壁で途切れる。壁の向こう側にも糸は続いている。糸は鏡越しにのみ、結び目まで視認できる。',
        '鏡で結び目を確かめた後に切った糸では、もう一方の者に傷は現れなかった。職員全員の指を調べたところ、糸の結ばれていない者はいなかった。調査を行った職員も含めて。',
      ],
    },
    {
      id: '異種No.156', name: '蜂巣の女王', level: 'yellow', ranks: [1, 2],
      protocol: ['incense', 'cold', 'feed'], banned: ['sound'],
      desc: '概要：食卓の椅子に着座した成人女性の実体。頸部から上は蜂の巣に置き換わっており、巣には多数の蜂が出入りしている。<br>発見経緯：養蜂家の一家が失踪した家屋で、食卓に着座したままの状態で発見された。<br>事故記録：蜂は女王の記憶を運んでいるとみられ、刺された職員は、女王の生前の記憶を断片的に想起する。',
      facts: { incense: '香の煙を流すと、蜂の羽音が静まる。', cold: '冷気により、蜂の動きが鈍る。', feed: '砂糖水を与えると、女王は食卓に向き直り、動かなくなる。' },
      bannedWhy: '音響は使用不可。低周波音に反応した蜂が一斉に巣を出て、職員3名が刺傷を負った。3名はいずれも、見知らぬ家の食卓の記憶を語った。',
      special: { id: 'honey', name: '蜜を採取する', text: '観察回数+2', cost: '興奮+2' },
      addenda: [
        '蜜の味は、食べた職員ごとに異なる。全員が「子供の頃に食べた味」と証言する。',
        '蜂の数が減るほど、女王の容姿は若返る。',
        '冷気で蜂が鈍っている間は、蜜を採取しても女王は反応しない。現在の蜂の数は、搬入時の約半分である。女王の年齢は、発見時の推定より若く見える。',
      ],
    },
    {
      id: '異種No.167', name: '天井の修道女', level: 'red', ranks: [2],
      protocol: ['dark', 'sound', 'incense', 'isolate'], banned: ['mirror'],
      desc: '概要：修道服を着用した人型実体。天井に逆さまに立ち、常時、祈りの言葉を唱えている。顔面は観測されていない。<br>発見経緯：閉鎖された修道院で、天井に逆さまの足跡だけが増え続けていた。<br>事故記録：祈りを録音して逆再生すると、事故や災害の日時が読み上げられていることが判明した。これまでのところ、すべて的中している。',
      facts: { dark: '照明を落とすと、天井の足跡の増加が止まる。', sound: '祈りを逆再生した音を流すと、祈りが途切れる。', incense: '香を焚くと、対象は天井から降り、床に跪く。', isolate: '区画を閉鎖した回では、隣室の天井に足跡が現れなかった。' },
      bannedWhy: '鏡面は使用不可。鏡に映した天井では足跡が床の側に記録され、居合わせた職員が天井に立っていた。',
      special: { id: 'chant', name: '唱和する', text: '手がかり1件（観察回数を使わない）', cost: '興奮+2' },
      addenda: [
        '祈りの最後の一語だけは、通常再生でも聞き取れる。',
        'その一語は、聞いた職員ごとに異なる。',
        '祈りが始まってすぐに唱和した職員は、続く祈りの意味まで理解できた。全員が「最後の一語は自分の名前だった」と証言している。',
      ],
    },
    {
      id: '異種No.178', name: '止まない雨', level: 'yellow', ranks: [1, 2],
      protocol: ['mirror', 'cold', 'isolate'], banned: ['sound'],
      desc: '概要：収容室内の天井付近から降り続ける雨。雨雲は観測されていない。排水を行っても、室内の水位は下がらない。<br>発見経緯：空き家の一室にのみ雨が降り続けており、排水しても水位が下がらなかった。<br>事故記録：雨水は海水に近い成分である。雨音に混じる声は、溺死した人々の最期の言葉と推定されている。',
      facts: { mirror: '鏡面を天井に向けると、雨は鏡に吸い込まれるように弱まる。', cold: '室温を下げると、雨が霙に変わり、雨音が弱まる。', isolate: '区画を閉鎖すると、隣室への浸水が止まる。' },
      bannedWhy: '音響は使用不可。雨音を増幅した回では声の数が増え、うち1つは当日の担当職員の声であった。',
      special: { id: 'umbrella', name: '傘を差す', text: '手がかり1件（興奮は上がらない）', cost: '観察回数−1' },
      addenda: [
        '雨量は、近隣で水難事故があった日に増える。',
        '声の数は、搬入時より増えている。',
        '傘の下では雨音が止み、声だけが聞こえる。傘の下で聞いた声に、偽りはなかった。昨日から、雨音の中に職員の声が混じっている。本人はまだ生きている。',
      ],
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
  // チュートリアル枠以外の走り書きは、順番をそのまま書かない（「続けてやった」「端だった」程度）
  function vagueMemo(protocol, truth) {
    const len = protocol.length;
    if (Math.random() < 0.5) {
      // 隣り合う2枚（どちらが先かは書かない）。誤りなら、実際は隣り合わない2枚
      const far = [];
      for (let i = 0; i < len; i++) for (let j = i + 2; j < len; j++) far.push([i, j]);
      const k = rand(len - 1);
      const [i, j] = truth || !far.length ? [k, k + 1] : pick(far);
      const [a, b] = shuffle([protocol[i], protocol[j]]);
      return pick([
        `${cn(a)}と${cn(b)}は、間を空けずに続けてやった。どっちが先だったかは覚えていない。`,
        `${cn(a)}、${cn(b)}。この2つは続けてやる。順番は……思い出せない。`,
      ]);
    }
    // 端かどうか（最初か最後か、までは書かない）
    const i = rand(len);
    const edge = i === 0 || i === len - 1;
    const sayEdge = truth ? edge : !edge;
    return sayEdge
      ? pick([`${cn(protocol[i])}は端だった。最初か最後か、どっちかだ。`, `${cn(protocol[i])}を真ん中に置くな。`])
      : pick([`${cn(protocol[i])}は端じゃない。間に挟んだ。`, `${cn(protocol[i])}を最初や最後にやった奴は、戻ってこなかった。`]);
  }

  function makeMemos(protocol, honest, tutorial) {
    const truth = honest || Math.random() < MEMO_TRUE_RATE;
    const len = protocol.length;
    const kind = tutorial ? pick(['pos', 'order']) : 'vague';
    let text;
    if (kind === 'vague') {
      text = vagueMemo(protocol, truth);
    } else if (kind === 'pos') {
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
  const GIVEN_M = ['誠', '透', '亘', '司', '駿', '航', '直人', '一樹', '修', '朔', '陽', '実'];
  const GIVEN_F = ['玲', '奏', '凛', '静', '澪', '恵', '詩織', '弥生', '紗季', '冬子', '環', '律'];
  const ROLES = ['投薬担当', '警備班', '記録係', '監視員', '搬入担当', '清掃員'];
  const STAFF_SIZE = 4;

  function makeStaff() {
    const names = new Set();
    const staff = [];
    while (staff.length < STAFF_SIZE) {
      const sex = Math.random() < 0.5 ? 'm' : 'f';
      const name = `${pick(SURNAMES)} ${pick(sex === 'm' ? GIVEN_M : GIVEN_F)}`;
      if (names.has(name)) continue;
      names.add(name);
      staff.push({ name, sex, role: pick(ROLES), status: '勤務中', note: '' });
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
      if (p.status === '行方不明') staffLost(state);
    } else if (kind === 'injury') {
      const p = pick(active);
      p.status = '殉職';
      p.note = `${m.id} の鎮圧作業中に死亡。遺体の一部は回収されていない。`;
      addLog(state, `職員記録：${p.name}（${p.role}）を「殉職」に変更。`, 'bad');
      staffLost(state);
    } else if (kind === 'collapse') {
      active.forEach((p) => { p.status = '行方不明'; p.note = '第七収容区画の封鎖時、区画内に残留。以後の記録なし。'; });
    }
  }

  // 固有「数える者」：職員が1人減るたびに興奮+1
  function staffLost(state) {
    const def = monsterDef(current(state).id);
    if (def.trait === 'count' && state.status === 'playing') {
      addLog(state, `${def.id}：数え声が止み、最初から数え直し始めた。（興奮+1）`, 'meh');
      raiseAgitation(state, 1);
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
  const posClue = (c, i, len) => ({ kind: 'pos', card: c, i, text: `手順の${posName(i, len)}は「${cn(c)}」らしい。` });
  const orderClue = (a, b) => ({ kind: 'order', a, b, text: `「${cn(a)}」は「${cn(b)}」より先に行うべきだ。` });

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

  // ===== 観察の手がかり（記録で候補、観察で順序） =====
  // 収容記録の特記で必要なカードが分かるので、観察は主に順序を担当する。
  // 手がかりは「それまでの情報で絞れていない候補を、さらに絞るもの」だけを順に並べる（重複なし）。
  function arrangements(cards, n) {
    const out = [];
    const rec = (a) => { if (a.length === n) { out.push(a); return; } for (const c of cards) if (!a.includes(c)) rec([...a, c]); };
    rec([]);
    return out;
  }
  function clueHolds(p, c) {
    if (c.kind === 'need') return p.includes(c.card);
    if (c.kind === 'noneed') return !p.includes(c.card);
    if (c.kind === 'pos') return p[c.i] === c.card;
    if (c.kind === 'order') return p.indexOf(c.a) < p.indexOf(c.b);
    return true;
  }
  function makeOrderPool(protocol, hand, vague) {
    const len = protocol.length;
    const known = protocol.filter((c) => c !== vague);
    let cands = arrangements(vague ? hand : protocol, len).filter((p) => known.every((c) => p.includes(c)));
    const weak = [];
    if (vague) {
      weak.push(needClue(vague));
      hand.filter((c) => !protocol.includes(c)).forEach((c) => weak.push(noneedClue(c)));
    }
    for (let i = 0; i < len; i++) for (let j = i + 1; j < len; j++) weak.push(orderClue(protocol[i], protocol[j]));
    const strong = protocol.map((c, i) => posClue(c, i, len));
    const pool = [];
    for (const c of [...shuffle(weak), ...shuffle(strong)]) {
      if (cands.length <= 1) break;
      const next = cands.filter((p) => clueHolds(p, c));
      if (next.length < cands.length) { pool.push(c); cands = next; }
    }
    return pool;
  }
  const VAGUE_NOTE = '（この行は黒く塗り潰されている。何らかの処置で対象が静まった、とだけ読める）';

  function newRun(rankIndex) {
    const rank = Math.max(0, Math.min(RANKS.length - 1, rankIndex | 0));
    const R = RANKS[rank];
    // その階級の担当から3体を引く（手順と使用禁止カードは個体ごとに固定）
    const roster = MONSTERS.filter((m) => m.ranks.includes(rank));
    let drawn = shuffle(roster.length ? roster : MONSTERS);
    // 新人の導入：最初の個体に殿様ガエルが出やすい（物騒な台詞で焦らせる）
    const frogDef = drawn.find((m) => m.trait === 'nodamage');
    if (rank === 0 && frogDef && Math.random() < FROG_FIRST_RATE) drawn = [frogDef, ...drawn.filter((m) => m !== frogDef)];
    const monsters = drawn.slice(0, 3).map((d) => {
      // 型：一部の個体は手順・禁忌・特記の組み合わせが複数あり、毎回どれかを引く（収容回数は個体で共通）
      const variant = d.variants ? rand(d.variants.length + 1) : 0;
      const m = variant ? Object.assign({}, d, d.variants[variant - 1]) : d;
      const allowed = CARD_IDS.filter((c) => !m.banned.includes(c));
      const protocol = m.protocol.slice();
      // 潜在異常をもつ異種：露呈したときに足される1枚（手札には最初から入れる）
      const extra = m.latent ? m.latent.extra : null;
      // ダミーは潜在異常の1枚とは別に確保する（新人でも所見が2つそろうように）
      const base = extra ? makeHand([...protocol, extra], allowed, R.dummies) : makeHand(protocol, allowed, R.dummies);
      const plainHand = base.filter((c) => c !== extra);
      // 使用禁止カードも手札に入る（罠）。手がかりの対象にはしない
      const hand = CARD_IDS.filter((c) => base.includes(c) || m.banned.includes(c));
      // 記録の特記：必要なカードは分かるが、順番は書かれていない（文の並びも毎回入れ替わる）。
      // 上級では1枚ぶんが塗り潰されている。新人のチュートリアル枠（ordered）は順番まで読める。
      const tutorial = !!m.ordered;
      const vague = !tutorial && rank >= 2 ? pick(protocol) : null;
      const notes = tutorial ? null : shuffle([
        ...protocol.map((c) => (c === vague ? { text: VAGUE_NOTE } : { card: c, text: m.facts[c] })),
        ...(m.lore || []).map((t) => ({ text: t })),
        // 使用禁止の理由は特記に紛れ込ませる（見出しにはしない）。チュートリアル枠だけは見出しで教える
        { text: m.bannedWhy.replace(/^.+?は使用不可。/, ''), banned: true },
      ]);
      // 行動所見：塗り潰された1枚を探すためだけに使う（上級のみ）
      const signs = vague ? makeSigns([vague], plainHand.filter((c) => c === vague || !protocol.includes(c)), null) : [];
      const verifyQueue = signs.map(verifyClue);
      const pool = makeOrderPool(protocol, plainHand, vague)
        .filter((p) => !((p.kind === 'need' || p.kind === 'noneed') && signs.some((sg) => sg.card === p.card)));
      // 予兆：観察1〜3回目のどこかで、露呈のときに要るカードが分かる（必ず本物）
      if (extra) pool.splice(rand(Math.min(3, pool.length + 1)), 0, { text: `予兆：作業が終わりに近づくと、対象は別の何かに変わりかける。そのときは「${cn(extra)}」が要る、と前任者の報告にある。` });
      // 誤情報：観察の1〜2回目のどちらかに必ず1件ずつ混ぜる（順序についての嘘）
      const kinds = shuffle(['pos', 'order']).slice(0, Math.max(R.lies, m.lies || 0));
      for (const k of kinds) pool.splice(rand(Math.min(2, pool.length + 1)), 0, makeLie(protocol, k, plainHand));
      return {
        id: m.id,
        level: m.level,
        protocol,
        hand,
        clues: makeMemos(protocol, R.lies === 0, tutorial),
        signs,
        verifyQueue: verifyQueue.map((p) => ({ text: p.text, verify: p.verify })),
        cluePool: pool.map((p) => ({ text: p.text, lie: !!p.lie })),
        observed: 0,
        agitation: m.initAgitation || 0,
        attempts: 0,
        record: null,
        notes,
        variant,
        banned: m.banned.slice(),
        bannedWhy: m.bannedWhy,
        extra,
        latent: !!extra,
      };
    });
    const run = {
      version: 14,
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
    arrive(run);
    return run;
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

  // 殿様ガエル：物騒なことばかり言って焦らせるが、実害はない。興奮が高いほど大げさになる
  const FROG_LINES = [
    ['面を上げい。余は腹が減ったぞ。', '控えおろう！ 頭が高い！', '遅い！ 打首じゃ！', 'そこの者、家老に告げ口してくれるわ。', '余の前で欠伸をしたな。市中引き回しの上、打首じゃ。'],
    ['無礼者！ 切腹を申し付ける！', '者ども、出あえ！ 出あえ！', '一族郎党、末代まで打首じゃ！', '島流しじゃ！ 島流しにしてくれる！', 'この城を枕に、討ち死にしてくれるわ！'],
    ['余の怒りは三日三晩止まらぬぞ！', '天下の兵を挙げ、この局を焼き払ってくれるわ！', '全員打首獄門じゃ！ 晒し首じゃ！', '公方様に申し上げるぞ！ お取り潰しじゃ！ 改易じゃ！', '七代先まで祟ってくれるわ！'],
  ];
  function frogLine(state, m) {
    const tier = m.agitation >= 5 ? 2 : m.agitation >= 3 ? 1 : 0;
    addLog(state, `${m.id}：「${pick(FROG_LINES[tier])}」`, tier === 2 ? 'bad' : 'meh');
  }

  function raiseAgitation(state, n) {
    const m = current(state);
    m.agitation = Math.max(0, m.agitation + n);
    const frog = monsterDef(m.id).trait === 'nodamage';
    if (frog && m.agitation >= MAX_AGITATION) {
      m.agitation = BREACH_RESET;
      addLog(state, `⚠ 警報。館内放送「${m.id} 収容室にて重大な脅迫行為を確認。当該区画の職員は直ちに退避せよ」`, 'bad');
      addLog(state, `${m.id}：「${pick(FROG_LINES[2])}」`, 'bad');
      const p = (state.staff || []).find((x) => x.status === '勤務中');
      addLog(state, `職員記録：${p ? `${p.name}（${p.role}）が退避中に転倒。` : ''}確認の結果、負傷なし。隔壁・設備に損傷なし。対象は体長10センチのカエルのままである。`, 'meh');
      state.fakeAlarm = true;
    } else if (frog && n > 0) {
      frogLine(state, m);
    } else if (m.agitation >= MAX_AGITATION) {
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
      const cand = m.hand.filter((c) => !m.protocol.includes(c) && c !== m.taboo && c !== m.extra && !m.banned.includes(c));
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
  function observeCost(state, m) { return (isDeep(state, m) ? DEEP_AGITATION : 1) + (m.observeExtra || 0); }

  function observe(state) {
    const m = current(state);
    if (state.status !== 'playing' || state.observesLeft <= 0 || m.cluePool.length === 0) return false;
    const cost = observeCost(state, m);
    const deep = isDeep(state, m);
    state.observesLeft--;
    drawClue(state, m, deep);
    raiseAgitation(state, cost);
    return true;
  }

  // 観察記録を1件引く（観察と、一部の特別対応で使う）
  function drawClue(state, m, deep) {
    if (!m.cluePool.length) return false;
    m.observed++;
    let clue = m.cluePool.shift();
    if ((state.stages || []).includes(3)) clue = addNoise(m, clue);
    const def = monsterDef(m.id);
    if (def.trait === 'wet' && m.observeStreak >= 1) {
      clue = { text: '（記録の紙が濡れて判読不能）', smudged: true };
      addLog(state, `${def.id}：続けて観察したため、記録の紙が水を吸って読めなくなった。`, 'meh');
    } else if (m.pendingSmudge) {
      clue = { text: '（灰に汚れて判読不能）', smudged: true };
      m.pendingSmudge = false;
    }
    m.observeStreak = (m.observeStreak || 0) + 1;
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

  // ===== 特別対応：個体ごとに1つ。手順の枠の外で使える（1体につき1回。必ず代償か条件つき） =====
  function unknownPositions(m) {
    const known = [m.record && m.record.pos !== undefined ? m.record.pos : -1].concat(m.revealed || []);
    return m.protocol.map((c, i) => i).filter((i) => !known.includes(i));
  }
  // 使えない理由を返す（使えるなら空文字）
  function specialBlock(state, m) {
    const sp = monsterDef(m.id).special;
    if (!sp) return '特別対応なし';
    if (m.specialUsed) return '実施済み';
    if (sp.needNext && state.index + 1 >= state.monsters.length) return '次に収容する個体がいない';
    if (sp.id === 'even' && state.observesLeft <= 0) return '観察回数が残っていない';
    if (sp.id === 'sing' && !(state.sedativesLeft > 0)) return '応急鎮静が残っていない';
    if (['audience', 'listen'].includes(sp.id) && state.observesLeft <= 0 && !(sp.id === 'audience' && knows(monsterDef(m.id)) && m.agitation >= 3)) return '観察回数が残っていない';
    if (['audience', 'nod', 'pass', 'chant', 'umbrella'].includes(sp.id) && !m.cluePool.length) return 'これ以上の記録はない';
    if (sp.id === 'umbrella' && state.observesLeft <= 0) return '観察回数が残っていない';
    if (sp.id === 'pass' && m.agitation >= 3 && !knows(monsterDef(m.id))) return '車掌は検札に応じない（興奮3以上）';
    if (sp.id === 'cut' && m.agitation === 0) return '対象は落ち着いている';
    if (['callback', 'dress', 'step'].includes(sp.id) && !unknownPositions(m).length) return '位置はすべて判明している';
    if (['even', 'sweep', 'lullaby', 'sing', 'cutlight', 'rewind', 'listen'].includes(sp.id) && m.agitation === 0) return '対象は落ち着いている';
    return '';
  }
  function bumpNext(state, n) {
    const next = state.monsters[state.index + 1];
    if (next) next.agitation = Math.min(MAX_AGITATION - 1, next.agitation + n);
  }
  function revealOne(state, m, how) {
    const i = pick(unknownPositions(m));
    m.revealed = (m.revealed || []).concat(i);
    stageNote(m, `特別対応（${how}）：手順の${posName(i, m.protocol.length)}は「${cn(m.protocol[i])}」。`);
    addLog(state, `${how}：手順の${posName(i, m.protocol.length)}は「${cn(m.protocol[i])}」だと分かった。`, 'ok');
  }
  function calm(m, n) { m.agitation = Math.max(0, m.agitation - n); }

  function special(state, opt) {
    if (state.status !== 'playing') return false;
    const m = current(state);
    if (specialBlock(state, m)) return false;
    const sp = monsterDef(m.id).special;
    if (sp.id === 'trade' && opt === 'repair' && state.damage <= 0) return false;
    m.specialUsed = true;
    switch (sp.id) {
      case 'even':
        state.observesLeft--;
        calm(m, 2);
        addLog(state, '特別対応「数を揃える」：職員を1名入れて人数を偶数にした。数え声が落ち着く。（興奮−2・観察回数−1）', 'ok');
        break;
      case 'close':
        state.observesLeft++;
        m.nextExecAgitation = (m.nextExecAgitation || 0) + 1;
        addLog(state, '特別対応「頁を閉じる」：開いていた本をすべて閉じた。乾いた頁から記録を書き写せる。（観察回数+1・次の実行で興奮+1）', 'ok');
        break;
      case 'prune':
        state.observesLeft++;
        m.nextExecAgitation = (m.nextExecAgitation || 0) + 1;
        addLog(state, '特別対応「蔓を剪定する」：伸びた蔓を切り落とした。視界が開け、観察しやすくなる。対象は傷を気にしている。（観察回数+1・次の実行で興奮+1）', 'ok');
        break;
      case 'sweep': {
        calm(m, 2);
        const readable = m.clues.filter((c) => !c.sys && !c.exp && !c.smudged && !c.exposed);
        if (readable.length) {
          const c = pick(readable);
          Object.assign(c, { text: '（灰に汚れて判読不能）', smudged: true, lie: false, memo: false });
          addLog(state, '特別対応「灰を掃く」：床の灰を掃き出した。舞った灰で、記録の1枚が読めなくなった。（興奮−2）', 'ok');
        } else {
          m.pendingSmudge = true;
          addLog(state, '特別対応「灰を掃く」：床の灰を掃き出した。舞った灰が記録用紙に積もっている。次の観察記録は読めない。（興奮−2）', 'ok');
        }
        break;
      }
      case 'callback':
        revealOne(state, m, '名前を呼び返す');
        addLog(state, '扉の向こうの声が、呼び返された名前を繰り返している。（興奮+2）', 'meh');
        raiseAgitation(state, 2);
        break;
      case 'dress':
        revealOne(state, m, '人形を着替えさせる');
        addLog(state, '人形は着替えの間、職員の手をじっと見ていた。（興奮+2）', 'meh');
        raiseAgitation(state, 2);
        break;
      case 'step':
        revealOne(state, m, '影を踏む');
        bumpNext(state, 1);
        addLog(state, '踏まれた影は三秒後に剥がれ、隣の区画へ滑っていった。（次に収容する個体の興奮+1）', 'meh');
        break;
      case 'lullaby':
        calm(m, 3);
        addLog(state, '特別対応「子守唄」：館内放送で子守唄を流した。対象は足を止めたが、聞いていた職員の何人かが持ち場で眠り込んだ。（興奮−3・被害+1）', 'meh');
        addDamage(state, 1);
        break;
      case 'sing':
        state.sedativesLeft--;
        calm(m, 3);
        addLog(state, '特別対応「一緒に歌う」：投薬班が歌に加わった。声が揃い、合唱が静まる。投薬班はそのまま水場へ向かった。（興奮−3・応急鎮静の残り−1）', 'meh');
        break;
      case 'audience':
        if (knows(monsterDef(m.id)) && m.agitation >= 3) {
          addLog(state, '特別対応「謁見する」：宣告の最中に、構わず謁見を申し出た。殿は機嫌よく長話を始めた。（観察回数は減らない・興奮は上がらない）', 'ok');
        } else {
          state.observesLeft--;
          addLog(state, '特別対応「謁見する」：殿に拝謁した。「面を上げい」。長い自慢話の中に、使えそうな話が一つあった。（観察回数−1・興奮は上がらない）', 'ok');
        }
        drawClue(state, m, false);
        break;
      case 'nod': {
        addLog(state, '特別対応「相槌を打つ」：「ほんまですか」「へえ」と返し続けた。ドクロの話が止まらない。（興奮+2）', 'meh');
        drawClue(state, m, false);
        raiseAgitation(state, 2);
        break;
      }
      case 'rewind':
        calm(m, 3);
        m.pendingSmudge = true;
        addLog(state, '特別対応「針を戻す」：壁の時計の針を戻した。揺れが一拍遅れ、対象の眠りが深くなる。記録係の時計も止まっている。次の観察記録は読めない。（興奮−3）', 'ok');
        break;
      case 'listen':
        state.observesLeft--;
        calm(m, 3);
        addLog(state, '特別対応「話を聞く」：記録係が対象の話を最後まで聞いた。泣き声が小さくなる。記録係はその日、観察に戻らなかった。（興奮−3・観察回数−1）', 'ok');
        break;
      case 'trade':
        m.jewel = !(knows(monsterDef(m.id)) && m.agitation === 0);
        if (!m.jewel) addLog(state, '対象が落ち着いている間に宝石を受け取った。補遺の記述どおりなら、衝動は起きないはずだ。', 'ok');
        if (opt === 'repair') {
          state.damage--;
          addLog(state, '特別対応「餌と宝石を交換する」：餌と引き換えに、青い石を受け取った。売却して損傷区画を補修した。石は職員の一人が、そのまま預かっている。（被害−1）', 'ok');
        } else {
          state.observesLeft += 2;
          addLog(state, '特別対応「餌と宝石を交換する」：餌と引き換えに、青い石を受け取った。石を覗くと、記録の書かれていない部分まで見える気がする。（観察回数+2）', 'ok');
        }
        break;
      case 'pass':
        addLog(state, '特別対応「定期券を見せる」：職員が定期券を提示した。車掌は鋏を入れ、行き先を読み上げた。（興奮+1）', 'meh');
        drawClue(state, m, false);
        raiseAgitation(state, 1);
        break;
      case 'cut':
        calm(m, 3);
        if (knows(monsterDef(m.id)) && (m.okCards || []).includes('mirror')) {
          addLog(state, '特別対応「糸を切る」：鏡で結び目を確かめてから、糸を切った。対象の指が静かに下りた。糸の先で、誰も傷を負わなかった。（興奮−3）', 'ok');
        } else {
          addLog(state, '特別対応「糸を切る」：糸を切った。対象の指が静かに下りた。同時刻、別区画の職員の指に切り傷が現れた。（興奮−3・被害+1）', 'meh');
          addDamage(state, 1);
        }
        break;
      case 'honey':
        state.observesLeft += 2;
        if (knows(monsterDef(m.id)) && (m.okCards || []).includes('cold')) {
          addLog(state, '特別対応「蜜を採取する」：蜂が冷気で鈍っている間に、巣から蜜を取り出した。女王は動かない。蜜を口にした職員が、知らない台所の記憶を語り始めた。（観察回数+2）', 'ok');
        } else {
          addLog(state, '特別対応「蜜を採取する」：巣から蜜を取り出した。蜜を口にした職員が、知らない台所の記憶を語り始めた。女王が首のない頭をこちらへ向けた。（観察回数+2・興奮+2）', 'meh');
          raiseAgitation(state, 2);
        }
        break;
      case 'chant': {
        const early = knows(monsterDef(m.id)) && m.observed === 0;
        addLog(state, `特別対応「唱和する」：職員が祈りに声を合わせた。${early ? '祈りが始まってすぐだったため、続く祈りの意味まで聞き取れた。' : '祈りの一部が聞き取れた。'}（興奮+2）`, 'meh');
        drawClue(state, m, false);
        if (early) drawClue(state, m, false);
        raiseAgitation(state, 2);
        break;
      }
      case 'umbrella': {
        state.observesLeft--;
        const honest = knows(monsterDef(m.id));
        if (honest) {
          // 傘の下で聞いた声に偽りはない：誤情報を飛ばして本物を引く（誤情報は後に残る）
          const k = m.cluePool.findIndex((c) => !c.lie);
          if (k > 0) m.cluePool.unshift(m.cluePool.splice(k, 1)[0]);
        }
        addLog(state, `特別対応「傘を差す」：傘の下で、雨音の中の声に耳を澄ませた。${honest ? '傘の下で聞いた声に、偽りはないはずだ。' : ''}（観察回数−1・興奮は上がらない）`, 'ok');
        drawClue(state, m, false);
        break;
      }
      case 'cutlight':
        m.agitation = 0;
        bumpNext(state, 2);
        addLog(state, '特別対応「照明を絶つ」：区画の主電源を落とした。影は動かなくなったが、隣接区画の照明も落ち、待機中の個体が騒いでいる。（興奮→0・次に収容する個体の興奮+2）', 'meh');
        break;
    }
    return true;
  }

  // 青い鳥と宝石を交換したあと：収容後も「放つ」の誘惑が残る（今の個体の興奮→0、被害+3）
  function release(state) {
    if (state.status !== 'playing' || !state.releaseReady || state.released) return false;
    const m = current(state);
    state.released = true;
    m.agitation = 0;
    addLog(state, '宝石を預かっていた職員が、青い鳥の収容室を開けた。鳥は廊下を飛び抜け、どの区画も一瞬だけ静かになった。誰も幸せにはならなかった。（興奮→0・被害+3）', 'bad');
    addDamage(state, 3);
    return true;
  }

  // ===== 突発イベント：搬入ごとに確率で0〜1個。効果はその個体の間だけ（禁忌や正解は変えない） =====
  const EVENT_RATE = 0.35;
  const EVENTS = [
    { id: 'blackout', title: '停電', text: '照明系統が一時停止した。復旧までの間、対象が騒いだ。（興奮+2）', apply: (s, m) => { m.agitation = Math.min(MAX_AGITATION - 1, m.agitation + 2); } },
    { id: 'injury', title: '職員の負傷', text: '搬入作業中に記録係が負傷した。観察に回せる人員が減った。（観察回数−1）', apply: (s) => { s.observesLeft = Math.max(0, s.observesLeft - 1); } },
    { id: 'noise', title: '隣室の騒ぎ', text: '隣接区画から衝突音が続いている。対象が音のする壁を見ている。（興奮+1）', apply: (s, m) => { m.agitation = Math.min(MAX_AGITATION - 1, m.agitation + 1); } },
    { id: 'files', title: '資料の発見', text: '搬入記録の束から、前任者の未提出の観察記録が見つかった。（観察回数+1）', apply: (s) => { s.observesLeft++; } },
    { id: 'camera', title: '監視記録の回収', text: '故障していた監視カメラの記録が回収された。観察記録に1件追加。', apply: (s, m) => { drawClue(s, m, false); } },
    { id: 'vent', title: '換気設備の故障', text: '収容室の換気が止まっている。この個体の観察は、対象をより刺激する。（観察ごとの興奮+1）', apply: (s, m) => { m.observeExtra = 1; } },
  ];
  function arrive(state) {
    const m = current(state);
    if (m.event !== undefined) return;
    m.event = null;
    if (Math.random() >= EVENT_RATE) return;
    const ev = pick(EVENTS.filter((e) => e.id !== 'camera' || m.cluePool.length));
    m.event = { title: ev.title, text: ev.text };
    ev.apply(state, m);
    addLog(state, `■ 区画状態（突発）：${ev.title}。${ev.text}`, ev.id === 'files' || ev.id === 'camera' ? 'ok' : 'meh');
  }

  // 手順を実行。結果の配列を返す（'ok' / 'reverse' / 'none'）
  function execute(state) {
    const m = current(state);
    if (state.status !== 'playing' || state.slots.length !== m.protocol.length) return null;
    const def = monsterDef(m.id);
    m.attempts++;
    m.observeStreak = 0;
    const damageBefore = state.damage;
    addLog(state, `── 手順実行 #${m.attempts}：${state.slots.map(cn).join(' → ')}`, 'sys');
    if (m.nextExecAgitation) {
      addLog(state, `特別対応の代償：対象が実行前から気が立っている。（興奮+${m.nextExecAgitation}）`, 'meh');
      raiseAgitation(state, m.nextExecAgitation);
      m.nextExecAgitation = 0;
    }
    // 固有「恋する乙女」：男性職員が配属されていると、実行のたびに興奮
    if (def.trait === 'love' && state.status === 'playing') {
      const men = (state.staff || []).filter((p) => p.sex === 'm' && (p.status === '勤務中' || p.status === '負傷'));
      if (men.length) {
        addLog(state, `${def.id}：作業に立ち会う${men[0].name}（${men[0].role}）を見つめている。（興奮+1）`, 'meh');
        raiseAgitation(state, 1);
      }
    }
    const results = [];
    let revealed = false;
    state.slots.forEach((c, i) => {
      if (state.status !== 'playing' || revealed) return;
      if (m.protocol[i] === c) {
        results.push('ok');
        m.okCards = (m.okCards || []).concat(c);
        addLog(state, `${i + 1}. ${cn(c)}：有効。対象の活動が低下。（興奮−1）`, 'ok');
        raiseAgitation(state, -1);
        // 潜在異常の露呈：最後の1枚の直前まで正しく進むと発動する
        if (m.latent && !m.reassessed && i === m.protocol.length - 2 && results.every((r) => r === 'ok')) {
          revealLatent(state, m);
          revealed = true;
        }
      } else if (m.banned.includes(c)) {
        // 使用禁止カード：手札に紛れているが、使うと対象を激しく刺激する罠
        results.push('banned');
        const dmg = levelOf(state).reverseDamage + 1;
        addLog(state, `${i + 1}. ${cn(c)}：使用禁止の手順を実施。対象が激昂した。（興奮+3・被害+${dmg}）`, 'bad');
        if (def.trait === 'nodamage') addLog(state, `${def.id}：鏡に映った己のまげを見た。「……余の、まげが……」 これは本当にまずい。`, 'bad');
        addDamage(state, dmg);
        raiseAgitation(state, 3);
      } else if (m.protocol.includes(c)) {
        results.push('reverse');
        const dmg = def.trait === 'nodamage' ? 0 : levelOf(state).reverseDamage;
        addLog(state, def.trait === 'nodamage' ? `${i + 1}. ${cn(c)}：順番の誤り。対象がわめき散らしている。（興奮+2・被害なし）` : `${i + 1}. ${cn(c)}：順番の誤り。逆効果。対象が激しく暴れている。（興奮+2・被害+${dmg}）`, 'bad');
        addDamage(state, dmg);
        raiseAgitation(state, 2);
      } else {
        results.push('none');
        addLog(state, `${i + 1}. ${cn(c)}：反応なし。対象が苛立っている。（興奮+2）`, 'meh');
        raiseAgitation(state, 2);
      }
    });
    const failed = results.some((r) => r !== 'ok');
    // 完全に成功しなかった実行は、必ず区画を消耗させる（同じ並びで無限に試せないように）
    if (failed && state.status === 'playing' && def.trait !== 'nodamage' && state.damage <= damageBefore) {
      addLog(state, '手順は完了しなかった。作業のたびに隔壁と機材が消耗していく。（被害+1）', 'bad');
      addDamage(state, 1);
    }
    // 固有「消えない影」：失敗するたび、損傷が大きくなる
    if (failed && def.trait === 'escalate' && state.status === 'playing') {
      m.fails = (m.fails || 0) + 1;
      if (m.fails > 1) {
        addLog(state, `${def.id}：影が失敗した手順の跡をなぞり、区画の損傷を広げた。（被害+${m.fails - 1}）`, 'bad');
        addDamage(state, m.fails - 1);
      } else {
        addLog(state, `${def.id}：影が手順の跡に留まっている。次に失敗すれば、損傷は広がる。`, 'meh');
      }
    }
    if (state.status === 'playing' && (results.includes('reverse') || results.includes('banned'))) spreadUnrest(state, '手順の逸脱');
    const mark = { ok: '○', reverse: '×', none: '−', banned: '✖禁' };
    m.clues.push({ exp: true, text: `実験#${m.attempts}：${state.slots.map((c, i) => `${cn(c)}${mark[results[i]] || (revealed ? '（中断）' : '?')}`).join(' → ')}` });
    state.slots = [];

    if (state.status === 'playing' && results.length === m.protocol.length && results.every((r) => r === 'ok')) {
      state.contained++;
      const healed = state.damage > 0 ? 1 : 0;
      state.damage -= healed;
      addLog(state, `■ ${def.id}「${def.name}」収容完了。記録を更新した。${healed ? '損傷区画を補修（被害−1）' : ''}`, 'ok');
      const before = addendaOf(def).length;
      addContained(def.id);
      if (addendaOf(def).length > before) addLog(state, `収容記録 ${def.id} に補遺が追記された。`, 'sys');
      if (m.jewel) {
        state.releaseReady = true;
        addLog(state, '宝石を預かった職員が、あの鳥を外に放してやりたい、と繰り返している。', 'meh');
      }
      if (state.index + 1 >= state.monsters.length) {
        state.status = 'won';
        addLog(state, '本日の収容業務を終了する。日誌には「異常なし」と記入しておく。', 'ok');
      } else {
        state.index++;
        const next = monsterDef(current(state).id);
        addLog(state, `次の対象 ${next.id}「${next.name}」を搬入。前任者の記録は一部が黒く塗り潰されている。`, 'sys');
        arrive(state);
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
      return s && s.version === 14 && s.status === 'playing' ? s : null;
    } catch (e) { return null; }
  }
  function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }
  function loadStats() {
    try { return JSON.parse(localStorage.getItem(STATS_KEY)) || { runs: 0, clears: 0, best: 0 }; }
    catch (e) { return { runs: 0, clears: 0, best: 0 }; }
  }
  function saveStats(s) { try { localStorage.setItem(STATS_KEY, JSON.stringify(s)); } catch (e) {} }
  function loadContained() {
    try { return JSON.parse(localStorage.getItem(ADDENDA_KEY)) || {}; } catch (e) { return {}; }
  }
  function addContained(id) {
    const c = loadContained();
    c[id] = (c[id] || 0) + 1;
    try { localStorage.setItem(ADDENDA_KEY, JSON.stringify(c)); } catch (e) {}
  }
  function containedCount(id) { return loadContained()[id] || 0; }
  // 開示済みの補遺
  function addendaOf(def) { return (def.addenda || []).slice(0, containedCount(def.id)); }
  // 3行目の補遺まで読んだ者だけが知っている対応（特別対応の代償が軽くなる）
  const knows = (def) => (def.addenda || []).length >= 3 && containedCount(def.id) >= 3;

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
    if (window.Bgm) Bgm.sync(null); // タイトルでは静かな土台だけ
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
    if (window.Bgm) Bgm.sync(state); // BGMの緊張度（興奮・被害・異種レベル）を反映
    const R = rankOf(state);
    $('facility').innerHTML = `<span class="muted">${R.name}　</span>施設被害 ${meter(state.damage, MAX_DAMAGE)} <span>${state.damage}/${MAX_DAMAGE}</span>`
      + `<span class="muted">　収容 ${state.contained}/${state.monsters.length}</span>`;

    const m = current(state);
    const def = monsterDef(m.id);
    const L = levelOf(state);
    $('monster-panel').innerHTML = `
      <h3>収容記録（対象 ${state.index + 1}/${state.monsters.length}）</h3>
      <div class="designation"><span class="idno ${L.cls}">${def.id}</span>　異種レベル：<span class="${L.cls}">${L.name}</span>（${L.note}）</div>
      <div class="mname">${def.name}${def.variants ? `<span class="muted" style="font-size:.6em">　記録 第${m.variant + 1}版</span>` : ''}</div>
      <div class="mdesc">${m.notes ? (def.desc.includes('発見経緯') ? `${def.desc}<br>特記：${m.notes.map((n) => n.text).join('')}` : def.desc.replace(/(<br>|$)/, `<br>特記：${m.notes.map((n) => n.text).join('')}$1`)) : def.desc}${m.reassessed ? `<br><b class="bad">再評価：</b>${m.reassessed}` : ''}${m.notes ? '<br><span class="muted">※特記の記述は時系列順ではない。手順の順番は観察で確かめること。</span><br>' : ''}${addendaOf(def).length ? `<div class="addenda">補遺（収容${containedCount(def.id)}回）${addendaOf(def).map((t, k) => `<div>${k + 1}. ${t}</div>`).join('')}</div>` : ''}
      ${(m.signs || []).length ? '<div class="signs">行動所見（塗り潰された処置の手がかり。2つのうち、手順に関係するのは1つだけ。観察すると1つずつ検証できる）' + m.signs.map((sg) => `<div>所見${sg.mark}：${sg.text}${sg.checked ? ' <span class="checked">検証済み</span>' : ''}</div>`).join('') + '</div>' : ''}
      ${m.notes ? '' : `使用禁止：<b>${m.banned.map(cn).join('・')}</b>　${m.bannedWhy}`}</div>
      <div class="row">興奮 ${meter(m.agitation, MAX_AGITATION, 'agi')} <span>${m.agitation}/${MAX_AGITATION}</span></div>
      <div class="hint">興奮が${MAX_AGITATION}になると隔壁が破られかける（被害+${L.breachDamage}）。手順の順番の誤りは被害+${L.reverseDamage}</div>
      <div class="buttons">
      <button id="btn-sedative" ${state.sedativesLeft > 0 && m.agitation > 0 ? '' : 'disabled'}>応急鎮静 興奮−${SEDATIVE_AMOUNT}（残り${state.sedativesLeft || 0}回）</button>
      ${def.special && def.special.id === 'trade' ? `<button id="btn-special" data-opt="observe" class="special" ${specialBlock(state, m) ? 'disabled' : ''}>特別対応「${def.special.name}」 観察回数+2</button><button id="btn-special2" data-opt="repair" class="special" ${specialBlock(state, m) || state.damage <= 0 ? 'disabled' : ''}>特別対応「${def.special.name}」 被害−1</button><div class="hint">代償：${def.special.cost}（どちらか1回）</div>` : def.special ? `<button id="btn-special" class="special" ${specialBlock(state, m) ? 'disabled' : ''} title="${specialBlock(state, m)}">特別対応「${def.special.name}」 ${def.special.text}／代償：${def.special.cost}${m.specialUsed ? '（実施済み）' : '（1回）'}</button>` : ''}
      ${state.releaseReady && !state.released ? '<button id="btn-release" class="danger">青い鳥を放つ　興奮→0／被害+3</button>' : ''}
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
    $('rules-hint').innerHTML = (!R.lies && def.lies)
      ? '観察回数は3体で共有。この個体は嘘をつく：観察の1〜2回目のどちらかに必ず嘘が1件混じる（新人は照合できないので、記録と見比べて推理する）。'
      : R.lies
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
      `<span class="staff st-${p.status}">${p.name}<small>${p.role}・${p.sex === 'f' ? '女' : '男'}・${p.status}</small></span>`).join('');
    const stages = STAGES.filter((st) => (state.stages || []).includes(st.at));
    const ev = m.event ? [`<li><b>突発：${m.event.title}</b>　${m.event.text}（この対象の間のみ）</li>`] : [];
    $('sector').classList.toggle('hidden', !stages.length && !ev.length);
    $('sector').innerHTML = '<h3>区画状態</h3><ul>' + ev.join('') + stages.map((st) => `<li><b>被害${st.at}：${st.title}</b>　${st.text}</li>`).join('') + '</ul>';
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

  // 収容履歴：番号・名前・収容回数・開示済みの補遺だけの小さな一覧
  function renderHistory() {
    const c = loadContained();
    const rows = MONSTERS.slice().sort((a, b) => a.id.localeCompare(b.id)).map((d) => {
      const n = c[d.id] || 0;
      const L = LEVELS[d.level];
      const add = addendaOf(d);
      const hidden = (d.addenda || []).slice(add.length).map((t, k) => `<div class="blackout">${'■'.repeat(12)}　<small>あと${k + 1}回収容で開示</small></div>`);
      return `<tr><td><span class="${L.cls}">${d.id}</span></td><td>${n ? d.name : '（未収容）'}</td><td>${n}回</td><td>${add.map((t) => `<div>${t}</div>`).join('')}${hidden.join('')}</td></tr>`;
    }).join('');
    const total = Object.values(c).reduce((a, b) => a + b, 0);
    $('history-body').innerHTML = `<p class="muted">収容を確認した個体 ${Object.keys(c).length}／${MONSTERS.length}種　延べ${total}回</p><table class="roster"><tr><th>番号</th><th>名称</th><th>収容</th><th>補遺</th></tr>${rows}</table>`;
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
    if (window.Bgm) Bgm.jingle(state.status); // クリア／区画封鎖のジングル
  }

  function update() {
    if (state.fakeAlarm) {
      state.fakeAlarm = false;
      document.body.classList.remove('shake'); void document.body.offsetWidth; document.body.classList.add('shake');
    }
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
      if (/^btn-special/.test(e.target.id)) { special(state, e.target.dataset.opt); update(); }
      if (e.target.id === 'btn-release') { release(state); update(); }
    };
    $('btn-roster').onclick = () => { renderRoster(); $('roster').classList.remove('hidden'); };
    $('btn-roster-close').onclick = () => $('roster').classList.add('hidden');
    $('btn-history').onclick = () => { renderHistory(); $('history').classList.remove('hidden'); };
    $('btn-history-close').onclick = () => $('history').classList.add('hidden');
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
  window.ContainmentGame = { CARDS, MONSTERS, RANKS, newRun, observe, suppress, sedative, placeCard, execute, special, release, makeCluePool,
    getState: () => state, setState: (s) => { state = s; update(); } };

  bind();
  renderTitle();
  show('title');
})();
