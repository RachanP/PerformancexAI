/**
 * Silenced Voices — Multi-Zone Stage Visuals Renderer (Projector #1)
 * Renders Center Backdrop (1280x720) + Left Wing (512x512) + Right Wing (512x512)
 * tailored to Pearly's 12-scene storyboard and 3-zone draped stage layout.
 */
(function (global) {
  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * clamp(t, 0, 1);
  }

  function mixRgb(c1, c2, t) {
    const u = clamp(t, 0, 1);
    return [
      Math.round(lerp(c1[0], c2[0], u)),
      Math.round(lerp(c1[1], c2[1], u)),
      Math.round(lerp(c1[2], c2[2], u))
    ];
  }

  function drawECG(ctx, x, y, w, h, t, freq, amp, color, lineWidth = 2.6) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    const steps = 90;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const phase = (u * freq - t * 1.45) % 1;
      const p = phase < 0 ? phase + 1 : phase;
      let val = 0;
      if (p > 0.36 && p < 0.42) val = Math.sin(((p - 0.36) / 0.06) * Math.PI) * 0.25;
      else if (p >= 0.44 && p < 0.48) val = -0.35 * Math.sin(((p - 0.44) / 0.04) * Math.PI);
      else if (p >= 0.48 && p < 0.54) val = 1.0 * Math.sin(((p - 0.48) / 0.06) * Math.PI);
      else if (p >= 0.54 && p < 0.59) val = -0.48 * Math.sin(((p - 0.54) / 0.05) * Math.PI);
      else if (p >= 0.64 && p < 0.74) val = 0.28 * Math.sin(((p - 0.64) / 0.1) * Math.PI);
      else val = Math.sin(u * 26 + t * 4) * 0.04;

      const px = x + u * w;
      const py = y + h * 0.5 - val * (h * 0.44) * amp;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawScanlines(ctx, w, h, alpha = 0.09, step = 4) {
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
    for (let y = 0; y < h; y += step) {
      ctx.fillRect(0, y, w, 1);
    }
    ctx.restore();
  }

  function drawCornerBrackets(ctx, x, y, w, h, len, color, lw = 2) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.beginPath();
    // TL
    ctx.moveTo(x, y + len); ctx.lineTo(x, y); ctx.lineTo(x + len, y);
    // TR
    ctx.moveTo(x + w - len, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + len);
    // BR
    ctx.moveTo(x + w, y + h - len); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - len, y + h);
    // BL
    ctx.moveTo(x + len, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - len);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * High-contrast Lazy-Lighting style white perspective alignment grid
   * Pure #000000 background + bright white mesh so physical box corners & seams snap effortlessly.
   */
  function drawTestGrid(ctx, w, h, zoneId, color, label) {
    ctx.save();
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, w, h);

    const cols = zoneId === "center" ? 16 : zoneId === "platform" ? 14 : 8;
    const rows = zoneId === "center" ? 9 : zoneId === "platform" ? 4 : 8;
    const cw = w / cols;
    const ch = h / rows;

    // Crisp white perspective grid lines (just like Lazy Lighting calibration mesh)
    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.lineWidth = 1.6;
    for (let i = 1; i < cols; i++) {
      ctx.beginPath();
      ctx.moveTo(i * cw, 0);
      ctx.lineTo(i * cw, h);
      ctx.stroke();
    }
    for (let j = 1; j < rows; j++) {
      ctx.beginPath();
      ctx.moveTo(0, j * ch);
      ctx.lineTo(w, j * ch);
      ctx.stroke();
    }

    // Subtle diagonals to verify true planar homography symmetry
    ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(w, h);
    ctx.moveTo(w, 0); ctx.lineTo(0, h);
    ctx.stroke();

    // Bold bright white perimeter + colored corner brackets for razor-sharp edge snapping
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    drawCornerBrackets(ctx, 8, 8, w - 16, h - 16, Math.min(w, h) * 0.12, color || "#38bdf8", 4);

    // Compact center label pill
    const bw = Math.min(w * 0.68, 280);
    const bh = 54;
    ctx.fillStyle = "rgba(0, 0, 0, 0.86)";
    ctx.fillRect(w * 0.5 - bw * 0.5, h * 0.5 - bh * 0.5, bw, bh);
    ctx.strokeStyle = color || "#ffffff";
    ctx.lineWidth = 2;
    ctx.strokeRect(w * 0.5 - bw * 0.5, h * 0.5 - bh * 0.5, bw, bh);

    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${zoneId === "center" ? 22 : 18}px "JetBrains Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label || zoneId.toUpperCase(), w * 0.5, h * 0.5 - 8);

    ctx.fillStyle = color || "#38bdf8";
    ctx.font = `600 12px "JetBrains Mono", monospace`;
    ctx.fillText("3D ALIGNMENT MESH", w * 0.5, h * 0.5 + 14);
    ctx.restore();
  }

  /**
   * CENTER BACKDROP (1280x720) Procedural Visuals for Q02 (overlay) & Q04..Q12
   */
  function drawCenterScene(ctx, w, h, cue, state) {
    const { timeSec, tension, waterSafe, faceSpot, actors, trackerVideo, visibility } = state;
    if (!cue || visibility <= 0.01) return;

    const kind = cue.sceneVisual;
    if (!kind) return;

    ctx.save();
    ctx.globalAlpha = visibility;

    // Q02 ERROR overlay on top of active news video
    if (kind === "error_storm") {
      const pulse = Math.sin(timeSec * 14) > 0.25 ? 1 : 0;
      if (pulse) {
        ctx.fillStyle = "rgba(220, 20, 40, 0.22)";
        ctx.fillRect(0, 0, w, h);

        // Red ERROR banner
        ctx.fillStyle = "rgba(185, 16, 32, 0.92)";
        ctx.fillRect(w * 0.26, h * 0.39, w * 0.48, 128);
        ctx.strokeStyle = "#fca5a5";
        ctx.lineWidth = 3;
        ctx.strokeRect(w * 0.26, h * 0.39, w * 0.48, 128);

        ctx.fillStyle = "#ffffff";
        ctx.font = '800 58px "JetBrains Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("SIGNAL ERROR", w * 0.5, h * 0.455);

        ctx.fillStyle = "#fecaca";
        ctx.font = '600 18px "JetBrains Mono", monospace';
        ctx.fillText("FEED INTERRUPTED // ARSENIC DATA CORRUPTED", w * 0.5, h * 0.525);
      }
      // Static glitch slices
      for (let i = 0; i < 4; i++) {
        const gy = ((timeSec * 370 + i * 179) % h);
        ctx.fillStyle = i % 2 === 0 ? "rgba(239, 68, 68, 0.38)" : "rgba(255, 255, 255, 0.22)";
        ctx.fillRect(0, gy, w, 3 + (i % 3) * 4);
      }
      ctx.restore();
      return;
    }

    // Q04: Field Investigation / Unease (matches Image 5 Scenes 3 & 4)
    if (kind === "field_unease") {
      const u = clamp(tension, 0, 1);
      const bgRgb = mixRgb([6, 18, 28], [26, 5, 10], u);
      const accRgb = mixRgb([56, 189, 248], [239, 68, 68], u);
      const acc = `rgb(${accRgb[0]},${accRgb[1]},${accRgb[2]})`;

      const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, 40, w * 0.5, h * 0.5, w * 0.65);
      grad.addColorStop(0, `rgba(${bgRgb[0] + 18}, ${bgRgb[1] + 22}, ${bgRgb[2] + 28}, 1)`);
      grad.addColorStop(1, "#020408");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle topographic / river contour waves
      ctx.strokeStyle = `rgba(${accRgb[0]},${accRgb[1]},${accRgb[2]}, 0.16)`;
      ctx.lineWidth = 1.5;
      for (let r = 0; r < 14; r++) {
        ctx.beginPath();
        const baseY = h * 0.14 + r * 42;
        for (let x = 0; x <= w; x += 24) {
          const dy = Math.sin(x * 0.007 + timeSec * (0.9 + u * 1.4) + r * 0.6) * (12 + u * 16);
          if (x === 0) ctx.moveTo(x, baseY + dy);
          else ctx.lineTo(x, baseY + dy);
        }
        ctx.stroke();
      }

      // River contamination map frame (top-left)
      drawCornerBrackets(ctx, 56, 52, 310, 210, 18, acc, 2);
      ctx.fillStyle = "rgba(4, 10, 18, 0.55)";
      ctx.fillRect(56, 52, 310, 210);
      ctx.fillStyle = acc;
      ctx.font = '700 14px "JetBrains Mono", monospace';
      ctx.textAlign = "left";
      ctx.fillText("KOK - MAE SAI BASIN // LIVE MAP", 72, 76);

      // Pulsing contamination hotspots on map
      const spots = [
        [140, 145], [215, 178], [295, 132], [250, 218]
      ];
      ctx.strokeStyle = `rgba(${accRgb[0]},${accRgb[1]},${accRgb[2]}, 0.45)`;
      ctx.beginPath();
      spots.forEach(([sx, sy], idx) => (idx === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy)));
      ctx.stroke();
      for (const [sx, sy] of spots) {
        const rad = 6 + ((timeSec * 22) % 24);
        ctx.strokeStyle = `rgba(239, 68, 68, ${1 - rad / 30})`;
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#ef4444";
        ctx.beginPath();
        ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Live Actor Reactive Aura (when AI BodyPose / Motion / Mouse tracking is ON)
      if (actors && actors.length > 0) {
        for (const a of actors) {
          const ax = a.x * w;
          const ay = a.y * h;
          const auraR = 90 + a.speed * 180 + Math.sin(timeSec * 4) * 12;
          const ag = ctx.createRadialGradient(ax, ay, 8, ax, ay, auraR);
          ag.addColorStop(0, `rgba(${accRgb[0]},${accRgb[1]},${accRgb[2]}, 0.42)`);
          ag.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = ag;
          ctx.beginPath();
          ctx.arc(ax, ay, auraR, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = acc;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(ax, ay, 36 + a.speed * 50, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Bottom header strip
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.font = '600 16px "JetBrains Mono", monospace';
      ctx.textAlign = "right";
      ctx.fillText(u < 0.48 ? "SCENE 04 // FIELD INVESTIGATION" : "SCENE 04 // RISING UNEASE", w - 56, 76);
      drawScanlines(ctx, w, h, 0.1, 4);
      ctx.restore();
      return;
    }

    // Q05: The Interrogation — Full Crimson-Red Face Scan + Lie Detection Analysis
    if (kind === "interrogation") {
      const u = clamp(tension, 0, 1);
      const hr = Math.round(74 + u * 72 + Math.sin(timeSec * 3.1) * 3);
      const stressPct = Math.round(18 + u * 78);
      const deceptionPct = Math.round(8 + u * 86);
      const isLying = u >= 0.62;
      const mainCol = "#ef4444";

      ctx.fillStyle = "#0b0204";
      ctx.fillRect(0, 0, w, h);

      // Ambient crimson radial glow (intensifies with tension)
      const bg = ctx.createRadialGradient(w * 0.44, h * 0.48, 30, w * 0.44, h * 0.48, w * 0.58);
      bg.addColorStop(0, `rgba(165, 16, 28, ${(0.36 + u * 0.22).toFixed(2)})`);
      bg.addColorStop(0.65, "rgba(65, 6, 14, 0.28)");
      bg.addColorStop(1, "#050103");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // LEFT PANEL: FACE SCAN biometrics
      ctx.strokeStyle = "rgba(239, 68, 68, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(46, 74, 240, 290);
      ctx.fillStyle = "#fca5a5";
      ctx.font = '700 18px "JetBrains Mono", monospace';
      ctx.textAlign = "left";
      ctx.fillText("FACE SCAN", 62, 108);

      // Stylized wireframe face grid inside left box
      const fx = 166;
      const fy = 212;
      ctx.strokeStyle = "rgba(248, 113, 113, 0.6)";
      ctx.beginPath();
      ctx.ellipse(fx, fy, 46, 62, 0, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(fx - 44, fy + i * 20);
        ctx.lineTo(fx + 44, fy + i * 20);
        ctx.stroke();
      }
      // Mini audio spectrum bars
      for (let b = 0; b < 18; b++) {
        const bh = 8 + Math.abs(Math.sin(timeSec * 7 + b * 0.7)) * (26 + u * 26);
        ctx.fillStyle = b % 3 === 0 ? "#fca5a5" : "#ef4444";
        ctx.fillRect(62 + b * 11.5, 344 - bh, 7, bh);
      }

      // CENTER: Live Camera Feed (if webcam ready) OR stylized biometric scan target
      const boxX = 330;
      const boxY = 74;
      const boxW = 420;
      const boxH = 490;
      ctx.save();
      ctx.beginPath();
      ctx.rect(boxX, boxY, boxW, boxH);
      ctx.clip();

      if (trackerVideo && trackerVideo.readyState >= 2 && trackerVideo.videoWidth > 0) {
        // Center-crop live camera feed into portrait monitor frame with crimson interrogation tint
        const vw = trackerVideo.videoWidth;
        const vh = trackerVideo.videoHeight;
        const srcRatio = vw / vh;
        const dstRatio = boxW / boxH;
        let sx = 0, sy = 0, sw = vw, sh = vh;
        if (srcRatio > dstRatio) {
          sw = vh * dstRatio;
          sx = (vw - sw) * 0.5;
        } else {
          sh = vw / dstRatio;
          sy = (vh - sh) * 0.5;
        }
        ctx.filter = `grayscale(0.75) contrast(1.25) brightness(${isLying ? 0.86 : 0.94})`;
        ctx.drawImage(trackerVideo, sx, sy, sw, sh, boxX, boxY, boxW, boxH);
        ctx.filter = "none";
        ctx.fillStyle = `rgba(185, 18, 32, ${(0.22 + u * 0.12).toFixed(2)})`;
        ctx.fillRect(boxX, boxY, boxW, boxH);
      } else {
        ctx.fillStyle = "#160407";
        ctx.fillRect(boxX, boxY, boxW, boxH);
        // Clean biometric head silhouette + mesh
        ctx.strokeStyle = mainCol;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(boxX + boxW * 0.5, boxY + boxH * 0.46, 108, 142, 0, 0, Math.PI * 2);
        ctx.stroke();
        // Animated landmark dots
        const pts = [
          [-42, -26], [42, -26], [0, 8], [-32, 54], [32, 54], [0, 58], [-70, 12], [70, 12], [0, -76]
        ];
        ctx.fillStyle = "#fecaca";
        for (const [dx, dy] of pts) {
          const px = boxX + boxW * 0.5 + dx + Math.sin(timeSec * 3 + dx) * 2;
          const py = boxY + boxH * 0.46 + dy + Math.cos(timeSec * 2.5 + dy) * 2;
          ctx.beginPath();
          ctx.arc(px, py, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Horizontal crimson laser scan line sweeping down center face frame
      const scanY = boxY + ((timeSec * 140) % boxH);
      const sg = ctx.createLinearGradient(0, scanY - 24, 0, scanY + 24);
      sg.addColorStop(0, "rgba(0,0,0,0)");
      sg.addColorStop(0.5, "rgba(239, 68, 68, 0.58)");
      sg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sg;
      ctx.fillRect(boxX, scanY - 24, boxW, 48);
      ctx.restore();

      drawCornerBrackets(ctx, boxX, boxY, boxW, boxH, 34, mainCol, 3.5);
      ctx.fillStyle = "#f87171";
      ctx.font = '700 15px "JetBrains Mono", monospace';
      ctx.textAlign = "left";
      ctx.fillText(isLying ? "SUBJECT: MP // DECEPTION ALERT" : "SUBJECT: MP // TRACKING LOCK", boxX + 12, boxY + boxH + 26);

      // RIGHT PANEL: LIE DETECTION ANALYSIS
      const rx = 794;
      ctx.fillStyle = "#fee2e2";
      ctx.font = '700 28px "JetBrains Mono", monospace';
      ctx.textAlign = "left";
      ctx.fillText("LIE DETECTION ANALYSIS", rx, 112);

      ctx.strokeStyle = "rgba(239, 68, 68, 0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rx, 130);
      ctx.lineTo(w - 52, 130);
      ctx.stroke();

      drawECG(ctx, rx, 148, w - rx - 52, 92, timeSec, 2.2 + u * 2.4, 0.65 + u * 0.45, "#ef4444", 3);

      // Metric rows
      const metrics = [
        ["Heart Rate", `${hr} bpm`, hr > 105 ? "#ef4444" : "#fecaca"],
        ["Stress", `${stressPct}%`, stressPct > 65 ? "#ef4444" : "#fca5a5"],
        ["Deception Probability", `${deceptionPct}%`, "#ef4444"]
      ];
      metrics.forEach(([lbl, val, col], idx) => {
        const my = 310 + idx * 64;
        ctx.fillStyle = "#fca5a5";
        ctx.font = '500 22px "JetBrains Mono", monospace';
        ctx.textAlign = "left";
        ctx.fillText(lbl, rx, my);
        ctx.fillStyle = col;
        ctx.font = '800 30px "JetBrains Mono", monospace';
        ctx.textAlign = "right";
        ctx.fillText(val, w - 52, my);
      });

      if (isLying && Math.sin(timeSec * 9) > -0.2) {
        ctx.fillStyle = "rgba(220, 38, 38, 0.24)";
        ctx.fillRect(rx, 496, w - rx - 52, 56);
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 2;
        ctx.strokeRect(rx, 496, w - rx - 52, 56);
        ctx.fillStyle = "#fecaca";
        ctx.font = '800 22px "JetBrains Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillText("⚠ HIGH DECEPTION DETECTED", rx + (w - rx - 52) * 0.5, 531);
      }

      drawScanlines(ctx, w, h, 0.08, 4);
      ctx.restore();
      return;
    }

    // Q06: The Water Test — Clinical Beaker + Rigged "NOT DETECTED" (matches Image 5 Scene 6!)
    if (kind === "water_test") {
      ctx.fillStyle = "#030a12";
      ctx.fillRect(0, 0, w, h);

      const bg = ctx.createRadialGradient(w * 0.36, h * 0.5, 20, w * 0.42, h * 0.5, w * 0.55);
      bg.addColorStop(0, waterSafe ? "rgba(16, 125, 110, 0.28)" : "rgba(14, 72, 110, 0.30)");
      bg.addColorStop(1, "#02050b");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle molecular hexagons on left
      ctx.strokeStyle = "rgba(148, 210, 255, 0.14)";
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 6; i++) {
        const hx = 135 + (i % 2) * 75;
        const hy = 155 + Math.floor(i / 2) * 92;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (Math.PI / 3) * k + Math.PI / 6;
          const px = hx + Math.cos(ang) * 42;
          const py = hy + Math.sin(ang) * 42;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }

      // Glowing Glass Beaker (center-left)
      const bx = 345;
      const by = 148;
      const bw = 220;
      const bh = 310;
      // Liquid fill inside beaker
      const liqY = by + 108;
      const liqCol = waterSafe ? "rgba(125, 235, 240, 0.36)" : "rgba(234, 179, 8, 0.30)";
      ctx.fillStyle = liqCol;
      ctx.fillRect(bx + 8, liqY, bw - 16, bh - (liqY - by) - 8);
      // Surface wave
      ctx.strokeStyle = waterSafe ? "#67e8f9" : "#facc15";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let x = bx + 8; x <= bx + bw - 8; x += 6) {
        const wy = liqY + Math.sin(x * 0.05 + timeSec * 3.5) * 3.5;
        if (x === bx + 8) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
      // Rising bubbles
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      for (let b = 0; b < 9; b++) {
        const bpx = bx + 32 + ((b * 43) % (bw - 64));
        const bpy = by + bh - 20 - (((timeSec * (26 + b * 4) + b * 37) % (bh - 135)));
        ctx.beginPath();
        ctx.arc(bpx, bpy, 2.5 + (b % 3), 0, Math.PI * 2);
        ctx.fill();
      }
      // Beaker outline & measurement ticks
      ctx.strokeStyle = "rgba(226, 232, 240, 0.78)";
      ctx.lineWidth = 3;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.lineWidth = 1.5;
      for (let m = 0; m < 6; m++) {
        const my = by + 65 + m * 38;
        ctx.beginPath();
        ctx.moveTo(bx + bw - 34, my);
        ctx.lineTo(bx + bw - 8, my);
        ctx.stroke();
      }

      // RIGHT PANEL: WATER ANALYSIS readout (matches Image 5 Scene 6!)
      const rx = 640;
      ctx.fillStyle = "#e2e8f0";
      ctx.font = '700 32px "JetBrains Mono", monospace';
      ctx.textAlign = "left";
      ctx.fillText("WATER ANALYSIS", rx, 200);

      ctx.strokeStyle = "rgba(226, 232, 240, 0.25)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(rx, 222);
      ctx.lineTo(w - 90, 222);
      ctx.stroke();

      ctx.fillStyle = "#94a3b8";
      ctx.font = '500 24px "JetBrains Mono", monospace';
      ctx.fillText("As (Arsenic)", rx, 276);

      ctx.fillStyle = waterSafe ? "#6ee7b7" : "#fbbf24";
      ctx.font = '800 30px "JetBrains Mono", monospace';
      ctx.textAlign = "right";
      ctx.fillText(waterSafe ? "< 0.001 mg/L" : "SCANNING...", w - 90, 276);

      // Big Status Box
      const stX = rx;
      const stY = 318;
      const stW = w - rx - 90;
      const stH = 104;
      if (waterSafe) {
        ctx.fillStyle = "rgba(16, 185, 129, 0.16)";
        ctx.fillRect(stX, stY, stW, stH);
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 3;
        ctx.strokeRect(stX, stY, stW, stH);
        ctx.fillStyle = "#6ee7b7";
        ctx.font = '800 42px "JetBrains Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("✓ NOT DETECTED", stX + stW * 0.5, stY + stH * 0.52);
      } else {
        const scanPulse = 0.55 + 0.45 * Math.sin(timeSec * 6);
        ctx.fillStyle = `rgba(245, 158, 11, ${0.12 * scanPulse})`;
        ctx.fillRect(stX, stY, stW, stH);
        ctx.strokeStyle = "#f59e0b";
        ctx.lineWidth = 2.5;
        ctx.strokeRect(stX, stY, stW, stH);
        ctx.fillStyle = "#fde68a";
        ctx.font = '700 34px "JetBrains Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("ANALYZING SAMPLE...", stX + stW * 0.5, stY + stH * 0.52);
      }

      drawScanlines(ctx, w, h, 0.07, 4);
      ctx.restore();
      return;
    }

    // Q07: Static Single-Mark Face Projection Mapping (pure #000000 surround + soft vignette hotspot)
    if (kind === "face_mapping") {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, w, h);

      const cx = (faceSpot?.x ?? 0.5) * w;
      const cy = (faceSpot?.y ?? 0.48) * h;
      const rx = 110 * (faceSpot?.scale ?? 1.0);
      const ry = 148 * (faceSpot?.scale ?? 1.0);
      const feather = clamp(faceSpot?.vignette ?? 0.35, 0.05, 0.8);

      // Soft feathered spotlight oval (placeholder/alignment until pre-recorded speaking face video is mounted)
      const g = ctx.createRadialGradient(cx, cy, Math.min(rx, ry) * (1 - feather), cx, cy, Math.max(rx, ry));
      g.addColorStop(0, "rgba(215, 228, 240, 0.22)");
      g.addColorStop(0.75, "rgba(180, 200, 220, 0.08)");
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (faceSpot?.showGuide) {
        ctx.strokeStyle = "rgba(168, 85, 247, 0.9)";
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Eye-line & center vertical crosshair for chair alignment
        ctx.strokeStyle = "rgba(168, 85, 247, 0.55)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx - rx * 0.75, cy - ry * 0.12);
        ctx.lineTo(cx + rx * 0.75, cy - ry * 0.12);
        ctx.moveTo(cx, cy - ry * 0.9);
        ctx.lineTo(cx, cy + ry * 0.9);
        ctx.stroke();

        ctx.fillStyle = "#d8b4fe";
        ctx.font = '600 13px "JetBrains Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillText("FACE MARK ALIGNMENT (EYE LINE)", cx, cy + ry + 24);
      }
      ctx.restore();
      return;
    }

    // Q08: Father + Daughter Argument (subtle dark split tension so stage lighting leads)
    if (kind === "argument_tension") {
      const u = clamp(tension, 0, 1);
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, `rgba(12, 34, 62, ${0.42 + u * 0.25})`);
      grad.addColorStop(0.5, "#030408");
      grad.addColorStop(1, `rgba(98, 12, 22, ${0.42 + u * 0.3})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Thin fractured vertical fault line down center
      ctx.strokeStyle = `rgba(248, 113, 113, ${0.22 + u * 0.35})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let y = 0; y <= h; y += 18) {
        const dx = Math.sin(y * 0.04 + timeSec * 4) * (4 + u * 16);
        if (y === 0) ctx.moveTo(w * 0.5 + dx, y);
        else ctx.lineTo(w * 0.5 + dx, y);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Q09: Chaos & Hallucination (escalating with Tension slider)
    if (kind === "chaos_mind") {
      const u = clamp(tension, 0.2, 1);
      ctx.fillStyle = "#080205";
      ctx.fillRect(0, 0, w, h);

      const words = ["ARSENIC 0.131 mg/L", "NOT DETECTED?", "SILENCED", "SPEAK THE TRUTH", "ERROR", "HELP FATHER?"];
      const count = Math.floor(6 + u * 18);
      for (let i = 0; i < count; i++) {
        const seed = Math.floor(timeSec * (4 + u * 10)) + i * 31;
        const wx = ((seed * 197) % (w - 260)) + 130;
        const wy = ((seed * 313) % (h - 120)) + 60;
        ctx.fillStyle = i % 3 === 0 ? `rgba(239, 68, 68, ${0.35 + u * 0.45})` : `rgba(226, 232, 240, ${0.18 + u * 0.25})`;
        ctx.font = `800 ${18 + (seed % 26)}px "JetBrains Mono", monospace`;
        ctx.textAlign = "center";
        ctx.fillText(words[seed % words.length], wx, wy);
      }

      // Flashing glitch bars
      for (let g = 0; g < Math.floor(3 + u * 10); g++) {
        const gy = ((timeSec * (280 + g * 95) + g * 113) % h);
        ctx.fillStyle = g % 2 === 0 ? `rgba(239, 68, 68, ${0.22 + u * 0.3})` : "rgba(255,255,255,0.16)";
        ctx.fillRect(0, gy, w, 2 + (g % 5) * 4);
      }
      drawECG(ctx, 40, h * 0.42, w - 80, 140, timeSec, 3 + u * 4, 0.8 + u * 0.5, "#ef4444", 3);
      ctx.restore();
      return;
    }

    // Q10: Live Broadcast Pressure Countdown
    if (kind === "live_pressure") {
      ctx.fillStyle = "#06060b";
      ctx.fillRect(0, 0, w, h);
      const blink = Math.sin(timeSec * 6.5) > 0;
      ctx.fillStyle = blink ? "#ef4444" : "#7f1d1d";
      ctx.beginPath();
      ctx.arc(w * 0.5 - 140, h * 0.36, 16, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#f8fafc";
      ctx.font = '800 54px "JetBrains Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("ON AIR STANDBY", w * 0.5 + 24, h * 0.36);

      ctx.fillStyle = "#facc15";
      ctx.font = '600 22px "JetBrains Mono", monospace';
      ctx.fillText("WAITING FOR LIVE BROADCAST RESUME...", w * 0.5, h * 0.52);

      drawCornerBrackets(ctx, 180, 140, w - 360, h - 280, 32, "rgba(239, 68, 68, 0.7)", 2.5);
      drawScanlines(ctx, w, h, 0.1, 4);
      ctx.restore();
      return;
    }

    // Q11: Trance / Water Horizon Waves (4-edge black encroachment + Mode B actor chase over 30s)
    if (kind === "trance_waves") {
      if (global.SV_Q11_TRANCE?.drawCenter) {
        global.SV_Q11_TRANCE.drawCenter(ctx, w, h, cue, state);
        ctx.restore();
        return;
      }
      ctx.fillStyle = "#02060d";
      ctx.fillRect(0, 0, w, h);

      const lines = 11;
      for (let l = 0; l < lines; l++) {
        const ratio = l / (lines - 1);
        const baseY = h * (0.36 + ratio * 0.44);
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.14 + (1 - Math.abs(ratio - 0.5) * 2) * 0.52})`;
        ctx.lineWidth = l === 5 ? 3.2 : 1.5;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 14) {
          let dy = Math.sin(x * 0.009 + timeSec * 1.6 + l * 0.55) * (10 + l * 1.5);
          if (actors && actors.length > 0) {
            for (const a of actors) {
              const dist = Math.abs(x - a.x * w);
              if (dist < 260) {
                const inf = Math.cos((dist / 260) * Math.PI * 0.5);
                dy += Math.sin(dist * 0.055 - timeSec * 6) * inf * (34 + a.speed * 70);
              }
            }
          }
          if (x === 0) ctx.moveTo(x, baseY + dy);
          else ctx.lineTo(x, baseY + dy);
        }
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    // Q12: Final Collapse — Truth / Conscience Drain Bar (linked to Tension slider or actor crouch)
    if (kind === "final_collapse") {
      let drain = clamp(tension, 0, 1);
      // If BodyPose tracking is active and actor crouches low (y > 0.55), blend crouch into drain
      if (actors && actors.length > 0) {
        const primary = actors[0];
        if (primary.y > 0.45) {
          drain = Math.max(drain, clamp((primary.y - 0.45) / 0.42, 0, 1));
        }
      }
      const remain = clamp(1 - drain, 0, 1);
      const colRgb = mixRgb([56, 189, 248], [220, 38, 38], drain);
      const col = `rgb(${colRgb[0]},${colRgb[1]},${colRgb[2]})`;

      ctx.fillStyle = "#030204";
      ctx.fillRect(0, 0, w, h);

      // Subtle collapsing vignette
      const vg = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, w * 0.55);
      vg.addColorStop(0, `rgba(${colRgb[0]}, ${colRgb[1]}, ${colRgb[2]}, ${0.18 * (1 - drain * 0.5)})`);
      vg.addColorStop(1, "#000000");
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);

      // Minimalist Integrity / Truth Bar
      const bw = 640;
      const bh = 38;
      const bx = (w - bw) * 0.5;
      const by = h * 0.46;

      ctx.fillStyle = "#94a3b8";
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.textAlign = "left";
      ctx.fillText("INTEGRITY // SILENCED VOICE", bx, by - 18);

      ctx.fillStyle = col;
      ctx.textAlign = "right";
      ctx.fillText(`${Math.round(remain * 100)}%`, bx + bw, by - 18);

      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = col;
      ctx.fillRect(bx, by, bw * remain, bh);
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, bw, bh);

      drawECG(ctx, bx, by + 70, bw, 80, timeSec, remain < 0.08 ? 0.01 : 1.5 + drain * 2, remain < 0.08 ? 0.02 : 0.7, col, 2.5);
      ctx.restore();
    }

    // Q13: Voice Keyword Trigger — Procedural fallback only when real media isn't loaded yet
    if (kind === "voice_trigger") {
      const q13 = state.q13 || { fallbackTheme: "idle", hasLoadedMedia: false };
      if (q13.hasLoadedMedia || q13.fallbackTheme === "idle") {
        ctx.restore();
        return;
      }

      if (q13.fallbackTheme === "fire") {
        const bg = ctx.createLinearGradient(0, h, 0, 0);
        bg.addColorStop(0, "rgba(180, 35, 8, 0.92)");
        bg.addColorStop(0.45, "rgba(120, 22, 6, 0.65)");
        bg.addColorStop(1, "rgba(12, 4, 2, 0.92)");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Rising procedural embers & warm flicker
        const flicker = 0.85 + 0.15 * Math.sin(timeSec * 11.3) * Math.cos(timeSec * 6.7);
        const glow = ctx.createRadialGradient(w * 0.5, h * 0.92, 40, w * 0.5, h * 0.85, w * 0.62);
        glow.addColorStop(0, `rgba(255, 165, 36, ${0.55 * flicker})`);
        glow.addColorStop(0.5, `rgba(234, 88, 12, ${0.28 * flicker})`);
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);

        for (let i = 0; i < 42; i++) {
          const seed = i * 137.5;
          const life = (timeSec * (0.28 + (i % 5) * 0.07) + (seed % 1)) % 1;
          const ex = ((seed * 19) % w) + Math.sin(timeSec * 2.4 + i) * 34;
          const ey = h * (1.05 - life * 1.15);
          const rad = (1 - life) * (3.5 + (i % 4) * 1.6);
          ctx.fillStyle = `rgba(255, ${140 + (i % 90)}, 40, ${(1 - life) * 0.85})`;
          ctx.beginPath();
          ctx.arc(ex, ey, Math.max(0.8, rad), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (q13.fallbackTheme === "rain") {
        ctx.fillStyle = "rgba(6, 14, 26, 0.92)";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "rgba(148, 205, 255, 0.42)";
        ctx.lineWidth = 1.6;
        for (let i = 0; i < 90; i++) {
          const rx = ((i * 83.7 + timeSec * 120) % (w + 80)) - 40;
          const ry = ((i * 59.3 + timeSec * (680 + (i % 5) * 90)) % (h + 120)) - 60;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - 6, ry + 34 + (i % 3) * 12);
          ctx.stroke();
        }
      } else if (q13.fallbackTheme === "lightning") {
        const pulse = Math.pow(Math.max(0, Math.sin(timeSec * 3.8) * Math.sin(timeSec * 13.7)), 6);
        ctx.fillStyle = `rgba(${Math.round(12 + pulse * 140)}, ${Math.round(16 + pulse * 165)}, ${Math.round(32 + pulse * 210)}, 0.94)`;
        ctx.fillRect(0, 0, w, h);
      }

      ctx.restore();
    }
  }

  /**
   * LEFT & RIGHT DRAPED WING CANVASES (512x512) — matches Pearly's Image 5 Reference!
   */
  function drawWingScene(ctx, w, h, side, cue, state) {
    const { timeSec, tension, waterSafe, visibility, showTestGrid, zoneColor, zoneLabel } = state;

    ctx.clearRect(0, 0, w, h);

    if (showTestGrid) {
      drawTestGrid(ctx, w, h, side, zoneColor, zoneLabel);
      return;
    }

    if (!cue || !cue.wingsActive || visibility <= 0.01) {
      // Leave wing canvas transparent so real Pixabay MP4 wing layers (Q00/Q01/Q02) shine cleanly through
      return;
    }

    const kind = cue.sceneVisual;
    const u = clamp(tension, 0, 1);

    ctx.save();
    ctx.globalAlpha = visibility;
    // Q11 overlays transparent black waves over live wing water video; skip opaque dark base fill
    if (kind !== "trance_waves") {
      ctx.fillStyle = "#030710";
      ctx.fillRect(0, 0, w, h);
    }

    if (kind === "error_storm") {
      const flash = Math.sin(timeSec * 15 + (side === "left" ? 0 : 1.5)) > 0.1;
      ctx.fillStyle = flash ? "rgba(220, 20, 40, 0.34)" : "#050205";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = flash ? "#fecaca" : "#ef4444";
      ctx.font = '800 44px "JetBrains Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText("ERROR", w * 0.5, h * 0.58);
      ctx.font = '600 18px "JetBrains Mono", monospace';
      ctx.fillText(side === "left" ? "NO SIGNAL // CH-01" : "DATA CORRUPT // CH-02", w * 0.5, h * 0.69);
      ctx.restore();
      return;
    }

    if (kind === "field_unease") {
      const isTense = u >= 0.48;
      const col = isTense ? "#ef4444" : "#38bdf8";
      ctx.fillStyle = isTense ? "rgba(80, 10, 18, 0.4)" : "rgba(8, 30, 48, 0.45)";
      ctx.fillRect(0, 0, w, h);

      if (side === "left") {
        // Left Wing: FIELD REPORT + ECG Waveform (Image 5 Scene 3 & 4)
        ctx.fillStyle = "#e2e8f0";
        ctx.font = '700 24px "JetBrains Mono", monospace';
        ctx.textAlign = "left";
        ctx.fillText(isTense ? "SIGNAL UNSTABLE" : "FIELD REPORT", 28, h * 0.58);
        drawECG(ctx, 20, h * 0.64, w - 40, 110, timeSec, 2.2 + u * 2.5, 0.8 + u * 0.4, col, 3.2);
      } else {
        // Right Wing: SAMPLE ANALYSIS (Scene 3) -> STRESS LEVEL 78% (Scene 4)
        if (!isTense) {
          ctx.fillStyle = "#93c5fd";
          ctx.font = '700 22px "JetBrains Mono", monospace';
          ctx.textAlign = "center";
          ctx.fillText("SAMPLE ANALYSIS", w * 0.54, h * 0.38);

          // Glowing test tube
          ctx.strokeStyle = "#cbd5e1";
          ctx.lineWidth = 3;
          ctx.strokeRect(w * 0.38, h * 0.44, 52, 180);
          ctx.fillStyle = "rgba(239, 68, 68, 0.72)";
          const fillH = 85 + Math.sin(timeSec * 2.2) * 14;
          ctx.fillRect(w * 0.38 + 4, h * 0.44 + 180 - fillH, 44, fillH - 4);

          // Scale ticks
          ctx.fillStyle = "#94a3b8";
          ctx.font = '600 15px "JetBrains Mono", monospace';
          ctx.textAlign = "left";
          ["0.20", "0.15", "0.10", "0.05", "0.01"].forEach((t, idx) => {
            ctx.fillText(t, w * 0.54, h * 0.48 + idx * 36);
          });
        } else {
          const pct = Math.round(52 + u * 44);
          ctx.fillStyle = "#fca5a5";
          ctx.font = '700 22px "JetBrains Mono", monospace';
          ctx.textAlign = "center";
          ctx.fillText("STRESS LEVEL", w * 0.56, h * 0.36);

          ctx.fillStyle = "#ef4444";
          ctx.font = '800 66px "JetBrains Mono", monospace';
          ctx.fillText(`${pct}%`, w * 0.56, h * 0.50);

          // Stylized wireframe head/brain glow below percentage
          ctx.strokeStyle = "rgba(248, 113, 113, 0.85)";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(w * 0.56, h * 0.72, 62, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = `rgba(239, 68, 68, ${0.28 + 0.2 * Math.sin(timeSec * 6)})`;
          ctx.beginPath();
          ctx.arc(w * 0.56, h * 0.70, 44, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      return;
    }

    if (kind === "interrogation") {
      if (side === "left") {
        // Left Wing: Blinking ● REC + live timecode (Image 5 Scene 5!)
        ctx.fillStyle = "rgba(35, 6, 12, 0.55)";
        ctx.fillRect(0, 0, w, h);
        const blink = Math.sin(timeSec * 4.5) > -0.25;
        ctx.fillStyle = blink ? "#ef4444" : "#7f1d1d";
        ctx.beginPath();
        ctx.arc(105, h * 0.66, 20, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#f87171";
        ctx.font = '800 54px "JetBrains Mono", monospace';
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText("REC", 142, h * 0.66);

        // Live audio bars under REC
        for (let i = 0; i < 12; i++) {
          const bh = 10 + Math.abs(Math.sin(timeSec * 8 + i)) * (26 + u * 30);
          ctx.fillStyle = "#ef4444";
          ctx.fillRect(52 + i * 24, h * 0.88 - bh, 14, bh);
        }
      } else {
        // Right Wing: Vertical Red Deception Level Bar Gauge (Image 5 Scene 5!)
        ctx.fillStyle = "rgba(42, 6, 12, 0.52)";
        ctx.fillRect(0, 0, w, h);
        const segs = 12;
        const lit = Math.max(2, Math.round((0.25 + u * 0.75) * segs));
        const bx = w * 0.42;
        const bw = 110;
        for (let s = 0; s < segs; s++) {
          const sy = h * 0.88 - (s + 1) * 28;
          const active = s < lit;
          ctx.fillStyle = active ? (s > 8 ? "#ef4444" : "#f97316") : "rgba(255,255,255,0.09)";
          ctx.fillRect(bx, sy, bw, 20);
        }
        ctx.fillStyle = "#fca5a5";
        ctx.font = '700 18px "JetBrains Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillText("DECEPTION", bx + bw * 0.5, h * 0.22);
      }
      ctx.restore();
      return;
    }

    if (kind === "water_test") {
      if (side === "left") {
        // Left Wing: Test-tube rack graphic (Image 5 Scene 6!)
        ctx.fillStyle = "rgba(8, 28, 42, 0.48)";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 4; i++) {
          const tx = 58 + i * 76;
          const ty = h * 0.50;
          ctx.strokeStyle = "rgba(186, 230, 253, 0.78)";
          ctx.lineWidth = 3;
          ctx.strokeRect(tx, ty, 38, 175);
          ctx.fillStyle = waterSafe ? "rgba(52, 211, 153, 0.45)" : "rgba(56, 189, 248, 0.45)";
          const lh = 75 + ((i * 22) % 60);
          ctx.fillRect(tx + 4, ty + 175 - lh, 30, lh - 4);
        }
      } else {
        // Right Wing: RISK LEVEL 0% (Image 5 Scene 6!)
        ctx.fillStyle = waterSafe ? "rgba(6, 42, 34, 0.48)" : "rgba(32, 24, 6, 0.48)";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#e2e8f0";
        ctx.font = '700 24px "JetBrains Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillText("RISK LEVEL", w * 0.56, h * 0.42);

        ctx.fillStyle = waterSafe ? "#34d399" : "#fbbf24";
        ctx.font = '800 72px "JetBrains Mono", monospace';
        ctx.fillText(waterSafe ? "0%" : "...", w * 0.56, h * 0.58);

        // Clean bar
        ctx.strokeStyle = waterSafe ? "#34d399" : "#fbbf24";
        ctx.lineWidth = 2.5;
        ctx.strokeRect(w * 0.34, h * 0.68, w * 0.46, 36);
        if (!waterSafe) {
          ctx.fillStyle = "rgba(251, 191, 36, 0.65)";
          ctx.fillRect(w * 0.34 + 4, h * 0.68 + 4, (w * 0.46 - 8) * (0.4 + 0.3 * Math.sin(timeSec * 4)), 28);
        }
      }
      ctx.restore();
      return;
    }

    if (kind === "argument_tension" || kind === "chaos_mind") {
      const col = side === "left" && kind === "argument_tension" ? "#38bdf8" : "#ef4444";
      drawECG(ctx, 18, h * 0.58, w - 36, 120, timeSec, 2.5 + u * 3.5, 0.7 + u * 0.5, col, 3);
      ctx.restore();
      return;
    }

    if (kind === "live_pressure") {
      ctx.fillStyle = "#ef4444";
      ctx.font = '800 32px "JetBrains Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText(side === "left" ? "● LIVE" : "ON AIR", w * 0.5, h * 0.66);
      ctx.restore();
      return;
    }

    if (kind === "trance_waves") {
      if (global.SV_Q11_TRANCE?.drawWing) {
        global.SV_Q11_TRANCE.drawWing(ctx, w, h, side, cue, state);
        ctx.restore();
        return;
      }
      for (let i = 0; i < 6; i++) {
        const y0 = h * 0.45 + i * 36;
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.22 + i * 0.08})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 16) {
          const dy = Math.sin(x * 0.02 + timeSec * 1.8 + i) * 14;
          if (x === 0) ctx.moveTo(x, y0 + dy);
          else ctx.lineTo(x, y0 + dy);
        }
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (kind === "final_collapse") {
      const remain = clamp(1 - u, 0, 1);
      if (side === "left") {
        ctx.fillStyle = "rgba(239, 68, 68, 0.75)";
        ctx.font = '700 22px "JetBrains Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillText(remain > 0.05 ? "VOICE FADING" : "SILENCED", w * 0.5, h * 0.68);
      } else {
        const bx = w * 0.44;
        const bw = 88;
        const bh = 280;
        const by = h * 0.34;
        ctx.fillStyle = "rgba(255,255,255,0.08)";
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = remain > 0.35 ? "#38bdf8" : "#ef4444";
        ctx.fillRect(bx, by + bh * (1 - remain), bw, bh * remain);
        ctx.strokeStyle = "rgba(255,255,255,0.4)";
        ctx.lineWidth = 2;
        ctx.strokeRect(bx, by, bw, bh);
      }
      ctx.restore();
    }
  }

  /**
   * ZONE 4: RAISED STAGE PLATFORM FRONT (1280x360)
   * Renders glowing toxic-river veins / currents across the front draped cloth (Option 1 & Hybrid)
   */
  function drawWaterVeins(ctx, w, h, t, rgb, intensity = 1.0) {
    ctx.save();
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, `rgba(${Math.round(rgb[0] * 0.14)}, ${Math.round(rgb[1] * 0.18)}, ${Math.round(rgb[2] * 0.28)}, 0.92)`);
    grad.addColorStop(1, "#02050b");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Organic branching luminous river/arsenic veins flowing horizontally across the draped cloth
    const [r, g, b] = rgb;
    for (let v = 0; v < 14; v++) {
      const seed = v * 1.73;
      const baseY = h * (0.14 + (v / 13) * 0.76);
      const alpha = (0.16 + (v % 3) * 0.14) * intensity;
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = v % 4 === 0 ? 2.8 : 1.3;
      ctx.shadowColor = `rgba(${r}, ${g}, ${b}, 0.65)`;
      ctx.shadowBlur = v % 4 === 0 ? 12 : 5;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 22) {
        const flow = x * 0.0055 - t * (0.42 + (v % 4) * 0.12) + seed;
        const dy =
          Math.sin(flow * 2.1) * 26 +
          Math.cos(flow * 4.7 + v) * 11 +
          Math.sin(x * 0.018 + t * 1.1 + v) * 6;
        const py = baseY + dy;
        if (x === 0) ctx.moveTo(x, py);
        else ctx.lineTo(x, py);
      }
      ctx.stroke();

      // Secondary fracture forks (gives the exact crystalline vein texture from the reference photo)
      if (v % 2 === 0) {
        ctx.lineWidth = 1.0;
        ctx.strokeStyle = `rgba(225, 244, 255, ${(alpha * 0.65).toFixed(3)})`;
        ctx.beginPath();
        const fx0 = ((v * 193 + t * 28) % (w - 180)) + 40;
        const fy0 = baseY + Math.sin(fx0 * 0.009 + t) * 18;
        ctx.moveTo(fx0, fy0);
        ctx.lineTo(fx0 + 55, fy0 + (v % 4 === 0 ? 34 : -28));
        ctx.lineTo(fx0 + 128, fy0 + (v % 4 === 0 ? 52 : -44));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawPlatformScene(ctx, w, h, cue, state) {
    const { timeSec, tension, waterSafe, visibility, showTestGrid, zoneColor, zoneLabel } = state;

    ctx.clearRect(0, 0, w, h);

    if (showTestGrid) {
      drawTestGrid(ctx, w, h, "platform", zoneColor || "#f59e0b", zoneLabel || "RAISED PLATFORM");
      return;
    }

    if (!cue || visibility <= 0.01) return;

    // Q02 uses real Pixabay glitch video behind platform canvas -> leave transparent!
    // Q11 intentionally overlays creeping black wave masks over platform_water_caustics.mp4.
    if (cue.platformMediaSrc && cue.sceneVisual !== "trance_waves") return;

    // Q03 (Blackout cut) & Q07 (Face mapping) -> pure black, zero light spill
    if (cue.kind === "blackout_cut" || cue.sceneVisual === "face_mapping") {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, w, h);
      return;
    }

    const u = clamp(tension, 0, 1);
    const kind = cue.sceneVisual;
    ctx.save();
    ctx.globalAlpha = visibility;

    if (cue.kind === "preshow_loop" || cue.kind === "video") {
      // Q00 & Q01: Iconic glowing ice-blue river veins flowing across the draped raised-stage cloth!
      drawWaterVeins(ctx, w, h, timeSec, [120, 200, 255], cue.kind === "preshow_loop" ? 0.62 : 0.85);
      ctx.restore();
      return;
    }

    if (kind === "field_unease") {
      const rgb = mixRgb([96, 195, 255], [239, 68, 68], u);
      drawWaterVeins(ctx, w, h, timeSec * (1 + u * 0.8), rgb, 0.9);
      ctx.restore();
      return;
    }

    if (kind === "interrogation") {
      ctx.fillStyle = "#120307";
      ctx.fillRect(0, 0, w, h);
      drawECG(ctx, 24, 48, w - 48, h - 96, timeSec, 3.2 + u * 3.0, 0.72 + u * 0.4, "#ef4444", 3.5);
      drawScanlines(ctx, w, h, 0.1, 4);
      ctx.restore();
      return;
    }

    if (kind === "water_test") {
      const rgb = waterSafe ? [52, 211, 153] : [245, 180, 48];
      drawWaterVeins(ctx, w, h, timeSec * 0.8, rgb, 0.88);
      ctx.restore();
      return;
    }

    if (kind === "argument_tension" || kind === "chaos_mind") {
      drawWaterVeins(ctx, w, h, timeSec * (1.4 + u), [239, 68, 68], 0.85);
      drawECG(ctx, 20, 56, w - 40, h - 112, timeSec, 4 + u * 4, 0.75 + u * 0.4, "#fca5a5", 2.8);
      ctx.restore();
      return;
    }

    if (kind === "live_pressure") {
      ctx.fillStyle = "#080306";
      ctx.fillRect(0, 0, w, h);
      const pulse = 0.4 + 0.6 * Math.abs(Math.sin(timeSec * 4));
      ctx.fillStyle = `rgba(239, 68, 68, ${pulse * 0.45})`;
      ctx.fillRect(0, h * 0.44, w, 14);
      ctx.restore();
      return;
    }

    if (kind === "trance_waves") {
      if (global.SV_Q11_TRANCE?.drawPlatformOverlay) {
        global.SV_Q11_TRANCE.drawPlatformOverlay(ctx, w, h, cue, state);
        ctx.restore();
        return;
      }
      drawWaterVeins(ctx, w, h, timeSec * 0.7, [56, 189, 248], 0.95);
      ctx.restore();
      return;
    }

    if (kind === "final_collapse") {
      const remain = clamp(1 - u, 0, 1);
      ctx.fillStyle = "#040204";
      ctx.fillRect(0, 0, w, h);
      const col = remain > 0.35 ? "#38bdf8" : "#ef4444";
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fillRect(90, h * 0.42, w - 180, 44);
      ctx.fillStyle = col;
      ctx.fillRect(90, h * 0.42, (w - 180) * remain, 44);
      ctx.restore();
      return;
    }

    drawWaterVeins(ctx, w, h, timeSec, [110, 195, 255], 0.7);
    ctx.restore();
  }

  global.SV_STAGE_ZONES = {
    drawTestGrid,
    drawCenterScene,
    drawWingScene,
    drawPlatformScene
  };
})(window);
