import { ROUNDS } from '../core/constants';
import type { PlayerId } from '../core/types';
import { canStart, Phase } from '../game/match';
import type { MatchState, Player } from '../game/match';
import type { Session } from '../game/host';
import { POOL } from '../content/pool';

const hud = () => document.getElementById('hud') as HTMLDivElement;

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'));

const TEAM_NAME = ['BLUE', 'RED'] as const;

type Landing = {
  onHost: (name: string) => Promise<void>;
  onJoin: (code: string, name: string) => Promise<void>;
};

let landing: Landing | null = null;
let live: { state: MatchState; meId: PlayerId; session: Session } | null = null;
let msLeft = 0;
let busy = false;

function defaultName(): string {
  const saved = localStorage.getItem('ast.name');
  if (saved) return saved;
  return `Player ${10 + Math.floor(Math.random() * 90)}`;
}

function fail(msg: string): void {
  const el = document.getElementById('landing-err');
  if (el) el.textContent = msg;
  busy = false;
  const btns = hud().querySelectorAll('button');
  for (const b of btns) b.disabled = false;
}

export function renderLanding(
  onHost: (name: string) => Promise<void>,
  onJoin: (code: string, name: string) => Promise<void>,
): void {
  landing = { onHost, onJoin };
  live = null;
  hud().innerHTML = `
    <div class="center panel stack">
      <div class="big">VOID SKIRMISH</div>
      <div class="dim">Thrust: W / &uarr; &nbsp; Turn: A D / &larr; &rarr; &nbsp; Fire: Space</div>
      <input id="nm" maxlength="16" value="${esc(defaultName())}" />
      <button data-act="host">Host game</button>
      <div class="dim">or</div>
      <div class="hstack">
        <input id="cd" maxlength="6" placeholder="ROOM CODE" style="width:150px;text-transform:uppercase" />
        <button data-act="join">Join</button>
      </div>
      <div class="err" id="landing-err"></div>
    </div>`;
}

function playerRow(p: Player, state: MatchState, meId: PlayerId, clickable: boolean): string {
  const me = p.id === meId ? ' <span class="dim">(you)</span>' : '';
  const mods =
    p.mods.length > 0
      ? `<span class="dim">${p.mods.length} mod${p.mods.length === 1 ? '' : 's'}</span>`
      : '';
  const picked = state.phase === Phase.RoundEnd && state.offers[p.id] !== undefined
    ? state.picked.includes(p.id)
      ? '<span class="ok">picked</span>'
      : '<span class="dim">choosing…</span>'
    : '';
  return `<div class="row${clickable ? ' clickable' : ''}"${clickable ? ` data-act="flip" data-pid="${p.id}"` : ''}>
      <span class="dot t${p.team}"></span>
      <span class="name">${esc(p.name)}${me}</span>${mods}${picked}
    </div>`;
}

function scoreLine(state: MatchState): string {
  return `<div class="dim">Round ${state.round} / ${ROUNDS} &nbsp;&middot;&nbsp;
    <span style="color:var(--t0)">BLUE ${state.wins[0]}</span> &ndash;
    <span style="color:var(--t1)">RED ${state.wins[1]}</span></div>`;
}

function offerCards(ids: readonly string[]): string {
  let out = '<div class="cards">';
  for (const id of ids) {
    const m = POOL[id];
    if (!m) continue;
    out += `<div class="card" data-act="pick" data-mid="${esc(id)}"><b>${esc(m.name)}</b>${esc(m.desc)}</div>`;
  }
  return `${out}</div>`;
}

export function renderHud(state: MatchState, meId: PlayerId, session: Session): void {
  live = { state, meId, session };
  msLeft = state.msLeft;
  const isHost = session.start !== undefined;

  if (session.hostGone) {
    hud().innerHTML = `<div class="center panel stack"><div class="big">HOST DISCONNECTED</div>
      <div class="dim">Reload to play again.</div></div>`;
    return;
  }

  switch (state.phase) {
    case Phase.Lobby: {
      const rows = state.players.map((p) => playerRow(p, state, meId, isHost)).join('');
      const ready = canStart(state.players);
      hud().innerHTML = `
        <div class="center panel stack">
          <div class="dim">ROOM CODE</div>
          <div class="code">${esc(session.code)}</div>
          <div style="min-width:260px">${rows || '<div class="dim">no players yet</div>'}</div>
          ${isHost
            ? `<div class="dim">click a player to switch team</div>
               <button data-act="start"${ready ? '' : ' disabled'}>Start match</button>
               ${ready ? '' : '<div class="dim">need 2+ players, both teams manned</div>'}`
            : '<div class="dim">waiting for the host to start…</div>'}
        </div>`;
      return;
    }

    case Phase.Countdown: {
      hud().innerHTML = `
        <div class="center panel stack">
          <div class="big">ROUND ${state.round}</div>
          <div class="clock" id="timer">${Math.ceil(msLeft / 1000)}</div>
          ${scoreLine(state)}
        </div>`;
      return;
    }

    case Phase.Playing: {
      const rows = state.players
        .map(
          (p) => `<div class="row" data-hp="${p.id}">
            <span class="dot t${p.team}"></span>
            <span class="name">${esc(p.name)}${p.id === meId ? ' <span class="dim">(you)</span>' : ''}</span>
            <span class="hpbar"><span class="hpfill" style="width:100%"></span></span>
            <span class="dim">${p.mods.length}</span>
          </div>`,
        )
        .join('');
      hud().innerHTML = `
        <div class="side panel">${rows}</div>
        <div class="top panel">${scoreLine(state)}<div id="timer">${Math.ceil(msLeft / 1000)}s</div></div>`;
      return;
    }

    case Phase.RoundEnd: {
      const banner =
        state.lastWinner === null
          ? 'DRAW'
          : `${TEAM_NAME[state.lastWinner]} WINS THE ROUND`;
      const mine = state.offers[meId];
      const body =
        mine && !state.picked.includes(meId)
          ? `<div class="dim">pick an upgrade</div>${offerCards(mine)}`
          : mine
            ? '<div class="dim">upgrade locked in — waiting for the others…</div>'
            : '<div class="dim">waiting for the losing team…</div>';
      hud().innerHTML = `
        <div class="center panel stack">
          <div class="big">${banner}</div>
          ${scoreLine(state)}
          ${body}
          <div class="clock" id="timer">${Math.ceil(msLeft / 1000)}</div>
          <div style="min-width:280px">${state.players.map((p) => playerRow(p, state, meId, false)).join('')}</div>
        </div>`;
      return;
    }

    case Phase.MatchEnd: {
      const banner =
        state.matchWinner === null ? 'DRAW' : `${TEAM_NAME[state.matchWinner]} WINS THE MATCH`;
      hud().innerHTML = `
        <div class="center panel stack">
          <div class="big">${banner}</div>
          ${scoreLine(state)}
          <div style="min-width:280px">${state.players.map((p) => playerRow(p, state, meId, false)).join('')}</div>
          ${isHost ? '<button data-act="lobby">Back to lobby</button>' : '<div class="dim">waiting for the host…</div>'}
        </div>`;
      return;
    }
  }
}

// ---- one delegated listener, installed once ----

document.addEventListener('click', (e) => {
  const t = e.target;
  if (!(t instanceof HTMLElement)) return;
  const el = t.closest('[data-act]');
  if (!(el instanceof HTMLElement)) return;
  const act = el.dataset.act;

  if (act === 'host' || act === 'join') {
    if (!landing || busy) return;
    busy = true;
    for (const b of hud().querySelectorAll('button')) b.disabled = true;
    const nameEl = document.getElementById('nm');
    const name = (nameEl instanceof HTMLInputElement ? nameEl.value.trim() : '') || 'Player';
    localStorage.setItem('ast.name', name);
    if (act === 'host') {
      landing.onHost(name).catch((err: unknown) => fail(err instanceof Error ? err.message : String(err)));
      return;
    }
    const codeEl = document.getElementById('cd');
    const code = (codeEl instanceof HTMLInputElement ? codeEl.value.trim().toUpperCase() : '');
    if (code.length !== 6) {
      fail('Room codes are 6 characters.');
      return;
    }
    landing.onJoin(code, name).catch((err: unknown) => fail(err instanceof Error ? err.message : String(err)));
    return;
  }

  if (!live) return;
  switch (act) {
    case 'start':
      live.session.start?.();
      return;
    case 'lobby':
      live.session.toLobby?.();
      return;
    case 'flip': {
      const pid = Number(el.dataset.pid);
      if (Number.isFinite(pid)) live.session.flipTeam?.(pid);
      return;
    }
    case 'pick': {
      const mid = el.dataset.mid;
      if (mid) live.session.pick(mid);
      return;
    }
  }
});

// The visible countdown and the HP bars are driven here, not per frame: `renderHud` only
// runs on a MatchState version change, and a per-frame DOM write is never acceptable.
setInterval(() => {
  if (!live) return;
  msLeft = Math.max(0, msLeft - 250);
  const timer = document.getElementById('timer');
  if (timer) {
    timer.textContent =
      live.state.phase === Phase.Playing
        ? `${Math.ceil(msLeft / 1000)}s`
        : `${Math.ceil(msLeft / 1000)}`;
  }
  if (live.state.phase !== Phase.Playing) return;
  const view = live.session.view();
  const stats = live.session.stats();
  for (const s of view.ships) {
    const row = document.querySelector(`[data-hp="${s.id}"] .hpfill`);
    if (!(row instanceof HTMLElement)) continue;
    const max = stats[s.id]?.hpMax ?? 100;
    const pct = Math.max(0, Math.min(100, (s.hp / max) * 100));
    row.style.width = `${pct}%`;
    row.style.background = pct > 50 ? '#63e08a' : pct > 20 ? '#ffd166' : '#ff6b4d';
  }
}, 250);
