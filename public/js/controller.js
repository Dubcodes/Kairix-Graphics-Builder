(() => {
  const PALETTES = {
    signal: ["#2dd4bf", "#f97316", "#f43f5e", "#a3e635", "#38bdf8", "#facc15"],
    ember: ["#ff6b35", "#f7c59f", "#ef476f", "#06d6a0", "#118ab2", "#ffd166"],
    fresh: ["#22c55e", "#14b8a6", "#eab308", "#f43f5e", "#6366f1", "#f97316"],
    citrus: ["#facc15", "#84cc16", "#fb7185", "#2dd4bf", "#f97316", "#38bdf8"],
    mono: ["#f8fafc", "#94a3b8", "#f97316", "#2dd4bf", "#f43f5e", "#eab308"]
  };
  const CHARTS = [
    "bar", "hbar", "line", "area", "donut", "pie", "circular", "concentric", "cards",
    "callout", "list", "comparison", "timeline", "bubble", "bubbleRace", "scatter",
    "venn", "sunburst", "fan", "windrose", "tape", "gantt", "treemap", "grid",
    "decision", "radar", "chord", "conveyor", "electronics", "lowerThird",
    "titleCard", "counter", "gauge", "progress", "scoreboard", "ticker"
  ];
  const TEMPLATES = ["clean", "broadcast", "neon", "editorial", "minimal", "sports"];
  const EASINGS = ["easeOutCubic", "easeInOutCubic", "backOut", "elasticOut", "expoOut", "linear"];
  const ENTERS = ["rise", "pop", "slide", "wipe", "draw", "drop", "zoom", "spin", "none"];
  const ICONS = ["circle", "diamond", "play", "spark", "sparkle", "target", "water", "fire", "wheel", "power", "flow"];
  const PANEL_PATHS = {
    scene: ["scene.name", "scene.type", "scene.template", "canvas.width", "canvas.height", "canvas.safeMargin"],
    text: ["scene.title", "scene.subtitle", "scene.callout", "scene.note"],
    data: ["data", "appearance.valuePrefix", "appearance.valueSuffix", "appearance.decimals"],
    icons: ["data.icon", "path.icon", "motion.iconMotion", "motion.iconIntensity"],
    animation: ["animation"],
    motion: ["motion"],
    look: ["appearance"],
    path: ["path", "animation.loop"]
  };

  let state = null;
  let saveTimer = null;
  let saving = false;
  let dirty = false;
  let draggingPoint = null;
  let autoOutTimer = null;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  function randomItem(items) {
    return items[Math.floor(Math.random() * items.length)];
  }

  function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function getPath(object, path) {
    return path.split(".").reduce((value, key) => (value ? value[key] : undefined), object);
  }

  function setPath(object, path, value) {
    const parts = path.split(".");
    const last = parts.pop();
    const target = parts.reduce((next, key) => {
      if (!next[key] || typeof next[key] !== "object") next[key] = {};
      return next[key];
    }, object);
    target[last] = value;
  }

  const LOCK_OPEN = `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 10V7a5 5 0 0 1 9.7-1.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path>
      <rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"></rect>
    </svg>`;
  const LOCK_CLOSED = `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path>
      <rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"></rect>
    </svg>`;

  function ensureLocks(target = state) {
    if (!target) return [];
    target.locks = target.locks || {};
    if (!Array.isArray(target.locks.panels)) target.locks.panels = [];
    target.locks.panels = [...new Set(target.locks.panels.filter((panel) => PANEL_PATHS[panel]))];
    target.locks.paths = [];
    return target.locks.panels;
  }

  function pathMatchesLock(path, lockPath) {
    return path === lockPath || path.startsWith(`${lockPath}.`) || lockPath.startsWith(`${path}.`);
  }

  function isLocked(path) {
    return ensureLocks().some((panel) => PANEL_PATHS[panel].some((lockPath) => pathMatchesLock(path, lockPath)));
  }

  function isPanelLocked(panel) {
    return ensureLocks().includes(panel);
  }

  function setPanelLocked(panel, locked) {
    const locks = ensureLocks();
    const index = locks.indexOf(panel);
    if (locked && index === -1 && PANEL_PATHS[panel]) locks.push(panel);
    if (!locked && index !== -1) locks.splice(index, 1);
  }

  function setPathIfUnlocked(path, value) {
    if (isLocked(path)) return false;
    setPath(state, path, value);
    return true;
  }

  function lockButtonHtml(panel) {
    return `<button class="lock-button" type="button" data-lock-panel-button="${escapeHtml(panel)}" title="Lock this panel so random and bulk actions leave it alone">${LOCK_OPEN}</button>`;
  }

  function applyLockedValues(target) {
    if (!state || !target) return target;
    const locks = ensureLocks();
    locks.forEach((panel) => {
      if (panel === "data") {
        target.data = JSON.parse(JSON.stringify(state.data || []));
      }
      if (panel === "icons") {
        const currentData = state.data || [];
        const targetData = target.data || [];
        targetData.forEach((item, index) => {
          const current = currentData.find((entry) => entry.id === item.id) || currentData[index];
          if (current) item.icon = current.icon;
        });
      }
      (PANEL_PATHS[panel] || []).forEach((path) => {
        const value = getPath(state, path);
        if (value !== undefined) setPath(target, path, JSON.parse(JSON.stringify(value)));
      });
    });
    target.locks = { panels: locks.slice(), paths: [] };
    return target;
  }

  function forceNoFades(target = state) {
    if (!target) return false;
    ensureLocks(target);
    target.animation = target.animation || {};
    let changed = false;
    if (target.animation.fadeIn !== false) {
      target.animation.fadeIn = false;
      changed = true;
    }
    if (target.animation.outFade !== false) {
      target.animation.outFade = false;
      changed = true;
    }
    if (target.animation.outStyle === "fade") {
      target.animation.outStyle = "slide";
      changed = true;
    }
    if (target.animation.triggerDelay === undefined) {
      target.animation.triggerDelay = 1000;
      changed = true;
    }
    target.path = target.path || {};
    if (target.path.travelDuration === undefined) {
      target.path.travelDuration = target.animation.pathSpeed || 2200;
      changed = true;
    }
    if (target.path.stepDuration === undefined) {
      target.path.stepDuration = 650;
      changed = true;
    }
    if (target.path.stepIndex === undefined) {
      target.path.stepIndex = 0;
      changed = true;
    }
    if (target.path.smoothMotion === undefined) {
      target.path.smoothMotion = false;
      changed = true;
    }
    if (target.path.curved === undefined) {
      target.path.curved = false;
      changed = true;
    }
    return changed;
  }

  function bumpAnimation() {
    state.animation = state.animation || {};
    state.animation.animationKey = Number(state.animation.animationKey || 0) + 1;
  }

  function coerceInput(input) {
    if (input.dataset.type === "boolean") return input.checked;
    if (input.dataset.type === "number") return Number(input.value);
    return input.value;
  }

  async function api(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: {
        "content-type": "application/json",
        ...(options.headers || {})
      }
    });
    const text = await response.text();
    const body = text ? JSON.parse(text) : {};
    if (!response.ok) {
      throw new Error(body.error || response.statusText);
    }
    return body;
  }

  function setStatus(text) {
    $("#saveStatus").textContent = text;
  }

  function queueSave() {
    dirty = true;
    setStatus("Editing");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 350);
  }

  async function saveNow(force = false) {
    if (!state) return;
    const forced = forceNoFades();
    if (!force && !dirty && !saveTimer && !forced) return;
    if (saving) {
      dirty = true;
      return;
    }
    clearTimeout(saveTimer);
    saveTimer = null;
    saving = true;
    dirty = false;
    setStatus("Saving");
    try {
      const saved = await api("/api/state", {
        method: "POST",
        body: JSON.stringify({ state })
      });
      state.version = saved.version;
      state.updatedAt = saved.updatedAt;
      setStatus("Saved");
    } catch (error) {
      setStatus("Save failed");
      $("#exportResult").textContent = error.message;
    } finally {
      saving = false;
      if (dirty) queueSave();
    }
  }

  function syncFields() {
    $$("[data-path]").forEach((input) => {
      const value = getPath(state, input.dataset.path);
      if (input.dataset.type === "boolean") {
        input.checked = Boolean(value);
      } else {
        input.value = value ?? "";
      }
    });
    $("#exportWidth").value = state.canvas.width;
    $("#exportHeight").value = state.canvas.height;
    renderLocks();
  }

  function decoratePanelLocks() {
    $$("[data-lock-panel]").forEach((section) => {
      if (section.querySelector(".lock-button")) return;
      const panel = section.dataset.lockPanel;
      const heading = section.querySelector("h2");
      if (!heading) return;
      let head = heading.closest(".section-head");
      if (!head || !section.contains(head)) {
        head = document.createElement("div");
        head.className = "section-head";
        heading.before(head);
        head.append(heading);
      }
      let actions = head.querySelector(".button-row");
      if (!actions) {
        actions = document.createElement("div");
        actions.className = "button-row";
        head.append(actions);
      }
      actions.prepend(document.createRange().createContextualFragment(lockButtonHtml(panel)));
    });
  }

  function renderLocks() {
    if (!state) return;
    ensureLocks();
    $$(".lock-button").forEach((button) => {
      const panel = button.dataset.lockPanelButton;
      const locked = isPanelLocked(panel);
      button.classList.toggle("is-locked", locked);
      button.innerHTML = locked ? LOCK_CLOSED : LOCK_OPEN;
      button.setAttribute("aria-pressed", String(locked));
      button.title = locked
        ? "Unlock this panel so random and bulk actions can change it"
        : "Lock this panel so random and bulk actions leave it alone";
    });
    $$("[data-path]").forEach((input) => {
      input.disabled = isLocked(input.dataset.path);
    });
    $$("[data-lock-panel]").forEach((section) => {
      const locked = isPanelLocked(section.dataset.lockPanel);
      section.classList.toggle("is-panel-locked", locked);
      $$("button, input, select, textarea", section).forEach((control) => {
        if (control.classList.contains("lock-button")) return;
        if (control.dataset.path) return;
        control.disabled = locked;
      });
    });
  }

  function renderDataRows() {
    const rows = $("#dataRows");
    rows.innerHTML = "";
    const palette = getActiveColors();

    state.data.forEach((item, index) => {
      const row = document.createElement("div");
      row.className = "data-row";
      row.innerHTML = `
        <label><span>Label</span><input data-field="label" type="text" autocomplete="off"></label>
        <label><span>Value</span><input data-field="value" type="number" step="0.1"></label>
        <label><span>Color</span><input data-field="color" type="color"></label>
        <label><span>Icon</span><select data-field="icon">${ICONS.map((icon) => `<option value="${icon}">${icon}</option>`).join("")}</select></label>
        <button class="button small remove-row" type="button" title="Remove row">Del</button>
      `;
      const labelInput = $('[data-field="label"]', row);
      const valueInput = $('[data-field="value"]', row);
      const colorInput = $('[data-field="color"]', row);
      const iconInput = $('[data-field="icon"]', row);

      labelInput.value = item.label;
      valueInput.value = item.value;
      colorInput.value = item.color || palette[index % palette.length] || "#ffffff";
      iconInput.value = item.icon || "circle";

      labelInput.addEventListener("input", () => {
        if (isPanelLocked("data")) return;
        item.label = labelInput.value;
        queueSave();
      });
      valueInput.addEventListener("input", () => {
        if (isPanelLocked("data")) return;
        item.value = Number(valueInput.value);
        queueSave();
      });
      colorInput.addEventListener("input", () => {
        if (isPanelLocked("data")) return;
        item.color = colorInput.value;
        queueSave();
      });
      iconInput.addEventListener("change", () => {
        if (isPanelLocked("data") || isPanelLocked("icons")) return;
        item.icon = iconInput.value;
        queueSave();
      });
      $(".remove-row", row).addEventListener("click", () => {
        if (isPanelLocked("data")) {
          setStatus("Data locked");
          return;
        }
        state.data.splice(index, 1);
        if (!state.data.length) addDataRow();
        renderDataRows();
        queueSave();
      });

      rows.append(row);
    });
    renderLocks();
  }

  function getActiveColors() {
    if (state.appearance.palette === "custom") return state.appearance.customColors;
    return PALETTES[state.appearance.palette] || PALETTES.signal;
  }

  function renderColorChips() {
    const chips = $("#colorChips");
    chips.innerHTML = "";
    state.appearance.customColors.forEach((color, index) => {
      const input = document.createElement("input");
      input.type = "color";
      input.value = color || "#ffffff";
      input.title = `Custom color ${index + 1}`;
      input.addEventListener("input", () => {
        state.appearance.customColors[index] = input.value;
        if (state.appearance.palette === "custom") renderDataRows();
        queueSave();
      });
      chips.append(input);
    });
  }

  function midpoint(a, b) {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  function archedControl(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    const lift = Math.min(220, length * 0.22);
    return {
      x: (a.x + b.x) / 2 - (dy / length) * lift,
      y: (a.y + b.y) / 2 + (dx / length) * lift
    };
  }

  function pointsToPath(points, curved = false) {
    if (!points.length) return "";
    if (!curved || points.length < 2) {
      return points.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" ");
    }
    const parts = [`M ${points[0].x} ${points[0].y}`];
    for (let index = 1; index < points.length; index += 1) {
      const control = archedControl(points[index - 1], points[index]);
      parts.push(`Q ${control.x} ${control.y} ${points[index].x} ${points[index].y}`);
    }
    return parts.join(" ");
  }

  function pathStepMax() {
    return Math.max(0, (state?.path?.points?.length || 1) - 1);
  }

  function clampPathStep() {
    state.path.stepIndex = Math.max(0, Math.min(pathStepMax(), Math.round(Number(state.path.stepIndex) || 0)));
  }

  function renderPathStepReadout() {
    const readout = $("#pathStepReadout");
    if (!readout) return;
    clampPathStep();
    const stepTime = Math.max(0, Math.round(Number(state.path.stepDuration) || 0));
    readout.textContent = `Step ${state.path.stepIndex} / ${pathStepMax()} - ${stepTime}ms move`;
  }

  function renderPathEditor() {
    const svg = $("#pathEditor");
    const width = state.canvas.width;
    const height = state.canvas.height;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const path = pointsToPath(state.path.points, state.path.curved);
    const pointNodes = state.path.points.map((point, index) => `
      <g class="point" data-index="${index}" transform="translate(${point.x} ${point.y})">
        <circle r="26" fill="#11100f" stroke="${escapeHtml(state.path.color)}" stroke-width="8"></circle>
        <circle r="8" fill="${escapeHtml(state.path.color)}"></circle>
      </g>
    `).join("");

    svg.innerHTML = `
      <rect class="path-hit" x="0" y="0" width="${width}" height="${height}" fill="transparent"></rect>
      ${path ? `<path class="path-line" d="${path}" stroke="rgba(255,255,255,0.22)" stroke-width="${state.path.width + 16}"></path>` : ""}
      ${path ? `<path class="path-line" d="${path}" stroke="${escapeHtml(state.path.color)}" stroke-width="${state.path.width}" ${state.path.dash ? 'stroke-dasharray="34 30"' : ""}></path>` : ""}
      ${pointNodes}
    `;
    renderPathStepReadout();
  }

  function svgPoint(event) {
    const svg = $("#pathEditor");
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const mapped = point.matrixTransform(svg.getScreenCTM().inverse());
    return {
      x: Math.round(Math.max(0, Math.min(state.canvas.width, mapped.x))),
      y: Math.round(Math.max(0, Math.min(state.canvas.height, mapped.y)))
    };
  }

  function bindPathEditor() {
    const svg = $("#pathEditor");
    svg.addEventListener("pointerdown", (event) => {
      if (isPanelLocked("path")) {
        setStatus("Path locked");
        return;
      }
      const pointNode = event.target.closest(".point");
      if (pointNode) {
        draggingPoint = Number(pointNode.dataset.index);
        svg.setPointerCapture(event.pointerId);
      } else {
        state.path.points.push(svgPoint(event));
        renderPathEditor();
        queueSave();
      }
      event.preventDefault();
    });
    svg.addEventListener("pointermove", (event) => {
      if (draggingPoint === null) return;
      if (isPanelLocked("path")) return;
      state.path.points[draggingPoint] = svgPoint(event);
      renderPathEditor();
      queueSave();
    });
    svg.addEventListener("pointerup", (event) => {
      if (draggingPoint !== null) {
        draggingPoint = null;
        if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
      }
    });
    svg.addEventListener("pointerleave", () => {
      draggingPoint = null;
    });
  }

  function addDataRow() {
    state.data.push({
      id: makeId(),
      label: `Item ${state.data.length + 1}`,
      value: 50,
      color: "",
      icon: randomItem(ICONS)
    });
  }

  function renderAll() {
    decoratePanelLocks();
    syncFields();
    renderDataRows();
    renderColorChips();
    renderPathEditor();
    renderIconShowcase();
    renderPresetList();
    renderLocks();
  }

  function renderIconShowcase() {
    const showcase = $("#iconShowcase");
    if (!showcase) return;
    showcase.innerHTML = ICONS.map((icon) => `
      <button class="icon-button" type="button" data-icon="${escapeHtml(icon)}" title="Set all rows and the path to ${escapeHtml(icon)}">
        <span class="icon-swatch">${iconSymbol(icon)}</span>
        <span>${escapeHtml(icon)}</span>
      </button>
    `).join("");
    $$(".icon-button", showcase).forEach((button) => {
      button.addEventListener("click", () => {
        if (isPanelLocked("icons")) {
          setStatus("Icons locked");
          return;
        }
        const icon = button.dataset.icon;
        state.data.forEach((item) => {
          if (isPanelLocked("data")) return;
          item.icon = icon;
        });
        if (!isLocked("path.icon")) state.path.icon = icon;
        renderDataRows();
        syncFields();
        queueSave();
      });
    });
  }

  function iconSymbol(icon) {
    const symbols = {
      circle: "o",
      diamond: "<>",
      play: ">",
      spark: "*",
      sparkle: "+",
      target: "()",
      water: "~",
      fire: "^",
      wheel: "@",
      power: "!",
      flow: "->"
    };
    return symbols[icon] || "●";
  }

  function bindControls() {
    document.addEventListener("click", (event) => {
      const button = event.target.closest(".lock-button");
      if (!button || !state) return;
      event.preventDefault();
      event.stopPropagation();
      const panel = button.dataset.lockPanelButton;
      setPanelLocked(panel, !isPanelLocked(panel));
      renderLocks();
      queueSave();
      setStatus(isPanelLocked(panel) ? "Panel locked" : "Panel unlocked");
    });

    document.addEventListener("input", (event) => {
      const input = event.target.closest("[data-path]");
      if (!input || !state) return;
      if (isLocked(input.dataset.path)) return;
      setPath(state, input.dataset.path, coerceInput(input));
      forceNoFades();
      if (input.dataset.path === "appearance.palette") renderDataRows();
      if (input.dataset.path.startsWith("path.")) renderPathEditor();
      queueSave();
    });

    document.addEventListener("change", (event) => {
      const input = event.target.closest("[data-path]");
      if (!input || !state) return;
      if (isLocked(input.dataset.path)) return;
      setPath(state, input.dataset.path, coerceInput(input));
      forceNoFades();
      if (input.dataset.path === "appearance.palette") renderDataRows();
      if (input.dataset.path.startsWith("path.")) renderPathEditor();
      queueSave();
    });

    $("#addDataButton").addEventListener("click", () => {
      if (isPanelLocked("data")) {
        setStatus("Data locked");
        return;
      }
      addDataRow();
      renderDataRows();
      queueSave();
    });

    $("#randomValuesButton").addEventListener("click", () => {
      if (isPanelLocked("data")) {
        setStatus("Data locked");
        return;
      }
      state.data.forEach((item) => {
        item.value = Math.round(12 + Math.random() * 88);
      });
      bumpAnimation();
      renderDataRows();
      queueSave();
    });

    $("#copyObsButton").addEventListener("click", async () => {
      const value = $("#obsUrl").value;
      try {
        await navigator.clipboard.writeText(value);
        setStatus("URL copied");
      } catch (error) {
        $("#obsUrl").select();
        setStatus("URL selected");
      }
    });

    $("#stepPathButton").addEventListener("click", async () => {
      if (isPanelLocked("path")) {
        setStatus("Path locked");
        return;
      }
      if (!isLocked("path.stepMode")) state.path.stepMode = true;
      state.path.stepIndex = Math.min(pathStepMax(), Number(state.path.stepIndex || 0) + 1);
      renderPathStepReadout();
      syncFields();
      await saveNow(true);
      setStatus("Path stepped");
    });

    $("#previousPathStepButton").addEventListener("click", async () => {
      if (isPanelLocked("path")) {
        setStatus("Path locked");
        return;
      }
      if (!isLocked("path.stepMode")) state.path.stepMode = true;
      state.path.stepIndex = Math.max(0, Number(state.path.stepIndex || 0) - 1);
      renderPathStepReadout();
      syncFields();
      await saveNow(true);
      setStatus("Path stepped back");
    });

    $("#resetPathStepButton").addEventListener("click", async () => {
      if (isPanelLocked("path")) {
        setStatus("Path locked");
        return;
      }
      if (!isLocked("path.stepMode")) state.path.stepMode = true;
      state.path.stepIndex = 0;
      renderPathStepReadout();
      syncFields();
      await saveNow(true);
      setStatus("Path start");
    });

    $("#undoPointButton").addEventListener("click", () => {
      if (isPanelLocked("path")) {
        setStatus("Path locked");
        return;
      }
      state.path.points.pop();
      clampPathStep();
      renderPathEditor();
      queueSave();
    });

    $("#clearPathButton").addEventListener("click", () => {
      if (isPanelLocked("path")) {
        setStatus("Path locked");
        return;
      }
      state.path.points = [];
      state.path.stepIndex = 0;
      renderPathEditor();
      queueSave();
    });

    $("#triggerButton").addEventListener("click", async () => {
      clearTimeout(autoOutTimer);
      await saveNow();
      setStatus("Triggering");
      try {
        state = await api("/api/trigger", { method: "POST", body: "{}" });
        renderAll();
        setStatus("Triggered");
        scheduleAutoOut();
      } catch (error) {
        setStatus("Trigger failed");
        $("#exportResult").textContent = error.message;
      }
    });

    $("#outButton").addEventListener("click", triggerOut);

    $("#surpriseButton").addEventListener("click", async () => {
      const palette = isLocked("appearance.palette") ? state.appearance.palette : randomItem(Object.keys(PALETTES));
      setPathIfUnlocked("scene.type", randomItem(CHARTS));
      setPathIfUnlocked("scene.template", randomItem(TEMPLATES));
      setPathIfUnlocked("appearance.palette", palette);
      setPathIfUnlocked("appearance.glow", Number((Math.random() * 0.55).toFixed(2)));
      setPathIfUnlocked("appearance.cornerRadius", Math.round(4 + Math.random() * 34));
      setPathIfUnlocked("appearance.strokeWidth", Math.round(5 + Math.random() * 15));
      setPathIfUnlocked("animation.easing", randomItem(EASINGS));
      setPathIfUnlocked("animation.enter", randomItem(ENTERS));
      setPathIfUnlocked("animation.duration", Math.round(900 + Math.random() * 1900));
      setPathIfUnlocked("animation.stagger", Math.round(Math.random() * 150));
      setPathIfUnlocked("animation.triggerDelay", 1000);
      setPathIfUnlocked("path.travelDuration", Math.round(1600 + Math.random() * 4800));
      setPathIfUnlocked("path.stepDuration", Math.round(450 + Math.random() * 900));
      if (!isLocked("animation.pathSpeed")) state.animation.pathSpeed = state.path.travelDuration;
      setPathIfUnlocked("path.enabled", Math.random() > 0.35);
      setPathIfUnlocked("path.color", randomItem(PALETTES[palette] || getActiveColors()));
      setPathIfUnlocked("path.icon", randomItem(ICONS));
      setPathIfUnlocked("path.stepMode", false);
      setPathIfUnlocked("path.smoothMotion", Math.random() > 0.45);
      setPathIfUnlocked("path.curved", Math.random() > 0.5);
      setPathIfUnlocked("path.stepIndex", 0);
      if (!isPanelLocked("data")) state.data.forEach((item) => { item.color = ""; });
      if (!isPanelLocked("data") && !isPanelLocked("icons")) {
        state.data.forEach((item) => { item.icon = randomItem(ICONS); });
      }
      bumpAnimation();
      renderAll();
      await saveNow(true);
      setStatus("Surprised");
    });

    $("#resetButton").addEventListener("click", async () => {
      const confirmed = confirm("Reset this project and delete saved exports?");
      if (!confirmed) return;
      setStatus("Resetting");
      try {
        state = await api("/api/reset", { method: "POST", body: "{}" });
        renderAll();
        $("#exportResult").textContent = "";
        setStatus("Reset");
      } catch (error) {
        setStatus("Reset failed");
        $("#exportResult").textContent = error.message;
      }
    });

    $("#exportButton").addEventListener("click", renderExport);
    $("#exportFrameButton").addEventListener("click", renderSingleFrame);
    $("#refreshExportsButton").addEventListener("click", renderExportHistory);
    $("#savePresetButton").addEventListener("click", savePreset);
    $("#loadPresetButton").addEventListener("click", loadPreset);
    $("#deletePresetButton").addEventListener("click", deletePreset);
    $("#downloadPresetButton").addEventListener("click", downloadPreset);
    $("#presetFile").addEventListener("change", importPreset);

    bindPathEditor();
  }

  function scheduleAutoOut() {
    clearTimeout(autoOutTimer);
    if (!state.animation.autoOut) return;
    autoOutTimer = setTimeout(triggerOut, Math.max(0, Number(state.animation.autoOutDelay) || 0));
  }

  async function triggerOut() {
    clearTimeout(autoOutTimer);
    await saveNow();
    setStatus("Out");
    try {
      state = await api("/api/trigger-out", { method: "POST", body: "{}" });
      renderAll();
      setStatus("Out played");
    } catch (error) {
      setStatus("Out failed");
      $("#exportResult").textContent = error.message;
    }
  }

  async function renderPresetList() {
    const select = $("#presetSelect");
    if (!select) return;
    try {
      const { presets } = await api("/api/presets");
      select.innerHTML = presets.length
        ? presets.map((preset) => `<option value="${escapeHtml(preset.id)}">${escapeHtml(preset.name)} (${escapeHtml(preset.chart)})</option>`).join("")
        : '<option value="">No saved presets</option>';
    } catch (error) {
      select.innerHTML = '<option value="">Could not load presets</option>';
    }
  }

  async function savePreset() {
    await saveNow();
    const name = $("#presetName").value.trim() || state.scene.name || "Graphics preset";
    try {
      await api("/api/presets", {
        method: "POST",
        body: JSON.stringify({ name, state })
      });
      await renderPresetList();
      setStatus("Preset saved");
    } catch (error) {
      setStatus("Preset failed");
      $("#exportResult").textContent = error.message;
    }
  }

  async function loadPreset() {
    const id = $("#presetSelect").value;
    if (!id) return;
    try {
      const preset = await api(`/api/presets/${encodeURIComponent(id)}`);
      await applyImportedState(preset.state);
      renderAll();
      setStatus("Preset loaded");
    } catch (error) {
      setStatus("Load failed");
      $("#exportResult").textContent = error.message;
    }
  }

  async function deletePreset() {
    const id = $("#presetSelect").value;
    if (!id) return;
    const confirmed = confirm("Delete this saved preset?");
    if (!confirmed) return;
    try {
      await api(`/api/presets/${encodeURIComponent(id)}`, { method: "DELETE" });
      await renderPresetList();
      setStatus("Preset deleted");
    } catch (error) {
      setStatus("Delete failed");
      $("#exportResult").textContent = error.message;
    }
  }

  function downloadPreset() {
    forceNoFades();
    const blob = new Blob([`${JSON.stringify({ exportedAt: new Date().toISOString(), state }, null, 2)}\n`], {
      type: "application/json"
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${(state.scene.name || "graphics-preset").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function importPreset(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    try {
      const imported = JSON.parse(await file.text());
      await applyImportedState(imported.state || imported);
      renderAll();
      setStatus("Imported");
    } catch (error) {
      setStatus("Import failed");
      $("#exportResult").textContent = error.message;
    } finally {
      event.target.value = "";
    }
  }

  async function applyImportedState(nextState) {
    const imported = JSON.parse(JSON.stringify(nextState || {}));
    imported.animation = imported.animation || {};
    imported.animation.animationKey = Number(imported.animation.animationKey || 0) + 1;
    applyLockedValues(imported);
    forceNoFades(imported);
    state = await api("/api/state", {
      method: "POST",
      body: JSON.stringify({ state: imported })
    });
  }

  async function renderExport() {
    await saveNow();
    const button = $("#exportButton");
    const result = $("#exportResult");
    const payload = {
      width: Number($("#exportWidth").value),
      height: Number($("#exportHeight").value),
      fps: Number($("#exportFps").value),
      seconds: Number($("#exportSeconds").value),
      frameTime: Number($("#exportFrameTime").value)
    };
    button.disabled = true;
    result.textContent = "Rendering frames";
    try {
      const exportJob = await api("/api/export", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      result.innerHTML = `
        Rendered ${exportJob.frames} transparent PNG frames.<br>
        <a href="${escapeHtml(exportJob.zipUrl)}">Download ZIP</a>
        <span> / </span>
        <a href="${escapeHtml(exportJob.firstFrameUrl)}" target="_blank" rel="noreferrer">First frame</a>
      `;
      setStatus("Exported");
      await renderExportHistory();
    } catch (error) {
      result.textContent = error.message;
      setStatus("Export failed");
    } finally {
      button.disabled = false;
    }
  }

  async function renderSingleFrame() {
    await saveNow();
    const button = $("#exportFrameButton");
    const result = $("#exportResult");
    const payload = {
      width: Number($("#exportWidth").value),
      height: Number($("#exportHeight").value),
      fps: Number($("#exportFps").value),
      seconds: Number($("#exportSeconds").value),
      frameTime: Number($("#exportFrameTime").value)
    };
    button.disabled = true;
    result.textContent = "Rendering PNG";
    try {
      const exportJob = await api("/api/export-frame", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      result.innerHTML = `
        Rendered one transparent PNG.<br>
        <a href="${escapeHtml(exportJob.pngUrl)}" target="_blank" rel="noreferrer">Open PNG</a>
      `;
      setStatus("PNG exported");
      await renderExportHistory();
    } catch (error) {
      result.textContent = error.message;
      setStatus("PNG failed");
    } finally {
      button.disabled = false;
    }
  }

  async function renderExportHistory() {
    const history = $("#exportHistory");
    if (!history) return;
    try {
      const { exports } = await api("/api/exports");
      history.innerHTML = exports.slice(0, 6).map((item) => {
        const type = item.type === "frame" ? "PNG" : "Sequence";
        const link = item.type === "frame" ? item.pngUrl || item.firstFrameUrl : item.zipUrl;
        const label = item.type === "frame" ? "Open" : "ZIP";
        return `
          <div class="export-item">
            <div>
              <strong>${escapeHtml(type)} ${escapeHtml(item.width)}x${escapeHtml(item.height)}</strong>
              <span>${escapeHtml(item.frames)} frame${item.frames === 1 ? "" : "s"} / ${escapeHtml(item.createdAt || "")}</span>
            </div>
            <a href="${escapeHtml(link)}" target="_blank" rel="noreferrer">${label}</a>
          </div>
        `;
      }).join("") || '<div class="export-result">No exports yet</div>';
    } catch (error) {
      history.innerHTML = '<div class="export-result">Could not load exports</div>';
    }
  }

  async function boot() {
    try {
      state = await api("/api/state");
      const forced = forceNoFades();
      const chosenChart = new URLSearchParams(window.location.search).get("chart");
      if (chosenChart && CHARTS.includes(chosenChart) && !isLocked("scene.type")) {
        state.scene.type = chosenChart;
        bumpAnimation();
        queueSave();
      } else if (forced) {
        queueSave();
      }
      $("#obsUrl").value = `${window.location.origin}/gfx`;
      bindControls();
      renderAll();
      await renderExportHistory();
      setStatus("Ready");
    } catch (error) {
      setStatus("Load failed");
      $("#exportResult").textContent = error.message;
    }
  }

  boot();
})();
