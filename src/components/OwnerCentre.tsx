import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Eye,
  KeyRound,
  Link2,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { auth } from '../firebase';
import { copyToClipboard } from '../platform/capabilities';
import {
  ensureOwnerDefaults,
  ownerGenerateCustomerLicence,
  ownerIssueOwnerLicenceKey,
  ownerManageLicence,
  ownerReviewPayment,
  ownerSetUserApproval,
  ownerUpdatePlan,
  ownerUpdateSystemSettings,
} from '../services/firestoreService';
import type {
  BillingType,
  LicenceRecord,
  PaymentRecord,
  Plan,
  RobotInstance,
  StrategyMode,
  SystemSettings,
  UserProfile,
} from '../types/trading';

interface OwnerTerminalSummary {
  robotId: string;
  userId: string;
  platform: 'MT4' | 'MT5';
  tokenPrefix: string;
  connected: boolean;
  desiredRunning: boolean;
  lastHeartbeatAt: string | null;
  terminalBuild: string | null;
  brokerServer: string | null;
  accountMasked: string | null;
  accountBalance: number | null;
  accountEquity: number | null;
  dailyProfitLoss: number | null;
  openPositionsCount: number;
}

interface OwnerCentreProps {
  ownerProfile: UserProfile;
  users: UserProfile[];
  plans: Plan[];
  payments: PaymentRecord[];
  licences: LicenceRecord[];
  robots: RobotInstance[];
  settings: SystemSettings | null;
}

type OwnerTab = 'overview' | 'licences' | 'payments' | 'customers' | 'pricing' | 'bank' | 'robots';

export const OwnerCentre: React.FC<OwnerCentreProps> = ({
  ownerProfile,
  users,
  plans,
  payments,
  licences,
  robots,
  settings,
}) => {
  const [tab, setTab] = useState<OwnerTab>('overview');
  const [searchTerm, setSearchTerm] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [proofPreview, setProofPreview] = useState<{
    url: string;
    fileName: string;
    mimeType: string;
  } | null>(null);

  // Generate Licence Key Screen state
  const assignableAccounts = useMemo(() => {
    const customers = users.filter((u) => u.role !== 'owner');
    const hasSelf = users.some((u) => u.uid === ownerProfile.uid);
    return hasSelf ? [...customers, ownerProfile] : [ownerProfile, ...customers];
  }, [users, ownerProfile]);
  const [genCustomerUid, setGenCustomerUid] = useState('');
  const [genBillingType, setGenBillingType] = useState<BillingType>('lifetime');
  const [genExpiryDate, setGenExpiryDate] = useState(() => {
    const d = new Date(Date.now() + 30 * 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  const [genMaxTerminals, setGenMaxTerminals] = useState(2);
  const [generatedKeyBanner, setGeneratedKeyBanner] = useState<{
    plaintextKey: string;
    customerLabel: string;
    billingType: BillingType;
    expiresAt: string;
  } | null>(null);
  const [copiedGeneratedKey, setCopiedGeneratedKey] = useState(false);
  const [ownerPlaintextKey, setOwnerPlaintextKey] = useState<string | null>(null);
  const [copiedOwnerKey, setCopiedOwnerKey] = useState(false);
  const [copiedEaLink, setCopiedEaLink] = useState(false);

  const [terminalSummary, setTerminalSummary] = useState<{
    totalProvisioned: number;
    liveConnected: number;
    terminals: OwnerTerminalSummary[];
  }>({ totalProvisioned: 0, liveConnected: 0, terminals: [] });

  const [masterStrategyDraft, setMasterStrategyDraft] = useState<{
    strategyMode: StrategyMode;
    riskPercent: number;
    fixedLotSize: number;
    useAutoLot: boolean;
    maxPositions: number;
    stopLossPips: number;
    takeProfitPips: number;
    dailyLossLimitPercent: number;
    enableBreakeven: boolean;
    enableTrailingStop: boolean;
    maxSpreadPips: number;
    useSessionFilter: boolean;
    sessionStartHourUtc: number;
    sessionEndHourUtc: number;
    instrumentsText: string;
  }>({
    strategyMode: 'hybrid',
    riskPercent: 1.5,
    fixedLotSize: 0.05,
    useAutoLot: true,
    maxPositions: 3,
    stopLossPips: 25,
    takeProfitPips: 45,
    dailyLossLimitPercent: 4.0,
    enableBreakeven: true,
    enableTrailingStop: true,
    maxSpreadPips: 3.5,
    useSessionFilter: true,
    sessionStartHourUtc: 7,
    sessionEndHourUtc: 20,
    instrumentsText: 'EURUSD, GBPUSD, XAUUSD, USDJPY',
  });

  const [planDrafts, setPlanDrafts] = useState<Record<string, Plan>>({});
  const [bankDraft, setBankDraft] = useState<SystemSettings>({
    bankName: 'Standard Bank',
    accountHolder: 'DOPE CLOUD TRADING',
    accountNumber: '10283913019',
    branchCode: '051001',
    accountType: 'Savings',
    swiftCode: 'SBZAZAJJ',
    whatsappNumber: '0837569370',
    supportEmail: ownerProfile.email,
    maintenanceMode: false,
  });

  useEffect(() => {
    if (!genCustomerUid && assignableAccounts.length > 0) {
      setGenCustomerUid(assignableAccounts[0].uid);
    }
  }, [assignableAccounts, genCustomerUid]);

  useEffect(() => {
    const map: Record<string, Plan> = {};
    for (const p of plans) {
      map[p.id] = { ...p, benefits: [...p.benefits] };
    }
    setPlanDrafts(map);
  }, [plans]);

  useEffect(() => {
    if (settings) {
      const isLegacy =
        settings.accountNumber === '0000000000' ||
        settings.bankName.includes('(Configure') ||
        (settings.accountNumber === '10283913019' && settings.accountType === 'Business Cheque');
      setBankDraft(
        isLegacy
          ? {
              bankName: 'Standard Bank',
              accountHolder: 'DOPE CLOUD TRADING',
              accountNumber: '10283913019',
              branchCode: '051001',
              accountType: 'Savings',
              swiftCode: 'SBZAZAJJ',
              whatsappNumber: '0837569370',
              supportEmail: settings.supportEmail || ownerProfile.email,
              maintenanceMode: settings.maintenanceMode,
            }
          : {
              bankName: settings.bankName,
              accountHolder: settings.accountHolder,
              accountNumber: settings.accountNumber,
              branchCode: settings.branchCode,
              accountType: settings.accountType,
              swiftCode: settings.swiftCode || '',
              whatsappNumber: settings.whatsappNumber,
              supportEmail: settings.supportEmail || ownerProfile.email,
              maintenanceMode: settings.maintenanceMode,
            }
      );
    }
  }, [settings, ownerProfile.email]);

  const loadOwnerTerminals = useCallback(async () => {
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) return;
      const [summaryRes, masterRes] = await Promise.all([
        fetch('/api/ea/owner-summary', {
          headers: { Authorization: `Bearer ${idToken}` },
        }),
        fetch('/api/ea/master-strategy', {
          headers: { Authorization: `Bearer ${idToken}` },
        }),
      ]);
      if (summaryRes.ok) {
        const data = (await summaryRes.json()) as {
          totalProvisioned: number;
          liveConnected: number;
          terminals: OwnerTerminalSummary[];
        };
        setTerminalSummary(data);
      }
      if (masterRes.ok) {
        const mData = (await masterRes.json()) as {
          masterStrategy?: {
            strategyMode: StrategyMode;
            riskPercent: number;
            fixedLotSize: number;
            useAutoLot: boolean;
            maxPositions: number;
            stopLossPips: number;
            takeProfitPips: number;
            dailyLossLimitPercent: number;
            enableBreakeven?: boolean;
            enableTrailingStop?: boolean;
            maxSpreadPips?: number;
            useSessionFilter?: boolean;
            sessionStartHourUtc?: number;
            sessionEndHourUtc?: number;
            instruments?: string[];
          };
        };
        if (mData.masterStrategy) {
          const m = mData.masterStrategy;
          setMasterStrategyDraft({
            strategyMode: m.strategyMode || 'hybrid',
            riskPercent: m.riskPercent ?? 1.5,
            fixedLotSize: m.fixedLotSize ?? 0.05,
            useAutoLot: m.useAutoLot ?? true,
            maxPositions: m.maxPositions ?? 3,
            stopLossPips: m.stopLossPips ?? 25,
            takeProfitPips: m.takeProfitPips ?? 45,
            dailyLossLimitPercent: m.dailyLossLimitPercent ?? 4.0,
            enableBreakeven: m.enableBreakeven ?? true,
            enableTrailingStop: m.enableTrailingStop ?? true,
            maxSpreadPips: m.maxSpreadPips ?? 3.5,
            useSessionFilter: m.useSessionFilter ?? true,
            sessionStartHourUtc: m.sessionStartHourUtc ?? 7,
            sessionEndHourUtc: m.sessionEndHourUtc ?? 20,
            instrumentsText: (m.instruments || ['EURUSD', 'GBPUSD', 'XAUUSD', 'USDJPY']).join(', '),
          });
        }
      }
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    void loadOwnerTerminals();
  }, [loadOwnerTerminals]);

  const handleSaveMasterStrategy = async (applyToAll: boolean) => {
    setErrorMsg(null);
    setFeedback(null);
    setBusyId(applyToAll ? 'master_push' : 'master_save');
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Session expired.');
      const instruments = masterStrategyDraft.instrumentsText
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
        .slice(0, 10);
      const res = await fetch('/api/owner/master-strategy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          applyToAll,
          strategyConfig: {
            strategyMode: masterStrategyDraft.strategyMode,
            riskProfile: masterStrategyDraft.riskPercent <= 1.0 ? 'conservative' : 'moderate',
            riskPercent: masterStrategyDraft.riskPercent,
            fixedLotSize: masterStrategyDraft.fixedLotSize,
            useAutoLot: masterStrategyDraft.useAutoLot,
            maxPositions: masterStrategyDraft.maxPositions,
            stopLossPips: masterStrategyDraft.stopLossPips,
            takeProfitPips: masterStrategyDraft.takeProfitPips,
            dailyLossLimitPercent: masterStrategyDraft.dailyLossLimitPercent,
            enableBreakeven: masterStrategyDraft.enableBreakeven,
            enableTrailingStop: masterStrategyDraft.enableTrailingStop,
            maxSpreadPips: masterStrategyDraft.maxSpreadPips,
            useSessionFilter: masterStrategyDraft.useSessionFilter,
            sessionStartHourUtc: masterStrategyDraft.sessionStartHourUtc,
            sessionEndHourUtc: masterStrategyDraft.sessionEndHourUtc,
            instruments: instruments.length ? instruments : ['EURUSD', 'GBPUSD', 'XAUUSD', 'USDJPY'],
          },
        }),
      });
      const data = (await res.json()) as { ok?: boolean; updatedRobots?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to save master strategy.');
      setFeedback(
        applyToAll
          ? `Master robot strategy saved and pushed to ${data.updatedRobots ?? 0} provisioned terminal(s).`
          : 'Master robot strategy defaults saved for your account and new customer robots.'
      );
      await loadOwnerTerminals();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save master strategy.');
    } finally {
      setBusyId(null);
    }
  };

  const ownerEaDownloadPath = '/download/DopeForeverScalperEA.mq5';
  const ownerEaDownloadUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${ownerEaDownloadPath}` : ownerEaDownloadPath;

  const handleOwnerRobotCommand = async (robotId: string, command: 'START' | 'STOP' | 'CLOSE_ALL') => {
    setErrorMsg(null);
    setBusyId(`cmd_${robotId}`);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Session expired.');
      const res = await fetch('/api/ea/sync-command', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          robotId,
          command,
          ...(command === 'START' ? { desiredRunning: true } : command === 'STOP' ? { desiredRunning: false } : {}),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Terminal has not provisioned a token yet.');
      setFeedback(`Queued ${command} command for robot ${robotId}.`);
      await loadOwnerTerminals();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send robot command.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportSource = async () => {
    setErrorMsg(null);
    setBusyId('export');
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Session expired.');
      const res = await fetch('/api/owner/export-source', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) {
        throw new Error('Failed to export source archive.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'dope-cloud-trading-source.tar.gz';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setFeedback('Source code archive downloaded (dope-cloud-trading-source.tar.gz).');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to export source code.');
    } finally {
      setBusyId(null);
    }
  };

  const handleIssueOwnerKey = async () => {
    setErrorMsg(null);
    setFeedback(null);
    setBusyId('owner_key');
    try {
      const res = await ownerIssueOwnerLicenceKey(ownerProfile);
      setOwnerPlaintextKey(res.plaintextKey);
      setCopiedOwnerKey(false);
      setFeedback(`Issued fresh Permanent Owner Key (${res.keyPrefix}). Copy it now — only its scrypt hash is stored.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to issue owner licence key.');
    } finally {
      setBusyId(null);
    }
  };

  const handleGenerateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    const targetCustomer = assignableAccounts.find((c) => c.uid === genCustomerUid);
    if (!targetCustomer) {
      setErrorMsg('Please select an account to bind this licence key.');
      return;
    }

    setBusyId('generate_key');
    try {
      const matchedPlan = plans.find((p) => p.billingType === genBillingType);
      const expiresAt =
        genBillingType === 'lifetime'
          ? 'LIFETIME'
          : new Date(`${genExpiryDate}T23:59:59Z`).toISOString();

      const res = await ownerGenerateCustomerLicence({
        customer: targetCustomer,
        billingType: genBillingType,
        planId: matchedPlan?.id || 'lifetime-scalper',
        planName:
          matchedPlan?.name ||
          (genBillingType === 'lifetime' ? 'DOPE CLOUD TRADING — Lifetime Software Licence' : 'Fixed-Term Software Licence'),
        maxTerminals: genMaxTerminals,
        expiresAt,
        initialStatus: 'issued',
      });

      setGeneratedKeyBanner({
        plaintextKey: res.plaintextKey,
        customerLabel: `${targetCustomer.fullName} (${targetCustomer.email})`,
        billingType: genBillingType,
        expiresAt: res.expiresAt,
      });
      setCopiedGeneratedKey(false);
      setFeedback(`Hashed licence bound to ${targetCustomer.email}. Only the scrypt hash is stored in Firestore.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate licence key.');
    } finally {
      setBusyId(null);
    }
  };

  const handleViewProof = async (payment: PaymentRecord) => {
    setErrorMsg(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Session expired.');
      const res = await fetch(payment.proofUrl, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) {
        throw new Error('Proof file is unavailable on this server container (metadata is preserved).');
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      setProofPreview({
        url: objUrl,
        fileName: payment.proofFileName,
        mimeType: payment.proofMimeType || blob.type,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load proof preview.');
    }
  };

  const closeProofPreview = () => {
    if (proofPreview?.url) URL.revokeObjectURL(proofPreview.url);
    setProofPreview(null);
  };

  const ownerLicence = useMemo(
    () => licences.find((l) => l.licenceType === 'owner_admin' || l.userId === ownerProfile.uid) || null,
    [licences, ownerProfile.uid]
  );
  const customerLicences = useMemo(
    () =>
      licences
        .filter((l) => l.licenceType !== 'owner_admin')
        .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)),
    [licences]
  );

  const pendingPayments = useMemo(
    () => payments.filter((p) => p.status === 'pending'),
    [payments]
  );
  const pendingUsers = useMemo(
    () => users.filter((u) => u.role === 'customer' && u.approvalStatus === 'pending'),
    [users]
  );
  const approvedRevenue = useMemo(
    () =>
      payments
        .filter((p) => p.status === 'approved')
        .reduce((acc, p) => acc + Number(p.amount || 0), 0),
    [payments]
  );

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return users.filter(
      (u) =>
        !q ||
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.paymentReference.toLowerCase().includes(q)
    );
  }, [users, searchTerm]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#00B7FF]">Administrator Workspace</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
            DOPE CLOUD TRADING — Owner Centre
          </h1>
          <p className="text-sm text-[#C5D0DF] mt-1">
            Permanent owner privileges independent of customer subscriptions. Manage licences, keys, payments, pricing, and terminals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={busyId === 'export'}
            onClick={() => void handleExportSource()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#087BFF]/40 bg-[#0A1224] px-4 py-2.5 text-xs font-semibold text-white hover:border-[#00B7FF] min-h-[42px]"
          >
            <Download className="w-3.5 h-3.5 text-[#00B7FF]" />
            <span>{busyId === 'export' ? 'Packaging...' : 'Export Source Code'}</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              setBusyId('seed');
              setFeedback(null);
              try {
                await ensureOwnerDefaults(ownerProfile.uid);
                await loadOwnerTerminals();
                setFeedback('Permanent owner licence, default plans, and telemetry synchronized.');
              } finally {
                setBusyId(null);
              }
            }}
            disabled={busyId === 'seed'}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#0A1224] px-4 py-2.5 text-xs font-semibold text-[#C5D0DF] hover:text-white min-h-[42px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#00B7FF] ${busyId === 'seed' ? 'animate-spin' : ''}`} />
            <span>Sync Defaults</span>
          </button>
        </div>
      </div>

      {/* Permanent Owner Licence Banner */}
      <div className="dope-card-elevated p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#087BFF]/20 border border-[#00B7FF]/40 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#00B7FF]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold text-white">
                  Permanent Lifetime Owner Licence
                </h2>
                <span className="text-xs font-semibold text-emerald-400">· Active · Never Expires</span>
              </div>
              <p className="text-xs text-[#C5D0DF] mt-0.5 font-mono">
                {ownerLicence?.keyPrefix || 'OWNER-PERM-LIFETIME'} · Role: Administrator Privileges · Account: {ownerProfile.email}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyId === 'owner_key'}
              onClick={() => void handleIssueOwnerKey()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#00B7FF]/50 bg-[#087BFF]/15 hover:bg-[#087BFF]/25 px-4 py-2.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#00B7FF]" />
              <span>{busyId === 'owner_key' ? 'Issuing Key...' : ownerPlaintextKey ? 'Rotate Owner Key' : 'Get / Issue Owner Key'}</span>
            </button>

            <button
              type="button"
              onClick={() => setTab('licences')}
              className="dope-btn-primary rounded-xl px-4 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px]"
            >
              Open Licence Key Generator
            </button>
          </div>
        </div>

        {ownerPlaintextKey && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-emerald-300">
                Your Permanent Owner Licence Key (Save &amp; Copy Now)
              </p>
              <span className="text-[11px] font-mono text-[#C5D0DF]">
                Only the scrypt hash is stored in Firestore for security
              </span>
            </div>
            <div className="flex items-center gap-2 rounded-xl bg-[#05070D] border border-emerald-500/35 p-3">
              <code className="font-mono text-sm sm:text-base font-bold text-white tracking-wider flex-1 break-all">
                {ownerPlaintextKey}
              </code>
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyToClipboard(ownerPlaintextKey);
                  if (ok) {
                    setCopiedOwnerKey(true);
                    setTimeout(() => setCopiedOwnerKey(false), 2000);
                  }
                }}
                className="rounded-lg bg-[#087BFF] hover:bg-[#00B7FF] px-3.5 py-2 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
              >
                {copiedOwnerKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedOwnerKey ? 'Copied' : 'Copy Key'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Sub-navigation (wraps cleanly on mobile so Bank & WhatsApp is always visible) */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-[#0A1224] border border-[#087BFF]/20">
        {(
          [
            { id: 'overview', label: 'Reports & Status' },
            { id: 'bank', label: 'Bank & WhatsApp' },
            { id: 'licences', label: `Licence Keys (${customerLicences.length})` },
            { id: 'payments', label: `Payments (${pendingPayments.length})` },
            { id: 'customers', label: `Customers (${users.length})` },
            { id: 'pricing', label: 'Plan Pricing' },
            { id: 'robots', label: `Robots (${terminalSummary.liveConnected}/${robots.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
              tab === item.id
                ? 'bg-[#087BFF] text-white'
                : 'text-[#C5D0DF] hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          {feedback}
        </div>
      )}

      {/* TAB 1: OVERVIEW & REPORTS */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="dope-card p-5">
              <p className="text-xs text-[#C5D0DF]">Total Accounts</p>
              <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">{users.length}</p>
              <p className="mt-1 text-xs text-amber-400">{pendingUsers.length} pending approval</p>
            </div>
            <div className="dope-card p-5">
              <p className="text-xs text-[#C5D0DF]">Payment Queue</p>
              <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">{pendingPayments.length}</p>
              <p className="mt-1 text-xs text-[#C5D0DF]">Total verified: ZAR {approvedRevenue.toLocaleString()}</p>
            </div>
            <div className="dope-card p-5">
              <p className="text-xs text-[#C5D0DF]">Customer Licences</p>
              <p className="mt-2 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                {customerLicences.filter((l) => l.status === 'active').length}
              </p>
              <p className="mt-1 text-xs text-[#C5D0DF]">{customerLicences.length} issued total</p>
            </div>
            <div className="dope-card p-5">
              <p className="text-xs text-[#C5D0DF]">Live Connected EAs</p>
              <p className="mt-2 font-mono text-2xl font-bold text-[#00B7FF] tabular-nums">
                {terminalSummary.liveConnected}
              </p>
              <p className="mt-1 text-xs text-[#C5D0DF]">
                {terminalSummary.totalProvisioned} provisioned bridges
              </p>
            </div>
          </div>

          <div className="dope-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-white">System Operational Status</h2>
              <button
                type="button"
                onClick={() => setTab('bank')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#00B7FF]/45 bg-[#087BFF]/15 hover:bg-[#087BFF]/25 px-3.5 py-2 text-xs font-semibold text-white min-h-[36px]"
              >
                <Building2 className="w-3.5 h-3.5 text-[#00B7FF]" />
                <span>Edit Bank, Branch &amp; WhatsApp</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="rounded-xl bg-[#05070D] border border-white/10 p-4">
                <p className="text-[#C5D0DF]">Platform Mode</p>
                <p className="mt-1 font-semibold text-white">
                  {settings?.maintenanceMode ? 'Maintenance Mode Enabled' : 'Operational (Customer Access Open)'}
                </p>
              </div>
              <div className="rounded-xl bg-[#05070D] border border-[#087BFF]/25 p-4 space-y-1">
                <p className="text-[#C5D0DF]">Customer EFT Bank &amp; WhatsApp</p>
                <p className="font-semibold text-white truncate">
                  {bankDraft.bankName} · {bankDraft.accountNumber}
                </p>
                <p className="text-[11px] font-mono text-[#00B7FF] truncate">
                  Branch: {bankDraft.branchCode} · WhatsApp: {bankDraft.whatsappNumber}
                </p>
              </div>
              <div className="rounded-xl bg-[#05070D] border border-white/10 p-4">
                <p className="text-[#C5D0DF]">Active Published Plans</p>
                <p className="mt-1 font-mono font-semibold text-white tabular-nums">
                  {plans.filter((p) => p.isActive).length} / {plans.length}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: GENERATE LICENCE KEY & CUSTOMER LICENCE HISTORY */}
      {tab === 'licences' && (
        <div className="space-y-6">
          <form onSubmit={handleGenerateKey} className="dope-card-elevated p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-4">
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-5 h-5 text-[#00B7FF]" />
                <div>
                  <h2 className="font-display text-lg font-bold text-white">Generate Customer Licence Key</h2>
                  <p className="text-xs text-[#C5D0DF]">
                    Keys are generated with 128-bit backend CSPRNG entropy, bound to one customer, and stored strictly as scrypt hashes.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label htmlFor="gen-customer" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                  Account Assignment
                </label>
                <select
                  id="gen-customer"
                  value={genCustomerUid}
                  onChange={(e) => setGenCustomerUid(e.target.value)}
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm text-white"
                >
                  {assignableAccounts.map((c) => (
                    <option key={c.uid} value={c.uid} className="bg-[#0A1224]">
                      {c.uid === ownerProfile.uid ? `Owner — ${c.fullName} (${c.email})` : `${c.fullName} (${c.email})`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <p className="block text-xs font-medium text-[#C5D0DF] mb-1.5">Licence Type</p>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#05070D] border border-[#087BFF]/25">
                  {(['monthly', 'lifetime'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setGenBillingType(t)}
                      className={`py-2 text-xs font-semibold rounded-lg capitalize ${
                        genBillingType === t ? 'bg-[#087BFF] text-white' : 'text-[#C5D0DF]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="gen-expiry" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                  Expiry Date
                </label>
                {genBillingType === 'lifetime' ? (
                  <input
                    id="gen-expiry"
                    type="text"
                    disabled
                    value="LIFETIME (Never Expires)"
                    className="w-full rounded-xl bg-[#05070D] border border-white/10 px-3 py-2.5 text-sm font-mono text-[#00B7FF]"
                  />
                ) : (
                  <input
                    id="gen-expiry"
                    type="date"
                    required
                    value={genExpiryDate}
                    onChange={(e) => setGenExpiryDate(e.target.value)}
                    className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm font-mono text-white"
                  />
                )}
              </div>

              <div>
                <label htmlFor="gen-terminals" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                  Max Broker Slots
                </label>
                <input
                  id="gen-terminals"
                  type="number"
                  min="1"
                  max="50"
                  value={genMaxTerminals}
                  onChange={(e) => setGenMaxTerminals(Number(e.target.value))}
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm font-mono tabular-nums text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busyId === 'generate_key' || assignableAccounts.length === 0}
              className="dope-btn-primary rounded-xl px-6 py-3 text-sm font-semibold inline-flex items-center gap-2 min-h-[46px] disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4" />
              <span>{busyId === 'generate_key' ? 'Generating Secure Key...' : 'Generate New Key'}</span>
            </button>

            {generatedKeyBanner && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-emerald-300">
                    One-Time Activation Key Issued for {generatedKeyBanner.customerLabel}
                  </p>
                  <span className="text-xs font-mono text-[#C5D0DF]">
                    {generatedKeyBanner.billingType.toUpperCase()} · Expires: {generatedKeyBanner.expiresAt === 'LIFETIME' ? 'LIFETIME' : new Date(generatedKeyBanner.expiresAt).toLocaleDateString()}
                  </span>
                </div>
                <div className="flex items-center gap-2 rounded-xl bg-[#05070D] border border-emerald-500/35 p-3">
                  <code className="font-mono text-sm sm:text-base font-bold text-white tracking-wider flex-1 break-all">
                    {generatedKeyBanner.plaintextKey}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(generatedKeyBanner.plaintextKey);
                      if (ok) {
                        setCopiedGeneratedKey(true);
                        setTimeout(() => setCopiedGeneratedKey(false), 2000);
                      }
                    }}
                    className="rounded-lg bg-[#087BFF] hover:bg-[#00B7FF] px-3.5 py-2 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
                  >
                    {copiedGeneratedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedGeneratedKey ? 'Copied' : 'Copy Key'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#C5D0DF]">
                  Copy and deliver this key to the customer now. Only the scrypt hash and masked prefix are persisted in Firestore.
                </p>
              </div>
            )}
          </form>

          {/* Customer Licence History */}
          <div className="dope-card p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-white">Customer Licence History</h3>

            {customerLicences.length === 0 ? (
              <p className="text-sm text-[#C5D0DF]">No customer licences generated yet.</p>
            ) : (
              <div className="divide-y divide-white/10">
                {customerLicences.map((lic) => {
                  const ownerUser = users.find((u) => u.uid === lic.userId);
                  const createdStr = lic.createdAt?.toDate
                    ? lic.createdAt.toDate().toLocaleDateString()
                    : '—';
                  const expiryStr =
                    lic.expiresAt === 'LIFETIME'
                      ? 'LIFETIME'
                      : lic.expiresAt
                      ? new Date(lic.expiresAt).toLocaleDateString()
                      : '—';

                  return (
                    <div key={lic.id} className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-white">{lic.keyPrefix}</span>
                          <span className="text-xs font-mono text-[#00B7FF] uppercase">{lic.billingType}</span>
                          <span
                            className={`text-xs font-semibold uppercase ${
                              lic.status === 'active'
                                ? 'text-emerald-400'
                                : lic.status === 'issued'
                                ? 'text-amber-400'
                                : 'text-red-400'
                            }`}
                          >
                            · {lic.status}
                          </span>
                        </div>
                        <p className="text-xs text-[#C5D0DF] font-mono tabular-nums">
                          Bound to: {ownerUser ? `${ownerUser.fullName} (${ownerUser.email})` : lic.customerEmail || lic.userId} · Created: {createdStr} · Expires: {expiryStr}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {lic.status !== 'active' && lic.status !== 'revoked' && (
                          <button
                            type="button"
                            disabled={busyId === lic.id}
                            onClick={async () => {
                              setBusyId(lic.id);
                              try {
                                await ownerManageLicence({ licence: lic, action: 'activate' });
                                setFeedback(`Licence ${lic.keyPrefix} activated.`);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-xs font-semibold text-white min-h-[36px]"
                          >
                            Activate
                          </button>
                        )}
                        {lic.status === 'active' && (
                          <button
                            type="button"
                            disabled={busyId === lic.id}
                            onClick={async () => {
                              setBusyId(lic.id);
                              try {
                                await ownerManageLicence({ licence: lic, action: 'suspend' });
                                setFeedback(`Licence ${lic.keyPrefix} suspended.`);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 min-h-[36px]"
                          >
                            Suspend
                          </button>
                        )}
                        {lic.billingType === 'monthly' && lic.status !== 'revoked' && (
                          <button
                            type="button"
                            disabled={busyId === lic.id}
                            onClick={async () => {
                              setBusyId(lic.id);
                              try {
                                await ownerManageLicence({ licence: lic, action: 'renew' });
                                setFeedback(`Licence ${lic.keyPrefix} renewed for +30 days.`);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="rounded-xl border border-[#087BFF]/40 bg-[#087BFF]/15 px-3 py-2 text-xs font-semibold text-[#00B7FF] hover:bg-[#087BFF]/25 min-h-[36px]"
                          >
                            Renew +30d
                          </button>
                        )}
                        {lic.status !== 'revoked' && (
                          <button
                            type="button"
                            disabled={busyId === lic.id}
                            onClick={async () => {
                              setBusyId(lic.id);
                              try {
                                await ownerManageLicence({ licence: lic, action: 'revoke' });
                                setFeedback(`Licence ${lic.keyPrefix} permanently revoked.`);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/25 min-h-[36px]"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PAYMENT VERIFICATION */}
      {tab === 'payments' && (
        <div className="dope-card p-6 space-y-4">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#00B7FF]" />
            <h2 className="font-display text-lg font-bold text-white">Prepaid Payment Verification Queue</h2>
          </div>

          {payments.length === 0 ? (
            <p className="text-sm text-[#C5D0DF]">No payment submissions yet.</p>
          ) : (
            <div className="divide-y divide-white/10">
              {payments.map((pay) => (
                <div key={pay.id} className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-white">{pay.userName}</span>
                      <span className="text-xs text-[#C5D0DF]">{pay.userEmail}</span>
                      <span
                        className={`text-xs font-semibold ${
                          pay.status === 'approved'
                            ? 'text-emerald-400'
                            : pay.status === 'rejected'
                            ? 'text-red-400'
                            : 'text-amber-400'
                        }`}
                      >
                        · {pay.status.toUpperCase()}
                      </span>
                    </div>
                    <p className="text-xs text-[#C5D0DF] font-mono tabular-nums">
                      {pay.planName} · {pay.currency} {pay.amount.toLocaleString()} · Ref: {pay.paymentReference} · File: {pay.proofFileName}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleViewProof(pay)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#087BFF]/35 bg-[#05070D] px-3 py-2 text-xs font-medium text-white hover:border-[#00B7FF] min-h-[38px]"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#00B7FF]" />
                      <span>Inspect Proof</span>
                    </button>

                    {pay.status === 'pending' && (
                      <>
                        <input
                          type="text"
                          value={reviewNotes[pay.id] || ''}
                          onChange={(e) =>
                            setReviewNotes((prev) => ({ ...prev, [pay.id]: e.target.value }))
                          }
                          placeholder="Optional note"
                          className="rounded-xl bg-[#05070D] border border-white/15 px-3 py-2 text-xs text-white w-40"
                        />
                        <button
                          type="button"
                          disabled={busyId === pay.id}
                          onClick={async () => {
                            setBusyId(pay.id);
                            setErrorMsg(null);
                            try {
                              const out = await ownerReviewPayment({
                                ownerUid: ownerProfile.uid,
                                paymentId: pay.id,
                                userId: pay.userId,
                                userEmail: pay.userEmail,
                                userName: pay.userName,
                                planId: pay.planId,
                                planName: pay.planName,
                                billingType: pay.billingType,
                                decision: 'approved',
                                reviewNote: reviewNotes[pay.id] || 'Payment verified.',
                              });
                              if (out?.plaintextKey) {
                                setGeneratedKeyBanner({
                                  plaintextKey: out.plaintextKey,
                                  customerLabel: `${pay.userName} (${pay.userEmail})`,
                                  billingType: pay.billingType,
                                  expiresAt: pay.billingType === 'lifetime' ? 'LIFETIME' : '30 Days',
                                });
                              }
                              setFeedback(`Approved payment for ${pay.userName} and activated hashed licence.`);
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : 'Approval failed.');
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white min-h-[38px]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve &amp; Activate</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === pay.id}
                          onClick={async () => {
                            setBusyId(pay.id);
                            setErrorMsg(null);
                            try {
                              await ownerReviewPayment({
                                ownerUid: ownerProfile.uid,
                                paymentId: pay.id,
                                userId: pay.userId,
                                userEmail: pay.userEmail,
                                userName: pay.userName,
                                planId: pay.planId,
                                planName: pay.planName,
                                billingType: pay.billingType,
                                decision: 'rejected',
                                reviewNote: reviewNotes[pay.id] || 'Proof of payment could not be verified.',
                              });
                              setFeedback(`Rejected payment for ${pay.userName}.`);
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : 'Rejection failed.');
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-red-600/80 hover:bg-red-500 px-3.5 py-2 text-xs font-semibold text-white min-h-[38px]"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: CUSTOMERS */}
      {tab === 'customers' && (
        <div className="dope-card p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-[#00B7FF]" />
              <h2 className="font-display text-lg font-bold text-white">Customer Management &amp; Access Control</h2>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#C5D0DF]/60 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search name, email, ref..."
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-[#00B7FF]"
              />
            </div>
          </div>

          <div className="divide-y divide-white/10">
            {filteredUsers.map((u) => (
              <div key={u.uid} className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white">{u.fullName}</span>
                    <span className="text-xs font-mono text-[#00B7FF]">{u.role}</span>
                    <span
                      className={`text-xs font-semibold ${
                        u.approvalStatus === 'approved'
                          ? 'text-emerald-400'
                          : u.approvalStatus === 'suspended' || u.approvalStatus === 'rejected'
                          ? 'text-red-400'
                          : 'text-amber-400'
                      }`}
                    >
                      · {u.approvalStatus}
                    </span>
                  </div>
                  <p className="text-xs text-[#C5D0DF] font-mono">
                    {u.email} · Ref: {u.paymentReference} {u.activePlanId ? `· Plan: ${u.activePlanId}` : ''}
                  </p>
                </div>

                {u.role !== 'owner' && (
                  <div className="flex flex-wrap items-center gap-2">
                    {u.approvalStatus !== 'approved' && (
                      <button
                        type="button"
                        disabled={busyId === u.uid}
                        onClick={async () => {
                          setBusyId(u.uid);
                          try {
                            await ownerSetUserApproval({ userId: u.uid, approvalStatus: 'approved' });
                            setFeedback(`${u.fullName} approved / reactivated.`);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-xs font-semibold text-white min-h-[38px]"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{u.approvalStatus === 'suspended' ? 'Reactivate' : 'Approve'}</span>
                      </button>
                    )}

                    {u.approvalStatus === 'pending' && (
                      <button
                        type="button"
                        disabled={busyId === u.uid}
                        onClick={async () => {
                          setBusyId(u.uid);
                          try {
                            await ownerSetUserApproval({ userId: u.uid, approvalStatus: 'rejected' });
                            setFeedback(`${u.fullName} registration declined.`);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/25 min-h-[38px]"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Decline</span>
                      </button>
                    )}

                    {u.approvalStatus === 'approved' && (
                      <button
                        type="button"
                        disabled={busyId === u.uid}
                        onClick={async () => {
                          setBusyId(u.uid);
                          try {
                            await ownerSetUserApproval({ userId: u.uid, approvalStatus: 'suspended' });
                            setFeedback(`${u.fullName} suspended and active robots halted.`);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/25 min-h-[38px]"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Suspend</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: PRICING */}
      {tab === 'pricing' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#087BFF]/35 bg-[#0A1224] px-4 py-3 text-xs text-[#C5D0DF]">
            Customer billing uses a single <strong className="text-white">Once-Off Lifetime Software Licence</strong> (default R250) with zero recurring software fees. VPS hosting is separate. Use this control to adjust the once-off price at any time.
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {Object.values(planDrafts).filter((p) => p.billingType === 'lifetime').length === 0 ? (
              <div className="lg:col-span-12 dope-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">Lifetime Software Licence Not Initialized</h2>
                  <p className="text-xs text-[#C5D0DF] mt-1">
                    Click Initialize to publish the default R250 ONCE-OFF — LIFETIME ACCESS software licence.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    setBusyId('init_plan');
                    try {
                      await ensureOwnerDefaults(ownerProfile.uid);
                      setFeedback('Published default R250 once-off lifetime licence.');
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="dope-btn-primary rounded-xl px-5 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Initialize R250 Lifetime Plan
                </button>
              </div>
            ) : (
              Object.values(planDrafts)
                .filter((p) => p.billingType === 'lifetime')
                .map((plan) => {
                const currencyPrefix = plan.currency.toUpperCase() === 'ZAR' ? 'R' : `${plan.currency.toUpperCase()} `;
                return (
                  <React.Fragment key={plan.id}>
                    <div className="lg:col-span-7 dope-card-elevated p-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <h2 className="font-display text-lg font-bold text-white">
                          Lifetime Software Licence Pricing
                        </h2>
                        <label className="inline-flex items-center gap-2 text-xs text-[#C5D0DF]">
                          <input
                            type="checkbox"
                            checked={plan.isActive}
                            onChange={(e) =>
                              setPlanDrafts((prev) => ({
                                ...prev,
                                [plan.id]: { ...plan, isActive: e.target.checked },
                              }))
                            }
                          />
                          <span>Active for Customers</span>
                        </label>
                      </div>

                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs text-[#C5D0DF] mb-1">Plan Title</label>
                          <input
                            type="text"
                            value={plan.name}
                            onChange={(e) =>
                              setPlanDrafts((prev) => ({
                                ...prev,
                                [plan.id]: { ...plan, name: e.target.value },
                              }))
                            }
                            className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm text-white"
                          />
                        </div>

                        <div>
                          <label className="block text-xs text-[#C5D0DF] mb-1">Tagline / VPS Disclaimer</label>
                          <input
                            type="text"
                            value={plan.tagline || ''}
                            onChange={(e) =>
                              setPlanDrafts((prev) => ({
                                ...prev,
                                [plan.id]: { ...plan, tagline: e.target.value },
                              }))
                            }
                            className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-xs text-white"
                          />
                        </div>

                        <div className="grid grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs text-[#C5D0DF] mb-1">Once-Off Price</label>
                            <input
                              type="number"
                              min="0"
                              value={plan.price}
                              onChange={(e) =>
                                setPlanDrafts((prev) => ({
                                  ...prev,
                                  [plan.id]: { ...plan, price: Number(e.target.value) },
                                }))
                              }
                              className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm font-mono tabular-nums text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-[#C5D0DF] mb-1">Currency</label>
                            <input
                              type="text"
                              value={plan.currency}
                              onChange={(e) =>
                                setPlanDrafts((prev) => ({
                                  ...prev,
                                  [plan.id]: { ...plan, currency: e.target.value.toUpperCase() },
                                }))
                              }
                              className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm font-mono text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-[#C5D0DF] mb-1">Max Brokers</label>
                            <input
                              type="number"
                              min="1"
                              max="50"
                              value={plan.maxBrokerAccounts}
                              onChange={(e) =>
                                setPlanDrafts((prev) => ({
                                  ...prev,
                                  [plan.id]: { ...plan, maxBrokerAccounts: Number(e.target.value) },
                                }))
                              }
                              className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm font-mono tabular-nums text-white"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs text-[#C5D0DF] mb-1">Included Benefits (one per line)</label>
                          <textarea
                            rows={5}
                            value={plan.benefits.join('\n')}
                            onChange={(e) =>
                              setPlanDrafts((prev) => ({
                                ...prev,
                                [plan.id]: { ...plan, benefits: e.target.value.split('\n') },
                              }))
                            }
                            className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-xs text-white"
                          />
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busyId === plan.id}
                        onClick={async () => {
                          setBusyId(plan.id);
                          setFeedback(null);
                          try {
                            await ownerUpdatePlan(plan);
                            setFeedback(`Updated once-off licence price to ${currencyPrefix}${plan.price.toLocaleString()}.`);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="dope-btn-primary w-full rounded-xl py-2.5 text-sm font-semibold inline-flex items-center justify-center gap-2 min-h-[44px]"
                      >
                        <Save className="w-4 h-4" />
                        <span>Save Lifetime Licence Price</span>
                      </button>
                    </div>

                    <div className="lg:col-span-5 dope-card p-6 space-y-4">
                      <p className="text-xs font-medium text-[#00B7FF]">Customer Screen Preview</p>
                      <h3 className="font-display text-lg font-bold text-white">{plan.name}</h3>
                      <div className="rounded-xl bg-[#05070D] border border-[#087BFF]/35 p-4">
                        <p className="font-display text-xl font-bold text-white tabular-nums">
                          {currencyPrefix}{plan.price.toLocaleString()} ONCE-OFF — LIFETIME ACCESS
                        </p>
                        <p className="text-xs text-[#C5D0DF] mt-1">
                          No recurring software subscription fees · VPS hosting separate
                        </p>
                      </div>
                      <ul className="space-y-2">
                        {plan.benefits.filter(Boolean).map((b, i) => (
                          <li key={i} className="flex items-start gap-2 text-xs text-[#C5D0DF]">
                            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </React.Fragment>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 6: BANK & SUPPORT */}
      {tab === 'bank' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusyId('bank');
            setErrorMsg(null);
            setFeedback(null);
            try {
              await ownerUpdateSystemSettings(bankDraft);
              setFeedback('Bank name, account holder, account number, branch code, and WhatsApp saved. Customers see these details immediately.');
            } catch (err) {
              setErrorMsg(err instanceof Error ? err.message : 'Unable to save banking settings.');
            } finally {
              setBusyId(null);
            }
          }}
          className="dope-card-elevated p-6 space-y-5 max-w-3xl"
        >
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-[#00B7FF]" />
            <div>
              <h2 className="font-display text-lg font-bold text-white">Bank Details &amp; WhatsApp Support</h2>
              <p className="text-xs text-[#C5D0DF]">
                Any updates saved here appear immediately on every customer&apos;s EFT Payment screen.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#C5D0DF] mb-1">Bank Name</label>
              <input
                type="text"
                required
                value={bankDraft.bankName}
                onChange={(e) => setBankDraft({ ...bankDraft, bankName: e.target.value })}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C5D0DF] mb-1">Account Holder</label>
              <input
                type="text"
                required
                value={bankDraft.accountHolder}
                onChange={(e) => setBankDraft({ ...bankDraft, accountHolder: e.target.value })}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C5D0DF] mb-1">Account Number</label>
              <input
                type="text"
                required
                value={bankDraft.accountNumber}
                onChange={(e) => setBankDraft({ ...bankDraft, accountNumber: e.target.value })}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C5D0DF] mb-1">Branch Code</label>
              <input
                type="text"
                required
                value={bankDraft.branchCode}
                onChange={(e) => setBankDraft({ ...bankDraft, branchCode: e.target.value })}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C5D0DF] mb-1">Account Type</label>
              <input
                type="text"
                required
                value={bankDraft.accountType}
                onChange={(e) => setBankDraft({ ...bankDraft, accountType: e.target.value })}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C5D0DF] mb-1">SWIFT / BIC (Optional)</label>
              <input
                type="text"
                value={bankDraft.swiftCode || ''}
                onChange={(e) => setBankDraft({ ...bankDraft, swiftCode: e.target.value })}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C5D0DF] mb-1">WhatsApp Support Number</label>
              <input
                type="text"
                required
                value={bankDraft.whatsappNumber}
                onChange={(e) => setBankDraft({ ...bankDraft, whatsappNumber: e.target.value })}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C5D0DF] mb-1">Support Email</label>
              <input
                type="email"
                value={bankDraft.supportEmail || ''}
                onChange={(e) => setBankDraft({ ...bankDraft, supportEmail: e.target.value })}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm text-white"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 text-xs text-[#C5D0DF]">
            <input
              type="checkbox"
              checked={bankDraft.maintenanceMode}
              onChange={(e) => setBankDraft({ ...bankDraft, maintenanceMode: e.target.checked })}
            />
            <span>Enable Platform Maintenance Mode</span>
          </label>

          <button
            type="submit"
            disabled={busyId === 'bank'}
            className="dope-btn-primary rounded-xl px-6 py-3 text-sm font-semibold inline-flex items-center gap-2 min-h-[46px]"
          >
            <Save className="w-4 h-4" />
            <span>Save Bank &amp; Support Settings</span>
          </button>
        </form>
      )}

      {/* TAB 7: ROBOTS */}
      {tab === 'robots' && (
        <div className="space-y-6">
          <div className="dope-card-elevated p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Master Robot Strategy Blueprint &amp; EA Downloads
                </h2>
                <p className="text-xs text-[#C5D0DF] mt-0.5">
                  Configure the default DOPE Institutional Confluence strategy (H1/M15 Trend + M5 Pullback + Partial TP1 + Breakeven + Trailing Stop) inside one combined MT4 &amp; MT5 EA file.
                </p>
              </div>
              <div className="flex flex-col items-start lg:items-end gap-2 shrink-0">
                <a
                  href={ownerEaDownloadPath}
                  download="DopeForeverScalperEA.mq5"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#087BFF]/45 bg-[#05070D] hover:border-[#00B7FF] px-4 py-2.5 text-xs font-semibold text-white min-h-[40px]"
                >
                  <Download className="w-3.5 h-3.5 text-[#00B7FF]" />
                  <span>Download Universal EA (MT4 &amp; MT5)</span>
                </a>
                <span className="text-[11px] text-[#C5D0DF]">
                  One combined file: use as <span className="font-mono text-white">.mq5</span> on MT5, or rename to <span className="font-mono text-white">.mq4</span> for MT4.
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-[#05070D] border border-white/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0 flex items-center gap-2 text-xs">
                <Link2 className="w-4 h-4 text-[#00B7FF] shrink-0" />
                <span className="text-[#C5D0DF] shrink-0">Direct Link:</span>
                <a
                  href={ownerEaDownloadPath}
                  download="DopeForeverScalperEA.mq5"
                  className="font-mono text-[#00B7FF] hover:underline truncate"
                >
                  {ownerEaDownloadUrl}
                </a>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyToClipboard(ownerEaDownloadUrl);
                  if (ok) {
                    setCopiedEaLink(true);
                    setTimeout(() => setCopiedEaLink(false), 2000);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#087BFF]/15 border border-[#087BFF]/35 hover:border-[#00B7FF] px-3 py-1.5 text-xs font-semibold text-white shrink-0"
              >
                {copiedEaLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-[#00B7FF]" />}
                <span>{copiedEaLink ? 'Link Copied' : 'Copy Download Link'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs text-[#C5D0DF] mb-1">Strategy Mode</label>
                <select
                  value={masterStrategyDraft.strategyMode}
                  onChange={(e) =>
                    setMasterStrategyDraft({
                      ...masterStrategyDraft,
                      strategyMode: e.target.value as StrategyMode,
                    })
                  }
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm text-white"
                >
                  <option value="hybrid" className="bg-[#0A1224]">Hybrid (Scalp + Trend)</option>
                  <option value="scalping" className="bg-[#0A1224]">Scalping (M5 Precision)</option>
                  <option value="trend" className="bg-[#0A1224]">Trend (M15/H1 Swing)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#C5D0DF] mb-1">Risk Per Trade (%)</label>
                <input
                  type="number"
                  step="0.25"
                  min="0.1"
                  max="10"
                  value={masterStrategyDraft.riskPercent}
                  onChange={(e) =>
                    setMasterStrategyDraft({
                      ...masterStrategyDraft,
                      riskPercent: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm font-mono text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-[#C5D0DF] mb-1">Stop-Loss (Pips)</label>
                <input
                  type="number"
                  min="5"
                  max="500"
                  value={masterStrategyDraft.stopLossPips}
                  onChange={(e) =>
                    setMasterStrategyDraft({
                      ...masterStrategyDraft,
                      stopLossPips: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm font-mono text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-[#C5D0DF] mb-1">Take-Profit (Pips)</label>
                <input
                  type="number"
                  min="5"
                  max="1000"
                  value={masterStrategyDraft.takeProfitPips}
                  onChange={(e) =>
                    setMasterStrategyDraft({
                      ...masterStrategyDraft,
                      takeProfitPips: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm font-mono text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-[#C5D0DF] mb-1">Max Positions</label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={masterStrategyDraft.maxPositions}
                  onChange={(e) =>
                    setMasterStrategyDraft({
                      ...masterStrategyDraft,
                      maxPositions: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm font-mono text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-[#C5D0DF] mb-1">Daily Loss Guard (%)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="25"
                  value={masterStrategyDraft.dailyLossLimitPercent}
                  onChange={(e) =>
                    setMasterStrategyDraft({
                      ...masterStrategyDraft,
                      dailyLossLimitPercent: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm font-mono text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-[#C5D0DF] mb-1">Max Spread (Pips)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="25"
                  value={masterStrategyDraft.maxSpreadPips}
                  onChange={(e) =>
                    setMasterStrategyDraft({
                      ...masterStrategyDraft,
                      maxSpreadPips: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm font-mono text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-[#C5D0DF] mb-1">Default Instruments</label>
                <input
                  type="text"
                  value={masterStrategyDraft.instrumentsText}
                  onChange={(e) =>
                    setMasterStrategyDraft({
                      ...masterStrategyDraft,
                      instrumentsText: e.target.value,
                    })
                  }
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-xs font-mono text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-[#C5D0DF]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={masterStrategyDraft.useAutoLot}
                  onChange={(e) =>
                    setMasterStrategyDraft({ ...masterStrategyDraft, useAutoLot: e.target.checked })
                  }
                />
                <span>Auto-Lot Equity Sizing</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={masterStrategyDraft.enableBreakeven}
                  onChange={(e) =>
                    setMasterStrategyDraft({ ...masterStrategyDraft, enableBreakeven: e.target.checked })
                  }
                />
                <span>Auto-Breakeven (+2p lock)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={masterStrategyDraft.enableTrailingStop}
                  onChange={(e) =>
                    setMasterStrategyDraft({ ...masterStrategyDraft, enableTrailingStop: e.target.checked })
                  }
                />
                <span>Trailing Stop</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={masterStrategyDraft.useSessionFilter}
                  onChange={(e) =>
                    setMasterStrategyDraft({ ...masterStrategyDraft, useSessionFilter: e.target.checked })
                  }
                />
                <span>London/NY Session Guard ({masterStrategyDraft.sessionStartHourUtc}:00–{masterStrategyDraft.sessionEndHourUtc}:00 UTC)</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={busyId === 'master_save' || busyId === 'master_push'}
                onClick={() => void handleSaveMasterStrategy(false)}
                className="inline-flex items-center gap-2 rounded-xl border border-[#087BFF]/45 bg-[#05070D] hover:border-[#00B7FF] px-4 py-2.5 text-xs font-semibold text-white min-h-[42px]"
              >
                <Save className="w-3.5 h-3.5 text-[#00B7FF]" />
                <span>{busyId === 'master_save' ? 'Saving...' : 'Save Master Defaults'}</span>
              </button>

              <button
                type="button"
                disabled={busyId === 'master_save' || busyId === 'master_push'}
                onClick={() => void handleSaveMasterStrategy(true)}
                className="dope-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold min-h-[42px]"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{busyId === 'master_push' ? 'Pushing...' : 'Save & Push Strategy to All Terminals'}</span>
              </button>
            </div>
          </div>

          <div className="dope-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Activity className="w-5 h-5 text-[#00B7FF]" />
                <h2 className="font-display text-lg font-bold text-white">Live Robot Fleet Monitor</h2>
              </div>
              <button
                type="button"
                onClick={() => void loadOwnerTerminals()}
                className="text-xs font-medium text-[#00B7FF] hover:underline"
              >
                Refresh Live Bridge
              </button>
            </div>

            {robots.length === 0 ? (
              <p className="text-sm text-[#C5D0DF]">
                No robot instances registered yet. Open HOME → METATRADER to link your own broker and launch DOPE FOREVER SCALPER EA.
              </p>
            ) : (
              <div className="divide-y divide-white/10">
                {robots.map((r) => {
                  const bridge = terminalSummary.terminals.find((t) => t.robotId === r.id);
                  const cust = users.find((u) => u.uid === r.userId);
                  return (
                    <div key={r.id} className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-white">
                            {cust ? `${cust.fullName}${cust.role === 'owner' ? ' (Owner)' : ''}` : r.userId}
                          </span>
                          <span className="text-xs font-mono text-[#00B7FF]">{r.platform}</span>
                          <span
                            className={`text-xs font-semibold ${
                              bridge?.connected ? 'text-emerald-400' : 'text-[#C5D0DF]'
                            }`}
                          >
                            · {bridge?.connected ? (bridge.desiredRunning ? 'RUNNING LIVE' : 'CONNECTED PAUSED') : 'OFFLINE'}
                          </span>
                        </div>
                        <p className="text-xs text-[#C5D0DF] font-mono tabular-nums">
                          Strategy: {r.strategyMode} · Risk: {r.riskPercent}% · SL/TP: {r.stopLossPips}/{r.takeProfitPips}p · Instruments: {r.instruments.join(', ')}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <div className="text-right font-mono text-xs tabular-nums">
                          <p className="text-white">
                            {bridge?.accountBalance !== null && bridge?.accountBalance !== undefined
                              ? `Bal: $${bridge.accountBalance.toFixed(2)}`
                              : 'Awaiting terminal'}
                          </p>
                          <p className="text-[#C5D0DF]/75">
                            {bridge?.lastHeartbeatAt
                              ? `Last beat: ${new Date(bridge.lastHeartbeatAt).toLocaleTimeString()}`
                              : 'No heartbeat'}
                          </p>
                        </div>

                        {bridge && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === `cmd_${r.id}`}
                              onClick={() => void handleOwnerRobotCommand(r.id, bridge.desiredRunning ? 'STOP' : 'START')}
                              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                                bridge.desiredRunning
                                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                                  : 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
                              }`}
                            >
                              {bridge.desiredRunning ? 'Pause' : 'Start'}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === `cmd_${r.id}`}
                              onClick={() => void handleOwnerRobotCommand(r.id, 'CLOSE_ALL')}
                              className="rounded-lg bg-red-500/20 text-red-200 border border-red-500/40 px-2.5 py-1.5 text-[11px] font-semibold"
                            >
                              Close All
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Proof Preview Modal */}
      {proofPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="dope-card-elevated max-w-2xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-display text-lg font-bold text-white truncate">
                Proof of Payment: {proofPreview.fileName}
              </h3>
              <button
                type="button"
                onClick={closeProofPreview}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#C5D0DF] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {proofPreview.mimeType.includes('pdf') ? (
              <iframe
                src={proofPreview.url}
                title="Payment Proof PDF"
                className="w-full h-96 rounded-xl border border-white/10 bg-white"
              />
            ) : (
              <img
                src={proofPreview.url}
                alt={proofPreview.fileName}
                className="max-h-[70vh] w-full object-contain rounded-xl border border-white/10 bg-[#05070D]"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
