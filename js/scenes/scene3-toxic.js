/**
 * Scene 3: Collapsed World / Toxic Flow
 * Bioluminescent cyan (#00f0ff) and amber-orange (#ff8c1a) toxic river streams
 * surging across a pure black floor, parting and splashing around actors.
 */
(function (global) {
  class Scene3Toxic {
    constructor(stageW, stageH, config) {
      this.w = stageW;
      this.h = stageH;
      this.config = config;
      this.streamCount = 34;
      this.particles = [];
    }

    onEnter() {
      this.particles = [];
    }

    spawnSplash(x, y, vx, vy, count) {
      for (let i = 0; i < count; i++) {
        if (this.particles.length > 260) this.particles.shift();
        const angle = Math.random() * Math.PI * 2;
        const speed = 40 + Math.random() * 140;
        const isAmber = Math.random() > 0.42;
        this.particles.push({
          x: x + (Math.random() - 0.5) * 28,
          y: y + (Math.random() - 0.5) * 28,
          vx: Math.cos(angle) * speed + vx * 3.2 + 55,
          vy: Math.sin(angle) * speed + vy * 3.2,
          life: 1.0,
          decay: 0.75 + Math.random() * 0.9,
          size: 3 + Math.random() * 5,
          isAmber
        });
      }
    }

    draw(p, actors, dt, timeSec, intensity) {
      if (intensity <= 0.01) return;
      const ctx = p.drawingContext;
      p.push();

      // Emit toxic splash particles from moving/present actors
      for (const a of actors) {
        const speed = Math.hypot(a.vx || 0, a.vy || 0);
        if (speed > 2.2) {
          this.spawnSplash(a.x, a.y, a.vx, a.vy, 3);
        } else if (Math.random() < 0.35) {
          this.spawnSplash(a.x, a.y, 0, 0, 1);
        }
      }

      // 1. Flowing Toxic River Currents (Cyan & Amber-Orange Ribbons)
      const segs = 46;
      ctx.save();
      ctx.shadowBlur = 16 * intensity;

      for (let i = 0; i < this.streamCount; i++) {
        const normY = (i + 0.5) / this.streamCount;
        const baseY = normY * this.h;
        const isAmber = i % 3 === 0 || (i % 5 === 0);
        const phase = i * 0.63;
        const speed = isAmber ? 1.15 : 1.55;

        ctx.shadowColor = isAmber ? "rgba(255, 140, 26, 0.75)" : "rgba(0, 240, 255, 0.75)";
        p.noFill();

        p.beginShape();
        for (let s = 0; s <= segs; s++) {
          const t = s / segs;
          let x = t * this.w;

          // Multi-harmonic turbulent river wave
          const n1 = Math.sin(t * 7.5 - timeSec * speed + phase) * 26;
          const n2 = Math.cos(t * 14.0 - timeSec * (speed * 1.4) + phase * 1.7) * 11;
          const n3 = (p.noise(t * 3.2 - timeSec * 0.45, i * 0.25) - 0.5) * 68;
          let y = baseY + n1 + n2 + n3;

          // Hydrodynamic parting & swirling around actors
          let heat = 0;
          for (const a of actors) {
            const dx = x - a.x;
            const rawDy = y - a.y;
            const dy = Math.abs(rawDy) < 4 ? (baseY >= a.y ? 4 : -4) : rawDy;
            const dist = Math.hypot(dx, dy);
            const wakeR = Math.max(155, a.radius * 1.4);
            if (dist < wakeR && dist > 0.001) {
              const f = 1 - dist / wakeR;
              const push = f * f * 105;
              x += (dx / dist) * (push * 0.32);
              y += (dy / dist) * push;
              heat = Math.max(heat, f);
            }
          }

          if (isAmber) {
            p.stroke(
              255,
              Math.floor(132 + heat * 90),
              Math.floor(24 + heat * 60),
              (135 + heat * 110) * intensity
            );
          } else {
            // Cyan shifts toward amber-white when agitated by actor
            const r = Math.floor(heat * 255);
            const g = Math.floor(235 - heat * 75);
            const b = Math.floor(255 - heat * 180);
            p.stroke(r, g, b, (145 + heat * 105) * intensity);
          }
          p.strokeWeight(isAmber ? 2.2 : 1.7);
          p.vertex(x, y);
        }
        p.endShape();
      }
      ctx.restore();

      // 2. Wake Rings Around Survivors / Actors
      for (const a of actors) {
        const ripple = (Math.sin(timeSec * 4.5) + 1) * 0.5;
        ctx.save();
        ctx.shadowBlur = 20 * intensity;
        ctx.shadowColor = "#ff8c1a";
        p.noFill();
        p.stroke(255, 148, 36, 175 * intensity);
        p.strokeWeight(2);
        p.circle(a.x, a.y, (86 + ripple * 24) * 2);

        p.stroke(0, 240, 255, 195 * intensity);
        p.strokeWeight(1.5);
        p.circle(a.x, a.y, (56 + (1 - ripple) * 16) * 2);
        ctx.restore();
      }

      // 3. Bioluminescent Toxic Splash Particles
      p.noStroke();
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.96;
        pt.vy *= 0.96;
        pt.life -= pt.decay * dt;

        if (pt.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }

        if (pt.isAmber) {
          p.fill(255, 150, 35, pt.life * 235 * intensity);
        } else {
          p.fill(0, 240, 255, pt.life * 235 * intensity);
        }
        p.circle(pt.x, pt.y, pt.size * pt.life);
      }

      // 4. Minimal Ecological Collapse Watermark
      p.noStroke();
      p.textFont("monospace");
      p.textAlign(p.LEFT, p.TOP);
      p.fill(0, 240, 255, 175 * intensity);
      p.textSize(14);
      p.text("ECOSYSTEM COLLAPSED // TOXIC FLOW ACTIVE", 36, 32);

      p.fill(255, 148, 40, 190 * intensity);
      p.textSize(12);
      p.text(`RESIDUAL ARSENIC PLUME: ${this.config.arsenicData.measuredMgL} mg/L`, 36, 54);

      p.pop();
    }
  }

  global.Scene3Toxic = Scene3Toxic;
})(window);
