/* ============================================================
   HORIZON 3D — app.js (plain JavaScript, no frameworks)
   - WebGL ray-marched black hole with scroll dive
   - Silver / Orange theme engine (shader + CSS update live)
   - Route flow diagram, agent ticker, thread field
   - USD pricing with Standard / Bundle toggle
   - Contact form (opens a pre-filled email; no backend needed)
   ============================================================ */

(function () {
  "use strict";

  /* ---------- Helpers ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const clampMap = (val, inMin, inMax, outMin, outMax) =>
    outMin + (outMax - outMin) * clamp01((val - inMin) / (inMax - inMin));
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const isMobileQuery = window.matchMedia("(max-width: 767px)");

  // Exchange rate used to show USD prices (PKR per 1 USD). Update when needed.
  const PKR_PER_USD = 280;

  /* ---------- Theme palettes (shader colours) ---------- */
  const SHADER_COLORS = {
    silver: { ember: "#BFC0C2", ice: "#E6E6E6", hot: "#FFFFFF", void: "#000000" },
    orange: { ember: "#FF6A1F", ice: "#FFB380", hot: "#FFF4E6", void: "#050302" },
  };

  function hexToVec(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  let currentTheme = "silver";
  let blackHole = null;
  let threadField = null;

  /* ============================================================
     1. WEBGL BLACK HOLE
     ============================================================ */
  const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";

  const FRAG = `precision highp float;
uniform vec2  uRes;
uniform float uTime;
uniform float uProgress;
uniform vec2  uPointer;
uniform float uSteps;
uniform vec3  uEmber;
uniform vec3  uIce;
uniform vec3  uHot;
uniform float uStars;
uniform vec3  uVoid;
uniform float uIntro;

#define MAX_STEPS 170
#define RIN 2.6
#define ROUT 13.0

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), u.x),
             mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++){ v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}

vec3 sky(vec3 d){
  vec3 col = vec3(0.0);
  vec3 g = d * 140.0;
  vec3 id = floor(g);
  vec3 f = fract(g) - 0.5;
  float h = hash3(id);
  if (h > 0.97){
    float s = length(f - (vec3(hash3(id + 1.3), hash3(id + 2.7), hash3(id + 5.1)) - 0.5) * 0.6);
    col += vec3(1.0) * smoothstep(0.09, 0.0, s) * (h - 0.97) * 30.0;
  }
  return col * uStars;
}

float profile(float r){
  return smoothstep(RIN, RIN + 0.5, r) * (1.0 - smoothstep(4.0, ROUT, r));
}

vec3 lavaRamp(float T){
  vec3 c = mix(vec3(0.008), uEmber * vec3(0.22), smoothstep(0.0, 0.25, T));
  c = mix(c, uEmber, smoothstep(0.2, 0.55, T));
  c = mix(c, mix(uEmber, uHot, 0.55) * vec3(0.85) + vec3(0.1), smoothstep(0.5, 0.8, T));
  c = mix(c, uHot, smoothstep(0.78, 1.0, T));
  return c;
}

vec4 diskField(float swirl, float r){
  vec2 q = vec2(swirl * 2.2, r * 1.7);
  vec2 w = vec2(fbm(q + vec2(0.0, uTime * 0.05)), fbm(q + vec2(5.2, 1.3) - uTime * 0.04));
  float n = fbm(q * 1.3 + 2.6 * w);
  float ridge = 1.0 - abs(2.0 * fbm(q * 2.4 + 1.7 * w + 9.0) - 1.0);
  float sp = noise(vec2(swirl * 44.0, r * 30.0)) * noise(vec2(swirl * 21.0 + 5.0, r * 57.0));
  return vec4(n, ridge, sp, 0.0);
}

vec3 diskColor(vec3 hit, vec3 rayDir, float r, out float alpha){
  float ang = atan(hit.z, hit.x);
  float omega = 1.6 / pow(r, 1.5);
  float spin = uTime * omega;
  float tw = (ang + 3.14159265) / 6.2831853;
  vec4 fA = diskField(ang + spin, r);
  vec4 fB = diskField(ang - 6.2831853 + spin, r);
  vec4 f = mix(fA, fB, smoothstep(0.88, 1.0, tw));
  float n = f.x;
  float veins = pow(f.y, 4.0);
  float crust = smoothstep(0.42, 0.66, n);
  float t = clamp((r - RIN) / (ROUT - RIN), 0.0, 1.0);
  float heat = pow(1.0 - t, 1.8);
  float T = clamp(0.18 + 0.55 * heat + 0.55 * veins * (1.0 - 0.6 * crust) - 0.35 * crust * (1.0 - heat), 0.0, 1.0);
  float sparkle = pow(f.z, 5.0) * 22.0;

  vec3 tangent = normalize(vec3(-hit.z, 0.0, hit.x));
  float v = sqrt(0.5 / r);
  float approach = dot(tangent, -rayDir) * v;
  float beam = pow(clamp(1.0 + approach * 1.2, 0.35, 2.1), 2.6);

  float dens = profile(r) * (0.42 + 0.95 * veins + 0.4 * (1.0 - crust)) + profile(r) * sparkle * 0.4;
  vec3 base = lavaRamp(T);
  base = mix(base, uIce, smoothstep(0.08, 0.35, approach) * 0.18 * (1.0 - crust));
  base += uHot * sparkle * 0.12;

  alpha = clamp(dens * (0.5 + heat), 0.0, 1.0);
  return base * dens * beam * (0.9 + 2.4 * heat);
}

void main(){
  float fitS = uRes.x > uRes.y ? min(uRes.y, uRes.x * 0.62) : uRes.x * 1.15;
  vec2 centerShift = uRes.x > uRes.y ? vec2(0.0) : vec2(0.0, -0.05 * uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes - centerShift) / fitS;

  float p = clamp(uProgress, 0.0, 1.0);
  float e = p * p * (3.0 - 2.0 * p);
  float dist = exp(mix(log(20.0), log(1.25), p));
  float ie = 1.0 - pow(1.0 - clamp(uIntro, 0.0, 1.0), 3.0);
  dist *= mix(2.8, 1.0, ie);
  float elev = mix(0.13, 0.04, p) + uPointer.y * 0.035 * (1.0 - e) + (1.0 - ie) * 0.12;
  float az   = uPointer.x * 0.1 * (1.0 - e) + uTime * 0.01;
  vec3 ro = dist * vec3(cos(elev) * sin(az), sin(elev), cos(elev) * cos(az));
  vec3 fw = normalize(-ro);
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  float fov = mix(1.25, 2.0, p);
  float roll = mix(-0.05, 0.3, e);
  mat2 R = mat2(cos(roll), -sin(roll), sin(roll), cos(roll));
  vec2 uvr = R * uv;
  vec3 rd = normalize(fw * fov + rt * uvr.x + up * uvr.y);

  vec3 pos = ro;
  vec3 vel = rd;
  vec3 h = cross(pos, vel);
  float h2 = dot(h, h);

  vec3 col = vec3(0.0);
  vec3 glow = vec3(0.0);
  float trans = 1.0;
  bool captured = false;
  float minR = 1e3;

  for (int i = 0; i < MAX_STEPS; i++){
    if (float(i) >= uSteps) break;
    float r2 = dot(pos, pos);
    float r = sqrt(r2);
    minR = min(minR, r);
    if (r < 1.0){ captured = true; break; }
    if (r > 48.0) break;
    float dt = clamp(0.085 * r, 0.03, 1.8);
    vec3 acc = -1.5 * h2 * pos / (r2 * r2 * r);
    vel += acc * dt;
    vec3 np = pos + vel * dt;
    float rr = length(pos.xz);
    float haze = exp(-abs(pos.y) * 2.2) * profile(rr) * pow(max(0.0, 1.0 - (rr - RIN) / (ROUT - RIN)), 1.6);
    glow += uEmber * haze * dt * 0.03 * trans;
    if (pos.y * np.y < 0.0){
      float k = pos.y / (pos.y - np.y);
      vec3 hit = mix(pos, np, k);
      float hr = length(hit.xz);
      if (hr > RIN && hr < ROUT){
        float a;
        vec3 c = diskColor(hit, normalize(vel), hr, a);
        col += c * trans;
        trans *= 1.0 - a * 0.9;
        if (trans < 0.02) break;
      }
    }
    pos = np;
  }

  if (!captured) col += sky(normalize(vel)) * trans;
  col += glow;

  float ring = exp(-pow((minR - 1.52) * 9.0, 2.0)) + 0.35 * exp(-pow((minR - 1.6) * 2.5, 2.0));
  col += uHot * ring * 0.7 * (captured ? 0.0 : 1.0);
  float halo = exp(-max(minR - 1.5, 0.0) * 0.42);
  col += uEmber * vec3(1.0) * halo * 0.07 * (captured ? 0.0 : 1.0);

  float dark = smoothstep(0.82, 0.98, p);
  col *= 1.0 - dark;

  col *= smoothstep(0.0, 0.4, uIntro);
  col = 1.0 - exp(-col * 1.1);
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, 1.2);
  col = pow(max(col, 0.0), vec3(1.05));
  col += uVoid * (1.0 - l) * (1.0 - dark);
  col = mix(col, uVoid, dark);
  col += (hash(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5) * 0.016;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

  function showBhFallback() {
    const fb = $("#bhFallback");
    if (!fb) return;
    fb.innerHTML = '<div class="fb-disk"></div><div class="fb-core"></div>';
    fb.hidden = false;
    const cv = $("#bhCanvas");
    if (cv) cv.hidden = true;
  }

  function initBlackHole() {
    const canvas = $("#bhCanvas");
    const wrap = $("#bhWrap");
    if (!canvas || !wrap) return null;

    const gl = canvas.getContext("webgl", {
      antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "high-performance",
    });
    if (!gl) { showBhFallback(); return null; }

    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("[HorizonBH] shader:", gl.getShaderInfoLog(s));
      return s;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { showBhFallback(); return null; }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const U = (n) => gl.getUniformLocation(prog, n);
    const uRes = U("uRes"), uTime = U("uTime"), uProgress = U("uProgress"), uPointer = U("uPointer");
    const uIntro = U("uIntro"), uSteps = U("uSteps"), uEmber = U("uEmber"), uIce = U("uIce");
    const uHot = U("uHot"), uStars = U("uStars"), uVoid = U("uVoid");

    gl.uniform1f(uStars, 1);
    gl.uniform1f(uSteps, 130);

    // Quality: lighter on small screens for speed
    const small = window.innerWidth < 810;
    const scale = small ? 0.5 : 0.65;
    const steps = small ? 90 : 130;
    gl.uniform1f(uSteps, steps);

    const state = { time: 3.0, prog: 0, pointer: [0, 0], pointerT: [0, 0], visible: true, raf: 0, last: 0, introStart: 0, introDur: 1.4 };

    function setColors(themeName) {
      const c = SHADER_COLORS[themeName] || SHADER_COLORS.silver;
      const e = hexToVec(c.ember), i = hexToVec(c.ice), h = hexToVec(c.hot), v = hexToVec(c.void);
      gl.uniform3f(uEmber, e[0], e[1], e[2]);
      gl.uniform3f(uIce, i[0], i[1], i[2]);
      gl.uniform3f(uHot, h[0], h[1], h[2]);
      gl.uniform3f(uVoid, v[0], v[1], v[2]);
      requestDraw();
    }

    const targetProgress = () => {
      const len = (DIVE_VH_CURRENT / 100) * window.innerHeight;
      return clamp01(window.scrollY / Math.max(1, len));
    };

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = wrap.clientWidth || window.innerWidth;
      const ch = wrap.clientHeight || window.innerHeight;
      const w = Math.max(2, Math.round(cw * dpr * scale));
      const h = Math.max(2, Math.round(ch * dpr * scale));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
    }

    function draw(p, time, intro) {
      gl.uniform1f(uTime, time);
      gl.uniform1f(uProgress, prefersReduced.matches ? 0 : p);
      gl.uniform1f(uIntro, intro);
      gl.uniform2f(uPointer, state.pointer[0], state.pointer[1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function frame(now) {
      state.raf = 0;
      if (!state.visible || document.visibilityState !== "visible") return;
      const dt = state.last ? Math.min(0.05, (now - state.last) / 1000) : 0.016;
      state.last = now;
      const target = targetProgress();
      state.prog += (target - state.prog) * 0.2;
      state.pointer[0] += (state.pointerT[0] - state.pointer[0]) * 0.05;
      state.pointer[1] += (state.pointerT[1] - state.pointer[1]) * 0.05;
      if (!prefersReduced.matches) state.time += dt;
      if (!state.introStart) state.introStart = now - state.introDur * 480;
      const introT = (now - state.introStart) / 1000;
      const intro = prefersReduced.matches ? 1 : Math.min(1, introT / state.introDur);

      // Fully dived: stop redrawing (saves battery)
      if (state.prog > 0.985 && target > 0.985 && state.lastDrawn > 0.985) {
        state.raf = requestAnimationFrame(frame);
        return;
      }
      resize();
      draw(state.prog, state.time, intro);
      state.lastDrawn = state.prog;
      state.raf = requestAnimationFrame(frame);
    }

    function requestDraw() {
      if (!state.raf && state.visible) {
        state.last = 0;
        state.raf = requestAnimationFrame(frame);
      }
    }

    state.lastDrawn = -1;
    if (prefersReduced.matches) {
      resize();
      draw(0, 3.0, 1);
    }

    // Pointer tilt (desktop only)
    if (!prefersReduced.matches && window.matchMedia("(pointer: fine)").matches) {
      window.addEventListener("pointermove", (ev) => {
        state.pointerT = [(ev.clientX / window.innerWidth) * 2 - 1, -((ev.clientY / window.innerHeight) * 2 - 1)];
      }, { passive: true });
    }

    // Pause when off-screen
    const io = new IntersectionObserver((entries) => {
      state.visible = entries[0] ? entries[0].isIntersecting : true;
      if (state.visible) requestDraw();
    });
    io.observe(wrap);

    const ro = new ResizeObserver(() => { resize(); requestDraw(); });
    ro.observe(wrap);

    document.addEventListener("visibilitychange", requestDraw);
    window.addEventListener("scroll", requestDraw, { passive: true });

    canvas.addEventListener("webglcontextlost", (ev) => {
      ev.preventDefault();
      showBhFallback();
    });

    resize();
    setColors(currentTheme);
    if (!prefersReduced.matches) requestDraw();

    return { setColors, requestDraw };
  }

  /* ============================================================
     2. DIVE / HERO CHOREOGRAPHY
     ============================================================ */
  let DIVE_VH_CURRENT = 220;

  function setupHero() {
    const hero = $(".hero");
    const content = $("#heroContent");
    const reveal = $("#horizonReveal");
    const cue = $("#scrollCue");
    const gauge = $("#diveGauge");
    const marker = $("#dgMarker");
    const readout = $("#dgValue");
    const ticks = $("#dgTicks");
    const titleL = $(".hero-title-left");
    const titleR = $(".hero-title-right");

    // Build gauge ticks
    for (let i = 0; i <= 60; i++) {
      const t = document.createElement("i");
      t.style.width = (i % 10 === 0 ? 14 : i % 5 === 0 ? 9 : 5) + "px";
      ticks.appendChild(t);
    }

    const apply = () => {
      const p = clamp01(window.scrollY / Math.max(1, (DIVE_VH_CURRENT / 100) * window.innerHeight));

      content.style.opacity = clampMap(p, 0, 0.3, 1, 0);
      content.style.transform = `scale(${clampMap(p, 0, 0.35, 1, 0.86)})`;
      content.style.filter = p > 0.01 ? `blur(${clampMap(p, 0, 0.3, 0, 10)}px)` : "none";
      content.style.pointerEvents = p > 0.25 ? "none" : "auto";

      if (titleL) titleL.style.transform = `scale(${clampMap(p, 0, 0.3, 1, 1.32)}, ${clampMap(p, 0, 0.3, 1, 0.72)})`;
      if (titleR) titleR.style.transform = `scale(${clampMap(p, 0, 0.3, 1, 1.32)}, ${clampMap(p, 0, 0.3, 1, 0.72)})`;

      const rOp = clampMap(p, 0.78, 0.96, 0, 1);
      reveal.style.opacity = rOp;
      reveal.style.transform = `scale(${clampMap(p, 0.78, 1.0, 0.62, 1)})`;
      reveal.style.filter = rOp < 0.99 ? `blur(${clampMap(p, 0.78, 0.96, 12, 0)}px)` : "none";
      reveal.classList.toggle("on", p > 0.88);

      cue.style.opacity = clampMap(p, 0, 0.07, 1, 0);
      cue.style.pointerEvents = p > 0.05 ? "none" : "auto";

      // Dive gauge: r = 20 rs -> 1 rs
      const fade = clampMap(p, 0.9, 0.99, 1, 0);
      gauge.style.opacity = fade;
      const topPct = prefersReduced.matches ? 8 : 8 + p * 84;
      marker.style.top = topPct + "%";
      readout.innerHTML = `r = ${Math.exp(Math.log(20) + (0 - Math.log(20)) * p).toFixed(2)} r<sub>s</sub>`;
    };

    const setHeight = () => {
      DIVE_VH_CURRENT = isMobileQuery.matches ? 95 : 220;
      hero.style.height = (100 + DIVE_VH_CURRENT) + "vh";
      apply();
    };

    setHeight();
    isMobileQuery.addEventListener("change", setHeight);
    window.addEventListener("resize", apply, { passive: true });
    window.addEventListener("scroll", apply, { passive: true });

    cue.addEventListener("click", () => {
      window.scrollBy({ top: window.innerHeight * 1.15, behavior: prefersReduced.matches ? "auto" : "smooth" });
    });
  }

  /* ============================================================
     3. NAVBAR (hide on scroll down, show on scroll up) + THEME
     ============================================================ */
  function setupNav() {
    const nav = $("#nav");
    let last = window.scrollY, travel = 0, ticking = false, lastH = window.innerHeight;
    const HIDE_AFTER = 70;   // px of deliberate downward scroll before hiding
    const SHOW_AFTER = 40;   // px of deliberate upward scroll before showing

    const check = () => {
      ticking = false;
      const y = window.scrollY;
      nav.classList.toggle("scrolled", y > 40);
      const heroEnd = ($(".hero") ? $(".hero").offsetHeight - window.innerHeight : 0);
      const d = y - last;
      last = y;

      // Browser toolbar showing/hiding on phones changes the viewport height: ignore that jitter
      if (window.innerHeight !== lastH) { lastH = window.innerHeight; travel = 0; return; }

      // Inside the home/hero section, or menu open: banner always visible
      if (y < Math.max(24, heroEnd) || !$("#mobileMenu").hidden) { travel = 0; nav.classList.remove("is-hidden"); return; }

      if (Math.abs(d) < 2) return;               // ignore tiny jitter, do nothing while idle
      if ((d > 0) !== (travel > 0)) travel = 0;  // direction changed: restart the count
      travel += d;
      if (travel > HIDE_AFTER) nav.classList.add("is-hidden");
      else if (travel < -SHOW_AFTER) nav.classList.remove("is-hidden");
    };
    window.addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(check); } }, { passive: true });
    nav.addEventListener("focusin", () => nav.classList.remove("is-hidden"));

    // Mobile menu
    const menuBtn = $("#menuBtn"), mobileMenu = $("#mobileMenu"), menuIcon = $("#menuIcon");
    menuBtn.addEventListener("click", () => {
      const open = mobileMenu.hidden;
      mobileMenu.hidden = !open;
      menuBtn.setAttribute("aria-expanded", String(open));
      menuIcon.setAttribute("d", open ? "M18 6L6 18M6 6l12 12" : "M4 7h16M4 12h16M4 17h16");
    });
    $$("a", mobileMenu).forEach((a) => a.addEventListener("click", () => {
      mobileMenu.hidden = true;
      menuBtn.setAttribute("aria-expanded", "false");
      menuIcon.setAttribute("d", "M4 7h16M4 12h16M4 17h16");
    }));

    // Theme toggle
    const themeBtn = $("#themeBtn");
    themeBtn.addEventListener("click", () => setTheme(currentTheme === "silver" ? "orange" : "silver"));
    setTheme(currentTheme, true);
  }

  const ICON_MOON = '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>';
  const ICON_SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>';

  function setTheme(name, initial) {
    currentTheme = name;
    if (name === "orange") document.documentElement.setAttribute("data-theme", "orange");
    else document.documentElement.setAttribute("data-theme", "silver");

    const btn = $("#themeBtn");
    const icon = $("#themeIcon");
    const isSilver = name === "silver";
    icon.innerHTML = isSilver ? ICON_MOON : ICON_SUN;
    btn.setAttribute("aria-label", isSilver ? "Switch to orange mode" : "Switch to silver mode");
    btn.title = isSilver ? "Orange mode" : "Silver mode";

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", isSilver ? "#080809" : "#0d0a08");

    if (blackHole) blackHole.setColors(name);
    if (threadField) threadField.setColor(getComputedStyle(document.documentElement).getPropertyValue("--accent").trim());
    if (!initial && threadField) threadField.redraw();
  }

  /* ============================================================
     4. AGENT TICKER (typewriter)
     ============================================================ */
  function setupAgentTicker() {
    const el = $("#agentText");
    const msgs = [
      "Accepting New Projects for 2026",
      "Claude AI-assisted architecture & code audit",
      "Crafting responsive business websites",
      "Optimizing WebGL & Core Web Vitals",
      "Deploying Classic Garden & Pharmacy builds",
    ];
    if (prefersReduced.matches) { el.textContent = msgs[0]; return; }
    let i = 0;
    const type = () => {
      const msg = msgs[i % msgs.length];
      let k = 0;
      el.textContent = "";
      const id = setInterval(() => {
        k++;
        el.textContent = msg.slice(0, k);
        if (k >= msg.length) clearInterval(id);
      }, 26);
      setTimeout(() => { i++; type(); }, 3800 + msg.length * 26);
    };
    type();
  }

  /* ============================================================
     5. ROUTE FLOW DIAGRAM
     ============================================================ */
  function setupRouteFlow() {
    const VW = 560, VH = 440, CORE = { x: 262, y: 220 };
    const SOURCES = ["Client Brief", "Figma UI", "GitHub"];
    const AGENTS = [
      { name: "Architecture", skills: "HTML5 · CSS · JavaScript · WebGL" },
      { name: "UI/UX Design", skills: "typography · motion · layout" },
      { name: "AI Workflow", skills: "Claude · optimization · audit" },
      { name: "Performance", skills: "Core Web Vitals · SEO · speed" },
      { name: "Deployment", skills: "CI/CD · security · care" },
    ];
    const LABELS = [
      "Classic Garden Responsive Grid",
      "Ahmed Pharmacy Accessibility Audit",
      "Custom WebGL Hero Shader",
      "Claude Codebase Refactor",
      "Landing Page Conversion Flow",
      "Lighthouse 100 Performance Pass",
    ];
    const T_IN = 1100, T_SCORE = 400, T_OUT = 900;

    const srcPos = (i) => [58, 110 + (i * 220) / (SOURCES.length - 1)];
    const agPos = (i) => [448, 48 + (i * 344) / (AGENTS.length - 1)];
    const bez = (p, t) => {
      const u = 1 - t;
      return [
        u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0],
        u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1],
      ];
    };
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    const srcCurve = (i) => { const [x, y] = srcPos(i); return [[x + 54, y], [x + 140, y], [CORE.x - 105, CORE.y], [CORE.x - 28, CORE.y]]; };
    const agCurve = (i) => { const [x, y] = agPos(i); return [[CORE.x + 28, CORE.y], [CORE.x + 105, CORE.y], [x - 115, y], [x - 6, y]]; };
    const d = (c) => `M${c[0][0]},${c[0][1]} C${c[1][0]},${c[1][1]} ${c[2][0]},${c[2][1]} ${c[3][0]},${c[3][1]}`;
    const SVGNS = "http://www.w3.org/2000/svg";

    const pathsG = $("#routePaths"), dotsG = $("#routeDots"), nodes = $("#routeNodes");
    const agentPathEls = [];

    SOURCES.forEach((_, i) => {
      const p = document.createElementNS(SVGNS, "path");
      p.setAttribute("d", d(srcCurve(i)));
      pathsG.appendChild(p);
    });
    AGENTS.forEach((_, i) => {
      const p = document.createElementNS(SVGNS, "path");
      p.setAttribute("d", d(agCurve(i)));
      pathsG.appendChild(p);
      agentPathEls.push(p);
    });

    const pct = (v, total) => (v / total) * 100 + "%";
    const srcEls = SOURCES.map((name, i) => {
      const [x, y] = srcPos(i);
      const el = document.createElement("div");
      el.className = "route-node src";
      el.style.left = pct(x - 48, VW);
      el.style.top = pct(y - 16, VH);
      el.innerHTML = `<span class="nm">${name}</span>`;
      el.setAttribute("role", "button");
      el.setAttribute("tabindex", "0");
      el.setAttribute("aria-label", `Dispatch ${name}`);
      const fire = () => { for (let m = 0; m < 3; m++) setTimeout(() => spawn(i), m * 150); };
      el.addEventListener("click", fire);
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fire(); } });
      nodes.appendChild(el);
      return el;
    });

    const agentEls = AGENTS.map((a, i) => {
      const [x, y] = agPos(i);
      const el = document.createElement("div");
      el.className = "route-node";
      el.style.left = pct(x, VW);
      el.style.top = pct(y - 20, VH);
      el.style.width = "106px";
      el.innerHTML = `<span class="nm">${a.name}</span><span class="bar"><i style="width:25%"></i></span>`;
      el.title = `${a.name} · ${a.skills}`;
      el.addEventListener("pointerenter", () => agentPathEls[i].classList.add("lit"));
      el.addEventListener("pointerleave", () => agentPathEls[i].classList.remove("lit"));
      nodes.appendChild(el);
      return el;
    });

    const load = AGENTS.map((_, i) => 0.25 + 0.1 * (i % 3));
    const tasks = [];
    let id = 0, builds = 1420, lastNow = 0, nextSpawn = 0;
    const countEl = $("#buildCount"), logEl = $("#routeLog");
    let animating = false;
    let routeInView = true;

    function spawn(src) {
      const s = src ?? Math.floor(Math.random() * SOURCES.length);
      let best = 0, bestScore = -1;
      for (let i = 0; i < AGENTS.length; i++) {
        const sc = (1 - load[i]) * 0.8 + Math.random() * 0.35;
        if (sc > bestScore) { bestScore = sc; best = i; }
      }
      const dot = document.createElementNS(SVGNS, "circle");
      dot.setAttribute("r", "2.5");
      dotsG.appendChild(dot);
      tasks.push({ id: id++, label: LABELS[id % LABELS.length], src: s, agent: best, born: performance.now(), latency: 14 + Math.round(Math.random() * 28), dot });
      if (!animating) { animating = true; requestAnimationFrame(loop); }
    }

    function loop(t) {
      const dt = Math.min(64, t - (lastNow || t));
      lastNow = t;
      if (!prefersReduced.matches && routeInView && t > nextSpawn && document.visibilityState === "visible") {
        spawn();
        nextSpawn = t + 1450 + Math.random() * 800;
      }
      for (let k = tasks.length - 1; k >= 0; k--) {
        const item = tasks[k];
        const age = t - item.born;
        if (age > T_IN + T_SCORE + T_OUT) {
          load[item.agent] = Math.min(0.95, load[item.agent] + 0.18);
          const bar = agentEls[item.agent].querySelector(".bar i");
          bar.style.width = Math.round(load[item.agent] * 100) + "%";
          builds += 1;
          countEl.textContent = builds.toLocaleString("en-US") + " BUILDS ROUTED";
          logEl.textContent = `${item.label}  →  ${AGENTS[item.agent].name}  ·  ${item.latency} ms`;
          item.dot.remove();
          tasks.splice(k, 1);
          continue;
        }
        let p;
        if (age < T_IN) p = bez(srcCurve(item.src), ease(age / T_IN));
        else if (age < T_IN + T_SCORE) p = [CORE.x, CORE.y];
        else p = bez(agCurve(item.agent), ease((age - T_IN - T_SCORE) / T_OUT));
        const hidden = age >= T_IN && age < T_IN + T_SCORE;
        item.dot.setAttribute("cx", p[0]);
        item.dot.setAttribute("cy", p[1]);
        item.dot.setAttribute("opacity", hidden ? 0 : 1);
        const out = age >= T_IN + T_SCORE;
        item.dot.setAttribute("fill", out ? "var(--accent)" : "var(--text)");
      }
      // Slowly decay load so bars stay alive
      for (let i = 0; i < load.length; i++) {
        load[i] = Math.max(0.12, load[i] - dt * 0.00005);
      }
      // Sleep when nothing is in flight and the diagram is off-screen
      if (tasks.length === 0 && !routeInView) { animating = false; return; }
      requestAnimationFrame(loop);
    }

    function wake() {
      if (!animating) { animating = true; lastNow = 0; requestAnimationFrame(loop); }
    }

    // Start the flow shortly after load (not on reduced motion)
    if (!prefersReduced.matches) {
      nextSpawn = performance.now() + 250;
      wake();
    } else {
      logEl.textContent = "awaiting incoming project specification";
    }

    const routeIO = new IntersectionObserver((entries) => {
      routeInView = entries[0] ? entries[0].isIntersecting : true;
      if (routeInView && !prefersReduced.matches) wake();
    });
    routeIO.observe($("#routeFlow"));

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && !prefersReduced.matches) wake();
    });
  }

  /* ============================================================
     6. THREAD FIELD (contact section canvas)
     ============================================================ */
  function setupThreadField() {
    const canvas = $("#threadCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const THREADS = window.innerWidth < 768 ? 140 : 260;
    const TWIST = 0.95, HORIZON = 48;
    let w = 0, h = 0, dpr = 1, raf = 0, visible = true;
    let rgb = "239,226,211";
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const lines = Array.from({ length: THREADS }, () => ({
      a: rnd() * Math.PI * 2,
      len: 0.45 + rnd() * 0.75,
      tw: (rnd() - 0.5) * 0.6,
      alpha: 0.06 + rnd() * 0.24,
      spark: rnd(),
      sp: 0.25 + rnd() * 0.75,
    }));
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

    function resize() {
      const r = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (prefersReduced.matches) draw(4000);
    }

    function draw(time) {
      const t = time / 1000;
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;
      const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#080809";
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2 + pointer.x * 20;
      const cy = h / 2 + pointer.y * 14;
      const R = Math.hypot(w, h) * 0.55;
      ctx.lineWidth = 0.65;

      for (const L of lines) {
        const a = L.a + t * 0.02 * L.sp;
        const outer = HORIZON + (R - HORIZON) * L.len;
        const x0 = cx + Math.cos(a) * HORIZON * 1.05;
        const y0 = cy + Math.sin(a) * HORIZON * 1.05 * 0.92;
        const a2 = a + TWIST * (0.6 + L.tw);
        const x2 = cx + Math.cos(a2) * outer;
        const y2 = cy + Math.sin(a2) * outer * 0.78;
        const am = a + TWIST * 0.35;
        const xm = cx + Math.cos(am) * outer * 0.45;
        const ym = cy + Math.sin(am) * outer * 0.45 * 0.85;

        const g = ctx.createLinearGradient(x0, y0, x2, y2);
        g.addColorStop(0, `rgba(${rgb},${L.alpha * 2.2})`);
        g.addColorStop(0.35, `rgba(${rgb},${L.alpha})`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.strokeStyle = g;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(xm, ym, x2, y2);
        ctx.stroke();

        if (L.spark > 0.55) {
          const k = 1 - ((((t * 0.12 * L.sp + L.spark * 7) % 1) + 1) % 1);
          const u = 1 - k;
          const px = u * u * x0 + 2 * u * k * xm + k * k * x2;
          const py = u * u * y0 + 2 * u * k * ym + k * k * y2;
          ctx.fillStyle = `rgba(${rgb},${0.18 + 0.65 * (1 - k)})`;
          ctx.fillRect(px - 0.8, py - 0.8, 1.6, 1.6);
        }
      }

      const grd = ctx.createRadialGradient(cx, cy, HORIZON * 0.7, cx, cy, HORIZON * 2.6);
      grd.addColorStop(0, `rgba(${rgb},0.12)`);
      grd.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(cx, cy, HORIZON * 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(cx, cy, HORIZON, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(${rgb},0.6)`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(cx, cy, HORIZON + 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    function loop(time) {
      if (visible && document.visibilityState === "visible") draw(time);
      raf = requestAnimationFrame(loop);
    }

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver((e) => { visible = e[0] ? e[0].isIntersecting : true; });
    io.observe(canvas);

    if (window.matchMedia("(pointer: fine)").matches) {
      window.addEventListener("pointermove", (e) => {
        const r = canvas.getBoundingClientRect();
        pointer.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
        pointer.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
      }, { passive: true });
    }

    resize();
    if (prefersReduced.matches) draw(4000);
    else raf = requestAnimationFrame(loop);

    threadField = {
      setColor(c) {
        const n = parseInt(c.replace("#", ""), 16);
        if (c.startsWith("#") && !isNaN(n)) rgb = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
      },
      redraw() { if (prefersReduced.matches) draw(4000); },
    };
    threadField.setColor(getComputedStyle(document.documentElement).getPropertyValue("--accent").trim());
  }

  /* ============================================================
     7. PRICING (USD) — Standard Rate / Bundle Offer
     ============================================================ */
  const PLANS = [
    {
      code: "PACKAGE 01", name: "ESSENTIAL", tier: "standard", badge: "Clean. Professional. Responsive.", tagline: "",
      desc: "A professional website for small businesses, personal brands and startups.",
      standardPkr: 25000, bundlePkr: 20000,
      features: ["Up to 5 pages", "Responsive mobile and desktop design", "WhatsApp integration", "Contact form", "Basic SEO setup", "Speed optimization", "1 revision round", "7 days post-launch support"],
    },
    {
      code: "PACKAGE 02", name: "PROFESSIONAL", tier: "popular", badge: "MOST POPULAR", tagline: "Modern. Interactive. Refined.",
      desc: "A modern website with custom UI/UX, smooth animations and engaging interactions.",
      standardPkr: 55000, bundlePkr: 44000,
      features: ["Up to 7 pages", "Everything included in Essential", "Custom UI/UX design", "Smooth scroll animations", "Interactive components", "Advanced contact forms", "SEO and performance optimization", "2 revision rounds", "14 days post-launch support"],
    },
    {
      code: "PACKAGE 03", name: "SIGNATURE 3D", tier: "signature", badge: "SIGNATURE 3D", tagline: "Immersive. Interactive. Extraordinary.",
      desc: "A premium immersive website featuring custom 3D visuals, WebGL experiences and cinematic interactions.",
      standardPkr: 125000, bundlePkr: 100000,
      features: ["Up to 7 pages", "Everything included in Professional", "Custom 3D elements and WebGL", "Advanced motion design", "Interactive 3D scenes", "Premium visual experience", "Performance optimization", "3 revision rounds", "30 days post-launch support"],
    },
  ];

  const usd = (pkr) => Math.round(pkr / PKR_PER_USD);
  const fmtUsd = (n) => "$" + Number(n).toLocaleString("en-US");
  const fmtPkr = (n) => "PKR " + Number(n).toLocaleString("en-US");

  let isBundle = true;
  let displayed = PLANS.map((p) => usd(p.bundlePkr));
  let tweenRaf = 0;

  function renderPlans() {
    const wrap = $("#plans");
    wrap.innerHTML = PLANS.map((p, i) => {
      const cls = p.tier === "popular" ? "popular" : p.tier === "signature" ? "signature" : "";
      const feats = p.features.map((f) => `<li><span>✓</span><span>${f}</span></li>`).join("");
      return `
        <article class="card plan ${cls}" data-index="${i}">
          <div class="plan-top">
            <span class="plan-code">${p.code}</span>
            <span class="plan-badge">${p.badge}</span>
          </div>
          <div>
            <h3>${p.name}</h3>
            ${p.tagline ? `<div class="plan-tag">${p.tagline}</div>` : ""}
          </div>
          <div class="plan-price">
            <div class="price-row">
              <span class="price" data-price="${i}">${fmtUsd(displayed[i])}</span>
              <span class="price-note">${isBundle ? "/ bundle offer" : "/ standard rate"}</span>
            </div>
            <span class="price-std" ${isBundle ? "" : "hidden"}>Standard: ${fmtUsd(usd(p.standardPkr))}</span>
            <span class="price-pkr">≈ ${fmtPkr(isBundle ? p.bundlePkr : p.standardPkr)}</span>
          </div>
          <p class="desc">${p.desc}</p>
          <ul>${feats}</ul>
          <a class="btn-plan" href="#contact" data-plan="${i}">Select ${p.name} →</a>
        </article>`;
    }).join("");
  }

  function tweenPrices(targets) {
    cancelAnimationFrame(tweenRaf);
    if (prefersReduced.matches) {
      displayed = targets.slice();
      updatePriceText();
      return;
    }
    const start = displayed.slice();
    const t0 = performance.now();
    const DURATION = 450;
    const step = (now) => {
      const p = Math.min(1, (now - t0) / DURATION);
      const e = 1 - Math.pow(1 - p, 3);
      displayed = targets.map((to, i) => Math.round(start[i] + (to - start[i]) * e));
      updatePriceText();
      if (p < 1) tweenRaf = requestAnimationFrame(step);
    };
    tweenRaf = requestAnimationFrame(step);
  }

  function updatePriceText() {
    $$(".price", $("#plans")).forEach((el, i) => { el.textContent = fmtUsd(displayed[i]); });
  }

  function setRate(bundle) {
    isBundle = bundle;
    $("#rateBundle").classList.toggle("on", bundle);
    $("#rateBundle").setAttribute("aria-pressed", String(bundle));
    $("#rateStd").classList.toggle("on", !bundle);
    $("#rateStd").setAttribute("aria-pressed", String(!bundle));
    // Update notes that change with the rate
    $$(".plan", $("#plans")).forEach((card, i) => {
      const p = PLANS[i];
      $(".price-note", card).textContent = bundle ? "/ bundle offer" : "/ standard rate";
      $(".price-std", card).hidden = !bundle;
      $(".price-pkr", card).textContent = "≈ " + fmtPkr(bundle ? p.bundlePkr : p.standardPkr);
    });
    tweenPrices(PLANS.map((p) => usd(bundle ? p.bundlePkr : p.standardPkr)));
  }

  function setupPricing() {
    renderPlans();
    $("#rateBundle").addEventListener("click", () => setRate(true));
    $("#rateStd").addEventListener("click", () => setRate(false));

    $("#plans").addEventListener("click", (e) => {
      const a = e.target.closest("[data-plan]");
      if (!a) return;
      const p = PLANS[Number(a.dataset.plan)];
      const amount = fmtUsd(usd(isBundle ? p.bundlePkr : p.standardPkr));
      const label = `${p.name} (${amount} · ${isBundle ? "Bundle Offer" : "Standard Rate"})`;
      $("#fService").value = label;
      const msg = $("#fMessage");
      if (!msg.value.trim()) msg.value = `Interested in ${p.name} with Horizon 3D.`;
    });

    // Terms
    const termsBtn = $("#termsBtn"), termsList = $("#termsList"), termsToggle = $("#termsToggle");
    termsBtn.addEventListener("click", () => {
      const open = termsList.hidden;
      termsList.hidden = !open;
      termsBtn.setAttribute("aria-expanded", String(open));
      termsToggle.textContent = open ? "Hide −" : "View +";
    });
  }

  /* ============================================================
     8. CONTACT FORM — opens a pre-filled email (no server needed)
     ============================================================ */
  function setupForm() {
    const form = $("#inquiryForm");
    const status = $("#formStatus");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const fields = [$("#fName"), $("#fEmail"), $("#fMessage")];
      let ok = true;
      fields.forEach((f) => {
        const valid = f.value.trim() !== "" && (f.type !== "email" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.value.trim()));
        f.classList.toggle("invalid", !valid);
        if (!valid) ok = false;
      });
      if (!ok) {
        status.className = "form-status error";
        status.textContent = "Please complete the highlighted fields.";
        return;
      }
      const name = $("#fName").value.trim();
      const email = $("#fEmail").value.trim();
      const service = $("#fService").value.trim() || "Website inquiry";
      const message = $("#fMessage").value.trim();
      const subject = `Project inquiry: ${service}`;
      const body = `Name: ${name}\nEmail: ${email}\nPackage / service: ${service}\n\n${message}`;
      window.location.href = `mailto:hussainmugal10@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      status.className = "form-status";
      status.textContent = "✓ Your email app should open with the brief filled in.";
    });
  }

  /* ============================================================
     9. INIT
     ============================================================ */
  function init() {
    setupNav();
    setupHero();
    blackHole = initBlackHole();
    setupAgentTicker();
    setupRouteFlow();
    setupPricing();
    setupForm();
    setupThreadField();
    setTheme(currentTheme, true);
    if (blackHole) blackHole.setColors(currentTheme);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
