/**
 * Silenced Voices — Independent Projection Mapping Data Model & Geometry Engine
 * Pure data/math module separating mapping geometry, transforms, and masks from
 * visual content, timeline animation, and final rendering.
 */
(function (global) {
  const SCHEMA_VERSION = 3;

  const GROUP_ORDER_DEFAULT = ["background", "left", "center", "right"];

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
  }

  function clonePt(p) {
    return { x: Number(p?.x) || 0, y: Number(p?.y) || 0 };
  }

  function clonePts(arr) {
    return Array.isArray(arr) ? arr.map(clonePt) : [];
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function defaultTransform() {
    return { x: 0, y: 0, scale: 1, scaleX: 1, scaleY: 1, lockAspect: true, rotation: 0 };
  }

  function normalizeTransform(t) {
    const src = t && typeof t === "object" ? t : {};
    const baseScale = clamp(Number.isFinite(Number(src.scale)) ? Number(src.scale) : 1, 0.1, 4);
    const sx = clamp(Number.isFinite(Number(src.scaleX)) ? Number(src.scaleX) : baseScale, 0.1, 4);
    const sy = clamp(Number.isFinite(Number(src.scaleY)) ? Number(src.scaleY) : baseScale, 0.1, 4);
    return {
      x: clamp(Number(src.x) || 0, -1, 1),
      y: clamp(Number(src.y) || 0, -1, 1),
      scale: baseScale,
      scaleX: sx,
      scaleY: sy,
      lockAspect: src.lockAspect !== false,
      rotation: clamp(Number(src.rotation) || 0, -180, 180)
    };
  }

  function normalizeFit(fit) {
    const src = fit && typeof fit === "object" ? fit : {};
    const baseScale = clamp(Number.isFinite(Number(src.scale)) ? Number(src.scale) : 1, 0.1, 4);
    const sx = clamp(Number.isFinite(Number(src.scaleX)) ? Number(src.scaleX) : baseScale, 0.1, 4);
    const sy = clamp(Number.isFinite(Number(src.scaleY)) ? Number(src.scaleY) : baseScale, 0.1, 4);
    return {
      scale: baseScale,
      scaleX: sx,
      scaleY: sy,
      lockAspect: src.lockAspect !== false,
      x: clamp(Number(src.x) || 0, -2, 2),
      y: clamp(Number(src.y) || 0, -2, 2),
      rotation: clamp(Number(src.rotation) || 0, -180, 180)
    };
  }

  function normalizeEffects(fx, defaults = {}) {
    const src = fx && typeof fx === "object" ? fx : {};
    return {
      opacity: clamp(src.opacity !== undefined ? Number(src.opacity) : (defaults.opacity ?? 1), 0, 1),
      brightness: clamp(src.brightness !== undefined ? Number(src.brightness) : (defaults.brightness ?? 1), 0, 2.2),
      contrast: clamp(src.contrast !== undefined ? Number(src.contrast) : (defaults.contrast ?? 1), 0.2, 2.5),
      saturation: clamp(src.saturation !== undefined ? Number(src.saturation) : (defaults.saturation ?? 1), 0, 2.5),
      hue: clamp(src.hue !== undefined ? Number(src.hue) : (defaults.hue ?? 0), -180, 180),
      vignette: clamp(src.vignette !== undefined ? Number(src.vignette) : (defaults.vignette ?? 0), 0, 1),
      glow: clamp(src.glow !== undefined ? Number(src.glow) : (defaults.glow ?? 0), 0, 1),
      glitch: clamp(src.glitch !== undefined ? Number(src.glitch) : (defaults.glitch ?? 0), 0, 1),
      speed: clamp(src.speed !== undefined ? Number(src.speed) : (defaults.speed ?? 1), 0.1, 4),
      blendMode: src.blendMode === "screen" || src.blendMode === "add" ? src.blendMode : "normal",
      punchOutObjects:
        typeof src.punchOutObjects === "boolean" ? src.punchOutObjects : Boolean(defaults.punchOutObjects)
    };
  }

  // ---------------------------------------------------------------------------
  // 8-DOF Projective Homography Math
  // ---------------------------------------------------------------------------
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
        for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
      }
    }
    return M.map((row) => row[n]);
  }

  function computeHomography(srcPts, dstPts) {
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
    if (!m) return null;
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
    const inv = 1 / det;
    return [
      [A * inv, D * inv, G * inv],
      [B * inv, E * inv, H * inv],
      [C * inv, F * inv, I * inv]
    ];
  }

  function applyHomographyPt(H, u, v) {
    if (!H) return { x: u, y: v };
    const w = H[2][0] * u + H[2][1] * v + H[2][2];
    if (Math.abs(w) < 1e-8) return { x: u, y: v };
    return {
      x: (H[0][0] * u + H[0][1] * v + H[0][2]) / w,
      y: (H[1][0] * u + H[1][1] * v + H[1][2]) / w
    };
  }

  function unitToQuadH(corners) {
    if (!Array.isArray(corners) || corners.length !== 4) return null;
    return computeHomography(
      [[0, 0], [1, 0], [1, 1], [0, 1]],
      corners.map((c) => [c.x, c.y])
    );
  }

  // Bilinear sampling inside an existing mesh grid at (u, v) in [0..1]
  function sampleMeshGrid(mesh, u, v) {
    const cols = Math.max(1, Math.round(mesh?.cols || 1));
    const rows = Math.max(1, Math.round(mesh?.rows || 1));
    const verts = mesh?.vertices;
    if (!Array.isArray(verts) || verts.length !== (cols + 1) * (rows + 1)) {
      return { x: u, y: v };
    }
    const cu = clamp(u, 0, 1) * cols;
    const cv = clamp(v, 0, 1) * rows;
    const c0 = Math.min(cols - 1, Math.floor(cu));
    const r0 = Math.min(rows - 1, Math.floor(cv));
    const fu = cu - c0;
    const fv = cv - r0;
    const stride = cols + 1;
    const p00 = verts[r0 * stride + c0];
    const p10 = verts[r0 * stride + c0 + 1];
    const p01 = verts[(r0 + 1) * stride + c0];
    const p11 = verts[(r0 + 1) * stride + c0 + 1];
    const tx = p00.x + (p10.x - p00.x) * fu;
    const ty = p00.y + (p10.y - p00.y) * fu;
    const bx = p01.x + (p11.x - p01.x) * fu;
    const by = p01.y + (p11.y - p01.y) * fu;
    return {
      x: tx + (bx - tx) * fv,
      y: ty + (by - ty) * fv
    };
  }

  function buildMeshFromCorners(corners, cols, rows, warpFn = null) {
    const c = clamp(Math.round(cols), 1, 10);
    const r = clamp(Math.round(rows), 1, 10);
    const H = unitToQuadH(corners);
    const vertices = [];
    for (let row = 0; row <= r; row++) {
      const v = row / r;
      for (let col = 0; col <= c; col++) {
        const u = col / c;
        let pt;
        if (H) {
          pt = applyHomographyPt(H, u, v);
        } else {
          const topX = corners[0].x + (corners[1].x - corners[0].x) * u;
          const topY = corners[0].y + (corners[1].y - corners[0].y) * u;
          const botX = corners[3].x + (corners[2].x - corners[3].x) * u;
          const botY = corners[3].y + (corners[2].y - corners[3].y) * u;
          pt = { x: topX + (botX - topX) * v, y: topY + (botY - topY) * v };
        }
        if (warpFn) pt = warpFn(pt, u, v);
        vertices.push({ x: Number(pt.x.toFixed(5)), y: Number(pt.y.toFixed(5)) });
      }
    }
    return { cols: c, rows: r, vertices };
  }

  function resampleMeshGrid(oldMesh, newCols, newRows) {
    const c = clamp(Math.round(newCols), 1, 10);
    const r = clamp(Math.round(newRows), 1, 10);
    const vertices = [];
    for (let row = 0; row <= r; row++) {
      const v = row / r;
      for (let col = 0; col <= c; col++) {
        const u = col / c;
        const pt = sampleMeshGrid(oldMesh, u, v);
        vertices.push({ x: Number(pt.x.toFixed(5)), y: Number(pt.y.toFixed(5)) });
      }
    }
    return { cols: c, rows: r, vertices };
  }

  function smoothMeshInterior(mesh, factor = 0.45) {
    if (!mesh || !Array.isArray(mesh.vertices)) return mesh;
    const cols = mesh.cols;
    const rows = mesh.rows;
    const stride = cols + 1;
    const src = clonePts(mesh.vertices);
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const idx = r * stride + c;
        const nL = src[r * stride + c - 1];
        const nR = src[r * stride + c + 1];
        const nT = src[(r - 1) * stride + c];
        const nB = src[(r + 1) * stride + c];
        const ax = (nL.x + nR.x + nT.x + nB.x) * 0.25;
        const ay = (nL.y + nR.y + nT.y + nB.y) * 0.25;
        mesh.vertices[idx] = {
          x: Number((src[idx].x + (ax - src[idx].x) * factor).toFixed(5)),
          y: Number((src[idx].y + (ay - src[idx].y) * factor).toFixed(5))
        };
      }
    }
    return mesh;
  }

  function getMeshOuterCorners(mesh) {
    const cols = mesh.cols;
    const rows = mesh.rows;
    const stride = cols + 1;
    const v = mesh.vertices;
    return [
      clonePt(v[0]),
      clonePt(v[cols]),
      clonePt(v[rows * stride + cols]),
      clonePt(v[rows * stride])
    ];
  }

  function bilerp4(corners, u, v) {
    const tx = corners[0].x + (corners[1].x - corners[0].x) * u;
    const ty = corners[0].y + (corners[1].y - corners[0].y) * u;
    const bx = corners[3].x + (corners[2].x - corners[3].x) * u;
    const by = corners[3].y + (corners[2].y - corners[3].y) * u;
    return { x: tx + (bx - tx) * v, y: ty + (by - ty) * v };
  }

  /**
   * Proportionally deforms an existing mesh when its 4 outer corners change,
   * preserving sculpted interior curvature instead of resetting to a flat grid.
   */
  function deformMeshFromCorners(mesh, newCorners) {
    if (!mesh || !Array.isArray(mesh.vertices) || !Array.isArray(newCorners) || newCorners.length !== 4) {
      return buildMeshFromCorners(newCorners, mesh?.cols || 3, mesh?.rows || 3);
    }
    const cols = mesh.cols;
    const rows = mesh.rows;
    const stride = cols + 1;
    const oldCorners = getMeshOuterCorners(mesh);
    const oldW = Math.max(0.01, Math.hypot(oldCorners[1].x - oldCorners[0].x, oldCorners[1].y - oldCorners[0].y));
    const oldH = Math.max(0.01, Math.hypot(oldCorners[3].x - oldCorners[0].x, oldCorners[3].y - oldCorners[0].y));
    const newW = Math.max(0.01, Math.hypot(newCorners[1].x - newCorners[0].x, newCorners[1].y - newCorners[0].y));
    const newH = Math.max(0.01, Math.hypot(newCorners[3].x - newCorners[0].x, newCorners[3].y - newCorners[0].y));
    const ratioX = clamp(newW / oldW, 0.2, 5);
    const ratioY = clamp(newH / oldH, 0.2, 5);

    const nextVerts = [];
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const idx = r * stride + c;
        const oldBase = bilerp4(oldCorners, u, v);
        const newBase = bilerp4(newCorners, u, v);
        const cur = mesh.vertices[idx];
        // Scale sculpted interior offset proportionally with new outer dimensions
        const offX = (cur.x - oldBase.x) * ratioX;
        const offY = (cur.y - oldBase.y) * ratioY;
        nextVerts.push({
          x: Number(clamp(newBase.x + offX, -0.4, 1.4).toFixed(5)),
          y: Number(clamp(newBase.y + offY, -0.4, 1.4).toFixed(5))
        });
      }
    }
    return { cols, rows, vertices: nextVerts };
  }

  /**
   * Moves a mesh vertex and smoothly pulls neighboring vertices with raised-cosine falloff
   * so dragging an edge shrinks/stretches the entire asset organically without pinching.
   */
  function moveMeshVertexProportional(mesh, idx, dx, dy, radiusNorm = 0.72) {
    if (!mesh || !Array.isArray(mesh.vertices) || idx < 0 || idx >= mesh.vertices.length) return;
    const cols = Math.max(1, mesh.cols);
    const rows = Math.max(1, mesh.rows);
    const stride = cols + 1;
    const srcRow = Math.floor(idx / stride);
    const srcCol = idx % stride;
    const srcU = srcCol / cols;
    const srcV = srcRow / rows;
    const rad = Math.max(0.05, radiusNorm);

    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const i = r * stride + c;
        const d = Math.hypot(c / cols - srcU, r / rows - srcV);
        if (d > rad) continue;
        const w = i === idx ? 1.0 : 0.5 * (1 + Math.cos((Math.PI * d) / rad));
        mesh.vertices[i] = {
          x: Number(clamp(mesh.vertices[i].x + dx * w, -0.4, 1.4).toFixed(5)),
          y: Number(clamp(mesh.vertices[i].y + dy * w, -0.4, 1.4).toFixed(5))
        };
      }
    }
  }

  function buildContourMaskFromMesh(mesh, stepsPerEdge = 2) {
    const pts = [];
    const cols = mesh.cols;
    const rows = mesh.rows;
    const stride = cols + 1;
    const v = mesh.vertices;
    // Top edge L->R
    for (let c = 0; c <= cols; c++) pts.push(clonePt(v[c]));
    // Right edge T->B (skip first corner)
    for (let r = 1; r <= rows; r++) pts.push(clonePt(v[r * stride + cols]));
    // Bottom edge R->L (skip corner)
    for (let c = cols - 1; c >= 0; c--) pts.push(clonePt(v[rows * stride + c]));
    // Left edge B->T (skip corners)
    for (let r = rows - 1; r >= 1; r--) pts.push(clonePt(v[r * stride]));
    if (stepsPerEdge > 0 && pts.length > 12) {
      // Decimate evenly to keep polygon editing ergonomic (max ~12 pts)
      const out = [];
      const strideOut = Math.ceil(pts.length / 12);
      for (let i = 0; i < pts.length; i += strideOut) out.push(pts[i]);
      return out;
    }
    return pts;
  }

  function buildRectMask() {
    return [
      { x: 0, y: 0 },
      { x: 0.5, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 0.5 },
      { x: 1, y: 1 },
      { x: 0.5, y: 1 },
      { x: 0, y: 1 },
      { x: 0, y: 0.5 }
    ];
  }

  function buildEllipseMask(count = 16) {
    const pts = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      pts.push({
        x: Number((0.5 + Math.cos(a) * 0.49).toFixed(4)),
        y: Number((0.5 + Math.sin(a) * 0.49).toFixed(4))
      });
    }
    return pts;
  }

  function surfaceToScreen(surface, u, v) {
    if (surface.geometryType === "mesh" && surface.mesh?.vertices?.length) {
      return sampleMeshGrid(surface.mesh, u, v);
    }
    const H = unitToQuadH(surface.corners);
    return H ? applyHomographyPt(H, u, v) : { x: u, y: v };
  }

  function computePointsCentroid(pts) {
    if (!Array.isArray(pts) || !pts.length) return { x: 0.5, y: 0.5 };
    let sx = 0;
    let sy = 0;
    for (const p of pts) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / pts.length, y: sy / pts.length };
  }

  function applyTransformToPoint(pt, pivot, tf, aspect = 16 / 9) {
    if (!tf) return clonePt(pt);
    const sx = tf.scaleX ?? tf.scale ?? 1;
    const sy = tf.scaleY ?? tf.scale ?? 1;
    const tx = tf.x ?? 0;
    const ty = tf.y ?? 0;
    const rad = ((tf.rotation ?? 0) * Math.PI) / 180;
    // Scale independently on X/Y, then rotate in aspect-corrected space
    let dx = (pt.x - pivot.x) * aspect * sx;
    let dy = (pt.y - pivot.y) * sy;
    if (Math.abs(rad) > 1e-6) {
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;
      dx = rx;
      dy = ry;
    }
    return {
      x: pivot.x + dx / aspect + tx,
      y: pivot.y + dy + ty
    };
  }

  function inverseTransformPoint(pt, pivot, tf, aspect = 16 / 9) {
    if (!tf) return clonePt(pt);
    const sx = Math.max(0.05, tf.scaleX ?? tf.scale ?? 1);
    const sy = Math.max(0.05, tf.scaleY ?? tf.scale ?? 1);
    const tx = tf.x ?? 0;
    const ty = tf.y ?? 0;
    const rad = -((tf.rotation ?? 0) * Math.PI) / 180;
    let dx = (pt.x - tx - pivot.x) * aspect;
    let dy = pt.y - ty - pivot.y;
    if (Math.abs(rad) > 1e-6) {
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;
      dx = rx;
      dy = ry;
    }
    return {
      x: pivot.x + dx / (aspect * sx),
      y: pivot.y + dy / sy
    };
  }

  function getGroupPivot(group) {
    const allPts = [];
    for (const surf of group.subSurfaces || []) {
      const pts = surf.geometryType === "mesh" && surf.mesh?.vertices ? surf.mesh.vertices : surf.corners;
      for (const p of pts || []) allPts.push(p);
    }
    return computePointsCentroid(allPts);
  }

  function getSurfacePivot(surface) {
    const pts =
      surface.geometryType === "mesh" && surface.mesh?.vertices ? surface.mesh.vertices : surface.corners;
    return computePointsCentroid(pts);
  }

  /**
   * Returns effective screen-space geometry (corners, mesh vertices, mask polygon in screen space)
   * after applying non-destructive sub-surface and group transforms.
   * Mask vertices live in surface-normalized [0..1] UV space by default, OR screen space when maskSpace === 'screen'.
   */
  function getEffectiveSurfaceGeometry(group, surface, aspect = 16 / 9) {
    const sPivot = getSurfacePivot(surface);
    const gPivot = getGroupPivot(group);
    const sTf = surface.transform || defaultTransform();
    const gTf = group.transform || defaultTransform();

    const mapPt = (pt) => {
      const afterSub = applyTransformToPoint(pt, sPivot, sTf, aspect);
      return applyTransformToPoint(afterSub, gPivot, gTf, aspect);
    };

    const baseCorners =
      surface.geometryType === "mesh" && surface.mesh?.vertices
        ? getMeshOuterCorners(surface.mesh)
        : surface.corners;
    const corners = baseCorners.map(mapPt);

    let mesh = null;
    if (surface.geometryType === "mesh" && surface.mesh?.vertices) {
      mesh = {
        cols: surface.mesh.cols,
        rows: surface.mesh.rows,
        vertices: surface.mesh.vertices.map(mapPt)
      };
    }

    // Mask points stored in normalized stage coordinates if maskSpace === 'screen', else mapped through surface UV
    let maskScreen = [];
    if (Array.isArray(surface.mask) && surface.mask.length >= 3) {
      if (surface.maskSpace === "screen") {
        maskScreen = surface.mask.map(mapPt);
      } else {
        maskScreen = surface.mask.map((mp) => mapPt(surfaceToScreen(surface, mp.x, mp.y)));
      }
    } else if (mesh) {
      maskScreen = buildContourMaskFromMesh(mesh, 0);
    } else {
      maskScreen = clonePts(corners);
    }

    return {
      corners,
      mesh,
      maskScreen,
      sPivot,
      gPivot,
      mapPt,
      unmapPt: (screenPt) => {
        const afterGroupInv = inverseTransformPoint(screenPt, gPivot, gTf, aspect);
        return inverseTransformPoint(afterGroupInv, sPivot, sTf, aspect);
      }
    };
  }

  function screenToSurfaceUV(surface, group, screenPt, aspect = 16 / 9) {
    const eff = getEffectiveSurfaceGeometry(group, surface, aspect);
    const localScreen = eff.unmapPt(screenPt);

    if (surface.geometryType === "mesh" && surface.mesh?.vertices) {
      // Search closest mesh cell by inverse bilinear projection fallback to nearest point
      const cols = surface.mesh.cols;
      const rows = surface.mesh.rows;
      const stride = cols + 1;
      const verts = surface.mesh.vertices;
      let bestU = 0.5;
      let bestV = 0.5;
      let bestDist = Infinity;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const quad = [
            verts[r * stride + c],
            verts[r * stride + c + 1],
            verts[(r + 1) * stride + c + 1],
            verts[(r + 1) * stride + c]
          ];
          const H = unitToQuadH(quad);
          const HInv = invert3x3(H);
          if (!HInv) continue;
          const loc = applyHomographyPt(HInv, localScreen.x, localScreen.y);
          const cu = clamp(loc.x, 0, 1);
          const cv = clamp(loc.y, 0, 1);
          const err = Math.hypot(loc.x - cu, loc.y - cv);
          if (err < bestDist) {
            bestDist = err;
            bestU = (c + cu) / cols;
            bestV = (r + cv) / rows;
          }
          if (err < 1e-4) {
            return { x: Number(bestU.toFixed(4)), y: Number(bestV.toFixed(4)) };
          }
        }
      }
      return { x: Number(bestU.toFixed(4)), y: Number(bestV.toFixed(4)) };
    }

    const H = unitToQuadH(surface.corners);
    const HInv = invert3x3(H);
    if (HInv) {
      const p = applyHomographyPt(HInv, localScreen.x, localScreen.y);
      return { x: Number(clamp(p.x, 0, 1).toFixed(4)), y: Number(clamp(p.y, 0, 1).toFixed(4)) };
    }
    return { x: clamp(localScreen.x, 0, 1), y: clamp(localScreen.y, 0, 1) };
  }

  function pointInPolygon(px, py, poly) {
    if (!Array.isArray(poly) || poly.length < 3) return false;
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  // ---------------------------------------------------------------------------
  // Default Real-World 3-Object Stage Geometry Presets
  // ---------------------------------------------------------------------------
  function buildLeftSlopedCorners() {
    // Irregular sloped fabric object on stage-left (NOT a cube!)
    return [
      { x: 0.04, y: 0.25 },
      { x: 0.24, y: 0.36 },
      { x: 0.28, y: 0.85 },
      { x: 0.05, y: 0.88 }
    ];
  }

  function buildLeftSlopedMesh(cols = 4, rows = 4) {
    const corners = buildLeftSlopedCorners();
    // Subtle natural fabric drape / curved top slope
    return buildMeshFromCorners(corners, cols, rows, (pt, u, v) => {
      const slopeWave = Math.sin(u * Math.PI) * -0.028 * (1 - v); // organic crest along top drape
      const fabricSag = Math.sin(u * Math.PI * 2) * 0.008 * v; // gentle fold curve
      const edgeBow = Math.sin(v * Math.PI) * (u - 0.5) * 0.024; // slightly fuller mid-height
      return {
        x: pt.x + edgeBow,
        y: pt.y + slopeWave + fabricSag
      };
    });
  }

  function buildCenterTableSurfaces() {
    // Rectangular stage table: independent Top (2D perspective trapezoid) + Side (vertical front apron)
    return [
      {
        id: "center_top",
        label: "Table Top Surface",
        role: "top",
        enabled: true,
        visible: true,
        locked: false,
        geometryType: "plane", // 'plane' | 'mesh'
        corners: [
          { x: 0.38, y: 0.62 },
          { x: 0.62, y: 0.62 },
          { x: 0.67, y: 0.72 },
          { x: 0.33, y: 0.72 }
        ],
        mesh: buildMeshFromCorners(
          [
            { x: 0.38, y: 0.62 },
            { x: 0.62, y: 0.62 },
            { x: 0.67, y: 0.72 },
            { x: 0.33, y: 0.72 }
          ],
          3,
          2
        ),
        mask: buildRectMask(),
        maskSpace: "screen",
        clipToMask: true,
        invertMask: false,
        feather: 0.006,
        transform: defaultTransform(),
        contentOverride: null, // null = inherit group visual content
        uvRect: { x: 0, y: 0, w: 1, h: 1 },
        opacity: 1,
        brightness: 1.05
      },
      {
        id: "center_side",
        label: "Table Front Side",
        role: "side",
        enabled: true,
        visible: true,
        locked: false,
        geometryType: "plane",
        corners: [
          { x: 0.33, y: 0.72 },
          { x: 0.67, y: 0.72 },
          { x: 0.67, y: 0.89 },
          { x: 0.33, y: 0.89 }
        ],
        mesh: buildMeshFromCorners(
          [
            { x: 0.33, y: 0.72 },
            { x: 0.67, y: 0.72 },
            { x: 0.67, y: 0.89 },
            { x: 0.33, y: 0.89 }
          ],
          3,
          2
        ),
        mask: buildRectMask(),
        maskSpace: "screen",
        clipToMask: true,
        invertMask: false,
        feather: 0.006,
        transform: defaultTransform(),
        contentOverride: null,
        uvRect: { x: 0, y: 0, w: 1, h: 1 },
        opacity: 1,
        brightness: 0.88
      }
    ];
  }

  function buildRightTallSurfaces() {
    // Tall irregular rectangular fabric object — 3 independent mesh-warped surfaces (Front, Left, Right)
    // NOT forced into a rigid isometric cube!
    const leftCorners = [
      { x: 0.71, y: 0.21 },
      { x: 0.76, y: 0.16 },
      { x: 0.76, y: 0.86 },
      { x: 0.715, y: 0.83 }
    ];
    const frontCorners = [
      { x: 0.76, y: 0.16 },
      { x: 0.895, y: 0.18 },
      { x: 0.89, y: 0.88 },
      { x: 0.76, y: 0.86 }
    ];
    const rightCorners = [
      { x: 0.895, y: 0.18 },
      { x: 0.945, y: 0.23 },
      { x: 0.94, y: 0.84 },
      { x: 0.89, y: 0.88 }
    ];

    // Keep internal seams (between Left/Front and Front/Right) flush with zero gap,
    // while giving outer edges and top drape a gentle organic fabric irregularity.
    const warpEdge = (leftAmp, rightAmp) => (pt, u, v) => ({
      x: pt.x + Math.sin(v * Math.PI) * (leftAmp * (1 - u) + rightAmp * u),
      y: pt.y + Math.sin(u * Math.PI) * -0.006 * (1 - v)
    });

    const leftMesh = buildMeshFromCorners(leftCorners, 2, 4, warpEdge(-0.005, 0.0));
    const frontMesh = buildMeshFromCorners(frontCorners, 3, 4, warpEdge(0.0, 0.0));
    const rightMesh = buildMeshFromCorners(rightCorners, 2, 4, warpEdge(0.0, 0.005));

    return [
      {
        id: "right_left",
        label: "Left Face",
        role: "left",
        enabled: true,
        visible: true,
        locked: false,
        geometryType: "mesh",
        corners: leftCorners,
        mesh: leftMesh,
        mask: buildContourMaskFromMesh(leftMesh, 0),
        maskSpace: "screen",
        clipToMask: true,
        invertMask: false,
        feather: 0.008,
        transform: defaultTransform(),
        contentOverride: null,
        uvRect: { x: 0, y: 0, w: 1, h: 1 },
        opacity: 1,
        brightness: 0.82
      },
      {
        id: "right_front",
        label: "Front Face",
        role: "front",
        enabled: true,
        visible: true,
        locked: false,
        geometryType: "mesh",
        corners: frontCorners,
        mesh: frontMesh,
        mask: buildContourMaskFromMesh(frontMesh, 0),
        maskSpace: "screen",
        clipToMask: true,
        invertMask: false,
        feather: 0.008,
        transform: defaultTransform(),
        contentOverride: null,
        uvRect: { x: 0, y: 0, w: 1, h: 1 },
        opacity: 1,
        brightness: 1.0
      },
      {
        id: "right_right",
        label: "Right Face",
        role: "right",
        enabled: true,
        visible: true,
        locked: false,
        geometryType: "mesh",
        corners: rightCorners,
        mesh: rightMesh,
        mask: buildContourMaskFromMesh(rightMesh, 0),
        maskSpace: "screen",
        clipToMask: true,
        invertMask: false,
        feather: 0.008,
        transform: defaultTransform(),
        contentOverride: null,
        uvRect: { x: 0, y: 0, w: 1, h: 1 },
        opacity: 1,
        brightness: 0.78
      }
    ];
  }

  function createDefaultSurfaceMaskScreen(surface) {
    if (surface.geometryType === "mesh" && surface.mesh?.vertices) {
      return buildContourMaskFromMesh(surface.mesh, 0);
    }
    return clonePts(surface.corners);
  }

  function initScreenMasks(group) {
    for (const surf of group.subSurfaces) {
      if (surf.maskSpace === "screen" && (!Array.isArray(surf.mask) || surf.mask.length < 3 || isNormalizedRectMask(surf.mask))) {
        surf.mask = createDefaultSurfaceMaskScreen(surf);
      }
    }
    return group;
  }

  function isNormalizedRectMask(mask) {
    if (!Array.isArray(mask) || mask.length !== 8) return false;
    return mask[0].x === 0 && mask[0].y === 0 && mask[4].x === 1 && mask[4].y === 1;
  }

  function createDefaultMappingState(presetId = "stage_3object") {
    const bgCorners = [
      { x: 0.0, y: 0.0 },
      { x: 1.0, y: 0.0 },
      { x: 1.0, y: 1.0 },
      { x: 0.0, y: 1.0 }
    ];
    const leftCorners = buildLeftSlopedCorners();
    const leftMesh = buildLeftSlopedMesh(4, 4);

    const groups = {
      background: initScreenMasks({
        id: "background",
        label: "Background Mapping",
        shortLabel: "Background",
        description: "Full backdrop atmospheric & cue layer (punches out foreground objects)",
        color: "#38bdf8",
        enabled: true,
        visible: true,
        locked: false,
        zIndex: 0,
        expanded: true,
        uvLayout: "independent",
        resolution: { w: 1280, h: 720 },
        transform: defaultTransform(),
        content: {
          mode: "timeline", // 'timeline' | 'override'
          contentId: presetId === "stage_3object_fx" ? "atmospheric_particles" : "cue_auto",
          fitMode: "contain", // 'contain' | 'stretch' | 'cover'
          cueAuto: presetId !== "stage_3object_fx",
          fit: normalizeFit({})
        },
        effects: normalizeEffects({}, { punchOutObjects: true }),
        subSurfaces: [
          {
            id: "bg_main",
            label: "Backdrop Plane",
            role: "main",
            enabled: true,
            visible: true,
            locked: false,
            geometryType: "plane",
            corners: bgCorners,
            mesh: buildMeshFromCorners(bgCorners, 4, 3),
            mask: clonePts(bgCorners),
            maskSpace: "screen",
            clipToMask: true,
            invertMask: false,
            feather: 0.0,
            transform: defaultTransform(),
            contentOverride: null,
            uvRect: { x: 0, y: 0, w: 1, h: 1 },
            opacity: 1,
            brightness: 1.0
          }
        ]
      }),

      left: initScreenMasks({
        id: "left",
        label: "Left Object Mapping",
        shortLabel: "Left Object",
        description: "Irregular sloped fabric object — mesh warp + polygon mask",
        color: "#4ade80",
        enabled: true,
        visible: true,
        locked: false,
        zIndex: 1,
        expanded: true,
        uvLayout: "independent",
        resolution: { w: 512, h: 640 },
        transform: defaultTransform(),
        content: {
          mode: "timeline",
          contentId: presetId === "stage_3object_fx" ? "brain_animation" : "cue_auto",
          fitMode: "contain",
          cueAuto: presetId !== "stage_3object_fx",
          fit: normalizeFit({})
        },
        effects: normalizeEffects({}, { glow: 0.2 }),
        subSurfaces: [
          {
            id: "left_mesh",
            label: "Sloped Fabric Mesh",
            role: "main",
            enabled: true,
            visible: true,
            locked: false,
            geometryType: "mesh",
            corners: leftCorners,
            mesh: leftMesh,
            mask: buildContourMaskFromMesh(leftMesh, 0),
            maskSpace: "screen",
            clipToMask: true,
            invertMask: false,
            feather: 0.015,
            transform: defaultTransform(),
            contentOverride: null,
            uvRect: { x: 0, y: 0, w: 1, h: 1 },
            opacity: 1,
            brightness: 1.0
          }
        ]
      }),

      center: initScreenMasks({
        id: "center",
        label: "Center Object Mapping",
        shortLabel: "Center Object",
        description: "Rectangular table — independent Top & Side perspective planes",
        color: "#f59e0b",
        enabled: true,
        visible: true,
        locked: false,
        zIndex: 2,
        expanded: true,
        uvLayout: "independent", // 'independent' | 'continuous'
        resolution: { w: 768, h: 512 },
        transform: defaultTransform(),
        content: {
          mode: "timeline",
          contentId: presetId === "stage_3object_fx" ? "data_visualization" : "cue_auto",
          fitMode: "contain",
          cueAuto: presetId !== "stage_3object_fx",
          fit: normalizeFit({})
        },
        effects: normalizeEffects({}, {}),
        subSurfaces: buildCenterTableSurfaces()
      }),

      right: initScreenMasks({
        id: "right",
        label: "Right Object Mapping",
        shortLabel: "Right Object",
        description: "Tall irregular fabric object — independent Front, Left & Right meshes",
        color: "#fb7185",
        enabled: true,
        visible: true,
        locked: false,
        zIndex: 3,
        expanded: true,
        uvLayout: "continuous", // 'continuous' spans artwork naturally across Left/Front/Right without forcing a cube; 'independent' repeats per face
        resolution: { w: 640, h: 768 },
        transform: defaultTransform(),
        content: {
          mode: "timeline",
          contentId: presetId === "stage_3object_fx" ? "energy_rings" : "cue_auto",
          fitMode: "contain",
          cueAuto: presetId !== "stage_3object_fx",
          fit: normalizeFit({})
        },
        effects: normalizeEffects({}, { glow: 0.25 }),
        subSurfaces: buildRightTallSurfaces()
      })
    };

    if (presetId === "stage_fullscreen_cue") {
      groups.background.content.mode = "override";
      groups.background.content.contentId = "cue_auto";
      groups.background.effects.punchOutObjects = false;
      groups.left.enabled = false;
      groups.center.enabled = false;
      groups.right.enabled = false;
    }

    if (presetId === "stage_3object_fx") {
      groups.background.content.mode = "override";
      groups.left.content.mode = "override";
      groups.center.content.mode = "override";
      groups.right.content.mode = "override";
    }

    if (presetId === "stage_3object" || presetId === "stage_3object_fx") {
      // Assign sensible UV slices for Right Object's continuous mode so one tall artwork wraps organically around its 3 independent faces
      applyGroupContinuousUV(groups.right);
    }

    return {
      schemaVersion: SCHEMA_VERSION,
      preset: presetId,
      output: {
        width: 1280,
        height: 720,
        aspectRatio: "16:9",
        strictBlackOutside: true
      },
      ui: {
        selectedGroupId: "left",
        selectedSurfaceId: "left_mesh",
        selectionScope: "surface", // 'group' (whole object) | 'surface' (individual face)
        tool: "mesh", // 'select' | 'corners' | 'mesh' | 'mask' | 'content'
        softMesh: true,
        showGuides: true,
        showMasks: true,
        showMeshWire: true,
        previewMode: "live", // 'live' | 'test_grid' | 'blackout'
        snapEnabled: true
      },
      groupOrder: [...GROUP_ORDER_DEFAULT],
      groups
    };
  }

  function applyGroupContinuousUV(group) {
    if (!group || !Array.isArray(group.subSurfaces)) return;
    if (group.uvLayout !== "continuous") {
      for (const s of group.subSurfaces) {
        s.uvRect = { x: 0, y: 0, w: 1, h: 1 };
      }
      return;
    }
    if (group.id === "right") {
      for (const s of group.subSurfaces) {
        if (s.role === "left") s.uvRect = { x: 0.0, y: 0, w: 0.24, h: 1 };
        else if (s.role === "front") s.uvRect = { x: 0.24, y: 0, w: 0.52, h: 1 };
        else if (s.role === "right") s.uvRect = { x: 0.76, y: 0, w: 0.24, h: 1 };
        else s.uvRect = { x: 0, y: 0, w: 1, h: 1 };
      }
    } else if (group.id === "center") {
      for (const s of group.subSurfaces) {
        if (s.role === "top") s.uvRect = { x: 0, y: 0, w: 1, h: 0.45 };
        else if (s.role === "side") s.uvRect = { x: 0, y: 0.45, w: 1, h: 0.55 };
        else s.uvRect = { x: 0, y: 0, w: 1, h: 1 };
      }
    } else {
      for (const s of group.subSurfaces) {
        s.uvRect = { x: 0, y: 0, w: 1, h: 1 };
      }
    }
  }

  function addExtraSurfaceToGroup(group, role = "side_extra") {
    if (!group) return null;
    const count = (group.subSurfaces?.length || 0) + 1;
    const id = `${group.id}_extra_${Date.now().toString(36)}_${count}`;
    let corners;
    let label;
    if (group.id === "center") {
      const hasL = group.subSurfaces.some((s) => s.role === "side_left");
      if (!hasL) {
        label = "Table Left Side";
        role = "side_left";
        corners = [
          { x: 0.33, y: 0.72 },
          { x: 0.38, y: 0.62 },
          { x: 0.38, y: 0.80 },
          { x: 0.33, y: 0.89 }
        ];
      } else {
        label = "Table Right Side";
        role = "side_right";
        corners = [
          { x: 0.62, y: 0.62 },
          { x: 0.67, y: 0.72 },
          { x: 0.67, y: 0.89 },
          { x: 0.62, y: 0.80 }
        ];
      }
    } else {
      label = `${group.shortLabel} Surface ${count}`;
      corners = [
        { x: 0.42, y: 0.35 },
        { x: 0.58, y: 0.35 },
        { x: 0.58, y: 0.65 },
        { x: 0.42, y: 0.65 }
      ];
    }
    const geoType = group.id === "center" || group.id === "background" ? "plane" : "mesh";
    const mesh = buildMeshFromCorners(corners, geoType === "mesh" ? 3 : 2, geoType === "mesh" ? 3 : 2);
    const surf = {
      id,
      label,
      role,
      enabled: true,
      visible: true,
      locked: false,
      geometryType: geoType,
      corners,
      mesh,
      mask: geoType === "mesh" ? buildContourMaskFromMesh(mesh, 0) : clonePts(corners),
      maskSpace: "screen",
      clipToMask: true,
      invertMask: false,
      feather: 0.008,
      transform: defaultTransform(),
      contentOverride: null,
      uvRect: { x: 0, y: 0, w: 1, h: 1 },
      opacity: 1,
      brightness: 0.85
    };
    group.subSurfaces.push(surf);
    return surf;
  }

  function resetGroupGeometry(group) {
    if (!group) return;
    const def = createDefaultMappingState("stage_3object").groups[group.id];
    if (!def) return;
    group.uvLayout = def.uvLayout;
    // Preserve per-surface contentOverride, mask, opacity/brightness where IDs match
    const prevById = new Map((group.subSurfaces || []).map((s) => [s.id, s]));
    group.subSurfaces = def.subSurfaces.map((ds) => {
      const next = deepClone(ds);
      const prev = prevById.get(ds.id);
      if (prev) {
        next.contentOverride = prev.contentOverride ?? null;
        next.opacity = prev.opacity ?? ds.opacity;
        next.brightness = prev.brightness ?? ds.brightness;
        next.enabled = prev.enabled !== false;
        next.visible = prev.visible !== false;
        if (prev.maskAutoSync === false && Array.isArray(prev.mask) && prev.mask.length >= 3) {
          next.mask = clonePts(prev.mask);
          next.maskAutoSync = false;
          next.clipToMask = prev.clipToMask !== false;
          next.invertMask = Boolean(prev.invertMask);
          next.feather = prev.feather ?? ds.feather;
        }
      }
      return next;
    });
  }

  function resetGroupAll(group) {
    if (!group) return;
    const def = createDefaultMappingState("stage_3object").groups[group.id];
    if (!def) return;
    group.enabled = def.enabled;
    group.visible = def.visible;
    group.locked = def.locked;
    group.uvLayout = def.uvLayout;
    group.transform = deepClone(def.transform);
    group.content = deepClone(def.content);
    group.effects = deepClone(def.effects);
    group.subSurfaces = deepClone(def.subSurfaces);
  }

  function resetGroupTransform(group) {
    if (!group) return;
    group.transform = defaultTransform();
  }

  function resetSurfaceTransform(surface) {
    if (!surface) return;
    surface.transform = defaultTransform();
  }

  function resetGroupMasks(group) {
    if (!group) return;
    const def = createDefaultMappingState("stage_3object").groups[group.id];
    for (const s of group.subSurfaces || []) {
      const defSurf = def?.subSurfaces?.find((d) => d.id === s.id);
      s.maskAutoSync = true;
      s.maskSpace = "screen";
      s.clipToMask = defSurf ? defSurf.clipToMask : true;
      s.invertMask = defSurf ? defSurf.invertMask : false;
      s.feather = defSurf ? defSurf.feather : 0.008;
      s.mask =
        s.geometryType === "mesh" && s.mesh?.vertices?.length
          ? buildContourMaskFromMesh(s.mesh, 0)
          : clonePts(s.corners);
    }
  }

  function resetSurfaceMask(group, surfaceId) {
    if (!group) return;
    const s = group.subSurfaces.find((x) => x.id === surfaceId);
    if (!s) return;
    const def = createDefaultMappingState("stage_3object").groups[group.id];
    const defSurf = def?.subSurfaces?.find((d) => d.id === s.id);
    s.maskAutoSync = true;
    s.maskSpace = "screen";
    s.clipToMask = defSurf ? defSurf.clipToMask : true;
    s.invertMask = defSurf ? defSurf.invertMask : false;
    s.feather = defSurf ? defSurf.feather : 0.008;
    s.mask =
      s.geometryType === "mesh" && s.mesh?.vertices?.length
        ? buildContourMaskFromMesh(s.mesh, 0)
        : clonePts(s.corners);
  }

  function resetGroupContent(group) {
    if (!group) return;
    const def = createDefaultMappingState("stage_3object").groups[group.id];
    if (!def) return;
    group.content = deepClone(def.content);
    for (const s of group.subSurfaces || []) {
      s.contentOverride = null;
    }
  }

  function resetSurfaceContent(surface) {
    if (!surface) return;
    surface.contentOverride = null;
  }

  function resetGroupEffects(group) {
    if (!group) return;
    const def = createDefaultMappingState("stage_3object").groups[group.id];
    if (!def) return;
    group.effects = deepClone(def.effects);
    for (const s of group.subSurfaces || []) {
      const defSurf = def.subSurfaces.find((d) => d.id === s.id);
      s.opacity = defSurf ? defSurf.opacity : 1;
      s.brightness = defSurf ? defSurf.brightness : 1;
    }
  }

  function resetSurfaceAll(group, surfaceId) {
    if (!group) return;
    const def = createDefaultMappingState("stage_3object").groups[group.id];
    if (!def) return;
    const idx = group.subSurfaces.findIndex((s) => s.id === surfaceId);
    const defSurf = def.subSurfaces.find((s) => s.id === surfaceId);
    if (idx >= 0 && defSurf) {
      group.subSurfaces[idx] = deepClone(defSurf);
    } else if (idx >= 0) {
      const s = group.subSurfaces[idx];
      s.transform = defaultTransform();
      s.contentOverride = null;
      s.opacity = 1;
      s.brightness = 0.85;
      resetSurfaceMask(group, surfaceId);
    }
  }

  function resetSurfaceGeometry(group, surfaceId) {
    if (!group) return;
    const def = createDefaultMappingState("stage_3object").groups[group.id];
    if (!def) return;
    const idx = group.subSurfaces.findIndex((s) => s.id === surfaceId);
    const defSurf = def.subSurfaces.find((s) => s.id === surfaceId);
    if (idx >= 0 && defSurf) {
      const prev = group.subSurfaces[idx];
      const next = deepClone(defSurf);
      next.transform = prev.transform ? deepClone(prev.transform) : defaultTransform();
      next.contentOverride = prev.contentOverride ?? null;
      next.opacity = prev.opacity ?? defSurf.opacity;
      next.brightness = prev.brightness ?? defSurf.brightness;
      next.enabled = prev.enabled !== false;
      next.visible = prev.visible !== false;
      if (prev.maskAutoSync === false && Array.isArray(prev.mask) && prev.mask.length >= 3) {
        next.mask = clonePts(prev.mask);
        next.maskAutoSync = false;
        next.clipToMask = prev.clipToMask !== false;
        next.invertMask = Boolean(prev.invertMask);
        next.feather = prev.feather ?? defSurf.feather;
      }
      group.subSurfaces[idx] = next;
    }
  }

  function sanitizeSurface(raw, fallback) {
    if (!raw || typeof raw !== "object") return deepClone(fallback);
    const geoType = raw.geometryType === "mesh" ? "mesh" : "plane";
    const corners =
      Array.isArray(raw.corners) && raw.corners.length === 4
        ? raw.corners.map((p) => ({ x: clamp(Number(p.x) || 0, -0.4, 1.4), y: clamp(Number(p.y) || 0, -0.4, 1.4) }))
        : clonePts(fallback.corners);
    let mesh = fallback.mesh ? deepClone(fallback.mesh) : buildMeshFromCorners(corners, 3, 3);
    if (raw.mesh && Number(raw.mesh.cols) >= 1 && Number(raw.mesh.rows) >= 1 && Array.isArray(raw.mesh.vertices)) {
      const c = clamp(Math.round(Number(raw.mesh.cols)), 1, 10);
      const r = clamp(Math.round(Number(raw.mesh.rows)), 1, 10);
      if (raw.mesh.vertices.length === (c + 1) * (r + 1)) {
        mesh = {
          cols: c,
          rows: r,
          vertices: raw.mesh.vertices.map((p) => ({
            x: clamp(Number(p.x) || 0, -0.4, 1.4),
            y: clamp(Number(p.y) || 0, -0.4, 1.4)
          }))
        };
      }
    }
    const mask =
      Array.isArray(raw.mask) && raw.mask.length >= 3
        ? raw.mask.map((p) => ({ x: clamp(Number(p.x) || 0, -0.4, 1.4), y: clamp(Number(p.y) || 0, -0.4, 1.4) }))
        : clonePts(fallback.mask || corners);
    const uv = raw.uvRect && typeof raw.uvRect === "object" ? raw.uvRect : fallback.uvRect || { x: 0, y: 0, w: 1, h: 1 };
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : fallback.id,
      label: typeof raw.label === "string" && raw.label ? raw.label : fallback.label,
      role: typeof raw.role === "string" ? raw.role : fallback.role || "main",
      enabled: raw.enabled !== false,
      visible: raw.visible !== false,
      locked: Boolean(raw.locked),
      geometryType: geoType,
      corners,
      mesh,
      mask,
      maskSpace: raw.maskSpace === "uv" ? "uv" : "screen",
      maskAutoSync: raw.maskAutoSync !== false,
      clipToMask: raw.clipToMask !== false,
      invertMask: Boolean(raw.invertMask),
      feather: clamp(raw.feather !== undefined ? Number(raw.feather) : (fallback.feather ?? 0.008), 0, 0.12),
      transform: normalizeTransform(raw.transform),
      contentOverride:
        raw.contentOverride && typeof raw.contentOverride === "string" ? raw.contentOverride : null,
      uvRect: {
        x: clamp(Number(uv.x) || 0, 0, 1),
        y: clamp(Number(uv.y) || 0, 0, 1),
        w: clamp(Number(uv.w) || 1, 0.02, 1),
        h: clamp(Number(uv.h) || 1, 0.02, 1)
      },
      opacity: clamp(raw.opacity !== undefined ? Number(raw.opacity) : (fallback.opacity ?? 1), 0, 1),
      brightness: clamp(raw.brightness !== undefined ? Number(raw.brightness) : (fallback.brightness ?? 1), 0, 2.2)
    };
  }

  function sanitizeMappingState(incoming) {
    const def = createDefaultMappingState("stage_3object");
    if (!incoming || typeof incoming !== "object" || incoming.schemaVersion !== SCHEMA_VERSION || !incoming.groups) {
      return def;
    }
    const groups = {};
    for (const gid of GROUP_ORDER_DEFAULT) {
      const dGrp = def.groups[gid];
      const rGrp = incoming.groups[gid];
      if (!rGrp || typeof rGrp !== "object") {
        groups[gid] = dGrp;
        continue;
      }
      const subSurfaces = [];
      if (Array.isArray(rGrp.subSurfaces) && rGrp.subSurfaces.length > 0) {
        for (let i = 0; i < rGrp.subSurfaces.length; i++) {
          const rs = rGrp.subSurfaces[i];
          const fb = dGrp.subSurfaces.find((s) => s.id === rs?.id) || dGrp.subSurfaces[0];
          subSurfaces.push(sanitizeSurface(rs, fb));
        }
      } else {
        subSurfaces.push(...deepClone(dGrp.subSurfaces));
      }
      const rc = rGrp.content && typeof rGrp.content === "object" ? rGrp.content : {};
      groups[gid] = {
        id: gid,
        label: dGrp.label,
        shortLabel: dGrp.shortLabel,
        description: dGrp.description,
        color: typeof rGrp.color === "string" ? rGrp.color : dGrp.color,
        enabled: rGrp.enabled !== false,
        visible: rGrp.visible !== false,
        locked: Boolean(rGrp.locked),
        zIndex: Number.isFinite(Number(rGrp.zIndex)) ? Number(rGrp.zIndex) : dGrp.zIndex,
        expanded: typeof rGrp.expanded === "boolean" ? rGrp.expanded : true,
        uvLayout: rGrp.uvLayout === "continuous" ? "continuous" : rGrp.uvLayout === "independent" ? "independent" : dGrp.uvLayout,
        resolution: dGrp.resolution,
        transform: normalizeTransform(rGrp.transform),
        content: {
          mode: rc.mode === "override" ? "override" : "timeline",
          contentId: typeof rc.contentId === "string" && rc.contentId ? rc.contentId : dGrp.content.contentId,
          fitMode: ["contain", "stretch", "cover"].includes(rc.fitMode) ? rc.fitMode : "contain",
          cueAuto: Boolean(rc.cueAuto),
          fit: normalizeFit(rc.fit)
        },
        effects: normalizeEffects(rGrp.effects, dGrp.effects),
        subSurfaces
      };
    }

    const order = Array.isArray(incoming.groupOrder)
      ? incoming.groupOrder.filter((id) => GROUP_ORDER_DEFAULT.includes(id))
      : [];
    for (const id of GROUP_ORDER_DEFAULT) {
      if (!order.includes(id)) order.push(id);
    }

    const out = incoming.output && typeof incoming.output === "object" ? incoming.output : {};
    const outW = out.width === 1920 ? 1920 : 1280;
    const outH = out.height === 1080 ? 1080 : 720;
    const ui = incoming.ui && typeof incoming.ui === "object" ? incoming.ui : {};
    const selGrp = groups[ui.selectedGroupId] ? ui.selectedGroupId : "left";
    const selSurfExists = groups[selGrp].subSurfaces.some((s) => s.id === ui.selectedSurfaceId);
    const selSurf = selSurfExists ? ui.selectedSurfaceId : groups[selGrp].subSurfaces[0]?.id || null;

    return {
      schemaVersion: SCHEMA_VERSION,
      preset: typeof incoming.preset === "string" ? incoming.preset : "stage_3object",
      output: {
        width: outW,
        height: outH,
        aspectRatio: `${outW}:${outH}`,
        strictBlackOutside: out.strictBlackOutside !== false
      },
      ui: {
        selectedGroupId: selGrp,
        selectedSurfaceId: selSurf,
        selectionScope: ui.selectionScope === "group" ? "group" : "surface",
        tool: ["select", "corners", "mesh", "mask", "content"].includes(ui.tool) ? ui.tool : "mesh",
        softMesh: ui.softMesh !== false,
        showGuides: ui.showGuides !== false,
        showMasks: ui.showMasks !== false,
        showMeshWire: ui.showMeshWire !== false,
        previewMode: ["live", "test_grid", "blackout"].includes(ui.previewMode) ? ui.previewMode : "live",
        snapEnabled: ui.snapEnabled !== false
      },
      groupOrder: order,
      groups
    };
  }

  function loadMappingState(storageKey) {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return createDefaultMappingState("stage_3object");
      return sanitizeMappingState(JSON.parse(raw));
    } catch (_) {
      return createDefaultMappingState("stage_3object");
    }
  }

  function saveMappingState(storageKey, state) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      return true;
    } catch (_) {
      return false;
    }
  }

  function findSnapPoint(state, excludeGroupId, excludeSurfaceId, nx, ny, thresh = 0.014, aspect = 16 / 9) {
    if (!state?.ui?.snapEnabled) return { x: nx, y: ny, snapped: false };
    let bestD = thresh;
    let best = null;
    for (const gid of state.groupOrder) {
      const grp = state.groups[gid];
      if (!grp || !grp.enabled) continue;
      for (const surf of grp.subSurfaces) {
        if (gid === excludeGroupId && surf.id === excludeSurfaceId) continue;
        if (!surf.enabled) continue;
        const eff = getEffectiveSurfaceGeometry(grp, surf, aspect);
        const pts = eff.mesh ? getMeshOuterCorners(eff.mesh) : eff.corners;
        for (const c of pts) {
          const d = Math.hypot((c.x - nx) * aspect, c.y - ny);
          if (d < bestD) {
            bestD = d;
            best = { x: c.x, y: c.y };
          }
        }
      }
    }
    return best ? { x: best.x, y: best.y, snapped: true } : { x: nx, y: ny, snapped: false };
  }

  function getSelectedGroupAndSurface(state) {
    const gid = state?.ui?.selectedGroupId;
    const grp = state?.groups?.[gid] || state?.groups?.left;
    if (!grp) return { group: null, surface: null };
    const sid = state?.ui?.selectedSurfaceId;
    const surf = grp.subSurfaces.find((s) => s.id === sid) || grp.subSurfaces[0] || null;
    return { group: grp, surface: surf };
  }

  function getGroupContentBounds(group, aspect = 16 / 9) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const s of group.subSurfaces || []) {
      const eff = getEffectiveSurfaceGeometry(group, s, aspect);
      const pts = eff.mesh ? eff.mesh.vertices : eff.corners;
      for (const p of pts) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
    }
    if (!Number.isFinite(minX)) return { minX: 0, maxX: 1, minY: 0, maxY: 1, w: 1, h: 1 };
    return { minX, maxX, minY, maxY, w: Math.max(0.01, maxX - minX), h: Math.max(0.01, maxY - minY) };
  }

  /**
   * Shrinks & centers group.content.fit so the asset sits cleanly inside the surface's polygon mask.
   */
  function fitContentToMask(group, surface, aspect = 16 / 9) {
    if (!group || !surface) return;
    const eff = getEffectiveSurfaceGeometry(group, surface, aspect);
    const surfPts = eff.mesh ? eff.mesh.vertices : eff.corners;
    const maskPts = eff.maskScreen;
    if (!surfPts?.length || !maskPts?.length) return;

    const bounds = (pts) => {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of pts) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      return { minX, maxX, minY, maxY, w: Math.max(0.01, maxX - minX), h: Math.max(0.01, maxY - minY) };
    };
    const sb = bounds(surfPts);
    const mb = bounds(maskPts);
    const rx = clamp(mb.w / sb.w, 0.1, 2.5);
    const ry = clamp(mb.h / sb.h, 0.1, 2.5);
    const uniform = Math.min(rx, ry);
    const cxOff = clamp(((mb.minX + mb.maxX) * 0.5 - (sb.minX + sb.maxX) * 0.5) / sb.w, -1.5, 1.5);
    const cyOff = clamp(((mb.minY + mb.maxY) * 0.5 - (sb.minY + sb.maxY) * 0.5) / sb.h, -1.5, 1.5);

    const lock = group.content.fit?.lockAspect !== false;
    group.content.fit = normalizeFit({
      ...group.content.fit,
      scale: lock ? uniform : (rx + ry) * 0.5,
      scaleX: lock ? uniform : rx,
      scaleY: lock ? uniform : ry,
      x: cxOff,
      y: cyOff
    });
  }

  global.SV_MAPPING = {
    SCHEMA_VERSION,
    GROUP_ORDER_DEFAULT,
    clamp,
    clonePt,
    clonePts,
    deepClone,
    defaultTransform,
    normalizeTransform,
    normalizeFit,
    normalizeEffects,
    computeHomography,
    invert3x3,
    applyHomographyPt,
    unitToQuadH,
    sampleMeshGrid,
    buildMeshFromCorners,
    resampleMeshGrid,
    smoothMeshInterior,
    getMeshOuterCorners,
    deformMeshFromCorners,
    moveMeshVertexProportional,
    fitContentToMask,
    buildContourMaskFromMesh,
    buildRectMask,
    buildEllipseMask,
    surfaceToScreen,
    computePointsCentroid,
    applyTransformToPoint,
    inverseTransformPoint,
    getGroupPivot,
    getSurfacePivot,
    getEffectiveSurfaceGeometry,
    screenToSurfaceUV,
    pointInPolygon,
    createDefaultMappingState,
    applyGroupContinuousUV,
    addExtraSurfaceToGroup,
    resetGroupGeometry,
    resetGroupAll,
    resetGroupTransform,
    resetSurfaceTransform,
    resetGroupMasks,
    resetSurfaceMask,
    resetGroupContent,
    resetSurfaceContent,
    resetGroupEffects,
    resetSurfaceAll,
    resetSurfaceGeometry,
    sanitizeMappingState,
    loadMappingState,
    saveMappingState,
    findSnapPoint,
    getSelectedGroupAndSurface,
    getGroupContentBounds
  };
})(window);
