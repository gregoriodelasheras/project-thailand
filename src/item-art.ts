import { villageArt } from './village-art';
import type { ItemId } from './farm';
import hoeUrl from './assets/hoe.png';
import canUrl from './assets/watering-can.png';
import seedsUrl from './assets/turnip-seed.png';
import turnipUrl from './assets/turnip.png';
import hammerUrl from './assets/hammer.png';
import axeUrl from './assets/axe.png';
import rodUrl from './assets/rod.png';
import woodUrl from './assets/wood.png';
import stoneUrl from './assets/stone.png';
import carpUrl from './assets/golden-carp.png';
import perchUrl from './assets/river-perch.png';
import catfishUrl from './assets/moon-catfish.png';

export const itemArt: Record<ItemId, string> = {
  hoe: hoeUrl,
  'watering-can': canUrl,
  'turnip-seed': seedsUrl,
  turnip: turnipUrl,
  'tomato-seed': villageArt['tomato-seed'],
  'pumpkin-seed': villageArt['pumpkin-seed'],
  tomato: villageArt.tomato,
  pumpkin: villageArt.pumpkin,
  bread: villageArt.bread,
  tea: villageArt.tea,
  feed: villageArt.feed,
  egg: villageArt.egg,
  hammer: hammerUrl,
  axe: axeUrl,
  rod: rodUrl,
  wood: woodUrl,
  stone: stoneUrl,
  'golden-carp': carpUrl,
  'river-perch': perchUrl,
  'moon-catfish': catfishUrl,
};
