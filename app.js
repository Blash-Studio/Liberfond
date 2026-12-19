"use strict";
const el = id => document.getElementById(id);
const canvas = el("result");
const context = canvas.getContext("2d");
let image = null, imageURL = null, fileName = "", revision = 0;
let width = 0, height = 0, source = null, mask = null, history = [];
let tool = "erase", drawing = false, previous = null, timer = null, frame = 0;
let exporting = false;
let matte = null;

function message(text, error = false) {
  const box = el("status");
  box.textContent = text;
  box.classList.toggle("error", error);
  box.hidden = !text;
}
function setTool(next) {
  tool = next;
  for (const name of ["erase", "restore", "pick"]) {
    el(name).setAttribute("aria-pressed", String(name === next));
  }
  if (next === "pick") message("Cliquez sur le fond dans l’aperçu du résultat.");
}
function remember() {
  if (!mask) return;
  history.push({ mask: mask.slice(), matte: matte && matte.slice() });
  if (history.length > 5) history.shift();
  el("undo").disabled = false;
}
// Recompose les pixels semi-transparents en retirant la contribution du fond.
function applyPixel(data, offset, opacity, background) {
  const alpha = opacity / 255;
  if (alpha > 0 && alpha < 1 && background) {
    for (let c = 0; c < 3; c++) {
      data[offset + c] = Math.max(0, Math.min(255,
        Math.round((data[offset + c] - (1 - alpha) * background[c]) / alpha)));
    }
  }
  data[offset + 3] = Math.round(data[offset + 3] * alpha);
}
function render() {
  if (!source || !mask) return;
  const out = context.createImageData(width, height);
  out.data.set(source);
  for (let i = 0; i < mask.length; i++) {
    applyPixel(out.data, 4 * i, mask[i], matte);
  }
  context.putImageData(out, 0, 0);
}
function scheduleRender() {
  if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(); });
}
function toHex(r, g, b) {
  return "#" + [r, g, b].map(v => v.toString(16).padStart(2, "0")).join("");
}
function borderColor() {
  const bins = new Map();
  function add(x, y) {
    const i = (y * width + x) * 4;
    if (source[i + 3] < 128) return;
    const r = source[i], g = source[i + 1], b = source[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bin = bins.get(key) || [0, 0, 0, 0];
    bin[0]++; bin[1] += r; bin[2] += g; bin[3] += b;
    bins.set(key, bin);
  }
  for (let x = 0; x < width; x++) { add(x, 0); add(x, height - 1); }
  for (let y = 1; y < height - 1; y++) { add(0, y); add(width - 1, y); }
  let best = null;
  for (const bin of bins.values()) if (!best || bin[0] > best[0]) best = bin;
  return best ? toHex(...best.slice(1).map(v => Math.round(v / best[0]))) : "#ffffff";
}
function cutout(save = true) {
  clearTimeout(timer);
  timer = null;
  if (!source) return;
  if (save) remember();
  const hex = el("color").value;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  matte = el("defringe").checked ? [r, g, b] : null;
  const limit = Number(el("tolerance").value) * Math.sqrt(3) * 255 / 100;
  const soft = el("soft").checked && limit > 0;
  const inner = soft ? limit * 0.65 : limit;
  const outer = soft ? limit * 1.6 : limit;
  const squared = outer * outer;
  const n = width * height;
  mask = new Uint8Array(n).fill(255);
  function distanceSquared(p) {
    const i = p * 4;
    if (source[i + 3] < 16) return 0;
    const dr = source[i] - r, dg = source[i + 1] - g, db = source[i + 2] - b;
    return dr * dr + dg * dg + db * db;
  }
  function opacityAt(distance) {
    if (!soft || distance <= inner * inner) return 0;
    const t = Math.max(0, Math.min(1, (Math.sqrt(distance) - inner) / (outer - inner)));
    return Math.round(255 * t * t * (3 - 2 * t));
  }
  if (!el("connected").checked) {
    const seen = new Uint8Array(n), queue = new Int32Array(n);
    let head = 0, tail = 0;
    function visit(p) {
      if (seen[p]) return;
      seen[p] = 1;
      const d = distanceSquared(p);
      if (d <= squared) { mask[p] = opacityAt(d); queue[tail++] = p; }
    }
    for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x); }
    for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
    while (head < tail) {
      const p = queue[head++], x = p % width;
      if (x > 0) visit(p - 1);
      if (x < width - 1) visit(p + 1);
      if (p >= width) visit(p - width);
      if (p < n - width) visit(p + width);
    }
  } else {
    for (let p = 0; p < n; p++) {
      const d = distanceSquared(p);
      if (d <= squared) mask[p] = opacityAt(d);
    }
  }
  render();
  message("Détourage appliqué. Ajustez la tolérance ou utilisez le pinceau.");
}
function delayedCutout() {
  clearTimeout(timer);
  timer = setTimeout(() => cutout(), 180);
}
async function openFile(file) {
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    message("Choisissez une image JPG, PNG ou WEBP.", true); return;
  }
  if (file.size > 20 * 1024 * 1024) { message("L’image dépasse 20 Mo.", true); return; }
  const current = ++revision;
  const url = URL.createObjectURL(file);
  const loaded = new Image();
  loaded.src = url;
  try {
    await loaded.decode();
    if (current !== revision) { URL.revokeObjectURL(url); return; }
    if (loaded.naturalWidth * loaded.naturalHeight > 24000000 ||
        loaded.naturalWidth > 8192 || loaded.naturalHeight > 8192) {
      throw new Error("Limite de 24 mégapixels et 8192 pixels par côté.");
    }
    const scale = Math.min(1, 2200 / Math.max(loaded.naturalWidth, loaded.naturalHeight));
    const w = Math.max(1, Math.round(loaded.naturalWidth * scale));
    const h = Math.max(1, Math.round(loaded.naturalHeight * scale));
    const scratch = document.createElement("canvas");
    scratch.width = w; scratch.height = h;
    const ctx = scratch.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(loaded, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    clearTimeout(timer);
    if (imageURL) URL.revokeObjectURL(imageURL);
    imageURL = url; image = loaded; fileName = file.name;
    width = w; height = h; source = data;
    canvas.width = w; canvas.height = h;
    el("original").src = url;
    history = []; mask = null; drawing = false;
    el("undo").disabled = true;
    el("color").value = borderColor();
    setTool("erase");
    el("drop").hidden = true; el("editor").hidden = false;
    cutout(false);
  } catch (error) {
    URL.revokeObjectURL(url);
    if (current === revision) message(error.message || "Impossible de lire l’image.", true);
  }
}
function position(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(width - 1, (event.clientX - rect.left) * width / rect.width)),
    y: Math.max(0, Math.min(height - 1, (event.clientY - rect.top) * height / rect.height))
  };
}
function dab(x, y) {
  const radius = Math.max(1, Math.max(width, height) * Number(el("brush").value) / 200);
  const value = tool === "restore" ? 255 : 0;
  const x0 = Math.max(0, Math.floor(x - radius)), x1 = Math.min(width - 1, Math.ceil(x + radius));
  const y0 = Math.max(0, Math.floor(y - radius)), y1 = Math.min(height - 1, Math.ceil(y + radius));
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      if ((xx - x) ** 2 + (yy - y) ** 2 <= radius ** 2) mask[yy * width + xx] = value;
    }
  }
}
function stroke(point) {
  const distance = Math.hypot(point.x - previous.x, point.y - previous.y);
  const step = Math.max(1, Math.max(width, height) * Number(el("brush").value) / 600);
  const count = Math.max(1, Math.ceil(distance / step));
  for (let i = 1; i <= count; i++) {
    dab(previous.x + (point.x - previous.x) * i / count,
        previous.y + (point.y - previous.y) * i / count);
  }
  previous = point;
  scheduleRender();
}
canvas.addEventListener("pointerdown", event => {
  if (!mask || drawing || event.button !== 0) return;
  const p = position(event);
  if (tool === "pick") {
    const i = (Math.floor(p.y) * width + Math.floor(p.x)) * 4;
    el("color").value = toHex(source[i], source[i + 1], source[i + 2]);
    setTool("erase"); cutout(); return;
  }
  if (timer) cutout();
  remember(); drawing = true; previous = p;
  canvas.setPointerCapture(event.pointerId);
  dab(p.x, p.y); scheduleRender();
});
canvas.addEventListener("pointermove", event => {
  if (drawing && canvas.hasPointerCapture(event.pointerId)) stroke(position(event));
});
function finishStroke() { drawing = false; previous = null; }
canvas.addEventListener("pointerup", finishStroke);
canvas.addEventListener("pointercancel", finishStroke);
canvas.addEventListener("lostpointercapture", finishStroke);

el("choose").onclick = () => el("file").click();
el("file").onchange = () => { const f = el("file").files[0]; el("file").value = ""; openFile(f); };
for (const name of ["dragenter", "dragover"]) {
  el("drop").addEventListener(name, e => { e.preventDefault(); el("drop").classList.add("dragging"); });
}
for (const name of ["dragleave", "drop"]) {
  el("drop").addEventListener(name, e => { e.preventDefault(); el("drop").classList.remove("dragging"); });
}
el("drop").addEventListener("drop", e => openFile(e.dataTransfer.files[0]));
window.addEventListener("dragover", e => e.preventDefault());
window.addEventListener("drop", e => e.preventDefault());
el("color").oninput = delayedCutout;
el("tolerance").oninput = () => {
  el("tolValue").value = el("tolerance").value;
  delayedCutout();
};
el("connected").onchange = () => cutout();
el("soft").onchange = () => cutout();
el("defringe").onchange = () => cutout();
el("auto").onclick = () => { if (source) { el("color").value = borderColor(); cutout(); } };
for (const name of ["pick", "erase", "restore"]) el(name).onclick = () => setTool(name);
el("brush").oninput = () => { el("brushValue").value = el("brush").value + " %"; };
el("undo").onclick = () => {
  clearTimeout(timer); timer = null;
  if (!history.length) return;
  const last = history.pop();
  mask = last.mask; matte = last.matte;
  render(); el("undo").disabled = !history.length;
  message("Dernière modification annulée.");
};
el("reapply").onclick = () => cutout();
el("change").onclick = () => el("file").click();

// Interpole le masque en privilégiant les voisins de couleur proche du pixel original.
async function refineExport(data, outWidth, outHeight, small, mw, mh, originalColors, background) {
  const left = new Int32Array(outWidth), right = new Int32Array(outWidth);
  const fraction = new Float32Array(outWidth);
  for (let x = 0; x < outWidth; x++) {
    const sx = Math.max(0, Math.min(mw - 1, (x + 0.5) * mw / outWidth - 0.5));
    left[x] = Math.floor(sx); right[x] = Math.min(mw - 1, left[x] + 1);
    fraction[x] = sx - left[x];
  }
  function guidedWeight(p, r, g, b) {
    const i = p * 4;
    const dr = originalColors[i] - r, dg = originalColors[i + 1] - g, db = originalColors[i + 2] - b;
    const v = 1 / (1 + (dr * dr + dg * dg + db * db) / 1200);
    return v * v;
  }
  for (let y = 0; y < outHeight; y++) {
    const sy = Math.max(0, Math.min(mh - 1, (y + 0.5) * mh / outHeight - 0.5));
    const top = Math.floor(sy), bottom = Math.min(mh - 1, top + 1), fy = sy - top;
    for (let x = 0; x < outWidth; x++) {
      const i = (y * outWidth + x) * 4;
      const a = top * mw + left[x], b = top * mw + right[x];
      const c = bottom * mw + left[x], d = bottom * mw + right[x];
      if (small[a] === small[b] && small[a] === small[c] && small[a] === small[d]) {
        applyPixel(data, i, small[a], background);
        continue;
      }
      const fx = fraction[x];
      const wa = (1 - fx) * (1 - fy) * guidedWeight(a, data[i], data[i + 1], data[i + 2]);
      const wb = fx * (1 - fy) * guidedWeight(b, data[i], data[i + 1], data[i + 2]);
      const wc = (1 - fx) * fy * guidedWeight(c, data[i], data[i + 1], data[i + 2]);
      const wd = fx * fy * guidedWeight(d, data[i], data[i + 1], data[i + 2]);
      const opacity = Math.round((small[a] * wa + small[b] * wb + small[c] * wc + small[d] * wd) /
        (wa + wb + wc + wd));
      applyPixel(data, i, opacity, background);
    }
    if (y % 128 === 127) await new Promise(resolve => setTimeout(resolve, 0));
  }
}
el("download").onclick = async () => {
  if (!image || !mask || exporting) return;
  const suggested = (fileName.replace(/\.[^.]+$/, "") || "image") + "-sans-fond";
  const entered = window.prompt("Nom du fichier PNG", suggested);
  if (entered === null) return;
  const cleanName = entered.trim().replace(/\.png$/i, "").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/, "");
  if (!cleanName) { message("Saisissez un nom de fichier.", true); return; }
  if (timer) cutout();
  exporting = true; el("download").disabled = true;
  try {
    const exportImage = image, exportMask = mask.slice();
    const mw = width, mh = height, colors = source, background = matte && matte.slice();
    const out = document.createElement("canvas");
    out.width = exportImage.naturalWidth; out.height = exportImage.naturalHeight;
    const ctx = out.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(exportImage, 0, 0);
    const original = ctx.getImageData(0, 0, out.width, out.height);
    message("Préparation du PNG en haute résolution…");
    await refineExport(original.data, out.width, out.height, exportMask, mw, mh, colors, background);
    ctx.putImageData(original, 0, 0);
    const blob = await new Promise(resolve => out.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Export impossible sur cet appareil.");
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = cleanName + ".png";
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    message("PNG préparé pour le téléchargement.");
  } catch (error) { message(error.message, true); }
  finally { exporting = false; el("download").disabled = false; }
};
