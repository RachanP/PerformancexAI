/**
 * Silenced Voices — Mapping Studio Workspace Controller (operator.html)
 * Connects the 4-region real-world projection mapping UI:
 *  - Left Panel:   Mapping Objects tree (Background, Left Object, Center Object, Right Object)
 *  - Center Panel: Synchronized WebGL Preview Canvas + Interactive Mesh/Corner/Mask/Content SVG Editor
 *  - Right Panel:  Properties Inspector (Transform, Geometry/Mesh, Mask, Content, Effects)
 *  - Bottom Panel: Master Timeline (Global Playback, Ruler, Sync Markers, Global Transitions, 4 Tracks)
 */
(function (global) {
  const M = () => global.SV_MAPPING;
  const T = () => global.SV_TIMELINE;
  const C = () => global.SV_CONTENT;

  function escHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function contentOptionsHtml(selectedId, includeInherit = false) {
    const reg = C().CONTENT_REGISTRY || [];
    let html = includeInherit
      ? `<option value="inherit"${!selectedId || selectedId === "inherit" ? " selected" : ""}>Inherit Group Content</option>`
      : "";
    const groups = {};
    for (const item of reg) {
      if (!groups[item.category]) groups[item.category] = [];
      groups[item.category].push(item);
    }
    for (const [cat, items] of Object.entries(groups)) {
      html += `<optgroup label="${escHtml(cat)}">`;
      for (const item of items) {
        html += `<option value="${escHtml(item.id)}"${item.id === selectedId ? " selected" : ""}>${escHtml(item.label)}</option>`;
      }
      html += `</optgroup>`;
    }
    return html;
  }

  function findClosestEdgeIndex(pts, nx, ny) {
    if (!Array.isArray(pts) || pts.length < 3) return 0;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const len2 = vx * vx + vy * vy || 1e-6;
      const t = Math.max(0, Math.min(1, ((nx - a.x) * vx + (ny - a.y) * vy) / len2));
      const px = a.x + vx * t;
      const py = a.y + vy * t;
      const d = Math.hypot(nx - px, ny - py);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  class MappingStudioUI {
    constructor(opts) {
      this.cfg = opts.cfg;
      this.send = opts.send;
      this.getBackdropConnected = opts.getBackdropConnected || (() => false);
      this.getCueState = opts.getCueState || (() => ({ tension: 0.32, waterSafe: false, actors: [], isBlackout: false, dimmer: 1 }));

      this.mappingState = M().loadMappingState(this.cfg.storageKeys.independentMapping);
      this.timeline = new (T().MasterTimeline)(this.cfg.storageKeys.masterTimeline, () => {
        this.pushTimelineToBackdrop();
        this.renderTimeline();
      });
      this.contentPool = new (C().SVContentPool)({
        muted: true,
        version: this.cfg.version || "v84"
      });

      this.previewCanvas = document.getElementById("ms-preview-canvas");
      this.previewStage = document.getElementById("ms-preview-stage");
      this.overlaySvg = document.getElementById("ms-overlay-svg");
      this.handlesLayer = document.getElementById("ms-handles-layer");
      this.objectsTreeEl = document.getElementById("ms-objects-tree");
      this.propsBodyEl = document.getElementById("ms-props-body");
      this.propsTargetTag = document.getElementById("ms-props-target-tag");
      this.statusHintEl = document.getElementById("ms-workspace-hint");
      this.syncBadgeEl = document.getElementById("ms-sync-badge");

      this.tlTimecodeEl = document.getElementById("ms-tl-timecode");
      this.tlPlayBtn = document.getElementById("ms-tl-play-btn");
      this.tlLoopBtn = document.getElementById("ms-tl-loop-btn");
      this.tlRateSelect = document.getElementById("ms-tl-rate");
      this.tlDurationInput = document.getElementById("ms-tl-duration");
      this.tlRulerEl = document.getElementById("ms-tl-ruler");
      this.tlTracksEl = document.getElementById("ms-tl-tracks");
      this.tlPlayheadEl = document.getElementById("ms-tl-playhead");
      this.tlEditorBarEl = document.getElementById("ms-tl-editor-bar");

      this.compositor = this.previewCanvas
        ? new (global.SV_COMPOSITOR.SVCompositor)(this.previewCanvas, {
            width: this.mappingState.output.width,
            height: this.mappingState.output.height
          })
        : null;

      this.isVisible = false;
      this.selectedPtIdx = 0;
      this.dragging = null;
      this.snapPt = null;
      this.tlDrag = null;
      this.lastSendMapMs = 0;
      this.rafId = null;

      this.bindStaticControls();
      this.bindGlobalPointers();
      this.renderAll();
      this.startRenderLoop();
    }

    setVisible(visible) {
      this.isVisible = Boolean(visible);
      if (this.isVisible) {
        this.renderAll();
      }
    }

    receiveMappingFromBackdrop(remoteState) {
      if (this.dragging) return;
      this.mappingState = M().sanitizeMappingState(remoteState);
      M().saveMappingState(this.cfg.storageKeys.independentMapping, this.mappingState);
      if (this.isVisible) this.renderAll();
    }

    receiveTimelineStateFromBackdrop(remoteTimelineState) {
      if (this.tlDrag) return;
      this.timeline.importState(remoteTimelineState, true, false);
      if (this.isVisible) this.renderTimeline();
    }

    receiveTimelineClock(clock) {
      if (!clock || this.tlDrag) return;
      this.timeline.syncClockFromRemote(clock.currentTime, clock.playing, clock.playbackRate, clock.duration);
      this.updateTimelinePlayheadUI();
    }

    pushMappingToBackdrop(force = false) {
      M().saveMappingState(this.cfg.storageKeys.independentMapping, this.mappingState);
      const now = performance.now();
      if (!force && now - this.lastSendMapMs < 35) return;
      this.lastSendMapMs = now;
      this.send({ type: "SET_MAPPING_STATE", mappingState: this.mappingState });
    }

    pushTimelineToBackdrop() {
      this.send({ type: "SET_TIMELINE_STATE", timelineState: this.timeline.exportState() });
    }

    getActiveAspect() {
      return (this.mappingState.output?.width || 1280) / (this.mappingState.output?.height || 720);
    }

    getSelection() {
      return M().getSelectedGroupAndSurface(this.mappingState);
    }

    handleKeyDown(ev) {
      if (!this.isVisible) return false;
      const tag = (document.activeElement?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return false;

      if (ev.code === "Space") {
        ev.preventDefault();
        this.toggleTimelinePlay();
        return true;
      }

      const { group, surface } = this.getSelection();
      if (!group || !surface) return false;

      if (ev.key === "1") { this.selectGroup("background"); return true; }
      if (ev.key === "2") { this.selectGroup("left"); return true; }
      if (ev.key === "3") { this.selectGroup("center"); return true; }
      if (ev.key === "4") { this.selectGroup("right"); return true; }
      if (ev.key === "k" || ev.key === "K") {
        const tools = ["select", "corners", "mesh", "mask", "content"];
        const idx = tools.indexOf(this.mappingState.ui.tool);
        this.setTool(tools[(idx + 1) % tools.length]);
        return true;
      }
      if (ev.key === "v" || ev.key === "V") {
        this.setTool(this.mappingState.ui.tool === "content" ? "mesh" : "content");
        return true;
      }
      if (ev.key === "Tab") {
        ev.preventDefault();
        const count = this.handlesLayer?.children?.length || 1;
        this.selectedPtIdx = (this.selectedPtIdx + 1) % count;
        this.renderOverlay();
        return true;
      }
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(ev.key)) {
        ev.preventDefault();
        const step = ev.shiftKey ? 0.02 : 0.004;
        const dx = ev.key === "ArrowLeft" ? -step : ev.key === "ArrowRight" ? step : 0;
        const dy = ev.key === "ArrowUp" ? -step : ev.key === "ArrowDown" ? step : 0;
        this.nudgeSelection(dx, dy);
        return true;
      }
      if (ev.key === "Delete" && this.timeline.state.selectedClipId) {
        this.timeline.deleteClip(this.timeline.state.selectedClipId);
        return true;
      }
      return false;
    }

    nudgeSelection(dx, dy) {
      const { group, surface } = this.getSelection();
      if (!group || !surface || group.locked || surface.locked) return;
      const tool = this.mappingState.ui.tool;
      if (tool === "content") {
        group.content.fit.x = M().clamp((group.content.fit.x || 0) + dx, -2, 2);
        group.content.fit.y = M().clamp((group.content.fit.y || 0) + dy, -2, 2);
      } else if (this.mappingState.ui.selectionScope === "group" || tool === "select") {
        group.transform.x = M().clamp((group.transform.x || 0) + dx, -1, 1);
        group.transform.y = M().clamp((group.transform.y || 0) + dy, -1, 1);
      } else if (tool === "mask" && surface.mask.length) {
        surface.maskAutoSync = false;
        const idx = this.selectedPtIdx % surface.mask.length;
        surface.mask[idx].x = M().clamp(surface.mask[idx].x + dx, -0.4, 1.4);
        surface.mask[idx].y = M().clamp(surface.mask[idx].y + dy, -0.4, 1.4);
      } else if (tool === "mesh" && surface.geometryType === "mesh" && surface.mesh?.vertices?.length) {
        const idx = this.selectedPtIdx % surface.mesh.vertices.length;
        if (this.mappingState.ui.softMesh !== false) {
          M().moveMeshVertexProportional(surface.mesh, idx, dx, dy);
        } else {
          surface.mesh.vertices[idx].x = M().clamp(surface.mesh.vertices[idx].x + dx, -0.4, 1.4);
          surface.mesh.vertices[idx].y = M().clamp(surface.mesh.vertices[idx].y + dy, -0.4, 1.4);
        }
        surface.corners = M().getMeshOuterCorners(surface.mesh);
        if (surface.maskAutoSync !== false) surface.mask = M().buildContourMaskFromMesh(surface.mesh, 0);
      } else if (tool === "select") {
        group.transform.x = M().clamp((group.transform.x || 0) + dx, -1, 1);
        group.transform.y = M().clamp((group.transform.y || 0) + dy, -1, 1);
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
      this.pushMappingToBackdrop(true);
      this.renderOverlay();
      this.renderProperties();
    }

    selectGroup(gid, surfId = null) {
      const grp = this.mappingState.groups[gid];
      if (!grp) return;
      this.mappingState.ui.selectedGroupId = gid;
      if (surfId) {
        this.mappingState.ui.selectionScope = "surface";
        this.mappingState.ui.selectedSurfaceId = surfId;
        const { surface } = this.getSelection();
        if (surface && this.mappingState.ui.tool === "mesh" && surface.geometryType !== "mesh") {
          this.mappingState.ui.tool = "corners";
        } else if (surface && this.mappingState.ui.tool === "select") {
          this.mappingState.ui.tool = surface.geometryType === "mesh" ? "mesh" : "corners";
        }
      } else {
        // Clicking the group header selects the WHOLE object (all sub-surfaces together)
        this.mappingState.ui.selectionScope = "group";
        this.mappingState.ui.selectedSurfaceId = grp.subSurfaces[0]?.id || null;
        this.mappingState.ui.tool = "select";
      }
      this.selectedPtIdx = 0;
      this.pushMappingToBackdrop(true);
      this.renderAll();
    }

    setSelectionScope(scope) {
      const next = scope === "group" ? "group" : "surface";
      this.mappingState.ui.selectionScope = next;
      const { surface } = this.getSelection();
      if (next === "group") {
        this.mappingState.ui.tool = "select";
      } else if (this.mappingState.ui.tool === "select" && surface) {
        this.mappingState.ui.tool = surface.geometryType === "mesh" ? "mesh" : "corners";
      }
      this.selectedPtIdx = 0;
      this.pushMappingToBackdrop(true);
      this.renderAll();
    }

    setTool(tool) {
      this.mappingState.ui.tool = tool;
      if (tool === "select") {
        this.mappingState.ui.selectionScope = "group";
      } else if (tool === "mesh" || tool === "corners" || tool === "mask") {
        this.mappingState.ui.selectionScope = "surface";
      }
      this.selectedPtIdx = 0;
      this.pushMappingToBackdrop(true);
      this.syncTopbarUI();
      this.renderObjectsTree();
      this.renderOverlay();
      this.renderProperties();
    }

    toggleTimelinePlay() {
      const playing = this.timeline.togglePlay();
      if (this.getBackdropConnected()) {
        this.send({ type: playing ? "TL_PLAY" : "TL_PAUSE" });
      }
      this.updateTimelinePlayheadUI();
    }

    bindStaticControls() {
      // Preset selector
      document.getElementById("ms-preset-select")?.addEventListener("change", (ev) => {
        this.mappingState = M().createDefaultMappingState(ev.target.value);
        this.pushMappingToBackdrop(true);
        this.renderAll();
      });

      // Output resolution selector
      document.getElementById("ms-output-res")?.addEventListener("change", (ev) => {
        const [w, h] = ev.target.value.split("x").map(Number);
        this.mappingState.output.width = w || 1280;
        this.mappingState.output.height = h || 720;
        this.mappingState.output.aspectRatio = `${this.mappingState.output.width}:${this.mappingState.output.height}`;
        this.compositor?.setOutputSize(this.mappingState.output.width, this.mappingState.output.height);
        this.pushMappingToBackdrop(true);
        this.renderOverlay();
      });

      // Tool buttons
      document.querySelectorAll("[data-ms-tool]").forEach((btn) => {
        btn.addEventListener("click", () => this.setTool(btn.dataset.msTool));
      });

      // Guide / Mask / Mesh / Snap toggles
      const wireToggle = (id, key) => {
        document.getElementById(id)?.addEventListener("click", () => {
          this.mappingState.ui[key] = !this.mappingState.ui[key];
          this.pushMappingToBackdrop(true);
          this.syncTopbarUI();
          this.renderOverlay();
        });
      };
      wireToggle("ms-toggle-guides", "showGuides");
      wireToggle("ms-toggle-masks", "showMasks");
      wireToggle("ms-toggle-wire", "showMeshWire");
      wireToggle("ms-toggle-softmesh", "softMesh");
      wireToggle("ms-toggle-snap", "snapEnabled");

      // Preview mode pills
      document.querySelectorAll("[data-ms-preview]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.mappingState.ui.previewMode = btn.dataset.msPreview;
          this.pushMappingToBackdrop(true);
          this.syncTopbarUI();
          if (btn.dataset.msPreview === "test_grid") {
            this.send({ type: "TOGGLE_TEST_GRID", value: true });
          } else {
            this.send({ type: "TOGGLE_TEST_GRID", value: false });
          }
        });
      });

      document.getElementById("ms-proj-overlay-btn")?.addEventListener("click", () => {
        this.send({ type: "TOGGLE_CALIBRATION" });
      });

      // Import / Export / Reset
      document.getElementById("ms-export-btn")?.addEventListener("click", () => {
        const bundle = {
          mapping: this.mappingState,
          timeline: this.timeline.exportState()
        };
        const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `silenced_voices_mapping_v3.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      });

      const importInput = document.getElementById("ms-import-input");
      document.getElementById("ms-import-btn")?.addEventListener("click", () => importInput?.click());
      importInput?.addEventListener("change", (ev) => {
        const file = ev.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(String(reader.result || "{}"));
            if (parsed.mapping) {
              this.mappingState = M().sanitizeMappingState(parsed.mapping);
              this.pushMappingToBackdrop(true);
            } else if (parsed.groups) {
              this.mappingState = M().sanitizeMappingState(parsed);
              this.pushMappingToBackdrop(true);
            }
            if (parsed.timeline) {
              this.timeline.importState(parsed.timeline, true, true);
            }
            this.renderAll();
          } catch (_) {}
        };
        reader.readAsText(file);
        importInput.value = "";
      });

      document.getElementById("ms-reset-all-btn")?.addEventListener("click", () => {
        this.mappingState = M().createDefaultMappingState("stage_3object");
        this.pushMappingToBackdrop(true);
        this.renderAll();
      });

      // Master Timeline controls
      this.tlPlayBtn?.addEventListener("click", () => this.toggleTimelinePlay());
      document.getElementById("ms-tl-stop-btn")?.addEventListener("click", () => {
        this.timeline.stop();
        if (this.getBackdropConnected()) this.send({ type: "TL_STOP" });
        this.updateTimelinePlayheadUI();
      });
      this.tlLoopBtn?.addEventListener("click", () => {
        const next = !this.timeline.state.loop;
        this.timeline.setLoop(next);
        if (this.getBackdropConnected()) this.send({ type: "TL_SET_LOOP", loop: next });
        this.updateTimelinePlayheadUI();
      });
      this.tlRateSelect?.addEventListener("change", () => {
        const rate = Number(this.tlRateSelect.value) || 1;
        this.timeline.setRate(rate);
        if (this.getBackdropConnected()) this.send({ type: "TL_SET_RATE", rate });
      });
      this.tlDurationInput?.addEventListener("change", () => {
        const dur = Number(this.tlDurationInput.value) || 60;
        this.timeline.setDuration(dur);
        if (this.getBackdropConnected()) this.send({ type: "TL_SET_DURATION", duration: dur });
        this.renderTimeline();
      });
      document.getElementById("ms-tl-add-marker-btn")?.addEventListener("click", () => {
        this.timeline.addMarker(this.timeline.state.currentTime, "SYNC", "#38bdf8");
      });
      document.getElementById("ms-tl-add-trans-btn")?.addEventListener("click", () => {
        this.timeline.addGlobalTransition({
          kind: "pulse_sync",
          label: "Pulse Sync",
          startTime: this.timeline.state.currentTime,
          duration: 1.5,
          targets: ["all"]
        });
      });
      document.getElementById("ms-tl-add-clip-btn")?.addEventListener("click", () => {
        const { group } = this.getSelection();
        const gid = group?.id || "left";
        const defaultContent = {
          background: "atmospheric_particles",
          left: "brain_animation",
          center: "data_visualization",
          right: "energy_rings"
        }[gid];
        this.timeline.addClip(gid, {
          label: `New ${group?.shortLabel || gid}`,
          contentId: defaultContent,
          startTime: this.timeline.state.currentTime,
          duration: 12,
          color: group?.color || "#38bdf8"
        });
      });
      document.getElementById("ms-tl-reset-btn")?.addEventListener("click", () => {
        this.timeline.reset();
        if (this.getBackdropConnected()) this.send({ type: "TL_RESET" });
      });

      // Scrubbing on ruler
      this.tlRulerEl?.addEventListener("pointerdown", (ev) => {
        if (ev.target.closest(".ms-tl-marker")) return;
        const rect = this.tlRulerEl.getBoundingClientRect();
        const seekAt = (clientX) => {
          const u = M().clamp((clientX - rect.left) / Math.max(10, rect.width), 0, 1);
          const t = u * this.timeline.state.duration;
          this.timeline.seek(t, false);
          if (this.getBackdropConnected()) this.send({ type: "TL_SEEK", time: t });
          this.updateTimelinePlayheadUI();
        };
        this.tlDrag = { kind: "scrub", rect, seekAt };
        seekAt(ev.clientX);
      });
    }

    bindGlobalPointers() {
      window.addEventListener("pointermove", (ev) => {
        if (this.tlDrag) {
          this.handleTimelinePointerMove(ev);
          return;
        }
        if (this.dragging) {
          this.handleWorkspacePointerMove(ev);
        }
      });

      const end = () => {
        if (this.tlDrag) {
          const wasClip = this.tlDrag.kind === "clip_move" || this.tlDrag.kind === "clip_l" || this.tlDrag.kind === "clip_r" || this.tlDrag.kind === "tr_move";
          this.tlDrag = null;
          if (wasClip) {
            this.timeline.save();
            this.pushTimelineToBackdrop();
            this.renderTimeline();
          }
        }
        if (this.dragging) {
          this.dragging = null;
          this.snapPt = null;
          this.pushMappingToBackdrop(true);
          this.renderOverlay();
        }
      };
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
      window.addEventListener("resize", () => {
        if (this.isVisible) {
          this.renderOverlay();
          this.renderTimeline();
        }
      });
    }

    handleWorkspacePointerMove(ev) {
      const d = this.dragging;
      if (!d || !this.previewStage) return;
      const r = this.previewStage.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const nx = (ev.clientX - r.left) / r.width;
      const ny = (ev.clientY - r.top) / r.height;
      const aspect = this.getActiveAspect();
      const group = this.mappingState.groups[d.groupId];
      const surface = group?.subSurfaces?.find((s) => s.id === d.surfaceId);
      if (!group || !surface) return;

      if (d.kind === "move_group") {
        group.transform.x = M().clamp(d.startTfX + (nx - d.startNx), -1, 1);
        group.transform.y = M().clamp(d.startTfY + (ny - d.startNy), -1, 1);
      } else if (d.kind === "scale_group") {
        const curDist = Math.max(0.02, Math.hypot((nx - d.cx) * aspect, ny - d.cy));
        const ratio = curDist / Math.max(0.02, d.startDist);
        const sx = M().clamp((d.startScaleX ?? d.startScale ?? 1) * ratio, 0.1, 4);
        const sy = M().clamp((d.startScaleY ?? d.startScale ?? 1) * ratio, 0.1, 4);
        group.transform.scaleX = sx;
        group.transform.scaleY = sy;
        group.transform.scale = (sx + sy) * 0.5;
      } else if (d.kind === "scale_group_x") {
        const curDx = Math.max(0.015, Math.abs(nx - d.cx));
        const ratio = curDx / Math.max(0.015, d.startHalfW);
        const sx = M().clamp((d.startScaleX ?? 1) * ratio, 0.1, 4);
        group.transform.lockAspect = false;
        group.transform.scaleX = sx;
        group.transform.scale = (sx + (group.transform.scaleY ?? group.transform.scale ?? 1)) * 0.5;
      } else if (d.kind === "scale_group_y") {
        const curDy = Math.max(0.015, Math.abs(ny - d.cy));
        const ratio = curDy / Math.max(0.015, d.startHalfH);
        const sy = M().clamp((d.startScaleY ?? 1) * ratio, 0.1, 4);
        group.transform.lockAspect = false;
        group.transform.scaleY = sy;
        group.transform.scale = ((group.transform.scaleX ?? group.transform.scale ?? 1) + sy) * 0.5;
      } else if (d.kind === "rotate_group") {
        const curAng = Math.atan2(ny - d.cy, (nx - d.cx) * aspect);
        const degDelta = ((curAng - d.startAng) * 180) / Math.PI;
        let nextRot = d.startRot + degDelta;
        if (nextRot > 180) nextRot -= 360;
        if (nextRot < -180) nextRot += 360;
        group.transform.rotation = M().clamp(nextRot, -180, 180);
      } else if (d.kind === "move_surface") {
        surface.transform.x = M().clamp(d.startTfX + (nx - d.startNx), -1, 1);
        surface.transform.y = M().clamp(d.startTfY + (ny - d.startNy), -1, 1);
      } else if (d.kind === "content_pan") {
        group.content.fit.x = M().clamp(d.startFitX + (nx - d.startNx) * 1.6, -2, 2);
        group.content.fit.y = M().clamp(d.startFitY + (ny - d.startNy) * 1.6, -2, 2);
      } else if (d.kind === "vertex") {
        const eff = M().getEffectiveSurfaceGeometry(group, surface, aspect);
        const snap = ev.altKey
          ? { x: nx, y: ny, snapped: false }
          : M().findSnapPoint(this.mappingState, group.id, surface.id, nx, ny, 0.014, aspect);
        this.snapPt = snap.snapped ? { x: snap.x, y: snap.y } : null;
        const base = eff.unmapPt({ x: snap.x, y: snap.y });
        const prev = surface.mesh.vertices[d.idx];
        const nextX = M().clamp(base.x, -0.4, 1.4);
        const nextY = M().clamp(base.y, -0.4, 1.4);
        if (this.mappingState.ui.softMesh !== false && prev) {
          M().moveMeshVertexProportional(surface.mesh, d.idx, nextX - prev.x, nextY - prev.y);
        } else {
          surface.mesh.vertices[d.idx] = { x: nextX, y: nextY };
        }
        surface.corners = M().getMeshOuterCorners(surface.mesh);
        if (surface.maskAutoSync !== false) {
          surface.mask = M().buildContourMaskFromMesh(surface.mesh, 0);
        }
      } else if (d.kind === "corner") {
        const eff = M().getEffectiveSurfaceGeometry(group, surface, aspect);
        const snap = ev.altKey
          ? { x: nx, y: ny, snapped: false }
          : M().findSnapPoint(this.mappingState, group.id, surface.id, nx, ny, 0.014, aspect);
        this.snapPt = snap.snapped ? { x: snap.x, y: snap.y } : null;
        const base = eff.unmapPt({ x: snap.x, y: snap.y });
        surface.corners[d.idx] = {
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
      } else if (d.kind === "edge_mid") {
        const eff = M().getEffectiveSurfaceGeometry(group, surface, aspect);
        const dx = nx - d.startNx;
        const dy = ny - d.startNy;
        for (const ci of d.pair) {
          const movedScreen = { x: d.startScreenCorners[ci].x + dx, y: d.startScreenCorners[ci].y + dy };
          const base = eff.unmapPt(movedScreen);
          surface.corners[ci] = { x: M().clamp(base.x, -0.4, 1.4), y: M().clamp(base.y, -0.4, 1.4) };
        }
        if (surface.geometryType === "mesh") {
          surface.mesh = M().deformMeshFromCorners(surface.mesh, surface.corners);
        }
        if (surface.maskAutoSync !== false) {
          surface.mask = surface.geometryType === "mesh"
            ? M().buildContourMaskFromMesh(surface.mesh, 0)
            : M().clonePts(surface.corners);
        }
      } else if (d.kind === "mask") {
        const eff = M().getEffectiveSurfaceGeometry(group, surface, aspect);
        surface.maskAutoSync = false;
        const base = eff.unmapPt({ x: nx, y: ny });
        surface.mask[d.idx] = {
          x: M().clamp(base.x, -0.4, 1.4),
          y: M().clamp(base.y, -0.4, 1.4)
        };
      }

      this.pushMappingToBackdrop(false);
      this.renderOverlay();
      this.updateHintReadout(nx, ny);
    }

    handleTimelinePointerMove(ev) {
      const d = this.tlDrag;
      if (!d) return;
      if (d.kind === "scrub") {
        d.seekAt(ev.clientX);
        return;
      }
      const dur = this.timeline.state.duration;
      const dt = ((ev.clientX - d.startX) / Math.max(10, d.trackW)) * dur;
      if (d.kind === "clip_move") {
        this.timeline.updateClip(d.clipId, { startTime: Math.max(0, Math.min(dur - d.startDur, d.startTime + dt)) }, false);
      } else if (d.kind === "clip_l") {
        const newStart = Math.max(0, Math.min(d.startTime + d.startDur - 0.5, d.startTime + dt));
        const newDur = d.startDur - (newStart - d.startTime);
        this.timeline.updateClip(d.clipId, { startTime: newStart, duration: newDur }, false);
      } else if (d.kind === "clip_r") {
        const newDur = Math.max(0.5, Math.min(dur - d.startTime, d.startDur + dt));
        this.timeline.updateClip(d.clipId, { duration: newDur }, false);
      } else if (d.kind === "tr_move") {
        this.timeline.updateGlobalTransition(d.trId, { startTime: Math.max(0, Math.min(dur - d.startDur, d.startTime + dt)) }, false);
      }
      this.renderTimelineTracksOnly();
    }

    updateHintReadout(nx, ny) {
      if (!this.statusHintEl) return;
      const { group, surface } = this.getSelection();
      if (!group || !surface) return;
      const isGrpScope = this.mappingState.ui.selectionScope === "group";
      const scopeTag = isGrpScope ? "WHOLE OBJECT" : surface.label;
      const ptTxt = Number.isFinite(nx) ? ` · Cursor ${(nx * 100).toFixed(1)}%, ${(ny * 100).toFixed(1)}%` : "";
      this.statusHintEl.textContent = `${group.shortLabel} › ${scopeTag} · Tool: ${this.mappingState.ui.tool.toUpperCase()}${ptTxt}`;
    }

    syncTopbarUI() {
      const ui = this.mappingState.ui;
      const presetSel = document.getElementById("ms-preset-select");
      if (presetSel) presetSel.value = this.mappingState.preset || "stage_3object";
      const resSel = document.getElementById("ms-output-res");
      if (resSel) resSel.value = `${this.mappingState.output.width}x${this.mappingState.output.height}`;

      document.querySelectorAll("[data-ms-tool]").forEach((b) => {
        b.classList.toggle("active", b.dataset.msTool === ui.tool);
      });
      document.querySelectorAll("[data-ms-preview]").forEach((b) => {
        b.classList.toggle("active", b.dataset.msPreview === ui.previewMode);
      });

      const setTog = (id, flag, label) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.toggle("active", Boolean(flag));
        el.textContent = label;
      };
      setTog("ms-toggle-guides", ui.showGuides, `Guides: ${ui.showGuides ? "ON" : "OFF"}`);
      setTog("ms-toggle-masks", ui.showMasks, `Masks: ${ui.showMasks ? "ON" : "OFF"}`);
      setTog("ms-toggle-wire", ui.showMeshWire, `Mesh: ${ui.showMeshWire ? "ON" : "OFF"}`);
      setTog("ms-toggle-softmesh", ui.softMesh !== false, `Soft: ${ui.softMesh !== false ? "ON" : "OFF"}`);
      setTog("ms-toggle-snap", ui.snapEnabled, `Snap: ${ui.snapEnabled ? "ON" : "OFF"}`);

      if (this.syncBadgeEl) {
        const conn = this.getBackdropConnected();
        this.syncBadgeEl.textContent = conn ? "SYNC: PROJECTOR LIVE" : "LOCAL PREVIEW";
        this.syncBadgeEl.classList.toggle("live", conn);
      }
      this.updateHintReadout();
    }

    renderAll() {
      this.syncTopbarUI();
      this.renderObjectsTree();
      this.renderOverlay();
      this.renderProperties();
      this.renderTimeline();
    }

    // -------------------------------------------------------------------------
    // LEFT PANEL: MAPPING OBJECTS TREE
    // -------------------------------------------------------------------------
    renderObjectsTree() {
      if (!this.objectsTreeEl) return;
      this.objectsTreeEl.innerHTML = "";
      const { group: selGrp, surface: selSurf } = this.getSelection();

      for (const gid of this.mappingState.groupOrder) {
        const grp = this.mappingState.groups[gid];
        if (!grp) continue;
        const isGrpSel = selGrp?.id === gid;
        const isWholeSel = isGrpSel && this.mappingState.ui.selectionScope === "group";

        const card = document.createElement("div");
        card.className = "ms-obj-group" + (isGrpSel ? " selected" : "") + (isWholeSel ? " whole" : "") + (!grp.enabled ? " disabled" : "");

        const head = document.createElement("div");
        head.className = "ms-obj-head";
        head.title = "คลิกเพื่อเลือกทั้งแผ่น/ทั้งกลุ่ม (Whole Object)";
        head.innerHTML = `
          <span class="ms-obj-swatch" style="background:${grp.color}"></span>
          <span class="ms-obj-title">${escHtml(grp.shortLabel)}</span>
          ${isWholeSel ? `<span class="ms-scope-badge">ALL</span>` : `<span class="ms-obj-meta">${grp.subSurfaces.length}</span>`}
          <button type="button" class="ms-icon-btn" data-act="reset" title="Reset ${escHtml(grp.shortLabel)} to default">↺</button>
          <button type="button" class="ms-icon-btn${grp.visible ? " on" : ""}" data-act="vis" title="Toggle Visibility">${grp.visible ? "●" : "○"}</button>
          <button type="button" class="ms-icon-btn${grp.enabled ? " on" : ""}" data-act="en" title="Enable / Disable">${grp.enabled ? "ON" : "OFF"}</button>
          <button type="button" class="ms-icon-btn${grp.locked ? " lock" : ""}" data-act="lock" title="Lock Geometry">${grp.locked ? "L" : "U"}</button>
        `;
        head.addEventListener("click", (ev) => {
          const btn = ev.target.closest("button");
          if (btn) {
            ev.stopPropagation();
            const act = btn.dataset.act;
            if (act === "reset") {
              M().resetGroupAll(grp);
              this.pushMappingToBackdrop(true);
              this.renderAll();
              return;
            }
            if (act === "vis") grp.visible = !grp.visible;
            else if (act === "en") grp.enabled = !grp.enabled;
            else if (act === "lock") grp.locked = !grp.locked;
            this.pushMappingToBackdrop(true);
            this.renderObjectsTree();
            this.renderOverlay();
            return;
          }
          this.selectGroup(gid);
        });
        card.appendChild(head);

        // Sub-surfaces list
        const subWrap = document.createElement("div");
        subWrap.className = "ms-sub-list";
        for (const surf of grp.subSurfaces) {
          const sRow = document.createElement("div");
          const isSSel = isGrpSel && !isWholeSel && selSurf?.id === surf.id;
          sRow.className = "ms-sub-row" + (isSSel ? " active" : "") + (isWholeSel ? " group-hl" : "") + (!surf.enabled ? " disabled" : "");
          const badge = surf.geometryType === "mesh" ? `M ${surf.mesh.cols}×${surf.mesh.rows}` : "PLANE";
          sRow.innerHTML = `
            <span class="ms-sub-name">${escHtml(surf.label)}</span>
            <span class="ms-sub-badge">${badge}</span>
            <button type="button" class="ms-icon-btn mini" data-sact="reset" title="Reset ${escHtml(surf.label)} only">↺</button>
            <button type="button" class="ms-icon-btn mini${surf.visible && surf.enabled ? " on" : ""}" data-sact="vis" title="Toggle Surface">${surf.visible && surf.enabled ? "●" : "○"}</button>
          `;
          sRow.addEventListener("click", (ev) => {
            const btn = ev.target.closest("button");
            if (btn) {
              ev.stopPropagation();
              if (btn.dataset.sact === "reset") {
                M().resetSurfaceAll(grp, surf.id);
                this.pushMappingToBackdrop(true);
                this.renderAll();
                return;
              }
              surf.visible = !surf.visible;
              this.pushMappingToBackdrop(true);
              this.renderObjectsTree();
              this.renderOverlay();
              return;
            }
            this.selectGroup(gid, surf.id);
          });
          subWrap.appendChild(sRow);
        }
        card.appendChild(subWrap);
        this.objectsTreeEl.appendChild(card);
      }
    }

    // -------------------------------------------------------------------------
    // CENTER PANEL: INTERACTIVE MAPPING OVERLAY
    // -------------------------------------------------------------------------
    renderOverlay() {
      if (!this.overlaySvg || !this.handlesLayer || !this.previewStage) return;
      this.handlesLayer.innerHTML = "";

      const ui = this.mappingState.ui;
      const r = this.previewStage.getBoundingClientRect();
      const w = r.width || 640;
      const h = r.height || 360;
      const aspect = this.getActiveAspect();
      const { group: selGrp, surface: selSurf } = this.getSelection();

      this.overlaySvg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      let svg = "";

      const isGrpScope = ui.selectionScope === "group";
      if (ui.showGuides) {
        for (const gid of this.mappingState.groupOrder) {
          const grp = this.mappingState.groups[gid];
          if (!grp) continue;
          for (const surf of grp.subSurfaces) {
            const eff = M().getEffectiveSurfaceGeometry(grp, surf, aspect);
            const isSelGrp = selGrp?.id === gid;
            const isSelSurf = isSelGrp && (isGrpScope || selSurf?.id === surf.id);
            const outerPoly = eff.mesh ? M().getMeshOuterCorners(eff.mesh) : eff.corners;
            const poly = surf.clipToMask && eff.maskScreen.length >= 3 ? eff.maskScreen : outerPoly;
            const ptsStr = poly.map((p) => `${(p.x * w).toFixed(1)},${(p.y * h).toFixed(1)}`).join(" ");
            const opStroke = !grp.enabled || !surf.enabled ? 0.2 : isSelSurf ? 0.96 : isSelGrp ? 0.65 : 0.35;
            const opFill = !grp.enabled || !surf.enabled ? 0.01 : isSelSurf ? 0.09 : 0.02;

            svg += `<polygon data-sg="${gid}" data-ss="${surf.id}" points="${ptsStr}" fill="${grp.color}" fill-opacity="${opFill}" stroke="${grp.color}" stroke-opacity="${opStroke}" stroke-width="${isSelSurf ? 2 : 1.1}" stroke-dasharray="${isSelSurf ? "" : "5 4"}" style="pointer-events:auto;cursor:${ui.tool === "content" ? "grab" : ui.tool === "select" || isGrpScope ? "move" : "pointer"};" />`;

            // Mesh wireframe lines
            if (ui.showMeshWire && eff.mesh?.vertices?.length && (isSelGrp || gid !== "background")) {
              const cols = eff.mesh.cols;
              const rows = eff.mesh.rows;
              const stride = cols + 1;
              const verts = eff.mesh.vertices;
              const wireAlpha = isSelSurf ? 0.55 : 0.16;
              for (let row = 0; row <= rows; row++) {
                let d = "";
                for (let col = 0; col <= cols; col++) {
                  const p = verts[row * stride + col];
                  d += `${col === 0 ? "M" : "L"}${(p.x * w).toFixed(1)},${(p.y * h).toFixed(1)} `;
                }
                svg += `<path d="${d}" fill="none" stroke="${grp.color}" stroke-opacity="${wireAlpha}" stroke-width="0.9" style="pointer-events:none;" />`;
              }
              for (let col = 0; col <= cols; col++) {
                let d = "";
                for (let row = 0; row <= rows; row++) {
                  const p = verts[row * stride + col];
                  d += `${row === 0 ? "M" : "L"}${(p.x * w).toFixed(1)},${(p.y * h).toFixed(1)} `;
                }
                svg += `<path d="${d}" fill="none" stroke="${grp.color}" stroke-opacity="${wireAlpha}" stroke-width="0.9" style="pointer-events:none;" />`;
              }
            }

            // Custom Polygon Mask outline
            if (ui.showMasks && eff.maskScreen.length >= 3 && (isSelSurf || ui.tool === "mask")) {
              const mStr = eff.maskScreen.map((p) => `${(p.x * w).toFixed(1)},${(p.y * h).toFixed(1)}`).join(" ");
              svg += `<polygon points="${mStr}" fill="none" stroke="${isSelSurf && ui.tool === "mask" ? "#facc15" : "#fef08a"}" stroke-opacity="${isSelSurf && ui.tool === "mask" ? 0.95 : 0.4}" stroke-width="${isSelSurf && ui.tool === "mask" ? 2.2 : 1.1}" stroke-dasharray="4 3" style="pointer-events:none;" />`;
            }

            // Compact surface label (skip background when others exist)
            if (gid !== "background" || isSelSurf) {
              const cen = M().computePointsCentroid(poly);
              svg += `<text x="${(cen.x * w).toFixed(1)}" y="${(cen.y * h).toFixed(1)}" fill="${grp.color}" fill-opacity="${isSelSurf ? 0.98 : 0.58}" font-size="10" font-family="JetBrains Mono, monospace" font-weight="700" text-anchor="middle" dominant-baseline="middle" style="pointer-events:none;paint-order:stroke;stroke:#000;stroke-width:3px;">${escHtml(surf.label)}</text>`;
            }
          }
        }
      }

      // Whole-Object bounding box when selectionScope === 'group'
      let grpBounds = null;
      if (ui.showGuides && isGrpScope && selGrp) {
        grpBounds = M().getGroupContentBounds(selGrp, aspect);
        const bx = grpBounds.minX * w;
        const by = grpBounds.minY * h;
        const bw = grpBounds.w * w;
        const bh = grpBounds.h * h;
        const rx = bx + bw * 0.5;
        const ry = Math.max(20, by - 22);
        const labelY = Math.min(h - 10, by + bh + 13);
        svg += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="none" stroke="#ffffff" stroke-opacity="0.92" stroke-width="1.5" stroke-dasharray="6 4" style="pointer-events:none;" />`;
        svg += `<line x1="${rx.toFixed(1)}" y1="${by.toFixed(1)}" x2="${rx.toFixed(1)}" y2="${ry.toFixed(1)}" stroke="#ffffff" stroke-opacity="0.8" stroke-width="1.2" style="pointer-events:none;" />`;
        svg += `<text x="${rx.toFixed(1)}" y="${labelY.toFixed(1)}" fill="${selGrp.color}" font-size="10" font-family="JetBrains Mono, monospace" font-weight="700" text-anchor="middle" style="pointer-events:none;paint-order:stroke;stroke:#000;stroke-width:3px;">${escHtml(selGrp.shortLabel)} (WHOLE)</text>`;
      }

      if (this.snapPt) {
        svg += `<circle cx="${(this.snapPt.x * w).toFixed(1)}" cy="${(this.snapPt.y * h).toFixed(1)}" r="10" fill="none" stroke="#ffffff" stroke-width="2" stroke-dasharray="3 2" />`;
      }

      this.overlaySvg.innerHTML = svg;

      // Bind polygon selection & drag-to-move
      this.overlaySvg.querySelectorAll("polygon[data-sg]").forEach((polyEl) => {
        polyEl.addEventListener("pointerdown", (ev) => {
          const gid = polyEl.getAttribute("data-sg");
          const sid = polyEl.getAttribute("data-ss");
          if (!gid || !sid) return;
          ev.preventDefault();
          ev.stopPropagation();

          const switched = gid !== this.mappingState.ui.selectedGroupId || sid !== this.mappingState.ui.selectedSurfaceId;
          const grp = this.mappingState.groups[gid];
          const surf = grp?.subSurfaces?.find((s) => s.id === sid);
          if (!grp || !surf) return;

          if (switched) {
            this.mappingState.ui.selectedGroupId = gid;
            this.mappingState.ui.selectedSurfaceId = sid;
            this.selectedPtIdx = 0;
            this.renderObjectsTree();
            this.renderProperties();
          }

          const rect = this.previewStage.getBoundingClientRect();
          const nx = (ev.clientX - rect.left) / Math.max(10, rect.width);
          const ny = (ev.clientY - rect.top) / Math.max(10, rect.height);

          if (this.mappingState.ui.tool === "content") {
            this.dragging = {
              kind: "content_pan",
              groupId: gid,
              surfaceId: sid,
              startNx: nx,
              startNy: ny,
              startFitX: grp.content.fit.x || 0,
              startFitY: grp.content.fit.y || 0
            };
          } else if (!grp.locked && !surf.locked && (this.mappingState.ui.tool === "select" || isGrpScope || this.mappingState.ui.tool === "corners")) {
            const moveWhole = !ev.altKey && (ev.shiftKey || isGrpScope || this.mappingState.ui.tool === "select");
            this.dragging = {
              kind: moveWhole ? "move_group" : "move_surface",
              groupId: gid,
              surfaceId: sid,
              startNx: nx,
              startNy: ny,
              startTfX: (moveWhole ? grp.transform.x : surf.transform.x) || 0,
              startTfY: (moveWhole ? grp.transform.y : surf.transform.y) || 0
            };
          }

          if (switched) this.renderOverlay();
        });

        // Double-click in Mask tool inserts a vertex on the closest mask edge!
        polyEl.addEventListener("dblclick", (ev) => {
          if (this.mappingState.ui.tool !== "mask") return;
          const gid = polyEl.getAttribute("data-sg");
          const sid = polyEl.getAttribute("data-ss");
          const grp = this.mappingState.groups[gid];
          const surf = grp?.subSurfaces?.find((s) => s.id === sid);
          if (!grp || !surf || surf.mask.length >= 24) return;
          ev.preventDefault();
          ev.stopPropagation();
          const rect = this.previewStage.getBoundingClientRect();
          const nx = (ev.clientX - rect.left) / Math.max(10, rect.width);
          const ny = (ev.clientY - rect.top) / Math.max(10, rect.height);
          const eff = M().getEffectiveSurfaceGeometry(grp, surf, aspect);
          const base = eff.unmapPt({ x: nx, y: ny });
          const edgeIdx = findClosestEdgeIndex(surf.mask, base.x, base.y);
          surf.maskAutoSync = false;
          surf.mask.splice(edgeIdx + 1, 0, { x: M().clamp(base.x, -0.4, 1.4), y: M().clamp(base.y, -0.4, 1.4) });
          this.selectedPtIdx = edgeIdx + 1;
          this.pushMappingToBackdrop(true);
          this.renderOverlay();
        });
      });

      if (!ui.showGuides || !selGrp || !selSurf || selGrp.locked || selSurf.locked) return;
      const eff = M().getEffectiveSurfaceGeometry(selGrp, selSurf, aspect);
      const tool = ui.tool;

      const addHandle = (x, y, label, cls, color, idx, onDown) => {
        const el = document.createElement("div");
        el.className = "ms-handle " + cls + (idx === this.selectedPtIdx ? " selected" : "");
        el.style.left = `${(x * 100).toFixed(2)}%`;
        el.style.top = `${(y * 100).toFixed(2)}%`;
        el.style.borderColor = color;
        el.style.color = color;
        el.textContent = label;
        el.addEventListener("pointerdown", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          this.selectedPtIdx = idx;
          onDown(ev);
          this.renderOverlay();
        });
        this.handlesLayer.appendChild(el);
      };

      if (isGrpScope && grpBounds) {
        // Whole-object 4 corner uniform-scale handles + 4 side stretch handles (X / Y) + top rotation handle
        const cx = grpBounds.minX + grpBounds.w * 0.5;
        const cy = grpBounds.minY + grpBounds.h * 0.5;
        const curScX = selGrp.transform.scaleX ?? selGrp.transform.scale ?? 1;
        const curScY = selGrp.transform.scaleY ?? selGrp.transform.scale ?? 1;
        const bboxCorners = [
          { x: grpBounds.minX, y: grpBounds.minY, lbl: "↖" },
          { x: grpBounds.maxX, y: grpBounds.minY, lbl: "↗" },
          { x: grpBounds.maxX, y: grpBounds.maxY, lbl: "↘" },
          { x: grpBounds.minX, y: grpBounds.maxY, lbl: "↙" }
        ];
        bboxCorners.forEach((c, idx) => {
          addHandle(c.x, c.y, c.lbl, "corner", "#ffffff", idx, () => {
            this.dragging = {
              kind: "scale_group",
              groupId: selGrp.id,
              surfaceId: selSurf.id,
              cx,
              cy,
              startDist: Math.max(0.02, Math.hypot((c.x - cx) * aspect, c.y - cy)),
              startScale: selGrp.transform.scale || 1,
              startScaleX: curScX,
              startScaleY: curScY
            };
          });
        });
        // 4 side midpoint handles for independent horizontal (Scale X) / vertical (Scale Y) resize
        const sideHandles = [
          { x: cx, y: grpBounds.minY, lbl: "↕", kind: "scale_group_y", idx: 5 },
          { x: grpBounds.maxX, y: cy, lbl: "↔", kind: "scale_group_x", idx: 6 },
          { x: cx, y: grpBounds.maxY, lbl: "↕", kind: "scale_group_y", idx: 7 },
          { x: grpBounds.minX, y: cy, lbl: "↔", kind: "scale_group_x", idx: 8 }
        ];
        sideHandles.forEach((sh) => {
          addHandle(sh.x, sh.y, sh.lbl, "edge", selGrp.color, sh.idx, () => {
            this.dragging = {
              kind: sh.kind,
              groupId: selGrp.id,
              surfaceId: selSurf.id,
              cx,
              cy,
              startHalfW: Math.max(0.015, grpBounds.w * 0.5),
              startHalfH: Math.max(0.015, grpBounds.h * 0.5),
              startScaleX: curScX,
              startScaleY: curScY
            };
          });
        });
        const rotY = Math.max(0.025, grpBounds.minY - 22 / Math.max(10, h));
        addHandle(cx, rotY, "↻", "corner", selGrp.color, 4, (ev) => {
          const rect = this.previewStage.getBoundingClientRect();
          const nx = (ev.clientX - rect.left) / Math.max(10, rect.width);
          const ny = (ev.clientY - rect.top) / Math.max(10, rect.height);
          this.dragging = {
            kind: "rotate_group",
            groupId: selGrp.id,
            surfaceId: selSurf.id,
            cx,
            cy,
            startAng: Math.atan2(ny - cy, (nx - cx) * aspect),
            startRot: selGrp.transform.rotation || 0
          };
        });
      } else if (tool === "mesh" && selSurf.geometryType === "mesh" && eff.mesh?.vertices?.length) {
        eff.mesh.vertices.forEach((p, i) => {
          const isCorner =
            i === 0 ||
            i === eff.mesh.cols ||
            i === eff.mesh.rows * (eff.mesh.cols + 1) ||
            i === eff.mesh.vertices.length - 1;
          addHandle(p.x, p.y, isCorner ? "◆" : "·", isCorner ? "corner" : "vertex", selGrp.color, i, () => {
            this.dragging = { kind: "vertex", groupId: selGrp.id, surfaceId: selSurf.id, idx: i };
          });
        });
      } else if (tool === "mask") {
        eff.maskScreen.forEach((p, i) => {
          addHandle(p.x, p.y, `${i + 1}`, "mask", "#facc15", i, () => {
            this.dragging = { kind: "mask", groupId: selGrp.id, surfaceId: selSurf.id, idx: i };
          });
        });
      } else if (tool === "corners") {
        const labels = ["TL", "TR", "BR", "BL"];
        eff.corners.forEach((p, i) => {
          addHandle(p.x, p.y, labels[i], "corner", selGrp.color, i, () => {
            this.dragging = { kind: "corner", groupId: selGrp.id, surfaceId: selSurf.id, idx: i };
          });
        });
        // Edge midpoint handles for quick side-adjust on tables/planes
        const pairs = [[0, 1], [1, 2], [2, 3], [3, 0]];
        const eLabels = ["T", "R", "B", "L"];
        pairs.forEach((pair, pi) => {
          const mx = (eff.corners[pair[0]].x + eff.corners[pair[1]].x) * 0.5;
          const my = (eff.corners[pair[0]].y + eff.corners[pair[1]].y) * 0.5;
          addHandle(mx, my, eLabels[pi], "edge", selGrp.color, 4 + pi, (ev) => {
            const rect = this.previewStage.getBoundingClientRect();
            this.dragging = {
              kind: "edge_mid",
              groupId: selGrp.id,
              surfaceId: selSurf.id,
              pair,
              startNx: (ev.clientX - rect.left) / Math.max(10, rect.width),
              startNy: (ev.clientY - rect.top) / Math.max(10, rect.height),
              startScreenCorners: M().clonePts(eff.corners)
            };
          });
        });
      }
    }

    // -------------------------------------------------------------------------
    // RIGHT PANEL: PROPERTIES INSPECTOR
    // -------------------------------------------------------------------------
    renderProperties() {
      if (!this.propsBodyEl) return;
      const { group, surface } = this.getSelection();
      if (!group || !surface) {
        this.propsBodyEl.innerHTML = `<div class="ms-empty">Select a mapping surface</div>`;
        return;
      }
      const isGrpScope = this.mappingState.ui.selectionScope === "group";
      if (this.propsTargetTag) {
        this.propsTargetTag.textContent = isGrpScope
          ? `${group.shortLabel} (ALL)`
          : `${group.shortLabel} › ${surface.label}`;
        this.propsTargetTag.style.color = group.color;
      }

      const activeTf = isGrpScope ? group.transform : surface.transform;
      const tfScX = activeTf.scaleX ?? activeTf.scale ?? 1;
      const tfScY = activeTf.scaleY ?? activeTf.scale ?? 1;
      const tfLock = activeTf.lockAspect !== false;
      const gFx = group.effects;
      const fit = group.content.fit;
      const fitMode = group.content.fitMode || "contain";
      const cScX = fit.scaleX ?? fit.scale ?? 1;
      const cScY = fit.scaleY ?? fit.scale ?? 1;
      const cLock = fit.lockAspect !== false;
      const isMesh = surface.geometryType === "mesh";
      const isBg = group.id === "background";
      const isExtra = surface.id.includes("_extra_");

      this.propsBodyEl.innerHTML = `
        <!-- Scope Switcher: Whole Object vs Individual Sub-Surface -->
        <div class="segmented" style="flex-shrink:0;">
          <button type="button" data-mp-scope="group" class="${isGrpScope ? "active" : ""}">ทั้งแผ่น (${escHtml(group.shortLabel)})</button>
          <button type="button" data-mp-scope="surface" class="${!isGrpScope ? "active" : ""}">รายด้าน (${escHtml(surface.label)})</button>
        </div>

        <!-- 1. Transform -->
        <div class="ms-prop-card">
          <div class="ms-prop-head"><span>${isGrpScope ? "Whole Object Transform" : "Surface Transform"}</span><button type="button" class="btn-xs" id="mp-reset-tf">Reset</button></div>
          <label class="ms-slider"><span>Position X</span><b>${(activeTf.x * 100).toFixed(0)}%</b><input id="mp-tx" type="range" min="-80" max="80" value="${Math.round(activeTf.x * 100)}" /></label>
          <label class="ms-slider"><span>Position Y</span><b>${(activeTf.y * 100).toFixed(0)}%</b><input id="mp-ty" type="range" min="-80" max="80" value="${Math.round(activeTf.y * 100)}" /></label>
          <div class="inline-row" style="margin:2px 0 3px;">
            <button type="button" class="btn-xs${tfLock ? " active" : ""}" id="mp-tf-lock" style="flex:1;">Lock Ratio: ${tfLock ? "ON" : "OFF"}</button>
          </div>
          <label class="ms-slider"><span>Scale X</span><b>${Math.round(tfScX * 100)}%</b><input id="mp-scx" type="range" min="15" max="250" value="${Math.round(tfScX * 100)}" /></label>
          <label class="ms-slider"><span>Scale Y</span><b>${Math.round(tfScY * 100)}%</b><input id="mp-scy" type="range" min="15" max="250" value="${Math.round(tfScY * 100)}" /></label>
          <label class="ms-slider"><span>Rotation</span><b>${Math.round(activeTf.rotation)}°</b><input id="mp-rot" type="range" min="-180" max="180" value="${Math.round(activeTf.rotation)}" /></label>
        </div>

        <!-- 2. Geometry & Mesh -->
        <div class="ms-prop-card">
          <div class="ms-prop-head"><span>Geometry · ${isGrpScope ? "All Faces" : escHtml(surface.label)}</span><button type="button" class="btn-xs" id="mp-reset-geo">Reset Shape</button></div>
          <div class="segmented" style="margin-bottom:5px;">
            <button type="button" data-mp-geotype="plane" class="${!isMesh ? "active" : ""}">2D / Perspective</button>
            <button type="button" data-mp-geotype="mesh" class="${isMesh ? "active" : ""}">Mesh Warp</button>
          </div>
          ${
            isMesh
              ? `<div class="ms-two-col">
                   <label class="ms-mini-num">Cols <input id="mp-mcols" type="number" min="2" max="10" value="${surface.mesh.cols}" /></label>
                   <label class="ms-mini-num">Rows <input id="mp-mrows" type="number" min="2" max="10" value="${surface.mesh.rows}" /></label>
                 </div>
                 <div class="inline-row" style="margin-top:4px;">
                   <button type="button" class="btn-xs" id="mp-mesh-rebuild" style="flex:1;">Rebuild Grid</button>
                   <button type="button" class="btn-xs" id="mp-mesh-smooth" style="flex:1;">Smooth</button>
                 </div>`
              : ""
          }
          ${
            group.subSurfaces.length > 1
              ? `<div class="ms-inline-sel" style="margin-top:5px;">
                   <span>UV Mapping</span>
                   <select id="mp-uv-layout" class="zone-select compact">
                     <option value="independent"${group.uvLayout === "independent" ? " selected" : ""}>Independent / Face</option>
                     <option value="continuous"${group.uvLayout === "continuous" ? " selected" : ""}>Continuous Group</option>
                   </select>
                 </div>`
              : ""
          }
          <label class="ms-slider" style="margin-top:4px;"><span>Surface Bright</span><b>${Math.round((surface.brightness ?? 1) * 100)}%</b><input id="mp-sbr" type="range" min="20" max="160" value="${Math.round((surface.brightness ?? 1) * 100)}" /></label>
          <label class="ms-slider"><span>Surface Opacity</span><b>${Math.round((surface.opacity ?? 1) * 100)}%</b><input id="mp-sop" type="range" min="0" max="100" value="${Math.round((surface.opacity ?? 1) * 100)}" /></label>
          <div class="inline-row" style="margin-top:4px;">
            <button type="button" class="btn-xs" id="mp-add-surf" style="flex:1;">+ Add Sub-Surface</button>
            ${isExtra ? `<button type="button" class="btn-xs btn-danger" id="mp-del-surf">Delete</button>` : ""}
          </div>
        </div>

        <!-- 3. Mask Settings -->
        <div class="ms-prop-card">
          <div class="ms-prop-head"><span>Mask (${surface.mask.length} pts)</span><button type="button" class="btn-xs" id="mp-reset-mask">Reset Mask</button></div>
          <div class="toggle-grid">
            <button type="button" class="btn-xs${surface.clipToMask ? " active" : ""}" id="mp-mask-clip">Clip: ${surface.clipToMask ? "ON" : "OFF"}</button>
            <button type="button" class="btn-xs${surface.invertMask ? " active" : ""}" id="mp-mask-inv">Invert: ${surface.invertMask ? "ON" : "OFF"}</button>
          </div>
          <label class="ms-slider"><span>Feather</span><b>${(surface.feather * 100).toFixed(1)}%</b><input id="mp-mask-feather" type="range" min="0" max="80" value="${Math.round((surface.feather || 0) * 1000)}" /></label>
          <div class="inline-row">
            <button type="button" class="btn-xs" id="mp-mask-add" style="flex:1;">+ Vertex</button>
            <button type="button" class="btn-xs" id="mp-mask-del" style="flex:1;">- Vertex</button>
            <button type="button" class="btn-xs" id="mp-mask-sync" style="flex:1;">Fit Shape</button>
          </div>
          <button type="button" class="btn-xs" id="mp-mask-fit-content" style="margin-top:4px;width:100%;" title="Shrink and center the visual asset inside the current mask polygon">Fit Asset to Mask</button>
        </div>

        <!-- 4. Visual Content -->
        <div class="ms-prop-card">
          <div class="ms-prop-head"><span>Visual Content</span><button type="button" class="btn-xs" id="mp-reset-content">Reset Content</button></div>
          <div class="segmented" style="margin-bottom:5px;">
            <button type="button" data-mp-cmode="timeline" class="${group.content.mode === "timeline" ? "active" : ""}">Master Timeline</button>
            <button type="button" data-mp-cmode="override" class="${group.content.mode === "override" ? "active" : ""}">Manual Override</button>
          </div>
          <div class="segmented" style="margin-bottom:5px;" title="How video/image fits inside the surface buffer">
            <button type="button" data-mp-fitmode="contain" class="${fitMode === "contain" ? "active" : ""}">Contain</button>
            <button type="button" data-mp-fitmode="stretch" class="${fitMode === "stretch" ? "active" : ""}">Stretch</button>
            <button type="button" data-mp-fitmode="cover" class="${fitMode === "cover" ? "active" : ""}">Cover</button>
          </div>
          <div class="ms-inline-sel">
            <span>Group</span>
            <select id="mp-group-content" class="zone-select compact">${contentOptionsHtml(group.content.contentId, false)}</select>
          </div>
          <div class="ms-inline-sel">
            <span>Surface</span>
            <select id="mp-surf-content" class="zone-select compact">${contentOptionsHtml(surface.contentOverride || "inherit", true)}</select>
          </div>
          <div class="inline-row" style="margin:2px 0 3px;">
            <button type="button" class="btn-xs${cLock ? " active" : ""}" id="mp-c-lock" style="flex:1;">Lock Ratio: ${cLock ? "ON" : "OFF"}</button>
          </div>
          <label class="ms-slider"><span>Scale X</span><b>${Math.round(cScX * 100)}%</b><input id="mp-cscx" type="range" min="15" max="300" value="${Math.round(cScX * 100)}" /></label>
          <label class="ms-slider"><span>Scale Y</span><b>${Math.round(cScY * 100)}%</b><input id="mp-cscy" type="range" min="15" max="300" value="${Math.round(cScY * 100)}" /></label>
          <div class="ms-two-col">
            <label class="ms-slider"><span>Pan X</span><b>${Math.round(fit.x * 100)}%</b><input id="mp-cx" type="range" min="-150" max="150" value="${Math.round(fit.x * 100)}" /></label>
            <label class="ms-slider"><span>Pan Y</span><b>${Math.round(fit.y * 100)}%</b><input id="mp-cy" type="range" min="-150" max="150" value="${Math.round(fit.y * 100)}" /></label>
          </div>
        </div>

        <!-- 5. Effects & Output -->
        <div class="ms-prop-card">
          <div class="ms-prop-head"><span>Effects &amp; Output</span><button type="button" class="btn-xs" id="mp-reset-fx">Reset Effects</button></div>
          <label class="ms-slider"><span>Opacity</span><b>${Math.round(gFx.opacity * 100)}%</b><input id="mp-op" type="range" min="0" max="100" value="${Math.round(gFx.opacity * 100)}" /></label>
          <label class="ms-slider"><span>Brightness</span><b>${Math.round(gFx.brightness * 100)}%</b><input id="mp-br" type="range" min="0" max="200" value="${Math.round(gFx.brightness * 100)}" /></label>
          <label class="ms-slider"><span>Contrast</span><b>${Math.round(gFx.contrast * 100)}%</b><input id="mp-ct" type="range" min="40" max="200" value="${Math.round(gFx.contrast * 100)}" /></label>
          <label class="ms-slider"><span>Glow / Vignette</span><b>${Math.round(gFx.glow * 100)}%</b><input id="mp-gl" type="range" min="0" max="100" value="${Math.round(gFx.glow * 100)}" /></label>
          <label class="ms-slider"><span>Glitch FX</span><b>${Math.round(gFx.glitch * 100)}%</b><input id="mp-gx" type="range" min="0" max="100" value="${Math.round(gFx.glitch * 100)}" /></label>
          <label class="ms-slider"><span>Speed</span><b>${gFx.speed.toFixed(2)}×</b><input id="mp-sp" type="range" min="20" max="300" value="${Math.round(gFx.speed * 100)}" /></label>
          <div class="ms-inline-sel">
            <span>Blend</span>
            <select id="mp-blend" class="zone-select compact">
              <option value="normal"${gFx.blendMode === "normal" ? " selected" : ""}>Normal</option>
              <option value="screen"${gFx.blendMode === "screen" ? " selected" : ""}>Screen / Add</option>
            </select>
          </div>
          ${
            isBg
              ? `<button type="button" class="btn-xs${gFx.punchOutObjects ? " active" : ""}" id="mp-punchout" style="margin-top:5px;">Punch-Out Foreground Objects: ${gFx.punchOutObjects ? "ON" : "OFF"}</button>`
              : ""
          }
        </div>

        <button type="button" class="btn-xs btn-danger" id="mp-reset-whole-obj" style="margin-top:2px;">↺ Reset ${escHtml(group.shortLabel)} Only</button>
      `;

      const bindRange = (id, fn) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener("input", () => {
          const val = Number(el.value);
          const lbl = el.parentElement?.querySelector("b");
          const txt = fn(val);
          if (lbl && txt !== undefined) lbl.textContent = txt;
          this.pushMappingToBackdrop(false);
          this.renderOverlay();
        });
        el.addEventListener("change", () => this.pushMappingToBackdrop(true));
      };

      // Scope switcher
      document.querySelectorAll("[data-mp-scope]").forEach((btn) => {
        btn.addEventListener("click", () => this.setSelectionScope(btn.dataset.mpScope));
      });

      // Transform (group or individual sub-surface based on active scope)
      bindRange("mp-tx", (v) => { activeTf.x = v / 100; return `${v}%`; });
      bindRange("mp-ty", (v) => { activeTf.y = v / 100; return `${v}%`; });
      document.getElementById("mp-tf-lock")?.addEventListener("click", () => {
        activeTf.lockAspect = activeTf.lockAspect === false;
        this.pushMappingToBackdrop(true);
        this.renderProperties();
      });
      bindRange("mp-scx", (v) => {
        const s = v / 100;
        activeTf.scaleX = s;
        if (activeTf.lockAspect !== false) {
          activeTf.scaleY = s;
          activeTf.scale = s;
          const peer = document.getElementById("mp-scy");
          if (peer) {
            peer.value = String(v);
            const pLbl = peer.parentElement?.querySelector("b");
            if (pLbl) pLbl.textContent = `${v}%`;
          }
        } else {
          activeTf.scale = (s + (activeTf.scaleY ?? 1)) * 0.5;
        }
        return `${v}%`;
      });
      bindRange("mp-scy", (v) => {
        const s = v / 100;
        activeTf.scaleY = s;
        if (activeTf.lockAspect !== false) {
          activeTf.scaleX = s;
          activeTf.scale = s;
          const peer = document.getElementById("mp-scx");
          if (peer) {
            peer.value = String(v);
            const pLbl = peer.parentElement?.querySelector("b");
            if (pLbl) pLbl.textContent = `${v}%`;
          }
        } else {
          activeTf.scale = ((activeTf.scaleX ?? 1) + s) * 0.5;
        }
        return `${v}%`;
      });
      bindRange("mp-rot", (v) => { activeTf.rotation = v; return `${v}°`; });
      document.getElementById("mp-reset-tf")?.addEventListener("click", () => {
        if (isGrpScope) M().resetGroupTransform(group);
        else M().resetSurfaceTransform(surface);
        this.pushMappingToBackdrop(true);
        this.renderAll();
      });

      // Geometry
      document.querySelectorAll("[data-mp-geotype]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const nextType = btn.dataset.mpGeotype;
          surface.geometryType = nextType;
          if (nextType === "mesh" && (!surface.mesh?.vertices?.length)) {
            surface.mesh = M().buildMeshFromCorners(surface.corners, 3, 3);
          } else if (nextType === "plane" && surface.mesh?.vertices?.length) {
            surface.corners = M().getMeshOuterCorners(surface.mesh);
          }
          if (nextType === "mesh" && this.mappingState.ui.tool === "corners") this.mappingState.ui.tool = "mesh";
          if (nextType === "plane" && this.mappingState.ui.tool === "mesh") this.mappingState.ui.tool = "corners";
          this.pushMappingToBackdrop(true);
          this.renderAll();
        });
      });
      document.getElementById("mp-mesh-rebuild")?.addEventListener("click", () => {
        const cols = M().clamp(Number(document.getElementById("mp-mcols")?.value) || 4, 2, 10);
        const rows = M().clamp(Number(document.getElementById("mp-mrows")?.value) || 4, 2, 10);
        surface.mesh = M().resampleMeshGrid(surface.mesh, cols, rows);
        this.selectedPtIdx = 0;
        this.pushMappingToBackdrop(true);
        this.renderAll();
      });
      document.getElementById("mp-mesh-smooth")?.addEventListener("click", () => {
        M().smoothMeshInterior(surface.mesh, 0.5);
        this.pushMappingToBackdrop(true);
        this.renderOverlay();
      });
      document.getElementById("mp-reset-geo")?.addEventListener("click", () => {
        if (isGrpScope) M().resetGroupGeometry(group);
        else M().resetSurfaceGeometry(group, surface.id);
        this.pushMappingToBackdrop(true);
        this.renderAll();
      });
      document.getElementById("mp-uv-layout")?.addEventListener("change", (ev) => {
        group.uvLayout = ev.target.value;
        M().applyGroupContinuousUV(group);
        this.pushMappingToBackdrop(true);
      });
      bindRange("mp-sbr", (v) => { surface.brightness = v / 100; return `${v}%`; });
      bindRange("mp-sop", (v) => { surface.opacity = v / 100; return `${v}%`; });
      document.getElementById("mp-add-surf")?.addEventListener("click", () => {
        const added = M().addExtraSurfaceToGroup(group);
        if (added) this.mappingState.ui.selectedSurfaceId = added.id;
        this.pushMappingToBackdrop(true);
        this.renderAll();
      });
      document.getElementById("mp-del-surf")?.addEventListener("click", () => {
        group.subSurfaces = group.subSurfaces.filter((s) => s.id !== surface.id);
        this.mappingState.ui.selectedSurfaceId = group.subSurfaces[0]?.id || null;
        this.pushMappingToBackdrop(true);
        this.renderAll();
      });

      // Mask
      document.getElementById("mp-mask-clip")?.addEventListener("click", () => {
        surface.clipToMask = !surface.clipToMask;
        this.pushMappingToBackdrop(true);
        this.renderProperties();
      });
      document.getElementById("mp-mask-inv")?.addEventListener("click", () => {
        surface.invertMask = !surface.invertMask;
        this.pushMappingToBackdrop(true);
        this.renderProperties();
      });
      bindRange("mp-mask-feather", (v) => { surface.feather = v / 1000; return `${(v / 10).toFixed(1)}%`; });
      document.getElementById("mp-mask-add")?.addEventListener("click", () => {
        if (surface.mask.length >= 24) return;
        const idx = this.selectedPtIdx % surface.mask.length;
        const a = surface.mask[idx];
        const b = surface.mask[(idx + 1) % surface.mask.length];
        surface.maskAutoSync = false;
        surface.mask.splice(idx + 1, 0, { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 });
        this.mappingState.ui.tool = "mask";
        this.selectedPtIdx = idx + 1;
        this.pushMappingToBackdrop(true);
        this.renderAll();
      });
      document.getElementById("mp-mask-del")?.addEventListener("click", () => {
        if (surface.mask.length <= 3) return;
        const idx = this.selectedPtIdx % surface.mask.length;
        surface.maskAutoSync = false;
        surface.mask.splice(idx, 1);
        this.selectedPtIdx = Math.min(idx, surface.mask.length - 1);
        this.pushMappingToBackdrop(true);
        this.renderAll();
      });
      document.getElementById("mp-mask-sync")?.addEventListener("click", () => {
        surface.maskAutoSync = true;
        surface.mask = surface.geometryType === "mesh"
          ? M().buildContourMaskFromMesh(surface.mesh, 0)
          : M().clonePts(surface.corners);
        this.pushMappingToBackdrop(true);
        this.renderAll();
      });
      document.getElementById("mp-mask-fit-content")?.addEventListener("click", () => {
        M().fitContentToMask(group, surface, this.getActiveAspect());
        this.pushMappingToBackdrop(true);
        this.renderAll();
      });
      document.getElementById("mp-reset-mask")?.addEventListener("click", () => {
        if (isGrpScope) M().resetGroupMasks(group);
        else M().resetSurfaceMask(group, surface.id);
        this.pushMappingToBackdrop(true);
        this.renderAll();
      });
      document.getElementById("mp-reset-content")?.addEventListener("click", () => {
        if (isGrpScope) M().resetGroupContent(group);
        else M().resetSurfaceContent(surface);
        this.pushMappingToBackdrop(true);
        this.renderAll();
      });
      document.getElementById("mp-reset-fx")?.addEventListener("click", () => {
        M().resetGroupEffects(group);
        this.pushMappingToBackdrop(true);
        this.renderAll();
      });
      document.getElementById("mp-reset-whole-obj")?.addEventListener("click", () => {
        M().resetGroupAll(group);
        this.pushMappingToBackdrop(true);
        this.renderAll();
      });

      // Content
      document.querySelectorAll("[data-mp-cmode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          group.content.mode = btn.dataset.mpCmode;
          this.pushMappingToBackdrop(true);
          this.renderProperties();
        });
      });
      document.querySelectorAll("[data-mp-fitmode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          group.content.fitMode = btn.dataset.mpFitmode;
          this.pushMappingToBackdrop(true);
          this.renderProperties();
        });
      });
      document.getElementById("mp-group-content")?.addEventListener("change", (ev) => {
        group.content.contentId = ev.target.value;
        group.content.mode = "override";
        this.pushMappingToBackdrop(true);
        this.renderProperties();
      });
      document.getElementById("mp-surf-content")?.addEventListener("change", (ev) => {
        surface.contentOverride = ev.target.value === "inherit" ? null : ev.target.value;
        this.pushMappingToBackdrop(true);
      });
      document.getElementById("mp-c-lock")?.addEventListener("click", () => {
        group.content.fit.lockAspect = group.content.fit.lockAspect === false;
        this.pushMappingToBackdrop(true);
        this.renderProperties();
      });
      bindRange("mp-cscx", (v) => {
        const s = v / 100;
        group.content.fit.scaleX = s;
        if (group.content.fit.lockAspect !== false) {
          group.content.fit.scaleY = s;
          group.content.fit.scale = s;
          const peer = document.getElementById("mp-cscy");
          if (peer) {
            peer.value = String(v);
            const pLbl = peer.parentElement?.querySelector("b");
            if (pLbl) pLbl.textContent = `${v}%`;
          }
        } else {
          group.content.fit.scale = (s + (group.content.fit.scaleY ?? 1)) * 0.5;
        }
        return `${v}%`;
      });
      bindRange("mp-cscy", (v) => {
        const s = v / 100;
        group.content.fit.scaleY = s;
        if (group.content.fit.lockAspect !== false) {
          group.content.fit.scaleX = s;
          group.content.fit.scale = s;
          const peer = document.getElementById("mp-cscx");
          if (peer) {
            peer.value = String(v);
            const pLbl = peer.parentElement?.querySelector("b");
            if (pLbl) pLbl.textContent = `${v}%`;
          }
        } else {
          group.content.fit.scale = ((group.content.fit.scaleX ?? 1) + s) * 0.5;
        }
        return `${v}%`;
      });
      bindRange("mp-cx", (v) => { group.content.fit.x = v / 100; return `${v}%`; });
      bindRange("mp-cy", (v) => { group.content.fit.y = v / 100; return `${v}%`; });

      // Effects
      bindRange("mp-op", (v) => { group.effects.opacity = v / 100; return `${v}%`; });
      bindRange("mp-br", (v) => { group.effects.brightness = v / 100; return `${v}%`; });
      bindRange("mp-ct", (v) => { group.effects.contrast = v / 100; return `${v}%`; });
      bindRange("mp-gl", (v) => { group.effects.glow = v / 100; return `${v}%`; });
      bindRange("mp-gx", (v) => { group.effects.glitch = v / 100; return `${v}%`; });
      bindRange("mp-sp", (v) => { group.effects.speed = v / 100; return `${(v / 100).toFixed(2)}×`; });
      document.getElementById("mp-blend")?.addEventListener("change", (ev) => {
        group.effects.blendMode = ev.target.value;
        this.pushMappingToBackdrop(true);
      });
      document.getElementById("mp-punchout")?.addEventListener("click", () => {
        group.effects.punchOutObjects = !group.effects.punchOutObjects;
        this.pushMappingToBackdrop(true);
        this.renderProperties();
      });
    }

    // -------------------------------------------------------------------------
    // BOTTOM PANEL: MASTER TIMELINE
    // -------------------------------------------------------------------------
    renderTimeline() {
      this.updateTimelinePlayheadUI();
      if (this.tlRateSelect) this.tlRateSelect.value = String(this.timeline.state.playbackRate);
      if (this.tlDurationInput && document.activeElement !== this.tlDurationInput) {
        this.tlDurationInput.value = String(Math.round(this.timeline.state.duration));
      }
      this.renderTimelineRuler();
      this.renderTimelineTracksOnly();
      this.renderTimelineEditorBar();
    }

    updateTimelinePlayheadUI() {
      const s = this.timeline.state;
      if (this.tlTimecodeEl) {
        this.tlTimecodeEl.textContent = `${T().formatTimecode(s.currentTime)} / ${T().formatTimecode(s.duration)}`;
      }
      if (this.tlPlayBtn) {
        this.tlPlayBtn.textContent = s.playing ? "Pause" : "Play";
        this.tlPlayBtn.classList.toggle("active", s.playing);
      }
      if (this.tlLoopBtn) {
        this.tlLoopBtn.classList.toggle("active", s.loop);
        this.tlLoopBtn.textContent = `Loop: ${s.loop ? "ON" : "OFF"}`;
      }
      if (this.tlPlayheadEl) {
        const pct = s.duration > 0 ? (s.currentTime / s.duration) * 100 : 0;
        this.tlPlayheadEl.style.left = `${M().clamp(pct, 0, 100).toFixed(3)}%`;
      }
    }

    renderTimelineRuler() {
      if (!this.tlRulerEl) return;
      const dur = this.timeline.state.duration;
      const step = dur <= 30 ? 5 : dur <= 120 ? 10 : 30;
      let html = "";
      for (let t = 0; t <= dur; t += step) {
        const pct = (t / dur) * 100;
        const align = pct <= 2 ? "translateX(0)" : pct >= 98 ? "translateX(-100%)" : "translateX(-50%)";
        html += `<span class="ms-tl-tick" style="left:${pct.toFixed(2)}%;transform:${align}">${t}s</span>`;
      }
      for (const mk of this.timeline.state.markers || []) {
        const pct = (mk.time / dur) * 100;
        const align = pct <= 4 ? "translateX(0)" : pct >= 96 ? "translateX(-100%)" : "translateX(-50%)";
        html += `<button type="button" class="ms-tl-marker" data-mk-id="${mk.id}" style="left:${pct.toFixed(2)}%;transform:${align};border-color:${mk.color};color:${mk.color}" title="Jump to ${mk.label} (${mk.time}s)">${escHtml(mk.label)}</button>`;
      }
      this.tlRulerEl.innerHTML = html;
      this.tlRulerEl.querySelectorAll("[data-mk-id]").forEach((btn) => {
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const mk = this.timeline.state.markers.find((m) => m.id === btn.dataset.mkId);
          if (!mk) return;
          this.timeline.seek(mk.time, false);
          if (this.getBackdropConnected()) this.send({ type: "TL_SEEK", time: mk.time });
          this.updateTimelinePlayheadUI();
        });
      });
    }

    renderTimelineTracksOnly() {
      if (!this.tlTracksEl) return;
      const s = this.timeline.state;
      const dur = s.duration;
      let html = "";

      // Track 0: Global Transitions
      html += `<div class="ms-tl-row"><div class="ms-tl-label" style="color:#c084fc"><span>Global FX</span><button type="button" class="ms-icon-btn mini" data-tl-reset="global" title="Reset Global FX track">↺</button></div><div class="ms-tl-lane" data-lane="global">`;
      for (const tr of s.globalTransitions || []) {
        const left = (tr.startTime / dur) * 100;
        const width = Math.max(1.5, (tr.duration / dur) * 100);
        const sel = s.selectedTransitionId === tr.id ? " selected" : "";
        html += `<div class="ms-tl-clip tr${sel}" data-tr-id="${tr.id}" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%;--clip-col:${tr.color}"><span>${escHtml(tr.label)}</span></div>`;
      }
      html += `</div></div>`;

      // Tracks 1..4: Background, Left, Center, Right
      for (const gid of T().TRACK_IDS) {
        const grp = this.mappingState.groups[gid];
        html += `<div class="ms-tl-row"><div class="ms-tl-label" style="color:${grp?.color || "#fff"}"><span>${escHtml(grp?.shortLabel || gid)}</span><button type="button" class="ms-icon-btn mini" data-tl-reset="${gid}" title="Reset ${escHtml(grp?.shortLabel || gid)} track">↺</button></div><div class="ms-tl-lane" data-lane="${gid}">`;
        for (const clip of s.tracks[gid] || []) {
          const left = (clip.startTime / dur) * 100;
          const width = Math.max(1.8, (clip.duration / dur) * 100);
          const sel = s.selectedClipId === clip.id ? " selected" : "";
          html += `<div class="ms-tl-clip${sel}" data-clip-id="${clip.id}" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%;--clip-col:${clip.color}">
            <div class="ms-clip-rz l" data-rz="l"></div>
            <span>${escHtml(clip.label)}</span>
            <div class="ms-clip-rz r" data-rz="r"></div>
          </div>`;
        }
        html += `</div></div>`;
      }

      this.tlTracksEl.innerHTML = html;

      // Per-track reset buttons
      this.tlTracksEl.querySelectorAll("[data-tl-reset]").forEach((btn) => {
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          this.timeline.resetTrack(btn.dataset.tlReset);
        });
      });

      // Bind clip interactions
      this.tlTracksEl.querySelectorAll("[data-clip-id]").forEach((el) => {
        const cid = el.dataset.clipId;
        el.addEventListener("pointerdown", (ev) => {
          ev.stopPropagation();
          const clip = this.timeline.findClip(cid);
          if (!clip) return;
          this.timeline.state.selectedClipId = cid;
          this.timeline.state.selectedTransitionId = null;
          const laneRect = el.parentElement.getBoundingClientRect();
          const rz = ev.target.dataset?.rz;
          this.tlDrag = {
            kind: rz === "l" ? "clip_l" : rz === "r" ? "clip_r" : "clip_move",
            clipId: cid,
            startX: ev.clientX,
            trackW: laneRect.width || 600,
            startTime: clip.startTime,
            startDur: clip.duration
          };
          this.renderTimelineEditorBar();
          this.renderTimelineTracksOnly();
        });
      });

      this.tlTracksEl.querySelectorAll("[data-tr-id]").forEach((el) => {
        const tid = el.dataset.trId;
        el.addEventListener("pointerdown", (ev) => {
          ev.stopPropagation();
          const tr = this.timeline.state.globalTransitions.find((t) => t.id === tid);
          if (!tr) return;
          this.timeline.state.selectedTransitionId = tid;
          this.timeline.state.selectedClipId = null;
          const laneRect = el.parentElement.getBoundingClientRect();
          this.tlDrag = {
            kind: "tr_move",
            trId: tid,
            startX: ev.clientX,
            trackW: laneRect.width || 600,
            startTime: tr.startTime,
            startDur: tr.duration
          };
          this.renderTimelineEditorBar();
          this.renderTimelineTracksOnly();
        });
      });

      // Double-click track lane to insert clip at timecode
      this.tlTracksEl.querySelectorAll(".ms-tl-lane").forEach((lane) => {
        lane.addEventListener("dblclick", (ev) => {
          const laneId = lane.dataset.lane;
          const r = lane.getBoundingClientRect();
          const u = M().clamp((ev.clientX - r.left) / Math.max(10, r.width), 0, 1);
          const t = u * this.timeline.state.duration;
          if (laneId === "global") {
            this.timeline.addGlobalTransition({ startTime: t, label: "Pulse Sync", kind: "pulse_sync", targets: ["all"] });
          } else {
            const grp = this.mappingState.groups[laneId];
            this.timeline.addClip(laneId, {
              startTime: t,
              duration: 10,
              label: `${grp?.shortLabel || laneId} Clip`,
              contentId: grp?.content?.contentId || "atmospheric_particles",
              color: grp?.color
            });
          }
        });
      });
    }

    renderTimelineEditorBar() {
      if (!this.tlEditorBarEl) return;
      const clip = this.timeline.findClip(this.timeline.state.selectedClipId);
      if (clip) {
        this.tlEditorBarEl.innerHTML = `
          <span class="meta-tag" style="color:${clip.color}">CLIP</span>
          <input id="tle-label" class="ms-mini-in" value="${escHtml(clip.label)}" />
          <select id="tle-content" class="zone-select compact" style="max-width:190px;">${contentOptionsHtml(clip.contentId, false)}</select>
          <label class="ms-inline-num">Start <input id="tle-start" type="number" step="0.5" min="0" max="${this.timeline.state.duration}" value="${clip.startTime}" /></label>
          <label class="ms-inline-num">Dur <input id="tle-dur" type="number" step="0.5" min="0.5" max="${this.timeline.state.duration}" value="${clip.duration}" /></label>
          <label class="ms-inline-num">Speed <input id="tle-spd" type="number" step="0.1" min="0.2" max="3" value="${clip.speed}" /></label>
          <button type="button" class="btn-xs btn-danger" id="tle-del">Delete</button>
        `;
        document.getElementById("tle-label")?.addEventListener("change", (ev) => this.timeline.updateClip(clip.id, { label: ev.target.value }));
        document.getElementById("tle-content")?.addEventListener("change", (ev) => this.timeline.updateClip(clip.id, { contentId: ev.target.value }));
        document.getElementById("tle-start")?.addEventListener("change", (ev) => this.timeline.updateClip(clip.id, { startTime: Number(ev.target.value) }));
        document.getElementById("tle-dur")?.addEventListener("change", (ev) => this.timeline.updateClip(clip.id, { duration: Number(ev.target.value) }));
        document.getElementById("tle-spd")?.addEventListener("change", (ev) => this.timeline.updateClip(clip.id, { speed: Number(ev.target.value) }));
        document.getElementById("tle-del")?.addEventListener("click", () => this.timeline.deleteClip(clip.id));
        return;
      }

      const tr = this.timeline.state.globalTransitions.find((t) => t.id === this.timeline.state.selectedTransitionId);
      if (tr) {
        this.tlEditorBarEl.innerHTML = `
          <span class="meta-tag" style="color:${tr.color}">TRANSITION</span>
          <input id="tle-tr-label" class="ms-mini-in" value="${escHtml(tr.label)}" />
          <select id="tle-tr-kind" class="zone-select compact" style="max-width:140px;">
            <option value="fade_in"${tr.kind === "fade_in" ? " selected" : ""}>Fade In</option>
            <option value="dip_black"${tr.kind === "dip_black" ? " selected" : ""}>Dip to Black</option>
            <option value="pulse_sync"${tr.kind === "pulse_sync" ? " selected" : ""}>Pulse Sync</option>
            <option value="glitch_burst"${tr.kind === "glitch_burst" ? " selected" : ""}>Glitch Burst</option>
            <option value="flash_white"${tr.kind === "flash_white" ? " selected" : ""}>White Flash</option>
            <option value="crossfade"${tr.kind === "crossfade" ? " selected" : ""}>Crossfade</option>
          </select>
          <label class="ms-inline-num">At <input id="tle-tr-start" type="number" step="0.5" min="0" value="${tr.startTime}" /></label>
          <label class="ms-inline-num">Dur <input id="tle-tr-dur" type="number" step="0.2" min="0.2" value="${tr.duration}" /></label>
          <button type="button" class="btn-xs btn-danger" id="tle-tr-del">Delete</button>
        `;
        document.getElementById("tle-tr-label")?.addEventListener("change", (ev) => this.timeline.updateGlobalTransition(tr.id, { label: ev.target.value }));
        document.getElementById("tle-tr-kind")?.addEventListener("change", (ev) => this.timeline.updateGlobalTransition(tr.id, { kind: ev.target.value }));
        document.getElementById("tle-tr-start")?.addEventListener("change", (ev) => this.timeline.updateGlobalTransition(tr.id, { startTime: Number(ev.target.value) }));
        document.getElementById("tle-tr-dur")?.addEventListener("change", (ev) => this.timeline.updateGlobalTransition(tr.id, { duration: Number(ev.target.value) }));
        document.getElementById("tle-tr-del")?.addEventListener("click", () => this.timeline.deleteGlobalTransition(tr.id));
        return;
      }

      this.tlEditorBarEl.innerHTML = `<span class="meta-tag">Click a clip/transition to edit · Drag clip to delay · Drag edges to resize · Double-click any track to add</span>`;
    }

    // -------------------------------------------------------------------------
    // REAL-TIME SYNCHRONIZED PREVIEW LOOP
    // -------------------------------------------------------------------------
    startRenderLoop() {
      const tick = (nowMs) => {
        // When projector window is NOT connected, local preview drives the clock seamlessly.
        // When projector IS connected, receiveTimelineClock keeps exact 0-drift lock.
        if (!this.getBackdropConnected()) {
          this.timeline.advance(nowMs);
        }

        if (this.isVisible && this.compositor) {
          const tlEval = this.timeline.evaluateAt(this.timeline.state.currentTime);
          const cueState = this.getCueState();
          this.compositor.render({
            mappingState: this.mappingState,
            contentPool: this.contentPool,
            tlEval,
            masterDimmer: cueState.dimmer ?? 1.0,
            isBlackout: cueState.isBlackout && this.mappingState.ui.previewMode === "live",
            forceTestGrid: this.mappingState.ui.previewMode === "test_grid",
            tension: cueState.tension ?? 0.32,
            waterSafe: Boolean(cueState.waterSafe),
            actors: cueState.actors || [],
            previewMode: this.mappingState.ui.previewMode || "live"
          });
          this.updateTimelinePlayheadUI();
        }

        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }
  }

  global.SV_STUDIO_UI = {
    MappingStudioUI
  };
})(window);
