/** The name of everybody's special shot (E6): the one in the sheet, or his nickname with an «-azo» on it. */
import type { Player } from '../data/model';

export function augment(nickname: string): string {
  // «Juli II» is still a Juliazo.
  const name = nickname.trim().replace(/\s+[IVX]+$/, '').normalize('NFD').replace(/[̀-̂̄-̆̈-ͯ]/g, '').normalize('NFC');
  const root = name.replace(/az$/i, '').replace(/[aeouy]s?$|as$/i, '');
  return `${root || name}azo`;
}

export function shotName(player: Player): string {
  return player.specialShot?.name ?? `El ${augment(player.nickname)}`;
}
