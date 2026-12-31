/**
 * Hello 2027 — Adaptive Canvas Stars, Fireworks, Confetti & Floating Balloons
 * Respects prefers-reduced-motion & scales down particles on slower phones.
 */
const COLORS = ['#FF5A2C', '#FF3D9A', '#FFD23F', '#2FD0B5', '#FDF0D2', '#7893FF'];

const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const isLowPower =
  (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
  (navigator.deviceMemory && navigator.deviceMemory <= 3);

const PERF_SCALE = reducedMotion ? 0.25 : isLowPower ? 0.55 : 1;

export class FxEngine {
  constructor() {
    this.starCanvas = document.getElementById('bg-stars-canvas');
    this.fxCanvas = document.getElementById('fx-canvas');
    this.balloonLayer = document.getElementById('balloon-layer');
    this.sCtx = this.starCanvas.getContext('2d');
    this.fCtx = this.fxCanvas.getContext('2d');

    this.stars = [];
    this.particles = [];
    this.shootingStars = [];
    this.fxRunning = false;

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this._initStars();
    this._starsPaused = false;
    if (!reducedMotion) {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this._starsPaused = true;
        } else if (this._starsPaused) {
          this._starsPaused = false;
          this._loopStars();
        }
      });
      this._loopStars();
    } else {
      this._drawStarsStatic();
    }
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    [this.starCanvas, this.fxCanvas].forEach((c) => {
      c.width = Math.floor(w * dpr);
      c.height = Math.floor(h * dpr);
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
    });
    this.w = w;
    this.h = h;
    this.sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.fCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _initStars() {
    const count = Math.max(24, Math.floor(58 * PERF_SCALE));
    this.stars = Array.from({ length: count }, () => ({
      x: Math.random() * this.w,
      y: Math.random() * this.h,
      r: Math.random() * 2 + 0.7,
      phase: Math.random() * Math.PI * 2,
      speed: 0.015 + Math.random() * 0.025,
      vy: -0.06 - Math.random() * 0.14,
      color: Math.random() > 0.72 ? '#F6D28B' : Math.random() > 0.45 ? '#C4B5FD' : '#F8FAFC',
    }));
  }

  _drawStarsStatic() {
    const ctx = this.sCtx;
    ctx.clearRect(0, 0, this.w, this.h);
    this.stars.forEach((s) => {
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  _loopStars() {
    if (this._starsPaused || document.hidden) {
      this._starsPaused = true;
      return;
    }
    const ctx = this.sCtx;
    ctx.clearRect(0, 0, this.w, this.h);
    for (const s of this.stars) {
      s.phase += s.speed;
      s.y += s.vy;
      if (s.y < -8) {
        s.y = this.h + 8;
        s.x = Math.random() * this.w;
      }
      const alpha = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(s.phase));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Occasional graceful shooting stars
    if (Math.random() < 0.008 && this.shootingStars.length < 2) {
      this.shootingStars.push({
        x: Math.random() * this.w * 0.75,
        y: Math.random() * this.h * 0.35,
        vx: 6 + Math.random() * 4,
        vy: 2.5 + Math.random() * 2,
        life: 1,
      });
    }
    for (let i = this.shootingStars.length - 1; i >= 0; i--) {
      const sh = this.shootingStars[i];
      sh.x += sh.vx;
      sh.y += sh.vy;
      sh.life -= 0.025;
      if (sh.life <= 0) {
        this.shootingStars.splice(i, 1);
        continue;
      }
      const grad = ctx.createLinearGradient(sh.x, sh.y, sh.x - sh.vx * 10, sh.y - sh.vy * 10);
      grad.addColorStop(0, `rgba(246,210,139,${sh.life * 0.9})`);
      grad.addColorStop(1, 'rgba(246,210,139,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(sh.x, sh.y);
      ctx.lineTo(sh.x - sh.vx * 10, sh.y - sh.vy * 10);
      ctx.stroke();
    }

    requestAnimationFrame(() => this._loopStars());
  }

  _ensureFxLoop() {
    if (this.fxRunning) return;
    this.fxRunning = true;
    const step = () => {
      const ctx = this.fCtx;
      ctx.clearRect(0, 0, this.w, this.h);

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.vx *= 0.985;
        p.rot += p.vRot;
        p.life -= p.decay;

        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === 'rect') {
          ctx.fillRect(-p.size, -p.size * 0.55, p.size * 2, p.size * 1.1);
          ctx.strokeStyle = '#1B1B24';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(-p.size, -p.size * 0.55, p.size * 2, p.size * 1.1);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#1B1B24';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
        ctx.restore();
      }

      if (this.particles.length > 0) {
        requestAnimationFrame(step);
      } else {
        ctx.clearRect(0, 0, this.w, this.h);
        this.fxRunning = false;
      }
    };
    requestAnimationFrame(step);
  }

  confettiBurst(normX = 0.5, normY = 0.5, baseCount = 42) {
    const count = Math.max(10, Math.floor(baseCount * PERF_SCALE));
    const cx = this.w * normX;
    const cy = this.h * normY;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.5 + Math.random() * 6.5;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3.2,
        gravity: 0.16,
        size: 3 + Math.random() * 4,
        rot: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 0.25,
        color: COLORS[i % COLORS.length],
        shape: Math.random() > 0.35 ? 'rect' : 'circle',
        life: 1,
        decay: 0.012 + Math.random() * 0.01,
      });
    }
    this._ensureFxLoop();
  }

  fireworksShow() {
    this.confettiBurst(0.5, 0.42, 60);
    setTimeout(() => this.confettiBurst(0.26, 0.28, 48), 220);
    setTimeout(() => this.confettiBurst(0.74, 0.26, 48), 480);
    setTimeout(() => this.confettiBurst(0.45, 0.22, 50), 820);
    if (!reducedMotion) {
      this.launchBalloons();
    }
  }

  launchBalloons() {
    const emojis = ['🎈', '🎉', '🎊', '💛', '💖'];
    const total = isLowPower ? 5 : 9;
    for (let i = 0; i < total; i++) {
      const el = document.createElement('span');
      el.className = 'balloon';
      el.textContent = emojis[i % emojis.length];
      el.style.left = `${8 + Math.random() * 82}%`;
      el.style.setProperty('--dur', `${4.2 + Math.random() * 2.5}s`);
      el.style.setProperty('--drift', `${(Math.random() - 0.5) * 60}px`);
      el.style.animationDelay = `${i * 0.18}s`;
      this.balloonLayer.appendChild(el);
      setTimeout(() => el.remove(), 7500);
    }
  }
}
