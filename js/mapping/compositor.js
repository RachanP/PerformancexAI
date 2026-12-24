/**
 * Silenced Voices — Unified WebGL Projection Mapping Compositor
 * Composites all independent mapping surfaces (Background, Left Mesh, Center Planes,
 * Right Independent Meshes) into ONE final projector output canvas.
 *
 * Guarantees:
 * - True perspective homography subdivision for 2D/perspective planes (zero affine kink)
 * - Smooth tessellated mesh warping for irregular sloped/draped fabric surfaces
 * - Concave polygon masking with Gaussian feathering in screen output space
 * - Optional Background Punch-Out mask so foreground objects never get double-projected light
 * - Pure #000000 black outside mapped areas (zero stray projector light)
 * - Automatic Canvas 2D fallback if WebGL is unavailable
 */
(function (global) {
  const M = () => global.SV_MAPPING;

  const VERT_SRC = `
    attribute vec2 a_pos;
    attribute vec2 a_uv;
    varying vec2 v_uv;
    varying vec2 v_screenUv;
    void main() {
      v_uv = a_uv;
      v_screenUv = a_pos;
      vec2 clip = vec2(a_pos.x * 2.0 - 1.0, 1.0 - a_pos.y * 2.0);
      gl_Position = vec4(clip, 0.0, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision mediump float;
    varying vec2 v_uv;
    varying vec2 v_screenUv;

    uniform sampler2D u_tex;
    uniform sampler2D u_maskTex;
    uniform sampler2D u_punchTex;
    uniform float u_useMask;
    uniform float u_invertMask;
    uniform float u_usePunch;

    uniform vec4 u_uvRect;       // x, y, w, h (continuous vs independent mapping)
    uniform vec2 u_contentOffset;
    uniform vec2 u_contentScale; // scaleX, scaleY
    uniform float u_contentRot;

    uniform float u_opacity;
    uniform float u_brightness;
    uniform float u_contrast;
    uniform float u_saturation;
    uniform float u_hue;
    uniform float u_vignette;
    uniform float u_glow;
    uniform float u_glitch;
    uniform float u_flashWhite;
    uniform float u_time;

    vec3 applyHue(vec3 col, float deg) {
      float angle = radians(deg);
      const vec3 k = vec3(0.57735, 0.57735, 0.57735);
      float cosA = cos(angle);
      return col * cosA + cross(k, col) * sin(angle) + k * dot(k, col) * (1.0 - cosA);
    }

    vec2 mapContentUv(vec2 baseUv) {
      vec2 uv = u_uvRect.xy + baseUv * u_uvRect.zw;
      vec2 c = vec2(0.5, 0.5);
      vec2 p = uv - c - u_contentOffset;
      vec2 sc = max(vec2(0.05), u_contentScale);
      p /= sc;
      float r = radians(u_contentRot);
      float cr = cos(r);
      float sr = sin(r);
      p = vec2(p.x * cr - p.y * sr, p.x * sr + p.y * cr);
      return p + c;
    }

    void main() {
      float maskA = 1.0;
      if (u_useMask > 0.5) {
        maskA = texture2D(u_maskTex, clamp(v_screenUv, 0.0, 1.0)).r;
        if (u_invertMask > 0.5) maskA = 1.0 - maskA;
      }
      if (u_usePunch > 0.5) {
        float punch = texture2D(u_punchTex, clamp(v_screenUv, 0.0, 1.0)).r;
        maskA *= (1.0 - punch);
      }
      if (maskA < 0.004) discard;

      vec2 suv = mapContentUv(v_uv);
      if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) discard;

      vec4 texel;
      if (u_glitch > 0.02) {
        float band = floor(v_uv.y * 28.0 + u_time * 18.0);
        float jitter = (fract(sin(band * 127.1 + floor(u_time * 16.0) * 19.7) * 43758.5453) - 0.5);
        float shift = u_glitch * 0.045 * step(0.45, abs(jitter)) * jitter;
        float rC = texture2D(u_tex, clamp(suv + vec2(shift, 0.0), 0.0, 1.0)).r;
        vec4 gC = texture2D(u_tex, clamp(suv, 0.0, 1.0));
        float bC = texture2D(u_tex, clamp(suv - vec2(shift * 1.15, 0.0), 0.0, 1.0)).b;
        texel = vec4(rC, gC.g, bC, gC.a);
      } else {
        texel = texture2D(u_tex, suv);
      }

      vec3 col = texel.rgb;
      col *= u_brightness;
      col = (col - 0.5) * u_contrast + 0.5;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, u_saturation);
      if (abs(u_hue) > 0.5) col = applyHue(col, u_hue);

      if (u_vignette > 0.01) {
        float d = length(v_uv - vec2(0.5)) * 1.4142;
        float vig = smoothstep(1.0, max(0.05, 1.0 - u_vignette * 0.85), d);
        col *= vig;
      }
      if (u_glow > 0.01) {
        float bloom = max(0.0, dot(col, vec3(0.333)) - 0.35) * u_glow * 0.85;
        col += col * bloom;
      }
      if (u_flashWhite > 0.01) {
        col = mix(col, vec3(1.0), clamp(u_flashWhite, 0.0, 1.0));
      }

      col = clamp(col, 0.0, 1.0);
      float outA = clamp(texel.a * u_opacity * maskA, 0.0, 1.0);
      if (outA < 0.004) discard;
      gl_FragColor = vec4(col, outA);
    }
  `;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn("SVCompositor shader error:", gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn("SVCompositor link error:", gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  function buildSurfaceGeometryTriangles(surface, eff) {
    const pos = [];
    const uv = [];
    const pushTri = (p0, uv0, p1, uv1, p2, uv2) => {
      pos.push(p0.x, p0.y, p1.x, p1.y, p2.x, p2.y);
      uv.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1]);
    };

    if (surface.geometryType === "mesh" && eff.mesh?.vertices?.length) {
      const cols = eff.mesh.cols;
      const rows = eff.mesh.rows;
      const verts = eff.mesh.vertices;
      const stride = cols + 1;
      const sub = 4; // 4x4 smooth bilinear subdivision per mesh cell

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const p00 = verts[r * stride + c];
          const p10 = verts[r * stride + c + 1];
          const p01 = verts[(r + 1) * stride + c];
          const p11 = verts[(r + 1) * stride + c + 1];

          const cellPt = (fu, fv) => {
            const tx = p00.x + (p10.x - p00.x) * fu;
            const ty = p00.y + (p10.y - p00.y) * fu;
            const bx = p01.x + (p11.x - p01.x) * fu;
            const by = p01.y + (p11.y - p01.y) * fu;
            return { x: tx + (bx - tx) * fv, y: ty + (by - ty) * fv };
          };

          for (let sr = 0; sr < sub; sr++) {
            for (let sc = 0; sc < sub; sc++) {
              const fu0 = sc / sub;
              const fv0 = sr / sub;
              const fu1 = (sc + 1) / sub;
              const fv1 = (sr + 1) / sub;

              const q00 = cellPt(fu0, fv0);
              const q10 = cellPt(fu1, fv0);
              const q11 = cellPt(fu1, fv1);
              const q01 = cellPt(fu0, fv1);

              const u0 = (c + fu0) / cols;
              const v0 = (r + fv0) / rows;
              const u1 = (c + fu1) / cols;
              const v1 = (r + fv1) / rows;

              pushTri(q00, [u0, v0], q10, [u1, v0], q11, [u1, v1]);
              pushTri(q00, [u0, v0], q11, [u1, v1], q01, [u0, v1]);
            }
          }
        }
      }
      return { positions: new Float32Array(pos), uvs: new Float32Array(uv), count: pos.length / 2 };
    }

    // 2D / Perspective Plane: exact 8-DOF homography over 10x10 grid -> zero affine distortion kink!
    const H = M().unitToQuadH(eff.corners);
    const segs = 10;
    const evalPt = (u, v) => {
      if (H) return M().applyHomographyPt(H, u, v);
      const topX = eff.corners[0].x + (eff.corners[1].x - eff.corners[0].x) * u;
      const topY = eff.corners[0].y + (eff.corners[1].y - eff.corners[0].y) * u;
      const botX = eff.corners[3].x + (eff.corners[2].x - eff.corners[3].x) * u;
      const botY = eff.corners[3].y + (eff.corners[2].y - eff.corners[3].y) * u;
      return { x: topX + (botX - topX) * v, y: topY + (botY - topY) * v };
    };

    for (let r = 0; r < segs; r++) {
      for (let c = 0; c < segs; c++) {
        const u0 = c / segs;
        const v0 = r / segs;
        const u1 = (c + 1) / segs;
        const v1 = (r + 1) / segs;
        const p00 = evalPt(u0, v0);
        const p10 = evalPt(u1, v0);
        const p11 = evalPt(u1, v1);
        const p01 = evalPt(u0, v1);
        pushTri(p00, [u0, v0], p10, [u1, v0], p11, [u1, v1]);
        pushTri(p00, [u0, v0], p11, [u1, v1], p01, [u0, v1]);
      }
    }
    return { positions: new Float32Array(pos), uvs: new Float32Array(uv), count: pos.length / 2 };
  }

  function hashPts(pts) {
    let s = "";
    for (let i = 0; i < pts.length; i++) {
      s += `${(pts[i].x * 1000) | 0},${(pts[i].y * 1000) | 0}|`;
    }
    return s;
  }

  class SVCompositor {
    constructor(canvasEl, opts = {}) {
      this.canvas = canvasEl;
      this.outputW = opts.width || 1280;
      this.outputH = opts.height || 720;
      this.maskW = 512;
      this.maskH = 288;
      this.canvas.width = this.outputW;
      this.canvas.height = this.outputH;

      this.gl = null;
      this.ctx2d = null;
      this.program = null;
      this.uniforms = {};
      this.attribs = {};
      this.posBuf = null;
      this.uvBuf = null;
      this.contentTexMap = new Map(); // key -> WebGLTexture
      this.maskCache = new Map(); // surfaceId -> { key, canvas, ctx, tex }
      this.punchCanvas = document.createElement("canvas");
      this.punchCanvas.width = this.maskW;
      this.punchCanvas.height = this.maskH;
      this.punchCtx = this.punchCanvas.getContext("2d");
      this.punchTex = null;
      this.lastPunchKey = "";
      this.dummyTex = null;

      this.initGL();
    }

    initGL() {
      let gl = null;
      try {
        gl =
          this.canvas.getContext("webgl", { alpha: false, antialias: true, preserveDrawingBuffer: false }) ||
          this.canvas.getContext("experimental-webgl", { alpha: false, antialias: true });
      } catch (_) {
        gl = null;
      }

      if (!gl) {
        this.ctx2d = this.canvas.getContext("2d");
        return;
      }

      const program = createProgram(gl, VERT_SRC, FRAG_SRC);
      if (!program) {
        this.ctx2d = this.canvas.getContext("2d");
        return;
      }

      this.gl = gl;
      this.program = program;
      gl.useProgram(program);

      this.attribs.pos = gl.getAttribLocation(program, "a_pos");
      this.attribs.uv = gl.getAttribLocation(program, "a_uv");

      const uNames = [
        "u_tex", "u_maskTex", "u_punchTex",
        "u_useMask", "u_invertMask", "u_usePunch",
        "u_uvRect", "u_contentOffset", "u_contentScale", "u_contentRot",
        "u_opacity", "u_brightness", "u_contrast", "u_saturation",
        "u_hue", "u_vignette", "u_glow", "u_glitch", "u_flashWhite", "u_time"
      ];
      for (const n of uNames) this.uniforms[n] = gl.getUniformLocation(program, n);

      this.posBuf = gl.createBuffer();
      this.uvBuf = gl.createBuffer();
      this.punchTex = this.createBlankTex(gl, this.maskW, this.maskH);
      this.dummyTex = this.createSolidWhiteTex(gl);

      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.enable(gl.BLEND);
    }

    createBlankTex(gl, w, h) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      return tex;
    }

    createSolidWhiteTex(gl) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(
        gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
        new Uint8Array([255, 255, 255, 255])
      );
      return tex;
    }

    setOutputSize(w, h) {
      const nw = Math.max(320, Math.round(w));
      const nh = Math.max(180, Math.round(h));
      if (this.outputW === nw && this.outputH === nh) return;
      this.outputW = nw;
      this.outputH = nh;
      this.canvas.width = nw;
      this.canvas.height = nh;
    }

    uploadCanvasTex(key, sourceCanvas) {
      const gl = this.gl;
      let tex = this.contentTexMap.get(key);
      if (!tex) {
        tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        this.contentTexMap.set(key, tex);
      } else {
        gl.bindTexture(gl.TEXTURE_2D, tex);
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
      return tex;
    }

    ensureSurfaceMaskTex(surface, eff) {
      const feather = Number(surface.feather || 0);
      const maskKey = `${surface.clipToMask ? 1 : 0}|${feather.toFixed(3)}|${hashPts(eff.maskScreen)}`;
      let entry = this.maskCache.get(surface.id);
      if (!entry) {
        const canvas = document.createElement("canvas");
        canvas.width = this.maskW;
        canvas.height = this.maskH;
        const gl = this.gl;
        entry = {
          key: "",
          canvas,
          ctx: canvas.getContext("2d"),
          tex: gl ? this.createBlankTex(gl, this.maskW, this.maskH) : null
        };
        this.maskCache.set(surface.id, entry);
      }

      if (entry.key !== maskKey) {
        entry.key = maskKey;
        const ctx = entry.ctx;
        ctx.clearRect(0, 0, this.maskW, this.maskH);
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, this.maskW, this.maskH);

        if (eff.maskScreen.length >= 3) {
          ctx.save();
          if (feather > 0.001) {
            const blurPx = Math.max(1, feather * this.maskW * 0.45);
            ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
          }
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          for (let i = 0; i < eff.maskScreen.length; i++) {
            const px = eff.maskScreen[i].x * this.maskW;
            const py = eff.maskScreen[i].y * this.maskH;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        if (this.gl && entry.tex) {
          this.gl.bindTexture(this.gl.TEXTURE_2D, entry.tex);
          this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RGBA, this.gl.RGBA, this.gl.UNSIGNED_BYTE, entry.canvas);
        }
      }

      return entry;
    }

    ensurePunchOutTex(mappingState, aspect) {
      let key = "";
      const fgPolys = [];
      for (const gid of mappingState.groupOrder) {
        if (gid === "background") continue;
        const grp = mappingState.groups[gid];
        if (!grp || !grp.enabled || !grp.visible) continue;
        for (const surf of grp.subSurfaces) {
          if (!surf.enabled || !surf.visible) continue;
          const eff = M().getEffectiveSurfaceGeometry(grp, surf, aspect);
          const poly = surf.clipToMask && eff.maskScreen.length >= 3 ? eff.maskScreen : eff.corners;
          fgPolys.push({ poly, feather: surf.feather || 0 });
          key += `${surf.id}:${(surf.feather || 0).toFixed(3)}:${hashPts(poly)};`;
        }
      }

      if (key !== this.lastPunchKey) {
        this.lastPunchKey = key;
        const ctx = this.punchCtx;
        ctx.clearRect(0, 0, this.maskW, this.maskH);
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, this.maskW, this.maskH);
        ctx.fillStyle = "#ffffff";
        for (const item of fgPolys) {
          if (item.poly.length < 3) continue;
          ctx.save();
          if (item.feather > 0.002) {
            ctx.filter = `blur(${Math.max(1, item.feather * this.maskW * 0.25).toFixed(1)}px)`;
          }
          ctx.beginPath();
          for (let i = 0; i < item.poly.length; i++) {
            const px = item.poly[i].x * this.maskW;
            const py = item.poly[i].y * this.maskH;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        if (this.gl && this.punchTex) {
          this.gl.bindTexture(this.gl.TEXTURE_2D, this.punchTex);
          this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RGBA, this.gl.RGBA, this.gl.UNSIGNED_BYTE, this.punchCanvas);
        }
      }
      return this.punchTex;
    }

    /**
     * Renders one complete synchronized frame of all enabled mapping surfaces.
     * renderOpts: { mappingState, contentPool, tlEval, cueCtx, masterDimmer, isBlackout, forceTestGrid, glitchPulse, tension, waterSafe, actors, faceSpot }
     */
    render(renderOpts) {
      const {
        mappingState,
        contentPool,
        tlEval,
        masterDimmer = 1.0,
        isBlackout = false,
        forceTestGrid = false,
        glitchPulse = 0.0,
        tension = 0.32,
        waterSafe = false,
        actors = [],
        faceSpot = null,
        previewMode = "live"
      } = renderOpts;

      if (!mappingState || !contentPool) return;
      const outW = mappingState.output?.width || 1280;
      const outH = mappingState.output?.height || 720;
      this.setOutputSize(outW, outH);
      const aspect = outW / outH;

      const gl = this.gl;
      if (!gl) {
        this.renderCanvas2DFallback(renderOpts, aspect);
        return;
      }

      gl.viewport(0, 0, this.outputW, this.outputH);
      gl.clearColor(0.0, 0.0, 0.0, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      if (isBlackout || masterDimmer <= 0.004 || previewMode === "blackout") {
        contentPool.beginFrame();
        contentPool.endFrame();
        return;
      }

      const timeSec = tlEval ? tlEval.timeSec : 0;
      const playing = tlEval ? tlEval.playing : false;
      const playbackRate = tlEval ? tlEval.playbackRate : 1.0;

      contentPool.beginFrame();
      gl.useProgram(this.program);

      const punchTex = mappingState.groups?.background?.effects?.punchOutObjects
        ? this.ensurePunchOutTex(mappingState, aspect)
        : this.dummyTex;

      const isGrid = Boolean(forceTestGrid || previewMode === "test_grid");

      // Draw groups in deterministic Z order (background first -> objects on top)
      for (const gid of mappingState.groupOrder) {
        const grp = mappingState.groups[gid];
        if (!grp || !grp.enabled || !grp.visible) continue;

        const grpFx = grp.effects || {};
        const tlFx = tlEval?.groupFx?.[gid] || {
          opacityMul: 1,
          brightnessAdd: 0,
          glitchAdd: 0,
          flashWhite: 0,
          pulseScale: 0
        };
        const grpAlpha = grpFx.opacity * tlFx.opacityMul * masterDimmer;
        if (grpAlpha <= 0.004 && !isGrid) continue;

        const resW = grp.resolution?.w || 640;
        const resH = grp.resolution?.h || 480;
        const baseOpts = {
          groupId: gid,
          fitMode: grp.content?.fitMode || "contain",
          tension,
          waterSafe,
          actors,
          faceSpot,
          playing,
          playbackRate: playbackRate * (grpFx.speed || 1),
          color: grp.color,
          label: grp.shortLabel
        };

        // Render group's shared visual content ONCE per frame (zero duplicate work across Right Object's 3 faces!)
        let groupCanvas = null;
        let groupTex = null;
        const getGroupTex = () => {
          if (groupTex) return groupTex;
          if (isGrid) {
            groupCanvas = contentPool.renderLayerContent(
              `grid_${gid}`, resW, resH, "test_grid", timeSec, { ...baseOpts, cols: 8, rows: 8 }
            );
          } else if (grp.content?.mode === "override") {
            groupCanvas = contentPool.renderLayerContent(
              `grp_${gid}`, resW, resH, grp.content.contentId, timeSec * (grpFx.speed || 1), baseOpts
            );
          } else {
            const activeClips = tlEval?.activeClipsByGroup?.[gid] || [];
            groupCanvas = contentPool.renderClipStack(
              `grp_${gid}`, resW, resH, activeClips, grp.content?.contentId, timeSec * (grpFx.speed || 1), baseOpts
            );
          }
          groupTex = this.uploadCanvasTex(`grp_${gid}`, groupCanvas);
          return groupTex;
        };

        // Blend mode
        if (grpFx.blendMode === "add" || grpFx.blendMode === "screen") {
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        } else {
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        }

        const fit = grp.content?.fit || { scale: 1, x: 0, y: 0, rotation: 0 };

        for (const surf of grp.subSurfaces) {
          if (!surf.enabled || !surf.visible) continue;
          const eff = M().getEffectiveSurfaceGeometry(grp, surf, aspect);

          // Per-surface independent content override (or inherit group composition)
          let tex = null;
          if (isGrid) {
            const gridCols = surf.geometryType === "mesh" ? surf.mesh.cols : 6;
            const gridRows = surf.geometryType === "mesh" ? surf.mesh.rows : 4;
            const gc = contentPool.renderLayerContent(
              `grid_s_${surf.id}`, resW, resH, "test_grid", timeSec,
              { ...baseOpts, label: `${grp.shortLabel} · ${surf.label}`, cols: gridCols, rows: gridRows }
            );
            tex = this.uploadCanvasTex(`surf_${surf.id}`, gc);
          } else if (surf.contentOverride && surf.contentOverride !== "inherit") {
            const sc = contentPool.renderLayerContent(
              `surf_${surf.id}`, resW, resH, surf.contentOverride, timeSec * (grpFx.speed || 1),
              { ...baseOpts, label: surf.label }
            );
            tex = this.uploadCanvasTex(`surf_${surf.id}`, sc);
          } else {
            tex = getGroupTex();
          }

          const geo = buildSurfaceGeometryTriangles(surf, eff);
          if (geo.count < 3) continue;

          gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
          gl.bufferData(gl.ARRAY_BUFFER, geo.positions, gl.DYNAMIC_DRAW);
          gl.enableVertexAttribArray(this.attribs.pos);
          gl.vertexAttribPointer(this.attribs.pos, 2, gl.FLOAT, false, 0, 0);

          gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf);
          gl.bufferData(gl.ARRAY_BUFFER, geo.uvs, gl.DYNAMIC_DRAW);
          gl.enableVertexAttribArray(this.attribs.uv);
          gl.vertexAttribPointer(this.attribs.uv, 2, gl.FLOAT, false, 0, 0);

          const maskEntry = surf.clipToMask ? this.ensureSurfaceMaskTex(surf, eff) : null;

          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.uniform1i(this.uniforms.u_tex, 0);

          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, maskEntry ? maskEntry.tex : this.dummyTex);
          gl.uniform1i(this.uniforms.u_maskTex, 1);

          const usePunch = gid === "background" && Boolean(grpFx.punchOutObjects) && !isGrid;
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, usePunch ? punchTex : this.dummyTex);
          gl.uniform1i(this.uniforms.u_punchTex, 2);

          gl.uniform1f(this.uniforms.u_useMask, maskEntry ? 1.0 : 0.0);
          gl.uniform1f(this.uniforms.u_invertMask, surf.invertMask ? 1.0 : 0.0);
          gl.uniform1f(this.uniforms.u_usePunch, usePunch ? 1.0 : 0.0);

          const uvr =
            isGrid || grp.uvLayout !== "continuous" || (surf.contentOverride && surf.contentOverride !== "inherit")
              ? { x: 0, y: 0, w: 1, h: 1 }
              : surf.uvRect || { x: 0, y: 0, w: 1, h: 1 };
          gl.uniform4f(this.uniforms.u_uvRect, uvr.x, uvr.y, uvr.w, uvr.h);
          gl.uniform2f(this.uniforms.u_contentOffset, fit.x || 0, fit.y || 0);
          const scX = (fit.scaleX ?? fit.scale ?? 1) + (tlFx.pulseScale || 0);
          const scY = (fit.scaleY ?? fit.scale ?? 1) + (tlFx.pulseScale || 0);
          gl.uniform2f(this.uniforms.u_contentScale, scX, scY);
          gl.uniform1f(this.uniforms.u_contentRot, fit.rotation || 0);

          const surfAlpha = isGrid ? 1.0 : grpAlpha * (surf.opacity ?? 1);
          const surfBright = isGrid ? 1.0 : (grpFx.brightness ?? 1) * (surf.brightness ?? 1) + (tlFx.brightnessAdd || 0);
          const surfGlitch = isGrid ? 0.0 : Math.min(1.0, (grpFx.glitch || 0) + (tlFx.glitchAdd || 0) + (glitchPulse || 0));

          gl.uniform1f(this.uniforms.u_opacity, surfAlpha);
          gl.uniform1f(this.uniforms.u_brightness, surfBright);
          gl.uniform1f(this.uniforms.u_contrast, isGrid ? 1.0 : (grpFx.contrast ?? 1));
          gl.uniform1f(this.uniforms.u_saturation, isGrid ? 1.0 : (grpFx.saturation ?? 1));
          gl.uniform1f(this.uniforms.u_hue, isGrid ? 0.0 : (grpFx.hue ?? 0));
          gl.uniform1f(this.uniforms.u_vignette, isGrid ? 0.0 : (grpFx.vignette ?? 0));
          gl.uniform1f(this.uniforms.u_glow, isGrid ? 0.0 : (grpFx.glow ?? 0));
          gl.uniform1f(this.uniforms.u_glitch, surfGlitch);
          gl.uniform1f(this.uniforms.u_flashWhite, isGrid ? 0.0 : (tlFx.flashWhite || 0));
          gl.uniform1f(this.uniforms.u_time, timeSec);

          gl.drawArrays(gl.TRIANGLES, 0, geo.count);
        }
      }

      contentPool.endFrame();
    }

    renderCanvas2DFallback(renderOpts, aspect) {
      const ctx = this.ctx2d;
      if (!ctx) return;
      const { mappingState, contentPool, tlEval, masterDimmer = 1, isBlackout = false } = renderOpts;
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, this.outputW, this.outputH);
      if (isBlackout || masterDimmer <= 0.004) return;
      const timeSec = tlEval ? tlEval.timeSec : 0;
      contentPool.beginFrame();

      for (const gid of mappingState.groupOrder) {
        const grp = mappingState.groups[gid];
        if (!grp || !grp.enabled || !grp.visible) continue;
        const activeClips = tlEval?.activeClipsByGroup?.[gid] || [];
        const src = contentPool.renderClipStack(
          `fb_${gid}`, grp.resolution?.w || 512, grp.resolution?.h || 512,
          activeClips, grp.content?.contentId, timeSec, { groupId: gid, tension: renderOpts.tension }
        );
        for (const surf of grp.subSurfaces) {
          if (!surf.enabled || !surf.visible) continue;
          const eff = M().getEffectiveSurfaceGeometry(grp, surf, aspect);
          const poly = eff.maskScreen.length >= 3 ? eff.maskScreen : eff.corners;
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          for (const p of poly) {
            minX = Math.min(minX, p.x * this.outputW);
            maxX = Math.max(maxX, p.x * this.outputW);
            minY = Math.min(minY, p.y * this.outputH);
            maxY = Math.max(maxY, p.y * this.outputH);
          }
          ctx.save();
          ctx.globalAlpha = (grp.effects?.opacity ?? 1) * (surf.opacity ?? 1) * masterDimmer;
          ctx.beginPath();
          poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x * this.outputW, p.y * this.outputH) : ctx.lineTo(p.x * this.outputW, p.y * this.outputH)));
          ctx.closePath();
          ctx.clip();
          ctx.drawImage(src, minX, minY, Math.max(4, maxX - minX), Math.max(4, maxY - minY));
          ctx.restore();
        }
      }
      contentPool.endFrame();
    }

    dispose() {
      const gl = this.gl;
      if (gl) {
        for (const tex of this.contentTexMap.values()) gl.deleteTexture(tex);
        for (const m of this.maskCache.values()) {
          if (m.tex) gl.deleteTexture(m.tex);
        }
        if (this.punchTex) gl.deleteTexture(this.punchTex);
        if (this.dummyTex) gl.deleteTexture(this.dummyTex);
        if (this.posBuf) gl.deleteBuffer(this.posBuf);
        if (this.uvBuf) gl.deleteBuffer(this.uvBuf);
        if (this.program) gl.deleteProgram(this.program);
      }
      this.contentTexMap.clear();
      this.maskCache.clear();
    }
  }

  global.SV_COMPOSITOR = {
    SVCompositor,
    buildSurfaceGeometryTriangles
  };
})(window);
