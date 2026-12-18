/**
 * Scene 2: Suppression / Silenced
 * Crimson laser containment grid. When actors enter, red laser brackets lock on,
 * enclosing them with glitching beams and [SIGNAL SUPPRESSED] warnings.
 */
(function (global) {
  class Scene2Silenced {
    constructor(stageW, stageH, config) {
      this.w = stageW;
      this.h = stageH;
      this.config = config;
      this.lockRadii = new Map();
    }

    onEnter() {
      this.lockRadii.clear();
    }

    draw(p, actors, dt, timeSec, intensity) {
      if (intensity <= 0.01) return;
      const ctx = p.drawingContext;
      p.push();

      // Occasional subtle digital interference flicker
      const glitchTrigger = Math.sin(timeSec * 19.3) * Math.sin(timeSec * 7.1) > 0.86;
      const glitchOffset = glitchTrigger ? (Math.random() - 0.5) * 14 : 0;

      // 1. Taut Red Containment Laser Grid (snaps/breaks around actors)
      const cols = 14;
      const rows = 8;
      const stepX = this.w / cols;
      const stepY = this.h / rows;
      const segs = 28;

      ctx.save();
      ctx.shadowBlur = 14 * intensity;
      ctx.shadowColor = "rgba(255, 25, 55, 0.85)";

      const computePoint = (bx, by) => {
        let ox = bx + (glitchTrigger && Math.random() > 0.65 ? glitchOffset : 0);
        let oy = by;
        let alert = 0;

        for (const a of actors) {
          const dx = bx - a.x;
          const dy = by - a.y;
          const dist = Math.hypot(dx, dy);
          const cageR = 145;
          if (dist < cageR && dist > 0.001) {
            const f = 1 - dist / cageR;
            // Pull grid tautly into a tight barrier ring around actor
            const snap = f * 48;
            ox += (dx / dist) * snap;
            oy += (dy / dist) * snap;
            alert = Math.max(alert, f);
          }
        }
        return { x: ox, y: oy, alert };
      };

      for (let c = 0; c <= cols; c++) {
        const bx = c * stepX;
        const isBorder = c === 0 || c === cols || c % 2 === 0;
        p.noFill();
        p.strokeWeight(isBorder ? 1.8 : 0.95);
        p.beginShape();
        for (let s = 0; s <= segs; s++) {
          const pt = computePoint(bx, (s / segs) * this.h);
          const r = 255;
          const g = Math.floor(24 + pt.alert * 145);
          const b = Math.floor(48 + pt.alert * 120);
          p.stroke(r, g, b, (isBorder ? 185 : 95) * intensity);
          p.vertex(pt.x, pt.y);
        }
        p.endShape();
      }

      for (let r = 0; r <= rows; r++) {
        const by = r * stepY;
        const isBorder = r === 0 || r === rows || r % 2 === 0;
        p.noFill();
        p.strokeWeight(isBorder ? 1.8 : 0.95);
        p.beginShape();
        for (let s = 0; s <= segs; s++) {
          const pt = computePoint((s / segs) * this.w, by);
          const g = Math.floor(24 + pt.alert * 145);
          const b = Math.floor(48 + pt.alert * 120);
          p.stroke(255, g, b, (isBorder ? 185 : 95) * intensity);
          p.vertex(pt.x, pt.y);
        }
        p.endShape();
      }
      ctx.restore();

      // 2. Sweeping Horizontal Laser Scanner Bars (oppressive containment)
      const sweepY1 = ((timeSec * 140) % (this.h + 120)) - 60;
      const sweepY2 = this.h - (((timeSec * 95 + 240) % (this.h + 120)) - 60);
      ctx.save();
      ctx.shadowBlur = 22 * intensity;
      ctx.shadowColor = "#ff1e38";
      p.stroke(255, 45, 75, 190 * intensity);
      p.strokeWeight(2.5);
      p.line(0, sweepY1, this.w, sweepY1);
      p.stroke(255, 20, 45, 120 * intensity);
      p.strokeWeight(1.5);
      p.line(0, sweepY2, this.w, sweepY2);
      ctx.restore();

      // 3. Actor Containment Cages & Silencing Crossbeams
      const activeIds = new Set();
      actors.forEach((a, idx) => {
        activeIds.add(a.id);
        let currentR = this.lockRadii.get(a.id) ?? 195;
        const targetR = 92 + Math.sin(timeSec * 5 + idx) * 6;
        currentR += (targetR - currentR) * Math.min(1, dt * 6);
        this.lockRadii.set(a.id, currentR);

        // Laser tether beams locking actor to stage walls
        ctx.save();
        ctx.shadowBlur = 16 * intensity;
        ctx.shadowColor = "#ff1e38";
        p.stroke(255, 30, 56, 150 * intensity);
        p.strokeWeight(1.4);
        p.line(0, a.y, a.x - currentR, a.y);
        p.line(a.x + currentR, a.y, this.w, a.y);
        p.line(a.x, 0, a.x, a.y - currentR);
        p.line(a.x, a.y + currentR, a.x, this.h);

        // Outer rotating octagon cage
        p.push();
        p.translate(a.x, a.y);
        p.rotate(timeSec * 0.45 * (idx % 2 === 0 ? 1 : -1));
        p.noFill();
        p.stroke(255, 40, 70, 235 * intensity);
        p.strokeWeight(2.6);
        p.beginShape();
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2;
          p.vertex(Math.cos(ang) * currentR, Math.sin(ang) * currentR);
        }
        p.endShape(p.CLOSE);

        // Inner corner clamp brackets (tightening box)
        const b = currentR * 0.72;
        const leg = 26;
        p.stroke(255, 195, 200, 240 * intensity);
        p.strokeWeight(3);
        // TL
        p.line(-b, -b, -b + leg, -b);
        p.line(-b, -b, -b, -b + leg);
        // TR
        p.line(b, -b, b - leg, -b);
        p.line(b, -b, b, -b + leg);
        // BR
        p.line(b, b, b - leg, b);
        p.line(b, b, b, b - leg);
        // BL
        p.line(-b, b, -b + leg, b);
        p.line(-b, b, -b, b - leg);

        // Red "X" / Silenced strike bar across center
        p.stroke(255, 30, 56, 180 * intensity);
        p.strokeWeight(1.6);
        p.line(-b * 0.55, -b * 0.55, b * 0.55, b * 0.55);
        p.line(b * 0.55, -b * 0.55, -b * 0.55, b * 0.55);
        p.pop();
        ctx.restore();

        // Floor censorship stamp
        p.noStroke();
        p.textFont("monospace");
        p.textAlign(p.CENTER, p.TOP);
        p.fill(255, 65, 85, 235 * intensity);
        p.textSize(14);
        p.text("[ SIGNAL SUPPRESSED // SILENCED ]", a.x, a.y + currentR + 12);
      });

      for (const id of this.lockRadii.keys()) {
        if (!activeIds.has(id)) this.lockRadii.delete(id);
      }

      // 4. Floor Status Warning Header
      const blink = Math.sin(timeSec * 5) > -0.3;
      p.noStroke();
      p.textFont("monospace");
      p.textAlign(p.LEFT, p.TOP);
      p.fill(255, 45, 70, (blink ? 235 : 110) * intensity);
      p.textSize(20);
      p.text("BROADCAST OVERRIDE // TRANSMISSION BLOCKED", 36, 32);

      p.fill(255, 130, 140, 185 * intensity);
      p.textSize(13);
      p.text("CONTAINMENT PROTOCOL ACTIVE — ACCESS DENIED", 36, 60);

      p.pop();
    }
  }

  global.Scene2Silenced = Scene2Silenced;
})(window);
