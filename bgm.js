// 異種収容局 収容手順書 — BGM（WebAudio合成、音源ファイルなし）
// 低いドローン＋機械室の環境音を土台に、興奮・施設被害・異種レベルで
// 警報パルスとノイズの層が少しずつ重なる。曲の切り替えはせず、音量だけを滑らかに動かす。
// iPhone Safari 対策：音量は GainNode で制御し、最初のタップで AudioContext を開始する。
(function () {
  'use strict';

  const SETTINGS_KEY = 'containment-protocol-bgm-v1';
  const settings = loadSettings();

  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
      return {
        volume: typeof s.volume === 'number' ? Math.max(0, Math.min(1, s.volume)) : 0.8,
        muted: !!s.muted,
      };
    } catch (e) { return { volume: 0.8, muted: false }; }
  }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* 保存できない環境は無視 */ }
  }

  let ctx = null;        // AudioContext（最初のタップで作る）
  let master = null;     // 全体の音量（スライダー＋ミュート）
  let layers = null;     // 各層の GainNode
  let pulseLfo = null;   // 警報パルスの速さ
  let tension = 0;       // 現在の緊張度 0〜1（sync で更新）
  let started = false;

  function noiseBuffer(seconds) {
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      // ブラウンノイズ寄り：機械室の低い唸りにする
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
    return buf;
  }

  function osc(type, freq, gainValue, dest) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gainValue;
    o.connect(g).connect(dest);
    o.start();
    return { osc: o, gain: g };
  }

  function buildGraph() {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -24;
    comp.ratio.value = 8;
    comp.connect(ctx.destination);

    master = ctx.createGain();
    master.gain.value = settings.muted ? 0 : settings.volume;
    master.connect(comp);

    const base = ctx.createGain();   // ドローン＋機械室（常時）
    const pulse = ctx.createGain();  // 警報パルス（緊張で増える）
    const hiss = ctx.createGain();   // ノイズ（被害段階で増える）
    base.gain.value = 0;
    pulse.gain.value = 0;
    hiss.gain.value = 0;
    base.connect(master); pulse.connect(master); hiss.connect(master);
    layers = { base, pulse, hiss };

    // 土台：低いドローン（55Hz＋五度）ゆっくり揺れる
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass'; droneFilter.frequency.value = 220;
    droneFilter.connect(base);
    osc('sine', 55, 0.22, droneFilter);
    osc('sine', 82.41, 0.12, droneFilter);
    osc('triangle', 110, 0.08, droneFilter);
    // iPhoneスピーカーでも聞こえる中域の倍音
    osc('triangle', 220, 0.04, droneFilter);
    osc('sine', 330, 0.015, droneFilter);
    const droneLfo = ctx.createOscillator();
    droneLfo.frequency.value = 0.07;
    const droneLfoGain = ctx.createGain();
    droneLfoGain.gain.value = 40;
    droneLfo.connect(droneLfoGain).connect(droneFilter.frequency);
    droneLfo.start();

    // 土台：機械室の環境音（低いノイズ＋電源ハム）
    const roomNoise = ctx.createBufferSource();
    roomNoise.buffer = noiseBuffer(4);
    roomNoise.loop = true;
    const roomFilter = ctx.createBiquadFilter();
    roomFilter.type = 'lowpass'; roomFilter.frequency.value = 800;
    const roomGain = ctx.createGain(); roomGain.gain.value = 0.9;
    roomNoise.connect(roomFilter).connect(roomGain).connect(base);
    roomNoise.start();
    osc('sine', 200, 0.02, base);

    // 警報パルス：遠くの警報が断続的に鳴る。速さと音量は緊張度で変わる
    const pulseOsc = ctx.createOscillator();
    pulseOsc.type = 'sine';
    pulseOsc.frequency.value = 392;
    const pulseGate = ctx.createGain();
    pulseGate.gain.value = 0;
    const pulseFilter = ctx.createBiquadFilter();
    pulseFilter.type = 'bandpass'; pulseFilter.frequency.value = 392; pulseFilter.Q.value = 6;
    pulseOsc.connect(pulseGate).connect(pulseFilter).connect(pulse);
    pulseOsc.start();
    pulseLfo = ctx.createOscillator();
    pulseLfo.type = 'sine';
    pulseLfo.frequency.value = 0.5;
    const pulseDepth = ctx.createGain();
    pulseDepth.gain.value = 0.5;
    const pulseOffset = ctx.createConstantSource();
    pulseOffset.offset.value = 0.5;
    pulseLfo.connect(pulseDepth).connect(pulseGate.gain);
    pulseOffset.connect(pulseGate.gain);
    pulseLfo.start(); pulseOffset.start();

    // ノイズ層：区画が壊れるほど、配管や警報のざわめきが増える
    const hissNoise = ctx.createBufferSource();
    hissNoise.buffer = noiseBuffer(3);
    hissNoise.loop = true;
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'bandpass'; hissFilter.frequency.value = 900; hissFilter.Q.value = 0.6;
    hissNoise.connect(hissFilter).connect(hiss);
    hissNoise.start();
  }

  function ramp(param, value, seconds) {
    const t = ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.linearRampToValueAtTime(value, t + (seconds || 1.5));
  }

  // 緊張度から各層の音量を決める。急に切り替わらないよう必ずランプする
  function applyTension() {
    if (!ctx || !layers) return;
    ramp(layers.base.gain, 0.85 + tension * 0.25, 2);
    ramp(layers.pulse.gain, Math.max(0, tension - 0.22) * 0.4, 1.5);
    ramp(layers.hiss.gain, Math.max(0, tension - 0.45) * 0.22, 2);
    ramp(pulseLfo.frequency, 0.45 + tension * 1.5, 1.5);
  }

  function ensureStarted() {
    // iPhone: マナーモードでも鳴る再生カテゴリにし、interrupted状態からも復帰させる
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    if (started) { if (ctx && ctx.state !== 'running') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    buildGraph();
    started = true;
    if (ctx.state !== 'running') ctx.resume();
    // 無音バッファをタップ直後に鳴らしてiOSの音声ロックを外す
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf; src.connect(ctx.destination); src.start(0);
    applyTension();
  }

  // ゲーム状態から緊張度を計算する。state が null（タイトル）なら静かな土台だけ
  function sync(state) {
    if (!state || state.status !== 'playing') { tension = 0; applyTension(); return; }
    const m = state.monsters[state.index];
    const agitation = m ? (m.agitation || 0) / 6 : 0;
    const damage = (state.damage || 0) / 10;
    const levelBonus = !m ? 0 : m.level === 'red' ? 0.28 : m.level === 'yellow' ? 0.12 : 0;
    tension = Math.max(0, Math.min(1, agitation * 0.55 + damage * 0.45 + levelBonus));
    applyTension();
  }

  function tone(freq, startAt, dur, gainValue, type) {
    const o = ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, startAt);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, startAt);
    g.gain.linearRampToValueAtTime(gainValue, startAt + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);
    o.connect(g).connect(master);
    o.start(startAt);
    o.stop(startAt + dur + 0.05);
    return o;
  }

  // クリア／区画封鎖の短いジングル。土台は静かに戻す
  function jingle(kind) {
    tension = 0;
    applyTension();
    if (!ctx || settings.muted) return;
    const t = ctx.currentTime + 0.05;
    if (kind === 'won') {
      // 業務終了のチャイム（静かな長三和音）
      tone(659.25, t, 1.6, 0.15);
      tone(830.61, t + 0.18, 1.6, 0.12);
      tone(987.77, t + 0.36, 2.0, 0.12);
    } else {
      // 区画封鎖：下がる警報と低い唸り
      const o = tone(220, t, 2.4, 0.18, 'triangle');
      o.frequency.exponentialRampToValueAtTime(55, t + 2.2);
      tone(110, t + 0.1, 2.4, 0.2);
      tone(466.16, t, 0.5, 0.09);
      tone(466.16, t + 0.7, 0.5, 0.09);
    }
  }

  function applyVolume() {
    if (master) ramp(master.gain, settings.muted ? 0 : settings.volume, 0.15);
  }

  // ===== UI（ヘッダーの音量スライダーとミュート） =====
  function bindUi() {
    const btn = document.getElementById('btn-bgm-mute');
    const slider = document.getElementById('bgm-volume');
    if (!btn || !slider) return;
    slider.value = String(Math.round(settings.volume * 100));
    const refresh = () => { btn.textContent = settings.muted || settings.volume === 0 ? '🔇' : '🔊'; };
    refresh();
    btn.onclick = () => {
      ensureStarted();
      settings.muted = !settings.muted;
      saveSettings(); applyVolume(); refresh();
    };
    slider.oninput = () => {
      ensureStarted();
      settings.volume = Number(slider.value) / 100;
      if (settings.volume > 0) settings.muted = false;
      saveSettings(); applyVolume(); refresh();
    };
  }

  // 自動再生制限：最初のタップ／キー入力で開始する
  const kick = () => ensureStarted();
  document.addEventListener('pointerdown', kick, { passive: true });
  document.addEventListener('keydown', kick);
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend();
    else if (started) ctx.resume();
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindUi);
  else bindUi();

  window.Bgm = { sync, jingle, ensureStarted,
    _state: () => ({ started, tension, settings: { ...settings } }) };
})();
