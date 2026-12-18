/**
 * Backdrop Scene 2: Suppression / Silenced Broadcast
 * Dramatic censored newsroom hijack, slamming redaction bars, chromatic glitch,
 * and monumental SILENCED typography reacting to actor movement & operator Glitch trigger.
 */
(function (global) {
  class Backdrop2SilencedBroadcast {
    constructor(w, h, config) {
      this.w = w;
      this.h = h;
      this.config = config;
      this.bars = [];
      for (let i = 0; i < 11; i++) {
        this.bars.push({
          y: 70 + i * 56,
          h: 22 + (i % 3) * 14,
          speed: (i % 2 === 0 ? 1 : -1) * (35 + (i % 4) * 28),
          offset: Math.random() * w,
          w: 220 + (i % 5) * 130
        });
      }
    }

    onEnter() {}

    draw(p, actors, dt, timeSec, intensity, fx) {
      if (intensity <= 0.01) return;
      const ctx = p.drawingContext;
      const react = fx.reactivity ?? 1.0;
      const manualGlitch = fx.glitchPulse || 0;
      p.push();

      // Calculate actor agitation energy
      let agitation = manualGlitch;
      for (const a of actors) {
        const speed = Math.hypot(a.vx || 0, a.vy || 0);
        agitation = Math.min(1, agitation + 0.18 * react + Math.min(0.65, speed * 0.03 * react));
      }

      // 1. Dark Crimson Emergency Backdrop
      const bgGrad = ctx.createRadialGradient(
        this.w * 0.5,
        this.h * 0.45,
        40,
        this.w * 0.5,
        this.h * 0.5,
        this.w * 0.72
      );
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.4);
      bgGrad.addColorStop(0, `rgba(68, 4, 14, ${(0.88 + pulse * 0.12) * intensity})`);
      bgGrad.addColorStop(0.65, `rgba(22, 2, 6, ${0.96 * intensity})`);
      bgGrad.addColorStop(1, `rgba(4, 0, 2, ${intensity})`);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, this.w, this.h);

      // 2. Background Redacted News Columns (faint censored document text)
      p.noStroke();
      p.textFont("monospace");
      p.textSize(13);
      p.textAlign(p.LEFT, p.TOP);
      const fakeLines = [
        "REPORT #CR-2026-0131 // ARSENIC CONTAMINATION CONFIRMED IN MAE SAI WATER SUPPLY",
        "SAMPLE A-04: 0.131 mg/L [EXCEEDS SAFETY LIMIT BY 13.1x] — URGENT PUBLIC WARNING",
        "ORDER RECEIVED: SUSPEND BROADCAST IMMEDIATELY // DO NOT PUBLISH LABORATORY DATA",
        "EDITORIAL OVERRIDE ACTIVE — JOURNALIST CREDENTIALS REVOKED // FEED TERMINATED"
      ];
      for (let row = 0; row < 15; row++) {
        const ly = 56 + row * 42;
        const shift = Math.sin(timeSec * 2 + row) * (6 + agitation * 18);
        p.fill(255, 60, 82, 42 * intensity);
        p.text(fakeLines[row % fakeLines.length], 48 + shift, ly);
      }

      // 3. Slamming Black & Crimson Redaction Bars
      for (const bar of this.bars) {
        bar.offset = (bar.offset + bar.speed * (1 + agitation * 2.5) * dt + this.w * 2) % (this.w + bar.w);
        const bx = bar.offset - bar.w;

        ctx.fillStyle = `rgba(0, 0, 0, ${0.86 * intensity})`;
        ctx.fillRect(bx, bar.y, bar.w, bar.h);

        ctx.strokeStyle = `rgba(255, 30, 56, ${(0.45 + agitation * 0.45) * intensity})`;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx, bar.y, bar.w, bar.h);
      }

      // 4. Horizontal CRT Scanlines & Glitch Tears
      ctx.fillStyle = `rgba(0, 0, 0, ${0.28 * intensity})`;
      for (let y = 0; y < this.h; y += 6) {
        ctx.fillRect(0, y, this.w, 2);
      }

      const tearCount = Math.floor(2 + agitation * 10);
      for (let i = 0; i < tearCount; i++) {
        if (Math.random() > 0.45 + agitation * 0.4) continue;
        const ty = Math.random() * this.h;
        const th = 4 + Math.random() * (18 + agitation * 24);
        ctx.fillStyle =
          Math.random() > 0.35
            ? `rgba(255, 24, 58, ${(0.18 + agitation * 0.35) * intensity})`
            : `rgba(255, 255, 255, ${(0.12 + agitation * 0.25) * intensity})`;
        ctx.fillRect(0, ty, this.w, th);
      }

      // 5. Actor Surveillance Lock Columns (Vertical Containment Brackets)
      for (const a of actors) {
        const lockW = 170;
        ctx.save();
        ctx.strokeStyle = `rgba(255, 40, 70, ${0.75 * intensity})`;
        ctx.lineWidth = 2;
        ctx.strokeRect(a.x - lockW * 0.5, 40, lockW, this.h - 80);

        ctx.fillStyle = `rgba(255, 20, 48, ${0.1 * react * intensity})`;
        ctx.fillRect(a.x - lockW * 0.5, 40, lockW, this.h - 80);
        ctx.restore();
      }

      // 6. Monumental Center Typography: SILENCED / SIGNAL INTERRUPTED
      const jitterX = (Math.random() - 0.5) * (4 + agitation * 26);
      const jitterY = (Math.random() - 0.5) * (2 + agitation * 10);
      const cx = this.w * 0.5;
      const cy = this.h * 0.44;

      p.textAlign(p.CENTER, p.CENTER);
      p.textFont("sans-serif");
      p.textStyle(p.BOLD);
      p.textSize(134);

      // Chromatic aberration split layers
      p.fill(0, 230, 255, (70 + agitation * 120) * intensity);
      p.text("SILENCED", cx - 5 - agitation * 10 + jitterX, cy + jitterY);
      p.fill(255, 20, 56, (180 + agitation * 75) * intensity);
      p.text("SILENCED", cx + 5 + agitation * 10 + jitterX, cy + jitterY);

      ctx.save();
      ctx.shadowBlur = 28 * intensity;
      ctx.shadowColor = "rgba(255, 20, 50, 0.9)";
      p.fill(255, 238, 240, 245 * intensity);
      p.text("SILENCED", cx + jitterX * 0.35, cy);
      ctx.restore();

      // Strike-through censor slash across SILENCED
      ctx.fillStyle = `rgba(255, 24, 56, ${0.9 * intensity})`;
      ctx.fillRect(cx - 350, cy - 6, 700, 12);

      // Thai + English Override Subheader
      p.textStyle(p.NORMAL);
      p.textFont("monospace");
      p.textSize(22);
      p.fill(255, 110, 128, 235 * intensity);
      p.text("BROADCAST SUSPENDED // ระงับการออกอากาศชั่วคราว", cx, cy + 92);

      // Top Warning Frame
      const warnBlink = Math.sin(timeSec * 6) > -0.25;
      p.textAlign(p.LEFT, p.TOP);
      p.textSize(14);
      p.fill(255, 40, 68, (warnBlink ? 245 : 95) * intensity);
      p.text("■ OVERRIDE CODE 403 // SIGNAL SUPPRESSION PROTOCOL", 44, 34);

      p.pop();
    }
  }

  global.Backdrop2SilencedBroadcast = Backdrop2SilencedBroadcast;
})(window);
