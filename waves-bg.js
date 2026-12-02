(function () {
  "use strict";

  var CONFIG = {
    lineColor: "#2F2A25",
    accentColor: "#E8985E",
    backgroundColor: "transparent",
    lineStyle: "solid",
    spacing: 14,
    lineWidth: 1,
    amplitude: 24,
    scale: 1.15,
    twist: 0.85,
    speed: 0.6,
    mouseInteraction: true,
    mouseRadius: 160,
    mouseStrength: 0.75,
    bounce: 0.45,
    returnDuration: 1.4,
    clickRipple: true,
    intro: true,
    fade: 0.35,
    opacity: 0.8,
    dpr: 2
  };

  var canvas = document.getElementById("waves-bg");
  if (!canvas) return;
  var ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Deterministic 2D gradient noise (Perlin-style) for organic silk waves
  var PERM = new Uint8Array(512);
  (function buildPerm() {
    var p = new Uint8Array(256);
    for (var i = 0; i < 256; i++) p[i] = i;
    var seed = 1337;
    for (var j = 255; j > 0; j--) {
      seed = (seed * 16807) % 2147483647;
      var k = seed % (j + 1);
      var tmp = p[j];
      p[j] = p[k];
      p[k] = tmp;
    }
    for (var m = 0; m < 512; m++) PERM[m] = p[m & 255];
  })();

  var GRADS = [
    [1, 1], [-1, 1], [1, -1], [-1, -1],
    [1, 0], [-1, 0], [0, 1], [0, -1]
  ];

  function fadeCurve(t) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function noise2(x, y) {
    var xi = Math.floor(x);
    var yi = Math.floor(y);
    var xf = x - xi;
    var yf = y - yi;
    var X = xi & 255;
    var Y = yi & 255;

    var u = fadeCurve(xf);
    var v = fadeCurve(yf);

    var aa = PERM[PERM[X] + Y] & 7;
    var ab = PERM[PERM[X] + Y + 1] & 7;
    var ba = PERM[PERM[X + 1] + Y] & 7;
    var bb = PERM[PERM[X + 1] + Y + 1] & 7;

    var gAA = GRADS[aa][0] * xf + GRADS[aa][1] * yf;
    var gBA = GRADS[ba][0] * (xf - 1) + GRADS[ba][1] * yf;
    var gAB = GRADS[ab][0] * xf + GRADS[ab][1] * (yf - 1);
    var gBB = GRADS[bb][0] * (xf - 1) + GRADS[bb][1] * (yf - 1);

    var x1 = gAA + u * (gBA - gAA);
    var x2 = gAB + u * (gBB - gAB);
    return x1 + v * (x2 - x1);
  }

  function hexToRgb(hex) {
    var clean = hex.replace("#", "");
    if (clean.length === 3) {
      clean =
        clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    var num = parseInt(clean, 16);
    return {
      r: (num >> 16) & 255,
      g: (num >> 8) & 255,
      b: num & 255
    };
  }

  var lineRgb = hexToRgb(CONFIG.lineColor);
  var accentRgb = hexToRgb(CONFIG.accentColor);

  var width = 0;
  var height = 0;
  var cols = 0;
  var rows = 0;
  var xStep = 14;
  var startX = -14;
  var startY = -CONFIG.amplitude * 2;
  var lineGradient = null;

  // Flat typed arrays for vertex positions & spring state
  var pxArr = new Float32Array(0);
  var pyArr = new Float32Array(0);
  var cxArr = new Float32Array(0);
  var cyArr = new Float32Array(0);
  var vxArr = new Float32Array(0);
  var vyArr = new Float32Array(0);

  var mouse = {
    x: -9999,
    y: -9999,
    lastX: -9999,
    lastY: -9999,
    vx: 0,
    vy: 0,
    active: false,
    glow: 0
  };

  var ripples = [];
  var motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  var reducedMotion = motionQuery.matches;
  var rafId = 0;
  var startTime = performance.now();
  var lastFrameTime = startTime;
  var simTime = 0;

  function buildLineGradient() {
    var fadeBand = Math.max(0.05, Math.min(0.45, CONFIG.fade * 0.45));
    var grad = ctx.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0, "rgba(" + lineRgb.r + "," + lineRgb.g + "," + lineRgb.b + ",0)");
    grad.addColorStop(fadeBand, "rgba(" + lineRgb.r + "," + lineRgb.g + "," + lineRgb.b + ",1)");
    grad.addColorStop(1 - fadeBand, "rgba(" + lineRgb.r + "," + lineRgb.g + "," + lineRgb.b + ",1)");
    grad.addColorStop(1, "rgba(" + lineRgb.r + "," + lineRgb.g + "," + lineRgb.b + ",0)");
    lineGradient = grad;
  }

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, CONFIG.dpr);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    xStep = width < 640 ? 16 : 14;
    startX = -xStep * 2;
    startY = -CONFIG.amplitude * 2;
    cols = Math.ceil((width + xStep * 4) / xStep) + 1;
    rows = Math.ceil((height + CONFIG.amplitude * 4) / CONFIG.spacing) + 1;

    var total = cols * rows;
    pxArr = new Float32Array(total);
    pyArr = new Float32Array(total);
    cxArr = new Float32Array(total);
    cyArr = new Float32Array(total);
    vxArr = new Float32Array(total);
    vyArr = new Float32Array(total);

    buildLineGradient();

    if (reducedMotion) {
      updateAndDraw(0, true);
    }
  }

  function smoothstep(edge0, edge1, x) {
    var t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  function strokeRowSegment(row, colStart, colEnd) {
    var base = row * cols;
    ctx.beginPath();
    var x0 = pxArr[base + colStart];
    var y0 = pyArr[base + colStart];
    ctx.moveTo(x0, y0);
    for (var c = colStart + 1; c < colEnd; c++) {
      var idx = base + c;
      var xCurr = pxArr[idx];
      var yCurr = pyArr[idx];
      var xNext = pxArr[idx + 1];
      var yNext = pyArr[idx + 1];
      ctx.quadraticCurveTo(
        xCurr,
        yCurr,
        (xCurr + xNext) * 0.5,
        (yCurr + yNext) * 0.5
      );
    }
    var lastIdx = base + colEnd;
    ctx.lineTo(pxArr[lastIdx], pyArr[lastIdx]);
    ctx.stroke();
  }

  function updateAndDraw(dt, isStatic) {
    if (CONFIG.backgroundColor !== "transparent") {
      ctx.fillStyle = CONFIG.backgroundColor;
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.clearRect(0, 0, width, height);
    }

    if (!isStatic) {
      simTime += dt * CONFIG.speed;
    }

    var introAlpha = 1;
    if (CONFIG.intro && !isStatic) {
      var elapsed = (performance.now() - startTime) / 1000;
      introAlpha = Math.min(1, elapsed / 0.85);
    }

    // Spring constants derived from returnDuration and bounce
    var omega = 4.4 / CONFIG.returnDuration;
    var stiffness = omega * omega;
    var dampingRatio = Math.max(0.18, 0.72 - CONFIG.bounce * 0.75);
    var damping = 2 * dampingRatio * omega;

    var rMax = CONFIG.mouseRadius;
    var rMaxSq = rMax * rMax;

    if (mouse.active) {
      mouse.glow = Math.min(1, mouse.glow + dt * 6);
    } else {
      mouse.glow = Math.max(0, mouse.glow - dt * 2.5);
    }

    // Advance click ripples
    for (var rp = ripples.length - 1; rp >= 0; rp--) {
      ripples[rp].age += dt;
      if (ripples[rp].age >= ripples[rp].maxAge) {
        ripples.splice(rp, 1);
      }
    }

    var freqX = 0.0022 * CONFIG.scale;
    var freqY = 0.0026 * CONFIG.scale;

    for (var r = 0; r < rows; r++) {
      var by = startY + r * CONFIG.spacing;
      var rowOffset = r * cols;
      var nyBase = by * freqY + r * 0.015 * CONFIG.twist - simTime * 0.14;

      for (var c = 0; c < cols; c++) {
        var idx = rowOffset + c;
        var bx = startX + c * xStep;
        var nxBase = bx * freqX + simTime * 0.24;

        var n1 = noise2(nxBase, nyBase);
        var n2 = noise2(nxBase * 1.9 + 17.3, nyBase * 1.9 - simTime * 0.16);
        var waveY = (n1 * 0.72 + n2 * 0.28) * CONFIG.amplitude;
        var waveX =
          noise2(nxBase * 0.85 - simTime * 0.09, nyBase * 0.85 + 41.7) *
          (CONFIG.amplitude * 0.45 * CONFIG.twist);

        var wx = bx + waveX;
        var wy = by + waveY;

        if (!isStatic) {
          var cx = cxArr[idx];
          var cy = cyArr[idx];
          var vx = vxArr[idx];
          var vy = vyArr[idx];

          if (CONFIG.mouseInteraction && mouse.active) {
            var dxm = wx - mouse.x;
            var dym = wy - mouse.y;
            var distSq = dxm * dxm + dym * dym;
            if (distSq < rMaxSq) {
              var dist = Math.sqrt(distSq);
              var falloff = 1 - dist / rMax;
              var falloffSq = falloff * falloff;
              var invDist = 1 / (dist + 8);
              vx +=
                (mouse.vx * 0.22 * CONFIG.mouseStrength +
                  dxm * invDist * 14 * CONFIG.mouseStrength) *
                falloffSq;
              vy +=
                (mouse.vy * 0.22 * CONFIG.mouseStrength +
                  dym * invDist * 14 * CONFIG.mouseStrength) *
                falloffSq;
            }
          }

          if (CONFIG.clickRipple && ripples.length > 0) {
            for (var k = 0; k < ripples.length; k++) {
              var rip = ripples[k];
              var ripR = rip.age * 280;
              var dxr = wx - rip.x;
              var dyr = wy - rip.y;
              var dRipSq = dxr * dxr + dyr * dyr;
              var band = 46;
              if (dRipSq < (ripR + band) * (ripR + band)) {
                var dRip = Math.sqrt(dRipSq);
                var delta = Math.abs(dRip - ripR);
                if (delta < band) {
                  var lifeFade = 1 - rip.age / rip.maxAge;
                  var waveEnv = (1 - delta / band) * lifeFade;
                  var invR = 1 / (dRip + 10);
                  var pulse = Math.cos(((dRip - ripR) / band) * Math.PI * 0.5);
                  var force = 26 * waveEnv * pulse;
                  vx += dxr * invR * force;
                  vy += dyr * invR * force;
                }
              }
            }
          }

          var ax = -stiffness * cx - damping * vx;
          var ay = -stiffness * cy - damping * vy;
          vx += ax * dt;
          vy += ay * dt;
          cx += vx * dt;
          cy += vy * dt;

          // Clamp extreme excursions
          if (cx > 90) cx = 90;
          else if (cx < -90) cx = -90;
          if (cy > 90) cy = 90;
          else if (cy < -90) cy = -90;

          cxArr[idx] = cx;
          cyArr[idx] = cy;
          vxArr[idx] = vx;
          vyArr[idx] = vy;

          pxArr[idx] = wx + cx;
          pyArr[idx] = wy + cy;
        } else {
          pxArr[idx] = wx;
          pyArr[idx] = wy;
        }
      }
    }

    // Decay pointer velocity smoothly between move events
    mouse.vx *= 0.82;
    mouse.vy *= 0.82;

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = CONFIG.lineWidth;
    if (CONFIG.lineStyle === "dashed") {
      ctx.setLineDash([6, 6]);
    } else {
      ctx.setLineDash([]);
    }

    // Pass 1: Base silk wave lines
    var vFadeSpan = Math.max(24, height * CONFIG.fade * 0.48);
    ctx.strokeStyle = lineGradient || CONFIG.lineColor;

    for (var rowIdx = 0; rowIdx < rows; rowIdx++) {
      var yBase = startY + rowIdx * CONFIG.spacing;
      var topFade = smoothstep(-CONFIG.amplitude, vFadeSpan, yBase);
      var bottomFade = smoothstep(
        height + CONFIG.amplitude,
        height - vFadeSpan,
        yBase
      );
      var rowAlpha = CONFIG.opacity * introAlpha * topFade * bottomFade;
      if (rowAlpha <= 0.005) continue;

      ctx.globalAlpha = rowAlpha;
      strokeRowSegment(rowIdx, 0, cols - 1);
    }

    // Pass 2: Cursor accent highlight within mouseRadius
    if (!isStatic && CONFIG.mouseInteraction && mouse.glow > 0.01) {
      var glowBand = rMax + CONFIG.amplitude * 2;
      var rStart = Math.max(0, Math.floor((mouse.y - glowBand - startY) / CONFIG.spacing));
      var rEnd = Math.min(rows - 1, Math.ceil((mouse.y + glowBand - startY) / CONFIG.spacing));
      var cStart = Math.max(0, Math.floor((mouse.x - glowBand - startX) / xStep));
      var cEnd = Math.min(cols - 1, Math.ceil((mouse.x + glowBand - startX) / xStep));

      if (cEnd > cStart && rEnd >= rStart) {
        var mGrad = ctx.createRadialGradient(
          mouse.x,
          mouse.y,
          0,
          mouse.x,
          mouse.y,
          rMax
        );
        mGrad.addColorStop(
          0,
          "rgba(" + accentRgb.r + "," + accentRgb.g + "," + accentRgb.b + "," + (0.68 * mouse.glow).toFixed(3) + ")"
        );
        mGrad.addColorStop(
          0.55,
          "rgba(" + accentRgb.r + "," + accentRgb.g + "," + accentRgb.b + "," + (0.28 * mouse.glow).toFixed(3) + ")"
        );
        mGrad.addColorStop(
          1,
          "rgba(" + accentRgb.r + "," + accentRgb.g + "," + accentRgb.b + ",0)"
        );

        ctx.strokeStyle = mGrad;
        ctx.globalAlpha = CONFIG.opacity * introAlpha;
        for (var mr = rStart; mr <= rEnd; mr++) {
          strokeRowSegment(mr, cStart, cEnd);
        }
      }
    }

    // Pass 3: Click ripple accent highlight
    if (!isStatic && CONFIG.clickRipple && ripples.length > 0) {
      for (var rk = 0; rk < ripples.length; rk++) {
        var ripple = ripples[rk];
        var currR = ripple.age * 280;
        var outerR = currR + 54;
        var innerR = Math.max(0, currR - 54);
        var life = 1 - ripple.age / ripple.maxAge;
        if (life <= 0.01 || outerR <= 1) continue;

        var rrStart = Math.max(0, Math.floor((ripple.y - outerR - startY) / CONFIG.spacing));
        var rrEnd = Math.min(rows - 1, Math.ceil((ripple.y + outerR - startY) / CONFIG.spacing));
        var rcStart = Math.max(0, Math.floor((ripple.x - outerR - startX) / xStep));
        var rcEnd = Math.min(cols - 1, Math.ceil((ripple.x + outerR - startX) / xStep));

        if (rcEnd <= rcStart || rrEnd < rrStart) continue;

        var rGrad = ctx.createRadialGradient(
          ripple.x,
          ripple.y,
          innerR,
          ripple.x,
          ripple.y,
          outerR
        );
        var midStop = Math.max(0.01, Math.min(0.99, (currR - innerR) / (outerR - innerR)));
        rGrad.addColorStop(0, "rgba(" + accentRgb.r + "," + accentRgb.g + "," + accentRgb.b + ",0)");
        rGrad.addColorStop(
          midStop,
          "rgba(" + accentRgb.r + "," + accentRgb.g + "," + accentRgb.b + "," + (0.72 * life).toFixed(3) + ")"
        );
        rGrad.addColorStop(1, "rgba(" + accentRgb.r + "," + accentRgb.g + "," + accentRgb.b + ",0)");

        ctx.strokeStyle = rGrad;
        ctx.globalAlpha = CONFIG.opacity * introAlpha;
        for (var rr = rrStart; rr <= rrEnd; rr++) {
          strokeRowSegment(rr, rcStart, rcEnd);
        }
      }
    }

    ctx.globalAlpha = 1;
  }

  function frame(now) {
    if (reducedMotion || document.hidden) {
      rafId = 0;
      return;
    }
    var rawDt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    var dt = Math.min(Math.max(rawDt, 0.001), 0.033);
    updateAndDraw(dt, false);
    rafId = requestAnimationFrame(frame);
  }

  function startLoop() {
    if (reducedMotion || rafId) return;
    lastFrameTime = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  // Attach listeners to window so cursor & click ripples work over cards too
  window.addEventListener(
    "mousemove",
    function (e) {
      if (!CONFIG.mouseInteraction || reducedMotion) return;
      if (mouse.lastX > -9000) {
        mouse.vx = Math.max(-45, Math.min(45, e.clientX - mouse.lastX));
        mouse.vy = Math.max(-45, Math.min(45, e.clientY - mouse.lastY));
      }
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.lastX = e.clientX;
      mouse.lastY = e.clientY;
      mouse.active = true;
    },
    { passive: true }
  );

  window.addEventListener(
    "mouseleave",
    function () {
      mouse.active = false;
      mouse.lastX = -9999;
      mouse.lastY = -9999;
    },
    { passive: true }
  );

  window.addEventListener(
    "click",
    function (e) {
      if (!CONFIG.clickRipple || reducedMotion) return;
      if (ripples.length >= 6) ripples.shift();
      ripples.push({
        x: e.clientX,
        y: e.clientY,
        age: 0,
        maxAge: 1.35
      });
    },
    { passive: true }
  );

  var resizeTimer = 0;
  window.addEventListener(
    "resize",
    function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 80);
    },
    { passive: true }
  );

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      stopLoop();
    } else if (!reducedMotion) {
      startLoop();
    }
  });

  function handleMotionChange(e) {
    reducedMotion = e.matches;
    if (reducedMotion) {
      stopLoop();
      updateAndDraw(0, true);
    } else {
      startLoop();
    }
  }

  if (typeof motionQuery.addEventListener === "function") {
    motionQuery.addEventListener("change", handleMotionChange);
  } else if (typeof motionQuery.addListener === "function") {
    motionQuery.addListener(handleMotionChange);
  }

  resize();
  if (reducedMotion) {
    updateAndDraw(0, true);
  } else {
    startLoop();
  }
})();
