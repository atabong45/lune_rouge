// Authentification de l'administration : mot de passe haché (bcrypt) + code TOTP (RFC 6238), session par cookie HttpOnly,
// tentatives limitées. Les identifiants viennent uniquement des variables d'environnement.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, ''); let bits = 0, val = 0; const out: number[] = [];
  for (const ch of clean) { val = (val << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
export function base32Encode(buf: Buffer): string {
  let bits = 0, val = 0, out = '';
  for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
export function totp(secret: string, timeMs = Date.now(), step = 30): string {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(timeMs / 1000 / step)));
  const h = createHmac('sha1', base32Decode(secret)).update(counter).digest(), o = h[h.length - 1] & 15;
  const code = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(code % 1e6).padStart(6, '0');
}
export function totpVerify(secret: string, code: string, timeMs = Date.now()): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  for (const d of [-1, 0, 1]) { const exp = Buffer.from(totp(secret, timeMs + d * 30000)); if (timingSafeEqual(exp, Buffer.from(code))) return true; }
  return false;
}

export interface AdminEnv { user: string; hash: string; totpSecret: string }
export class AdminAuth {
  private sessions = new Map<string, number>();
  private fails = new Map<string, { n: number; until: number }>();
  private usedCodes = new Map<string, number>();
  constructor(private env: AdminEnv | null, private ttlMs = 8 * 3600e3) {}
  get enabled(): boolean { return !!this.env; }
  static fromEnv(e: NodeJS.ProcessEnv): AdminAuth {
    const user = e.ADMIN_USER, hash = e.ADMIN_PASSWORD_HASH, totpSecret = e.ADMIN_TOTP_SECRET;
    return new AdminAuth(user && hash && totpSecret ? { user, hash, totpSecret } : null);
  }
  blockedFor(ip: string): number { const f = this.fails.get(ip); return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 1000) : 0; }
  /** Renvoie un jeton de session, ou null. Cinq échecs bloquent l'adresse 15 minutes ; un code TOTP ne sert qu'une fois. */
  async login(ip: string, user: unknown, password: unknown, code: unknown): Promise<string | null> {
    if (!this.env || this.blockedFor(ip)) return null;
    const okUser = typeof user === 'string' && user.length === this.env.user.length && timingSafeEqual(Buffer.from(user), Buffer.from(this.env.user));
    const okPass = typeof password === 'string' && password.length <= 200 && await bcrypt.compare(password, this.env.hash);
    const c = typeof code === 'string' ? code.trim() : '';
    const okCode = totpVerify(this.env.totpSecret, c) && !this.usedCodes.has(c);
    if (!(okUser && okPass && okCode)) {
      const f = this.fails.get(ip) || { n: 0, until: 0 }; f.n++;
      if (f.n >= 5) { f.until = Date.now() + 15 * 60e3; f.n = 0; }
      this.fails.set(ip, f);
      return null;
    }
    this.fails.delete(ip); this.usedCodes.set(c, Date.now() + 120e3);
    for (const [k, t] of this.usedCodes) if (t < Date.now()) this.usedCodes.delete(k);
    const tok = randomBytes(32).toString('hex'); this.sessions.set(tok, Date.now() + this.ttlMs);
    return tok;
  }
  check(tok: string | undefined): boolean {
    if (!tok) return false;
    const exp = this.sessions.get(tok); if (!exp) return false;
    if (exp < Date.now()) { this.sessions.delete(tok); return false; }
    return true;
  }
  logout(tok: string | undefined): void { if (tok) this.sessions.delete(tok); }
}
