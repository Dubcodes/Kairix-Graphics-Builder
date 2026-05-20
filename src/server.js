const http = require("http");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, "data");
const EXPORT_DIR = process.env.EXPORT_DIR || path.join(ROOT, "exports");
const STATE_FILE = path.join(DATA_DIR, "project.json");
const PRESET_DIR = path.join(DATA_DIR, "presets");
const PORT = Number(process.env.PORT || 3010);
const APP_VERSION = "2026-05-15-ui12";

let state = defaultState();
let server;
const sseClients = new Set();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml; charset=utf-8",
  ".ico": "image/x-icon"
};

function defaultState() {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    canvas: {
      width: 1920,
      height: 1080,
      safeMargin: 96
    },
    scene: {
      name: "Fresh Project",
      type: "bar",
      template: "clean",
      title: "Channel Growth",
      subtitle: "Last 6 uploads",
      callout: "Momentum is building",
      note: "Source: studio analytics"
    },
    data: [
      { id: "a", label: "Shorts", value: 42, color: "", icon: "spark" },
      { id: "b", label: "Tutorials", value: 68, color: "", icon: "play" },
      { id: "c", label: "Streams", value: 31, color: "", icon: "circle" },
      { id: "d", label: "Reviews", value: 55, color: "", icon: "diamond" },
      { id: "e", label: "Behind scenes", value: 24, color: "", icon: "target" }
    ],
    appearance: {
      palette: "signal",
      customColors: ["#2dd4bf", "#f97316", "#f43f5e", "#a3e635", "#38bdf8", "#facc15"],
      background: "transparent",
      showLabels: true,
      showValues: true,
      showLegend: false,
      showGrid: false,
      valuePrefix: "",
      valueSuffix: "%",
      decimals: 0,
      cornerRadius: 14,
      strokeWidth: 8,
      glow: 0.25,
      opacity: 0.96
    },
    animation: {
      animationKey: 0,
      duration: 1500,
      stagger: 80,
      easing: "easeOutCubic",
      enter: "rise",
      fadeIn: false,
      countUp: true,
      loop: false,
      pathSpeed: 2200,
      triggerDelay: 1000,
      outKey: 0,
      outActive: false,
      outStyle: "slide",
      outDuration: 900,
      outFade: false,
      autoOut: false,
      autoOutDelay: 5000
    },
    motion: {
      wiggleEnabled: false,
      wiggleAmount: 8,
      wiggleSpeed: 0.8,
      wiggleTarget: "chart",
      iconMotion: true,
      iconIntensity: 0.8
    },
    path: {
      enabled: true,
      points: [
        { x: 210, y: 820 },
        { x: 560, y: 680 },
        { x: 960, y: 500 },
        { x: 1390, y: 360 },
        { x: 1690, y: 260 }
      ],
      color: "#ffffff",
      width: 8,
      arrow: "chevron",
      icon: "target",
      dash: false,
      showIcons: true,
      stepMode: false,
      stepIndex: 0,
      smoothMotion: false,
      curved: false,
      travelDuration: 2200,
      stepDuration: 650
    },
    locks: {
      panels: []
    }
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function mergeDefaults(base, incoming) {
  if (Array.isArray(base)) {
    return Array.isArray(incoming) ? incoming : clone(base);
  }
  if (!base || typeof base !== "object") {
    return incoming === undefined || incoming === null ? base : incoming;
  }
  const out = {};
  const src = incoming && typeof incoming === "object" && !Array.isArray(incoming) ? incoming : {};
  for (const key of Object.keys(base)) {
    out[key] = mergeDefaults(base[key], src[key]);
  }
  for (const key of Object.keys(src)) {
    if (!(key in out)) out[key] = src[key];
  }
  return out;
}

function asNumber(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function asString(value, fallback, maxLength = 120) {
  if (value === undefined || value === null) return fallback;
  return String(value).slice(0, maxLength);
}

function normalizeState(input) {
  const next = mergeDefaults(defaultState(), input || {});
  next.canvas.width = Math.round(asNumber(next.canvas.width, 1920, 640, 7680));
  next.canvas.height = Math.round(asNumber(next.canvas.height, 1080, 360, 4320));
  next.canvas.safeMargin = Math.round(asNumber(next.canvas.safeMargin, 96, 0, 400));

  next.scene.name = asString(next.scene.name, "Fresh Project");
  next.scene.type = asString(next.scene.type, "bar", 40);
  next.scene.template = asString(next.scene.template, "clean", 40);
  next.scene.title = asString(next.scene.title, "", 160);
  next.scene.subtitle = asString(next.scene.subtitle, "", 160);
  next.scene.callout = asString(next.scene.callout, "", 220);
  next.scene.note = asString(next.scene.note, "", 160);

  const sourceData = Array.isArray(next.data) ? next.data.slice(0, 24) : [];
  next.data = sourceData.map((item, index) => ({
    id: asString(item.id, crypto.randomUUID(), 80) || crypto.randomUUID(),
    label: asString(item.label, `Item ${index + 1}`, 80),
    value: asNumber(item.value, 0, -1000000, 1000000),
    color: asString(item.color, "", 32),
    icon: asString(item.icon, "circle", 32)
  }));
  if (!next.data.length) next.data = defaultState().data;

  next.appearance.palette = asString(next.appearance.palette, "signal", 40);
  next.appearance.customColors = Array.isArray(next.appearance.customColors)
    ? next.appearance.customColors.slice(0, 12).map((color) => asString(color, "#ffffff", 32))
    : defaultState().appearance.customColors;
  next.appearance.background = next.appearance.background === "solid" ? "solid" : "transparent";
  next.appearance.showLabels = Boolean(next.appearance.showLabels);
  next.appearance.showValues = Boolean(next.appearance.showValues);
  next.appearance.showLegend = Boolean(next.appearance.showLegend);
  next.appearance.showGrid = Boolean(next.appearance.showGrid);
  next.appearance.valuePrefix = asString(next.appearance.valuePrefix, "", 24);
  next.appearance.valueSuffix = asString(next.appearance.valueSuffix, "", 24);
  next.appearance.decimals = Math.round(asNumber(next.appearance.decimals, 0, 0, 4));
  next.appearance.cornerRadius = asNumber(next.appearance.cornerRadius, 14, 0, 80);
  next.appearance.strokeWidth = asNumber(next.appearance.strokeWidth, 8, 1, 40);
  next.appearance.glow = asNumber(next.appearance.glow, 0.25, 0, 1);
  next.appearance.opacity = asNumber(next.appearance.opacity, 0.96, 0.1, 1);

  next.animation.animationKey = Math.round(asNumber(next.animation.animationKey, 0, 0, 1000000000));
  next.animation.duration = Math.round(asNumber(next.animation.duration, 1500, 100, 30000));
  next.animation.stagger = Math.round(asNumber(next.animation.stagger, 80, 0, 2000));
  next.animation.easing = asString(next.animation.easing, "easeOutCubic", 40);
  next.animation.enter = asString(next.animation.enter, "rise", 40);
  next.animation.fadeIn = false;
  next.animation.countUp = Boolean(next.animation.countUp);
  next.animation.loop = Boolean(next.animation.loop);
  next.animation.pathSpeed = Math.round(asNumber(next.animation.pathSpeed, 2200, 300, 20000));
  next.animation.triggerDelay = Math.round(asNumber(next.animation.triggerDelay, 1000, 0, 3000));
  next.animation.outKey = Math.round(asNumber(next.animation.outKey, 0, 0, 1000000000));
  next.animation.outActive = Boolean(next.animation.outActive);
  next.animation.outStyle = asString(next.animation.outStyle, "slide", 40);
  if (next.animation.outStyle === "fade") next.animation.outStyle = "slide";
  next.animation.outDuration = Math.round(asNumber(next.animation.outDuration, 900, 100, 30000));
  next.animation.outFade = false;
  next.animation.autoOut = Boolean(next.animation.autoOut);
  next.animation.autoOutDelay = Math.round(asNumber(next.animation.autoOutDelay, 5000, 0, 120000));

  next.motion = next.motion && typeof next.motion === "object" ? next.motion : defaultState().motion;
  next.motion.wiggleEnabled = Boolean(next.motion.wiggleEnabled);
  next.motion.wiggleAmount = asNumber(next.motion.wiggleAmount, 8, 0, 80);
  next.motion.wiggleSpeed = asNumber(next.motion.wiggleSpeed, 0.8, 0.05, 8);
  next.motion.wiggleTarget = asString(next.motion.wiggleTarget, "chart", 40);
  next.motion.iconMotion = Boolean(next.motion.iconMotion);
  next.motion.iconIntensity = asNumber(next.motion.iconIntensity, 0.8, 0, 3);

  next.path.enabled = Boolean(next.path.enabled);
  next.path.color = asString(next.path.color, "#ffffff", 32);
  next.path.width = asNumber(next.path.width, 8, 1, 80);
  next.path.arrow = asString(next.path.arrow, "chevron", 40);
  next.path.icon = asString(next.path.icon, "target", 40);
  next.path.dash = Boolean(next.path.dash);
  next.path.showIcons = Boolean(next.path.showIcons);
  next.path.stepMode = Boolean(next.path.stepMode);
  next.path.smoothMotion = Boolean(next.path.smoothMotion);
  next.path.curved = Boolean(next.path.curved);
  next.path.travelDuration = Math.round(asNumber(next.path.travelDuration, next.animation.pathSpeed || 2200, 300, 60000));
  next.path.stepDuration = Math.round(asNumber(next.path.stepDuration, 650, 0, 10000));
  const points = Array.isArray(next.path.points) ? next.path.points.slice(0, 32) : [];
  next.path.points = points.map((point) => ({
    x: asNumber(point.x, 0, 0, next.canvas.width),
    y: asNumber(point.y, 0, 0, next.canvas.height)
  }));
  next.path.stepIndex = Math.round(asNumber(next.path.stepIndex, 0, 0, Math.max(0, next.path.points.length - 1)));

  next.locks = next.locks && typeof next.locks === "object" ? next.locks : { panels: [] };
  next.locks.panels = Array.isArray(next.locks.panels)
    ? [...new Set(next.locks.panels.map((item) => asString(item, "", 80)).filter(Boolean))].slice(0, 64)
    : [];
  next.locks.paths = [];

  next.version = Math.round(asNumber(next.version, 1, 1, 1000000000));
  next.updatedAt = new Date().toISOString();
  return next;
}

async function ensureDirs() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await fsp.mkdir(EXPORT_DIR, { recursive: true });
  await fsp.mkdir(PRESET_DIR, { recursive: true });
}

async function clearDirectoryContents(dir) {
  await fsp.mkdir(dir, { recursive: true });
  const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
  await Promise.all(entries.map((entry) => (
    fsp.rm(path.join(dir, entry.name), { recursive: true, force: true })
  )));
}

async function loadState() {
  await ensureDirs();
  try {
    const raw = await fsp.readFile(STATE_FILE, "utf8");
    state = normalizeState(JSON.parse(raw));
  } catch (error) {
    state = defaultState();
    await saveState();
  }
}

async function saveState() {
  await ensureDirs();
  await fsp.writeFile(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(payload);
}

function sendText(res, status, text) {
  res.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(text);
}

function redirect(res, location) {
  res.writeHead(302, { location });
  res.end();
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 5 * 1024 * 1024) {
        reject(new Error("Request body is too large."));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(new Error("Invalid JSON body."));
      }
    });
    req.on("error", reject);
  });
}

function safeResolve(root, requestPath) {
  const target = path.resolve(root, requestPath.replace(/^[/\\]+/, ""));
  const normalRoot = path.resolve(root);
  if (target !== normalRoot && !target.startsWith(`${normalRoot}${path.sep}`)) return null;
  return target;
}

async function serveFile(res, filePath) {
  try {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile()) return false;
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "content-type": MIME[ext] || "application/octet-stream",
      "content-length": stat.size,
      "cache-control": ext === ".html" ? "no-store" : "public, max-age=60"
    });
    fs.createReadStream(filePath).pipe(res);
    return true;
  } catch (error) {
    return false;
  }
}

function broadcastState() {
  const payload = `event: state\ndata: ${JSON.stringify(state)}\n\n`;
  for (const client of sseClients) {
    client.write(payload);
  }
}

function handleEvents(req, res) {
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-store",
    connection: "keep-alive",
    "x-accel-buffering": "no"
  });
  res.write(`event: state\ndata: ${JSON.stringify(state)}\n\n`);
  sseClients.add(res);
  req.on("close", () => sseClients.delete(res));
}

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/state") {
    return sendJson(res, 200, state);
  }

  if (req.method === "GET" && url.pathname === "/api/version") {
    return sendJson(res, 200, { version: APP_VERSION });
  }

  if (req.method === "GET" && url.pathname === "/api/events") {
    return handleEvents(req, res);
  }

  if (req.method === "GET" && url.pathname === "/api/exports") {
    return sendJson(res, 200, { exports: await listExports() });
  }

  if (req.method === "GET" && url.pathname === "/api/presets") {
    return sendJson(res, 200, { presets: await listPresets() });
  }

  const presetMatch = url.pathname.match(/^\/api\/presets\/([^/]+)$/);
  if (req.method === "GET" && presetMatch) {
    const preset = await loadPreset(presetMatch[1]);
    if (!preset) return sendJson(res, 404, { error: "Preset not found." });
    return sendJson(res, 200, preset);
  }

  if (req.method === "DELETE" && presetMatch) {
    const deleted = await deletePreset(presetMatch[1]);
    if (!deleted) return sendJson(res, 404, { error: "Preset not found." });
    return sendJson(res, 200, { ok: true });
  }

  const zipMatch = url.pathname.match(/^\/api\/export\/([^/]+)\/zip$/);
  if (req.method === "GET" && zipMatch) {
    return streamExportZip(res, zipMatch[1]);
  }

  if (req.method === "POST" && url.pathname === "/api/state") {
    const body = await parseBody(req);
    state = normalizeState(body.state || body);
    state.version += 1;
    await saveState();
    broadcastState();
    return sendJson(res, 200, state);
  }

  if (req.method === "POST" && url.pathname === "/api/trigger") {
    state.animation.animationKey += 1;
    state.animation.outActive = false;
    state.version += 1;
    state.updatedAt = new Date().toISOString();
    await saveState();
    broadcastState();
    return sendJson(res, 200, state);
  }

  if (req.method === "POST" && url.pathname === "/api/trigger-out") {
    state.animation.outKey += 1;
    state.animation.outActive = true;
    state.version += 1;
    state.updatedAt = new Date().toISOString();
    await saveState();
    broadcastState();
    return sendJson(res, 200, state);
  }

  if (req.method === "POST" && url.pathname === "/api/reset") {
    state = defaultState();
    state.version += 1;
    await fsp.rm(STATE_FILE, { force: true });
    await clearDirectoryContents(EXPORT_DIR);
    await ensureDirs();
    await saveState();
    broadcastState();
    return sendJson(res, 200, state);
  }

  if (req.method === "POST" && url.pathname === "/api/export") {
    const body = await parseBody(req);
    try {
      const result = await exportSequence(body);
      return sendJson(res, 200, result);
    } catch (error) {
      return sendJson(res, 500, {
        error: error.message,
        hint: "PNG sequence export needs the Docker image, or local npm install plus a Chromium executable."
      });
    }
  }

  if (req.method === "POST" && url.pathname === "/api/export-frame") {
    const body = await parseBody(req);
    try {
      const result = await exportSequence({
        ...body,
        frames: 1,
        singleFrame: true
      });
      return sendJson(res, 200, result);
    } catch (error) {
      return sendJson(res, 500, {
        error: error.message,
        hint: "Single-frame PNG export needs the Docker image, or local npm install plus a Chromium executable."
      });
    }
  }

  if (req.method === "POST" && url.pathname === "/api/presets") {
    const body = await parseBody(req);
    const preset = await savePreset(body.name, body.state || state);
    return sendJson(res, 200, preset);
  }

  return sendJson(res, 404, { error: "API route not found." });
}

async function route(req, res) {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

    if (url.pathname === "/") return redirect(res, "/controller");
    if (url.pathname === "/controller") {
      return serveFile(res, path.join(PUBLIC_DIR, "controller.html"));
    }
    if (url.pathname === "/gfx") {
      return serveFile(res, path.join(PUBLIC_DIR, "gfx.html"));
    }
    if (url.pathname === "/charts") {
      return serveFile(res, path.join(PUBLIC_DIR, "charts.html"));
    }
    if (url.pathname.startsWith("/api/")) {
      return handleApi(req, res, url);
    }
    if (url.pathname.startsWith("/exports/")) {
      const target = safeResolve(EXPORT_DIR, decodeURIComponent(url.pathname.slice("/exports/".length)));
      if (!target || !(await serveFile(res, target))) return sendText(res, 404, "Not found");
      return;
    }

    const target = safeResolve(PUBLIC_DIR, decodeURIComponent(url.pathname));
    if (target && (await serveFile(res, target))) return;
    return sendText(res, 404, "Not found");
  } catch (error) {
    return sendJson(res, 500, { error: error.message });
  }
}

async function listExports() {
  await ensureDirs();
  const entries = await fsp.readdir(EXPORT_DIR, { withFileTypes: true }).catch(() => []);
  const jobs = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(EXPORT_DIR, entry.name);
    const manifestPath = path.join(dir, "manifest.json");
    try {
      const manifest = JSON.parse(await fsp.readFile(manifestPath, "utf8"));
      jobs.push(manifest);
    } catch (error) {
      jobs.push({ jobId: entry.name, folderUrl: `/exports/${entry.name}` });
    }
  }
  return jobs.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
}

function presetIdFromName(name) {
  const base = asString(name, "preset", 80)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || `preset-${Date.now()}`;
}

async function listPresets() {
  await ensureDirs();
  const entries = await fsp.readdir(PRESET_DIR, { withFileTypes: true }).catch(() => []);
  const presets = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    try {
      const preset = JSON.parse(await fsp.readFile(path.join(PRESET_DIR, entry.name), "utf8"));
      presets.push({
        id: preset.id || entry.name.replace(/\.json$/, ""),
        name: preset.name || entry.name.replace(/\.json$/, ""),
        chart: preset.state?.scene?.type || "bar",
        updatedAt: preset.updatedAt || ""
      });
    } catch (error) {
      // Ignore malformed preset files so one bad export does not break the picker.
    }
  }
  return presets.sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
}

async function loadPreset(id) {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return null;
  const file = path.join(PRESET_DIR, `${id}.json`);
  try {
    return JSON.parse(await fsp.readFile(file, "utf8"));
  } catch (error) {
    return null;
  }
}

async function savePreset(name, presetState) {
  await ensureDirs();
  let id = presetIdFromName(name);
  let file = path.join(PRESET_DIR, `${id}.json`);
  if (fs.existsSync(file)) {
    id = `${id}-${crypto.randomBytes(2).toString("hex")}`;
    file = path.join(PRESET_DIR, `${id}.json`);
  }
  const normalized = normalizeState(presetState);
  const preset = {
    id,
    name: asString(name, normalized.scene.name || id, 80),
    updatedAt: new Date().toISOString(),
    state: normalized
  };
  await fsp.writeFile(file, `${JSON.stringify(preset, null, 2)}\n`, "utf8");
  return preset;
}

async function deletePreset(id) {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return false;
  try {
    await fsp.rm(path.join(PRESET_DIR, `${id}.json`), { force: true });
    return true;
  } catch (error) {
    return false;
  }
}

async function exportSequence(options) {
  const { chromium } = require("playwright-core");
  const width = Math.round(asNumber(options.width, state.canvas.width, 320, 7680));
  const height = Math.round(asNumber(options.height, state.canvas.height, 180, 4320));
  const fps = Math.round(asNumber(options.fps, 30, 1, 120));
  const seconds = asNumber(options.seconds, 4, 0.1, 120);
  const frames = Math.round(asNumber(options.frames, fps * seconds, 1, 7200));
  const frameTime = asNumber(options.frameTime, seconds, 0, 86400);
  const singleFrame = Boolean(options.singleFrame);
  const jobId = `${new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14)}-${crypto.randomBytes(3).toString("hex")}`;
  const jobDir = path.join(EXPORT_DIR, jobId);
  const frameName = (index) => `frame_${String(index + 1).padStart(5, "0")}.png`;
  const serverPort = server.address().port;
  const exportState = normalizeState({
    ...state,
    canvas: { ...state.canvas, width, height }
  });
  if (singleFrame) {
    exportState.animation.outActive = false;
    exportState.animation.autoOut = false;
  }

  await fsp.mkdir(jobDir, { recursive: true });

  const launchOptions = {
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  };
  if (process.env.CHROMIUM_PATH) {
    launchOptions.executablePath = process.env.CHROMIUM_PATH;
  }

  const browser = await chromium.launch(launchOptions);
  try {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: 1
    });
    await page.goto(`http://127.0.0.1:${serverPort}/gfx?export=1`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.__gfxReady === true);
    await page.evaluate((nextState) => window.__loadExportState(nextState), exportState);

    for (let index = 0; index < frames; index += 1) {
      const progress = frames === 1 ? 1 : index / (frames - 1);
      const timeSeconds = frames === 1 ? frameTime : index / fps;
      await page.evaluate(
        ({ nextProgress, frame, totalFrames, timeSeconds, durationSeconds }) => window.__renderExportFrame(nextProgress, frame, totalFrames, timeSeconds, durationSeconds),
        { nextProgress: progress, frame: index, totalFrames: frames, timeSeconds, durationSeconds: seconds }
      );
      await page.screenshot({
        path: path.join(jobDir, frameName(index)),
        omitBackground: true,
        animations: "disabled"
      });
    }
  } finally {
    await browser.close();
  }

  const manifest = {
    jobId,
    createdAt: new Date().toISOString(),
    width,
    height,
    fps,
    seconds,
    frameTime,
    frames,
    type: singleFrame ? "frame" : "sequence",
    folderUrl: `/exports/${jobId}`,
    zipUrl: `/api/export/${jobId}/zip`,
    firstFrameUrl: `/exports/${jobId}/${frameName(0)}`,
    pngUrl: `/exports/${jobId}/${frameName(0)}`
  };
  await fsp.writeFile(path.join(jobDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return manifest;
}

const CRC_TABLE = new Uint32Array(256).map((_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return crc >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { dosTime, dosDate };
}

function writeZipLocalHeader(name, file, stamp) {
  const fileName = Buffer.from(name);
  const header = Buffer.alloc(30 + fileName.length);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0, 6);
  header.writeUInt16LE(0, 8);
  header.writeUInt16LE(stamp.dosTime, 10);
  header.writeUInt16LE(stamp.dosDate, 12);
  header.writeUInt32LE(file.crc, 14);
  header.writeUInt32LE(file.size, 18);
  header.writeUInt32LE(file.size, 22);
  header.writeUInt16LE(fileName.length, 26);
  header.writeUInt16LE(0, 28);
  fileName.copy(header, 30);
  return header;
}

function writeZipCentralHeader(name, file, offset, stamp) {
  const fileName = Buffer.from(name);
  const header = Buffer.alloc(46 + fileName.length);
  header.writeUInt32LE(0x02014b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(20, 6);
  header.writeUInt16LE(0, 8);
  header.writeUInt16LE(0, 10);
  header.writeUInt16LE(stamp.dosTime, 12);
  header.writeUInt16LE(stamp.dosDate, 14);
  header.writeUInt32LE(file.crc, 16);
  header.writeUInt32LE(file.size, 20);
  header.writeUInt32LE(file.size, 24);
  header.writeUInt16LE(fileName.length, 28);
  header.writeUInt16LE(0, 30);
  header.writeUInt16LE(0, 32);
  header.writeUInt16LE(0, 34);
  header.writeUInt16LE(0, 36);
  header.writeUInt32LE(0, 38);
  header.writeUInt32LE(offset, 42);
  fileName.copy(header, 46);
  return header;
}

function writeZipEnd(count, centralSize, centralOffset) {
  const header = Buffer.alloc(22);
  header.writeUInt32LE(0x06054b50, 0);
  header.writeUInt16LE(0, 4);
  header.writeUInt16LE(0, 6);
  header.writeUInt16LE(count, 8);
  header.writeUInt16LE(count, 10);
  header.writeUInt32LE(centralSize, 12);
  header.writeUInt32LE(centralOffset, 16);
  header.writeUInt16LE(0, 20);
  return header;
}

async function streamExportZip(res, jobId) {
  if (!/^[a-zA-Z0-9_-]+$/.test(jobId)) return sendText(res, 400, "Invalid export id");
  const jobDir = path.join(EXPORT_DIR, jobId);
  const entries = (await fsp.readdir(jobDir).catch(() => []))
    .filter((name) => /^frame_\d+\.png$/.test(name))
    .sort();
  if (!entries.length) return sendText(res, 404, "Export not found");

  res.writeHead(200, {
    "content-type": "application/zip",
    "content-disposition": `attachment; filename="${jobId}.zip"`,
    "cache-control": "no-store"
  });

  const central = [];
  const stamp = dosDateTime();
  let offset = 0;
  for (const name of entries) {
    const buffer = await fsp.readFile(path.join(jobDir, name));
    const file = { size: buffer.length, crc: crc32(buffer) };
    const local = writeZipLocalHeader(name, file, stamp);
    res.write(local);
    res.write(buffer);
    central.push(writeZipCentralHeader(name, file, offset, stamp));
    offset += local.length + buffer.length;
  }
  const centralOffset = offset;
  for (const header of central) {
    res.write(header);
    offset += header.length;
  }
  res.end(writeZipEnd(central.length, offset - centralOffset, centralOffset));
}

loadState()
  .then(() => {
    server = http.createServer(route);
    server.requestTimeout = 0;
    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Kairix Graphics Builder running at http://localhost:${PORT}`);
      console.log(`Controller: http://localhost:${PORT}/controller`);
      console.log(`OBS GFX: http://localhost:${PORT}/gfx`);
    });
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
