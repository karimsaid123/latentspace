'use client';

import React, { useEffect, useRef } from 'react';
import {
  getCurrentWorldMood,
  subscribeMeadowEvents,
  type WindGustPayload,
  type WorldMood,
} from '@/lib/meadow-world';

export interface LivingMeadowBackdropProps {
  mood?: WorldMood;
  activeTab?: string;
  isScanning?: boolean;
}

type RGB = [number, number, number];

interface AtmoPalette {
  bgTop: RGB;
  bgMid: RGB;
  bgLower: RGB;
  bgBottom: RGB;
  sunBloom: RGB;
  sunBloomAlpha: number;
  streamline: RGB;
  pollen: RGB;
  hillBase: RGB;
  grassRoot: RGB;
  grassMid: RGB;
  grassClover: RGB;
  grassTip: RGB;
  grassSpecular: RGB;
}

const ATMO_PALETTES_LIGHT: Record<WorldMood, AtmoPalette> = {
  idle: {
    bgTop: [230, 243, 239], // #E6F3EF morning alpine mist
    bgMid: [242, 248, 241], // #F2F8F1 breathable dew-white
    bgLower: [220, 239, 217], // #DCEFD9 sunlit meadow glow
    bgBottom: [200, 229, 195], // #C8E5C3 lush horizon bleed
    sunBloom: [246, 244, 214],
    sunBloomAlpha: 0.42,
    streamline: [74, 130, 76], // #4A824C translucent sage
    pollen: [181, 209, 117], // #B5D175 sunlit chartreuse
    hillBase: [47, 97, 64],
    grassRoot: [24, 62, 40],
    grassMid: [50, 108, 69],
    grassClover: [96, 158, 82],
    grassTip: [181, 209, 117],
    grassSpecular: [236, 244, 168],
  },
  protected: {
    bgTop: [226, 244, 238],
    bgMid: [241, 249, 241],
    bgLower: [216, 240, 214],
    bgBottom: [194, 231, 191],
    sunBloom: [244, 248, 216],
    sunBloomAlpha: 0.42,
    streamline: [68, 136, 80],
    pollen: [184, 216, 122],
    hillBase: [45, 100, 66],
    grassRoot: [22, 64, 41],
    grassMid: [50, 114, 72],
    grassClover: [102, 166, 84],
    grassTip: [188, 218, 122],
    grassSpecular: [242, 248, 178],
  },
  scanning: {
    bgTop: [220, 241, 246],
    bgMid: [238, 247, 245],
    bgLower: [214, 238, 224],
    bgBottom: [192, 228, 204],
    sunBloom: [226, 248, 252],
    sunBloomAlpha: 0.42,
    streamline: [46, 134, 158],
    pollen: [148, 216, 204],
    hillBase: [40, 94, 66],
    grassRoot: [20, 56, 40],
    grassMid: [44, 104, 70],
    grassClover: [88, 154, 84],
    grassTip: [174, 212, 128],
    grassSpecular: [228, 248, 184],
  },
  warning: {
    bgTop: [235, 242, 236],
    bgMid: [245, 247, 238],
    bgLower: [226, 238, 212],
    bgBottom: [206, 228, 190],
    sunBloom: [252, 234, 196],
    sunBloomAlpha: 0.42,
    streamline: [84, 128, 72],
    pollen: [214, 196, 114],
    hillBase: [46, 94, 58],
    grassRoot: [24, 58, 37],
    grassMid: [48, 104, 64],
    grassClover: [94, 152, 76],
    grassTip: [196, 208, 112],
    grassSpecular: [244, 238, 162],
  },
  critical: {
    bgTop: [234, 241, 238],
    bgMid: [245, 246, 240],
    bgLower: [224, 238, 214],
    bgBottom: [202, 226, 192],
    sunBloom: [250, 228, 212],
    sunBloomAlpha: 0.42,
    streamline: [78, 122, 74],
    pollen: [214, 194, 126],
    hillBase: [43, 90, 58],
    grassRoot: [22, 56, 36],
    grassMid: [46, 100, 62],
    grassClover: [90, 148, 74],
    grassTip: [192, 208, 114],
    grassSpecular: [232, 236, 152],
  },
};

/**
 * Calm Moonlit Pine Meadow palette when `html.dark` is active:
 * deep velvet pine-night wash, silver-mint moon bloom, firefly-chartreuse pollen,
 * and lush moonlit emerald-pine grass horizon (never harsh flat #000).
 */
const ATMO_PALETTES_DARK: Record<WorldMood, AtmoPalette> = {
  idle: {
    bgTop: [8, 22, 17], // #081611 moonlit alpine-pine sky
    bgMid: [11, 27, 19], // #0B1B13 deep velvet pine
    bgLower: [15, 36, 26], // #0F241A serene valley pine mist
    bgBottom: [18, 44, 31], // #122C1F lush midnight meadow bleed
    sunBloom: [130, 214, 184], // soft moonlit silver-mint glow
    sunBloomAlpha: 0.14,
    streamline: [122, 204, 154],
    pollen: [192, 232, 134], // gentle firefly-chartreuse motes
    hillBase: [16, 44, 30],
    grassRoot: [10, 28, 20],
    grassMid: [24, 66, 44],
    grassClover: [52, 118, 74],
    grassTip: [116, 178, 112],
    grassSpecular: [198, 236, 158],
  },
  protected: {
    bgTop: [8, 23, 18],
    bgMid: [11, 29, 21],
    bgLower: [15, 39, 28],
    bgBottom: [20, 48, 34],
    sunBloom: [138, 224, 184],
    sunBloomAlpha: 0.16,
    streamline: [126, 212, 156],
    pollen: [198, 238, 140],
    hillBase: [18, 48, 32],
    grassRoot: [10, 30, 21],
    grassMid: [26, 72, 48],
    grassClover: [58, 128, 78],
    grassTip: [124, 188, 116],
    grassSpecular: [206, 240, 166],
  },
  scanning: {
    bgTop: [8, 24, 24],
    bgMid: [11, 29, 27],
    bgLower: [14, 38, 33],
    bgBottom: [18, 46, 38],
    sunBloom: [116, 214, 232],
    sunBloomAlpha: 0.16,
    streamline: [104, 198, 222],
    pollen: [156, 232, 220],
    hillBase: [15, 44, 34],
    grassRoot: [10, 28, 22],
    grassMid: [24, 66, 48],
    grassClover: [52, 118, 78],
    grassTip: [118, 184, 126],
    grassSpecular: [194, 242, 184],
  },
  warning: {
    bgTop: [12, 23, 17],
    bgMid: [15, 29, 20],
    bgLower: [19, 37, 25],
    bgBottom: [22, 44, 29],
    sunBloom: [232, 198, 128],
    sunBloomAlpha: 0.13,
    streamline: [148, 196, 128],
    pollen: [226, 206, 122],
    hillBase: [18, 44, 29],
    grassRoot: [12, 28, 19],
    grassMid: [26, 66, 42],
    grassClover: [56, 116, 68],
    grassTip: [134, 178, 108],
    grassSpecular: [224, 226, 152],
  },
  critical: {
    bgTop: [14, 22, 18],
    bgMid: [16, 28, 21],
    bgLower: [20, 36, 26],
    bgBottom: [22, 43, 30],
    sunBloom: [230, 158, 126],
    sunBloomAlpha: 0.14,
    streamline: [156, 188, 134],
    pollen: [228, 192, 132],
    hillBase: [18, 42, 29],
    grassRoot: [11, 27, 19],
    grassMid: [25, 64, 42],
    grassClover: [54, 112, 68],
    grassTip: [132, 174, 110],
    grassSpecular: [218, 220, 148],
  },
};

interface HorizonBlade {
  xNorm: number;
  baseOffset: number;
  heightFactor: number;
  baseWidth: number;
  naturalLean: number;
  stiffness: number;
  phase: number;
  layer: 0 | 1 | 2;
  tone: 0 | 1 | 2 | 3;
  angle: number;
  angularVel: number;
  curveBias: number;
}

interface AmbientRibbon {
  xNorm: number;
  yNorm: number;
  lenNorm: number;
  speed: number;
  amp: number;
  freq: number;
  phase: number;
  opacity: number;
  width: number;
  temporary: boolean;
  age: number;
  duration: number;
  tint: 'emerald' | 'sunlit' | 'alpine' | 'terracotta';
}

interface AmbientPollen {
  xNorm: number;
  yNorm: number;
  radius: number;
  speedX: number;
  speedY: number;
  phase: number;
  alpha: number;
}

interface HorizonGustWave {
  originXNorm: number;
  frontNorm: number;
  direction: -1 | 0 | 1;
  strength: number;
  age: number;
  duration: number;
  tint: 'emerald' | 'sunlit' | 'alpine' | 'terracotta';
}

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function rgbStr(c: RGB, alpha = 1): string {
  const r = Math.round(c[0]);
  const g = Math.round(c[1]);
  const b = Math.round(c[2]);
  if (alpha >= 0.999) return `rgb(${r}, ${g}, ${b})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

function tintRgb(tint: Required<WindGustPayload>['tint'], dark: boolean): RGB {
  if (dark) {
    switch (tint) {
      case 'emerald':
        return [116, 212, 148];
      case 'alpine':
        return [102, 202, 228];
      case 'terracotta':
        return [232, 142, 108];
      case 'sunlit':
      default:
        return [204, 232, 138];
    }
  }
  switch (tint) {
    case 'emerald':
      return [74, 152, 86];
    case 'alpine':
      return [62, 154, 184];
    case 'terracotta':
      return [216, 120, 86];
    case 'sunlit':
    default:
      return [168, 198, 96];
  }
}

function cloneAtmo(p: AtmoPalette): AtmoPalette {
  return {
    bgTop: [...p.bgTop] as RGB,
    bgMid: [...p.bgMid] as RGB,
    bgLower: [...p.bgLower] as RGB,
    bgBottom: [...p.bgBottom] as RGB,
    sunBloom: [...p.sunBloom] as RGB,
    sunBloomAlpha: p.sunBloomAlpha,
    streamline: [...p.streamline] as RGB,
    pollen: [...p.pollen] as RGB,
    hillBase: [...p.hillBase] as RGB,
    grassRoot: [...p.grassRoot] as RGB,
    grassMid: [...p.grassMid] as RGB,
    grassClover: [...p.grassClover] as RGB,
    grassTip: [...p.grassTip] as RGB,
    grassSpecular: [...p.grassSpecular] as RGB,
  };
}

function lerpAtmoInPlace(cur: AtmoPalette, target: AtmoPalette, t: number): void {
  const rgbKeys: Array<Exclude<keyof AtmoPalette, 'sunBloomAlpha'>> = [
    'bgTop',
    'bgMid',
    'bgLower',
    'bgBottom',
    'sunBloom',
    'streamline',
    'pollen',
    'hillBase',
    'grassRoot',
    'grassMid',
    'grassClover',
    'grassTip',
    'grassSpecular',
  ];
  for (let i = 0; i < rgbKeys.length; i++) {
    const k = rgbKeys[i];
    const a = cur[k];
    const b = target[k];
    a[0] += (b[0] - a[0]) * t;
    a[1] += (b[1] - a[1]) * t;
    a[2] += (b[2] - a[2]) * t;
  }
  cur.sunBloomAlpha += (target.sunBloomAlpha - cur.sunBloomAlpha) * t;
}

/**
 * Undulating natural bottom meadow horizon silhouette:
 * Rises softly at left & right edges (~1.22x) and dips calmly in the center (~0.74x)
 * so content across all tabs sits framed inside a living botanical horizon.
 */
function horizonContour(xNorm: number): number {
  const leftRise = Math.exp(-Math.pow((xNorm - 0.04) / 0.24, 2)) * 0.36;
  const rightRise = Math.exp(-Math.pow((xNorm - 0.96) / 0.26, 2)) * 0.44;
  const midGentle = Math.sin(xNorm * Math.PI * 2.4 + 0.6) * 0.06;
  return 0.72 + leftRise + rightRise + midGentle;
}

function generateHorizonBlades(count: number): HorizonBlade[] {
  const rand = createRng(20261203);
  const blades: HorizonBlade[] = [];
  for (let i = 0; i < count; i++) {
    const u = i / count;
    const xNorm = clamp(u + (rand() - 0.5) * (2.0 / count), -0.02, 1.02);
    const layerRoll = rand();
    const layer: 0 | 1 | 2 = layerRoll < 0.34 ? 0 : layerRoll < 0.68 ? 1 : 2;
    const toneRoll = rand();
    const tone: 0 | 1 | 2 | 3 =
      layer === 0
        ? toneRoll < 0.6
          ? 0
          : 1
        : layer === 1
          ? toneRoll < 0.35
            ? 1
            : 2
          : toneRoll < 0.3
            ? 2
            : 3;

    const naturalLean = 0.08 + (rand() - 0.42) * 0.42;

    blades.push({
      xNorm,
      baseOffset: layer === 0 ? 4 + rand() * 8 : layer === 1 ? 0 + rand() * 6 : -3 + rand() * 5,
      heightFactor:
        horizonContour(xNorm) *
        (layer === 0 ? 0.82 : layer === 1 ? 1.0 : 1.16) *
        (0.7 + rand() * 0.54),
      baseWidth: (layer === 0 ? 2.1 : layer === 1 ? 2.8 : 3.5) * (0.76 + rand() * 0.48),
      naturalLean,
      stiffness: 0.68 + rand() * 0.64,
      phase: rand() * Math.PI * 2,
      layer,
      tone,
      angle: naturalLean,
      angularVel: 0,
      curveBias: 0.36 + rand() * 0.26,
    });
  }
  blades.sort((a, b) => a.layer - b.layer);
  return blades;
}

function generateAmbientRibbons(count: number): AmbientRibbon[] {
  const rand = createRng(884422);
  const ribbons: AmbientRibbon[] = [];
  for (let i = 0; i < count; i++) {
    ribbons.push({
      xNorm: rand() * 1.3 - 0.2,
      yNorm: 0.14 + rand() * 0.68,
      lenNorm: 0.12 + rand() * 0.14,
      speed: 0.065 + rand() * 0.055,
      amp: 6 + rand() * 11,
      freq: 2.4 + rand() * 2.0,
      phase: rand() * Math.PI * 2,
      opacity: 0.14 + rand() * 0.09,
      width: 1.2 + rand() * 0.9,
      temporary: false,
      age: 0,
      duration: 9999,
      tint: 'emerald',
    });
  }
  return ribbons;
}

function generateAmbientPollen(count: number): AmbientPollen[] {
  const rand = createRng(331199);
  const motes: AmbientPollen[] = [];
  for (let i = 0; i < count; i++) {
    motes.push({
      xNorm: rand(),
      yNorm: 0.12 + rand() * 0.82,
      radius: 1.1 + rand() * 1.9,
      speedX: 0.008 + rand() * 0.014,
      speedY: -0.003 - rand() * 0.005,
      phase: rand() * Math.PI * 2,
      alpha: 0.22 + rand() * 0.34,
    });
  }
  return motes;
}

export default function LivingMeadowBackdrop({
  mood,
  activeTab = 'investing',
  isScanning = false,
}: LivingMeadowBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const moodRef = useRef<WorldMood>(mood ?? getCurrentWorldMood());
  const tabRef = useRef<string>(activeTab);
  const scanningRef = useRef<boolean>(isScanning);
  const staticRedrawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (mood) {
      moodRef.current = mood;
      staticRedrawRef.current?.();
    }
  }, [mood]);

  useEffect(() => {
    tabRef.current = activeTab;
    staticRedrawRef.current?.();
  }, [activeTab]);

  useEffect(() => {
    scanningRef.current = isScanning;
    staticRedrawRef.current?.();
  }, [isScanning]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let isDark = document.documentElement.classList.contains('dark');
    const getTargetPalette = () =>
      (isDark ? ATMO_PALETTES_DARK : ATMO_PALETTES_LIGHT)[moodRef.current];

    const blades = generateHorizonBlades(310);
    const ribbons = generateAmbientRibbons(6);
    const motes = generateAmbientPollen(24);
    const gusts: HorizonGustWave[] = [];
    const currentPal = cloneAtmo(getTargetPalette());

    let width = window.innerWidth || 1280;
    let height = window.innerHeight || 820;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const syncSize = () => {
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    syncSize();

    const pointer = {
      active: false,
      x: width * 0.5,
      y: height * 0.5,
      targetX: width * 0.5,
      targetY: height * 0.5,
      vx: 0,
    };

    let scrollY = window.scrollY || 0;
    let currentHorizonHeight = 68;

    const handlePointerMove = (e: PointerEvent) => {
      pointer.active = true;
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
    };
    const handlePointerLeave = () => {
      pointer.active = false;
    };
    const handleScroll = () => {
      scrollY = window.scrollY || 0;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('blur', handlePointerLeave);
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', syncSize, { passive: true });

    // Watch html.dark class toggles for smooth Sunlit Meadow <-> Moonlit Pine transitions
    const themeObserver = new MutationObserver(() => {
      const nextDark = document.documentElement.classList.contains('dark');
      if (nextDark !== isDark) {
        isDark = nextDark;
        staticRedrawRef.current?.();
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    // Listen to global meadow world gusts & mood updates
    const unsubscribeWorld = subscribeMeadowEvents({
      onMoodChange: (nextMood) => {
        moodRef.current = nextMood;
        staticRedrawRef.current?.();
      },
      onWindGust: (gust) => {
        if (gusts.length >= 5) gusts.shift();
        gusts.push({
          originXNorm: gust.xNorm,
          frontNorm: 0,
          direction: gust.direction,
          strength: gust.strength,
          age: 0,
          duration: 1.75,
          tint: gust.tint,
        });

        for (let i = 0; i < 4; i++) {
          if (ribbons.length >= 16) break;
          ribbons.push({
            xNorm: gust.direction === 1 ? -0.14 - i * 0.06 : clamp(gust.xNorm - 0.1, -0.1, 0.85),
            yNorm: 0.16 + i * 0.21 + (Math.random() - 0.5) * 0.08,
            lenNorm: 0.16 + Math.random() * 0.14,
            speed: 0.28 + Math.random() * 0.16,
            amp: 7 + Math.random() * 10,
            freq: 3.0 + Math.random() * 2.0,
            phase: Math.random() * Math.PI * 2,
            opacity: 0.24 + Math.random() * 0.14,
            width: 1.5 + Math.random() * 0.9,
            temporary: true,
            age: 0,
            duration: 1.45 + Math.random() * 0.35,
            tint: gust.tint,
          });
        }
      },
    });

    const motionQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reducedMotion = motionQuery ? motionQuery.matches : false;

    let rafId: number | null = null;
    let lastTime = performance.now();
    let elapsed = 0;

    const render = (t: number, dt: number) => {
      const w = width;
      const h = height;
      const pal = currentPal;

      // Smoothly blend atmospheric palette by mood & light/dark theme
      const targetPal = getTargetPalette();
      const palBlend = reducedMotion ? 1 : 1 - Math.exp(-dt * 4.2);
      lerpAtmoInPlace(pal, targetPal, palBlend);

      const targetHeight = scrollY > 180 ? 74 : 66;
      currentHorizonHeight +=
        (targetHeight - currentHorizonHeight) * (reducedMotion ? 1 : 1 - Math.exp(-dt * 4.5));

      const windScale = scanningRef.current || moodRef.current === 'scanning' ? 1.52 : 1.0;

      // Smooth pointer tracking
      const prevPx = pointer.x;
      const pEase = 1 - Math.exp(-dt * 11);
      pointer.x += (pointer.targetX - pointer.x) * pEase;
      pointer.y += (pointer.targetY - pointer.y) * pEase;
      const instVx = dt > 0.001 ? (pointer.x - prevPx) / dt : 0;
      pointer.vx += (clamp(instVx, -750, 750) - pointer.vx) * (1 - Math.exp(-dt * 6.5));

      // Advance global wind-gust waves
      for (let i = gusts.length - 1; i >= 0; i--) {
        const g = gusts[i];
        g.age += dt;
        g.frontNorm += (0.72 + g.strength * 0.25) * dt;
        if (g.age >= g.duration || g.frontNorm > 1.5) {
          gusts.splice(i, 1);
        }
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Atmospheric meadow-sky wash
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0.0, rgbStr(pal.bgTop));
      bgGrad.addColorStop(0.36, rgbStr(pal.bgMid));
      bgGrad.addColorStop(0.74, rgbStr(pal.bgLower));
      bgGrad.addColorStop(1.0, rgbStr(pal.bgBottom));
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Subtle warm sunlit morning bloom (or serene moonlit silver-mint bloom in dark mode)
      const sunGlow = ctx.createRadialGradient(
        w * 0.86,
        h * 0.14,
        0,
        w * 0.86,
        h * 0.14,
        w * 0.52
      );
      sunGlow.addColorStop(0.0, rgbStr(pal.sunBloom, pal.sunBloomAlpha));
      sunGlow.addColorStop(0.55, rgbStr(pal.sunBloom, pal.sunBloomAlpha * 0.28));
      sunGlow.addColorStop(1.0, rgbStr(pal.sunBloom, 0));
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, w, h * 0.72);

      const windTime = reducedMotion ? 1.2 : t;

      // 2. Ambient silk wind streamlines across viewport
      if (!reducedMotion) {
        for (let i = ribbons.length - 1; i >= 0; i--) {
          const sl = ribbons[i];
          sl.xNorm += sl.speed * windScale * dt;
          if (sl.temporary) {
            sl.age += dt;
            if (sl.age >= sl.duration || sl.xNorm > 1.28) {
              ribbons.splice(i, 1);
              continue;
            }
          } else if (sl.xNorm - sl.lenNorm > 1.15) {
            sl.xNorm = -0.18 - Math.random() * 0.16;
            sl.yNorm = 0.14 + Math.random() * 0.68;
          }

          const lifeFade = sl.temporary
            ? Math.sin(clamp(sl.age / sl.duration, 0, 1) * Math.PI)
            : clamp(Math.sin(clamp((sl.xNorm + 0.15) / 1.3, 0, 1) * Math.PI) * 1.3, 0, 1);
          const alpha = sl.opacity * lifeFade * (isDark ? 0.72 : 1.0);
          if (alpha < 0.01) continue;

          const startX = (sl.xNorm - sl.lenNorm) * w;
          const endX = sl.xNorm * w;
          const baseY = sl.yNorm * h;
          const rgb = sl.temporary ? tintRgb(sl.tint, isDark) : pal.streamline;

          const grad = ctx.createLinearGradient(startX, baseY, endX, baseY);
          grad.addColorStop(0.0, rgbStr(rgb, 0));
          grad.addColorStop(0.3, rgbStr(rgb, alpha * 0.9));
          grad.addColorStop(0.75, rgbStr(rgb, alpha));
          grad.addColorStop(1.0, rgbStr(rgb, 0));

          ctx.beginPath();
          const steps = 10;
          for (let s = 0; s <= steps; s++) {
            const frac = s / steps;
            const px = startX + (endX - startX) * frac;
            const py =
              baseY + Math.sin(frac * sl.freq + t * 1.85 + sl.phase) * sl.amp - frac * 7;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = grad;
          ctx.lineWidth = sl.width;
          ctx.lineCap = 'round';
          ctx.stroke();
        }

        // 3. Floating golden-sage pollen motes (or calm firefly motes in dark mode)
        for (let i = 0; i < motes.length; i++) {
          const m = motes[i];
          m.xNorm = (m.xNorm + m.speedX * windScale * dt) % 1.04;
          m.yNorm += (m.speedY + Math.sin(t * 1.3 + m.phase) * 0.005) * dt;
          if (m.yNorm < 0.06) m.yNorm = 0.94;
          if (m.yNorm > 0.96) m.yNorm = 0.14;

          const px = (m.xNorm - 0.02) * w;
          const py = m.yNorm * h;
          const pulse = 0.52 + 0.48 * Math.sin(t * 2.1 + m.phase);
          ctx.beginPath();
          ctx.arc(px, py, m.radius, 0, Math.PI * 2);
          ctx.fillStyle = rgbStr(pal.pollen, m.alpha * pulse * (isDark ? 0.65 : 1.0));
          ctx.fill();
        }
      }

      // 4. Living interactive bottom meadow grass horizon
      const horizonH = currentHorizonHeight;

      const hillGrad = ctx.createLinearGradient(0, h - horizonH * 0.65, 0, h);
      hillGrad.addColorStop(0.0, rgbStr(pal.grassClover, isDark ? 0.18 : 0.24));
      hillGrad.addColorStop(0.55, rgbStr(pal.grassMid, isDark ? 0.48 : 0.58));
      hillGrad.addColorStop(1.0, rgbStr(pal.hillBase, isDark ? 0.84 : 0.85));

      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, h - horizonH * 0.42);
      ctx.bezierCurveTo(
        w * 0.25,
        h - horizonH * 0.16,
        w * 0.72,
        h - horizonH * 0.2,
        w,
        h - horizonH * 0.46
      );
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = hillGrad;
      ctx.fill();

      const topY = h - horizonH * 1.45;
      const g0 = ctx.createLinearGradient(0, h, 0, topY);
      g0.addColorStop(0.0, rgbStr(pal.grassRoot, 0.72));
      g0.addColorStop(0.55, rgbStr(pal.grassMid, 0.64));
      g0.addColorStop(1.0, rgbStr(pal.grassClover, 0.48));

      const g1 = ctx.createLinearGradient(0, h, 0, topY);
      g1.addColorStop(0.0, rgbStr(pal.grassRoot, 0.82));
      g1.addColorStop(0.46, rgbStr(pal.grassMid, 0.78));
      g1.addColorStop(0.86, rgbStr(pal.grassClover, 0.68));
      g1.addColorStop(1.0, rgbStr(pal.grassTip, 0.62));

      const g2 = ctx.createLinearGradient(0, h, 0, topY);
      g2.addColorStop(0.0, rgbStr(pal.grassMid, 0.88));
      g2.addColorStop(0.45, rgbStr(pal.grassClover, 0.84));
      g2.addColorStop(0.85, rgbStr(pal.grassTip, 0.82));
      g2.addColorStop(1.0, rgbStr(pal.grassSpecular, 0.78));

      const g3 = ctx.createLinearGradient(0, h, 0, topY);
      g3.addColorStop(0.0, rgbStr(pal.grassMid, 0.86));
      g3.addColorStop(0.38, rgbStr(pal.grassTip, 0.86));
      g3.addColorStop(1.0, rgbStr(pal.grassSpecular, 0.88));

      const grads = [g0, g1, g2, g3];
      const pointerNearBottom = pointer.active && !reducedMotion && pointer.y > h - 220;
      const interactR = 155;
      const interactRSq = interactR * interactR;
      const specLines: number[] = [];

      for (let i = 0; i < blades.length; i++) {
        const b = blades[i];
        const baseX = b.xNorm * w;
        const baseY = h + 4 - b.baseOffset;
        const bladeH = horizonH * b.heightFactor;

        const gustA = Math.pow(0.5 + 0.5 * Math.sin(b.xNorm * 5.2 - windTime * 2.15), 2.4);
        const gustB = Math.pow(0.5 + 0.5 * Math.sin(b.xNorm * 9.6 - windTime * 3.4 + 1.7), 2.0) * 0.5;
        const gustStrength = (gustA + gustB) * windScale;
        const ambientSway = Math.sin(b.xNorm * 3.4 - windTime * 1.35) * 0.36;
        const flutter = Math.sin(windTime * 3.2 + b.phase * 2.9) * 0.1;

        const targetAngle =
          b.naturalLean + (ambientSway * 0.32 + gustStrength * 0.62 + flutter) / b.stiffness;

        let cursorForce = 0;
        if (pointerNearBottom) {
          const approxTipX = baseX + Math.sin(b.angle) * bladeH * 0.75;
          const approxTipY = baseY - Math.cos(b.angle) * bladeH * 0.75;
          const dx = approxTipX - pointer.x;
          const dy = approxTipY - pointer.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < interactRSq) {
            const dist = Math.sqrt(distSq);
            const infl = Math.pow(1 - dist / interactR, 1.65);
            const pushDir = dx >= 0 ? 1 : -1;
            cursorForce = ((pushDir * 18 + (pointer.vx / 480) * 24) * infl) / b.stiffness;
          }
        }

        let gustImpulse = 0;
        let gustHighlight = 0;
        for (let gIdx = 0; gIdx < gusts.length; gIdx++) {
          const g = gusts[gIdx];
          const fade = 1 - clamp(g.age / g.duration, 0, 1);
          let distFromWave: number;
          let dir: number;
          if (g.direction === 0) {
            const distFromOrigin = Math.abs(b.xNorm - g.originXNorm);
            distFromWave = Math.abs(distFromOrigin - g.frontNorm * 0.85);
            dir = b.xNorm >= g.originXNorm ? 1 : -1;
          } else if (g.direction === 1) {
            const waveX = g.originXNorm - 0.15 + g.frontNorm * 1.15;
            distFromWave = Math.abs(b.xNorm - waveX);
            dir = 1;
          } else {
            const waveX = g.originXNorm + 0.15 - g.frontNorm * 1.15;
            distFromWave = Math.abs(b.xNorm - waveX);
            dir = -1;
          }

          if (distFromWave < 0.16) {
            const bandInfl = (1 - distFromWave / 0.16) * g.strength * fade;
            gustImpulse += (dir * 38 * bandInfl) / b.stiffness;
            gustHighlight = Math.max(gustHighlight, bandInfl);
          }
        }

        if (reducedMotion) {
          b.angle = targetAngle;
          b.angularVel = 0;
        } else {
          const k = 26 * b.stiffness;
          const c = 5.2;
          const accel = -k * (b.angle - targetAngle) - c * b.angularVel + cursorForce + gustImpulse;
          b.angularVel += accel * dt;
          b.angle = clamp(b.angle + b.angularVel * dt, -1.28, 1.28);
        }

        const sinA = Math.sin(b.angle);
        const cosA = Math.cos(b.angle * 0.84);
        const tipX = baseX + sinA * bladeH;
        const tipY = baseY - cosA * bladeH;
        const ctrlX = baseX + sinA * bladeH * b.curveBias;
        const ctrlY = baseY - bladeH * 0.54;
        const halfW = b.baseWidth;

        ctx.fillStyle = grads[b.tone];
        ctx.beginPath();
        ctx.moveTo(baseX - halfW, baseY);
        ctx.quadraticCurveTo(ctrlX - halfW * 0.42, ctrlY, tipX, tipY);
        ctx.quadraticCurveTo(ctrlX + halfW * 0.48, ctrlY, baseX + halfW, baseY);
        ctx.closePath();
        ctx.fill();

        if (b.layer === 2 && (gustStrength > 0.58 || gustHighlight > 0.18)) {
          specLines.push(
            ctrlX + (tipX - ctrlX) * 0.45,
            ctrlY + (tipY - ctrlY) * 0.45,
            tipX,
            tipY
          );
        }
      }

      if (specLines.length > 0) {
        ctx.beginPath();
        for (let i = 0; i < specLines.length; i += 4) {
          ctx.moveTo(specLines[i], specLines[i + 1]);
          ctx.lineTo(specLines[i + 2], specLines[i + 3]);
        }
        ctx.strokeStyle = rgbStr(pal.grassSpecular, isDark ? 0.36 : 0.52);
        ctx.lineWidth = 1.1;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      if (document.hidden) {
        lastTime = now;
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const dt = Math.min(0.045, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      render(elapsed, dt);

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    const startOrRender = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTime = performance.now();
      if (reducedMotion) {
        render(elapsed, 0.016);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      startOrRender();
    };

    staticRedrawRef.current = () => {
      if (reducedMotion) {
        render(elapsed, 0.016);
      }
    };

    if (motionQuery) {
      motionQuery.addEventListener('change', handleMotionChange);
    }

    startOrRender();

    return () => {
      staticRedrawRef.current = null;
      themeObserver.disconnect();
      unsubscribeWorld();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('blur', handlePointerLeave);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', syncSize);
      if (motionQuery) {
        motionQuery.removeEventListener('change', handleMotionChange);
      }
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none veld-backdrop-fallback"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
}
