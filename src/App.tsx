import {
  Ban,
  Bell,
  BellOff,
  Check,
  Compass,
  Edit3,
  Eye,
  EyeOff,
  Flag,
  Gamepad2,
  KeyRound,
  LockKeyhole,
  LogOut,
  MessageCircle,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  Pickaxe,
  Plus,
  Radio,
  RotateCcw,
  Search,
  Send,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  UserCheck,
  UserCog,
  UserMinus,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent, MutableRefObject, ReactNode, RefObject } from "react";
import logoUrl from "./assets/logo.png";
import {
  AuthRecord,
  AuthUser,
  UserProfile,
  apiBaseUrl,
  clearAuthRecord,
  clearLegacyChatStorage,
  createAuthRecord,
  loadAuthRecord,
  loadLatestRecoveryCodes,
  logout,
  resetCredentials,
  saveAuthRecord,
  validateCredentials,
  verifyCredentials
} from "./auth/authStore";

type AuthMode = "create" | "sign-in" | "reset";
type PasswordField = "passwordOne" | "passwordTwo";
type Relationship = "friend" | "incoming" | "outgoing" | "none" | "blocked" | "blocked-by";
type FriendTab = "friends" | "requests" | "discover" | "parties" | "servers" | "blocked" | "profile";
type CallStatus = "ringing" | "active" | "ended" | "declined" | "missed";

interface Presence {
  status: string;
  activity: string;
  isOnline: boolean;
  lastSeenAt: string;
}

interface UserSummary {
  username: string;
  createdAt: string;
  lastLoginAt?: string;
  profile: UserProfile;
  presence?: Presence;
  relationship: Relationship;
}

interface FriendSummary {
  friends: UserSummary[];
  incoming: UserSummary[];
  outgoing: UserSummary[];
  discover: UserSummary[];
  blocked: UserSummary[];
}

interface DirectMessage {
  id: string;
  from: string;
  to: string;
  body: string;
  createdAt: string;
}

interface CallSummary {
  id: string;
  caller: string;
  callee: string;
  kind?: "direct" | "group";
  partyId?: string;
  title?: string;
  status: CallStatus;
  partner: UserSummary | null;
  participants?: UserSummary[];
  accepted?: string[];
  declined?: string[];
  left?: string[];
  createdAt: string;
  updatedAt: string;
  endedAt?: string;
}

interface CallSignal {
  id: string;
  callId: string;
  from: string;
  to?: string;
  type: "offer" | "answer" | "ice";
  payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
  createdAt: string;
}

interface PartyMember {
  username: string;
  role: string;
  joinedAt: string;
  user: UserSummary | null;
}

interface PartySummary {
  id: string;
  owner: string;
  ownerProfile: UserSummary | null;
  name: string;
  mode: string;
  serverCardId: string;
  status: "open" | "full" | "started" | "closed";
  maxPlayers: number;
  note: string;
  members: PartyMember[];
  createdAt: string;
  updatedAt: string;
}

interface ServerCard {
  id: string;
  owner: string;
  ownerProfile: UserSummary | null;
  name: string;
  address: string;
  version: string;
  description: string;
  gameMode: string;
  status: "online" | "offline" | "planning" | "whitelist";
  visibility: "private" | "friends" | "public";
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

interface PartyDraft {
  name: string;
  mode: string;
  serverCardId: string;
  maxPlayers: number;
  note: string;
}

interface ServerCardDraft {
  id: string;
  name: string;
  address: string;
  version: string;
  description: string;
  gameMode: string;
  status: ServerCard["status"];
  visibility: ServerCard["visibility"];
  tags: string;
}

const emptyFriends: FriendSummary = {
  friends: [],
  incoming: [],
  outgoing: [],
  discover: [],
  blocked: []
};

const mutedStorageKey = "sugar-gliders:muted-users:v1";
const notificationsStorageKey = "sugar-gliders:notifications:v1";
const profileColorChoices = ["#b5e7bf", "#8fd2ff", "#ff9a8a", "#f6d88a", "#d4b5ff", "#8ef0d4"];
const defaultPartyDraft: PartyDraft = {
  name: "Survival squad",
  mode: "Survival",
  serverCardId: "",
  maxPlayers: 4,
  note: ""
};
const defaultServerDraft: ServerCardDraft = {
  id: "",
  name: "My Minecraft Server",
  address: "",
  version: "Latest",
  description: "",
  gameMode: "Survival",
  status: "planning",
  visibility: "friends",
  tags: "SMP, chill"
};

function formatChatTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(iso));
}

function formatShortDate(iso?: string) {
  if (!iso) {
    return "New user";
  }

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric"
  }).format(new Date(iso));
}

function getInitials(name: string) {
  const initials = name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return initials || "SG";
}

function getAccent(username: string) {
  const total = [...username].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return profileColorChoices[total % profileColorChoices.length];
}

function defaultClientProfile(username: string, profile?: Partial<UserProfile>): UserProfile {
  return {
    displayName: profile?.displayName || username,
    minecraftName: profile?.minecraftName || "",
    bio: profile?.bio || "",
    favoriteMode: profile?.favoriteMode || "Survival",
    favoriteBiome: profile?.favoriteBiome || "Plains",
    buildStyle: profile?.buildStyle || "Starter bases",
    favoriteBlock: profile?.favoriteBlock || "Grass Block",
    favoriteMob: profile?.favoriteMob || "Axolotl",
    timezone: profile?.timezone || "",
    playHours: profile?.playHours || "",
    lookingToPlay: Boolean(profile?.lookingToPlay),
    status: profile?.status || "online",
    activity: profile?.activity || "",
    lastSeenAt: profile?.lastSeenAt || "",
    avatarColor: profile?.avatarColor || getAccent(username)
  };
}

function getDisplayName(user: Pick<UserSummary, "username" | "profile"> | AuthRecord) {
  return user.profile?.displayName || user.username;
}

function getAvatarStyle(user: Pick<UserSummary, "username" | "profile"> | AuthRecord) {
  return {
    "--accent": user.profile?.avatarColor || getAccent(user.username)
  } as CSSProperties;
}

function userMatchesQuery(user: UserSummary, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return true;
  }

  const profile = defaultClientProfile(user.username, user.profile);
  return [
    user.username,
    profile.displayName,
    profile.minecraftName,
    profile.favoriteMode,
    profile.favoriteBiome,
    profile.buildStyle,
    profile.favoriteBlock,
    profile.favoriteMob,
    profile.bio
  ]
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

function getPresence(user: UserSummary) {
  const profile = defaultClientProfile(user.username, user.profile);
  return (
    user.presence || {
      status: profile.status || "offline",
      activity: profile.activity || "",
      isOnline: profile.status !== "offline",
      lastSeenAt: profile.lastSeenAt || user.lastLoginAt || user.createdAt
    }
  );
}

function loadMutedUsers() {
  try {
    const value = JSON.parse(window.localStorage.getItem(mutedStorageKey) || "[]");
    return Array.isArray(value) ? value.filter((entry) => typeof entry === "string") : [];
  } catch {
    return [];
  }
}

function isNotificationEnabledByDefault() {
  return window.localStorage.getItem(notificationsStorageKey) === "true";
}

function tagsToString(tags: string[]) {
  return tags.join(", ");
}

function callParticipantNames(call?: CallSummary) {
  if (!call) {
    return [];
  }

  const participantNames = call.participants?.map((participant) => participant.username).filter(Boolean) ?? [];
  if (participantNames.length) {
    return Array.from(new Set(participantNames));
  }

  return Array.from(new Set([call.caller, call.callee].filter(Boolean)));
}

function acceptedParticipantNames(call?: CallSummary) {
  if (!call) {
    return [];
  }

  const accepted = call.accepted?.filter(Boolean) ?? [];
  return accepted.length ? accepted : [call.caller].filter(Boolean);
}

function hasAcceptedCall(call: CallSummary | undefined, username: string) {
  return acceptedParticipantNames(call).includes(username);
}

function callDisplayName(call: CallSummary, currentUsername: string) {
  if (call.kind === "group") {
    return call.title || "Group call";
  }

  return call.partner ? getDisplayName(call.partner) : call.caller === currentUsername ? `@${call.callee}` : `@${call.caller}`;
}

async function apiRequest<T>(record: AuthRecord, path: string, options: RequestInit = {}) {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${record.token}`,
      ...options.headers
    }
  });
  const payload = (await response.json()) as T & { error?: string };

  if (!response.ok) {
    throw new Error(payload.error ?? "Request failed.");
  }

  return payload;
}

function App() {
  const [record, setRecord] = useState<AuthRecord | null>(() => loadAuthRecord());
  const [mode, setMode] = useState<AuthMode>(() => (loadAuthRecord() ? "sign-in" : "create"));
  const [username, setUsername] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [passwordOne, setPasswordOne] = useState("");
  const [passwordTwo, setPasswordTwo] = useState("");
  const [visibleFields, setVisibleFields] = useState<Record<PasswordField, boolean>>({
    passwordOne: false,
    passwordTwo: false
  });
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(loadAuthRecord()));
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNotice] = useState("Use your username plus both passwords to continue.");
  const [recoveryBundle, setRecoveryBundle] = useState(() => loadLatestRecoveryCodes());

  useEffect(() => {
    clearLegacyChatStorage();
  }, []);

  const validationMessage = useMemo(() => {
    const passwordError = validateCredentials(username, passwordOne, passwordTwo);
    if (passwordError) {
      return passwordError;
    }

    if (mode === "reset" && !recoveryCode.trim()) {
      return "Recovery code is required.";
    }

    return null;
  }, [mode, passwordOne, passwordTwo, recoveryCode, username]);

  const strengthScore = useMemo(() => {
    const combined = `${passwordOne}${passwordTwo}`;
    const variety =
      Number(/[a-z]/.test(combined)) +
      Number(/[A-Z]/.test(combined)) +
      Number(/\d/.test(combined)) +
      Number(/[^a-zA-Z0-9]/.test(combined));
    return Math.min(4, Math.max(0, Math.floor(combined.length / 8) + variety - 1));
  }, [passwordOne, passwordTwo]);

  const modeCopy = {
    create: {
      eyebrow: "create server account",
      title: "Create your two-password login",
      button: "Create server account"
    },
    "sign-in": {
      eyebrow: "unlock server account",
      title: "Sign in to Sugar Gliders",
      button: "Unlock Sugar Gliders"
    },
    reset: {
      eyebrow: "recover account",
      title: "Reset both passwords",
      button: "Reset and sign in"
    }
  }[mode];

  function resetFields() {
    setPasswordOne("");
    setPasswordTwo("");
    setRecoveryCode("");
  }

  function toggleVisible(field: PasswordField) {
    setVisibleFields((current) => ({
      ...current,
      [field]: !current[field]
    }));
  }

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode);
    setNotice(
      nextMode === "reset"
        ? "Enter your username, one recovery code, and two new passwords."
        : "Use your username plus both passwords to continue."
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsBusy(true);
    setNotice("");

    try {
      if (validationMessage) {
        setNotice(validationMessage);
        return;
      }

      const nextRecord =
        mode === "create"
          ? await createAuthRecord(username, passwordOne, passwordTwo)
          : mode === "reset"
            ? await resetCredentials(username, recoveryCode, passwordOne, passwordTwo)
            : await verifyCredentials(username, passwordOne, passwordTwo);

      saveAuthRecord(nextRecord);
      setRecord(nextRecord);
      setRecoveryBundle(loadLatestRecoveryCodes());
      setIsAuthenticated(true);
      setMode("sign-in");
      resetFields();
      setNotice(mode === "reset" ? "Passwords reset. Access granted." : "Access granted.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Authentication failed.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleLock() {
    await logout(record).catch(() => undefined);
    clearAuthRecord();
    setRecord(null);
    setIsAuthenticated(false);
    setMode("sign-in");
    resetFields();
    setNotice("Use your username plus both passwords to continue.");
  }

  function handleResetLocalSession() {
    clearAuthRecord();
    setRecord(null);
    setIsAuthenticated(false);
    setMode("sign-in");
    setUsername("");
    resetFields();
    setNotice("Local session cleared. Your server account still exists; sign in or reset it with a recovery code.");
  }

  if (isAuthenticated && record) {
    return <UserChatApp account={record} onLock={handleLock} onResetLocalSession={handleResetLocalSession} />;
  }

  return (
    <main className="auth-shell">
      <section className="brand-pane" aria-label="Sugar Gliders identity">
        <div className="brand-lock">
          <img src={logoUrl} alt="Sugar Gliders logo" />
        </div>
        <div>
          <p className="eyebrow">server identity vault</p>
          <h1>Sugar Gliders</h1>
          <p>Accounts, recovery, friend requests, calls, parties, and private Minecrafter chats run through your server.</p>
        </div>
        <div className="security-strip" aria-label="Security model">
          <span>username</span>
          <span>password #1</span>
          <span>password #2</span>
        </div>
      </section>

      <section className="auth-panel" aria-label="Authentication">
        <div className="panel-brand" aria-label="Sugar Gliders">
          <div className="panel-logo">
            <img src={logoUrl} alt="Sugar Gliders logo" />
          </div>
          <strong>Sugar Gliders</strong>
        </div>

        <div className="panel-header">
          <p className="eyebrow">{modeCopy.eyebrow}</p>
          <h2>{modeCopy.title}</h2>
          <p className="panel-copy">
            Private Minecrafter chat with two-password sign in, recovery codes, friend requests, and voice calls.
          </p>
        </div>

        <div className="mode-switch mode-switch-three" aria-label="Authentication mode">
          <button className={mode === "create" ? "is-active" : ""} type="button" onClick={() => changeMode("create")}>
            Create
          </button>
          <button className={mode === "sign-in" ? "is-active" : ""} type="button" onClick={() => changeMode("sign-in")}>
            Sign in
          </button>
          <button className={mode === "reset" ? "is-active" : ""} type="button" onClick={() => changeMode("reset")}>
            Reset
          </button>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          <label>
            <span>Username</span>
            <div className="field-shell">
              <User size={19} />
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="sugarpilot"
                autoComplete="username"
              />
            </div>
          </label>

          {mode === "reset" ? (
            <label>
              <span>Recovery code</span>
              <div className="field-shell">
                <RotateCcw size={19} />
                <input
                  value={recoveryCode}
                  onChange={(event) => setRecoveryCode(event.target.value)}
                  placeholder="Paste one recovery code"
                  autoComplete="one-time-code"
                />
              </div>
            </label>
          ) : null}

          <PasswordInput
            label={mode === "reset" ? "New password #1" : "Password #1"}
            value={passwordOne}
            isVisible={visibleFields.passwordOne}
            autoComplete={mode === "create" || mode === "reset" ? "new-password" : "current-password"}
            onChange={setPasswordOne}
            onToggle={() => toggleVisible("passwordOne")}
          />

          <PasswordInput
            label={mode === "reset" ? "New password #2" : "Password #2"}
            value={passwordTwo}
            isVisible={visibleFields.passwordTwo}
            autoComplete={mode === "create" || mode === "reset" ? "new-password" : "current-password"}
            onChange={setPasswordTwo}
            onToggle={() => toggleVisible("passwordTwo")}
          />

          <div className="strength-meter" aria-label="Combined password strength">
            <div>
              {Array.from({ length: 4 }).map((_, index) => (
                <span className={index < strengthScore ? "is-filled" : ""} key={index} />
              ))}
            </div>
            <small>{validationMessage ?? "Two-password combination is ready."}</small>
          </div>

          <button className="primary-button" type="submit" disabled={isBusy}>
            <LockKeyhole size={18} />
            {isBusy ? "Checking server..." : modeCopy.button}
          </button>
        </form>

        {recoveryBundle ? <RecoveryCodesPanel bundle={recoveryBundle} /> : null}

        <p className="notice" role="status">
          {notice}
        </p>

        <button className="reset-link" type="button" onClick={handleResetLocalSession}>
          Clear local session
        </button>
      </section>
    </main>
  );
}

function UserChatApp({
  account,
  onLock,
  onResetLocalSession
}: {
  account: AuthRecord;
  onLock: () => void;
  onResetLocalSession: () => void;
}) {
  const [currentAccount, setCurrentAccount] = useState<AuthRecord>({
    ...account,
    profile: defaultClientProfile(account.username, account.profile)
  });
  const [friends, setFriends] = useState<FriendSummary>(emptyFriends);
  const [selectedUsername, setSelectedUsername] = useState("");
  const [activeTab, setActiveTab] = useState<FriendTab>("friends");
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [safetyNotice, setSafetyNotice] = useState(
    "Safe chat is on: profanity, harassment, private info, and spam are blocked. Links are allowed."
  );
  const [profileDraft, setProfileDraft] = useState<UserProfile>(() =>
    defaultClientProfile(account.username, account.profile)
  );
  const [mutedUsers, setMutedUsers] = useState<string[]>(() => loadMutedUsers());
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => isNotificationEnabledByDefault());
  const [calls, setCalls] = useState<CallSummary[]>([]);
  const [callNotice, setCallNotice] = useState("Voice calls are friends-only.");
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [parties, setParties] = useState<PartySummary[]>([]);
  const [serverCards, setServerCards] = useState<ServerCard[]>([]);
  const [partyDraft, setPartyDraft] = useState<PartyDraft>(defaultPartyDraft);
  const [serverDraft, setServerDraft] = useState<ServerCardDraft>(defaultServerDraft);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const peerConnectionsRef = useRef<Record<string, RTCPeerConnection>>({});
  const offeredPeersRef = useRef<Set<string>>(new Set());
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioContainerRef = useRef<HTMLDivElement | null>(null);
  const lastSignalAtRef = useRef("");
  const ringtoneContextRef = useRef<AudioContext | null>(null);
  const ringtoneTimerRef = useRef<number | null>(null);
  const sfxContextRef = useRef<AudioContext | null>(null);

  const mutedSet = useMemo(() => new Set(mutedUsers), [mutedUsers]);
  const mutedUsersKey = mutedUsers.join("|");
  const friendNames = useMemo(() => friends.friends.map((friend) => friend.username), [friends.friends]);
  const friendNamesKey = friendNames.join("|");
  const selectedUser = friends.friends.find((user) => user.username === selectedUsername);
  const requestUsers = [...friends.incoming, ...friends.outgoing];
  const activeCall =
    calls.find((call) => call.status === "active") ||
    calls.find((call) => call.status === "ringing" && call.caller === currentAccount.username);
  const incomingCall = calls.find(
    (call) =>
      ["ringing", "active"].includes(call.status) &&
      call.caller !== currentAccount.username &&
      callParticipantNames(call).includes(currentAccount.username) &&
      !hasAcceptedCall(call, currentAccount.username)
  );
  const visibleCall = incomingCall || activeCall;
  const acceptedCallKey = visibleCall ? acceptedParticipantNames(visibleCall).join("|") : "";
  const userTab = ["friends", "requests", "discover", "blocked"].includes(activeTab);
  const visibleUsers = (
    activeTab === "friends"
      ? friends.friends
      : activeTab === "requests"
        ? requestUsers
        : activeTab === "discover"
          ? friends.discover
          : activeTab === "blocked"
            ? friends.blocked
            : []
  ).filter((user) => userMatchesQuery(user, query));
  const tabCounts = {
    friends: friends.friends.length,
    requests: friends.incoming.length + friends.outgoing.length,
    discover: friends.discover.length,
    parties: parties.length,
    servers: serverCards.length,
    blocked: friends.blocked.length
  };

  useEffect(() => {
    setCurrentAccount({
      ...account,
      profile: defaultClientProfile(account.username, account.profile)
    });
    setProfileDraft(defaultClientProfile(account.username, account.profile));
  }, [account]);

  useEffect(() => {
    let isCancelled = false;

    async function loadFriends(quiet = false) {
      try {
        const payload = await apiRequest<FriendSummary>(currentAccount, "/api/friends");
        if (isCancelled) {
          return;
        }

        setFriends(payload);
        setSelectedUsername((current) => {
          if (payload.friends.some((friend) => friend.username === current)) {
            return current;
          }

          return payload.friends[0]?.username || "";
        });
      } catch (error) {
        if (!isCancelled && !quiet) {
          setSafetyNotice(error instanceof Error ? error.message : "Could not load friends.");
        }
      }
    }

    loadFriends();
    const interval = window.setInterval(() => loadFriends(true), 4000);
    return () => {
      isCancelled = true;
      window.clearInterval(interval);
    };
  }, [currentAccount]);

  useEffect(() => {
    let isCancelled = false;

    async function loadSocialBoards(quiet = false) {
      try {
        const [partyPayload, serverPayload, callPayload] = await Promise.all([
          apiRequest<{ parties: PartySummary[] }>(currentAccount, "/api/parties"),
          apiRequest<{ serverCards: ServerCard[] }>(currentAccount, "/api/server-cards"),
          apiRequest<{ calls: CallSummary[] }>(currentAccount, "/api/calls")
        ]);
        if (isCancelled) {
          return;
        }
        setParties(partyPayload.parties);
        setServerCards(serverPayload.serverCards);
        setCalls(callPayload.calls);
      } catch (error) {
        if (!isCancelled && !quiet) {
          setSafetyNotice(error instanceof Error ? error.message : "Could not load social boards.");
        }
      }
    }

    loadSocialBoards();
    const interval = window.setInterval(() => loadSocialBoards(true), 5000);
    return () => {
      isCancelled = true;
      window.clearInterval(interval);
    };
  }, [currentAccount]);

  useEffect(() => {
    let isCancelled = false;

    async function heartbeat() {
      try {
        const status = visibleCall ? "in call" : profileDraft.status || "online";
        const activity = visibleCall
          ? `Voice call with ${callDisplayName(visibleCall, currentAccount.username)}`
          : profileDraft.activity || "";
        const payload = await apiRequest<{ user: AuthUser }>(currentAccount, "/api/presence", {
          method: "POST",
          body: JSON.stringify({ status, activity })
        });
        if (!isCancelled) {
          const nextRecord = {
            ...payload.user,
            token: currentAccount.token,
            profile: defaultClientProfile(payload.user.username, payload.user.profile)
          };
          setCurrentAccount(nextRecord);
          saveAuthRecord(nextRecord);
        }
      } catch {
        // Presence should be invisible work; chat errors surface elsewhere.
      }
    }

    heartbeat();
    const interval = window.setInterval(heartbeat, 30000);
    return () => {
      isCancelled = true;
      window.clearInterval(interval);
    };
  }, [currentAccount.token, currentAccount.username, profileDraft.activity, profileDraft.status, visibleCall?.id]);

  useEffect(() => {
    if (!selectedUser) {
      setMessages([]);
      return;
    }

    let isCancelled = false;
    const partner = selectedUser;

    async function loadMessages(suppressNotifications = false) {
      setIsLoading(true);
      try {
        const payload = await apiRequest<{ messages: DirectMessage[] }>(
          currentAccount,
          `/api/messages?with=${encodeURIComponent(partner.username)}`
        );
        if (isCancelled) {
          return;
        }

        trackIncomingMessages(payload.messages, suppressNotifications, partner);
        setMessages(payload.messages);
      } catch (error) {
        if (!isCancelled) {
          setSafetyNotice(error instanceof Error ? error.message : "Could not load messages.");
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    loadMessages(true);
    const interval = window.setInterval(() => loadMessages(false), 3200);
    return () => {
      isCancelled = true;
      window.clearInterval(interval);
    };
  }, [currentAccount, mutedSet, notificationsEnabled, selectedUser]);

  useEffect(() => {
    if (!friendNamesKey || !notificationsEnabled) {
      return;
    }

    let isCancelled = false;

    async function scanConversations(suppressNotifications = false) {
      for (const username of friendNames) {
        if (username === selectedUsername) {
          continue;
        }

        try {
          const payload = await apiRequest<{ messages: DirectMessage[] }>(
            currentAccount,
            `/api/messages?with=${encodeURIComponent(username)}`
          );
          if (isCancelled) {
            return;
          }

          const friend = friends.friends.find((candidate) => candidate.username === username);
          trackIncomingMessages(payload.messages, suppressNotifications, friend);
        } catch {
          // Background notification scans should never interrupt the chat surface.
        }
      }
    }

    scanConversations(true);
    const interval = window.setInterval(() => scanConversations(false), 5500);
    return () => {
      isCancelled = true;
      window.clearInterval(interval);
    };
  }, [currentAccount, friendNames, friendNamesKey, friends.friends, mutedSet, notificationsEnabled, selectedUsername]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, selectedUsername]);

  useEffect(() => {
    lastSignalAtRef.current = "";
  }, [visibleCall?.id]);

  useEffect(() => {
    if (!visibleCall) {
      cleanupCall();
      return;
    }

    syncCallPeers(visibleCall).catch(() => {
      setCallNotice("Voice connection is retrying...");
    });
  }, [acceptedCallKey, currentAccount.username, visibleCall?.id, visibleCall?.status]);

  useEffect(() => {
    const caller = incomingCall?.caller || "";
    if (incomingCall && !mutedSet.has(caller)) {
      startRingtone();
    } else {
      stopRingtone();
    }

    return () => stopRingtone();
  }, [incomingCall?.id, incomingCall?.caller, mutedUsersKey]);

  useEffect(() => {
    if (!visibleCall) {
      return;
    }

    let isCancelled = false;
    const signalCall = visibleCall;
    async function loadSignals() {
      try {
        const payload = await apiRequest<{ signals: CallSignal[] }>(
          currentAccount,
          `/api/calls/signals?callId=${encodeURIComponent(signalCall.id)}&after=${encodeURIComponent(lastSignalAtRef.current)}`
        );
        if (!isCancelled) {
          await handleCallSignals(signalCall, payload.signals);
        }
      } catch {
        // Signaling retries on the next polling tick.
      }
    }

    loadSignals();
    const interval = window.setInterval(loadSignals, 1200);
    return () => {
      isCancelled = true;
      window.clearInterval(interval);
    };
  }, [currentAccount, visibleCall?.id, visibleCall?.status]);

  function trackIncomingMessages(messagesToTrack: DirectMessage[], suppressNotifications: boolean, fromUser?: UserSummary) {
    messagesToTrack.forEach((message) => {
      const isNew = !seenMessageIdsRef.current.has(message.id);
      seenMessageIdsRef.current.add(message.id);

      if (!isNew || suppressNotifications || message.from === currentAccount.username) {
        return;
      }

      if (!notificationsEnabled || mutedSet.has(message.from)) {
        return;
      }

      if ("Notification" in window && Notification.permission === "granted") {
        const title = `${fromUser ? getDisplayName(fromUser) : `@${message.from}`} on Sugar Gliders`;
        const body = message.body.replace(/\s+/g, " ").slice(0, 120);
        new Notification(title, { body, icon: logoUrl });
      }
    });
  }

  async function refreshFriendsWith(path: string, body: Record<string, unknown>, success: string, nextTab?: FriendTab) {
    try {
      const payload = await apiRequest<FriendSummary>(currentAccount, path, {
        method: "POST",
        body: JSON.stringify(body)
      });
      setFriends(payload);
      setSafetyNotice(success);
      if (nextTab) {
        setActiveTab(nextTab);
      }
    } catch (error) {
      setSafetyNotice(error instanceof Error ? error.message : "Request failed.");
    }
  }

  async function refreshParties() {
    const payload = await apiRequest<{ parties: PartySummary[] }>(currentAccount, "/api/parties");
    setParties(payload.parties);
  }

  async function refreshServerCards() {
    const payload = await apiRequest<{ serverCards: ServerCard[] }>(currentAccount, "/api/server-cards");
    setServerCards(payload.serverCards);
  }

  async function refreshCalls() {
    const payload = await apiRequest<{ calls: CallSummary[] }>(currentAccount, "/api/calls");
    setCalls(payload.calls);
  }

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();

    if (!body || !selectedUser) {
      return;
    }

    try {
      const payload = await apiRequest<{ message: DirectMessage }>(currentAccount, "/api/messages", {
        method: "POST",
        body: JSON.stringify({
          to: selectedUser.username,
          body
        })
      });
      seenMessageIdsRef.current.add(payload.message.id);
      setMessages((current) => [...current, payload.message]);
      setDraft("");
      playSfx("send");
      setSafetyNotice("Message sent. Markdown, links, and off-platform requests are allowed; safety rules still apply.");
    } catch (error) {
      setSafetyNotice(error instanceof Error ? error.message : "That message was blocked by safe chat.");
    }
  }

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const payload = await apiRequest<{ user: AuthUser }>(currentAccount, "/api/profile", {
        method: "POST",
        body: JSON.stringify(profileDraft)
      });
      const nextRecord = {
        ...payload.user,
        token: currentAccount.token,
        profile: defaultClientProfile(payload.user.username, payload.user.profile)
      };
      setCurrentAccount(nextRecord);
      setProfileDraft(nextRecord.profile);
      saveAuthRecord(nextRecord);
      setSafetyNotice("Profile saved.");
    } catch (error) {
      setSafetyNotice(error instanceof Error ? error.message : "Could not save profile.");
    }
  }

  async function handleEnableNotifications() {
    if (!("Notification" in window)) {
      setSafetyNotice("This device does not support desktop notifications.");
      return;
    }

    const permission = await Notification.requestPermission();
    const isEnabled = permission === "granted";
    setNotificationsEnabled(isEnabled);
    window.localStorage.setItem(notificationsStorageKey, String(isEnabled));
    setSafetyNotice(isEnabled ? "Desktop notifications enabled." : "Notifications were not enabled.");
  }

  function toggleMute(username: string) {
    setMutedUsers((current) => {
      const next = current.includes(username) ? current.filter((entry) => entry !== username) : [...current, username];
      window.localStorage.setItem(mutedStorageKey, JSON.stringify(next));
      setSafetyNotice(next.includes(username) ? `Muted @${username}.` : `Unmuted @${username}.`);
      return next;
    });
  }

  async function handleReport(user: UserSummary, messageId = "") {
    const reason = window.prompt(`Why report @${user.username}?`);
    if (!reason?.trim()) {
      return;
    }

    try {
      await apiRequest<{ report: { id: string } }>(currentAccount, "/api/reports", {
        method: "POST",
        body: JSON.stringify({ username: user.username, messageId, reason: reason.trim() })
      });
      setSafetyNotice(`Report sent for @${user.username}.`);
    } catch (error) {
      setSafetyNotice(error instanceof Error ? error.message : "Could not send report.");
    }
  }

  function handleBlock(user: UserSummary) {
    const confirmed = window.confirm(`Block @${user.username}? This removes the private chat until you unblock them.`);
    if (!confirmed) {
      return;
    }

    refreshFriendsWith("/api/blocks", { username: user.username }, `Blocked @${user.username}.`, "blocked");
  }

  function getAudioContext(ref: MutableRefObject<AudioContext | null>) {
    const audioWindow = window as typeof window & { webkitAudioContext?: typeof AudioContext };
    const AudioContextCtor = window.AudioContext || audioWindow.webkitAudioContext;
    if (!AudioContextCtor) {
      return null;
    }

    const context = ref.current || new AudioContextCtor();
    ref.current = context;
    context.resume().catch(() => undefined);
    return context;
  }

  function playSfx(kind: "click" | "send" | "join" | "leave" | "party" | "call") {
    const context = getAudioContext(sfxContextRef);
    if (!context) {
      return;
    }

    const sequences = {
      click: [420],
      send: [520, 760],
      join: [440, 660, 880],
      leave: [520, 390],
      party: [330, 495, 660, 990],
      call: [620, 830]
    };
    const frequencies = sequences[kind];
    frequencies.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime + index * 0.07;
      oscillator.type = kind === "party" ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.045, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.14);
    });
  }

  async function sendCallSignal(
    callId: string,
    type: CallSignal["type"],
    payload: RTCSessionDescriptionInit | RTCIceCandidateInit,
    to: string
  ) {
    await apiRequest<{ signal: CallSignal }>(currentAccount, "/api/calls/signals", {
      method: "POST",
      body: JSON.stringify({ callId, type, payload, to })
    });
  }

  function playRingtonePulse() {
    const context = getAudioContext(ringtoneContextRef);
    if (!context) {
      setCallNotice("Incoming call.");
      return;
    }

    const notes = [587, 784, 988, 740];
    const now = context.currentTime;
    notes.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = now + index * 0.11;
      oscillator.type = index % 2 === 0 ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.07, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.2);
    });
  }

  function startRingtone() {
    if (ringtoneTimerRef.current !== null) {
      return;
    }

    setCallNotice("Incoming call ringing...");
    playRingtonePulse();
    ringtoneTimerRef.current = window.setInterval(playRingtonePulse, 1250);
  }

  function stopRingtone() {
    if (ringtoneTimerRef.current !== null) {
      window.clearInterval(ringtoneTimerRef.current);
      ringtoneTimerRef.current = null;
    }
  }

  async function ensureLocalStream() {
    if (localStreamRef.current) {
      return localStreamRef.current;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Microphone access is not available in this environment.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !isMicMuted;
    });
    localStreamRef.current = stream;
    return stream;
  }

  function setRemoteAudio(peerUsername: string, stream: MediaStream) {
    const container = remoteAudioContainerRef.current;
    if (!container) {
      return;
    }

    let audio = Array.from(container.querySelectorAll("audio")).find(
      (element) => element.dataset.peer === peerUsername
    ) as HTMLAudioElement | undefined;
    if (!audio) {
      audio = document.createElement("audio");
      audio.dataset.peer = peerUsername;
      audio.autoplay = true;
      container.appendChild(audio);
    }
    audio.srcObject = stream;
    audio.muted = isDeafened;
    audio.play().catch(() => undefined);
  }

  async function preparePeerConnection(callId: string, peerUsername: string) {
    const existing = peerConnectionsRef.current[peerUsername];
    if (existing) {
      return existing;
    }

    const stream = await ensureLocalStream();
    const connection = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
    });
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !isMicMuted;
      connection.addTrack(track, stream);
    });
    connection.onicecandidate = (event) => {
      if (event.candidate) {
        sendCallSignal(callId, "ice", event.candidate.toJSON(), peerUsername).catch(() => undefined);
      }
    };
    connection.ontrack = (event) => {
      const [remoteStream] = event.streams;
      if (remoteStream) {
        setRemoteAudio(peerUsername, remoteStream);
      }
    };
    peerConnectionsRef.current[peerUsername] = connection;
    return connection;
  }

  async function createOfferForPeer(call: CallSummary, peerUsername: string) {
    const offerKey = `${call.id}:${peerUsername}`;
    if (offeredPeersRef.current.has(offerKey)) {
      return;
    }

    const connection = await preparePeerConnection(call.id, peerUsername);
    if (connection.signalingState !== "stable") {
      return;
    }

    const offer = await connection.createOffer();
    await connection.setLocalDescription(offer);
    await sendCallSignal(call.id, "offer", offer, peerUsername);
    offeredPeersRef.current.add(offerKey);
  }

  async function syncCallPeers(call?: CallSummary) {
    if (!call || !hasAcceptedCall(call, currentAccount.username)) {
      return;
    }

    const acceptedPeers = acceptedParticipantNames(call).filter((participant) => participant !== currentAccount.username);
    for (const peerUsername of acceptedPeers) {
      await preparePeerConnection(call.id, peerUsername);
      if (currentAccount.username < peerUsername) {
        await createOfferForPeer(call, peerUsername);
      }
    }
  }

  async function handleCallSignals(call: CallSummary, signals: CallSignal[]) {
    for (const signal of signals) {
      if (signal.createdAt > lastSignalAtRef.current) {
        lastSignalAtRef.current = signal.createdAt;
      }

      if (signal.type === "offer") {
        const connection = await preparePeerConnection(call.id, signal.from);
        if (!connection.remoteDescription) {
          await connection.setRemoteDescription(new RTCSessionDescription(signal.payload as RTCSessionDescriptionInit));
          const answer = await connection.createAnswer();
          await connection.setLocalDescription(answer);
          await sendCallSignal(call.id, "answer", answer, signal.from);
          setCallNotice("Voice call connected.");
          playSfx("join");
        }
      }

      if (signal.type === "answer") {
        const connection = peerConnectionsRef.current[signal.from];
        if (connection && connection.signalingState !== "stable") {
          await connection.setRemoteDescription(new RTCSessionDescription(signal.payload as RTCSessionDescriptionInit));
          setCallNotice("Voice call connected.");
          playSfx("join");
        }
      }

      if (signal.type === "ice") {
        const connection = peerConnectionsRef.current[signal.from];
        if (connection && connection.remoteDescription) {
          await connection.addIceCandidate(new RTCIceCandidate(signal.payload as RTCIceCandidateInit)).catch(() => undefined);
        }
      }
    }
  }

  function cleanupCall() {
    stopRingtone();
    Object.values(peerConnectionsRef.current).forEach((connection) => connection.close());
    peerConnectionsRef.current = {};
    offeredPeersRef.current.clear();
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    if (remoteAudioContainerRef.current) {
      remoteAudioContainerRef.current.innerHTML = "";
    }
    setIsMicMuted(false);
    setIsDeafened(false);
    lastSignalAtRef.current = "";
  }

  async function startVoiceCall(user: UserSummary) {
    try {
      setCallNotice(`Calling @${user.username}...`);
      const payload = await apiRequest<{ call: CallSummary }>(currentAccount, "/api/calls/start", {
        method: "POST",
        body: JSON.stringify({ to: user.username })
      });
      setCalls((current) => [payload.call, ...current.filter((call) => call.id !== payload.call.id)]);
      playSfx("call");
      await refreshCalls();
    } catch (error) {
      cleanupCall();
      setCallNotice(error instanceof Error ? error.message : "Could not start voice call.");
    }
  }

  async function acceptVoiceCall(call: CallSummary) {
    try {
      stopRingtone();
      setCallNotice("Accepting voice call...");
      const payload = await apiRequest<{ call: CallSummary }>(currentAccount, "/api/calls/respond", {
        method: "POST",
        body: JSON.stringify({ callId: call.id, action: "accept" })
      });
      setCalls((current) => [payload.call, ...current.filter((candidate) => candidate.id !== call.id)]);
      playSfx("join");
      await syncCallPeers(payload.call);
      setCallNotice("Connecting microphone...");
      await refreshCalls();
    } catch (error) {
      cleanupCall();
      setCallNotice(error instanceof Error ? error.message : "Could not accept voice call.");
    }
  }

  async function finishVoiceCall(call: CallSummary, action: "decline" | "end") {
    try {
      stopRingtone();
      await apiRequest<{ call: CallSummary }>(currentAccount, "/api/calls/respond", {
        method: "POST",
        body: JSON.stringify({ callId: call.id, action })
      });
      cleanupCall();
      setCalls((current) => current.filter((candidate) => candidate.id !== call.id));
      playSfx("leave");
      setCallNotice(action === "decline" ? "Call declined." : "Call ended.");
    } catch (error) {
      setCallNotice(error instanceof Error ? error.message : "Could not update call.");
    }
  }

  function toggleMic() {
    const next = !isMicMuted;
    localStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
    setIsMicMuted(next);
  }

  function toggleDeafen() {
    const next = !isDeafened;
    if (remoteAudioContainerRef.current) {
      remoteAudioContainerRef.current.querySelectorAll("audio").forEach((audio) => {
        audio.muted = next;
      });
    }
    setIsDeafened(next);
  }

  async function startPartyCall(party: PartySummary) {
    try {
      setCallNotice(`Starting ${party.name} group call...`);
      const payload = await apiRequest<{ call: CallSummary }>(currentAccount, "/api/calls/start", {
        method: "POST",
        body: JSON.stringify({ partyId: party.id })
      });
      setCalls((current) => [payload.call, ...current.filter((call) => call.id !== payload.call.id)]);
      playSfx("party");
      await refreshCalls();
    } catch (error) {
      cleanupCall();
      setCallNotice(error instanceof Error ? error.message : "Could not start group call.");
    }
  }

  async function createParty(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const payload = await apiRequest<{ party: PartySummary }>(currentAccount, "/api/parties", {
        method: "POST",
        body: JSON.stringify(partyDraft)
      });
      setParties((current) => [payload.party, ...current.filter((party) => party.id !== payload.party.id)]);
      setPartyDraft(defaultPartyDraft);
      setSafetyNotice("Party created.");
    } catch (error) {
      setSafetyNotice(error instanceof Error ? error.message : "Could not create party.");
    }
  }

  async function updateParty(party: PartySummary, status: PartySummary["status"]) {
    try {
      await apiRequest<{ party: PartySummary }>(currentAccount, "/api/parties/update", {
        method: "POST",
        body: JSON.stringify({ partyId: party.id, status })
      });
      await refreshParties();
      setSafetyNotice(status === "closed" ? "Party closed." : "Party updated.");
    } catch (error) {
      setSafetyNotice(error instanceof Error ? error.message : "Could not update party.");
    }
  }

  async function joinParty(party: PartySummary) {
    try {
      await apiRequest<{ party: PartySummary }>(currentAccount, "/api/parties/join", {
        method: "POST",
        body: JSON.stringify({ partyId: party.id })
      });
      await refreshParties();
      setSafetyNotice(`Joined ${party.name}.`);
    } catch (error) {
      setSafetyNotice(error instanceof Error ? error.message : "Could not join party.");
    }
  }

  async function leaveParty(party: PartySummary) {
    try {
      const payload = await apiRequest<{ parties: PartySummary[] }>(currentAccount, "/api/parties/leave", {
        method: "POST",
        body: JSON.stringify({ partyId: party.id })
      });
      setParties(payload.parties);
      setSafetyNotice(party.owner === currentAccount.username ? "Party closed." : `Left ${party.name}.`);
    } catch (error) {
      setSafetyNotice(error instanceof Error ? error.message : "Could not leave party.");
    }
  }

  async function saveServerCard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const payload = await apiRequest<{ serverCard: ServerCard }>(currentAccount, "/api/server-cards", {
        method: "POST",
        body: JSON.stringify(serverDraft)
      });
      setServerCards((current) => [payload.serverCard, ...current.filter((card) => card.id !== payload.serverCard.id)]);
      setServerDraft(defaultServerDraft);
      setSafetyNotice("Server card saved.");
    } catch (error) {
      setSafetyNotice(error instanceof Error ? error.message : "Could not save server card.");
    }
  }

  async function deleteServerCard(card: ServerCard) {
    try {
      const payload = await apiRequest<{ serverCards: ServerCard[] }>(currentAccount, "/api/server-cards/delete", {
        method: "POST",
        body: JSON.stringify({ id: card.id })
      });
      setServerCards(payload.serverCards);
      setSafetyNotice("Server card deleted.");
    } catch (error) {
      setSafetyNotice(error instanceof Error ? error.message : "Could not delete server card.");
    }
  }

  function editServerCard(card: ServerCard) {
    setServerDraft({
      id: card.id,
      name: card.name,
      address: card.address,
      version: card.version,
      description: card.description,
      gameMode: card.gameMode,
      status: card.status,
      visibility: card.visibility,
      tags: tagsToString(card.tags)
    });
  }

  const selectedTitle = selectedUser ? getDisplayName(selectedUser) : "Private user chat";
  const headerTitle =
    activeTab === "profile"
      ? "Your Minecrafter profile"
      : activeTab === "parties"
        ? "Party board"
        : activeTab === "servers"
          ? "Server cards"
          : selectedUser
            ? selectedTitle
            : "Private user chat";
  const headerCopy =
    activeTab === "profile"
      ? "This profile is what other Sugar Gliders users see before sending a friend request."
      : activeTab === "parties"
        ? "Create small Minecraft parties and join friends when they are looking to play."
        : activeTab === "servers"
          ? "Save Minecraft servers with versions, modes, status, and visibility."
          : selectedUser
            ? `1 on 1 chat with @${selectedUser.username}. Markdown, links, and voice calls are allowed.`
            : "Add a friend to unlock private 1 on 1 chat.";

  return (
    <main className="glider-app craft-app">
      <aside className="glider-sidebar" aria-label="Private user chats">
        <div className="chat-brand">
          <img src={logoUrl} alt="Sugar Gliders logo" />
          <div>
            <strong>Sugar Gliders</strong>
            <span>Minecrafter DMs</span>
          </div>
        </div>

        <nav className="section-tabs section-tabs-seven" aria-label="Chat sections">
          <SectionTab active={activeTab === "friends"} count={tabCounts.friends} icon={<Users size={15} />} label="DMs" onClick={() => setActiveTab("friends")} />
          <SectionTab active={activeTab === "requests"} count={tabCounts.requests} icon={<UserCheck size={15} />} label="Reqs" onClick={() => setActiveTab("requests")} />
          <SectionTab active={activeTab === "discover"} count={tabCounts.discover} icon={<Compass size={15} />} label="Find" onClick={() => setActiveTab("discover")} />
          <SectionTab active={activeTab === "parties"} count={tabCounts.parties} icon={<Gamepad2 size={15} />} label="Party" onClick={() => setActiveTab("parties")} />
          <SectionTab active={activeTab === "servers"} count={tabCounts.servers} icon={<Server size={15} />} label="Cards" onClick={() => setActiveTab("servers")} />
          <SectionTab active={activeTab === "blocked"} count={tabCounts.blocked} icon={<Ban size={15} />} label="Block" onClick={() => setActiveTab("blocked")} />
          <SectionTab active={activeTab === "profile"} icon={<UserCog size={15} />} label="Me" onClick={() => setActiveTab("profile")} />
        </nav>

        <label className={`chat-search ${userTab ? "" : "is-muted"}`}>
          <Search size={17} />
          <input
            value={userTab ? query : ""}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={userTab ? "Find a user" : activeTab === "parties" ? "Party board" : activeTab === "servers" ? "Server cards" : "Profile"}
            aria-label="Find a user"
            disabled={!userTab}
          />
        </label>

        <div className="safe-chat-card">
          <ShieldCheck size={18} />
          <div>
            <strong>Server safe chat</strong>
            <span>Profanity, harassment, private info, IPs, and spam are blocked. Links stay allowed.</span>
          </div>
        </div>

        <div className="glider-list">
          {activeTab === "profile" ? <ProfileSidebarCard account={currentAccount} /> : null}
          {activeTab === "parties" ? <PartyMiniList parties={parties} currentUsername={currentAccount.username} /> : null}
          {activeTab === "servers" ? <ServerMiniList cards={serverCards} currentUsername={currentAccount.username} /> : null}
          {userTab
            ? visibleUsers.map((user) => (
                <UserListRow
                  currentUsername={currentAccount.username}
                  isMuted={mutedSet.has(user.username)}
                  isSelected={user.username === selectedUser?.username}
                  key={`${activeTab}-${user.username}`}
                  user={user}
                  onAccept={() =>
                    refreshFriendsWith("/api/friends/respond", { from: user.username, action: "accept" }, `Accepted @${user.username}.`, "friends")
                  }
                  onBlock={() => handleBlock(user)}
                  onCall={() => startVoiceCall(user)}
                  onDecline={() =>
                    refreshFriendsWith("/api/friends/respond", { from: user.username, action: "decline" }, `Declined @${user.username}.`)
                  }
                  onMute={() => toggleMute(user.username)}
                  onRemove={() =>
                    refreshFriendsWith("/api/friends/remove", { username: user.username }, `Removed @${user.username}.`)
                  }
                  onReport={() => handleReport(user)}
                  onRequest={() =>
                    refreshFriendsWith("/api/friends/request", { to: user.username }, `Friend request sent to @${user.username}.`, "requests")
                  }
                  onSelect={() => {
                    if (user.relationship === "friend") {
                      setSelectedUsername(user.username);
                      setActiveTab("friends");
                    }
                  }}
                  onUnblock={() =>
                    refreshFriendsWith("/api/blocks/unblock", { username: user.username }, `Unblocked @${user.username}.`, "discover")
                  }
                />
              ))
            : null}

          {userTab && visibleUsers.length === 0 ? <EmptyListCopy activeTab={activeTab} /> : null}
        </div>

        <div className="account-dock">
          <span className="glider-avatar compact" style={getAvatarStyle(currentAccount)}>
            {getInitials(getDisplayName(currentAccount))}
          </span>
          <div>
            <span>{visibleCall ? "In voice" : "Signed in"}</span>
            <strong>@{currentAccount.username}</strong>
          </div>
          <button type="button" title="Lock" onClick={onLock}>
            <LogOut size={18} />
          </button>
        </div>
      </aside>

      <section className="glider-chat" aria-label={headerTitle}>
        <header className="glider-topbar">
          <div className="topbar-contact">
            <span className="glider-avatar large" style={selectedUser ? getAvatarStyle(selectedUser) : getAvatarStyle(currentAccount)}>
              {getInitials(activeTab === "profile" ? getDisplayName(currentAccount) : headerTitle)}
            </span>
            <div>
              <h1>{headerTitle}</h1>
              <p>{headerCopy}</p>
            </div>
          </div>
          <div className="chat-actions">
            <button
              type="button"
              title={notificationsEnabled ? "Notifications on" : "Enable notifications"}
              onClick={handleEnableNotifications}
            >
              {notificationsEnabled ? <Bell size={18} /> : <BellOff size={18} />}
            </button>
            {selectedUser && activeTab === "friends" ? (
              <>
                <button type="button" title="Start voice call" onClick={() => startVoiceCall(selectedUser)}>
                  <PhoneCall size={18} />
                </button>
                <button type="button" title={mutedSet.has(selectedUser.username) ? "Unmute" : "Mute"} onClick={() => toggleMute(selectedUser.username)}>
                  {mutedSet.has(selectedUser.username) ? <BellOff size={18} /> : <Bell size={18} />}
                </button>
                <button type="button" title="Report user" onClick={() => handleReport(selectedUser)}>
                  <Flag size={18} />
                </button>
                <button type="button" title="Remove friend" onClick={() => refreshFriendsWith("/api/friends/remove", { username: selectedUser.username }, `Removed @${selectedUser.username}.`)}>
                  <UserMinus size={18} />
                </button>
                <button type="button" title="Block user" onClick={() => handleBlock(selectedUser)}>
                  <Ban size={18} />
                </button>
              </>
            ) : null}
            <button type="button" title="Clear local session" onClick={onResetLocalSession}>
              <RotateCcw size={18} />
            </button>
            <button type="button" title="Safe chat rules">
              <ShieldAlert size={18} />
            </button>
          </div>
        </header>

        {activeTab === "profile" ? (
          <ProfileEditor profile={profileDraft} onChange={setProfileDraft} onSubmit={handleSaveProfile} />
        ) : activeTab === "parties" ? (
          <PartiesPanel
            currentUsername={currentAccount.username}
            draft={partyDraft}
            onCreate={createParty}
            onDraftChange={setPartyDraft}
            onCall={startPartyCall}
            onJoin={joinParty}
            onLeave={leaveParty}
            onUpdate={updateParty}
            parties={parties}
            serverCards={serverCards}
            visibleCall={visibleCall}
            voiceDock={
              <VoiceCallDock
                call={visibleCall}
                callNotice={callNotice}
                currentUsername={currentAccount.username}
                isDeafened={isDeafened}
                isMicMuted={isMicMuted}
                onAccept={acceptVoiceCall}
                onDeafen={toggleDeafen}
                onDecline={(call) => finishVoiceCall(call, "decline")}
                onEnd={(call) => finishVoiceCall(call, "end")}
                onMute={toggleMic}
                remoteAudioContainerRef={remoteAudioContainerRef}
              />
            }
          />
        ) : activeTab === "servers" ? (
          <ServerCardsPanel
            cards={serverCards}
            currentUsername={currentAccount.username}
            draft={serverDraft}
            onDelete={deleteServerCard}
            onDraftChange={setServerDraft}
            onEdit={editServerCard}
            onRefresh={refreshServerCards}
            onSubmit={saveServerCard}
            voiceDock={
              <VoiceCallDock
                call={visibleCall}
                callNotice={callNotice}
                currentUsername={currentAccount.username}
                isDeafened={isDeafened}
                isMicMuted={isMicMuted}
                onAccept={acceptVoiceCall}
                onDeafen={toggleDeafen}
                onDecline={(call) => finishVoiceCall(call, "decline")}
                onEnd={(call) => finishVoiceCall(call, "end")}
                onMute={toggleMic}
                remoteAudioContainerRef={remoteAudioContainerRef}
              />
            }
          />
        ) : (
          <>
            <div className="glider-messages">
              <VoiceCallDock
                call={visibleCall}
                callNotice={callNotice}
                currentUsername={currentAccount.username}
                isDeafened={isDeafened}
                isMicMuted={isMicMuted}
                onAccept={acceptVoiceCall}
                onDeafen={toggleDeafen}
                onDecline={(call) => finishVoiceCall(call, "decline")}
                onEnd={(call) => finishVoiceCall(call, "end")}
                onMute={toggleMic}
                remoteAudioContainerRef={remoteAudioContainerRef}
              />

              <div className="chat-intro craft-intro">
                <Pickaxe size={28} />
                <h2>{selectedUser ? `Private chat with @${selectedUser.username}` : "Find or accept a friend first"}</h2>
                <p>
                  {selectedUser
                    ? `${selectedUser.profile.favoriteMode} player. ${selectedUser.profile.lookingToPlay ? "Looking to play now." : "Not marked as looking right now."}`
                    : "Use Find to send a friend request, then chat after they accept."}
                </p>
              </div>

              {messages.map((message) => (
                <DirectMessageRow
                  currentUsername={currentAccount.username}
                  key={message.id}
                  message={message}
                  partner={selectedUser}
                  onReport={selectedUser ? () => handleReport(selectedUser, message.id) : undefined}
                />
              ))}

              {isLoading && selectedUser ? <p className="loading-line">Syncing messages...</p> : null}
              <div ref={messagesEndRef} />
            </div>

            <form className="glider-composer" onSubmit={handleSend}>
              <Sparkles size={18} />
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder={selectedUser ? `Message @${selectedUser.username} with markdown` : "No friend selected"}
                rows={1}
                disabled={!selectedUser}
              />
              <button type="submit" title="Send" disabled={!draft.trim() || !selectedUser}>
                <Send size={18} />
              </button>
            </form>
          </>
        )}

        <p className={`safety-notice ${safetyNotice.toLowerCase().includes("blocked") ? "is-warning" : ""}`}>{safetyNotice}</p>
      </section>
    </main>
  );
}

function SectionTab({
  active,
  count,
  icon,
  label,
  onClick
}: {
  active: boolean;
  count?: number;
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button className={active ? "is-active" : ""} type="button" onClick={onClick}>
      {icon}
      <span>{label}</span>
      {typeof count === "number" ? <small>{count}</small> : null}
    </button>
  );
}

function VoiceCallDock({
  call,
  callNotice,
  currentUsername,
  isDeafened,
  isMicMuted,
  onAccept,
  onDecline,
  onDeafen,
  onEnd,
  onMute,
  remoteAudioContainerRef
}: {
  call?: CallSummary;
  callNotice: string;
  currentUsername: string;
  isDeafened: boolean;
  isMicMuted: boolean;
  onAccept: (call: CallSummary) => void;
  onDecline: (call: CallSummary) => void;
  onDeafen: () => void;
  onEnd: (call: CallSummary) => void;
  onMute: () => void;
  remoteAudioContainerRef: RefObject<HTMLDivElement>;
}) {
  if (!call) {
    return null;
  }

  const isGroup = call.kind === "group";
  const isIncoming =
    ["ringing", "active"].includes(call.status) &&
    call.caller !== currentUsername &&
    !hasAcceptedCall(call, currentUsername);
  const participantNames = callParticipantNames(call);
  const acceptedNames = acceptedParticipantNames(call);
  const connectedCopy =
    acceptedNames.length > 1
      ? `${acceptedNames.length} connected: ${acceptedNames.map((name) => (name === currentUsername ? "you" : `@${name}`)).join(", ")}`
      : call.status === "active"
        ? "Connected"
        : callNotice;
  const participantCopy = participantNames.map((name) => (name === currentUsername ? "you" : `@${name}`)).join(", ");
  const callName = callDisplayName(call, currentUsername);

  return (
    <aside className={`call-dock ${isGroup ? "is-group" : ""}`} aria-label="Voice call">
      <div ref={remoteAudioContainerRef} className="remote-audio-bank" aria-hidden="true" />
      <div className="call-dock-copy">
        <span className="call-icon">{isIncoming ? <PhoneIncoming size={19} /> : isGroup ? <Users size={19} /> : <Radio size={19} />}</span>
        <div>
          <strong>{isIncoming ? `${callName} is calling` : `${isGroup ? "Group voice" : "Voice"} with ${callName}`}</strong>
          <small>{connectedCopy}</small>
          {isGroup ? <span className="call-meta">{participantCopy}</span> : null}
        </div>
      </div>
      <div className="call-controls">
        {isIncoming ? (
          <>
            <button className="accept-call" type="button" title="Accept call" onClick={() => onAccept(call)}>
              <Phone size={17} />
            </button>
            <button className="end-call" type="button" title="Decline call" onClick={() => onDecline(call)}>
              <PhoneOff size={17} />
            </button>
          </>
        ) : (
          <>
            <button type="button" title={isMicMuted ? "Unmute mic" : "Mute mic"} onClick={onMute}>
              {isMicMuted ? <MicOff size={17} /> : <Mic size={17} />}
            </button>
            <button type="button" title={isDeafened ? "Undeafen" : "Deafen"} onClick={onDeafen}>
              {isDeafened ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <button className="end-call" type="button" title="End call" onClick={() => onEnd(call)}>
              <PhoneOff size={17} />
            </button>
          </>
        )}
      </div>
    </aside>
  );
}

function RecoveryCodesPanel({
  bundle
}: {
  bundle: {
    username: string;
    recoveryCodes: string[];
    createdAt: string;
  };
}) {
  return (
    <aside className="recovery-panel" aria-label="Latest recovery codes">
      <div>
        <strong>Latest recovery codes for @{bundle.username}</strong>
        <span>Use one code to reset both passwords. New reset creates a fresh set.</span>
      </div>
      <div className="recovery-code-grid">
        {bundle.recoveryCodes.map((code) => (
          <code key={code}>{code}</code>
        ))}
      </div>
    </aside>
  );
}

function UserListRow({
  currentUsername,
  isMuted,
  isSelected,
  user,
  onAccept,
  onBlock,
  onCall,
  onDecline,
  onMute,
  onRemove,
  onReport,
  onRequest,
  onSelect,
  onUnblock
}: {
  currentUsername: string;
  isMuted: boolean;
  isSelected: boolean;
  user: UserSummary;
  onAccept: () => void;
  onBlock: () => void;
  onCall: () => void;
  onDecline: () => void;
  onMute: () => void;
  onRemove: () => void;
  onReport: () => void;
  onRequest: () => void;
  onSelect: () => void;
  onUnblock: () => void;
}) {
  const profile = defaultClientProfile(user.username, user.profile);
  const presence = getPresence(user);
  const subtitle =
    user.relationship === "incoming"
      ? "Wants to chat"
      : user.relationship === "outgoing"
        ? "Request pending"
        : user.relationship === "blocked"
          ? "Blocked by you"
          : profile.minecraftName
            ? `MC: ${profile.minecraftName}`
            : `${profile.favoriteMode} | ${formatShortDate(user.lastLoginAt || user.createdAt)}`;

  return (
    <article className={`user-row ${isSelected ? "is-active" : ""}`}>
      <button className="user-row-main" type="button" onClick={onSelect}>
        <span className="glider-avatar" style={getAvatarStyle(user)}>
          {getInitials(getDisplayName(user))}
        </span>
        <span className="glider-copy">
          <strong>{getDisplayName(user)}</strong>
          <small>@{user.username === currentUsername ? "you" : user.username}</small>
          <small>{subtitle}</small>
          <small className="presence-copy">{presence.activity || presence.status}</small>
        </span>
        <span className={`status-dot ${presence.isOnline ? "is-online" : ""} ${profile.lookingToPlay ? "is-looking" : ""}`} title={presence.status} />
      </button>

      <div className="friend-actions">
        {user.relationship === "friend" ? (
          <>
            <button type="button" title="Start voice call" onClick={onCall}>
              <PhoneCall size={15} />
            </button>
            <button type="button" title={isMuted ? "Unmute user" : "Mute user"} onClick={onMute}>
              {isMuted ? <BellOff size={15} /> : <Bell size={15} />}
            </button>
            <button type="button" title="Report user" onClick={onReport}>
              <Flag size={15} />
            </button>
            <button type="button" title="Remove friend" onClick={onRemove}>
              <UserMinus size={15} />
            </button>
            <button type="button" title="Block user" onClick={onBlock}>
              <Ban size={15} />
            </button>
          </>
        ) : null}

        {user.relationship === "incoming" ? (
          <>
            <button type="button" title="Accept request" onClick={onAccept}>
              <Check size={15} />
            </button>
            <button type="button" title="Decline request" onClick={onDecline}>
              <X size={15} />
            </button>
            <button type="button" title="Block user" onClick={onBlock}>
              <Ban size={15} />
            </button>
          </>
        ) : null}

        {user.relationship === "outgoing" ? <span className="action-pill">Pending</span> : null}

        {user.relationship === "none" ? (
          <>
            <button type="button" title="Send friend request" onClick={onRequest}>
              <UserPlus size={15} />
            </button>
            <button type="button" title="Block user" onClick={onBlock}>
              <Ban size={15} />
            </button>
          </>
        ) : null}

        {user.relationship === "blocked" ? (
          <button type="button" title="Unblock user" onClick={onUnblock}>
            <Check size={15} />
          </button>
        ) : null}
      </div>
    </article>
  );
}

function ProfileSidebarCard({ account }: { account: AuthRecord }) {
  const profile = defaultClientProfile(account.username, account.profile);
  return (
    <div className="profile-sidebar-card">
      <span className="glider-avatar large" style={getAvatarStyle(account)}>
        {getInitials(getDisplayName(account))}
      </span>
      <strong>{profile.displayName}</strong>
      <small>@{account.username}</small>
      <p>{profile.bio || "Add a short Minecraft bio so other users know what kind of teammate you are."}</p>
      <div className="profile-tags">
        <span>{profile.favoriteMode}</span>
        <span>{profile.favoriteBiome}</span>
        <span>{profile.favoriteBlock}</span>
      </div>
    </div>
  );
}

function PartyMiniList({ parties, currentUsername }: { parties: PartySummary[]; currentUsername: string }) {
  if (!parties.length) {
    return <EmptyListCopy activeTab="parties" />;
  }

  return (
    <>
      {parties.slice(0, 8).map((party) => (
        <div className="mini-card" key={party.id}>
          <strong>{party.name}</strong>
          <span>
            {party.mode} | {party.members.length}/{party.maxPlayers} players
          </span>
          <small>{party.owner === currentUsername ? "Hosted by you" : `Hosted by @${party.owner}`}</small>
        </div>
      ))}
    </>
  );
}

function ServerMiniList({ cards, currentUsername }: { cards: ServerCard[]; currentUsername: string }) {
  if (!cards.length) {
    return <EmptyListCopy activeTab="servers" />;
  }

  return (
    <>
      {cards.slice(0, 8).map((card) => (
        <div className="mini-card" key={card.id}>
          <strong>{card.name}</strong>
          <span>{card.address || "No address yet"}</span>
          <small>{card.owner === currentUsername ? "Your card" : `By @${card.owner}`}</small>
        </div>
      ))}
    </>
  );
}

function ProfileEditor({
  profile,
  onChange,
  onSubmit
}: {
  profile: UserProfile;
  onChange: (profile: UserProfile) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  function update<K extends keyof UserProfile>(key: K, value: UserProfile[K]) {
    onChange({
      ...profile,
      [key]: value
    });
  }

  return (
    <div className="profile-panel">
      <form className="profile-form" onSubmit={onSubmit}>
        <div className="profile-grid">
          <label>
            <span>Display name</span>
            <input value={profile.displayName} maxLength={40} onChange={(event) => update("displayName", event.target.value)} />
          </label>
          <label>
            <span>Minecraft name</span>
            <input
              value={profile.minecraftName}
              maxLength={32}
              onChange={(event) => update("minecraftName", event.target.value)}
              placeholder="Steve"
            />
          </label>
          <label>
            <span>Favorite mode</span>
            <select value={profile.favoriteMode} onChange={(event) => update("favoriteMode", event.target.value)}>
              <option>Survival</option>
              <option>Creative</option>
              <option>Hardcore</option>
              <option>Bedwars</option>
              <option>Skyblock</option>
              <option>Redstone</option>
            </select>
          </label>
          <label>
            <span>Favorite biome</span>
            <input value={profile.favoriteBiome} maxLength={32} onChange={(event) => update("favoriteBiome", event.target.value)} />
          </label>
          <label>
            <span>Build style</span>
            <input value={profile.buildStyle} maxLength={40} onChange={(event) => update("buildStyle", event.target.value)} />
          </label>
          <label>
            <span>Status</span>
            <select value={profile.status} onChange={(event) => update("status", event.target.value)}>
              <option>online</option>
              <option>building</option>
              <option>mining</option>
              <option>party</option>
              <option>in call</option>
              <option>afk</option>
            </select>
          </label>
          <label>
            <span>Favorite block</span>
            <input value={profile.favoriteBlock} maxLength={40} onChange={(event) => update("favoriteBlock", event.target.value)} />
          </label>
          <label>
            <span>Favorite mob</span>
            <input value={profile.favoriteMob} maxLength={40} onChange={(event) => update("favoriteMob", event.target.value)} />
          </label>
          <label>
            <span>Timezone</span>
            <input value={profile.timezone} maxLength={48} onChange={(event) => update("timezone", event.target.value)} placeholder="PST" />
          </label>
          <label>
            <span>Play hours</span>
            <input value={profile.playHours} maxLength={48} onChange={(event) => update("playHours", event.target.value)} placeholder="Weekends" />
          </label>
        </div>

        <label className="profile-wide">
          <span>Activity</span>
          <input
            value={profile.activity}
            maxLength={80}
            onChange={(event) => update("activity", event.target.value)}
            placeholder="Building a cherry grove base"
          />
        </label>

        <label className="profile-wide">
          <span>Bio</span>
          <textarea
            value={profile.bio}
            maxLength={180}
            onChange={(event) => update("bio", event.target.value)}
            placeholder="Survival builder, redstone learner, looking for chill worlds."
          />
        </label>

        <div className="profile-row">
          <label className="toggle-field">
            <input
              checked={profile.lookingToPlay}
              type="checkbox"
              onChange={(event) => update("lookingToPlay", event.target.checked)}
            />
            <span>Looking to play now</span>
          </label>

          <div className="color-swatches" aria-label="Avatar color">
            {profileColorChoices.map((color) => (
              <button
                className={profile.avatarColor === color ? "is-active" : ""}
                key={color}
                style={{ "--accent": color } as CSSProperties}
                title={color}
                type="button"
                onClick={() => update("avatarColor", color)}
              />
            ))}
          </div>
        </div>

        <button className="primary-button profile-save" type="submit">
          <UserCog size={18} />
          Save profile
        </button>
      </form>
    </div>
  );
}

function PartiesPanel({
  currentUsername,
  draft,
  onCall,
  onCreate,
  onDraftChange,
  onJoin,
  onLeave,
  onUpdate,
  parties,
  serverCards,
  visibleCall,
  voiceDock
}: {
  currentUsername: string;
  draft: PartyDraft;
  onCall: (party: PartySummary) => void;
  onCreate: (event: FormEvent<HTMLFormElement>) => void;
  onDraftChange: (draft: PartyDraft) => void;
  onJoin: (party: PartySummary) => void;
  onLeave: (party: PartySummary) => void;
  onUpdate: (party: PartySummary, status: PartySummary["status"]) => void;
  parties: PartySummary[];
  serverCards: ServerCard[];
  visibleCall?: CallSummary;
  voiceDock: ReactNode;
}) {
  return (
    <div className="board-panel">
      {voiceDock}
      <form className="board-form" onSubmit={onCreate}>
        <div className="board-form-header">
          <Gamepad2 size={20} />
          <strong>Create party</strong>
        </div>
        <div className="profile-grid">
          <label>
            <span>Name</span>
            <input value={draft.name} onChange={(event) => onDraftChange({ ...draft, name: event.target.value })} />
          </label>
          <label>
            <span>Mode</span>
            <select value={draft.mode} onChange={(event) => onDraftChange({ ...draft, mode: event.target.value })}>
              <option>Survival</option>
              <option>Creative</option>
              <option>Bedwars</option>
              <option>Skyblock</option>
              <option>Hardcore</option>
              <option>Redstone</option>
            </select>
          </label>
          <label>
            <span>Server card</span>
            <select value={draft.serverCardId} onChange={(event) => onDraftChange({ ...draft, serverCardId: event.target.value })}>
              <option value="">None yet</option>
              {serverCards.map((card) => (
                <option key={card.id} value={card.id}>
                  {card.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Max players</span>
            <input
              min={2}
              max={12}
              type="number"
              value={draft.maxPlayers}
              onChange={(event) => onDraftChange({ ...draft, maxPlayers: Number(event.target.value) })}
            />
          </label>
        </div>
        <label className="profile-wide">
          <span>Note</span>
          <input value={draft.note} onChange={(event) => onDraftChange({ ...draft, note: event.target.value })} placeholder="Need diamonds, bring food" />
        </label>
        <button className="primary-button profile-save" type="submit">
          <Plus size={18} />
          Create party
        </button>
      </form>

      <div className="board-grid">
        {parties.map((party) => {
          const isOwner = party.owner === currentUsername;
          const isMember = party.members.some((member) => member.username === currentUsername);
          const isPartyCallActive = visibleCall?.partyId === party.id && ["ringing", "active"].includes(visibleCall.status);
          return (
            <article className="board-card" key={party.id}>
              <header>
                <div>
                  <strong>{party.name}</strong>
                  <span>{party.mode}</span>
                </div>
                <span className={`board-status ${party.status}`}>{party.status}</span>
              </header>
              <p>{party.note || "No party note yet."}</p>
              <div className="party-members">
                {party.members.map((member) => (
                  <span key={member.username}>{member.username === currentUsername ? "you" : `@${member.username}`}</span>
                ))}
              </div>
              <footer>
                <small>
                  {party.members.length}/{party.maxPlayers} players | hosted by {isOwner ? "you" : `@${party.owner}`}
                </small>
                <div className="card-actions">
                  {isMember && party.members.length > 1 && party.status !== "closed" ? (
                    <button type="button" title="Start group voice" disabled={isPartyCallActive} onClick={() => onCall(party)}>
                      <PhoneCall size={14} />
                      {isPartyCallActive ? "Live" : "Call"}
                    </button>
                  ) : null}
                  {!isMember && party.status === "open" ? (
                    <button type="button" onClick={() => onJoin(party)}>
                      Join
                    </button>
                  ) : null}
                  {isMember ? (
                    <button type="button" onClick={() => onLeave(party)}>
                      {isOwner ? "Close" : "Leave"}
                    </button>
                  ) : null}
                  {isOwner && party.status !== "started" ? (
                    <button type="button" onClick={() => onUpdate(party, "started")}>
                      Start
                    </button>
                  ) : null}
                </div>
              </footer>
            </article>
          );
        })}
        {!parties.length ? <EmptyBoard title="No parties yet" copy="Create one when you are ready to play." icon={<Gamepad2 size={22} />} /> : null}
      </div>
    </div>
  );
}

function ServerCardsPanel({
  cards,
  currentUsername,
  draft,
  onDelete,
  onDraftChange,
  onEdit,
  onRefresh,
  onSubmit,
  voiceDock
}: {
  cards: ServerCard[];
  currentUsername: string;
  draft: ServerCardDraft;
  onDelete: (card: ServerCard) => void;
  onDraftChange: (draft: ServerCardDraft) => void;
  onEdit: (card: ServerCard) => void;
  onRefresh: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  voiceDock: ReactNode;
}) {
  return (
    <div className="board-panel">
      {voiceDock}
      <form className="board-form" onSubmit={onSubmit}>
        <div className="board-form-header">
          <Server size={20} />
          <strong>{draft.id ? "Edit server card" : "Add server card"}</strong>
        </div>
        <div className="profile-grid">
          <label>
            <span>Name</span>
            <input value={draft.name} onChange={(event) => onDraftChange({ ...draft, name: event.target.value })} />
          </label>
          <label>
            <span>Address</span>
            <input value={draft.address} onChange={(event) => onDraftChange({ ...draft, address: event.target.value })} placeholder="play.example.net" />
          </label>
          <label>
            <span>Version</span>
            <input value={draft.version} onChange={(event) => onDraftChange({ ...draft, version: event.target.value })} />
          </label>
          <label>
            <span>Game mode</span>
            <input value={draft.gameMode} onChange={(event) => onDraftChange({ ...draft, gameMode: event.target.value })} />
          </label>
          <label>
            <span>Status</span>
            <select value={draft.status} onChange={(event) => onDraftChange({ ...draft, status: event.target.value as ServerCard["status"] })}>
              <option>planning</option>
              <option>online</option>
              <option>offline</option>
              <option>whitelist</option>
            </select>
          </label>
          <label>
            <span>Visibility</span>
            <select value={draft.visibility} onChange={(event) => onDraftChange({ ...draft, visibility: event.target.value as ServerCard["visibility"] })}>
              <option>friends</option>
              <option>private</option>
              <option>public</option>
            </select>
          </label>
        </div>
        <label className="profile-wide">
          <span>Description</span>
          <input value={draft.description} onChange={(event) => onDraftChange({ ...draft, description: event.target.value })} placeholder="Chill SMP, no griefing" />
        </label>
        <label className="profile-wide">
          <span>Tags</span>
          <input value={draft.tags} onChange={(event) => onDraftChange({ ...draft, tags: event.target.value })} placeholder="SMP, Java, chill" />
        </label>
        <div className="form-actions">
          <button className="primary-button profile-save" type="submit">
            <Plus size={18} />
            Save card
          </button>
          <button className="secondary-button" type="button" onClick={onRefresh}>
            Refresh
          </button>
        </div>
      </form>

      <div className="board-grid">
        {cards.map((card) => {
          const isOwner = card.owner === currentUsername;
          return (
            <article className="board-card server-card" key={card.id}>
              <header>
                <div>
                  <strong>{card.name}</strong>
                  <span>{card.address || "Address not set"}</span>
                </div>
                <span className={`board-status ${card.status}`}>{card.status}</span>
              </header>
              <p>{card.description || "No description yet."}</p>
              <div className="server-meta">
                <span>{card.version}</span>
                <span>{card.gameMode}</span>
                <span>{card.visibility}</span>
              </div>
              <div className="profile-tags">
                {card.tags.map((tag) => (
                  <span key={tag}>{tag}</span>
                ))}
              </div>
              <footer>
                <small>{isOwner ? "Your server card" : `Shared by @${card.owner}`}</small>
                {isOwner ? (
                  <div className="card-actions">
                    <button type="button" onClick={() => onEdit(card)}>
                      <Edit3 size={14} />
                      Edit
                    </button>
                    <button type="button" onClick={() => onDelete(card)}>
                      <Trash2 size={14} />
                      Delete
                    </button>
                  </div>
                ) : null}
              </footer>
            </article>
          );
        })}
        {!cards.length ? <EmptyBoard title="No server cards" copy="Add one for an SMP, realm, or minigame server." icon={<Server size={22} />} /> : null}
      </div>
    </div>
  );
}

function EmptyBoard({ copy, icon, title }: { copy: string; icon: ReactNode; title: string }) {
  return (
    <div className="empty-board">
      {icon}
      <strong>{title}</strong>
      <span>{copy}</span>
    </div>
  );
}

function EmptyListCopy({ activeTab }: { activeTab: FriendTab }) {
  const copy = {
    friends: ["No friends yet", "Use Find to send a friend request, then chat after they accept."],
    requests: ["No requests", "Incoming and outgoing friend requests show here."],
    discover: ["No users found", "Create another account or change your search."],
    parties: ["No parties", "Create a party from the main board."],
    servers: ["No cards", "Add a server card from the main board."],
    blocked: ["No blocked users", "Blocked accounts will show here."],
    profile: ["Profile", "Edit your Minecraft profile."]
  }[activeTab];

  return (
    <div className="empty-chat-list">
      <MessageCircle size={20} />
      <strong>{copy[0]}</strong>
      <span>{copy[1]}</span>
    </div>
  );
}

function DirectMessageRow({
  currentUsername,
  message,
  partner,
  onReport
}: {
  currentUsername: string;
  message: DirectMessage;
  partner?: UserSummary;
  onReport?: () => void;
}) {
  const isMine = message.from === currentUsername;
  const authorName = isMine ? "You" : partner ? getDisplayName(partner) : `@${message.from}`;
  const accent = isMine ? "#ef6f6c" : partner?.profile.avatarColor || getAccent(message.from);

  return (
    <article className={`glider-message ${isMine ? "is-mine" : ""}`}>
      <span className="glider-avatar" style={{ "--accent": accent } as CSSProperties}>
        {isMine ? "YO" : getInitials(authorName)}
      </span>
      <div className="message-bubble">
        <header>
          <strong>{authorName}</strong>
          <small>{isMine ? "you" : "user"}</small>
          <time>{formatChatTime(message.createdAt)}</time>
          {!isMine && onReport ? (
            <button className="message-report" type="button" title="Report message" onClick={onReport}>
              <Flag size={13} />
            </button>
          ) : null}
        </header>
        <MarkdownText text={message.body} />
      </div>
    </article>
  );
}

function MarkdownText({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];

  function flushList() {
    if (!listItems.length) {
      return;
    }

    blocks.push(
      <ul key={`list-${blocks.length}`}>
        {listItems.map((item, index) => (
          <li key={`${item}-${index}`}>{renderInlineMarkdown(item)}</li>
        ))}
      </ul>
    );
    listItems = [];
  }

  lines.forEach((line, index) => {
    const trimmed = line.trim();

    if (trimmed.startsWith("- ")) {
      listItems.push(trimmed.slice(2));
      return;
    }

    flushList();
    if (!trimmed) {
      blocks.push(<br key={`break-${index}`} />);
      return;
    }

    blocks.push(<p key={`line-${index}`}>{renderInlineMarkdown(line)}</p>);
  });

  flushList();
  return <div className="markdown-message">{blocks}</div>;
}

function renderInlineMarkdown(text: string) {
  const pattern = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<]+|\*[^*\n]+\*)/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${token}-${match.index}`;

    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith("[") && token.includes("](")) {
      const label = token.slice(1, token.indexOf("]("));
      const href = token.slice(token.indexOf("](") + 2, -1);
      nodes.push(
        <a href={href} key={key} rel="noreferrer" target="_blank">
          {label}
        </a>
      );
    } else {
      nodes.push(
        <a href={token} key={key} rel="noreferrer" target="_blank">
          {token}
        </a>
      );
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function PasswordInput({
  label,
  value,
  isVisible,
  autoComplete,
  onChange,
  onToggle
}: {
  label: string;
  value: string;
  isVisible: boolean;
  autoComplete: string;
  onChange: (value: string) => void;
  onToggle: () => void;
}) {
  return (
    <label>
      <span>{label}</span>
      <div className="field-shell">
        <KeyRound size={19} />
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          type={isVisible ? "text" : "password"}
          placeholder="Enter secret"
          autoComplete={autoComplete}
        />
        <button type="button" title={isVisible ? "Hide password" : "Show password"} onClick={onToggle}>
          {isVisible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </label>
  );
}

export default App;
