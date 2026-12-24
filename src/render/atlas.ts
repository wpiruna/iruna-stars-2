/**
 * The drawings of the players and of the people on the deck, baked from a 3D body on the
 * developer's computer (tools/atletas) into a few pages. Here they become textures; in the game
 * they are flat sprites, as light as any.
 */
import { ImageSource, Rectangle, Texture } from 'pixi.js';
import type { Drawing } from './anim';
import dataUrl from './atlas/jugadores.json?url';

const PAGES = import.meta.glob<string>('./atlas/jugadores-*.webp', { eager: true, query: '?url', import: 'default' });

type Data = typeof import('./atlas/jugadores.json');

/** Pixels of the drawings per metre (known once the pages are loaded, like everything else here). */
export let DRAWN_SCALE = 1;
/** The part under the water is stored smaller. */
export let UNDER_SCALE = 1;
/** Pixels per metre of the people on the deck. */
export let DECK_SCALE = 1;

export interface Layer {
  texture: Texture;
  /** Top-left corner of the drawing from the swimmer's point at water level, in drawing pixels. */
  x: number;
  y: number;
}

/** Where the number goes: centre, radius of the cap and how much of it is seen (0–1). */
interface NumberSpot {
  x: number;
  y: number;
  radius: number;
  seen: number;
}

export interface Picture {
  under: Layer | null;
  body: Layer | null;
  beard: Layer | null;
  cap: Layer | null;
  number: NumberSpot;
  /** Where the ball is in his hand, and whether it goes in front of the body. */
  ball: { x: number; y: number; front: boolean } | null;
}

/** Somebody on the deck: referee, coaches and substitutes. */
export interface DeckPicture {
  body: Layer | null;
  /** White: tinted with the colour of whoever wears it. */
  shirt: Layer | null;
  beard: Layer | null;
  cap: Layer | null;
  number: NumberSpot;
  /** Right hand (the referee's card). */
  hand: { x: number; y: number };
  cropped: Layer | null;
  short: Layer | null;
}

type Box = number[] | 0;

let pictures: Map<string, Picture> | null = null;
const people: Map<string, DeckPicture> = new Map();
let ballTurns: Layer[] = [];

const load = (url: string): Promise<HTMLImageElement> =>
  new Promise((ok, fail) => {
    const image = new Image();
    image.onload = () => ok(image);
    image.onerror = () => fail(new Error('No se ha podido cargar una lámina de jugadores'));
    image.src = url;
  });

/** Loads the pages (once). Nothing with players can be drawn before this. */
export async function loadAtlas(): Promise<void> {
  if (pictures) return;
  const urls = Object.keys(PAGES).sort().map((key) => PAGES[key] as string);
  // The measures travel as a file of their own: out of the code, and read faster.
  const [data, images] = await Promise.all([fetch(dataUrl).then((r) => r.json() as Promise<Data>), Promise.all(urls.map(load))]);
  DRAWN_SCALE = data.scale;
  UNDER_SCALE = data.under;
  DECK_SCALE = data.deck.scale;
  const sources = images.map((resource) => new ImageSource({ resource, scaleMode: 'linear' }));
  const layer = (raw: Box | undefined): Layer | null => {
    if (!raw) return null;
    const [page = 0, x = 0, y = 0, w = 1, h = 1, ox = 0, oy = 0] = raw;
    const source = sources[page];
    return source ? { texture: new Texture({ source, frame: new Rectangle(x, y, w, h) }), x: ox, y: oy } : null;
  };
  const spot = (n: number[]): NumberSpot => ({ x: n[0] ?? 0, y: n[1] ?? 0, radius: n[2] ?? 1, seen: (n[3] ?? 0) / 100 });
  const map = new Map<string, Picture>();
  for (const [key, raw] of Object.entries(data.drawings as unknown as Record<string, [Box, Box, Box, Box, number[], Box]>)) {
    const [under, body, beard, cap, n, ball] = raw;
    map.set(key, {
      under: layer(under),
      body: layer(body),
      beard: layer(beard),
      cap: layer(cap),
      number: spot(n),
      ball: ball ? { x: ball[0] ?? 0, y: ball[1] ?? 0, front: ball[2] === 1 } : null,
    });
  }
  for (const [key, raw] of Object.entries(data.deck.drawings as unknown as Record<string, [Box, Box, Box, Box, number[], number[], Box, Box]>)) {
    const [shirt, body, beard, cap, n, hand, cropped, short] = raw;
    people.set(key, {
      shirt: layer(shirt),
      body: layer(body),
      beard: layer(beard),
      cap: layer(cap),
      number: spot(n),
      hand: { x: hand[0] ?? 0, y: hand[1] ?? 0 },
      cropped: layer(cropped),
      short: layer(short),
    });
  }
  ballTurns = (data.ball as number[][]).map((raw) => layer(raw)).filter((l): l is Layer => l !== null);
  pictures = map;
}

export function picture(d: Drawing): Picture | null {
  return pictures?.get(`${d.move}/${d.frame}/${d.dir}`) ?? null;
}

export function deckPicture(move: string, frame: number, dir: number): DeckPicture | null {
  return people.get(`${move}/${frame}/${dir}`) ?? null;
}

export function ballPicture(turn: number): Layer {
  return ballTurns[((Math.floor(turn) % ballTurns.length) + ballTurns.length) % ballTurns.length] as Layer;
}
