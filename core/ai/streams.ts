// Flux aléatoires des bots, rangés sur la partie : ils survivent à la création et à la destruction
// des ZoneSim (une zone n'est simulée en détail que lorsqu'un humain la regarde).
import { makeRng, streamSeed, type Rng } from './rng';

interface StreamHolder { seed: number; aiStreams?: Map<string, Rng> }

/** flux aléatoire d'un bot (ou d'une zone) pour un usage donné, créé à la première demande */
export function stream(G: StreamHolder, id: number, salt: number): Rng {
  const m = G.aiStreams || (G.aiStreams = new Map());
  const k = id + ':' + salt;
  let r = m.get(k);
  if (!r) { r = makeRng(streamSeed(G.seed, id, salt)); m.set(k, r); }
  return r;
}
