export interface UserProfile {
  displayName: string;
  minecraftName: string;
  bio: string;
  favoriteMode: string;
  favoriteBiome: string;
  buildStyle: string;
  favoriteBlock: string;
  favoriteMob: string;
  timezone: string;
  playHours: string;
  lookingToPlay: boolean;
  status: string;
  activity: string;
  lastSeenAt: string;
  avatarColor: string;
}

export interface AuthUser {
  username: string;
  createdAt: string;
  lastLoginAt?: string;
  profile: UserProfile;
  presence?: {
    status: string;
    activity: string;
    isOnline: boolean;
    lastSeenAt: string;
  };
  relationship?: string;
}

export interface AuthRecord extends AuthUser {
  token: string;
}

interface AuthResponse {
  token: string;
  user: AuthUser;
  recoveryCodes?: string[];
}

const envApiBaseUrl = (import.meta as ImportMeta & { env?: { VITE_API_BASE_URL?: string } }).env?.VITE_API_BASE_URL;
const apiBaseUrl = envApiBaseUrl || "http://127.0.0.1:4100";
const sessionStorageKey = "sugar-gliders:server-session:v1";
const recoveryStorageKey = "sugar-gliders:latest-recovery-codes:v1";
const legacyStorageKeys = [
  "sugar-gliders:auth:v1",
  "sugar-gliders:workspace:v2",
  "sugar-gliders:conversations",
  "sugar-gliders:social:v1"
];

async function requestJson<T>(path: string, options: RequestInit = {}) {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers
    }
  });
  const payload = (await response.json()) as T & { error?: string };

  if (!response.ok) {
    throw new Error(payload.error ?? "Request failed.");
  }

  return payload;
}

function toAuthRecord(response: AuthResponse): AuthRecord {
  return {
    ...response.user,
    token: response.token
  };
}

export function storeRecoveryCodes(username: string, recoveryCodes?: string[]) {
  if (!recoveryCodes?.length) {
    return;
  }

  window.localStorage.setItem(
    recoveryStorageKey,
    JSON.stringify({
      username,
      recoveryCodes,
      createdAt: new Date().toISOString()
    })
  );
}

export function loadLatestRecoveryCodes() {
  const raw = window.localStorage.getItem(recoveryStorageKey);

  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as {
      username: string;
      recoveryCodes: string[];
      createdAt: string;
    };
  } catch {
    return null;
  }
}

export function getAuthToken(record: AuthRecord | null) {
  return record?.token ?? "";
}

export function loadAuthRecord() {
  const raw = window.localStorage.getItem(sessionStorageKey);

  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as AuthRecord;
  } catch {
    return null;
  }
}

export function saveAuthRecord(record: AuthRecord) {
  window.localStorage.setItem(sessionStorageKey, JSON.stringify(record));
}

export function clearAuthRecord() {
  window.localStorage.removeItem(sessionStorageKey);
}

export function clearLegacyChatStorage() {
  legacyStorageKeys.forEach((key) => window.localStorage.removeItem(key));
}

export function validateCredentials(username: string, passwordOne: string, passwordTwo: string) {
  if (username.trim().length < 1) {
    return "Username is required.";
  }

  if (passwordOne.length < 8 || passwordTwo.length < 8) {
    return "Both passwords must be at least 8 characters.";
  }

  if (passwordOne === passwordTwo) {
    return "Password #1 and password #2 must be different.";
  }

  return null;
}

export async function createAuthRecord(username: string, passwordOne: string, passwordTwo: string) {
  const payload = await requestJson<AuthResponse>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ username, passwordOne, passwordTwo })
  });
  storeRecoveryCodes(payload.user.username, payload.recoveryCodes);
  return toAuthRecord(payload);
}

export async function verifyCredentials(username: string, passwordOne: string, passwordTwo: string) {
  const payload = await requestJson<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, passwordOne, passwordTwo })
  });
  return toAuthRecord(payload);
}

export async function resetCredentials(
  username: string,
  recoveryCode: string,
  passwordOne: string,
  passwordTwo: string
) {
  const payload = await requestJson<AuthResponse>("/api/auth/reset", {
    method: "POST",
    body: JSON.stringify({ username, recoveryCode, passwordOne, passwordTwo })
  });
  storeRecoveryCodes(payload.user.username, payload.recoveryCodes);
  return toAuthRecord(payload);
}

export async function logout(record: AuthRecord | null) {
  if (!record) {
    return;
  }

  await requestJson<{ ok: boolean }>("/api/auth/logout", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${record.token}`
    }
  });
}

export { apiBaseUrl };
