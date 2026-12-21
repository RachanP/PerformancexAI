/**
 * 4-Corner Keystone Calibration (Exact 8-DOF Projective Homography -> CSS matrix3d)
 * Maps logical stage coordinates [0..stageW, 0..stageH] onto 4 user-draggable corners
 * stored in normalized viewport fractions [0..1, 0..1] for seamless Fullscreen scaling.
 */
(function (global) {
  const CORNER_LABELS = ["TL", "TR", "BR", "BL"];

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

  /**
   * Multi-Zone Projection Mapping Engine (Center Backdrop + Left Wing + Right Wing)
   * Independent 8-DOF CSS matrix3d warp + editable CSS polygon clip-path mask per zone.
   */
  class MultiZoneMapper {
    constructor(options) {
      this.zonesMeta = options.zonesMeta || []; // [{ id, label, color, containerEl, stageW, stageH }]
      this.presets = options.presets || {};
      this.defaultPreset = options.defaultPreset || "pearly_3zone";
      this.overlayEl = options.overlayEl;
      this.svgEl = options.svgEl;
      this.bannerEl = options.bannerEl || null;
      this.storageKey = options.storageKey || "sv_multizone_mapping_v1";
      this.onChange = options.onChange || (() => {});

      this.active = false;
      this.activeZoneId = this.zonesMeta[0]?.id || "center";
      this.editMode = "corners"; // 'corners' | 'mask'
      this.selectedPointIdx = 0;
      this.dragging = null; // { zoneId, mode, idx }
      this.currentPreset = this.defaultPreset;

      this.zones = {};
      for (const m of this.zonesMeta) {
        this.zones[m.id] = {
          id: m.id,
          label: m.label,
          color: m.color || "#38bdf8",
          containerEl: m.containerEl,
          stageW: m.stageW,
          stageH: m.stageH,
          enabled: true,
          corners: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 1, y: 1 },
            { x: 0, y: 1 }
          ],
          mask: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 1, y: 1 },
            { x: 0, y: 1 }
          ],
          H: null,
          HInv: null
        };
      }

      this.handleEls = [];
      this.applyPreset(this.defaultPreset, false);
      const saved = this.loadState();
      if (saved) {
        this.importState(saved, false);
      }

      this.applyAllTransforms();
      window.addEventListener("resize", () => this.applyAllTransforms());
    }

    getZone(id) {
      return this.zones[id] || this.zones[this.activeZoneId] || null;
    }

    exportState() {
      const zonesOut = {};
      for (const [id, z] of Object.entries(this.zones)) {
        zonesOut[id] = {
          enabled: Boolean(z.enabled),
          corners: clonePtList(z.corners),
          mask: clonePtList(z.mask)
        };
      }
      return {
        preset: this.currentPreset,
        activeZoneId: this.activeZoneId,
        editMode: this.editMode,
        zones: zonesOut
      };
    }

    importState(data, persist = true) {
      if (!data || typeof data !== "object") return false;
      const srcZones = data.zones || data;
      let updated = false;
      for (const [id, z] of Object.entries(this.zones)) {
        const incoming = srcZones[id];
        if (!incoming) continue;
        if (typeof incoming.enabled === "boolean") z.enabled = incoming.enabled;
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
      if (typeof data.preset === "string" && this.presets[data.preset]) {
        this.currentPreset = data.preset;
      }
      if (typeof data.activeZoneId === "string" && this.zones[data.activeZoneId]) {
        this.activeZoneId = data.activeZoneId;
      }
      if (data.editMode === "corners" || data.editMode === "mask") {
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
      this.selectedPointIdx = 0;
      this.rebuildOverlay();
      this.onChange(this.exportState());
    }

    setEditMode(mode) {
      if (mode !== "corners" && mode !== "mask") return;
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
      this.applyZoneTransform(z);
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
      z.containerEl.style.clipPath = `polygon(${clipPts})`;
      z.containerEl.style.display = z.enabled ? "block" : "none";
    }

    applyAllTransforms() {
      for (const z of Object.values(this.zones)) {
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
      const count = this.editMode === "mask" ? z.mask.length : 4;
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
      if (this.editMode === "corners") {
        const c = z.corners[this.selectedPointIdx % 4];
        c.x = Math.max(-0.25, Math.min(1.25, c.x + dxPx / vw));
        c.y = Math.max(-0.25, Math.min(1.25, c.y + dyPx / vh));
      } else if (z.H && z.HInv) {
        const mp = z.mask[this.selectedPointIdx % z.mask.length];
        const [sx, sy] = applyHomographyPt(z.H, mp.x * z.stageW, mp.y * z.stageH);
        const st = this.screenToStage(sx + dxPx, sy + dyPx, z.id);
        if (st) {
          mp.x = Math.max(0, Math.min(1, st.x / z.stageW));
          mp.y = Math.max(0, Math.min(1, st.y / z.stageH));
        }
      }
      this.applyZoneTransform(z);
      this.updateOverlayGeometry();
      this.saveState();
      this.onChange(this.exportState());
    }

    updateHandleSelection() {
      this.handleEls.forEach((h, i) => {
        h.classList.toggle("selected", i === this.selectedPointIdx);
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
        const modeTxt = this.editMode === "mask" ? "ตัดขอบผ้า (MASK)" : "ดึง 4 มุม (CORNERS)";
        this.bannerEl.innerHTML =
          `<strong>MULTI-ZONE MAPPING · <span style="color:${activeZ.color}">${activeZ.label}</span> · ${modeTxt}</strong><br />` +
          `<kbd>1</kbd> Center · <kbd>2</kbd> ซ้าย · <kbd>3</kbd> ขวา · <kbd>K</kbd> สลับ Corners/Mask · ` +
          `<kbd>Tab</kbd>+<kbd>ลูกศร</kbd> ขยับละเอียด · <kbd>R</kbd> รีเซ็ตโซน · <kbd>C</kbd>/<kbd>Esc</kbd> ล็อก`;
      }

      const count = this.editMode === "mask" ? activeZ.mask.length : 4;
      if (this.selectedPointIdx >= count) this.selectedPointIdx = 0;

      for (let i = 0; i < count; i++) {
        const handle = document.createElement("div");
        handle.className = "keystone-handle" + (i === this.selectedPointIdx ? " selected" : "");
        handle.textContent = this.editMode === "mask" ? `M${i + 1}` : CORNER_LABELS[i];
        handle.style.borderColor = activeZ.color;
        handle.style.color = activeZ.color;
        handle.dataset.index = String(i);

        handle.addEventListener("pointerdown", (ev) => {
          ev.stopPropagation();
          this.dragging = { zoneId: activeZ.id, mode: this.editMode, idx: i };
          this.selectCorner(i);
          handle.setPointerCapture(ev.pointerId);
        });

        handle.addEventListener("pointermove", (ev) => {
          if (!this.dragging || this.dragging.idx !== i || this.dragging.zoneId !== activeZ.id) return;
          const vw = window.innerWidth || 1280;
          const vh = window.innerHeight || 720;
          if (this.dragging.mode === "corners") {
            activeZ.corners[i].x = Math.max(-0.25, Math.min(1.25, ev.clientX / vw));
            activeZ.corners[i].y = Math.max(-0.25, Math.min(1.25, ev.clientY / vh));
          } else {
            const st = this.screenToStage(ev.clientX, ev.clientY, activeZ.id);
            if (st) {
              activeZ.mask[i].x = Math.max(0, Math.min(1, st.x / activeZ.stageW));
              activeZ.mask[i].y = Math.max(0, Math.min(1, st.y / activeZ.stageH));
            }
          }
          this.applyZoneTransform(activeZ);
          this.updateOverlayGeometry();
        });

        const stopDrag = () => {
          if (this.dragging && this.dragging.idx === i) {
            this.dragging = null;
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

      for (const z of Object.values(this.zones)) {
        const isCurrent = z.id === this.activeZoneId;
        const pts = z.corners.map((c) => [c.x * vw, c.y * vh]);
        const ptsStr = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
        const strokeAlpha = !z.enabled ? 0.22 : isCurrent ? 0.95 : 0.45;
        const fillAlpha = !z.enabled ? 0.02 : isCurrent ? 0.08 : 0.03;

        svgMarkup += `<polygon data-zone="${z.id}" points="${ptsStr}" fill="${z.color}" fill-opacity="${fillAlpha}" stroke="${z.color}" stroke-opacity="${strokeAlpha}" stroke-width="${isCurrent ? 2.4 : 1.4}" stroke-dasharray="${isCurrent ? "" : "6 5"}" style="pointer-events:auto;cursor:pointer;" />`;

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
        svgMarkup += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="${z.color}" fill-opacity="${z.enabled ? 0.92 : 0.4}" font-size="13" font-family="monospace" font-weight="700" text-anchor="middle" dominant-baseline="middle" style="pointer-events:none;">${z.id.toUpperCase()}${z.enabled ? "" : " (OFF)"}</text>`;
      }

      this.svgEl.innerHTML = svgMarkup;
      this.svgEl.querySelectorAll("polygon[data-zone]").forEach((poly) => {
        poly.addEventListener("pointerdown", (ev) => {
          const zid = poly.getAttribute("data-zone");
          if (zid && zid !== this.activeZoneId) {
            ev.stopPropagation();
            this.setActiveZone(zid);
          }
        });
      });

      const activeZ = this.getZone(this.activeZoneId);
      if (!activeZ) return;
      if (this.editMode === "corners") {
        const pts = activeZ.corners.map((c) => [c.x * vw, c.y * vh]);
        this.handleEls.forEach((h, i) => {
          if (!pts[i]) return;
          h.style.left = `${pts[i][0]}px`;
          h.style.top = `${pts[i][1]}px`;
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
