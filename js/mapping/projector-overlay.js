/**
 * Silenced Voices — Projector-Side Interactive Calibration Overlay ([C] key)
 * Lightweight SVG overlay on index.html / backdrop.html for fine on-stage alignment
 * directly against physical objects (Background, Left Mesh, Center Table, Right Tall Object).
 */
(function (global) {
  const M = () => global.SV_MAPPING;

  class ProjectorOverlayEditor {
    constructor(options) {
      this.overlayEl = options.overlayEl;
      this.svgEl = options.svgEl;
      this.bannerEl = options.bannerEl;
      this.outputCanvasEl = options.outputCanvasEl;
      this.getMappingState = options.getMappingState;
      this.onMutate = options.onMutate || (() => {});

      this.active = false;
      this.selectedPtIdx = 0;
      this.dragging = null;
      this.handleEls = [];
      this.lastSnapPt = null;

      window.addEventListener("pointermove", (ev) => this.handlePointerMove(ev));
      const end = () => this.handlePointerUp();
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
      window.addEventListener("resize", () => {
        if (this.active) this.render();
      });
    }

    setActive(flag) {
      this.active = Boolean(flag);
      this.overlayEl?.classList.toggle("active", this.active);
      if (this.active) this.render();
      else this.clearHandles();
    }

    toggle() {
      this.setActive(!this.active);
      return this.active;
    }

    getCanvasRect() {
      if (this.outputCanvasEl) {
        const r = this.outputCanvasEl.getBoundingClientRect();
        if (r.width > 10 && r.height > 10) return r;
      }
      return { left: 0, top: 0, width: window.innerWidth || 1280, height: window.innerHeight || 720 };
    }

    screenToNorm(clientX, clientY) {
      const r = this.getCanvasRect();
      return {
        x: (clientX - r.left) / r.width,
        y: (clientY - r.top) / r.height
      };
    }

    // Compatibility for StageTracker.handlePointerMove
    screenToStage(clientX, clientY, stageW = 1280, stageH = 720) {
      const n = this.screenToNorm(clientX, clientY);
      return { x: n.x * stageW, y: n.y * stageH };
    }

    cycleTool() {
      const state = this.getMappingState();
      if (!state) return;
      const order = ["corners", "mesh", "mask", "content"];
      const idx = order.indexOf(state.ui.tool);
      state.ui.tool = order[(idx + 1) % order.length];
      this.selectedPtIdx = 0;
      this.render();
      this.onMutate(false);
    }

    selectGroupById(gid, scope = "group") {
      const state = this.getMappingState();
      if (!state || !state.groups[gid]) return;
      state.ui.selectedGroupId = gid;
      state.ui.selectedSurfaceId = state.groups[gid].subSurfaces[0]?.id || null;
      state.ui.selectionScope = scope === "surface" ? "surface" : "group";
      this.selectedPtIdx = 0;
      this.render();
      this.onMutate(false);
    }

    selectNextPoint() {
      const count = this.handleEls.length || 1;
      this.selectedPtIdx = (this.selectedPtIdx + 1) % count;
      this.handleEls.forEach((h, i) => h.classList.toggle("selected", i === this.selectedPtIdx));
    }

    nudgeSelected(dxPx, dyPx) {
      const state = this.getMappingState();
      if (!state) return;
      const { group, surface } = M().getSelectedGroupAndSurface(state);
      if (!group || !surface || group.locked || surface.locked) return;
      const r = this.getCanvasRect();
      const dx = dxPx / Math.max(10, r.width);
      const dy = dyPx / Math.max(10, r.height);
      const tool = state.ui.tool;

      if (tool === "content") {
        group.content.fit.x = M().clamp((group.content.fit.x || 0) + dx, -2, 2);
        group.content.fit.y = M().clamp((group.content.fit.y || 0) + dy, -2, 2);
      } else if (state.ui.selectionScope === "group" || tool === "select") {
        group.transform.x = M().clamp((group.transform.x || 0) + dx, -1, 1);
        group.transform.y = M().clamp((group.transform.y || 0) + dy, -1, 1);
      } else if (tool === "mask") {
        const idx = this.selectedPtIdx % surface.mask.length;
        surface.mask[idx].x = M().clamp(surface.mask[idx].x + dx, -0.4, 1.4);
        surface.mask[idx].y = M().clamp(surface.mask[idx].y + dy, -0.4, 1.4);
      } else if (tool === "mesh" && surface.geometryType === "mesh" && surface.mesh?.vertices?.length) {
        const idx = this.selectedPtIdx % surface.mesh.vertices.length;
        if (state.ui.softMesh !== false) {
          M().moveMeshVertexProportional(surface.mesh, idx, dx, dy);
        } else {
          surface.mesh.vertices[idx].x = M().clamp(surface.mesh.vertices[idx].x + dx, -0.4, 1.4);
          surface.mesh.vertices[idx].y = M().clamp(surface.mesh.vertices[idx].y + dy, -0.4, 1.4);
        }
        surface.corners = M().getMeshOuterCorners(surface.mesh);
        if (surface.maskAutoSync !== false) {
          surface.mask = M().buildContourMaskFromMesh(surface.mesh, 0);
        }
      } else {
        const idx = this.selectedPtIdx % 4;
        surface.corners[idx].x = M().clamp(surface.corners[idx].x + dx, -0.4, 1.4);
        surface.corners[idx].y = M().clamp(surface.corners[idx].y + dy, -0.4, 1.4);
        if (surface.geometryType === "mesh") {
          surface.mesh = M().deformMeshFromCorners(surface.mesh, surface.corners);
        }
        if (surface.maskAutoSync !== false) {
          surface.mask = surface.geometryType === "mesh"
            ? M().buildContourMaskFromMesh(surface.mesh, 0)
            : M().clonePts(surface.corners);
        }
      }

      this.render();
      this.onMutate(true);
    }

    clearHandles() {
      for (const h of this.handleEls) h.remove();
      this.handleEls = [];
      if (this.svgEl) this.svgEl.innerHTML = "";
    }

    handlePointerMove(ev) {
      if (!this.dragging) return;
      const state = this.getMappingState();
      if (!state) return;
      const group = state.groups[this.dragging.groupId];
      const surface = group?.subSurfaces?.find((s) => s.id === this.dragging.surfaceId);
      if (!group || !surface) return;

      const aspect = (state.output?.width || 1280) / (state.output?.height || 720);
      const n = this.screenToNorm(ev.clientX, ev.clientY);
      const eff = M().getEffectiveSurfaceGeometry(group, surface, aspect);

      if (this.dragging.kind === "move_group") {
        group.transform.x = M().clamp(this.dragging.startTfX + (n.x - this.dragging.startNx), -1, 1);
        group.transform.y = M().clamp(this.dragging.startTfY + (n.y - this.dragging.startNy), -1, 1);
      } else if (this.dragging.kind === "move_surface") {
        surface.transform.x = M().clamp(this.dragging.startTfX + (n.x - this.dragging.startNx), -1, 1);
        surface.transform.y = M().clamp(this.dragging.startTfY + (n.y - this.dragging.startNy), -1, 1);
      } else if (this.dragging.kind === "vertex") {
        const snapped = ev.altKey
          ? { x: n.x, y: n.y, snapped: false }
          : M().findSnapPoint(state, group.id, surface.id, n.x, n.y, 0.014, aspect);
        this.lastSnapPt = snapped.snapped ? { x: snapped.x, y: snapped.y } : null;
        const base = eff.unmapPt({ x: snapped.x, y: snapped.y });
        const targetX = M().clamp(base.x, -0.4, 1.4);
        const targetY = M().clamp(base.y, -0.4, 1.4);
        const prev = surface.mesh.vertices[this.dragging.idx];
        if (state.ui.softMesh !== false && prev) {
          M().moveMeshVertexProportional(surface.mesh, this.dragging.idx, targetX - prev.x, targetY - prev.y);
        } else {
          surface.mesh.vertices[this.dragging.idx] = { x: targetX, y: targetY };
        }
        surface.corners = M().getMeshOuterCorners(surface.mesh);
        if (surface.maskAutoSync !== false) {
          surface.mask = M().buildContourMaskFromMesh(surface.mesh, 0);
        }
      } else if (this.dragging.kind === "corner") {
        const snapped = ev.altKey
          ? { x: n.x, y: n.y, snapped: false }
          : M().findSnapPoint(state, group.id, surface.id, n.x, n.y, 0.014, aspect);
        this.lastSnapPt = snapped.snapped ? { x: snapped.x, y: snapped.y } : null;
        const base = eff.unmapPt({ x: snapped.x, y: snapped.y });
        surface.corners[this.dragging.idx] = {
          x: M().clamp(base.x, -0.4, 1.4),
          y: M().clamp(base.y, -0.4, 1.4)
        };
        if (surface.geometryType === "mesh") {
          surface.mesh = M().deformMeshFromCorners(surface.mesh, surface.corners);
        }
        if (surface.maskAutoSync !== false) {
          surface.mask = surface.geometryType === "mesh"
            ? M().buildContourMaskFromMesh(surface.mesh, 0)
            : M().clonePts(surface.corners);
        }
      } else if (this.dragging.kind === "mask") {
        surface.maskAutoSync = false;
        const base = eff.unmapPt(n);
        surface.mask[this.dragging.idx] = {
          x: M().clamp(base.x, -0.4, 1.4),
          y: M().clamp(base.y, -0.4, 1.4)
        };
      }

      this.render();
      this.onMutate(false);
    }

    handlePointerUp() {
      if (!this.dragging) return;
      this.dragging = null;
      this.lastSnapPt = null;
      this.render();
      this.onMutate(true);
    }

    render() {
      if (!this.active || !this.overlayEl || !this.svgEl) return;
      const state = this.getMappingState();
      if (!state) return;

      this.clearHandles();
      const r = this.getCanvasRect();
      const aspect = (state.output?.width || 1280) / (state.output?.height || 720);
      const { group: selGrp, surface: selSurf } = M().getSelectedGroupAndSurface(state);

      // Update SVG size to exact canvas overlay region
      this.svgEl.setAttribute("viewBox", `0 0 ${window.innerWidth} ${window.innerHeight}`);
      let svg = "";

      const isGrpScope = state.ui.selectionScope === "group";
      for (const gid of state.groupOrder) {
        const grp = state.groups[gid];
        if (!grp) continue;
        for (const surf of grp.subSurfaces) {
          const eff = M().getEffectiveSurfaceGeometry(grp, surf, aspect);
          const isSel = selGrp?.id === gid && (isGrpScope || selSurf?.id === surf.id);
          const poly = eff.maskScreen.length >= 3 ? eff.maskScreen : eff.corners;
          const ptsStr = poly.map((p) => `${(r.left + p.x * r.width).toFixed(1)},${(r.top + p.y * r.height).toFixed(1)}`).join(" ");
          svg += `<polygon data-pg="${gid}" data-ps="${surf.id}" points="${ptsStr}" fill="${grp.color}" fill-opacity="${isSel ? 0.1 : 0.03}" stroke="${grp.color}" stroke-opacity="${grp.enabled && surf.enabled ? (isSel ? 0.95 : 0.42) : 0.2}" stroke-width="${isSel ? 2.2 : 1.2}" style="pointer-events:auto;cursor:${isGrpScope ? "move" : "pointer"};" />`;

          if (isSel && eff.mesh) {
            const cols = eff.mesh.cols;
            const rows = eff.mesh.rows;
            const stride = cols + 1;
            const verts = eff.mesh.vertices;
            for (let row = 0; row <= rows; row++) {
              let d = "";
              for (let col = 0; col <= cols; col++) {
                const p = verts[row * stride + col];
                d += `${col === 0 ? "M" : "L"}${(r.left + p.x * r.width).toFixed(1)},${(r.top + p.y * r.height).toFixed(1)} `;
              }
              svg += `<path d="${d}" fill="none" stroke="${grp.color}" stroke-opacity="0.55" stroke-width="1" style="pointer-events:none;" />`;
            }
            for (let col = 0; col <= cols; col++) {
              let d = "";
              for (let row = 0; row <= rows; row++) {
                const p = verts[row * stride + col];
                d += `${row === 0 ? "M" : "L"}${(r.left + p.x * r.width).toFixed(1)},${(r.top + p.y * r.height).toFixed(1)} `;
              }
              svg += `<path d="${d}" fill="none" stroke="${grp.color}" stroke-opacity="0.55" stroke-width="1" style="pointer-events:none;" />`;
            }
          }
        }
      }

      if (this.lastSnapPt) {
        const sx = r.left + this.lastSnapPt.x * r.width;
        const sy = r.top + this.lastSnapPt.y * r.height;
        svg += `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="12" fill="none" stroke="#ffffff" stroke-width="2" stroke-dasharray="3 2" />`;
      }

      this.svgEl.innerHTML = svg;
      this.svgEl.querySelectorAll("polygon[data-pg]").forEach((el) => {
        el.addEventListener("pointerdown", (ev) => {
          ev.stopPropagation();
          const gid = el.getAttribute("data-pg");
          const sid = el.getAttribute("data-ps");
          state.ui.selectedGroupId = gid;
          state.ui.selectedSurfaceId = sid;
          if (!ev.altKey && (state.ui.tool === "select" || state.ui.selectionScope === "group")) {
            state.ui.selectionScope = "group";
          } else if (ev.altKey) {
            state.ui.selectionScope = "surface";
          }
          const grp = state.groups[gid];
          const surf = grp?.subSurfaces?.find((s) => s.id === sid);
          if (grp && surf && !grp.locked && !surf.locked) {
            const n = this.screenToNorm(ev.clientX, ev.clientY);
            const moveWhole = !ev.altKey;
            this.dragging = {
              kind: moveWhole ? "move_group" : "move_surface",
              groupId: gid,
              surfaceId: sid,
              startNx: n.x,
              startNy: n.y,
              startTfX: (moveWhole ? grp.transform.x : surf.transform.x) || 0,
              startTfY: (moveWhole ? grp.transform.y : surf.transform.y) || 0
            };
          }
          this.selectedPtIdx = 0;
          this.render();
          this.onMutate(false);
        });
      });

      if (this.bannerEl && selGrp && selSurf) {
        const isGrp = state.ui.selectionScope === "group";
        const modeTxt = isGrp ? "WHOLE OBJECT" : state.ui.tool.toUpperCase();
        const labelTxt = isGrp ? selGrp.shortLabel : `${selGrp.shortLabel} / ${selSurf.label}`;
        this.bannerEl.innerHTML =
          `<div class="ks-banner-head">` +
          `<strong>PROJECTION MAPPING · <span style="color:${selGrp.color}">${labelTxt}</span> · ${modeTxt}</strong>` +
          `<span class="ks-banner-hint" style="white-space:nowrap;"><kbd>1</kbd> BG · <kbd>2</kbd> Left · <kbd>3</kbd> Center · <kbd>4</kbd> Right · <kbd>K</kbd> Tool · <kbd>R</kbd> Reset Part · <kbd>Shift+R</kbd> Reset All · <kbd>C</kbd>/<kbd>Esc</kbd> Lock</span>` +
          `</div>`;
      }

      if (!selGrp || !selSurf) return;
      const eff = M().getEffectiveSurfaceGeometry(selGrp, selSurf, aspect);
      const tool = state.ui.tool;
      let pts = [];
      let kind = "corner";
      let color = selGrp.color;

      if (tool === "mask") {
        pts = eff.maskScreen;
        kind = "mask";
        color = "#facc15";
      } else if (tool === "mesh" && eff.mesh?.vertices?.length) {
        pts = eff.mesh.vertices;
        kind = "vertex";
      } else {
        pts = eff.corners;
        kind = "corner";
      }

      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const h = document.createElement("div");
        h.className =
          "keystone-handle" +
          (kind === "vertex" ? " edge-handle" : "") +
          (i === this.selectedPtIdx ? " selected" : "");
        h.style.left = `${(r.left + p.x * r.width).toFixed(1)}px`;
        h.style.top = `${(r.top + p.y * r.height).toFixed(1)}px`;
        h.style.borderColor = color;
        h.style.color = color;
        h.textContent = kind === "mask" ? `M${i + 1}` : kind === "vertex" ? `${i}` : ["TL", "TR", "BR", "BL"][i] || String(i);
        h.addEventListener("pointerdown", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          this.selectedPtIdx = i;
          this.dragging = { kind, groupId: selGrp.id, surfaceId: selSurf.id, idx: i };
          this.handleEls.forEach((el, k) => el.classList.toggle("selected", k === i));
        });
        this.overlayEl.appendChild(h);
        this.handleEls.push(h);
      }
    }
  }

  global.SV_PROJECTOR_OVERLAY = {
    ProjectorOverlayEditor
  };
})(window);
