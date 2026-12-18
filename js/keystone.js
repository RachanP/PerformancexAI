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

  global.KeystoneCalibrator = KeystoneCalibrator;
})(window);
