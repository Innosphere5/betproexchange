"use client";

import { useEffect, useRef } from "react";
import { Users, Volume2, VolumeX, LogOut } from "lucide-react";

const CITY_ZONES = [
  { name: "Neon Metropolis", src: "/images/aviator_city_1.jpg" },
  { name: "Emerald Harbor", src: "/images/aviator_city_2.jpg" },
  { name: "Golden Downtown", src: "/images/aviator_city_3.jpg" },
];

function getZoneIndex(multiplier) {
  if (multiplier >= 5.0) return 2;
  if (multiplier >= 2.0) return 1;
  return 0;
}

/**
 * Strips the solid green chroma-key background from the generated plane sprite
 * and suppresses green edge spill for clean compositing over the night city.
 */
function createKeyedPlaneCanvas(img) {
  const off = document.createElement("canvas");
  off.width = img.naturalWidth || img.width;
  off.height = img.naturalHeight || img.height;
  const octx = off.getContext("2d");
  octx.drawImage(img, 0, 0);

  const imgData = octx.getImageData(0, 0, off.width, off.height);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];

    // Measure how much green dominates over red and blue
    const maxRB = Math.max(r, b);
    const greenExcess = g - maxRB;

    if (greenExcess > 38 && g > 85) {
      d[i + 3] = 0;
    } else if (greenExcess > 14 && g > 70) {
      // Soft anti-aliased edge + despill
      const alphaFactor = Math.max(0, 1 - (greenExcess - 14) / 24);
      d[i + 3] = Math.round(d[i + 3] * alphaFactor);
      d[i + 1] = Math.min(g, maxRB + 6);
    }
  }

  octx.putImageData(imgData, 0, 0);
  return off;
}

/**
 * Draws a city texture scrolling vertically with mirrored alternate tiles
 * so the seam between tiles is completely invisible.
 */
function drawScrollingCity(ctx, img, w, h, scrollPx, alpha) {
  if (!img || !img.complete || img.naturalWidth === 0 || alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Scale image to cover canvas width while preserving aspect ratio
  const scale = Math.max(w / img.naturalWidth, (h * 1.15) / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const drawX = (w - drawW) * 0.5;

  const cycleH = drawH * 2;
  const offset = scrollPx % cycleH;

  // Draw enough tiles to cover [0, h]
  for (let tileIdx = -2; tileIdx <= 2; tileIdx++) {
    const y = offset + tileIdx * drawH;
    if (y > h || y + drawH < 0) continue;

    const mirrored = Math.abs(tileIdx) % 2 === 1;
    if (mirrored) {
      ctx.save();
      ctx.translate(drawX, y + drawH);
      ctx.scale(1, -1);
      ctx.drawImage(img, 0, 0, drawW, drawH);
      ctx.restore();
    } else {
      ctx.drawImage(img, drawX, y, drawW, drawH);
    }
  }

  ctx.restore();
}

function createClouds() {
  const clouds = [];
  for (let i = 0; i < 14; i++) {
    clouds.push({
      xNorm: ((i * 29 + 11) % 100) / 100,
      y: (i * 85) % 720,
      r: 65 + ((i * 23) % 75),
      alpha: 0.1 + (i % 4) * 0.045,
      drift: (i % 2 === 0 ? 1 : -1) * (8 + (i % 5) * 4),
      puffs: 3 + (i % 3),
    });
  }
  return clouds;
}

function createBottomCloudBank() {
  const bank = [];
  for (let i = 0; i < 16; i++) {
    bank.push({
      xNorm: i / 15,
      yJitter: (i % 4) * 9,
      r: 46 + ((i * 17) % 34),
      alpha: 0.24 + (i % 3) * 0.08,
      phase: i * 0.9,
    });
  }
  return bank;
}

function drawVolumetricCloud(ctx, cx, cy, baseR, alpha, puffs) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1.65, 0.72); // Natural horizontal cloud stretch

  for (let p = 0; p < puffs; p++) {
    const ox = (p - (puffs - 1) / 2) * (baseR * 0.52);
    const oy = (p % 2 === 0 ? -1 : 1) * (baseR * 0.16);
    const pr = baseR * (p === 1 ? 1.05 : 0.78);
    const grad = ctx.createRadialGradient(ox, oy - pr * 0.15, pr * 0.05, ox, oy, pr);
    grad.addColorStop(0, `rgba(248, 250, 252, ${alpha})`);
    grad.addColorStop(0.42, `rgba(210, 222, 238, ${alpha * 0.6})`);
    grad.addColorStop(0.75, `rgba(100, 116, 139, ${alpha * 0.22})`);
    grad.addColorStop(1, "rgba(30, 41, 59, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(ox, oy, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export default function AviatorCanvas({
  status, // "BETTING" | "FLYING" | "CRASHED"
  multiplier,
  countdown,
  maxCountdown,
  playerCount,
  isMuted,
  setIsMuted,
  onLeave,
  isReady,
}) {
  const canvasRef = useRef(null);
  const assetsRef = useRef({
    cities: [null, null, null],
    planeCanvas: null,
  });

  const stateRef = useRef({
    status,
    multiplier,
    scrollY: 0,
    activeZone: 0,
    prevZone: 0,
    zoneFade: 1,
    crashProgress: 0,
    propAngle: 0,
    clouds: createClouds(),
    bottomClouds: createBottomCloudBank(),
  });

  // Preload realistic cityscapes & chroma-keyed airplane sprite
  useEffect(() => {
    CITY_ZONES.forEach((zone, idx) => {
      const img = new window.Image();
      img.src = zone.src;
      img.onload = () => {
        assetsRef.current.cities[idx] = img;
      };
    });

    const planeImg = new window.Image();
    planeImg.src = "/images/aviator_plane.jpg";
    planeImg.onload = () => {
      try {
        assetsRef.current.planeCanvas = createKeyedPlaneCanvas(planeImg);
      } catch {
        assetsRef.current.planeCanvas = planeImg;
      }
    };
  }, []);

  useEffect(() => {
    const prevStatus = stateRef.current.status;
    stateRef.current.status = status;
    stateRef.current.multiplier = multiplier;

    if (status === "CRASHED" && prevStatus !== "CRASHED") {
      stateRef.current.crashProgress = 0;
    }
    if (status === "BETTING" && prevStatus !== "BETTING") {
      stateRef.current.crashProgress = 0;
    }
  }, [status, multiplier]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let animId;
    let lastTime = performance.now();

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = parent.getBoundingClientRect();
      canvas.width = Math.max(300, Math.floor(rect.width * dpr));
      canvas.height = Math.max(260, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const drawPlane = (w, h, timeSec, st) => {
      const isFlying = st.status === "FLYING";
      const isCrashed = st.status === "CRASHED";

      let px = w * 0.5;
      let py = h * 0.65;
      let bank = 0;
      let scale = Math.min(1.05, Math.max(0.76, w / 520));

      if (isFlying) {
        px += Math.sin(timeSec * 1.8) * (w * 0.045);
        py += Math.cos(timeSec * 2.3) * 7 - Math.min(34, (st.multiplier - 1) * 5);
        bank = Math.cos(timeSec * 1.8) * 0.09;
      } else if (isCrashed) {
        const p = Math.min(1, st.crashProgress);
        px += p * (w * 0.45);
        py -= p * (h * 0.78);
        bank = 0.45 * p;
        scale *= Math.max(0.35, 1 - p * 0.55);
      } else {
        py += Math.sin(timeSec * 2.1) * 3;
      }

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(bank);
      ctx.scale(scale, scale);

      // Soft ground shadow over the city below
      if (!isCrashed || st.crashProgress < 0.6) {
        ctx.save();
        ctx.translate(14, 38);
        ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
        ctx.beginPath();
        ctx.ellipse(0, 0, 56, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Wingtip contrails during flight
      if (isFlying) {
        const trailLen = Math.min(140, 40 + st.multiplier * 14);
        [-64, 64].forEach((wx) => {
          const grad = ctx.createLinearGradient(wx, 14, wx, 14 + trailLen);
          grad.addColorStop(0, "rgba(255, 255, 255, 0.5)");
          grad.addColorStop(1, "rgba(255, 255, 255, 0)");
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(wx, 14);
          ctx.lineTo(wx, 14 + trailLen);
          ctx.stroke();
        });
      }

      const sprite = assetsRef.current.planeCanvas;
      if (sprite) {
        const spriteSize = 156;
        ctx.drawImage(sprite, -spriteSize / 2, -spriteSize / 2, spriteSize, spriteSize);

        // Subtle spinning propeller shimmer at nose
        st.propAngle += isFlying ? 0.8 : 0.25;
        const bladeSpan = 20 * Math.abs(Math.cos(st.propAngle)) + 4;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-bladeSpan, -62);
        ctx.lineTo(bladeSpan, -62);
        ctx.stroke();
      }

      ctx.restore();
    };

    const render = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const st = stateRef.current;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;

      const targetZone = st.status === "FLYING" ? getZoneIndex(st.multiplier) : 0;
      if (targetZone !== st.activeZone) {
        st.prevZone = st.activeZone;
        st.activeZone = targetZone;
        st.zoneFade = 0;
      }
      if (st.zoneFade < 1) {
        st.zoneFade = Math.min(1, st.zoneFade + dt * 0.75);
      }

      const speedPxPerSec =
        st.status === "FLYING"
          ? 140 + Math.min(360, (st.multiplier - 1) * 45)
          : st.status === "CRASHED"
          ? 65
          : 48;

      st.scrollY += speedPxPerSec * dt;
      if (st.status === "CRASHED") {
        st.crashProgress = Math.min(1, st.crashProgress + dt * 1.35);
      }

      // Base dark night background
      ctx.fillStyle = "#070d16";
      ctx.fillRect(0, 0, w, h);

      // 1. Photorealistic Dynamic Cityscapes with smooth crossfade
      const prevCity = assetsRef.current.cities[st.prevZone];
      const currCity = assetsRef.current.cities[st.activeZone];

      if (st.zoneFade < 1 && prevCity) {
        drawScrollingCity(ctx, prevCity, w, h, st.scrollY, 1);
      }
      if (currCity) {
        drawScrollingCity(ctx, currCity, w, h, st.scrollY, st.zoneFade);
      }

      // 2. Drifting mid-air volumetric clouds between city & airplane
      const timeSec = now / 1000;
      st.clouds.forEach((cl) => {
        const cy = ((cl.y + st.scrollY * 1.45) % (h + 260)) - 130;
        const cx = ((cl.xNorm * w + Math.sin(timeSec * 0.4 + cl.y) * 18 + cl.drift * timeSec * 0.25) % (w + 160)) - 80;
        drawVolumetricCloud(ctx, cx, cy, cl.r, cl.alpha, cl.puffs);
      });

      // 3. Bottom atmospheric cloud/mist bank UNDERNEATH the airplane so the plane tail is never hidden
      const bottomBaseGrad = ctx.createLinearGradient(0, h * 0.8, 0, h);
      bottomBaseGrad.addColorStop(0, "rgba(226, 232, 240, 0)");
      bottomBaseGrad.addColorStop(0.65, "rgba(226, 232, 240, 0.14)");
      bottomBaseGrad.addColorStop(1, "rgba(241, 245, 249, 0.34)");
      ctx.fillStyle = bottomBaseGrad;
      ctx.fillRect(0, h * 0.8, w, h * 0.2);

      st.bottomClouds.forEach((bc) => {
        const cx = bc.xNorm * w + Math.sin(timeSec * 0.65 + bc.phase) * 24;
        const cy = h - 8 - bc.yJitter + Math.cos(timeSec * 0.85 + bc.phase) * 4;
        drawVolumetricCloud(ctx, cx, cy, bc.r, bc.alpha, 3);
      });

      // 4. Realistic Red Airplane (always flying cleanly ABOVE the city & clouds)
      drawPlane(w, h, timeSec, st);

      // 5. Subtle high-altitude wisp streaks passing over wings during flight
      if (st.status === "FLYING") {
        ctx.save();
        for (let i = 0; i < 3; i++) {
          const wy = ((timeSec * (260 + i * 70) + i * 190) % (h + 180)) - 90;
          const wx = w * (0.2 + i * 0.3);
          const wispGrad = ctx.createRadialGradient(wx, wy, 4, wx, wy, 90);
          wispGrad.addColorStop(0, "rgba(248, 250, 252, 0.11)");
          wispGrad.addColorStop(1, "rgba(248, 250, 252, 0)");
          ctx.fillStyle = wispGrad;
          ctx.beginPath();
          ctx.ellipse(wx, wy, 90, 28, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  const currentZone = CITY_ZONES[status === "FLYING" ? getZoneIndex(multiplier) : 0];
  const countdownPct = maxCountdown > 0 ? Math.max(0, Math.min(100, (countdown / maxCountdown) * 100)) : 0;

  return (
    <div className="relative w-full h-[300px] sm:h-[360px] lg:h-[410px] bg-[#070d16] overflow-hidden border-b border-white/10">
      <canvas ref={canvasRef} className="w-full h-full block" />

      {/* Subtle vignette for contrast */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/50" />

      {/* Top HUD Bar */}
      <div className="absolute top-3 left-3 right-3 flex items-center justify-between z-10">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/65 border border-white/15 backdrop-blur-md text-xs font-bold text-white">
            <Users size={13} className="text-[#00c766]" />
            <span>{playerCount}</span>
          </div>
          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/65 border border-emerald-500/30 backdrop-blur-md text-[10px] font-black uppercase tracking-wider text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-[#00c766] animate-pulse" />
            <span>{currentZone.name}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Signal Strength Bars */}
          <div className="flex items-end gap-0.5 px-2 py-1.5 rounded-lg bg-black/60 border border-white/10 backdrop-blur-md" title="Live Connection">
            <span className="w-1 h-1.5 bg-[#00c766] rounded-sm" />
            <span className="w-1 h-2.5 bg-[#00c766] rounded-sm" />
            <span className="w-1 h-3.5 bg-[#00c766] rounded-sm" />
            <span className="w-1 h-4 bg-[#00c766] rounded-sm" />
          </div>

          {/* Sound Toggle */}
          <button
            type="button"
            onClick={() => setIsMuted(!isMuted)}
            className="p-1.5 rounded-lg bg-black/60 border border-white/15 text-slate-200 hover:text-white hover:bg-black/80 transition cursor-pointer"
            title={isMuted ? "Unmute Sound" : "Mute Sound"}
          >
            {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} className="text-[#00c766]" />}
          </button>

          {isReady && (
            <button
              type="button"
              onClick={onLeave}
              className="px-2.5 py-1 rounded-lg bg-black/60 border border-white/15 text-[11px] font-bold text-slate-300 hover:text-white hover:border-rose-500/50 transition flex items-center gap-1 cursor-pointer"
            >
              <LogOut size={13} />
              <span className="hidden sm:inline">Exit</span>
            </button>
          )}
        </div>
      </div>

      {/* Center Multiplier / Status Overlay */}
      <div className="pointer-events-none absolute inset-x-0 top-10 sm:top-12 flex flex-col items-center justify-center z-10 px-4">
        {status === "BETTING" && (
          <div className="flex flex-col items-center gap-2 bg-black/65 border border-emerald-500/35 backdrop-blur-md px-5 py-3 rounded-2xl shadow-2xl">
            <span className="text-[11px] font-black uppercase tracking-[0.2em] text-emerald-400">
              Place Your Bets
            </span>
            <div className="text-2xl sm:text-3xl font-black text-white tabular-nums">
              Takeoff in {countdown.toFixed(1)}s
            </div>
            <div className="w-44 sm:w-56 h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#00c766] to-teal-400 transition-all duration-100"
                style={{ width: `${countdownPct}%` }}
              />
            </div>
          </div>
        )}

        {status === "FLYING" && (
          <div className="flex flex-col items-center">
            <div className="text-5xl sm:text-6xl lg:text-7xl font-black tracking-tight text-white tabular-nums drop-shadow-[0_4px_24px_rgba(0,0,0,0.85)]">
              {multiplier.toFixed(2)}
              <span className="text-[#00c766] ml-1">x</span>
            </div>
          </div>
        )}

        {status === "CRASHED" && (
          <div className="flex flex-col items-center gap-1 bg-rose-950/85 border border-rose-500/60 backdrop-blur-md px-6 py-3 rounded-2xl shadow-[0_0_40px_rgba(244,63,94,0.45)]">
            <span className="text-xs font-black uppercase tracking-[0.22em] text-rose-300">
              Flew Away!
            </span>
            <div className="text-4xl sm:text-5xl font-black text-rose-400 tabular-nums">
              {multiplier.toFixed(2)}x
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
