/**
 * Water that moves: foam round the swimmers, wakes, drops in the air and the comic shouts
 * (¡PAM!, ¡ZAS!). Everything is world-space and pooled; the drawings are made with code, once.
 */
import { Container, ImageSource, Rectangle, Sprite, Texture } from 'pixi.js';
import { LIFT, SIN, type Camera } from './camera';

const INK = '#0a1230';

export interface EffectTextures {
  ring: Texture;
  foam: Texture;
  drop: Texture;
  shade: Texture;
  aura: Texture;
  aim: Texture;
  pam: Texture;
  zas: Texture;
}
let textures: EffectTextures | null = null;

/** Drawn on first use: the lettering needs the fonts loaded. */
export function effectTextures(): EffectTextures {
  if (textures) return textures;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  const at = (x: number, y: number, draw: () => void): void => {
    g.save();
    g.translate(x, y);
    draw();
    g.restore();
  };
  // Broken ring of disturbed water.
  at(128, 128, () => {
    for (const [width, color] of [[15, INK], [9, '#fff']] as const) {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.lineCap = 'round';
      for (let k = 0; k < 5; k++) {
        g.beginPath();
        for (let a = 0; a < 1.02; a += 0.06) {
          const r = 96 + 5 * Math.sin(a * 9 + k);
          g.lineTo(Math.cos(k * 1.2566 + a) * r, Math.sin(k * 1.2566 + a) * r);
        }
        g.stroke();
      }
    }
  });
  // Foam: a puff with a hole.
  at(384, 128, () => {
    for (const [grow, color] of [[6, INK], [0, '#fff']] as const) {
      g.fillStyle = color;
      for (let k = 0; k < 11; k++) {
        const r = 58 + (k % 3) * 9;
        g.beginPath();
        g.arc(Math.cos(k * 0.571) * r, Math.sin(k * 0.571) * r, 20 + (k % 4) * 5 + grow, 0, 7);
        g.fill();
      }
    }
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.ellipse(0, 0, 44, 40, 0, 0, 7);
    g.fill();
  });
  at(560, 64, () => {
    g.fillStyle = INK;
    g.beginPath();
    g.arc(0, 0, 40, 0, 7);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(0, 0, 28, 0, 7);
    g.fill();
  });
  at(672, 64, () => {
    const soft = g.createRadialGradient(0, 0, 2, 0, 0, 46);
    soft.addColorStop(0, '#fff');
    soft.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = soft;
    g.fillRect(-48, -48, 96, 96);
  });
  at(848, 128, () => {
    const soft = g.createRadialGradient(0, 0, 20, 0, 0, 92);
    soft.addColorStop(0, 'rgba(255,255,255,.12)');
    soft.addColorStop(1, 'rgba(255,255,255,.42)');
    g.fillStyle = soft;
    g.beginPath();
    g.arc(0, 0, 92, 0, 7);
    g.fill();
    g.lineWidth = 17;
    g.strokeStyle = '#fff';
    g.stroke();
  });
  at(560, 176, () => {
    g.lineCap = 'round';
    for (const [w, c] of [[11, INK], [6, '#ffd23f']] as const) {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.beginPath();
      g.arc(0, 0, 24, 0, 7);
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        g.moveTo(x * 16, y * 16);
        g.lineTo(x * 38, y * 38);
      }
      g.stroke();
    }
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(0, 0, 5, 0, 7);
    g.fill();
  });
  ([['¡PAM!', '#ffd21f', '#ff3b30'], ['¡ZAS!', '#22c1ff', '#fff']] as const).forEach(([text, back, ink], k) => {
    at(k * 512 + 256, 384, () => {
      g.rotate(-0.09);
      const star = (r: number, color: string): void => {
        g.fillStyle = color;
        g.beginPath();
        for (let i = 0; i < 28; i++) {
          const a = (i / 28) * 6.2832;
          const q = i % 2 ? 0.74 : 1;
          g.lineTo(Math.cos(a) * r * q * 1.92, Math.sin(a) * r * q);
        }
        g.fill();
      };
      star(124, INK);
      star(113, back);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'italic 800 124px "Barlow Condensed", Impact, sans-serif';
      g.lineJoin = 'round';
      g.lineWidth = 22;
      g.strokeStyle = INK;
      g.strokeText(text, 0, 6);
      g.fillStyle = ink;
      g.fillText(text, 0, 6);
    });
  });
  const source = new ImageSource({ resource: canvas, scaleMode: 'linear' });
  const cut = (x: number, y: number, w: number, h = w): Texture => new Texture({ source, frame: new Rectangle(x, y, w, h) });
  textures = {
    ring: cut(16, 16, 224),
    foam: cut(272, 16, 224),
    drop: cut(512, 16, 96),
    shade: cut(624, 16, 96),
    aura: cut(736, 16, 224),
    aim: cut(512, 128, 96),
    pam: cut(0, 256, 512, 256),
    zas: cut(512, 256, 512, 256),
  };
  return textures;
}

/** Lays a round sprite flat on the water. */
export function layFlat(sprite: Sprite, camera: Camera, x: number, y: number, radius: number): void {
  const p = camera.project(x, y);
  sprite.position.set(p.x, p.y);
  const size = (radius * 2 * p.k) / sprite.texture.width;
  sprite.scale.set(size, size * SIN);
}

interface Drop {
  sprite: Sprite;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
}
interface Puff {
  sprite: Sprite;
  x: number;
  y: number;
  radius: number;
  age: number;
  life: number;
}
interface Shout {
  sprite: Sprite;
  x: number;
  y: number;
  z: number;
  age: number;
  life: number;
  width: number;
}

export class WaterEffects {
  /** On the water, under the bodies. */
  readonly foam = new Container();
  /** In the air, over them. */
  readonly air = new Container();
  private readonly drops: Drop[] = [];
  private readonly idleDrops: Drop[] = [];
  private readonly puffs: Puff[] = [];
  private readonly idlePuffs: Puff[] = [];
  private readonly shouts: Shout[] = [];
  /** 0–1, from the quality level. */
  amount = 1;

  constructor(private readonly random: () => number) {}

  puff(x: number, y: number, radius: number, life: number): void {
    let p = this.idlePuffs.pop();
    if (!p) {
      const sprite = new Sprite(effectTextures().foam);
      sprite.anchor.set(0.5);
      this.foam.addChild(sprite);
      p = { sprite, x, y, radius, age: 0, life };
    }
    Object.assign(p, { x, y, radius, age: 0, life });
    p.sprite.visible = true;
    this.puffs.push(p);
  }

  drip(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number): void {
    let d = this.idleDrops.pop();
    if (!d) {
      const sprite = new Sprite(effectTextures().drop);
      sprite.anchor.set(0.5);
      this.air.addChild(sprite);
      d = { sprite, x, y, z, vx, vy, vz, age: 0, life, size };
    }
    Object.assign(d, { x, y, z, vx, vy, vz, age: 0, life, size });
    d.sprite.visible = true;
    this.drops.push(d);
  }

  /** Water thrown up: `strength` 0–1. */
  splash(x: number, y: number, strength: number, z = 0.05): void {
    const r = this.random;
    const power = 0.7 + strength * 1.6;
    const n = Math.round((5 + strength * 20) * this.amount);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const v = power * (0.4 + r());
      this.drip(x, y, z, Math.cos(a) * v * 0.7, Math.sin(a) * v * 0.45, v * (0.9 + r() * 0.9), 0.045 + r() * 0.07, 1.3);
    }
    if (strength > 0.12) this.puff(x, y, 0.3 + strength * 0.42, 0.7 + strength * 0.5);
  }

  /** What a swimmer leaves behind him. */
  wake(x: number, y: number, speed: number): void {
    const r = this.random;
    this.puff(x + (r() - 0.5) * 0.2, y, 0.16 + 0.07 * speed, 0.75);
    if (this.amount > 0.4 && r() < 0.6) this.drip(x + (r() - 0.5) * 0.6, y + 0.1, 0.05, (r() - 0.5) * 1.2, 0, 1 + r() * 1.5, 0.04 + r() * 0.04, 0.7);
  }

  shout(kind: 'pam' | 'zas', x: number, y: number, z: number, width: number, life: number): void {
    for (const s of this.shouts) s.sprite.destroy();
    this.shouts.length = 0;
    const sprite = new Sprite(effectTextures()[kind]);
    sprite.anchor.set(0.5);
    this.air.addChild(sprite);
    this.shouts.push({ sprite, x, y, z, age: 0, life, width });
  }

  render(camera: Camera, dt: number): void {
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i] as Puff;
      p.age += dt;
      const f = p.age / p.life;
      if (f >= 1) {
        p.sprite.visible = false;
        this.puffs.splice(i, 1);
        this.idlePuffs.push(p);
        continue;
      }
      // Opens fast, closes slowly: ink does not fade, it shrinks.
      layFlat(p.sprite, camera, p.x, p.y, p.radius * Math.sin(Math.PI * Math.min(1, 0.22 + f * 0.78)) * 1.1);
    }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i] as Drop;
      d.age += dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.vz -= 9.8 * dt;
      if (d.age >= d.life || (d.z < 0 && d.vz < 0)) {
        d.sprite.visible = false;
        this.drops.splice(i, 1);
        this.idleDrops.push(d);
        continue;
      }
      const p = camera.project(d.x, d.y, Math.max(0, d.z) * LIFT);
      d.sprite.position.set(p.x, p.y);
      d.sprite.scale.set((d.size * 2 * p.k) / 96);
    }
    for (let i = this.shouts.length - 1; i >= 0; i--) {
      const s = this.shouts[i] as Shout;
      s.age += dt;
      if (s.age >= s.life) {
        s.sprite.destroy();
        this.shouts.splice(i, 1);
        continue;
      }
      const pop = s.age < 0.12 ? 0.5 + s.age * 5 : 1.1 - Math.min(0.1, (s.age - 0.12) * 0.6);
      const p = camera.project(s.x, s.y, s.z);
      const margin = s.width / 2 + 10;
      s.sprite.position.set(Math.min(camera.width - margin, Math.max(margin, p.x)), Math.max(p.y, 90 + s.width / 4));
      s.sprite.scale.set((s.width * pop) / 512);
      s.sprite.alpha = Math.min(1, (s.life - s.age) * 7);
    }
  }

  clear(): void {
    for (const p of this.puffs) {
      p.sprite.visible = false;
      this.idlePuffs.push(p);
    }
    for (const d of this.drops) {
      d.sprite.visible = false;
      this.idleDrops.push(d);
    }
    for (const s of this.shouts) s.sprite.destroy();
    this.puffs.length = this.drops.length = this.shouts.length = 0;
  }
}
