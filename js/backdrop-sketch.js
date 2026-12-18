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
    countdownBeepEnabled: true // Controls audio of Q01 real broadcast intro video
  };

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
  const mediaLayerEl = document.getElementById("media-backdrop-layer");
  const keystoneOverlayEl = document.getElementById("keystone-overlay");
  const keystoneSvgEl = document.getElementById("keystone-svg");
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
        // Pre-Show loop uses separate BGM; news/show videos play unmuted when Intro/SFX audio is enabled
        el.muted = cue.kind === "preshow_loop" ? true : !fx.countdownBeepEnabled || videoMuted;
        el.playsInline = true;
        el.className = "media-slot";
        el.addEventListener("loadedmetadata", () => broadcastState());
        el.addEventListener("ended", () => {
          livingHoldStartSec = performance.now() / 1000;
          pushLog("VIDEO", "เล่นวิดีโอจบไฟล์แล้ว (เปิดโหมดค้างแบบมีชีวิต)");
          broadcastState();
        });
        el.addEventListener("play", () => {
          livingHoldStartSec = null;
          el.style.transform = "scale(1)";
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
  }

  function getActiveMediaEntry() {
    const cue = getCueById(activeCueId);
    if (!cue || !cue.mediaSrc) return null;
    return mediaBySrc.get(cue.mediaSrc) || null;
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
    activeCueId = targetCue.id;
    isBlackout = false;
    fx.manualCutHold = false;
    fx.cutStrobeActive = targetCue.kind === "video_cut";
    applyCueTracking(targetCue);

    if (targetCue.kind === "blackout_cut" || targetCue.kind === "blank") {
      for (const entry of mediaBySrc.values()) {
        if (entry.type === "video" && !entry.el.paused) {
          entry.el.pause();
        }
      }
    } else if (targetCue.mediaSrc) {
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
          entry.el.muted = targetCue.kind === "preshow_loop" ? true : !fx.countdownBeepEnabled || videoMuted;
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
    const entry = getActiveMediaEntry();
    if (!entry || entry.type !== "video") return;
    const vid = entry.el;
    if (vid.paused) {
      if (vid.ended) vid.currentTime = 0;
      vid.play().catch(() => {});
      pushLog("PLAY", `เล่นวิดีโอต่อที่ ${formatSec(vid.currentTime)}`);
    } else {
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
    const vid = entry.el;
    vid.currentTime = 0;
    vid.play().catch(() => {});
    pushLog("RESTART", "เริ่มวิดีโอใหม่ที่ 00:00");
    broadcastState();
  }

  function seekVideo(seconds) {
    const entry = getActiveMediaEntry();
    if (!entry || entry.type !== "video") return;
    const vid = entry.el;
    const maxDur = Number.isFinite(vid.duration) ? vid.duration : seconds;
    vid.currentTime = Math.max(0, Math.min(maxDur, Number(seconds) || 0));
    broadcastState();
  }

  function resumeFrozenFrame() {
    if (frozenTimeSec === null) return;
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
    const entry = getActiveMediaEntry();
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
        calibrationActive: keystone ? keystone.active : false,
        fx: { ...fx },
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
              const isPreshow = CUES.some((c) => c.mediaSrc === src && c.kind === "preshow_loop");
              entry.el.muted = isPreshow ? true : !fx.countdownBeepEnabled;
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
          }
          break;
        case "RESET_KEYSTONE":
          if (!msg.target || msg.target === "backdrop") {
            keystone?.resetCorners();
          }
          break;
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
      if (key === "Tab") { ev.preventDefault(); keystone.selectCorner((keystone.selectedCorner + 1) % 4); return; }
      if (key === "Escape") { keystone.setActive(false); return; }
    }

    const matchedCue = CUES.find((c) => c.hotkey === key);
    if (matchedCue) {
      switchCue(matchedCue.id);
    } else if (key === "p" || key === "P") {
      toggleVideoPause();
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

      keystone = new window.KeystoneCalibrator({
        stageW: STAGE_W,
        stageH: STAGE_H,
        containerEl,
        overlayEl: keystoneOverlayEl,
        svgEl: keystoneSvgEl,
        storageKey: CFG.storageKeys.keystone,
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
      const hasActiveMedia = Boolean(cue?.mediaSrc && mediaBySrc.has(cue.mediaSrc));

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

      // Q01/Q02 Living Hold overlay when non-looping video reaches end frame
      const activeMedia = getActiveMediaEntry();
      if (
        cue?.livingHoldOnEnd &&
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
      if (keystone.active) {
        p.push();
        p.stroke(0, 255, 170, 95);
        p.strokeWeight(1);
        for (let i = 1; i < 8; i++) p.line((i / 8) * STAGE_W, 0, (i / 8) * STAGE_W, STAGE_H);
        for (let j = 1; j < 6; j++) p.line(0, (j / 6) * STAGE_H, STAGE_W, (j / 6) * STAGE_H);
        p.noFill();
        p.stroke(0, 255, 170, 210);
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
