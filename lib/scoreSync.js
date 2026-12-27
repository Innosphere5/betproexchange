/**
 * Monotonic live-score comparison helpers so delayed REST polls or late Socket.IO
 * frames never regress the displayed score (e.g. reverting 150/7 (18.5) back to 147/7 (18.4)).
 */

function parseRunsAndWickets(val) {
  if (val === undefined || val === null) return { runs: 0, wickets: 0 };
  const raw = String(val).trim();
  const latest = raw.includes("&") ? raw.split("&").pop().trim() : raw;
  const parts = latest.split(/[\/-]/);
  return {
    runs: parseInt(parts[0], 10) || 0,
    wickets: parts[1] !== undefined && parts[1] !== "" ? parseInt(parts[1], 10) || 0 : 0,
  };
}

function oversToLegalBalls(oversVal) {
  if (oversVal === undefined || oversVal === null) return 0;
  const raw = String(oversVal).trim().toLowerCase();
  if (!raw || raw === "final") return 0;
  const [ov, b] = raw.split(".");
  return (parseInt(ov, 10) || 0) * 6 + Math.min(5, Math.max(0, parseInt(b, 10) || 0));
}

export function extractScoreProgress(score) {
  if (!score || typeof score !== "object") {
    return { innings: 0, legalBalls: 0, runs: 0, wickets: 0, overLen: 0 };
  }
  const innings = Number(score.innings) || 1;
  const isTeamB = score.battingTeam === "teamB" || (Number(score.target) > 0 && !score.battingTeam);
  const active = parseRunsAndWickets(isTeamB ? score.teamB_runs : score.teamA_runs);
  const explicitWkts = Number(isTeamB ? (score.teamB_wickets ?? score.wickets) : (score.teamA_wickets ?? score.wickets));
  const wickets = Number.isFinite(explicitWkts) ? Math.max(active.wickets, explicitWkts) : active.wickets;
  const overLen = Array.isArray(score.thisOver) ? score.thisOver.length : 0;

  return {
    innings,
    legalBalls: oversToLegalBalls(score.overs),
    runs: active.runs,
    wickets,
    overLen,
  };
}

/**
 * Returns true if `incoming` represents a strictly older score state than `current`.
 */
export function isScoreOlder(incoming, current) {
  if (!current || typeof current !== "object") return false;
  if (!incoming || typeof incoming !== "object") return true;

  // Never freeze UI on a stale "Final" or 1st-innings/innings-break snapshot when live 2nd-innings play arrives
  const curOversRaw = String(current.overs || "").trim().toLowerCase();
  const incOversRaw = String(incoming.overs || "").trim().toLowerCase();
  if (curOversRaw === "final" && incOversRaw && incOversRaw !== "final") {
    return false;
  }
  const incHasTeamFlip =
    Boolean(current.battingTeam) &&
    Boolean(incoming.battingTeam) &&
    current.battingTeam !== incoming.battingTeam &&
    (Number(incoming.target) > 0 || Number(current.target) > 0) &&
    incOversRaw !== "final";
  if (incHasTeamFlip) {
    return false;
  }

  const inc = extractScoreProgress(incoming);
  const cur = extractScoreProgress(current);

  if (inc.innings !== cur.innings) {
    return inc.innings < cur.innings;
  }
  if (inc.legalBalls !== cur.legalBalls) {
    return inc.legalBalls < cur.legalBalls;
  }
  if (inc.runs !== cur.runs) {
    return inc.runs < cur.runs;
  }
  if (inc.wickets !== cur.wickets) {
    return inc.wickets < cur.wickets;
  }
  // Within the same legal ball, preserve extra delivery badges (Wd / Nb) instead of dropping them
  if (inc.overLen < cur.overLen && cur.overLen > 0) {
    return true;
  }
  return false;
}
