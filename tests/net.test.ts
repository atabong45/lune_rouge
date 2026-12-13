import { describe, expect, it } from 'vitest';
import { Net } from '../client/src/host';

describe('adresse du serveur multijoueur (application Android)', () => {
  it('accepte un nom d\'hôte, une adresse https ou wss, et complète le chemin /ws', () => {
    expect(Net.normalizeServer('lune-rouge.onrender.com')).toBe('wss://lune-rouge.onrender.com/ws');
    expect(Net.normalizeServer(' https://jeu.exemple.fr/ ')).toBe('wss://jeu.exemple.fr/ws');
    expect(Net.normalizeServer('http://192.168.1.20:8787')).toBe('ws://192.168.1.20:8787/ws');
    expect(Net.normalizeServer('wss://jeu.exemple.fr/ws')).toBe('wss://jeu.exemple.fr/ws');
  });
  it('refuse ce qui n\'est pas une adresse de serveur', () => {
    expect(Net.normalizeServer('')).toBe('');
    expect(Net.normalizeServer('ftp://exemple.fr')).toBe('');
    expect(Net.normalizeServer('https://')).toBe('');
  });
});
