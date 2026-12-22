export const DEFAULT_BET_SETTINGS = {
  stake1: 2000,
  stake2: 5000,
  stake3: 10000,
  stake4: 25000,
  plus1: 1000,
  plus2: 5000,
  plus3: 10000,
  plus4: 25000,
};

const SETTING_KEYS = [
  "stake1",
  "stake2",
  "stake3",
  "stake4",
  "plus1",
  "plus2",
  "plus3",
  "plus4",
];

export function normalizeBetSettings(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const result = {};
  for (const key of SETTING_KEYS) {
    const num = Number(source[key]);
    result[key] =
      Number.isFinite(num) && num >= 0
        ? Math.round(num)
        : DEFAULT_BET_SETTINGS[key];
  }
  return result;
}

export function getInitialStakeValue(settings) {
  const normalized = normalizeBetSettings(settings);
  return normalized.stake1 > 0 ? String(normalized.stake1) : "";
}

export function getQuickStakeValues(settings) {
  const normalized = normalizeBetSettings(settings);
  return [
    normalized.stake1,
    normalized.stake2,
    normalized.stake3,
    normalized.stake4,
  ];
}

export function getPlusStakeValues(settings) {
  const normalized = normalizeBetSettings(settings);
  return [
    normalized.plus1,
    normalized.plus2,
    normalized.plus3,
    normalized.plus4,
  ];
}

export function readStoredBetSettings() {
  if (typeof window === "undefined") return { ...DEFAULT_BET_SETTINGS };
  try {
    const rawSession = localStorage.getItem("user_session");
    if (rawSession) {
      const parsed = JSON.parse(rawSession);
      if (parsed?.settings && typeof parsed.settings === "object") {
        return normalizeBetSettings(parsed.settings);
      }
    }
  } catch {}
  return { ...DEFAULT_BET_SETTINGS };
}

export function saveStoredBetSettings(settings) {
  const normalized = normalizeBetSettings(settings);
  if (typeof window === "undefined") return normalized;
  try {
    const rawSession = localStorage.getItem("user_session");
    const parsed = rawSession ? JSON.parse(rawSession) : {};
    parsed.settings = normalized;
    localStorage.setItem("user_session", JSON.stringify(parsed));
    window.dispatchEvent(
      new CustomEvent("user-settings-updated", {
        detail: { settings: normalized },
      })
    );
  } catch {}
  return normalized;
}
