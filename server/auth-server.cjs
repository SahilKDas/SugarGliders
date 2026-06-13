const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const host = process.env.SUGAR_AUTH_HOST || "127.0.0.1";
const port = Number(process.env.SUGAR_AUTH_PORT || 4100);
const dataDir = path.join(__dirname, "data");
const dbPath = path.join(dataDir, "server-data.json");
const sessions = new Map();

const blockedWords = [
  "fuck",
  "fucking",
  "shit",
  "bullshit",
  "bitch",
  "asshole",
  "bastard",
  "dick",
  "piss",
  "slut",
  "whore",
  "damn"
];

const safetyPatterns = [
  {
    pattern: /\b(kys|kill yourself|go die)\b/i,
    message: "That message was blocked for harassment or self-harm language."
  },
  {
    pattern: /\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/,
    message: "That message looks like it includes a phone number. Keep personal info out of chat."
  },
  {
    pattern: /\b[\w.%+-]+@[\w.-]+\.[a-z]{2,}\b/i,
    message: "That message looks like it includes an email address. Keep personal info out of chat."
  },
  {
    pattern: /\b(?:\d{1,3}\.){3}\d{1,3}\b/,
    message: "IP addresses are blocked in chat."
  }
];

function defaultDb() {
  return {
    users: [],
    messages: [],
    friendRequests: [],
    blocks: [],
    reports: [],
    parties: [],
    serverCards: [],
    calls: [],
    callSignals: []
  };
}

function defaultProfile(username) {
  return {
    displayName: username,
    minecraftName: "",
    bio: "",
    favoriteMode: "Survival",
    favoriteBiome: "Plains",
    buildStyle: "Starter bases",
    favoriteBlock: "Grass Block",
    favoriteMob: "Axolotl",
    timezone: "",
    playHours: "",
    lookingToPlay: false,
    status: "offline",
    activity: "",
    lastSeenAt: "",
    avatarColor: getAccent(username)
  };
}

function ensureDb() {
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(dbPath)) {
    fs.writeFileSync(dbPath, JSON.stringify(defaultDb(), null, 2));
  }
}

function migrateDb(db) {
  const next = {
    ...defaultDb(),
    ...db
  };
  next.users = Array.isArray(next.users) ? next.users : [];
  next.messages = Array.isArray(next.messages) ? next.messages : [];
  next.friendRequests = Array.isArray(next.friendRequests) ? next.friendRequests : [];
  next.blocks = Array.isArray(next.blocks) ? next.blocks : [];
  next.reports = Array.isArray(next.reports) ? next.reports : [];
  next.parties = Array.isArray(next.parties) ? next.parties : [];
  next.serverCards = Array.isArray(next.serverCards) ? next.serverCards : [];
  next.calls = Array.isArray(next.calls) ? next.calls : [];
  next.callSignals = Array.isArray(next.callSignals) ? next.callSignals : [];
  next.users = next.users.map((user) => ({
    ...user,
    profile: {
      ...defaultProfile(user.username),
      ...(user.profile || {})
    },
    recoveryCodes: Array.isArray(user.recoveryCodes) ? user.recoveryCodes : []
  }));
  next.parties = next.parties.map((party) => ({
    ...party,
    members: Array.isArray(party.members) ? party.members : [],
    maxPlayers: Number(party.maxPlayers || 4)
  }));
  next.serverCards = next.serverCards.map((card) => ({
    ...card,
    tags: Array.isArray(card.tags) ? card.tags : []
  }));
  next.calls = next.calls.map((call) => {
    const participants = Array.isArray(call.participants)
      ? call.participants.map(normalizeUsername).filter(Boolean)
      : [call.caller, call.callee].map(normalizeUsername).filter(Boolean);
    const uniqueParticipants = [...new Set(participants)];
    return {
      ...call,
      kind: call.kind || (uniqueParticipants.length > 2 ? "group" : "direct"),
      participants: uniqueParticipants,
      accepted: Array.isArray(call.accepted) ? [...new Set(call.accepted.map(normalizeUsername).filter(Boolean))] : [call.caller].map(normalizeUsername).filter(Boolean),
      declined: Array.isArray(call.declined) ? [...new Set(call.declined.map(normalizeUsername).filter(Boolean))] : [],
      left: Array.isArray(call.left) ? [...new Set(call.left.map(normalizeUsername).filter(Boolean))] : []
    };
  });
  return next;
}

function readDb() {
  ensureDb();
  try {
    return migrateDb(JSON.parse(fs.readFileSync(dbPath, "utf8")));
  } catch {
    return defaultDb();
  }
}

function writeDb(db) {
  ensureDb();
  fs.writeFileSync(dbPath, JSON.stringify(migrateDb(db), null, 2));
}

function normalizeUsername(username) {
  return String(username || "").trim().toLowerCase();
}

function getAccent(username) {
  const palette = ["#b5e7bf", "#8fd2ff", "#ff9a8a", "#f6d88a", "#d4b5ff", "#8ef0d4"];
  const total = [...String(username || "sg")].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return palette[total % palette.length];
}

function publicUser(user, relationship = "none") {
  const profile = user.profile || defaultProfile(user.username);
  const lastSeenAt = profile.lastSeenAt || user.lastLoginAt || user.createdAt;
  const isOnline = lastSeenAt ? Date.now() - new Date(lastSeenAt).getTime() < 70_000 : false;

  return {
    username: user.username,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    profile: {
      ...profile,
      status: isOnline ? profile.status || "online" : "offline",
      lastSeenAt
    },
    presence: {
      status: isOnline ? profile.status || "online" : "offline",
      activity: profile.activity || "",
      isOnline,
      lastSeenAt
    },
    relationship
  };
}

function validateCredentials(username, passwordOne, passwordTwo) {
  if (normalizeUsername(username).length < 1) {
    return "Username is required.";
  }

  if (String(passwordOne || "").length < 8 || String(passwordTwo || "").length < 8) {
    return "Both passwords must be at least 8 characters.";
  }

  if (passwordOne === passwordTwo) {
    return "Password #1 and password #2 must be different.";
  }

  return null;
}

function normalizeForSafety(input) {
  return String(input)
    .toLowerCase()
    .replace(/[@4]/g, "a")
    .replace(/[!1|]/g, "i")
    .replace(/3/g, "e")
    .replace(/0/g, "o")
    .replace(/5|\$/g, "s")
    .replace(/7/g, "t")
    .replace(/(.)\1{2,}/g, "$1$1")
    .replace(/[^a-z0-9\s]/g, " ");
}

function checkMessageSafety(input) {
  const body = String(input || "").trim();
  const normalized = normalizeForSafety(body);

  if (!body) {
    return { ok: false, message: "Type a message before sending." };
  }

  if (body.length > 500) {
    return { ok: false, message: "Keep messages under 500 characters." };
  }

  if (/(.)\1{9,}/.test(body)) {
    return { ok: false, message: "That message looks spammy. Try rephrasing it." };
  }

  const hasBlockedWord = blockedWords.some((word) => new RegExp(`(^|\\s)${word}(\\s|$)`, "i").test(normalized));
  if (hasBlockedWord) {
    return { ok: false, message: "That message was blocked for profanity. Keep chat friendly." };
  }

  const failedPattern = safetyPatterns.find(({ pattern }) => pattern.test(body));
  if (failedPattern) {
    return { ok: false, message: failedPattern.message };
  }

  return { ok: true };
}

function getPasswordMaterial(username, passwordOne, passwordTwo) {
  return `${normalizeUsername(username)}\u001f${passwordOne}\u001f${passwordTwo}`;
}

function hashPassword(username, passwordOne, passwordTwo, salt) {
  return crypto.scryptSync(getPasswordMaterial(username, passwordOne, passwordTwo), salt, 64).toString("base64");
}

function hashRecoveryCode(username, code, salt) {
  return crypto.scryptSync(`recovery\u001f${normalizeUsername(username)}\u001f${String(code).trim()}`, salt, 32).toString("base64");
}

function createRecoveryCode() {
  return crypto.randomBytes(9).toString("base64url").toUpperCase().replace(/_/g, "A").replace(/-/g, "B");
}

function createRecoveryCodes(username, count = 5) {
  const codes = Array.from({ length: count }, createRecoveryCode);
  return {
    plain: codes,
    hashed: codes.map((code) => {
      const salt = crypto.randomBytes(16).toString("base64");
      return {
        salt,
        hash: hashRecoveryCode(username, code, salt),
        createdAt: new Date().toISOString()
      };
    })
  };
}

function verifyRecoveryCode(user, code) {
  const trimmed = String(code || "").trim();
  return user.recoveryCodes.find((entry) => {
    if (entry.usedAt) {
      return false;
    }
    const candidate = hashRecoveryCode(user.username, trimmed, entry.salt);
    const left = Buffer.from(candidate);
    const right = Buffer.from(entry.hash);
    return left.length === right.length && crypto.timingSafeEqual(left, right);
  });
}

function createSession(username) {
  const token = crypto.randomBytes(32).toString("base64url");
  sessions.set(token, {
    username,
    createdAt: Date.now()
  });
  return token;
}

function getBearerToken(req) {
  const header = req.headers.authorization || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1] || "";
}

function getSessionUser(req) {
  const token = getBearerToken(req);
  const session = sessions.get(token);
  if (!session) {
    return null;
  }
  return session.username;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
  });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        req.destroy();
        reject(new Error("Request body is too large."));
      }
    });
    req.on("end", () => {
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON."));
      }
    });
    req.on("error", reject);
  });
}

function samePair(message, left, right) {
  return (message.from === left && message.to === right) || (message.from === right && message.to === left);
}

function findUser(db, username) {
  return db.users.find((user) => user.username === normalizeUsername(username));
}

function isBlocked(db, left, right) {
  return db.blocks.some((block) => block.from === left && block.to === right);
}

function areFriends(db, left, right) {
  return db.friendRequests.some(
    (request) =>
      request.status === "accepted" &&
      ((request.from === left && request.to === right) || (request.from === right && request.to === left))
  );
}

function relationshipFor(db, me, other) {
  if (isBlocked(db, me, other)) {
    return "blocked";
  }
  if (isBlocked(db, other, me)) {
    return "blocked-by";
  }
  const request = db.friendRequests.find(
    (candidate) =>
      (candidate.from === me && candidate.to === other) ||
      (candidate.from === other && candidate.to === me)
  );
  if (!request) {
    return "none";
  }
  if (request.status === "accepted") {
    return "friend";
  }
  if (request.status === "pending" && request.from === me) {
    return "outgoing";
  }
  if (request.status === "pending" && request.to === me) {
    return "incoming";
  }
  return "none";
}

function summarizeFriends(db, username) {
  const others = db.users.filter((user) => user.username !== username);
  return {
    friends: others.filter((user) => relationshipFor(db, username, user.username) === "friend").map((user) => publicUser(user, "friend")),
    incoming: others.filter((user) => relationshipFor(db, username, user.username) === "incoming").map((user) => publicUser(user, "incoming")),
    outgoing: others.filter((user) => relationshipFor(db, username, user.username) === "outgoing").map((user) => publicUser(user, "outgoing")),
    discover: others.filter((user) => relationshipFor(db, username, user.username) === "none").map((user) => publicUser(user, "none")),
    blocked: others.filter((user) => relationshipFor(db, username, user.username) === "blocked").map((user) => publicUser(user, "blocked"))
  };
}

function touchPresence(db, username, status = "online", activity = "") {
  const user = findUser(db, username);
  if (!user) {
    return null;
  }

  user.profile = {
    ...defaultProfile(username),
    ...(user.profile || {}),
    status,
    activity: String(activity || user.profile?.activity || "").slice(0, 80),
    lastSeenAt: new Date().toISOString()
  };
  return user;
}

function participantNames(call) {
  if (Array.isArray(call.participants) && call.participants.length) {
    return [...new Set(call.participants.map(normalizeUsername).filter(Boolean))];
  }

  return [call.caller, call.callee].map(normalizeUsername).filter(Boolean);
}

function isCallParticipant(call, username) {
  return participantNames(call).includes(username);
}

function callPartner(call, username) {
  return participantNames(call).find((participant) => participant !== username) || "";
}

function publicCall(db, call, username) {
  const partner = findUser(db, callPartner(call, username));
  const participants = participantNames(call);
  const accepted = Array.isArray(call.accepted) ? call.accepted : [call.caller].filter(Boolean);
  const declined = Array.isArray(call.declined) ? call.declined : [];
  const left = Array.isArray(call.left) ? call.left : [];

  return {
    id: call.id,
    caller: call.caller,
    callee: call.callee || "",
    kind: call.kind || (participants.length > 2 ? "group" : "direct"),
    partyId: call.partyId || "",
    title: call.title || "",
    status: call.status,
    partner: partner ? publicUser(partner, relationshipFor(db, username, partner.username)) : null,
    participants: participants.map((participant) => {
      const user = findUser(db, participant);
      return user ? publicUser(user, relationshipFor(db, username, participant)) : { username: participant };
    }),
    accepted,
    declined,
    left,
    createdAt: call.createdAt,
    updatedAt: call.updatedAt,
    endedAt: call.endedAt || ""
  };
}

function activeCallsFor(db, username) {
  return db.calls.filter(
    (call) =>
      isCallParticipant(call, username) &&
      !["ended", "declined", "missed"].includes(call.status) &&
      !(Array.isArray(call.declined) && call.declined.includes(username)) &&
      !(Array.isArray(call.left) && call.left.includes(username))
  );
}

function sanitizeTags(input) {
  const tags = Array.isArray(input) ? input : String(input || "").split(",");
  return tags
    .map((tag) => String(tag).trim().slice(0, 24))
    .filter(Boolean)
    .slice(0, 6);
}

function publicServerCard(db, card, username) {
  const owner = findUser(db, card.owner);
  return {
    id: card.id,
    owner: card.owner,
    ownerProfile: owner ? publicUser(owner, relationshipFor(db, username, owner.username)) : null,
    name: card.name,
    address: card.address,
    version: card.version,
    description: card.description,
    gameMode: card.gameMode,
    status: card.status,
    visibility: card.visibility,
    tags: card.tags || [],
    createdAt: card.createdAt,
    updatedAt: card.updatedAt
  };
}

function canSeeServerCard(db, username, card) {
  return card.owner === username || card.visibility === "public" || areFriends(db, username, card.owner);
}

function publicParty(db, party, username) {
  const owner = findUser(db, party.owner);
  return {
    id: party.id,
    owner: party.owner,
    ownerProfile: owner ? publicUser(owner, relationshipFor(db, username, owner.username)) : null,
    name: party.name,
    mode: party.mode,
    serverCardId: party.serverCardId || "",
    status: party.status,
    maxPlayers: party.maxPlayers,
    note: party.note || "",
    members: party.members.map((member) => {
      const user = findUser(db, member.username);
      return {
        username: member.username,
        role: member.role || "member",
        joinedAt: member.joinedAt,
        user: user ? publicUser(user, relationshipFor(db, username, member.username)) : null
      };
    }),
    createdAt: party.createdAt,
    updatedAt: party.updatedAt
  };
}

function canSeeParty(db, username, party) {
  return party.owner === username || party.members.some((member) => member.username === username) || areFriends(db, username, party.owner);
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    sendJson(res, 204, {});
    return;
  }

  const url = new URL(req.url || "/", `http://${req.headers.host || `${host}:${port}`}`);

  try {
    if (req.method === "GET" && url.pathname === "/health") {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/auth/register") {
      const body = await readBody(req);
      const username = normalizeUsername(body.username);
      const error = validateCredentials(username, body.passwordOne, body.passwordTwo);
      if (error) {
        sendJson(res, 400, { error });
        return;
      }

      const db = readDb();
      if (findUser(db, username)) {
        sendJson(res, 409, { error: "That username already exists." });
        return;
      }

      const salt = crypto.randomBytes(24).toString("base64");
      const recoveryCodes = createRecoveryCodes(username);
      const now = new Date().toISOString();
      const user = {
        username,
        salt,
        passwordHash: hashPassword(username, body.passwordOne, body.passwordTwo, salt),
        recoveryCodes: recoveryCodes.hashed,
        profile: {
          ...defaultProfile(username),
          status: "online",
          lastSeenAt: now
        },
        createdAt: now,
        lastLoginAt: now
      };
      db.users.push(user);
      writeDb(db);

      const token = createSession(username);
      sendJson(res, 201, { token, user: publicUser(user), recoveryCodes: recoveryCodes.plain });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/auth/login") {
      const body = await readBody(req);
      const username = normalizeUsername(body.username);
      const db = readDb();
      const user = findUser(db, username);
      if (!user) {
        sendJson(res, 401, { error: "Username, password #1, or password #2 did not match." });
        return;
      }

      const candidateHash = hashPassword(username, body.passwordOne || "", body.passwordTwo || "", user.salt);
      const left = Buffer.from(candidateHash);
      const right = Buffer.from(user.passwordHash);
      if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) {
        sendJson(res, 401, { error: "Username, password #1, or password #2 did not match." });
        return;
      }

      user.lastLoginAt = new Date().toISOString();
      user.profile.status = "online";
      user.profile.lastSeenAt = user.lastLoginAt;
      writeDb(db);
      const token = createSession(username);
      sendJson(res, 200, { token, user: publicUser(user) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/auth/reset") {
      const body = await readBody(req);
      const username = normalizeUsername(body.username);
      const error = validateCredentials(username, body.passwordOne, body.passwordTwo);
      if (error) {
        sendJson(res, 400, { error });
        return;
      }

      const db = readDb();
      const user = findUser(db, username);
      const codeEntry = user ? verifyRecoveryCode(user, body.recoveryCode) : null;
      if (!user || !codeEntry) {
        sendJson(res, 401, { error: "Recovery code did not match." });
        return;
      }

      const salt = crypto.randomBytes(24).toString("base64");
      const recoveryCodes = createRecoveryCodes(username);
      user.salt = salt;
      user.passwordHash = hashPassword(username, body.passwordOne, body.passwordTwo, salt);
      user.recoveryCodes = recoveryCodes.hashed;
      user.lastLoginAt = new Date().toISOString();
      user.profile.status = "online";
      user.profile.lastSeenAt = user.lastLoginAt;
      writeDb(db);
      const token = createSession(username);
      sendJson(res, 200, { token, user: publicUser(user), recoveryCodes: recoveryCodes.plain });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/auth/logout") {
      const token = getBearerToken(req);
      const username = getSessionUser(req);
      sessions.delete(token);
      if (username) {
        const db = readDb();
        const user = findUser(db, username);
        if (user) {
          user.profile.status = "offline";
          user.profile.activity = "";
          user.profile.lastSeenAt = new Date().toISOString();
          writeDb(db);
        }
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    const username = getSessionUser(req);
    if (!username) {
      sendJson(res, 401, { error: "Sign in again." });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/me") {
      const db = readDb();
      const user = findUser(db, username);
      sendJson(res, 200, { user: user ? publicUser(user) : { username } });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/presence") {
      const body = await readBody(req);
      const db = readDb();
      const user = touchPresence(db, username, String(body.status || "online").slice(0, 24), body.activity);
      if (!user) {
        sendJson(res, 404, { error: "User not found." });
        return;
      }
      writeDb(db);
      sendJson(res, 200, { user: publicUser(user) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/profile") {
      const body = await readBody(req);
      const db = readDb();
      const user = findUser(db, username);
      if (!user) {
        sendJson(res, 404, { error: "User not found." });
        return;
      }

      user.profile = {
        ...user.profile,
        displayName: String(body.displayName || user.profile.displayName || username).slice(0, 40),
        minecraftName: String(body.minecraftName || "").slice(0, 32),
        bio: String(body.bio || "").slice(0, 180),
        favoriteMode: String(body.favoriteMode || "Survival").slice(0, 32),
        favoriteBiome: String(body.favoriteBiome || "Plains").slice(0, 32),
        buildStyle: String(body.buildStyle || "Starter bases").slice(0, 40),
        favoriteBlock: String(body.favoriteBlock || "Grass Block").slice(0, 40),
        favoriteMob: String(body.favoriteMob || "Axolotl").slice(0, 40),
        timezone: String(body.timezone || "").slice(0, 48),
        playHours: String(body.playHours || "").slice(0, 48),
        lookingToPlay: Boolean(body.lookingToPlay),
        status: String(body.status || "online").slice(0, 24),
        activity: String(body.activity || user.profile.activity || "").slice(0, 80),
        lastSeenAt: new Date().toISOString(),
        avatarColor: String(body.avatarColor || user.profile.avatarColor || getAccent(username)).slice(0, 16)
      };
      writeDb(db);
      sendJson(res, 200, { user: publicUser(user) });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/users") {
      const db = readDb();
      sendJson(res, 200, {
        users: db.users
          .filter((user) => user.username !== username)
          .map((user) => publicUser(user, relationshipFor(db, username, user.username)))
      });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/friends") {
      const db = readDb();
      sendJson(res, 200, summarizeFriends(db, username));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/friends/request") {
      const body = await readBody(req);
      const to = normalizeUsername(body.to);
      const db = readDb();
      if (to === username) {
        sendJson(res, 400, { error: "You cannot friend yourself." });
        return;
      }
      if (!findUser(db, to)) {
        sendJson(res, 404, { error: "That user does not exist." });
        return;
      }
      if (isBlocked(db, username, to) || isBlocked(db, to, username)) {
        sendJson(res, 403, { error: "That friend request cannot be sent." });
        return;
      }

      const reverse = db.friendRequests.find((request) => request.from === to && request.to === username && request.status === "pending");
      if (reverse) {
        reverse.status = "accepted";
        reverse.respondedAt = new Date().toISOString();
        writeDb(db);
        sendJson(res, 200, summarizeFriends(db, username));
        return;
      }

      const existing = db.friendRequests.find(
        (request) => (request.from === username && request.to === to) || (request.from === to && request.to === username)
      );
      if (existing && existing.status !== "declined") {
        sendJson(res, 409, { error: "A friend relationship or request already exists." });
        return;
      }

      db.friendRequests.push({
        id: crypto.randomUUID(),
        from: username,
        to,
        status: "pending",
        createdAt: new Date().toISOString()
      });
      writeDb(db);
      sendJson(res, 201, summarizeFriends(db, username));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/friends/respond") {
      const body = await readBody(req);
      const from = normalizeUsername(body.from);
      const action = body.action === "accept" ? "accepted" : "declined";
      const db = readDb();
      const request = db.friendRequests.find((candidate) => candidate.from === from && candidate.to === username && candidate.status === "pending");
      if (!request) {
        sendJson(res, 404, { error: "Friend request not found." });
        return;
      }
      request.status = action;
      request.respondedAt = new Date().toISOString();
      writeDb(db);
      sendJson(res, 200, summarizeFriends(db, username));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/friends/remove") {
      const body = await readBody(req);
      const other = normalizeUsername(body.username);
      const db = readDb();
      db.friendRequests = db.friendRequests.filter(
        (request) => !((request.from === username && request.to === other) || (request.from === other && request.to === username))
      );
      writeDb(db);
      sendJson(res, 200, summarizeFriends(db, username));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/blocks") {
      const body = await readBody(req);
      const other = normalizeUsername(body.username);
      const db = readDb();
      if (!findUser(db, other)) {
        sendJson(res, 404, { error: "That user does not exist." });
        return;
      }
      if (!db.blocks.some((block) => block.from === username && block.to === other)) {
        db.blocks.push({ from: username, to: other, createdAt: new Date().toISOString() });
      }
      db.friendRequests = db.friendRequests.filter(
        (request) => !((request.from === username && request.to === other) || (request.from === other && request.to === username))
      );
      writeDb(db);
      sendJson(res, 200, summarizeFriends(db, username));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/blocks/unblock") {
      const body = await readBody(req);
      const other = normalizeUsername(body.username);
      const db = readDb();
      db.blocks = db.blocks.filter((block) => !(block.from === username && block.to === other));
      writeDb(db);
      sendJson(res, 200, summarizeFriends(db, username));
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/messages") {
      const withUser = normalizeUsername(url.searchParams.get("with"));
      if (!withUser) {
        sendJson(res, 400, { error: "Missing chat partner." });
        return;
      }

      const db = readDb();
      if (!areFriends(db, username, withUser)) {
        sendJson(res, 403, { error: "You can only message accepted friends." });
        return;
      }

      sendJson(res, 200, {
        messages: db.messages.filter((message) => samePair(message, username, withUser))
      });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/messages") {
      const body = await readBody(req);
      const to = normalizeUsername(body.to);
      const text = String(body.body || "").trim();
      const safety = checkMessageSafety(text);
      if (!safety.ok) {
        sendJson(res, 400, { error: safety.message || "That message was blocked by safe chat." });
        return;
      }

      const db = readDb();
      if (!findUser(db, to)) {
        sendJson(res, 404, { error: "That user does not exist." });
        return;
      }
      if (to === username) {
        sendJson(res, 400, { error: "You cannot message yourself." });
        return;
      }
      if (!areFriends(db, username, to)) {
        sendJson(res, 403, { error: "You can only message accepted friends." });
        return;
      }
      if (isBlocked(db, username, to) || isBlocked(db, to, username)) {
        sendJson(res, 403, { error: "That chat is blocked." });
        return;
      }

      const message = {
        id: crypto.randomUUID(),
        from: username,
        to,
        body: text,
        createdAt: new Date().toISOString()
      };
      db.messages.push(message);
      writeDb(db);
      sendJson(res, 201, { message });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/calls") {
      const db = readDb();
      sendJson(res, 200, {
        calls: activeCallsFor(db, username).map((call) => publicCall(db, call, username))
      });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/calls/start") {
      const body = await readBody(req);
      const db = readDb();
      const partyId = String(body.partyId || "");
      const to = normalizeUsername(body.to);
      let participants = [];
      let kind = "direct";
      let title = "";
      let callee = to;

      if (partyId) {
        const party = db.parties.find((candidate) => candidate.id === partyId && candidate.status !== "closed");
        if (!party || !party.members.some((member) => member.username === username)) {
          sendJson(res, 404, { error: "Party not found." });
          return;
        }
        participants = [...new Set(party.members.map((member) => normalizeUsername(member.username)).filter(Boolean))];
        kind = "group";
        title = party.name;
        callee = "";
        if (participants.length < 2) {
          sendJson(res, 400, { error: "A group call needs at least two party members." });
          return;
        }
      } else {
        if (to === username) {
          sendJson(res, 400, { error: "You cannot call yourself." });
          return;
        }
        if (!findUser(db, to)) {
          sendJson(res, 404, { error: "That user does not exist." });
          return;
        }
        if (!areFriends(db, username, to)) {
          sendJson(res, 403, { error: "You can only call accepted friends." });
          return;
        }
        if (isBlocked(db, username, to) || isBlocked(db, to, username)) {
          sendJson(res, 403, { error: "That call is blocked." });
          return;
        }
        participants = [username, to];
      }

      const existing = activeCallsFor(db, username).find((call) =>
        partyId ? call.partyId === partyId : participantNames(call).length === 2 && isCallParticipant(call, to)
      );
      if (existing) {
        sendJson(res, 200, { call: publicCall(db, existing, username) });
        return;
      }

      const now = new Date().toISOString();
      const call = {
        id: crypto.randomUUID(),
        caller: username,
        callee,
        kind,
        partyId,
        title,
        participants,
        accepted: [username],
        declined: [],
        left: [],
        status: "ringing",
        createdAt: now,
        updatedAt: now
      };
      db.calls.push(call);
      touchPresence(db, username, "in call", kind === "group" ? `Calling ${title}` : `Calling @${to}`);
      writeDb(db);
      sendJson(res, 201, { call: publicCall(db, call, username) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/calls/respond") {
      const body = await readBody(req);
      const db = readDb();
      const call = db.calls.find((candidate) => candidate.id === body.callId);
      if (!call || !isCallParticipant(call, username)) {
        sendJson(res, 404, { error: "Call not found." });
        return;
      }

      const action = String(body.action || "");
      const now = new Date().toISOString();
      if (action === "accept") {
        call.accepted = Array.isArray(call.accepted) ? call.accepted : [call.caller].filter(Boolean);
        call.declined = Array.isArray(call.declined) ? call.declined.filter((participant) => participant !== username) : [];
        call.left = Array.isArray(call.left) ? call.left.filter((participant) => participant !== username) : [];
        if (!call.accepted.includes(username)) {
          call.accepted.push(username);
        }
        call.status = "active";
        participantNames(call)
          .filter((participant) => call.accepted.includes(participant))
          .forEach((participant) => {
            touchPresence(db, participant, "in call", call.kind === "group" ? `In ${call.title || "group call"}` : `In call`);
          });
      } else if (action === "decline") {
        call.declined = Array.isArray(call.declined) ? call.declined : [];
        call.accepted = Array.isArray(call.accepted) ? call.accepted.filter((participant) => participant !== username) : [];
        if (!call.declined.includes(username)) {
          call.declined.push(username);
        }
        if (call.kind === "group" && username !== call.caller) {
          const remaining = participantNames(call).filter((participant) => participant !== call.caller && !call.declined.includes(participant));
          if (!remaining.length && call.accepted.length <= 1) {
            call.status = "declined";
            call.endedAt = now;
          }
          touchPresence(db, username, "online", "");
        } else {
          call.status = "declined";
          call.endedAt = now;
          participantNames(call).forEach((participant) => touchPresence(db, participant, "online", ""));
        }
      } else if (action === "end") {
        call.accepted = Array.isArray(call.accepted) ? call.accepted.filter((participant) => participant !== username) : [];
        if (call.kind === "group" && username !== call.caller && call.accepted.length > 1) {
          call.left = Array.isArray(call.left) ? call.left : [];
          if (!call.left.includes(username)) {
            call.left.push(username);
          }
          touchPresence(db, username, "online", "");
        } else {
          call.status = "ended";
          call.endedAt = now;
          participantNames(call).forEach((participant) => touchPresence(db, participant, "online", ""));
        }
      } else {
        sendJson(res, 400, { error: "Unsupported call action." });
        return;
      }

      call.updatedAt = now;
      writeDb(db);
      sendJson(res, 200, { call: publicCall(db, call, username) });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/calls/signals") {
      const callId = String(url.searchParams.get("callId") || "");
      const after = String(url.searchParams.get("after") || "");
      const db = readDb();
      const call = db.calls.find((candidate) => candidate.id === callId);
      if (!call || !isCallParticipant(call, username)) {
        sendJson(res, 404, { error: "Call not found." });
        return;
      }

      sendJson(res, 200, {
        signals: db.callSignals.filter(
          (signal) =>
            signal.callId === callId &&
            signal.from !== username &&
            (!signal.to || signal.to === username) &&
            (!after || signal.createdAt > after)
        )
      });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/calls/signals") {
      const body = await readBody(req);
      const db = readDb();
      const call = db.calls.find((candidate) => candidate.id === body.callId);
      if (!call || !isCallParticipant(call, username)) {
        sendJson(res, 404, { error: "Call not found." });
        return;
      }
      if (!["ringing", "active"].includes(call.status)) {
        sendJson(res, 400, { error: "That call is not active." });
        return;
      }
      const to = normalizeUsername(body.to);
      if (to && (!isCallParticipant(call, to) || to === username)) {
        sendJson(res, 400, { error: "Invalid signal recipient." });
        return;
      }

      const signal = {
        id: crypto.randomUUID(),
        callId: call.id,
        from: username,
        to,
        type: String(body.type || "").slice(0, 24),
        payload: body.payload,
        createdAt: new Date().toISOString()
      };
      db.callSignals.push(signal);
      db.callSignals = db.callSignals.slice(-800);
      writeDb(db);
      sendJson(res, 201, { signal });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/parties") {
      const db = readDb();
      sendJson(res, 200, {
        parties: db.parties
          .filter((party) => party.status !== "closed" && canSeeParty(db, username, party))
          .map((party) => publicParty(db, party, username))
      });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/parties") {
      const body = await readBody(req);
      const db = readDb();
      const now = new Date().toISOString();
      const party = {
        id: crypto.randomUUID(),
        owner: username,
        name: String(body.name || "Minecraft party").slice(0, 54),
        mode: String(body.mode || "Survival").slice(0, 32),
        serverCardId: String(body.serverCardId || "").slice(0, 80),
        status: "open",
        maxPlayers: Math.max(2, Math.min(12, Number(body.maxPlayers || 4))),
        note: String(body.note || "").slice(0, 160),
        members: [{ username, role: "owner", joinedAt: now }],
        createdAt: now,
        updatedAt: now
      };
      db.parties.push(party);
      touchPresence(db, username, "party", `Hosting ${party.mode}`);
      writeDb(db);
      sendJson(res, 201, { party: publicParty(db, party, username) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/parties/update") {
      const body = await readBody(req);
      const db = readDb();
      const party = db.parties.find((candidate) => candidate.id === body.partyId);
      if (!party || party.owner !== username) {
        sendJson(res, 404, { error: "Party not found." });
        return;
      }

      party.name = String(body.name || party.name).slice(0, 54);
      party.mode = String(body.mode || party.mode).slice(0, 32);
      party.serverCardId = String(body.serverCardId || party.serverCardId || "").slice(0, 80);
      party.status = ["open", "full", "started", "closed"].includes(body.status) ? body.status : party.status;
      party.maxPlayers = Math.max(2, Math.min(12, Number(body.maxPlayers || party.maxPlayers || 4)));
      party.note = String(body.note || party.note || "").slice(0, 160);
      party.updatedAt = new Date().toISOString();
      writeDb(db);
      sendJson(res, 200, { party: publicParty(db, party, username) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/parties/join") {
      const body = await readBody(req);
      const db = readDb();
      const party = db.parties.find((candidate) => candidate.id === body.partyId);
      if (!party || !canSeeParty(db, username, party)) {
        sendJson(res, 404, { error: "Party not found." });
        return;
      }
      if (party.status !== "open") {
        sendJson(res, 400, { error: "That party is not open." });
        return;
      }
      if (!areFriends(db, username, party.owner) && party.owner !== username) {
        sendJson(res, 403, { error: "You can only join a friend's party." });
        return;
      }
      if (party.members.some((member) => member.username === username)) {
        sendJson(res, 200, { party: publicParty(db, party, username) });
        return;
      }
      if (party.members.length >= party.maxPlayers) {
        party.status = "full";
        writeDb(db);
        sendJson(res, 400, { error: "That party is full." });
        return;
      }

      party.members.push({ username, role: "member", joinedAt: new Date().toISOString() });
      party.updatedAt = new Date().toISOString();
      if (party.members.length >= party.maxPlayers) {
        party.status = "full";
      }
      touchPresence(db, username, "party", `In ${party.mode}`);
      writeDb(db);
      sendJson(res, 200, { party: publicParty(db, party, username) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/parties/leave") {
      const body = await readBody(req);
      const db = readDb();
      const party = db.parties.find((candidate) => candidate.id === body.partyId);
      if (!party || !party.members.some((member) => member.username === username)) {
        sendJson(res, 404, { error: "Party not found." });
        return;
      }

      if (party.owner === username) {
        party.status = "closed";
        party.updatedAt = new Date().toISOString();
      } else {
        party.members = party.members.filter((member) => member.username !== username);
        party.status = party.status === "full" ? "open" : party.status;
        party.updatedAt = new Date().toISOString();
      }
      touchPresence(db, username, "online", "");
      writeDb(db);
      sendJson(res, 200, {
        parties: db.parties
          .filter((candidate) => candidate.status !== "closed" && canSeeParty(db, username, candidate))
          .map((candidate) => publicParty(db, candidate, username))
      });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/server-cards") {
      const db = readDb();
      sendJson(res, 200, {
        serverCards: db.serverCards.filter((card) => canSeeServerCard(db, username, card)).map((card) => publicServerCard(db, card, username))
      });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/server-cards") {
      const body = await readBody(req);
      const db = readDb();
      const now = new Date().toISOString();
      const existing = body.id ? db.serverCards.find((card) => card.id === body.id && card.owner === username) : null;
      const card = existing || {
        id: crypto.randomUUID(),
        owner: username,
        createdAt: now
      };

      card.name = String(body.name || card.name || "Minecraft server").slice(0, 54);
      card.address = String(body.address || card.address || "").slice(0, 96);
      card.version = String(body.version || card.version || "Latest").slice(0, 32);
      card.description = String(body.description || card.description || "").slice(0, 180);
      card.gameMode = String(body.gameMode || card.gameMode || "Survival").slice(0, 32);
      card.status = ["online", "offline", "planning", "whitelist"].includes(body.status) ? body.status : card.status || "planning";
      card.visibility = ["private", "friends", "public"].includes(body.visibility) ? body.visibility : card.visibility || "friends";
      card.tags = sanitizeTags(body.tags);
      card.updatedAt = now;

      if (!existing) {
        db.serverCards.push(card);
      }
      writeDb(db);
      sendJson(res, existing ? 200 : 201, { serverCard: publicServerCard(db, card, username) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/server-cards/delete") {
      const body = await readBody(req);
      const db = readDb();
      db.serverCards = db.serverCards.filter((card) => !(card.id === body.id && card.owner === username));
      writeDb(db);
      sendJson(res, 200, {
        serverCards: db.serverCards.filter((card) => canSeeServerCard(db, username, card)).map((card) => publicServerCard(db, card, username))
      });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/reports") {
      const body = await readBody(req);
      const reportedUser = normalizeUsername(body.username);
      const reason = String(body.reason || "No reason provided.").slice(0, 240);
      const db = readDb();
      if (!findUser(db, reportedUser)) {
        sendJson(res, 404, { error: "That user does not exist." });
        return;
      }
      const report = {
        id: crypto.randomUUID(),
        reporter: username,
        reportedUser,
        messageId: body.messageId || "",
        reason,
        status: "open",
        createdAt: new Date().toISOString()
      };
      db.reports.push(report);
      writeDb(db);
      sendJson(res, 201, { report });
      return;
    }

    sendJson(res, 404, { error: "Not found." });
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Server error." });
  }
});

ensureDb();
server.listen(port, host, () => {
  console.log(`Sugar Gliders auth/chat server running at http://${host}:${port}`);
});
