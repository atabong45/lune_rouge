// Écran des salons : créer un salon, régler le monde, partager le lien, voir les joueurs arriver, lancer la partie.
import { D } from '../../core/index';
import type { Cfg } from '../../core/types';
import { RULE_LABELS } from '../../shared/labels';
import { PRESETS, presetOf } from '../../shared/presets';
import type { LobbyState, ServerMsg } from '../../shared/protocol';
import { Net } from './host';

const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

// les règles du salon, rangées par thème ; ce qui n'est dans aucun groupe finit dans « Autres »
const GROUPS: [string, (k: string) => boolean][] = [
  ['👥 Partie', (k) => ['maxPlayers', 'botTarget', 'fillBots', 'wolfRatio', 'cycleLimit'].includes(k)],
  ['🤖 Bots', (k) => k.startsWith('botLevel') || k.startsWith('adv') || k === 'botFood'],
  ['⏱️ Durées', (k) => k.endsWith('Len')],
  ['🌍 Monde', (k) => ['zonesPerPlayer', 'density', 'maxNeighbors', 'foodHeal'].includes(k) || k.startsWith('ore')],
  ['🎭 Rôles', (k) => k === 'roleMode' || k === 'revealOnDeath' || k.startsWith('role_')]
];

export interface LobbyHooks { onGameMsg(m: ServerMsg, net: Net): void; onClosed(): void; sfx(name: string): void }

export class LobbyUI {
  net: Net | null = null;
  state: LobbyState | null = null;
  private root = document.getElementById('lobby') as HTMLElement;
  private card = document.getElementById('lobbyCard') as HTMLElement;
  private chip = document.getElementById('netChip') as HTMLElement;
  private err = '';
  private wantCode = '';
  private inGame = false;
  private name = '';
  private rulesTimer: ReturnType<typeof setTimeout> | null = null;
  private pending: Partial<Record<keyof Cfg, number>> = {};
  constructor(private hooks: LobbyHooks) {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.net?.wake(); });
    window.addEventListener('online', () => this.net?.wake());
  }
  static codeFromUrl(): string { const c = new URLSearchParams(location.search).get('salon') || ''; return /^[A-Za-z0-9]{4,12}$/.test(c) ? c.toUpperCase() : ''; }
  get visible(): boolean { return this.root.classList.contains('on'); }

  open(name: string, code = ''): void {
    this.err = ''; this.wantCode = code; this.inGame = false; this.name = name;
    if (!this.net && Net.serverUrl()) {
      this.net = new Net(Net.serverUrl(), name, {
        onMsg: (m) => this.onMsg(m),
        onStatus: (s) => { this.chip.classList.toggle('on', s !== 'online' && this.inGame); if (!this.inGame) this.render(); }
      });
    } else if (this.net && this.wantCode && this.net.status === 'online') { this.net.raw({ t: 'join', code: this.wantCode }); this.wantCode = ''; }
    this.root.classList.add('on'); this.render();
  }
  /** revient au salon après une partie */
  back(): void { this.inGame = false; this.chip.classList.remove('on'); this.root.classList.add('on'); this.render(); }
  close(leave: boolean): void {
    this.root.classList.remove('on'); this.chip.classList.remove('on');
    if (leave && this.net) { this.net.raw({ t: 'leave' }); this.net.close(); this.net = null; this.state = null; this.setUrl(''); }
  }
  private setUrl(code: string): void { try { const u = new URL(location.href); if (code) u.searchParams.set('salon', code); else u.searchParams.delete('salon'); history.replaceState(null, '', u); } catch { /* sans importance */ } }

  private onMsg(m: ServerMsg): void {
    if (m.t === 'welcome') { if (this.wantCode) { this.net!.raw({ t: 'join', code: this.wantCode }); this.wantCode = ''; } this.render(); return; }
    if (m.t === 'lobby') { this.state = m.lobby; this.setUrl(m.lobby.code); if (!this.inGame) this.render(); return; }
    if (m.t === 'left') { this.state = null; this.setUrl(''); this.render(); return; }
    if (m.t === 'err') { if (m.code === 'replaced') { this.net?.close(); this.net = null; } this.err = m.msg; if (this.inGame) this.hooks.onGameMsg({ t: 'e', ev: [{ k: 'toast', text: m.msg, kind: 'warn' }] }, this.net!); else this.render(); return; }
    if (m.t === 'pong') return;
    if (m.t === 'init') { this.inGame = true; this.root.classList.remove('on'); }
    if (m.t === 'over') this.inGame = false;
    if (this.net) this.hooks.onGameMsg(m, this.net);
  }

  private render(): void {
    if (!this.visible) return;
    const st = this.state, on = this.net?.status === 'online';
    if (!st) {
      // la carte est redessinée à chaque changement d'état réseau : on garde ce que le joueur est en train de taper
      const kept = ['lbCode', 'lbSrv'].map((id) => { const el = document.getElementById(id) as HTMLInputElement | null; return el ? { id, v: el.value, f: document.activeElement === el } : null; });
      const restore = (): void => { for (const k of kept) { const el = k && document.getElementById(k.id) as HTMLInputElement | null; if (k && el) { el.value = k.v; if (k.f) el.focus(); } } };
      const srv = Net.serverUrl(), status = !srv ? 'Choisis d\'abord le serveur de jeu ci-dessous.' : on ? 'Connecté au serveur.' : this.net?.status === 'offline' ? 'Serveur injoignable : nouvelle tentative…' : 'Connexion au serveur…';
      this.card.innerHTML = '<h2>🌐 Multijoueur</h2><div class="dim">' + status + '</div>' +
        '<div class="lrow"><button class="btn pri" id="lbCreate"' + (on ? '' : ' disabled') + '>➕ Créer un salon</button></div>' +
        '<div class="lrow"><input id="lbCode" placeholder="Code du salon" maxlength="12" autocomplete="off" style="text-transform:uppercase;width:170px"><button class="btn" id="lbJoin"' + (on ? '' : ' disabled') + '>Rejoindre</button></div>' +
        '<details style="margin-top:12px"' + (on ? '' : ' open') + '><summary>Serveur de jeu</summary><div class="lrow"><input id="lbSrv" placeholder="lune-rouge.onrender.com" autocomplete="off" spellcheck="false" style="flex:1" value="' + esc(srv) + '"><button class="btn" id="lbSrvOk">Enregistrer</button></div>' +
        '<div class="dim">Adresse donnée par celui qui héberge le jeu. Vide = adresse par défaut.</div></details>' +
        '<div class="lerr">' + esc(this.err) + '</div><div class="lrow"><button class="btn" id="lbBack">← Retour</button></div>';
      this.q('lbCreate').onclick = () => { this.hooks.sfx('open'); this.err = ''; this.net?.raw({ t: 'create' }); };
      this.q('lbJoin').onclick = () => { const c = (this.q('lbCode') as HTMLInputElement).value.trim(); this.err = ''; if (/^[A-Za-z0-9]{4,12}$/.test(c)) this.net?.raw({ t: 'join', code: c.toUpperCase() }); else { this.err = 'Code invalide.'; this.render(); } };
      this.q('lbBack').onclick = () => { this.close(true); this.hooks.onClosed(); };
      this.q('lbSrvOk').onclick = () => {
        const raw = (this.q('lbSrv') as HTMLInputElement).value;
        if (raw.trim() && !Net.normalizeServer(raw)) { this.err = 'Adresse de serveur illisible.'; this.render(); return; }
        Net.setServer(raw); this.net?.close(); this.net = null;
        const field = document.getElementById('lbSrv') as HTMLInputElement | null; if (field) field.remove();   // ne pas « restaurer » l'ancienne saisie
        this.open(this.name, this.wantCode);
      };
      restore();
      return;
    }
    const host = st.you === st.host, link = Net.inviteLink(st.code);
    const humans = st.members.length, total = Math.max(4, humans, st.rules.fillBots ? st.rules.botTarget : 0), wolves = Math.max(1, Math.min(Math.floor((total - 1) / 2), Math.round(total * st.rules.wolfRatio)));
    const keys = Object.keys(RULE_LABELS).filter((k) => k in D.CFG_SPEC);
    this.card.innerHTML = '<h2>Salon <span class="code">' + esc(st.code) + '</span></h2>' +
      '<div class="lrow"><input id="lbLink" readonly value="' + esc(link) + '" style="flex:1"><button class="btn" id="lbCopy">Copier le lien</button></div>' +
      '<div class="dim" style="margin-top:10px">' + humans + ' joueur' + (humans > 1 ? 's' : '') + ' dans le salon · la partie comptera ' + total + ' joueurs (' + (total - humans) + ' bots) dont ' + wolves + ' loup' + (wolves > 1 ? 's' : '') + '</div>' +
      '<div class="mem">' + st.members.map((m) => '<span class="' + (m.online ? '' : 'off ') + (m.id === st.host ? 'host' : '') + '">' + esc(m.name) + (m.id === st.you ? ' (toi)' : '') + '</span>').join('') + '</div>' +
      this.presetRow(st, host) +
      '<details style="margin-top:8px"><summary>⚙️ Paramètres avancés ' + (host ? '' : '<span class="dim">(réglés par le créateur du salon)</span>') + '</summary>' +
      this.groups(keys).map(([title, ks]) => '<div class="rgroup">' + title + '</div><div class="rules">' +
        ks.map((k) => { const sp = D.CFG_SPEC[k]; return '<div><label>' + esc(RULE_LABELS[k]) + '</label><input data-k="' + k + '" type="number" step="any" min="' + sp[1] + '" max="' + sp[2] + '" value="' + (st.rules as unknown as Record<string, number>)[k] + '"' + (host && !st.started ? '' : ' disabled') + '></div>'; }).join('') + '</div>').join('') + '</details>' +
      '<div class="lerr">' + esc(this.err) + '</div>' +
      '<div class="lrow">' + (st.started ? '<span class="dim">Partie en cours…</span>' : host ? '<button class="btn pri" id="lbStart">▶ Lancer la partie</button>' : '<span class="dim">En attente du lancement par le créateur du salon…</span>') + '<button class="btn" id="lbLeave" style="margin-left:auto">Quitter le salon</button></div>';
    this.q('lbCopy').onclick = () => {
      const share = (navigator as Navigator & { share?: (d: object) => Promise<void> }).share;
      if (share && matchMedia('(pointer: coarse)').matches) { void share.call(navigator, { title: 'Lune Rouge', text: 'Rejoins ma partie de Lune Rouge', url: link }).catch(() => { /* annulé */ }); return; }
      void navigator.clipboard?.writeText(link).then(() => { this.q('lbCopy').textContent = 'Copié ✓'; }, () => { (this.q('lbLink') as HTMLInputElement).select(); });
    };
    this.q('lbLeave').onclick = () => { this.net?.raw({ t: 'leave' }); };
    const sb = document.getElementById('lbStart'); if (sb) sb.onclick = () => { this.hooks.sfx('open'); this.net?.raw({ t: 'start' }); };
    if (host && !st.started) this.card.querySelectorAll<HTMLElement>('[data-preset]').forEach((b) => { b.onclick = () => {
      const p = PRESETS.find((x) => x.id === b.dataset.preset); if (!p) return;
      this.hooks.sfx('click'); this.net?.raw({ t: 'rules', rules: { ...p.cfg } as Partial<Cfg> });
    }; });
    if (host && !st.started) this.card.querySelectorAll<HTMLInputElement>('[data-k]').forEach((inp) => { inp.onchange = () => {
      const v = parseFloat(inp.value); if (!isFinite(v)) return;
      if (this.rulesTimer) clearTimeout(this.rulesTimer);
      this.pending[inp.dataset.k as keyof Cfg] = v;
      this.rulesTimer = setTimeout(() => { const rules = this.pending; this.pending = {}; this.net?.raw({ t: 'rules', rules }); }, 150);
    }; });
  }
  /** Facile / Moyen / Difficile : remplit d'un coup les règles concernées (shared/presets.ts) */
  private presetRow(st: LobbyState, host: boolean): string {
    const cur = presetOf(st.rules as unknown as Record<string, number>), dis = host && !st.started ? '' : ' disabled';
    return '<div class="lrow" style="margin-top:12px"><span class="dim" style="font-weight:800">Difficulté</span>' +
      PRESETS.map((p) => '<button class="chip' + (cur && cur.id === p.id ? ' on' : '') + '" data-preset="' + p.id + '" data-tip="' + esc(p.desc) + '"' + dis + '>' + p.icon + ' ' + p.name + '</button>').join('') +
      (cur ? '' : '<span class="chip on" style="background:rgba(255,255,255,.14);color:#fff;border-color:var(--line2)">✏️ Perso</span>') + '</div>' +
      '<div class="dim" style="font-size:11px">En Facile, les bots du camp des joueurs sont forts et ceux d\'en face faibles (si tous les joueurs sont du même camp ; sinon les bots ont le niveau indiqué dans Bots).</div>';
  }
  private groups(keys: string[]): [string, string[]][] {
    const out: [string, string[]][] = GROUPS.map(([t]) => [t, []]), rest: string[] = [];
    for (const k of keys) { const i = GROUPS.findIndex(([, f]) => f(k)); if (i >= 0) out[i][1].push(k); else rest.push(k); }
    if (rest.length) out.push(['Autres', rest]);
    return out.filter(([, ks]) => ks.length);
  }
  private q(id: string): HTMLElement { return document.getElementById(id) as HTMLElement; }
}
