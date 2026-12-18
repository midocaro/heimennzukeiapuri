(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const VIEW_W = 800, VIEW_H = 560;
  const CX = 400, CY = 285;
  const UNIT = 34; // 1cm相当の基準ピクセル

  // 1. 安全ストレージ＆効果音
  const memoryStorage = {};
  const SafeStorage = {
    get(key, fallback) {
      try { const v = window.localStorage.getItem(key); return v !== null ? v : fallback; }
      catch (e) { return Object.prototype.hasOwnProperty.call(memoryStorage, key) ? memoryStorage[key] : fallback; }
    },
    set(key, val) {
      memoryStorage[key] = String(val);
      try { window.localStorage.setItem(key, String(val)); } catch (e) {}
    },
    remove(key) {
      delete memoryStorage[key];
      try { window.localStorage.removeItem(key); } catch (e) {}
    }
  };

  function getSharedApiKey() {
    const k = SafeStorage.get('ksystem_gemini_key', '').trim();
    if (k) return k;
    return SafeStorage.get('solid3d_gemini_key', '').trim();
  }
  function setSharedApiKey(val) {
    const clean = String(val || '').trim();
    if (clean) {
      SafeStorage.set('ksystem_gemini_key', clean);
    } else {
      SafeStorage.remove('ksystem_gemini_key');
    }
  }

  class SoundFX {
    constructor() { this.enabled = SafeStorage.get('plane2d_sound', '1') === '1'; this.ctx = null; }
    ensure() {
      if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    }
    tone(freq, type, dur, vol = 0.12, delay = 0) {
      if (!this.enabled) return;
      try {
        this.ensure(); if (!this.ctx) return;
        const t = this.ctx.currentTime + delay;
        const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
        osc.type = type; osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        osc.connect(g); g.connect(this.ctx.destination); osc.start(t); osc.stop(t + dur);
      } catch (e) {}
    }
    tap() { this.tone(620, 'sine', 0.08, 0.1); }
    select() { this.tone(780, 'triangle', 0.12, 0.12); }
    success() { this.tone(523.25, 'sine', 0.14, 0.12, 0); this.tone(659.25, 'sine', 0.14, 0.12, 0.08); this.tone(783.99, 'sine', 0.24, 0.14, 0.16); }
    error() { this.tone(220, 'sawtooth', 0.18, 0.1, 0); this.tone(180, 'sawtooth', 0.22, 0.1, 0.1); }
  }
  const sfx = new SoundFX();

  function el(tag, attrs = {}, textContent = null) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach(k => node.setAttribute(k, String(attrs[k])));
    if (textContent !== null) node.textContent = textContent;
    return node;
  }
  function clearEl(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  // 2. DOM要素
  const wrapper = document.getElementById('canvas-wrapper');
  const viewportPanel = document.getElementById('viewport-panel');
  const svgStage = document.getElementById('svg-stage');
  const layerGrid = document.getElementById('layer-grid');
  const layerAreaFill = document.getElementById('layer-area-fill');
  const layerShapeFill = document.getElementById('layer-shape-fill');
  const layerEdges = document.getElementById('layer-edges');
  const layerInner = document.getElementById('layer-inner');
  const layerMarks = document.getElementById('layer-marks');
  const layerAnnotations = document.getElementById('layer-annotations');
  const layerNodes = document.getElementById('layer-nodes');
  const layerVertices = document.getElementById('layer-vertices');
  const layerLabels = document.getElementById('layer-labels');

  const statusPill = document.getElementById('status-pill');
  const guideBanner = document.getElementById('guide-banner');
  const areaHud = document.getElementById('area-hud');
  const areaHudFormula = document.getElementById('area-hud-formula');
  const areaHudValue = document.getElementById('area-hud-value');
  const btnSound = document.getElementById('btn-sound');

  const aiModal = document.getElementById('ai-modal');
  const inputGeminiKey = document.getElementById('input-gemini-key');
  const inputAiCamera = document.getElementById('input-ai-camera');
  const aiLoadingOverlay = document.getElementById('ai-loading-overlay');
  const aiLoadingSub = document.getElementById('ai-loading-sub');
  const aiKeyStatus = document.getElementById('ai-key-status');
  const btnReanalyzeAccurate = document.getElementById('btn-ai-reanalyze-accurate');

  const btnLockDraw = document.getElementById('btn-lock-draw');
  const drawCanvas = document.getElementById('draw-overlay-canvas');
  const drawCtx = drawCanvas ? drawCanvas.getContext('2d') : null;
  const drawToolbar = document.getElementById('draw-toolbar');

  const dimRowW = document.getElementById('dim-row-w');
  const dimRowH = document.getElementById('dim-row-h');
  const dimRowExtra = document.getElementById('dim-row-extra');
  const lblDimW = document.getElementById('lbl-dim-w');
  const lblDimH = document.getElementById('lbl-dim-h');
  const lblDimExtra = document.getElementById('lbl-dim-extra');
  const valDimW = document.getElementById('val-dim-w');
  const valDimH = document.getElementById('val-dim-h');
  const valDimExtra = document.getElementById('val-dim-extra');
  const sliderDimW = document.getElementById('slider-dim-w');
  const sliderDimH = document.getElementById('slider-dim-h');
  const sliderDimExtra = document.getElementById('slider-dim-extra');

  const inputCamera = document.getElementById('input-camera');
  const arBgLayer = document.getElementById('ar-bg-layer');
  const arBgImage = document.getElementById('ar-bg-image');
  const arControls = document.getElementById('ar-controls');

  const DEFAULT_DIMS = {
    triangle:      { w: 8, h: 6, extra: -1 },
    right_tri:     { w: 8, h: 6, extra: 0 },
    isosceles:     { w: 8, h: 7, extra: 0 },
    equilateral:   { w: 8, h: 6.9, extra: 0 },
    quad:          { w: 9, h: 6, extra: 0 },
    rect:          { w: 9, h: 5, extra: 0 },
    square:        { w: 7, h: 7, extra: 0 },
    parallelogram: { w: 8, h: 5, extra: 2.5 },
    circle:          { w: 5, h: 5, extra: 0 },
    sector:          { w: 6, h: 6, extra: 120 },
    lines2:          { w: 55, h: 0, extra: 0 },
    lines3:          { w: 72, h: -10, extra: 8 },
    lines3_parallel: { w: 72, h: 0, extra: 0 },
    inscribed_angle: { w: 5.5, h: 120, extra: -90 },
    tri_angles:      { w: 8, h: 5.5, extra: -1 }
  };

  const TOOL_STATUS_MAP = {
    move:  ['頂点移動・観察モード', '頂点の丸をドラッグして形を変えられます（v2.3 SVG・手書き対応）'],
    inner: ['補助線・塗りモード', '頂点・中点・中心・円周の丸（●）をタップして線を引く／塗る'],
    mark:  ['辺の色分け・記号モード', '辺をタップして色分け・等長（＝）・平行（∥）記号を切替'],
    area:  ['面積・分割モード', '公式・計算結果と高さガイドを表示中（スライダー変更に連動）']
  };

  const EDGE_COLORS = ['#0f172a', '#ef4444', '#2563eb', '#16a34a'];

  const state = {
    shapeType: 'triangle',
    toolMode: 'move',
    innerSubMode: 'line',
    innerColor: '#ef4444',
    innerDashed: false,
    markMode: 'color',
    showLabels: true,
    showAnnotations: true,
    showGrid: true,
    showAreaHint: true,
    autoMeasure: false,
    dims: { w: 8, h: 6, extra: -1 },
    aiSpeedMode: SafeStorage.get('plane2d_ai_speed_mode', 'fast') === 'accurate' ? 'accurate' : 'fast',
    isDrawLocked: false,
    drawColor: '#ef4444',
    drawSize: 6,
    arVisible: true
  };

  // 図形データ
  let vertices = []; // [{ label, x, y, draggable }]
  let edges = [];    // [{ i1, i2, colorIdx, mark: 'none'|'equal'|'parallel' }]
  let centerPt = null; // 円・おうぎ形の中心
  let innerItems = []; // [{ kind: 'line'|'triangle', pts: [token], color, dashed }]
  let selectedSnap = [];
  let aiMeasurements = []; // [{ from, to, text }]
  let aiAngles = [];       // [{ p1, vertex, p2, text }]
  let lastAiImageFile = null;
  let lastAiDebugText = '';
  const btnShowAiDebug = document.getElementById('btn-ai-show-debug');
  let customDragging = null;
  // 2本線・3本線用の角ハイライト（true=濃い、false=薄い）
  let angleWedgeStates = {};
  let inscribedState = { r: 5.5, aDeg: 150, bDeg: 30, pDeg: -90, centerMask: null, inscMask: null, centerRevealed: true, inscRevealed: true }; // SVG角度（度）: 下側=正, 上側=負
  let extAngleActive = false; // 三角形の外角タップ状態
  const WEDGE_COLORS = ['#ef4444', '#2563eb', '#16a34a', '#f59e0b'];
  const DEFAULT_LINE_STATES = {
    lines2: {
      l: { len: 265, deg: 0 },
      m: { len: 265, deg: 55 }
    },
    lines3: {
      top: { len: 280, deg: -10 },
      bot: { len: 280, deg: 8 },
      tr:  { len: 235, deg: 72 }
    },
    lines3_parallel: {
      top: { len: 280, deg: 0 },
      bot: { len: 280, deg: 0 },
      tr:  { len: 235, deg: 72 }
    }
  };
  let lineStates = JSON.parse(JSON.stringify(DEFAULT_LINE_STATES));
  function resetLineState(type) {
    if (DEFAULT_LINE_STATES[type]) {
      lineStates[type] = JSON.parse(JSON.stringify(DEFAULT_LINE_STATES[type]));
    }
  }
  let drawStrokes = [], activeStroke = null, activePointerId = null, savedBannerBeforeDraw = '';

  // 3. 手書きオーバーレイ
  function resizeDrawCanvas() {
    if (!drawCanvas || !drawCtx) return;
    const rect = wrapper.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    drawCanvas.width = Math.round(Math.max(rect.width, 1) * dpr);
    drawCanvas.height = Math.round(Math.max(rect.height, 1) * dpr);
    drawCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redrawAllStrokes();
  }
  function renderStrokeSegment(stroke, fromIdx) {
    if (!drawCtx || !stroke.points.length) return;
    const pts = stroke.points;
    drawCtx.lineCap = 'round'; drawCtx.lineJoin = 'round';
    drawCtx.strokeStyle = stroke.color; drawCtx.fillStyle = stroke.color;
    drawCtx.lineWidth = stroke.size;
    if (pts.length === 1) {
      drawCtx.beginPath(); drawCtx.arc(pts[0].x, pts[0].y, stroke.size * 0.5, 0, Math.PI * 2); drawCtx.fill(); return;
    }
    drawCtx.beginPath();
    const start = Math.max(1, fromIdx);
    drawCtx.moveTo(pts[start - 1].x, pts[start - 1].y);
    for (let i = start; i < pts.length; i++) drawCtx.lineTo(pts[i].x, pts[i].y);
    drawCtx.stroke();
  }
  function redrawAllStrokes() {
    if (!drawCtx || !drawCanvas) return;
    drawCtx.save(); drawCtx.setTransform(1, 0, 0, 1, 0, 0);
    drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height); drawCtx.restore();
    drawStrokes.forEach(st => renderStrokeSegment(st, 1));
  }
  function clearAllDrawings() {
    drawStrokes = []; activeStroke = null; activePointerId = null;
    if (drawCtx && drawCanvas) {
      drawCtx.save(); drawCtx.setTransform(1, 0, 0, 1, 0, 0);
      drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height); drawCtx.restore();
    }
  }
  function setDrawLockMode(enabled, playSound = true) {
    const next = Boolean(enabled);
    if (state.isDrawLocked === next) return;
    state.isDrawLocked = next;
    if (next) {
      savedBannerBeforeDraw = guideBanner.textContent;
      wrapper.style.pointerEvents = 'none';
      drawCanvas.classList.remove('hidden'); resizeDrawCanvas();
      drawToolbar.classList.remove('hidden');
      viewportPanel.classList.add('draw-locked');
      btnLockDraw.classList.add('active'); btnLockDraw.textContent = '🔓 固定解除';
      statusPill.textContent = '✏️ 固定・手書き中';
      guideBanner.textContent = '✏️ 図形固定中：指・ペンで自由に書き込めます（解除すると手書きは消去されます）';
      if (playSound) sfx.select();
    } else {
      clearAllDrawings();
      drawCanvas.classList.add('hidden');
      drawToolbar.classList.add('hidden');
      viewportPanel.classList.remove('draw-locked');
      btnLockDraw.classList.remove('active'); btnLockDraw.textContent = '✏️ 固定して手書き';
      wrapper.style.pointerEvents = '';
      statusPill.textContent = TOOL_STATUS_MAP[state.toolMode][0];
      guideBanner.textContent = savedBannerBeforeDraw || TOOL_STATUS_MAP[state.toolMode][1];
      if (playSound) sfx.tap();
    }
  }
  function getDrawPos(e) {
    const rect = drawCanvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  drawCanvas.addEventListener('pointerdown', e => {
    if (!state.isDrawLocked || activePointerId !== null) return;
    e.preventDefault(); activePointerId = e.pointerId;
    try { drawCanvas.setPointerCapture(e.pointerId); } catch (err) {}
    activeStroke = { color: state.drawColor, size: state.drawSize, points: [getDrawPos(e)] };
    drawStrokes.push(activeStroke); renderStrokeSegment(activeStroke, 0);
  });
  drawCanvas.addEventListener('pointermove', e => {
    if (!state.isDrawLocked || !activeStroke || e.pointerId !== activePointerId) return;
    e.preventDefault();
    const pt = getDrawPos(e), prev = activeStroke.points[activeStroke.points.length - 1];
    if (Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.5) return;
    activeStroke.points.push(pt); renderStrokeSegment(activeStroke, activeStroke.points.length - 1);
  });
  const endDraw = e => {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    try { drawCanvas.releasePointerCapture(e.pointerId); } catch (err) {}
    activeStroke = null; activePointerId = null;
  };
  drawCanvas.addEventListener('pointerup', endDraw);
  drawCanvas.addEventListener('pointercancel', endDraw);

  btnLockDraw.addEventListener('click', () => setDrawLockMode(!state.isDrawLocked, true));
  document.getElementById('btn-draw-unlock').addEventListener('click', () => setDrawLockMode(false, true));
  document.getElementById('btn-draw-undo').addEventListener('click', () => {
    if (drawStrokes.length) { drawStrokes.pop(); redrawAllStrokes(); sfx.tap(); }
  });
  document.getElementById('btn-draw-clear').addEventListener('click', () => { clearAllDrawings(); sfx.tap(); });
  document.querySelectorAll('.draw-color-btn').forEach(btn => btn.addEventListener('click', () => {
    document.querySelectorAll('.draw-color-btn').forEach(x => x.classList.remove('active'));
    btn.classList.add('active'); state.drawColor = btn.dataset.drawColor; sfx.tap();
  }));
  document.querySelectorAll('.draw-size-btn').forEach(btn => btn.addEventListener('click', () => {
    document.querySelectorAll('.draw-size-btn').forEach(x => x.classList.remove('active'));
    btn.classList.add('active'); state.drawSize = Number(btn.dataset.drawSize) || 6; sfx.tap();
  }));

  // 4. 図形構築・UI同期
  function fmtNum(v) {
    const n = Number(v);
    if (!isFinite(n)) return '0';
    return Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1);
  }

  function syncDimensionUI() {
    const t = state.shapeType;
    dimRowW.classList.remove('hidden');
    dimRowH.classList.remove('hidden');
    dimRowExtra.classList.remove('hidden');
    if (t === 'triangle') {
      lblDimW.textContent = '底辺 BC'; lblDimH.textContent = '高さ'; lblDimExtra.textContent = '頂点Aの横ズレ';
      sliderDimW.min = 2; sliderDimW.max = 16; sliderDimW.step = 0.5;
      sliderDimH.min = 2; sliderDimH.max = 12; sliderDimH.step = 0.5;
      sliderDimExtra.min = -6; sliderDimExtra.max = 6; sliderDimExtra.step = 0.5;
    } else if (t === 'right_tri') {
      lblDimW.textContent = '底辺 BC'; lblDimH.textContent = '高さ AB';
      dimRowExtra.classList.add('hidden');
      sliderDimW.min = 2; sliderDimW.max = 16; sliderDimW.step = 0.5;
      sliderDimH.min = 2; sliderDimH.max = 12; sliderDimH.step = 0.5;
    } else if (t === 'isosceles') {
      lblDimW.textContent = '底辺 BC'; lblDimH.textContent = '高さ';
      dimRowExtra.classList.add('hidden');
      sliderDimW.min = 2; sliderDimW.max = 16; sliderDimW.step = 0.5;
      sliderDimH.min = 2; sliderDimH.max = 12; sliderDimH.step = 0.5;
    } else if (t === 'equilateral') {
      lblDimW.textContent = '1辺の長さ';
      dimRowH.classList.add('hidden');
      dimRowExtra.classList.add('hidden');
      sliderDimW.min = 2; sliderDimW.max = 14; sliderDimW.step = 0.5;
    } else if (t === 'quad') {
      lblDimW.textContent = '横の目安'; lblDimH.textContent = '縦の目安';
      dimRowExtra.classList.add('hidden');
      sliderDimW.min = 2; sliderDimW.max = 16; sliderDimW.step = 0.5;
      sliderDimH.min = 2; sliderDimH.max = 12; sliderDimH.step = 0.5;
    } else if (t === 'rect') {
      lblDimW.textContent = '横 BC'; lblDimH.textContent = '縦 AB';
      dimRowExtra.classList.add('hidden');
      sliderDimW.min = 2; sliderDimW.max = 16; sliderDimW.step = 0.5;
      sliderDimH.min = 2; sliderDimH.max = 12; sliderDimH.step = 0.5;
    } else if (t === 'square') {
      lblDimW.textContent = '1辺の長さ';
      dimRowH.classList.add('hidden');
      dimRowExtra.classList.add('hidden');
      sliderDimW.min = 2; sliderDimW.max = 12; sliderDimW.step = 0.5;
    } else if (t === 'parallelogram') {
      lblDimW.textContent = '底辺 BC'; lblDimH.textContent = '高さ'; lblDimExtra.textContent = '傾き（横ズレ）';
      sliderDimW.min = 2; sliderDimW.max = 14; sliderDimW.step = 0.5;
      sliderDimH.min = 2; sliderDimH.max = 11; sliderDimH.step = 0.5;
      sliderDimExtra.min = -5; sliderDimExtra.max = 5; sliderDimExtra.step = 0.5;
    } else if (t === 'circle') {
      lblDimW.textContent = '半径 r';
      dimRowH.classList.add('hidden');
      dimRowExtra.classList.add('hidden');
      sliderDimW.min = 2; sliderDimW.max = 7; sliderDimW.step = 0.1;
    } else if (t === 'sector') {
      lblDimW.textContent = '半径 r';
      dimRowH.classList.add('hidden');
      lblDimExtra.textContent = '中心角（°）';
      sliderDimW.min = 2; sliderDimW.max = 7; sliderDimW.step = 0.1;
      sliderDimExtra.min = 20; sliderDimExtra.max = 340; sliderDimExtra.step = 1;
    } else if (t === 'lines2') {
      const ls = lineStates.lines2;
      lblDimW.textContent = '直線mの傾き（°）';
      lblDimH.textContent = '直線ℓの傾き（°）';
      lblDimExtra.textContent = '線の長さ（片側）';
      sliderDimW.min = 10; sliderDimW.max = 170; sliderDimW.step = 1;
      sliderDimH.min = -80; sliderDimH.max = 80; sliderDimH.step = 1;
      sliderDimExtra.min = 80; sliderDimExtra.max = 340; sliderDimExtra.step = 5;
      state.dims.w = Math.round(ls.m.deg);
      state.dims.h = Math.round(ls.l.deg);
      state.dims.extra = Math.round(ls.l.len);
      sliderDimW.value = String(state.dims.w); valDimW.textContent = state.dims.w + '°';
      sliderDimH.value = String(state.dims.h); valDimH.textContent = state.dims.h + '°';
      sliderDimExtra.value = String(state.dims.extra); valDimExtra.textContent = state.dims.extra + 'px';
      return;
    } else if (t === 'lines3') {
      const ls = lineStates.lines3;
      lblDimW.textContent = '交わる線nの角度（°）';
      lblDimH.textContent = '上の線ℓの傾き（°）';
      lblDimExtra.textContent = '下の線mの傾き（°）';
      sliderDimW.min = 25; sliderDimW.max = 155; sliderDimW.step = 1;
      sliderDimH.min = -35; sliderDimH.max = 35; sliderDimH.step = 1;
      sliderDimExtra.min = -35; sliderDimExtra.max = 35; sliderDimExtra.step = 1;
      state.dims.w = Math.round(ls.tr.deg);
      state.dims.h = Math.round(ls.top.deg);
      state.dims.extra = Math.round(ls.bot.deg);
      sliderDimW.value = String(state.dims.w); valDimW.textContent = state.dims.w + '°';
      sliderDimH.value = String(state.dims.h); valDimH.textContent = state.dims.h + '°';
      sliderDimExtra.value = String(state.dims.extra); valDimExtra.textContent = state.dims.extra + '°';
      return;
    } else if (t === 'inscribed_angle') {
      lblDimW.textContent = '円の半径 r';
      lblDimH.textContent = '中心角 ∠AOB（°）';
      lblDimExtra.textContent = '点Pの位置（°）';
      sliderDimW.min = 2.5; sliderDimW.max = 6.8; sliderDimW.step = 0.1;
      sliderDimH.min = 20; sliderDimH.max = 340; sliderDimH.step = 1;
      sliderDimExtra.min = -180; sliderDimExtra.max = 180; sliderDimExtra.step = 1;
      const arcInfo = getOppositeArcForP(inscribedState.aDeg, inscribedState.bDeg, inscribedState.pDeg);
      state.dims.w = Math.round(inscribedState.r * 10) / 10;
      state.dims.h = Math.round(arcInfo.sweepDeg);
      state.dims.extra = Math.round(normDeg180(inscribedState.pDeg));
      sliderDimW.value = String(state.dims.w); valDimW.textContent = fmtNum(state.dims.w);
      sliderDimH.value = String(state.dims.h); valDimH.textContent = state.dims.h + '°';
      sliderDimExtra.value = String(state.dims.extra); valDimExtra.textContent = state.dims.extra + '°';
      return;
    } else if (t === 'tri_angles') {
      lblDimW.textContent = '底辺 BC'; lblDimH.textContent = '高さ'; lblDimExtra.textContent = '頂点Aの横ズレ';
      sliderDimW.min = 3; sliderDimW.max = 13; sliderDimW.step = 0.5;
      sliderDimH.min = 2.5; sliderDimH.max = 10.5; sliderDimH.step = 0.5;
      sliderDimExtra.min = -5; sliderDimExtra.max = 5; sliderDimExtra.step = 0.5;
      sliderDimW.value = String(state.dims.w); valDimW.textContent = fmtNum(state.dims.w);
      sliderDimH.value = String(state.dims.h); valDimH.textContent = fmtNum(state.dims.h);
      sliderDimExtra.value = String(state.dims.extra); valDimExtra.textContent = fmtNum(state.dims.extra);
      return;
    } else if (t === 'lines3_parallel') {
      const ls = lineStates.lines3_parallel;
      lblDimW.textContent = '交わる線nの角度（°）';
      lblDimH.textContent = '平行線の長さ（片側）';
      lblDimExtra.textContent = '交わる線nの長さ（片側）';
      sliderDimW.min = 25; sliderDimW.max = 155; sliderDimW.step = 1;
      sliderDimH.min = 90; sliderDimH.max = 350; sliderDimH.step = 5;
      sliderDimExtra.min = 120; sliderDimExtra.max = 265; sliderDimExtra.step = 5;
      state.dims.w = Math.round(ls.tr.deg);
      state.dims.h = Math.round(ls.top.len);
      state.dims.extra = Math.round(ls.tr.len);
      sliderDimW.value = String(state.dims.w); valDimW.textContent = state.dims.w + '°';
      sliderDimH.value = String(state.dims.h); valDimH.textContent = state.dims.h + 'px';
      sliderDimExtra.value = String(state.dims.extra); valDimExtra.textContent = state.dims.extra + 'px';
      return;
    }
    sliderDimW.value = String(state.dims.w); valDimW.textContent = fmtNum(state.dims.w);
    sliderDimH.value = String(state.dims.h); valDimH.textContent = fmtNum(state.dims.h);
    sliderDimExtra.value = String(state.dims.extra); valDimExtra.textContent = t === 'sector' ? (Math.round(state.dims.extra) + '°') : fmtNum(state.dims.extra);
  }

  function buildShapeGeometry(type, preserveOverlays = false) {
    state.shapeType = type;
    if (!preserveOverlays) {
      innerItems = [];
      aiMeasurements = [];
      aiAngles = [];
      angleWedgeStates = {};
      resetLineState(type);
      if (type === 'inscribed_angle') {
        inscribedState = { r: 5.5, aDeg: 150, bDeg: 30, pDeg: -90, centerMask: null, inscMask: null, centerRevealed: true, inscRevealed: true };
      }
      if (type === 'tri_angles') {
        extAngleActive = false;
      }
    }
    selectedSnap = [];
    centerPt = null;
    const { w, h, extra } = state.dims;
    const hw = (w * UNIT) / 2, hh = (h * UNIT) / 2;

    if (type === 'triangle' || type === 'tri_angles') {
      const shiftX = (type === 'tri_angles') ? -55 : 0;
      vertices = [
        { label: 'A', x: CX + shiftX + extra * UNIT, y: CY - hh, draggable: true },
        { label: 'B', x: CX + shiftX - hw, y: CY + hh, draggable: true },
        { label: 'C', x: CX + shiftX + hw, y: CY + hh, draggable: true }
      ];
      edges = [{ i1: 0, i2: 1, colorIdx: 0, mark: 'none' }, { i1: 1, i2: 2, colorIdx: 0, mark: 'none' }, { i1: 2, i2: 0, colorIdx: 0, mark: 'none' }];
    } else if (type === 'inscribed_angle') {
      centerPt = { label: 'O', x: CX, y: CY };
      vertices = [];
      edges = [];
    } else if (false) {
      vertices = [
        { label: 'A', x: CX + extra * UNIT, y: CY - hh, draggable: true },
        { label: 'B', x: CX - hw, y: CY + hh, draggable: true },
        { label: 'C', x: CX + hw, y: CY + hh, draggable: true }
      ];
      edges = [{ i1: 0, i2: 1, colorIdx: 0, mark: 'none' }, { i1: 1, i2: 2, colorIdx: 0, mark: 'none' }, { i1: 2, i2: 0, colorIdx: 0, mark: 'none' }];
    } else if (type === 'right_tri') {
      // B（直角）を固定し、Aは縦方向のみ、Cは横方向のみ移動
      const bx = CX - 130, by = CY + 115;
      vertices = [
        { label: 'A', x: bx, y: by - h * UNIT, draggable: true },
        { label: 'B', x: bx, y: by, draggable: false },
        { label: 'C', x: bx + w * UNIT, y: by, draggable: true }
      ];
      edges = [{ i1: 0, i2: 1, colorIdx: 0, mark: 'none' }, { i1: 1, i2: 2, colorIdx: 0, mark: 'none' }, { i1: 2, i2: 0, colorIdx: 0, mark: 'none' }];
    } else if (type === 'isosceles') {
      // 二等辺三角形：Aは縦のみ、B/Cは左右対称に横のみ
      vertices = [
        { label: 'A', x: CX, y: CY - hh, draggable: true },
        { label: 'B', x: CX - hw, y: CY + hh, draggable: true },
        { label: 'C', x: CX + hw, y: CY + hh, draggable: true }
      ];
      edges = [{ i1: 0, i2: 1, colorIdx: 0, mark: 'equal' }, { i1: 1, i2: 2, colorIdx: 0, mark: 'none' }, { i1: 2, i2: 0, colorIdx: 0, mark: 'equal' }];
    } else if (type === 'equilateral') {
      // 正三角形：大きさのみ変更可能
      const side = w * UNIT;
      const triH = side * Math.sqrt(3) / 2;
      const topY = CY - (triH * 2) / 3;
      const botY = CY + triH / 3;
      vertices = [
        { label: 'A', x: CX, y: topY, draggable: true },
        { label: 'B', x: CX - side / 2, y: botY, draggable: true },
        { label: 'C', x: CX + side / 2, y: botY, draggable: true }
      ];
      edges = [{ i1: 0, i2: 1, colorIdx: 0, mark: 'equal' }, { i1: 1, i2: 2, colorIdx: 0, mark: 'equal' }, { i1: 2, i2: 0, colorIdx: 0, mark: 'equal' }];
    } else if (type === 'quad') {
      // 一般の四角形：4頂点すべて自由に移動可能
      vertices = [
        { label: 'A', x: CX - hw + 25, y: CY - hh - 10, draggable: true },
        { label: 'D', x: CX + hw - 10, y: CY - hh + 20, draggable: true },
        { label: 'C', x: CX + hw + 15, y: CY + hh, draggable: true },
        { label: 'B', x: CX - hw - 15, y: CY + hh - 15, draggable: true }
      ];
      edges = [
        { i1: 0, i2: 1, colorIdx: 0, mark: 'none' }, { i1: 1, i2: 2, colorIdx: 0, mark: 'none' },
        { i1: 2, i2: 3, colorIdx: 0, mark: 'none' }, { i1: 3, i2: 0, colorIdx: 0, mark: 'none' }
      ];
    } else if (type === 'rect') {
      // 長方形：直角を維持して縦横の伸び縮みのみ
      vertices = [
        { label: 'A', x: CX - hw, y: CY - hh, draggable: true },
        { label: 'D', x: CX + hw, y: CY - hh, draggable: true },
        { label: 'C', x: CX + hw, y: CY + hh, draggable: true },
        { label: 'B', x: CX - hw, y: CY + hh, draggable: true }
      ];
      edges = [
        { i1: 0, i2: 1, colorIdx: 0, mark: 'none' }, { i1: 1, i2: 2, colorIdx: 0, mark: 'none' },
        { i1: 2, i2: 3, colorIdx: 0, mark: 'none' }, { i1: 3, i2: 0, colorIdx: 0, mark: 'none' }
      ];
    } else if (type === 'square') {
      // 正方形：大きさのみ変更可能
      const hs = (w * UNIT) / 2;
      vertices = [
        { label: 'A', x: CX - hs, y: CY - hs, draggable: true },
        { label: 'D', x: CX + hs, y: CY - hs, draggable: true },
        { label: 'C', x: CX + hs, y: CY + hs, draggable: true },
        { label: 'B', x: CX - hs, y: CY + hs, draggable: true }
      ];
      edges = [
        { i1: 0, i2: 1, colorIdx: 0, mark: 'equal' }, { i1: 1, i2: 2, colorIdx: 0, mark: 'equal' },
        { i1: 2, i2: 3, colorIdx: 0, mark: 'equal' }, { i1: 3, i2: 0, colorIdx: 0, mark: 'equal' }
      ];
    } else if (type === 'parallelogram') {
      // 平行四辺形：平行を維持したまま伸び縮み・傾き変更
      const sk = extra * UNIT;
      vertices = [
        { label: 'A', x: CX - hw + sk * 0.5, y: CY - hh, draggable: true },
        { label: 'D', x: CX + hw + sk * 0.5, y: CY - hh, draggable: true },
        { label: 'C', x: CX + hw - sk * 0.5, y: CY + hh, draggable: true },
        { label: 'B', x: CX - hw - sk * 0.5, y: CY + hh, draggable: true }
      ];
      edges = [
        { i1: 0, i2: 1, colorIdx: 0, mark: 'parallel' }, { i1: 1, i2: 2, colorIdx: 0, mark: 'none' },
        { i1: 2, i2: 3, colorIdx: 0, mark: 'parallel' }, { i1: 3, i2: 0, colorIdx: 0, mark: 'none' }
      ];
    } else if (type === 'circle') {
      const r = w * UNIT;
      centerPt = { label: 'O', x: CX, y: CY };
      vertices = [
        { label: 'A', x: CX + r, y: CY, draggable: true },
        { label: 'B', x: CX - r, y: CY, draggable: true }
      ];
      edges = [];
    } else if (type === 'sector') {
      const r = w * UNIT;
      const deg = Math.max(20, Math.min(340, extra));
      const rad = (deg * Math.PI) / 180;
      const a0 = -rad / 2 - Math.PI / 2;
      const a1 = rad / 2 - Math.PI / 2;
      centerPt = { label: 'O', x: CX, y: CY + 10 };
      vertices = [
        { label: 'A', x: centerPt.x + r * Math.cos(a0), y: centerPt.y + r * Math.sin(a0), draggable: true },
        { label: 'B', x: centerPt.x + r * Math.cos(a1), y: centerPt.y + r * Math.sin(a1), draggable: true }
      ];
      edges = [];
    } else if (type === 'lines2' || type === 'lines3' || type === 'lines3_parallel') {
      vertices = [];
      edges = [];
    }

    syncDimensionUI();
    renderAll();
  }

  function getSnapPoints() {
    const pts = [];
    vertices.forEach((v, idx) => pts.push({ token: v.label, x: v.x, y: v.y, kind: 'vertex', idx }));
    if (centerPt) pts.push({ token: centerPt.label, x: centerPt.x, y: centerPt.y, kind: 'center' });
    if (state.shapeType === 'circle') {
      const r = state.dims.w * UNIT;
      for (let i = 0; i < 8; i++) {
        const th = (i / 8) * Math.PI * 2;
        const x = centerPt.x + r * Math.cos(th), y = centerPt.y + r * Math.sin(th);
        if (!pts.some(p => Math.hypot(p.x - x, p.y - y) < 8)) {
          pts.push({ token: 'C' + i, x, y, kind: 'circle' });
        }
      }
    } else if (state.shapeType === 'sector') {
      const r = state.dims.w * UNIT;
      const deg = Math.max(20, Math.min(340, state.dims.extra));
      const rad = (deg * Math.PI) / 180;
      const aMid = -Math.PI / 2;
      pts.push({ token: 'ARC_MID', x: centerPt.x + r * Math.cos(aMid), y: centerPt.y + r * Math.sin(aMid), kind: 'circle' });
      pts.push({ token: 'MID_OA', x: (centerPt.x + vertices[0].x) / 2, y: (centerPt.y + vertices[0].y) / 2, kind: 'mid' });
      pts.push({ token: 'MID_OB', x: (centerPt.x + vertices[1].x) / 2, y: (centerPt.y + vertices[1].y) / 2, kind: 'mid' });
    } else {
      edges.forEach(e => {
        const p1 = vertices[e.i1], p2 = vertices[e.i2];
        pts.push({ token: 'MID_' + p1.label + p2.label, x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2, kind: 'mid' });
      });
      if (vertices.length >= 3) {
        const mx = vertices.reduce((s, v) => s + v.x, 0) / vertices.length;
        const my = vertices.reduce((s, v) => s + v.y, 0) / vertices.length;
        pts.push({ token: 'CENTER', x: mx, y: my, kind: 'center' });
      }
    }
    return pts;
  }

  function resolvePoint(tok) {
    if (!tok) return null;
    const key = String(tok).trim().toUpperCase().replace(/^(?:頂点|点)\s*/, '');
    if (centerPt && key === centerPt.label.toUpperCase()) return centerPt;
    const v = vertices.find(p => p.label.toUpperCase() === key);
    if (v) return v;
    const snaps = getSnapPoints();
    const s = snaps.find(p => p.token.toUpperCase() === key);
    if (s) return s;
    const mm = key.match(/^(?:MID|M)[_-]?([A-Z])([A-Z])$/);
    if (mm) {
      const p1 = resolvePoint(mm[1]), p2 = resolvePoint(mm[2]);
      if (p1 && p2) return { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    }
    return null;
  }

  function drawPillLabel(parent, x, y, text, bg = '#ffffff', border = '#0284c7', color = '#0f172a', onClick = null) {
    const str = String(text);
    const w = Math.max(46, str.length * 10 + 18);
    const g = el('g', onClick ? { class: 'clickable-pill' } : {});
    g.appendChild(el('rect', { x: x - w / 2, y: y - 13, width: w, height: 26, rx: 13, fill: bg, stroke: border, 'stroke-width': 2 }));
    g.appendChild(el('text', { x, y: y + 1, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: color, 'font-size': 13, 'font-weight': '700', 'pointer-events': 'none' }, str));
    if (onClick) {
      g.addEventListener('click', ev => { ev.stopPropagation(); onClick(); });
    }
    parent.appendChild(g);
  }

  function drawAngleMark(parent, p1, v, p2, labelText) {
    if (!p1 || !v || !p2) return;
    const d1x = p1.x - v.x, d1y = p1.y - v.y, l1 = Math.hypot(d1x, d1y) || 1;
    const d2x = p2.x - v.x, d2y = p2.y - v.y, l2 = Math.hypot(d2x, d2y) || 1;
    const u1x = d1x / l1, u1y = d1y / l1, u2x = d2x / l2, u2y = d2y / l2;
    const isRight = /90|直角/.test(String(labelText || ''));
    if (isRight) {
      const sz = 18;
      const ax = v.x + u1x * sz, ay = v.y + u1y * sz;
      const cx = v.x + u2x * sz, cy = v.y + u2y * sz;
      const bx = v.x + (u1x + u2x) * sz, by = v.y + (u1y + u2y) * sz;
      parent.appendChild(el('polygon', { points: `${v.x},${v.y} ${ax},${ay} ${bx},${by} ${cx},${cy}`, fill: 'rgba(239,68,68,0.2)', stroke: '#ef4444', 'stroke-width': 2 }));
    } else {
      const r = 28;
      const ax = v.x + u1x * r, ay = v.y + u1y * r;
      const bx = v.x + u2x * r, by = v.y + u2y * r;
      const cross = u1x * u2y - u1y * u2x;
      const sweep = cross >= 0 ? 1 : 0;
      parent.appendChild(el('path', { d: `M ${ax} ${ay} A ${r} ${r} 0 0 ${sweep} ${bx} ${by}`, fill: 'none', stroke: '#ea580c', 'stroke-width': 2.5 }));
    }
    if (labelText && !isRight) {
      let bx = u1x + u2x, by = u1y + u2y;
      const bl = Math.hypot(bx, by) || 1;
      bx /= bl; by /= bl;
      drawPillLabel(parent, v.x + bx * 46, v.y + by * 46, labelText, '#fef3c7', '#ea580c', '#9a3412');
    }
  }


  function drawClickableAngleWedge(parent, cx, cy, startRad, endRad, radius, color, key) {
    let diff = endRad - startRad;
    while (diff <= 0) diff += Math.PI * 2;
    const largeArc = diff > Math.PI ? 1 : 0;
    const x1 = cx + radius * Math.cos(startRad);
    const y1 = cy + radius * Math.sin(startRad);
    const x2 = cx + radius * Math.cos(endRad);
    const y2 = cy + radius * Math.sin(endRad);
    const isStrong = Boolean(angleWedgeStates[key]);
    const pathD = `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`;
    const wedge = el('path', {
      d: pathD,
      fill: color,
      'fill-opacity': isStrong ? '0.68' : '0.16',
      stroke: color,
      'stroke-width': isStrong ? '2.5' : '1.2',
      class: 'angle-wedge'
    });
    wedge.addEventListener('click', ev => {
      ev.stopPropagation();
      angleWedgeStates[key] = !angleWedgeStates[key];
      sfx.select();
      renderAll();
    });
    parent.appendChild(wedge);

    // 角度テキスト表示（長さ・角チェックON時）
    if (state.showAnnotations) {
      const midRad = startRad + diff / 2;
      const degVal = Math.round((diff * 180) / Math.PI);
      const tx = cx + (radius * 0.68) * Math.cos(midRad);
      const ty = cy + (radius * 0.68) * Math.sin(midRad);
      parent.appendChild(el('text', {
        x: tx, y: ty,
        'text-anchor': 'middle', 'dominant-baseline': 'central',
        fill: isStrong ? '#ffffff' : '#0f172a',
        'font-size': 13, 'font-weight': '800',
        'pointer-events': 'none'
      }, degVal + '°'));
    }
  }

  function intersectLines(p1, p2, p3, p4) {
    const d = (p1.x - p2.x) * (p3.y - p4.y) - (p1.y - p2.y) * (p3.x - p4.x);
    if (Math.abs(d) < 1e-6) return { x: CX, y: CY };
    const t = ((p1.x - p3.x) * (p3.y - p4.y) - (p1.y - p3.y) * (p3.x - p4.x)) / d;
    return { x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y) };
  }

  function addLineEndpointHandle(x, y, lineKey, side, canRotate) {
    if (state.toolMode !== 'move') return;
    const hit = el('circle', { cx: x, cy: y, r: 22, fill: 'transparent', class: 'vertex-hit' });
    const startDrag = ev => {
      if (state.isDrawLocked) return;
      ev.preventDefault();
      ev.stopPropagation();
      customDragging = { kind: 'lineEnd', lineKey, side, canRotate };
      if (svgStage && svgStage.setPointerCapture) {
        try { svgStage.setPointerCapture(ev.pointerId); } catch (err) {}
      }
      sfx.tap();
    };
    hit.addEventListener('pointerdown', startDrag);
    layerVertices.appendChild(hit);

    const h = el('circle', {
      cx: x, cy: y, r: 9.5,
      fill: canRotate ? '#f59e0b' : '#38bdf8',
      stroke: '#ffffff', 'stroke-width': 2.5,
      class: 'vertex-handle'
    });
    h.addEventListener('pointerdown', startDrag);
    layerVertices.appendChild(h);
  }

  function renderIntersectingLinesScene() {
    const t = state.shapeType;
    const drawLine = (x1, y1, x2, y2, label, lx, ly, col = '#0f172a') => {
      layerEdges.appendChild(el('line', { x1, y1, x2, y2, stroke: col, 'stroke-width': 3.5, 'stroke-linecap': 'round' }));
      if (state.showLabels && label) {
        layerLabels.appendChild(el('text', { x: lx, y: ly, fill: col, 'font-size': 19, 'font-weight': '800', 'font-style': 'italic' }, label));
      }
    };

    const drawFourWedges = (ix, iy, angA, angB, prefix) => {
      const norm = a => { let r = a % (Math.PI * 2); if (r < 0) r += Math.PI * 2; return r; };
      const dirs = [norm(angA), norm(angB), norm(angA + Math.PI), norm(angB + Math.PI)].sort((a, b) => a - b);
      const radius = 58;
      for (let i = 0; i < 4; i++) {
        const s = dirs[i];
        const e = i < 3 ? dirs[i + 1] : dirs[0] + Math.PI * 2;
        drawClickableAngleWedge(layerAreaFill, ix, iy, s, e, radius, WEDGE_COLORS[i], `${prefix}_${i}`);
      }
      layerVertices.appendChild(el('circle', { cx: ix, cy: iy, r: 4.5, fill: '#0f172a' }));
    };

    if (t === 'lines2') {
      const ls = lineStates.lines2;
      const radL = (ls.l.deg * Math.PI) / 180;
      const radM = (-ls.m.deg * Math.PI) / 180;
      const a1 = { x: CX - Math.cos(radL) * ls.l.len, y: CY - Math.sin(radL) * ls.l.len };
      const a2 = { x: CX + Math.cos(radL) * ls.l.len, y: CY + Math.sin(radL) * ls.l.len };
      const b1 = { x: CX - Math.cos(radM) * ls.m.len, y: CY - Math.sin(radM) * ls.m.len };
      const b2 = { x: CX + Math.cos(radM) * ls.m.len, y: CY + Math.sin(radM) * ls.m.len };

      drawFourWedges(CX, CY, radL, radM, 'l2');
      drawLine(a1.x, a1.y, a2.x, a2.y, 'ℓ', a2.x + 14, a2.y + 6);
      drawLine(b1.x, b1.y, b2.x, b2.y, 'm', b2.x + 14, b2.y - 8);
      addLineEndpointHandle(a1.x, a1.y, 'l', 1, true);
      addLineEndpointHandle(a2.x, a2.y, 'l', 2, true);
      addLineEndpointHandle(b1.x, b1.y, 'm', 1, true);
      addLineEndpointHandle(b2.x, b2.y, 'm', 2, true);
      return;
    }

    // ３本線 / ３本線（平行）
    const isPar = (t === 'lines3_parallel');
    const ls = isPar ? lineStates.lines3_parallel : lineStates.lines3;
    const radTop = isPar ? 0 : (ls.top.deg * Math.PI) / 180;
    const radBot = isPar ? 0 : (ls.bot.deg * Math.PI) / 180;
    const radTr  = (-ls.tr.deg * Math.PI) / 180;
    const yTop = CY - 95, yBot = CY + 95;

    const topP1 = { x: CX - Math.cos(radTop) * ls.top.len, y: yTop - Math.sin(radTop) * ls.top.len };
    const topP2 = { x: CX + Math.cos(radTop) * ls.top.len, y: yTop + Math.sin(radTop) * ls.top.len };
    const botP1 = { x: CX - Math.cos(radBot) * ls.bot.len, y: yBot - Math.sin(radBot) * ls.bot.len };
    const botP2 = { x: CX + Math.cos(radBot) * ls.bot.len, y: yBot + Math.sin(radBot) * ls.bot.len };
    const trP1  = { x: CX - Math.cos(radTr) * ls.tr.len, y: CY - Math.sin(radTr) * ls.tr.len };
    const trP2  = { x: CX + Math.cos(radTr) * ls.tr.len, y: CY + Math.sin(radTr) * ls.tr.len };

    const intTop = intersectLines(topP1, topP2, trP1, trP2);
    const intBot = intersectLines(botP1, botP2, trP1, trP2);

    drawFourWedges(intTop.x, intTop.y, radTop, radTr, 'top');
    drawFourWedges(intBot.x, intBot.y, radBot, radTr, 'bot');

    drawLine(topP1.x, topP1.y, topP2.x, topP2.y, 'ℓ', topP2.x + 14, topP2.y + 6);
    drawLine(botP1.x, botP1.y, botP2.x, botP2.y, 'm', botP2.x + 14, botP2.y + 6);
    drawLine(trP1.x, trP1.y, trP2.x, trP2.y, 'n', trP2.x + 12, trP2.y - 8, '#334155');

    // 平行マーク
    if (isPar) {
      const drawParMark = (mx, my, rad) => {
        const ux = Math.cos(rad), uy = Math.sin(rad), nx = -uy, ny = ux;
        const pts = `${mx - ux * 7 - nx * 7},${my - uy * 7 - ny * 7} ${mx + ux * 7},${my + uy * 7} ${mx - ux * 7 + nx * 7},${my - uy * 7 + ny * 7}`;
        layerMarks.appendChild(el('polyline', { points: pts, fill: 'none', stroke: '#0284c7', 'stroke-width': 3 }));
      };
      drawParMark(topP1.x + (topP2.x - topP1.x) * 0.16, topP1.y + (topP2.y - topP1.y) * 0.16, radTop);
      drawParMark(botP1.x + (botP2.x - botP1.x) * 0.16, botP1.y + (botP2.y - botP1.y) * 0.16, radBot);
    }

    // 端点ハンドル（平行線は青＝長さのみ、他はオレンジ＝長さ・角度）
    addLineEndpointHandle(topP1.x, topP1.y, 'top', 1, !isPar);
    addLineEndpointHandle(topP2.x, topP2.y, 'top', 2, !isPar);
    addLineEndpointHandle(botP1.x, botP1.y, 'bot', 1, !isPar);
    addLineEndpointHandle(botP2.x, botP2.y, 'bot', 2, !isPar);
    addLineEndpointHandle(trP1.x, trP1.y, 'tr', 1, true);
    addLineEndpointHandle(trP2.x, trP2.y, 'tr', 2, true);
  }


  function normDeg180(d) {
    let r = d % 360;
    if (r > 180) r -= 360;
    if (r <= -180) r += 360;
    return r;
  }
  function normPos360(d) {
    let r = d % 360;
    if (r < 0) r += 360;
    return r;
  }
  function getMinorArcSpanDeg(aDeg, bDeg) {
    return Math.abs(normDeg180(aDeg - bDeg));
  }
  function vecAngleRad(from, to) {
    return Math.atan2(to.y - from.y, to.x - from.x);
  }
  function drawSectorWedge(parent, cx, cy, a1, a2, r, color, opacity, strokeW, className = '') {
    const norm = a => { let x = a % (Math.PI * 2); if (x < 0) x += Math.PI * 2; return x; };
    let s = norm(a1), e = norm(a2);
    let diff = e - s;
    if (diff < 0) diff += Math.PI * 2;
    if (diff > Math.PI) {
      const tmp = s; s = e; e = tmp;
      diff = e - s;
      if (diff < 0) diff += Math.PI * 2;
    }
    const x1 = cx + r * Math.cos(s), y1 = cy + r * Math.sin(s);
    const x2 = cx + r * Math.cos(e), y2 = cy + r * Math.sin(e);
    const attrs = {
      d: `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2} Z`,
      fill: color, 'fill-opacity': opacity, stroke: color, 'stroke-width': strokeW
    };
    if (className) attrs.class = className;
    const path = el('path', attrs);
    parent.appendChild(path);
    return { path, midRad: s + diff / 2, deg: Math.round((diff * 180) / Math.PI) };
  }
  function drawDirectedSectorWedge(parent, cx, cy, startRad, sweepDeg, r, color, opacity, strokeW) {
    const sweepRad = (sweepDeg * Math.PI) / 180;
    const endRad = startRad + sweepRad;
    const largeArc = sweepDeg > 180 ? 1 : 0;
    const x1 = cx + r * Math.cos(startRad), y1 = cy + r * Math.sin(startRad);
    const x2 = cx + r * Math.cos(endRad), y2 = cy + r * Math.sin(endRad);
    const path = el('path', {
      d: `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`,
      fill: color, 'fill-opacity': opacity, stroke: color, 'stroke-width': strokeW
    });
    parent.appendChild(path);
    return { path, midRad: startRad + sweepRad / 2 };
  }

  function getOppositeArcForP(aDeg, bDeg, pDeg) {
    // B→A（時計回り）の弧上にPがあるかを判定し、必ずPを含まない側（反対側）の弧を返す
    const sweepBA = normPos360(aDeg - bDeg);
    const pFromB = normPos360(pDeg - bDeg);
    if (pFromB > 0 && pFromB < sweepBA) {
      // PがB→Aの弧上に入ったので、反対側(A→B)の弧と中心角に切り替え
      return { startDeg: aDeg, sweepDeg: normPos360(bDeg - aDeg), flipped: true };
    }
    return { startDeg: bDeg, sweepDeg: sweepBA, flipped: false };
  }

  function renderInscribedAngleScene() {
    const r = inscribedState.r * UNIT;
    const aRad = (inscribedState.aDeg * Math.PI) / 180;
    const bRad = (inscribedState.bDeg * Math.PI) / 180;
    const pRad = (inscribedState.pDeg * Math.PI) / 180;

    const O = { x: CX, y: CY };
    const A = { x: O.x + r * Math.cos(aRad), y: O.y + r * Math.sin(aRad) };
    const B = { x: O.x + r * Math.cos(bRad), y: O.y + r * Math.sin(bRad) };
    const P = { x: O.x + r * Math.cos(pRad), y: O.y + r * Math.sin(pRad) };

    // 円周角∠APBを優先し、Pの反対側の弧ABと対応する中心角∠AOBを決定
    const arcInfo = getOppositeArcForP(inscribedState.aDeg, inscribedState.bDeg, inscribedState.pDeg);
    const arcStartRad = (arcInfo.startDeg * Math.PI) / 180;
    const arcEndRad = ((arcInfo.startDeg + arcInfo.sweepDeg) * Math.PI) / 180;
    const centerDegRaw = arcInfo.sweepDeg;
    const centerDeg = Math.round(centerDegRaw);
    const inscDegRaw = centerDegRaw / 2;
    const inscDeg = Math.round(inscDegRaw * 10) / 10;

    // 円本体
    layerShapeFill.appendChild(el('circle', { cx: O.x, cy: O.y, r, fill: 'rgba(56,189,248,0.08)', stroke: '#0f172a', 'stroke-width': 2.5 }));

    // 円周角に対応する弧 AB（必ずPの反対側）を強調
    const largeArcAB = centerDegRaw > 180 ? 1 : 0;
    const sx = O.x + r * Math.cos(arcStartRad), sy = O.y + r * Math.sin(arcStartRad);
    const ex = O.x + r * Math.cos(arcEndRad),   ey = O.y + r * Math.sin(arcEndRad);
    layerMarks.appendChild(el('path', {
      d: `M ${sx} ${sy} A ${r} ${r} 0 ${largeArcAB} 1 ${ex} ${ey}`,
      fill: 'none', stroke: '#f59e0b', 'stroke-width': 6, 'stroke-linecap': 'round'
    }));

    // 中心角ウェッジ（Pの反対側） & 円周角ウェッジ（Pの内角）
    const wCenter = drawDirectedSectorWedge(layerAreaFill, O.x, O.y, arcStartRad, centerDegRaw, 46, '#f59e0b', '0.35', '2');
    const wInsc = drawSectorWedge(layerAreaFill, P.x, P.y, vecAngleRad(P, A), vecAngleRad(P, B), 42, '#0284c7', '0.38', '2');

    // 線分 OA, OB（中心角）, PA, PB（円周角）
    layerEdges.appendChild(el('line', { x1: O.x, y1: O.y, x2: A.x, y2: A.y, stroke: '#d97706', 'stroke-width': 2.5, 'stroke-dasharray': '6 4' }));
    layerEdges.appendChild(el('line', { x1: O.x, y1: O.y, x2: B.x, y2: B.y, stroke: '#d97706', 'stroke-width': 2.5, 'stroke-dasharray': '6 4' }));
    layerEdges.appendChild(el('line', { x1: P.x, y1: P.y, x2: A.x, y2: A.y, stroke: '#0284c7', 'stroke-width': 3.5 }));
    layerEdges.appendChild(el('line', { x1: P.x, y1: P.y, x2: B.x, y2: B.y, stroke: '#0284c7', 'stroke-width': 3.5 }));

    // 直径(180°)のときの視覚的な直角マーク
    if (Math.abs(centerDeg - 180) <= 1 && Math.abs(inscDeg - 90) <= 1) {
      drawAngleMark(layerAnnotations, A, P, B, '90°');
    }

    const centerDisp = inscribedState.centerRevealed ? (centerDeg + '°') : (inscribedState.centerMask || '？');
    const inscDisp = inscribedState.inscRevealed ? (inscDeg + '°') : (inscribedState.inscMask || '？');

    if (state.showAnnotations) {
      drawPillLabel(
        layerAnnotations,
        O.x + 64 * Math.cos(wCenter.midRad),
        O.y + 64 * Math.sin(wCenter.midRad),
        centerDisp,
        inscribedState.centerRevealed ? '#fef3c7' : '#fff7ed',
        '#d97706',
        '#92400e',
        () => {
          inscribedState.centerRevealed = !inscribedState.centerRevealed;
          if (!inscribedState.centerRevealed && !inscribedState.centerMask) inscribedState.centerMask = '？';
          sfx.select();
          renderAll();
        }
      );
      if (Math.abs(centerDeg - 180) > 1 || !inscribedState.inscRevealed) {
        drawPillLabel(
          layerAnnotations,
          P.x + 60 * Math.cos(wInsc.midRad),
          P.y + 60 * Math.sin(wInsc.midRad),
          inscDisp,
          inscribedState.inscRevealed ? '#e0f2fe' : '#f0f9ff',
          '#0284c7',
          '#075985',
          () => {
            inscribedState.inscRevealed = !inscribedState.inscRevealed;
            if (!inscribedState.inscRevealed && !inscribedState.inscMask) inscribedState.inscMask = '？';
            sfx.select();
            renderAll();
          }
        );
      }
    }

    // 中心点 O
    layerVertices.appendChild(el('circle', { cx: O.x, cy: O.y, r: 5.5, fill: '#22c55e', stroke: '#0f172a', 'stroke-width': 1.5 }));
    if (state.showLabels) {
      layerLabels.appendChild(el('text', { x: O.x - 18, y: O.y + 4, fill: '#15803d', 'font-size': 18, 'font-weight': '800' }, 'O'));
    }

    // ドラッグ可能な点 A, B, P（全円周360°シームレス移動）
    const addCircleHandle = (pt, key, color, label, offsetR = 24) => {
      const ang = vecAngleRad(O, pt);
      if (state.toolMode === 'move') {
        const hit = el('circle', { cx: pt.x, cy: pt.y, r: 22, fill: 'transparent', class: 'vertex-hit' });
        const start = ev => {
          if (state.isDrawLocked) return;
          ev.preventDefault(); ev.stopPropagation();
          customDragging = { kind: 'inscribedPt', key };
          if (svgStage && svgStage.setPointerCapture) { try { svgStage.setPointerCapture(ev.pointerId); } catch (err) {} }
          sfx.tap();
        };
        hit.addEventListener('pointerdown', start);
        layerVertices.appendChild(hit);
        const h = el('circle', { cx: pt.x, cy: pt.y, r: 10, fill: color, stroke: '#fff', 'stroke-width': 2.5, class: 'vertex-handle' });
        h.addEventListener('pointerdown', start);
        layerVertices.appendChild(h);
      } else {
        layerVertices.appendChild(el('circle', { cx: pt.x, cy: pt.y, r: 6, fill: color, stroke: '#0f172a', 'stroke-width': 1.5 }));
      }
      if (state.showLabels) {
        layerLabels.appendChild(el('text', {
          x: pt.x + Math.cos(ang) * offsetR, y: pt.y + Math.sin(ang) * offsetR,
          'text-anchor': 'middle', 'dominant-baseline': 'central',
          fill: '#0f172a', 'font-size': 19, 'font-weight': '800'
        }, label));
      }
    };
    addCircleHandle(A, 'A', '#f59e0b', 'A');
    addCircleHandle(B, 'B', '#f59e0b', 'B');
    addCircleHandle(P, 'P', '#0284c7', 'P');

    // 角の分類ラベル
    let kindTag = '';
    if (Math.abs(centerDeg - 180) <= 1) kindTag = '（直径）';
    else if (centerDeg === 90) kindTag = '（直角）';
    else if (centerDeg < 90) kindTag = '（鋭角）';
    else if (centerDeg < 180) kindTag = '（鈍角）';
    else kindTag = '（180°超）';

    // 下部HUD表示（未知数マスク中は答えを隠す・角バッジタップで切替）
    areaHud.classList.remove('hidden');
    if (inscribedState.centerRevealed && inscribedState.inscRevealed) {
      areaHudFormula.textContent = `中心角 ∠AOB = ${centerDeg}° ${kindTag}`;
      areaHudValue.textContent = `円周角 ∠APB = ${inscDeg}°（角をタップで？隠し）`;
    } else {
      const cText = inscribedState.centerRevealed ? `${centerDeg}°` : (inscribedState.centerMask || '？');
      const iText = inscribedState.inscRevealed ? `${inscDeg}°` : (inscribedState.inscMask || '？');
      areaHudFormula.textContent = `中心角 ∠AOB = ${cText} ／ 円周角 ∠APB = ${iText}`;
      areaHudValue.textContent = '角のラベル（x / ？）をタップで答え表示';
    }
  }

  function renderTriAnglesExtras() {
    const A = vertices[0], B = vertices[1], C = vertices[2];
    if (!A || !B || !C) return;

    // 辺BCの延長線（外角用）
    const extLen = 125;
    const dx = C.x - B.x, dy = C.y - B.y, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const D = { x: C.x + ux * extLen, y: C.y + uy * extLen };
    layerEdges.appendChild(el('line', { x1: C.x, y1: C.y, x2: D.x, y2: D.y, stroke: '#475569', 'stroke-width': 3, 'stroke-dasharray': '7 5' }));
    if (state.showLabels) {
      layerLabels.appendChild(el('text', { x: D.x + 12, y: D.y + 6, fill: '#475569', 'font-size': 17, 'font-weight': '700' }, 'D'));
    }

    // 3つの内角
    const angA = drawSectorWedge(layerAreaFill, A.x, A.y, vecAngleRad(A, B), vecAngleRad(A, C), 38, '#ef4444', extAngleActive ? '0.78' : '0.25', extAngleActive ? '3' : '1.5', extAngleActive ? 'angle-glow' : '');
    const angB = drawSectorWedge(layerAreaFill, B.x, B.y, vecAngleRad(B, C), vecAngleRad(B, A), 38, '#2563eb', extAngleActive ? '0.78' : '0.25', extAngleActive ? '3' : '1.5', extAngleActive ? 'angle-glow' : '');
    const angC = drawSectorWedge(layerAreaFill, C.x, C.y, vecAngleRad(C, A), vecAngleRad(C, B), 38, '#16a34a', '0.22', '1.5');

    // 外角 ∠ACD（タップ可能）
    const angExt = drawSectorWedge(layerAreaFill, C.x, C.y, vecAngleRad(C, D), vecAngleRad(C, A), 48, '#f59e0b', extAngleActive ? '0.78' : '0.24', extAngleActive ? '3.5' : '2', 'ext-angle-hit' + (extAngleActive ? ' angle-glow' : ''));
    angExt.path.addEventListener('click', ev => {
      ev.stopPropagation();
      extAngleActive = !extAngleActive;
      sfx.select();
      renderAll();
    });

    const degA = angA.deg, degB = angB.deg, degC = angC.deg;
    const degExt = degA + degB; // 厳密に一致させる

    if (state.showAnnotations) {
      drawPillLabel(layerAnnotations, A.x + 54 * Math.cos(angA.midRad), A.y + 54 * Math.sin(angA.midRad), degA + '°', '#fee2e2', '#ef4444', '#991b1b');
      drawPillLabel(layerAnnotations, B.x + 54 * Math.cos(angB.midRad), B.y + 54 * Math.sin(angB.midRad), degB + '°', '#dbeafe', '#2563eb', '#1e40af');
      drawPillLabel(layerAnnotations, C.x + 54 * Math.cos(angC.midRad), C.y + 54 * Math.sin(angC.midRad), degC + '°', '#dcfce7', '#16a34a', '#166534');
      drawPillLabel(layerAnnotations, C.x + 68 * Math.cos(angExt.midRad), C.y + 68 * Math.sin(angExt.midRad), extAngleActive ? (degExt + '°') : '外角？', '#fef3c7', '#f59e0b', '#92400e');
    }

    // 下部HUD表示
    areaHud.classList.remove('hidden');
    if (extAngleActive) {
      areaHudFormula.textContent = `外角 ∠ACD = ∠A (${degA}°) + ∠B (${degB}°)`;
      areaHudValue.textContent = `= ${degExt}°（他の2つの内角の和！）`;
    } else {
      areaHudFormula.textContent = `内角の和: ${degA}° + ${degB}° + ${degC}° = ${degA + degB + degC}°`;
      areaHudValue.textContent = '外角（オレンジ）をタップ！';
    }
  }

  function renderAll() {
    clearEl(layerAreaFill); clearEl(layerShapeFill); clearEl(layerEdges);
    clearEl(layerInner); clearEl(layerMarks); clearEl(layerAnnotations);
    clearEl(layerNodes); clearEl(layerVertices); clearEl(layerLabels);

    layerGrid.style.display = state.showGrid ? '' : 'none';

    const t = state.shapeType;
    // 1. 図形本体＆塗り
    if (t === 'lines2' || t === 'lines3' || t === 'lines3_parallel') {
      renderIntersectingLinesScene();
      updateAreaHUD();
      updatePointProgressHUD();
      return;
    } else if (t === 'inscribed_angle') {
      renderInscribedAngleScene();
      updatePointProgressHUD();
      return;
    } else if (t === 'circle') {
      const r = state.dims.w * UNIT;
      layerShapeFill.appendChild(el('circle', { cx: centerPt.x, cy: centerPt.y, r, fill: 'rgba(56,189,248,0.16)', stroke: '#0f172a', 'stroke-width': 3 }));
      if ((state.toolMode === 'area' && state.showAreaHint) || (state.autoMeasure && state.showAnnotations)) {
        layerAreaFill.appendChild(el('line', { x1: centerPt.x, y1: centerPt.y, x2: vertices[0].x, y2: vertices[0].y, stroke: '#16a34a', 'stroke-width': 2.5, 'stroke-dasharray': '6 4' }));
      }
      if (state.autoMeasure && state.showAnnotations) {
        const mx = (centerPt.x + vertices[0].x) / 2;
        const my = (centerPt.y + vertices[0].y) / 2 - 14;
        drawPillLabel(layerAnnotations, mx, my, 'r = ' + fmtNum(state.dims.w) + 'cm', 'rgba(255,255,255,0.95)', '#16a34a', '#14532d');
      }
    } else if (t === 'sector') {
      const r = state.dims.w * UNIT;
      const deg = Math.max(20, Math.min(340, state.dims.extra));
      const largeArc = deg > 180 ? 1 : 0;
      const d = `M ${centerPt.x} ${centerPt.y} L ${vertices[0].x} ${vertices[0].y} A ${r} ${r} 0 ${largeArc} 1 ${vertices[1].x} ${vertices[1].y} Z`;
      layerShapeFill.appendChild(el('path', { d, fill: 'rgba(56,189,248,0.2)', stroke: '#0f172a', 'stroke-width': 3 }));
      if (state.showAnnotations) {
        drawAngleMark(layerAnnotations, vertices[0], centerPt, vertices[1], Math.round(deg) + '°');
      }
      if (state.autoMeasure && state.showAnnotations) {
        const mx = (centerPt.x + vertices[0].x) / 2;
        const my = (centerPt.y + vertices[0].y) / 2;
        const dx = vertices[0].x - centerPt.x, dy = vertices[0].y - centerPt.y;
        const len = Math.hypot(dx, dy) || 1;
        // 半径OAの外側寄りへずらす
        drawPillLabel(layerAnnotations, mx - (dy / len) * 18, my + (dx / len) * 18, 'r = ' + fmtNum(state.dims.w) + 'cm', 'rgba(255,255,255,0.95)', '#16a34a', '#14532d');
      }
    } else {
      const ptsStr = vertices.map(v => `${v.x},${v.y}`).join(' ');
      layerShapeFill.appendChild(el('polygon', { points: ptsStr, fill: 'rgba(56,189,248,0.16)', stroke: 'none' }));
      if (t === 'right_tri' && state.showAnnotations) {
        drawAngleMark(layerAnnotations, vertices[0], vertices[1], vertices[2], '90°');
      }
      if ((t === 'rect' || t === 'square') && state.showAnnotations) {
        drawAngleMark(layerAnnotations, vertices[0], vertices[3], vertices[2], '90°');
      }
      // 面積モードの補助線
      if (state.toolMode === 'area' && state.showAreaHint) {
        if (t === 'triangle' || t === 'isosceles' || t === 'equilateral' || t === 'parallelogram') {
          const topP = vertices[0];
          const baseY = t === 'triangle' ? vertices[1].y : vertices[2].y;
          layerAreaFill.appendChild(el('line', { x1: topP.x, y1: topP.y, x2: topP.x, y2: baseY, stroke: '#16a34a', 'stroke-width': 2.5, 'stroke-dasharray': '6 4' }));
          const foot = { x: topP.x, y: baseY };
          drawAngleMark(layerAreaFill, topP, foot, { x: topP.x + 20, y: baseY }, '90°');
        }
      }
      // 辺＆記号
      edges.forEach((e, idx) => {
        const p1 = vertices[e.i1], p2 = vertices[e.i2];
        const col = EDGE_COLORS[e.colorIdx % EDGE_COLORS.length];
        const sw = e.colorIdx > 0 ? 5.5 : 3;
        layerEdges.appendChild(el('line', { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, stroke: col, 'stroke-width': sw, 'stroke-linecap': 'round' }));
        if (state.toolMode === 'mark') {
          const hit = el('line', { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, class: 'edge-hit' });
          hit.addEventListener('click', () => {
            if (state.markMode === 'color') e.colorIdx = (e.colorIdx + 1) % EDGE_COLORS.length;
            else if (state.markMode === 'equal') e.mark = e.mark === 'equal' ? 'none' : 'equal';
            else if (state.markMode === 'parallel') e.mark = e.mark === 'parallel' ? 'none' : 'parallel';
            sfx.select(); renderAll();
          });
          layerEdges.appendChild(hit);
        }
        // 等長・平行マーク
        if (e.mark !== 'none') {
          const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
          const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy) || 1;
          const ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
          if (e.mark === 'equal') {
            [-4, 4].forEach(off => {
              const cx = mx + ux * off, cy = my + uy * off;
              layerMarks.appendChild(el('line', { x1: cx - nx * 8, y1: cy - ny * 8, x2: cx + nx * 8, y2: cy + ny * 8, stroke: '#ef4444', 'stroke-width': 2.5 }));
            });
          } else if (e.mark === 'parallel') {
            const p = `${mx - ux * 6 - nx * 6},${my - uy * 6 - ny * 6} ${mx + ux * 6},${my + uy * 6} ${mx - ux * 6 + nx * 6},${my - uy * 6 + ny * 6}`;
            layerMarks.appendChild(el('polyline', { points: p, fill: 'none', stroke: '#0284c7', 'stroke-width': 2.5 }));
          }
        }
        // 自動計測表示
        if (state.autoMeasure && state.showAnnotations) {
          const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
          const lenCm = Math.hypot(p2.x - p1.x, p2.y - p1.y) / UNIT;
          drawPillLabel(layerAnnotations, mx, my - 12, fmtNum(lenCm) + 'cm', 'rgba(255,255,255,0.92)', '#64748b', '#0f172a');
        }
      });
    }

    // 2. ユーザーが引いた補助線・塗り
    innerItems.forEach(item => {
      if (item.kind === 'line') {
        const p1 = resolvePoint(item.pts[0]), p2 = resolvePoint(item.pts[1]);
        if (!p1 || !p2) return;
        const attrs = { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, stroke: item.color, 'stroke-width': 3.5, 'stroke-linecap': 'round' };
        if (item.dashed) attrs['stroke-dasharray'] = '8 6';
        layerInner.appendChild(el('line', attrs));
      } else if (item.kind === 'triangle') {
        const ps = item.pts.map(resolvePoint);
        if (ps.some(p => !p)) return;
        layerInner.appendChild(el('polygon', { points: ps.map(p => `${p.x},${p.y}`).join(' '), fill: item.color, 'fill-opacity': '0.32', stroke: item.color, 'stroke-width': 2.5 }));
      }
    });

    // 3. AI長さ・角度
    if (state.showAnnotations) {
      aiMeasurements.forEach(m => {
        const p1 = resolvePoint(m.from), p2 = resolvePoint(m.to);
        if (p1 && p2) {
          drawPillLabel(layerAnnotations, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2, m.text);
        }
      });
      aiAngles.forEach(a => {
        drawAngleMark(layerAnnotations, resolvePoint(a.p1), resolvePoint(a.vertex), resolvePoint(a.p2), a.text);
      });
    }

    // 4. スナップ点（補助線モード）
    svgStage.classList.toggle('mode-inner', state.toolMode === 'inner');
    if (state.toolMode === 'inner') {
      const snaps = getSnapPoints();
      snaps.forEach(s => {
        const sel = selectedSnap.some(x => x.token === s.token);
        const col = sel ? '#ffffff' : (s.kind === 'vertex' ? '#f59e0b' : (s.kind === 'mid' ? '#38bdf8' : (s.kind === 'center' ? '#22c55e' : '#c084fc')));
        const hit = el('circle', { cx: s.x, cy: s.y, r: 26, fill: 'transparent', class: 'snap-hit' });
        hit.addEventListener('click', ev => { ev.stopPropagation(); onSnapClick(s); });
        layerNodes.appendChild(hit);
        const c = el('circle', { cx: s.x, cy: s.y, r: sel ? 12 : 9, fill: col, stroke: '#0f172a', 'stroke-width': sel ? 3 : 1.8, class: 'snap-node' });
        c.addEventListener('click', ev => { ev.stopPropagation(); onSnapClick(s); });
        layerNodes.appendChild(c);
      });
    }

    // 5. 頂点ハンドル＆中心
    if (centerPt) {
      layerVertices.appendChild(el('circle', { cx: centerPt.x, cy: centerPt.y, r: 5.5, fill: '#22c55e', stroke: '#0f172a', 'stroke-width': 1.5 }));
      if (state.showLabels) {
        layerLabels.appendChild(el('text', { x: centerPt.x - 14, y: centerPt.y + 18, fill: '#15803d', 'font-size': 18, 'font-weight': '800' }, centerPt.label));
      }
    }
    vertices.forEach((v, idx) => {
      const isMovable = v.draggable && state.toolMode === 'move';
      if (isMovable) {
        const hit = el('circle', { cx: v.x, cy: v.y, r: 22, fill: 'transparent', class: 'vertex-hit' });
        hit.addEventListener('pointerdown', ev => startVertexDrag(ev, idx));
        layerVertices.appendChild(hit);
      }
      const h = el('circle', { cx: v.x, cy: v.y, r: isMovable ? 10 : 5, fill: isMovable ? '#f59e0b' : '#0f172a', stroke: '#fff', 'stroke-width': 2, class: isMovable ? 'vertex-handle' : '' });
      if (isMovable) {
        h.addEventListener('pointerdown', ev => startVertexDrag(ev, idx));
      }
      layerVertices.appendChild(h);
      if (state.showLabels) {
        const dx = v.x < CX ? -20 : 14;
        const dy = v.y < CY ? -14 : 22;
        layerLabels.appendChild(el('text', { x: v.x + dx, y: v.y + dy, fill: '#0f172a', 'font-size': 19, 'font-weight': '800' }, v.label));
      }
    });

    if (t === 'tri_angles') {
      renderTriAnglesExtras();
      updatePointProgressHUD();
      return;
    }
    updateAreaHUD();
    updatePointProgressHUD();
  }

  function updateAreaHUD() {
    if (state.toolMode !== 'area' || state.shapeType === 'lines2' || state.shapeType === 'lines3' || state.shapeType === 'lines3_parallel') { areaHud.classList.add('hidden'); return; }
    areaHud.classList.remove('hidden');
    const t = state.shapeType;
    let formula = '', val = '';
    if (t === 'triangle' || t === 'right_tri' || t === 'isosceles' || t === 'equilateral') {
      const base = Math.hypot(vertices[2].x - vertices[1].x, vertices[2].y - vertices[1].y) / UNIT;
      const height = Math.abs(vertices[1].y - vertices[0].y) / UNIT;
      formula = `底辺 ${fmtNum(base)} × 高さ ${fmtNum(height)} ÷ 2`;
      val = `面積 ≈ ${fmtNum(base * height / 2)} cm²`;
    } else if (t === 'rect' || t === 'square') {
      const w = Math.hypot(vertices[1].x - vertices[0].x, vertices[1].y - vertices[0].y) / UNIT;
      const h = Math.hypot(vertices[2].x - vertices[1].x, vertices[2].y - vertices[1].y) / UNIT;
      formula = t === 'square' ? `1辺 ${fmtNum(w)} × ${fmtNum(w)}` : `横 ${fmtNum(w)} × 縦 ${fmtNum(h)}`;
      val = `面積 ≈ ${fmtNum(w * h)} cm²`;
    } else if (t === 'quad') {
      let s = 0;
      for (let i = 0; i < vertices.length; i++) {
        const a = vertices[i], b = vertices[(i + 1) % vertices.length];
        s += a.x * b.y - b.x * a.y;
      }
      const area = Math.abs(s) / (2 * UNIT * UNIT);
      formula = '座標から面積を計算';
      val = `面積 ≈ ${fmtNum(area)} cm²`;
    } else if (t === 'parallelogram') {
      const base = Math.hypot(vertices[2].x - vertices[3].x, vertices[2].y - vertices[3].y) / UNIT;
      const height = Math.abs(vertices[2].y - vertices[1].y) / UNIT;
      formula = `底辺 ${fmtNum(base)} × 高さ ${fmtNum(height)}`;
      val = `面積 ≈ ${fmtNum(base * height)} cm²`;
    } else if (t === 'circle') {
      const r = state.dims.w;
      formula = `半径 ${fmtNum(r)} × ${fmtNum(r)} × π`;
      val = `面積 = ${fmtNum(r * r)}π cm² (≈${fmtNum(r * r * 3.14)})`;
    } else if (t === 'sector') {
      const r = state.dims.w, deg = Math.round(state.dims.extra);
      formula = `${fmtNum(r)}²π × ${deg}/360`;
      val = `面積 ≈ ${fmtNum(r * r * Math.PI * deg / 360)} cm²`;
    }
    areaHudFormula.textContent = formula;
    areaHudValue.textContent = val;
  }

  function updatePointProgressHUD() {
    const hud = document.getElementById('point-progress-hud');
    if (state.toolMode !== 'inner') { hud.classList.add('hidden'); return; }
    hud.classList.remove('hidden');
    const req = state.innerSubMode === 'line' ? 2 : 3;
    document.getElementById('point-hud-title').textContent = state.innerSubMode === 'line' ? '補助線を引く2点を選択' : '塗る三角形の3点を選択';
    const dots = document.getElementById('point-dots'); dots.innerHTML = '';
    for (let i = 1; i <= req; i++) {
      const s = document.createElement('span');
      const ok = selectedSnap.length >= i;
      s.className = 'cut-dot' + (ok ? ' filled' : '');
      s.textContent = ok ? `${i}点目済` : `${i}点目`;
      dots.appendChild(s);
    }
  }

  function onSnapClick(s) {
    if (selectedSnap.some(x => x.token === s.token)) {
      selectedSnap = selectedSnap.filter(x => x.token !== s.token);
      sfx.tap(); renderAll(); return;
    }
    selectedSnap.push(s); sfx.select();
    const req = state.innerSubMode === 'line' ? 2 : 3;
    if (selectedSnap.length >= req) {
      innerItems.push({
        kind: state.innerSubMode,
        pts: selectedSnap.map(x => x.token),
        color: state.innerColor,
        dashed: state.innerDashed
      });
      selectedSnap = []; sfx.success();
    }
    renderAll();
  }


  // 補助線モード時：頂点や中点の少し外側をクリックしても最寄りのスナップ点を選択
  svgStage.addEventListener('click', ev => {
    if (state.isDrawLocked || state.toolMode !== 'inner') return;
    const p = svgCoords(ev);
    const snaps = getSnapPoints();
    let best = null, bestDist = 36;
    snaps.forEach(s => {
      const d = Math.hypot(p.x - s.x, p.y - s.y);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    });
    if (best) onSnapClick(best);
  });

  // 頂点ドラッグ
  function svgCoords(ev) {
    const pt = svgStage.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    const ctm = svgStage.getScreenCTM();
    if (!ctm) return { x: CX, y: CY };
    return pt.matrixTransform(ctm.inverse());
  }
  function startVertexDrag(ev, idx) {
    if (state.isDrawLocked) return;
    ev.preventDefault();
    ev.stopPropagation();
    customDragging = idx;
    if (svgStage && svgStage.setPointerCapture) {
      try { svgStage.setPointerCapture(ev.pointerId); } catch (err) {}
    }
    sfx.tap();
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function applyShapeDrag(idx, p) {
    const t = state.shapeType;
    const px = clamp(p.x, 40, VIEW_W - 40);
    const py = clamp(p.y, 40, VIEW_H - 40);

    if (t === 'triangle' || t === 'tri_angles' || t === 'quad') {
      // 自由移動
      vertices[idx].x = px;
      vertices[idx].y = py;
      renderAll();
      return;
    }

    if (t === 'right_tri') {
      // B（直角）は固定。Aは縦のみ、Cは横のみ
      const B = vertices[1];
      if (idx === 0) {
        const newH = clamp((B.y - py) / UNIT, 2, 12);
        state.dims.h = Math.round(newH * 10) / 10;
        vertices[0].x = B.x;
        vertices[0].y = B.y - state.dims.h * UNIT;
      } else if (idx === 2) {
        const newW = clamp((px - B.x) / UNIT, 2, 16);
        state.dims.w = Math.round(newW * 10) / 10;
        vertices[2].x = B.x + state.dims.w * UNIT;
        vertices[2].y = B.y;
      }
      syncDimensionUI();
      renderAll();
      return;
    }

    if (t === 'isosceles') {
      // 二等辺を維持：Aは縦のみ（x=CX）、B/Cは左右対称に横のみ
      if (idx === 0) {
        const halfH = clamp((CY + (state.dims.h * UNIT) / 2 - py) / UNIT, 2, 12);
        state.dims.h = Math.round(halfH * 10) / 10;
      } else {
        const newW = clamp((Math.abs(px - CX) * 2) / UNIT, 2, 16);
        state.dims.w = Math.round(newW * 10) / 10;
      }
      const hw = (state.dims.w * UNIT) / 2, hh = (state.dims.h * UNIT) / 2;
      vertices[0].x = CX;      vertices[0].y = CY - hh;
      vertices[1].x = CX - hw; vertices[1].y = CY + hh;
      vertices[2].x = CX + hw; vertices[2].y = CY + hh;
      syncDimensionUI();
      renderAll();
      return;
    }

    if (t === 'equilateral') {
      // 正三角形：大きさのみ変更
      let sidePx;
      if (idx === 0) {
        const triH = Math.max(40, (CY - py) * 1.5);
        sidePx = (triH * 2) / Math.sqrt(3);
      } else {
        sidePx = Math.abs(px - CX) * 2;
      }
      state.dims.w = Math.round(clamp(sidePx / UNIT, 2, 14) * 10) / 10;
      const side = state.dims.w * UNIT;
      const triH = side * Math.sqrt(3) / 2;
      const topY = CY - (triH * 2) / 3;
      const botY = CY + triH / 3;
      vertices[0].x = CX;            vertices[0].y = topY;
      vertices[1].x = CX - side / 2; vertices[1].y = botY;
      vertices[2].x = CX + side / 2; vertices[2].y = botY;
      syncDimensionUI();
      renderAll();
      return;
    }

    if (t === 'rect') {
      // 長方形：直角を維持して縦横の伸び縮みのみ（中心対称）
      const newW = clamp((Math.abs(px - CX) * 2) / UNIT, 2, 16);
      const newH = clamp((Math.abs(py - CY) * 2) / UNIT, 2, 12);
      state.dims.w = Math.round(newW * 10) / 10;
      state.dims.h = Math.round(newH * 10) / 10;
      const hw = (state.dims.w * UNIT) / 2, hh = (state.dims.h * UNIT) / 2;
      vertices[0].x = CX - hw; vertices[0].y = CY - hh;
      vertices[1].x = CX + hw; vertices[1].y = CY - hh;
      vertices[2].x = CX + hw; vertices[2].y = CY + hh;
      vertices[3].x = CX - hw; vertices[3].y = CY + hh;
      syncDimensionUI();
      renderAll();
      return;
    }

    if (t === 'square') {
      // 正方形：大きさのみ変更（中心対称）
      const maxHalf = Math.max(Math.abs(px - CX), Math.abs(py - CY));
      const newW = clamp((maxHalf * 2) / UNIT, 2, 12);
      state.dims.w = Math.round(newW * 10) / 10;
      state.dims.h = state.dims.w;
      const hs = (state.dims.w * UNIT) / 2;
      vertices[0].x = CX - hs; vertices[0].y = CY - hs;
      vertices[1].x = CX + hs; vertices[1].y = CY - hs;
      vertices[2].x = CX + hs; vertices[2].y = CY + hs;
      vertices[3].x = CX - hs; vertices[3].y = CY + hs;
      syncDimensionUI();
      renderAll();
      return;
    }

    if (t === 'parallelogram') {
      // 平行四辺形：平行を維持して伸び縮み・傾き変更
      const newH = clamp((Math.abs(py - CY) * 2) / UNIT, 2, 11);
      state.dims.h = Math.round(newH * 10) / 10;
      const hw = (state.dims.w * UNIT) / 2;
      if (idx === 0 || idx === 3) {
        // 左側：横幅または傾き調整
        if (idx === 0) {
          const skew = clamp(((px - (CX - hw)) * 2) / UNIT, -5, 5);
          state.dims.extra = Math.round(skew * 10) / 10;
        } else {
          const wNew = clamp(((CX - px - (state.dims.extra * UNIT) * 0.5) * 2) / UNIT, 2, 14);
          state.dims.w = Math.round(wNew * 10) / 10;
        }
      } else {
        // 右側
        if (idx === 1) {
          const skew = clamp(((px - (CX + hw)) * 2) / UNIT, -5, 5);
          state.dims.extra = Math.round(skew * 10) / 10;
        } else {
          const wNew = clamp(((px - CX + (state.dims.extra * UNIT) * 0.5) * 2) / UNIT, 2, 14);
          state.dims.w = Math.round(wNew * 10) / 10;
        }
      }
      const hw2 = (state.dims.w * UNIT) / 2, hh2 = (state.dims.h * UNIT) / 2;
      const sk = state.dims.extra * UNIT;
      vertices[0].x = CX - hw2 + sk * 0.5; vertices[0].y = CY - hh2;
      vertices[1].x = CX + hw2 + sk * 0.5; vertices[1].y = CY - hh2;
      vertices[2].x = CX + hw2 - sk * 0.5; vertices[2].y = CY + hh2;
      vertices[3].x = CX - hw2 - sk * 0.5; vertices[3].y = CY + hh2;
      syncDimensionUI();
      renderAll();
      return;
    }

    if (t === 'circle') {
      // 円：A/Bをドラッグして半径を変更
      const rPx = Math.hypot(px - centerPt.x, py - centerPt.y);
      state.dims.w = Math.round(clamp(rPx / UNIT, 2, 7) * 10) / 10;
      const r = state.dims.w * UNIT;
      vertices[0].x = centerPt.x + r; vertices[0].y = centerPt.y;
      vertices[1].x = centerPt.x - r; vertices[1].y = centerPt.y;
      syncDimensionUI();
      renderAll();
      return;
    }

    if (t === 'sector') {
      // おうぎ形：A/Bをドラッグして半径と中心角を変更
      const dx = px - centerPt.x, dy = py - centerPt.y;
      const rPx = Math.hypot(dx, dy);
      state.dims.w = Math.round(clamp(rPx / UNIT, 2, 7) * 10) / 10;
      const r = state.dims.w * UNIT;
      // 真上(-π/2)を基準に対称な中心角を計算
      let angleFromTop = Math.abs(Math.atan2(dx, -dy)); // 0 〜 π
      let deg = clamp((angleFromTop * 2 * 180) / Math.PI, 20, 340);
      state.dims.extra = Math.round(deg);
      const rad = (state.dims.extra * Math.PI) / 180;
      const a0 = -rad / 2 - Math.PI / 2;
      const a1 = rad / 2 - Math.PI / 2;
      vertices[0].x = centerPt.x + r * Math.cos(a0);
      vertices[0].y = centerPt.y + r * Math.sin(a0);
      vertices[1].x = centerPt.x + r * Math.cos(a1);
      vertices[1].y = centerPt.y + r * Math.sin(a1);
      syncDimensionUI();
      renderAll();
      return;
    }
  }

  function applyLineEndpointDrag(dragInfo, p) {
    const t = state.shapeType;
    const isPar = (t === 'lines3_parallel');
    const ls = lineStates[t];
    if (!ls) return;
    const { lineKey, canRotate } = dragInfo;
    const lineObj = ls[lineKey];
    if (!lineObj) return;

    const anchorY = (t === 'lines2' || lineKey === 'tr') ? CY : (lineKey === 'top' ? CY - 95 : CY + 95);
    const dx = p.x - CX;
    const dy = p.y - anchorY;
    const minLen = (lineKey === 'tr') ? 120 : 80;
    const maxLen = (lineKey === 'tr') ? 265 : 355;

    if (isPar && (lineKey === 'top' || lineKey === 'bot')) {
      // 平行線は長さのみ変更可能（水平を固定）
      lineObj.len = Math.round(clamp(Math.abs(dx), minLen, maxLen));
      lineObj.deg = 0;
    } else {
      // 長さと角度の両方を変更可能
      lineObj.len = Math.round(clamp(Math.hypot(dx, dy), minLen, maxLen));
      let rawDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (lineKey === 'm' || lineKey === 'tr') {
        // 下向きの向きを反転して扱いやすくする
        let d = -rawDeg;
        if (d < 0) d += 180;
        if (d > 180) d -= 180;
        lineObj.deg = Math.round(clamp(d, lineKey === 'tr' ? 25 : 10, lineKey === 'tr' ? 155 : 170));
      } else {
        // 上下の横線 (l, top, bot): -80°〜80° or -35°〜35°
        if (rawDeg > 90) rawDeg -= 180;
        if (rawDeg < -90) rawDeg += 180;
        const maxTilt = (t === 'lines2') ? 80 : 35;
        lineObj.deg = Math.round(clamp(rawDeg, -maxTilt, maxTilt));
      }
    }
    syncDimensionUI();
    renderAll();
  }

  window.addEventListener('pointermove', ev => {
    if (customDragging === null) return;
    if (typeof customDragging === 'object' && customDragging.kind === 'lineEnd') {
      applyLineEndpointDrag(customDragging, svgCoords(ev));
      return;
    }
    if (typeof customDragging === 'object' && customDragging.kind === 'inscribedPt') {
      const p = svgCoords(ev);
      const dx = p.x - CX, dy = p.y - CY;
      const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (customDragging.key === 'P') {
        // 全円周360°をシームレスに移動可能（A/Bの真上2°未満だけ回避）
        let pNext = Math.round(deg);
        if (Math.abs(normDeg180(pNext - inscribedState.aDeg)) < 2) pNext = inscribedState.aDeg + 3;
        if (Math.abs(normDeg180(pNext - inscribedState.bDeg)) < 2) pNext = inscribedState.bDeg - 3;
        inscribedState.pDeg = normDeg180(pNext);
      } else if (customDragging.key === 'A') {
        // 全円周360°を移動可能（中心角10°〜350°を維持）
        const span = normPos360(deg - inscribedState.bDeg);
        if (span >= 10 && span <= 350) {
          inscribedState.aDeg = Math.round(normDeg180(deg));
        }
        inscribedState.r = Math.round(clamp(Math.hypot(dx, dy) / UNIT, 2.5, 6.8) * 10) / 10;
      } else if (customDragging.key === 'B') {
        // 全円周360°を移動可能（中心角10°〜350°を維持）
        const span = normPos360(inscribedState.aDeg - deg);
        if (span >= 10 && span <= 350) {
          inscribedState.bDeg = Math.round(normDeg180(deg));
        }
        inscribedState.r = Math.round(clamp(Math.hypot(dx, dy) / UNIT, 2.5, 6.8) * 10) / 10;
      }
      syncDimensionUI();
      renderAll();
      return;
    }
    applyShapeDrag(customDragging, svgCoords(ev));
  });
  window.addEventListener('pointerup', () => { customDragging = null; });
  window.addEventListener('pointercancel', () => { customDragging = null; });

  // 5. AIカメラ
  function refreshApiKeyStatusUI() {
    const key = getSharedApiKey();
    if (key) {
      aiKeyStatus.textContent = '✅ APIキー設定済（撮影・PCはCtrl+Vで即解析）';
      aiKeyStatus.classList.add('ready');
    } else {
      aiKeyStatus.textContent = 'APIキー未設定（クリックして設定・説明を見る）';
      aiKeyStatus.classList.remove('ready');
    }
  }
  function syncAiSpeedUI() {
    document.querySelectorAll('.ai-speed-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.speed === state.aiSpeedMode));
  }
  refreshApiKeyStatusUI(); syncAiSpeedUI();

  document.querySelectorAll('.ai-speed-btn').forEach(btn => btn.addEventListener('click', () => {
    state.aiSpeedMode = btn.dataset.speed === 'accurate' ? 'accurate' : 'fast';
    SafeStorage.set('plane2d_ai_speed_mode', state.aiSpeedMode);
    syncAiSpeedUI(); sfx.tap();
  }));
  btnReanalyzeAccurate.addEventListener('click', () => { if (lastAiImageFile) { sfx.tap(); processAiImageFile(lastAiImageFile, 'accurate'); } });
  if (btnShowAiDebug) btnShowAiDebug.addEventListener('click', () => { alert(lastAiDebugText || 'まだAI解析を実行していません。'); });
  function openAiModal() { inputGeminiKey.value = getSharedApiKey(); syncAiSpeedUI(); aiModal.classList.remove('hidden'); }
  document.getElementById('btn-open-ai-header').addEventListener('click', () => { sfx.tap(); openAiModal(); });
  document.getElementById('btn-open-ai-panel').addEventListener('click', () => { sfx.tap(); openAiModal(); });
  document.getElementById('btn-close-ai-modal').addEventListener('click', () => { aiModal.classList.add('hidden'); if (aiPasteZoneWrap) aiPasteZoneWrap.classList.add('hidden'); sfx.tap(); });
  document.getElementById('btn-ai-save-only').addEventListener('click', () => { setSharedApiKey(inputGeminiKey.value); refreshApiKeyStatusUI(); aiModal.classList.add('hidden'); sfx.success(); });
  document.getElementById('btn-ai-clear-key').addEventListener('click', () => { inputGeminiKey.value = ''; setSharedApiKey(''); SafeStorage.remove('plane2d_ai_model_fast'); SafeStorage.remove('plane2d_ai_model_accurate'); refreshApiKeyStatusUI(); sfx.tap(); });
  document.getElementById('btn-ai-launch-camera').addEventListener('click', () => { setSharedApiKey(inputGeminiKey.value); refreshApiKeyStatusUI(); aiModal.classList.add('hidden'); sfx.tap(); inputAiCamera.click(); });
  const aiPasteZoneWrap = document.getElementById('ai-paste-zone-wrap');
  const aiPasteZone = document.getElementById('ai-paste-zone');

  function openPasteWaitBox() {
    if (!aiPasteZoneWrap || !aiPasteZone) return;
    aiPasteZoneWrap.classList.remove('hidden');
    aiPasteZone.innerHTML = '';
    setTimeout(() => { aiPasteZone.focus(); }, 30);
  }

  document.getElementById('btn-ai-paste-clipboard').addEventListener('click', () => {
    setSharedApiKey(inputGeminiKey.value);
    refreshApiKeyStatusUI();
    sfx.tap();
    openPasteWaitBox();
  });

  if (aiPasteZone) {
    aiPasteZone.addEventListener('paste', e => {
      const items = e.clipboardData && e.clipboardData.items;
      if (items) {
        for (let i = 0; i < items.length; i++) {
          if (items[i].type && items[i].type.startsWith('image/')) {
            const f = items[i].getAsFile();
            if (f) {
              e.preventDefault();
              e.stopPropagation();
              aiPasteZone.innerHTML = '';
              aiPasteZoneWrap.classList.add('hidden');
              aiModal.classList.add('hidden');
              processAiImageFile(f);
              return;
            }
          }
        }
      }
      // 画像以外が貼り付けられた場合は枠をクリアして案内
      e.preventDefault();
      aiPasteZone.innerHTML = '';
      alert('クリップボードの内容が画像ではありません。\n問題図をスクリーンショットコピーしてから Ctrl+V または Win+V で貼り付けてください。');
    });
    aiPasteZone.addEventListener('input', () => {
      // テキスト入力が残らないようにクリア
      if (aiPasteZone.textContent) aiPasteZone.innerHTML = '';
    });
  }

  function resizeImageFileToBase64(file, maxDim = 960, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onerror = () => reject(new Error('画像読み込みエラー'));
      r.onload = ev => {
        const img = new Image();
        img.onerror = () => reject(new Error('画像デコードエラー'));
        img.onload = () => {
          let w = img.width, h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
            else { w = Math.round((w * maxDim) / h); h = maxDim; }
          }
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          const dataUrl = c.toDataURL('image/jpeg', quality);
          resolve({ base64: dataUrl.split(',')[1], mimeType: 'image/jpeg', dataUrl });
        };
        img.src = ev.target.result;
      };
      r.readAsDataURL(file);
    });
  }

  const AI_SYSTEM_PROMPT = [
    'あなたは中学校数学の平面図形解析エンジンです。',
    '画像の問題文と平面図形を読み取り、2Dシミュレーターで再現するためのJSONのみを返してください。',
    '',
    '【重要：shapeType の選び方（全15種類・必ず最も近いものを選ぶ）】',
    '- "inscribed_angle": 円の中に中心Oと円周上の点A,B,Pがあり、OA・OB（中心角）やPA・PB（円周角）が結ばれている図。',
    '- "tri_angles": 三角形の辺が延長されて外角ができている図、または内角の和・外角の図。',
    '- "lines3_parallel": 横向き等の平行な2直線に1本の直線が交わっている図（平行マークや「ℓ∥m」の記載あり）。',
    '- "lines3": 平行ではない2直線に1本の直線が交わっている図。',
    '- "lines2": 2本の直線が1点で交わっている図（対頂角）。',
    '- "sector": おうぎ形（中心Oと2本の半径・弧のみ）。',
    '- "circle": 単純な円（円周角の点Pがないもの）。',
    '- "right_tri": 直角三角形（直角マークあり）。',
    '- "isosceles": 二等辺三角形。',
    '- "equilateral": 正三角形。',
    '- "triangle": 一般の三角形。',
    '- "square": 正方形。',
    '- "rect": 長方形。',
    '- "parallelogram": 平行四辺形。',
    '- "quad": 一般の四角形。',
    '',
    '【出力JSONスキーマ】',
    '{',
    '  "shapeType": "inscribed_angle" | "tri_angles" | "lines3_parallel" | "lines3" | "lines2" | "triangle" | "right_tri" | "isosceles" | "equilateral" | "quad" | "rect" | "square" | "parallelogram" | "circle" | "sector",',
    '  "dimensions": { "width": 8, "height": 6, "radius": 5, "angle": 120 },',
    '  "inscribed": { "aDeg": 135, "bDeg": 45, "pDeg": -90, "centerText": "80°", "inscText": "x" },',
    '  "lines": { "transDeg": 72, "topDeg": 0, "botDeg": 0 },',
    '  "innerLines": [ { "from": "点", "to": "点", "color": "#ef4444", "dashed": false } ],',
    '  "measurements": [ { "from": "点1", "to": "点2", "text": "例: 8 cm" } ],',
    '  "angles": [ { "p1": "点1", "vertex": "角の頂点", "p2": "点2", "text": "例: 90° または 60°" } ],',
    '  "summary": "日本語の短い説明"',
    '}',
    '',
    '【inscribed（円周角・中心角の座標ルール・非常に重要）】',
    '- shapeType が "inscribed_angle" のときは、必ず "inscribed" に点A, B, Pの円周上の角度（度数法）を入れること。',
    '- 角度の基準（時計回り・右が0°）: 右=0°, 右下=45°, 真下=90°, 左下=135°, 左=180°, 左上=-135°, 真上=-90°, 右上=-45°。',
    '- 例: 真上にP、左下にA、右下にBがある場合 → { "aDeg": 135, "bDeg": 45, "pDeg": -90 }。',
    '- 問題文や図に中心角・円周角が書かれていなくても、見た目の位置から正確に aDeg, bDeg, pDeg を推定すること。',
    '- 【ネタバレ厳禁】図に "x", "y", "a", "?" など求める角（未知数）が書かれている場合、絶対に計算して答え（例: 40°）を出さず、"centerText" や "inscText" にそのまま "x" 等を入れること。',
    '- 中心角に 80° と書かれていて円周角が x の場合: "centerText": "80°", "inscText": "x" とし、aDeg と bDeg の差も約80°（例: aDeg:130, bDeg:50）に合わせる。',
    '- 逆に円周角に 40° と書かれていて中心角が x の場合: "centerText": "x", "inscText": "40°" とし、aDeg と bDeg の差は約80°に合わせる。',
    '',
    '【標準記号ルール（必ずこの記号で指定）】',
    '- triangle / right_tri / tri_angles: 頂点 A, B, C（直角三角形は ∠B=90° に合わせる）',
    '- rect / parallelogram / square / quad: 左上 A, 左下 B, 右下 C, 右上 D',
    '- circle / inscribed_angle: 中心 O, 円周上の点 A, B（円周角は P）',
    '- sector: 中心 O, 弧の両端 A, B（中心角は dimensions.angle に数値のみ）',
    '- 辺XYの中点は "MID_XY"',
    '',
    '【長さ・角度の厳守ルール（省略禁止）】',
    '- 図や問題文に書かれた辺の長さ・半径・直径・高さ・中心角・角度・直角記号（⊥）は漏れなく dimensions / measurements / angles に入れる。'
  ].join('\n');

  function waitMs(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async function fetchAvailableModelsBrowser(apiKey, isFast) {
    const fallback = isFast
      ? ['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-2.5-flash']
      : ['gemini-pro-latest', 'gemini-flash-latest', 'gemini-2.5-pro'];
    try {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(apiKey));
      if (!res.ok) return fallback;
      const json = await res.json();
      const ex = /(embedding|imagen|veo|tts|audio|robotics|computer-use|aqa|gemma|learnlm|live)/i;
      const cands = ((json && json.models) || [])
        .filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && m.name && m.name.startsWith('models/gemini') && !ex.test(m.name))
        .map(m => m.name.replace(/^models\//, ''));
      if (!cands.length) return fallback;
      cands.sort((a, b) => {
        const sc = n => (/flash/i.test(n) ? (isFast ? 120 : 80) : 0) +
                        (isFast && /lite/i.test(n) ? 20 : 0) +
                        (!isFast && /pro/i.test(n) ? 130 : 0) +
                        (!/(preview|exp|thinking)/i.test(n) ? 30 : 0) +
                        (/latest/i.test(n) ? 15 : 0) +
                        (parseFloat(((n.match(/gemini-(\d+(?:\.\d+)?)/i) || [0, 0])[1]) || 0) * 15);
        return sc(b) - sc(a);
      });
      return cands.slice(0, 6);
    } catch (e) {
      return fallback;
    }
  }

  async function postGeminiBrowser(apiKey, model, base64, mimeType, disableThinking) {
    const genConfig = { temperature: 0.1, responseMimeType: 'application/json' };
    if (disableThinking) genConfig.thinkingConfig = { thinkingBudget: 0 };
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(apiKey), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: AI_SYSTEM_PROMPT }, { inline_data: { mime_type: mimeType, data: base64 } }] }], generationConfig: genConfig })
    });
    return { ok: res.ok, status: res.status, text: await res.text() };
  }

  async function callGeminiDirectBrowser(apiKey, base64, mimeType, speedMode) {
    const isFast = speedMode !== 'accurate';
    const cacheKey = isFast ? 'plane2d_ai_model_fast' : 'plane2d_ai_model_accurate';
    const cachedModel = SafeStorage.get(cacheKey, '').trim();
    const directModels = isFast
      ? ['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-2.5-flash']
      : ['gemini-pro-latest', 'gemini-flash-latest', 'gemini-2.5-pro'];

    const queue = [];
    if (cachedModel) queue.push(cachedModel);
    directModels.forEach(m => { if (!queue.includes(m)) queue.push(m); });

    const errors = [];
    const tryModels = async (list) => {
      for (const model of list) {
        let res = await postGeminiBrowser(apiKey, model, base64, mimeType, isFast);
        // 思考設定非対応の400エラーなら thinkingConfig なしで再試行
        if (isFast && res.status === 400 && /thinking/i.test(res.text)) {
          res = await postGeminiBrowser(apiKey, model, base64, mimeType, false);
        }
        // 一時過負荷(503)の場合は1.2秒待って1回だけリトライ
        if (res.status === 503) {
          await waitMs(1200);
          res = await postGeminiBrowser(apiKey, model, base64, mimeType, isFast);
          if (isFast && res.status === 400 && /thinking/i.test(res.text)) {
            res = await postGeminiBrowser(apiKey, model, base64, mimeType, false);
          }
        }
        if (res.ok) {
          const d = JSON.parse(res.text);
          const t = d && d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts && d.candidates[0].content.parts[0] && d.candidates[0].content.parts[0].text;
          if (t) {
            SafeStorage.set(cacheKey, model);
            lastAiDebugText = '【使用モデル】' + model + ' (' + (isFast ? '高速' : '高精度') + ')\n\n' + t;
            return t;
          }
        } else {
          if (model === cachedModel || res.status === 404) SafeStorage.remove(cacheKey);
          errors.push('[' + model + '] HTTP ' + res.status);
        }
      }
      return null;
    };

    let result = await tryModels(queue);
    if (result) return result;

    // 固定候補がすべて失敗（404/503等）した場合、APIから利用可能モデル一覧を動的取得して自動フォールバック
    const dynamicModels = (await fetchAvailableModelsBrowser(apiKey, isFast)).filter(m => !queue.includes(m));
    if (dynamicModels.length) {
      result = await tryModels(dynamicModels);
      if (result) return result;
    }

    throw new Error(errors.join('\n') || 'Gemini APIリクエストに失敗しました');
  }

  function callGeminiViaGasServer() {
    return Promise.reject(new Error('NO_API_KEY'));
  }

  function applyAiResult(parsed, elapsedSec, speedMode) {
    if (state.isDrawLocked) setDrawLockMode(false, false);
    const valid = [
      'triangle', 'right_tri', 'isosceles', 'equilateral', 'tri_angles',
      'quad', 'rect', 'square', 'parallelogram',
      'circle', 'sector', 'inscribed_angle',
      'lines2', 'lines3', 'lines3_parallel'
    ];
    let shape = valid.includes(parsed.shapeType) ? parsed.shapeType : 'triangle';

    // フォールバック判定（強化版）：AIが "circle" を返しても円周角の痕跡があれば自動補正
    if (shape === 'circle') {
      const hasInscribedObj = parsed.inscribed && typeof parsed.inscribed === 'object';
      const summaryHit = /円周角|中心角|弧|∠APB|∠AOB|∠P/.test(String(parsed.summary || ''));
      const linesHit = Array.isArray(parsed.innerLines) && (
        parsed.innerLines.length >= 3 ||
        parsed.innerLines.some(ln => /P/i.test(String(ln.from || '') + String(ln.to || '')))
      );
      const anglesHit = Array.isArray(parsed.angles) && parsed.angles.some(a =>
        /^[PO]$/i.test(String(a.vertex || '').trim())
      );
      if (hasInscribedObj || summaryHit || linesHit || anglesHit) {
        shape = 'inscribed_angle';
      }
    }

    document.querySelectorAll('.shape-btn').forEach(b => b.classList.toggle('active', b.dataset.shape === shape));

    const def = DEFAULT_DIMS[shape];
    const d = parsed.dimensions || {};
    state.dims = { w: def.w, h: def.h, extra: def.extra };

    if (shape === 'inscribed_angle') {
      const ins = parsed.inscribed || {};
      const rVal = Number(d.radius);
      const aVal = Number(ins.aDeg);
      const bVal = Number(ins.bDeg);
      const pVal = Number(ins.pDeg);

      // angles配列からも中心角(O)・円周角(P)の表記を補完取得
      const findAngText = (vKey) => {
        if (!Array.isArray(parsed.angles)) return '';
        const found = parsed.angles.find(a => String(a.vertex || '').trim().toUpperCase() === vKey);
        return found ? String(found.text || found.label || found.value || '').trim() : '';
      };
      const cTextRaw = String(ins.centerText || findAngText('O') || '').trim();
      const iTextRaw = String(ins.inscText || findAngText('P') || '').trim();

      const parseDegNum = (str) => {
        const m = String(str || '').match(/(\d+(?:\.\d+)?)/);
        return m ? parseFloat(m[1]) : null;
      };
      const isUnknownLabel = (str) => /[a-zA-Z?？]/.test(String(str || '')) && parseDegNum(str) === null;

      let aDeg = isFinite(aVal) ? normDeg180(Math.round(aVal)) : 135;
      let bDeg = isFinite(bVal) ? normDeg180(Math.round(bVal)) : 45;
      const pDeg = isFinite(pVal) ? normDeg180(Math.round(pVal)) : -90;

      // 既知の数値（例: 中心角80° または 円周角40°）があれば弧の開きを正確に合わせる
      const cNum = parseDegNum(cTextRaw);
      const iNum = parseDegNum(iTextRaw);
      const targetSpan = (cNum !== null && cNum >= 10 && cNum <= 350)
        ? cNum
        : ((iNum !== null && iNum >= 5 && iNum <= 175) ? iNum * 2 : null);
      if (targetSpan !== null) {
        const curArc = getOppositeArcForP(aDeg, bDeg, pDeg);
        const midDeg = normDeg180(curArc.startDeg + curArc.sweepDeg / 2);
        if (curArc.flipped) {
          aDeg = normDeg180(Math.round(midDeg - targetSpan / 2));
          bDeg = normDeg180(Math.round(midDeg + targetSpan / 2));
        } else {
          bDeg = normDeg180(Math.round(midDeg - targetSpan / 2));
          aDeg = normDeg180(Math.round(midDeg + targetSpan / 2));
        }
      }

      // 未知数（x, y, ? 等）または片側だけ数値がある場合は、もう片側を答え隠しにする
      let centerMask = null, inscMask = null;
      let centerRevealed = true, inscRevealed = true;
      if (isUnknownLabel(iTextRaw)) {
        inscMask = iTextRaw;
        inscRevealed = false;
      } else if (cNum !== null && iNum === null) {
        inscMask = '？';
        inscRevealed = false;
      }
      if (isUnknownLabel(cTextRaw)) {
        centerMask = cTextRaw;
        centerRevealed = false;
      } else if (iNum !== null && cNum === null) {
        centerMask = '？';
        centerRevealed = false;
      }

      inscribedState = {
        r: (isFinite(rVal) && rVal > 0) ? clamp(rVal, 2.5, 6.8) : 5.5,
        aDeg,
        bDeg,
        pDeg,
        centerMask,
        inscMask,
        centerRevealed,
        inscRevealed
      };
      if (Math.abs(normDeg180(inscribedState.aDeg - inscribedState.bDeg)) < 10) {
        inscribedState.aDeg = 135;
        inscribedState.bDeg = 45;
      }
    } else if (shape === 'lines2' || shape === 'lines3' || shape === 'lines3_parallel') {
      resetLineState(shape);
      const ln = parsed.lines || {};
      if (shape === 'lines2') {
        if (isFinite(Number(ln.transDeg))) lineStates.lines2.m.deg = clamp(Math.round(Number(ln.transDeg)), 10, 170);
        if (isFinite(Number(ln.topDeg))) lineStates.lines2.l.deg = clamp(Math.round(Number(ln.topDeg)), -80, 80);
      } else if (shape === 'lines3') {
        if (isFinite(Number(ln.transDeg))) lineStates.lines3.tr.deg = clamp(Math.round(Number(ln.transDeg)), 25, 155);
        if (isFinite(Number(ln.topDeg))) lineStates.lines3.top.deg = clamp(Math.round(Number(ln.topDeg)), -35, 35);
        if (isFinite(Number(ln.botDeg))) lineStates.lines3.bot.deg = clamp(Math.round(Number(ln.botDeg)), -35, 35);
      } else {
        if (isFinite(Number(ln.transDeg))) lineStates.lines3_parallel.tr.deg = clamp(Math.round(Number(ln.transDeg)), 25, 155);
      }
    } else if (shape === 'circle' || shape === 'sector') {
      if (Number(d.radius) > 0) state.dims.w = Math.min(7, Math.max(2, Number(d.radius)));
      if (shape === 'sector' && Number(d.angle) > 0) state.dims.extra = Math.min(330, Math.max(30, Number(d.angle)));
    } else {
      if (Number(d.width) > 0) state.dims.w = Math.min(16, Math.max(2, Number(d.width)));
      if (Number(d.height) > 0) state.dims.h = Math.min(12, Math.max(2, Number(d.height)));
    }

    const skipGenericInner = (shape === 'inscribed_angle' || shape === 'lines2' || shape === 'lines3' || shape === 'lines3_parallel');
    innerItems = (!skipGenericInner && Array.isArray(parsed.innerLines))
      ? parsed.innerLines.map(ln => ({ kind: 'line', pts: [ln.from, ln.to], color: ln.color || '#ef4444', dashed: Boolean(ln.dashed) }))
      : [];
    aiMeasurements = Array.isArray(parsed.measurements) ? parsed.measurements : [];
    aiAngles = Array.isArray(parsed.angles) ? parsed.angles : [];
    state.showAnnotations = true;
    document.getElementById('chk-annotations').checked = true;

    buildShapeGeometry(shape, true);
    const modeTag = speedMode === 'accurate' ? '🎯高精度' : '⚡高速';
    if (btnShowAiDebug) btnShowAiDebug.classList.remove('hidden');
    const meta = `(${elapsedSec}秒・${modeTag}・${shape}・長さ${aiMeasurements.length}/角度${aiAngles.length})`;
    guideBanner.textContent = parsed.summary ? `✨AI読取完了${meta}: ${parsed.summary}` : `✨AIによる2D化が完了しました${meta}！`;
    sfx.success();
  }

  async function processAiImageFile(file, overrideSpeedMode) {
    if (!file) return;
    if (state.isDrawLocked) setDrawLockMode(false, false);
    lastAiImageFile = file;
    btnReanalyzeAccurate.classList.remove('hidden');
    const speedMode = overrideSpeedMode || state.aiSpeedMode;
    const isFast = speedMode !== 'accurate';
    aiLoadingSub.textContent = isFast ? '⚡高速モードで素早く読み取っています' : '🎯高精度モードでじっくり読み取っています';
    aiLoadingOverlay.classList.remove('hidden');
    const t0 = performance.now();
    try {
      const { base64, mimeType, dataUrl } = await resizeImageFileToBase64(file, isFast ? 960 : 1280, isFast ? 0.82 : 0.88);
      arBgImage.src = dataUrl; arControls.classList.remove('hidden');
      state.arVisible = false; arBgLayer.classList.add('hidden');
      document.getElementById('btn-toggle-ar').textContent = '元写真を背景表示';

      const browserKey = getSharedApiKey();
      if (!browserKey) throw new Error('NO_API_KEY');
      const rawText = await callGeminiDirectBrowser(browserKey, base64, mimeType, speedMode);
      let cleaned = rawText.replace(/```(?:json)?/gi, '').trim();
      const sIdx = cleaned.indexOf('{'), eIdx = cleaned.lastIndexOf('}');
      if (sIdx !== -1 && eIdx > sIdx) cleaned = cleaned.slice(sIdx, eIdx + 1);
      applyAiResult(JSON.parse(cleaned), ((performance.now() - t0) / 1000).toFixed(1), speedMode);
    } catch (err) {
      sfx.error();
      const msg = String(err && err.message ? err.message : err);
      if (msg.includes('NO_API_KEY') || msg.includes('NO_GAS_API_KEY') || msg.includes('NO_GAS_ENV')) {
        alert('Gemini APIキーが未設定です。「✨ AIカメラ」画面にAPIキーを入力してください。');
        openAiModal();
      } else {
        alert('AI読み取り中にエラーが発生しました:\n' + msg);
      }
    } finally {
      aiLoadingOverlay.classList.add('hidden');
    }
  }

  inputAiCamera.addEventListener('change', e => { const f = e.target.files && e.target.files[0]; inputAiCamera.value = ''; if (f) processAiImageFile(f); });
  window.addEventListener('paste', e => {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const items = e.clipboardData && e.clipboardData.items; if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type && items[i].type.startsWith('image/')) {
        const f = items[i].getAsFile();
        if (f) { e.preventDefault(); aiModal.classList.add('hidden'); processAiImageFile(f); return; }
      }
    }
  });

  // 6. UIイベント
  document.querySelectorAll('.shape-btn').forEach(b => b.addEventListener('click', () => {
    if (state.isDrawLocked) setDrawLockMode(false, false);
    document.querySelectorAll('.shape-btn').forEach(x => x.classList.remove('active'));
    b.classList.add('active'); sfx.tap();
    state.dims = { ...DEFAULT_DIMS[b.dataset.shape] };
    buildShapeGeometry(b.dataset.shape, false);
  }));

  const onDimInput = () => {
    if (state.isDrawLocked) setDrawLockMode(false, false);
    const wv = parseFloat(sliderDimW.value) || 0;
    const hv = parseFloat(sliderDimH.value) || 0;
    const ev = parseFloat(sliderDimExtra.value) || 0;
    state.dims.w = wv;
    state.dims.h = hv;
    state.dims.extra = ev;
    if (state.shapeType === 'lines2') {
      lineStates.lines2.m.deg = wv;
      lineStates.lines2.l.deg = hv;
      lineStates.lines2.l.len = ev;
      lineStates.lines2.m.len = ev;
    } else if (state.shapeType === 'lines3') {
      lineStates.lines3.tr.deg = wv;
      lineStates.lines3.top.deg = hv;
      lineStates.lines3.bot.deg = ev;
    } else if (state.shapeType === 'lines3_parallel') {
      lineStates.lines3_parallel.tr.deg = wv;
      lineStates.lines3_parallel.top.len = hv;
      lineStates.lines3_parallel.bot.len = hv;
      lineStates.lines3_parallel.tr.len = ev;
    }
    if (state.shapeType === 'inscribed_angle') {
      inscribedState.r = clamp(wv, 2.5, 6.8);
      const half = clamp(hv, 20, 340) / 2;
      inscribedState.aDeg = normDeg180(90 + half);
      inscribedState.bDeg = normDeg180(90 - half);
      inscribedState.pDeg = normDeg180(clamp(ev, -180, 180));
      syncDimensionUI();
      renderAll();
      return;
    }
    buildShapeGeometry(state.shapeType, true);
  };
  sliderDimW.addEventListener('input', onDimInput);
  sliderDimH.addEventListener('input', onDimInput);
  sliderDimExtra.addEventListener('input', onDimInput);
  document.getElementById('btn-reset-dims').addEventListener('click', () => {
    state.dims = { ...DEFAULT_DIMS[state.shapeType] };
    resetLineState(state.shapeType);
    buildShapeGeometry(state.shapeType, true); sfx.tap();
  });

  document.getElementById('chk-labels').addEventListener('change', e => { state.showLabels = e.target.checked; sfx.tap(); renderAll(); });
  document.getElementById('chk-annotations').addEventListener('change', e => { state.showAnnotations = e.target.checked; sfx.tap(); renderAll(); });
  document.getElementById('chk-grid').addEventListener('change', e => { state.showGrid = e.target.checked; sfx.tap(); renderAll(); });
  document.getElementById('chk-auto-measure').addEventListener('change', e => { state.autoMeasure = e.target.checked; sfx.tap(); renderAll(); });
  document.getElementById('chk-area-hint').addEventListener('change', e => { state.showAreaHint = e.target.checked; sfx.tap(); renderAll(); });

  document.querySelectorAll('.tool-btn').forEach(b => b.addEventListener('click', () => {
    if (state.isDrawLocked) setDrawLockMode(false, false);
    document.querySelectorAll('.tool-btn').forEach(x => x.classList.remove('active'));
    b.classList.add('active'); state.toolMode = b.dataset.tool; selectedSnap = []; sfx.tap();
    ['move', 'inner', 'mark', 'area'].forEach(k => document.getElementById('subpanel-' + k).classList.toggle('hidden', state.toolMode !== k));
    statusPill.textContent = TOOL_STATUS_MAP[state.toolMode][0];
    guideBanner.textContent = TOOL_STATUS_MAP[state.toolMode][1];
    renderAll();
  }));

  document.querySelectorAll('.inner-mode-btn').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.inner-mode-btn').forEach(x => x.classList.remove('active'));
    b.classList.add('active'); state.innerSubMode = b.dataset.inner; selectedSnap = []; sfx.tap(); renderAll();
  }));
  document.querySelectorAll('.swatch-btn').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.swatch-btn').forEach(x => x.classList.remove('active'));
    b.classList.add('active'); state.innerColor = b.dataset.color; sfx.tap();
  }));
  document.getElementById('btn-line-style').addEventListener('click', e => {
    state.innerDashed = !state.innerDashed;
    e.target.textContent = state.innerDashed ? '線: 破線' : '線: 実線';
    sfx.tap();
  });
  document.getElementById('btn-undo-inner').addEventListener('click', () => { if (innerItems.length) { innerItems.pop(); sfx.tap(); renderAll(); } });
  document.getElementById('btn-clear-inner').addEventListener('click', () => { innerItems = []; sfx.tap(); renderAll(); });

  document.querySelectorAll('.mark-mode-btn').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.mark-mode-btn').forEach(x => x.classList.remove('active'));
    b.classList.add('active'); state.markMode = b.dataset.mark; sfx.tap();
  }));
  document.getElementById('btn-clear-marks').addEventListener('click', () => { edges.forEach(e => { e.colorIdx = 0; e.mark = 'none'; }); sfx.tap(); renderAll(); });
  document.getElementById('btn-clear-annotations').addEventListener('click', () => { aiMeasurements = []; aiAngles = []; sfx.tap(); renderAll(); });

  document.getElementById('btn-reset-view').addEventListener('click', () => {
    if (state.isDrawLocked) setDrawLockMode(false, false);
    state.dims = { ...DEFAULT_DIMS[state.shapeType] };
    buildShapeGeometry(state.shapeType, false); sfx.tap();
  });
  btnSound.textContent = sfx.enabled ? '🔊' : '🔇';
  btnSound.addEventListener('click', () => { sfx.enabled = !sfx.enabled; SafeStorage.set('plane2d_sound', sfx.enabled ? '1' : '0'); btnSound.textContent = sfx.enabled ? '🔊' : '🔇'; if (sfx.enabled) sfx.tap(); });

  // ARトレース
  let arT = { scale: 1, x: 0, y: 0 };
  const updAr = () => { arBgImage.style.transform = `translate(${arT.x}px, ${arT.y}px) scale(${arT.scale})`; };
  inputCamera.addEventListener('change', e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    if (state.isDrawLocked) setDrawLockMode(false, false);
    const r = new FileReader();
    r.onload = ev => { arBgImage.src = ev.target.result; arBgLayer.classList.remove('hidden'); arControls.classList.remove('hidden'); state.arVisible = true; document.getElementById('btn-toggle-ar').textContent = '写真を隠す'; sfx.success(); };
    r.readAsDataURL(f);
  });
  document.getElementById('btn-toggle-ar').addEventListener('click', () => { state.arVisible = !state.arVisible; arBgLayer.classList.toggle('hidden', !state.arVisible); document.getElementById('btn-toggle-ar').textContent = state.arVisible ? '写真を隠す' : '写真を再表示'; sfx.tap(); });
  document.getElementById('btn-remove-ar').addEventListener('click', () => { arBgImage.src = ''; arBgLayer.classList.add('hidden'); arControls.classList.add('hidden'); inputCamera.value = ''; sfx.tap(); });
  document.getElementById('slider-ar-opacity').addEventListener('input', e => { arBgImage.style.opacity = Number(e.target.value) / 100; document.getElementById('val-ar-opacity').textContent = `${e.target.value}%`; });
  document.getElementById('slider-ar-scale').addEventListener('input', e => { arT.scale = Number(e.target.value) / 100; document.getElementById('val-ar-scale').textContent = `${e.target.value}%`; updAr(); });
  document.getElementById('slider-ar-x').addEventListener('input', e => { arT.x = Number(e.target.value); updAr(); });
  document.getElementById('slider-ar-y').addEventListener('input', e => { arT.y = Number(e.target.value); updAr(); });
  document.getElementById('btn-ar-center').addEventListener('click', () => {
    arT = { scale: 1, x: 0, y: 0 }; document.getElementById('slider-ar-scale').value = 100; document.getElementById('val-ar-scale').textContent = '100%';
    document.getElementById('slider-ar-x').value = 0; document.getElementById('slider-ar-y').value = 0; updAr(); sfx.tap();
  });

  window.addEventListener('resize', () => { if (state.isDrawLocked) resizeDrawCanvas(); });

  buildShapeGeometry('triangle', false);
})();
