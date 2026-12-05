import type { FarmEffect } from './farm';

let audio: AudioContext | undefined;

export function enableFarmAudio(): void {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume().catch(() => {});
  } catch {
    // Play remains available in browsers without Web Audio.
  }
}

export type FarmSound = FarmEffect | 'bite' | 'catch' | 'escape';

const tones: Record<FarmSound, [number, number, OscillatorType]> = {
  hoe: [175, 76, 'triangle'],
  water: [460, 260, 'sine'],
  refill: [290, 600, 'sine'],
  plant: [365, 485, 'triangle'],
  harvest: [520, 780, 'triangle'],
  hammer: [275, 62, 'square'],
  axe: [150, 46, 'sawtooth'],
  cast: [290, 470, 'sine'],
  bite: [480, 980, 'square'],
  catch: [590, 1100, 'triangle'],
  escape: [290, 105, 'sine'],
};

export function playFarmSound(effect: FarmSound): void {
  if (!audio || audio.state !== 'running') return;
  const [start, end, type] = tones[effect];
  const time = audio.currentTime;
  const voice = audio.createOscillator();
  const envelope = audio.createGain();
  voice.type = type;
  voice.frequency.setValueAtTime(start, time);
  voice.frequency.exponentialRampToValueAtTime(end, time + .125);
  envelope.gain.setValueAtTime(.055, time);
  envelope.gain.exponentialRampToValueAtTime(.001, time + .15);
  voice.connect(envelope);
  envelope.connect(audio.destination);
  voice.start(time);
  voice.stop(time + .15);
}
