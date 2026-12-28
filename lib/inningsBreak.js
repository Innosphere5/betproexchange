/**
 * Universal Innings Break Detector (Frontend)
 *
 * Mirrors backend `services/statusService.js` (`isMatchInInningsBreak`) across
 * T10, T20, ODI, and Test matches so an innings break NEVER shows as
 * "MATCH COMPLETED" and automatically switches back to live play the instant
 * the next innings begins.
 */

const TERMINAL_NO_PLAY_WINNERS = new Set([
  'VOID',
  'REFUND',
  'NO RESULT',
  'ABANDONED',
]);

function parseInningsSegments(runsStr, fallbackWickets = 0) {
  const raw = String(runsStr || '0/0').trim();
  const segments = raw.split('&').map((s) => s.trim()).filter(Boolean);
  let totalRuns = 0;
  let lastWickets = Number(fallbackWickets) || 0;
  let hasPlay = false;
  for (const seg of segments) {
    const parts = seg.split('/');
    const r = parseInt(parts[0], 10) || 0;
    const w = parts[1] !== undefined ? (parseInt(parts[1], 10) || 0) : 0;
    totalRuns += r;
    lastWickets = w;
    if (r > 0 || w > 0) hasPlay = true;
  }
  return {
    totalRuns,
    wickets: lastWickets,
    inningsCount: segments.length,
    hasPlay,
  };
}

export function isMatchInInningsBreak(match) {
  if (!match) return false;
  const score = match.score || {};
  const statusText = String(score.statusText || match.statusText || '').toLowerCase().trim();
  const playStatus = String(score.playStatus || match.playStatus || '').toLowerCase().trim();
  const winnerUpper = String(match.winner || '').toUpperCase().trim();

  // Explicit void/refund/abandoned/no-result decisions are final
  if (TERMINAL_NO_PLAY_WINNERS.has(winnerUpper)) return false;

  const a = parseInningsSegments(score.teamA_runs, score.teamA_wickets);
  const b = parseInningsSegments(score.teamB_runs, score.teamB_wickets);
  const bothTeamsBatted = a.hasPlay && b.hasPlay;
  const target = Number(score.target || 0);
  const oversNum = parseFloat(String(score.overs || '0')) || 0;

  // 1. Explicit innings break flags pushed by Roanuz backend
  if (
    match.isInningsBreak === true ||
    score.isInningsBreak === true ||
    playStatus === 'innings_break' ||
    statusText.includes('innings break')
  ) {
    return true;
  }

  // 2. One-sided target set (1st innings finished, chasing team 0/0) — T10, T20, ODI, Test 4th innings
  if (target > 0 && !bothTeamsBatted && (a.hasPlay || b.hasPlay)) {
    return true;
  }

  // 3. Target set while chasing innings is still at 0.0 overs (never when 'Final' or both teams batted)
  const oversStrLower = String(score.overs || '').toLowerCase().trim();
  if (
    target > 0 &&
    !bothTeamsBatted &&
    oversStrLower !== 'final' &&
    oversNum === 0 &&
    !['finished', 'completed', 'ended'].includes(statusText) &&
    !/\bwon\b|\btied\b|\bdrawn\b|\bno\s+result\b/i.test(statusText)
  ) {
    return true;
  }

  return false;
}

export function isMatchLivePause(match) {
  if (!match) return false;
  if (isMatchInInningsBreak(match)) return true;
  const score = match.score || {};
  const statusText = String(score.statusText || match.statusText || '').toLowerCase().trim();
  const winnerUpper = String(match.winner || '').toUpperCase().trim();
  if (TERMINAL_NO_PLAY_WINNERS.has(winnerUpper)) return false;
  return Boolean(
    !match.winner && (
      statusText.includes('stump') ||
      statusText.includes('lunch') ||
      statusText.includes('tea') ||
      statusText.includes('rain') ||
      statusText.includes('bad light') ||
      statusText.includes('delay')
    )
  );
}

/**
 * Returns true ONLY when a match has genuinely completed (never during an innings break).
 */
export function isMatchTrulyCompleted(match) {
  if (!match) return false;
  if (isMatchInInningsBreak(match)) return false;
  if (isMatchLivePause(match)) return false;

  return Boolean(
    match.status !== 'live' && (
      match.isCompleted === true ||
      match.status === 'completed' ||
      match.status === 'resulted' ||
      Boolean(match.winner)
    )
  );
}

export function getInningsPhaseLabel(match) {
  if (!match) return '';
  if (isMatchInInningsBreak(match)) return 'INNINGS BREAK';
  const score = match.score || {};
  const innings = Number(score.innings || 1);
  if (innings === 4) return '4th Innings in progress';
  if (innings === 3) return '3rd Innings in progress';
  if (innings === 2) return '2nd Innings in progress';
  return '1st Innings in progress';
}
