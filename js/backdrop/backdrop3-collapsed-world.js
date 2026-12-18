/**
 * Backdrop Scene 3: Collapsed World / Toxic Future
 * Silhouetted ruined skyline & broken river bridge over a glowing cyan-amber toxic river,
 * with bioluminescent ash/embers swirling upward around actors.
 */
(function (global) {
  class Backdrop3CollapsedWorld {
    constructor(w, h, config) {
      this.w = w;
      this.h = h;
      this.config = config;
      this.embers = [];
      for (let i = 0; i < 150; i++) {
        this.embers.push(this.makeEmber(true));
      }
      this.skyline = this.buildRuinedSkyline();
    }

    makeEmber(randomY) {
      const isAmber = Math.random() > 0.45;
      return {
        x: Math.random() * this.w,
        y: randomY ? Math.random() * this.h : this.h * (0.62 + Math.random() * 0.38),
        vx: (Math.random() - 0.35) * 28,
        vy: -(18 + Math.random() * 52),
        size: 1.8 + Math.random() * 4.2,
        isAmber,
        phase: Math.random() * Math.PI * 2
      };
    }

    buildRuinedSkyline() {
      const buildings = [];
      let x = 0;
      let idx = 0;
      while (x < this.w) {
        const bw = 38 + ((idx * 37) % 72);
        const bh = 42 + ((idx * 53) % 155);
        const broken = idx % 3 === 0;
        const hasBeacon = idx % 5 === 2;
        buildings.push({ x, w: bw, h: bh, broken, hasBeacon });
        x += bw + 6 + ((idx * 19) % 24);
        idx++;
      }
      return buildings;
    }

    onEnter() {}

    draw(p, actors, dt, timeSec, intensity, fx) {
      if (intensity <= 0.01) return;
      const ctx = p.drawingContext;
      const react = fx.reactivity ?? 1.0;
      const horizonY = this.h * 0.62;
      p.push();

      // 1. Bruised Post-Apocalyptic Sky Gradient (Deep slate-cyan to toxic amber horizon)
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, `rgba(2, 5, 9, ${intensity})`);
      skyGrad.addColorStop(0.55, `rgba(6, 22, 30, ${intensity})`);
      skyGrad.addColorStop(0.86, `rgba(42, 26, 12, ${0.95 * intensity})`);
      skyGrad.addColorStop(1, `rgba(92, 42, 10, ${0.92 * intensity})`);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, this.w, horizonY);

      // Toxic horizon glow plume
      const glowGrad = ctx.createRadialGradient(
        this.w * 0.5,
        horizonY,
        20,
        this.w * 0.5,
        horizonY,
        this.w * 0.55
      );
      glowGrad.addColorStop(0, `rgba(255, 140, 26, ${0.28 * intensity})`);
      glowGrad.addColorStop(0.45, `rgba(0, 240, 255, ${0.12 * intensity})`);
      glowGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = glowGrad;
      ctx.fillRect(0, 0, this.w, this.h);

      // 2. Ruined Skyline & Broken River Bridge Silhouette
      ctx.fillStyle = `rgba(3, 6, 9, ${0.98 * intensity})`;
      for (const b of this.skyline) {
        const topY = horizonY - b.h;
        ctx.beginPath();
        ctx.moveTo(b.x, horizonY);
        ctx.lineTo(b.x, topY);
        if (b.broken) {
          ctx.lineTo(b.x + b.w * 0.45, topY + 18);
          ctx.lineTo(b.x + b.w * 0.72, topY + 6);
          ctx.lineTo(b.x + b.w, topY + 26);
        } else {
          ctx.lineTo(b.x + b.w, topY);
        }
        ctx.lineTo(b.x + b.w, horizonY);
        ctx.closePath();
        ctx.fill();

        // Dying flickering signal beacon on tall ruins
        if (b.hasBeacon) {
          const blink = Math.sin(timeSec * 2.6 + b.x) > 0.35;
          if (blink) {
            ctx.fillStyle = `rgba(255, 95, 35, ${0.9 * intensity})`;
            ctx.beginPath();
            ctx.arc(b.x + b.w * 0.5, topY - 12, 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = `rgba(3, 6, 9, ${0.98 * intensity})`;
          }
          ctx.strokeStyle = `rgba(25, 38, 46, ${0.8 * intensity})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(b.x + b.w * 0.5, topY);
          ctx.lineTo(b.x + b.w * 0.5, topY - 12);
          ctx.stroke();
        }
      }

      // 3. Bioluminescent Cyan & Molten-Amber Toxic River (Lower 38%)
      const riverGrad = ctx.createLinearGradient(0, horizonY, 0, this.h);
      riverGrad.addColorStop(0, `rgba(18, 12, 6, ${intensity})`);
      riverGrad.addColorStop(0.4, `rgba(4, 18, 24, ${intensity})`);
      riverGrad.addColorStop(1, `rgba(1, 5, 8, ${intensity})`);
      ctx.fillStyle = riverGrad;
      ctx.fillRect(0, horizonY, this.w, this.h - horizonY);

      ctx.save();
      ctx.shadowBlur = 14 * intensity;
      const streamCount = 24;
      for (let i = 0; i < streamCount; i++) {
        const norm = i / (streamCount - 1);
        const baseY = horizonY + 8 + Math.pow(norm, 1.25) * (this.h - horizonY - 14);
        const isAmber = i % 2 === 0;
        ctx.shadowColor = isAmber ? "rgba(255, 140, 26, 0.7)" : "rgba(0, 240, 255, 0.7)";
        p.noFill();
        p.strokeWeight(1.1 + norm * 1.9);
        p.beginShape();

        for (let s = 0; s <= 40; s++) {
          const t = s / 40;
          const x = t * this.w;
          let y =
            baseY +
            Math.sin(t * 9 - timeSec * (1.1 + norm * 1.3) + i) * (3 + norm * 9) +
            (p.noise(t * 3 - timeSec * 0.35, i * 0.3) - 0.5) * (10 + norm * 22);

          let boost = 0;
          for (const a of actors) {
            const dx = Math.abs(x - a.x);
            if (dx < 200) {
              const f = (1 - dx / 200) * react;
              y += Math.sin(dx * 0.05 - timeSec * 5) * 18 * f;
              boost = Math.max(boost, f);
            }
          }

          if (isAmber) {
            p.stroke(255, Math.floor(132 + boost * 80), 28, (75 + norm * 125 + boost * 55) * intensity);
          } else {
            p.stroke(Math.floor(boost * 120), 240, 255, (75 + norm * 125 + boost * 55) * intensity);
          }
          p.vertex(x, y);
        }
        p.endShape();
      }
      ctx.restore();

      // 4. Rising Glowing Embers & Toxic Spores (swirling around actors!)
      p.noStroke();
      for (const e of this.embers) {
        let ax = Math.sin(timeSec * 1.6 + e.phase) * 14;
        let ay = 0;

        for (const a of actors) {
          const dx = e.x - a.x;
          const dy = e.y - a.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 190 && dist > 1) {
            const f = (1 - dist / 190) * react;
            ax += (dx / dist) * 180 * f;
            ay += (dy / dist) * 120 * f - 45 * f;
          }
        }

        e.x += (e.vx + ax) * dt;
        e.y += (e.vy + ay) * dt;

        if (e.y < -10 || e.x < -20 || e.x > this.w + 20) {
          Object.assign(e, this.makeEmber(false));
        }

        const flicker = 0.65 + 0.35 * Math.sin(timeSec * 5 + e.phase);
        if (e.isAmber) {
          p.fill(255, 148, 36, 225 * flicker * intensity);
        } else {
          p.fill(0, 240, 255, 215 * flicker * intensity);
        }
        p.circle(e.x, e.y, e.size);
      }

      // 5. Minimal Post-Collapse Archive Stamp
      p.noStroke();
      p.textFont("monospace");
      p.textAlign(p.LEFT, p.TOP);
      p.fill(255, 165, 65, 185 * intensity);
      p.textSize(13);
      p.text("ARCHIVE // ECOSYSTEM COLLAPSED — SURVIVOR ROBOTS ONLINE", 44, 34);

      p.pop();
    }
  }

  global.Backdrop3CollapsedWorld = Backdrop3CollapsedWorld;
})(window);
