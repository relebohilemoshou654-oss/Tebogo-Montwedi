import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';
import { buildUnifiedDopeEaTemplate } from './server/eaTemplates.ts';

const ROOT_DIR = process.cwd();
const UPLOADS_DIR = path.resolve(ROOT_DIR, 'uploads', 'proofs');
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const BRIDGE_STATE_FILE = path.resolve(DATA_DIR, 'ea-bridge-state.json');
const LICENCES_STATE_FILE = path.resolve(DATA_DIR, 'licences-store.json');
const MASTER_STRATEGY_FILE = path.resolve(DATA_DIR, 'master-strategy.json');
const OWNER_EMAIL = 'montweditebogo72@gmail.com';
const PORT = Number(process.env.PORT || 3000);
const KEY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

const firebaseConfigPath = path.resolve(ROOT_DIR, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
};

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

interface EaPosition {
  ticket: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  lots: number;
  openPrice: number;
  currentPrice?: number;
  stopLoss?: number;
  takeProfit?: number;
  profit: number;
  openedAt: string;
}

interface EaClosedTrade {
  ticket: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  lots: number;
  openPrice: number;
  closePrice: number;
  profit: number;
  openedAt: string;
  closedAt: string;
}

interface QueuedCommand {
  id: string;
  command: 'START' | 'STOP' | 'SYNC_CONFIG' | 'CLOSE_ALL';
  status: 'queued' | 'acknowledged';
  createdAt: string;
  acknowledgedAt?: string;
  note?: string;
}

interface RobotBridgeRecord {
  robotId: string;
  userId: string;
  tokenHash: string;
  tokenPrefix: string;
  licenceKey: string;
  platform: 'MT4' | 'MT5';
  symbolFormat: string;
  symbolAffix: string;
  desiredRunning: boolean;
  strategyConfig: {
    strategyMode: 'scalping' | 'trend' | 'hybrid';
    riskProfile: 'moderate' | 'conservative';
    riskPercent: number;
    fixedLotSize: number;
    useAutoLot: boolean;
    maxPositions: number;
    stopLossPips: number;
    takeProfitPips: number;
    dailyLossLimitPercent: number;
    instruments: string[];
    enableBreakeven?: boolean;
    enableTrailingStop?: boolean;
    maxSpreadPips?: number;
    useSessionFilter?: boolean;
    sessionStartHourUtc?: number;
    sessionEndHourUtc?: number;
    symbolFormat?: string;
    symbolAffix?: string;
  };
  terminalBuild: string | null;
  brokerServer: string | null;
  accountMasked: string | null;
  accountBalance: number | null;
  accountEquity: number | null;
  dailyProfitLoss: number | null;
  lastHeartbeatAt: string | null;
  openPositions: EaPosition[];
  recentTrades: EaClosedTrade[];
  commands: QueuedCommand[];
  updatedAt: string;
}

interface ServerLicenceRecord {
  licenceId: string;
  userId: string;
  planId: string;
  planName: string;
  billingType: 'monthly' | 'lifetime';
  licenceType: 'owner_admin' | 'customer';
  adminPrivileges: boolean;
  keyHash: string;
  keySalt: string;
  keyPrefix: string;
  status: 'issued' | 'active' | 'expired' | 'revoked' | 'suspended';
  maxTerminals: number;
  expiresAt: string;
  boundDeviceId: string | null;
  redeemedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface BridgeStore {
  robots: Record<string, RobotBridgeRecord>;
}

interface LicenceStore {
  licences: Record<string, ServerLicenceRecord>;
}

function loadJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
    }
  } catch {
    // Fallback
  }
  return fallback;
}

function saveJsonFile(filePath: string, data: unknown) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

const bridgeStore = loadJsonFile<BridgeStore>(BRIDGE_STATE_FILE, { robots: {} });
const licenceStore = loadJsonFile<LicenceStore>(LICENCES_STATE_FILE, { licences: {} });
let masterStrategy = loadJsonFile<RobotBridgeRecord['strategyConfig']>(MASTER_STRATEGY_FILE, {
  strategyMode: 'hybrid',
  riskProfile: 'moderate',
  riskPercent: 1.5,
  fixedLotSize: 0.05,
  useAutoLot: true,
  maxPositions: 3,
  stopLossPips: 25,
  takeProfitPips: 45,
  dailyLossLimitPercent: 4.0,
  instruments: ['EURUSD', 'GBPUSD', 'XAUUSD', 'USDJPY'],
  enableBreakeven: true,
  enableTrailingStop: true,
  maxSpreadPips: 3.5,
  useSessionFilter: true,
  sessionStartHourUtc: 7,
  sessionEndHourUtc: 20,
});

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function constantTimeHashMatch(rawToken: string, expectedHash: string): boolean {
  const computed = Buffer.from(sha256Hex(rawToken), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

function normalizeLicenceKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function generateFormattedLicenceKey(): { plaintextKey: string; normalized: string; keyPrefix: string } {
  const bytes = crypto.randomBytes(16);
  let chars = '';
  for (let i = 0; i < 16; i += 1) {
    chars += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
  }
  const seg1 = chars.slice(0, 4);
  const seg2 = chars.slice(4, 8);
  const seg3 = chars.slice(8, 12);
  const seg4 = chars.slice(12, 16);
  const plaintextKey = `DOPE-${seg1}-${seg2}-${seg3}-${seg4}`;
  return {
    plaintextKey,
    normalized: `DOPE${chars}`,
    keyPrefix: `DOPE-${seg1}-••••-••••-${seg4}`,
  };
}

function hashLicenceKey(normalizedKey: string, saltHex: string): string {
  return crypto.scryptSync(normalizedKey, saltHex, 32).toString('hex');
}

function verifyHashedKey(normalizedKey: string, saltHex: string, expectedHashHex: string): boolean {
  if (!saltHex || !expectedHashHex) return false;
  try {
    const derived = Buffer.from(hashLicenceKey(normalizedKey, saltHex), 'hex');
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function isExpiredDate(expiresAt: string): boolean {
  if (!expiresAt || expiresAt === 'LIFETIME' || expiresAt === 'PERMANENT_LIFETIME') return false;
  const parsed = Date.parse(expiresAt);
  return Number.isFinite(parsed) && Date.now() > parsed;
}

function isRobotLive(lastHeartbeatAt: string | null): boolean {
  if (!lastHeartbeatAt) return false;
  const elapsedMs = Date.now() - Date.parse(lastHeartbeatAt);
  return Number.isFinite(elapsedMs) && elapsedMs >= 0 && elapsedMs <= 45_000;
}

interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  isOwner: boolean;
}

interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

async function requireFirebaseUser(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Invalid Bearer token' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase();
    const emailVerified = Boolean(decoded.email_verified);
    req.user = {
      uid: decoded.uid,
      email,
      emailVerified,
      isOwner: emailVerified && email === OWNER_EMAIL,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Expired or invalid Firebase ID token' });
  }
}

function findRobotByEaKey(req: Request): RobotBridgeRecord | null {
  const headerKey =
    (typeof req.headers['x-dope-ea-key'] === 'string' && req.headers['x-dope-ea-key'].trim()) ||
    (typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')
      ? req.headers.authorization.slice('Bearer '.length).trim()
      : '');
  if (!headerKey || !headerKey.startsWith('dope_ea_')) {
    return null;
  }
  for (const record of Object.values(bridgeStore.robots)) {
    if (constantTimeHashMatch(headerKey, record.tokenHash)) {
      return record;
    }
  }
  return null;
}

function resolveStrategyConfigDefaults(
  cfg: Record<string, unknown> = {},
  existing?: RobotBridgeRecord['strategyConfig'],
  fallbackSymbolFormat = 'standard',
  fallbackSymbolAffix = ''
): RobotBridgeRecord['strategyConfig'] {
  const base = existing || masterStrategy;
  return {
    strategyMode:
      cfg.strategyMode === 'scalping' || cfg.strategyMode === 'trend' || cfg.strategyMode === 'hybrid'
        ? cfg.strategyMode
        : base.strategyMode || 'hybrid',
    riskProfile:
      cfg.riskProfile === 'conservative'
        ? 'conservative'
        : cfg.riskProfile === 'moderate'
        ? 'moderate'
        : base.riskProfile || 'moderate',
    riskPercent:
      typeof cfg.riskPercent === 'number' && Number.isFinite(cfg.riskPercent)
        ? Math.min(10, Math.max(0.1, cfg.riskPercent))
        : base.riskPercent ?? 1.5,
    fixedLotSize:
      typeof cfg.fixedLotSize === 'number' && Number.isFinite(cfg.fixedLotSize)
        ? Math.min(50, Math.max(0.01, cfg.fixedLotSize))
        : base.fixedLotSize ?? 0.05,
    useAutoLot: typeof cfg.useAutoLot === 'boolean' ? cfg.useAutoLot : base.useAutoLot ?? true,
    maxPositions:
      typeof cfg.maxPositions === 'number' && Number.isFinite(cfg.maxPositions)
        ? Math.min(20, Math.max(1, Math.round(cfg.maxPositions)))
        : base.maxPositions ?? 3,
    stopLossPips:
      typeof cfg.stopLossPips === 'number' && Number.isFinite(cfg.stopLossPips)
        ? Math.min(500, Math.max(5, Math.round(cfg.stopLossPips)))
        : base.stopLossPips ?? 25,
    takeProfitPips:
      typeof cfg.takeProfitPips === 'number' && Number.isFinite(cfg.takeProfitPips)
        ? Math.min(1000, Math.max(5, Math.round(cfg.takeProfitPips)))
        : base.takeProfitPips ?? 45,
    dailyLossLimitPercent:
      typeof cfg.dailyLossLimitPercent === 'number' && Number.isFinite(cfg.dailyLossLimitPercent)
        ? Math.min(25, Math.max(0.5, cfg.dailyLossLimitPercent))
        : base.dailyLossLimitPercent ?? 4.0,
    instruments: Array.isArray(cfg.instruments)
      ? cfg.instruments.filter((x): x is string => typeof x === 'string').slice(0, 10)
      : base.instruments || ['EURUSD', 'GBPUSD', 'XAUUSD', 'USDJPY'],
    enableBreakeven:
      typeof cfg.enableBreakeven === 'boolean' ? cfg.enableBreakeven : base.enableBreakeven ?? true,
    enableTrailingStop:
      typeof cfg.enableTrailingStop === 'boolean'
        ? cfg.enableTrailingStop
        : base.enableTrailingStop ?? true,
    maxSpreadPips:
      typeof cfg.maxSpreadPips === 'number' && Number.isFinite(cfg.maxSpreadPips)
        ? Math.min(25, Math.max(0.5, cfg.maxSpreadPips))
        : base.maxSpreadPips ?? 3.5,
    useSessionFilter:
      typeof cfg.useSessionFilter === 'boolean' ? cfg.useSessionFilter : base.useSessionFilter ?? true,
    sessionStartHourUtc:
      typeof cfg.sessionStartHourUtc === 'number' && Number.isFinite(cfg.sessionStartHourUtc)
        ? Math.min(23, Math.max(0, Math.round(cfg.sessionStartHourUtc)))
        : base.sessionStartHourUtc ?? 7,
    sessionEndHourUtc:
      typeof cfg.sessionEndHourUtc === 'number' && Number.isFinite(cfg.sessionEndHourUtc)
        ? Math.min(23, Math.max(0, Math.round(cfg.sessionEndHourUtc)))
        : base.sessionEndHourUtc ?? 20,
    symbolFormat:
      typeof cfg.symbolFormat === 'string'
        ? cfg.symbolFormat
        : existing?.symbolFormat || fallbackSymbolFormat,
    symbolAffix:
      typeof cfg.symbolAffix === 'string'
        ? cfg.symbolAffix
        : existing?.symbolAffix ?? fallbackSymbolAffix,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'dope-cloud-trading-api', timestamp: new Date().toISOString() });
  });

  // --- OWNER PERMANENT LICENCE & CUSTOMER LICENCE GENERATOR ---
  app.post('/api/owner/licences/ensure-owner', requireFirebaseUser, (req: AuthenticatedRequest, res: Response) => {
    const caller = req.user!;
    if (!caller.isOwner) {
      res.status(403).json({ error: 'Owner privilege required' });
      return;
    }
    const licenceId = `lic_owner_${caller.uid}`;
    const existing = licenceStore.licences[licenceId];
    if (existing) {
      res.json({ licence: existing, newlyCreated: false });
      return;
    }

    const { plaintextKey, normalized, keyPrefix } = generateFormattedLicenceKey();
    const keySalt = crypto.randomBytes(16).toString('hex');
    const keyHash = hashLicenceKey(normalized, keySalt);
    const nowIso = new Date().toISOString();

    const record: ServerLicenceRecord = {
      licenceId,
      userId: caller.uid,
      planId: 'owner-permanent-lifetime',
      planName: 'Owner Permanent Lifetime Licence',
      billingType: 'lifetime',
      licenceType: 'owner_admin',
      adminPrivileges: true,
      keyHash,
      keySalt,
      keyPrefix: `OWNER-${keyPrefix.slice(5)}`,
      status: 'active',
      maxTerminals: 100,
      expiresAt: 'PERMANENT_LIFETIME',
      boundDeviceId: 'OWNER_CONSOLE',
      redeemedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    licenceStore.licences[licenceId] = record;
    saveJsonFile(LICENCES_STATE_FILE, licenceStore);
    res.status(201).json({ plaintextKey, licence: record, newlyCreated: true });
  });

  app.post('/api/owner/licences/rotate-owner', requireFirebaseUser, (req: AuthenticatedRequest, res: Response) => {
    const caller = req.user!;
    if (!caller.isOwner) {
      res.status(403).json({ error: 'Owner privilege required' });
      return;
    }
    const licenceId = `lic_owner_${caller.uid}`;
    const existing = licenceStore.licences[licenceId];
    const { plaintextKey, normalized, keyPrefix } = generateFormattedLicenceKey();
    const keySalt = crypto.randomBytes(16).toString('hex');
    const keyHash = hashLicenceKey(normalized, keySalt);
    const nowIso = new Date().toISOString();

    const record: ServerLicenceRecord = {
      licenceId,
      userId: caller.uid,
      planId: 'owner-permanent-lifetime',
      planName: 'Owner Permanent Lifetime Licence',
      billingType: 'lifetime',
      licenceType: 'owner_admin',
      adminPrivileges: true,
      keyHash,
      keySalt,
      keyPrefix: `OWNER-${keyPrefix.slice(5)}`,
      status: 'active',
      maxTerminals: 100,
      expiresAt: 'PERMANENT_LIFETIME',
      boundDeviceId: 'OWNER_CONSOLE',
      redeemedAt: existing?.redeemedAt || nowIso,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    licenceStore.licences[licenceId] = record;
    saveJsonFile(LICENCES_STATE_FILE, licenceStore);
    res.status(200).json({ plaintextKey, licence: record });
  });

  app.post('/api/owner/licences/generate', requireFirebaseUser, (req: AuthenticatedRequest, res: Response) => {
    const caller = req.user!;
    if (!caller.isOwner) {
      res.status(403).json({ error: 'Owner privilege required' });
      return;
    }

    const body = req.body as {
      userId?: unknown;
      planId?: unknown;
      planName?: unknown;
      billingType?: unknown;
      maxTerminals?: unknown;
      expiresAt?: unknown;
      initialStatus?: unknown;
    };

    if (
      typeof body.userId !== 'string' ||
      !/^[a-zA-Z0-9_\-]{1,128}$/.test(body.userId) ||
      (body.billingType !== 'monthly' && body.billingType !== 'lifetime')
    ) {
      res.status(400).json({ error: 'Valid customer userId and billingType (monthly | lifetime) are required.' });
      return;
    }

    const { plaintextKey, normalized, keyPrefix } = generateFormattedLicenceKey();
    const keySalt = crypto.randomBytes(16).toString('hex');
    const keyHash = hashLicenceKey(normalized, keySalt);
    const nowIso = new Date().toISOString();
    const licenceId = `lic_${body.userId}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    const expiresAt =
      body.billingType === 'lifetime'
        ? 'LIFETIME'
        : typeof body.expiresAt === 'string' && body.expiresAt.trim()
        ? body.expiresAt.trim().slice(0, 64)
        : new Date(Date.now() + 30 * 86_400_000).toISOString();

    const initialStatus = body.initialStatus === 'active' ? 'active' : 'issued';

    const record: ServerLicenceRecord = {
      licenceId,
      userId: body.userId,
      planId: typeof body.planId === 'string' ? body.planId.slice(0, 64) : `${body.billingType}-scalper`,
      planName:
        typeof body.planName === 'string' && body.planName.trim()
          ? body.planName.trim().slice(0, 80)
          : body.billingType === 'lifetime'
          ? 'DOPE CLOUD TRADING — Lifetime Software Licence'
          : 'Fixed-Term Software Licence',
      billingType: body.billingType,
      licenceType: 'customer',
      adminPrivileges: false,
      keyHash,
      keySalt,
      keyPrefix,
      status: initialStatus,
      maxTerminals:
        typeof body.maxTerminals === 'number' && body.maxTerminals >= 1 && body.maxTerminals <= 50
          ? Math.round(body.maxTerminals)
          : body.billingType === 'lifetime'
          ? 5
          : 2,
      expiresAt,
      boundDeviceId: null,
      redeemedAt: initialStatus === 'active' ? nowIso : null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    licenceStore.licences[licenceId] = record;
    saveJsonFile(LICENCES_STATE_FILE, licenceStore);

    // Return plaintextKey ONLY once to Owner in this generation response; never stored in plaintext
    res.status(201).json({
      plaintextKey,
      licence: record,
    });
  });

  app.post('/api/owner/licences/status', requireFirebaseUser, (req: AuthenticatedRequest, res: Response) => {
    const caller = req.user!;
    if (!caller.isOwner) {
      res.status(403).json({ error: 'Owner privilege required' });
      return;
    }

    const { licenceId, action, newExpiresAt } = req.body as {
      licenceId?: unknown;
      action?: unknown;
      newExpiresAt?: unknown;
    };

    if (
      typeof licenceId !== 'string' ||
      (action !== 'activate' && action !== 'suspend' && action !== 'revoke' && action !== 'renew')
    ) {
      res.status(400).json({ error: 'Valid licenceId and action (activate | suspend | revoke | renew) required.' });
      return;
    }

    const record = licenceStore.licences[licenceId];
    const nowIso = new Date().toISOString();
    if (record) {
      if (action === 'activate') record.status = 'active';
      if (action === 'suspend') record.status = 'suspended';
      if (action === 'revoke') record.status = 'revoked';
      if (action === 'renew') {
        record.status = 'active';
        record.expiresAt =
          record.billingType === 'lifetime'
            ? 'LIFETIME'
            : typeof newExpiresAt === 'string' && newExpiresAt.trim()
            ? newExpiresAt.trim().slice(0, 64)
            : new Date(Date.now() + 30 * 86_400_000).toISOString();
      }
      record.updatedAt = nowIso;
      saveJsonFile(LICENCES_STATE_FILE, licenceStore);
    }

    res.json({ ok: true, licenceId, action, updatedAt: nowIso });
  });

  // Customer enters activation key in app -> verified cryptographically on backend
  app.post('/api/licences/verify', requireFirebaseUser, (req: AuthenticatedRequest, res: Response) => {
    const caller = req.user!;
    const { activationKey, deviceId, candidateLicences } = req.body as {
      activationKey?: unknown;
      deviceId?: unknown;
      candidateLicences?: Array<{
        id: string;
        userId: string;
        planId: string;
        billingType: 'monthly' | 'lifetime';
        keyHash: string;
        keySalt: string;
        status: string;
        expiresAt?: string;
        boundDeviceId?: string;
      }>;
    };

    if (typeof activationKey !== 'string' || normalizeLicenceKey(activationKey).length < 12) {
      res.status(400).json({ error: 'Please enter a valid DOPE activation key.' });
      return;
    }
    const normalized = normalizeLicenceKey(activationKey);
    const cleanDeviceId =
      typeof deviceId === 'string' && deviceId.trim()
        ? deviceId.trim().slice(0, 128)
        : `web_${caller.uid.slice(0, 12)}`;

    // 1. Check authoritative server licence store first
    const serverMatches = Object.values(licenceStore.licences).filter((lic) =>
      verifyHashedKey(normalized, lic.keySalt, lic.keyHash)
    );

    if (serverMatches.length > 0) {
      const lic = serverMatches[0];
      if (lic.userId !== caller.uid) {
        res.status(403).json({
          error: 'This activation key is bound to a different customer account and cannot be shared or reused.',
        });
        return;
      }
      if (lic.status === 'revoked') {
        res.status(403).json({ error: 'This licence key has been permanently revoked by the owner.' });
        return;
      }
      if (lic.status === 'suspended') {
        res.status(403).json({ error: 'This licence key is currently suspended. Contact owner support.' });
        return;
      }
      if (lic.status === 'expired' || isExpiredDate(lic.expiresAt)) {
        lic.status = 'expired';
        saveJsonFile(LICENCES_STATE_FILE, licenceStore);
        res.status(403).json({ error: 'This monthly licence key has expired. Request a renewal from the owner.' });
        return;
      }
      if (lic.status === 'active' && lic.licenceType !== 'owner_admin') {
        if (lic.boundDeviceId && lic.boundDeviceId !== cleanDeviceId) {
          res.status(409).json({
            error: 'This key is already bound and activated on another session. Duplicate reuse is blocked.',
          });
          return;
        }
      }

      const nowIso = new Date().toISOString();
      lic.status = 'active';
      lic.boundDeviceId = lic.boundDeviceId || cleanDeviceId;
      lic.redeemedAt = lic.redeemedAt || nowIso;
      lic.updatedAt = nowIso;
      saveJsonFile(LICENCES_STATE_FILE, licenceStore);

      res.json({
        verified: true,
        licenceId: lic.licenceId,
        planId: lic.planId,
        planName: lic.planName,
        billingType: lic.billingType,
        expiresAt: lic.expiresAt,
        boundDeviceId: lic.boundDeviceId,
        redeemedAt: lic.redeemedAt,
      });
      return;
    }

    // 2. Fallback check against caller's own Firestore-persisted hashed licences (e.g., across container restarts)
    if (Array.isArray(candidateLicences)) {
      const fsMatch = candidateLicences.find(
        (c) =>
          c.userId === caller.uid &&
          typeof c.keySalt === 'string' &&
          typeof c.keyHash === 'string' &&
          verifyHashedKey(normalized, c.keySalt, c.keyHash)
      );

      if (fsMatch) {
        if (fsMatch.status === 'revoked' || fsMatch.status === 'suspended') {
          res.status(403).json({ error: `Licence is ${fsMatch.status} and cannot be activated.` });
          return;
        }
        if (fsMatch.status === 'expired' || (fsMatch.expiresAt && isExpiredDate(fsMatch.expiresAt))) {
          res.status(403).json({ error: 'Licence has expired.' });
          return;
        }
        if (
          fsMatch.status === 'active' &&
          fsMatch.boundDeviceId &&
          fsMatch.boundDeviceId !== 'OWNER_CONSOLE' &&
          fsMatch.boundDeviceId !== cleanDeviceId
        ) {
          res.status(409).json({ error: 'Key is already bound to another installation and cannot be reused.' });
          return;
        }

        const nowIso = new Date().toISOString();
        res.json({
          verified: true,
          licenceId: fsMatch.id,
          planId: fsMatch.planId,
          billingType: fsMatch.billingType,
          expiresAt: fsMatch.expiresAt || 'LIFETIME',
          boundDeviceId: fsMatch.boundDeviceId || cleanDeviceId,
          redeemedAt: nowIso,
        });
        return;
      }
    }

    res.status(404).json({
      error: 'Activation key not recognized for your account. Verify the key or contact DOPE CLOUD TRADING support.',
    });
  });

  // Owner Source Code Export (streams clean tar.gz excluding secrets/uploads/node_modules)
  app.get('/api/owner/export-source', requireFirebaseUser, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user?.isOwner) {
      res.status(403).json({ error: 'Owner privilege required' });
      return;
    }

    const candidates = [
      'src',
      'public',
      'server',
      'functions',
      '.github',
      'server.ts',
      'package.json',
      'tsconfig.json',
      'vite.config.ts',
      'index.html',
      'capacitor.config.ts',
      'firebase-blueprint.json',
      'firestore.rules',
      'eslint.config.mjs',
      'metadata.json',
      '.env.example',
    ].filter((item) => fs.existsSync(path.resolve(ROOT_DIR, item)));

    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', 'attachment; filename="dope-cloud-trading-source.tar.gz"');

    const child = execFile(
      'tar',
      ['-czf', '-', '--exclude=node_modules', '--exclude=dist', '--exclude=uploads', '--exclude=data', '--exclude=.env', ...candidates],
      { cwd: ROOT_DIR, maxBuffer: 64 * 1024 * 1024, encoding: 'buffer' },
      (err, stdout) => {
        if (err) {
          if (!res.headersSent) {
            res.status(500).json({ error: 'Failed to create source code archive.' });
          }
          return;
        }
        res.send(stdout);
      }
    );
    child.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Archive utility unavailable.' });
      }
    });
  });

  // Secure proof-of-payment upload (authenticated user only, validated MIME & size)
  app.post('/api/payments/proof', requireFirebaseUser, (req: AuthenticatedRequest, res: Response) => {
    const { fileName, mimeType, base64Data } = req.body as {
      fileName?: unknown;
      mimeType?: unknown;
      base64Data?: unknown;
    };
    const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
    if (
      typeof fileName !== 'string' ||
      typeof mimeType !== 'string' ||
      typeof base64Data !== 'string' ||
      !allowedMimes.has(mimeType)
    ) {
      res.status(400).json({ error: 'Only JPEG, PNG, WEBP, or PDF proofs are accepted.' });
      return;
    }

    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
      res.status(400).json({ error: 'Proof file must be between 1 byte and 4 MB.' });
      return;
    }

    const extMap: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'application/pdf': '.pdf',
    };
    const safeId = `${Date.now()}-${crypto.randomBytes(10).toString('hex')}${extMap[mimeType]}`;
    const destPath = path.resolve(UPLOADS_DIR, safeId);
    if (!destPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path' });
      return;
    }

    fs.writeFileSync(destPath, buffer);
    const sanitizedName = fileName.replace(/[^a-zA-Z0-9._\- ]/g, '_').slice(0, 120) || safeId;
    res.status(201).json({
      proofUrl: `/api/proofs/${safeId}`,
      proofFileName: sanitizedName,
      proofMimeType: mimeType,
      proofSizeBytes: buffer.length,
    });
  });

  app.get('/api/proofs/:filename', requireFirebaseUser, (req: AuthenticatedRequest, res: Response) => {
    const rawName = req.params.filename;
    if (typeof rawName !== 'string' || !/^[a-zA-Z0-9._\-]+$/.test(rawName)) {
      res.status(400).json({ error: 'Invalid file identifier' });
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, rawName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Proof file not found on this server instance' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.sendFile(resolved);
  });

  // Provision a one-time MT4/MT5 Terminal API Key (only SHA-256 hash is stored)
  app.post('/api/ea/provision-token', requireFirebaseUser, (req: AuthenticatedRequest, res: Response) => {
    const caller = req.user!;
    const body = req.body as {
      robotId?: unknown;
      licenceKey?: unknown;
      platform?: unknown;
      symbolFormat?: unknown;
      symbolAffix?: unknown;
      strategyConfig?: Record<string, unknown>;
    };

    if (
      typeof body.robotId !== 'string' ||
      !/^[a-zA-Z0-9_\-]{1,128}$/.test(body.robotId) ||
      typeof body.licenceKey !== 'string' ||
      body.licenceKey.length < 4
    ) {
      res.status(400).json({ error: 'Valid robotId and active licence are required.' });
      return;
    }

    const existing = bridgeStore.robots[body.robotId];
    if (existing && existing.userId !== caller.uid && !caller.isOwner) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const rawSecret = `dope_ea_${crypto.randomBytes(24).toString('hex')}`;
    const tokenPrefix = `${rawSecret.slice(0, 14)}••••`;
    const nowIso = new Date().toISOString();

    const cfg = body.strategyConfig || {};
    const symFormat = typeof body.symbolFormat === 'string' ? body.symbolFormat : 'standard';
    const symAffix = typeof body.symbolAffix === 'string' ? body.symbolAffix : '';
    bridgeStore.robots[body.robotId] = {
      robotId: body.robotId,
      userId: existing?.userId || caller.uid,
      tokenHash: sha256Hex(rawSecret),
      tokenPrefix,
      licenceKey: body.licenceKey.slice(0, 64),
      platform: body.platform === 'MT4' ? 'MT4' : 'MT5',
      symbolFormat: symFormat,
      symbolAffix: symAffix,
      desiredRunning: existing?.desiredRunning ?? false,
      strategyConfig: resolveStrategyConfigDefaults(cfg, existing?.strategyConfig, symFormat, symAffix),
      terminalBuild: existing?.terminalBuild || null,
      brokerServer: existing?.brokerServer || null,
      accountMasked: existing?.accountMasked || null,
      accountBalance: existing?.accountBalance ?? null,
      accountEquity: existing?.accountEquity ?? null,
      dailyProfitLoss: existing?.dailyProfitLoss ?? null,
      lastHeartbeatAt: existing?.lastHeartbeatAt || null,
      openPositions: existing?.openPositions || [],
      recentTrades: existing?.recentTrades || [],
      commands: existing?.commands || [],
      updatedAt: nowIso,
    };
    saveJsonFile(BRIDGE_STATE_FILE, bridgeStore);

    res.status(201).json({
      terminalToken: rawSecret,
      tokenPrefix,
      endpointUrl: `${req.protocol}://${req.get('host')}/api/ea`,
    });
  });

  app.post('/api/ea/sync-command', requireFirebaseUser, (req: AuthenticatedRequest, res: Response) => {
    const caller = req.user!;
    const { robotId, command, desiredRunning, strategyConfig } = req.body as {
      robotId?: unknown;
      command?: unknown;
      desiredRunning?: unknown;
      strategyConfig?: Record<string, unknown>;
    };
    if (typeof robotId !== 'string' || !bridgeStore.robots[robotId]) {
      res.status(404).json({ error: 'Terminal token must be provisioned before sending commands.' });
      return;
    }
    const record = bridgeStore.robots[robotId];
    if (record.userId !== caller.uid && !caller.isOwner) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    if (typeof desiredRunning === 'boolean') {
      record.desiredRunning = desiredRunning;
    }
    if (strategyConfig && typeof strategyConfig === 'object') {
      record.strategyConfig = resolveStrategyConfigDefaults(
        strategyConfig,
        record.strategyConfig,
        record.symbolFormat,
        record.symbolAffix
      );
    }
    if (
      command === 'START' ||
      command === 'STOP' ||
      command === 'SYNC_CONFIG' ||
      command === 'CLOSE_ALL'
    ) {
      record.commands.unshift({
        id: `cmd_${crypto.randomBytes(6).toString('hex')}`,
        command,
        status: 'queued',
        createdAt: new Date().toISOString(),
      });
      record.commands = record.commands.slice(0, 25);
    }
    record.updatedAt = new Date().toISOString();
    saveJsonFile(BRIDGE_STATE_FILE, bridgeStore);

    res.json({
      ok: true,
      connected: isRobotLive(record.lastHeartbeatAt),
      desiredRunning: record.desiredRunning,
      queuedCommands: record.commands.filter((c) => c.status === 'queued').length,
    });
  });

  app.get('/api/ea/telemetry/:robotId', requireFirebaseUser, (req: AuthenticatedRequest, res: Response) => {
    const caller = req.user!;
    const robotId = req.params.robotId;
    if (typeof robotId !== 'string') {
      res.status(400).json({ error: 'Invalid robotId' });
      return;
    }
    const record = bridgeStore.robots[robotId];
    if (!record) {
      res.json({
        provisioned: false,
        connected: false,
        status: 'offline',
        lastHeartbeatAt: null,
        terminalBuild: null,
        brokerServer: null,
        accountMasked: null,
        accountBalance: null,
        accountEquity: null,
        dailyProfitLoss: null,
        openPositions: [],
        recentTrades: [],
        commands: [],
      });
      return;
    }
    if (record.userId !== caller.uid && !caller.isOwner) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const connected = isRobotLive(record.lastHeartbeatAt);
    res.json({
      provisioned: true,
      connected,
      status: connected ? (record.desiredRunning ? 'online' : 'paused') : record.lastHeartbeatAt ? 'offline' : 'awaiting_terminal',
      tokenPrefix: record.tokenPrefix,
      lastHeartbeatAt: record.lastHeartbeatAt,
      terminalBuild: record.terminalBuild,
      brokerServer: record.brokerServer,
      accountMasked: record.accountMasked,
      accountBalance: record.accountBalance,
      accountEquity: record.accountEquity,
      dailyProfitLoss: record.dailyProfitLoss,
      openPositions: record.openPositions,
      recentTrades: record.recentTrades,
      commands: record.commands,
      strategyConfig: record.strategyConfig,
    });
  });

  app.get('/api/ea/master-strategy', requireFirebaseUser, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ masterStrategy });
  });

  app.post('/api/owner/master-strategy', requireFirebaseUser, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user?.isOwner) {
      res.status(403).json({ error: 'Owner privilege required' });
      return;
    }
    const body = req.body as {
      strategyConfig?: Record<string, unknown>;
      applyToAll?: unknown;
    };
    const nextCfg = resolveStrategyConfigDefaults(body.strategyConfig || {}, masterStrategy, 'standard', '');
    masterStrategy = nextCfg;
    saveJsonFile(MASTER_STRATEGY_FILE, masterStrategy);

    let updatedRobots = 0;
    if (body.applyToAll === true) {
      const nowIso = new Date().toISOString();
      for (const record of Object.values(bridgeStore.robots)) {
        record.strategyConfig = {
          ...nextCfg,
          symbolFormat: record.symbolFormat || 'standard',
          symbolAffix: record.symbolAffix || '',
        };
        record.commands.unshift({
          id: `cmd_${crypto.randomBytes(6).toString('hex')}`,
          command: 'SYNC_CONFIG',
          status: 'queued',
          createdAt: nowIso,
        });
        record.commands = record.commands.slice(0, 25);
        record.updatedAt = nowIso;
        updatedRobots += 1;
      }
      saveJsonFile(BRIDGE_STATE_FILE, bridgeStore);
    }

    res.json({
      ok: true,
      masterStrategy,
      updatedRobots,
    });
  });

  app.get('/api/ea/owner-summary', requireFirebaseUser, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user?.isOwner) {
      res.status(403).json({ error: 'Owner privilege required' });
      return;
    }
    const terminals = Object.values(bridgeStore.robots).map((r) => ({
      robotId: r.robotId,
      userId: r.userId,
      platform: r.platform,
      tokenPrefix: r.tokenPrefix,
      connected: isRobotLive(r.lastHeartbeatAt),
      desiredRunning: r.desiredRunning,
      lastHeartbeatAt: r.lastHeartbeatAt,
      terminalBuild: r.terminalBuild,
      brokerServer: r.brokerServer,
      accountMasked: r.accountMasked,
      accountBalance: r.accountBalance,
      accountEquity: r.accountEquity,
      dailyProfitLoss: r.dailyProfitLoss,
      openPositionsCount: r.openPositions.length,
    }));
    res.json({
      totalProvisioned: terminals.length,
      liveConnected: terminals.filter((t) => t.connected).length,
      terminals,
    });
  });

  const sendUnifiedEaFile = (req: Request, res: Response, forcedExt?: 'mq5' | 'mq4') => {
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const protocol = forwardedProto || req.protocol || 'https';
    const baseUrl = `${protocol}://${req.get('host')}`;
    const plat: 'mq5' | 'mq4' =
      forcedExt || (String(req.query.platform || '').toUpperCase() === 'MT4' ? 'mq4' : 'mq5');
    const source = buildUnifiedDopeEaTemplate(baseUrl, plat);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `attachment; filename="DopeForeverScalperEA.${plat}"`);
    res.send(source);
  };

  app.get('/download/DopeForeverScalperEA.mq5', (req: Request, res: Response) => {
    sendUnifiedEaFile(req, res, 'mq5');
  });

  app.get('/download/DopeForeverScalperEA.mq4', (req: Request, res: Response) => {
    sendUnifiedEaFile(req, res, 'mq4');
  });

  app.get('/api/ea/download-ea', (req: Request, res: Response) => {
    sendUnifiedEaFile(req, res);
  });

  app.get('/api/ea/download-ea-mt4', (req: Request, res: Response) => {
    sendUnifiedEaFile(req, res, 'mq4');
  });

  // --- Windows MT4 / MT5 EA Authenticated Endpoints ---
  app.post('/api/ea/heartbeat', (req: Request, res: Response) => {
    const record = findRobotByEaKey(req);
    if (!record) {
      res.status(401).json({ error: 'Invalid or missing X-Dope-EA-Key' });
      return;
    }
    const body = req.body as {
      platform?: unknown;
      terminalBuild?: unknown;
      brokerServer?: unknown;
      accountMasked?: unknown;
      balance?: unknown;
      equity?: unknown;
      dailyPnl?: unknown;
      openPositions?: unknown;
      closedTrades?: unknown;
    };

    const nowIso = new Date().toISOString();
    record.lastHeartbeatAt = nowIso;
    record.updatedAt = nowIso;
    if (body.platform === 'MT4' || body.platform === 'MT5') record.platform = body.platform;
    if (typeof body.terminalBuild === 'string') record.terminalBuild = body.terminalBuild.slice(0, 40);
    if (typeof body.brokerServer === 'string') record.brokerServer = body.brokerServer.slice(0, 100);
    if (typeof body.accountMasked === 'string') record.accountMasked = body.accountMasked.slice(0, 24);
    if (typeof body.balance === 'number' && Number.isFinite(body.balance)) record.accountBalance = body.balance;
    if (typeof body.equity === 'number' && Number.isFinite(body.equity)) record.accountEquity = body.equity;
    if (typeof body.dailyPnl === 'number' && Number.isFinite(body.dailyPnl)) record.dailyProfitLoss = body.dailyPnl;
    if (Array.isArray(body.openPositions)) {
      record.openPositions = body.openPositions.slice(0, 50) as EaPosition[];
    }
    if (Array.isArray(body.closedTrades)) {
      record.recentTrades = body.closedTrades.slice(0, 100) as EaClosedTrade[];
    }
    saveJsonFile(BRIDGE_STATE_FILE, bridgeStore);

    res.json({
      ok: true,
      serverTime: nowIso,
      desiredRunning: record.desiredRunning,
      strategyConfig: record.strategyConfig,
      pendingCommands: record.commands.filter((c) => c.status === 'queued'),
    });
  });

  app.get('/api/ea/commands', (req: Request, res: Response) => {
    const record = findRobotByEaKey(req);
    if (!record) {
      res.status(401).json({ error: 'Invalid or missing X-Dope-EA-Key' });
      return;
    }
    res.json({
      desiredRunning: record.desiredRunning,
      strategyConfig: record.strategyConfig,
      pendingCommands: record.commands.filter((c) => c.status === 'queued'),
    });
  });

  app.post('/api/ea/command-ack', (req: Request, res: Response) => {
    const record = findRobotByEaKey(req);
    if (!record) {
      res.status(401).json({ error: 'Invalid or missing X-Dope-EA-Key' });
      return;
    }
    const { commandId, note } = req.body as { commandId?: unknown; note?: unknown };
    if (typeof commandId !== 'string') {
      res.status(400).json({ error: 'commandId required' });
      return;
    }
    const target = record.commands.find((c) => c.id === commandId);
    if (target) {
      target.status = 'acknowledged';
      target.acknowledgedAt = new Date().toISOString();
      if (typeof note === 'string') target.note = note.slice(0, 160);
      saveJsonFile(BRIDGE_STATE_FILE, bridgeStore);
    }
    res.json({ ok: true });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DOPE CLOUD TRADING server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
