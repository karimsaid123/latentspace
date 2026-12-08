'use client';

import React, { useCallback, useEffect, useId, useRef } from 'react';
import {
  nextSpiritClickReaction,
  subscribeMeadowEvents,
  triggerWindGust,
  type SpiritReactionType,
  type WorldMood,
} from '@/lib/meadow-world';

export interface GuardianSpiritProps {
  mood?: WorldMood;
  progress?: number;
  size?: number;
  className?: string;
  /** 'hero' = full interactive centerpiece; 'mini' = TopBar interactive emblem */
  variant?: 'hero' | 'mini';
  /** Enables pointer eye-tracking, hover swell, and click spring reactions */
  interactive?: boolean;
  /** Optional click callback (called in addition to triggering meadow world gust) */
  onSpiritClick?: (reaction: SpiritReactionType) => void;
}

interface SpiritPalette {
  eyeFill: string;
  haloInner: string;
  haloMid: string;
  haloOuter: string;
  rimStroke: string;
  rimOpacity: number;
  ringColor: string;
  burstColor: string;
  glowFilterColor: string;
  glowOpacity: number;
}

const SPIRIT_PALETTES: Record<WorldMood, SpiritPalette> = {
  idle: {
    eyeFill: '#2E7E9F',
    haloInner: 'rgba(255, 255, 255, 0.72)',
    haloMid: 'rgba(218, 246, 232, 0.30)',
    haloOuter: 'rgba(180, 234, 212, 0)',
    rimStroke: '#FFFFFF',
    rimOpacity: 0.55,
    ringColor: 'rgba(255, 255, 255, 0.62)',
    burstColor: 'rgba(236, 252, 206, 0.85)',
    glowFilterColor: '#F6FFF9',
    glowOpacity: 0.78,
  },
  protected: {
    eyeFill: '#287A68',
    haloInner: 'rgba(255, 255, 255, 0.80)',
    haloMid: 'rgba(196, 245, 214, 0.36)',
    haloOuter: 'rgba(154, 230, 186, 0)',
    rimStroke: '#F0FFF4',
    rimOpacity: 0.72,
    ringColor: 'rgba(216, 252, 226, 0.66)',
    burstColor: 'rgba(194, 246, 204, 0.88)',
    glowFilterColor: '#E8FFF0',
    glowOpacity: 0.86,
  },
  scanning: {
    eyeFill: '#2678A2',
    haloInner: 'rgba(255, 255, 255, 0.82)',
    haloMid: 'rgba(188, 238, 250, 0.38)',
    haloOuter: 'rgba(150, 222, 242, 0)',
    rimStroke: '#E4FAFF',
    rimOpacity: 0.78,
    ringColor: 'rgba(226, 250, 255, 0.68)',
    burstColor: 'rgba(192, 244, 255, 0.90)',
    glowFilterColor: '#E0F8FF',
    glowOpacity: 0.9,
  },
  warning: {
    eyeFill: '#3B6F7A',
    haloInner: 'rgba(255, 248, 228, 0.76)',
    haloMid: 'rgba(246, 206, 134, 0.34)',
    haloOuter: 'rgba(240, 184, 102, 0)',
    rimStroke: '#F7CC82',
    rimOpacity: 0.82,
    ringColor: 'rgba(250, 220, 158, 0.58)',
    burstColor: 'rgba(252, 224, 154, 0.88)',
    glowFilterColor: '#FAD892',
    glowOpacity: 0.84,
  },
  critical: {
    eyeFill: '#426474',
    haloInner: 'rgba(255, 244, 236, 0.78)',
    haloMid: 'rgba(238, 162, 132, 0.36)',
    haloOuter: 'rgba(228, 136, 110, 0)',
    rimStroke: '#F0A488',
    rimOpacity: 0.86,
    ringColor: 'rgba(245, 174, 150, 0.62)',
    burstColor: 'rgba(248, 186, 162, 0.88)',
    glowFilterColor: '#F4AE96',
    glowOpacity: 0.86,
  },
};

const SPIRIT_BODY_PATH = [
  'M 60 22',
  'C 69.2 22, 76 29.2, 76 39',
  'C 76 48.2, 64.8 52.8, 64.8 59.5',
  'C 64.8 67.5, 71.5 55.5, 82 55.5',
  'C 89.6 55.5, 95.5 61.4, 95.5 69',
  'C 95.5 76.6, 89.3 82.5, 81.5 82.5',
  'C 74.5 82.5, 68.6 81.8, 68.6 86.5',
  'C 68.6 91.8, 64.9 95.5, 60 95.5',
  'C 55.1 95.5, 51.4 91.8, 51.4 86.5',
  'C 51.4 81.8, 45.5 82.5, 38.5 82.5',
  'C 30.7 82.5, 24.5 76.6, 24.5 69',
  'C 24.5 61.4, 30.4 55.5, 38 55.5',
  'C 48.5 55.5, 55.2 67.5, 55.2 59.5',
  'C 55.2 52.8, 44 48.2, 44 39',
  'C 44 29.2, 50.8 22, 60 22 Z',
].join(' ');

interface ActiveReactionState {
  type: SpiritReactionType;
  age: number;
  duration: number;
  launched: boolean;
  secondHopDone: boolean;
}

interface BurstRingState {
  active: boolean;
  age: number;
  duration: number;
  maxScale: number;
  tint: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function GuardianSpirit({
  mood = 'idle',
  progress = 0,
  size = 112,
  className = '',
  variant = 'hero',
  interactive = variant === 'hero',
  onSpiritClick,
}: GuardianSpiritProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const palette = SPIRIT_PALETTES[mood];
  const isMini = variant === 'mini' || size <= 44;

  const rootRef = useRef<HTMLButtonElement | HTMLDivElement | null>(null);
  const bodyGroupRef = useRef<SVGGElement | null>(null);
  const eyesOpenRef = useRef<SVGGElement | null>(null);
  const eyesHappyRef = useRef<SVGGElement | null>(null);
  const haloRef = useRef<SVGCircleElement | null>(null);
  const auraRingRef = useRef<SVGCircleElement | null>(null);
  const burstRing1Ref = useRef<SVGCircleElement | null>(null);
  const burstRing2Ref = useRef<SVGCircleElement | null>(null);

  const moodRef = useRef(mood);
  const interactiveRef = useRef(interactive);
  const isMiniRef = useRef(isMini);
  const paletteRef = useRef(palette);
  moodRef.current = mood;
  interactiveRef.current = interactive;
  isMiniRef.current = isMini;
  paletteRef.current = palette;

  // Mutable physics state (zero React re-renders per frame)
  const physRef = useRef({
    x: 0,
    vx: 0,
    y: 0,
    vy: 0,
    scaleX: 1,
    vScaleX: 0,
    scaleY: 1,
    vScaleY: 0,
    rot: 0,
    vRot: 0,
    eyeX: 0,
    vEyeX: 0,
    eyeY: 0,
    vEyeY: 0,
    haloScale: 1,
    vHaloScale: 0,
    hovered: false,
    pointerDx: 0,
    pointerDy: 0,
    pointerDist: 9999,
    pointerSeen: false,
    blinkTimer: 2.8,
    blinkPhase: 0,
    doubleBlinkQueued: false,
    happyEyesTimer: 0,
    reaction: null as ActiveReactionState | null,
    rings: [
      { active: false, age: 0, duration: 0.9, maxScale: 2.15, tint: palette.burstColor },
      { active: false, age: 0, duration: 1.15, maxScale: 2.45, tint: palette.burstColor },
    ] as [BurstRingState, BurstRingState],
  });

  const triggerAnimation = useCallback((reactionType: SpiritReactionType) => {
    const p = physRef.current;
    const mini = isMiniRef.current;
    const burstTint =
      reactionType === 'alert'
        ? 'rgba(244, 174, 146, 0.92)'
        : reactionType === 'scan_start'
          ? 'rgba(188, 244, 255, 0.92)'
          : reactionType === 'celebrate' || reactionType === 'bloom'
            ? 'rgba(196, 248, 206, 0.92)'
            : paletteRef.current.burstColor;

    p.rot = p.rot % 360;

    if (reactionType === 'hop') {
      p.scaleX = 1.24;
      p.scaleY = 0.76;
      p.vScaleX = 0;
      p.vScaleY = 0;
      p.y += mini ? 2.5 : 4.5;
      p.happyEyesTimer = 0.72;
      p.reaction = { type: 'hop', age: 0, duration: 0.95, launched: false, secondHopDone: false };
      p.rings[0] = {
        active: true,
        age: 0,
        duration: 0.85,
        maxScale: mini ? 1.85 : 2.15,
        tint: burstTint,
      };
    } else if (reactionType === 'twirl') {
      p.scaleX = 1.16;
      p.scaleY = 0.84;
      p.vy -= mini ? 62 : 115;
      p.vRot = 0;
      p.happyEyesTimer = 0.55;
      p.reaction = { type: 'twirl', age: 0, duration: 0.92, launched: false, secondHopDone: false };
      p.rings[0] = {
        active: true,
        age: 0,
        duration: 0.9,
        maxScale: mini ? 1.9 : 2.25,
        tint: burstTint,
      };
    } else if (reactionType === 'bloom') {
      p.scaleX = 0.9;
      p.scaleY = 0.9;
      p.vScaleX = 3.2;
      p.vScaleY = 3.2;
      p.haloScale = 1.28;
      p.happyEyesTimer = 0.65;
      p.reaction = { type: 'bloom', age: 0, duration: 1.05, launched: true, secondHopDone: false };
      p.rings[0] = {
        active: true,
        age: 0,
        duration: 0.92,
        maxScale: mini ? 1.95 : 2.25,
        tint: burstTint,
      };
      p.rings[1] = {
        active: true,
        age: -0.14,
        duration: 1.08,
        maxScale: mini ? 2.15 : 2.55,
        tint: 'rgba(255, 255, 255, 0.82)',
      };
    } else if (reactionType === 'wave') {
      p.vRot = -240;
      p.vy -= mini ? 34 : 58;
      p.blinkPhase = 0.001;
      p.doubleBlinkQueued = true;
      p.reaction = { type: 'wave', age: 0, duration: 0.85, launched: true, secondHopDone: false };
      p.rings[0] = {
        active: true,
        age: 0,
        duration: 0.78,
        maxScale: mini ? 1.75 : 1.95,
        tint: burstTint,
      };
    } else if (reactionType === 'celebrate') {
      p.scaleX = 1.22;
      p.scaleY = 0.78;
      p.happyEyesTimer = 1.1;
      p.reaction = {
        type: 'celebrate',
        age: 0,
        duration: 1.18,
        launched: false,
        secondHopDone: false,
      };
      p.rings[0] = {
        active: true,
        age: 0,
        duration: 0.95,
        maxScale: mini ? 1.95 : 2.3,
        tint: burstTint,
      };
      p.rings[1] = {
        active: true,
        age: -0.18,
        duration: 1.12,
        maxScale: mini ? 2.1 : 2.55,
        tint: 'rgba(244, 248, 184, 0.85)',
      };
    } else if (reactionType === 'scan_start') {
      p.scaleX = 0.9;
      p.scaleY = 1.14;
      p.vy -= mini ? 55 : 98;
      p.haloScale = 1.24;
      p.reaction = {
        type: 'scan_start',
        age: 0,
        duration: 0.95,
        launched: true,
        secondHopDone: false,
      };
      p.rings[0] = {
        active: true,
        age: 0,
        duration: 0.95,
        maxScale: mini ? 1.9 : 2.35,
        tint: burstTint,
      };
      p.rings[1] = {
        active: true,
        age: -0.16,
        duration: 1.15,
        maxScale: mini ? 2.1 : 2.6,
        tint: 'rgba(220, 248, 255, 0.78)',
      };
    } else if (reactionType === 'alert') {
      p.vx = mini ? 85 : 145;
      p.scaleX = 1.08;
      p.scaleY = 0.94;
      p.reaction = { type: 'alert', age: 0, duration: 0.65, launched: true, secondHopDone: false };
      p.rings[0] = {
        active: true,
        age: 0,
        duration: 0.85,
        maxScale: mini ? 1.85 : 2.1,
        tint: burstTint,
      };
    }
  }, []);

  useEffect(() => {
    return subscribeMeadowEvents({
      onSpiritReaction: (reaction) => {
        triggerAnimation(reaction);
      },
    });
  }, [triggerAnimation]);

  useEffect(() => {
    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reducedMotion = motionQuery ? motionQuery.matches : false;

    const handlePointerMove = (e: PointerEvent) => {
      if (!interactiveRef.current) return;
      const el = rootRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const p = physRef.current;
      p.pointerDx = dx;
      p.pointerDy = dy;
      p.pointerDist = Math.hypot(dx, dy);
      p.pointerSeen = true;
    };

    const handleWindowBlur = () => {
      physRef.current.pointerSeen = false;
      physRef.current.hovered = false;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('blur', handleWindowBlur);

    let rafId: number | null = null;
    let lastTime = performance.now();
    let elapsed = 0;

    const applyDom = (t: number) => {
      const p = physRef.current;
      const mini = isMiniRef.current;
      const activeMood = moodRef.current;

      const idleAmpY = reducedMotion ? 0 : mini ? 1.6 : activeMood === 'scanning' ? 5.8 : 4.8;
      const idleAmpX = reducedMotion ? 0 : mini ? 0.5 : 1.7;
      const idleAmpRot = reducedMotion ? 0 : mini ? 1.2 : 1.9;
      const idleY = Math.sin(t * 1.45) * idleAmpY;
      const idleX = Math.cos(t * 0.72) * idleAmpX;
      const idleRot = Math.sin(t * 1.05) * idleAmpRot;

      const tx = idleX + p.x;
      const ty = idleY + p.y;
      const rot = idleRot + p.rot;

      if (bodyGroupRef.current) {
        bodyGroupRef.current.setAttribute(
          'transform',
          `translate(${(60 + tx).toFixed(2)} ${(60 + ty).toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${p.scaleX.toFixed(3)} ${p.scaleY.toFixed(3)}) translate(-60 -60)`
        );
      }

      const showHappy = p.happyEyesTimer > 0;
      const blinkScaleY =
        p.blinkPhase > 0
          ? Math.max(0.1, 1 - Math.sin(clamp(p.blinkPhase / 0.16, 0, 1) * Math.PI) * 0.9)
          : p.hovered
            ? 1.08
            : 1;

      if (eyesOpenRef.current) {
        eyesOpenRef.current.style.opacity = showHappy ? '0' : '1';
        eyesOpenRef.current.setAttribute(
          'transform',
          `translate(${(60 + p.eyeX).toFixed(2)} ${(40.5 + p.eyeY).toFixed(2)}) scale(1 ${blinkScaleY.toFixed(3)}) translate(-60 -40.5)`
        );
      }
      if (eyesHappyRef.current) {
        eyesHappyRef.current.style.opacity = showHappy ? '1' : '0';
        eyesHappyRef.current.setAttribute(
          'transform',
          `translate(${(p.eyeX * 0.6).toFixed(2)} ${(p.eyeY * 0.6).toFixed(2)})`
        );
      }

      const haloBreath = reducedMotion
        ? 1
        : activeMood === 'warning' || activeMood === 'critical'
          ? 1 + Math.sin(t * 2.1) * 0.08
          : 1 + Math.sin(t * 1.35) * 0.055;
      const totalHaloScale = haloBreath * p.haloScale;
      if (haloRef.current) {
        haloRef.current.setAttribute(
          'transform',
          `translate(60 60) scale(${totalHaloScale.toFixed(3)}) translate(-60 -60)`
        );
      }
      if (auraRingRef.current) {
        auraRingRef.current.setAttribute(
          'transform',
          `translate(60 60) scale(${(haloBreath * (0.98 + (p.haloScale - 1) * 0.7)).toFixed(3)}) translate(-60 -60)`
        );
      }

      const ringEls = [burstRing1Ref.current, burstRing2Ref.current];
      for (let i = 0; i < 2; i++) {
        const ring = p.rings[i];
        const el = ringEls[i];
        if (!el) continue;
        if (!ring.active || ring.age < 0) {
          el.style.opacity = '0';
          continue;
        }
        const u = clamp(ring.age / ring.duration, 0, 1);
        const eased = 1 - Math.pow(1 - u, 2.4);
        const sc = 0.62 + eased * (ring.maxScale - 0.62);
        const op = Math.sin(u * Math.PI) * (1 - u * 0.35) * 0.82;
        el.setAttribute('transform', `translate(60 60) scale(${sc.toFixed(3)}) translate(-60 -60)`);
        el.setAttribute('stroke', ring.tint);
        el.style.opacity = op.toFixed(3);
      }
    };

    const step = (now: number) => {
      if (document.hidden) {
        lastTime = now;
        rafId = window.requestAnimationFrame(step);
        return;
      }

      const dt = Math.min(0.04, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      const p = physRef.current;
      const mini = isMiniRef.current;

      if (p.happyEyesTimer > 0) {
        p.happyEyesTimer = Math.max(0, p.happyEyesTimer - dt);
      }

      if (!reducedMotion) {
        if (p.blinkPhase > 0) {
          p.blinkPhase += dt;
          if (p.blinkPhase >= 0.16) {
            p.blinkPhase = 0;
            if (p.doubleBlinkQueued) {
              p.doubleBlinkQueued = false;
              p.blinkTimer = 0.11;
            } else {
              p.blinkTimer = 4.5 + Math.random() * 3.0;
            }
          }
        } else {
          p.blinkTimer -= dt;
          if (p.blinkTimer <= 0) {
            p.blinkPhase = 0.001;
          }
        }
      }

      for (let i = 0; i < 2; i++) {
        const ring = p.rings[i];
        if (!ring.active) continue;
        ring.age += dt;
        if (ring.age >= ring.duration) {
          ring.active = false;
        }
      }

      let targetEyeX = 0;
      let targetEyeY = 0;
      let targetDriftX = 0;
      let targetDriftY = 0;
      let targetTilt = 0;

      if (interactiveRef.current && p.pointerSeen && !reducedMotion) {
        const dist = Math.max(1, p.pointerDist);
        const reach = mini ? 180 : 280;
        const mag = clamp(dist / reach, 0, 1);
        const dirX = p.pointerDx / dist;
        const dirY = p.pointerDy / dist;

        targetEyeX = dirX * mag * 3.15;
        targetEyeY = dirY * mag * 2.35;

        if (dist < (mini ? 140 : 260)) {
          const proximity = 1 - dist / (mini ? 140 : 260);
          targetDriftX = dirX * proximity * (mini ? 2.0 : 4.2);
          targetDriftY = dirY * proximity * (mini ? 1.5 : 3.0);
          targetTilt = clamp(dirX * proximity * 5.6, -5.6, 5.6);
        }
      }

      let targetX = targetDriftX;
      let targetY = targetDriftY;
      let targetScaleX = p.hovered ? 1.07 : 1;
      let targetScaleY = p.hovered ? 1.07 : 1;
      let targetRot = targetTilt;
      let targetHalo = p.hovered ? 1.15 : 1;

      const rx = p.reaction;
      if (rx) {
        rx.age += dt;
        if (rx.type === 'hop') {
          if (!rx.launched && rx.age >= 0.075) {
            rx.launched = true;
            p.scaleX = 0.85;
            p.scaleY = 1.19;
            p.vy = mini ? -128 : -215;
          }
          if (rx.age < 0.075) {
            targetScaleX = 1.24;
            targetScaleY = 0.76;
            targetY = mini ? 3 : 6;
          }
        } else if (rx.type === 'celebrate') {
          if (!rx.launched && rx.age >= 0.07) {
            rx.launched = true;
            p.scaleX = 0.86;
            p.scaleY = 1.18;
            p.vy = mini ? -122 : -205;
          } else if (!rx.secondHopDone && rx.age >= 0.44) {
            rx.secondHopDone = true;
            p.scaleX = 0.88;
            p.scaleY = 1.15;
            p.vy = mini ? -96 : -158;
          }
          if (rx.age < 0.07) {
            targetScaleX = 1.22;
            targetScaleY = 0.78;
          }
        } else if (rx.type === 'twirl') {
          const progressU = clamp(rx.age / 0.72, 0, 1);
          targetRot = 360 * (1 - Math.pow(1 - progressU, 3));
          if (rx.age < 0.35) {
            targetY = mini ? -6 : -13;
          }
        } else if (rx.type === 'bloom') {
          if (rx.age < 0.28) {
            targetScaleX = 1.16;
            targetScaleY = 1.16;
            targetHalo = 1.34;
          }
        } else if (rx.type === 'wave') {
          const waveDecay = Math.exp(-rx.age * 3.8);
          targetRot = Math.sin(rx.age * 20) * 15 * waveDecay;
        } else if (rx.type === 'scan_start') {
          if (rx.age < 0.4) {
            targetY = mini ? -5 : -11;
            targetHalo = 1.28;
          }
        } else if (rx.type === 'alert') {
          const shiverDecay = Math.exp(-rx.age * 7.5);
          targetX = Math.sin(rx.age * 46) * (mini ? 3.5 : 6.5) * shiverDecay;
          targetHalo = 1.2;
        }

        if (rx.age >= rx.duration) {
          if (rx.type === 'twirl') {
            p.rot = p.rot - 360;
          }
          p.reaction = null;
        }
      }

      const springStep = (
        val: number,
        vel: number,
        target: number,
        k: number,
        c: number
      ): [number, number] => {
        const accel = -k * (val - target) - c * vel;
        const nv = vel + accel * dt;
        return [val + nv * dt, nv];
      };

      [p.x, p.vx] = springStep(p.x, p.vx, targetX, 220, 14);
      [p.y, p.vy] = springStep(p.y, p.vy, targetY, 210, 12.5);
      [p.scaleX, p.vScaleX] = springStep(p.scaleX, p.vScaleX, targetScaleX, 280, 15.5);
      [p.scaleY, p.vScaleY] = springStep(p.scaleY, p.vScaleY, targetScaleY, 280, 15.5);
      [p.rot, p.vRot] = springStep(p.rot, p.vRot, targetRot, 210, 14.5);
      [p.eyeX, p.vEyeX] = springStep(p.eyeX, p.vEyeX, targetEyeX, 180, 18);
      [p.eyeY, p.vEyeY] = springStep(p.eyeY, p.vEyeY, targetEyeY, 180, 18);
      [p.haloScale, p.vHaloScale] = springStep(p.haloScale, p.vHaloScale, targetHalo, 160, 14);

      applyDom(elapsed);
      rafId = window.requestAnimationFrame(step);
    };

    const start = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      lastTime = performance.now();
      if (reducedMotion) {
        applyDom(0);
      } else {
        rafId = window.requestAnimationFrame(step);
      }
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      start();
    };
    if (motionQuery) {
      motionQuery.addEventListener('change', handleMotionChange);
    }

    start();

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('blur', handleWindowBlur);
      if (motionQuery) {
        motionQuery.removeEventListener('change', handleMotionChange);
      }
    };
  }, []);

  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      const reaction = nextSpiritClickReaction();
      triggerAnimation(reaction);

      if (isMini) {
        triggerWindGust({
          xNorm: 0.14,
          yNorm: 0.92,
          strength: 1.32,
          direction: 1,
          tint: 'emerald',
        });
      } else {
        triggerWindGust({
          xNorm: 0.5,
          yNorm: 0.43,
          strength: reaction === 'bloom' ? 1.6 : 1.48,
          direction: 0,
          tint: reaction === 'bloom' ? 'emerald' : 'sunlit',
        });
      }

      onSpiritClick?.(reaction);
    },
    [isMini, onSpiritClick, triggerAnimation]
  );

  const clampedProgress = clamp(progress, 0, 100);
  const arcRadius = 49;
  const arcCircumference = 2 * Math.PI * arcRadius;
  const arcOffset = arcCircumference * (1 - clampedProgress / 100);

  const isScanning = mood === 'scanning';
  const isAlert = mood === 'warning' || mood === 'critical';
  const isProtected = mood === 'protected';

  const svgContent = (
    <>
      {!isMini && (
        <style>{`
          @keyframes veld-spirit-scan-ring-${uid} {
            0% { transform: scale(0.55); opacity: 0.72; }
            70% { opacity: 0.26; }
            100% { transform: scale(1.96); opacity: 0; }
          }
          .veld-spirit-ring-${uid} {
            animation: veld-spirit-scan-ring-${uid} 2.9s cubic-bezier(0.22, 0.61, 0.36, 1) infinite;
            transform-origin: 60px 60px;
          }
          @media (prefers-reduced-motion: reduce) {
            .veld-spirit-ring-${uid} { animation: none !important; }
          }
        `}</style>
      )}

      <svg
        viewBox="0 0 120 120"
        width={size}
        height={size}
        overflow="visible"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ display: 'block', overflow: 'visible' }}
      >
        <defs>
          <radialGradient id={`halo-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={palette.haloInner} />
            <stop offset="52%" stopColor={palette.haloMid} />
            <stop offset="100%" stopColor={palette.haloOuter} />
          </radialGradient>

          <linearGradient
            id={`body-${uid}`}
            x1="60"
            y1="20"
            x2="60"
            y2="98"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="72%" stopColor="#FBFFFC" />
            <stop offset="100%" stopColor="#EDF8F2" />
          </linearGradient>

          {!isMini && (
            <filter
              id={`glow-${uid}`}
              x="-60%"
              y="-60%"
              width="220%"
              height="220%"
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur in="SourceAlpha" stdDeviation="6.2" result="blurWide" />
              <feFlood
                floodColor={palette.glowFilterColor}
                floodOpacity={palette.glowOpacity}
                result="glowColor"
              />
              <feComposite in="glowColor" in2="blurWide" operator="in" result="softGlow" />

              <feGaussianBlur in="SourceAlpha" stdDeviation="2.1" result="blurTight" />
              <feFlood floodColor="#FFFFFF" floodOpacity="0.78" result="tightColor" />
              <feComposite in="tightColor" in2="blurTight" operator="in" result="tightGlow" />

              <feMerge>
                <feMergeNode in="softGlow" />
                <feMergeNode in="tightGlow" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          )}
        </defs>

        <circle
          ref={haloRef}
          cx="60"
          cy="60"
          r={isMini ? 50 : 58}
          fill={`url(#halo-${uid})`}
          opacity={isMini ? 0.55 : 1}
        />

        {!isMini && (isProtected || isAlert) && (
          <circle
            ref={auraRingRef}
            cx="60"
            cy="60"
            r="46"
            stroke={isAlert ? palette.rimStroke : palette.ringColor}
            strokeWidth={isAlert ? '1.6' : '1.3'}
            strokeOpacity={isAlert ? '0.48' : '0.52'}
          />
        )}

        {!isMini && isScanning && (
          <g>
            {[0, 0.96, 1.92].map((delay, idx) => (
              <circle
                key={idx}
                cx="60"
                cy="60"
                r="44"
                stroke={palette.ringColor}
                strokeWidth="1.55"
                className={`veld-spirit-ring-${uid}`}
                style={{ animationDelay: `${delay}s` }}
              />
            ))}
            {clampedProgress > 0 && (
              <circle
                cx="60"
                cy="60"
                r={arcRadius}
                stroke="rgba(255, 255, 255, 0.78)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray={arcCircumference}
                strokeDashoffset={arcOffset}
                transform="rotate(-90 60 60)"
                style={{ transition: 'stroke-dashoffset 280ms ease-out' }}
              />
            )}
          </g>
        )}

        <circle
          ref={burstRing1Ref}
          cx="60"
          cy="60"
          r="44"
          stroke={palette.burstColor}
          strokeWidth={isMini ? '2.4' : '1.9'}
          style={{ opacity: 0 }}
        />
        <circle
          ref={burstRing2Ref}
          cx="60"
          cy="60"
          r="40"
          stroke="#FFFFFF"
          strokeWidth={isMini ? '1.8' : '1.4'}
          style={{ opacity: 0 }}
        />

        <g ref={bodyGroupRef}>
          <path
            d={SPIRIT_BODY_PATH}
            fill={`url(#body-${uid})`}
            stroke={palette.rimStroke}
            strokeWidth={isMini ? '1.1' : isAlert ? '1.65' : '0.95'}
            strokeOpacity={palette.rimOpacity}
            filter={isMini ? undefined : `url(#glow-${uid})`}
            style={{ transition: 'stroke 500ms ease, stroke-opacity 500ms ease' }}
          />

          <ellipse
            cx="57.5"
            cy="28.5"
            rx="6.4"
            ry="2.6"
            fill="#FFFFFF"
            fillOpacity={isMini ? 0.45 : 0.65}
          />

          <g ref={eyesOpenRef}>
            <ellipse
              cx="54.6"
              cy="40.5"
              rx={isMini ? 3.1 : 2.65}
              ry={isMini ? 6.6 : 6.15}
              fill={palette.eyeFill}
              style={{ transition: 'fill 500ms ease' }}
            />
            <ellipse
              cx="65.4"
              cy="40.5"
              rx={isMini ? 3.1 : 2.65}
              ry={isMini ? 6.6 : 6.15}
              fill={palette.eyeFill}
              style={{ transition: 'fill 500ms ease' }}
            />
          </g>

          <g ref={eyesHappyRef} style={{ opacity: 0 }}>
            <path
              d="M 51.0 41.6 Q 54.6 36.2 58.2 41.6"
              stroke={palette.eyeFill}
              strokeWidth={isMini ? '3.1' : '2.7'}
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M 61.8 41.6 Q 65.4 36.2 69.0 41.6"
              stroke={palette.eyeFill}
              strokeWidth={isMini ? '3.1' : '2.7'}
              strokeLinecap="round"
              fill="none"
            />
          </g>
        </g>
      </svg>
    </>
  );

  if (!interactive) {
    return (
      <div
        ref={(node) => {
          rootRef.current = node;
        }}
        className={`relative inline-flex items-center justify-center select-none ${className}`}
        style={{ width: size, height: size }}
        role="img"
        aria-label={`Latent Space Spirit — status: ${mood}`}
      >
        {svgContent}
      </div>
    );
  }

  return (
    <button
      ref={(node) => {
        rootRef.current = node;
      }}
      type="button"
      onClick={handleClick}
      onPointerEnter={() => {
        physRef.current.hovered = true;
      }}
      onPointerLeave={() => {
        physRef.current.hovered = false;
      }}
      className={`relative inline-flex items-center justify-center select-none border-0 bg-transparent p-0 cursor-pointer pointer-events-auto rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EA456]/75 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent ${className}`}
      style={{ width: size, height: size }}
      aria-label={
        isMini
          ? 'Latent Space Spirit — click to send a meadow breeze'
          : `Interact with Latent Space Spirit (${mood}) — click to send a breeze across the meadow`
      }
      title={isMini ? 'Send a breeze across the meadow' : undefined}
    >
      {svgContent}
    </button>
  );
}
