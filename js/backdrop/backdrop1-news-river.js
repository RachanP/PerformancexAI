/**
 * Backdrop Scene 1: Investigation / Mae Sai River & Live Environmental Report
 * Vertical 16:9 theatrical backdrop for TV / Sheer Curtain.
 */
(function (global) {
  class Backdrop1NewsRiver {
    constructor(w, h, config) {
      this.w = w;
      this.h = h;
      this.config = config;
      this.mist = [];
      for (let i = 0; i < 65; i++) {
        this.mist.push({
          x: Math.random() * w,
          y: h * 0.42 + Math.random() * (h * 0.56),
          r: 1.5 + Math.random() * 3.2,
          vy: -(8 + Math.random() * 20),
          vx: 10 + Math.random() * 26,
          phase: Math.random() * Math.PI * 2
        });
      }
      // Precompute layered Chiang Rai mountain ridges
      this.ridgeFar = this.buildRidge(48, h * 0.46, 75, 1.3);
      this.ridgeNear = this.buildRidge(48, h * 0.53, 52, 2.7);
    }

    buildRidge(steps, baseY, amp, seed) {
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const y =
          baseY -
          Math.sin(t * Math.PI * 2.1 + seed) * amp * 0.55 -
          Math.sin(t * Math.PI * 5.7 + seed * 2) * amp * 0.25 -
          Math.cos(t * Math.PI * 11.3 + seed) * amp * 0.12;
        pts.push({ x: t * this.w, y });
      }
      return pts;
    }

    onEnter() {}

    draw(p, actors, dt, timeSec, intensity, fx) {
      if (intensity <= 0.01) return;
      const ctx = p.drawingContext;
      const react = fx.reactivity ?? 1.0;
      p.push();

      // 1. Deep Atmospheric Night Sky Gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, this.h * 0.65);
      skyGrad.addColorStop(0, `rgba(2, 8, 14, ${intensity})`);
      skyGrad.addColorStop(0.6, `rgba(4, 24, 34, ${0.95 * intensity})`);
      skyGrad.addColorStop(1, `rgba(6, 44, 52, ${0.9 * intensity})`);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, this.w, this.h * 0.62);

      // Subtle atmospheric moonlight / toxic haze glow behind mountains
      const hazeGrad = ctx.createRadialGradient(
        this.w * 0.52,
        this.h * 0.48,
        20,
        this.w * 0.52,
        this.h * 0.48,
        this.w * 0.45
      );
      hazeGrad.addColorStop(0, `rgba(0, 229, 255, ${0.14 * intensity})`);
      hazeGrad.addColorStop(0.5, `rgba(0, 180, 140, ${0.06 * intensity})`);
      hazeGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = hazeGrad;
      ctx.fillRect(0, 0, this.w, this.h);

      // 2. Layered Northern Mountain Silhouettes
      const drawRidge = (pts, fillRgba, strokeRgba) => {
        ctx.beginPath();
        ctx.moveTo(0, this.h * 0.65);
        for (const pt of pts) ctx.lineTo(pt.x, pt.y);
        ctx.lineTo(this.w, this.h * 0.65);
        ctx.closePath();
        ctx.fillStyle = fillRgba;
        ctx.fill();
        ctx.strokeStyle = strokeRgba;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      };

      drawRidge(
        this.ridgeFar,
        `rgba(4, 18, 25, ${0.92 * intensity})`,
        `rgba(0, 229, 255, ${0.16 * intensity})`
      );
      drawRidge(
        this.ridgeNear,
        `rgba(2, 10, 15, ${0.97 * intensity})`,
        `rgba(0, 255, 160, ${0.22 * intensity})`
      );

      // 3. Mae Sai River Surface (Shimmering contaminated currents)
      const horizonY = this.h * 0.58;
      const riverGrad = ctx.createLinearGradient(0, horizonY, 0, this.h);
      riverGrad.addColorStop(0, `rgba(2, 16, 22, ${intensity})`);
      riverGrad.addColorStop(0.5, `rgba(3, 24, 30, ${intensity})`);
      riverGrad.addColorStop(1, `rgba(1, 7, 10, ${intensity})`);
      ctx.fillStyle = riverGrad;
      ctx.fillRect(0, horizonY, this.w, this.h - horizonY);

      // Horizontal glowing water reflection lines reacting to actor X positions
      const waveRows = 22;
      for (let r = 0; r < waveRows; r++) {
        const norm = r / (waveRows - 1);
        const y = horizonY + Math.pow(norm, 1.35) * (this.h - horizonY - 12);
        const segs = 36;
        p.noFill();
        p.strokeWeight(1 + norm * 1.4);
        p.beginShape();
        for (let s = 0; s <= segs; s++) {
          const x = (s / segs) * this.w;
          let dy = Math.sin(s * 0.45 - timeSec * (1.2 + norm * 1.5) + r) * (2.5 + norm * 5);
          let glow = 0;

          for (const a of actors) {
            const distX = Math.abs(x - a.x);
            if (distX < 180) {
              const f = (1 - distX / 180) * react;
              dy += Math.sin(distX * 0.07 - timeSec * 7) * 14 * f * norm;
              glow = Math.max(glow, f);
            }
          }

          p.stroke(
            Math.floor(glow * 80),
            Math.floor(215 + glow * 40),
            Math.floor(185 + glow * 70),
            (38 + norm * 85 + glow * 115) * intensity
          );
          p.vertex(x, y + dy);
        }
        p.endShape();
      }

      // 4. Reactive Vertical Sonar Aura Beams Behind Actors
      for (const a of actors) {
        const auraW = 140 + react * 60;
        const beamGrad = ctx.createLinearGradient(a.x - auraW, 0, a.x + auraW, 0);
        beamGrad.addColorStop(0, "rgba(0, 255, 160, 0)");
        beamGrad.addColorStop(0.5, `rgba(0, 229, 255, ${0.14 * react * intensity})`);
        beamGrad.addColorStop(1, "rgba(0, 255, 160, 0)");
        ctx.fillStyle = beamGrad;
        ctx.fillRect(a.x - auraW, 0, auraW * 2, this.h);
      }

      // 5. Rising Arsenic Mist & Sample Particles
      p.noStroke();
      for (const pt of this.mist) {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        if (pt.x > this.w + 10) pt.x = -10;
        if (pt.y < this.h * 0.12) {
          pt.y = this.h * 0.96;
          pt.x = Math.random() * this.w;
        }
        const twinkle = 0.5 + 0.5 * Math.sin(timeSec * 3 + pt.phase);
        p.fill(0, 245, 200, (55 + twinkle * 115) * intensity);
        p.circle(pt.x, pt.y, pt.r);
      }

      // 6. Top-Right Environmental Lab Telemetry Card (As 33 — 0.131 mg/L)
      const cardW = 330;
      const cardH = 144;
      const cardX = this.w - cardW - 42;
      const cardY = 36;

      ctx.save();
      ctx.fillStyle = `rgba(3, 14, 20, ${0.72 * intensity})`;
      ctx.strokeStyle = `rgba(0, 229, 255, ${0.5 * intensity})`;
      ctx.lineWidth = 1.5;
      ctx.fillRect(cardX, cardY, cardW, cardH);
      ctx.strokeRect(cardX, cardY, cardW, cardH);

      // Live Arsenic Spectrograph Waveform inside card
      ctx.beginPath();
      const waveY0 = cardY + 114;
      const actorBoost = Math.min(1, actors.length * 0.45 * react);
      for (let i = 0; i <= 52; i++) {
        const wx = cardX + 16 + (i / 52) * (cardW - 32);
        const spike =
          Math.sin(i * 0.55 - timeSec * 6) * (7 + actorBoost * 10) +
          Math.cos(i * 1.3 + timeSec * 9) * (4 + actorBoost * 6);
        const wy = waveY0 + spike;
        if (i === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.strokeStyle = `rgba(0, 255, 160, ${0.9 * intensity})`;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      p.noStroke();
      p.textFont("monospace");
      p.textAlign(p.LEFT, p.TOP);
      p.fill(0, 229, 255, 225 * intensity);
      p.textSize(12);
      p.text("ELEMENT 33 // ARSENIC (As) DETECTED", cardX + 16, cardY + 14);

      p.fill(255, 255, 255, 245 * intensity);
      p.textSize(34);
      p.text(`${this.config.arsenicData.measuredMgL} mg/L`, cardX + 16, cardY + 36);

      p.fill(255, 185, 60, 240 * intensity);
      p.textSize(14);
      p.text(
        `${this.config.arsenicData.multiplier} OVER WHO LIMIT (${this.config.arsenicData.standardMgL})`,
        cardX + 16,
        cardY + 76
      );

      // Top-Left LIVE REC Badge
      const recBlink = Math.sin(timeSec * 4.5) > -0.2;
      p.fill(0, 255, 160, (recBlink ? 240 : 90) * intensity);
      p.circle(50, 50, 10);
      p.fill(210, 248, 242, 220 * intensity);
      p.textSize(14);
      p.text(`FIELD REPORT // ${this.config.arsenicData.river}`, 66, 43);

      p.pop();
    }
  }

  global.Backdrop1NewsRiver = Backdrop1NewsRiver;
})(window);
