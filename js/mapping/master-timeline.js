/**
 * Silenced Voices — Master Timeline & Unified Synchronization Engine
 * Single authoritative playback clock shared by ALL mapping groups (Background,
 * Left Object, Center Object, Right Object) and Global Transitions.
 *
 * Guarantees zero drift: no layer owns its own playback timer.
 * Pausing or seeking updates every visual composition and video layer deterministically.
 */
(function (global) {
  const SCHEMA_VERSION = 1;
  const TRACK_IDS = ["background", "left", "center", "right"];

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
  }

  function makeId(prefix = "clip") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function createDefaultTimelineState() {
    return {
      schemaVersion: SCHEMA_VERSION,
      duration: 60.0,
      currentTime: 0.0,
      playing: true,
      loop: true,
      playbackRate: 1.0,
      selectedClipId: null,
      selectedTransitionId: null,
      markers: [
        { id: "mk_start", time: 0, label: "START", color: "#38bdf8" },
        { id: "mk_build", time: 15, label: "BUILD", color: "#4ade80" },
        { id: "mk_reveal", time: 30, label: "REVEAL", color: "#f59e0b" },
        { id: "mk_peak", time: 45, label: "PEAK", color: "#fb7185" }
      ],
      globalTransitions: [
        {
          id: "tr_open",
          label: "Fade In",
          kind: "fade_in", // 'fade_in' | 'dip_black' | 'glitch_burst' | 'pulse_sync' | 'flash_white' | 'crossfade'
          startTime: 0.0,
          duration: 1.8,
          targets: ["all"],
          intensity: 1.0,
          color: "#38bdf8"
        },
        {
          id: "tr_sync1",
          label: "Pulse Sync",
          kind: "pulse_sync",
          startTime: 15.0,
          duration: 1.4,
          targets: ["left", "center", "right"],
          intensity: 0.85,
          color: "#a855f7"
        },
        {
          id: "tr_mid",
          label: "Glitch Burst",
          kind: "glitch_burst",
          startTime: 30.0,
          duration: 1.6,
          targets: ["all"],
          intensity: 0.9,
          color: "#f43f5e"
        },
        {
          id: "tr_end",
          label: "Dip & Loop",
          kind: "dip_black",
          startTime: 57.5,
          duration: 2.5,
          targets: ["all"],
          intensity: 1.0,
          color: "#f59e0b"
        }
      ],
      tracks: {
        background: [
          {
            id: "bg_clip_1",
            groupId: "background",
            label: "BG Cue Video (Q00–Q12)",
            contentId: "cue_auto",
            startTime: 0.0,
            duration: 60.0,
            inFade: 0.5,
            outFade: 0.5,
            speed: 1.0,
            loop: true,
            opacity: 1.0,
            color: "#38bdf8"
          }
        ],
        left: [
          {
            id: "left_clip_1",
            groupId: "left",
            label: "Left Wing Video (Q00–Q12)",
            contentId: "cue_auto",
            startTime: 0.0,
            duration: 60.0,
            inFade: 0.5,
            outFade: 0.5,
            speed: 1.0,
            loop: true,
            opacity: 1.0,
            color: "#4ade80"
          }
        ],
        center: [
          {
            id: "center_clip_1",
            groupId: "center",
            label: "Platform / Table Video (Q00–Q12)",
            contentId: "cue_auto",
            startTime: 0.0,
            duration: 60.0,
            inFade: 0.5,
            outFade: 0.5,
            speed: 1.0,
            loop: true,
            opacity: 1.0,
            color: "#f59e0b"
          }
        ],
        right: [
          {
            id: "right_clip_1",
            groupId: "right",
            label: "Right Wing Video (Q00–Q12)",
            contentId: "cue_auto",
            startTime: 0.0,
            duration: 60.0,
            inFade: 0.5,
            outFade: 0.5,
            speed: 1.0,
            loop: true,
            opacity: 1.0,
            color: "#fb7185"
          }
        ]
      }
    };
  }

  function sanitizeClip(raw, groupId, duration) {
    if (!raw || typeof raw !== "object") return null;
    const durMax = Math.max(5, duration || 60);
    const startTime = clamp(Number(raw.startTime) || 0, 0, Math.max(0, durMax - 0.5));
    const clipDur = clamp(Number(raw.duration) || 10, 0.5, Math.max(0.5, durMax - startTime));
    const colors = {
      background: "#38bdf8",
      left: "#4ade80",
      center: "#f59e0b",
      right: "#fb7185"
    };
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : makeId(groupId),
      groupId,
      label: typeof raw.label === "string" && raw.label ? raw.label.slice(0, 36) : "Clip",
      contentId: typeof raw.contentId === "string" && raw.contentId ? raw.contentId : "transparent_none",
      startTime: Number(startTime.toFixed(2)),
      duration: Number(clipDur.toFixed(2)),
      inFade: clamp(Number(raw.inFade) || 0, 0, clipDur * 0.5),
      outFade: clamp(Number(raw.outFade) || 0, 0, clipDur * 0.5),
      speed: clamp(Number(raw.speed) || 1, 0.1, 4),
      loop: raw.loop !== false,
      opacity: clamp(raw.opacity !== undefined ? Number(raw.opacity) : 1, 0, 1),
      color: typeof raw.color === "string" ? raw.color : (colors[groupId] || "#38bdf8")
    };
  }

  function sanitizeTransition(raw, duration) {
    if (!raw || typeof raw !== "object") return null;
    const allowedKinds = ["fade_in", "dip_black", "glitch_burst", "pulse_sync", "flash_white", "crossfade"];
    const kind = allowedKinds.includes(raw.kind) ? raw.kind : "pulse_sync";
    const startTime = clamp(Number(raw.startTime) || 0, 0, Math.max(0, duration - 0.2));
    const trDur = clamp(Number(raw.duration) || 1.5, 0.2, Math.max(0.2, duration - startTime));
    const targets = Array.isArray(raw.targets) && raw.targets.length ? raw.targets : ["all"];
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : makeId("tr"),
      label: typeof raw.label === "string" && raw.label ? raw.label.slice(0, 28) : kind,
      kind,
      startTime: Number(startTime.toFixed(2)),
      duration: Number(trDur.toFixed(2)),
      targets,
      intensity: clamp(raw.intensity !== undefined ? Number(raw.intensity) : 0.9, 0.1, 1.5),
      color: typeof raw.color === "string" ? raw.color : "#a855f7"
    };
  }

  function sanitizeTimelineState(incoming) {
    const def = createDefaultTimelineState();
    if (!incoming || typeof incoming !== "object" || incoming.schemaVersion !== SCHEMA_VERSION) {
      return def;
    }
    const duration = clamp(Number(incoming.duration) || 60, 10, 600);
    const tracks = {};
    for (const tid of TRACK_IDS) {
      const list = Array.isArray(incoming.tracks?.[tid]) ? incoming.tracks[tid] : def.tracks[tid];
      tracks[tid] = list.map((c) => sanitizeClip(c, tid, duration)).filter(Boolean);
    }
    const markers = Array.isArray(incoming.markers)
      ? incoming.markers
          .map((m) => ({
            id: typeof m?.id === "string" ? m.id : makeId("mk"),
            time: Number(clamp(Number(m?.time) || 0, 0, duration).toFixed(2)),
            label: typeof m?.label === "string" && m.label ? m.label.slice(0, 16) : "SYNC",
            color: typeof m?.color === "string" ? m.color : "#38bdf8"
          }))
          .sort((a, b) => a.time - b.time)
      : def.markers;

    const globalTransitions = Array.isArray(incoming.globalTransitions)
      ? incoming.globalTransitions.map((t) => sanitizeTransition(t, duration)).filter(Boolean)
      : def.globalTransitions;

    return {
      schemaVersion: SCHEMA_VERSION,
      duration,
      currentTime: clamp(Number(incoming.currentTime) || 0, 0, duration),
      playing: typeof incoming.playing === "boolean" ? incoming.playing : true,
      loop: incoming.loop !== false,
      playbackRate: clamp(Number(incoming.playbackRate) || 1, 0.25, 2.0),
      selectedClipId: typeof incoming.selectedClipId === "string" ? incoming.selectedClipId : null,
      selectedTransitionId: typeof incoming.selectedTransitionId === "string" ? incoming.selectedTransitionId : null,
      markers,
      globalTransitions,
      tracks
    };
  }

  function computeEnvelope(localTime, duration, inFade, outFade) {
    let env = 1.0;
    if (inFade > 0.001 && localTime < inFade) {
      const u = clamp(localTime / inFade, 0, 1);
      env = Math.min(env, u * u * (3 - 2 * u));
    }
    const rem = duration - localTime;
    if (outFade > 0.001 && rem < outFade) {
      const u = clamp(rem / outFade, 0, 1);
      env = Math.min(env, u * u * (3 - 2 * u));
    }
    return clamp(env, 0, 1);
  }

  function targetIncludes(tr, groupId) {
    if (!tr || !Array.isArray(tr.targets)) return false;
    return tr.targets.includes("all") || tr.targets.includes(groupId);
  }

  /**
   * MasterTimeline — owns the single monotonic playback clock.
   * No mapping surface keeps its own timer.
   */
  class MasterTimeline {
    constructor(storageKey = "sv_master_timeline_v1", onChange = null) {
      this.storageKey = storageKey;
      this.onChange = typeof onChange === "function" ? onChange : () => {};
      this.state = this.load();
      this.lastTickMs = performance.now();
    }

    load() {
      try {
        const raw = localStorage.getItem(this.storageKey);
        if (!raw) return createDefaultTimelineState();
        return sanitizeTimelineState(JSON.parse(raw));
      } catch (_) {
        return createDefaultTimelineState();
      }
    }

    save() {
      try {
        localStorage.setItem(this.storageKey, JSON.stringify(this.state));
        return true;
      } catch (_) {
        return false;
      }
    }

    exportState() {
      return JSON.parse(JSON.stringify(this.state));
    }

    importState(incoming, persist = true, notify = false) {
      this.state = sanitizeTimelineState(incoming);
      this.lastTickMs = performance.now();
      if (persist) this.save();
      if (notify) this.onChange(this.exportState());
    }

    syncClockFromRemote(remoteTime, remotePlaying, remoteRate, remoteDuration) {
      if (Number.isFinite(remoteDuration) && remoteDuration >= 10) {
        this.state.duration = remoteDuration;
      }
      if (Number.isFinite(remoteRate)) {
        this.state.playbackRate = clamp(remoteRate, 0.25, 2.0);
      }
      if (typeof remotePlaying === "boolean") {
        this.state.playing = remotePlaying;
      }
      if (Number.isFinite(remoteTime)) {
        this.state.currentTime = clamp(remoteTime, 0, this.state.duration);
      }
      this.lastTickMs = performance.now();
    }

    advance(nowMs = performance.now()) {
      const dt = Math.max(0, Math.min(0.1, (nowMs - this.lastTickMs) / 1000));
      this.lastTickMs = nowMs;
      if (!this.state.playing) return this.state.currentTime;

      let t = this.state.currentTime + dt * (this.state.playbackRate || 1);
      if (t >= this.state.duration) {
        if (this.state.loop) {
          t = t % this.state.duration;
        } else {
          t = this.state.duration;
          this.state.playing = false;
          this.onChange(this.exportState());
        }
      }
      this.state.currentTime = t;
      return t;
    }

    play() {
      if (this.state.currentTime >= this.state.duration - 0.02) {
        this.state.currentTime = 0;
      }
      this.state.playing = true;
      this.lastTickMs = performance.now();
      this.save();
      this.onChange(this.exportState());
    }

    pause() {
      this.state.playing = false;
      this.lastTickMs = performance.now();
      this.save();
      this.onChange(this.exportState());
    }

    togglePlay() {
      if (this.state.playing) this.pause();
      else this.play();
      return this.state.playing;
    }

    stop() {
      this.state.playing = false;
      this.state.currentTime = 0;
      this.lastTickMs = performance.now();
      this.save();
      this.onChange(this.exportState());
    }

    seek(timeSec, notify = true) {
      this.state.currentTime = clamp(Number(timeSec) || 0, 0, this.state.duration);
      this.lastTickMs = performance.now();
      if (notify) this.onChange(this.exportState());
    }

    setDuration(durationSec) {
      const next = clamp(Number(durationSec) || 60, 10, 600);
      this.state.duration = next;
      if (this.state.currentTime > next) this.state.currentTime = next;
      this.save();
      this.onChange(this.exportState());
    }

    setLoop(loop) {
      this.state.loop = Boolean(loop);
      this.save();
      this.onChange(this.exportState());
    }

    setRate(rate) {
      this.state.playbackRate = clamp(Number(rate) || 1, 0.25, 2.0);
      this.save();
      this.onChange(this.exportState());
    }

    addClip(groupId, patch = {}) {
      if (!TRACK_IDS.includes(groupId)) return null;
      const clip = sanitizeClip(
        {
          id: makeId(groupId),
          groupId,
          label: patch.label || "New Clip",
          contentId: patch.contentId || "atmospheric_particles",
          startTime: patch.startTime !== undefined ? patch.startTime : this.state.currentTime,
          duration: patch.duration || Math.min(12, Math.max(2, this.state.duration - (patch.startTime ?? this.state.currentTime))),
          inFade: patch.inFade ?? 0.8,
          outFade: patch.outFade ?? 0.8,
          speed: patch.speed ?? 1.0,
          loop: patch.loop !== false,
          opacity: patch.opacity ?? 1.0,
          color: patch.color
        },
        groupId,
        this.state.duration
      );
      this.state.tracks[groupId].push(clip);
      this.state.selectedClipId = clip.id;
      this.state.selectedTransitionId = null;
      this.save();
      this.onChange(this.exportState());
      return clip;
    }

    updateClip(clipId, patch = {}, persist = true) {
      for (const tid of TRACK_IDS) {
        const idx = this.state.tracks[tid].findIndex((c) => c.id === clipId);
        if (idx >= 0) {
          const merged = sanitizeClip({ ...this.state.tracks[tid][idx], ...patch }, tid, this.state.duration);
          this.state.tracks[tid][idx] = merged;
          if (persist) {
            this.save();
            this.onChange(this.exportState());
          }
          return merged;
        }
      }
      return null;
    }

    deleteClip(clipId) {
      for (const tid of TRACK_IDS) {
        const idx = this.state.tracks[tid].findIndex((c) => c.id === clipId);
        if (idx >= 0) {
          this.state.tracks[tid].splice(idx, 1);
          if (this.state.selectedClipId === clipId) this.state.selectedClipId = null;
          this.save();
          this.onChange(this.exportState());
          return true;
        }
      }
      return false;
    }

    findClip(clipId) {
      if (!clipId) return null;
      for (const tid of TRACK_IDS) {
        const found = this.state.tracks[tid].find((c) => c.id === clipId);
        if (found) return found;
      }
      return null;
    }

    addMarker(timeSec, label = "SYNC", color = "#38bdf8") {
      const mk = {
        id: makeId("mk"),
        time: Number(clamp(Number(timeSec ?? this.state.currentTime) || 0, 0, this.state.duration).toFixed(2)),
        label: String(label || "SYNC").slice(0, 16),
        color
      };
      this.state.markers.push(mk);
      this.state.markers.sort((a, b) => a.time - b.time);
      this.save();
      this.onChange(this.exportState());
      return mk;
    }

    deleteMarker(markerId) {
      this.state.markers = this.state.markers.filter((m) => m.id !== markerId);
      this.save();
      this.onChange(this.exportState());
    }

    addGlobalTransition(patch = {}) {
      const tr = sanitizeTransition(
        {
          id: makeId("tr"),
          label: patch.label || "Pulse Sync",
          kind: patch.kind || "pulse_sync",
          startTime: patch.startTime !== undefined ? patch.startTime : this.state.currentTime,
          duration: patch.duration || 1.6,
          targets: patch.targets || ["all"],
          intensity: patch.intensity ?? 0.9,
          color: patch.color || "#a855f7"
        },
        this.state.duration
      );
      this.state.globalTransitions.push(tr);
      this.state.selectedTransitionId = tr.id;
      this.state.selectedClipId = null;
      this.save();
      this.onChange(this.exportState());
      return tr;
    }

    updateGlobalTransition(trId, patch = {}, persist = true) {
      const idx = this.state.globalTransitions.findIndex((t) => t.id === trId);
      if (idx < 0) return null;
      const merged = sanitizeTransition(
        { ...this.state.globalTransitions[idx], ...patch },
        this.state.duration
      );
      this.state.globalTransitions[idx] = merged;
      if (persist) {
        this.save();
        this.onChange(this.exportState());
      }
      return merged;
    }

    deleteGlobalTransition(trId) {
      this.state.globalTransitions = this.state.globalTransitions.filter((t) => t.id !== trId);
      if (this.state.selectedTransitionId === trId) this.state.selectedTransitionId = null;
      this.save();
      this.onChange(this.exportState());
    }

    resetTrack(trackId) {
      const def = createDefaultTimelineState();
      if (trackId === "global") {
        this.state.globalTransitions = def.globalTransitions;
        this.state.selectedTransitionId = null;
      } else if (TRACK_IDS.includes(trackId)) {
        this.state.tracks[trackId] = def.tracks[trackId] || [];
        if (this.state.selectedClipId && !this.findClip(this.state.selectedClipId)) {
          this.state.selectedClipId = null;
        }
      } else {
        return;
      }
      this.save();
      this.onChange(this.exportState());
    }

    reset() {
      this.state = createDefaultTimelineState();
      this.lastTickMs = performance.now();
      this.save();
      this.onChange(this.exportState());
    }

    /**
     * Pure deterministic evaluator: given any timeSec, returns exact active clips
     * and simultaneous global transition multipliers for every mapping group.
     */
    evaluateAt(timeSec = this.state.currentTime) {
      const t = clamp(timeSec, 0, this.state.duration);
      const groupFx = {};
      const activeClipsByGroup = {};

      for (const gid of TRACK_IDS) {
        const list = this.state.tracks[gid] || [];
        const active = [];
        for (const clip of list) {
          if (t >= clip.startTime && t <= clip.startTime + clip.duration) {
            const localTime = Math.max(0, t - clip.startTime);
            const env = computeEnvelope(localTime, clip.duration, clip.inFade, clip.outFade);
            active.push({
              clip,
              localTime,
              sampleTime: localTime * (clip.speed || 1),
              progress: clip.duration > 0 ? localTime / clip.duration : 0,
              envelope: env,
              weight: clamp(env * (clip.opacity ?? 1), 0, 1)
            });
          }
        }
        // Sort by startTime ascending so later overlapping clips crossfade cleanly on top
        active.sort((a, b) => a.clip.startTime - b.clip.startTime);
        activeClipsByGroup[gid] = active;
        groupFx[gid] = {
          opacityMul: 1.0,
          brightnessAdd: 0.0,
          glitchAdd: 0.0,
          flashWhite: 0.0,
          pulseScale: 0.0
        };
      }

      const activeTransitions = [];
      for (const tr of this.state.globalTransitions || []) {
        if (t >= tr.startTime && t <= tr.startTime + tr.duration) {
          const u = clamp((t - tr.startTime) / Math.max(0.001, tr.duration), 0, 1);
          const bell = Math.sin(u * Math.PI); // 0 -> 1 -> 0
          const smooth = u * u * (3 - 2 * u);
          activeTransitions.push({ tr, u, bell });

          for (const gid of TRACK_IDS) {
            if (!targetIncludes(tr, gid)) continue;
            const g = groupFx[gid];
            const k = tr.intensity ?? 1.0;
            if (tr.kind === "fade_in") {
              g.opacityMul *= Math.min(1, smooth);
            } else if (tr.kind === "dip_black") {
              g.opacityMul *= Math.max(0, 1 - bell * k);
            } else if (tr.kind === "glitch_burst") {
              g.glitchAdd = Math.max(g.glitchAdd, bell * k);
            } else if (tr.kind === "pulse_sync") {
              g.brightnessAdd += bell * 0.45 * k;
              g.pulseScale += bell * 0.06 * k;
            } else if (tr.kind === "flash_white") {
              g.flashWhite = Math.max(g.flashWhite, Math.pow(bell, 2) * k);
            } else if (tr.kind === "crossfade") {
              // Subtle dip-crossfade blend boost
              g.opacityMul *= 0.65 + 0.35 * Math.abs(Math.cos(u * Math.PI));
            }
          }
        }
      }

      return {
        timeSec: t,
        duration: this.state.duration,
        playing: this.state.playing,
        loop: this.state.loop,
        playbackRate: this.state.playbackRate,
        progress: this.state.duration > 0 ? t / this.state.duration : 0,
        activeClipsByGroup,
        groupFx,
        activeTransitions
      };
    }
  }

  function formatTimecode(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(Math.floor(s % 60)).padStart(2, "0");
    const cc = String(Math.floor((s % 1) * 100)).padStart(2, "0");
    return `${mm}:${ss}.${cc}`;
  }

  global.SV_TIMELINE = {
    SCHEMA_VERSION,
    TRACK_IDS,
    MasterTimeline,
    createDefaultTimelineState,
    sanitizeTimelineState,
    formatTimecode,
    makeId
  };
})(window);
