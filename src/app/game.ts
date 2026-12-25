/** Wires everything together: data, saved settings, renderer, fixed-step loop, input and UI. */
import { h, render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { Jukebox, type Track } from '../audio/music';
import { Sfx } from '../audio/sfx';
import { FixedLoop } from '../core/loop';
import { loadGameData } from '../data/load';
import { DEBUG_AVAILABLE, debugParam, debugRequestedByUrl } from '../debug/config';
import { Controller } from '../input/controller';
import { TouchControls } from '../input/touch';
import { SaveStore } from '../persist/storage';
import { Backdrop } from '../render/backdrop';
import { loadAtlas } from '../render/atlas';
import { QualityManager } from '../render/quality';
import { Stage } from '../render/stage';
import type { LabSettings } from '../sim/duel/lab';
import { App } from '../ui/App';
import type { AppActions } from '../ui/context';
import { emptyHud, hud } from '../ui/hud';
import { go, ui } from '../ui/state';
import {
  blockBrowserGestures,
  enterImmersive,
  isTouchDevice,
  keepAwake,
  promptInstall,
  watchInputDevice,
  watchInstallPrompt,
} from './platform';
import { AttackSession } from './attack';
import { endedLevel, finishMatch, newCup, nextRival, pathOf, recordOf, refreshCup, type CupState } from './cup';
import { epilogueOf } from './epilogue';
import { afterCup, afterMatch, afterPenalties } from './records';
import { resolveSquad } from './squad';
import { createIntro, IntroAudio } from './intro';
import { MatchSession } from './match';
import { DEFAULT_LAB_SETTINGS, PlaySession, type PlayRequest } from './play';
import type { Session } from './session';
import type { AttackScenario } from '../ui/hud';
import type { LessonId } from './lessons';
import { TutorialSession } from './tutorial';

type Request =
  | PlayRequest
  | { kind: 'attack'; rivalId: string; scenario: AttackScenario }
  | { kind: 'match'; rivalId: string; refereeId: string | null; cup?: { round: string } }
  /** The cup is ours: everybody in the water, and Miriam too. */
  | { kind: 'champions'; rivalId: string }
  | { kind: 'tutorial'; lesson: LessonId; skipIntro?: boolean };

export async function startGame(gameHost: HTMLElement, controlsHost: HTMLElement, uiHost: HTMLElement): Promise<void> {
  const data = loadGameData();
  const save = new SaveStore();
  const quality = new QualityManager(data.tuning.calidad);
  quality.setChoice(save.settings.quality);
  const sfx = new Sfx();
  const AMBIENCE = { normal: 1, bajo: 0.5, no: 0 } as const;
  sfx.enabled = save.settings.sound;
  sfx.ambienceLevel = AMBIENCE[save.settings.ambience];
  const jukebox = new Jukebox(() => sfx.mix);
  const musicVolume = (): number => (save.settings.sound ? { normal: 1, bajo: 0.45, no: 0 }[save.settings.music] : 0);
  jukebox.setVolume(musicVolume());
  sfx.onUnlock = () => jukebox.update();

  // Numbers, boards and captions are baked into textures: the fonts have to be ready before.
  try {
    await Promise.all(['32px Anton', '600 32px "Barlow Condensed"', 'italic 800 32px "Barlow Condensed"'].map((font) => document.fonts.load(font)));
  } catch {
    // Without the Font Loading API the browser falls back to a system font for a moment.
  }

  const [stage] = await Promise.all([Stage.create(gameHost, quality), loadAtlas()]);
  const backdrop = new Backdrop(stage.app.renderer, data, stage.root);
  /** The title screen: a loop of its own, thrown away when the menu opens (it is not used again). */
  let intro: { view: ReturnType<typeof createIntro>; audio: IntroAudio } | null = null;
  const openIntro = (): void => {
    if (intro) return;
    const view = createIntro(stage.app.renderer, data, save);
    intro = { view, audio: new IntroAudio(sfx, view) };
    view.layout(stage.viewport.width, stage.viewport.height);
    stage.root.addChild(view.view);
    backdrop.visible = false;
  };
  const closeIntro = (): void => {
    if (!intro) return;
    stopMusic(0.8);
    stage.root.removeChild(intro.view.view);
    intro.view.destroy();
    intro = null;
    backdrop.visible = true;
  };
  const stopMusic = (fade: number): void => {
    if (!ui.get().introMusic) return;
    intro?.audio.stop(fade);
    ui.set({ introMusic: false });
  };

  // --- Input ------------------------------------------------------------------------------------
  const controller = new Controller();
  controller.attach(window);
  const touch = new TouchControls(controlsHost, () => session?.setPaused(true));
  touch.apply(save.settings);
  controller.touch = touch;
  let touchSeen = isTouchDevice();

  save.subscribe((saved) => {
    if (saved.settings.quality !== quality.mode) quality.setChoice(saved.settings.quality);
    sfx.enabled = saved.settings.sound;
    sfx.ambienceLevel = AMBIENCE[saved.settings.ambience];
    sfx.applyLevel();
    jukebox.setVolume(musicVolume());
    touch.apply(saved.settings);
  });

  // --- Play session -----------------------------------------------------------------------------
  let session: Session | null = null;
  let lastRequest: Request | null = null;
  let labSettings: LabSettings = DEFAULT_LAB_SETTINGS;

  // Paused: the water and the crowd drop to a whisper.
  let wasPaused = false;
  let wasHot = false;
  let cue = '';
  let now = false;
  hud.subscribe(() => {
    const paused = hud.get().paused;
    if (paused !== wasPaused) sfx.duckAmbience(paused);
    wasPaused = paused;
    const hot = (hud.get().match?.streak ?? 0) >= 100;
    if (hot !== wasHot) touch.hot(hot);
    wasHot = hot;
    if (hud.get().now !== now) {
      now = hud.get().now;
      touch.now(now);
    }
    // «Aprende a jugar»: the touch controls of the challenge light up.
    const controls = hud.get().tutorial?.cue ?? [];
    if (controls.join() !== cue) {
      cue = controls.join();
      touch.cue(controls);
    }
  });

  /**
   * The music of each screen. In the water there is none (the stand and the referee have to be
   * heard), except when the cup is ours; and none either while the title screen has its own.
   */
  const trackOf = (screen: string): Track | null => {
    if (screen === 'cupWon') return 'champions';
    if (session) return lastRequest?.kind === 'champions' ? 'champions' : null;
    if (screen === 'title' || screen === 'cupOver') return null;
    const cup = screen === 'cup' || screen === 'cupPreview' || (screen === 'squad' && ui.get().squadFor !== 'friendly');
    return cup ? 'preview' : 'menu';
  };
  ui.subscribe(() => jukebox.want(trackOf(ui.get().screen)));

  const endSession = (): void => {
    if (!session) return;
    sfx.stopAmbience();
    stage.root.removeChild(session.view);
    session.view.destroy({ children: true });
    session = null;
    backdrop.visible = true;
    touch.setVisible(false);
  };

  const startSession = (request: Request): void => {
    endSession();
    lastRequest = request;
    sfx.unlock();
    void keepAwake(true);
    const renderer = stage.app.renderer;
    if (request.kind === 'tutorial') {
      session = new TutorialSession({ renderer, data, save, controller, sfx }, request.lesson, request.skipIntro ?? false);
    } else if (request.kind === 'attack' && (request.scenario === 'contra2x1' || request.scenario === 'contra3x2')) {
      const rival = data.rivals.find((team) => team.id === request.rivalId) ?? data.rivals[0];
      if (!rival) return;
      const counter = request.scenario === 'contra2x1' ? { attackers: 2, defenders: 1 } : { attackers: 3, defenders: 2 };
      session = new MatchSession({ renderer, data, save, controller, sfx, onFinished: () => go('menu') }, rival, { counter });
    } else if (request.kind === 'attack' && (request.scenario === 'superioridad' || request.scenario === 'inferioridad')) {
      const rival = data.rivals.find((team) => team.id === request.rivalId) ?? data.rivals[0];
      if (!rival) return;
      const manUp = request.scenario === 'superioridad' ? 'attack' : 'defend';
      session = new MatchSession({ renderer, data, save, controller, sfx, onFinished: () => go('menu') }, rival, { manUp });
    } else if (request.kind === 'attack' && request.scenario === 'defensa') {
      const rival = data.rivals.find((team) => team.id === request.rivalId) ?? data.rivals[0];
      if (!rival) return;
      session = new MatchSession({ renderer, data, save, controller, sfx, onFinished: () => go('menu') }, rival, { defend: {} });
    } else if (request.kind === 'attack') {
      const rival = data.rivals.find((team) => team.id === request.rivalId) ?? data.rivals[0];
      if (!rival) return;
      const scenario = request.scenario === 'entradas' || request.scenario === 'boya' ? request.scenario : 'completo';
      session = new AttackSession({ renderer, data, save, controller, sfx }, rival, scenario);
    } else if (request.kind === 'champions') {
      const rival = data.rivals.find((team) => team.id === request.rivalId) ?? data.rivals[0];
      if (!rival) return;
      session = new MatchSession({ renderer, data, save, controller, sfx, onFinished: () => actions.cupNext() }, rival, { finale: true });
    } else if (request.kind === 'match') {
      const rival = data.rivals.find((team) => team.id === request.rivalId) ?? data.rivals[0];
      if (!rival) return;
      const { cup } = request;
      const match: MatchSession = new MatchSession(
        { renderer, data, save, controller, sfx, onFinished: () => {
          remember(match);
          if (cup) cupMatchOver(match, rival.id, cup.round);
          else go('matchResult');
        } },
        rival,
        { refereeId: request.refereeId, ...(cup ? { cup } : {}) },
      );
      session = match;
    } else {
      const cup = request.kind === 'shootout' ? request.cup : undefined;
      session = new PlaySession({ renderer, data, save, controller, sfx, onFinished: () => (cup ? cupPenaltiesOver(cup.score) : go('shootoutResult')) }, request, labSettings);
    }
    session.layout(stage.viewport.width, stage.viewport.height);
    stage.root.addChild(session.view);
    backdrop.visible = false;
    go('play');
  };

  /** A match over: careers, records and moments, and what there is to tell about it in the result. */
  const remember = (match: MatchSession): void => {
    const summary = match.summary();
    const { records, beaten } = afterMatch(save.get().records, summary);
    save.update((draft) => {
      draft.records = records;
    });
    hud.set({ epilogue: epilogueOf(summary, beaten) });
  };

  // --- The Copa ---------------------------------------------------------------------------------
  const loadCup = (): { cup: CupState | null; broken: boolean } => {
    const saved = save.get().cup;
    if (!saved) return { cup: null, broken: false };
    const cup = refreshCup(saved, data.rivals, data.referees);
    return { cup, broken: cup === null };
  };
  const saveCup = (cup: CupState): void =>
    save.update((draft) => {
      // Over: it goes into the history, once.
      if (cup.status !== 'playing' && draft.cup?.status === 'playing') {
        draft.history.push(recordOf(cup, new Date().toISOString()));
        if (cup.status === 'won') {
          const squad = resolveSquad(data.ourTeam, draft.squad, data.rules.convocatoria.suplentes, data.tuning.ataque.zona.mano);
          draft.records = afterCup(draft.records, [...squad.field, ...squad.bench, squad.keeper]);
        }
      }
      draft.cup = cup;
    });
  /** Our match has ended: into the bracket, or straight to the penalties. */
  const cupMatchOver = (match: MatchSession, rivalId: string, round: string): void => {
    const { cup } = loadCup();
    const report = match.report();
    if (!cup) go('cup');
    else if (report.score[0] === report.score[1]) {
      saveCup(endedLevel(cup, report));
      startSession({ kind: 'shootout', rivalId, cup: { round, score: report.score, shooters: match.shooters(), keeper: match.keeperId } });
    } else {
      saveCup(finishMatch(cup, report, data.referees, data.tuning.copa));
      go('matchResult');
    }
  };
  const cupPenaltiesOver = (score: [number, number]): void => {
    const { cup } = loadCup();
    const penalties = hud.get().result?.score;
    if (!cup || !penalties) go('cup');
    else {
      const rival = data.rivals.find((t) => t.id === nextRival(cup)?.id);
      if (rival) save.update((draft) => void (draft.records = afterPenalties(draft.records, rival, penalties[0] > penalties[1])));
      saveCup(finishMatch(cup, { score, penalties: [penalties[0], penalties[1]], scorers: [], exclusions: 0, saves: 0 }, data.referees, data.tuning.copa));
      go('shootoutResult');
    }
  };

  stage.onResize((viewport) => {
    backdrop.layout(viewport.width, viewport.height);
    intro?.view.layout(viewport.width, viewport.height);
    session?.layout(viewport.width, viewport.height);
    touch.apply(save.settings);
  });

  let updateServiceWorker: ((reload?: boolean) => Promise<void>) | null = null;
  const toggleDebug = (): void => {
    if (DEBUG_AVAILABLE) ui.set({ debug: !ui.get().debug });
  };
  const actions: AppActions = {
    start() {
      sfx.unlock();
      closeIntro();
      void enterImmersive();
      void keepAwake(true);
      go('menu');
    },
    toggleIntroMusic() {
      if (ui.get().introMusic) {
        stopMusic(0.5);
        return;
      }
      ui.set({ introMusic: true });
      void intro?.audio.start().then((started) => {
        if (!started) ui.set({ introMusic: false });
      });
    },
    applyUpdate() {
      void updateServiceWorker?.(true);
    },
    install() {
      void promptInstall();
    },
    toggleDebug,
    debugCall(kind) {
      session?.debugCall?.(kind);
    },
    startShootout(rivalId) {
      void enterImmersive();
      startSession({ kind: 'shootout', rivalId });
    },
    startLab() {
      void enterImmersive();
      startSession({ kind: 'lab' });
    },
    startAttack(rivalId, scenario) {
      void enterImmersive();
      startSession({ kind: 'attack', rivalId, scenario });
    },
    startMatch(rivalId, refereeId = null) {
      void enterImmersive();
      startSession({ kind: 'match', rivalId, refereeId });
    },
    loadCup,
    newCup() {
      const cup = newCup(data.ourTeam, data.rivals, data.referees, (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0, new Date().toISOString());
      save.update((draft) => {
        draft.cup = cup;
      });
      go('cup');
    },
    cupSeen() {
      save.update((draft) => {
        if (draft.cup) draft.cup.seen = true;
      });
    },
    playCup() {
      const { cup } = loadCup();
      const rival = cup ? nextRival(cup) : null;
      if (!cup || !rival) {
        go('cup');
        return;
      }
      void enterImmersive();
      const round = data.cup.rondas[cup.round] ?? '';
      if (cup.pending) {
        // The game was closed between the match and its penalties: the ones of the convocatoria take them.
        const squad = resolveSquad(data.ourTeam, save.get().squad, data.rules.convocatoria.suplentes, data.tuning.ataque.zona.mano);
        startSession({ kind: 'shootout', rivalId: rival.id, cup: { round, score: cup.pending, shooters: [...squad.field, ...squad.bench].map((p) => p.id), keeper: squad.keeper.id } });
      } else startSession({ kind: 'match', rivalId: rival.id, refereeId: cup.referee, cup: { round } });
    },
    cupNext() {
      const { cup } = save.get();
      const status = cup?.status;
      // Champions: first into the water, and Miriam with them.
      if (status === 'won' && lastRequest?.kind !== 'champions') {
        startSession({ kind: 'champions', rivalId: data.rivals.find((t) => t.name === (cup && pathOf(cup).at(-1)?.rival))?.id ?? '' });
        return;
      }
      endSession();
      hud.set(emptyHud());
      go(status === 'won' ? 'cupWon' : status === 'lost' ? 'cupOver' : 'cup');
    },
    poster() {
      sfx.unlock();
      sfx.play('horn', 0.6);
    },
    celebrateCup() {
      sfx.unlock();
      sfx.play('cheer', 1, 0.2);
    },
    exitPlay() {
      const inCup = hud.get().cup !== null;
      endSession();
      hud.set(emptyHud());
      go(inCup ? 'cup' : 'menu');
    },
    restartPlay() {
      // A lesson again: straight into the water, without its card.
      if (lastRequest) startSession(lastRequest.kind === 'tutorial' ? { ...lastRequest, skipIntro: true } : lastRequest);
    },
    startTutorial(lesson) {
      void enterImmersive();
      startSession({ kind: 'tutorial', lesson });
    },
    tutorialBegin() {
      if (session instanceof TutorialSession) session.begin();
    },
    tutorialSkip() {
      if (session instanceof TutorialSession) session.skipStep();
    },
    tutorialLessons() {
      endSession();
      hud.set(emptyHud());
      go('tutorial');
    },
    setPaused(paused) {
      session?.setPaused(paused);
    },
    openBench() {
      session?.openBench?.();
    },
    closeBench() {
      session?.closeBench?.();
    },
    benchChange(outId, inId) {
      session?.benchChange?.(outId, inId);
    },
    benchAuto() {
      session?.benchAuto?.();
    },
    benchTactic(tactic) {
      session?.benchTactic?.(tactic);
    },
    callTimeout() {
      session?.callTimeout?.();
    },
    configureLab(settings) {
      labSettings = settings;
      if (session instanceof PlaySession) session.configureLab(settings);
    },
    resetLabStats() {
      if (session instanceof PlaySession) session.resetLabStats();
    },
    click() {
      sfx.unlock();
      sfx.play('click');
    },
  };

  blockBrowserGestures();
  watchInputDevice((device) => {
    ui.set({ device });
    controller.fallback = device;
  });
  watchInstallPrompt((canInstall) => ui.set({ canInstall }));
  window.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') touchSeen = true;
    sfx.unlock();
  });
  window.addEventListener('keydown', (event) => {
    sfx.unlock();
    const screen = ui.get().screen;
    if (event.code === 'F3' || event.code === 'Backquote') {
      event.preventDefault();
      toggleDebug();
    } else if (screen === 'title' && !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey) {
      actions.start();
    } else if (event.code === 'Escape' && screen !== 'title' && screen !== 'play') {
      // In play, Escape is the pause button and is handled by the controller.
      if ((screen === 'shootoutResult' || screen === 'matchResult') && hud.get().cup) actions.cupNext();
      else if (screen === 'shootoutResult' || screen === 'matchResult') actions.exitPlay();
      else go('menu');
    }
  });

  if (DEBUG_AVAILABLE && debugRequestedByUrl()) ui.set({ debug: true });
  const SCREEN_PARAM = {
    titulo: 'title',
    menu: 'menu',
    datos: 'data',
    ajustes: 'settings',
    instalar: 'install',
    tanda: 'shootoutSetup',
    entrenamiento: 'attackSetup',
    amistoso: 'friendlySetup',
    aprender: 'tutorial',
    copa: 'cup',
    vitrina: 'cabinet',
  } as const;
  const requested = debugParam('pantalla');
  const scenario = debugParam('escenario');
  if (requested === 'laboratorio') startSession({ kind: 'lab' });
  else if (requested === 'ataque') {
    startSession({
      kind: 'attack',
      rivalId: debugParam('rival') ?? data.rivals[0]?.id ?? '',
      scenario: (['entradas', 'boya', 'contra2x1', 'contra3x2', 'superioridad', 'inferioridad', 'defensa'] as const).find((s) => s === scenario) ?? 'completo',
    });
  }
  else if (requested === 'partido') startSession({ kind: 'match', rivalId: debugParam('rival') ?? data.rivals[0]?.id ?? '', refereeId: debugParam('arbitro') ?? null });
  else if (requested === 'campeones') startSession({ kind: 'champions', rivalId: '' });
  else if (requested === 'leccion') startSession({ kind: 'tutorial', lesson: (debugParam('leccion') ?? 'pase') as LessonId });
  else if (requested === 'penaltis') startSession({ kind: 'shootout', rivalId: debugParam('rival') ?? data.rivals[0]?.id ?? '' });
  else if (requested && requested in SCREEN_PARAM) go(SCREEN_PARAM[requested as keyof typeof SCREEN_PARAM]);
  if (ui.get().screen === 'title') openIntro();
  render(h(App, { context: { data, save, actions } }), uiHost);

  if (!__SINGLE_FILE__ && 'serviceWorker' in navigator && import.meta.env.PROD) {
    updateServiceWorker = registerSW({
      onNeedRefresh: () => ui.set({ updateReady: true }),
      onOfflineReady: () => ui.set({ offlineReady: true }),
    });
  }

  // --- Main loop: fixed 60 Hz simulation, interpolated render ---------------------------------
  const loop = new FixedLoop(() => {
    if (session) session.step();
    else if (!intro) backdrop.step();
  });
  let last = performance.now();
  let frames = 0;
  let fpsWindowStart = last;

  // Development only: play on without waiting for the clock (this computer has no graphics card).
  let frozen = false;
  if (import.meta.env.DEV) {
    const advance = (seconds: number): void => {
      for (let i = 0; i < seconds * 60; i++) {
        if (session) {
          session.step();
          session.render(1, 1 / 60, quality.profile);
        } else if (intro) intro.view.render(1 / 60, quality.profile);
        else {
          backdrop.step();
          backdrop.render(1, 1 / 60, quality.profile);
        }
      }
    };
    Object.assign(window, {
      __prueba: {
        congelar(): void {
          frozen = true;
          quality.setChoice('alta');
        },
        avanzar(seconds: number): void {
          advance(seconds);
          stage.render();
        },
        get sesion() {
          return session;
        },
        get portada() {
          return intro?.view ?? null;
        },
        get fondo() {
          return backdrop;
        },
      },
    });
  }

  const frame = (now: number): void => {
    if (frozen) {
      requestAnimationFrame(frame);
      return;
    }
    // The browser stamps a frame a little before it runs: right after loading, that is before `last`.
    const elapsed = Math.min(Math.max(0, now - last), 250);
    last = now;
    quality.sample(elapsed);
    // Slow motion stretches simulated time; the picture keeps its full frame rate.
    const alpha = loop.advance(elapsed * (session?.timeScale ?? 1));
    if (session) session.render(alpha, elapsed / 1000, quality.profile);
    else if (intro) {
      intro.view.render(elapsed / 1000, quality.profile);
      if (!intro.audio.update()) ui.set({ introMusic: false });
    } else backdrop.render(alpha, elapsed / 1000, quality.profile);
    stage.render();

    const playing = session !== null && ui.get().screen === 'play';
    touch.setVisible(playing && touchSeen && !hud.get().paused && (!hud.get().result || hud.get().party !== null) && !hud.get().tutorial?.overlay);
    touch.frame();

    frames++;
    if (now - fpsWindowStart >= 500) {
      const fps = (frames * 1000) / (now - fpsWindowStart);
      frames = 0;
      fpsWindowStart = now;
      if (ui.get().debug) {
        const { viewport } = stage;
        ui.set({
          debugInfo: {
            fps,
            frameMs: quality.frameMs,
            quality: quality.level,
            qualityMode: quality.mode,
            density: viewport.density,
            logical: `${Math.round(viewport.width)}×${Math.round(viewport.height)}`,
            canvas: `${stage.app.canvas.width}×${stage.app.canvas.height}`,
            ticks: loop.ticks,
            sim: session?.debugLine() ?? '',
            seed: session ? String(session.seed) : '',
          },
        });
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // Coming back from the background must not look like a performance drop; and a game left
  // in the background pauses itself.
  document.addEventListener('visibilitychange', () => {
    last = performance.now();
    loop.reset();
    sfx.setHidden(document.visibilityState === 'hidden');
    if (document.visibilityState === 'hidden') {
      if (session && ui.get().screen === 'play') session.setPaused(true);
      touch.release();
    } else if (ui.get().screen !== 'title') {
      void keepAwake(true);
    }
  });
}
