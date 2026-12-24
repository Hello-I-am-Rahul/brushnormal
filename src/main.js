// BrushNormal — Main Application Controller
import { extractBuffers, processPainterlyTextures, applyManualStroke } from './engine/painter.js';
import { generateSampleTextures } from './engine/samples.js';
import { Preview3D } from './engine/preview3d.js';

const PRESETS = {
  oil: {
    brushType: 'oil',
    facetStrength: 45,
    brushSize: 42,
    strokeDensity: 65,
    flowStrength: 85,
    normalJitter: 18,
    colorJitter: 28,
    bristleRelief: 32,
    edgeBleed: 35,
    detailProtect: 55,
  },
  impasto: {
    brushType: 'impasto',
    facetStrength: 60,
    brushSize: 54,
    strokeDensity: 75,
    flowStrength: 78,
    normalJitter: 26,
    colorJitter: 36,
    bristleRelief: 72,
    edgeBleed: 50,
    detailProtect: 45,
  },
  gouache: {
    brushType: 'gouache',
    facetStrength: 72,
    brushSize: 38,
    strokeDensity: 58,
    flowStrength: 70,
    normalJitter: 12,
    colorJitter: 20,
    bristleRelief: 10,
    edgeBleed: 22,
    detailProtect: 65,
  },
  dry: {
    brushType: 'dry',
    facetStrength: 35,
    brushSize: 46,
    strokeDensity: 82,
    flowStrength: 92,
    normalJitter: 22,
    colorJitter: 34,
    bristleRelief: 44,
    edgeBleed: 42,
    detailProtect: 50,
  },
  subtle: {
    brushType: 'oil',
    facetStrength: 28,
    brushSize: 22,
    strokeDensity: 50,
    flowStrength: 88,
    normalJitter: 10,
    colorJitter: 14,
    bristleRelief: 18,
    edgeBleed: 15,
    detailProtect: 80,
  },
  chunky: {
    brushType: 'impasto',
    facetStrength: 85,
    brushSize: 72,
    strokeDensity: 68,
    flowStrength: 62,
    normalJitter: 32,
    colorJitter: 40,
    bristleRelief: 55,
    edgeBleed: 62,
    detailProtect: 25,
  },
};

const MAX_PREVIEW_DIM = 768;

const state = {
  view: 'normal', // 'normal' | 'color' | '3d'
  compare: 'split', // 'split' | 'side' | 'after'
  mode: 'auto', // 'auto' | 'manual'
  space: 'object', // 'object' | 'tangent'
  splitRatio: 0.5,
  zoom: 1,
  panX: 0,
  panY: 0,
  autoFit: true,
  seed: 42,
  settings: { ...PRESETS.oil, marginPad: 4 },
  manual: {
    radius: 20,
    opacity: 85,
    pickNormal: [0, 0, 1],
    pickColor: [0.85, 0.78, 0.65],
    lastX: null,
    lastY: null,
    painting: false,
  },
  undoStack: [],
  redoStack: [],
  // Source full-res canvases
  fullNormalCanvas: null,
  fullColorCanvas: null,
  normalName: 'Ceramic Vase sample',
  colorName: 'Ceramic Vase sample',
  // Working preview canvases & buffers
  origNormalCanvas: null,
  origColorCanvas: null,
  paintedNormalCanvas: null,
  paintedColorCanvas: null,
  sourceBuffers: null,
  paintedState: null,
  stats: { strokes: 0, elapsedMs: 0 },
};

// DOM references
const el = {
  compareCanvas: document.getElementById('compare-canvas'),
  canvasWell: document.getElementById('canvas-well'),
  splitHandle: document.getElementById('split-handle'),
  labelBefore: document.getElementById('label-before'),
  labelAfter: document.getElementById('label-after'),
  processingPill: document.getElementById('processing-pill'),
  stage2d: document.getElementById('stage-2d'),
  stage3d: document.getElementById('stage-3d'),
  preview3dContainer: document.getElementById('preview3d-container'),

  normalDropzone: document.getElementById('normal-dropzone'),
  normalFile: document.getElementById('normal-file'),
  normalThumb: document.getElementById('normal-thumb'),
  normalMeta: document.getElementById('normal-meta'),

  colorDropzone: document.getElementById('color-dropzone'),
  colorFile: document.getElementById('color-file'),
  colorThumb: document.getElementById('color-thumb'),
  colorMeta: document.getElementById('color-meta'),
  clearColorBtn: document.getElementById('clear-color-btn'),
  swapTexturesBtn: document.getElementById('swap-textures-btn'),
  swapWarning: document.getElementById('swap-warning'),
  swapWarningText: document.getElementById('swap-warning-text'),
  swapWarningBtn: document.getElementById('swap-warning-btn'),

  sampleSelect: document.getElementById('sample-select'),
  brushType: document.getElementById('brush-type'),
  shuffleSeedBtn: document.getElementById('shuffle-seed-btn'),

  manualPanel: document.getElementById('manual-panel'),
  pickNormalSwatch: document.getElementById('pick-normal-swatch'),
  pickColorSwatch: document.getElementById('pick-color-swatch'),
  manualRadius: document.getElementById('manual-radius'),
  manualOpacity: document.getElementById('manual-opacity'),
  undoBtn: document.getElementById('undo-btn'),
  redoBtn: document.getElementById('redo-btn'),

  zoomReadout: document.getElementById('zoom-readout'),
  zoomInBtn: document.getElementById('zoom-in-btn'),
  zoomOutBtn: document.getElementById('zoom-out-btn'),
  zoomFitBtn: document.getElementById('zoom-fit-btn'),

  modelFile: document.getElementById('model-file'),
  customMeshBtn: document.getElementById('custom-mesh-btn'),
  lightAzimuth: document.getElementById('light-azimuth'),
  lightElevation: document.getElementById('light-elevation'),
  normalStrength: document.getElementById('normal-strength'),
  resetCamBtn: document.getElementById('reset-cam-btn'),

  statRes: document.getElementById('stat-res'),
  statSpace: document.getElementById('stat-space'),
  statStrokes: document.getElementById('stat-strokes'),
  statTime: document.getElementById('stat-time'),
  statMsg: document.getElementById('stat-msg'),

  exportDialog: document.getElementById('export-dialog'),
  blenderDialog: document.getElementById('blender-dialog'),
  exportNormalPreview: document.getElementById('export-normal-preview'),
  exportColorPreview: document.getElementById('export-color-preview'),
  exportColorCard: document.getElementById('export-color-card'),
  exportNormalNote: document.getElementById('export-normal-note'),
  exportFullRes: document.getElementById('export-full-res'),
  dlNormalBtn: document.getElementById('dl-normal-btn'),
  dlColorBtn: document.getElementById('dl-color-btn'),
  dlBothBtn: document.getElementById('dl-both-btn'),

  blenderSpaceLabel: document.getElementById('blender-space-label'),
  blenderScriptCode: document.getElementById('blender-script-code'),
  copyScriptBtn: document.getElementById('copy-script-btn'),
};

const ctx = el.compareCanvas.getContext('2d');
const preview3d = new Preview3D(el.preview3dContainer);

// Slider value syncing helper (from Modern Web Guidance slider spec)
function syncSlider(input) {
  input.style.setProperty('--attr-min', input.min || 0);
  input.style.setProperty('--attr-max', input.max || 100);
  input.style.setProperty('--control-value', input.value);
}

function initSliders() {
  document.querySelectorAll('input[type="range"]').forEach((slider) => {
    syncSlider(slider);
    slider.addEventListener('input', () => syncSlider(slider));
  });
}

// Progressive fallbacks for native <dialog> closedby & Invoker Commands
function initDialogFallbacks() {
  if (!('commandForElement' in HTMLButtonElement.prototype)) {
    document.querySelectorAll('button[command="show-modal"][commandfor]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dlg = document.getElementById(btn.getAttribute('commandfor'));
        if (dlg && typeof dlg.showModal === 'function') dlg.showModal();
      });
    });
  }

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, dialog)) dialog.close();
      });
    });
  }
}

function setStatus(msg) {
  el.statMsg.textContent = msg;
}

function makeCanvasFromImageData(imgData) {
  const c = document.createElement('canvas');
  c.width = imgData.width;
  c.height = imgData.height;
  c.getContext('2d').putImageData(imgData, 0, 0);
  return c;
}

function resizeCanvas(src, maxDim) {
  const w = src.width;
  const h = src.height;
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const nw = Math.max(1, Math.round(w * scale));
  const nh = Math.max(1, Math.round(h * scale));
  const c = document.createElement('canvas');
  c.width = nw;
  c.height = nh;
  const cctx = c.getContext('2d');
  cctx.imageSmoothingEnabled = true;
  cctx.imageSmoothingQuality = 'high';
  cctx.drawImage(src, 0, 0, nw, nh);
  return c;
}

function fitToSize(src, w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d').drawImage(src, 0, 0, w, h);
  return c;
}

function drawThumb(target, src) {
  const tctx = target.getContext('2d');
  tctx.clearRect(0, 0, target.width, target.height);
  if (!src) {
    tctx.fillStyle = '#13151a';
    tctx.fillRect(0, 0, target.width, target.height);
    tctx.strokeStyle = '#343946';
    tctx.lineWidth = 1.5;
    tctx.beginPath();
    tctx.moveTo(8, target.height - 8);
    tctx.lineTo(target.width - 8, 8);
    tctx.stroke();
    return;
  }
  tctx.drawImage(src, 0, 0, target.width, target.height);
}

function checkTextureSlots() {
  const nName = (state.normalName || '').toLowerCase();
  const cName = (state.colorName || '').toLowerCase();
  const colorHasNormalWord = state.fullColorCanvas && /(normal|norm|objspace|objectspace|_n\.|_nrm)/.test(cName);
  const normalHasColorWord = /(albedo|basecolor|base_color|diffuse|color|_c\.|_col)/.test(nName);

  // Quick statistical check: real normal maps cluster tightly around unit vector length ~1.0
  const looksNormal = (canvas) => {
    if (!canvas) return false;
    const s = 32;
    const tmp = document.createElement('canvas');
    tmp.width = s;
    tmp.height = s;
    const tctx = tmp.getContext('2d');
    tctx.drawImage(canvas, 0, 0, s, s);
    const d = tctx.getImageData(0, 0, s, s).data;
    let valid = 0;
    let nearUnit = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 32) continue;
      valid++;
      const nx = (d[i] / 255) * 2 - 1;
      const ny = (d[i + 1] / 255) * 2 - 1;
      const nz = (d[i + 2] / 255) * 2 - 1;
      const len = Math.hypot(nx, ny, nz);
      if (Math.abs(len - 1) < 0.16) nearUnit++;
    }
    return valid > 20 && nearUnit / valid > 0.78;
  };

  let msg = '';
  if (colorHasNormalWord || (state.fullColorCanvas && looksNormal(state.fullColorCanvas) && !looksNormal(state.fullNormalCanvas))) {
    msg = `${state.colorName} looks like a Normal Map in the Base Color slot.`;
  } else if (normalHasColorWord && state.fullColorCanvas) {
    msg = `${state.normalName} looks like a Base Color texture in the Normal Map slot.`;
  }

  if (msg) {
    el.swapWarningText.textContent = msg;
    el.swapWarning.hidden = false;
  } else {
    el.swapWarning.hidden = true;
  }
}

function swapNormalAndColor() {
  if (!state.fullColorCanvas) {
    setStatus('Upload both a Normal map and Base color texture before swapping');
    return;
  }
  const tmpC = state.fullNormalCanvas;
  state.fullNormalCanvas = state.fullColorCanvas;
  state.fullColorCanvas = tmpC;

  const tmpN = state.normalName;
  state.normalName = state.colorName;
  state.colorName = tmpN;

  state.autoFit = true;
  updateThumbnails();
  updateBlenderDocs();
  rebuildSourceBuffers();
  checkTextureSlots();
  setStatus('Swapped Normal map and Base color slots');
  scheduleProcess(10);
}

function updateThumbnails() {
  drawThumb(el.normalThumb, state.fullNormalCanvas);
  drawThumb(el.colorThumb, state.fullColorCanvas);
  el.normalMeta.textContent = state.normalName;
  el.colorMeta.textContent = state.fullColorCanvas ? state.colorName : 'None loaded';
  el.clearColorBtn.hidden = !state.fullColorCanvas;
}

function updateSwatches() {
  const [nx, ny, nz] = state.manual.pickNormal;
  el.pickNormalSwatch.style.background = `rgb(${Math.round((nx * 0.5 + 0.5) * 255)}, ${Math.round((ny * 0.5 + 0.5) * 255)}, ${Math.round((nz * 0.5 + 0.5) * 255)})`;
  const [cr, cg, cb] = state.manual.pickColor;
  el.pickColorSwatch.style.background = `rgb(${Math.round(cr * 255)}, ${Math.round(cg * 255)}, ${Math.round(cb * 255)})`;
}

function updateBlenderDocs() {
  const isObj = state.space === 'object';
  const spaceName = isObj ? 'Object Space' : 'Tangent Space';
  const blenderSpace = isObj ? 'OBJECT' : 'TANGENT';
  el.statSpace.textContent = spaceName;
  el.blenderSpaceLabel.textContent = spaceName;
  el.exportNormalNote.textContent = `Non-Color · ${spaceName}`;

  const colorSnippet = state.fullColorCanvas
    ? `
# Base Color (sRGB)
col_tex = nodes.new('ShaderNodeTexImage')
col_tex.image = bpy.data.images.load(color_path)
col_tex.image.colorspace_settings.name = 'sRGB'
links.new(col_tex.outputs['Color'], bsdf.inputs['Base Color'])`
    : '';

  el.blenderScriptCode.textContent = `import bpy

obj = bpy.context.active_object
mat = bpy.data.materials.new("Painterly_Material")
mat.use_nodes = True
nodes = mat.node_tree.nodes
links = mat.node_tree.links
bsdf = nodes.get("Principled BSDF")

normal_path = r"C:/path/to/painted_normal.png"
color_path = r"C:/path/to/painted_color.png"

# Painterly Normal Map (Non-Color)
n_tex = nodes.new('ShaderNodeTexImage')
n_tex.image = bpy.data.images.load(normal_path)
n_tex.image.colorspace_settings.name = 'Non-Color'

n_map = nodes.new('ShaderNodeNormalMap')
n_map.space = '${blenderSpace}'
n_map.inputs['Strength'].default_value = 1.0

links.new(n_tex.outputs['Color'], n_map.inputs['Color'])
links.new(n_map.outputs['Normal'], bsdf.inputs['Normal'])${colorSnippet}

if obj.data.materials:
    obj.data.materials[0] = mat
else:
    obj.data.materials.append(mat)`;
}

function rebuildSourceBuffers() {
  if (!state.fullNormalCanvas) return;
  state.origNormalCanvas = resizeCanvas(state.fullNormalCanvas, MAX_PREVIEW_DIM);
  const w = state.origNormalCanvas.width;
  const h = state.origNormalCanvas.height;

  const nData = state.origNormalCanvas.getContext('2d').getImageData(0, 0, w, h);
  let cData = null;
  if (state.fullColorCanvas) {
    state.origColorCanvas = fitToSize(state.fullColorCanvas, w, h);
    cData = state.origColorCanvas.getContext('2d').getImageData(0, 0, w, h);
  } else {
    state.origColorCanvas = null;
  }

  state.sourceBuffers = extractBuffers(nData, cData);
  el.statRes.textContent = `${state.fullNormalCanvas.width} × ${state.fullNormalCanvas.height} px`;
}

let runTimer = 0;
function scheduleProcess(delay = 45) {
  clearTimeout(runTimer);
  el.processingPill.hidden = false;
  runTimer = setTimeout(() => {
    requestAnimationFrame(() => runPainterlyPass());
  }, delay);
}

function runPainterlyPass() {
  if (!state.sourceBuffers) return;
  const result = processPainterlyTextures(state.sourceBuffers, {
    ...state.settings,
    space: state.space,
    seed: state.seed,
  });

  state.paintedState = {
    w: result.w,
    h: result.h,
    normals: result.normals,
    colors: result.colors,
    mask: result.mask,
  };
  state.paintedNormalCanvas = makeCanvasFromImageData(result.normalImageData);
  state.paintedColorCanvas = result.colorImageData
    ? makeCanvasFromImageData(result.colorImageData)
    : null;

  state.stats = result.stats;
  state.undoStack = [];
  state.redoStack = [];
  updateUndoButtons();

  // Initialize default manual picker to center pixel
  const mid = Math.floor((result.h / 2) * result.w + result.w / 2) * 3;
  state.manual.pickNormal = [result.normals[mid], result.normals[mid + 1], result.normals[mid + 2]];
  if (result.colors) {
    state.manual.pickColor = [result.colors[mid], result.colors[mid + 1], result.colors[mid + 2]];
  }
  updateSwatches();

  el.statStrokes.textContent = `${result.stats.strokes.toLocaleString()} strokes`;
  el.statTime.textContent = `${result.stats.elapsedMs} ms`;
  el.processingPill.hidden = true;
  setStatus('Ready');

  syncPreview3D();
  render2D();
}

function syncPreview3D() {
  preview3d.setSpace(state.space);
  preview3d.updateTextures({
    origNormalCanvas: state.origNormalCanvas,
    origColorCanvas: state.origColorCanvas,
    paintedNormalCanvas: state.paintedNormalCanvas,
    paintedColorCanvas: state.paintedColorCanvas,
  });
}

function updateUndoButtons() {
  el.undoBtn.disabled = state.undoStack.length === 0;
  el.redoBtn.disabled = state.redoStack.length === 0;
}

function pushUndoSnapshot() {
  if (!state.paintedState) return;
  const snap = {
    normals: new Float32Array(state.paintedState.normals),
    colors: state.paintedState.colors ? new Float32Array(state.paintedState.colors) : null,
  };
  state.undoStack.push(snap);
  if (state.undoStack.length > 20) state.undoStack.shift();
  state.redoStack = [];
  updateUndoButtons();
}

function restoreSnapshot(snap) {
  state.paintedState.normals.set(snap.normals);
  if (state.paintedState.colors && snap.colors) {
    state.paintedState.colors.set(snap.colors);
  }
  const { w, h, normals, colors, mask } = state.paintedState;
  const nImg = new ImageData(w, h);
  const cImg = colors ? new ImageData(w, h) : null;
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    nImg.data[p] = Math.round((normals[i * 3] * 0.5 + 0.5) * 255);
    nImg.data[p + 1] = Math.round((normals[i * 3 + 1] * 0.5 + 0.5) * 255);
    nImg.data[p + 2] = Math.round((normals[i * 3 + 2] * 0.5 + 0.5) * 255);
    nImg.data[p + 3] = mask[i] ? 255 : 0;
    if (cImg && colors) {
      cImg.data[p] = Math.round(colors[i * 3] * 255);
      cImg.data[p + 1] = Math.round(colors[i * 3 + 1] * 255);
      cImg.data[p + 2] = Math.round(colors[i * 3 + 2] * 255);
      cImg.data[p + 3] = mask[i] ? 255 : 0;
    }
  }
  state.paintedNormalCanvas = makeCanvasFromImageData(nImg);
  state.paintedColorCanvas = cImg ? makeCanvasFromImageData(cImg) : null;
  syncPreview3D();
  render2D();
}

// 2D Viewport rendering (Split / Side-by-side / Painted Only)
function getActivePair() {
  if (state.view === 'color' && state.origColorCanvas && state.paintedColorCanvas) {
    return { before: state.origColorCanvas, after: state.paintedColorCanvas };
  }
  return { before: state.origNormalCanvas, after: state.paintedNormalCanvas };
}

function computeFitZoom(cw, ch, imgW, imgH) {
  const pad = 42;
  const totalW = state.compare === 'side' ? imgW * 2 + 16 : imgW;
  return Math.max(0.1, Math.min(4, Math.min((cw - pad) / totalW, (ch - pad) / imgH)));
}

function getDrawRect(cw, ch, imgW, imgH) {
  if (state.autoFit) {
    state.zoom = computeFitZoom(cw, ch, imgW, imgH);
    state.panX = 0;
    state.panY = 0;
  }
  const dw = imgW * state.zoom;
  const dh = imgH * state.zoom;
  const x = (cw - dw) * 0.5 + state.panX;
  const y = (ch - dh) * 0.5 + state.panY;
  return { x, y, w: dw, h: dh };
}

function render2D() {
  if (state.view === '3d') return;
  const { before, after } = getActivePair();
  if (!before || !after) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = el.canvasWell.clientWidth || 1;
  const ch = el.canvasWell.clientHeight || 1;
  if (el.compareCanvas.width !== Math.round(cw * dpr) || el.compareCanvas.height !== Math.round(ch * dpr)) {
    el.compareCanvas.width = Math.round(cw * dpr);
    el.compareCanvas.height = Math.round(ch * dpr);
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);

  const imgW = before.width;
  const imgH = before.height;

  ctx.imageSmoothingEnabled = state.zoom < 1.5;

  if (state.compare === 'side') {
    if (state.autoFit) {
      state.zoom = computeFitZoom(cw, ch, imgW, imgH);
      state.panX = 0;
      state.panY = 0;
    }
    const dw = imgW * state.zoom;
    const dh = imgH * state.zoom;
    const gap = 14;
    const startX = (cw - (dw * 2 + gap)) * 0.5 + state.panX;
    const y = (ch - dh) * 0.5 + state.panY;

    ctx.drawImage(before, startX, y, dw, dh);
    ctx.drawImage(after, startX + dw + gap, y, dw, dh);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.strokeRect(startX, y, dw, dh);
    ctx.strokeRect(startX + dw + gap, y, dw, dh);

    el.splitHandle.hidden = true;
    el.labelBefore.hidden = false;
    el.labelAfter.hidden = false;
  } else if (state.compare === 'after') {
    const r = getDrawRect(cw, ch, imgW, imgH);
    ctx.drawImage(after, r.x, r.y, r.w, r.h);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.strokeRect(r.x, r.y, r.w, r.h);

    el.splitHandle.hidden = true;
    el.labelBefore.hidden = true;
    el.labelAfter.hidden = false;
  } else {
    // Split compare
    const r = getDrawRect(cw, ch, imgW, imgH);
    const splitX = Math.max(0, Math.min(cw, cw * state.splitRatio));

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, ch);
    ctx.clip();
    ctx.drawImage(before, r.x, r.y, r.w, r.h);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, cw - splitX, ch);
    ctx.clip();
    ctx.drawImage(after, r.x, r.y, r.w, r.h);
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.strokeRect(r.x, r.y, r.w, r.h);

    el.splitHandle.hidden = false;
    el.splitHandle.style.left = `${state.splitRatio * 100}%`;
    el.labelBefore.hidden = false;
    el.labelAfter.hidden = false;
  }

  el.zoomReadout.textContent = `${Math.round(state.zoom * 100)}%`;

  // Empty color map helper notice
  if (state.view === 'color' && !state.fullColorCanvas) {
    el.labelBefore.hidden = true;
    el.labelAfter.hidden = true;
    setStatus('Upload a Base Color texture to edit colors (showing Normal map)');
  }
}

// Screen coords -> texture coords helper for Manual Brush
function screenToTexCoords(clientX, clientY) {
  const { before } = getActivePair();
  if (!before) return null;
  const rect = el.compareCanvas.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  const cw = rect.width;
  const ch = rect.height;
  const imgW = before.width;
  const imgH = before.height;

  if (state.compare === 'side') {
    const dw = imgW * state.zoom;
    const dh = imgH * state.zoom;
    const gap = 14;
    const rightX = (cw - (dw * 2 + gap)) * 0.5 + state.panX + dw + gap;
    const y = (ch - dh) * 0.5 + state.panY;
    const tx = (sx - rightX) / state.zoom;
    const ty = (sy - y) / state.zoom;
    if (tx < 0 || ty < 0 || tx >= imgW || ty >= imgH) return null;
    return { x: tx, y: ty };
  }
  const r = getDrawRect(cw, ch, imgW, imgH);
  const tx = (sx - r.x) / state.zoom;
  const ty = (sy - r.y) / state.zoom;
  if (tx < 0 || ty < 0 || tx >= imgW || ty >= imgH) return null;
  return { x: tx, y: ty };
}

function pickAtTex(x, y) {
  if (!state.paintedState) return;
  const ix = Math.max(0, Math.min(state.paintedState.w - 1, Math.round(x)));
  const iy = Math.max(0, Math.min(state.paintedState.h - 1, Math.round(y)));
  const p3 = (iy * state.paintedState.w + ix) * 3;
  state.manual.pickNormal = [
    state.paintedState.normals[p3],
    state.paintedState.normals[p3 + 1],
    state.paintedState.normals[p3 + 2],
  ];
  if (state.paintedState.colors) {
    state.manual.pickColor = [
      state.paintedState.colors[p3],
      state.paintedState.colors[p3 + 1],
      state.paintedState.colors[p3 + 2],
    ];
  }
  updateSwatches();
}

// File upload loading
function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      resolve(c);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not read ${file.name}. Use a PNG, JPG, or WebP image.`));
    };
    img.src = url;
  });
}

function bindDropzone(zone, input, onFile) {
  zone.addEventListener('click', (e) => {
    if (e.target.closest('.icon-clear')) return;
    input.click();
  });
  zone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      input.click();
    }
  });
  input.addEventListener('change', () => {
    if (input.files && input.files[0]) onFile(input.files[0]);
    input.value = '';
  });
  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('is-dragover');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-dragover'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('is-dragover');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]);
  });
}

bindDropzone(el.normalDropzone, el.normalFile, async (file) => {
  try {
    state.fullNormalCanvas = await loadImageFile(file);
    state.normalName = file.name;
    state.autoFit = true;
    updateThumbnails();
    rebuildSourceBuffers();
    checkTextureSlots();
    setStatus(`Loaded ${file.name} as Normal map`);
    scheduleProcess(10);
  } catch (err) {
    setStatus(err.message);
  }
});

bindDropzone(el.colorDropzone, el.colorFile, async (file) => {
  try {
    state.fullColorCanvas = await loadImageFile(file);
    state.colorName = file.name;
    updateThumbnails();
    updateBlenderDocs();
    rebuildSourceBuffers();
    checkTextureSlots();
    setStatus(`Loaded ${file.name} as Base color`);
    scheduleProcess(10);
  } catch (err) {
    setStatus(err.message);
  }
});

el.swapTexturesBtn.addEventListener('click', swapNormalAndColor);
el.swapWarningBtn.addEventListener('click', swapNormalAndColor);

el.clearColorBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  state.fullColorCanvas = null;
  state.colorName = 'None loaded';
  updateThumbnails();
  updateBlenderDocs();
  rebuildSourceBuffers();
  checkTextureSlots();
  scheduleProcess(10);
});

// Sample loader
function loadSample(sampleKey) {
  const sample = generateSampleTextures(sampleKey, 512);
  state.fullNormalCanvas = sample.normalCanvas;
  state.fullColorCanvas = sample.colorCanvas;
  state.normalName = sample.name;
  state.colorName = sample.name;
  state.space = sample.space;
  state.autoFit = true;

  document.querySelectorAll('[data-space]').forEach((b) => {
    const active = b.dataset.space === state.space;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  });

  document.querySelectorAll('[data-mesh]').forEach((b) => {
    const active = b.dataset.mesh === sample.previewMesh;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  preview3d.setMesh(sample.previewMesh);

  updateThumbnails();
  updateBlenderDocs();
  rebuildSourceBuffers();
  checkTextureSlots();
  runPainterlyPass();
}

el.sampleSelect.addEventListener('change', () => loadSample(el.sampleSelect.value));

// View switching (Normal / Base Color / 3D Preview)
document.querySelectorAll('.tab-btn[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view;
    state.view = view;
    document.querySelectorAll('.tab-btn[data-view]').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });

    if (view === '3d') {
      el.stage2d.hidden = true;
      el.stage3d.hidden = false;
      preview3d.start();
    } else {
      preview3d.stop();
      el.stage3d.hidden = true;
      el.stage2d.hidden = false;
      render2D();
    }
  });
});

// Space toggle
document.querySelectorAll('[data-space]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.space = btn.dataset.space;
    document.querySelectorAll('[data-space]').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    updateBlenderDocs();
    scheduleProcess(15);
  });
});

// Work mode toggle (Auto / Manual Brush)
document.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.mode = btn.dataset.mode;
    document.querySelectorAll('[data-mode]').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    const isManual = state.mode === 'manual';
    el.manualPanel.hidden = !isManual;
    el.compareCanvas.classList.toggle('is-painting', isManual);
    if (isManual && state.compare === 'split') {
      // Automatically show painted-only so user can paint freely anywhere
      state.compare = 'after';
      document.querySelectorAll('[data-compare]').forEach((b) => {
        const active = b.dataset.compare === 'after';
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      render2D();
    }
    setStatus(isManual ? 'Manual brush active — drag to paint, Alt+click to pick' : 'Ready');
  });
});

// Compare mode toggle
document.querySelectorAll('[data-compare]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.compare = btn.dataset.compare;
    state.autoFit = true;
    document.querySelectorAll('[data-compare]').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    render2D();
  });
});

// Preset chips & slider wiring
const SLIDER_MAP = [
  ['facet-strength', 'facetStrength', '%'],
  ['brush-size', 'brushSize', '%'],
  ['stroke-density', 'strokeDensity', '%'],
  ['flow-strength', 'flowStrength', '%'],
  ['normal-jitter', 'normalJitter', '%'],
  ['color-jitter', 'colorJitter', '%'],
  ['bristle-relief', 'bristleRelief', '%'],
  ['edge-bleed', 'edgeBleed', '%'],
  ['detail-protect', 'detailProtect', '%'],
  ['margin-pad', 'marginPad', ' px'],
];

function applySettingsToUI() {
  el.brushType.value = state.settings.brushType;
  for (const [id, key, unit] of SLIDER_MAP) {
    const input = document.getElementById(id);
    const out = document.getElementById(`${id}-val`);
    input.value = state.settings[key];
    out.textContent = `${state.settings[key]}${unit}`;
    syncSlider(input);
  }
}

for (const [id, key, unit] of SLIDER_MAP) {
  const input = document.getElementById(id);
  const out = document.getElementById(`${id}-val`);
  input.addEventListener('input', () => {
    state.settings[key] = Number(input.value);
    out.textContent = `${input.value}${unit}`;
    document.querySelectorAll('.preset-btn').forEach((p) => {
      p.classList.remove('is-active');
      p.setAttribute('aria-pressed', 'false');
    });
    scheduleProcess(65);
  });
}

el.brushType.addEventListener('change', () => {
  state.settings.brushType = el.brushType.value;
  document.querySelectorAll('.preset-btn').forEach((p) => {
    p.classList.remove('is-active');
    p.setAttribute('aria-pressed', 'false');
  });
  scheduleProcess(20);
});

document.querySelectorAll('.preset-btn[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = PRESETS[btn.dataset.preset];
    if (!preset) return;
    state.settings = { ...state.settings, ...preset };
    document.querySelectorAll('.preset-btn').forEach((p) => {
      const active = p === btn;
      p.classList.toggle('is-active', active);
      p.setAttribute('aria-pressed', String(active));
    });
    applySettingsToUI();
    scheduleProcess(15);
  });
});

el.shuffleSeedBtn.addEventListener('click', () => {
  state.seed = (state.seed + 137) % 99991;
  scheduleProcess(10);
});

// Manual brush settings + Undo/Redo
el.manualRadius.addEventListener('input', () => {
  state.manual.radius = Number(el.manualRadius.value);
  document.getElementById('manual-radius-val').textContent = `${state.manual.radius} px`;
});
el.manualOpacity.addEventListener('input', () => {
  state.manual.opacity = Number(el.manualOpacity.value);
  document.getElementById('manual-opacity-val').textContent = `${state.manual.opacity}%`;
});
el.undoBtn.addEventListener('click', () => {
  if (!state.undoStack.length) return;
  const cur = {
    normals: new Float32Array(state.paintedState.normals),
    colors: state.paintedState.colors ? new Float32Array(state.paintedState.colors) : null,
  };
  state.redoStack.push(cur);
  restoreSnapshot(state.undoStack.pop());
  updateUndoButtons();
});
el.redoBtn.addEventListener('click', () => {
  if (!state.redoStack.length) return;
  const cur = {
    normals: new Float32Array(state.paintedState.normals),
    colors: state.paintedState.colors ? new Float32Array(state.paintedState.colors) : null,
  };
  state.undoStack.push(cur);
  restoreSnapshot(state.redoStack.pop());
  updateUndoButtons();
});

window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    if (state.mode !== 'manual') return;
    e.preventDefault();
    if (e.shiftKey) el.redoBtn.click();
    else el.undoBtn.click();
  }
});

// Split handle dragging
let draggingSplit = false;
el.splitHandle.addEventListener('pointerdown', (e) => {
  draggingSplit = true;
  el.splitHandle.setPointerCapture(e.pointerId);
});
window.addEventListener('pointermove', (e) => {
  if (!draggingSplit) return;
  const r = el.canvasWell.getBoundingClientRect();
  state.splitRatio = Math.max(0.03, Math.min(0.97, (e.clientX - r.left) / r.width));
  render2D();
});
window.addEventListener('pointerup', () => { draggingSplit = false; });

// Canvas pan / zoom / manual painting
let panning = false;
let panStartX = 0;
let panStartY = 0;
let panOriginX = 0;
let panOriginY = 0;

el.compareCanvas.addEventListener('pointerdown', (e) => {
  if (state.mode === 'manual' && state.paintedState) {
    const pt = screenToTexCoords(e.clientX, e.clientY);
    if (!pt) return;
    if (e.altKey) {
      pickAtTex(pt.x, pt.y);
      setStatus('Picked normal & color facet');
      return;
    }
    pushUndoSnapshot();
    pickAtTex(pt.x, pt.y);
    state.manual.painting = true;
    state.manual.lastX = pt.x;
    state.manual.lastY = pt.y;
    el.compareCanvas.setPointerCapture(e.pointerId);
    const imgs = applyManualStroke(state.paintedState, {
      cx: pt.x,
      cy: pt.y,
      theta: -0.35,
      radius: state.manual.radius,
      opacity: state.manual.opacity / 100,
      brushType: state.settings.brushType,
      pickNormal: state.manual.pickNormal,
      pickColor: state.manual.pickColor,
      normalJitter: state.settings.normalJitter,
      colorJitter: state.settings.colorJitter,
      bristleRelief: state.settings.bristleRelief,
      edgeBleed: state.settings.edgeBleed,
      origN: state.sourceBuffers?.normals,
      origC: state.sourceBuffers?.colors,
      space: state.space,
    });
    state.paintedNormalCanvas = makeCanvasFromImageData(imgs.normalImageData);
    state.paintedColorCanvas = imgs.colorImageData ? makeCanvasFromImageData(imgs.colorImageData) : null;
    render2D();
    return;
  }

  panning = true;
  panStartX = e.clientX;
  panStartY = e.clientY;
  panOriginX = state.panX;
  panOriginY = state.panY;
  state.autoFit = false;
  el.compareCanvas.classList.add('is-dragging');
  el.compareCanvas.setPointerCapture(e.pointerId);
});

el.compareCanvas.addEventListener('pointermove', (e) => {
  if (state.manual.painting && state.paintedState) {
    const pt = screenToTexCoords(e.clientX, e.clientY);
    if (!pt) return;
    const dx = pt.x - state.manual.lastX;
    const dy = pt.y - state.manual.lastY;
    const dist = Math.hypot(dx, dy);
    if (dist < state.manual.radius * 0.42) return;
    const theta = Math.atan2(dy, dx);
    state.manual.lastX = pt.x;
    state.manual.lastY = pt.y;

    const imgs = applyManualStroke(state.paintedState, {
      cx: pt.x,
      cy: pt.y,
      theta,
      radius: state.manual.radius,
      opacity: state.manual.opacity / 100,
      brushType: state.settings.brushType,
      pickNormal: state.manual.pickNormal,
      pickColor: state.manual.pickColor,
      normalJitter: state.settings.normalJitter,
      colorJitter: state.settings.colorJitter,
      bristleRelief: state.settings.bristleRelief,
      edgeBleed: state.settings.edgeBleed,
      origN: state.sourceBuffers?.normals,
      origC: state.sourceBuffers?.colors,
      space: state.space,
    });
    state.paintedNormalCanvas = makeCanvasFromImageData(imgs.normalImageData);
    state.paintedColorCanvas = imgs.colorImageData ? makeCanvasFromImageData(imgs.colorImageData) : null;
    render2D();
    return;
  }

  if (!panning) return;
  state.panX = panOriginX + (e.clientX - panStartX);
  state.panY = panOriginY + (e.clientY - panStartY);
  render2D();
});

const endCanvasInteraction = () => {
  if (state.manual.painting) {
    state.manual.painting = false;
    syncPreview3D();
  }
  panning = false;
  el.compareCanvas.classList.remove('is-dragging');
};
el.compareCanvas.addEventListener('pointerup', endCanvasInteraction);
el.compareCanvas.addEventListener('pointercancel', endCanvasInteraction);

el.canvasWell.addEventListener('wheel', (e) => {
  e.preventDefault();
  state.autoFit = false;
  const factor = e.deltaY < 0 ? 1.12 : 0.89;
  state.zoom = Math.max(0.15, Math.min(8, state.zoom * factor));
  render2D();
}, { passive: false });

el.zoomInBtn.addEventListener('click', () => {
  state.autoFit = false;
  state.zoom = Math.min(8, state.zoom * 1.25);
  render2D();
});
el.zoomOutBtn.addEventListener('click', () => {
  state.autoFit = false;
  state.zoom = Math.max(0.15, state.zoom * 0.8);
  render2D();
});
el.zoomFitBtn.addEventListener('click', () => {
  state.autoFit = true;
  render2D();
});

// 3D Preview controls
document.querySelectorAll('[data-mesh]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-mesh]').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    preview3d.setMesh(btn.dataset.mesh);
  });
});

document.querySelectorAll('[data-shade]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-shade]').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    preview3d.setRenderMode(btn.dataset.shade);
  });
});

el.lightAzimuth.addEventListener('input', () => {
  preview3d.setLight(Number(el.lightAzimuth.value), Number(el.lightElevation.value));
});
el.lightElevation.addEventListener('input', () => {
  preview3d.setLight(Number(el.lightAzimuth.value), Number(el.lightElevation.value));
});
el.normalStrength.addEventListener('input', () => {
  preview3d.setNormalStrength(Number(el.normalStrength.value) / 100);
});
el.resetCamBtn.addEventListener('click', () => preview3d.resetCamera());

el.modelFile.addEventListener('change', async () => {
  const file = el.modelFile.files?.[0];
  if (!file) return;
  try {
    setStatus(`Loading ${file.name}...`);
    const name = await preview3d.loadCustomModel(file);
    el.customMeshBtn.hidden = false;
    document.querySelectorAll('[data-mesh]').forEach((b) => {
      const active = b.dataset.mesh === 'custom';
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    setStatus(`Previewing ${name}`);
  } catch (err) {
    setStatus(err.message);
  }
  el.modelFile.value = '';
});

// Export dialog preview updates
function refreshExportPreviews() {
  if (state.paintedNormalCanvas) {
    const nctx = el.exportNormalPreview.getContext('2d');
    nctx.clearRect(0, 0, 96, 96);
    nctx.drawImage(state.paintedNormalCanvas, 0, 0, 96, 96);
  }
  const hasColor = Boolean(state.paintedColorCanvas);
  el.exportColorCard.hidden = !hasColor;
  el.dlBothBtn.hidden = !hasColor;
  if (hasColor) {
    const cctx = el.exportColorPreview.getContext('2d');
    cctx.clearRect(0, 0, 96, 96);
    cctx.drawImage(state.paintedColorCanvas, 0, 0, 96, 96);
  }
}

document.getElementById('open-export-btn').addEventListener('click', refreshExportPreviews);

function getExportCanvases() {
  const wantFull = el.exportFullRes.checked;
  const fullW = state.fullNormalCanvas.width;
  const fullH = state.fullNormalCanvas.height;
  const needsFullRebake =
    wantFull &&
    state.mode !== 'manual' &&
    (fullW > MAX_PREVIEW_DIM || fullH > MAX_PREVIEW_DIM);

  if (!needsFullRebake) {
    return {
      normalCanvas: state.paintedNormalCanvas,
      colorCanvas: state.paintedColorCanvas,
    };
  }

  setStatus(`Rendering full ${fullW}×${fullH} PNG...`);
  const nData = state.fullNormalCanvas.getContext('2d').getImageData(0, 0, fullW, fullH);
  const cData = state.fullColorCanvas
    ? fitToSize(state.fullColorCanvas, fullW, fullH).getContext('2d').getImageData(0, 0, fullW, fullH)
    : null;
  const fullBuf = extractBuffers(nData, cData);
  const fullRes = processPainterlyTextures(fullBuf, {
    ...state.settings,
    space: state.space,
    seed: state.seed,
  });
  return {
    normalCanvas: makeCanvasFromImageData(fullRes.normalImageData),
    colorCanvas: fullRes.colorImageData ? makeCanvasFromImageData(fullRes.colorImageData) : null,
  };
}

function downloadCanvas(canvas, filename) {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}

el.dlNormalBtn.addEventListener('click', () => {
  const { normalCanvas } = getExportCanvases();
  if (normalCanvas) {
    downloadCanvas(normalCanvas, 'painted_normal.png');
    setStatus(`Downloaded painted_normal.png (${normalCanvas.width}×${normalCanvas.height})`);
  }
});

el.dlColorBtn.addEventListener('click', () => {
  const { colorCanvas } = getExportCanvases();
  if (colorCanvas) {
    downloadCanvas(colorCanvas, 'painted_color.png');
    setStatus(`Downloaded painted_color.png (${colorCanvas.width}×${colorCanvas.height})`);
  }
});

el.dlBothBtn.addEventListener('click', () => {
  const { normalCanvas, colorCanvas } = getExportCanvases();
  if (normalCanvas) downloadCanvas(normalCanvas, 'painted_normal.png');
  if (colorCanvas) {
    setTimeout(() => downloadCanvas(colorCanvas, 'painted_color.png'), 200);
  }
  setStatus('Downloaded both painted textures');
});

// Copy Blender Python script
el.copyScriptBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(el.blenderScriptCode.textContent);
    const old = el.copyScriptBtn.textContent;
    el.copyScriptBtn.textContent = 'Copied';
    setTimeout(() => { el.copyScriptBtn.textContent = old; }, 1600);
  } catch {
    setStatus('Select and copy the script text manually');
  }
});

// Responsive resize handling
new ResizeObserver(() => render2D()).observe(el.canvasWell);

// Boot
initSliders();
initDialogFallbacks();
applySettingsToUI();
loadSample('vase');
