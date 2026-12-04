import crypto from 'node:crypto';
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

initializeApp();
const db = getFirestore();
const OWNER_EMAIL = 'montweditebogo72@gmail.com';
const KEY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function sha256(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function normalizeKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function generateFormattedKey() {
  const bytes = crypto.randomBytes(16);
  let chars = '';
  for (let i = 0; i < 16; i += 1) {
    chars += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
  }
  const s1 = chars.slice(0, 4);
  const s2 = chars.slice(4, 8);
  const s3 = chars.slice(8, 12);
  const s4 = chars.slice(12, 16);
  return {
    plaintextKey: `DOPE-${s1}-${s2}-${s3}-${s4}`,
    normalized: `DOPE${chars}`,
    keyPrefix: `DOPE-${s1}-••••-••••-${s4}`,
  };
}

function scryptHash(normalizedKey: string, saltHex: string): string {
  return crypto.scryptSync(normalizedKey, saltHex, 32).toString('hex');
}

function verifyScrypt(normalizedKey: string, saltHex: string, expectedHash: string): boolean {
  const derived = Buffer.from(scryptHash(normalizedKey, saltHex), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

async function assertOwner(uid: string, email: string | undefined, emailVerified: boolean | undefined) {
  if (!emailVerified) {
    throw new HttpsError('unauthenticated', 'Verified authentication required.');
  }
  const callerEmail = (email || '').toLowerCase();
  const isAdminDoc = await db.collection('admins').doc(uid).get();
  if (callerEmail !== OWNER_EMAIL && !isAdminDoc.exists) {
    throw new HttpsError('permission-denied', 'Owner privileges required.');
  }
}

export const generateCustomerLicence = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  await assertOwner(request.auth.uid, request.auth.token.email, request.auth.token.email_verified);

  const { userId, planId, planName, billingType, maxTerminals, expiresAt } = request.data as {
    userId: string;
    planId: string;
    planName: string;
    billingType: 'monthly' | 'lifetime';
    maxTerminals?: number;
    expiresAt?: string;
  };

  if (!userId || (billingType !== 'monthly' && billingType !== 'lifetime')) {
    throw new HttpsError('invalid-argument', 'Valid customer userId and billingType required.');
  }

  const userSnap = await db.collection('users').doc(userId).get();
  if (!userSnap.exists) {
    throw new HttpsError('not-found', 'Customer profile not found.');
  }
  const userData = userSnap.data()!;

  const { plaintextKey, normalized, keyPrefix } = generateFormattedKey();
  const keySalt = crypto.randomBytes(16).toString('hex');
  const keyHash = scryptHash(normalized, keySalt);
  const licenceId = `lic_${userId}_${Date.now()}`;
  const computedExpires =
    billingType === 'lifetime'
      ? 'LIFETIME'
      : expiresAt || new Date(Date.now() + 30 * 86_400_000).toISOString();

  await db.collection('licences').doc(licenceId).set({
    userId,
    customerEmail: userData.email || '',
    customerName: userData.fullName || '',
    planId: planId || `${billingType}-scalper`,
    planName: planName || (billingType === 'lifetime' ? 'Lifetime Founder Licence' : 'Monthly Cloud Access'),
    billingType,
    licenceType: 'customer',
    adminPrivileges: false,
    keyHash,
    keySalt,
    keyPrefix,
    status: 'issued',
    maxTerminals: Number(maxTerminals || (billingType === 'lifetime' ? 5 : 2)),
    expiresAt: computedExpires,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  // Return plaintextKey ONLY once to Owner; only scrypt hash is stored in Firestore
  return { licenceId, plaintextKey, keyPrefix, expiresAt: computedExpires, status: 'issued' };
});

export const verifyAndActivateLicence = onCall(async (request) => {
  if (!request.auth || !request.auth.token.email_verified) {
    throw new HttpsError('unauthenticated', 'Verified authentication required.');
  }
  const callerUid = request.auth.uid;
  const { activationKey, deviceId } = request.data as { activationKey: string; deviceId?: string };
  const normalized = normalizeKey(activationKey || '');
  if (normalized.length < 12) {
    throw new HttpsError('invalid-argument', 'Valid activation key required.');
  }

  const snap = await db.collection('licences').where('userId', '==', callerUid).get();
  const matched = snap.docs.find((d) => {
    const data = d.data();
    return data.keySalt && data.keyHash && verifyScrypt(normalized, data.keySalt, data.keyHash);
  });

  if (!matched) {
    throw new HttpsError('not-found', 'Activation key not found or bound to another customer account.');
  }

  const lic = matched.data();
  if (lic.status === 'revoked' || lic.status === 'suspended') {
    throw new HttpsError('permission-denied', `Licence is ${lic.status}.`);
  }
  if (lic.expiresAt && lic.expiresAt !== 'LIFETIME' && lic.expiresAt !== 'PERMANENT_LIFETIME') {
    if (Date.now() > Date.parse(lic.expiresAt)) {
      await matched.ref.update({ status: 'expired', updatedAt: FieldValue.serverTimestamp() });
      throw new HttpsError('failed-precondition', 'Licence key has expired.');
    }
  }

  const cleanDevice = (deviceId || `app_${callerUid.slice(0, 12)}`).slice(0, 128);
  if (lic.status === 'active' && lic.boundDeviceId && lic.boundDeviceId !== cleanDevice) {
    throw new HttpsError('already-exists', 'Key is already activated on another device and cannot be reused.');
  }

  const nowIso = new Date().toISOString();
  await db.runTransaction(async (tx) => {
    tx.update(matched.ref, {
      status: 'active',
      boundDeviceId: lic.boundDeviceId || cleanDevice,
      redeemedAt: lic.redeemedAt || nowIso,
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.update(db.collection('users').doc(callerUid), {
      approvalStatus: 'approved',
      activePlanId: lic.planId,
      licenceId: matched.id,
      activationNotified: true,
      activationMessage: `Activation key verified. Your ${lic.planName} licence is active.`,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return { verified: true, licenceId: matched.id, status: 'active', expiresAt: lic.expiresAt };
});

export const verifyPaymentAndActivate = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  await assertOwner(request.auth.uid, request.auth.token.email, request.auth.token.email_verified);

  const { paymentId, decision, reviewNote } = request.data as {
    paymentId: string;
    decision: 'approved' | 'rejected';
    reviewNote?: string;
  };

  if (!paymentId || (decision !== 'approved' && decision !== 'rejected')) {
    throw new HttpsError('invalid-argument', 'Valid paymentId and decision required.');
  }

  return await db.runTransaction(async (tx) => {
    const paymentRef = db.collection('payments').doc(paymentId);
    const paymentSnap = await tx.get(paymentRef);
    if (!paymentSnap.exists) {
      throw new HttpsError('not-found', 'Payment record not found.');
    }
    const payment = paymentSnap.data()!;
    const userRef = db.collection('users').doc(payment.userId);
    const planSnap = await tx.get(db.collection('plans').doc(payment.planId));

    tx.update(paymentRef, {
      status: decision,
      reviewNote: reviewNote || '',
      reviewedBy: request.auth!.uid,
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (decision === 'approved') {
      const plan = planSnap.data() || { durationDays: 30, maxBrokerAccounts: 2 };
      const licenceId = `lic_${payment.userId}_${Date.now()}`;
      const { plaintextKey, normalized, keyPrefix } = generateFormattedKey();
      const keySalt = crypto.randomBytes(16).toString('hex');
      const keyHash = scryptHash(normalized, keySalt);
      const expiresAt =
        payment.billingType === 'lifetime' || plan.durationDays === 0
          ? 'LIFETIME'
          : new Date(Date.now() + Number(plan.durationDays || 30) * 86_400_000).toISOString();

      tx.set(db.collection('licences').doc(licenceId), {
        userId: payment.userId,
        customerEmail: payment.userEmail || '',
        customerName: payment.userName || '',
        planId: payment.planId,
        planName: payment.planName,
        billingType: payment.billingType,
        licenceType: 'customer',
        adminPrivileges: false,
        keyHash,
        keySalt,
        keyPrefix,
        status: 'active',
        maxTerminals: Number(plan.maxBrokerAccounts || 2),
        expiresAt,
        redeemedAt: new Date().toISOString(),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.update(userRef, {
        approvalStatus: 'approved',
        activePlanId: payment.planId,
        licenceId,
        activationNotified: true,
        activationMessage: `Your ${payment.planName} licence is active.`,
        updatedAt: FieldValue.serverTimestamp(),
      });

      return { ok: true, status: 'approved', licenceId, plaintextKey, keyPrefix };
    }

    tx.update(userRef, {
      activationNotified: true,
      activationMessage: reviewNote || 'Payment proof was rejected. Please upload a valid proof of payment.',
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true, status: 'rejected' };
  });
});

export const eaHeartbeat = onRequest(async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const eaKey = req.header('X-Dope-EA-Key') || '';
  if (!eaKey.startsWith('dope_ea_')) {
    res.status(401).json({ error: 'Unauthorized terminal key' });
    return;
  }
  const keyHash = sha256(eaKey);
  const robotSnap = await db.collection('robot_instances').where('terminalTokenHash', '==', keyHash).limit(1).get();
  if (robotSnap.empty) {
    res.status(401).json({ error: 'Unknown terminal key' });
    return;
  }

  const robotDoc = robotSnap.docs[0];
  const data = robotDoc.data();
  const payload = req.body || {};

  await robotDoc.ref.update({
    connectionState: data.desiredRunning ? 'online' : 'paused',
    accountBalance: typeof payload.balance === 'number' ? payload.balance : data.accountBalance || 0,
    accountEquity: typeof payload.equity === 'number' ? payload.equity : data.accountEquity || 0,
    dailyProfitLoss: typeof payload.dailyPnl === 'number' ? payload.dailyPnl : data.dailyProfitLoss || 0,
    lastHeartbeatAt: new Date().toISOString(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  const cmdSnap = await db
    .collection('robot_commands')
    .where('robotId', '==', robotDoc.id)
    .where('status', '==', 'queued')
    .get();

  res.json({
    ok: true,
    desiredRunning: Boolean(data.desiredRunning),
    pendingCommands: cmdSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
  });
});
