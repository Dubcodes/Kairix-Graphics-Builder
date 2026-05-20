(() => {
  const svg = document.getElementById("gfxRoot");
  const params = new URLSearchParams(window.location.search);
  const exportMode = params.has("export");

  const PALETTES = {
    signal: ["#2dd4bf", "#f97316", "#f43f5e", "#a3e635", "#38bdf8", "#facc15"],
    ember: ["#ff6b35", "#f7c59f", "#ef476f", "#06d6a0", "#118ab2", "#ffd166"],
    fresh: ["#22c55e", "#14b8a6", "#eab308", "#f43f5e", "#6366f1", "#f97316"],
    citrus: ["#facc15", "#84cc16", "#fb7185", "#2dd4bf", "#f97316", "#38bdf8"],
    mono: ["#f8fafc", "#94a3b8", "#f97316", "#2dd4bf", "#f43f5e", "#eab308"]
  };

  const EASING = {
    linear: (t) => t,
    easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
    easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    backOut: (t) => {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },
    elasticOut: (t) => {
      if (t === 0 || t === 1) return t;
      return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
    },
    expoOut: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t))
  };

  let state = null;
  let animation = {
    start: performance.now(),
    from: [],
    to: [],
    key: -1
  };
  let currentSeries = [];
  let lastAnimationKey = -1;
  let lastOutKey = -1;
  let renderClock = 0;
  let currentPathMotion = 0;
  let pathStepAnimation = {
    from: 0,
    to: 0,
    start: performance.now(),
    duration: 650
  };

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function smoothStep(value) {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
  }

  function lerp(from, to, amount) {
    return from + (to - from) * amount;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function hexToRgb(hex) {
    const clean = String(hex || "").replace("#", "");
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 255, g: 255, b: 255 };
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16)
    };
  }

  function rgbToHex({ r, g, b }) {
    return `#${[r, g, b].map((part) => clamp(Math.round(part), 0, 255).toString(16).padStart(2, "0")).join("")}`;
  }

  function mixColor(hex, other, amount) {
    const a = hexToRgb(hex);
    const b = hexToRgb(other);
    return rgbToHex({
      r: lerp(a.r, b.r, amount),
      g: lerp(a.g, b.g, amount),
      b: lerp(a.b, b.b, amount)
    });
  }

  function rgba(hex, alpha) {
    const color = hexToRgb(hex);
    return `rgba(${color.r},${color.g},${color.b},${alpha})`;
  }

  function relativeLuminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const channel = (value) => {
      const next = value / 255;
      return next <= 0.03928 ? next / 12.92 : Math.pow((next + 0.055) / 1.055, 2.4);
    };
    return channel(r) * 0.2126 + channel(g) * 0.7152 + channel(b) * 0.0722;
  }

  function contrastText(hex) {
    const light = relativeLuminance(hex) > 0.48;
    return {
      fill: light ? "#15110d" : "#ffffff",
      stroke: light ? "rgba(255,255,255,0.42)" : "rgba(0,0,0,0.42)"
    };
  }

  function palette() {
    if (!state) return PALETTES.signal;
    if (state.appearance.palette === "custom") return state.appearance.customColors;
    return PALETTES[state.appearance.palette] || PALETTES.signal;
  }

  function forceNoFades(next) {
    if (!next) return next;
    next.animation = next.animation || {};
    next.animation.fadeIn = false;
    next.animation.outFade = false;
    if (next.animation.outStyle === "fade") next.animation.outStyle = "slide";
    if (next.animation.triggerDelay === undefined) next.animation.triggerDelay = 1000;
    next.path = next.path || {};
    if (next.path.travelDuration === undefined) next.path.travelDuration = next.animation.pathSpeed || 2200;
    if (next.path.stepDuration === undefined) next.path.stepDuration = 650;
    if (next.path.stepIndex === undefined) next.path.stepIndex = 0;
    if (next.path.smoothMotion === undefined) next.path.smoothMotion = false;
    if (next.path.curved === undefined) next.path.curved = false;
    return next;
  }

  function itemColor(item, index) {
    return item.color || palette()[index % palette().length] || "#ffffff";
  }

  function ease(amount) {
    const fn = EASING[state?.animation?.easing] || EASING.easeOutCubic;
    return clamp(fn(clamp(amount, 0, 1)), 0, 1.25);
  }

  function formatValue(seriesItem) {
    const appearance = state.appearance;
    const value = state.animation.countUp === false ? seriesItem.target : seriesItem.displayValue;
    const decimals = Math.max(0, Math.min(4, Number(appearance.decimals) || 0));
    return `${appearance.valuePrefix || ""}${Number(value || 0).toFixed(decimals)}${appearance.valueSuffix || ""}`;
  }

  function truncate(value, max) {
    const text = String(value ?? "");
    return text.length > max ? `${text.slice(0, max - 3)}...` : text;
  }

  function text(x, y, content, size, options = {}) {
    const attrs = [
      `x="${x}"`,
      `y="${y}"`,
      `font-size="${size}"`,
      `fill="${options.fill || "#ffffff"}"`,
      `font-weight="${options.weight || 700}"`,
      `text-anchor="${options.anchor || "start"}"`,
      `dominant-baseline="${options.baseline || "auto"}"`,
      'letter-spacing="0"'
    ];
    if (options.opacity !== undefined) attrs.push(`opacity="${options.opacity}"`);
    if (options.stroke) {
      attrs.push(`stroke="${options.stroke}"`);
      attrs.push(`stroke-width="${options.strokeWidth || 4}"`);
      attrs.push('paint-order="stroke fill"');
      attrs.push('stroke-linejoin="round"');
    }
    return `<text ${attrs.join(" ")}>${escapeHtml(content)}</text>`;
  }

  function wrapText(content, maxChars, maxLines = 3) {
    const words = String(content || "").split(/\s+/).filter(Boolean);
    const lines = [];
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (next.length > maxChars && current) {
        lines.push(current);
        current = word;
      } else {
        current = next;
      }
      if (lines.length === maxLines) break;
    }
    if (current && lines.length < maxLines) lines.push(current);
    return lines.length ? lines : [""];
  }

  function style() {
    const colors = palette();
    const first = colors[0] || "#ffffff";
    const second = colors[1] || "#f97316";
    const base = {
      text: "#fffaf3",
      muted: "#d8cdc2",
      faint: "rgba(255,255,255,0.16)",
      panel: "rgba(18,16,15,0.68)",
      panelLine: "rgba(255,255,255,0.16)",
      shadow: rgba(first, state.appearance.glow || 0.25),
      first,
      second
    };
    if (state.scene.template === "minimal") {
      base.panel = "rgba(255,255,255,0.02)";
      base.panelLine = "rgba(255,255,255,0.11)";
      base.muted = "#c8c0b8";
    }
    if (state.scene.template === "broadcast") {
      base.panel = "rgba(8,10,12,0.62)";
      base.panelLine = rgba(second, 0.48);
      base.muted = "#dce7e5";
    }
    if (state.scene.template === "neon") {
      base.panel = "rgba(4,8,10,0.46)";
      base.panelLine = rgba(first, 0.42);
      base.shadow = rgba(first, 0.65);
    }
    if (state.scene.template === "editorial") {
      base.text = "#fff7ed";
      base.muted = "#f4d8be";
      base.panel = "rgba(36,24,18,0.54)";
    }
    if (state.scene.template === "sports") {
      base.text = "#ffffff";
      base.panel = "rgba(0,0,0,0.58)";
      base.panelLine = rgba(second, 0.46);
    }
    return base;
  }

  function renderIcon(kind, x, y, size, color, opacity = 1) {
    const speed = Number(state?.motion?.wiggleSpeed) || 0.8;
    const intensity = state?.motion?.iconMotion ? Number(state?.motion?.iconIntensity || 1) : 0;
    const pulse = Math.sin(renderClock * speed * Math.PI * 2 + x * 0.01 + y * 0.01) * intensity;
    const spin = (renderClock * speed * 180) % 360;
    const stroke = `stroke="${color}" stroke-width="${Math.max(3, size * 0.13)}"`;
    const fill = `fill="${color}"`;
    const common = `opacity="${opacity}"`;
    if (kind === "water") {
      const wave = pulse * size * 0.18;
      return `
        <g ${common} transform="translate(${x} ${y})">
          <path d="M ${-size} ${wave} C ${-size * 0.5} ${-size * 0.45 + wave} ${-size * 0.1} ${size * 0.45 + wave} ${size * 0.35} ${wave} S ${size * 0.85} ${-size * 0.45 + wave} ${size} ${wave}" fill="none" ${stroke} stroke-linecap="round"></path>
          <path d="M ${-size * 0.82} ${size * 0.42 + wave} C ${-size * 0.3} ${size * 0.06 + wave} ${size * 0.1} ${size * 0.78 + wave} ${size * 0.8} ${size * 0.36 + wave}" fill="none" ${stroke} stroke-linecap="round" opacity="0.72"></path>
        </g>
      `;
    }
    if (kind === "fire") {
      const lift = pulse * size * 0.1;
      return `
        <g ${common} transform="translate(${x} ${y - lift}) scale(${1 + pulse * 0.03} ${1 + Math.abs(pulse) * 0.09})">
          <path d="M 0 ${size} C ${-size * 0.9} ${size * 0.25} ${-size * 0.22} ${-size * 0.16} ${-size * 0.05} ${-size} C ${size * 0.2} ${-size * 0.38} ${size} ${size * 0.1} 0 ${size} Z" fill="#f97316"></path>
          <path d="M 0 ${size * 0.72} C ${-size * 0.44} ${size * 0.26} ${-size * 0.04} ${-size * 0.06} ${size * 0.12} ${-size * 0.48} C ${size * 0.28} ${-size * 0.02} ${size * 0.48} ${size * 0.28} 0 ${size * 0.72} Z" fill="#facc15"></path>
        </g>
      `;
    }
    if (kind === "wheel") {
      const spokes = Array.from({ length: 8 }, (_, index) => {
        const angle = index * 45;
        return `<line x1="0" y1="0" x2="${size * 0.78}" y2="0" transform="rotate(${angle})" ${stroke} stroke-linecap="round"></line>`;
      }).join("");
      return `
        <g ${common} transform="translate(${x} ${y}) rotate(${spin})">
          <circle r="${size}" fill="none" ${stroke}></circle>
          ${spokes}
          <circle r="${size * 0.16}" ${fill}></circle>
        </g>
      `;
    }
    if (kind === "sparkle") {
      const s = size * (1 + Math.abs(pulse) * 0.16);
      return `<path ${common} d="M ${x} ${y - s} L ${x + s * 0.2} ${y - s * 0.2} L ${x + s} ${y} L ${x + s * 0.2} ${y + s * 0.2} L ${x} ${y + s} L ${x - s * 0.2} ${y + s * 0.2} L ${x - s} ${y} L ${x - s * 0.2} ${y - s * 0.2} Z" ${fill}></path>`;
    }
    if (kind === "power" || kind === "flow") {
      const dx = kind === "flow" ? pulse * size * 0.22 : 0;
      return `
        <g ${common} transform="translate(${dx} 0)">
          <path d="M ${x - size * 0.18} ${y - size} L ${x + size * 0.5} ${y - size * 0.12} L ${x + size * 0.08} ${y - size * 0.12} L ${x + size * 0.22} ${y + size} L ${x - size * 0.56} ${y + size * 0.02} L ${x - size * 0.08} ${y + size * 0.02} Z" ${fill}></path>
        </g>
      `;
    }
    if (kind === "diamond") {
      return `<path ${common} d="M ${x} ${y - size} L ${x + size} ${y} L ${x} ${y + size} L ${x - size} ${y} Z" ${fill}></path>`;
    }
    if (kind === "play") {
      return `<path ${common} d="M ${x - size * 0.55} ${y - size * 0.72} L ${x + size * 0.82} ${y} L ${x - size * 0.55} ${y + size * 0.72} Z" ${fill}></path>`;
    }
    if (kind === "spark") {
      return `<path ${common} d="M ${x} ${y - size} L ${x + size * 0.22} ${y - size * 0.22} L ${x + size} ${y} L ${x + size * 0.22} ${y + size * 0.22} L ${x} ${y + size} L ${x - size * 0.22} ${y + size * 0.22} L ${x - size} ${y} L ${x - size * 0.22} ${y - size * 0.22} Z" ${fill}></path>`;
    }
    if (kind === "target") {
      return `
        <circle ${common} cx="${x}" cy="${y}" r="${size}" fill="none" ${stroke}></circle>
        <circle ${common} cx="${x}" cy="${y}" r="${size * 0.45}" fill="none" ${stroke}></circle>
        <circle ${common} cx="${x}" cy="${y}" r="${size * 0.14}" ${fill}></circle>
      `;
    }
    return `<circle ${common} cx="${x}" cy="${y}" r="${size}" ${fill}></circle>`;
  }

  function defs(series) {
    const colors = palette();
    const glowColor = colors[0] || "#ffffff";
    const gradients = series.map((entry, index) => {
      const color = itemColor(entry.item, index);
      const bright = mixColor(color, "#ffffff", 0.18);
      return `
        <linearGradient id="grad-${index}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${bright}"></stop>
          <stop offset="100%" stop-color="${color}"></stop>
        </linearGradient>
      `;
    }).join("");
    return `
      <defs>
        ${gradients}
        <filter id="soft-glow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="${10 + (state.appearance.glow || 0) * 24}" result="blur"></feGaussianBlur>
          <feFlood flood-color="${glowColor}" flood-opacity="${state.appearance.glow || 0.25}"></feFlood>
          <feComposite in2="blur" operator="in"></feComposite>
          <feMerge>
            <feMergeNode></feMergeNode>
            <feMergeNode in="SourceGraphic"></feMergeNode>
          </feMerge>
        </filter>
        <clipPath id="line-clip"><rect id="line-clip-rect" x="0" y="0" width="0" height="0"></rect></clipPath>
      </defs>
    `;
  }

  function chartArea(width, height) {
    const margin = Number(state.canvas.safeMargin) || 96;
    const top = state.scene.title || state.scene.subtitle ? 190 : 130;
    const bottom = state.scene.note ? 150 : 110;
    return {
      x: margin,
      y: top,
      w: width - margin * 2,
      h: Math.max(220, height - top - bottom)
    };
  }

  function renderHeader(width) {
    const s = style();
    const margin = Number(state.canvas.safeMargin) || 96;
    const title = state.scene.title || state.scene.name || "";
    const subtitle = state.scene.subtitle || "";
    let output = "";
    if (title) output += text(margin, 82, title, 62, { fill: s.text, weight: 900 });
    if (subtitle) output += text(margin, 128, subtitle, 28, { fill: s.muted, weight: 700 });
    if (state.appearance.showLegend && state.scene.type !== "cards" && state.scene.type !== "callout") {
      output += renderLegend(width);
    }
    return output;
  }

  function renderLegend(width) {
    const entries = state.data.slice(0, 6);
    const margin = Number(state.canvas.safeMargin) || 96;
    const y = 150;
    const slot = Math.max(150, (width - margin * 2) / Math.max(1, entries.length));
    return entries.map((item, index) => {
      const x = margin + index * slot;
      const color = itemColor(item, index);
      return `
        <g opacity="0.86">
          ${renderIcon(item.icon, x + 14, y - 8, 10, color)}
          ${text(x + 34, y, truncate(item.label, 16), 20, { fill: style().muted, weight: 700 })}
        </g>
      `;
    }).join("");
  }

  function renderGrid(area) {
    if (!state.appearance.showGrid) return "";
    const lines = [];
    for (let i = 0; i <= 4; i += 1) {
      const y = area.y + (area.h / 4) * i;
      lines.push(`<line x1="${area.x}" y1="${y}" x2="${area.x + area.w}" y2="${y}" stroke="rgba(255,255,255,0.13)" stroke-width="2"></line>`);
    }
    return `<g>${lines.join("")}</g>`;
  }

  function enterTransform(progress) {
    const type = state.animation.enter;
    const amount = clamp(progress, 0, 1);
    const opacity = 1;
    if (type === "none") return { transform: "", opacity: 1 };
    if (type === "slide") return { transform: `translate(${(1 - amount) * -80} 0)`, opacity };
    if (type === "pop" || type === "zoom") return { transform: `scale(${0.88 + amount * 0.12})`, opacity };
    if (type === "spin") return { transform: `rotate(${(1 - amount) * -8}) scale(${0.94 + amount * 0.06})`, opacity };
    if (type === "drop") return { transform: `translate(0 ${(1 - amount) * -90})`, opacity };
    if (type === "wipe" || type === "draw") return { transform: "", opacity };
    return { transform: `translate(0 ${(1 - amount) * 44})`, opacity };
  }

  function animatedOpacity(progress, start = 0) {
    return 1;
  }

  function wiggleTransform(target, seed = 0) {
    if (!state?.motion?.wiggleEnabled) return "";
    const wanted = state.motion.wiggleTarget || "chart";
    if (wanted !== "all" && wanted !== target) return "";
    const amount = Number(state.motion.wiggleAmount) || 0;
    if (!amount) return "";
    const speed = Number(state.motion.wiggleSpeed) || 0.8;
    const phase = renderClock * speed * Math.PI * 2 + seed;
    const x = Math.sin(phase) * amount;
    const y = Math.cos(phase * 0.83) * amount * 0.42;
    const rotate = Math.sin(phase * 0.7) * amount * 0.06;
    return `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rotate.toFixed(2)})`;
  }

  function exitTransform(progress, width, height) {
    const type = state.animation.outStyle === "fade" ? "slide" : state.animation.outStyle || "slide";
    const amount = clamp(progress, 0, 1);
    const opacity = 1;
    const cx = width / 2;
    const cy = height / 2;
    if (amount <= 0 || type === "none") return { transform: "", opacity: 1 };
    if (type === "fade") return { transform: "", opacity };
    if (type === "drop") return { transform: `translate(0 ${amount * 140})`, opacity };
    if (type === "zoom") {
      const scale = 1 - amount * 0.18;
      return { transform: `translate(${cx} ${cy}) scale(${scale}) translate(${-cx} ${-cy})`, opacity };
    }
    if (type === "spin") {
      const scale = 1 - amount * 0.12;
      return { transform: `translate(${cx} ${cy}) rotate(${amount * 9}) scale(${scale}) translate(${-cx} ${-cy})`, opacity };
    }
    if (type === "wipe") return { transform: "", opacity };
    return { transform: `translate(${amount * 120} 0)`, opacity };
  }

  function renderBars(series, area, overall) {
    const max = Math.max(1, ...series.map((entry) => Math.abs(entry.target)));
    const gap = clamp(area.w * 0.026, 16, 42);
    const barW = Math.max(16, (area.w - gap * (series.length - 1)) / Math.max(1, series.length));
    const base = area.y + area.h;
    const radius = state.appearance.cornerRadius;
    const s = style();
    const enter = enterTransform(overall);

    const bars = series.map((entry, index) => {
      const x = area.x + index * (barW + gap);
      const height = clamp(Math.abs(entry.value) / max, 0, 1) * area.h;
      const y = base - height;
      const color = itemColor(entry.item, index);
      const labelSize = series.length > 8 ? 20 : 25;
      return `
        <g opacity="${animatedOpacity(entry.progress, 0.24)}">
          <rect x="${x}" y="${y}" width="${barW}" height="${height}" rx="${Math.min(radius, barW / 2)}" fill="url(#grad-${index})" filter="url(#soft-glow)" opacity="${state.appearance.opacity}"></rect>
          ${state.appearance.showValues ? text(x + barW / 2, y - 20, formatValue(entry), 29, { anchor: "middle", fill: s.text, weight: 900 }) : ""}
          ${state.appearance.showLabels ? text(x + barW / 2, base + 42, truncate(entry.item.label, 14), labelSize, { anchor: "middle", fill: s.muted, weight: 800 }) : ""}
          ${state.appearance.showLabels ? renderIcon(entry.item.icon, x + barW / 2, base + 76, 12, color, 0.95) : ""}
        </g>
      `;
    }).join("");

    return `<g transform="${enter.transform}" opacity="${enter.opacity}">${bars}</g>`;
  }

  function renderHorizontalBars(series, area, overall) {
    const max = Math.max(1, ...series.map((entry) => Math.abs(entry.target)));
    const rowGap = clamp(area.h * 0.035, 14, 28);
    const rowH = (area.h - rowGap * (series.length - 1)) / Math.max(1, series.length);
    const labelW = clamp(area.w * 0.26, 210, 360);
    const barX = area.x + labelW;
    const barW = area.w - labelW;
    const radius = state.appearance.cornerRadius;
    const s = style();
    const enter = enterTransform(overall);

    const rows = series.map((entry, index) => {
      const y = area.y + index * (rowH + rowGap);
      const width = clamp(Math.abs(entry.value) / max, 0, 1) * barW;
      const color = itemColor(entry.item, index);
      return `
        <g opacity="${animatedOpacity(entry.progress, 0.26)}">
          ${renderIcon(entry.item.icon, area.x + 20, y + rowH / 2, Math.min(18, rowH * 0.28), color)}
          ${state.appearance.showLabels ? text(area.x + 50, y + rowH / 2 + 8, truncate(entry.item.label, 20), Math.min(30, rowH * 0.35), { fill: s.text, weight: 900 }) : ""}
          <rect x="${barX}" y="${y}" width="${barW}" height="${rowH}" rx="${Math.min(radius, rowH / 2)}" fill="rgba(255,255,255,0.09)"></rect>
          <rect x="${barX}" y="${y}" width="${width}" height="${rowH}" rx="${Math.min(radius, rowH / 2)}" fill="url(#grad-${index})" filter="url(#soft-glow)" opacity="${state.appearance.opacity}"></rect>
          ${state.appearance.showValues ? text(barX + Math.max(width + 24, 70), y + rowH / 2 + 9, formatValue(entry), Math.min(34, rowH * 0.4), { fill: s.muted, weight: 900 }) : ""}
        </g>
      `;
    }).join("");

    return `<g transform="${enter.transform}" opacity="${enter.opacity}">${rows}</g>`;
  }

  function renderLine(series, area, overall, filled = false) {
    const max = Math.max(1, ...series.map((entry) => Math.abs(entry.target)));
    const s = style();
    const color = palette()[0] || "#ffffff";
    const step = series.length <= 1 ? 0 : area.w / (series.length - 1);
    const points = series.map((entry, index) => ({
      x: area.x + step * index,
      y: area.y + area.h - clamp(Math.abs(entry.value) / max, 0, 1) * area.h,
      entry
    }));
    const d = points.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" ");
    const areaPath = `${d} L ${area.x + area.w} ${area.y + area.h} L ${area.x} ${area.y + area.h} Z`;
    const clipWidth = area.w * clamp(overall, 0, 1);
    const pointNodes = points.filter((point) => point.x <= area.x + clipWidth + 2).map((point, index) => `
      <g>
        <circle cx="${point.x}" cy="${point.y}" r="15" fill="${itemColor(point.entry.item, index)}" filter="url(#soft-glow)"></circle>
        ${state.appearance.showValues ? text(point.x, point.y - 28, formatValue(point.entry), 24, { anchor: "middle", fill: s.text, weight: 900 }) : ""}
        ${state.appearance.showLabels ? text(point.x, area.y + area.h + 44, truncate(point.entry.item.label, 12), 22, { anchor: "middle", fill: s.muted, weight: 800 }) : ""}
      </g>
    `).join("");

    return `
      <clipPath id="active-line-clip"><rect x="${area.x}" y="${area.y - 80}" width="${clipWidth}" height="${area.h + 180}"></rect></clipPath>
      <g clip-path="url(#active-line-clip)">
        ${filled ? `<path d="${areaPath}" fill="${rgba(color, 0.18)}"></path>` : ""}
        <path d="${d}" fill="none" stroke="${color}" stroke-width="${state.appearance.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" filter="url(#soft-glow)"></path>
      </g>
      ${pointNodes}
    `;
  }

  function renderDonut(series, area, overall) {
    const total = Math.max(1, series.reduce((sum, entry) => sum + Math.abs(entry.value), 0));
    const targetTotal = Math.max(1, series.reduce((sum, entry) => sum + Math.abs(entry.target), 0));
    const cx = area.x + area.w * 0.42;
    const cy = area.y + area.h * 0.52;
    const radius = Math.min(area.w, area.h) * 0.31;
    const stroke = Math.max(34, radius * 0.18);
    const circumference = Math.PI * 2 * radius;
    const s = style();
    let offset = 0;
    const rings = series.map((entry, index) => {
      const share = Math.abs(entry.value) / total;
      const arc = circumference * share * clamp(overall, 0, 1);
      const dashOffset = -offset * circumference;
      offset += Math.abs(entry.target) / targetTotal;
      return `
        <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${itemColor(entry.item, index)}" stroke-width="${stroke}" stroke-dasharray="${arc} ${circumference}" stroke-dashoffset="${dashOffset}" transform="rotate(-90 ${cx} ${cy})" stroke-linecap="round" filter="url(#soft-glow)"></circle>
      `;
    }).join("");
    const legend = series.map((entry, index) => {
      const x = area.x + area.w * 0.68;
      const y = area.y + area.h * 0.22 + index * 54;
      return `
        <g>
          ${renderIcon(entry.item.icon, x, y - 8, 13, itemColor(entry.item, index))}
          ${text(x + 32, y, truncate(entry.item.label, 18), 24, { fill: s.text, weight: 900 })}
          ${state.appearance.showValues ? text(x + 270, y, formatValue(entry), 24, { fill: s.muted, weight: 900 }) : ""}
        </g>
      `;
    }).join("");

    return `
      <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="rgba(255,255,255,0.1)" stroke-width="${stroke}"></circle>
      ${rings}
      ${text(cx, cy - 6, formatValue({ displayValue: total, target: targetTotal }), 54, { anchor: "middle", fill: s.text, weight: 900, baseline: "middle" })}
      ${text(cx, cy + 48, "total", 24, { anchor: "middle", fill: s.muted, weight: 800, baseline: "middle" })}
      ${legend}
    `;
  }

  function renderCards(series, area, overall) {
    const s = style();
    const columns = series.length > 4 ? 3 : 2;
    const gap = 28;
    const rows = Math.ceil(series.length / columns);
    const cardW = (area.w - gap * (columns - 1)) / columns;
    const cardH = Math.min(190, (area.h - gap * (rows - 1)) / rows);
    const radius = state.appearance.cornerRadius;
    return series.map((entry, index) => {
      const col = index % columns;
      const row = Math.floor(index / columns);
      const x = area.x + col * (cardW + gap);
      const y = area.y + row * (cardH + gap) + (1 - entry.progress) * 28;
      const color = itemColor(entry.item, index);
      return `
        <g opacity="${animatedOpacity(entry.progress, 0.25)}">
          <rect x="${x}" y="${y}" width="${cardW}" height="${cardH}" rx="${radius}" fill="${s.panel}" stroke="${s.panelLine}" stroke-width="2"></rect>
          ${renderIcon(entry.item.icon, x + 48, y + 54, 24, color)}
          ${text(x + 90, y + 68, truncate(entry.item.label, 22), 26, { fill: s.muted, weight: 800 })}
          ${text(x + 44, y + cardH - 44, formatValue(entry), 64, { fill: s.text, weight: 900 })}
        </g>
      `;
    }).join("");
  }

  function renderCallout(series, area, overall) {
    const s = style();
    const color = palette()[0] || "#ffffff";
    const lines = wrapText(state.scene.callout || state.scene.title || "Type a callout", 28, 4);
    const first = series[0] || { displayValue: 0, target: 0, item: { icon: "spark" }, progress: overall };
    const lineNodes = lines.map((line, index) => (
      text(area.x + 58, area.y + 126 + index * 74, line, 62, { fill: s.text, weight: 900 })
    )).join("");
    return `
      <g opacity="${animatedOpacity(overall, 0)}">
        <rect x="${area.x}" y="${area.y}" width="${area.w}" height="${area.h}" rx="${state.appearance.cornerRadius}" fill="${s.panel}" stroke="${s.panelLine}" stroke-width="2"></rect>
        <rect x="${area.x}" y="${area.y}" width="14" height="${area.h}" rx="7" fill="${color}" filter="url(#soft-glow)"></rect>
        ${renderIcon(first.item.icon, area.x + 70, area.y + 58, 24, color)}
        ${text(area.x + 112, area.y + 70, state.scene.subtitle || state.scene.name, 28, { fill: s.muted, weight: 800 })}
        ${lineNodes}
        ${state.appearance.showValues ? text(area.x + area.w - 70, area.y + area.h - 62, formatValue(first), 82, { anchor: "end", fill: color, weight: 900 }) : ""}
      </g>
    `;
  }

  function polarPoint(cx, cy, radius, angle) {
    const radians = (angle - 90) * Math.PI / 180;
    return {
      x: cx + radius * Math.cos(radians),
      y: cy + radius * Math.sin(radians)
    };
  }

  function wedgePath(cx, cy, inner, outer, startAngle, endAngle) {
    const startOuter = polarPoint(cx, cy, outer, endAngle);
    const endOuter = polarPoint(cx, cy, outer, startAngle);
    const startInner = polarPoint(cx, cy, inner, startAngle);
    const endInner = polarPoint(cx, cy, inner, endAngle);
    const large = endAngle - startAngle <= 180 ? 0 : 1;
    return [
      `M ${startOuter.x} ${startOuter.y}`,
      `A ${outer} ${outer} 0 ${large} 0 ${endOuter.x} ${endOuter.y}`,
      `L ${startInner.x} ${startInner.y}`,
      `A ${inner} ${inner} 0 ${large} 1 ${endInner.x} ${endInner.y}`,
      "Z"
    ].join(" ");
  }

  function renderPie(series, area, overall) {
    const total = Math.max(1, series.reduce((sum, entry) => sum + Math.abs(entry.target), 0));
    const cx = area.x + area.w * 0.42;
    const cy = area.y + area.h * 0.53;
    const radius = Math.min(area.w, area.h) * 0.36;
    let angle = 0;
    const slices = series.map((entry, index) => {
      const share = Math.abs(entry.target) / total;
      const start = angle;
      const end = angle + share * 360 * clamp(overall, 0, 1);
      angle += share * 360;
      const mid = (start + end) / 2;
      const label = polarPoint(cx, cy, radius * 0.68, mid);
      const color = itemColor(entry.item, index);
      const contrast = contrastText(color);
      return `
        <path d="${wedgePath(cx, cy, 0.1, radius, start, end)}" fill="${color}" opacity="${animatedOpacity(entry.progress, 0.86)}" filter="url(#soft-glow)"></path>
        ${state.appearance.showValues ? text(label.x, label.y, formatValue(entry), 28, { anchor: "middle", fill: contrast.fill, stroke: contrast.stroke, strokeWidth: 5, weight: 900, baseline: "middle" }) : ""}
      `;
    }).join("");
    return `${slices}${renderList(series, { x: area.x + area.w * 0.7, y: area.y + 80, w: area.w * 0.26, h: area.h - 120 }, overall, true)}`;
  }

  function renderConcentric(series, area, overall) {
    const max = Math.max(1, ...series.map((entry) => Math.abs(entry.target)));
    const cx = area.x + area.w * 0.5;
    const cy = area.y + area.h * 0.54;
    const baseRadius = Math.min(area.w, area.h) * 0.13;
    const gap = Math.min(area.w, area.h) * 0.065;
    const stroke = Math.max(16, gap * 0.45);
    return series.map((entry, index) => {
      const radius = baseRadius + index * gap;
      const circumference = 2 * Math.PI * radius;
      const arc = circumference * clamp(Math.abs(entry.value) / max, 0, 1);
      const label = polarPoint(cx, cy, radius, 115);
      return `
        <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="${stroke}"></circle>
        <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${itemColor(entry.item, index)}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${arc} ${circumference}" transform="rotate(-90 ${cx} ${cy})" filter="url(#soft-glow)"></circle>
        ${text(label.x, label.y, truncate(entry.item.label, 12), 20, { anchor: "middle", fill: s.muted, weight: 800 })}
      `;
    }).join("");
  }

  function renderList(series, area, overall, compact = false) {
    const s = style();
    const rowH = compact ? 46 : Math.min(78, area.h / Math.max(1, series.length));
    return series.map((entry, index) => {
      const y = area.y + index * rowH + (1 - entry.progress) * 18;
      const color = itemColor(entry.item, index);
      return `
        <g opacity="${animatedOpacity(entry.progress, 0.2)}">
          <rect x="${area.x}" y="${y}" width="${area.w}" height="${rowH - 8}" rx="${Math.min(16, state.appearance.cornerRadius)}" fill="${s.panel}" stroke="${s.panelLine}" stroke-width="2"></rect>
          ${renderIcon(entry.item.icon, area.x + 30, y + rowH * 0.5 - 3, compact ? 10 : 17, color)}
          ${text(area.x + (compact ? 54 : 66), y + rowH * 0.5 + 6, truncate(entry.item.label, compact ? 13 : 28), compact ? 18 : 28, { fill: s.text, weight: 900 })}
          ${state.appearance.showValues ? text(area.x + area.w - 24, y + rowH * 0.5 + 6, formatValue(entry), compact ? 18 : 30, { anchor: "end", fill: color, weight: 900 }) : ""}
        </g>
      `;
    }).join("");
  }

  function renderComparison(series, area, overall) {
    const left = series.filter((_, index) => index % 2 === 0);
    const right = series.filter((_, index) => index % 2 === 1);
    const half = (area.w - 40) / 2;
    return `
      ${renderHorizontalBars(left, { x: area.x, y: area.y, w: half, h: area.h }, overall)}
      <line x1="${area.x + half + 20}" y1="${area.y}" x2="${area.x + half + 20}" y2="${area.y + area.h}" stroke="rgba(255,255,255,0.18)" stroke-width="3"></line>
      ${renderHorizontalBars(right, { x: area.x + half + 40, y: area.y, w: half, h: area.h }, overall)}
    `;
  }

  function renderTimeline(series, area, overall) {
    const s = style();
    const y = area.y + area.h * 0.55;
    const activeW = area.w * overall;
    return `
      <line x1="${area.x}" y1="${y}" x2="${area.x + area.w}" y2="${y}" stroke="rgba(255,255,255,0.14)" stroke-width="10" stroke-linecap="round"></line>
      <line x1="${area.x}" y1="${y}" x2="${area.x + activeW}" y2="${y}" stroke="${palette()[0]}" stroke-width="10" stroke-linecap="round" filter="url(#soft-glow)"></line>
      ${series.map((entry, index) => {
        const x = area.x + (area.w / Math.max(1, series.length - 1)) * index;
        const visible = x <= area.x + activeW + 4;
        return visible ? `
          <g opacity="${animatedOpacity(entry.progress, 0)}">
            ${renderIcon(entry.item.icon, x, y, 20, itemColor(entry.item, index))}
            ${text(x, y - 48, truncate(entry.item.label, 16), 24, { anchor: "middle", fill: s.text, weight: 900 })}
            ${state.appearance.showValues ? text(x, y + 58, formatValue(entry), 24, { anchor: "middle", fill: s.muted, weight: 900 }) : ""}
          </g>
        ` : "";
      }).join("")}
    `;
  }

  function renderBubble(series, area, overall, scatter) {
    const max = Math.max(1, ...series.map((entry) => Math.abs(entry.target)));
    const s = style();
    return series.map((entry, index) => {
      const angle = index * 137.5;
      const ring = scatter ? 0.18 + (index % 5) * 0.16 : Math.sqrt(index + 1) / Math.sqrt(series.length + 1);
      const baseX = scatter ? area.x + (area.w / Math.max(1, series.length - 1)) * index : area.x + area.w * (0.5 + Math.cos(angle) * ring * 0.38);
      const baseY = scatter ? area.y + area.h - clamp(Math.abs(entry.value) / max, 0, 1) * area.h : area.y + area.h * (0.52 + Math.sin(angle) * ring * 0.34);
      const radius = (28 + 78 * Math.sqrt(Math.abs(entry.value) / max)) * entry.progress;
      const color = itemColor(entry.item, index);
      const contrast = contrastText(color);
      return `
        <g opacity="${animatedOpacity(entry.progress, 0.2)}">
          <circle cx="${baseX}" cy="${baseY}" r="${radius}" fill="${rgba(color, 0.82)}" stroke="${color}" stroke-width="4" filter="url(#soft-glow)"></circle>
          ${radius > 26 ? text(baseX, baseY + 8, truncate(entry.item.label, 12), 22, { anchor: "middle", fill: contrast.fill, stroke: contrast.stroke, strokeWidth: 5, weight: 900 }) : ""}
          ${state.appearance.showValues && radius > 42 ? text(baseX, baseY + 36, formatValue(entry), 20, { anchor: "middle", fill: contrast.fill, stroke: contrast.stroke, strokeWidth: 4, weight: 800 }) : ""}
        </g>
      `;
    }).join("");
  }

  function renderBubbleRace(series, area, overall) {
    const bars = renderHorizontalBars(series, area, overall);
    const max = Math.max(1, ...series.map((entry) => Math.abs(entry.target)));
    return bars + series.map((entry, index) => {
      const rowGap = clamp(area.h * 0.035, 14, 28);
      const rowH = (area.h - rowGap * (series.length - 1)) / Math.max(1, series.length);
      const labelW = clamp(area.w * 0.26, 210, 360);
      const barX = area.x + labelW;
      const barW = area.w - labelW;
      const x = barX + clamp(Math.abs(entry.value) / max, 0, 1) * barW;
      const y = area.y + index * (rowH + rowGap) + rowH / 2;
      return `<circle cx="${x}" cy="${y}" r="${Math.min(34, rowH * 0.36)}" fill="${itemColor(entry.item, index)}" filter="url(#soft-glow)"></circle>`;
    }).join("");
  }

  function renderVenn(series, area, overall) {
    const items = series.slice(0, 4);
    const radius = Math.min(area.w, area.h) * 0.23 * overall;
    const centers = [
      { x: area.x + area.w * 0.42, y: area.y + area.h * 0.43 },
      { x: area.x + area.w * 0.58, y: area.y + area.h * 0.43 },
      { x: area.x + area.w * 0.5, y: area.y + area.h * 0.63 },
      { x: area.x + area.w * 0.5, y: area.y + area.h * 0.34 }
    ];
    return items.map((entry, index) => {
      const color = itemColor(entry.item, index);
      const contrast = contrastText(color);
      return `
        <g opacity="${animatedOpacity(entry.progress, 0.22)}">
          <circle cx="${centers[index].x}" cy="${centers[index].y}" r="${radius}" fill="${rgba(color, 0.52)}" stroke="${color}" stroke-width="5" filter="url(#soft-glow)"></circle>
          ${text(centers[index].x, centers[index].y, truncate(entry.item.label, 12), 26, { anchor: "middle", fill: contrast.fill, stroke: contrast.stroke, strokeWidth: 5, weight: 900, baseline: "middle" })}
        </g>
      `;
    }).join("");
  }

  function renderSunburst(series, area, overall) {
    const total = Math.max(1, series.reduce((sum, entry) => sum + Math.abs(entry.target), 0));
    const cx = area.x + area.w * 0.5;
    const cy = area.y + area.h * 0.54;
    const outer = Math.min(area.w, area.h) * 0.39;
    let angle = 0;
    return series.map((entry, index) => {
      const share = Math.abs(entry.target) / total;
      const start = angle;
      const end = angle + share * 360 * overall;
      angle += share * 360;
      return `
        <path d="${wedgePath(cx, cy, outer * 0.18, outer * 0.55, start, end)}" fill="${rgba(itemColor(entry.item, index), 0.82)}" stroke="rgba(0,0,0,0.28)" stroke-width="2"></path>
        <path d="${wedgePath(cx, cy, outer * 0.59, outer, start + 2, end - 2)}" fill="${rgba(itemColor(entry.item, index), 0.52)}" stroke="rgba(255,255,255,0.12)" stroke-width="2"></path>
      `;
    }).join("");
  }

  function renderFan(series, area, overall) {
    const cx = area.x + area.w * 0.5;
    const cy = area.y + area.h * 0.92;
    const radius = Math.min(area.w, area.h) * 0.84;
    const spread = 120;
    const step = spread / Math.max(1, series.length);
    return series.map((entry, index) => {
      const start = -60 + index * step;
      const end = start + step * 0.92 * overall;
      return `<path d="${wedgePath(cx, cy, 0.1, radius * (0.55 + entry.progress * 0.45), start, end)}" fill="${rgba(itemColor(entry.item, index), 0.74)}" stroke="${itemColor(entry.item, index)}" stroke-width="3"></path>`;
    }).join("");
  }

  function renderWindrose(series, area, overall) {
    const max = Math.max(1, ...series.map((entry) => Math.abs(entry.target)));
    const cx = area.x + area.w * 0.5;
    const cy = area.y + area.h * 0.54;
    const maxR = Math.min(area.w, area.h) * 0.42;
    const step = 360 / Math.max(1, series.length);
    const rings = [0.25, 0.5, 0.75, 1].map((ratio) => `<circle cx="${cx}" cy="${cy}" r="${maxR * ratio}" fill="none" stroke="rgba(255,255,255,0.1)" stroke-width="2"></circle>`).join("");
    const petals = series.map((entry, index) => {
      const radius = maxR * clamp(Math.abs(entry.value) / max, 0, 1);
      return `<path d="${wedgePath(cx, cy, 28, radius, index * step - step * 0.4, index * step + step * 0.4)}" fill="${rgba(itemColor(entry.item, index), 0.78)}" stroke="${itemColor(entry.item, index)}" stroke-width="3"></path>`;
    }).join("");
    return `${rings}${petals}`;
  }

  function renderTape(series, area, overall) {
    const total = Math.max(1, series.reduce((sum, entry) => sum + Math.abs(entry.target), 0));
    let x = area.x;
    const y = area.y + area.h * 0.42;
    const h = area.h * 0.24;
    return series.map((entry, index) => {
      const w = area.w * (Math.abs(entry.target) / total) * overall;
      const color = itemColor(entry.item, index);
      const contrast = contrastText(color);
      const block = `
        <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}" stroke="rgba(0,0,0,0.35)" stroke-width="3"></rect>
        ${w > 80 ? text(x + w / 2, y + h / 2 + 9, truncate(entry.item.label, 14), 26, { anchor: "middle", fill: contrast.fill, stroke: contrast.stroke, strokeWidth: 5, weight: 900 }) : ""}
      `;
      x += w;
      return block;
    }).join("");
  }

  function renderGantt(series, area, overall) {
    const max = Math.max(1, ...series.map((entry) => Math.abs(entry.target)));
    const rowH = Math.min(62, area.h / Math.max(1, series.length));
    return series.map((entry, index) => {
      const y = area.y + index * rowH;
      const start = area.x + (index / Math.max(1, series.length)) * area.w * 0.45;
      const w = area.w * 0.16 + area.w * 0.42 * clamp(Math.abs(entry.value) / max, 0, 1);
      return `
        ${text(area.x, y + rowH * 0.62, truncate(entry.item.label, 18), 23, { fill: style().muted, weight: 800 })}
        <rect x="${start}" y="${y + 10}" width="${w * overall}" height="${rowH - 20}" rx="12" fill="${itemColor(entry.item, index)}" filter="url(#soft-glow)"></rect>
      `;
    }).join("");
  }

  function renderTreemap(series, area, overall) {
    const total = Math.max(1, series.reduce((sum, entry) => sum + Math.abs(entry.target), 0));
    let x = area.x;
    let y = area.y;
    let remainingW = area.w;
    let remainingH = area.h;
    return series.map((entry, index) => {
      const share = Math.abs(entry.target) / total;
      const horizontal = index % 2 === 0;
      const w = horizontal ? remainingW * share * series.length * 0.55 : remainingW;
      const h = horizontal ? remainingH : remainingH * share * series.length * 0.55;
      const color = itemColor(entry.item, index);
      const contrast = contrastText(color);
      const block = `
        <rect x="${x}" y="${y}" width="${Math.max(8, w * overall)}" height="${Math.max(8, h * overall)}" rx="${Math.min(18, state.appearance.cornerRadius)}" fill="${rgba(color, 0.88)}" stroke="rgba(0,0,0,0.32)" stroke-width="4"></rect>
        ${w > 130 && h > 70 ? text(x + 22, y + 42, truncate(entry.item.label, 18), 24, { fill: contrast.fill, stroke: contrast.stroke, strokeWidth: 5, weight: 900 }) : ""}
      `;
      if (horizontal) {
        x += w;
        remainingW -= w;
      } else {
        y += h;
        remainingH -= h;
      }
      return block;
    }).join("");
  }

  function renderDataGrid(series, area, overall) {
    const cols = Math.ceil(Math.sqrt(series.length * 2));
    const cell = Math.min(area.w / cols, area.h / Math.ceil(series.length / cols));
    return series.map((entry, index) => {
      const x = area.x + (index % cols) * cell;
      const y = area.y + Math.floor(index / cols) * cell;
      const color = itemColor(entry.item, index);
      const contrast = contrastText(color);
      return `
        <rect x="${x + 6}" y="${y + 6}" width="${(cell - 12) * entry.progress}" height="${(cell - 12) * entry.progress}" rx="${Math.min(14, state.appearance.cornerRadius)}" fill="${color}" filter="url(#soft-glow)"></rect>
        ${cell > 90 ? text(x + cell / 2, y + cell / 2 + 8, truncate(entry.item.label, 10), 22, { anchor: "middle", fill: contrast.fill, stroke: contrast.stroke, strokeWidth: 5, weight: 900 }) : ""}
      `;
    }).join("");
  }

  function renderDecision(series, area, overall) {
    const s = style();
    const root = { x: area.x + area.w / 2, y: area.y + 60 };
    const leaves = series.map((entry, index) => ({
      x: area.x + (area.w / Math.max(1, series.length - 1)) * index,
      y: area.y + area.h * 0.72,
      entry,
      index
    }));
    const lines = leaves.map((leaf) => `<line x1="${root.x}" y1="${root.y + 34}" x2="${leaf.x}" y2="${leaf.y - 34}" stroke="${rgba(itemColor(leaf.entry.item, leaf.index), 0.62)}" stroke-width="5" stroke-linecap="round" opacity="${animatedOpacity(overall, 0)}"></line>`).join("");
    const nodes = leaves.map((leaf) => `
      <g opacity="${animatedOpacity(leaf.entry.progress, 0)}">
        <rect x="${leaf.x - 94}" y="${leaf.y - 34}" width="188" height="68" rx="16" fill="${s.panel}" stroke="${itemColor(leaf.entry.item, leaf.index)}" stroke-width="3"></rect>
        ${text(leaf.x, leaf.y + 8, truncate(leaf.entry.item.label, 14), 22, { anchor: "middle", fill: s.text, weight: 900 })}
      </g>
    `).join("");
    return `
      ${lines}
      <rect x="${root.x - 130}" y="${root.y - 38}" width="260" height="76" rx="18" fill="${s.panel}" stroke="${s.panelLine}" stroke-width="3"></rect>
      ${text(root.x, root.y + 8, state.scene.title || "Decision", 26, { anchor: "middle", fill: s.text, weight: 900 })}
      ${nodes}
    `;
  }

  function renderRadar(series, area, overall) {
    const max = Math.max(1, ...series.map((entry) => Math.abs(entry.target)));
    const cx = area.x + area.w / 2;
    const cy = area.y + area.h * 0.54;
    const radius = Math.min(area.w, area.h) * 0.38;
    const points = series.map((entry, index) => {
      const angle = index * 360 / series.length;
      const r = radius * clamp(Math.abs(entry.value) / max, 0, 1);
      return { ...polarPoint(cx, cy, r, angle), angle, entry, index };
    });
    const axes = points.map((point) => {
      const end = polarPoint(cx, cy, radius, point.angle);
      return `<line x1="${cx}" y1="${cy}" x2="${end.x}" y2="${end.y}" stroke="rgba(255,255,255,0.12)" stroke-width="2"></line>${text(end.x, end.y, truncate(point.entry.item.label, 10), 19, { anchor: "middle", fill: style().muted, weight: 800 })}`;
    }).join("");
    const polygon = points.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" ") + " Z";
    return `${axes}<path d="${polygon}" fill="${rgba(palette()[0], 0.32)}" stroke="${palette()[0]}" stroke-width="6" filter="url(#soft-glow)" opacity="${animatedOpacity(overall, 0)}"></path>`;
  }

  function renderChord(series, area, overall) {
    const cx = area.x + area.w / 2;
    const cy = area.y + area.h * 0.54;
    const radius = Math.min(area.w, area.h) * 0.4;
    const nodes = series.map((entry, index) => ({ ...polarPoint(cx, cy, radius, index * 360 / series.length), entry, index }));
    const chords = nodes.map((node, index) => {
      const other = nodes[(index + 2) % nodes.length] || nodes[0];
      return `<path d="M ${node.x} ${node.y} Q ${cx} ${cy} ${other.x} ${other.y}" fill="none" stroke="${rgba(itemColor(node.entry.item, index), 0.5)}" stroke-width="${4 + 14 * node.entry.progress}" opacity="${animatedOpacity(overall, 0)}" stroke-linecap="round"></path>`;
    }).join("");
    const nodeShapes = nodes.map((node, index) => `${renderIcon(node.entry.item.icon, node.x, node.y, 18, itemColor(node.entry.item, index))}${text(node.x, node.y + 44, truncate(node.entry.item.label, 10), 19, { anchor: "middle", fill: style().muted, weight: 800 })}`).join("");
    return `${chords}${nodeShapes}`;
  }

  function renderConveyor(series, area, overall) {
    const beltY = area.y + area.h * 0.56;
    const speed = Number(state.motion.wiggleSpeed) || 0.8;
    const offset = (renderClock * speed * 120) % 160;
    const beltLines = Array.from({ length: Math.ceil(area.w / 160) + 2 }, (_, index) => {
      const x = area.x + index * 160 - offset;
      return `<line x1="${x}" y1="${beltY - 38}" x2="${x + 80}" y2="${beltY + 38}" stroke="rgba(255,255,255,0.18)" stroke-width="5"></line>`;
    }).join("");
    const items = series.map((entry, index) => {
      const x = area.x + ((index / Math.max(1, series.length)) * area.w + offset * 0.7) % area.w;
      const color = itemColor(entry.item, index);
      const contrast = contrastText(color);
      return `
        <g opacity="${animatedOpacity(entry.progress, 0)}">
          <rect x="${x - 48}" y="${beltY - 96}" width="96" height="64" rx="12" fill="${color}" filter="url(#soft-glow)"></rect>
          ${renderIcon(entry.item.icon, x, beltY - 64, 17, contrast.fill)}
          ${text(x, beltY - 112, truncate(entry.item.label, 10), 20, { anchor: "middle", fill: style().text, weight: 900 })}
        </g>
      `;
    }).join("");
    return `
      <rect x="${area.x}" y="${beltY - 48}" width="${area.w}" height="96" rx="28" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.2)" stroke-width="4"></rect>
      ${beltLines}
      ${items}
    `;
  }

  function renderElectronics(series, area, overall) {
    const s = style();
    const y = area.y + area.h * 0.52;
    const nodes = series.map((entry, index) => ({
      x: area.x + (area.w / Math.max(1, series.length - 1)) * index,
      y: y + Math.sin(index) * area.h * 0.16,
      entry,
      index
    }));
    const wires = nodes.slice(1).map((node, index) => {
      const prev = nodes[index];
      return `<path d="M ${prev.x} ${prev.y} C ${(prev.x + node.x) / 2} ${prev.y} ${(prev.x + node.x) / 2} ${node.y} ${node.x} ${node.y}" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="8" stroke-linecap="round"></path>`;
    }).join("");
    const pulses = nodes.slice(1).map((node, index) => {
      const prev = nodes[index];
      const t = (renderClock * (Number(state.motion.wiggleSpeed) || 0.8) + index / Math.max(1, nodes.length)) % 1;
      const x = lerp(prev.x, node.x, t);
      const py = lerp(prev.y, node.y, t);
      return `<circle cx="${x}" cy="${py}" r="13" fill="${palette()[0]}" filter="url(#soft-glow)" opacity="${animatedOpacity(overall, 0)}"></circle>`;
    }).join("");
    const nodeShapes = nodes.map((node, index) => `
      <g opacity="${animatedOpacity(node.entry.progress, 0)}">
        <rect x="${node.x - 56}" y="${node.y - 40}" width="112" height="80" rx="14" fill="${s.panel}" stroke="${itemColor(node.entry.item, index)}" stroke-width="4"></rect>
        ${renderIcon("power", node.x, node.y - 6, 20, itemColor(node.entry.item, index))}
        ${text(node.x, node.y + 60, truncate(node.entry.item.label, 12), 20, { anchor: "middle", fill: s.muted, weight: 800 })}
      </g>
    `).join("");
    return `${wires}${pulses}${nodeShapes}`;
  }

  function renderLowerThird(series, area, overall) {
    const s = style();
    const color = palette()[0] || "#ffffff";
    const y = area.y + area.h * 0.62;
    const w = area.w * 0.68 * clamp(overall, 0, 1);
    const first = series[0] || { item: { icon: "spark" }, displayValue: 0, target: 0, progress: overall };
    return `
      <g transform="${enterTransform(overall).transform}" opacity="${animatedOpacity(overall, 0)}">
        <rect x="${area.x}" y="${y}" width="${w}" height="148" rx="${Math.min(26, state.appearance.cornerRadius)}" fill="${s.panel}" stroke="${s.panelLine}" stroke-width="3"></rect>
        <rect x="${area.x}" y="${y}" width="${Math.min(18, w)}" height="148" rx="9" fill="${color}" filter="url(#soft-glow)"></rect>
        ${renderIcon(first.item.icon, area.x + 62, y + 74, 26, color)}
        ${text(area.x + 112, y + 62, state.scene.title || first.item.label, 44, { fill: s.text, weight: 900 })}
        ${text(area.x + 112, y + 106, state.scene.subtitle || state.scene.callout || formatValue(first), 26, { fill: s.muted, weight: 800 })}
      </g>
    `;
  }

  function renderTitleCard(series, area, overall) {
    const s = style();
    const color = palette()[0] || "#ffffff";
    const lines = wrapText(state.scene.callout || state.scene.title || "Title", 24, 3);
    return `
      <g opacity="${animatedOpacity(overall, 0)}">
        <rect x="${area.x}" y="${area.y}" width="${area.w}" height="${area.h}" rx="${Math.min(34, state.appearance.cornerRadius)}" fill="${s.panel}" stroke="${s.panelLine}" stroke-width="3"></rect>
        <line x1="${area.x + 58}" y1="${area.y + 72}" x2="${area.x + area.w - 58}" y2="${area.y + 72}" stroke="${color}" stroke-width="8" stroke-linecap="round" filter="url(#soft-glow)"></line>
        ${lines.map((line, index) => text(area.x + 70, area.y + 184 + index * 82, line, 72, { fill: s.text, weight: 900 })).join("")}
        ${text(area.x + 70, area.y + area.h - 70, state.scene.subtitle || state.scene.note || "", 30, { fill: s.muted, weight: 800 })}
      </g>
    `;
  }

  function renderCounter(series, area, overall) {
    const entry = series[0] || { item: { label: state.scene.title || "Counter", icon: "spark" }, displayValue: 0, target: 0, progress: overall };
    const s = style();
    const color = itemColor(entry.item, 0);
    return `
      <g opacity="${animatedOpacity(overall, 0)}">
        ${renderIcon(entry.item.icon, area.x + area.w * 0.5, area.y + area.h * 0.24, 44, color)}
        ${text(area.x + area.w * 0.5, area.y + area.h * 0.53, formatValue(entry), 150, { anchor: "middle", fill: s.text, weight: 900, baseline: "middle" })}
        ${text(area.x + area.w * 0.5, area.y + area.h * 0.7, entry.item.label || state.scene.title, 42, { anchor: "middle", fill: s.muted, weight: 900 })}
      </g>
    `;
  }

  function renderGauge(series, area, overall) {
    const entry = series[0] || { item: { label: "Gauge", icon: "target" }, value: 0, target: 0, displayValue: 0, progress: overall };
    const max = Math.max(100, Math.abs(entry.target));
    const amount = clamp(Math.abs(entry.value) / max, 0, 1);
    const cx = area.x + area.w * 0.5;
    const cy = area.y + area.h * 0.72;
    const radius = Math.min(area.w, area.h) * 0.42;
    const stroke = Math.max(28, radius * 0.12);
    const start = -110;
    const end = start + 220 * amount;
    const bg = wedgePath(cx, cy, radius - stroke, radius, -110, 110);
    const fg = wedgePath(cx, cy, radius - stroke, radius, start, end);
    return `
      <path d="${bg}" fill="rgba(255,255,255,0.1)"></path>
      <path d="${fg}" fill="${itemColor(entry.item, 0)}" filter="url(#soft-glow)"></path>
      ${text(cx, cy - radius * 0.28, formatValue(entry), 92, { anchor: "middle", fill: style().text, weight: 900 })}
      ${text(cx, cy + 22, entry.item.label || state.scene.title, 34, { anchor: "middle", fill: style().muted, weight: 900 })}
    `;
  }

  function renderProgress(series, area, overall) {
    const entry = series[0] || { item: { label: "Progress", icon: "flow" }, value: 0, target: 0, displayValue: 0, progress: overall };
    const max = Math.max(100, Math.abs(entry.target));
    const amount = clamp(Math.abs(entry.value) / max, 0, 1);
    const y = area.y + area.h * 0.52;
    const h = Math.min(96, area.h * 0.18);
    const width = area.w * amount;
    return `
      ${text(area.x, y - 48, entry.item.label || state.scene.title, 44, { fill: style().text, weight: 900 })}
      <rect x="${area.x}" y="${y}" width="${area.w}" height="${h}" rx="${h / 2}" fill="rgba(255,255,255,0.1)"></rect>
      <rect x="${area.x}" y="${y}" width="${width}" height="${h}" rx="${h / 2}" fill="${itemColor(entry.item, 0)}" filter="url(#soft-glow)"></rect>
      ${renderIcon(entry.item.icon, area.x + width, y + h / 2, 24, "#ffffff")}
      ${text(area.x + area.w, y + h + 58, formatValue(entry), 48, { anchor: "end", fill: style().muted, weight: 900 })}
    `;
  }

  function renderScoreboard(series, area, overall) {
    const left = series[0] || { item: { label: "A", icon: "circle" }, displayValue: 0, target: 0, progress: overall };
    const right = series[1] || { item: { label: "B", icon: "diamond" }, displayValue: 0, target: 0, progress: overall };
    const s = style();
    const half = (area.w - 30) / 2;
    const panel = (entry, index, x) => `
      <g opacity="${animatedOpacity(entry.progress, 0)}">
        <rect x="${x}" y="${area.y + 70}" width="${half}" height="${area.h - 140}" rx="${Math.min(28, state.appearance.cornerRadius)}" fill="${s.panel}" stroke="${itemColor(entry.item, index)}" stroke-width="5"></rect>
        ${renderIcon(entry.item.icon, x + half / 2, area.y + 152, 34, itemColor(entry.item, index))}
        ${text(x + half / 2, area.y + area.h * 0.48, formatValue(entry), 118, { anchor: "middle", fill: s.text, weight: 900, baseline: "middle" })}
        ${text(x + half / 2, area.y + area.h - 128, entry.item.label, 42, { anchor: "middle", fill: s.muted, weight: 900 })}
      </g>
    `;
    return `${panel(left, 0, area.x)}${panel(right, 1, area.x + half + 30)}`;
  }

  function renderTicker(series, area, overall) {
    const s = style();
    const speed = Number(state.motion.wiggleSpeed) || 0.8;
    const shift = (renderClock * speed * 190) % Math.max(1, area.w);
    const y = area.y + area.h * 0.54;
    const items = series.concat(series).map((entry, index) => {
      const x = area.x + index * 300 - shift;
      return `
        <g transform="translate(${x} ${y})" opacity="${animatedOpacity(overall, 0)}">
          ${renderIcon(entry.item.icon, 0, 0, 18, itemColor(entry.item, index))}
          ${text(34, 8, `${entry.item.label} ${formatValue(entry)}`, 28, { fill: s.text, weight: 900 })}
        </g>
      `;
    }).join("");
    return `
      <rect x="${area.x}" y="${y - 48}" width="${area.w}" height="96" rx="22" fill="${s.panel}" stroke="${s.panelLine}" stroke-width="3"></rect>
      <clipPath id="ticker-clip"><rect x="${area.x + 18}" y="${y - 48}" width="${area.w - 36}" height="96"></rect></clipPath>
      <g clip-path="url(#ticker-clip)">${items}</g>
    `;
  }

  function polylineLength(points) {
    let total = 0;
    for (let i = 1; i < points.length; i += 1) {
      total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }
    return total;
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

  function pathSegments(points, curved = false) {
    if (points.length < 2) return [];
    if (!curved) {
      return points.slice(1).map((point, index) => ({
        type: "line",
        from: points[index],
        to: point
      }));
    }
    return points.slice(1).map((point, index) => ({
      type: "quad",
      from: points[index],
      control: archedControl(points[index], point),
      to: point
    }));
  }

  function pathData(points, curved = false) {
    if (!points.length) return "";
    const segments = pathSegments(points, curved);
    return [
      `M ${points[0].x} ${points[0].y}`,
      ...segments.map((segment) => (
        segment.type === "line"
          ? `L ${segment.to.x} ${segment.to.y}`
          : `Q ${segment.control.x} ${segment.control.y} ${segment.to.x} ${segment.to.y}`
      ))
    ].join(" ");
  }

  function segmentPoint(segment, amount) {
    const t = clamp(amount, 0, 1);
    if (segment.type === "line") {
      return {
        x: lerp(segment.from.x, segment.to.x, t),
        y: lerp(segment.from.y, segment.to.y, t)
      };
    }
    const inv = 1 - t;
    return {
      x: inv * inv * segment.from.x + 2 * inv * t * segment.control.x + t * t * segment.to.x,
      y: inv * inv * segment.from.y + 2 * inv * t * segment.control.y + t * t * segment.to.y
    };
  }

  function segmentAngle(segment, amount) {
    const t = clamp(amount, 0, 1);
    if (segment.type === "line") {
      return Math.atan2(segment.to.y - segment.from.y, segment.to.x - segment.from.x) * 180 / Math.PI;
    }
    const dx = 2 * (1 - t) * (segment.control.x - segment.from.x) + 2 * t * (segment.to.x - segment.control.x);
    const dy = 2 * (1 - t) * (segment.control.y - segment.from.y) + 2 * t * (segment.to.y - segment.control.y);
    return Math.atan2(dy, dx) * 180 / Math.PI;
  }

  function segmentLength(segment) {
    let total = 0;
    let previous = segment.from;
    const steps = segment.type === "line" ? 1 : 28;
    for (let index = 1; index <= steps; index += 1) {
      const point = segmentPoint(segment, index / steps);
      total += Math.hypot(point.x - previous.x, point.y - previous.y);
      previous = point;
    }
    return total;
  }

  function pointOnPolyline(points, amount) {
    if (!points.length) return { x: 0, y: 0, angle: 0 };
    if (points.length === 1) return { ...points[0], angle: 0 };
    const length = polylineLength(points);
    let remaining = length * clamp(amount, 0, 1);
    for (let i = 1; i < points.length; i += 1) {
      const prev = points[i - 1];
      const next = points[i];
      const segment = Math.hypot(next.x - prev.x, next.y - prev.y);
      if (remaining <= segment || i === points.length - 1) {
        const local = segment ? remaining / segment : 0;
        return {
          x: lerp(prev.x, next.x, local),
          y: lerp(prev.y, next.y, local),
          angle: Math.atan2(next.y - prev.y, next.x - prev.x) * 180 / Math.PI
        };
      }
      remaining -= segment;
    }
    const last = points[points.length - 1];
    return { ...last, angle: 0 };
  }

  function pointOnPath(points, amount, curved = false) {
    if (!curved) return pointOnPolyline(points, amount);
    const segments = pathSegments(points, true);
    if (!segments.length) return pointOnPolyline(points, amount);
    const lengths = segments.map(segmentLength);
    const total = lengths.reduce((sum, length) => sum + length, 0);
    let remaining = total * clamp(amount, 0, 1);
    for (let index = 0; index < segments.length; index += 1) {
      const length = lengths[index] || 1;
      if (remaining <= length || index === segments.length - 1) {
        const local = length ? remaining / length : 0;
        const point = segmentPoint(segments[index], local);
        return { ...point, angle: segmentAngle(segments[index], local) };
      }
      remaining -= length;
    }
    const last = points[points.length - 1];
    return { ...last, angle: 0 };
  }

  function pathStepTarget(path = state?.path || {}) {
    const points = path.points || [];
    if (points.length < 2) return 0;
    const segments = pathSegments(points, Boolean(path.curved));
    const lengths = segments.map(segmentLength);
    const total = lengths.reduce((sum, length) => sum + length, 0);
    if (!total) return 0;
    const step = clamp(Math.round(Number(path.stepIndex) || 0), 0, points.length - 1);
    const distance = lengths.slice(0, step).reduce((sum, length) => sum + length, 0);
    return clamp(distance / total, 0, 1);
  }

  function pathMotionProgress(raw, now = performance.now(), immediate = false) {
    const path = state?.path || {};
    if (path.stepMode) {
      if (immediate) {
        currentPathMotion = pathStepTarget(path);
        return currentPathMotion;
      }
      const duration = Math.max(0, Number(pathStepAnimation.duration ?? path.stepDuration) || 0);
      const amount = duration <= 0 ? 1 : clamp((now - pathStepAnimation.start) / duration, 0, 1);
      currentPathMotion = lerp(pathStepAnimation.from, pathStepAnimation.to, smoothStep(amount));
      return currentPathMotion;
    }
    const amount = clamp(raw, 0, 1);
    currentPathMotion = path.smoothMotion ? smoothStep(amount) : amount;
    return currentPathMotion;
  }

  function renderPathOverlay(motion) {
    if (!state.path.enabled || state.path.points.length < 2) return "";
    const d = pathData(state.path.points, state.path.curved);
    const color = state.path.color || "#ffffff";
    const width = state.path.width || 8;
    const marker = pointOnPath(state.path.points, motion, state.path.curved);
    const icons = state.path.showIcons ? state.path.points.map((point, index) => (
      renderIcon(index === state.path.points.length - 1 ? state.path.icon : "circle", point.x, point.y, index === state.path.points.length - 1 ? 20 : 10, color, index === state.path.points.length - 1 ? 0.98 : 0.52)
    )).join("") : "";
    return `
      <g transform="${wiggleTransform("path", 8)}">
        <path d="${d}" fill="none" stroke="rgba(0,0,0,0.34)" stroke-width="${width + 16}" stroke-linecap="round" stroke-linejoin="round"></path>
        <path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${state.path.dash ? 'stroke-dasharray="34 30"' : ""} filter="url(#soft-glow)"></path>
        ${icons}
        <g transform="translate(${marker.x} ${marker.y}) rotate(${marker.angle})" filter="url(#soft-glow)">
          <path d="M -24 -18 L 28 0 L -24 18 L -12 0 Z" fill="${color}"></path>
        </g>
      </g>
    `;
  }

  function renderNote(width, height) {
    if (!state.scene.note) return "";
    const margin = Number(state.canvas.safeMargin) || 96;
    return text(width - margin, height - 46, state.scene.note, 22, {
      anchor: "end",
      fill: style().muted,
      weight: 700,
      opacity: 0.86
    });
  }

  function renderTemplateChrome(width, height, area) {
    const template = state.scene.template || "clean";
    const s = style();
    const margin = Number(state.canvas.safeMargin) || 96;
    const first = s.first;
    const second = s.second;
    if (template === "minimal" || template === "clean") return "";
    if (template === "broadcast") {
      return `
        <g opacity="0.9">
          <line x1="${margin}" y1="${height - 92}" x2="${width - margin}" y2="${height - 92}" stroke="${rgba(first, 0.72)}" stroke-width="5" stroke-linecap="round"></line>
          <line x1="${margin}" y1="${height - 75}" x2="${margin + area.w * 0.28}" y2="${height - 75}" stroke="${rgba(second, 0.86)}" stroke-width="9" stroke-linecap="round"></line>
          <rect x="${area.x - 34}" y="${area.y - 34}" width="${area.w + 68}" height="${area.h + 68}" rx="22" fill="none" stroke="${rgba(first, 0.22)}" stroke-width="3"></rect>
        </g>
      `;
    }
    if (template === "neon") {
      const x1 = area.x - 38;
      const y1 = area.y - 38;
      const x2 = area.x + area.w + 38;
      const y2 = area.y + area.h + 38;
      const len = Math.min(190, area.w * 0.18);
      return `
        <g filter="url(#soft-glow)">
          <path d="M ${x1 + len} ${y1} L ${x1} ${y1} L ${x1} ${y1 + len}" fill="none" stroke="${first}" stroke-width="7" stroke-linecap="round"></path>
          <path d="M ${x2 - len} ${y1} L ${x2} ${y1} L ${x2} ${y1 + len}" fill="none" stroke="${second}" stroke-width="7" stroke-linecap="round"></path>
          <path d="M ${x1} ${y2 - len} L ${x1} ${y2} L ${x1 + len} ${y2}" fill="none" stroke="${second}" stroke-width="7" stroke-linecap="round"></path>
          <path d="M ${x2 - len} ${y2} L ${x2} ${y2} L ${x2} ${y2 - len}" fill="none" stroke="${first}" stroke-width="7" stroke-linecap="round"></path>
        </g>
      `;
    }
    if (template === "editorial") {
      return `
        <g opacity="0.92">
          <rect x="${margin}" y="${area.y - 54}" width="12" height="${area.h + 108}" rx="6" fill="${first}" filter="url(#soft-glow)"></rect>
          <line x1="${margin + 34}" y1="${area.y - 48}" x2="${width - margin}" y2="${area.y - 48}" stroke="${rgba(second, 0.5)}" stroke-width="3"></line>
          <line x1="${margin + 34}" y1="${area.y + area.h + 48}" x2="${width - margin}" y2="${area.y + area.h + 48}" stroke="${rgba(first, 0.38)}" stroke-width="3"></line>
        </g>
      `;
    }
    if (template === "sports") {
      return `
        <g opacity="0.95">
          <path d="M ${margin} ${height - 116} L ${width - margin - 170} ${height - 116} L ${width - margin - 90} ${height - 66} L ${margin} ${height - 66} Z" fill="${rgba(first, 0.2)}" stroke="${rgba(second, 0.74)}" stroke-width="4"></path>
          <path d="M ${width - margin - 210} ${height - 116} L ${width - margin - 160} ${height - 116} L ${width - margin - 80} ${height - 66} L ${width - margin - 130} ${height - 66} Z" fill="${second}"></path>
        </g>
      `;
    }
    return "";
  }

  function renderScene(series, overallProgress, pathMotion, outProgress = 0) {
    if (!state) return;
    const width = Number(state.canvas.width) || 1920;
    const height = Number(state.canvas.height) || 1080;
    const area = chartArea(width, height);
    const background = state.appearance.background === "solid"
      ? `<rect x="0" y="0" width="${width}" height="${height}" fill="#11100f"></rect>`
      : "";
    let chart = "";
    if (state.scene.type === "hbar") chart = renderHorizontalBars(series, area, overallProgress);
    else if (state.scene.type === "line") chart = renderLine(series, area, overallProgress);
    else if (state.scene.type === "area") chart = renderLine(series, area, overallProgress, true);
    else if (state.scene.type === "donut") chart = renderDonut(series, area, overallProgress);
    else if (state.scene.type === "pie") chart = renderPie(series, area, overallProgress);
    else if (state.scene.type === "circular") chart = renderDonut(series, area, overallProgress);
    else if (state.scene.type === "concentric") chart = renderConcentric(series, area, overallProgress);
    else if (state.scene.type === "cards") chart = renderCards(series, area, overallProgress);
    else if (state.scene.type === "callout") chart = renderCallout(series, area, overallProgress);
    else if (state.scene.type === "list") chart = renderList(series, area, overallProgress);
    else if (state.scene.type === "comparison") chart = renderComparison(series, area, overallProgress);
    else if (state.scene.type === "timeline") chart = renderTimeline(series, area, overallProgress);
    else if (state.scene.type === "bubble") chart = renderBubble(series, area, overallProgress, false);
    else if (state.scene.type === "bubbleRace") chart = renderBubbleRace(series, area, overallProgress);
    else if (state.scene.type === "scatter") chart = renderBubble(series, area, overallProgress, true);
    else if (state.scene.type === "venn") chart = renderVenn(series, area, overallProgress);
    else if (state.scene.type === "sunburst") chart = renderSunburst(series, area, overallProgress);
    else if (state.scene.type === "fan") chart = renderFan(series, area, overallProgress);
    else if (state.scene.type === "windrose") chart = renderWindrose(series, area, overallProgress);
    else if (state.scene.type === "tape") chart = renderTape(series, area, overallProgress);
    else if (state.scene.type === "gantt") chart = renderGantt(series, area, overallProgress);
    else if (state.scene.type === "treemap") chart = renderTreemap(series, area, overallProgress);
    else if (state.scene.type === "grid") chart = renderDataGrid(series, area, overallProgress);
    else if (state.scene.type === "decision") chart = renderDecision(series, area, overallProgress);
    else if (state.scene.type === "radar") chart = renderRadar(series, area, overallProgress);
    else if (state.scene.type === "chord") chart = renderChord(series, area, overallProgress);
    else if (state.scene.type === "conveyor") chart = renderConveyor(series, area, overallProgress);
    else if (state.scene.type === "electronics") chart = renderElectronics(series, area, overallProgress);
    else if (state.scene.type === "lowerThird") chart = renderLowerThird(series, area, overallProgress);
    else if (state.scene.type === "titleCard") chart = renderTitleCard(series, area, overallProgress);
    else if (state.scene.type === "counter") chart = renderCounter(series, area, overallProgress);
    else if (state.scene.type === "gauge") chart = renderGauge(series, area, overallProgress);
    else if (state.scene.type === "progress") chart = renderProgress(series, area, overallProgress);
    else if (state.scene.type === "scoreboard") chart = renderScoreboard(series, area, overallProgress);
    else if (state.scene.type === "ticker") chart = renderTicker(series, area, overallProgress);
    else chart = renderBars(series, area, overallProgress);
    const shouldClipEnter = state.animation.enter === "wipe" || state.animation.enter === "draw";
    const enterClip = shouldClipEnter
      ? `<clipPath id="enter-clip"><rect x="${area.x - 90}" y="${area.y - 130}" width="${(area.w + 180) * clamp(overallProgress, 0, 1)}" height="${area.h + 260}"></rect></clipPath>`
      : "";
    const shouldClipOut = state.animation.outStyle === "wipe" && outProgress > 0;
    const outClip = shouldClipOut
      ? `<clipPath id="out-clip"><rect x="${area.x - 90}" y="${area.y - 130}" width="${(area.w + 180) * (1 - clamp(outProgress, 0, 1))}" height="${area.h + 260}"></rect></clipPath>`
      : "";
    const clipOpen = shouldClipEnter ? '<g clip-path="url(#enter-clip)">' : "<g>";
    const out = exitTransform(outProgress, width, height);
    const outClipOpen = shouldClipOut ? '<g clip-path="url(#out-clip)">' : "<g>";

    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.innerHTML = `
      ${defs(series)}
      ${enterClip}
      ${outClip}
      ${background}
      <g transform="${out.transform}" opacity="${out.opacity}">
        ${outClipOpen}
          ${renderGrid(area)}
          ${renderTemplateChrome(width, height, area)}
          ${renderHeader(width)}
          ${clipOpen}<g transform="${wiggleTransform("chart", 2)}">${chart}</g></g>
          ${renderPathOverlay(pathMotion)}
          ${renderNote(width, height)}
        </g>
      </g>
    `;
  }

  function currentValuesById() {
    const map = new Map();
    currentSeries.forEach((entry) => map.set(entry.item.id, entry.value));
    return map;
  }

  function currentTargetsById() {
    const map = new Map();
    if (!state || !Array.isArray(state.data)) return map;
    state.data.forEach((item) => map.set(item.id, Number(item.value) || 0));
    return map;
  }

  function targetsChanged(data, previousTargets) {
    if (!previousTargets.size) return false;
    return data.some((item) => previousTargets.get(item.id) !== (Number(item.value) || 0));
  }

  function applyState(next, immediate = false) {
    next = forceNoFades(next);
    const now = performance.now();
    const previousValues = currentValuesById();
    const previousTargets = currentTargetsById();
    const previousPath = state?.path || {};
    const previousStepMode = Boolean(previousPath.stepMode);
    const previousStepIndex = Number(previousPath.stepIndex) || 0;
    const previousPathPointCount = (previousPath.points || []).length;
    const keyChanged = lastAnimationKey !== -1 && next.animation.animationKey !== lastAnimationKey;
    const targetChanged = !immediate && !keyChanged && targetsChanged(next.data || [], previousTargets);
    state = next;
    const nextPathTarget = pathStepTarget(state.path);
    const pathStepChanged = state.path.stepMode && (
      immediate ||
      !previousStepMode ||
      previousStepIndex !== (Number(state.path.stepIndex) || 0) ||
      previousPathPointCount !== (state.path.points || []).length
    );
    if (state.path.stepMode) {
      const duration = Math.max(0, Number(state.path.stepDuration) || 0);
      if (immediate) {
        currentPathMotion = nextPathTarget;
        pathStepAnimation = { from: nextPathTarget, to: nextPathTarget, start: now, duration };
      } else if (pathStepChanged) {
        pathStepAnimation = {
          from: currentPathMotion,
          to: nextPathTarget,
          start: now,
          duration
        };
      }
    }
    const data = state.data || [];
    const targets = data.map((item) => Number(item.value) || 0);
    if (immediate) {
      animation.from = targets.slice();
      animation.to = targets.slice();
      animation.start = now;
    } else if (keyChanged) {
      animation.from = data.map(() => 0);
      animation.to = targets.slice();
      animation.start = now + (Number(state.animation.triggerDelay) || 0);
      currentSeries = buildSeries(0);
      renderScene(currentSeries, 0, pathMotionProgress(0, now, state.path.stepMode), 0);
    } else if (targetChanged) {
      animation.from = data.map((item, index) => (
        previousValues.has(item.id) ? previousValues.get(item.id) : targets[index]
      ));
      animation.to = targets.slice();
      animation.start = now;
    } else {
      animation.to = targets.slice();
      if (!animation.from || animation.from.length !== data.length) {
        animation.from = targets.slice();
      }
    }
    animation.key = state.animation.animationKey;
    if (lastOutKey !== next.animation.outKey) {
      animation.outStart = now;
      lastOutKey = next.animation.outKey;
    }
    lastAnimationKey = state.animation.animationKey;
    if (immediate) {
      currentSeries = buildSeries(1);
      renderScene(currentSeries, 1, pathMotionProgress(0, now, state.path.stepMode), 0);
    }
  }

  function buildSeries(progress) {
    const data = state.data || [];
    const duration = Number(state.animation.duration) || 1500;
    const stagger = Number(state.animation.stagger) || 0;
    const virtualElapsed = progress * (duration + Math.max(0, data.length - 1) * stagger);
    return data.map((item, index) => {
      const local = clamp((virtualElapsed - index * stagger) / duration, 0, 1);
      const eased = ease(local);
      const target = animation.to[index] ?? Number(item.value) ?? 0;
      const value = lerp(animation.from[index] ?? 0, target, eased);
      return {
        item,
        index,
        target,
        value,
        displayValue: state.animation.countUp ? value : target,
        progress: local
      };
    });
  }

  function liveTick(now) {
    if (state) {
      renderClock = now / 1000;
      const data = state.data || [];
      const duration = Number(state.animation.duration) || 1500;
      const stagger = Number(state.animation.stagger) || 0;
      const total = duration + Math.max(0, data.length - 1) * stagger;
      const elapsed = now - animation.start;
      const progress = clamp(elapsed / total, 0, 1);
      const autoOutActive = state.animation.autoOut && elapsed >= Number(state.animation.autoOutDelay || 0);
      const outActive = state.animation.outActive || autoOutActive;
      const outElapsed = state.animation.outActive
        ? now - (animation.outStart || now)
        : Math.max(0, elapsed - Number(state.animation.autoOutDelay || 0));
      const outProgress = outActive ? clamp(outElapsed / (Number(state.animation.outDuration) || 900), 0, 1) : 0;
      currentSeries = buildSeries(outActive ? 1 : progress);
      const pathDuration = Number(state.path?.travelDuration || state.animation.pathSpeed) || 2200;
      const rawPathMotion = state.animation.loop
        ? ((now - animation.start) % pathDuration) / pathDuration
        : clamp((now - animation.start) / pathDuration, 0, 1);
      const pathMotion = pathMotionProgress(rawPathMotion, now);
      renderScene(currentSeries, outActive ? 1 : progress, pathMotion, outProgress);
    }
    requestAnimationFrame(liveTick);
  }

  async function fetchState() {
    const response = await fetch("/api/state", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load state");
    return response.json();
  }

  function startEvents() {
    if (!("EventSource" in window)) {
      setInterval(async () => applyState(await fetchState()), 1000);
      return;
    }
    const events = new EventSource("/api/events");
    events.addEventListener("state", (event) => {
      applyState(JSON.parse(event.data));
    });
    events.onerror = () => {
      events.close();
      setInterval(async () => applyState(await fetchState()), 1000);
    };
  }

  window.__loadExportState = (nextState) => {
    state = forceNoFades(nextState);
    lastAnimationKey = state.animation.animationKey;
    lastOutKey = state.animation.outKey;
    animation.from = (state.data || []).map(() => 0);
    animation.to = (state.data || []).map((item) => Number(item.value) || 0);
    animation.start = 0;
    animation.outStart = 0;
    currentSeries = buildSeries(0);
    currentPathMotion = pathStepTarget(state.path);
    pathStepAnimation = {
      from: currentPathMotion,
      to: currentPathMotion,
      start: 0,
      duration: Number(state.path.stepDuration) || 650
    };
    renderScene(currentSeries, 0, pathMotionProgress(0, 0, true), 0);
  };

  window.__renderExportFrame = (progress, frame, totalFrames, timeSeconds) => {
    const amount = clamp(Number(progress) || 0, 0, 1);
    renderClock = Number(timeSeconds) || 0;
    currentSeries = buildSeries(amount);
    const outDuration = Math.max(0.1, (Number(state.animation.outDuration) || 900) / 1000);
    const outProgress = state.animation.outActive ? clamp(renderClock / outDuration, 0, 1) : 0;
    renderScene(currentSeries, amount, pathMotionProgress(amount, renderClock * 1000, true), outProgress);
  };

  window.__gfxReady = true;

  if (!exportMode) {
    fetchState()
      .then((next) => {
        applyState(forceNoFades(next), true);
        startEvents();
        requestAnimationFrame(liveTick);
      })
      .catch(() => {
        requestAnimationFrame(liveTick);
      });
  }
})();
