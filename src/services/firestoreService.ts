import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType, OWNER_EMAIL } from '../firebase';
import type {
  AccountType,
  ApprovalStatus,
  BillingType,
  LicenceRecord,
  LicenceStatus,
  PaymentStatus,
  Plan,
  RiskProfile,
  RobotConnectionState,
  RobotInstance,
  StrategyMode,
  SymbolFormat,
  SystemSettings,
  TradingPlatform,
  UserProfile,
  VpsStatus,
} from '../types/trading';

function generatePaymentReference(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const suffix = (clean.slice(0, 6) || 'USER01').padEnd(6, 'X');
  return `DOPE-${suffix}`;
}

export function getOrCreateDeviceBindingId(): string {
  const storageKey = 'dope_device_binding_id';
  try {
    const existing = localStorage.getItem(storageKey);
    if (existing && existing.length >= 8) return existing.slice(0, 128);
    const created = `dev_${crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now()}`;
    localStorage.setItem(storageKey, created);
    return created.slice(0, 128);
  } catch {
    return `dev_session_${Date.now()}`;
  }
}

export async function ensureUserProfile(
  firebaseUser: User,
  overrides?: { fullName?: string; phone?: string }
): Promise<UserProfile> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  try {
    const snap = await getDoc(userRef);
    const email = (firebaseUser.email || '').trim().toLowerCase().slice(0, 180);
    const isBootstrappedOwner = Boolean(firebaseUser.emailVerified && email === OWNER_EMAIL);

    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      if (isBootstrappedOwner) {
        await ensureOwnerDefaults(firebaseUser.uid);
      }
      return existing;
    }

    const fullName = (
      overrides?.fullName ||
      firebaseUser.displayName ||
      email.split('@')[0] ||
      'Trader'
    )
      .trim()
      .slice(0, 120);

    const payload: Record<string, unknown> = {
      uid: firebaseUser.uid,
      email,
      fullName,
      role: isBootstrappedOwner ? 'owner' : 'customer',
      approvalStatus: isBootstrappedOwner ? 'approved' : 'pending',
      paymentReference: generatePaymentReference(firebaseUser.uid),
      activationNotified: isBootstrappedOwner,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (overrides?.phone?.trim()) {
      payload.phone = overrides.phone.trim().slice(0, 32);
    }
    if (isBootstrappedOwner) {
      payload.activationMessage = 'Owner Permanent Lifetime Licence active with full administrator privileges.';
    }

    await setDoc(userRef, payload);

    if (isBootstrappedOwner) {
      await ensureOwnerDefaults(firebaseUser.uid);
    }

    const created = await getDoc(userRef);
    return created.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}`);
  }
}

export async function ensureOwnerDefaults(ownerUid: string): Promise<void> {
  try {
    const adminRef = doc(db, 'admins', ownerUid);
    const adminSnap = await getDoc(adminRef);
    if (!adminSnap.exists()) {
      await setDoc(adminRef, {
        uid: ownerUid,
        email: OWNER_EMAIL,
        createdAt: serverTimestamp(),
      });
    }

    // Ensure permanent lifetime owner licence exists in Firestore & backend store
    const ownerLicenceId = `lic_owner_${ownerUid}`;
    const ownerLicenceRef = doc(db, 'licences', ownerLicenceId);
    const ownerLicenceSnap = await getDoc(ownerLicenceRef);
    if (!ownerLicenceSnap.exists()) {
      const idToken = await auth.currentUser?.getIdToken();
      let keyHash = 'owner_permanent_hash_00000000000000000000000000000000';
      let keySalt = 'owner_permanent_salt';
      let keyPrefix = 'OWNER-PERM-LIFETIME';
      if (idToken) {
        try {
          const res = await fetch('/api/owner/licences/ensure-owner', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
          });
          if (res.ok) {
            const data = (await res.json()) as {
              licence?: { keyHash: string; keySalt: string; keyPrefix: string };
            };
            if (data.licence) {
              keyHash = data.licence.keyHash;
              keySalt = data.licence.keySalt;
              keyPrefix = data.licence.keyPrefix;
            }
          }
        } catch {
          // Non-fatal fallback
        }
      }

      await setDoc(ownerLicenceRef, {
        userId: ownerUid,
        customerEmail: OWNER_EMAIL,
        customerName: 'Platform Owner',
        planId: 'owner-permanent-lifetime',
        planName: 'Owner Permanent Lifetime Licence',
        billingType: 'lifetime',
        licenceType: 'owner_admin',
        adminPrivileges: true,
        keyHash,
        keySalt,
        keyPrefix,
        status: 'active',
        maxTerminals: 100,
        boundDeviceId: 'OWNER_CONSOLE',
        expiresAt: 'PERMANENT_LIFETIME',
        redeemedAt: new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'users', ownerUid), {
        licenceId: ownerLicenceId,
        activePlanId: 'owner-permanent-lifetime',
        updatedAt: serverTimestamp(),
      });
    }

    // Deactivate legacy monthly recurring plan if previously seeded
    const monthlyRef = doc(db, 'plans', 'monthly-scalper');
    const monthlySnap = await getDoc(monthlyRef);
    if (monthlySnap.exists() && monthlySnap.data()?.isActive) {
      await updateDoc(monthlyRef, {
        isActive: false,
        updatedAt: serverTimestamp(),
      });
    }

    // Seed or migrate once-off lifetime licence plan to R250 default (preserves future owner edits)
    const lifetimeRef = doc(db, 'plans', 'lifetime-scalper');
    const lifetimeSnap = await getDoc(lifetimeRef);
    const existingLifetime = lifetimeSnap.exists() ? (lifetimeSnap.data() as Partial<Plan>) : null;
    const isLegacyDefaultSeed =
      existingLifetime &&
      existingLifetime.price === 4999 &&
      existingLifetime.name === 'Lifetime Founder Licence';

    if (!lifetimeSnap.exists() || isLegacyDefaultSeed) {
      await setDoc(lifetimeRef, {
        id: 'lifetime-scalper',
        name: 'DOPE CLOUD TRADING — Lifetime Software Licence',
        tagline: 'Once-off lifetime software access with zero recurring fees. VPS hosting is separate.',
        billingType: 'lifetime',
        price: 250,
        currency: 'ZAR',
        durationDays: 0,
        maxBrokerAccounts: 5,
        benefits: [
          'Permanent software access',
          'Free software updates',
          'One customer account per licence',
          'Non-transferable activation',
          'Owner approval and payment verification',
        ],
        isActive: true,
        updatedAt: serverTimestamp(),
      });
    }

    const bankRef = doc(db, 'system_settings', 'bank_config');
    const bankSnap = await getDoc(bankRef);
    const existingBank = bankSnap.exists() ? (bankSnap.data() as Partial<SystemSettings>) : null;
    const isLegacyBankPlaceholder =
      existingBank &&
      (existingBank.accountNumber === '0000000000' ||
        (existingBank.bankName || '').includes('(Configure') ||
        (existingBank.accountNumber === '10283913019' &&
          existingBank.accountType === 'Business Cheque'));

    if (!bankSnap.exists() || isLegacyBankPlaceholder) {
      await setDoc(bankRef, {
        bankName: 'Standard Bank',
        accountHolder: 'DOPE CLOUD TRADING',
        accountNumber: '10283913019',
        branchCode: '051001',
        accountType: 'Savings',
        swiftCode: 'SBZAZAJJ',
        whatsappNumber: '0837569370',
        supportEmail: OWNER_EMAIL,
        maintenanceMode: false,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'owner_defaults');
  }
}

export async function ownerIssueOwnerLicenceKey(ownerProfile: UserProfile): Promise<{
  plaintextKey: string;
  keyPrefix: string;
  licenceId: string;
}> {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) throw new Error('Owner session expired. Please sign in again.');

  const res = await fetch('/api/owner/licences/rotate-owner', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
  });

  const data = (await res.json()) as {
    plaintextKey?: string;
    licence?: {
      licenceId: string;
      keyHash: string;
      keySalt: string;
      keyPrefix: string;
    };
    error?: string;
  };

  if (!res.ok || !data.plaintextKey || !data.licence) {
    throw new Error(data.error || 'Failed to issue permanent owner licence key.');
  }

  const ownerLicenceId = `lic_owner_${ownerProfile.uid}`;
  const ownerLicenceRef = doc(db, 'licences', ownerLicenceId);

  try {
    const existingSnap = await getDoc(ownerLicenceRef);
    if (existingSnap.exists()) {
      await updateDoc(ownerLicenceRef, {
        keyHash: data.licence.keyHash,
        keySalt: data.licence.keySalt,
        keyPrefix: data.licence.keyPrefix,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ownerLicenceRef, {
        userId: ownerProfile.uid,
        customerEmail: OWNER_EMAIL,
        customerName: ownerProfile.fullName || 'Platform Owner',
        planId: 'owner-permanent-lifetime',
        planName: 'Owner Permanent Lifetime Licence',
        billingType: 'lifetime',
        licenceType: 'owner_admin',
        adminPrivileges: true,
        keyHash: data.licence.keyHash,
        keySalt: data.licence.keySalt,
        keyPrefix: data.licence.keyPrefix,
        status: 'active',
        maxTerminals: 100,
        boundDeviceId: 'OWNER_CONSOLE',
        expiresAt: 'PERMANENT_LIFETIME',
        redeemedAt: new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await updateDoc(doc(db, 'users', ownerProfile.uid), {
      licenceId: ownerLicenceId,
      activePlanId: 'owner-permanent-lifetime',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `licences/${ownerLicenceId}`);
  }

  return {
    plaintextKey: data.plaintextKey,
    keyPrefix: data.licence.keyPrefix,
    licenceId: ownerLicenceId,
  };
}

export async function acknowledgeActivationNotice(uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      activationNotified: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function submitPaymentProof(params: {
  user: UserProfile;
  plan: Plan;
  proofUrl: string;
  proofFileName: string;
  proofMimeType: string;
  proofSizeBytes: number;
}): Promise<string> {
  try {
    const docRef = await addDoc(collection(db, 'payments'), {
      userId: params.user.uid,
      userEmail: params.user.email.slice(0, 180),
      userName: params.user.fullName.slice(0, 120),
      planId: params.plan.id,
      planName: params.plan.name.slice(0, 80),
      billingType: params.plan.billingType,
      amount: Number(params.plan.price),
      currency: params.plan.currency.slice(0, 6),
      paymentReference: params.user.paymentReference.slice(0, 32),
      proofFileName: params.proofFileName.slice(0, 160),
      proofUrl: params.proofUrl.slice(0, 280),
      proofMimeType: params.proofMimeType.slice(0, 64),
      proofSizeBytes: Number(params.proofSizeBytes),
      status: 'pending' as PaymentStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'users', params.user.uid), {
      activePlanId: params.plan.id,
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'payments');
  }
}

export async function customerVerifyAndActivateKey(params: {
  userId: string;
  activationKey: string;
  candidateLicences: LicenceRecord[];
}): Promise<{ licenceId: string; planName: string; expiresAt: string }> {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) {
    throw new Error('Authentication session expired. Please sign in again.');
  }
  const deviceId = getOrCreateDeviceBindingId();

  const res = await fetch('/api/licences/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      activationKey: params.activationKey,
      deviceId,
      candidateLicences: params.candidateLicences.map((l) => ({
        id: l.id,
        userId: l.userId,
        planId: l.planId,
        billingType: l.billingType,
        keyHash: l.keyHash,
        keySalt: l.keySalt,
        status: l.status,
        expiresAt: l.expiresAt,
        boundDeviceId: l.boundDeviceId,
      })),
    }),
  });

  const result = (await res.json()) as {
    verified?: boolean;
    licenceId?: string;
    planId?: string;
    planName?: string;
    expiresAt?: string;
    boundDeviceId?: string;
    redeemedAt?: string;
    error?: string;
  };

  if (!res.ok || !result.verified || !result.licenceId) {
    throw new Error(result.error || 'Licence key verification failed.');
  }

  const matchedFirestoreLic = params.candidateLicences.find((l) => l.id === result.licenceId);
  try {
    if (matchedFirestoreLic && matchedFirestoreLic.status === 'issued') {
      await updateDoc(doc(db, 'licences', matchedFirestoreLic.id), {
        status: 'active',
        boundDeviceId: result.boundDeviceId || deviceId,
        redeemedAt: result.redeemedAt || new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
    }

    await updateDoc(doc(db, 'users', params.userId), {
      approvalStatus: 'approved',
      licenceId: result.licenceId,
      activePlanId: result.planId || matchedFirestoreLic?.planId || 'lifetime-scalper',
      activationNotified: true,
      activationMessage: `Activation key verified. Your ${result.planName || matchedFirestoreLic?.planName || 'DOPE EA'} licence is active.`,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `licences/${result.licenceId}`);
  }

  return {
    licenceId: result.licenceId,
    planName: result.planName || matchedFirestoreLic?.planName || 'DOPE EA Licence',
    expiresAt: result.expiresAt || matchedFirestoreLic?.expiresAt || 'LIFETIME',
  };
}

export async function saveBrokerAccount(params: {
  userId: string;
  existingId?: string;
  brokerName: string;
  serverName: string;
  platform: TradingPlatform;
  accountNumberInput: string;
  accountType: AccountType;
  symbolFormat: SymbolFormat;
  symbolAffix: string;
}): Promise<string> {
  const digitsOnly = params.accountNumberInput.replace(/\s+/g, '');
  const tail = digitsOnly.slice(-4);
  const masked = digitsOnly.startsWith('****')
    ? digitsOnly.slice(0, 24)
    : `****${tail || '0000'}`;

  const payload = {
    userId: params.userId,
    brokerName: params.brokerName.trim().slice(0, 80),
    serverName: params.serverName.trim().slice(0, 100),
    platform: params.platform,
    accountNumberMasked: masked,
    accountType: params.accountType,
    symbolFormat: params.symbolFormat,
    symbolAffix: params.symbolAffix.trim().slice(0, 12),
    verificationStatus: 'awaiting_terminal' as const,
    updatedAt: serverTimestamp(),
  };

  try {
    if (params.existingId) {
      await updateDoc(doc(db, 'broker_accounts', params.existingId), payload);
      return params.existingId;
    }
    const ref = await addDoc(collection(db, 'broker_accounts'), {
      ...payload,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'broker_accounts');
  }
}

export async function deleteBrokerAccount(accountId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'broker_accounts', accountId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `broker_accounts/${accountId}`);
  }
}

export async function saveVpsNode(params: {
  userId: string;
  existingId?: string;
  label: string;
  provider: string;
  region: string;
  osVersion: string;
  hostInput: string;
  linkedRobotId?: string;
  autoLoginConfigured: boolean;
  webRequestAllowlisted: boolean;
  status: VpsStatus;
}): Promise<string> {
  const rawHost = params.hostInput.trim();
  const parts = rawHost.split('.');
  const hostMasked =
    !rawHost || rawHost.length < 3
      ? 'Cloud / Windows Host'
      : parts.length === 4
      ? `${parts[0]}.•••.•••.${parts[3]}`
      : rawHost.length > 10 && !rawHost.includes(' ')
      ? `${rawHost.slice(0, 3)}••••${rawHost.slice(-3)}`
      : rawHost;

  const payload: Record<string, unknown> = {
    userId: params.userId,
    label: params.label.trim().slice(0, 80),
    provider: params.provider.trim().slice(0, 60),
    region: params.region.trim().slice(0, 60),
    osVersion: params.osVersion.trim().slice(0, 60),
    hostMasked: hostMasked.slice(0, 48),
    autoLoginConfigured: Boolean(params.autoLoginConfigured),
    webRequestAllowlisted: Boolean(params.webRequestAllowlisted),
    status: params.status,
    updatedAt: serverTimestamp(),
  };

  if (params.linkedRobotId) {
    payload.linkedRobotId = params.linkedRobotId.slice(0, 128);
  }

  try {
    if (params.existingId) {
      await updateDoc(doc(db, 'vps_nodes', params.existingId), payload);
      return params.existingId;
    }
    const ref = await addDoc(collection(db, 'vps_nodes'), {
      ...payload,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'vps_nodes');
  }
}

export async function deleteVpsNode(vpsId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'vps_nodes', vpsId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `vps_nodes/${vpsId}`);
  }
}

export async function upsertRobotInstance(params: {
  userId: string;
  existingId?: string;
  brokerAccountId: string;
  platform: TradingPlatform;
  desiredRunning: boolean;
  connectionState: RobotConnectionState;
  strategyMode: StrategyMode;
  riskProfile: RiskProfile;
  riskPercent: number;
  fixedLotSize: number;
  useAutoLot: boolean;
  maxPositions: number;
  stopLossPips: number;
  takeProfitPips: number;
  dailyLossLimitPercent: number;
  instruments: string[];
  tokenPrefix?: string;
}): Promise<string> {
  const cleanInstruments = params.instruments
    .map((s) => s.trim().toUpperCase().slice(0, 16))
    .filter(Boolean)
    .slice(0, 10);

  const safePayload: Record<string, unknown> = {
    userId: params.userId,
    brokerAccountId: params.brokerAccountId,
    robotName: 'DOPE FOREVER SCALPER EA',
    platform: params.platform,
    connectionState: params.connectionState,
    desiredRunning: params.desiredRunning,
    strategyMode: params.strategyMode,
    riskProfile: params.riskProfile,
    riskPercent: Math.min(10, Math.max(0.1, Number(params.riskPercent))),
    fixedLotSize: Math.min(50, Math.max(0.01, Number(params.fixedLotSize))),
    useAutoLot: Boolean(params.useAutoLot),
    maxPositions: Math.min(20, Math.max(1, Math.round(params.maxPositions))),
    stopLossPips: Math.min(500, Math.max(5, Math.round(params.stopLossPips))),
    takeProfitPips: Math.min(1000, Math.max(5, Math.round(params.takeProfitPips))),
    dailyLossLimitPercent: Math.min(25, Math.max(0.5, Number(params.dailyLossLimitPercent))),
    instruments: cleanInstruments.length ? cleanInstruments : ['EURUSD', 'XAUUSD'],
    updatedAt: serverTimestamp(),
  };

  if (params.tokenPrefix) {
    safePayload.tokenPrefix = params.tokenPrefix.slice(0, 24);
  }

  try {
    if (params.existingId) {
      await updateDoc(doc(db, 'robot_instances', params.existingId), safePayload);
      return params.existingId;
    }
    const created = await addDoc(collection(db, 'robot_instances'), {
      ...safePayload,
      createdAt: serverTimestamp(),
    });
    return created.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'robot_instances');
  }
}

export async function deleteRobotInstance(robotId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'robot_instances', robotId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `robot_instances/${robotId}`);
  }
}

export async function queueRobotCommand(params: {
  userId: string;
  robotId: string;
  command: 'START' | 'STOP' | 'SYNC_CONFIG' | 'CLOSE_ALL';
}): Promise<void> {
  try {
    await addDoc(collection(db, 'robot_commands'), {
      userId: params.userId,
      robotId: params.robotId,
      command: params.command,
      status: 'queued',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'robot_commands');
  }
}

// --- Owner Centre Actions ---
export async function ownerGenerateCustomerLicence(params: {
  customer: UserProfile;
  billingType: BillingType;
  planId: string;
  planName: string;
  maxTerminals: number;
  expiresAt?: string;
  initialStatus?: 'issued' | 'active';
}): Promise<{ plaintextKey: string; licenceId: string; keyPrefix: string; expiresAt: string }> {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) throw new Error('Owner session expired.');

  const res = await fetch('/api/owner/licences/generate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      userId: params.customer.uid,
      planId: params.planId,
      planName: params.planName,
      billingType: params.billingType,
      maxTerminals: params.maxTerminals,
      expiresAt: params.expiresAt,
      initialStatus: params.initialStatus || 'issued',
    }),
  });

  const data = (await res.json()) as {
    plaintextKey?: string;
    licence?: {
      licenceId: string;
      keyHash: string;
      keySalt: string;
      keyPrefix: string;
      status: LicenceStatus;
      expiresAt: string;
    };
    error?: string;
  };

  if (!res.ok || !data.plaintextKey || !data.licence) {
    throw new Error(data.error || 'Failed to generate cryptographic licence key.');
  }

  try {
    await setDoc(doc(db, 'licences', data.licence.licenceId), {
      userId: params.customer.uid,
      customerEmail: params.customer.email.slice(0, 180),
      customerName: params.customer.fullName.slice(0, 120),
      planId: params.planId.slice(0, 64),
      planName: params.planName.slice(0, 80),
      billingType: params.billingType,
      licenceType: 'customer',
      adminPrivileges: false,
      keyHash: data.licence.keyHash,
      keySalt: data.licence.keySalt,
      keyPrefix: data.licence.keyPrefix,
      status: data.licence.status,
      maxTerminals: Math.max(1, Math.min(50, Math.round(params.maxTerminals))),
      expiresAt: data.licence.expiresAt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `licences/${data.licence.licenceId}`);
  }

  return {
    plaintextKey: data.plaintextKey,
    licenceId: data.licence.licenceId,
    keyPrefix: data.licence.keyPrefix,
    expiresAt: data.licence.expiresAt,
  };
}

export async function ownerManageLicence(params: {
  licence: LicenceRecord;
  action: 'activate' | 'suspend' | 'revoke' | 'renew';
  newExpiresAt?: string;
}): Promise<void> {
  const idToken = await auth.currentUser?.getIdToken();
  if (idToken) {
    await fetch('/api/owner/licences/status', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        licenceId: params.licence.id,
        action: params.action,
        newExpiresAt: params.newExpiresAt,
      }),
    });
  }

  const nextStatus: LicenceStatus =
    params.action === 'activate' || params.action === 'renew'
      ? 'active'
      : params.action === 'suspend'
      ? 'suspended'
      : 'revoked';

  const updates: Record<string, unknown> = {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  };

  if (params.action === 'renew') {
    updates.expiresAt =
      params.licence.billingType === 'lifetime'
        ? 'LIFETIME'
        : params.newExpiresAt?.trim() || new Date(Date.now() + 30 * 86_400_000).toISOString();
  }

  try {
    await updateDoc(doc(db, 'licences', params.licence.id), updates);

    if (params.licence.licenceType !== 'owner_admin') {
      if (nextStatus === 'suspended' || nextStatus === 'revoked') {
        await updateDoc(doc(db, 'users', params.licence.userId), {
          approvalStatus: 'suspended',
          activationNotified: true,
          activationMessage: `Your licence has been ${nextStatus}. Contact owner support.`,
          updatedAt: serverTimestamp(),
        });
      } else if (nextStatus === 'active') {
        await updateDoc(doc(db, 'users', params.licence.userId), {
          approvalStatus: 'approved',
          licenceId: params.licence.id,
          activePlanId: params.licence.planId,
          activationNotified: true,
          activationMessage: `Your ${params.licence.planName} licence is active.`,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `licences/${params.licence.id}`);
  }
}

export async function ownerReviewPayment(params: {
  ownerUid: string;
  paymentId: string;
  userId: string;
  userEmail: string;
  userName: string;
  planId: string;
  planName: string;
  billingType: BillingType;
  decision: 'approved' | 'rejected';
  reviewNote: string;
}): Promise<{ plaintextKey?: string; keyPrefix?: string } | void> {
  try {
    if (params.decision === 'approved') {
      const planSnap = await getDoc(doc(db, 'plans', params.planId));
      const planData = planSnap.exists() ? (planSnap.data() as Plan) : null;
      const durationDays = planData?.durationDays ?? (params.billingType === 'lifetime' ? 0 : 30);
      const maxTerminals = planData?.maxBrokerAccounts ?? (params.billingType === 'lifetime' ? 5 : 2);
      const expiresAt =
        params.billingType === 'lifetime' || durationDays === 0
          ? 'LIFETIME'
          : new Date(Date.now() + durationDays * 86_400_000).toISOString();

      const generated = await ownerGenerateCustomerLicence({
        customer: {
          uid: params.userId,
          email: params.userEmail,
          fullName: params.userName,
          role: 'customer',
          approvalStatus: 'approved',
          paymentReference: 'DOPE-PAY',
          activationNotified: true,
        },
        billingType: params.billingType,
        planId: params.planId,
        planName: params.planName,
        maxTerminals,
        expiresAt,
        initialStatus: 'active',
      });

      const batch = writeBatch(db);
      batch.update(doc(db, 'payments', params.paymentId), {
        status: 'approved',
        reviewNote: params.reviewNote.trim().slice(0, 300),
        reviewedBy: params.ownerUid,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', params.userId), {
        approvalStatus: 'approved' as ApprovalStatus,
        activePlanId: params.planId,
        licenceId: generated.licenceId,
        activationNotified: true,
        activationMessage: `Payment verified. Your ${params.planName} licence (${generated.keyPrefix}) is now active.`,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      return { plaintextKey: generated.plaintextKey, keyPrefix: generated.keyPrefix };
    }

    const batch = writeBatch(db);
    batch.update(doc(db, 'payments', params.paymentId), {
      status: 'rejected',
      reviewNote: params.reviewNote.trim().slice(0, 300),
      reviewedBy: params.ownerUid,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', params.userId), {
      activationNotified: true,
      activationMessage:
        params.reviewNote.trim().slice(0, 300) ||
        'Your proof of payment was declined. Please upload a clear bank receipt.',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `payments/${params.paymentId}`);
  }
}

export async function ownerSetUserApproval(params: {
  userId: string;
  approvalStatus: ApprovalStatus;
  message?: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', params.userId), {
      approvalStatus: params.approvalStatus,
      activationNotified: true,
      activationMessage: (
        params.message ||
        (params.approvalStatus === 'approved'
          ? 'Your account has been approved by DOPE CLOUD TRADING.'
          : params.approvalStatus === 'suspended'
          ? 'Your trading access has been suspended. Contact support via WhatsApp.'
          : 'Your account registration requires review.')
      ).slice(0, 300),
      updatedAt: serverTimestamp(),
    });

    if (params.approvalStatus === 'suspended') {
      const robotSnap = await getDocs(
        query(collection(db, 'robot_instances'), where('userId', '==', params.userId))
      );
      for (const rDoc of robotSnap.docs) {
        await updateDoc(rDoc.ref, {
          connectionState: 'suspended',
          desiredRunning: false,
          updatedAt: serverTimestamp(),
        });
      }
    } else if (params.approvalStatus === 'approved') {
      const robotSnap = await getDocs(
        query(collection(db, 'robot_instances'), where('userId', '==', params.userId))
      );
      for (const rDoc of robotSnap.docs) {
        const data = rDoc.data() as RobotInstance;
        if (data.connectionState === 'suspended') {
          await updateDoc(rDoc.ref, {
            connectionState: 'offline',
            updatedAt: serverTimestamp(),
          });
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${params.userId}`);
  }
}

export async function ownerUpdatePlan(plan: Plan): Promise<void> {
  try {
    await setDoc(doc(db, 'plans', plan.id), {
      id: plan.id,
      name: plan.name.trim().slice(0, 80),
      tagline: (plan.tagline || '').trim().slice(0, 140),
      billingType: plan.billingType,
      price: Math.max(0, Number(plan.price)),
      currency: plan.currency.trim().slice(0, 6),
      durationDays: Math.max(0, Math.round(plan.durationDays)),
      maxBrokerAccounts: Math.max(1, Math.round(plan.maxBrokerAccounts)),
      benefits: plan.benefits.map((b) => b.trim().slice(0, 160)).filter(Boolean).slice(0, 12),
      isActive: Boolean(plan.isActive),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `plans/${plan.id}`);
  }
}

export async function ownerUpdateSystemSettings(settings: SystemSettings): Promise<void> {
  try {
    await setDoc(doc(db, 'system_settings', 'bank_config'), {
      bankName: settings.bankName.trim().slice(0, 100),
      accountHolder: settings.accountHolder.trim().slice(0, 120),
      accountNumber: settings.accountNumber.trim().slice(0, 40),
      branchCode: settings.branchCode.trim().slice(0, 24),
      accountType: settings.accountType.trim().slice(0, 40),
      swiftCode: (settings.swiftCode || '').trim().slice(0, 24),
      whatsappNumber: settings.whatsappNumber.trim().slice(0, 32),
      supportEmail: (settings.supportEmail || '').trim().slice(0, 160),
      maintenanceMode: Boolean(settings.maintenanceMode),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'system_settings/bank_config');
  }
}
