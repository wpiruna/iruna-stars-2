/**
 * The AI that plays with the ball (GDD §15): circulates, orders drives, shoots when the chance
 * is worth it, breaks forward on the counter and starts it from the keeper. It sees exactly
 * what a player sees (the same pass risk and shot models) and acts through the same actions.
 * Style changes how it plays, difficulty how quick and how clean its decisions are.
 */
import { barFactor, clamp, lerp } from '../../core/math';
import type { Rng } from '../../core/rng';
import type { Style } from '../../data/model';
import type { Goal } from '../field';
import { toGoal } from '../attack/formation';
import { evaluatePass, type PassCandidate, type PassWorld } from '../attack/passing';
import type { AttackTuning, Swimmer } from '../attack/types';
import type { Difficulty } from '../duel/ai';
import type { AimSide, ShotMode } from '../shooting/model';
import { STYLE_KEY } from './defence';
import type { Play, PlayBook, PlayResult, PlayRun } from './plays';
import type { MatchTuning } from './types';

export type BrainAction =
  | { type: 'pass'; to: PassCandidate }
  | { type: 'shoot'; hold: number; side: AimSide; mode: ShotMode; fake?: { at: number; hold: number; side: AimSide } }
  /** The centre holds on with the ball, looking for the exclusion. */
  | { type: 'hold' }
  | { type: 'drive'; driver: Swimmer }
  | { type: 'none' };

export interface BrainView {
  time: number;
  phase: 'transition' | 'positional';
  holder: Swimmer;
  world: PassWorld;
  /** The goal being attacked. */
  goal: Goal;
  shotClock: number;
  drivesActive: number;
  /** Lateral position of the keeper they shoot at. */
  keeperU: number;
  /** Estimated chance that a shot by this player right now ends up in goal. */
  goalChance(shooter: Swimmer): number;
  /** There is a numerical advantage on the break. */
  advantage: boolean;
  /** A set piece: the throw must be a pass. */
  mustPass: boolean;
  /** A free throw outside 6 m: a direct shot is allowed right now (WP 7.5.1.2). */
  directShot: boolean;
  /** Attacking with a man more (6x5). */
  manUp: boolean;
  /** The centre has got to his place in front of the goal (just settled, he is still swimming there). */
  centreReady: boolean;
  /** Two on the one with the ball: whoever has been left alone is the one to look for. */
  doubled: boolean;
  /** 0–1: how often the player who defends jumps to block (they fake him more). */
  jumpy: number;
  /** The lesson on blocking: every shot is charged and comes without fakes, for him to see it. */
  teaching: boolean;
  /** 0–1: how often he puts a man in front of the centre (they lob him more). */
  fronting: number;
  /** The centre's duel, when the one with the ball is the centre. */
  post: { readonly post: number; readonly holding: number; readonly turned: boolean } | null;
}

export class Brain {
  private holder: Swimmer | null = null;
  private actAt = 0;
  private driveAt = -1;
  private lastPasser: Swimmer | null = null;
  private waits = 0;
  /** The centre has already thought of holding on with this ball. */
  private heldOn = false;
  /** He has already seen that his centre has won the place. */
  private sawCentre = false;
  /** He has already thought of sending him for it. */
  private askedCentre = false;
  /** When he got the ball. */
  private since = 0;
  /** The play they are running, and whether this attack has already had the chance to call one. */
  private run: PlayRun | null = null;
  private planned = false;
  /** Left alone by the one who has gone to help: if the ball gets to him he acts at once. */
  free: Swimmer | null = null;
  /** The play just called, for whoever wants to say it. */
  called: Play | null = null;
  /** They have already seen that two have gone for this ball. */
  private sawDouble = false;
  /** He has already thought of the lob to his centre. */
  private lobbed = false;
  private readonly style: MatchTuning['ia']['estilos'][(typeof STYLE_KEY)[Style]];
  private readonly level: MatchTuning['ia']['dificultad'][Difficulty];

  constructor(
    private readonly rng: Rng,
    private readonly t: MatchTuning,
    private readonly passTuning: AttackTuning['pase'],
    private readonly shot: { segundosCarga: number; zonaOptimaCentro: number; segundosTiroRapido: number },
    style: Style | undefined,
    difficulty: Difficulty,
    private readonly book: PlayBook | null = null,
  ) {
    this.style = t.ia.estilos[STYLE_KEY[style ?? 'balanced']];
    this.level = t.ia.dificultad[difficulty];
  }

  /** Forgets every plan (possession changed hands). */
  reset(): void {
    this.holder = null;
    this.lastPasser = null;
    this.driveAt = -1;
    this.waits = 0;
    this.run = null;
    this.planned = false;
  }

  /** How the attack ended, for the play that was called. */
  learn(result: PlayResult): void {
    this.book?.learn(result);
  }

  /** His man has gone for the ball and missed: whatever he was going to do, now. */
  hurry(at: number): void {
    this.actAt = Math.min(this.actAt, at);
  }

  /** The play in progress (tests, debug). */
  get playing(): PlayRun | null {
    return this.run;
  }

  /** Who passed last to the current holder: the AI avoids giving it straight back. */
  passedBy(passer: Swimmer): void {
    this.lastPasser = passer;
  }

  /** How far off its decisions are: a Cerebro on the ball chooses better (GDD §11.4). */
  private noise(v: BrainView): number {
    return this.level.ruido * (v.holder.player.trait === 'brain' ? this.t.ia.cerebro : 1);
  }

  private delayFor(v: BrainView): number {
    const ia = this.t.ia;
    if (v.holder.keeper) return this.rng.range(this.t.portero.espera.min, this.t.portero.espera.max);
    if (v.directShot) return 0.2 + this.level.reaccion;
    if (v.mustPass) return this.rng.range(this.t.saque.iaEspera.min, this.t.saque.iaEspera.max);
    if (v.phase === 'transition') return 0.15 + this.level.reaccion;
    // With a man more the ball moves faster: that is what beats a zone (GDD §9).
    const quick = v.manUp ? this.t.superioridad.circulacion : this.run ? ia.jugadas.ritmo : 1;
    return this.rng.range(ia.circulacion.min, ia.circulacion.max) * this.style.circulacion * quick + this.level.reaccion;
  }

  decide(v: BrainView): BrainAction {
    // Once the attack is set, a play from home now and then.
    if (!this.planned && v.phase === 'positional' && !v.manUp && !v.mustPass && !v.holder.keeper) {
      this.planned = true;
      this.run = v.shotClock > this.t.ia.relojFinal * 2.5 ? (this.book?.call() ?? null) : null;
      this.called = this.run?.play ?? null;
    }
    if (v.manUp) this.run = null;
    if (v.holder !== this.holder) {
      this.holder = v.holder;
      this.actAt = v.time + (v.holder === this.free ? 0.1 + this.level.reaccion : this.delayFor(v));
      this.free = null;
      this.waits = 0;
      this.heldOn = this.sawCentre = this.askedCentre = this.sawDouble = this.lobbed = false;
      this.since = v.time;
      // Sometimes, while holding, send a team-mate on a drive (rápido more often).
      const p = this.t.ia.probEntrada * this.style.entrada;
      this.driveAt = v.phase === 'positional' && !this.run && !v.manUp && !v.mustPass && !v.holder.keeper && this.rng.chance(p) ? v.time + (this.actAt - v.time) * 0.35 : -1;
    }

    if (this.driveAt >= 0 && v.time >= this.driveAt) {
      this.driveAt = -1;
      const options = v.world.teammates.filter((m) => !m.keeper && m !== v.world.boya && !v.world.drives.has(m));
      if (options.length > 0 && v.drivesActive < 2) {
        // Leave time for the drive to develop before deciding.
        this.actAt = Math.max(this.actAt, v.time + 1.1);
        return { type: 'drive', driver: this.rng.pick(options) };
      }
    }
    // Two on him: he looks for the one they have left alone.
    if (v.doubled && !this.sawDouble) {
      this.sawDouble = true;
      this.run = null;
      this.actAt = Math.min(this.actAt, v.time + this.t.ayuda.suelta + this.level.reaccion);
    }
    // Once with each one who has the ball, the centre may go for the inside water.
    const boya = v.world.boya;
    const l = this.t.ia.lucha;
    if (!this.askedCentre && !this.run && v.centreReady && boya && boya !== v.holder && !v.holder.keeper && !v.mustPass && v.world.post < l.hasta && v.time > this.since + 0.3) {
      this.askedCentre = true;
      if (this.rng.chance(l.prob * this.style.boya)) {
        this.actAt = Math.max(this.actAt, v.time + 0.95);
        return { type: 'drive', driver: boya };
      }
    }
    // The centre has just won his place: the ball goes in now, not when the turn comes.
    if (!this.sawCentre && v.centreReady && boya && boya !== v.holder && v.world.post >= this.t.ia.boya.ya) {
      this.sawCentre = true;
      this.actAt = Math.min(this.actAt, v.time + 0.2 + this.level.reaccion);
    }
    if (v.time < this.actAt) return { type: 'none' };

    if (v.holder.keeper) return this.keeperPass(v);
    if (v.phase === 'transition' && !v.mustPass) return this.onTheBreak(v);
    return this.setAttack(v);
  }

  private setAttack(v: BrainView): BrainAction {
    const ia = this.t.ia;
    const late = v.shotClock <= ia.relojFinal;
    // A direct shot from a free throw only with a clear chance; with a man more, set it up first.
    const direct = v.mustPass && v.directShot && !v.manUp;
    if (!v.mustPass || direct) {
      const threshold = direct
        ? ia.umbralTiroDirecto
        : late
          ? ia.umbralTiroFinal
          : ia.umbralTiro * this.style.umbralTiro * (v.manUp ? this.t.superioridad.umbralTiro : 1);
      // In the middle of a play only something better than what it looks for makes them drop it.
      const enough = this.run && !late && !direct ? threshold * ia.jugadas.mejor : threshold;
      // The centre with his man behind him: sometimes, hold on and let him foul.
      if (v.post) {
        if (v.post.holding >= 0) return { type: 'none' };
        const a = ia.aguantar;
        if (!this.heldOn && !v.post.turned && v.post.post >= a.desde && v.shotClock > a.reloj) {
          this.heldOn = true;
          if (this.rng.chance(a.prob)) {
            this.actAt = v.time + 0.6;
            return { type: 'hold' };
          }
        }
      }
      if (v.goalChance(v.holder) >= enough) return this.shoot(v);
      if (this.run && !late && !v.mustPass) {
        const action = this.follow(v, this.run, threshold);
        if (action) return action;
        this.run = null;
      }
    }
    // Their man plays in front of the centre: now and then, over his head.
    const { boya } = v.world;
    if (!this.lobbed && boya && boya !== v.holder && v.centreReady && !v.mustPass) {
      this.lobbed = true;
      const over = evaluatePass(v.world, boya, this.passTuning);
      if (over.type === 'lob' && over.risk <= ia.jugadas.riesgoGlobo && this.rng.chance(ia.boya.globo * this.style.boya + ia.boya.insiste * v.fronting)) {
        this.actAt = v.time + 0.5;
        return { type: 'pass', to: { ...over, angleError: 0, score: 0 } };
      }
    }
    let best: PassCandidate | null = null;
    let bestValue = -Infinity;
    for (const mate of v.world.teammates) {
      if (mate.keeper) continue;
      const c = evaluatePass(v.world, mate, this.passTuning);
      const drive = v.world.drives.get(mate);
      let value = v.goalChance(mate) - c.risk * ia.pesoRiesgo + this.rng.gauss() * this.noise(v);
      if (drive?.free) value += 0.25;
      // A centre who has won his place is what everybody in the pool is looking for.
      if (mate === v.world.boya && v.centreReady && v.world.post > ia.boya.desde) value += ia.boya.valor * Math.sqrt(this.style.boya);
      if (mate === this.lastPasser) value -= 0.1;
      if (value > bestValue) {
        bestValue = value;
        best = { ...c, angleError: 0, score: value };
      }
    }
    if (!best) return v.mustPass ? { type: 'none' } : this.shoot(v);
    // Everything covered: hold a little longer (twice at most) unless time is running out.
    if (best.risk > ia.riesgoMax && !late && this.waits < 2) {
      this.waits++;
      this.actAt = v.time + 0.4;
      return { type: 'none' };
    }
    if (late && !v.mustPass && best.risk > ia.riesgoMax) return this.shoot(v);
    this.actAt = v.time + 0.5;
    return { type: 'pass', to: best };
  }

  /** The next step of the play; null when it cannot be done (or it is over) and everybody is on his own again. */
  private follow(v: BrainView, run: PlayRun, threshold: number): BrainAction | null {
    const t = this.t.ia.jugadas;
    const field = [v.holder, ...v.world.teammates.filter((m) => !m.keeper)];
    for (let step = run.now; step; step = run.now) {
      if ('pase' in step) {
        const mate = run.find(step.pase, field);
        if (!mate) return null;
        if (mate === v.holder) {
          run.next();
          continue;
        }
        const c = evaluatePass(v.world, mate, this.passTuning);
        const drive = v.world.drives.get(mate);
        const most = c.type === 'lob' ? t.riesgoGlobo : mate === v.world.boya || drive?.free ? t.riesgoBoya : t.riesgo;
        // Covered, or he has not got rid of his man yet: a moment more.
        if (c.risk > most || (drive && !drive.free)) {
          if (++run.waits > (drive ? 5 : 1)) return null;
          this.actAt = v.time + (drive ? 0.2 : 0.45);
          return { type: 'none' };
        }
        run.next();
        this.actAt = v.time + 0.5;
        return { type: 'pass', to: { ...c, angleError: 0, score: 0 } };
      }
      if ('entrada' in step) {
        const mate = run.find(step.entrada, field);
        run.next();
        if (!mate || mate === v.holder || mate === v.world.boya || v.world.drives.has(mate) || v.drivesActive >= 2) return null;
        this.actAt = v.time + t.entrada;
        return { type: 'drive', driver: mate };
      }
      if ('lucha' in step) {
        run.next();
        if (!v.centreReady || !v.world.boya || v.world.boya === v.holder) return null;
        this.askedCentre = true;
        this.actAt = v.time + 0.95;
        return { type: 'drive', driver: v.world.boya };
      }
      run.next();
      return v.goalChance(v.holder) >= threshold * t.umbral ? this.shoot(v) : null;
    }
    return null;
  }

  private onTheBreak(v: BrainView): BrainAction {
    const tr = this.t.ia.transicion;
    const own = toGoal(v.goal, v.holder.pos).distance;
    this.actAt = v.time + 0.15 + this.level.reaccion;
    // Forward pass to a team-mate clearly further up and safe.
    let best: PassCandidate | null = null;
    for (const mate of v.world.teammates) {
      if (mate.keeper) continue;
      const ahead = own - toGoal(v.goal, mate.pos).distance;
      if (ahead < tr.avanceMin) continue;
      const c = evaluatePass(v.world, mate, this.passTuning);
      if (c.risk > tr.riesgoMax) continue;
      if (!best || toGoal(v.goal, c.point).distance < toGoal(v.goal, best.point).distance) best = { ...c, angleError: 0, score: 0 };
    }
    if (best) return { type: 'pass', to: best };
    // On the break only a clear chance is worth a shot; otherwise the attack settles.
    if (own <= tr.distanciaTiro && v.goalChance(v.holder) >= this.t.ia.umbralTiro * tr.umbralTiro) return this.shoot(v);
    return { type: 'none' };
  }

  private keeperPass(v: BrainView): BrainAction {
    let best: PassCandidate | null = null;
    let bestValue = -Infinity;
    let safest: PassCandidate | null = null;
    for (const mate of v.world.teammates) {
      if (mate.keeper) continue;
      const c = evaluatePass(v.world, mate, this.passTuning);
      if (!safest || c.risk < safest.risk) safest = { ...c, angleError: 0, score: 0 };
      if (c.risk > this.t.portero.riesgoMax) continue;
      // The further up the pool, the better: that starts the counter (more so with a good Salida).
      const long = 1.5 * lerp(0.8, 1.3, barFactor(v.holder.player.keeperStats?.rushing ?? 5));
      const value = (1 - toGoal(v.goal, c.point).distance / 25) * long - c.risk * 2 + this.rng.gauss() * this.noise(v);
      if (value > bestValue) {
        bestValue = value;
        best = { ...c, angleError: 0, score: value };
      }
    }
    const choice = best ?? safest;
    return choice ? { type: 'pass', to: choice } : { type: 'none' };
  }

  /** How the AI releases a shot: a charge near the sweet spot, to the side the keeper leaves open. */
  private shoot(v: BrainView): BrainAction {
    const ia = this.t.ia;
    const distance = toGoal(v.goal, v.holder.pos).distance;
    const accuracy = barFactor(v.holder.player.stats.accuracy);
    const error = lerp(ia.carga.error.max, ia.carga.error.min, accuracy) * this.level.errorCarga;
    const quick = !v.teaching && distance < 3.2 && this.rng.chance(0.6);
    const charge = clamp(this.shot.zonaOptimaCentro + this.rng.gauss() * error, 0.3, 1);
    const hold = quick ? this.shot.segundosTiroRapido * 0.5 : charge * this.shot.segundosCarga;
    const away: AimSide = v.keeperU > 0.05 ? -1 : v.keeperU < -0.05 ? 1 : this.rng.chance(0.5) ? -1 : 1;
    const side: AimSide = this.rng.chance(0.75) ? away : ((-away) as AimSide);
    let mode: ShotMode = 'direct';
    if (!quick && distance > 4) {
      const roll = this.rng.next() * (ia.modos.directo + ia.modos.bote + ia.modos.vaselina);
      mode = roll < ia.modos.directo ? 'direct' : roll < ia.modos.directo + ia.modos.bote ? 'skip' : 'lob';
    }
    this.actAt = v.time + 1;
    // Sometimes the first one is a fake, and the real one goes to the other post.
    const f = ia.amago;
    if (!quick && !v.teaching && mode !== 'lob' && !v.directShot && this.rng.chance(lerp(f.prob.min, f.prob.max, barFactor(v.holder.player.stats.skill)) + f.picon * v.jumpy)) {
      const other = this.rng.chance(f.cambia) ? ((-side) as AimSide) : side;
      return { type: 'shoot', hold, side, mode, fake: { at: this.rng.range(0.3, 0.45), hold, side: other } };
    }
    return { type: 'shoot', hold, side, mode };
  }
}
