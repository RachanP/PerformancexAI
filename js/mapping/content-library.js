/**
 * Silenced Voices — Independent Visual Content Library & Synchronized Media Pool
 * Completely decoupled from mapping geometry.
 *
 * Every procedural composition is a PURE deterministic function of Master Timeline
 * sampleTime/globalTime so pausing, scrubbing, or syncing across windows renders the
 * exact same frame with zero timer drift.
 */
(function (global) {
  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
  }

  function lerp(a, b, t) {
    return a + (b - a) * clamp(t, 0, 1);
  }

  // Deterministic pseudo-random hash in [0..1)
  function hash1(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  function mixRgb(c1, c2, t) {
    const u = clamp(t, 0, 1);
    return [
      Math.round(lerp(c1[0], c2[0], u)),
      Math.round(lerp(c1[1], c2[1], u)),
      Math.round(lerp(c1[2], c2[2], u))
    ];
  }

  const CONTENT_REGISTRY = [
    { id: "brain_animation", label: "Brain Animation (Neural)", category: "Procedural", defaultFor: "left", accent: "#4ade80" },
    { id: "data_visualization", label: "Data Visualization & Particles", category: "Procedural", defaultFor: "center", accent: "#f59e0b" },
    { id: "energy_rings", label: "Energy Rings & Tech FX", category: "Procedural", defaultFor: "right", accent: "#fb7185" },
    { id: "atmospheric_particles", label: "Atmospheric Particles & Mist", category: "Procedural", defaultFor: "background", accent: "#38bdf8" },
    { id: "water_veins", label: "Toxic River Veins", category: "Procedural", accent: "#22d3ee" },
    { id: "ecg_telemetry", label: "ECG Pulse Telemetry", category: "Procedural", accent: "#ef4444" },
    { id: "trance_waves", label: "Dreamlike Waves (Q11)", category: "Procedural", accent: "#0ea5e9" },
    { id: "news_glitch", label: "Signal Glitch / Static", category: "Procedural", accent: "#f43f5e" },
    { id: "cue_auto", label: "Cue-Linked (Q00–Q12 Auto)", category: "Stage Cue", accent: "#a855f7" },
    { id: "test_grid", label: "Alignment Test Grid", category: "Utility", accent: "#ffffff" },
    { id: "transparent_none", label: "None (Transparent / Black)", category: "Utility", accent: "#64748b" },
    // Project media videos
    { id: "media:assets/q05_wing_left_brain.mp4", label: "Video · Q05 Brain 3D Scan", category: "Media MP4", accent: "#4ade80" },
    { id: "media:assets/q05_wing_right_hud.mp4", label: "Video · Q05 HUD Radar", category: "Media MP4", accent: "#fb7185" },
    { id: "media:assets/q05_platform_ecg.mp4", label: "Video · Q05 ECG Heartbeat", category: "Media MP4", accent: "#ef4444" },
    { id: "media:assets/platform_water_caustics.mp4", label: "Video · Water Caustics", category: "Media MP4", accent: "#38bdf8" },
    { id: "media:assets/q02_glitch_real_loop.mp4", label: "Video · Broadcast Glitch Loop", category: "Media MP4", accent: "#f59e0b" },
    { id: "media:assets/q00_preshow_loop.mp4", label: "Video · Pre-Show Mist Loop", category: "Media MP4", accent: "#60a5fa" },
    { id: "media:assets/wing_left_letters.mp4", label: "Video · Left Letters Loop", category: "Media MP4", accent: "#34d399" },
    { id: "media:assets/wing_right_letters.mp4", label: "Video · Right Letters Loop", category: "Media MP4", accent: "#fb7185" },
    { id: "media:assets/wing_left_letters_news.mp4", label: "Video · Left Letters (News)", category: "Media MP4", accent: "#22c55e" },
    { id: "media:assets/wing_right_letters_news.mp4", label: "Video · Right Letters (News)", category: "Media MP4", accent: "#f43f5e" },
    { id: "media:assets/backdrop_scene1_parliament_loop.mp4", label: "Video · Parliament Backdrop", category: "Media MP4", accent: "#93c5fd" },
    { id: "media:assets/newspaper_scene_kok_maesai_3d.mp4?v=70", label: "Video · 3D Newspaper Master", category: "Media MP4", accent: "#facc15" }
  ];

  // ---------------------------------------------------------------------------
  // 1. BRAIN ANIMATION (Left Object — Irregular Sloped Fabric)
  // ---------------------------------------------------------------------------
  const BRAIN_NODES = (() => {
    const nodes = [];
    for (let i = 0; i < 42; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const a = hash1(i * 3.1 + 1) * Math.PI * 2;
      const rad = 0.25 + Math.pow(hash1(i * 7.3 + 2), 0.7) * 0.72;
      const nx = side * (0.12 + Math.abs(Math.cos(a)) * 0.72 * rad);
      const ny = Math.sin(a) * 0.92 * rad;
      nodes.push({
        nx,
        ny,
        side,
        phase: hash1(i * 11.7) * Math.PI * 2,
        size: 2.2 + hash1(i * 5.9) * 3.4
      });
    }
    return nodes;
  })();

  const BRAIN_EDGES = (() => {
    const edges = [];
    for (let i = 0; i < BRAIN_NODES.length; i++) {
      for (let j = i + 1; j < BRAIN_NODES.length; j++) {
        const a = BRAIN_NODES[i];
        const b = BRAIN_NODES[j];
        const d = Math.hypot(a.nx - b.nx, a.ny - b.ny);
        if (d < 0.48 && (a.side === b.side || d < 0.34)) {
          edges.push({ i, j, speed: 0.28 + hash1(i * 19 + j * 7) * 0.55, offset: hash1(i * 13 + j * 3) });
        }
      }
    }
    return edges;
  })();

  function drawBrainAnimation(ctx, w, h, t, opts = {}) {
    const tension = clamp(opts.tension ?? 0.32, 0, 1);
    const primRgb = mixRgb([56, 224, 178], [244, 63, 94], tension * 0.85);
    const secRgb = mixRgb([56, 189, 248], [251, 146, 60], tension);
    const prim = `rgb(${primRgb[0]},${primRgb[1]},${primRgb[2]})`;
    const sec = `rgb(${secRgb[0]},${secRgb[1]},${secRgb[2]})`;

    ctx.clearRect(0, 0, w, h);

    // Subtle deep radial core glow (transparent edges keep fabric dark!)
    const cx = w * 0.5;
    const cy = h * 0.49;
    const rx = w * 0.36;
    const ry = h * 0.35;
    const breath = 1 + Math.sin(t * 1.4) * 0.025;

    const halo = ctx.createRadialGradient(cx, cy, Math.min(rx, ry) * 0.08, cx, cy, Math.max(rx, ry) * 1.32);
    halo.addColorStop(0, `rgba(${primRgb[0]}, ${primRgb[1]}, ${primRgb[2]}, ${0.26 + tension * 0.14})`);
    halo.addColorStop(0.55, `rgba(${secRgb[0]}, ${secRgb[1]}, ${secRgb[2]}, 0.09)`);
    halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(breath, breath);

    // Organic dual hemisphere contour ribbons (cortex folds)
    for (const side of [-1, 1]) {
      for (let layer = 0; layer < 4; layer++) {
        const s = 1 - layer * 0.14;
        const alpha = 0.24 + (3 - layer) * 0.11;
        ctx.strokeStyle = layer % 2 === 0 ? `rgba(${primRgb[0]},${primRgb[1]},${primRgb[2]},${alpha.toFixed(2)})` : `rgba(${secRgb[0]},${secRgb[1]},${secRgb[2]},${(alpha * 0.85).toFixed(2)})`;
        ctx.lineWidth = layer === 0 ? 2.6 : 1.5;
        ctx.beginPath();
        const steps = 44;
        for (let k = 0; k <= steps; k++) {
          const ang = (k / steps) * Math.PI * 2;
          const wave =
            Math.sin(ang * 5 + t * 0.8 + layer) * 0.065 +
            Math.cos(ang * 8 - t * 1.1 + side * 1.4) * 0.032;
          const lobeX = side * rx * 0.42 + Math.cos(ang) * rx * 0.48 * s * (1 + wave);
          const lobeY = Math.sin(ang) * ry * 0.92 * s * (1 + wave * 0.8);
          // Flatten inner medial fissure cleanly
          const px = side < 0 ? Math.min(-4, lobeX) : Math.max(4, lobeX);
          if (k === 0) ctx.moveTo(px, lobeY);
          else ctx.lineTo(px, lobeY);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }

    // Brainstem energy filaments descending downward
    ctx.strokeStyle = `rgba(${primRgb[0]},${primRgb[1]},${primRgb[2]},0.42)`;
    ctx.lineWidth = 1.8;
    for (let s = -2; s <= 2; s++) {
      ctx.beginPath();
      for (let k = 0; k <= 18; k++) {
        const u = k / 18;
        const bx = s * 9 * (1 - u * 0.35) + Math.sin(u * 6 - t * 2.8 + s) * 5;
        const by = ry * 0.72 + u * ry * 0.56;
        if (k === 0) ctx.moveTo(bx, by);
        else ctx.lineTo(bx, by);
      }
      ctx.stroke();
    }

    // Synaptic axon edges
    ctx.lineWidth = 1.15;
    for (const e of BRAIN_EDGES) {
      const a = BRAIN_NODES[e.i];
      const b = BRAIN_NODES[e.j];
      const ax = a.nx * rx * 0.96;
      const ay = a.ny * ry * 0.92;
      const bx = b.nx * rx * 0.96;
      const by = b.ny * ry * 0.92;
      const wobbleA = Math.sin(t * 1.3 + a.phase) * 3;
      const wobbleB = Math.cos(t * 1.1 + b.phase) * 3;
      ctx.strokeStyle = `rgba(${primRgb[0]},${primRgb[1]},${primRgb[2]},0.22)`;
      ctx.beginPath();
      ctx.moveTo(ax + wobbleA, ay + wobbleB);
      ctx.lineTo(bx - wobbleB, by + wobbleA);
      ctx.stroke();

      // Traveling synaptic spark (pure closed-form deterministic)
      const p = (t * e.speed * (0.85 + tension * 0.65) + e.offset) % 1;
      const sx = lerp(ax + wobbleA, bx - wobbleB, p);
      const sy = lerp(ay + wobbleB, by + wobbleA, p);
      ctx.fillStyle = p > 0.85 || p < 0.15 ? "#ffffff" : sec;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cortex neural nodes
    for (const n of BRAIN_NODES) {
      const px = n.nx * rx * 0.96 + Math.sin(t * 1.3 + n.phase) * 3;
      const py = n.ny * ry * 0.92 + Math.cos(t * 1.1 + n.phase) * 3;
      const pulse = 0.55 + 0.45 * Math.sin(t * (2.2 + tension * 2.5) + n.phase);
      ctx.fillStyle = `rgba(${primRgb[0]},${primRgb[1]},${primRgb[2]},${(pulse * 0.42).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(px, py, n.size * (1.8 + pulse * 0.7), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pulse > 0.82 ? "#ffffff" : prim;
      ctx.beginPath();
      ctx.arc(px, py, n.size * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }

    // Horizontal neural scan sweep
    const scanY = -ry * 1.05 + ((t * 0.24) % 1) * (ry * 2.1);
    const sg = ctx.createLinearGradient(0, scanY - 22, 0, scanY + 22);
    sg.addColorStop(0, "rgba(0,0,0,0)");
    sg.addColorStop(0.5, `rgba(${secRgb[0]},${secRgb[1]},${secRgb[2]},0.32)`);
    sg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sg;
    ctx.fillRect(-rx * 1.05, scanY - 22, rx * 2.1, 44);

    ctx.restore();

    // Subtle crisp telemetry tag
    ctx.save();
    ctx.fillStyle = `rgba(${primRgb[0]},${primRgb[1]},${primRgb[2]},0.82)`;
    ctx.font = '700 13px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = "center";
    ctx.fillText("NEURAL ACTIVITY", w * 0.5, h * 0.90);
    ctx.fillStyle = "rgba(226, 232, 240, 0.55)";
    ctx.font = '600 10px "JetBrains Mono", Consolas, monospace';
    const bpm = Math.round(68 + tension * 62 + Math.sin(t * 2) * 3);
    ctx.fillText(`SYNAPSE ${bpm} Hz · STRESS ${Math.round(tension * 100)}%`, w * 0.5, h * 0.94);
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 2. DATA VISUALIZATION & PARTICLES (Center Object — Rectangular Table)
  // ---------------------------------------------------------------------------
  function drawDataVisualization(ctx, w, h, t, opts = {}) {
    const tension = clamp(opts.tension ?? 0.32, 0, 1);
    const accRgb = mixRgb([245, 180, 52], [239, 68, 68], tension * 0.72);
    const secRgb = mixRgb([56, 189, 248], [251, 146, 60], tension * 0.6);
    const acc = `rgb(${accRgb[0]},${accRgb[1]},${accRgb[2]})`;
    const sec = `rgb(${secRgb[0]},${secRgb[1]},${secRgb[2]})`;

    ctx.clearRect(0, 0, w, h);

    // Subtle tinted base plane so tabletop catches crisp grid geometry
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "rgba(14, 18, 28, 0.92)");
    bg.addColorStop(1, "rgba(6, 8, 14, 0.96)");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Crisp technical coordinate grid
    const stepX = w / 16;
    const stepY = h / 10;
    ctx.strokeStyle = `rgba(${secRgb[0]},${secRgb[1]},${secRgb[2]},0.16)`;
    ctx.lineWidth = 1;
    for (let i = 0; i <= 16; i++) {
      ctx.beginPath();
      ctx.moveTo(i * stepX, 0);
      ctx.lineTo(i * stepX, h);
      ctx.stroke();
    }
    for (let j = 0; j <= 10; j++) {
      ctx.beginPath();
      ctx.moveTo(0, j * stepY);
      ctx.lineTo(w, j * stepY);
      ctx.stroke();
    }

    // Sweeping horizontal telemetry scanline
    const scanX = ((t * 0.22) % 1) * w;
    const sg = ctx.createLinearGradient(scanX - 42, 0, scanX + 42, 0);
    sg.addColorStop(0, "rgba(0,0,0,0)");
    sg.addColorStop(0.5, `rgba(${accRgb[0]},${accRgb[1]},${accRgb[2]},0.25)`);
    sg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sg;
    ctx.fillRect(scanX - 42, 0, 84, h);

    // Flowing data particle streams (deterministic)
    for (let i = 0; i < 48; i++) {
      const lane = Math.floor(hash1(i * 4.7) * 10);
      const speed = 0.08 + hash1(i * 9.3) * 0.16;
      const dir = i % 2 === 0 ? 1 : -1;
      const raw = (hash1(i * 2.3) + t * speed * dir) % 1;
      const px = (raw < 0 ? raw + 1 : raw) * w;
      const py = (lane + 0.5) * stepY + Math.sin(t * 2 + i) * 3;
      const pr = 1.8 + hash1(i * 7.1) * 2.8;
      ctx.fillStyle = i % 3 === 0 ? acc : sec;
      ctx.globalAlpha = 0.45 + 0.45 * Math.sin(t * 3 + i);
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(px - dir * 18, py - 0.8, 18 * dir, 1.6);
    }
    ctx.globalAlpha = 1;

    // Animated telemetry bar chart across bottom half (looks awesome on table apron side too!)
    const bars = 26;
    const padX = w * 0.06;
    const chartW = w - padX * 2;
    const bw = chartW / bars - 5;
    const baseY = h * 0.88;
    const maxH = h * 0.34;
    for (let b = 0; b < bars; b++) {
      const v =
        0.22 +
        0.48 * (0.5 + 0.5 * Math.sin(t * (2.4 + tension * 2.0) + b * 0.55)) +
        0.25 * (0.5 + 0.5 * Math.cos(t * 1.1 + b * 1.17));
      const bh = Math.min(maxH, v * maxH);
      const bx = padX + b * (chartW / bars);
      const hot = v > 0.72;
      ctx.fillStyle = hot ? `rgba(${accRgb[0]},${accRgb[1]},${accRgb[2]},0.88)` : `rgba(${secRgb[0]},${secRgb[1]},${secRgb[2]},0.55)`;
      ctx.fillRect(bx, baseY - bh, bw, bh);
      // Peak cap
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(bx, baseY - bh - 5, bw, 2.5);
    }

    // Center-left radar / data ring dial
    const dialX = w * 0.24;
    const dialY = h * 0.28;
    const dialR = Math.min(w, h) * 0.16;
    ctx.save();
    ctx.translate(dialX, dialY);
    ctx.strokeStyle = `rgba(${secRgb[0]},${secRgb[1]},${secRgb[2]},0.55)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, dialR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = acc;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, dialR * 0.8, t * 0.9, t * 0.9 + Math.PI * 1.15);
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = '800 18px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const reading = (0.04 + tension * 0.18 + Math.sin(t * 1.7) * 0.008).toFixed(3);
    ctx.fillText(reading, 0, -4);
    ctx.fillStyle = acc;
    ctx.font = '600 9.5px "JetBrains Mono", Consolas, monospace';
    ctx.fillText("mg/L As", 0, 14);
    ctx.restore();

    // Right readout panel (clean live matrix telemetry)
    const rx = w * 0.44;
    const ry = h * 0.14;
    ctx.fillStyle = "rgba(8, 12, 20, 0.72)";
    ctx.fillRect(rx, ry, w * 0.5, h * 0.28);
    ctx.strokeStyle = `rgba(${accRgb[0]},${accRgb[1]},${accRgb[2]},0.5)`;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(rx, ry, w * 0.5, h * 0.28);

    ctx.fillStyle = acc;
    ctx.font = '700 13px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = "left";
    ctx.fillText("FIELD SAMPLE TELEMETRY", rx + 14, ry + 26);

    ctx.fillStyle = "rgba(226, 232, 240, 0.86)";
    ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
    const pct = Math.round(18 + tension * 78);
    ctx.fillText(`CONTAMINATION INDEX   ${pct}%`, rx + 14, ry + 56);
    ctx.fillText(`FLOW VECTOR           ${(1.2 + Math.sin(t) * 0.35).toFixed(2)} m/s`, rx + 14, ry + 80);
    ctx.fillText(`MASTER CLOCK          ${t.toFixed(2)}s`, rx + 14, ry + 104);

    // Subtle glowing border
    ctx.strokeStyle = `rgba(${accRgb[0]},${accRgb[1]},${accRgb[2]},0.65)`;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(6, 6, w - 12, h - 12);
  }

  // ---------------------------------------------------------------------------
  // 3. ENERGY RINGS & TECH FX (Right Object — Tall Irregular Fabric Monolith)
  // ---------------------------------------------------------------------------
  function drawEnergyRings(ctx, w, h, t, opts = {}) {
    const tension = clamp(opts.tension ?? 0.32, 0, 1);
    const primRgb = mixRgb([251, 113, 133], [56, 189, 248], 0.35 * (1 - tension));
    const secRgb = mixRgb([168, 85, 247], [244, 63, 94], tension);
    const prim = `rgb(${primRgb[0]},${primRgb[1]},${primRgb[2]})`;
    const sec = `rgb(${secRgb[0]},${secRgb[1]},${secRgb[2]})`;

    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const baseR = Math.min(w, h) * 0.34;

    // Tall ambient aura along vertical monolith
    const glow = ctx.createRadialGradient(cx, cy, 12, cx, cy, h * 0.52);
    glow.addColorStop(0, `rgba(${primRgb[0]},${primRgb[1]},${primRgb[2]},0.28)`);
    glow.addColorStop(0.55, `rgba(${secRgb[0]},${secRgb[1]},${secRgb[2]},0.08)`);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Central vertical energy spine
    const sg = ctx.createLinearGradient(0, h * 0.05, 0, h * 0.95);
    sg.addColorStop(0, "rgba(0,0,0,0)");
    sg.addColorStop(0.5, `rgba(${primRgb[0]},${primRgb[1]},${primRgb[2]},0.75)`);
    sg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sg;
    ctx.fillRect(cx - 2, h * 0.05, 4, h * 0.9);

    // Ascending & descending energy pulses on vertical rail
    for (let i = 0; i < 8; i++) {
      const p = ((t * 0.32 + i / 8) % 1);
      const py = h * 0.94 - p * h * 0.88;
      const alpha = Math.sin(p * Math.PI);
      ctx.fillStyle = `rgba(255,255,255,${(alpha * 0.9).toFixed(2)})`;
      ctx.fillRect(cx - 8, py - 2, 16, 4);
      ctx.strokeStyle = `rgba(${secRgb[0]},${secRgb[1]},${secRgb[2]},${(alpha * 0.55).toFixed(2)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.08, py);
      ctx.lineTo(w * 0.92, py);
      ctx.stroke();
    }

    // Concentric rotating segmented energy rings
    ctx.save();
    ctx.translate(cx, cy);
    for (let rIdx = 0; rIdx < 5; rIdx++) {
      const rad = baseR * (0.34 + rIdx * 0.24);
      const dir = rIdx % 2 === 0 ? 1 : -1;
      const speed = (0.35 + rIdx * 0.14) * (1 + tension * 0.65) * dir;
      const segs = 3 + rIdx;
      const lw = rIdx === 2 ? 5 : 2.6;
      ctx.strokeStyle = rIdx % 2 === 0 ? prim : sec;
      ctx.lineWidth = lw;
      ctx.shadowColor = rIdx % 2 === 0 ? prim : sec;
      ctx.shadowBlur = 12;

      for (let s = 0; s < segs; s++) {
        const a0 = t * speed + (s / segs) * Math.PI * 2;
        const span = (Math.PI * 2) / segs * (0.54 + 0.12 * Math.sin(t * 2 + rIdx));
        ctx.beginPath();
        ctx.arc(0, 0, rad, a0, a0 + span);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;

      // Orbiting energy node on ring
      const orbA = -t * speed * 1.4 + rIdx * 1.3;
      const ox = Math.cos(orbA) * rad;
      const oy = Math.sin(orbA) * rad;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ox, oy, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Expanding radial shockwave ring
    const waveP = (t * 0.45) % 1;
    ctx.strokeStyle = `rgba(${primRgb[0]},${primRgb[1]},${primRgb[2]},${((1 - waveP) * 0.68).toFixed(2)})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, waveP * baseR * 1.45, 0, Math.PI * 2);
    ctx.stroke();

    // Glowing inner core
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, 0, 8 + Math.sin(t * 5) * 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Side technical ladder ticks (align neatly onto Left & Right tall fabric faces!)
    ctx.fillStyle = `rgba(${primRgb[0]},${primRgb[1]},${primRgb[2]},0.7)`;
    for (let k = 0; k < 22; k++) {
      const ty = h * 0.08 + k * (h * 0.84 / 21);
      const len = 10 + (k % 3 === 0 ? 18 : 6) + Math.sin(t * 3 + k * 0.5) * 6;
      ctx.fillRect(14, ty, len, 2.5);
      ctx.fillRect(w - 14 - len, ty, len, 2.5);
    }

    // HUD top & bottom brackets
    ctx.strokeStyle = prim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(28, 56); ctx.lineTo(28, 28); ctx.lineTo(w - 28, 28); ctx.lineTo(w - 28, 56);
    ctx.moveTo(28, h - 56); ctx.lineTo(28, h - 28); ctx.lineTo(w - 28, h - 28); ctx.lineTo(w - 28, h - 56);
    ctx.stroke();
  }

  // ---------------------------------------------------------------------------
  // 4. ATMOSPHERIC PARTICLES & ENVIRONMENT (Background Mapping)
  // ---------------------------------------------------------------------------
  function drawAtmosphericParticles(ctx, w, h, t, opts = {}) {
    const tension = clamp(opts.tension ?? 0.32, 0, 1);
    const skyRgb = mixRgb([12, 34, 58], [52, 10, 22], tension * 0.72);
    const partRgb = mixRgb([125, 211, 252], [251, 113, 133], tension * 0.65);

    // Rich dark stage sky backdrop
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.38, 40, w * 0.5, h * 0.5, w * 0.75);
    bg.addColorStop(0, `rgb(${skyRgb[0]},${skyRgb[1]},${skyRgb[2]})`);
    bg.addColorStop(0.65, `rgb(${Math.round(skyRgb[0] * 0.3)},${Math.round(skyRgb[1] * 0.35)},${Math.round(skyRgb[2] * 0.45)})`);
    bg.addColorStop(1, "#020408");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Soft drifting volumetric light shafts
    for (let s = 0; s < 4; s++) {
      const baseX = w * (0.18 + s * 0.22) + Math.sin(t * 0.18 + s * 1.9) * 55;
      const beamW = 140 + s * 22;
      const grad = ctx.createLinearGradient(baseX, 0, baseX + 80, h);
      grad.addColorStop(0, `rgba(${partRgb[0]},${partRgb[1]},${partRgb[2]},0.11)`);
      grad.addColorStop(0.55, `rgba(${partRgb[0]},${partRgb[1]},${partRgb[2]},0.03)`);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(baseX - beamW * 0.35, 0);
      ctx.lineTo(baseX + beamW * 0.35, 0);
      ctx.lineTo(baseX + beamW * 1.05, h);
      ctx.lineTo(baseX - beamW * 0.55, h);
      ctx.closePath();
      ctx.fill();
    }

    // Distant subtle topographic horizon bands
    ctx.strokeStyle = `rgba(${partRgb[0]},${partRgb[1]},${partRgb[2]},0.13)`;
    ctx.lineWidth = 1.4;
    for (let r = 0; r < 6; r++) {
      const baseY = h * (0.56 + r * 0.065);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 28) {
        const y = baseY + Math.sin(x * 0.0045 + t * 0.32 + r * 0.9) * 18 + Math.cos(x * 0.009 - t * 0.18 + r) * 8;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // 72 depth-sorted deterministic floating dust/mist motes
    for (let i = 0; i < 72; i++) {
      const depth = 0.25 + hash1(i * 5.7) * 0.75;
      const sx = hash1(i * 11.3);
      const sy = hash1(i * 17.9);
      const speedX = (hash1(i * 3.1) - 0.5) * 0.025 * depth;
      const speedY = -0.012 - hash1(i * 7.3) * 0.022 * depth;
      const wx = ((sx + t * speedX) % 1 + 1) % 1;
      const wy = ((sy + t * speedY) % 1 + 1) % 1;
      const px = wx * w;
      const py = wy * h;
      const r = (1.6 + depth * 4.2);
      const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (1.4 + depth * 2) + i));
      const alpha = depth * twinkle * 0.62;
      const pg = ctx.createRadialGradient(px, py, 0, px, py, r * 3.2);
      pg.addColorStop(0, `rgba(${partRgb[0]},${partRgb[1]},${partRgb[2]},${alpha.toFixed(2)})`);
      pg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(px, py, r * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---------------------------------------------------------------------------
  // 5. WATER VEINS (Deterministic Toxic River Caustics / Veins)
  // ---------------------------------------------------------------------------
  function drawWaterVeins(ctx, w, h, t, opts = {}) {
    const tension = clamp(opts.tension ?? 0.32, 0, 1);
    const rgb = opts.waterSafe ? [52, 211, 153] : mixRgb([96, 198, 255], [239, 68, 68], tension * 0.5);
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, `rgba(${Math.round(rgb[0] * 0.14)}, ${Math.round(rgb[1] * 0.2)}, ${Math.round(rgb[2] * 0.3)}, 0.96)`);
    grad.addColorStop(1, "#02050b");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    for (let v = 0; v < 14; v++) {
      const seed = v * 1.73;
      const baseY = h * (0.1 + (v / 13) * 0.8);
      const alpha = 0.22 + (v % 3) * 0.14;
      ctx.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(2)})`;
      ctx.lineWidth = v % 4 === 0 ? 3 : 1.5;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 18) {
        const flow = x * 0.006 - t * (0.55 + (v % 4) * 0.14) + seed;
        const dy = Math.sin(flow * 2.1) * 22 + Math.cos(flow * 4.5 + v) * 9;
        if (x === 0) ctx.moveTo(x, baseY + dy);
        else ctx.lineTo(x, baseY + dy);
      }
      ctx.stroke();
    }
  }

  // ---------------------------------------------------------------------------
  // 6. ECG TELEMETRY
  // ---------------------------------------------------------------------------
  function drawECGTelemetry(ctx, w, h, t, opts = {}) {
    const tension = clamp(opts.tension ?? 0.32, 0, 1);
    const col = tension > 0.62 ? "#ef4444" : "#38bdf8";
    ctx.fillStyle = tension > 0.62 ? "#120307" : "#030b14";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 36) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 36) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    const traces = 3;
    for (let tr = 0; tr < traces; tr++) {
      const cy = h * (0.28 + tr * 0.22);
      const freq = 2.0 + tr * 0.6 + tension * 2.2;
      const amp = h * 0.14 * (0.7 + tension * 0.55);
      ctx.save();
      ctx.strokeStyle = tr === 1 ? col : "rgba(255,255,255,0.45)";
      ctx.lineWidth = tr === 1 ? 3.5 : 1.6;
      ctx.shadowColor = col;
      ctx.shadowBlur = tr === 1 ? 14 : 4;
      ctx.beginPath();
      const steps = 120;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const p = (((u * freq - t * (1.2 + tr * 0.2)) % 1) + 1) % 1;
        let val = 0;
        if (p > 0.36 && p < 0.42) val = Math.sin(((p - 0.36) / 0.06) * Math.PI) * 0.25;
        else if (p >= 0.44 && p < 0.48) val = -0.35 * Math.sin(((p - 0.44) / 0.04) * Math.PI);
        else if (p >= 0.48 && p < 0.54) val = 1.0 * Math.sin(((p - 0.48) / 0.06) * Math.PI);
        else if (p >= 0.54 && p < 0.59) val = -0.48 * Math.sin(((p - 0.54) / 0.05) * Math.PI);
        else if (p >= 0.64 && p < 0.74) val = 0.28 * Math.sin(((p - 0.64) / 0.1) * Math.PI);
        const px = u * w;
        const py = cy - val * amp;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // 7. TRANCE WAVES (Dreamlike Horizon Lines — Q11)
  // ---------------------------------------------------------------------------
  function drawTranceWaves(ctx, w, h, t, opts = {}) {
    const actors = Array.isArray(opts.actors) ? opts.actors : [];
    ctx.fillStyle = "#02060d";
    ctx.fillRect(0, 0, w, h);
    const lines = 12;
    for (let l = 0; l < lines; l++) {
      const ratio = l / (lines - 1);
      const baseY = h * (0.18 + ratio * 0.64);
      ctx.strokeStyle = `rgba(56, 189, 248, ${(0.18 + (1 - Math.abs(ratio - 0.5) * 2) * 0.58).toFixed(2)})`;
      ctx.lineWidth = l === 6 ? 3.2 : 1.5;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 14) {
        let dy = Math.sin(x * 0.011 + t * 1.4 + l * 0.55) * (10 + l * 1.2);
        for (const a of actors) {
          const dist = Math.abs(x - a.x * w);
          if (dist < 220) {
            const inf = Math.cos((dist / 220) * Math.PI * 0.5);
            dy += Math.sin(dist * 0.06 - t * 5) * inf * (26 + (a.speed || 0) * 50);
          }
        }
        if (x === 0) ctx.moveTo(x, baseY + dy);
        else ctx.lineTo(x, baseY + dy);
      }
      ctx.stroke();
    }
  }

  // ---------------------------------------------------------------------------
  // 8. NEWS GLITCH / STATIC (Deterministic stepped glitch)
  // ---------------------------------------------------------------------------
  function drawNewsGlitch(ctx, w, h, t) {
    const step = Math.floor(t * 14);
    ctx.fillStyle = "#050206";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 18; i++) {
      const y = hash1(step * 17 + i * 3.1) * h;
      const bh = 2 + hash1(step * 29 + i * 7.3) * 24;
      const x = hash1(step * 13 + i * 5.7) * w * 0.4;
      const bw = w * (0.25 + hash1(step * 41 + i * 9.1) * 0.75);
      const r = hash1(step * 7 + i * 11.3);
      ctx.fillStyle = r < 0.35 ? "rgba(239,68,68,0.58)" : r < 0.7 ? "rgba(56,189,248,0.48)" : "rgba(255,255,255,0.34)";
      ctx.fillRect(x, y, bw, bh);
    }
    // Scanlines
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1.5);
  }

  // ---------------------------------------------------------------------------
  // 9. ALIGNMENT TEST GRID (Shows real mesh resolution & UV orientation)
  // ---------------------------------------------------------------------------
  function drawAlignmentTestGrid(ctx, w, h, label, color = "#38bdf8", cols = 8, rows = 8) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, w, h);
    const cw = w / cols;
    const ch = h / rows;

    // Subtle colored checker tint to spot UV stretch immediately
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((r + c) % 2 === 0) {
          ctx.fillStyle = "rgba(255,255,255,0.06)";
          ctx.fillRect(c * cw, r * ch, cw, ch);
        }
      }
    }

    ctx.strokeStyle = "rgba(255,255,255,0.78)";
    ctx.lineWidth = 1.6;
    for (let i = 1; i < cols; i++) {
      ctx.beginPath(); ctx.moveTo(i * cw, 0); ctx.lineTo(i * cw, h); ctx.stroke();
    }
    for (let j = 1; j < rows; j++) {
      ctx.beginPath(); ctx.moveTo(0, j * ch); ctx.lineTo(w, j * ch); ctx.stroke();
    }

    // Center crosshair & diagonals
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(w, h);
    ctx.moveTo(w, 0); ctx.lineTo(0, h);
    ctx.stroke();

    // Orientation circle
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, Math.min(w, h) * 0.34, 0, Math.PI * 2);
    ctx.stroke();

    // Outer white frame
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5;
    ctx.strokeRect(2.5, 2.5, w - 5, h - 5);

    // Label pill
    const pw = Math.min(w * 0.72, 260);
    const ph = 48;
    ctx.fillStyle = "rgba(0,0,0,0.88)";
    ctx.fillRect(w * 0.5 - pw * 0.5, h * 0.5 - ph * 0.5, pw, ph);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(w * 0.5 - pw * 0.5, h * 0.5 - ph * 0.5, pw, ph);
    ctx.fillStyle = "#ffffff";
    ctx.font = '700 15px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((label || "SURFACE").toUpperCase(), w * 0.5, h * 0.5 - 7);
    ctx.fillStyle = color;
    ctx.font = '600 10px "JetBrains Mono", Consolas, monospace';
    ctx.fillText("UV MESH ALIGNMENT", w * 0.5, h * 0.5 + 12);
  }

  function drawFittedMedia(ctx, srcEl, dw, dh, fitMode = "contain") {
    const sw = srcEl.videoWidth || srcEl.naturalWidth || srcEl.width || 0;
    const sh = srcEl.videoHeight || srcEl.naturalHeight || srcEl.height || 0;
    if (!sw || !sh) return false;
    if (fitMode === "stretch") {
      ctx.drawImage(srcEl, 0, 0, sw, sh, 0, 0, dw, dh);
      return true;
    }
    const sr = sw / sh;
    const dr = dw / dh;
    if (fitMode === "cover") {
      let sx = 0, sy = 0, cw = sw, ch = sh;
      if (sr > dr) {
        cw = sh * dr;
        sx = (sw - cw) * 0.5;
      } else {
        ch = sw / dr;
        sy = (sh - ch) * 0.5;
      }
      ctx.drawImage(srcEl, sx, sy, cw, ch, 0, 0, dw, dh);
      return true;
    }
    // Default: 'contain' — preserves full asset with zero cropping inside the surface
    let rw = dw;
    let rh = dh;
    if (sr > dr) {
      rh = dw / sr;
    } else {
      rw = dh * sr;
    }
    const dx = (dw - rw) * 0.5;
    const dy = (dh - rh) * 0.5;
    ctx.drawImage(srcEl, 0, 0, sw, sh, dx, dy, rw, rh);
    return true;
  }

  function drawCoverMedia(ctx, srcEl, dw, dh) {
    return drawFittedMedia(ctx, srcEl, dw, dh, "cover");
  }

  /**
   * SVContentPool — manages offscreen 2D layer buffers + lazy synchronized <video> pool
   * driven purely by the Master Timeline clock.
   */
  class SVContentPool {
    constructor(opts = {}) {
      this.muted = opts.muted !== false;
      this.version = opts.version || "v84";
      this.cueAutoRenderer = typeof opts.cueAutoRenderer === "function" ? opts.cueAutoRenderer : null;
      this.buffers = new Map(); // cacheKey -> { canvas, ctx, w, h }
      this.mediaEls = new Map(); // src -> { el, type, lastSeekMs }
      this.hiddenMount = null;
    }

    ensureHiddenMount() {
      if (this.hiddenMount || typeof document === "undefined") return;
      const div = document.createElement("div");
      div.style.cssText =
        "position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.001;overflow:hidden;pointer-events:none;z-index:-2;";
      document.body.appendChild(div);
      this.hiddenMount = div;
    }

    getBuffer(key, w, h) {
      let entry = this.buffers.get(key);
      if (!entry) {
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        entry = { canvas, ctx: canvas.getContext("2d"), w, h };
        this.buffers.set(key, entry);
      } else if (entry.w !== w || entry.h !== h) {
        entry.canvas.width = w;
        entry.canvas.height = h;
        entry.w = w;
        entry.h = h;
      }
      return entry;
    }

    getMedia(src) {
      if (this.mediaEls.has(src)) return this.mediaEls.get(src);
      this.ensureHiddenMount();
      const isVid = /\.(mp4|webm|mov)(\?.*)?$/i.test(src);
      const el = document.createElement(isVid ? "video" : "img");
      el.src = src.includes("?") ? src : `${src}?v=${this.version}`;
      if (isVid) {
        el.preload = "auto";
        el.loop = true;
        el.muted = this.muted;
        el.playsInline = true;
      }
      if (this.hiddenMount) this.hiddenMount.appendChild(el);
      const entry = { el, type: isVid ? "video" : "image", lastSeekMs: 0, usedThisFrame: false };
      this.mediaEls.set(src, entry);
      return entry;
    }

    beginFrame() {
      for (const entry of this.mediaEls.values()) entry.usedThisFrame = false;
    }

    endFrame() {
      for (const entry of this.mediaEls.values()) {
        if (!entry.usedThisFrame && entry.type === "video" && !entry.el.paused) {
          entry.el.pause();
        }
      }
    }

    syncVideoToClock(entry, sampleTime, playing, playbackRate, loop = true) {
      const vid = entry.el;
      entry.usedThisFrame = true;
      if (vid.readyState < 1) return;
      const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 0;
      const targetTime = dur > 0 ? (loop ? ((sampleTime % dur) + dur) % dur : Math.min(dur, Math.max(0, sampleTime))) : 0;
      const rate = clamp(playbackRate || 1, 0.25, 4);

      if (Math.abs((vid.playbackRate || 1) - rate) > 0.04) {
        try { vid.playbackRate = rate; } catch (_) {}
      }
      vid.loop = Boolean(loop);
      vid.muted = this.muted;

      const drift = Math.abs((vid.currentTime || 0) - targetTime);
      const now = performance.now();
      const maxDrift = playing ? 0.28 : 0.04;
      if (drift > maxDrift && now - entry.lastSeekMs > (playing ? 180 : 35)) {
        entry.lastSeekMs = now;
        try { vid.currentTime = targetTime; } catch (_) {}
      }
      if (playing && vid.paused && (!dur || targetTime < dur - 0.05 || loop)) {
        vid.play().catch(() => {});
      } else if (!playing && !vid.paused) {
        vid.pause();
      }
    }

    /**
     * Renders any contentId into an offscreen 2D canvas buffer and returns that HTMLCanvasElement.
     * Supports crossfading multiple active timeline clips cleanly inside one buffer.
     */
    renderLayerContent(key, w, h, contentId, sampleTime, opts = {}) {
      const buf = this.getBuffer(key, w, h);
      const ctx = buf.ctx;
      ctx.clearRect(0, 0, w, h);
      this.drawSingleContent(ctx, w, h, contentId, sampleTime, 1.0, opts);
      return buf.canvas;
    }

    renderClipStack(key, w, h, clips, fallbackContentId, globalTime, opts = {}) {
      const buf = this.getBuffer(key, w, h);
      const ctx = buf.ctx;
      ctx.clearRect(0, 0, w, h);

      if (!Array.isArray(clips) || clips.length === 0) {
        if (fallbackContentId && fallbackContentId !== "transparent_none") {
          this.drawSingleContent(ctx, w, h, fallbackContentId, globalTime, 1.0, opts);
        }
        return buf.canvas;
      }

      if (clips.length === 1) {
        const c = clips[0];
        this.drawSingleContent(ctx, w, h, c.clip.contentId, c.sampleTime, c.weight, {
          ...opts,
          clipLoop: c.clip.loop,
          clipRate: (c.clip.speed || 1) * (opts.playbackRate || 1)
        });
        return buf.canvas;
      }

      // Crossfade multiple overlapping clips on the same track
      for (const c of clips) {
        if (c.weight <= 0.005) continue;
        this.drawSingleContent(ctx, w, h, c.clip.contentId, c.sampleTime, c.weight, {
          ...opts,
          clipLoop: c.clip.loop,
          clipRate: (c.clip.speed || 1) * (opts.playbackRate || 1)
        });
      }
      return buf.canvas;
    }

    drawSingleContent(ctx, w, h, contentId, sampleTime, alpha, opts = {}) {
      if (!contentId || contentId === "transparent_none" || alpha <= 0.004) return;
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);

      if (contentId.startsWith("media:")) {
        const src = contentId.slice(6);
        const entry = this.getMedia(src);
        const fitMode = opts.fitMode || "contain";
        if (entry.type === "video") {
          this.syncVideoToClock(entry, sampleTime, Boolean(opts.playing), opts.clipRate ?? opts.playbackRate ?? 1, opts.clipLoop !== false);
          if (entry.el.readyState >= 2) {
            try { drawFittedMedia(ctx, entry.el, w, h, fitMode); } catch (_) {}
          }
        } else if (entry.el.complete && entry.el.naturalWidth > 0) {
          try { drawFittedMedia(ctx, entry.el, w, h, fitMode); } catch (_) {}
        }
        ctx.restore();
        return;
      }

      if (contentId === "cue_auto") {
        if (this.cueAutoRenderer) {
          this.cueAutoRenderer(ctx, w, h, opts.groupId || "background", {
            ...opts,
            sampleTime
          });
        } else {
          // Preview fallback if no stage cue host is attached
          drawAtmosphericParticles(ctx, w, h, sampleTime, opts);
        }
        ctx.restore();
        return;
      }

      switch (contentId) {
        case "brain_animation":
          drawBrainAnimation(ctx, w, h, sampleTime, opts);
          break;
        case "data_visualization":
          drawDataVisualization(ctx, w, h, sampleTime, opts);
          break;
        case "energy_rings":
          drawEnergyRings(ctx, w, h, sampleTime, opts);
          break;
        case "atmospheric_particles":
          drawAtmosphericParticles(ctx, w, h, sampleTime, opts);
          break;
        case "water_veins":
          drawWaterVeins(ctx, w, h, sampleTime, opts);
          break;
        case "ecg_telemetry":
          drawECGTelemetry(ctx, w, h, sampleTime, opts);
          break;
        case "trance_waves":
          drawTranceWaves(ctx, w, h, sampleTime, opts);
          break;
        case "news_glitch":
          drawNewsGlitch(ctx, w, h, sampleTime, opts);
          break;
        case "test_grid":
          drawAlignmentTestGrid(ctx, w, h, opts.label || opts.groupId || "SURFACE", opts.color || "#38bdf8", opts.cols || 8, opts.rows || 8);
          break;
        default:
          drawAtmosphericParticles(ctx, w, h, sampleTime, opts);
      }

      ctx.restore();
    }

    dispose() {
      for (const entry of this.mediaEls.values()) {
        if (entry.type === "video") {
          try { entry.el.pause(); entry.el.src = ""; } catch (_) {}
        }
        entry.el.remove?.();
      }
      this.mediaEls.clear();
      this.buffers.clear();
      this.hiddenMount?.remove?.();
      this.hiddenMount = null;
    }
  }

  global.SV_CONTENT = {
    CONTENT_REGISTRY,
    SVContentPool,
    drawBrainAnimation,
    drawDataVisualization,
    drawEnergyRings,
    drawAtmosphericParticles,
    drawWaterVeins,
    drawECGTelemetry,
    drawTranceWaves,
    drawNewsGlitch,
    drawAlignmentTestGrid,
    drawFittedMedia,
    drawCoverMedia
  };
})(window);
