/**
 * Scene 1: Investigation / Scan
 * Green/Cyan laser coordinate grid + sweeping radar + As: 0.131 mg/L (13.1x) telemetry.
 * Grid lines bend/deflect smoothly around actors and trigger sonar ripples.
 */
(function (global) {
  class Scene1Scan {
    constructor(stageW, stageH, config) {
      this.w = stageW;
      this.h = stageH;
      this.config = config;
      this.ripples = [];
      this.radarAngle = 0;
      this.lastRippleTime = 0;
    }

    onEnter() {
      this.ripples = [];
    }

    deflectPoint(x, y, actors, timeSec) {
      let dxTotal = 0;
      let dyTotal = 0;
      let heat = 0;

      for (const a of actors) {
        const dx = x - a.x;
        const dy = y - a.y;
        const dist = Math.hypot(dx, dy);
        const influenceR = Math.max(130, a.radius * 1.45);

        if (dist < influenceR && dist > 0.001) {
          const t = 1 - dist / influenceR;
          const push = t * t * 52;
          dxTotal += (dx / dist) * push;
          dyTotal += (dy / dist) * push;
          heat = Math.max(heat, t);
        }
      }

      // Subtle arsenic scanner pulse wave
      const wave = Math.sin(timeSec * 2.2 - (x + y) * 0.008) * 1.8;
      return { x: x + dxTotal, y: y + dyTotal + wave, heat };
    }

    draw(p, actors, dt, timeSec, intensity) {
      if (intensity <= 0.01) return;
      const ctx = p.drawingContext;
      p.push();

      this.radarAngle = (this.radarAngle + dt * 1.05) % (Math.PI * 2);

      // Spawn periodic sonar rings from active actors
      if (actors.length > 0 && timeSec - this.lastRippleTime > 0.55) {
        this.lastRippleTime = timeSec;
        for (const a of actors) {
          this.ripples.push({
            x: a.x,
            y: a.y,
            r: 16,
            maxR: 220,
            alpha: 1.0
          });
        }
      }

      // 1. Reactive Laser Coordinate Grid
      const cols = 16;
      const rows = 9;
      const stepX = this.w / cols;
      const stepY = this.h / rows;
      const segs = 28;

      ctx.save();
      ctx.shadowBlur = 10 * intensity;
      ctx.shadowColor = "rgba(0, 255, 136, 0.7)";

      // Vertical laser lines
      for (let c = 0; c <= cols; c++) {
        const baseX = c * stepX;
        const isMajor = c % 4 === 0;
        p.noFill();
        p.strokeWeight(isMajor ? 1.6 : 0.9);
        p.beginShape();
        for (let s = 0; s <= segs; s++) {
          const py = (s / segs) * this.h;
          const pt = this.deflectPoint(baseX, py, actors, timeSec);
          const g = Math.floor(220 + pt.heat * 35);
          const b = Math.floor(130 + pt.heat * 125);
          p.stroke(0, g, b, (isMajor ? 175 : 85) * intensity);
          p.vertex(pt.x, pt.y);
        }
        p.endShape();
      }

      // Horizontal laser lines
      for (let r = 0; r <= rows; r++) {
        const baseY = r * stepY;
        const isMajor = r % 3 === 0;
        p.noFill();
        p.strokeWeight(isMajor ? 1.6 : 0.9);
        p.beginShape();
        for (let s = 0; s <= segs; s++) {
          const px = (s / segs) * this.w;
          const pt = this.deflectPoint(px, baseY, actors, timeSec);
          p.stroke(
            Math.floor(pt.heat * 40),
            245,
            Math.floor(150 + pt.heat * 105),
            (isMajor ? 175 : 85) * intensity
          );
          p.vertex(pt.x, pt.y);
        }
        p.endShape();
      }
      ctx.restore();

      // 2. Central Sweeping Arsenic Radar
      const cx = this.w * 0.5;
      const cy = this.h * 0.5;
      const maxRadarR = Math.min(this.w, this.h) * 0.43;

      p.noFill();
      for (let ring = 1; ring <= 4; ring++) {
        const rr = (maxRadarR / 4) * ring;
        p.stroke(0, 229, 255, (ring === 4 ? 140 : 75) * intensity);
        p.strokeWeight(ring === 4 ? 1.5 : 1);
        p.circle(cx, cy, rr * 2);
      }

      // Radar sweep wedge (additive glow feel)
      const wedgeSteps = 18;
      const wedgeArc = 0.55;
      for (let i = 0; i < wedgeSteps; i++) {
        const a0 = this.radarAngle - (i / wedgeSteps) * wedgeArc;
        const a1 = this.radarAngle - ((i + 1) / wedgeSteps) * wedgeArc;
        const alpha = (1 - i / wedgeSteps) * 58 * intensity;
        p.noStroke();
        p.fill(0, 255, 160, alpha);
        p.arc(cx, cy, maxRadarR * 2, maxRadarR * 2, a1, a0);
      }

      // Bright leading radar laser beam
      ctx.save();
      ctx.shadowBlur = 18 * intensity;
      ctx.shadowColor = "#00ff88";
      p.stroke(140, 255, 210, 235 * intensity);
      p.strokeWeight(2.5);
      p.line(
        cx,
        cy,
        cx + Math.cos(this.radarAngle) * maxRadarR,
        cy + Math.sin(this.radarAngle) * maxRadarR
      );
      ctx.restore();

      // 3. Expanding Sonar Ripples + Actor Target Reticles
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const rp = this.ripples[i];
        rp.r += dt * 165;
        rp.alpha = 1 - rp.r / rp.maxR;
        if (rp.alpha <= 0) {
          this.ripples.splice(i, 1);
          continue;
        }
        p.noFill();
        p.stroke(0, 245, 210, rp.alpha * 200 * intensity);
        p.strokeWeight(2);
        p.circle(rp.x, rp.y, rp.r * 2);
      }

      actors.forEach((a, idx) => {
        const pulse = 1 + Math.sin(timeSec * 6 + idx) * 0.1;
        const ringR = 54 * pulse;

        ctx.save();
        ctx.shadowBlur = 16 * intensity;
        ctx.shadowColor = "#00e5ff";
        p.noFill();
        p.stroke(0, 255, 170, 230 * intensity);
        p.strokeWeight(2);
        p.circle(a.x, a.y, ringR * 2);

        // Crosshair ticks
        p.stroke(0, 229, 255, 210 * intensity);
        p.line(a.x - ringR - 14, a.y, a.x - ringR + 8, a.y);
        p.line(a.x + ringR - 8, a.y, a.x + ringR + 14, a.y);
        p.line(a.x, a.y - ringR - 14, a.x, a.y - ringR + 8);
        p.line(a.x, a.y + ringR - 8, a.x, a.y + ringR + 14);
        ctx.restore();

        // Sample reading badge near actor
        p.noStroke();
        p.fill(0, 255, 170, 220 * intensity);
        p.textFont("monospace");
        p.textSize(13);
        p.textAlign(p.LEFT, p.BOTTOM);
        p.text(`UNIT_SCAN_${idx + 1} // As: ${this.config.arsenicData.measuredMgL} mg/L`, a.x + ringR + 10, a.y - 6);
        p.fill(255, 190, 60, 210 * intensity);
        p.textSize(11);
        p.text(`${this.config.arsenicData.multiplier} OVER STD`, a.x + ringR + 10, a.y + 10);
      });

      // 4. Floor Corner Telemetry Overlay (subtle, high contrast on black)
      p.noStroke();
      p.textFont("monospace");
      p.textAlign(p.LEFT, p.TOP);
      p.fill(0, 255, 136, 210 * intensity);
      p.textSize(16);
      p.text(`RIVERBED SCAN // ${this.config.arsenicData.river}`, 36, 30);

      p.fill(0, 229, 255, 235 * intensity);
      p.textSize(24);
      p.text(
        `As: ${this.config.arsenicData.measuredMgL} mg/L  [${this.config.arsenicData.multiplier}]`,
        36,
        54
      );

      p.textAlign(p.RIGHT, p.BOTTOM);
      p.fill(0, 255, 136, 175 * intensity);
      p.textSize(13);
      p.text(`ACTIVE TARGETS: ${actors.length} | STD LIMIT: ${this.config.arsenicData.standardMgL} mg/L`, this.w - 36, this.h - 28);

      p.pop();
    }
  }

  global.Scene1Scan = Scene1Scan;
})(window);
