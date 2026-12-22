/**
 * 4-Corner Keystone Calibration (Exact 8-DOF Projective Homography -> CSS matrix3d)
 * Maps logical stage coordinates [0..stageW, 0..stageH] onto 4 user-draggable corners
 * stored in normalized viewport fractions [0..1, 0..1] for seamless Fullscreen scaling.
 */
(function (global) {
  const CORNER_LABELS = ["TL", "TR", "BR", "BL"];
  const RECT_8_HANDLES = [
    { label: "TL", type: "corner", cornerIdx: 0 },
    { label: "T", type: "edge", pair: [0, 1] },
    { label: "TR", type: "corner", cornerIdx: 1 },
    { label: "R", type: "edge", pair: [1, 2] },
    { label: "BR", type: "corner", cornerIdx: 2 },
    { label: "B", type: "edge", pair: [2, 3] },
    { label: "BL", type: "corner", cornerIdx: 3 },
    { label: "L", type: "edge", pair: [3, 0] }
  ];

  function solveLinearSystem(A, b) {
    const n = b.length;
    const M = A.map((row, i) => [...row, b[i]]);

    for (let col = 0; col < n; col++) {
      let pivotRow = col;
      let maxVal = Math.abs(M[col][col]);
      for (let r = col + 1; r < n; r++) {
        const val = Math.abs(M[r][col]);
        if (val > maxVal) {
          maxVal = val;
          pivotRow = r;
        }
      }
      if (maxVal < 1e-10) return null;

      if (pivotRow !== col) {
        const tmp = M[col];
        M[col] = M[pivotRow];
        M[pivotRow] = tmp;
      }

      const pivot = M[col][col];
      for (let c = col; c <= n; c++) M[col][c] /= pivot;

      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const factor = M[r][col];
        if (Math.abs(factor) < 1e-12) continue;
        for (let c = col; c <= n; c++) {
          M[r][c] -= factor * M[col][c];
        }
      }
    }

    return M.map((row) => row[n]);
  }

  function computeHomography(srcPts, dstPts) {
    // Solves 3x3 H (with h8 = 1) mapping srcPts[i] -> dstPts[i]
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const [u, v] = srcPts[i];
      const [x, y] = dstPts[i];
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
      b.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
      b.push(y);
    }

    const h = solveLinearSystem(A, b);
    if (!h) return null;
    return [
      [h[0], h[1], h[2]],
      [h[3], h[4], h[5]],
      [h[6], h[7], 1]
    ];
  }

  function invert3x3(m) {
    const a = m[0][0], b = m[0][1], c = m[0][2];
    const d = m[1][0], e = m[1][1], f = m[1][2];
    const g = m[2][0], h = m[2][1], i = m[2][2];

    const A = e * i - f * h;
    const B = -(d * i - f * g);
    const C = d * h - e * g;
    const D = -(b * i - c * h);
    const E = a * i - c * g;
    const F = -(a * h - b * g);
    const G = b * f - c * e;
    const H = -(a * f - c * d);
    const I = a * e - b * d;

    const det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-12) return null;
    const invDet = 1 / det;

    return [
      [A * invDet, D * invDet, G * invDet],
      [B * invDet, E * invDet, H * invDet],
      [C * invDet, F * invDet, I * invDet]
    ];
  }

  class KeystoneCalibrator {
    constructor(options) {
      this.stageW = options.stageW;
      this.stageH = options.stageH;
      this.containerEl = options.containerEl;
      this.overlayEl = options.overlayEl;
      this.svgEl = options.svgEl;
      this.storageKey = options.storageKey;
      this.onChange = options.onChange || (() => {});

      this.active = false;
      this.selectedCorner = 0;
      this.draggingCorner = -1;
      this.H = null;
      this.HInv = null;
      this.handles = [];

      // Normalized corners [TL, TR, BR, BL] in 0..1 viewport coords
      this.cornersNorm = this.loadCorners() || this.defaultCorners();
      this.buildOverlayDOM();
      this.applyTransform();

      window.addEventListener("resize", () => this.applyTransform());
    }

    defaultCorners() {
      return [
        { x: 0.0, y: 0.0 },
        { x: 1.0, y: 0.0 },
        { x: 1.0, y: 1.0 },
        { x: 0.0, y: 1.0 }
      ];
    }

    loadCorners() {
      try {
        const raw = localStorage.getItem(this.storageKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (
          Array.isArray(parsed) &&
          parsed.length === 4 &&
          parsed.every((p) => typeof p.x === "number" && typeof p.y === "number")
        ) {
          return parsed;
        }
      } catch (_) {
        // Ignore corrupted storage
      }
      return null;
    }

    saveCorners() {
      try {
        localStorage.setItem(this.storageKey, JSON.stringify(this.cornersNorm));
        return true;
      } catch (_) {
        return false;
      }
    }

    setCornersNorm(corners) {
      if (!Array.isArray(corners) || corners.length !== 4) return;
      this.cornersNorm = corners.map((c) => ({
        x: Math.max(-0.25, Math.min(1.25, Number(c.x))),
        y: Math.max(-0.25, Math.min(1.25, Number(c.y)))
      }));
      this.applyTransform();
      this.saveCorners();
    }

    resetCorners() {
      this.cornersNorm = this.defaultCorners();
      this.applyTransform();
      this.saveCorners();
      this.onChange(this.cornersNorm);
    }

    setActive(isActive) {
      this.active = Boolean(isActive);
      this.overlayEl.classList.toggle("active", this.active);
      this.updateOverlayGeometry();
    }

    toggle() {
      this.setActive(!this.active);
      return this.active;
    }

    getPixelCorners() {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
      return this.cornersNorm.map((c) => [c.x * vw, c.y * vh]);
    }

    applyTransform() {
      const src = [
        [0, 0],
        [this.stageW, 0],
        [this.stageW, this.stageH],
        [0, this.stageH]
      ];
      const dst = this.getPixelCorners();
      const H = computeHomography(src, dst);
      if (!H) return;

      this.H = H;
      this.HInv = invert3x3(H);

      // CSS matrix3d is column-major
      const cssMatrix = [
        H[0][0], H[1][0], 0, H[2][0],
        H[0][1], H[1][1], 0, H[2][1],
        0, 0, 1, 0,
        H[0][2], H[1][2], 0, H[2][2]
      ]
        .map((n) => n.toFixed(8))
        .join(", ");

      this.containerEl.style.transform = `matrix3d(${cssMatrix})`;
      this.updateOverlayGeometry();
    }

    screenToStage(screenX, screenY) {
      if (!this.HInv) {
        return {
          x: (screenX / (window.innerWidth || 1)) * this.stageW,
          y: (screenY / (window.innerHeight || 1)) * this.stageH
        };
      }
      const m = this.HInv;
      const w = m[2][0] * screenX + m[2][1] * screenY + m[2][2];
      if (Math.abs(w) < 1e-8) return null;
      return {
        x: (m[0][0] * screenX + m[0][1] * screenY + m[0][2]) / w,
        y: (m[1][0] * screenX + m[1][1] * screenY + m[1][2]) / w
      };
    }

    nudgeSelected(dxPx, dyPx) {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
      const c = this.cornersNorm[this.selectedCorner];
      c.x = Math.max(-0.2, Math.min(1.2, c.x + dxPx / vw));
      c.y = Math.max(-0.2, Math.min(1.2, c.y + dyPx / vh));
      this.applyTransform();
      this.saveCorners();
      this.onChange(this.cornersNorm);
    }

    buildOverlayDOM() {
      this.svgEl.innerHTML = `
        <polygon id="ks-quad" class="keystone-quad" points=""></polygon>
        <line id="ks-diag-1" class="keystone-cross" x1="0" y1="0" x2="0" y2="0"></line>
        <line id="ks-diag-2" class="keystone-cross" x1="0" y1="0" x2="0" y2="0"></line>
      `;

      this.quadEl = this.svgEl.querySelector("#ks-quad");
      this.diag1El = this.svgEl.querySelector("#ks-diag-1");
      this.diag2El = this.svgEl.querySelector("#ks-diag-2");

      this.handles = CORNER_LABELS.map((label, idx) => {
        const handle = document.createElement("div");
        handle.className = "keystone-handle" + (idx === 0 ? " selected" : "");
        handle.textContent = label;
        handle.dataset.index = String(idx);

        handle.addEventListener("pointerdown", (ev) => {
          ev.stopPropagation();
          this.draggingCorner = idx;
          this.selectCorner(idx);
          handle.setPointerCapture(ev.pointerId);
        });

        handle.addEventListener("pointermove", (ev) => {
          if (this.draggingCorner !== idx) return;
          const vw = window.innerWidth || 1280;
          const vh = window.innerHeight || 720;
          this.cornersNorm[idx].x = Math.max(-0.2, Math.min(1.2, ev.clientX / vw));
          this.cornersNorm[idx].y = Math.max(-0.2, Math.min(1.2, ev.clientY / vh));
          this.applyTransform();
        });

        const stopDrag = () => {
          if (this.draggingCorner === idx) {
            this.draggingCorner = -1;
            this.saveCorners();
            this.onChange(this.cornersNorm);
          }
        };

        handle.addEventListener("pointerup", stopDrag);
        handle.addEventListener("pointercancel", stopDrag);

        this.overlayEl.appendChild(handle);
        return handle;
      });
    }

    selectCorner(idx) {
      this.selectedCorner = idx;
      this.handles.forEach((h, i) => h.classList.toggle("selected", i === idx));
    }

    updateOverlayGeometry() {
      if (!this.handles.length) return;
      const pts = this.getPixelCorners();
      const pointsStr = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
      this.quadEl.setAttribute("points", pointsStr);

      this.diag1El.setAttribute("x1", pts[0][0]);
      this.diag1El.setAttribute("y1", pts[0][1]);
      this.diag1El.setAttribute("x2", pts[2][0]);
      this.diag1El.setAttribute("y2", pts[2][1]);

      this.diag2El.setAttribute("x1", pts[1][0]);
      this.diag2El.setAttribute("y1", pts[1][1]);
      this.diag2El.setAttribute("x2", pts[3][0]);
      this.diag2El.setAttribute("y2", pts[3][1]);

      this.handles.forEach((handle, i) => {
        handle.style.left = `${pts[i][0]}px`;
        handle.style.top = `${pts[i][1]}px`;
      });
    }
  }

  function applyHomographyPt(H, u, v) {
    const w = H[2][0] * u + H[2][1] * v + H[2][2];
    if (Math.abs(w) < 1e-8) return [0, 0];
    return [
      (H[0][0] * u + H[0][1] * v + H[0][2]) / w,
      (H[1][0] * u + H[1][1] * v + H[1][2]) / w
    ];
  }

  function clonePtList(arr) {
    return arr.map((p) => ({ x: Number(p.x), y: Number(p.y) }));
  }

  const CUSTOM_PALETTE = ["#a855f7", "#06b6d4", "#ec4899", "#84cc16", "#f97316", "#eab308"];
  const RECT_8_MASK_DEFAULT = [
    { x: 0.0, y: 0.0 },
    { x: 0.5, y: 0.0 },
    { x: 1.0, y: 0.0 },
    { x: 1.0, y: 0.5 },
    { x: 1.0, y: 1.0 },
    { x: 0.5, y: 1.0 },
    { x: 0.0, y: 1.0 },
    { x: 0.0, y: 0.5 }
  ];

  /**
   * Multi-Zone & Isometric Multi-Surface Projection Mapping Engine
   * Supports built-in zones + unlimited dynamic 3D Quad / Isometric Cube surfaces,
   * magnetic corner snapping, 8-DOF CSS matrix3d warp, upright mask mode, and Canva video pan/scale.
   */
  class MultiZoneMapper {
    constructor(options) {
      this.zonesMeta = options.zonesMeta || []; // [{ id, label, color, containerEl, stageW, stageH }]
      this.presets = options.presets || {};
      this.defaultPreset = options.defaultPreset || "pearly_3zone";
      this.stageWrapperEl = options.stageWrapperEl || null;
      this.overlayEl = options.overlayEl;
      this.svgEl = options.svgEl;
      this.bannerEl = options.bannerEl || null;
      this.storageKey = options.storageKey || "sv_multizone_mapping_v1";
      this.onChange = options.onChange || (() => {});

      this.active = false;
      this.activeZoneId = this.zonesMeta[0]?.id || "center";
      this.overlaySelectedWing = "left"; // 'left' | 'right' for quick Flat vs Isometric switch in [C] overlay
      this.editMode = "corners"; // 'corners' | 'mask' | 'content'
      this.activeCueId = 0;
      this.snapEnabled = true;
      this.groupMoveEnabled = true;
      this.testGridActive = false;
      this.lastSnapPt = null; // { x, y } in normalized coords while snapping
      this.selectedPointIdx = 0;
      this.dragging = null; // { zoneId, mode, idx }
      this.currentPreset = this.defaultPreset;
      this.customCounter = 0;
      this.builtInIds = this.zonesMeta.map((m) => m.id);

      this.zones = {};
      for (const m of this.zonesMeta) {
        const defaultWarp = m.id === "left" || m.id === "right" ? "upright" : "warp";
        this.zones[m.id] = {
          id: m.id,
          label: m.label,
          color: m.color || "#38bdf8",
          containerEl: m.containerEl,
          canvasEl: null,
          ctx: null,
          stageW: m.stageW,
          stageH: m.stageH,
          isCustom: false,
          source: m.id,
          brightness: 1.0,
          edgeGlow: false,
          enabled: true,
          warpMode: defaultWarp, // 'upright' (no tilt, clipped to frame) | 'warp' (3D keystone)
          clipToFrame: true, // true = clip at polygon frame | false = allow image/object to overflow outside frame
          contentByCue: {}, // { [cueId]: { scale: 1, x: 0, y: 0 } }
          corners: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 1, y: 1 },
            { x: 0, y: 1 }
          ],
          mask: clonePtList(RECT_8_MASK_DEFAULT),
          H: null,
          HInv: null
        };
      }

      this.handleEls = [];
      this.moveDrag = null; // { zoneId, startX, startY, startCorners, moved }
      this.applyPreset(this.defaultPreset, false);
      const saved = this.loadState();
      if (saved) {
        this.importState(saved, false);
      }

      this.applyAllTransforms();
      this.bindBannerEvents();
      window.addEventListener("resize", () => this.applyAllTransforms());
      window.addEventListener("pointermove", (ev) => this.handleWindowMoveDrag(ev));
      const endMove = () => this.endWindowMoveDrag();
      window.addEventListener("pointerup", endMove);
      window.addEventListener("pointercancel", endMove);
    }

    handleWindowMoveDrag(ev) {
      if (!this.moveDrag) return;
      const z = this.zones[this.moveDrag.zoneId];
      if (!z) return;
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;

      if (this.moveDrag.kind === "content_pan") {
        const dxPx = ev.clientX - this.moveDrag.startPxX;
        const dyPx = ev.clientY - this.moveDrag.startPxY;
        if (!this.moveDrag.moved && Math.hypot(dxPx, dyPx) < 2) return;
        this.moveDrag.moved = true;
        const cid = String(this.activeCueId ?? 0);
        const nextFit = this.normalizeFit({
          scale: this.moveDrag.startFit.scale,
          x: this.moveDrag.startFit.x + dxPx / Math.max(10, this.moveDrag.wc),
          y: this.moveDrag.startFit.y + dyPx / Math.max(10, this.moveDrag.hc)
        });
        if (z.unifiedGroup && z.unifiedMode) {
          for (const m of this.getUnifiedGroupMembers(z.unifiedGroup)) {
            if (!m.contentByCue) m.contentByCue = {};
            m.contentByCue[cid] = { ...nextFit };
          }
          this.refreshUnifiedGroup(z.unifiedGroup);
        } else {
          if (!z.contentByCue) z.contentByCue = {};
          z.contentByCue[cid] = nextFit;
          this.applyZoneTransform(z);
        }
        this.updateOverlayGeometry();
        return;
      }

      const nx = ev.clientX / vw;
      const ny = ev.clientY / vh;
      const rawDx = nx - this.moveDrag.startX;
      const rawDy = ny - this.moveDrag.startY;
      if (!this.moveDrag.moved && Math.hypot(rawDx * vw, rawDy * vh) < 2) return;
      this.moveDrag.moved = true;

      if (this.moveDrag.kind === "group_move" && this.moveDrag.startMemberCorners) {
        const allStart = Object.values(this.moveDrag.startMemberCorners).flat();
        const minDx = Math.max(...allStart.map((c) => -0.25 - c.x));
        const maxDx = Math.min(...allStart.map((c) => 1.25 - c.x));
        const minDy = Math.max(...allStart.map((c) => -0.25 - c.y));
        const maxDy = Math.min(...allStart.map((c) => 1.25 - c.y));
        const dx = Math.max(minDx, Math.min(maxDx, rawDx));
        const dy = Math.max(minDy, Math.min(maxDy, rawDy));
        for (const [mid, sc] of Object.entries(this.moveDrag.startMemberCorners)) {
          const mz = this.zones[mid];
          if (!mz) continue;
          for (let i = 0; i < 4; i++) {
            mz.corners[i].x = sc[i].x + dx;
            mz.corners[i].y = sc[i].y + dy;
          }
          if (!(mz.unifiedGroup && mz.unifiedMode && !this.testGridActive)) {
            this.applyZoneTransform(mz);
          }
        }
        if (z.unifiedGroup && z.unifiedMode && !this.testGridActive) {
          this.refreshUnifiedGroup(z.unifiedGroup);
        }
        this.updateOverlayGeometry();
        return;
      }

      const sc = this.moveDrag.startCorners;
      const minDx = Math.max(...sc.map((c) => -0.25 - c.x));
      const maxDx = Math.min(...sc.map((c) => 1.25 - c.x));
      const minDy = Math.max(...sc.map((c) => -0.25 - c.y));
      const maxDy = Math.min(...sc.map((c) => 1.25 - c.y));
      const dx = Math.max(minDx, Math.min(maxDx, rawDx));
      const dy = Math.max(minDy, Math.min(maxDy, rawDy));

      for (let i = 0; i < 4; i++) {
        z.corners[i].x = sc[i].x + dx;
        z.corners[i].y = sc[i].y + dy;
      }
      if (z.unifiedGroup && z.unifiedMode && !this.testGridActive) {
        this.refreshUnifiedGroup(z.unifiedGroup);
      } else {
        this.applyZoneTransform(z);
      }
      this.updateOverlayGeometry();
    }

    endWindowMoveDrag() {
      if (!this.moveDrag) return;
      const didMove = this.moveDrag.moved;
      this.moveDrag = null;
      if (didMove) {
        this.saveState();
        this.onChange(this.exportState());
      }
    }

    getZone(id) {
      return this.zones[id] || this.zones[this.activeZoneId] || null;
    }

    normalizeFit(fit) {
      const f = fit && typeof fit === "object" ? fit : {};
      return {
        scale: Math.max(0.2, Math.min(3.0, Number.isFinite(Number(f.scale)) ? Number(f.scale) : 1.0)),
        x: Math.max(-1.5, Math.min(1.5, Number.isFinite(Number(f.x)) ? Number(f.x) : 0.0)),
        y: Math.max(-1.5, Math.min(1.5, Number.isFinite(Number(f.y)) ? Number(f.y) : 0.0))
      };
    }

    getZoneContentScreenBox(z) {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
      const dst = z.corners.map((c) => [c.x * vw, c.y * vh]);
      const isUnified = this.isUnifiedActive(z);
      let polyPts;
      if (isUnified) {
        const gbox = this.getUnifiedGroupBox(z.unifiedGroup, vw, vh);
        polyPts = gbox
          ? [
              [gbox.minX, gbox.minY],
              [gbox.maxX, gbox.minY],
              [gbox.maxX, gbox.maxY],
              [gbox.minX, gbox.maxY]
            ]
          : dst;
      } else {
        polyPts =
          z.warpMode === "upright" && z.H && Array.isArray(z.mask) && z.mask.length >= 3
            ? z.mask.map((p) => applyHomographyPt(z.H, p.x * z.stageW, p.y * z.stageH))
            : dst;
      }
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [px, py] of polyPts) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      const bw = Math.max(8, maxX - minX);
      const bh = Math.max(8, maxY - minY);
      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;

      let wc = bw;
      let hc = bh;
      let baseScale = 1.0;
      if (isUnified) {
        const sBox = Math.max(bw / z.stageW, bh / z.stageH);
        wc = z.stageW * sBox;
        hc = z.stageH * sBox;
        baseScale = 1.0;
      } else if (z.warpMode === "upright") {
        const sBox = Math.max(bw / z.stageW, bh / z.stageH);
        wc = z.stageW * sBox;
        hc = z.stageH * sBox;
        baseScale = Math.min(bw / wc, bh / hc);
      }

      const fit = this.getZoneContentFit(z, this.activeCueId);
      const vidCx = cx + fit.x * wc;
      const vidCy = cy + fit.y * hc;
      const vidW = wc * baseScale * fit.scale;
      const vidH = hc * baseScale * fit.scale;
      return {
        wc,
        hc,
        cx: vidCx,
        cy: vidCy,
        w: vidW,
        h: vidH,
        corners: [
          [vidCx - vidW * 0.5, vidCy - vidH * 0.5],
          [vidCx + vidW * 0.5, vidCy - vidH * 0.5],
          [vidCx + vidW * 0.5, vidCy + vidH * 0.5],
          [vidCx - vidW * 0.5, vidCy + vidH * 0.5]
        ]
      };
    }

    getZoneContentFit(z, cueId = this.activeCueId) {
      const key = String(cueId ?? 0);
      if (z?.contentByCue && z.contentByCue[key]) {
        return this.normalizeFit(z.contentByCue[key]);
      }
      return { scale: 1.0, x: 0.0, y: 0.0 };
    }

    createCustomSurfaceDOM(id, stageW = 512, stageH = 512) {
      if (!this.stageWrapperEl || typeof document === "undefined") {
        return { containerEl: null, canvasEl: null, ctx: null };
      }
      const containerEl = document.createElement("div");
      containerEl.id = `custom-surface-${id}`;
      containerEl.className = "custom-surface-container";
      containerEl.style.width = `${stageW}px`;
      containerEl.style.height = `${stageH}px`;
      const canvasEl = document.createElement("canvas");
      canvasEl.className = "custom-surface-canvas";
      canvasEl.width = stageW;
      canvasEl.height = stageH;
      containerEl.appendChild(canvasEl);
      this.stageWrapperEl.appendChild(containerEl);
      return { containerEl, canvasEl, ctx: canvasEl.getContext("2d") };
    }

    ensureCustomZone(id, cfg = {}) {
      if (this.zones[id]) return this.zones[id];
      const stageW = Number(cfg.stageW) || 512;
      const stageH = Number(cfg.stageH) || 512;
      const dom = this.createCustomSurfaceDOM(id, stageW, stageH);
      const numMatch = /_(\d+)$/.exec(id);
      if (numMatch) this.customCounter = Math.max(this.customCounter, Number(numMatch[1]));
      const colorIdx = Object.keys(this.zones).length % CUSTOM_PALETTE.length;
      const isLeftBoxLegacy = id === "left_box_top" || id === "left_box_left" || id === "left_box_right";
      const isRightBoxLegacy = id === "right_box_top" || id === "right_box_left" || id === "right_box_right";
      const inferredGroup = isLeftBoxLegacy ? "left_box" : isRightBoxLegacy ? "right_box" : null;
      const z = {
        id,
        label: cfg.label || `หน้าฉาก ${this.customCounter || 1}`,
        color: cfg.color || CUSTOM_PALETTE[colorIdx],
        containerEl: dom.containerEl,
        canvasEl: dom.canvasEl,
        ctx: dom.ctx,
        stageW,
        stageH,
        isCustom: true,
        source: cfg.source || (isRightBoxLegacy ? "right" : "left"),
        unifiedGroup: typeof cfg.unifiedGroup === "string" ? cfg.unifiedGroup : inferredGroup,
        unifiedMode: typeof cfg.unifiedMode === "boolean" ? cfg.unifiedMode : Boolean(inferredGroup),
        brightness: Number.isFinite(Number(cfg.brightness)) ? Number(cfg.brightness) : 1.0,
        edgeGlow: Boolean(cfg.edgeGlow),
        enabled: cfg.enabled !== false,
        warpMode: cfg.warpMode === "upright" ? "upright" : "warp",
        clipToFrame: cfg.clipToFrame !== false,
        contentByCue: {},
        corners:
          Array.isArray(cfg.corners) && cfg.corners.length === 4
            ? clonePtList(cfg.corners)
            : [
                { x: 0.38, y: 0.34 },
                { x: 0.62, y: 0.34 },
                { x: 0.62, y: 0.66 },
                { x: 0.38, y: 0.66 }
              ],
        mask:
          Array.isArray(cfg.mask) && cfg.mask.length >= 3
            ? clonePtList(cfg.mask)
            : clonePtList(RECT_8_MASK_DEFAULT),
        H: null,
        HInv: null
      };
      this.zones[id] = z;
      return z;
    }

    addCustomSurface(opts = {}, persist = true) {
      this.customCounter += 1;
      const id = opts.id || `surf_${this.customCounter}`;
      const offset = ((this.customCounter - 1) % 5) * 0.025;
      const z = this.ensureCustomZone(id, {
        label: opts.label || `หน้าฉาก ${this.customCounter}`,
        color: opts.color || CUSTOM_PALETTE[(this.customCounter - 1) % CUSTOM_PALETTE.length],
        source: opts.source || "left",
        brightness: opts.brightness ?? 1.0,
        edgeGlow: opts.edgeGlow ?? true,
        warpMode: opts.warpMode || "warp",
        corners: opts.corners || [
          { x: 0.36 + offset, y: 0.34 + offset },
          { x: 0.58 + offset, y: 0.34 + offset },
          { x: 0.58 + offset, y: 0.66 + offset },
          { x: 0.36 + offset, y: 0.66 + offset }
        ]
      });
      this.activeZoneId = z.id;
      this.editMode = "corners";
      this.selectedPointIdx = 0;
      this.applyZoneTransform(z);
      this.rebuildOverlay();
      if (persist) {
        this.saveState();
        this.onChange(this.exportState());
      }
      return z;
    }

    addIsometricCube(persist = true) {
      // 3 vertex-snapped isometric cube faces meeting at shared center corner C
      const T = { x: 0.50, y: 0.28 };
      const LT = { x: 0.36, y: 0.38 };
      const RT = { x: 0.64, y: 0.38 };
      const C = { x: 0.50, y: 0.48 };
      const LB = { x: 0.36, y: 0.66 };
      const CB = { x: 0.50, y: 0.76 };
      const RB = { x: 0.64, y: 0.66 };

      const fTop = this.addCustomSurface(
        {
          label: "กล่อง 3D · บน",
          color: "#06b6d4",
          source: "platform",
          brightness: 1.15,
          edgeGlow: true,
          warpMode: "warp",
          corners: [T, RT, C, LT]
        },
        false
      );
      const fLeft = this.addCustomSurface(
        {
          label: "กล่อง 3D · ซ้าย",
          color: "#a855f7",
          source: "left",
          brightness: 0.95,
          edgeGlow: true,
          warpMode: "warp",
          corners: [LT, C, CB, LB]
        },
        false
      );
      const fRight = this.addCustomSurface(
        {
          label: "กล่อง 3D · ขวา",
          color: "#ec4899",
          source: "right",
          brightness: 0.72,
          edgeGlow: true,
          warpMode: "warp",
          corners: [C, RT, RB, CB]
        },
        false
      );

      this.activeZoneId = fLeft.id;
      this.editMode = "corners";
      this.applyAllTransforms();
      if (persist) {
        this.saveState();
        this.onChange(this.exportState());
      }
      return [fTop, fLeft, fRight];
    }

    getWingBoxIds(side) {
      const s = side === "right" ? "right" : "left";
      return [`${s}_box_top`, `${s}_box_left`, `${s}_box_right`];
    }

    getWingGroupId(side) {
      return side === "right" ? "right_box" : "left_box";
    }

    isWingIso(side) {
      return this.getWingBoxIds(side).some((id) => Boolean(this.zones[id]));
    }

    selectWing(side) {
      const s = side === "right" ? "right" : "left";
      this.overlaySelectedWing = s;
      const targetId = this.isWingIso(s) ? `${s}_box_left` : s;
      if (this.zones[targetId]) {
        this.activeZoneId = targetId;
        this.selectedPointIdx = 0;
      }
      this.rebuildOverlay();
      this.onChange(this.exportState());
    }

    splitWingTo3Faces(side = "left", persist = true) {
      const s = side === "right" ? "right" : "left";
      const groupId = this.getWingGroupId(s);
      const boxIds = this.getWingBoxIds(s);
      const wingLabel = s === "right" ? "ปีกขวา" : "ปีกซ้าย";
      const colors = s === "right" ? ["#fb7185", "#f43f5e", "#f97316"] : ["#4ade80", "#22c55e", "#14b8a6"];
      const wingZ = this.zones[s];
      let minX = s === "right" ? 0.77 : 0.01;
      let maxX = s === "right" ? 0.99 : 0.23;
      let minY = 0.44;
      let maxY = 0.96;
      if (wingZ && Array.isArray(wingZ.corners) && wingZ.corners.length === 4) {
        const xs = wingZ.corners.map((c) => c.x);
        const ys = wingZ.corners.map((c) => c.y);
        const x0 = Math.min(...xs);
        const x1 = Math.max(...xs);
        const y0 = Math.min(...ys);
        const y1 = Math.max(...ys);
        if (x1 - x0 >= 0.05 && y1 - y0 >= 0.05) {
          minX = x0;
          maxX = x1;
          minY = y0;
          maxY = y1;
        }
      }

      for (const id of boxIds) {
        if (this.zones[id]) this.removeCustomSurface(id, false);
      }

      const h = maxY - minY;
      const cx = (minX + maxX) * 0.5;
      // 3 vertex-snapped box faces (Top + Left-front + Right-front) sharing exact corners
      const T = { x: cx, y: minY };
      const LT = { x: minX, y: minY + h * 0.2 };
      const RT = { x: maxX, y: minY + h * 0.2 };
      const C = { x: cx, y: minY + h * 0.4 };
      const LB = { x: minX, y: minY + h * 0.8 };
      const CB = { x: cx, y: maxY };
      const RB = { x: maxX, y: minY + h * 0.8 };

      if (wingZ) wingZ.enabled = false;
      this.overlaySelectedWing = s;

      // All 3 faces bind source:s + unifiedGroup + unifiedMode:true
      // so ONE giant continuous image/video spans seamlessly across all 3 faces (0ms drift).
      const fTop = this.addCustomSurface(
        {
          id: boxIds[0],
          label: `${wingLabel} · บน`,
          color: colors[0],
          source: s,
          unifiedGroup: groupId,
          unifiedMode: true,
          brightness: 1.0,
          edgeGlow: false,
          warpMode: "warp",
          corners: [T, RT, C, LT]
        },
        false
      );
      const fLeft = this.addCustomSurface(
        {
          id: boxIds[1],
          label: `${wingLabel} · ซ้าย`,
          color: colors[1],
          source: s,
          unifiedGroup: groupId,
          unifiedMode: true,
          brightness: 1.0,
          edgeGlow: false,
          warpMode: "warp",
          corners: [LT, C, CB, LB]
        },
        false
      );
      const fRight = this.addCustomSurface(
        {
          id: boxIds[2],
          label: `${wingLabel} · ขวา`,
          color: colors[2],
          source: s,
          unifiedGroup: groupId,
          unifiedMode: true,
          brightness: 1.0,
          edgeGlow: false,
          warpMode: "warp",
          corners: [C, RT, RB, CB]
        },
        false
      );

      this.activeZoneId = fLeft.id;
      this.editMode = "corners";
      this.applyAllTransforms();
      if (persist) {
        this.saveState();
        this.onChange(this.exportState());
      }
      return [fTop, fLeft, fRight];
    }

    restoreSingleWing(side = "left", persist = true) {
      const s = side === "right" ? "right" : "left";
      for (const id of this.getWingBoxIds(s)) {
        if (this.zones[id]) this.removeCustomSurface(id, false);
      }
      if (this.zones[s]) {
        this.zones[s].enabled = true;
        this.activeZoneId = s;
      }
      this.overlaySelectedWing = s;
      this.editMode = "corners";
      this.applyAllTransforms();
      if (persist) {
        this.saveState();
        this.onChange(this.exportState());
      }
    }

    splitLeftWingTo3Faces(persist = true) {
      return this.splitWingTo3Faces("left", persist);
    }

    restoreSingleLeftWing(persist = true) {
      return this.restoreSingleWing("left", persist);
    }

    isUnifiedActive(z) {
      return Boolean(z && z.isCustom && z.unifiedGroup && z.unifiedMode && !this.testGridActive);
    }

    getUnifiedGroupMembers(groupId) {
      if (!groupId) return [];
      return Object.values(this.zones).filter((other) => other.isCustom && other.unifiedGroup === groupId);
    }

    getUnifiedGroupBox(groupId, vw, vh) {
      const members = this.getUnifiedGroupMembers(groupId);
      if (!members.length) return null;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const m of members) {
        if (!Array.isArray(m.corners)) continue;
        for (const c of m.corners) {
          const px = c.x * vw;
          const py = c.y * vh;
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
      }
      if (!Number.isFinite(minX)) return null;
      return { minX, maxX, minY, maxY };
    }

    refreshUnifiedGroup(groupId) {
      if (!groupId) return;
      for (const m of this.getUnifiedGroupMembers(groupId)) {
        this.applyZoneTransform(m);
      }
    }

    setGroupUnifiedMode(groupId, unifiedMode) {
      const members = this.getUnifiedGroupMembers(groupId);
      if (!members.length) return;
      const modeBool = Boolean(unifiedMode);
      for (const m of members) {
        m.unifiedMode = modeBool;
      }
      this.applyAllTransforms();
      this.saveState();
      this.onChange(this.exportState());
    }

    setGroupMoveEnabled(enabled) {
      this.groupMoveEnabled = Boolean(enabled);
      this.saveState();
      this.onChange(this.exportState());
    }

    setBatchZoneCorners(updates) {
      if (!updates || typeof updates !== "object") return;
      const unifiedGroupsToRefresh = new Set();
      for (const [zoneId, corners] of Object.entries(updates)) {
        const z = this.zones[zoneId];
        if (!z || !Array.isArray(corners) || corners.length !== 4) continue;
        z.corners = corners.map((c) => ({
          x: Math.max(-0.25, Math.min(1.25, Number(c.x) || 0)),
          y: Math.max(-0.25, Math.min(1.25, Number(c.y) || 0))
        }));
        if (z.unifiedGroup && z.unifiedMode && !this.testGridActive) {
          unifiedGroupsToRefresh.add(z.unifiedGroup);
        } else {
          this.applyZoneTransform(z);
        }
      }
      for (const gid of unifiedGroupsToRefresh) {
        this.refreshUnifiedGroup(gid);
      }
      this.rebuildOverlay();
      this.saveState();
      this.onChange(this.exportState());
    }

    setTestGridActive(active) {
      const next = Boolean(active);
      if (this.testGridActive === next) return;
      this.testGridActive = next;
      this.applyAllTransforms();
    }

    isSourceReferencedByEnabledCustom(zoneId) {
      for (const other of Object.values(this.zones)) {
        if (other.isCustom && other.enabled && other.source === zoneId) return true;
      }
      return false;
    }

    refreshBuiltInSourceVisibility() {
      for (const id of this.builtInIds) {
        const bz = this.zones[id];
        if (!bz || !bz.containerEl) continue;
        this.applyZoneVisibility(bz);
      }
    }

    applyZoneVisibility(z) {
      if (!z || !z.containerEl) return;
      if (z.enabled) {
        z.containerEl.style.display = "block";
        z.containerEl.style.visibility = "visible";
        z.containerEl.style.opacity = "";
      } else if (!z.isCustom && this.isSourceReferencedByEnabledCustom(z.id)) {
        // Keep disabled source container mounted with visibility:hidden so Chromium keeps decoding its <video>
        z.containerEl.style.display = "block";
        z.containerEl.style.visibility = "hidden";
        z.containerEl.style.opacity = "0";
      } else {
        z.containerEl.style.display = "none";
        z.containerEl.style.visibility = "visible";
        z.containerEl.style.opacity = "";
      }
    }

    removeCustomSurface(zoneId, persist = true) {
      const z = this.zones[zoneId];
      if (!z || !z.isCustom) return false;
      if (z.containerEl && z.containerEl.parentNode) {
        z.containerEl.parentNode.removeChild(z.containerEl);
      }
      delete this.zones[zoneId];
      if (this.activeZoneId === zoneId) {
        this.activeZoneId = this.builtInIds[0] || Object.keys(this.zones)[0] || "center";
      }
      this.refreshBuiltInSourceVisibility();
      this.rebuildOverlay();
      if (persist) {
        this.saveState();
        this.onChange(this.exportState());
      }
      return true;
    }

    getCustomSurfaces() {
      return Object.values(this.zones).filter((z) => z.isCustom && z.canvasEl && z.ctx);
    }

    setSnapEnabled(enabled) {
      this.snapEnabled = Boolean(enabled);
      this.saveState();
      this.onChange(this.exportState());
    }

    snapCornerPoint(excludeZoneId, nx, ny, skipSnap = false) {
      if (!this.snapEnabled || skipSnap) {
        this.lastSnapPt = null;
        return { x: nx, y: ny, snapped: false };
      }
      const SNAP_THRESH = 0.016;
      let bestDist = SNAP_THRESH;
      let best = null;
      for (const z of Object.values(this.zones)) {
        if (z.id === excludeZoneId || !z.enabled) continue;
        for (const c of z.corners) {
          const d = Math.hypot(c.x - nx, c.y - ny);
          if (d < bestDist) {
            bestDist = d;
            best = { x: c.x, y: c.y };
          }
        }
      }
      this.lastSnapPt = best;
      return best ? { x: best.x, y: best.y, snapped: true } : { x: nx, y: ny, snapped: false };
    }

    setZoneProps(zoneId, patch = {}) {
      const z = this.zones[zoneId];
      if (!z || !patch || typeof patch !== "object") return;
      if (typeof patch.label === "string" && patch.label.trim()) z.label = patch.label.trim().slice(0, 28);
      if (["center", "left", "right", "platform"].includes(patch.source)) z.source = patch.source;
      if (patch.brightness !== undefined && Number.isFinite(Number(patch.brightness))) {
        z.brightness = Math.max(0.35, Math.min(1.4, Number(patch.brightness)));
      }
      if (typeof patch.edgeGlow === "boolean") z.edgeGlow = patch.edgeGlow;
      this.applyZoneTransform(z);
      this.refreshBuiltInSourceVisibility();
      this.saveState();
      this.onChange(this.exportState());
    }

    exportState() {
      const zonesOut = {};
      const zoneOrder = Object.keys(this.zones);
      for (const id of zoneOrder) {
        const z = this.zones[id];
        const clonedCues = {};
        for (const [cid, fit] of Object.entries(z.contentByCue || {})) {
          clonedCues[cid] = this.normalizeFit(fit);
        }
        zonesOut[id] = {
          id: z.id,
          label: z.label,
          color: z.color,
          isCustom: Boolean(z.isCustom),
          source: z.source || z.id,
          unifiedGroup: z.unifiedGroup || null,
          unifiedMode: Boolean(z.unifiedMode),
          brightness: Number((z.brightness ?? 1.0).toFixed(2)),
          edgeGlow: Boolean(z.edgeGlow),
          enabled: Boolean(z.enabled),
          warpMode: z.warpMode === "upright" ? "upright" : "warp",
          clipToFrame: z.clipToFrame !== false,
          contentByCue: clonedCues,
          corners: clonePtList(z.corners),
          mask: clonePtList(z.mask)
        };
      }
      return {
        preset: this.currentPreset,
        activeZoneId: this.activeZoneId,
        editMode: this.editMode,
        activeCueId: this.activeCueId,
        snapEnabled: this.snapEnabled,
        groupMoveEnabled: this.groupMoveEnabled,
        zoneOrder,
        zones: zonesOut
      };
    }

    importState(data, persist = true) {
      if (!data || typeof data !== "object") return false;
      const srcZones = data.zones || data;
      let updated = false;

      // Remove stale custom surfaces not present in incoming state
      for (const existingId of Object.keys(this.zones)) {
        if (this.zones[existingId].isCustom && !srcZones[existingId]) {
          this.removeCustomSurface(existingId, false);
          updated = true;
        }
      }

      // Recreate any custom surfaces listed in incoming state
      const order = Array.isArray(data.zoneOrder) ? data.zoneOrder : Object.keys(srcZones);
      for (const id of order) {
        const incoming = srcZones[id];
        if (!incoming || typeof incoming !== "object") continue;
        if (!this.zones[id] && incoming.isCustom) {
          this.ensureCustomZone(id, incoming);
          updated = true;
        }
      }

      for (const [id, z] of Object.entries(this.zones)) {
        const incoming = srcZones[id];
        if (!incoming) continue;
        if (typeof incoming.enabled === "boolean") z.enabled = incoming.enabled;
        if (typeof incoming.label === "string" && incoming.label.trim() && z.isCustom) z.label = incoming.label;
        if (typeof incoming.color === "string" && z.isCustom) z.color = incoming.color;
        if (["center", "left", "right", "platform"].includes(incoming.source)) z.source = incoming.source;
        if (z.isCustom) {
          if (typeof incoming.unifiedGroup === "string" || incoming.unifiedGroup === null) {
            z.unifiedGroup = incoming.unifiedGroup;
            updated = true;
          }
          if (typeof incoming.unifiedMode === "boolean") {
            z.unifiedMode = incoming.unifiedMode;
            updated = true;
          }
        }
        if (Number.isFinite(Number(incoming.brightness))) {
          z.brightness = Math.max(0.35, Math.min(1.4, Number(incoming.brightness)));
        }
        if (typeof incoming.edgeGlow === "boolean") z.edgeGlow = incoming.edgeGlow;
        if (incoming.warpMode === "upright" || incoming.warpMode === "warp") {
          z.warpMode = incoming.warpMode;
          updated = true;
        }
        if (typeof incoming.clipToFrame === "boolean") {
          z.clipToFrame = incoming.clipToFrame;
          updated = true;
        }
        if (incoming.contentByCue && typeof incoming.contentByCue === "object") {
          const nextMap = {};
          for (const [cid, fit] of Object.entries(incoming.contentByCue)) {
            nextMap[String(cid)] = this.normalizeFit(fit);
          }
          z.contentByCue = nextMap;
          updated = true;
        }
        if (Array.isArray(incoming.corners) && incoming.corners.length === 4) {
          z.corners = incoming.corners.map((p) => ({
            x: Math.max(-0.25, Math.min(1.25, Number(p.x) || 0)),
            y: Math.max(-0.25, Math.min(1.25, Number(p.y) || 0))
          }));
          updated = true;
        }
        if (Array.isArray(incoming.mask) && incoming.mask.length >= 3) {
          z.mask = incoming.mask.map((p) => ({
            x: Math.max(0, Math.min(1, Number(p.x) || 0)),
            y: Math.max(0, Math.min(1, Number(p.y) || 0))
          }));
          updated = true;
        }
      }
      if (typeof data.snapEnabled === "boolean") {
        this.snapEnabled = data.snapEnabled;
      }
      if (typeof data.groupMoveEnabled === "boolean") {
        this.groupMoveEnabled = data.groupMoveEnabled;
      }
      if (typeof data.preset === "string" && this.presets[data.preset]) {
        this.currentPreset = data.preset;
      }
      if (typeof data.activeZoneId === "string" && this.zones[data.activeZoneId]) {
        this.activeZoneId = data.activeZoneId;
      }
      if (data.editMode === "corners" || data.editMode === "mask" || data.editMode === "content") {
        this.editMode = data.editMode;
      }
      if (updated) {
        this.applyAllTransforms();
        if (persist) {
          this.saveState();
          this.onChange(this.exportState());
        }
      }
      return updated;
    }

    loadState() {
      try {
        const raw = localStorage.getItem(this.storageKey);
        if (!raw) return null;
        return JSON.parse(raw);
      } catch (_) {
        return null;
      }
    }

    saveState() {
      try {
        localStorage.setItem(this.storageKey, JSON.stringify(this.exportState()));
        return true;
      } catch (_) {
        return false;
      }
    }

    saveCorners() {
      return this.saveState();
    }

    applyPreset(presetId, persist = true) {
      const p = this.presets[presetId];
      if (!p || !p.zones) return;
      this.currentPreset = presetId;
      for (const [id, z] of Object.entries(this.zones)) {
        const pz = p.zones[id];
        if (!pz) continue;
        z.enabled = Boolean(pz.enabled);
        z.corners = clonePtList(pz.corners);
        z.mask = clonePtList(pz.mask);
      }
      this.applyAllTransforms();
      if (persist) {
        this.saveState();
        this.onChange(this.exportState());
      }
    }

    resetActiveZone() {
      const p = this.presets[this.currentPreset] || this.presets[this.defaultPreset];
      const z = this.getZone(this.activeZoneId);
      if (!z || !p?.zones?.[z.id]) return;
      z.corners = clonePtList(p.zones[z.id].corners);
      z.mask = clonePtList(p.zones[z.id].mask);
      z.enabled = Boolean(p.zones[z.id].enabled);
      this.applyZoneTransform(z);
      this.rebuildOverlay();
      this.saveState();
      this.onChange(this.exportState());
    }

    resetCorners() {
      this.applyPreset(this.currentPreset, true);
    }

    setActive(isActive) {
      this.active = Boolean(isActive);
      this.overlayEl.classList.toggle("active", this.active);
      this.rebuildOverlay();
    }

    toggle() {
      this.setActive(!this.active);
      return this.active;
    }

    setActiveZone(zoneId) {
      if (!this.zones[zoneId]) return;
      this.activeZoneId = zoneId;
      if (zoneId === "left" || zoneId.startsWith("left_box_")) this.overlaySelectedWing = "left";
      else if (zoneId === "right" || zoneId.startsWith("right_box_")) this.overlaySelectedWing = "right";
      this.selectedPointIdx = 0;
      this.rebuildOverlay();
      this.onChange(this.exportState());
    }

    setEditMode(mode) {
      if (mode !== "corners" && mode !== "mask" && mode !== "content") return;
      this.editMode = mode;
      this.selectedPointIdx = 0;
      this.rebuildOverlay();
      this.onChange(this.exportState());
    }

    setZoneEnabled(zoneId, enabled) {
      const z = this.zones[zoneId];
      if (!z) return;
      z.enabled = Boolean(enabled);
      this.applyZoneTransform(z);
      this.refreshBuiltInSourceVisibility();
      this.rebuildOverlay();
      this.saveState();
      this.onChange(this.exportState());
    }

    setZoneCorners(zoneId, corners) {
      const z = this.zones[zoneId];
      if (!z || !Array.isArray(corners) || corners.length !== 4) return;
      z.corners = corners.map((c) => ({
        x: Math.max(-0.25, Math.min(1.25, Number(c.x) || 0)),
        y: Math.max(-0.25, Math.min(1.25, Number(c.y) || 0))
      }));
      if (z.unifiedGroup && z.unifiedMode && !this.testGridActive) {
        this.refreshUnifiedGroup(z.unifiedGroup);
      } else {
        this.applyZoneTransform(z);
      }
      this.rebuildOverlay();
      this.saveState();
      this.onChange(this.exportState());
    }

    setZoneMask(zoneId, mask) {
      const z = this.zones[zoneId];
      if (!z || !Array.isArray(mask) || mask.length < 3) return;
      z.mask = mask.map((c) => ({
        x: Math.max(0, Math.min(1, Number(c.x) || 0)),
        y: Math.max(0, Math.min(1, Number(c.y) || 0))
      }));
      this.applyZoneTransform(z);
      this.rebuildOverlay();
      this.saveState();
      this.onChange(this.exportState());
    }

    setCurrentCue(cueId) {
      const next = Number(cueId);
      if (!Number.isFinite(next)) return;
      this.activeCueId = next;
      this.applyAllTransforms();
    }

    setZoneWarpMode(zoneId, mode) {
      const z = this.zones[zoneId];
      if (!z || (mode !== "upright" && mode !== "warp")) return;
      z.warpMode = mode;
      this.applyZoneTransform(z);
      this.saveState();
      this.onChange(this.exportState());
    }

    setZoneClip(zoneId, clipToFrame) {
      const z = this.zones[zoneId];
      if (!z) return;
      z.clipToFrame = Boolean(clipToFrame);
      this.applyZoneTransform(z);
      this.saveState();
      this.onChange(this.exportState());
    }

    setZoneContent(zoneId, cueId, fit) {
      const z = this.zones[zoneId];
      if (!z) return;
      const cid = String(cueId ?? this.activeCueId ?? 0);
      const norm = this.normalizeFit(fit);
      if (z.unifiedGroup && z.unifiedMode) {
        for (const m of this.getUnifiedGroupMembers(z.unifiedGroup)) {
          if (!m.contentByCue) m.contentByCue = {};
          m.contentByCue[cid] = { ...norm };
        }
        this.refreshUnifiedGroup(z.unifiedGroup);
      } else {
        if (!z.contentByCue) z.contentByCue = {};
        z.contentByCue[cid] = norm;
        this.applyZoneTransform(z);
      }
      this.saveState();
      this.onChange(this.exportState());
    }

    applyZoneContentToAllCues(zoneId, fit, cueIds) {
      const z = this.zones[zoneId];
      if (!z) return;
      const norm = this.normalizeFit(fit);
      const ids = Array.isArray(cueIds) && cueIds.length ? cueIds : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
      const targets = z.unifiedGroup && z.unifiedMode ? this.getUnifiedGroupMembers(z.unifiedGroup) : [z];
      for (const m of targets) {
        if (!m.contentByCue) m.contentByCue = {};
        for (const cid of ids) {
          m.contentByCue[String(cid)] = { ...norm };
        }
      }
      if (z.unifiedGroup && z.unifiedMode) this.refreshUnifiedGroup(z.unifiedGroup);
      else this.applyZoneTransform(z);
      this.saveState();
      this.onChange(this.exportState());
    }

    resetZoneContent(zoneId, cueId) {
      const z = this.zones[zoneId];
      if (!z) return;
      const cid = String(cueId ?? this.activeCueId ?? 0);
      if (z.unifiedGroup && z.unifiedMode) {
        for (const m of this.getUnifiedGroupMembers(z.unifiedGroup)) {
          if (m.contentByCue) delete m.contentByCue[cid];
        }
        this.refreshUnifiedGroup(z.unifiedGroup);
      } else {
        if (z.contentByCue) delete z.contentByCue[cid];
        this.applyZoneTransform(z);
      }
      this.saveState();
      this.onChange(this.exportState());
    }

    applyInnerContentTransform(z, baseScale) {
      if (!z || !z.containerEl) return;
      const fit = this.getZoneContentFit(z, this.activeCueId);
      const finalScale = baseScale * fit.scale;
      const txPct = (fit.x * 100).toFixed(2);
      const tyPct = (fit.y * 100).toFixed(2);
      const hasTransform =
        Math.abs(finalScale - 1.0) > 0.002 ||
        Math.abs(fit.x) > 0.002 ||
        Math.abs(fit.y) > 0.002;
      const cssTf = hasTransform
        ? `translate(${txPct}%, ${tyPct}%) scale(${finalScale.toFixed(4)})`
        : "";
      for (const child of z.containerEl.children) {
        if (child.style.transform !== cssTf) {
          child.style.transform = cssTf;
        }
      }
    }

    applyZoneTransform(z) {
      if (!z || !z.containerEl) return;
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
      const src = [
        [0, 0],
        [z.stageW, 0],
        [z.stageW, z.stageH],
        [0, z.stageH]
      ];
      const dst = z.corners.map((c) => [c.x * vw, c.y * vh]);
      const H = computeHomography(src, dst);
      if (H) {
        z.H = H;
        z.HInv = invert3x3(H);
      }

      if (this.isUnifiedActive(z)) {
        // Unified Single-Image Box Projection: all faces in the group share ONE exact bounding transform
        // and clip strictly to each face's 4-corner polygon, so ONE giant brain/video spans all 3 faces seamlessly.
        const gbox = this.getUnifiedGroupBox(z.unifiedGroup, vw, vh);
        if (gbox) {
          const bw = Math.max(8, gbox.maxX - gbox.minX);
          const bh = Math.max(8, gbox.maxY - gbox.minY);
          const cx = (gbox.minX + gbox.maxX) * 0.5;
          const cy = (gbox.minY + gbox.maxY) * 0.5;
          const sBox = Math.max(bw / z.stageW, bh / z.stageH);
          const tx = cx - (z.stageW * sBox) * 0.5;
          const ty = cy - (z.stageH * sBox) * 0.5;

          z.containerEl.style.transform = `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${sBox.toFixed(6)})`;

          // Slight 0.6px outward bleed from face centroid kills subpixel hairline seams along shared edges
          const fcx = (dst[0][0] + dst[1][0] + dst[2][0] + dst[3][0]) * 0.25;
          const fcy = (dst[0][1] + dst[1][1] + dst[2][1] + dst[3][1]) * 0.25;
          const clipPts = dst
            .map(([px, py]) => {
              const vx = px - fcx;
              const vy = py - fcy;
              const vlen = Math.hypot(vx, vy) || 1;
              const ex = px + (vx / vlen) * 0.6;
              const ey = py + (vy / vlen) * 0.6;
              const lxPct = ((ex - tx) / (z.stageW * sBox)) * 100;
              const lyPct = ((ey - ty) / (z.stageH * sBox)) * 100;
              return `${lxPct.toFixed(3)}% ${lyPct.toFixed(3)}%`;
            })
            .join(", ");
          const allowOverflow = z.clipToFrame === false;
          z.containerEl.classList?.toggle?.("no-clip-zone", allowOverflow);
          z.containerEl.style.clipPath = allowOverflow ? "none" : `polygon(${clipPts})`;
          this.applyInnerContentTransform(z, 1.0);
        }
      } else if (z.warpMode === "upright" && z.H) {
        // Upright Mask/Crop mode: keep image 100% upright & 1:1 un-stretched, clipped to exact slanted/8-pt frame
        const polyPts =
          Array.isArray(z.mask) && z.mask.length >= 3
            ? z.mask.map((p) => applyHomographyPt(z.H, p.x * z.stageW, p.y * z.stageH))
            : dst;
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const [px, py] of polyPts) {
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
        const bw = Math.max(8, maxX - minX);
        const bh = Math.max(8, maxY - minY);
        const cx = (minX + maxX) * 0.5;
        const cy = (minY + maxY) * 0.5;

        // Uniform scale covering entire polygon bounding box (zero skew, zero aspect distortion)
        const sBox = Math.max(bw / z.stageW, bh / z.stageH);
        const tx = cx - (z.stageW * sBox) * 0.5;
        const ty = cy - (z.stageH * sBox) * 0.5;

        z.containerEl.style.transform = `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${sBox.toFixed(6)})`;

        const clipPts = polyPts
          .map(([px, py]) => {
            const lxPct = ((px - tx) / (z.stageW * sBox)) * 100;
            const lyPct = ((py - ty) / (z.stageH * sBox)) * 100;
            return `${lxPct.toFixed(2)}% ${lyPct.toFixed(2)}%`;
          })
          .join(", ");
        const allowOverflow = z.clipToFrame === false;
        z.containerEl.classList?.toggle?.("no-clip-zone", allowOverflow);
        z.containerEl.style.clipPath = allowOverflow ? "none" : `polygon(${clipPts})`;

        // Base contain-fit scale so 100% displays the full upright object cleanly inside the slanted/narrow frame
        const containRatio = Math.min(bw / (z.stageW * sBox), bh / (z.stageH * sBox));
        this.applyInnerContentTransform(z, containRatio);
      } else {
        // 3D Perspective Warp mode (Keystone homography)
        if (H) {
          const cssMatrix = [
            H[0][0], H[1][0], 0, H[2][0],
            H[0][1], H[1][1], 0, H[2][1],
            0, 0, 1, 0,
            H[0][2], H[1][2], 0, H[2][2]
          ]
            .map((n) => n.toFixed(8))
            .join(", ");
          z.containerEl.style.transform = `matrix3d(${cssMatrix})`;
        }

        const clipPts = z.mask
          .map((p) => `${(p.x * 100).toFixed(2)}% ${(p.y * 100).toFixed(2)}%`)
          .join(", ");
        const allowOverflow = z.clipToFrame === false;
        z.containerEl.classList?.toggle?.("no-clip-zone", allowOverflow);
        z.containerEl.style.clipPath = allowOverflow ? "none" : `polygon(${clipPts})`;
        this.applyInnerContentTransform(z, 1.0);
      }

      // Per-face 3D directional shading brightness + optional luminous 3D edge outline
      const br = z.brightness ?? 1.0;
      const targetFilter = Math.abs(br - 1.0) > 0.01 ? `brightness(${br.toFixed(2)})` : "";
      if (z.containerEl.style.filter !== targetFilter) {
        z.containerEl.style.filter = targetFilter;
      }
      z.containerEl.classList?.toggle?.("edge-glow-zone", Boolean(z.edgeGlow));
      this.applyZoneVisibility(z);
    }

    applyAllTransforms() {
      // Draw inactive zones first, active zone LAST so the focused zone is always on top for smooth dragging
      const orderedZones = Object.values(this.zones).sort((a, b) =>
        a.id === this.activeZoneId ? 1 : b.id === this.activeZoneId ? -1 : 0
      );
      for (const z of orderedZones) {
        this.applyZoneTransform(z);
      }
      if (this.active) this.rebuildOverlay();
    }

    screenToStage(screenX, screenY, zoneId = "center") {
      const z = this.zones[zoneId] || this.zones.center;
      if (!z || !z.HInv) {
        return {
          x: (screenX / (window.innerWidth || 1)) * (z?.stageW || 1280),
          y: (screenY / (window.innerHeight || 1)) * (z?.stageH || 720)
        };
      }
      const m = z.HInv;
      const w = m[2][0] * screenX + m[2][1] * screenY + m[2][2];
      if (Math.abs(w) < 1e-8) return null;
      return {
        x: (m[0][0] * screenX + m[0][1] * screenY + m[0][2]) / w,
        y: (m[1][0] * screenX + m[1][1] * screenY + m[1][2]) / w
      };
    }

    selectCorner(idx) {
      const z = this.getZone(this.activeZoneId);
      if (!z) return;
      const count = this.editMode === "mask" ? z.mask.length : this.editMode === "content" ? 4 : RECT_8_HANDLES.length;
      this.selectedPointIdx = ((idx % count) + count) % count;
      this.updateHandleSelection();
    }

    selectNextPoint() {
      this.selectCorner(this.selectedPointIdx + 1);
    }

    nudgeSelected(dxPx, dyPx) {
      const z = this.getZone(this.activeZoneId);
      if (!z) return;
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
      if (this.editMode === "content") {
        const box = this.getZoneContentScreenBox(z);
        const cur = this.getZoneContentFit(z, this.activeCueId);
        const cid = String(this.activeCueId ?? 0);
        const nextFit = this.normalizeFit({
          scale: cur.scale,
          x: cur.x + dxPx / Math.max(10, box.wc),
          y: cur.y + dyPx / Math.max(10, box.hc)
        });
        if (z.unifiedGroup && z.unifiedMode) {
          for (const m of this.getUnifiedGroupMembers(z.unifiedGroup)) {
            if (!m.contentByCue) m.contentByCue = {};
            m.contentByCue[cid] = { ...nextFit };
          }
        } else {
          if (!z.contentByCue) z.contentByCue = {};
          z.contentByCue[cid] = nextFit;
        }
      } else if (this.editMode === "corners") {
        const spec = RECT_8_HANDLES[this.selectedPointIdx % RECT_8_HANDLES.length];
        if (spec.type === "corner") {
          const c = z.corners[spec.cornerIdx];
          c.x = Math.max(-0.25, Math.min(1.25, c.x + dxPx / vw));
          c.y = Math.max(-0.25, Math.min(1.25, c.y + dyPx / vh));
        } else {
          for (const ci of spec.pair) {
            z.corners[ci].x = Math.max(-0.25, Math.min(1.25, z.corners[ci].x + dxPx / vw));
            z.corners[ci].y = Math.max(-0.25, Math.min(1.25, z.corners[ci].y + dyPx / vh));
          }
        }
      } else if (z.H && z.HInv) {
        const mp = z.mask[this.selectedPointIdx % z.mask.length];
        const [sx, sy] = applyHomographyPt(z.H, mp.x * z.stageW, mp.y * z.stageH);
        const st = this.screenToStage(sx + dxPx, sy + dyPx, z.id);
        if (st) {
          mp.x = Math.max(0, Math.min(1, st.x / z.stageW));
          mp.y = Math.max(0, Math.min(1, st.y / z.stageH));
        }
      }
      if (z.unifiedGroup && z.unifiedMode && !this.testGridActive) {
        this.refreshUnifiedGroup(z.unifiedGroup);
      } else {
        this.applyZoneTransform(z);
      }
      this.updateOverlayGeometry();
      this.saveState();
      this.onChange(this.exportState());
    }

    updateHandleSelection() {
      this.handleEls.forEach((h, i) => {
        h.classList.toggle("selected", i === this.selectedPointIdx);
      });
    }

    bindBannerEvents() {
      if (!this.bannerEl || this.bannerBound) return;
      this.bannerBound = true;
      this.bannerEl.addEventListener("pointerdown", (ev) => {
        ev.stopPropagation();
      });
      this.bannerEl.addEventListener("click", (ev) => {
        const btn = ev.target.closest("button");
        if (!btn) return;
        ev.preventDefault();
        ev.stopPropagation();

        if (btn.dataset.ovWing) {
          this.selectWing(btn.dataset.ovWing);
          return;
        }
        if (btn.dataset.ovShape) {
          const wing = this.overlaySelectedWing === "right" ? "right" : "left";
          if (btn.dataset.ovShape === "iso") {
            this.splitWingTo3Faces(wing, true);
          } else {
            this.restoreSingleWing(wing, true);
          }
          return;
        }
        if (btn.dataset.ovUnified) {
          const wing = this.overlaySelectedWing === "right" ? "right" : "left";
          const gid = this.getWingGroupId(wing);
          const members = this.getUnifiedGroupMembers(gid);
          if (members.length) {
            const nextUnified = !members[0].unifiedMode;
            this.setGroupUnifiedMode(gid, nextUnified);
          }
          return;
        }
        if (btn.dataset.ovGmove) {
          this.setGroupMoveEnabled(!this.groupMoveEnabled);
          this.rebuildOverlay();
          return;
        }
      });
    }

    rebuildOverlay() {
      if (!this.overlayEl || !this.svgEl) return;
      for (const h of this.handleEls) h.remove();
      this.handleEls = [];

      if (!this.active) {
        this.svgEl.innerHTML = "";
        return;
      }

      const activeZ = this.getZone(this.activeZoneId);
      if (this.bannerEl && activeZ) {
        const modeTxt =
          this.editMode === "content"
            ? "ลาก/ย่อขยายวิดีโอ (ดับเบิลคลิกสลับกลับ)"
            : this.editMode === "mask"
            ? `ดัดรูป (${activeZ.mask.length} จุด MASK)`
            : "ดึงกรอบ 8 จุด";
        const selWing = this.overlaySelectedWing === "right" ? "right" : "left";
        const selWingIso = this.isWingIso(selWing);
        const selMembers = selWingIso ? this.getUnifiedGroupMembers(this.getWingGroupId(selWing)) : [];
        const selUnified = selMembers.length > 0 && Boolean(selMembers[0].unifiedMode);
        const wingAccent = selWing === "right" ? "#fb7185" : "#4ade80";

        this.bannerEl.innerHTML =
          `<div class="ks-banner-head">` +
          `<strong>MAPPING · <span style="color:${activeZ.color}">${activeZ.label}</span> · ${modeTxt}</strong>` +
          `<span class="ks-banner-hint"><kbd>2</kbd> ซ้าย · <kbd>3</kbd> ขวา · ลากกลางกล่อง = ย้ายทั้ง 3 ด้าน (<kbd>Alt</kbd> แยก) · <kbd>C</kbd>/<kbd>Esc</kbd> ล็อก</span>` +
          `</div>` +
          `<div class="ks-banner-controls">` +
          `<div class="ks-pill-group">` +
          `<button type="button" class="ks-pill${selWing === "left" ? " active green" : ""}" data-ov-wing="left">ปีกซ้าย${this.isWingIso("left") ? " (3D)" : ""}</button>` +
          `<button type="button" class="ks-pill${selWing === "right" ? " active rose" : ""}" data-ov-wing="right">ปีกขวา${this.isWingIso("right") ? " (3D)" : ""}</button>` +
          `</div>` +
          `<span class="ks-sep"></span>` +
          `<div class="ks-pill-group">` +
          `<button type="button" class="ks-pill${!selWingIso ? " active" : ""}" data-ov-shape="flat">ปีกแบบเดิม</button>` +
          `<button type="button" class="ks-pill${selWingIso ? " active" : ""}" style="${selWingIso ? `border-color:${wingAccent};color:${wingAccent};` : ""}" data-ov-shape="iso">ลูกบาศก์ Isometric</button>` +
          `</div>` +
          (selWingIso
            ? `<span class="ks-sep"></span>` +
              `<button type="button" class="ks-pill${selUnified ? " active" : ""}" data-ov-unified="toggle">${selUnified ? "ภาพเดียวคลุม 3 ด้าน" : "ซ้ำทุกด้าน"}</button>` +
              `<button type="button" class="ks-pill${this.groupMoveEnabled ? " active" : ""}" data-ov-gmove="toggle">${this.groupMoveEnabled ? "ย้ายทั้งบล็อก: เปิด" : "ย้ายแยกด้าน"}</button>`
            : "") +
          `</div>`;
      }

      const isMask = this.editMode === "mask";
      const isContent = this.editMode === "content";
      const count = isMask ? activeZ.mask.length : isContent ? 4 : RECT_8_HANDLES.length;
      if (this.selectedPointIdx >= count) this.selectedPointIdx = 0;

      const contentLabels = ["↖", "↗", "↘", "↙"];
      for (let i = 0; i < count; i++) {
        const spec = isMask || isContent ? null : RECT_8_HANDLES[i];
        const isEdge = !isMask && !isContent && spec.type === "edge";
        const handle = document.createElement("div");
        handle.className =
          "keystone-handle" +
          (isEdge ? " edge-handle" : "") +
          (i === this.selectedPointIdx ? " selected" : "");
        handle.textContent = isMask ? `M${i + 1}` : isContent ? contentLabels[i] : spec.label;
        handle.style.borderColor = isContent ? "#e879f9" : activeZ.color;
        handle.style.color = isContent ? "#e879f9" : activeZ.color;
        handle.dataset.index = String(i);

        handle.addEventListener("pointerdown", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const vw = window.innerWidth || 1280;
          const vh = window.innerHeight || 720;
          if (this.editMode === "content") {
            const box = this.getZoneContentScreenBox(activeZ);
            const curFit = this.getZoneContentFit(activeZ, this.activeCueId);
            this.dragging = {
              zoneId: activeZ.id,
              mode: "content",
              idx: i,
              vidCx: box.cx,
              vidCy: box.cy,
              startDist: Math.max(12, Math.hypot(ev.clientX - box.cx, ev.clientY - box.cy)),
              startFit: { ...curFit }
            };
          } else {
            this.dragging = {
              zoneId: activeZ.id,
              mode: this.editMode,
              idx: i,
              startX: ev.clientX / vw,
              startY: ev.clientY / vh,
              startCorners: clonePtList(activeZ.corners)
            };
          }
          this.selectCorner(i);
          handle.setPointerCapture(ev.pointerId);
        });

        handle.addEventListener("pointermove", (ev) => {
          if (!this.dragging || this.dragging.idx !== i || this.dragging.zoneId !== activeZ.id) return;
          const vw = window.innerWidth || 1280;
          const vh = window.innerHeight || 720;
          if (this.dragging.mode === "content") {
            const curDist = Math.max(6, Math.hypot(ev.clientX - this.dragging.vidCx, ev.clientY - this.dragging.vidCy));
            const nextScale = this.dragging.startFit.scale * (curDist / this.dragging.startDist);
            const cid = String(this.activeCueId ?? 0);
            const nextFit = this.normalizeFit({
              scale: nextScale,
              x: this.dragging.startFit.x,
              y: this.dragging.startFit.y
            });
            if (activeZ.unifiedGroup && activeZ.unifiedMode) {
              for (const m of this.getUnifiedGroupMembers(activeZ.unifiedGroup)) {
                if (!m.contentByCue) m.contentByCue = {};
                m.contentByCue[cid] = { ...nextFit };
              }
              this.refreshUnifiedGroup(activeZ.unifiedGroup);
            } else {
              if (!activeZ.contentByCue) activeZ.contentByCue = {};
              activeZ.contentByCue[cid] = nextFit;
              this.applyZoneTransform(activeZ);
            }
            this.updateOverlayGeometry();
            return;
          }
          const nx = ev.clientX / vw;
          const ny = ev.clientY / vh;
          if (this.dragging.mode === "corners") {
            const sp = RECT_8_HANDLES[i];
            if (sp.type === "corner") {
              const clampedX = Math.max(-0.25, Math.min(1.25, nx));
              const clampedY = Math.max(-0.25, Math.min(1.25, ny));
              const snapped = this.snapCornerPoint(activeZ.id, clampedX, clampedY, ev.altKey);
              activeZ.corners[sp.cornerIdx].x = snapped.x;
              activeZ.corners[sp.cornerIdx].y = snapped.y;
            } else {
              this.lastSnapPt = null;
              const dx = nx - this.dragging.startX;
              const dy = ny - this.dragging.startY;
              for (const ci of sp.pair) {
                activeZ.corners[ci].x = Math.max(-0.25, Math.min(1.25, this.dragging.startCorners[ci].x + dx));
                activeZ.corners[ci].y = Math.max(-0.25, Math.min(1.25, this.dragging.startCorners[ci].y + dy));
              }
            }
          } else {
            const st = this.screenToStage(ev.clientX, ev.clientY, activeZ.id);
            if (st) {
              activeZ.mask[i].x = Math.max(0, Math.min(1, st.x / activeZ.stageW));
              activeZ.mask[i].y = Math.max(0, Math.min(1, st.y / activeZ.stageH));
            }
          }
          if (activeZ.unifiedGroup && activeZ.unifiedMode && !this.testGridActive) {
            this.refreshUnifiedGroup(activeZ.unifiedGroup);
          } else {
            this.applyZoneTransform(activeZ);
          }
          this.updateOverlayGeometry();
        });

        const stopDrag = () => {
          if (this.dragging && this.dragging.idx === i) {
            this.dragging = null;
            this.lastSnapPt = null;
            this.updateOverlayGeometry();
            this.saveState();
            this.onChange(this.exportState());
          }
        };
        handle.addEventListener("pointerup", stopDrag);
        handle.addEventListener("pointercancel", stopDrag);

        this.overlayEl.appendChild(handle);
        this.handleEls.push(handle);
      }

      this.updateOverlayGeometry();
    }

    updateOverlayGeometry() {
      if (!this.active || !this.svgEl) return;
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
      let svgMarkup = "";

      // Draw inactive zones first, active zone LAST so the focused zone is always on top for smooth dragging
      const orderedZones = Object.values(this.zones).sort((a, b) =>
        a.id === this.activeZoneId ? 1 : b.id === this.activeZoneId ? -1 : 0
      );
      for (const z of orderedZones) {
        const isCurrent = z.id === this.activeZoneId;
        const pts = z.corners.map((c) => [c.x * vw, c.y * vh]);
        const ptsStr = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
        const strokeAlpha = !z.enabled ? 0.22 : isCurrent ? 0.95 : 0.45;
        const fillAlpha = !z.enabled ? 0.02 : isCurrent ? 0.08 : 0.03;

        svgMarkup += `<polygon data-zone="${z.id}" points="${ptsStr}" fill="${z.color}" fill-opacity="${fillAlpha}" stroke="${z.color}" stroke-opacity="${strokeAlpha}" stroke-width="${isCurrent ? 2.4 : 1.4}" stroke-dasharray="${isCurrent ? "" : "6 5"}" style="pointer-events:auto;cursor:${isCurrent ? "move" : "pointer"};" />`;

        if (isCurrent) {
          svgMarkup += `<line x1="${pts[0][0]}" y1="${pts[0][1]}" x2="${pts[2][0]}" y2="${pts[2][1]}" stroke="${z.color}" stroke-opacity="0.35" stroke-width="1" stroke-dasharray="5 5" />`;
          svgMarkup += `<line x1="${pts[1][0]}" y1="${pts[1][1]}" x2="${pts[3][0]}" y2="${pts[3][1]}" stroke="${z.color}" stroke-opacity="0.35" stroke-width="1" stroke-dasharray="5 5" />`;
        }

        // Draw polygon mask boundary projected through H
        if (z.H && z.mask.length >= 3) {
          const mPts = z.mask.map((p) => applyHomographyPt(z.H, p.x * z.stageW, p.y * z.stageH));
          const mStr = mPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
          svgMarkup += `<polygon points="${mStr}" fill="none" stroke="${isCurrent && this.editMode === "mask" ? "#facc15" : z.color}" stroke-opacity="${isCurrent ? 0.85 : 0.35}" stroke-width="${isCurrent && this.editMode === "mask" ? 2.6 : 1.2}" stroke-dasharray="4 3" style="pointer-events:none;" />`;
        }

        const cx = (pts[0][0] + pts[1][0] + pts[2][0] + pts[3][0]) / 4;
        const cy = (pts[0][1] + pts[1][1] + pts[2][1] + pts[3][1]) / 4;
        const overlayLabel = z.isCustom ? z.label : z.id.toUpperCase();
        svgMarkup += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="${z.color}" fill-opacity="${z.enabled ? 0.92 : 0.4}" font-size="13" font-family="monospace" font-weight="700" text-anchor="middle" dominant-baseline="middle" style="pointer-events:none;">${overlayLabel}${z.enabled ? "" : " (OFF)"}</text>`;
      }

      const activeZ = this.getZone(this.activeZoneId);
      if (activeZ && this.editMode === "content") {
        const vbox = this.getZoneContentScreenBox(activeZ);
        const vStr = vbox.corners.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
        svgMarkup += `<polygon data-content-drag="${activeZ.id}" points="${vStr}" fill="#e879f9" fill-opacity="0.14" stroke="#e879f9" stroke-opacity="0.96" stroke-width="2.4" style="pointer-events:auto;cursor:grab;" />`;
        svgMarkup += `<text x="${vbox.cx.toFixed(1)}" y="${vbox.cy.toFixed(1)}" fill="#f5d0fe" font-size="13" font-family="monospace" font-weight="700" text-anchor="middle" dominant-baseline="middle" style="pointer-events:none;">DRAG VIDEO (CANVA)</text>`;
      }

      if (this.lastSnapPt) {
        const sx = (this.lastSnapPt.x * vw).toFixed(1);
        const sy = (this.lastSnapPt.y * vh).toFixed(1);
        svgMarkup += `<circle cx="${sx}" cy="${sy}" r="14" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-dasharray="4 3" style="pointer-events:none;" />`;
        svgMarkup += `<circle cx="${sx}" cy="${sy}" r="4" fill="#38bdf8" style="pointer-events:none;" />`;
      }

      this.svgEl.innerHTML = svgMarkup;
      this.svgEl.querySelectorAll("polygon[data-content-drag]").forEach((poly) => {
        poly.addEventListener("pointerdown", (ev) => {
          const zid = poly.getAttribute("data-content-drag");
          const z = this.zones[zid];
          if (!z) return;
          ev.preventDefault();
          ev.stopPropagation();
          const vbox = this.getZoneContentScreenBox(z);
          this.moveDrag = {
            kind: "content_pan",
            zoneId: zid,
            startPxX: ev.clientX,
            startPxY: ev.clientY,
            wc: vbox.wc,
            hc: vbox.hc,
            startFit: this.getZoneContentFit(z, this.activeCueId),
            moved: false
          };
        });
        poly.addEventListener("dblclick", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          this.setEditMode("corners");
        });
      });

      this.svgEl.querySelectorAll("polygon[data-zone]").forEach((poly) => {
        poly.addEventListener("pointerdown", (ev) => {
          const zid = poly.getAttribute("data-zone");
          if (!zid || !this.zones[zid]) return;
          ev.preventDefault();
          ev.stopPropagation();
          if (zid !== this.activeZoneId) {
            this.setActiveZone(zid);
          }
          const vw = window.innerWidth || 1280;
          const vh = window.innerHeight || 720;
          const z = this.zones[zid];
          const moveWholeGroup = Boolean(z.unifiedGroup && this.groupMoveEnabled && !ev.altKey);
          if (moveWholeGroup) {
            const startMemberCorners = {};
            for (const m of this.getUnifiedGroupMembers(z.unifiedGroup)) {
              startMemberCorners[m.id] = clonePtList(m.corners);
            }
            this.moveDrag = {
              kind: "group_move",
              zoneId: zid,
              startX: ev.clientX / vw,
              startY: ev.clientY / vh,
              startMemberCorners,
              moved: false
            };
          } else {
            this.moveDrag = {
              kind: "zone_move",
              zoneId: zid,
              startX: ev.clientX / vw,
              startY: ev.clientY / vh,
              startCorners: clonePtList(z.corners),
              moved: false
            };
          }
        });
        poly.addEventListener("dblclick", (ev) => {
          const zid = poly.getAttribute("data-zone");
          if (!zid || !this.zones[zid]) return;
          ev.preventDefault();
          ev.stopPropagation();
          this.activeZoneId = zid;
          this.setEditMode(this.editMode === "content" ? "corners" : "content");
        });
      });

      if (!activeZ) return;
      if (this.editMode === "content") {
        const vbox = this.getZoneContentScreenBox(activeZ);
        this.handleEls.forEach((h, i) => {
          if (!vbox.corners[i]) return;
          h.style.left = `${vbox.corners[i][0]}px`;
          h.style.top = `${vbox.corners[i][1]}px`;
          h.style.borderColor = "#e879f9";
          h.style.color = "#e879f9";
        });
      } else if (this.editMode === "corners") {
        const pts = activeZ.corners.map((c) => [c.x * vw, c.y * vh]);
        this.handleEls.forEach((h, i) => {
          const sp = RECT_8_HANDLES[i];
          if (!sp) return;
          let px = 0, py = 0;
          if (sp.type === "corner") {
            [px, py] = pts[sp.cornerIdx];
          } else {
            const [a, b] = sp.pair;
            px = (pts[a][0] + pts[b][0]) * 0.5;
            py = (pts[a][1] + pts[b][1]) * 0.5;
          }
          h.style.left = `${px}px`;
          h.style.top = `${py}px`;
        });
      } else if (activeZ.H) {
        const mPts = activeZ.mask.map((p) => applyHomographyPt(activeZ.H, p.x * activeZ.stageW, p.y * activeZ.stageH));
        this.handleEls.forEach((h, i) => {
          if (!mPts[i]) return;
          h.style.left = `${mPts[i][0]}px`;
          h.style.top = `${mPts[i][1]}px`;
          h.style.borderColor = "#facc15";
          h.style.color = "#facc15";
        });
      }
    }
  }

  global.KeystoneCalibrator = KeystoneCalibrator;
  global.MultiZoneMapper = MultiZoneMapper;
})(window);
