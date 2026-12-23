/**
 * Silenced Voices — Real-Time Stage Tracking Module
 * Supports:
 *  1) "bodypose": ml5.js v1 MoveNet (MULTIPOSE_LIGHTNING) — prioritizes ankle/floor position
 *  2) "motion":   Fast frame-difference centroid tracker — reliable in dim Black Box lighting
 *  3) "mouse":    Pointer simulation — zero-camera testing on laptop/TV
 */
(function (global) {
  class StageTracker {
    constructor(config, stageW, stageH, keystone) {
      this.cfg = config.tracking;
      this.storageKey = config.storageKeys.trackingSettings;
      this.stageW = stageW;
      this.stageH = stageH;
      this.keystone = keystone;

      const saved = this.loadSettings();
      this.mode = this.cfg.defaultMode || saved.mode || "off";
      this.flipX = saved.flipX !== undefined ? saved.flipX : true;
      this.flipY = saved.flipY !== undefined ? saved.flipY : false;
      this.roiTop = typeof saved.roiTop === "number" ? saved.roiTop : 0.0;
      this.clipOutsideQuad = saved.clipOutsideQuad !== undefined ? saved.clipOutsideQuad : true;

      // Custom 4-corner Camera-to-Stage coordinate quad [TL, TR, BR, BL] in 0..1 preview space
      this.cameraQuad =
        Array.isArray(saved.cameraQuad) && saved.cameraQuad.length === 4
          ? saved.cameraQuad
          : this.defaultCameraQuad();
      this.camHomography = this.computeCamToStageHomography(this.cameraQuad);

      // Color / LED beacon tracking state (for AiNex / Kebbi / markers)
      this.targetRgb = saved.targetRgb || { r: 255, g: 80, b: 20 };
      this.targetHsv = this.rgbToHsv(this.targetRgb.r, this.targetRgb.g, this.targetRgb.b);
      this.colorTolerance = 26;

      this.video = null;
      this.mediaStream = null;
      this.videoReady = false;
      this.cameraError = null;
      this.p5Instance = null;
      this.selectedDeviceId = "";
      this.availableCameras = [];
      this.onStreamChange = null;
      this.detectLoopTimer = null;
      this.detectBusy = false;

      // Compact sharp offscreen canvas for fast, non-stuttering live preview to Operator Console
      this.previewCanvas = document.createElement("canvas");
      this.previewCanvas.width = 400;
      this.previewCanvas.height = 225;
      this.previewCtx = this.previewCanvas.getContext("2d");

      // Fast 320x180 offscreen canvas for real-time MediaPipe GPU / ml5 BodyPose skeleton inference
      this.aiCanvas = document.createElement("canvas");
      this.aiCanvas.width = 320;
      this.aiCanvas.height = 180;
      this.aiCtx = this.aiCanvas.getContext("2d");
      this.lastInferMs = 0;
      this.handEngine = "";
      this.mpHandLandmarker = null;
      this.lastMpTimestamp = 0;
      this.lastVideoTime = -1;
      this.vfcHandle = null;
      this.vfcVideo = null;
      this.detectSessionId = 0;

      this.bodyPose = null;
      this.modelReady = false;
      this.modelLoading = false;
      this.rawPoses = [];

      // Native MediaPipe Tasks Vision GPU HandLandmarker (primary) + ml5 HandPose fallback
      this.handPose = null;
      this.handModelReady = false;
      this.handModelLoading = false;
      this.rawHands = [];

      // Motion & Robot Background Subtraction buffer
      this.motionCanvas = document.createElement("canvas");
      this.motionCanvas.width = 160;
      this.motionCanvas.height = 90;
      this.motionCtx = this.motionCanvas.getContext("2d", { willReadFrequently: true });
      this.prevFrame = null;
      this.bgFrame = null; // Captured empty-stage reference for dark/black robot tracking (Hiwonder AiNex)
      this.robotThreshold = 34;

      // Smoothed stage actors: [{ id, x, y, vx, vy, radius, confidence, source }]
      this.actors = [];
      this.mouseStagePos = { x: stageW * 0.5, y: stageH * 0.5, active: false };
      this.lastPointerMoveMs = 0;
    }

    loadSettings() {
      try {
        const raw = localStorage.getItem(this.storageKey);
        return raw ? JSON.parse(raw) : {};
      } catch (_) {
        return {};
      }
    }

    saveSettings() {
      try {
        localStorage.setItem(
          this.storageKey,
          JSON.stringify({
            mode: this.mode,
            flipX: this.flipX,
            flipY: this.flipY,
            roiTop: this.roiTop,
            clipOutsideQuad: this.clipOutsideQuad,
            cameraQuad: this.cameraQuad,
            targetRgb: this.targetRgb
          })
        );
      } catch (_) {}
    }

    defaultCameraQuad() {
      return [
        { x: 0.0, y: 0.0 },
        { x: 1.0, y: 0.0 },
        { x: 1.0, y: 1.0 },
        { x: 0.0, y: 1.0 }
      ];
    }

    computeCamToStageHomography(quad) {
      // Maps quad [TL, TR, BR, BL] -> unit square [(0,0), (1,0), (1,1), (0,1)]
      const dst = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1]
      ];
      const A = [];
      const b = [];
      for (let i = 0; i < 4; i++) {
        const u = quad[i].x;
        const v = quad[i].y;
        const x = dst[i][0];
        const y = dst[i][1];
        A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
        b.push(x);
        A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
        b.push(y);
      }
      const n = 8;
      const M = A.map((row, idx) => [...row, b[idx]]);
      for (let col = 0; col < n; col++) {
        let piv = col;
        let maxV = Math.abs(M[col][col]);
        for (let r = col + 1; r < n; r++) {
          const val = Math.abs(M[r][col]);
          if (val > maxV) {
            maxV = val;
            piv = r;
          }
        }
        if (maxV < 1e-10) return null;
        if (piv !== col) {
          const tmp = M[col];
          M[col] = M[piv];
          M[piv] = tmp;
        }
        const div = M[col][col];
        for (let c = col; c <= n; c++) M[col][c] /= div;
        for (let r = 0; r < n; r++) {
          if (r === col) continue;
          const f = M[r][col];
          if (Math.abs(f) < 1e-12) continue;
          for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
        }
      }
      const h = M.map((row) => row[n]);
      return [
        [h[0], h[1], h[2]],
        [h[3], h[4], h[5]],
        [h[6], h[7], 1]
      ];
    }

    setCameraQuad(quad) {
      if (!Array.isArray(quad) || quad.length !== 4) return;
      this.cameraQuad = quad.map((pt) => ({
        x: Math.max(0, Math.min(1, Number(pt.x) || 0)),
        y: Math.max(0, Math.min(1, Number(pt.y) || 0))
      }));
      this.camHomography = this.computeCamToStageHomography(this.cameraQuad);
      this.saveSettings();
    }

    resetCameraQuad() {
      this.cameraQuad = this.defaultCameraQuad();
      this.camHomography = this.computeCamToStageHomography(this.cameraQuad);
      this.saveSettings();
    }

    setClipOutsideQuad(flag) {
      this.clipOutsideQuad = Boolean(flag);
      this.saveSettings();
    }

    rgbToHsv(r, g, b) {
      const rn = r / 255;
      const gn = g / 255;
      const bn = b / 255;
      const max = Math.max(rn, gn, bn);
      const min = Math.min(rn, gn, bn);
      const d = max - min;
      let h = 0;
      if (d !== 0) {
        if (max === rn) h = ((gn - bn) / d) % 6;
        else if (max === gn) h = (bn - rn) / d + 2;
        else h = (rn - gn) / d + 4;
        h = Math.round(h * 60);
        if (h < 0) h += 360;
      }
      const s = max === 0 ? 0 : d / max;
      return { h, s, v: max };
    }

    setRoiTop(normY) {
      this.roiTop = Math.max(0, Math.min(0.85, Number(normY) || 0));
      this.saveSettings();
    }

    pickColorAtNormalized(nx, ny) {
      if (!this.video || !this.video.elt || this.video.elt.readyState < 2) return null;
      const mw = this.motionCanvas.width;
      const mh = this.motionCanvas.height;
      this.motionCtx.save();
      this.motionCtx.translate(this.flipX ? mw : 0, this.flipY ? mh : 0);
      this.motionCtx.scale(this.flipX ? -1 : 1, this.flipY ? -1 : 1);
      this.motionCtx.drawImage(this.video.elt, 0, 0, mw, mh);
      this.motionCtx.restore();

      const cx = Math.max(2, Math.min(mw - 3, Math.round(nx * mw)));
      const cy = Math.max(2, Math.min(mh - 3, Math.round(ny * mh)));
      const patch = this.motionCtx.getImageData(cx - 2, cy - 2, 5, 5).data;
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < patch.length; i += 4) {
        r += patch[i];
        g += patch[i + 1];
        b += patch[i + 2];
        n++;
      }
      this.targetRgb = { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) };
      this.targetHsv = this.rgbToHsv(this.targetRgb.r, this.targetRgb.g, this.targetRgb.b);
      this.setMode("color");
      this.saveSettings();
      return this.targetRgb;
    }

    initCameraAndModel(p5Instance, deviceId) {
      this.p5Instance = p5Instance;
      if (deviceId !== undefined) this.selectedDeviceId = deviceId;

      if (this.video) {
        try {
          const stream = this.video.elt?.srcObject;
          if (stream && typeof stream.getTracks === "function") {
            stream.getTracks().forEach((tr) => tr.stop());
          }
          if (this.video.elt && this.video.elt.parentNode) {
            this.video.elt.parentNode.removeChild(this.video.elt);
          }
        } catch (_) {}
        this.video = null;
        this.videoReady = false;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.cameraError = "เบราว์เซอร์ไม่รองรับการเปิดกล้อง (ต้องเปิดผ่าน localhost)";
        this.mode = "mouse";
        return;
      }

      this.cameraError = "กำลังเชื่อมต่อกล้อง...";

      // UVC-friendly 360p/60fps ideal constraints (reduces Osmo Pocket 4 capture latency; falls back cleanly to 30fps)
      const primaryConstraints = this.selectedDeviceId
        ? {
            video: {
              deviceId: { exact: this.selectedDeviceId },
              width: { ideal: 640 },
              height: { ideal: 360 },
              frameRate: { ideal: 60 }
            },
            audio: false
          }
        : {
            video: {
              width: { ideal: this.cfg.videoWidth },
              height: { ideal: this.cfg.videoHeight },
              frameRate: { ideal: 60 }
            },
            audio: false
          };

      const fallbackConstraints = this.selectedDeviceId
        ? { video: { deviceId: { exact: this.selectedDeviceId } }, audio: false }
        : { video: true, audio: false };

      const attachStream = (stream) => {
        this.mediaStream = stream;
        if (typeof this.onStreamChange === "function") {
          this.onStreamChange(stream);
        }
        const videoEl = document.createElement("video");
        videoEl.setAttribute("playsinline", "");
        videoEl.muted = true;
        videoEl.autoplay = true;
        // Keep off-screen (NOT display:none) so Chrome decodes every video frame continuously
        videoEl.style.position = "fixed";
        videoEl.style.left = "-9999px";
        videoEl.style.top = "0";
        videoEl.style.opacity = "0.001";
        videoEl.style.pointerEvents = "none";
        videoEl.srcObject = stream;
        document.body.appendChild(videoEl);

        const syncVideoDims = () => {
          const vw = videoEl.videoWidth || this.cfg.videoWidth || 640;
          const vh = videoEl.videoHeight || this.cfg.videoHeight || 360;
          videoEl.width = vw;
          videoEl.height = vh;
        };
        videoEl.addEventListener("resize", syncVideoDims);

        this.video = {
          elt: videoEl,
          get width() {
            return videoEl.videoWidth || videoEl.width || 640;
          },
          get height() {
            return videoEl.videoHeight || videoEl.height || 360;
          }
        };

        const onReady = () => {
          syncVideoDims();
          videoEl.play().catch(() => {});
          this.videoReady = true;
          this.cameraError = null;
          this.refreshCameraList();

          if (this.mode === "handpose") {
            if (!this.mpHandLandmarker && !this.handPose) this.initHandPose();
            else if (this.handModelReady) this.startPacedDetection();
          } else if (this.mode === "bodypose") {
            if (!this.bodyPose) this.initBodyPose();
            else if (this.modelReady) this.startPacedDetection();
          }
        };

        if (videoEl.readyState >= 2) {
          onReady();
        } else {
          videoEl.addEventListener("loadeddata", onReady, { once: true });
        }
        videoEl.play().catch(() => {});
      };

      navigator.mediaDevices
        .getUserMedia(primaryConstraints)
        .catch(() => navigator.mediaDevices.getUserMedia(fallbackConstraints))
        .then(attachStream)
        .catch((err) => {
          const name = err?.name || "Error";
          if (name === "NotReadableError") {
            this.cameraError = "กล้องถูกโปรแกรมอื่นใช้งานอยู่ (ปิดแอปกล้องอื่นแล้วกดรีเฟรช)";
          } else if (name === "NotAllowedError") {
            this.cameraError = "ยังไม่ได้อนุญาตสิทธิ์กล้องใน Chrome (คลิกรูปกุญแจข้าง URL)";
          } else {
            this.cameraError = `เปิดกล้องไม่ได้ (${name})`;
          }
          this.refreshCameraList();
        });

      this.refreshCameraList();
    }

    refreshCameraList() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
      navigator.mediaDevices
        .enumerateDevices()
        .then((devices) => {
          const cams = devices
            .filter((d) => d.kind === "videoinput")
            .map((d, idx) => ({
              deviceId: d.deviceId,
              label: d.label || `Camera #${idx + 1}`
            }));
          this.availableCameras = cams;
          if (cams.length === 0) {
            this.cameraError = "No webcam detected — mouse fallback active";
          }
        })
        .catch(() => {});
    }

    switchCamera(deviceId) {
      if (!this.p5Instance) return;
      this.initCameraAndModel(this.p5Instance, deviceId || "");
    }

    renderPreviewCanvas() {
      if (!this.video || !this.video.elt || this.video.elt.readyState < 2) return null;
      this.drawDebugPreview(this.previewCanvas);
      return this.previewCanvas;
    }

    capturePreviewDataUrl() {
      const c = this.renderPreviewCanvas();
      if (!c) return null;
      try {
        return c.toDataURL("image/jpeg", 0.68);
      } catch (_) {
        return null;
      }
    }

    getMediaStream() {
      return this.mediaStream;
    }

    stopPacedDetection() {
      this.detectSessionId++;
      if (this.detectLoopTimer) {
        clearTimeout(this.detectLoopTimer);
        cancelAnimationFrame(this.detectLoopTimer);
        this.detectLoopTimer = null;
      }
      if (this.vfcHandle !== null && this.vfcVideo && typeof this.vfcVideo.cancelVideoFrameCallback === "function") {
        try { this.vfcVideo.cancelVideoFrameCallback(this.vfcHandle); } catch (_) {}
      }
      this.vfcHandle = null;
      this.vfcVideo = null;
      this.detectBusy = false;
      if (this.bodyPose && typeof this.bodyPose.detectStop === "function") {
        try { this.bodyPose.detectStop(); } catch (_) {}
      }
      if (this.handPose && typeof this.handPose.detectStop === "function") {
        try { this.handPose.detectStop(); } catch (_) {}
      }
    }

    startPacedDetection() {
      this.stopPacedDetection();
      const mySessionMode = this.mode;
      const mySessionId = this.detectSessionId;
      this.lastVideoTime = -1;

      const scheduleNext = (delayMs) => {
        if (this.mode !== mySessionMode || this.detectSessionId !== mySessionId) return;
        if (delayMs <= 0) {
          this.detectLoopTimer = requestAnimationFrame(tick);
        } else {
          this.detectLoopTimer = setTimeout(tick, delayMs);
        }
      };

      // Ultra-low-latency native MediaPipe GPU HandLandmarker loop synced 1:1 with new camera frames
      const runNativeMpHandFrame = (vid) => {
        if (this.mode !== mySessionMode || this.detectSessionId !== mySessionId) return;
        if (!vid || vid.readyState < 2 || !vid.videoWidth || !vid.videoHeight) {
          scheduleNext(80);
          return;
        }
        const vw = this.aiCanvas.width;
        const vh = this.aiCanvas.height;
        this.aiCtx.drawImage(vid, 0, 0, vw, vh);

        const nowTs = Math.floor(performance.now());
        const ts = nowTs > this.lastMpTimestamp ? nowTs : this.lastMpTimestamp + 1;
        this.lastMpTimestamp = ts;

        const t0 = performance.now();
        try {
          const res = this.mpHandLandmarker.detectForVideo(this.aiCanvas, ts);
          this.lastInferMs = Math.round(performance.now() - t0);
          const landmarksList = res && Array.isArray(res.landmarks) ? res.landmarks : [];
          const handednessList = res && Array.isArray(res.handedness) ? res.handedness : [];
          this.rawHands = landmarksList.map((lm, i) => ({
            keypoints: lm.map((p) => ({ x: p.x * vw, y: p.y * vh, z: p.z || 0 })),
            confidence: handednessList[i]?.[0]?.score ?? 0.95
          }));
        } catch (_) {
          // Keep loop alive if single frame fails
        }

        if (this.mode !== mySessionMode || this.detectSessionId !== mySessionId) return;
        if (typeof vid.requestVideoFrameCallback === "function") {
          this.vfcVideo = vid;
          this.vfcHandle = vid.requestVideoFrameCallback(() => runNativeMpHandFrame(vid));
        } else {
          scheduleNext(0);
        }
      };

      const tick = () => {
        if (this.mode !== mySessionMode || this.detectSessionId !== mySessionId) return;
        const vid = this.video?.elt;
        if (!vid || vid.readyState < 2 || !vid.videoWidth || !vid.videoHeight) {
          scheduleNext(100);
          return;
        }
        // Ensure HTML width/height attributes match videoWidth/videoHeight (required by TF.js/ml5!)
        if (vid.width !== vid.videoWidth) vid.width = vid.videoWidth;
        if (vid.height !== vid.videoHeight) vid.height = vid.videoHeight;

        if (this.mode === "handpose" && this.handModelReady && this.mpHandLandmarker) {
          if (typeof vid.requestVideoFrameCallback === "function") {
            runNativeMpHandFrame(vid);
          } else {
            if (vid.currentTime !== this.lastVideoTime) {
              this.lastVideoTime = vid.currentTime;
              runNativeMpHandFrame(vid);
            } else {
              scheduleNext(0);
            }
          }
          return;
        }

        const runModel = (model, onResults, intervalMs) => {
          // Downscale raw 1080p/4K Osmo Pocket video -> 256x144 canvas before AI inference
          this.aiCtx.drawImage(vid, 0, 0, this.aiCanvas.width, this.aiCanvas.height);

          if (typeof model.detect !== "function") {
            if (typeof model.detectStart === "function") {
              try { model.detectStart(this.aiCanvas, onResults); } catch (_) {}
            }
            return;
          }
          let finished = false;
          const t0 = performance.now();
          const done = () => {
            if (finished) return;
            finished = true;
            this.detectBusy = false;
            scheduleNext(intervalMs);
          };
          const watchdog = setTimeout(done, 1500);
          this.detectBusy = true;
          try {
            const ret = model.detect(this.aiCanvas, (results) => {
              clearTimeout(watchdog);
              this.lastInferMs = Math.round(performance.now() - t0);
              onResults(results);
              done();
            });
            if (ret && typeof ret.catch === "function") {
              ret.catch((err) => {
                clearTimeout(watchdog);
                if (err) console.warn("[StageTracker] model.detect error:", err);
                done();
              });
            }
          } catch (err) {
            clearTimeout(watchdog);
            if (err) console.warn("[StageTracker] model.detect throw:", err);
            done();
          }
        };

        if (this.mode === "handpose" && this.handModelReady && this.handPose) {
          runModel(this.handPose, (r) => { this.rawHands = Array.isArray(r) ? r : []; }, 0);
        } else if (this.mode === "bodypose" && this.modelReady && this.bodyPose) {
          runModel(this.bodyPose, (r) => { this.rawPoses = Array.isArray(r) ? r : []; }, 0);
        } else {
          scheduleNext(150);
        }
      };

      tick();
    }

    initHandPose() {
      if (this.mpHandLandmarker || this.handPose || this.handModelLoading) return;
      this.handModelLoading = true;

      const fallbackToMl5 = () => {
        if (typeof ml5 === "undefined" || typeof ml5.handPose !== "function") {
          this.handModelLoading = false;
          this.cameraError = "Hand model unavailable — switched to motion mode";
          if (this.mode === "handpose") this.mode = "motion";
          return;
        }
        try {
          this.handPose = ml5.handPose({ maxHands: 2, modelType: "lite" }, () => {
            this.handEngine = "ml5";
            this.handModelReady = true;
            this.handModelLoading = false;
            if (this.video && this.video.elt && this.mode === "handpose") {
              this.startPacedDetection();
            }
          });
        } catch (_) {
          this.handModelLoading = false;
          this.cameraError = "HandPose load error — motion fallback active";
          this.mode = "motion";
        }
      };

      // Primary: Native Google MediaPipe Tasks Vision HandLandmarker (C++/WASM + GPU VIDEO tracking, ~8-20ms)
      (async () => {
        try {
          const vision = await import(
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs"
          );
          const fileset = await vision.FilesetResolver.forVisionTasks(
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
          );
          const modelUrl =
            "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
          try {
            this.mpHandLandmarker = await vision.HandLandmarker.createFromOptions(fileset, {
              baseOptions: { modelAssetPath: modelUrl, delegate: "GPU" },
              runningMode: "VIDEO",
              numHands: 2,
              minHandDetectionConfidence: 0.45,
              minHandPresenceConfidence: 0.45,
              minTrackingConfidence: 0.45
            });
            this.handEngine = "MP-GPU";
          } catch (_) {
            this.mpHandLandmarker = await vision.HandLandmarker.createFromOptions(fileset, {
              baseOptions: { modelAssetPath: modelUrl, delegate: "CPU" },
              runningMode: "VIDEO",
              numHands: 2,
              minHandDetectionConfidence: 0.45,
              minHandPresenceConfidence: 0.45,
              minTrackingConfidence: 0.45
            });
            this.handEngine = "MP-CPU";
          }
          this.handModelReady = true;
          this.handModelLoading = false;
          if (this.video && this.video.elt && this.mode === "handpose") {
            this.startPacedDetection();
          }
        } catch (_) {
          fallbackToMl5();
        }
      })();
    }

    initBodyPose() {
      if (this.bodyPose || this.modelLoading) return;
      if (typeof ml5 === "undefined" || typeof ml5.bodyPose !== "function") {
        this.cameraError = "ml5.bodyPose unavailable — switched to motion mode";
        if (this.mode === "bodypose") this.mode = "motion";
        return;
      }

      this.modelLoading = true;
      try {
        // ml5 v1 MoveNet SINGLEPOSE_LIGHTNING (upgraded successor to PoseNet):
        // 2x faster and far more accurate for 1-actor full-body or upper-body skeleton tracking
        this.bodyPose = ml5.bodyPose(
          "MoveNet",
          {
            modelType: "SINGLEPOSE_LIGHTNING",
            enableSmoothing: true
          },
          () => {
            this.modelReady = true;
            this.modelLoading = false;
            if (this.video && this.video.elt && this.mode === "bodypose") {
              this.startPacedDetection();
            }
          }
        );
      } catch (err) {
        console.warn("[StageTracker] MoveNet init error:", err);
        this.modelLoading = false;
        this.cameraError = "MoveNet load error — motion fallback active";
        this.mode = "motion";
      }
    }

    setMode(newMode) {
      if (!["off", "handpose", "robot", "bodypose", "motion", "color", "mouse"].includes(newMode)) return;
      this.mode = newMode;
      this.saveSettings();

      this.stopPacedDetection();

      if (newMode === "off") {
        this.actors = [];
        this.rawHands = [];
        this.rawPoses = [];
        this.lastInferMs = 0;
        return;
      }

      if (newMode === "robot" && !this.bgFrame) {
        this.captureBackground();
      }

      if (newMode === "handpose") {
        if (!this.mpHandLandmarker && !this.handPose) this.initHandPose();
        else if (this.handModelReady) this.startPacedDetection();
      } else if (newMode === "bodypose") {
        if (!this.bodyPose) this.initBodyPose();
        else if (this.modelReady) this.startPacedDetection();
      }
    }

    cycleMode() {
      const order = ["off", "bodypose", "handpose", "motion", "color", "mouse"];
      const next = order[(order.indexOf(this.mode) + 1) % order.length];
      this.setMode(next);
      return next;
    }

    toggleFlipX() {
      this.flipX = !this.flipX;
      this.saveSettings();
      return this.flipX;
    }

    toggleFlipY() {
      this.flipY = !this.flipY;
      this.saveSettings();
      return this.flipY;
    }

    handlePointerMove(clientX, clientY) {
      const stagePt = this.keystone
        ? this.keystone.screenToStage(clientX, clientY)
        : { x: clientX, y: clientY };
      if (!stagePt) return;
      this.mouseStagePos = {
        x: Math.max(0, Math.min(this.stageW, stagePt.x)),
        y: Math.max(0, Math.min(this.stageH, stagePt.y)),
        active: true
      };
      this.lastPointerMoveMs = performance.now();
    }

    mapVideoToStage(vx, vy, vw, vh) {
      let px = vx / Math.max(1, vw);
      let py = vy / Math.max(1, vh);
      if (this.flipX) px = 1 - px;
      if (this.flipY) py = 1 - py;

      let sx = px;
      let sy = py;
      if (this.camHomography) {
        const H = this.camHomography;
        const w = H[2][0] * px + H[2][1] * py + H[2][2];
        if (Math.abs(w) > 1e-7) {
          sx = (H[0][0] * px + H[0][1] * py + H[0][2]) / w;
          sy = (H[1][0] * px + H[1][1] * py + H[1][2]) / w;
        }
      }

      if (this.clipOutsideQuad && (sx < -0.02 || sx > 1.02 || sy < -0.02 || sy > 1.02)) {
        return null;
      }

      return {
        x: Math.max(0, Math.min(this.stageW, sx * this.stageW)),
        y: Math.max(0, Math.min(this.stageH, sy * this.stageH))
      };
    }

    extractHandTargets() {
      const vw = this.aiCanvas.width;
      const vh = this.aiCanvas.height;
      const targets = [];

      for (const hand of this.rawHands) {
        if (!hand || !Array.isArray(hand.keypoints) || hand.keypoints.length < 21) continue;
        const wrist = hand.keypoints[0];
        const midMcp = hand.keypoints[9];
        const palmScale = Math.max(3, Math.hypot(midMcp.x - wrist.x, midMcp.y - wrist.y));

        const tips = [hand.keypoints[8], hand.keypoints[12], hand.keypoints[16], hand.keypoints[20]];
        let avgTipDist = 0;
        for (const t of tips) avgTipDist += Math.hypot(t.x - wrist.x, t.y - wrist.y);
        avgTipDist /= tips.length;

        const openness = avgTipDist / palmScale;
        const gesture = openness < 1.18 ? "fist" : openness > 1.55 ? "open" : "neutral";

        const cx = (wrist.x + midMcp.x) * 0.5;
        const cy = (wrist.y + midMcp.y) * 0.5;
        const stagePt = this.mapVideoToStage(cx, cy, vw, vh);
        if (!stagePt) continue;

        let camX = cx / Math.max(1, vw);
        let camY = cy / Math.max(1, vh);
        if (this.flipX) camX = 1 - camX;
        if (this.flipY) camY = 1 - camY;

        targets.push({
          x: stagePt.x,
          y: stagePt.y,
          camX,
          camY,
          radius: gesture === "open" ? 170 : gesture === "fist" ? 95 : 130,
          confidence: hand.confidence || 0.9,
          gesture,
          openness: Number(openness.toFixed(2)),
          source: "handpose"
        });
      }

      return targets.slice(0, 2);
    }

    extractPoseTargets() {
      const vw = this.aiCanvas.width;
      const vh = this.aiCanvas.height;
      const minConf = this.cfg.minConfidence;
      const targets = [];

      for (const pose of this.rawPoses) {
        if (!pose || !Array.isArray(pose.keypoints)) continue;
        const byName = Object.create(null);
        for (const kp of pose.keypoints) {
          if (kp && kp.name) byName[kp.name] = kp;
        }

        // Prefer torso center (shoulders + hips) so both upper-body webcam & full-body stage track cleanly
        const torso = [
          byName.left_shoulder,
          byName.right_shoulder,
          byName.left_hip,
          byName.right_hip
        ].filter((k) => k && k.confidence >= minConf);
        const upper = [byName.nose, byName.left_shoulder, byName.right_shoulder].filter(
          (k) => k && k.confidence >= minConf
        );
        const validAll = pose.keypoints.filter((k) => k && k.confidence >= minConf);
        if (validAll.length < 2) continue;

        let anchorX = 0;
        let anchorY = 0;
        let avgConf = 0;
        const sourceList = torso.length >= 2 ? torso : upper.length > 0 ? upper : validAll;

        for (const k of sourceList) {
          anchorX += k.x;
          anchorY += k.y;
          avgConf += k.confidence;
        }
        anchorX /= sourceList.length;
        anchorY /= sourceList.length;
        avgConf /= sourceList.length;

        // Estimate body spread radius from visible keypoints
        let minX = Infinity;
        let maxX = -Infinity;
        for (const k of validAll) {
          if (k.x < minX) minX = k.x;
          if (k.x > maxX) maxX = k.x;
        }
        const spreadNorm = Math.max(0.07, Math.min(0.32, (maxX - minX) / vw));

        const stagePt = this.mapVideoToStage(anchorX, anchorY, vw, vh);
        if (!stagePt) continue;

        let camX = anchorX / Math.max(1, vw);
        let camY = anchorY / Math.max(1, vh);
        if (this.flipX) camX = 1 - camX;
        if (this.flipY) camY = 1 - camY;

        targets.push({
          x: stagePt.x,
          y: stagePt.y,
          camX,
          camY,
          radius: spreadNorm * this.stageW * 0.85,
          confidence: avgConf,
          source: "bodypose"
        });
      }

      return targets.slice(0, this.cfg.maxActors);
    }

    captureBackground() {
      if (!this.video || !this.video.elt || this.video.elt.readyState < 2) return false;
      const mw = this.motionCanvas.width;
      const mh = this.motionCanvas.height;
      this.motionCtx.drawImage(this.video.elt, 0, 0, mw, mh);
      this.bgFrame = new Uint8ClampedArray(this.motionCtx.getImageData(0, 0, mw, mh).data);
      return true;
    }

    extractRobotBgTargets() {
      if (!this.video || !this.video.elt || this.video.elt.readyState < 2) return [];
      const mw = this.motionCanvas.width;
      const mh = this.motionCanvas.height;
      this.motionCtx.drawImage(this.video.elt, 0, 0, mw, mh);
      const frame = this.motionCtx.getImageData(0, 0, mw, mh).data;

      if (!this.bgFrame) {
        this.bgFrame = new Uint8ClampedArray(frame);
        return [];
      }

      const thresh = this.robotThreshold;
      const startY = this.flipY ? 0 : Math.floor(mh * this.roiTop);
      const endY = this.flipY ? Math.ceil(mh * (1 - this.roiTop)) : mh;

      // Accumulate dark-silhouette pixels per vertical column (in stage X bins 0..39)
      // so we lock onto the LARGEST / DENSEST dark silhouette (AiNex) instead of averaging stray edge shadows!
      const BINS = 40;
      const binCount = new Float32Array(BINS);
      const binSumCamX = new Float32Array(BINS);
      const binSumCamY = new Float32Array(BINS);
      const binSumStageX = new Float32Array(BINS);
      const binSumStageY = new Float32Array(BINS);

      for (let y = startY; y < endY; y += 2) {
        for (let x = 0; x < mw; x += 2) {
          const mapped = this.mapVideoToStage(x, y, mw, mh);
          if (!mapped) continue;

          const idx = (y * mw + x) * 4;
          const curLuma = 0.299 * frame[idx] + 0.587 * frame[idx + 1] + 0.114 * frame[idx + 2];
          const bgLuma =
            0.299 * this.bgFrame[idx] + 0.587 * this.bgFrame[idx + 1] + 0.114 * this.bgFrame[idx + 2];

          // One-sided dark-silhouette check: dark robot blocking TV (ignores bright spotlight!)
          if (bgLuma - curLuma > thresh) {
            const bin = Math.min(BINS - 1, Math.max(0, Math.floor((mapped.x / this.stageW) * BINS)));
            binCount[bin] += 1;
            let cxNorm = x / mw;
            let cyNorm = y / mh;
            if (this.flipX) cxNorm = 1 - cxNorm;
            if (this.flipY) cyNorm = 1 - cyNorm;
            binSumCamX[bin] += cxNorm;
            binSumCamY[bin] += cyNorm;
            binSumStageX[bin] += mapped.x;
            binSumStageY[bin] += mapped.y;
          }
        }
      }

      // Sliding window of 5 bins (~12.5% stage width) to find the densest robot silhouette cluster
      const WIN = 5;
      let bestScore = 0;
      let bestStart = -1;
      for (let b = 0; b <= BINS - WIN; b++) {
        let s = 0;
        for (let k = 0; k < WIN; k++) s += binCount[b + k];
        if (s > bestScore) {
          bestScore = s;
          bestStart = b;
        }
      }

      if (bestScore < 14 || bestStart < 0) return [];

      // Compute weighted centroid ONLY inside the winning robot cluster (ignoring stray edge objects!)
      let total = 0;
      let sumSX = 0;
      let sumSY = 0;
      let sumCX = 0;
      let sumCY = 0;
      const winFrom = Math.max(0, bestStart - 1);
      const winTo = Math.min(BINS - 1, bestStart + WIN);
      for (let b = winFrom; b <= winTo; b++) {
        total += binCount[b];
        sumSX += binSumStageX[b];
        sumSY += binSumStageY[b];
        sumCX += binSumCamX[b];
        sumCY += binSumCamY[b];
      }

      if (total < 14) return [];

      return [
        {
          x: sumSX / total,
          y: sumSY / total,
          camX: sumCX / total,
          camY: sumCY / total,
          radius: 130,
          confidence: Math.min(1, total / 120),
          source: "robot"
        }
      ];
    }

    extractMotionTargets() {
      if (!this.video || !this.video.elt || this.video.elt.readyState < 2) return [];
      const mw = this.motionCanvas.width;
      const mh = this.motionCanvas.height;
      this.motionCtx.drawImage(this.video.elt, 0, 0, mw, mh);
      const frame = this.motionCtx.getImageData(0, 0, mw, mh).data;

      if (!this.prevFrame) {
        this.prevFrame = new Uint8ClampedArray(frame);
        return [];
      }

      const thresh = Math.max(36, this.cfg.motionThreshold);
      // Respect ROI top mask (accounting for flipY)
      const startY = this.flipY ? 0 : Math.floor(mh * this.roiTop);
      const endY = this.flipY ? Math.ceil(mh * (1 - this.roiTop)) : mh;

      let sumX = 0;
      let sumY = 0;
      let count = 0;
      let minX = mw;
      let maxX = 0;

      for (let y = startY; y < endY; y += 2) {
        for (let x = 0; x < mw; x += 2) {
          if (!this.mapVideoToStage(x, y, mw, mh)) continue;
          const idx = (y * mw + x) * 4;
          const diff =
            (Math.abs(frame[idx] - this.prevFrame[idx]) +
              Math.abs(frame[idx + 1] - this.prevFrame[idx + 1]) +
              Math.abs(frame[idx + 2] - this.prevFrame[idx + 2])) /
            3;

          if (diff > thresh) {
            sumX += x;
            sumY += y;
            count++;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
          }
        }
      }

      this.prevFrame.set(frame);
      if (count < 20) return [];

      const cx = sumX / count;
      const cy = sumY / count;
      const stagePt = this.mapVideoToStage(cx, cy, mw, mh);
      if (!stagePt) return [];

      let camX = cx / mw;
      let camY = cy / mh;
      if (this.flipX) camX = 1 - camX;
      if (this.flipY) camY = 1 - camY;

      const spread = Math.max(70, Math.min(220, ((maxX - minX) / mw) * this.stageW * 0.65));

      return [
        {
          x: stagePt.x,
          y: stagePt.y,
          camX,
          camY,
          radius: spread,
          confidence: Math.min(1, count / 180),
          source: "motion"
        }
      ];
    }

    extractColorTargets() {
      if (!this.video || !this.video.elt || this.video.elt.readyState < 2) return [];
      const mw = this.motionCanvas.width;
      const mh = this.motionCanvas.height;
      this.motionCtx.drawImage(this.video.elt, 0, 0, mw, mh);
      const frame = this.motionCtx.getImageData(0, 0, mw, mh).data;

      const startY = this.flipY ? 0 : Math.floor(mh * this.roiTop);
      const endY = this.flipY ? Math.ceil(mh * (1 - this.roiTop)) : mh;
      const tH = this.targetHsv.h;
      const tS = this.targetHsv.s;
      const tV = this.targetHsv.v;
      const isDarkOrNeutral = tS < 0.25 || tV < 0.28;
      const tr = this.targetRgb.r;
      const tg = this.targetRgb.g;
      const tb = this.targetRgb.b;
      const tol = this.colorTolerance;

      let sumX = 0;
      let sumY = 0;
      let count = 0;
      let minX = mw;
      let maxX = 0;

      for (let y = startY; y < endY; y += 2) {
        for (let x = 0; x < mw; x += 2) {
          if (!this.mapVideoToStage(x, y, mw, mh)) continue;
          const idx = (y * mw + x) * 4;
          const r = frame[idx];
          const g = frame[idx + 1];
          const b = frame[idx + 2];

          let matched = false;
          if (isDarkOrNeutral) {
            // Support dark/black robots (like Hiwonder AiNex) via RGB distance
            const dist = Math.hypot(r - tr, g - tg, b - tb);
            matched = dist < 44;
          } else {
            const hsv = this.rgbToHsv(r, g, b);
            if (hsv.s >= 0.22 && hsv.v >= 0.18) {
              let dh = Math.abs(hsv.h - tH);
              if (dh > 180) dh = 360 - dh;
              matched = dh <= tol && Math.abs(hsv.s - tS) <= 0.45 && Math.abs(hsv.v - tV) <= 0.48;
            }
          }

          if (matched) {
            sumX += x;
            sumY += y;
            count++;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
          }
        }
      }

      if (count < 10) return [];

      const cx = sumX / count;
      const cy = sumY / count;
      const stagePt = this.mapVideoToStage(cx, cy, mw, mh);
      if (!stagePt) return [];

      let camX = cx / mw;
      let camY = cy / mh;
      if (this.flipX) camX = 1 - camX;
      if (this.flipY) camY = 1 - camY;

      const spread = Math.max(70, Math.min(200, ((maxX - minX) / mw) * this.stageW * 0.65));

      return [
        {
          x: stagePt.x,
          y: stagePt.y,
          camX,
          camY,
          radius: spread,
          confidence: Math.min(1, count / 100),
          source: "color"
        }
      ];
    }

    update() {
      if (this.mode === "off") {
        if (this.actors.length) this.actors = [];
        return this.actors;
      }

      let targets = [];

      if (this.mode === "handpose" && this.videoReady && this.handModelReady) {
        targets = this.extractHandTargets();
      } else if (this.mode === "robot" && this.videoReady) {
        targets = this.extractRobotBgTargets();
      } else if (this.mode === "bodypose" && this.videoReady && this.modelReady) {
        targets = this.extractPoseTargets();
      } else if (this.mode === "motion" && this.videoReady) {
        targets = this.extractMotionTargets();
      } else if (this.mode === "color" && this.videoReady) {
        targets = this.extractColorTargets();
      } else if (this.mode === "mouse") {
        if (this.mouseStagePos.active) {
          targets = [
            {
              x: this.mouseStagePos.x,
              y: this.mouseStagePos.y,
              radius: 135,
              confidence: 1.0,
              source: "mouse"
            }
          ];
        }
      }

      // Keep camera modes strictly camera-driven (never silently hijack with mouse-assist).
      // Mouse movement only controls actors when mode === "mouse" is explicitly selected.

      // Near-instant real-time response for Hand FX (0.85) vs steady smoothing for robots (0.22)
      const alpha = this.mode === "handpose" ? 0.85 : this.mode === "robot" ? 0.22 : this.cfg.smoothing;
      const nextActors = [];
      const usedPrev = new Set();

      targets.forEach((t, idx) => {
        let bestIdx = -1;
        let bestDist = 260;
        this.actors.forEach((prev, pIdx) => {
          if (usedPrev.has(pIdx)) return;
          const d = Math.hypot(t.x - prev.x, t.y - prev.y);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = pIdx;
          }
        });

        if (bestIdx >= 0) {
          usedPrev.add(bestIdx);
          const prev = this.actors[bestIdx];
          const nx = prev.x + (t.x - prev.x) * alpha;
          const ny = prev.y + (t.y - prev.y) * alpha;
          nextActors.push({
            id: prev.id,
            x: nx,
            y: ny,
            camX: t.camX !== undefined ? t.camX : nx / this.stageW,
            camY: t.camY !== undefined ? t.camY : ny / this.stageH,
            vx: nx - prev.x,
            vy: ny - prev.y,
            radius: prev.radius + (t.radius - prev.radius) * 0.25,
            confidence: t.confidence,
            gesture: t.gesture || null,
            openness: t.openness || null,
            source: t.source,
            ttl: 6
          });
        } else {
          nextActors.push({
            id: `actor_${Date.now()}_${idx}`,
            x: t.x,
            y: t.y,
            camX: t.camX !== undefined ? t.camX : t.x / this.stageW,
            camY: t.camY !== undefined ? t.camY : t.y / this.stageH,
            vx: 0,
            vy: 0,
            radius: t.radius,
            confidence: t.confidence,
            gesture: t.gesture || null,
            openness: t.openness || null,
            source: t.source,
            ttl: 6
          });
        }
      });

      // Short persistence hold (prevents sudden laser snap on 1-2 dropped frames)
      this.actors.forEach((prev, pIdx) => {
        if (!usedPrev.has(pIdx) && prev.ttl > 1) {
          nextActors.push({
            ...prev,
            vx: prev.vx * 0.7,
            vy: prev.vy * 0.7,
            ttl: prev.ttl - 1
          });
        }
      });

      this.actors = nextActors.slice(0, this.cfg.maxActors);
      return this.actors;
    }

    drawDebugPreview(canvasEl) {
      if (!canvasEl) return;
      const ctx = canvasEl.getContext("2d");
      const w = canvasEl.width;
      const h = canvasEl.height;

      ctx.fillStyle = "#04070b";
      ctx.fillRect(0, 0, w, h);

      if (this.video && this.video.elt && this.video.elt.readyState >= 2) {
        ctx.save();
        ctx.translate(this.flipX ? w : 0, this.flipY ? h : 0);
        ctx.scale(this.flipX ? -1 : 1, this.flipY ? -1 : 1);
        ctx.drawImage(this.video.elt, 0, 0, w, h);
        ctx.restore();
      } else {
        ctx.fillStyle = "#4d6770";
        ctx.font = "11px monospace";
        ctx.fillText(this.cameraError || "Waiting for webcam...", 12, h / 2);
      }

      // Visualize Custom 4-Corner Camera Coordinate Quad (when customized)
      const isCustomQuad =
        this.cameraQuad &&
        (this.cameraQuad[0].x > 0.005 ||
          this.cameraQuad[0].y > 0.005 ||
          this.cameraQuad[1].x < 0.995 ||
          this.cameraQuad[1].y > 0.005 ||
          this.cameraQuad[2].x < 0.995 ||
          this.cameraQuad[2].y < 0.995 ||
          this.cameraQuad[3].x > 0.005 ||
          this.cameraQuad[3].y < 0.995);

      if (isCustomQuad) {
        ctx.save();
        ctx.strokeStyle = "#3b82f6";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(this.cameraQuad[0].x * w, this.cameraQuad[0].y * h);
        for (let i = 1; i < 4; i++) {
          ctx.lineTo(this.cameraQuad[i].x * w, this.cameraQuad[i].y * h);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }

      // Visualize ROI Ignore Mask (prevents camera from self-detecting the TV/projector screen)
      if (this.roiTop > 0.01) {
        const cutY = Math.round(this.roiTop * h);
        ctx.fillStyle = "rgba(255, 42, 70, 0.24)";
        ctx.fillRect(0, 0, w, cutY);
        ctx.save();
        ctx.strokeStyle = "#ffaa00";
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(0, cutY);
        ctx.lineTo(w, cutY);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
        ctx.fillRect(8, Math.max(6, cutY - 22), 185, 18);
        ctx.fillStyle = "#ffd166";
        ctx.font = "bold 11px monospace";
        ctx.fillText("IGNORED ZONE (TV / SCREEN)", 14, Math.max(19, cutY - 9));
      }

      // Draw 21 hand landmarks in preview (cyan when inside active quad, dim grey when outside)
      if (this.mode === "handpose" && this.rawHands.length > 0) {
        const vw = this.aiCanvas.width;
        const vh = this.aiCanvas.height;
        for (const hand of this.rawHands) {
          const kps = hand.keypoints || [];
          const wrist = kps[0];
          const midMcp = kps[9];
          const inside =
            wrist && midMcp
              ? Boolean(this.mapVideoToStage((wrist.x + midMcp.x) * 0.5, (wrist.y + midMcp.y) * 0.5, vw, vh))
              : false;
          ctx.fillStyle = inside ? "#00f0ff" : "rgba(156, 163, 175, 0.45)";
          for (const kp of kps) {
            let nx = kp.x / Math.max(1, vw);
            let ny = kp.y / Math.max(1, vh);
            if (this.flipX) nx = 1 - nx;
            if (this.flipY) ny = 1 - ny;
            ctx.beginPath();
            ctx.arc(nx * w, ny * h, Math.max(2.5, w * 0.0055), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Draw MoveNet 17-point body skeleton (bones + joints) in debug preview
      if (this.mode === "bodypose" && this.rawPoses.length > 0) {
        const skels = this.getNormalizedPoseSkeletons();
        ctx.save();
        for (const sk of skels) {
          ctx.strokeStyle = "rgba(56, 189, 248, 0.9)";
          ctx.lineWidth = Math.max(1.8, w * 0.0045);
          for (const [a, b] of sk.bones) {
            const pA = sk.pts[a];
            const pB = sk.pts[b];
            if (!pA || !pB) continue;
            ctx.beginPath();
            ctx.moveTo(pA[0] * w, pA[1] * h);
            ctx.lineTo(pB[0] * w, pB[1] * h);
            ctx.stroke();
          }
          ctx.fillStyle = "#38bdf8";
          for (const pt of sk.pts) {
            if (!pt) continue;
            ctx.beginPath();
            ctx.arc(pt[0] * w, pt[1] * h, Math.max(2.6, w * 0.006), 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Draw active tracked actors at their actual CAMERA preview position
      for (const a of this.actors) {
        const px = (a.camX !== undefined ? a.camX : a.x / this.stageW) * w;
        const py = (a.camY !== undefined ? a.camY : a.y / this.stageH) * h;
        const ringR = Math.max(10, w * 0.025);
        const isFist = a.gesture === "fist";
        ctx.strokeStyle = isFist ? "#ff2a46" : "#00ffaa";
        ctx.lineWidth = Math.max(2, w * 0.0045);
        ctx.beginPath();
        ctx.arc(px, py, ringR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = isFist ? "#ff2a46" : "#00ffaa";
        ctx.beginPath();
        ctx.arc(px, py, Math.max(3, w * 0.007), 0, Math.PI * 2);
        ctx.fill();

        if (a.gesture) {
          ctx.font = "bold 12px monospace";
          ctx.fillText(a.gesture.toUpperCase(), px + ringR + 6, py + 4);
        }
      }
    }

    getNormalizedHandDots() {
      if (this.mode !== "handpose" || !this.rawHands.length) return [];
      const vw = this.aiCanvas.width;
      const vh = this.aiCanvas.height;
      const out = [];
      for (const hand of this.rawHands) {
        const kps = hand.keypoints || [];
        const wrist = kps[0];
        const midMcp = kps[9];
        const inside =
          wrist && midMcp
            ? Boolean(this.mapVideoToStage((wrist.x + midMcp.x) * 0.5, (wrist.y + midMcp.y) * 0.5, vw, vh))
            : false;
        const pts = [];
        for (const kp of kps) {
          let nx = kp.x / Math.max(1, vw);
          let ny = kp.y / Math.max(1, vh);
          if (this.flipX) nx = 1 - nx;
          if (this.flipY) ny = 1 - ny;
          pts.push([Number(nx.toFixed(3)), Number(ny.toFixed(3))]);
        }
        out.push({ inside, pts });
      }
      return out;
    }

    getNormalizedPoseSkeletons() {
      if (this.mode !== "bodypose" || !this.rawPoses.length) return [];
      const vw = Math.max(1, this.aiCanvas.width);
      const vh = Math.max(1, this.aiCanvas.height);
      const minConf = this.cfg.minConfidence;
      // Standard MoveNet / COCO 17-keypoint bone pairs
      const BONES = [
        [0, 1], [0, 2], [1, 3], [2, 4],
        [5, 6], [5, 7], [7, 9], [6, 8], [8, 10],
        [5, 11], [6, 12], [11, 12],
        [11, 13], [13, 15], [12, 14], [14, 16]
      ];
      const out = [];
      for (const pose of this.rawPoses) {
        const kps = pose?.keypoints;
        if (!Array.isArray(kps) || kps.length === 0) continue;
        const pts = kps.map((kp) => {
          if (!kp || (kp.confidence ?? 0) < minConf) return null;
          let nx = kp.x / vw;
          let ny = kp.y / vh;
          if (this.flipX) nx = 1 - nx;
          if (this.flipY) ny = 1 - ny;
          return [Number(nx.toFixed(3)), Number(ny.toFixed(3))];
        });
        out.push({ pts, bones: BONES });
      }
      return out;
    }

    getStatusSummary() {
      const handGesture = this.actors.find((a) => a.gesture)?.gesture || null;
      return {
        mode: this.mode,
        videoReady: this.videoReady,
        modelReady: this.mode === "handpose" ? this.handModelReady : this.modelReady,
        modelLoading: this.mode === "handpose" ? this.handModelLoading : this.modelLoading,
        handGesture,
        handDots: this.getNormalizedHandDots(),
        poseSkeletons: this.getNormalizedPoseSkeletons(),
        inferMs: this.lastInferMs,
        handEngine: this.handEngine,
        videoRes: this.video?.elt?.videoWidth
          ? `${this.video.elt.videoWidth}x${this.video.elt.videoHeight}`
          : "",
        cameraError: this.cameraError,
        flipX: this.flipX,
        flipY: this.flipY,
        roiTop: this.roiTop,
        clipOutsideQuad: this.clipOutsideQuad,
        cameraQuad: this.cameraQuad,
        hasBgFrame: Boolean(this.bgFrame),
        targetRgb: this.targetRgb,
        actorCount: this.actors.length,
        selectedDeviceId: this.selectedDeviceId,
        cameras: this.availableCameras
      };
    }
  }

  global.StageTracker = StageTracker;
})(window);
