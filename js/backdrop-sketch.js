/**
 * Silenced Voices — Clean Backdrop Projection Controller (index.html / backdrop.html)
 * Driven by SV_CONFIG.cues + BroadcastChannel from operator.html.
 * Supports seamless video cue playback, Freeze/Resume frame memory, Cut/Strobe,
 * Hard Cut vs Fade transitions, 4-Corner Keystone, and live AI Camera Tracking.
 */
(function () {
  const CFG = window.SV_CONFIG;
  const STAGE_VERSION = CFG.version || "v40";
  const STAGE_W = CFG.stage.width;
  const STAGE_H = CFG.stage.height;
  const CUES = Array.isArray(CFG.cues) ? CFG.cues : [];

  let keystone = null;
  let tracker = null;

  let activeCueId = CUES[0] ? CUES[0].id : 0;
  let isBlackout = false;
  let blackoutAlpha = 0.0;
  let showDebug = false;
  let lastMouseMoveMs = performance.now();
  let lastSyncMs = 0;
  let lastTrackSyncMs = 0;
  let currentFps = 60;

  // WebRTC low-latency camera preview to Operator Console
  let rtcPeer = null;
  let lastRtcOfferMs = 0;
  let lastRtcOpSessionId = null;
  let pendingStageIce = [];

  // Shared media elements keyed by mediaSrc so Q01 & Q02 share 1 video element with 0ms switch
  const mediaBySrc = new Map();
  const centerOverlayVideoBySrc = new Map(); // Real Pixabay glitch overlay videos (screen blend)
  const wingLeftMediaBySrc = new Map(); // Real Pixabay MP4/image loops for Left Wing
  const wingRightMediaBySrc = new Map(); // Real Pixabay MP4/image loops for Right Wing
  const platformMediaBySrc = new Map(); // Real Pixabay MP4/image loops for Raised Stage Platform Front
  const liveBroadcastBySrc = new Map(); // Live Field Interview Broadcast layer (zooms out of Politician 16:9 box)
  let liveZoomAnim = null; // { cue, newsEl, liveEntry, elapsed, dur, ox, oy, targetScale, liveStarted }
  let liveBroadcastActive = false; // True once zoom into Live Field Broadcast has completed
  let liveBroadcastUserPaused = false; // Respects Freeze [P] while live broadcast video is active
  let frozenTimeSec = null;
  let frozenMediaSrc = null;
  let videoMuted = false;

  // Stage FX & Transition State
  const fx = {
    dimmer: 1.0,
    transitionMode: "auto", // 'auto' (per-cue: Q01 real intro MP4, Q02/Q03 cut) | 'dip_hold' | 'cut'
    glitchPulse: 0.0,
    cutStrobeActive: false, // Automatic rhythmic black-cut for Q02
    cutStrobeRateHz: 2.2,
    manualCutHold: false, // Operator momentary cut-to-black hold
    preshowTitleVisible: true, // Toggleable SILENCED VOICES title on Q00
    preshowBgmEnabled: true, // Toggleable Q00 looping background music (auto fades out into Q01)
    countdownBeepEnabled: true, // Controls audio of Q01 real broadcast intro video
    showTestGrid: false, // Multi-Zone alignment test pattern across Center + Left + Right
    sceneTension: 0.32, // 0..1 live stress/tension/deception driver for Q04, Q05, Q08, Q09, Q12
    waterSafe: false, // Q06 rigged water test toggle (false=SCANNING, true=✓ NOT DETECTED)
    faceSpot: { x: 0.5, y: 0.48, scale: 1.0, vignette: 0.35, showGuide: true } // Q07 Static Face Mapping hotspot
  };

  // Scene 11 (Q11: trance_waves) authoritative wall-clock 30s encroachment timer
  const q11CfgCue = CUES.find((c) => c.sceneVisual === "trance_waves");
  const q11State = {
    elapsedSec: 0,
    durationSec: Math.max(10, Math.min(90, Number(q11CfgCue?.durationSec) || 30)),
    running: false,
    completed: false,
    lastWallMs: null
  };

  // Scene 13 (Q13: voice_trigger) state & dedicated crossfade media pool
  const q13CfgCue = CUES.find((c) => c.kind === "voice_trigger" || c.sceneVisual === "voice_trigger") || null;
  const q13VoiceCfg = q13CfgCue?.voiceConfig || { crossfadeMs: 650, defaultStateId: "default", states: [] };
  const q13States = Array.isArray(q13VoiceCfg.states) ? q13VoiceCfg.states : [];
  const q13MediaById = new Map(); // stateId -> { el, type, src, ready, errored, pauseTimer }
  const q13State = {
    activeStateId: q13VoiceCfg.defaultStateId || "default",
    lastKeyword: null,
    triggeredAtMs: 0
  };

  function getQ13ActiveDef() {
    return q13States.find((s) => s.id === q13State.activeStateId) || q13States[0] || null;
  }

  function getQ13Payload() {
    const def = getQ13ActiveDef();
    const entry = def ? q13MediaById.get(def.id) : null;
    const hasLoadedMedia = Boolean(entry && entry.ready && !entry.errored);
    return {
      activeStateId: q13State.activeStateId,
      label: def?.label || "เริ่มต้น (จอดำ)",
      fallbackTheme: def?.fallbackTheme || "idle",
      lastKeyword: q13State.lastKeyword,
      hasLoadedMedia,
      mediaSrc: hasLoadedMedia ? entry.src : null
    };
  }

  function getQ11Payload() {
    const dur = Math.max(1, Number(q11State.durationSec) || 30);
    return {
      elapsedSec: Math.max(0, Math.min(dur, q11State.elapsedSec)),
      durationSec: dur,
      progress: Math.max(0, Math.min(1, q11State.elapsedSec / dur)),
      running: Boolean(q11State.running),
      completed: Boolean(q11State.completed)
    };
  }

  function resetQ11Timer(autoRun = false) {
    q11State.elapsedSec = 0;
    q11State.completed = false;
    q11State.running = Boolean(autoRun);
    q11State.lastWallMs = q11State.running ? performance.now() : null;
    window.SV_Q11_TRANCE?.reset?.();
  }

  // Preloaded Q00 Pre-Show background music (loops continuously, smooth fade-out when transitioning out)
  const preshowBgmSrc =
    CUES.find((c) => c.bgmAudioSrc)?.bgmAudioSrc ||
    "assets/audio/q00_preshow_bgm.mp3";
  const preshowBgmEl = new Audio(preshowBgmSrc);
  preshowBgmEl.loop = true;
  preshowBgmEl.preload = "auto";
  preshowBgmEl.volume = 0;
  const PRESHOW_BGM_MAX_VOL = 0.48; // Warm background level (~-6.4dB) so Q01 intro voice pops clearly
  let preshowBgmVol = 0;

  function tryStartPreshowBgm() {
    if (!fx.preshowBgmEnabled || isBlackout) return;
    const cue = getCueById(activeCueId);
    if (cue?.kind !== "preshow_loop" || dipAnim) return;
    if (preshowBgmEl.paused) {
      preshowBgmEl.play().catch(() => {});
    }
  }

  // Preloaded real composite Broadcast Intro MP4 elements keyed by introVideoSrc
  const introVideoBySrc = new Map();

  // Native 4K GPU-composited DOM stack for Q00 title (RGB glitch slices + animated censor slash)
  const preshowTitleSrc =
    CUES.find((c) => c.titleOverlaySrc)?.titleOverlaySrc ||
    "assets/q00_title_silenced_voices.png";
  let preshowTitleWrap = null;
  let preshowTitleBase = null;
  let preshowTitleCyan = null;
  let preshowTitleRed = null;
  let preshowBrushSlash = null;
  const preshowFxState = {
    nextGlitchAt: 2.8,
    glitchEndAt: 0,
    lastGlitchStep: -1,
    nextSlashAt: 5.5,
    slashStartAt: -10,
    slashDur: 1.55,
    slashTargetVoices: true
  };

  // Real Broadcast Intro Video + Hold-Start Focus-In transition state
  let dipAnim = null;

  // Track when non-looping video reached end frame for Living Hold animation
  let livingHoldStartSec = null;

  function stopIntroVideos() {
    for (const vid of introVideoBySrc.values()) {
      try {
        vid.pause();
        vid.currentTime = 0;
        vid.style.opacity = "0";
      } catch (_) {}
    }
  }

  // Internal cut strobe phase tracking
  let lastStrobeBlack = false;

  // Clean timestamped show event log
  const eventLogs = [];
  function pushLog(tag, summary) {
    const d = new Date();
    const time = [d.getHours(), d.getMinutes(), d.getSeconds()]
      .map((n) => String(n).padStart(2, "0"))
      .join(":");
    eventLogs.unshift({ time, tag, summary });
    if (eventLogs.length > 40) eventLogs.pop();
  }

  const channel =
    typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CFG.channelName) : null;

  const wrapperEl = document.getElementById("stage-wrapper");
  const containerEl = document.getElementById("stage-container");
  const wingLeftContainerEl = document.getElementById("wing-left-container");
  const wingRightContainerEl = document.getElementById("wing-right-container");
  const wingLeftMediaEl = document.getElementById("wing-left-media");
  const wingRightMediaEl = document.getElementById("wing-right-media");
  const wingLeftCanvas = document.getElementById("wing-left-canvas");
  const wingRightCanvas = document.getElementById("wing-right-canvas");
  const wingLeftCtx = wingLeftCanvas ? wingLeftCanvas.getContext("2d") : null;
  const wingRightCtx = wingRightCanvas ? wingRightCanvas.getContext("2d") : null;
  const platformContainerEl = document.getElementById("platform-container");
  const platformMediaEl = document.getElementById("platform-media");
  const platformCanvas = document.getElementById("platform-canvas");
  const platformCtx = platformCanvas ? platformCanvas.getContext("2d") : null;
  const mediaLayerEl = document.getElementById("media-backdrop-layer");
  const keystoneOverlayEl = document.getElementById("keystone-overlay");
  const keystoneSvgEl = document.getElementById("keystone-svg");
  const keystoneBannerEl = document.getElementById("keystone-banner");
  const debugHudEl = document.getElementById("debug-hud");
  const debugVideoCanvas = document.getElementById("debug-video-canvas");
  const toastEl = document.getElementById("cue-toast");

  let toastTimer = null;
  function showToast(msg) {
    if (!toastEl || !showDebug) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 1600);
  }

  function getCueById(cueId) {
    return CUES.find((c) => c.id === cueId) || CUES[0] || null;
  }

  function isVideoPath(src) {
    return /\.(mp4|webm|mov)(\?.*)?$/i.test(src || "");
  }

  function initCueMediaPool() {
    if (!mediaLayerEl) return;
    const seen = new Set();
    for (const cue of CUES) {
      if (!cue.mediaSrc || seen.has(cue.mediaSrc)) continue;
      seen.add(cue.mediaSrc);

      const isVid = isVideoPath(cue.mediaSrc);
      let el;
      if (isVid) {
        el = document.createElement("video");
        el.src = `${cue.mediaSrc}?v=${STAGE_VERSION}`;
        el.preload = "auto";
        el.loop = Boolean(cue.loop);
        // Pre-Show / ambient visual loops (muteMedia) stay muted so autoplay never blocks
        el.muted = cue.kind === "preshow_loop" || cue.muteMedia ? true : !fx.countdownBeepEnabled || videoMuted;
        el.playsInline = true;
        el.className = "media-slot";
        el.addEventListener("loadedmetadata", () => broadcastState());
        el.addEventListener("ended", () => {
          const curCue = getCueById(activeCueId);
          if (curCue?.autoZoomOnEnd && curCue?.liveBroadcastSrc && !liveZoomAnim && !liveBroadcastActive) {
            startZoomToLiveBroadcast(curCue);
            return;
          }
          livingHoldStartSec = performance.now() / 1000;
          pushLog("VIDEO", "เล่นวิดีโอจบไฟล์แล้ว (เปิดโหมดค้างแบบมีชีวิต)");
          broadcastState();
        });
        el.addEventListener("play", () => {
          livingHoldStartSec = null;
          if (!liveZoomAnim && !liveBroadcastActive) {
            el.style.transformOrigin = "50% 50%";
            el.style.transform = "scale(1)";
          }
        });
      } else {
        el = document.createElement("img");
        el.src = cue.mediaSrc;
        el.alt = cue.name;
        el.className = "media-slot";
      }
      el.style.opacity = "0";
      mediaLayerEl.appendChild(el);
      mediaBySrc.set(cue.mediaSrc, { el, type: isVid ? "video" : "image", src: cue.mediaSrc });
    }

    // Pre-mount Scene 13 (Q13) Voice-Triggered Backdrop media pool (supports .mp4/.webm + .jpg/.png)
    for (const st of q13States) {
      if (!st.mediaSrc || q13MediaById.has(st.id)) continue;
      const isVid = isVideoPath(st.mediaSrc);
      const entry = { el: null, type: isVid ? "video" : "image", src: st.mediaSrc, ready: false, errored: false, pauseTimer: null };
      let el;
      if (isVid) {
        el = document.createElement("video");
        el.src = `${st.mediaSrc}?v=${STAGE_VERSION}`;
        el.preload = "auto";
        el.loop = true;
        el.muted = true;
        el.playsInline = true;
        el.className = "media-slot";
        el.addEventListener("loadeddata", () => {
          entry.ready = true;
          entry.errored = false;
          updateQ13MediaVisibility();
          broadcastState();
        });
        el.addEventListener("error", () => {
          entry.ready = false;
          entry.errored = true;
          el.style.opacity = "0";
        });
      } else {
        el = document.createElement("img");
        el.src = `${st.mediaSrc}?v=${STAGE_VERSION}`;
        el.alt = st.label || st.id;
        el.className = "media-slot";
        el.addEventListener("load", () => {
          entry.ready = true;
          entry.errored = false;
          updateQ13MediaVisibility();
          broadcastState();
        });
        el.addEventListener("error", () => {
          entry.ready = false;
          entry.errored = true;
          el.style.opacity = "0";
        });
      }
      el.style.opacity = "0";
      mediaLayerEl.appendChild(el);
      entry.el = el;
      q13MediaById.set(st.id, entry);
    }

    // Preload real composite intro videos (e.g., Q01 camera glitch + LED 5-4-3-2-1)
    for (const cue of CUES) {
      if (!cue.introVideoSrc || introVideoBySrc.has(cue.introVideoSrc)) continue;
      const iv = document.createElement("video");
      iv.src = `${cue.introVideoSrc}?v=${STAGE_VERSION}`;
      iv.preload = "auto";
      iv.loop = false;
      iv.muted = !fx.countdownBeepEnabled;
      iv.playsInline = true;
      iv.className = "media-slot";
      iv.style.zIndex = "3";
      iv.style.transition = "none";
      iv.style.opacity = "0";
      iv.addEventListener("ended", () => {
        if (dipAnim && dipAnim.introVid === iv && (dipAnim.phase === "intro_playing" || dipAnim.phase === "flash_crossfade")) {
          // Fallback if ended fires before flash_crossfade finishes (e.g., background tab)
          activeCueId = dipAnim.targetCue.id;
          updateMediaVisibility("none");
          dipAnim.targetEntry.el.style.transform = "scale(1)";
          dipAnim.targetEntry.el.style.filter = "";
          iv.style.opacity = "0";
          if (!dipAnim.playReleased && dipAnim.targetCue.autoPlay) {
            dipAnim.playReleased = true;
            dipAnim.targetEntry.el.muted = !fx.countdownBeepEnabled || videoMuted;
            dipAnim.targetEntry.el.play().catch(() => {
              dipAnim.targetEntry.el.muted = true;
              dipAnim.targetEntry.el.play().catch(() => {});
            });
          }
          dipAnim = null;
          broadcastState();
        }
      });
      mediaLayerEl.appendChild(iv);
      introVideoBySrc.set(cue.introVideoSrc, iv);
    }

    // Mount true-4K Q00 animated title stack (base + cyan/red RGB glitch slices + censor slash over VOICES/SILENCED)
    if (!preshowTitleWrap) {
      const imgUrl = `${preshowTitleSrc}?v=${STAGE_VERSION}`;
      preshowTitleWrap = document.createElement("div");
      preshowTitleWrap.className = "preshow-title-wrap";

      preshowTitleBase = document.createElement("img");
      preshowTitleBase.src = imgUrl;
      preshowTitleBase.alt = "Silenced Voices";
      preshowTitleBase.className = "preshow-title-img";

      preshowTitleCyan = document.createElement("img");
      preshowTitleCyan.src = imgUrl;
      preshowTitleCyan.alt = "";
      preshowTitleCyan.className = "preshow-title-img ghost-cyan";

      preshowTitleRed = document.createElement("img");
      preshowTitleRed.src = imgUrl;
      preshowTitleRed.alt = "";
      preshowTitleRed.className = "preshow-title-img ghost-red";

      preshowBrushSlash = document.createElement("img");
      preshowBrushSlash.src = `assets/q00_brush_slash.png?v=${STAGE_VERSION}`;
      preshowBrushSlash.alt = "";
      preshowBrushSlash.className = "preshow-brush-slash";

      preshowTitleWrap.appendChild(preshowTitleCyan);
      preshowTitleWrap.appendChild(preshowTitleRed);
      preshowTitleWrap.appendChild(preshowTitleBase);
      preshowTitleWrap.appendChild(preshowBrushSlash);
      mediaLayerEl.appendChild(preshowTitleWrap);
    }

    // Preload real Pixabay Center Screen-Blend Overlay Videos (e.g., Q02 broadcast glitch)
    for (const cue of CUES) {
      if (!cue.centerOverlayVideoSrc || centerOverlayVideoBySrc.has(cue.centerOverlayVideoSrc)) continue;
      const ov = document.createElement("video");
      ov.src = `${cue.centerOverlayVideoSrc}?v=${STAGE_VERSION}`;
      ov.preload = "auto";
      ov.loop = true;
      ov.muted = true;
      ov.playsInline = true;
      ov.className = "center-overlay-video";
      mediaLayerEl.appendChild(ov);
      centerOverlayVideoBySrc.set(cue.centerOverlayVideoSrc, ov);
    }

    // Preload Live Field Interview Broadcast media (video or stand-in image) for Q01 zoom transition
    for (const cue of CUES) {
      if (!cue.liveBroadcastSrc || liveBroadcastBySrc.has(cue.liveBroadcastSrc)) continue;
      const isVid = isVideoPath(cue.liveBroadcastSrc);
      const el = document.createElement(isVid ? "video" : "img");
      el.src = `${cue.liveBroadcastSrc}?v=${STAGE_VERSION}`;
      if (isVid) {
        el.preload = "auto";
        el.loop = false;
        el.muted = !fx.countdownBeepEnabled || videoMuted;
        el.playsInline = true;
      } else {
        el.alt = "Live Field Broadcast";
      }
      el.className = "live-broadcast-slot";
      mediaLayerEl.appendChild(el);
      liveBroadcastBySrc.set(cue.liveBroadcastSrc, { el, type: isVid ? "video" : "image", src: cue.liveBroadcastSrc });
    }

    // Preload Real Pixabay Wing Media Pools (Left & Right draped wings)
    function mountWingMedia(src, container, map, mirror) {
      if (!src || !container || map.has(src)) return;
      const isVid = isVideoPath(src);
      const el = document.createElement(isVid ? "video" : "img");
      el.src = `${src}?v=${STAGE_VERSION}`;
      if (isVid) {
        el.preload = "auto";
        el.loop = true;
        el.muted = true;
        el.playsInline = true;
      } else {
        el.alt = "Wing Media";
      }
      el.className = "wing-media-slot";
      if (mirror) el.style.transform = "scaleX(-1)";
      container.appendChild(el);
      map.set(src, { el, type: isVid ? "video" : "image", src });
    }

    for (const cue of CUES) {
      if (cue.leftMediaSrc) mountWingMedia(cue.leftMediaSrc, wingLeftMediaEl, wingLeftMediaBySrc, false);
      if (cue.rightMediaSrc) mountWingMedia(cue.rightMediaSrc, wingRightMediaEl, wingRightMediaBySrc, Boolean(cue.rightMirror));
      if (cue.platformMediaSrc) mountWingMedia(cue.platformMediaSrc, platformMediaEl, platformMediaBySrc, false);
    }
  }

  function resetLiveBroadcastZoom() {
    liveZoomAnim = null;
    liveBroadcastActive = false;
    liveBroadcastUserPaused = false;
    for (const entry of mediaBySrc.values()) {
      entry.el.style.transformOrigin = "50% 50%";
      entry.el.style.transform = "scale(1)";
      entry.el.style.filter = "";
    }
    for (const lb of liveBroadcastBySrc.values()) {
      lb.el.style.opacity = "0";
      lb.el.style.transform = "scale(1)";
      lb.el.style.filter = "";
      if (lb.type === "video" && !lb.el.paused) {
        lb.el.pause();
        lb.el.currentTime = 0;
      }
    }
  }

  function startZoomToLiveBroadcast(cue) {
    const targetCue = cue || getCueById(activeCueId);
    if (!targetCue) return;
    // Unified seamless master mode: jump straight to the baked optical zoom-in point (32.5s)
    if (typeof targetCue.liveZoomJumpSec === "number" && targetCue.mediaSrc) {
      const newsEntry = mediaBySrc.get(targetCue.mediaSrc);
      if (newsEntry && newsEntry.type === "video") {
        cancelDipTransition();
        resetLiveBroadcastZoom();
        activeCueId = targetCue.id;
        isBlackout = false;
        updateMediaVisibility("none");
        newsEntry.el.currentTime = targetCue.liveZoomJumpSec;
        newsEntry.el.muted = !fx.countdownBeepEnabled || videoMuted;
        newsEntry.el.play().catch(() => {});
        pushLog("ZOOM", `ข้ามไปช่วงซูมเข้าข่าวไลฟ์สด (${formatSec(targetCue.liveZoomJumpSec)})`);
        broadcastState();
        return;
      }
    }
    if (!targetCue.liveBroadcastSrc) return;
    const newsEntry = targetCue.mediaSrc ? mediaBySrc.get(targetCue.mediaSrc) : null;
    const liveEntry = liveBroadcastBySrc.get(targetCue.liveBroadcastSrc);
    if (!newsEntry || !liveEntry) return;

    const zt = targetCue.zoomTarget || { x: 0.688, y: 0.177, scale: 2.95, dur: 2.35 };
    liveBroadcastActive = false;
    liveBroadcastUserPaused = false;
    liveZoomAnim = {
      cue: targetCue,
      newsEl: newsEntry.el,
      liveEntry,
      elapsed: 0,
      dur: zt.dur || 2.35,
      ox: (zt.x ?? 0.688) * 100,
      oy: (zt.y ?? 0.177) * 100,
      targetScale: zt.scale || 2.95,
      liveStarted: false
    };
    newsEntry.el.style.transition = "none";
    newsEntry.el.style.transformOrigin = `${liveZoomAnim.ox.toFixed(2)}% ${liveZoomAnim.oy.toFixed(2)}%`;
    pushLog("ZOOM", "ซูมเข้ากรอบ ส.ส. → แปลงเป็นช่องข่าวภาคสนามไลฟ์สด");
    broadcastState();
  }

  function updateWingAndOverlayMedia(activeCue, masterVis) {
    if (keystone && activeCue && keystone.activeCueId !== activeCue.id) {
      keystone.setCurrentCue?.(activeCue.id);
    }
    const dimVis = isBlackout ? 0 : masterVis;
    const wingOp = (activeCue?.wingMediaOpacity ?? 0.85) * dimVis;

    // Live Tension-Reactive Speed (keeps original red color locked; speeds up heartbeat/scan with tension)
    const tensionReactive = Boolean(activeCue?.tensionReactiveMedia);
    const reactiveFilter = "";
    const reactiveRate = tensionReactive ? Number((0.9 + fx.sceneTension * 0.9).toFixed(2)) : 1.0;

    // Hide empty wing containers when cue has wings OFF (e.g. Q11/Q07) so black wing boxes
    // never notch the lower corners of the Center backdrop (still visible during Test Grid / Mapping)
    const showLeftWing = Boolean(
      fx.showTestGrid || keystone?.active || activeCue?.wingsActive || activeCue?.leftMediaSrc
    );
    const showRightWing = Boolean(
      fx.showTestGrid || keystone?.active || activeCue?.wingsActive || activeCue?.rightMediaSrc
    );
    if (wingLeftContainerEl) wingLeftContainerEl.style.opacity = showLeftWing ? "1" : "0";
    if (wingRightContainerEl) wingRightContainerEl.style.opacity = showRightWing ? "1" : "0";

    // Left Wing video pool
    for (const [src, entry] of wingLeftMediaBySrc.entries()) {
      const show = Boolean(activeCue?.leftMediaSrc === src && dimVis > 0.01 && !fx.showTestGrid);
      entry.el.style.opacity = show ? String(wingOp) : "0";
      const targetFilter = show ? reactiveFilter : "";
      if (entry.el.style.filter !== targetFilter) entry.el.style.filter = targetFilter;
      if (entry.type === "video") {
        if (show) {
          if (Math.abs((entry.el.playbackRate || 1) - reactiveRate) > 0.03) entry.el.playbackRate = reactiveRate;
          if (entry.el.paused) entry.el.play().catch(() => {});
        } else if (!entry.el.paused) {
          entry.el.pause();
        }
      }
    }

    // Right Wing video pool
    for (const [src, entry] of wingRightMediaBySrc.entries()) {
      const show = Boolean(activeCue?.rightMediaSrc === src && dimVis > 0.01 && !fx.showTestGrid);
      entry.el.style.opacity = show ? String(wingOp) : "0";
      const targetFilter = show ? reactiveFilter : "";
      if (entry.el.style.filter !== targetFilter) entry.el.style.filter = targetFilter;
      if (entry.type === "video") {
        if (show) {
          if (Math.abs((entry.el.playbackRate || 1) - reactiveRate) > 0.03) entry.el.playbackRate = reactiveRate;
          if (entry.el.paused) entry.el.play().catch(() => {});
        } else if (!entry.el.paused) {
          entry.el.pause();
        }
      }
    }

    // Platform Front video pool (e.g., real Pixabay water caustics / Q02 glitch / Q05 ECG heartbeat)
    const platOp = (activeCue?.platformMediaOpacity ?? 0.94) * dimVis;
    for (const [src, entry] of platformMediaBySrc.entries()) {
      const show = Boolean(activeCue?.platformMediaSrc === src && dimVis > 0.01 && !fx.showTestGrid);
      entry.el.style.opacity = show ? String(platOp) : "0";
      const targetFilter = show ? reactiveFilter : "";
      if (entry.el.style.filter !== targetFilter) entry.el.style.filter = targetFilter;
      if (entry.type === "video") {
        if (show) {
          if (Math.abs((entry.el.playbackRate || 1) - reactiveRate) > 0.03) entry.el.playbackRate = reactiveRate;
          if (entry.el.paused) entry.el.play().catch(() => {});
        } else if (!entry.el.paused) {
          entry.el.pause();
        }
      }
    }

    // Center Screen-Blend Glitch Overlay (Q02 real Pixabay footage)
    for (const [src, ov] of centerOverlayVideoBySrc.entries()) {
      const show = Boolean(activeCue?.centerOverlayVideoSrc === src && dimVis > 0.01 && !fx.showTestGrid);
      ov.style.opacity = show ? String(0.92 * dimVis) : "0";
      if (show && ov.paused) ov.play().catch(() => {});
      else if (!show && !ov.paused) ov.pause();
    }

    // Live Broadcast Layer persistence across Q01 -> Q02 once zoomed in
    if (!liveZoomAnim) {
      for (const [src, lb] of liveBroadcastBySrc.entries()) {
        const show = Boolean(liveBroadcastActive && activeCue?.liveBroadcastSrc === src && dimVis > 0.01);
        lb.el.style.opacity = show ? String(dimVis) : "0";
        if (lb.type === "video") {
          lb.el.muted = !fx.countdownBeepEnabled || videoMuted;
          if (show && lb.el.paused && !liveBroadcastUserPaused && !lb.el.ended) {
            lb.el.play().catch(() => {});
          } else if (!show && !lb.el.paused) {
            lb.el.pause();
          }
        }
      }
    }
  }

  function getActiveControllableMedia() {
    const cue = getCueById(activeCueId);
    if (liveBroadcastActive && cue?.liveBroadcastSrc) {
      const lb = liveBroadcastBySrc.get(cue.liveBroadcastSrc);
      if (lb && lb.type === "video") return { ...lb, isLiveBroadcast: true };
    }
    const base = getActiveMediaEntry();
    return base ? { ...base, isLiveBroadcast: false } : null;
  }

  function getActiveMediaEntry() {
    const cue = getCueById(activeCueId);
    if (!cue) return null;
    if (cue.kind === "voice_trigger") {
      const entry = q13MediaById.get(q13State.activeStateId);
      return entry && entry.ready && !entry.errored ? entry : null;
    }
    if (!cue.mediaSrc) return null;
    return mediaBySrc.get(cue.mediaSrc) || null;
  }

  function updateQ13MediaVisibility(forceCssTransition = null) {
    const activeCue = getCueById(activeCueId);
    const onQ13 = activeCue?.kind === "voice_trigger";
    const masterVis = isBlackout ? 0 : fx.dimmer;
    const crossfadeMs = Math.max(100, Number(q13VoiceCfg.crossfadeMs) || 650);
    const cssTransition =
      forceCssTransition !== null
        ? forceCssTransition
        : fx.transitionMode === "cut"
        ? "none"
        : `opacity ${crossfadeMs}ms ease`;

    for (const [stateId, entry] of q13MediaById.entries()) {
      const isCurrent = Boolean(onQ13 && stateId === q13State.activeStateId && entry.ready && !entry.errored);
      const shouldShow = isCurrent && masterVis > 0.01;
      entry.el.style.transition = cssTransition;
      entry.el.style.opacity = shouldShow ? String(masterVis) : "0";

      if (entry.type === "video") {
        if (shouldShow) {
          clearTimeout(entry.pauseTimer);
          entry.pauseTimer = null;
          if (entry.el.paused) {
            entry.el.play().catch(() => {});
          }
        } else if (!entry.el.paused) {
          clearTimeout(entry.pauseTimer);
          const delay = cssTransition === "none" ? 0 : crossfadeMs + 80;
          entry.pauseTimer = setTimeout(() => {
            if (activeCueId !== q13CfgCue?.id || q13State.activeStateId !== stateId || isBlackout) {
              try { entry.el.pause(); } catch (_) {}
            }
          }, delay);
        }
      }
    }
  }

  function resetMediaTransforms() {
    for (const entry of mediaBySrc.values()) {
      entry.el.style.filter = "";
      if (entry.type === "video" && !entry.el.ended) {
        entry.el.style.transform = "scale(1)";
      }
    }
  }

  function updateMediaVisibility(forceCssTransition = null) {
    const activeCue = getCueById(activeCueId);
    const activeSrc = activeCue?.mediaSrc || null;
    const masterVis = isBlackout ? 0 : fx.dimmer;
    const cssTransition =
      forceCssTransition !== null
        ? forceCssTransition
        : fx.transitionMode === "fade"
        ? "opacity 0.6s ease"
        : "none";

    for (const [src, entry] of mediaBySrc.entries()) {
      const isCurrent = Boolean(activeSrc && src === activeSrc);
      const shouldShow = isCurrent && masterVis > 0.01;
      entry.el.style.transition = cssTransition;
      entry.el.style.opacity = shouldShow ? String(masterVis) : "0";

      if (entry.type === "video" && !isCurrent) {
        if (!entry.el.paused) entry.el.pause();
        entry.el.style.transform = "scale(1)";
        entry.el.style.filter = "";
      }
    }

    updateQ13MediaVisibility(forceCssTransition);
  }

  function resolveCueTransition(targetCue) {
    if (fx.transitionMode === "cut") return "cut";
    if (fx.transitionMode === "dip_hold") return "dip_hold";
    // 'auto': follow each cue's tailored cinematic defaultTransition
    return targetCue?.defaultTransition || "cut";
  }

  function cancelDipTransition() {
    stopIntroVideos();
    if (!dipAnim) return;
    dipAnim = null;
    resetMediaTransforms();
  }

  function applyCueTracking(targetCue) {
    if (!tracker || !targetCue?.trackingMode) return;
    if (tracker.mode !== targetCue.trackingMode) {
      tracker.setMode(targetCue.trackingMode);
    }
  }

  function applyCueImmediate(targetCue, sameMedia, opts = {}) {
    const prevCue = getCueById(activeCueId);
    const wasQ11 = prevCue?.sceneVisual === "trance_waves";
    const isQ11 = targetCue.sceneVisual === "trance_waves";
    activeCueId = targetCue.id;
    isBlackout = false;
    fx.manualCutHold = false;
    fx.cutStrobeActive = targetCue.kind === "video_cut";
    if (isQ11 && !wasQ11) {
      q11State.durationSec = Math.max(10, Math.min(90, Number(targetCue.durationSec) || q11State.durationSec || 30));
      resetQ11Timer(true);
    } else if (!isQ11 && wasQ11) {
      q11State.running = false;
      q11State.lastWallMs = null;
    }
    applyCueTracking(targetCue);

    if (targetCue.kind === "blackout_cut" || targetCue.kind === "blank") {
      resetLiveBroadcastZoom();
      for (const entry of mediaBySrc.values()) {
        if (entry.type === "video" && !entry.el.paused) {
          entry.el.pause();
        }
      }
    } else if (targetCue.mediaSrc) {
      if (!sameMedia) resetLiveBroadcastZoom();
      const entry = mediaBySrc.get(targetCue.mediaSrc);
      if (entry && entry.type === "video") {
        entry.el.loop = Boolean(targetCue.loop);
        if (!sameMedia && (opts.restartIfNew || targetCue.restartOnEnter)) {
          entry.el.currentTime = 0;
          livingHoldStartSec = null;
          entry.el.style.transform = "scale(1)";
          entry.el.style.filter = "";
        }
        if (targetCue.autoPlay && (!sameMedia || opts.forcePlay)) {
          if (entry.el.ended) {
            entry.el.currentTime = 0;
            livingHoldStartSec = null;
            entry.el.style.transform = "scale(1)";
            entry.el.style.filter = "";
          }
          entry.el.muted = targetCue.kind === "preshow_loop" || targetCue.muteMedia ? true : !fx.countdownBeepEnabled || videoMuted;
          entry.el.play().catch(() => {
            entry.el.muted = true;
            entry.el.play().catch(() => {});
          });
        }
      }
    }

    const effective = resolveCueTransition(targetCue);
    updateMediaVisibility(effective === "fade" ? "opacity 0.6s ease" : "none");
    pushLog(targetCue.code, `${targetCue.name} (${effective.toUpperCase()})`);
    showToast(`${targetCue.code}: ${targetCue.name}`);
    broadcastState();
  }

  function switchCue(cueId, opts = {}) {
    const targetCue = getCueById(cueId);
    if (!targetCue) return;

    const prevCue = getCueById(activeCueId);
    const sameMedia = Boolean(prevCue?.mediaSrc && prevCue.mediaSrc === targetCue.mediaSrc);
    const isInitialBoot = Boolean(opts.initialBoot);

    cancelDipTransition();

    const effectiveTransition = isInitialBoot ? "cut" : resolveCueTransition(targetCue);

    // Real Broadcast Intro Video (3s glitch + REC viewfinder + LED 5-4-3-2-1) -> Calm Hold Reveal -> Main Video
    if (!sameMedia && effectiveTransition === "dip_hold" && targetCue.mediaSrc) {
      resetLiveBroadcastZoom();
      const targetEntry = mediaBySrc.get(targetCue.mediaSrc);
      const introVid = targetCue.introVideoSrc ? introVideoBySrc.get(targetCue.introVideoSrc) : null;
      if (targetEntry && targetEntry.type === "video") {
        const prevHasVisibleMedia = Boolean(prevCue?.mediaSrc && !isBlackout && fx.dimmer > 0.05);
        targetEntry.el.loop = Boolean(targetCue.loop);
        targetEntry.el.pause();
        if (opts.restartIfNew || targetCue.restartOnEnter || targetEntry.el.ended) {
          targetEntry.el.currentTime = 0;
        }
        livingHoldStartSec = null;

        isBlackout = false;
        fx.manualCutHold = false;
        fx.cutStrobeActive = false;
        applyCueTracking(targetCue);

        if (introVid) {
          introVid.pause();
          introVid.currentTime = 0;
          introVid.muted = !fx.countdownBeepEnabled;
          introVid.style.opacity = "0";
        }

        dipAnim = {
          targetCue,
          targetEntry,
          introVid,
          phase: prevHasVisibleMedia ? "fade_out" : introVid ? "start_intro" : "reveal",
          phaseElapsed: 0,
          fadeOutDur: 0.42,
          focusDur: 0.45,
          readHoldDur: 1.15, // Used when no intro video exists
          flashStartTime: 9.22, // Peak white flash right after DSLR shutter click (9.13s)
          flashFadeDur: 0.50, // Smooth dissolve of white flash directly into moving newspaper
          prewarmed: false,
          playReleased: false
        };

        pushLog(targetCue.code, `${targetCue.name} (REAL INTRO → NEWS)`);
        showToast(`${targetCue.code}: BROADCAST INTRO`);
        broadcastState();
        return;
      }
    }

    applyCueImmediate(targetCue, sameMedia, opts);
  }

  function toggleVideoPause() {
    const entry = getActiveControllableMedia();
    if (!entry || entry.type !== "video") return;
    const vid = entry.el;
    if (vid.paused) {
      if (vid.ended) vid.currentTime = 0;
      if (entry.isLiveBroadcast) liveBroadcastUserPaused = false;
      vid.play().catch(() => {});
      pushLog("PLAY", `เล่นวิดีโอต่อที่ ${formatSec(vid.currentTime)}`);
    } else {
      if (entry.isLiveBroadcast) liveBroadcastUserPaused = true;
      vid.pause();
      frozenTimeSec = vid.currentTime;
      frozenMediaSrc = entry.src;
      pushLog("FREEZE", `หยุดค้างเฟรมที่ ${formatSec(frozenTimeSec)}`);
    }
    broadcastState();
  }

  function restartVideo() {
    const entry = getActiveMediaEntry();
    if (!entry || entry.type !== "video") return;
    resetLiveBroadcastZoom();
    const vid = entry.el;
    vid.currentTime = 0;
    vid.play().catch(() => {});
    pushLog("RESTART", "เริ่มวิดีโอใหม่ที่ 00:00");
    broadcastState();
  }

  function seekVideo(seconds) {
    const entry = getActiveControllableMedia();
    if (!entry || entry.type !== "video") return;
    const vid = entry.el;
    const maxDur = Number.isFinite(vid.duration) ? vid.duration : seconds;
    vid.currentTime = Math.max(0, Math.min(maxDur, Number(seconds) || 0));
    broadcastState();
  }

  function resumeFrozenFrame() {
    if (frozenTimeSec === null) return;
    const liveEntry = frozenMediaSrc ? liveBroadcastBySrc.get(frozenMediaSrc) : null;
    if (liveEntry && liveEntry.type === "video") {
      const cueForLive = CUES.find((c) => c.liveBroadcastSrc === liveEntry.src);
      if (cueForLive) activeCueId = cueForLive.id;
      isBlackout = false;
      fx.cutStrobeActive = false;
      liveZoomAnim = null;
      liveBroadcastActive = true;
      liveBroadcastUserPaused = false;
      updateMediaVisibility("none");
      liveEntry.el.currentTime = frozenTimeSec;
      liveEntry.el.style.opacity = String(fx.dimmer);
      liveEntry.el.muted = !fx.countdownBeepEnabled || videoMuted;
      liveEntry.el.play().catch(() => {});
      pushLog("RESUME", `เล่นข่าวไลฟ์สดต่อจากเฟรมค้าง (${formatSec(frozenTimeSec)})`);
      broadcastState();
      return;
    }
    const entry =
      (frozenMediaSrc ? mediaBySrc.get(frozenMediaSrc) : null) ||
      getActiveMediaEntry();
    if (!entry || entry.type !== "video") return;
    const cueForVideo = CUES.find((c) => c.mediaSrc === entry.src);
    if (cueForVideo && activeCueId !== cueForVideo.id) {
      activeCueId = cueForVideo.id;
      isBlackout = false;
      fx.cutStrobeActive = false;
      updateMediaVisibility();
    }
    entry.el.currentTime = frozenTimeSec;
    livingHoldStartSec = null;
    entry.el.style.transform = "scale(1)";
    entry.el.play().catch(() => {});
    pushLog("RESUME", `เล่นต่อจากเฟรมค้าง (${formatSec(frozenTimeSec)})`);
    broadcastState();
  }

  function toggleBlackout(forceState) {
    cancelDipTransition();
    isBlackout = typeof forceState === "boolean" ? forceState : !isBlackout;
    updateMediaVisibility();
    pushLog("BLACKOUT", isBlackout ? "ตัดมืดทั้งจอ (ON)" : "คืนภาพฉาก (OFF)");
    showToast(isBlackout ? "BLACKOUT ON" : `RESUME ${getCueById(activeCueId)?.code || ""}`);
    broadcastState();
  }

  function triggerGlitchPulse(amount = 1.0) {
    fx.glitchPulse = Math.max(fx.glitchPulse, amount);
    pushLog("GLITCH", "ยิงเอฟเฟกต์ Glitch Pulse");
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  function formatSec(sec) {
    if (!Number.isFinite(sec)) return "00:00";
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  }

  // Local zero-stutter WebRTC MediaStream sender to Operator Console
  async function startWebRtcStreamToOperator(force = false, opSessionId = null) {
    if (!channel || !tracker || typeof RTCPeerConnection === "undefined") return;
    const stream = tracker.getMediaStream();
    if (!stream) return;

    const now = performance.now();
    const isNewOperator = Boolean(opSessionId && opSessionId !== lastRtcOpSessionId);
    if (!force && !isNewOperator && rtcPeer) {
      const st = rtcPeer.connectionState;
      if (st === "connected" || st === "connecting" || now - lastRtcOfferMs < 2500) {
        return;
      }
    }
    if (opSessionId) lastRtcOpSessionId = opSessionId;
    lastRtcOfferMs = now;
    pendingStageIce = [];

    if (rtcPeer) {
      try { rtcPeer.close(); } catch (_) {}
      rtcPeer = null;
    }

    try {
      const pc = new RTCPeerConnection();
      rtcPeer = pc;

      for (const track of stream.getVideoTracks()) {
        const sender = pc.addTrack(track, stream);
        try {
          const settings = track.getSettings ? track.getSettings() : {};
          const scaleDown = settings.width && settings.width >= 1280 ? Math.max(2, settings.width / 480) : 1;
          const params = sender.getParameters();
          if (!params.encodings || !params.encodings.length) params.encodings = [{}];
          params.encodings[0].scaleResolutionDownBy = scaleDown;
          params.encodings[0].maxFramerate = 30;
          sender.setParameters(params).catch(() => {});
        } catch (_) {}
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          channel.postMessage({
            type: "RTC_ICE_FROM_STAGE",
            opSessionId: lastRtcOpSessionId,
            candidate: ev.candidate.toJSON()
          });
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      channel.postMessage({
        type: "RTC_OFFER",
        opSessionId: lastRtcOpSessionId,
        sdp: pc.localDescription.toJSON()
      });
    } catch (_) {}
  }

  function broadcastFastTracking() {
    if (!channel || !tracker) return;
    channel.postMessage({
      type: "TRACK_SYNC",
      payload: {
        handDots: tracker.getNormalizedHandDots(),
        poseSkeletons: tracker.getNormalizedPoseSkeletons ? tracker.getNormalizedPoseSkeletons() : [],
        inferMs: tracker.lastInferMs,
        actors: tracker.actors.map((a) => ({
          x: Math.round(a.x),
          y: Math.round(a.y),
          camX: a.camX,
          camY: a.camY,
          gesture: a.gesture || null,
          source: a.source
        }))
      }
    });
  }

  function getVideoStatePayload() {
    if (dipAnim && dipAnim.phase === "intro_playing" && dipAnim.introVid) {
      const iv = dipAnim.introVid;
      return {
        hasVideo: true,
        src: dipAnim.targetCue.introVideoSrc,
        currentTime: Number.isFinite(iv.currentTime) ? iv.currentTime : 0,
        duration: Number.isFinite(iv.duration) ? iv.duration : 9.5,
        paused: Boolean(iv.paused),
        ended: Boolean(iv.ended),
        livingHoldActive: false,
        muted: Boolean(iv.muted),
        frozenTime: frozenTimeSec
      };
    }
    const entry = getActiveControllableMedia();
    if (!entry || entry.type !== "video") {
      return {
        hasVideo: false,
        src: null,
        currentTime: 0,
        duration: 0,
        paused: true,
        ended: false,
        muted: videoMuted,
        frozenTime: frozenTimeSec
      };
    }
    const vid = entry.el;
    const cue = getCueById(activeCueId);
    const livingHoldActive = Boolean(cue?.livingHoldOnEnd && vid.ended);
    return {
      hasVideo: true,
      src: entry.src,
      currentTime: Number.isFinite(vid.currentTime) ? vid.currentTime : 0,
      duration: Number.isFinite(vid.duration) ? vid.duration : 0,
      paused: Boolean(vid.paused),
      ended: Boolean(vid.ended),
      livingHoldActive,
      muted: Boolean(vid.muted),
      frozenTime: frozenTimeSec
    };
  }

  function broadcastState() {
    if (!channel) return;
    const cue = getCueById(activeCueId);
    channel.postMessage({
      type: "STATE_SYNC",
      role: "backdrop",
      payload: {
        role: "backdrop",
        version: STAGE_VERSION,
        fps: Math.round(currentFps),
        activeCueId,
        activeCueCode: cue?.code || "Q01",
        activeMediaSrc: cue?.mediaSrc || null,
        isBlackout,
        liveBroadcastActive,
        liveZoomRunning: Boolean(liveZoomAnim),
        calibrationActive: keystone ? keystone.active : false,
        zoneState: keystone && typeof keystone.exportState === "function" ? keystone.exportState() : null,
        fx: { ...fx, faceSpot: { ...fx.faceSpot } },
        q11: getQ11Payload(),
        q13: getQ13Payload(),
        video: getVideoStatePayload(),
        tracking: tracker ? tracker.getStatusSummary() : null,
        actors: tracker
          ? tracker.actors.map((a) => ({
              x: Math.round(a.x),
              y: Math.round(a.y),
              camX: a.camX,
              camY: a.camY,
              gesture: a.gesture || null,
              source: a.source
            }))
          : [],
        logs: eventLogs.slice(0, 25)
      }
    });
  }

  if (channel) {
    channel.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg || !msg.type) return;
      switch (msg.type) {
        case "SET_CUE":
          switchCue(Number(msg.cueId), {
            restartIfNew: Boolean(msg.restartIfNew),
            forcePlay: Boolean(msg.forcePlay)
          });
          break;
        case "TOGGLE_BLACKOUT":
          toggleBlackout(msg.value);
          break;
        case "SET_DIMMER":
          fx.dimmer = Math.max(0, Math.min(1, Number(msg.value)));
          updateMediaVisibility();
          break;
        case "SET_TRANSITION_MODE":
          if (["auto", "dip_hold", "cut"].includes(msg.mode)) {
            fx.transitionMode = msg.mode;
            updateMediaVisibility();
            const label =
              msg.mode === "auto"
                ? "โหมดอัตโนมัติ (Q01 ตั้งกล้อง+5-4-3-2-1 · Q02/Q03 ตัดทันที)"
                : msg.mode === "dip_hold"
                ? "โหมดตั้งกล้อง + นับ 5-4-3-2-1"
                : "โหมดตัดทันที (Hard Cut)";
            pushLog("TRANSITION", label);
            broadcastState();
          }
          break;
        case "TOGGLE_COUNTDOWN_BEEP":
          fx.countdownBeepEnabled =
            typeof msg.value === "boolean" ? msg.value : !fx.countdownBeepEnabled;
          for (const iv of introVideoBySrc.values()) {
            iv.muted = !fx.countdownBeepEnabled;
          }
          for (const [src, entry] of mediaBySrc.entries()) {
            if (entry.type === "video") {
              const isAlwaysMuted = CUES.some((c) => c.mediaSrc === src && (c.kind === "preshow_loop" || c.muteMedia));
              entry.el.muted = isAlwaysMuted ? true : !fx.countdownBeepEnabled;
            }
          }
          pushLog("AUDIO", fx.countdownBeepEnabled ? "เปิดเสียง Intro + เอฟเฟกต์ข่าว" : "ปิดเสียง Intro + ข่าว");
          broadcastState();
          break;
        case "TRIGGER_GLITCH":
          triggerGlitchPulse(1.0);
          broadcastState();
          break;
        case "VIDEO_TOGGLE_PAUSE":
          toggleVideoPause();
          break;
        case "VIDEO_RESTART":
          restartVideo();
          break;
        case "VIDEO_SEEK":
          seekVideo(msg.time);
          break;
        case "VIDEO_RESUME_FROZEN":
          resumeFrozenFrame();
          break;
        case "VIDEO_TOGGLE_MUTE":
          videoMuted = typeof msg.muted === "boolean" ? msg.muted : !videoMuted;
          for (const entry of mediaBySrc.values()) {
            if (entry.type === "video") entry.el.muted = videoMuted;
          }
          broadcastState();
          break;
        case "TRIGGER_LIVE_ZOOM":
          startZoomToLiveBroadcast(getCueById(activeCueId));
          break;
        case "SET_CUT_STROBE":
          fx.cutStrobeActive = typeof msg.value === "boolean" ? msg.value : !fx.cutStrobeActive;
          pushLog("CUT", fx.cutStrobeActive ? "เปิดตัดสลับอัตโนมัติ" : "ปิดตัดสลับอัตโนมัติ");
          broadcastState();
          break;
        case "SET_CUT_STROBE_RATE":
          fx.cutStrobeRateHz = Math.max(0.5, Math.min(8, Number(msg.value) || 2.2));
          broadcastState();
          break;
        case "SET_MANUAL_CUT_HOLD":
          fx.manualCutHold = Boolean(msg.value);
          if (fx.manualCutHold) fx.glitchPulse = Math.max(fx.glitchPulse, 0.35);
          break;
        case "TOGGLE_PRESHOW_TITLE":
          fx.preshowTitleVisible =
            typeof msg.value === "boolean" ? msg.value : !fx.preshowTitleVisible;
          pushLog("Q00", fx.preshowTitleVisible ? "แสดงชื่อเรื่อง SILENCED VOICES" : "ซ่อนชื่อเรื่อง Q00");
          broadcastState();
          break;
        case "TOGGLE_PRESHOW_BGM":
          fx.preshowBgmEnabled =
            typeof msg.value === "boolean" ? msg.value : !fx.preshowBgmEnabled;
          if (fx.preshowBgmEnabled) tryStartPreshowBgm();
          pushLog("AUDIO", fx.preshowBgmEnabled ? "เปิดเพลงพื้นหลัง Q00" : "ปิดเพลงพื้นหลัง Q00");
          broadcastState();
          break;
        case "SET_TRACKING_MODE":
          tracker?.setMode(msg.mode);
          showToast(`Tracking: ${msg.mode}`);
          break;
        case "TOGGLE_FLIP_X":
          tracker?.toggleFlipX();
          break;
        case "TOGGLE_FLIP_Y":
          tracker?.toggleFlipY();
          break;
        case "SET_CAMERA_DEVICE":
          tracker?.switchCamera(msg.deviceId);
          break;
        case "REFRESH_CAMERAS":
          tracker?.refreshCameraList();
          break;
        case "SET_ROI_TOP":
          tracker?.setRoiTop(msg.value);
          broadcastState();
          break;
        case "SET_CAMERA_QUAD":
          tracker?.setCameraQuad(msg.quad);
          broadcastState();
          break;
        case "RESET_CAMERA_QUAD":
          tracker?.resetCameraQuad();
          broadcastState();
          break;
        case "SET_CLIP_QUAD":
          tracker?.setClipOutsideQuad(msg.value);
          broadcastState();
          break;
        case "PICK_COLOR_AT":
          tracker?.pickColorAtNormalized(Number(msg.nx), Number(msg.ny));
          broadcastState();
          break;
        case "TOGGLE_CALIBRATION":
          if (!msg.target || msg.target === "backdrop") {
            keystone?.setActive(typeof msg.value === "boolean" ? msg.value : !keystone.active);
            broadcastState();
          }
          break;
        case "RESET_KEYSTONE":
          if (!msg.target || msg.target === "backdrop") {
            keystone?.resetCorners();
            broadcastState();
          }
          break;
        case "SET_ZONE_PRESET":
          keystone?.applyPreset?.(msg.preset);
          pushLog("ZONE", `เปลี่ยนผังโซน: ${msg.preset}`);
          broadcastState();
          break;
        case "SET_ACTIVE_ZONE":
          keystone?.setActiveZone?.(msg.zoneId);
          broadcastState();
          break;
        case "SET_ZONE_EDIT_MODE":
          keystone?.setEditMode?.(msg.mode);
          broadcastState();
          break;
        case "SET_ZONE_ENABLED":
          keystone?.setZoneEnabled?.(msg.zoneId, Boolean(msg.enabled));
          broadcastState();
          break;
        case "SET_ZONE_CORNERS":
          keystone?.setZoneCorners?.(msg.zoneId, msg.corners);
          break;
        case "SET_ZONE_MASK":
          keystone?.setZoneMask?.(msg.zoneId, msg.mask);
          break;
        case "SET_ZONE_WARP_MODE":
          keystone?.setZoneWarpMode?.(msg.zoneId, msg.mode);
          broadcastState();
          break;
        case "SET_ZONE_CLIP":
          keystone?.setZoneClip?.(msg.zoneId, Boolean(msg.clipToFrame));
          broadcastState();
          break;
        case "ADD_CUSTOM_SURFACE":
          keystone?.addCustomSurface?.(msg.opts || {}, true);
          pushLog("ZONE", "เพิ่มหน้าฉาก 3D ใหม่");
          broadcastState();
          break;
        case "ADD_ISO_CUBE":
          keystone?.addIsometricCube?.(true);
          pushLog("ZONE", "สร้างกล่อง Isometric 3 ด้านสำเร็จ");
          broadcastState();
          break;
        case "REMOVE_CUSTOM_SURFACE":
          keystone?.removeCustomSurface?.(msg.zoneId, true);
          pushLog("ZONE", `ลบหน้าฉาก ${msg.zoneId}`);
          broadcastState();
          break;
        case "SET_ZONE_PROPS":
          keystone?.setZoneProps?.(msg.zoneId, msg.patch || {});
          broadcastState();
          break;
        case "SET_SNAP_ENABLED":
          keystone?.setSnapEnabled?.(Boolean(msg.value));
          broadcastState();
          break;
        case "SET_ZONE_CONTENT":
          keystone?.setZoneContent?.(msg.zoneId, msg.cueId, msg.fit);
          break;
        case "APPLY_ZONE_CONTENT_ALL":
          keystone?.applyZoneContentToAllCues?.(msg.zoneId, msg.fit, CUES.map((c) => c.id));
          pushLog("ZONE", `ใช้ขนาดภาพ ${msg.zoneId} กับทุกคิวแล้ว`);
          broadcastState();
          break;
        case "RESET_ZONE_CONTENT":
          keystone?.resetZoneContent?.(msg.zoneId, msg.cueId);
          broadcastState();
          break;
        case "RESET_ACTIVE_ZONE":
          keystone?.resetActiveZone?.();
          broadcastState();
          break;
        case "IMPORT_ZONE_STATE":
          keystone?.importState?.(msg.state, true);
          pushLog("ZONE", "นำเข้าค่า Mapping JSON สำเร็จ");
          broadcastState();
          break;
        case "TOGGLE_TEST_GRID":
          fx.showTestGrid = typeof msg.value === "boolean" ? msg.value : !fx.showTestGrid;
          pushLog("ZONE", `Test Grid: ${fx.showTestGrid ? "ON" : "OFF"}`);
          broadcastState();
          break;
        case "SET_SCENE_TENSION":
          fx.sceneTension = Math.max(0, Math.min(1, Number(msg.value) || 0));
          broadcastState();
          break;
        case "SET_WATER_SAFE":
          fx.waterSafe = typeof msg.value === "boolean" ? msg.value : !fx.waterSafe;
          pushLog("Q06", fx.waterSafe ? "ปล่อยผลปลอม: ✓ NOT DETECTED" : "รีเซ็ตเป็น SCANNING...");
          broadcastState();
          break;
        case "SET_FACE_SPOT":
          if (msg.patch && typeof msg.patch === "object") {
            fx.faceSpot = { ...fx.faceSpot, ...msg.patch };
            broadcastState();
          }
          break;
        case "Q11_TOGGLE_PLAY": {
          if (q11State.completed) {
            resetQ11Timer(true);
            pushLog("Q11", "เริ่มคลื่นดำกินขอบใหม่ 00:00");
          } else {
            q11State.running = typeof msg.value === "boolean" ? msg.value : !q11State.running;
            q11State.lastWallMs = q11State.running ? performance.now() : null;
            pushLog("Q11", q11State.running ? "เดินเวลาคลื่นดำต่อ" : "พักเวลาคลื่นดำชั่วคราว");
          }
          broadcastState();
          break;
        }
        case "Q11_RESET": {
          const onQ11 = getCueById(activeCueId)?.sceneVisual === "trance_waves";
          resetQ11Timer(onQ11);
          pushLog("Q11", "รีเซ็ตเวลาฉาก 11 เป็น 00:00");
          broadcastState();
          break;
        }
        case "Q11_SET_PROGRESS": {
          const p = Math.max(0, Math.min(1, Number(msg.value) || 0));
          q11State.elapsedSec = p * q11State.durationSec;
          q11State.completed = p >= 1;
          if (q11State.completed) q11State.running = false;
          q11State.lastWallMs = null;
          broadcastState();
          break;
        }
        case "Q11_SET_DURATION": {
          const prevRatio = q11State.elapsedSec / Math.max(1, q11State.durationSec);
          const nextDur = Math.max(10, Math.min(90, Math.round(Number(msg.value) || 30)));
          q11State.durationSec = nextDur;
          q11State.elapsedSec = prevRatio * nextDur;
          q11State.completed = q11State.elapsedSec >= nextDur;
          if (q11State.completed) q11State.running = false;
          q11State.lastWallMs = null;
          pushLog("Q11", `ตั้งระยะเวลาฉาก 11 เป็น ${nextDur} วินาที`);
          broadcastState();
          break;
        }
        case "Q13_SET_STATE": {
          const nextId = String(msg.stateId || q13VoiceCfg.defaultStateId || "default");
          const valid = q13States.find((s) => s.id === nextId);
          if (valid) {
            q13State.activeStateId = valid.id;
            q13State.lastKeyword = msg.keyword || null;
            q13State.triggeredAtMs = performance.now();
            updateQ13MediaVisibility();
            const kwText = msg.keyword ? ` ("${msg.keyword}")` : "";
            pushLog("Q13", `เปลี่ยนฉากเสียง → ${valid.label}${kwText}`);
            showToast(`Q13: ${valid.label}`);
            broadcastState();
          }
          break;
        }
        case "REQUEST_SYNC":
          broadcastState();
          startWebRtcStreamToOperator(false, msg.opSessionId || null);
          break;
        case "RTC_REQUEST_STREAM":
          startWebRtcStreamToOperator(false, msg.opSessionId || null);
          break;
        case "RTC_ANSWER":
          if (rtcPeer && msg.sdp && (!msg.opSessionId || msg.opSessionId === lastRtcOpSessionId)) {
            rtcPeer
              .setRemoteDescription(new RTCSessionDescription(msg.sdp))
              .then(() => {
                for (const c of pendingStageIce) {
                  rtcPeer.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
                }
                pendingStageIce = [];
              })
              .catch(() => {});
          }
          break;
        case "RTC_ICE_FROM_OP":
          if (rtcPeer && msg.candidate && (!msg.opSessionId || msg.opSessionId === lastRtcOpSessionId)) {
            if (rtcPeer.remoteDescription) {
              rtcPeer.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
            } else {
              pendingStageIce.push(msg.candidate);
            }
          }
          break;
        case "RELOAD_STAGE":
          window.location.reload();
          break;
      }
    };
  }

  window.addEventListener("keydown", (ev) => {
    const key = ev.key;
    if (keystone && keystone.active) {
      const step = ev.shiftKey ? 10 : 2;
      if (key === "ArrowLeft") { ev.preventDefault(); keystone.nudgeSelected(-step, 0); return; }
      if (key === "ArrowRight") { ev.preventDefault(); keystone.nudgeSelected(step, 0); return; }
      if (key === "ArrowUp") { ev.preventDefault(); keystone.nudgeSelected(0, -step); return; }
      if (key === "ArrowDown") { ev.preventDefault(); keystone.nudgeSelected(0, step); return; }
      if (key === "Tab") { ev.preventDefault(); keystone.selectNextPoint?.(); return; }
      if (key === "1") { ev.preventDefault(); keystone.setActiveZone?.("center"); return; }
      if (key === "2") { ev.preventDefault(); keystone.setActiveZone?.("left"); return; }
      if (key === "3") { ev.preventDefault(); keystone.setActiveZone?.("right"); return; }
      if (key === "4") { ev.preventDefault(); keystone.setActiveZone?.("platform"); return; }
      if (key === "k" || key === "K") {
        ev.preventDefault();
        const nextMode = keystone.editMode === "corners" ? "mask" : "corners";
        keystone.setEditMode?.(nextMode);
        return;
      }
      if (key === "v" || key === "V") {
        ev.preventDefault();
        keystone.setEditMode?.(keystone.editMode === "content" ? "corners" : "content");
        return;
      }
      if (key === "w" || key === "W") {
        ev.preventDefault();
        const curZ = keystone.getZone?.(keystone.activeZoneId);
        if (curZ) {
          const nextWarp = curZ.warpMode === "upright" ? "warp" : "upright";
          keystone.setZoneWarpMode?.(curZ.id, nextWarp);
          broadcastState();
        }
        return;
      }
      if (key === "r" || key === "R") { ev.preventDefault(); keystone.resetActiveZone?.(); return; }
      if (key === "Escape") { keystone.setActive(false); broadcastState(); return; }
    }

    const matchedCue = CUES.find((c) => c.hotkey === key);
    if (matchedCue) {
      switchCue(matchedCue.id);
    } else if (key === "p" || key === "P") {
      toggleVideoPause();
    } else if (key === "z" || key === "Z") {
      startZoomToLiveBroadcast(getCueById(activeCueId));
    } else if (key === "b" || key === "B") {
      toggleBlackout();
    } else if (key === "g" || key === "G") {
      triggerGlitchPulse(1.0);
    } else if (key === "c" || key === "C") {
      const active = keystone.toggle();
      showToast(active ? "Backdrop Keystone: ON" : "Backdrop Keystone: LOCKED");
      broadcastState();
    } else if (key === "s" || key === "S") {
      keystone.saveCorners();
      showToast("Keystone saved");
    } else if (key === "r" || key === "R") {
      keystone.resetCorners();
      showToast("Keystone reset");
    } else if (key === "d" || key === "D") {
      showDebug = !showDebug;
      debugHudEl.classList.toggle("visible", showDebug);
    } else if (key === "f" || key === "F") {
      toggleFullscreen();
    } else if (key === "m" || key === "M") {
      const mode = tracker.cycleMode();
      showToast(`Tracking: ${mode.toUpperCase()}`);
    } else if (key === "x" || key === "X") {
      tracker.toggleFlipX();
    } else if (key === "y" || key === "Y") {
      tracker.toggleFlipY();
    }
  });

  window.addEventListener("pointerdown", () => tryStartPreshowBgm());
  window.addEventListener("keydown", () => tryStartPreshowBgm());

  window.addEventListener("pointermove", (ev) => {
    lastMouseMoveMs = performance.now();
    wrapperEl.classList.remove("hide-cursor");
    tracker?.handlePointerMove(ev.clientX, ev.clientY);
  });

  new p5((p) => {
    p.setup = () => {
      const canvas = p.createCanvas(STAGE_W, STAGE_H);
      p.pixelDensity(1);
      canvas.parent(containerEl);
      p.frameRate(60);

      keystone = new window.MultiZoneMapper({
        zonesMeta: [
          {
            id: "center",
            label: "ฉากหลังหลัก (CENTER)",
            color: "#38bdf8",
            containerEl,
            stageW: STAGE_W,
            stageH: STAGE_H
          },
          {
            id: "left",
            label: "ปีกซ้าย (LEFT WING)",
            color: "#22c55e",
            containerEl: wingLeftContainerEl,
            stageW: CFG.stage.wingWidth || 512,
            stageH: CFG.stage.wingHeight || 512
          },
          {
            id: "right",
            label: "ปีกขวา (RIGHT WING)",
            color: "#f43f5e",
            containerEl: wingRightContainerEl,
            stageW: CFG.stage.wingWidth || 512,
            stageH: CFG.stage.wingHeight || 512
          },
          {
            id: "platform",
            label: "หน้าแท่นยกพื้น (PLATFORM)",
            color: "#f59e0b",
            containerEl: platformContainerEl,
            stageW: CFG.stage.platformWidth || 1280,
            stageH: CFG.stage.platformHeight || 360
          }
        ],
        presets: CFG.zonePresets,
        defaultPreset: "pearly_3zone",
        stageWrapperEl: wrapperEl,
        overlayEl: keystoneOverlayEl,
        svgEl: keystoneSvgEl,
        bannerEl: keystoneBannerEl,
        storageKey: CFG.storageKeys.multiZone || CFG.storageKeys.keystone,
        onChange: () => broadcastState()
      });

      tracker = new window.StageTracker(CFG, STAGE_W, STAGE_H, keystone);
      tracker.onStreamChange = () => startWebRtcStreamToOperator(true);
      tracker.initCameraAndModel(p);

      initCueMediaPool();
      switchCue(CUES[0] ? CUES[0].id : 0, { initialBoot: true, restartIfNew: true, forcePlay: true });
    };

    function updatePreshowTitleLayer(isPreshowCue, timeSec, visibility) {
      if (!preshowTitleWrap) return;
      if (!isPreshowCue || !fx.preshowTitleVisible || visibility <= 0.01) {
        preshowTitleWrap.style.opacity = "0";
        return;
      }

      // 1. Subtle breathing life
      const breath = 0.91 + 0.09 * Math.sin(timeSec * 0.75);
      const scale = 1.0 + 0.012 * (0.5 + 0.5 * Math.sin(timeSec * 0.45));
      preshowTitleWrap.style.opacity = String(Math.max(0, Math.min(1, visibility * breath)));
      preshowTitleWrap.style.transform = `scale(${scale.toFixed(4)})`;

      // 2. Periodic micro RGB glitch tear (every ~3.8 - 5.6s, crisp stepped 0.22s burst)
      const st = preshowFxState;
      if (timeSec >= st.nextGlitchAt) {
        st.glitchEndAt = timeSec + 0.18 + Math.random() * 0.14;
        st.nextGlitchAt = st.glitchEndAt + 3.4 + Math.random() * 2.4;
      }

      // 3. Periodic "Silencing" censor slash across VOICES (or full title on alternate beat)
      if (timeSec >= st.nextSlashAt) {
        st.slashStartAt = timeSec;
        st.slashTargetVoices = !st.slashTargetVoices;
        // Brief micro-glitch kick right as the censor slash strikes
        st.glitchEndAt = Math.max(st.glitchEndAt, timeSec + 0.16);
        st.nextSlashAt = timeSec + 6.5 + Math.random() * 2.5;
      }

      const inGlitch = timeSec < st.glitchEndAt || fx.glitchPulse > 0.12;
      if (inGlitch) {
        // Stepped 15fps glitch cadence so tears feel crisp and mechanical, not smooth/wobbly
        const step = Math.floor(timeSec * 16);
        if (step !== st.lastGlitchStep) {
          st.lastGlitchStep = step;
          const topA = 41 + Math.random() * 8;
          const botA = Math.max(40, 100 - (topA + 3 + Math.random() * 6));
          const dxA = (Math.random() > 0.5 ? 1 : -1) * (4 + Math.random() * 9);
          preshowTitleCyan.style.clipPath = `inset(${topA.toFixed(1)}% 0 ${botA.toFixed(1)}% 0)`;
          preshowTitleCyan.style.transform = `translate3d(${dxA.toFixed(1)}px, 0, 0)`;
          preshowTitleCyan.style.opacity = "0.78";

          const topB = 44 + Math.random() * 14;
          const botB = Math.max(36, 100 - (topB + 2 + Math.random() * 5));
          const dxB = -dxA * (0.7 + Math.random() * 0.6);
          preshowTitleRed.style.clipPath = `inset(${topB.toFixed(1)}% 0 ${botB.toFixed(1)}% 0)`;
          preshowTitleRed.style.transform = `translate3d(${dxB.toFixed(1)}px, 0, 0)`;
          preshowTitleRed.style.opacity = "0.75";

          const baseJitter = (Math.random() - 0.5) * 4;
          preshowTitleBase.style.transform = `translate3d(${baseJitter.toFixed(1)}px, 0, 0)`;
          preshowTitleBase.style.opacity = Math.random() > 0.3 ? "0.9" : "0.68";
        }
      } else if (st.lastGlitchStep !== -1) {
        st.lastGlitchStep = -1;
        preshowTitleCyan.style.opacity = "0";
        preshowTitleRed.style.opacity = "0";
        preshowTitleBase.style.transform = "translate3d(0, 0, 0)";
        preshowTitleBase.style.opacity = "1";
      }

      // Update organic dry-brush crimson ink slash painting across VOICES or SILENCED
      const slashT = timeSec - st.slashStartAt;
      if (slashT >= 0 && slashT <= st.slashDur) {
        const leftPct = st.slashTargetVoices ? "53.0%" : "19.8%";
        const widthPct = st.slashTargetVoices ? "28.5%" : "35.5%";
        preshowBrushSlash.style.left = leftPct;
        preshowBrushSlash.style.width = widthPct;

        let revealPct = 100;
        let op = 1;
        if (slashT < 0.22) {
          // Organic brush stroke paints itself left -> right
          const u = slashT / 0.22;
          revealPct = (1 - Math.pow(1 - u, 3)) * 100;
          op = 0.96;
        } else if (slashT < 1.05) {
          revealPct = 100;
          op = 0.92 + 0.06 * Math.sin(slashT * 18);
        } else {
          // Gently fades out back into dark mist
          const u = (slashT - 1.05) / (st.slashDur - 1.05);
          revealPct = 100;
          op = Math.max(0, (1 - u) * 0.94);
        }
        const rightClip = Math.max(0, 100 - revealPct);
        preshowBrushSlash.style.clipPath = `inset(0 ${rightClip.toFixed(1)}% 0 0)`;
        preshowBrushSlash.style.opacity = String(op.toFixed(3));
      } else {
        preshowBrushSlash.style.opacity = "0";
      }
    }

    function drawLivingHoldOverlay(ctx, vid, timeSec, visibility) {
      // Gentle Ken Burns slow breathing zoom (1.00 -> 1.032) so final frame feels alive
      const nowSec = performance.now() / 1000;
      const elapsed = livingHoldStartSec ? Math.max(0, nowSec - livingHoldStartSec) : 0;
      const zoom = 1.0 + 0.016 * (1 - Math.cos(elapsed * 0.28));
      const panX = Math.sin(elapsed * 0.19) * 6;
      const panY = Math.cos(elapsed * 0.15) * 4;
      vid.style.transform = `scale(${zoom.toFixed(4)}) translate3d(${panX.toFixed(1)}px, ${panY.toFixed(1)}px, 0)`;

      ctx.save();
      // Subtle broadcast scanlines
      ctx.fillStyle = `rgba(0, 0, 0, ${0.1 * visibility})`;
      for (let y = 0; y < STAGE_H; y += 4) {
        ctx.fillRect(0, y, STAGE_W, 1);
      }

      // Soft moving horizontal scan bar
      const barY = ((timeSec * 65) % (STAGE_H + 140)) - 70;
      const barGrad = ctx.createLinearGradient(0, barY - 45, 0, barY + 45);
      barGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
      barGrad.addColorStop(0.5, `rgba(255, 255, 255, ${0.045 * visibility})`);
      barGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = barGrad;
      ctx.fillRect(0, barY - 45, STAGE_W, 90);

      // Subtle edge vignette
      const edgeVig = ctx.createRadialGradient(
        STAGE_W * 0.5, STAGE_H * 0.5, STAGE_H * 0.34,
        STAGE_W * 0.5, STAGE_H * 0.5, STAGE_W * 0.68
      );
      edgeVig.addColorStop(0, "rgba(0, 0, 0, 0)");
      edgeVig.addColorStop(1, `rgba(0, 0, 0, ${0.42 * visibility})`);
      ctx.fillStyle = edgeVig;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);

      // Subtle pulsing ● LIVE broadcast tally in top-left corner
      const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(timeSec * 3.4));
      ctx.fillStyle = `rgba(10, 12, 16, ${0.58 * visibility})`;
      ctx.fillRect(36, 30, 88, 26);
      ctx.fillStyle = `rgba(239, 68, 68, ${pulse * visibility})`;
      ctx.beginPath();
      ctx.arc(52, 43, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '700 12px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = `rgba(240, 244, 248, ${0.85 * visibility})`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText("LIVE", 66, 43.5);
      ctx.restore();
    }

    p.draw = () => {
      const dt = Math.min(0.05, p.deltaTime / 1000 || 1 / 60);
      const timeSec = p.millis() / 1000;

      // Advance Real Broadcast Intro Video + Hold-Start Focus-In transition
      let dipCurtainAlpha = 0.0;
      if (dipAnim) {
        dipAnim.phaseElapsed += dt;
        const smoothstep = (u) => {
          const c = Math.max(0, Math.min(1, u));
          return c * c * (3 - 2 * c);
        };

        if (dipAnim.phase === "fade_out") {
          dipCurtainAlpha = smoothstep(dipAnim.phaseElapsed / dipAnim.fadeOutDur);
          if (dipAnim.phaseElapsed >= dipAnim.fadeOutDur) {
            // Pause previous cue cleanly while dark
            for (const entry of mediaBySrc.values()) {
              if (entry.type === "video" && !entry.el.paused) entry.el.pause();
              entry.el.style.opacity = "0";
            }
            dipAnim.phase = dipAnim.introVid ? "start_intro" : "reveal";
            dipAnim.phaseElapsed = 0;
          }
        }

        if (dipAnim.phase === "start_intro" && dipAnim.introVid) {
          const iv = dipAnim.introVid;
          activeCueId = dipAnim.targetCue.id;
          for (const entry of mediaBySrc.values()) {
            entry.el.style.opacity = "0";
            if (entry.type === "video" && !entry.el.paused) entry.el.pause();
          }
          iv.currentTime = 0;
          iv.muted = !fx.countdownBeepEnabled;
          iv.style.opacity = String(isBlackout ? 0 : fx.dimmer);
          iv.play().catch(() => {
            // Fallback if unmuted autoplay is blocked: retry muted so visual never freezes
            iv.muted = true;
            iv.play().catch(() => {});
          });
          dipAnim.phase = "intro_playing";
          dipAnim.phaseElapsed = 0;
          dipCurtainAlpha = 0.0;
          broadcastState();
        } else if (dipAnim.phase === "intro_playing" && dipAnim.introVid) {
          const iv = dipAnim.introVid;
          const masterVis = isBlackout ? 0 : fx.dimmer;
          iv.style.opacity = String(masterVis);
          dipCurtainAlpha = 0.0;

          // Pre-warm target video decoder 1.2s before flash while hidden strictly behind opaque introVid (z-index: 3)
          if (!dipAnim.prewarmed && iv.currentTime >= Math.max(0, dipAnim.flashStartTime - 1.2)) {
            dipAnim.prewarmed = true;
            const tv = dipAnim.targetEntry.el;
            const animRef = dipAnim;
            tv.style.transition = "none";
            tv.style.transform = "scale(1)";
            tv.style.filter = "";
            tv.style.opacity = String(masterVis);
            tv.muted = true;
            tv.currentTime = 0;
            const p = tv.play();
            if (p && typeof p.then === "function") {
              p.then(() => {
                if (dipAnim === animRef && !animRef.playReleased) {
                  tv.pause();
                  tv.currentTime = 0;
                }
              }).catch(() => {});
            }
          }

          // Launch target newspaper video right underneath peak white camera flash (zero freeze, zero decoder jolt)
          if (iv.currentTime >= dipAnim.flashStartTime) {
            const tv = dipAnim.targetEntry.el;
            activeCueId = dipAnim.targetCue.id;
            tv.style.transition = "none";
            tv.style.transform = "scale(1)";
            tv.style.filter = "";
            tv.style.opacity = String(masterVis);
            if (!dipAnim.playReleased && dipAnim.targetCue.autoPlay) {
              dipAnim.playReleased = true;
              tv.currentTime = 0;
              tv.muted = !fx.countdownBeepEnabled || videoMuted;
              tv.play().catch(() => {
                tv.muted = true;
                tv.play().catch(() => {});
              });
            }
            dipAnim.phase = "flash_crossfade";
            dipAnim.phaseElapsed = 0;
            broadcastState();
          }
        } else if (dipAnim.phase === "flash_crossfade" && dipAnim.introVid) {
          const iv = dipAnim.introVid;
          const masterVis = isBlackout ? 0 : fx.dimmer;
          dipCurtainAlpha = 0.0;
          const u = smoothstep(dipAnim.phaseElapsed / dipAnim.flashFadeDur);
          iv.style.opacity = String(masterVis * (1 - u));
          dipAnim.targetEntry.el.style.opacity = String(masterVis);
          if (dipAnim.phaseElapsed >= dipAnim.flashFadeDur) {
            iv.style.opacity = "0";
            iv.pause();
            iv.currentTime = 0;
            dipAnim = null;
            broadcastState();
          }
        } else if (dipAnim.phase === "reveal") {
          if (dipAnim.phaseElapsed <= dt * 1.5 && dipAnim.targetEntry.el.style.opacity === "0") {
            activeCueId = dipAnim.targetCue.id;
            updateMediaVisibility("none");
            dipAnim.targetEntry.el.style.transform = "scale(1.03)";
            dipAnim.targetEntry.el.style.filter = "blur(5px) brightness(0.9)";
            broadcastState();
          }
          const t = dipAnim.phaseElapsed;
          if (t < dipAnim.focusDur) {
            const u = smoothstep(t / dipAnim.focusDur);
            dipCurtainAlpha = 1.0 - u;
            const sc = 1.03 - 0.03 * u;
            const bl = 5.0 * (1.0 - u);
            const br = 0.9 + 0.1 * u;
            dipAnim.targetEntry.el.style.transform = `scale(${sc.toFixed(4)})`;
            dipAnim.targetEntry.el.style.filter = `blur(${bl.toFixed(2)}px) brightness(${br.toFixed(3)})`;
          } else if (t < dipAnim.readHoldDur) {
            dipCurtainAlpha = 0.0;
            dipAnim.targetEntry.el.style.transform = "scale(1)";
            dipAnim.targetEntry.el.style.filter = "";
          } else {
            dipAnim.targetEntry.el.style.transform = "scale(1)";
            dipAnim.targetEntry.el.style.filter = "";
            if (!dipAnim.playReleased && dipAnim.targetCue.autoPlay) {
              dipAnim.playReleased = true;
              dipAnim.targetEntry.el.muted = !fx.countdownBeepEnabled || videoMuted;
              dipAnim.targetEntry.el.play().catch(() => {
                dipAnim.targetEntry.el.muted = true;
                dipAnim.targetEntry.el.play().catch(() => {});
              });
            }
            dipAnim = null;
            broadcastState();
          }
        }
      }

      const cue = getCueById(activeCueId);
      const hasActiveMedia = Boolean(
        (cue?.mediaSrc && mediaBySrc.has(cue.mediaSrc)) || cue?.kind === "voice_trigger"
      );

      if (hasActiveMedia) {
        p.clear(); // Transparent canvas over active video/image backdrop
      } else {
        p.background(0, 0, 0);
      }

      tracker.update();

      if (fx.glitchPulse > 0) {
        fx.glitchPulse = Math.max(0, fx.glitchPulse - dt * 2.6);
      }

      const targetBlackout = isBlackout ? 1.0 : 0.0;
      if (fx.transitionMode === "cut") {
        blackoutAlpha = targetBlackout;
      } else {
        blackoutAlpha += (targetBlackout - blackoutAlpha) * Math.min(1, dt * 8);
      }
      const masterVisibility = (1.0 - blackoutAlpha) * fx.dimmer;

      const ctx = p.drawingContext;

      // Q00 Pre-Show true-4K DOM title overlay (fades down smoothly with dipCurtainAlpha)
      const isPreshowActive = cue?.kind === "preshow_loop" && (!dipAnim || dipAnim.phase === "fade_out");
      updatePreshowTitleLayer(isPreshowActive, timeSec, masterVisibility * (1 - dipCurtainAlpha));

      // Q00 Pre-Show BGM smooth volume ramp (fades in calmly on Q00, fades out smoothly into Q01 or Blackout)
      const shouldPlayBgm = cue?.kind === "preshow_loop" && !dipAnim && !isBlackout && fx.preshowBgmEnabled;
      const targetBgmVol = shouldPlayBgm ? PRESHOW_BGM_MAX_VOL * fx.dimmer : 0;
      const fadeSpeed = shouldPlayBgm ? 0.55 : 2.2; // Gentle 1s fade-in, crisp 0.45s fade-out into Q01
      if (shouldPlayBgm && preshowBgmEl.paused) {
        preshowBgmEl.play().catch(() => {});
      }
      if (Math.abs(targetBgmVol - preshowBgmVol) > 0.002) {
        const step = fadeSpeed * dt;
        if (preshowBgmVol < targetBgmVol) preshowBgmVol = Math.min(targetBgmVol, preshowBgmVol + step);
        else preshowBgmVol = Math.max(targetBgmVol, preshowBgmVol - step);
        preshowBgmEl.volume = Math.max(0, Math.min(1, preshowBgmVol));
      } else if (!shouldPlayBgm && preshowBgmVol <= 0.002 && !preshowBgmEl.paused) {
        preshowBgmVol = 0;
        preshowBgmEl.volume = 0;
        preshowBgmEl.pause();
      }

      // Q01 Auto-Zoom into Politician 16:9 Box near end of 33s newspaper (32.45s)
      const activeMedia = getActiveMediaEntry();
      if (
        cue?.autoZoomOnEnd &&
        cue?.liveBroadcastSrc &&
        !liveZoomAnim &&
        !liveBroadcastActive &&
        !dipAnim &&
        activeMedia?.type === "video" &&
        !activeMedia.el.paused &&
        activeMedia.el.duration > 5 &&
        activeMedia.el.currentTime >= activeMedia.el.duration - 0.55
      ) {
        startZoomToLiveBroadcast(cue);
      }

      // Advance Optical Zoom-Into-Live-Broadcast Transition (Newspaper -> Politician 16:9 Box -> LIVE NEWS)
      if (liveZoomAnim) {
        liveZoomAnim.elapsed += dt;
        const u = Math.max(0, Math.min(1, liveZoomAnim.elapsed / liveZoomAnim.dur));
        // Smooth easeInOutCubic for real cinema lens zoom momentum
        const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
        const sc = 1.0 + (liveZoomAnim.targetScale - 1.0) * ease;
        liveZoomAnim.newsEl.style.transformOrigin = `${liveZoomAnim.ox.toFixed(2)}% ${liveZoomAnim.oy.toFixed(2)}%`;
        liveZoomAnim.newsEl.style.transform = `scale(${sc.toFixed(4)})`;

        // Slight optical motion blur at peak zoom velocity
        const vel = Math.sin(u * Math.PI);
        const blurPx = vel * 2.2;
        liveZoomAnim.newsEl.style.filter = blurPx > 0.1 ? `blur(${blurPx.toFixed(2)}px)` : "";

        // Crossfade in the Live Field Broadcast smoothly from u = 0.42 -> 0.96
        const lb = liveZoomAnim.liveEntry;
        if (u >= 0.42) {
          if (!liveZoomAnim.liveStarted) {
            liveZoomAnim.liveStarted = true;
            if (lb.type === "video") {
              lb.el.currentTime = 0;
              lb.el.muted = !fx.countdownBeepEnabled || videoMuted;
              lb.el.play().catch(() => {
                lb.el.muted = true;
                lb.el.play().catch(() => {});
              });
            }
          }
          const fu = Math.max(0, Math.min(1, (u - 0.42) / 0.54));
          const fSmooth = fu * fu * (3 - 2 * fu);
          lb.el.style.opacity = String(masterVisibility * fSmooth);
          const settleScale = 1.06 - 0.06 * fSmooth;
          const rackBlur = (1 - fSmooth) * 3.5;
          lb.el.style.transform = `scale(${settleScale.toFixed(4)})`;
          lb.el.style.filter = rackBlur > 0.1 ? `blur(${rackBlur.toFixed(2)}px)` : "";
        }

        if (u >= 1.0) {
          lb.el.style.opacity = String(masterVisibility);
          lb.el.style.transform = "scale(1)";
          lb.el.style.filter = "";
          liveZoomAnim.newsEl.style.filter = "";
          if (!liveZoomAnim.newsEl.paused) liveZoomAnim.newsEl.pause();
          liveZoomAnim = null;
          liveBroadcastActive = true;
          broadcastState();
        }
      }

      // Sync real Pixabay Wing video loops & Center Screen-Blend Glitch overlay
      updateWingAndOverlayMedia(cue, masterVisibility * (1 - dipCurtainAlpha));

      // Q01/Q02 Living Hold overlay when non-looping video reaches end frame (only when not in Live Broadcast mode)
      if (
        cue?.livingHoldOnEnd &&
        !liveBroadcastActive &&
        !liveZoomAnim &&
        activeMedia?.type === "video" &&
        activeMedia.el.ended &&
        masterVisibility > 0.01
      ) {
        drawLivingHoldOverlay(ctx, activeMedia.el, timeSec, masterVisibility);
      }

      // Q02 News Cut / Strobe or Manual Hold Cut overlay
      if (hasActiveMedia && masterVisibility > 0.01) {
        let cutToBlackNow = fx.manualCutHold;
        if (!cutToBlackNow && fx.cutStrobeActive) {
          const cycle = (timeSec * fx.cutStrobeRateHz) % 1.0;
          cutToBlackNow = cycle > 0.48;
          if (cutToBlackNow !== lastStrobeBlack) {
            lastStrobeBlack = cutToBlackNow;
            if (!cutToBlackNow) {
              fx.glitchPulse = Math.max(fx.glitchPulse, 0.35);
            }
          }
        }
        if (cutToBlackNow) {
          ctx.fillStyle = "#000000";
          ctx.fillRect(0, 0, STAGE_W, STAGE_H);
        }
      }

      // Advance Scene 11 wall-clock timer (holds pure black at 100% until operator fires Q12)
      const nowWallMs = performance.now();
      if (cue?.sceneVisual === "trance_waves" && q11State.running && !q11State.completed && !isBlackout) {
        if (q11State.lastWallMs !== null) {
          const wallDt = Math.min(0.25, Math.max(0, (nowWallMs - q11State.lastWallMs) / 1000));
          q11State.elapsedSec = Math.min(q11State.durationSec, q11State.elapsedSec + wallDt);
          if (q11State.elapsedSec >= q11State.durationSec) {
            q11State.elapsedSec = q11State.durationSec;
            q11State.completed = true;
            q11State.running = false;
            pushLog("Q11", `ครบ ${q11State.durationSec} วินาที · จอดำสนิท 100% (รอคิว Q12)`);
            broadcastState();
          }
        }
        q11State.lastWallMs = nowWallMs;
      } else {
        q11State.lastWallMs = null;
      }

      // Procedural Center Backdrop Visuals (Q02 ERROR overlay + Q04..Q12 Pearly's 12-scene engine)
      const stageRenderState = {
        timeSec,
        tension: fx.sceneTension,
        waterSafe: fx.waterSafe,
        faceSpot: fx.faceSpot,
        q11: getQ11Payload(),
        q13: getQ13Payload(),
        visibility: masterVisibility * (1 - dipCurtainAlpha),
        trackerVideo: tracker?.video?.elt || null,
        actors: tracker
          ? tracker.actors.map((a) => ({
              x: a.x / STAGE_W,
              y: a.y / STAGE_H,
              vx: (a.vx || 0) / STAGE_W,
              vy: (a.vy || 0) / STAGE_H,
              radius: (a.radius || 120) / STAGE_W,
              speed: Math.min(1, Math.hypot(a.vx || 0, a.vy || 0) / 16)
            }))
          : []
      };

      if (window.SV_STAGE_ZONES) {
        const useQ11Multiply = Boolean(
          cue?.sceneVisual === "trance_waves" &&
          cue?.inkMaskSrc &&
          !fx.showTestGrid &&
          !keystone?.active
        );
        p.canvas?.classList.toggle("q11-multiply-canvas", useQ11Multiply);
        wingLeftCanvas?.classList.toggle("q11-multiply-canvas", useQ11Multiply);
        wingRightCanvas?.classList.toggle("q11-multiply-canvas", useQ11Multiply);
        platformCanvas?.classList.toggle("q11-multiply-canvas", useQ11Multiply);

        if (fx.showTestGrid) {
          window.SV_STAGE_ZONES.drawTestGrid(ctx, STAGE_W, STAGE_H, "center", "#38bdf8", "CENTER BACKDROP");
        } else if (cue?.sceneVisual) {
          window.SV_STAGE_ZONES.drawCenterScene(ctx, STAGE_W, STAGE_H, cue, stageRenderState);
        }

        // Render Left & Right Draped Wings in lockstep
        const wingW = CFG.stage.wingWidth || 512;
        const wingH = CFG.stage.wingHeight || 512;
        if (wingLeftCtx) {
          window.SV_STAGE_ZONES.drawWingScene(wingLeftCtx, wingW, wingH, "left", cue, {
            ...stageRenderState,
            showTestGrid: fx.showTestGrid,
            zoneColor: "#22c55e",
            zoneLabel: "LEFT WING"
          });
        }
        if (wingRightCtx) {
          window.SV_STAGE_ZONES.drawWingScene(wingRightCtx, wingW, wingH, "right", cue, {
            ...stageRenderState,
            showTestGrid: fx.showTestGrid,
            zoneColor: "#f43f5e",
            zoneLabel: "RIGHT WING"
          });
        }
        if (platformCtx && window.SV_STAGE_ZONES.drawPlatformScene) {
          const platW = CFG.stage.platformWidth || 1280;
          const platH = CFG.stage.platformHeight || 360;
          window.SV_STAGE_ZONES.drawPlatformScene(platformCtx, platW, platH, cue, {
            ...stageRenderState,
            showTestGrid: fx.showTestGrid,
            zoneColor: "#f59e0b",
            zoneLabel: "RAISED PLATFORM"
          });
        }

        // Render Dynamic Multi-Surface / Isometric Cube faces in lockstep at 60fps
        const customSurfaces = keystone?.getCustomSurfaces?.() || [];
        if (customSurfaces.length > 0) {
          const vis = masterVisibility * (1 - dipCurtainAlpha);
          const drawCover = (c2d, srcEl, dw, dh) => {
            const sw = srcEl.videoWidth || srcEl.naturalWidth || srcEl.width || 0;
            const sh = srcEl.videoHeight || srcEl.naturalHeight || srcEl.height || 0;
            if (!sw || !sh) return;
            const sr = sw / sh;
            const dr = dw / dh;
            let sx = 0, sy = 0, cw = sw, ch = sh;
            if (sr > dr) {
              cw = sh * dr;
              sx = (sw - cw) * 0.5;
            } else {
              ch = sw / dr;
              sy = (sh - ch) * 0.5;
            }
            c2d.drawImage(srcEl, sx, sy, cw, ch, 0, 0, dw, dh);
          };

          for (const surf of customSurfaces) {
            if (!surf.enabled || !surf.ctx) continue;
            const c2d = surf.ctx;
            const sw = surf.stageW;
            const sh = surf.stageH;
            if (fx.showTestGrid) {
              window.SV_STAGE_ZONES.drawTestGrid(c2d, sw, sh, surf.id, surf.color, surf.label);
              continue;
            }
            c2d.save();
            c2d.fillStyle = "#000000";
            c2d.fillRect(0, 0, sw, sh);
            if (vis > 0.01) {
              c2d.globalAlpha = vis;
              const srcKind = surf.source || "left";
              let mediaEntry = null;
              let procCanvas = null;
              if (srcKind === "left") {
                mediaEntry = cue?.leftMediaSrc ? wingLeftMediaBySrc.get(cue.leftMediaSrc) : null;
                procCanvas = wingLeftCanvas;
              } else if (srcKind === "right") {
                mediaEntry = cue?.rightMediaSrc ? wingRightMediaBySrc.get(cue.rightMediaSrc) : null;
                procCanvas = wingRightCanvas;
              } else if (srcKind === "platform") {
                mediaEntry = cue?.platformMediaSrc ? platformMediaBySrc.get(cue.platformMediaSrc) : null;
                procCanvas = platformCanvas;
              } else {
                mediaEntry = cue?.mediaSrc ? mediaBySrc.get(cue.mediaSrc) : null;
                procCanvas = p.canvas;
              }

              if (mediaEntry?.el) {
                const isReady = mediaEntry.type === "video" ? mediaEntry.el.readyState >= 2 : mediaEntry.el.complete;
                if (isReady) {
                  try { drawCover(c2d, mediaEntry.el, sw, sh); } catch (_) {}
                }
              }
              if (procCanvas) {
                try { drawCover(c2d, procCanvas, sw, sh); } catch (_) {}
              }
            }
            c2d.restore();
          }
        }
      }

      // Global Broadcast Glitch Pulse Overlay [G]
      if (masterVisibility > 0.01 && fx.glitchPulse > 0.05) {
        ctx.fillStyle = `rgba(255, 35, 65, ${fx.glitchPulse * 0.22 * masterVisibility})`;
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = `rgba(255, 255, 255, ${fx.glitchPulse * 0.32 * masterVisibility})`;
          ctx.fillRect(0, Math.random() * STAGE_H, STAGE_W, 2 + Math.random() * 14);
        }
      }

      // Smooth fade-to-black overlay during Blackout or Dip-to-Black Transition
      const combinedBlackOverlay = Math.max(blackoutAlpha, dipCurtainAlpha);
      if (combinedBlackOverlay > 0.01) {
        ctx.fillStyle = `rgba(0, 0, 0, ${combinedBlackOverlay})`;
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      }

      // Keystone calibration alignment grid
      if (keystone.active && !fx.showTestGrid) {
        p.push();
        p.stroke(56, 189, 248, 95);
        p.strokeWeight(1);
        for (let i = 1; i < 8; i++) p.line((i / 8) * STAGE_W, 0, (i / 8) * STAGE_W, STAGE_H);
        for (let j = 1; j < 6; j++) p.line(0, (j / 6) * STAGE_H, STAGE_W, (j / 6) * STAGE_H);
        p.noFill();
        p.stroke(56, 189, 248, 210);
        p.strokeWeight(3);
        p.rect(1.5, 1.5, STAGE_W - 3, STAGE_H - 3);
        p.pop();
      }

      if (!keystone.active && performance.now() - lastMouseMoveMs > 2500) {
        wrapperEl.classList.add("hide-cursor");
      }

      if (showDebug) {
        const t = tracker.getStatusSummary();
        const v = getVideoStatePayload();
        document.getElementById("hud-fps").textContent = `${Math.round(p.frameRate())} fps`;
        document.getElementById("hud-scene").textContent = `${cue?.code || activeCueId} (${fx.transitionMode.toUpperCase()})`;
        document.getElementById("hud-video").textContent = v.hasVideo
          ? `${v.paused ? "FREEZE" : "PLAY"} ${formatSec(v.currentTime)}/${formatSec(v.duration)}`
          : "NONE";
        document.getElementById("hud-mode").textContent = t.mode.toUpperCase();
        document.getElementById("hud-model").textContent = t.modelReady ? "Ready" : t.cameraError || "Standby";
        document.getElementById("hud-actors").textContent = `${t.actorCount} detected`;
        document.getElementById("hud-flip").textContent = `X:${t.flipX ? "ON" : "OFF"} Y:${t.flipY ? "ON" : "OFF"}`;
        tracker.drawDebugPreview(debugVideoCanvas);
      }

      currentFps = p.frameRate() || 60;
      const now = performance.now();
      if (now - lastTrackSyncMs >= 18) {
        lastTrackSyncMs = now;
        broadcastFastTracking();
      }
      if (now - lastSyncMs > 180) {
        lastSyncMs = now;
        broadcastState();
      }
    };
  });
})();
