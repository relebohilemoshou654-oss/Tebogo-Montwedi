import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Bell,
  Check,
  ChevronRight,
  Copy,
  Download,
  KeyRound,
  Link2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { copyToClipboard } from '../platform/capabilities';
import {
  acknowledgeActivationNotice,
  customerVerifyAndActivateKey,
  deleteRobotInstance,
  ownerIssueOwnerLicenceKey,
  queueRobotCommand,
  upsertRobotInstance,
} from '../services/firestoreService';
import type {
  BrokerAccount,
  LicenceRecord,
  LiveTelemetrySnapshot,
  RobotInstance,
  TradeActivityRecord,
  UserProfile,
} from '../types/trading';
import { BrandImage } from './BrandImage';
import { PWAInstallButton } from './PWAInstallButton';

const COVER_IMAGE_URL = '/src/assets/images/dope_blue_black_bull_cover_1796295644867.jpg';

interface CustomerDashboardProps {
  userProfile: UserProfile;
  licence: LicenceRecord | null;
  licences?: LicenceRecord[];
  brokers: BrokerAccount[];
  robots: RobotInstance[];
  trades: TradeActivityRecord[];
  isOwner?: boolean;
  onNavigate: (tab: 'broker' | 'robot' | 'vps' | 'plans' | 'payment') => void;
  onOpenOwnerCentre?: () => void;
}

export const CustomerDashboard: React.FC<CustomerDashboardProps> = ({
  userProfile,
  licence,
  licences = [],
  brokers,
  robots,
  trades,
  isOwner = false,
  onNavigate,
  onOpenOwnerCentre,
}) => {
  const isOwnerView = Boolean(isOwner || userProfile.role === 'owner');
  const [selectedRobotId, setSelectedRobotId] = useState<string>('');
  const [telemetry, setTelemetry] = useState<LiveTelemetrySnapshot | null>(null);
  const [loadingTelemetry, setLoadingTelemetry] = useState(false);
  const [commandBusy, setCommandBusy] = useState(false);
  const [activeFeedTab, setActiveFeedTab] = useState<'positions' | 'history'>('positions');
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);

  // ADD KEYS modal state (Licence Key Verification + MT4/MT5 Terminal Token)
  const [keysModalOpen, setKeysModalOpen] = useState(false);
  const [keysModalTab, setKeysModalTab] = useState<'licence' | 'terminal'>('licence');
  const [licenceKeyInput, setLicenceKeyInput] = useState('');
  const [verifyingKey, setVerifyingKey] = useState(false);
  const [keyVerifyMsg, setKeyVerifyMsg] = useState<string | null>(null);
  const [keyVerifyErr, setKeyVerifyErr] = useState<string | null>(null);
  const [issuedOwnerKey, setIssuedOwnerKey] = useState<string | null>(null);
  const [issuingOwnerKey, setIssuingOwnerKey] = useState(false);
  const [copiedOwnerKey, setCopiedOwnerKey] = useState(false);

  const [provisionedSecret, setProvisionedSecret] = useState<{
    token: string;
    endpointUrl: string;
  } | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedEaLink, setCopiedEaLink] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const activeRobot = useMemo(() => {
    if (robots.length === 0) return null;
    return robots.find((r) => r.id === selectedRobotId) || robots[0];
  }, [robots, selectedRobotId]);

  const linkedBroker = useMemo(() => {
    if (!activeRobot) return brokers[0] || null;
    return brokers.find((b) => b.id === activeRobot.brokerAccountId) || brokers[0] || null;
  }, [activeRobot, brokers]);

  const fetchTelemetry = useCallback(async () => {
    if (!activeRobot) {
      setTelemetry(null);
      return;
    }
    setLoadingTelemetry(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) return;
      const res = await fetch(`/api/ea/telemetry/${encodeURIComponent(activeRobot.id)}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as LiveTelemetrySnapshot;
        setTelemetry(data);
      }
    } catch {
      // Honest offline fallback
    } finally {
      setLoadingTelemetry(false);
    }
  }, [activeRobot]);

  useEffect(() => {
    void fetchTelemetry();
    if (!activeRobot) return;
    const timer = window.setInterval(() => {
      void fetchTelemetry();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [activeRobot, fetchTelemetry]);

  const handleCreateDefaultRobot = async (broker: BrokerAccount) => {
    setActionErr(null);
    setActionMsg(null);
    setCommandBusy(true);
    try {
      const newId = await upsertRobotInstance({
        userId: userProfile.uid,
        brokerAccountId: broker.id,
        platform: broker.platform,
        desiredRunning: false,
        connectionState: 'awaiting_terminal',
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
      });
      setSelectedRobotId(newId);
      setActionMsg('DOPE FOREVER SCALPER EA initialized. Open ADD KEYS → Terminal Token to pair your MT4/MT5 terminal.');
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to initialize robot instance.');
    } finally {
      setCommandBusy(false);
    }
  };

  const handleToggleRunning = async (targetRun: boolean) => {
    if (!activeRobot) {
      if (brokers[0]) {
        await handleCreateDefaultRobot(brokers[0]);
      } else {
        onNavigate('broker');
      }
      return;
    }

    setActionErr(null);
    setActionMsg(null);
    setCommandBusy(true);
    try {
      await upsertRobotInstance({
        userId: userProfile.uid,
        existingId: activeRobot.id,
        brokerAccountId: activeRobot.brokerAccountId,
        platform: activeRobot.platform,
        desiredRunning: targetRun,
        connectionState: telemetry?.connected
          ? targetRun
            ? 'online'
            : 'paused'
          : 'awaiting_terminal',
        strategyMode: activeRobot.strategyMode,
        riskProfile: activeRobot.riskProfile,
        riskPercent: activeRobot.riskPercent,
        fixedLotSize: activeRobot.fixedLotSize,
        useAutoLot: activeRobot.useAutoLot,
        maxPositions: activeRobot.maxPositions,
        stopLossPips: activeRobot.stopLossPips,
        takeProfitPips: activeRobot.takeProfitPips,
        dailyLossLimitPercent: activeRobot.dailyLossLimitPercent,
        instruments: activeRobot.instruments,
        tokenPrefix: activeRobot.tokenPrefix,
      });

      const cmd = targetRun ? 'START' : 'STOP';
      await queueRobotCommand({
        userId: userProfile.uid,
        robotId: activeRobot.id,
        command: cmd,
      });

      const idToken = await auth.currentUser?.getIdToken();
      if (idToken) {
        await fetch('/api/ea/sync-command', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            robotId: activeRobot.id,
            command: cmd,
            desiredRunning: targetRun,
          }),
        });
      }

      setActionMsg(
        telemetry?.connected
          ? `Command ${cmd} queued for your live Cloud EA terminal.`
          : `Robot state set to ${cmd}. Pair your 24/7 MT4/MT5 Cloud EA Host or VPS to execute trades while you control from Android & iOS.`
      );
      await fetchTelemetry();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Failed to issue robot command.');
    } finally {
      setCommandBusy(false);
    }
  };

  const handleRemoveRobot = async () => {
    if (!activeRobot) return;
    setActionErr(null);
    setCommandBusy(true);
    try {
      await deleteRobotInstance(activeRobot.id);
      setSelectedRobotId('');
      setConfirmRemoveOpen(false);
      setActionMsg('Robot instance removed from connected list.');
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to remove robot instance.');
    } finally {
      setCommandBusy(false);
    }
  };

  const handleSwitchPlatform = async (newPlatform: 'MT4' | 'MT5') => {
    if (!activeRobot || activeRobot.platform === newPlatform) return;
    setCommandBusy(true);
    try {
      await upsertRobotInstance({
        userId: userProfile.uid,
        existingId: activeRobot.id,
        brokerAccountId: activeRobot.brokerAccountId,
        platform: newPlatform,
        desiredRunning: activeRobot.desiredRunning,
        connectionState: activeRobot.connectionState,
        strategyMode: activeRobot.strategyMode,
        riskProfile: activeRobot.riskProfile,
        riskPercent: activeRobot.riskPercent,
        fixedLotSize: activeRobot.fixedLotSize,
        useAutoLot: activeRobot.useAutoLot,
        maxPositions: activeRobot.maxPositions,
        stopLossPips: activeRobot.stopLossPips,
        takeProfitPips: activeRobot.takeProfitPips,
        dailyLossLimitPercent: activeRobot.dailyLossLimitPercent,
        instruments: activeRobot.instruments,
        tokenPrefix: activeRobot.tokenPrefix,
      });
    } finally {
      setCommandBusy(false);
    }
  };

  const handleVerifyLicenceKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyVerifyErr(null);
    setKeyVerifyMsg(null);
    if (licenceKeyInput.trim().length < 12) {
      setKeyVerifyErr('Enter your complete DOPE-XXXX-XXXX-XXXX-XXXX licence key.');
      return;
    }
    setVerifyingKey(true);
    try {
      const res = await customerVerifyAndActivateKey({
        userId: userProfile.uid,
        activationKey: licenceKeyInput,
        candidateLicences: licences,
      });
      setLicenceKeyInput('');
      setKeyVerifyMsg(`Licence verified (${res.planName}). Account binding active.`);
    } catch (err) {
      setKeyVerifyErr(err instanceof Error ? err.message : 'Key verification failed.');
    } finally {
      setVerifyingKey(false);
    }
  };

  const handleProvisionToken = async () => {
    if (!activeRobot) return;
    const licenceRefKey = licence?.keyPrefix || userProfile.licenceId || 'ACTIVE_ACCOUNT';
    setActionErr(null);
    setCommandBusy(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Please sign in again.');

      const res = await fetch('/api/ea/provision-token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          robotId: activeRobot.id,
          licenceKey: licenceRefKey,
          platform: activeRobot.platform,
          symbolFormat: linkedBroker?.symbolFormat || 'standard',
          symbolAffix: linkedBroker?.symbolAffix || '',
          strategyConfig: {
            strategyMode: activeRobot.strategyMode,
            riskProfile: activeRobot.riskProfile,
            riskPercent: activeRobot.riskPercent,
            fixedLotSize: activeRobot.fixedLotSize,
            useAutoLot: activeRobot.useAutoLot,
            maxPositions: activeRobot.maxPositions,
            stopLossPips: activeRobot.stopLossPips,
            takeProfitPips: activeRobot.takeProfitPips,
            dailyLossLimitPercent: activeRobot.dailyLossLimitPercent,
            instruments: activeRobot.instruments,
          },
        }),
      });
      const data = (await res.json()) as {
        terminalToken?: string;
        tokenPrefix?: string;
        endpointUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.terminalToken) {
        throw new Error(data.error || 'Failed to provision terminal token.');
      }

      await upsertRobotInstance({
        userId: userProfile.uid,
        existingId: activeRobot.id,
        brokerAccountId: activeRobot.brokerAccountId,
        platform: activeRobot.platform,
        desiredRunning: activeRobot.desiredRunning,
        connectionState: 'awaiting_terminal',
        strategyMode: activeRobot.strategyMode,
        riskProfile: activeRobot.riskProfile,
        riskPercent: activeRobot.riskPercent,
        fixedLotSize: activeRobot.fixedLotSize,
        useAutoLot: activeRobot.useAutoLot,
        maxPositions: activeRobot.maxPositions,
        stopLossPips: activeRobot.stopLossPips,
        takeProfitPips: activeRobot.takeProfitPips,
        dailyLossLimitPercent: activeRobot.dailyLossLimitPercent,
        instruments: activeRobot.instruments,
        tokenPrefix: data.tokenPrefix,
      });

      setProvisionedSecret({
        token: data.terminalToken,
        endpointUrl: data.endpointUrl || `${window.location.origin}/api/ea`,
      });
      await fetchTelemetry();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to generate terminal key.');
    } finally {
      setCommandBusy(false);
    }
  };

  const eaFilename = activeRobot?.platform === 'MT4' ? 'DopeForeverScalperEA.mq4' : 'DopeForeverScalperEA.mq5';
  const eaDownloadPath = `/download/${eaFilename}`;
  const eaDownloadUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${eaDownloadPath}` : eaDownloadPath;

  const handleCloseAllOpenTrades = async () => {
    if (!activeRobot) return;
    setActionErr(null);
    setActionMsg(null);
    setCommandBusy(true);
    try {
      await queueRobotCommand({
        userId: userProfile.uid,
        robotId: activeRobot.id,
        command: 'CLOSE_ALL',
      });
      const idToken = await auth.currentUser?.getIdToken();
      if (idToken) {
        await fetch('/api/ea/sync-command', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            robotId: activeRobot.id,
            command: 'CLOSE_ALL',
          }),
        });
      }
      setActionMsg('Emergency CLOSE_ALL queued — your live MT4/MT5 EA will close open positions on next heartbeat.');
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to queue CLOSE_ALL.');
    } finally {
      setCommandBusy(false);
    }
  };

  const isLiveConnected = Boolean(telemetry?.connected);
  const isArmed = Boolean(activeRobot?.desiredRunning);
  const openPositions = telemetry?.openPositions || [];
  const closedTrades = [
    ...(telemetry?.recentTrades || []),
    ...trades
      .filter((t) => t.state === 'closed')
      .map((t) => ({
        ticket: t.ticket,
        symbol: t.symbol,
        side: t.side,
        lots: t.lots,
        openPrice: t.openPrice,
        closePrice: t.closePrice ?? t.openPrice,
        profit: t.profit,
        openedAt: t.openedAt,
        closedAt: t.closedAt || t.openedAt,
      })),
  ];

  const balanceDisplay =
    telemetry?.accountBalance !== null && telemetry?.accountBalance !== undefined
      ? `$${telemetry.accountBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : 'Awaiting EA';
  const equityDisplay =
    telemetry?.accountEquity !== null && telemetry?.accountEquity !== undefined
      ? `$${telemetry.accountEquity.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : 'Awaiting EA';
  const dailyPnlValue = telemetry?.dailyProfitLoss;
  const dailyPnlDisplay =
    dailyPnlValue !== null && dailyPnlValue !== undefined
      ? `${dailyPnlValue >= 0 ? '+' : ''}$${dailyPnlValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : '—';

  const licenceExpiryLabel = licence?.expiresAt
    ? licence.expiresAt === 'PERMANENT_LIFETIME'
      ? 'Permanent Owner'
      : licence.expiresAt === 'LIFETIME'
      ? 'Lifetime'
      : new Date(licence.expiresAt).toLocaleDateString()
    : 'N/A';

  return (
    <div className="space-y-6">
      {userProfile.activationNotified && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Bell className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-white">Licence &amp; Account Activated</p>
              <p className="text-xs text-emerald-200 mt-0.5">
                {userProfile.activationMessage ||
                  'Your licence is active. Connect your MT4/MT5 broker terminal to start trading.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => acknowledgeActivationNotice(userProfile.uid)}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-emerald-200 hover:bg-emerald-500/20"
            aria-label="Dismiss activation notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Layout: Customers see only the signature Robot Card; Owner sees full split with Telemetry & Live Execution */}
      <div className={isOwnerView ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start' : 'max-w-md mx-auto w-full'}>
        {/* Signature Reference-Style Robot Portal */}
        <section className={`${isOwnerView ? 'lg:col-span-5 ' : ''}dope-card-elevated overflow-hidden`}>
          {/* Hero Cover Banner with Overlapping Circular Avatar */}
          <div className="relative bg-[#05070D]">
            <div className="h-56 sm:h-64 w-full overflow-hidden flex items-center justify-center bg-[#05070D]">
              <BrandImage
                src={COVER_IMAGE_URL}
                alt="DOPE CLOUD TRADING — Blue & Black Bull Cover"
                className="w-full h-full object-cover object-center"
                fallbackLabel="DOPE FOREVER SCALPER EA"
              />
            </div>
            <div className="h-12 bg-gradient-to-t from-[#0A1224] via-[#0A1224]/85 to-transparent -mt-12 relative z-10 pointer-events-none" />
            <div className="absolute -bottom-7 left-5 z-20">
              <div className="w-16 h-16 rounded-full p-0.5 bg-gradient-to-br from-[#00B7FF] to-[#087BFF] shadow-[0_0_24px_rgba(0,183,255,0.45)] ring-4 ring-[#0A1224]">
                <BrandImage
                  src={COVER_IMAGE_URL}
                  alt="DOPE Robot Avatar"
                  className="w-full h-full rounded-full object-cover"
                  fallbackLabel="EA"
                />
              </div>
            </div>
          </div>

          <div className="px-5 sm:px-6 pt-10 pb-6 space-y-6">
            {/* Centered Robot Identity Header */}
            <div className="text-center space-y-1">
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[0.12em] uppercase text-white">
                DOPE FOREVER SCALPER EA
              </h1>
              <p className="text-xs font-medium tracking-wide text-[#C5D0DF]">
                ~ DOPE CLOUD TRADING · ANDROID &amp; iOS
              </p>
              <p
                className={`text-[11px] font-medium pt-1 ${
                  isLiveConnected
                    ? isArmed
                      ? 'text-emerald-400'
                      : 'text-amber-300'
                    : 'text-[#C5D0DF]/75'
                }`}
              >
                {isLiveConnected
                  ? isArmed
                    ? 'Online · Live Terminal Running'
                    : 'Connected · Terminal Paused'
                  : telemetry?.provisioned
                  ? 'Offline · Awaiting MT4/MT5 Cloud EA Heartbeat'
                  : 'Offline · Pair MetaTrader Cloud Host Below'}
              </p>
            </div>

            {/* 3 Circular Action Buttons Row: Quotes | Trade / Running | Remove */}
            <div className="grid grid-cols-3 gap-3 max-w-sm mx-auto">
              <button
                type="button"
                onClick={() => onNavigate('robot')}
                className="dope-circle-action h-24 rounded-full flex flex-col items-center justify-center gap-1.5 px-2 text-white"
              >
                <Sparkles className="w-5 h-5 text-[#00B7FF]" />
                <span className="text-xs font-medium">Quotes</span>
              </button>

              <button
                type="button"
                disabled={commandBusy}
                onClick={() => handleToggleRunning(!isArmed)}
                className={`h-24 rounded-full flex flex-col items-center justify-center gap-1.5 px-2 text-white transition-all ${
                  isArmed ? 'dope-circle-action-running' : 'dope-circle-action'
                }`}
              >
                {isArmed ? (
                  <Pause className="w-5 h-5 text-emerald-300" />
                ) : (
                  <Play className="w-5 h-5 text-[#00B7FF]" />
                )}
                <span className="text-xs font-semibold">
                  {isArmed ? 'Running' : 'Trade'}
                </span>
              </button>

              <button
                type="button"
                disabled={commandBusy}
                onClick={() => {
                  if (!activeRobot) {
                    setActionErr('No robot instance connected to remove yet.');
                    return;
                  }
                  setConfirmRemoveOpen((prev) => !prev);
                }}
                className="dope-circle-action h-24 rounded-full flex flex-col items-center justify-center gap-1.5 px-2 text-white"
              >
                <Trash2 className="w-5 h-5 text-red-400" />
                <span className="text-xs font-medium">Remove</span>
              </button>
            </div>

            {confirmRemoveOpen && activeRobot && (
              <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 space-y-3 text-xs">
                <p className="text-red-100 font-medium">
                  Disconnect and remove {activeRobot.robotName} ({activeRobot.platform}) from your robot list?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={commandBusy}
                    onClick={() => void handleRemoveRobot()}
                    className="rounded-xl bg-red-600 hover:bg-red-500 px-3.5 py-2 font-semibold text-white min-h-[36px]"
                  >
                    Confirm Remove
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveOpen(false)}
                    className="rounded-xl border border-white/15 bg-[#05070D] px-3.5 py-2 font-medium text-[#C5D0DF] hover:text-white min-h-[36px]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {actionErr && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
                {actionErr}
              </div>
            )}
            {actionMsg && (
              <div className="rounded-xl border border-[#087BFF]/40 bg-[#087BFF]/10 px-4 py-3 text-xs text-white">
                {actionMsg}
              </div>
            )}

            {/* CONNECTED ROBOTS: Pill Rows */}
            <div className="space-y-3 pt-1">
              <p className="text-center text-[11px] font-semibold tracking-[0.2em] uppercase text-[#C5D0DF]/80">
                CONNECTED ROBOTS:
              </p>

              {robots.length === 0 ? (
                <button
                  type="button"
                  disabled={commandBusy}
                  onClick={() => {
                    if (brokers[0]) {
                      void handleCreateDefaultRobot(brokers[0]);
                    } else {
                      onNavigate('broker');
                    }
                  }}
                  className="dope-pill-row w-full rounded-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:border-[#00B7FF] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full overflow-hidden border border-[#00B7FF]/60 shrink-0">
                      <BrandImage
                        src={COVER_IMAGE_URL}
                        alt="DOPE FOREVER SCALPER EA"
                        className="w-full h-full object-cover"
                        fallbackLabel="EA"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold tracking-wide text-white truncate">
                        {brokers[0] ? 'INITIALIZE DOPE FOREVER SCALPER EA' : 'CONNECT METATRADER BROKER'}
                      </p>
                      <p className="text-[11px] text-[#C5D0DF] truncate">
                        {brokers[0]
                          ? `Tap to link ${brokers[0].brokerName} (${brokers[0].platform})`
                          : 'Add Exness, XM, or any MT4/MT5 broker account'}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#00B7FF] shrink-0" />
                </button>
              ) : (
                <div className="space-y-2.5">
                  {robots.map((rob) => {
                    const br = brokers.find((b) => b.id === rob.brokerAccountId);
                    const isSelected = activeRobot?.id === rob.id;
                    return (
                      <button
                        key={rob.id}
                        type="button"
                        onClick={() => setSelectedRobotId(rob.id)}
                        className={`dope-pill-row w-full rounded-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-all ${
                          isSelected ? 'ring-2 ring-[#00B7FF]' : 'opacity-85 hover:opacity-100'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full overflow-hidden border border-[#00B7FF]/70 shrink-0">
                            <BrandImage
                              src={COVER_IMAGE_URL}
                              alt="Robot"
                              className="w-full h-full object-cover"
                              fallbackLabel="EA"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold tracking-wide text-white truncate">
                              {rob.robotName}
                            </p>
                            <p className="text-[11px] text-[#C5D0DF] truncate font-mono">
                              {br ? `${br.brokerName} (${rob.platform})` : rob.platform} ·{' '}
                              {isSelected && isLiveConnected
                                ? rob.desiredRunning
                                  ? 'Running'
                                  : 'Connected'
                                : 'Awaiting Terminal'}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#00B7FF] shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}

              {/* ADD KEYS Action Pill Row */}
              <button
                type="button"
                onClick={() => {
                  setKeysModalTab(activeRobot ? 'terminal' : 'licence');
                  setKeyVerifyErr(null);
                  setKeyVerifyMsg(null);
                  setKeysModalOpen(true);
                }}
                className="dope-pill-row w-full rounded-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:border-[#00B7FF] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#087BFF] to-[#00B7FF] flex items-center justify-center text-white shrink-0 shadow-[0_0_16px_rgba(0,183,255,0.45)]">
                    <Plus className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold tracking-wider uppercase text-white">
                      ADD KEYS
                    </p>
                    <p className="text-xs text-[#C5D0DF] truncate">
                      Have a valid License Key or MT5 Token
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#00B7FF] shrink-0" />
              </button>

              {/* Install Robot App Pill Row */}
              <PWAInstallButton variant="card" />
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN (Owner Only): Live Telemetry, Platform Switch, Open Positions & History */}
        {isOwnerView && (
        <section className="lg:col-span-7 space-y-6">
          {/* 4-column Telemetry KPI Row */}
          <div className="grid grid-cols-2 gap-4">
            <div className="dope-card p-5">
              <p className="text-xs text-[#C5D0DF]">Account Balance</p>
              <p className="mt-2 font-mono text-xl sm:text-2xl font-bold text-white tabular-nums">
                {balanceDisplay}
              </p>
              <p className="mt-1 text-xs text-[#C5D0DF]/75 truncate">
                {linkedBroker ? `${linkedBroker.brokerName} · ${linkedBroker.accountType}` : 'No broker linked'}
              </p>
            </div>

            <div className="dope-card p-5">
              <p className="text-xs text-[#C5D0DF]">Account Equity</p>
              <p className="mt-2 font-mono text-xl sm:text-2xl font-bold text-white tabular-nums">
                {equityDisplay}
              </p>
              <p className="mt-1 text-xs text-[#C5D0DF]/75">
                {isLiveConnected ? 'Live terminal feed' : 'Requires live EA heartbeat'}
              </p>
            </div>

            <div className="dope-card p-5">
              <p className="text-xs text-[#C5D0DF]">Daily Profit / Loss</p>
              <p
                className={`mt-2 font-mono text-xl sm:text-2xl font-bold tabular-nums ${
                  dailyPnlValue === null || dailyPnlValue === undefined
                    ? 'text-white'
                    : dailyPnlValue >= 0
                    ? 'text-emerald-400'
                    : 'text-red-400'
                }`}
              >
                {dailyPnlDisplay}
              </p>
              <p className="mt-1 text-xs text-[#C5D0DF]/75">
                Daily stop: {activeRobot ? `${activeRobot.dailyLossLimitPercent}%` : '4.0%'}
              </p>
            </div>

            <div className="dope-card p-5">
              <p className="text-xs text-[#C5D0DF]">Risk &amp; Lot Config</p>
              <p className="mt-2 font-mono text-xl sm:text-2xl font-bold text-[#00B7FF] tabular-nums">
                {activeRobot
                  ? activeRobot.useAutoLot
                    ? `${activeRobot.riskPercent}% Risk`
                    : `${activeRobot.fixedLotSize} Lots`
                  : '1.5% Risk'}
              </p>
              <p className="mt-1 text-xs text-[#C5D0DF]/75">
                Max positions: {activeRobot ? activeRobot.maxPositions : 3}
              </p>
            </div>
          </div>

          {/* Terminal Bridge Bar & Quick Tools */}
          <div className="dope-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  Android &amp; iOS Cloud Robot Bridge
                </h2>
                <p className="text-xs text-[#C5D0DF] font-mono mt-0.5 tabular-nums">
                  {telemetry?.lastHeartbeatAt
                    ? `Last heartbeat: ${new Date(telemetry.lastHeartbeatAt).toLocaleTimeString()} · Build ${telemetry.terminalBuild || '—'}`
                    : 'Awaiting 24/7 MT4/MT5 Cloud EA Host heartbeat'}
                </p>
              </div>
              {activeRobot && (
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#05070D] border border-[#087BFF]/25">
                  {(['MT4', 'MT5'] as const).map((plat) => (
                    <button
                      key={plat}
                      type="button"
                      onClick={() => void handleSwitchPlatform(plat)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                        activeRobot.platform === plat
                          ? 'bg-[#087BFF] text-white'
                          : 'text-[#C5D0DF] hover:text-white'
                      }`}
                    >
                      {plat}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <PWAInstallButton />

              <button
                type="button"
                disabled={!activeRobot || commandBusy}
                onClick={handleProvisionToken}
                className="inline-flex items-center gap-2 rounded-xl border border-[#087BFF]/40 bg-[#05070D] hover:border-[#00B7FF] px-4 py-2.5 text-xs font-semibold text-white min-h-[42px] disabled:opacity-50"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#00B7FF]" />
                <span>{activeRobot?.tokenPrefix ? 'Rotate Terminal Token' : 'Provision Terminal Token'}</span>
              </button>

              <a
                href={eaDownloadPath}
                download={eaFilename}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#05070D] hover:border-[#087BFF] px-4 py-2.5 text-xs font-semibold text-[#C5D0DF] hover:text-white min-h-[42px]"
              >
                <Download className="w-3.5 h-3.5 text-[#00B7FF]" />
                <span>Download Universal EA (MT4 &amp; MT5)</span>
              </a>

              <button
                type="button"
                onClick={() => onNavigate('vps')}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#05070D] hover:border-[#087BFF] px-4 py-2.5 text-xs font-semibold text-[#C5D0DF] hover:text-white min-h-[42px]"
              >
                <Server className="w-3.5 h-3.5 text-[#00B7FF]" />
                <span>Cloud VPS</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('broker')}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#05070D] hover:border-[#087BFF] px-4 py-2.5 text-xs font-semibold text-[#C5D0DF] hover:text-white min-h-[42px]"
              >
                <Link2 className="w-3.5 h-3.5 text-[#00B7FF]" />
                <span>MetaTrader Setup</span>
              </button>
            </div>

            <div className="rounded-xl bg-[#05070D]/80 border border-[#087BFF]/20 px-4 py-3 text-xs text-[#C5D0DF] leading-relaxed">
              <strong className="text-white">Built for Android &amp; iOS:</strong> Control trades, risk, and symbols directly from your phone. Pair once with a 24/7 Cloud EA Host / VPS so your robot executes trades continuously even when your phone is locked, and view live orders in MetaTrader 4/5 Mobile.
            </div>

            {licence && (
              <div className="rounded-xl bg-[#05070D] border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-mono text-[#C5D0DF]">
                  Licence: <span className="text-white font-semibold">{licence.keyPrefix}</span>
                </div>
                <div className="text-[#C5D0DF]">
                  {licence.planName} · <span className="text-emerald-400 font-semibold">{licenceExpiryLabel}</span>
                </div>
              </div>
            )}
          </div>

          {/* Open Positions & Trading History */}
          <div className="dope-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#05070D] border border-white/10">
                <button
                  type="button"
                  onClick={() => setActiveFeedTab('positions')}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    activeFeedTab === 'positions'
                      ? 'bg-[#087BFF] text-white'
                      : 'text-[#C5D0DF] hover:text-white'
                  }`}
                >
                  Open Positions ({openPositions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFeedTab('history')}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    activeFeedTab === 'history'
                      ? 'bg-[#087BFF] text-white'
                      : 'text-[#C5D0DF] hover:text-white'
                  }`}
                >
                  Trading History ({closedTrades.length})
                </button>
              </div>

              <div className="flex items-center gap-3">
                {openPositions.length > 0 && activeRobot && (
                  <button
                    type="button"
                    disabled={commandBusy}
                    onClick={() => void handleCloseAllOpenTrades()}
                    className="rounded-lg border border-red-500/45 bg-red-500/15 hover:bg-red-500/25 px-2.5 py-1 text-[11px] font-semibold text-red-200"
                  >
                    Close All
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('robot')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#00B7FF] hover:underline"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Symbols &amp; Rules</span>
                </button>
                <button
                  type="button"
                  onClick={() => void fetchTelemetry()}
                  disabled={loadingTelemetry}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C5D0DF] hover:text-white min-h-[36px]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingTelemetry ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {activeFeedTab === 'positions' ? (
              openPositions.length === 0 ? (
                <div className="py-10 text-center space-y-2 border-t border-white/10">
                  <Activity className="w-7 h-7 text-[#00B7FF]/70 mx-auto" />
                  <p className="text-sm font-medium text-white">No Live Open Positions</p>
                  <p className="text-xs text-[#C5D0DF] max-w-md mx-auto">
                    {isLiveConnected
                      ? 'Your connected terminal currently holds 0 open market positions.'
                      : 'Open positions appear here only when an authenticated Windows MT4/MT5 terminal reports live orders.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto border-t border-white/10">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-[#C5D0DF]">
                        <th className="py-3 pr-4 font-medium">Ticket</th>
                        <th className="py-3 pr-4 font-medium">Symbol</th>
                        <th className="py-3 pr-4 font-medium">Side</th>
                        <th className="py-3 pr-4 font-medium text-right">Lots</th>
                        <th className="py-3 pr-4 font-medium text-right">Open</th>
                        <th className="py-3 font-medium text-right">Profit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10 font-mono tabular-nums">
                      {openPositions.map((pos) => (
                        <tr key={pos.ticket} className="hover:bg-white/[0.02]">
                          <td className="py-3 pr-4 text-[#C5D0DF]">{pos.ticket}</td>
                          <td className="py-3 pr-4 font-semibold text-white">{pos.symbol}</td>
                          <td className={`py-3 pr-4 font-semibold ${pos.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'}`}>
                            {pos.side}
                          </td>
                          <td className="py-3 pr-4 text-right text-white">{pos.lots.toFixed(2)}</td>
                          <td className="py-3 pr-4 text-right text-[#C5D0DF]">{pos.openPrice}</td>
                          <td className={`py-3 text-right font-semibold ${pos.profit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                            {pos.profit >= 0 ? '+' : ''}${pos.profit.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : closedTrades.length === 0 ? (
              <div className="py-10 text-center space-y-2 border-t border-white/10">
                <Terminal className="w-7 h-7 text-[#00B7FF]/70 mx-auto" />
                <p className="text-sm font-medium text-white">No Closed Trade History</p>
                <p className="text-xs text-[#C5D0DF] max-w-md mx-auto">
                  Executed and closed trades reported by your running MT4/MT5 Expert Advisor will be logged here with exact prices and net profit.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto border-t border-white/10">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[#C5D0DF]">
                      <th className="py-3 pr-4 font-medium">Ticket</th>
                      <th className="py-3 pr-4 font-medium">Symbol</th>
                      <th className="py-3 pr-4 font-medium">Side</th>
                      <th className="py-3 pr-4 font-medium text-right">Lots</th>
                      <th className="py-3 pr-4 font-medium text-right">Close</th>
                      <th className="py-3 font-medium text-right">Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10 font-mono tabular-nums">
                    {closedTrades.map((tr) => (
                      <tr key={tr.ticket} className="hover:bg-white/[0.02]">
                        <td className="py-3 pr-4 text-[#C5D0DF]">{tr.ticket}</td>
                        <td className="py-3 pr-4 font-semibold text-white">{tr.symbol}</td>
                        <td className={`py-3 pr-4 font-semibold ${tr.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'}`}>
                          {tr.side}
                        </td>
                        <td className="py-3 pr-4 text-right text-white">{tr.lots.toFixed(2)}</td>
                        <td className="py-3 pr-4 text-right text-[#C5D0DF]">{tr.closePrice}</td>
                        <td className={`py-3 text-right font-semibold ${tr.profit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {tr.profit >= 0 ? '+' : ''}${tr.profit.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
        )}
      </div>

      {/* ADD KEYS Modal (Licence Key Activation + MT4/MT5 Terminal Token) */}
      {keysModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="dope-card-elevated max-w-md w-full p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-5 h-5 text-[#00B7FF]" />
                <div>
                  <h3 className="font-display text-lg font-bold text-white">ADD KEYS</h3>
                  <p className="text-xs text-[#C5D0DF]">
                    Activate a License Key or pair your MT4/MT5 terminal
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setKeysModalOpen(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#C5D0DF] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#05070D] border border-white/10">
              <button
                type="button"
                onClick={() => setKeysModalTab('licence')}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                  keysModalTab === 'licence' ? 'bg-[#087BFF] text-white' : 'text-[#C5D0DF]'
                }`}
              >
                License Key
              </button>
              <button
                type="button"
                onClick={() => setKeysModalTab('terminal')}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                  keysModalTab === 'terminal' ? 'bg-[#087BFF] text-white' : 'text-[#C5D0DF]'
                }`}
              >
                MT5 Terminal Key
              </button>
            </div>

            {keysModalTab === 'licence' ? (
              <div className="space-y-4">
                {licence && (
                  <div className="rounded-xl border border-[#087BFF]/35 bg-[#05070D] p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">{licence.planName}</span>
                      <span className="text-emerald-400 font-semibold uppercase">{licence.status}</span>
                    </div>
                    <p className="font-mono text-[#00B7FF]">{licence.keyPrefix}</p>
                    <p className="text-[#C5D0DF]/80">
                      For security, full keys are hashed after issuance and never stored in plaintext.
                    </p>
                  </div>
                )}

                {userProfile.role === 'owner' && (
                  <div className="rounded-xl border border-[#00B7FF]/35 bg-[#087BFF]/10 p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">Owner Permanent Key</span>
                      {onOpenOwnerCentre && (
                        <button
                          type="button"
                          onClick={() => {
                            setKeysModalOpen(false);
                            onOpenOwnerCentre();
                          }}
                          className="text-[#00B7FF] font-semibold hover:underline"
                        >
                          Open Owner Centre
                        </button>
                      )}
                    </div>
                    {issuedOwnerKey ? (
                      <div className="flex items-center gap-2 rounded-lg bg-[#05070D] border border-emerald-500/40 p-2.5">
                        <code className="font-mono text-xs font-bold text-white flex-1 break-all">
                          {issuedOwnerKey}
                        </code>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyToClipboard(issuedOwnerKey);
                            if (ok) {
                              setCopiedOwnerKey(true);
                              setTimeout(() => setCopiedOwnerKey(false), 2000);
                            }
                          }}
                          className="rounded-lg bg-[#087BFF] px-2.5 py-1.5 text-[11px] font-semibold text-white shrink-0 inline-flex items-center gap-1"
                        >
                          {copiedOwnerKey ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedOwnerKey ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={issuingOwnerKey}
                        onClick={async () => {
                          setKeyVerifyErr(null);
                          setIssuingOwnerKey(true);
                          try {
                            const res = await ownerIssueOwnerLicenceKey(userProfile);
                            setIssuedOwnerKey(res.plaintextKey);
                            setLicenceKeyInput(res.plaintextKey);
                          } catch (err) {
                            setKeyVerifyErr(
                              err instanceof Error ? err.message : 'Unable to issue owner key.'
                            );
                          } finally {
                            setIssuingOwnerKey(false);
                          }
                        }}
                        className="w-full rounded-lg border border-[#00B7FF]/50 bg-[#05070D] hover:border-[#00B7FF] py-2 text-xs font-semibold text-[#00B7FF]"
                      >
                        {issuingOwnerKey ? 'Issuing Owner Key...' : 'Get / Issue My Permanent Owner Key'}
                      </button>
                    )}
                  </div>
                )}

                <form onSubmit={handleVerifyLicenceKey} className="space-y-4">
                  {keyVerifyErr && (
                    <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
                      {keyVerifyErr}
                    </div>
                  )}
                  {keyVerifyMsg && (
                    <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
                      {keyVerifyMsg}
                    </div>
                  )}
                  <div>
                    <label htmlFor="modal-lic-key" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                      Verify DOPE License Key
                    </label>
                    <input
                      id="modal-lic-key"
                      type="text"
                      value={licenceKeyInput}
                      onChange={(e) => setLicenceKeyInput(e.target.value.toUpperCase())}
                      placeholder="DOPE-XXXX-XXXX-XXXX-XXXX"
                      className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/35 px-4 py-3 text-sm font-mono tracking-wider text-white placeholder:text-[#C5D0DF]/40 focus:outline-none focus:border-[#00B7FF]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={verifyingKey}
                    className="dope-btn-primary w-full rounded-xl py-3 text-sm font-semibold min-h-[46px] disabled:opacity-60"
                  >
                    {verifyingKey ? 'Verifying Key...' : 'Verify & Bind License Key'}
                  </button>
                </form>
              </div>
            ) : (
              <div className="space-y-4 text-xs text-[#C5D0DF]">
                <p className="leading-relaxed">
                  Provision a one-time terminal bridge key for the unified <strong className="text-white">DopeForeverScalperEA</strong> (one combined file for both MT4 &amp; MT5) with the built-in DOPE Institutional Confluence Strategy.
                </p>
                {activeRobot ? (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled={commandBusy}
                      onClick={async () => {
                        setKeysModalOpen(false);
                        await handleProvisionToken();
                      }}
                      className="dope-btn-primary w-full rounded-xl py-3 text-sm font-semibold min-h-[46px]"
                    >
                      {activeRobot.tokenPrefix ? 'Rotate MT4/MT5 Terminal Token' : 'Generate MT4/MT5 Terminal Token'}
                    </button>
                    <a
                      href={eaDownloadPath}
                      download={eaFilename}
                      className="block w-full text-center rounded-xl border border-white/15 bg-[#05070D] py-2.5 text-xs font-semibold text-white hover:border-[#087BFF]"
                    >
                      Download Universal EA (MT4 &amp; MT5)
                    </a>
                    <div className="flex items-center gap-2 rounded-lg bg-[#05070D] border border-white/10 p-2">
                      <a
                        href={eaDownloadPath}
                        download={eaFilename}
                        className="font-mono text-[11px] text-[#00B7FF] hover:underline truncate flex-1"
                      >
                        {eaDownloadUrl}
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await copyToClipboard(eaDownloadUrl);
                          if (ok) {
                            setCopiedEaLink(true);
                            setTimeout(() => setCopiedEaLink(false), 2000);
                          }
                        }}
                        className="rounded-md bg-[#087BFF]/20 px-2.5 py-1 text-[11px] font-semibold text-white shrink-0 inline-flex items-center gap-1"
                      >
                        {copiedEaLink ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-[#00B7FF]" />}
                        <span>{copiedEaLink ? 'Copied' : 'Copy Link'}</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-[#C5D0DF]">
                      Direct link downloads <span className="font-mono text-white">{activeRobot.platform === 'MT4' ? '.mq4' : '.mq5'}</span> matching your active terminal — one combined codebase for both MT4 and MT5.
                    </p>
                    {isOwnerView && (
                      <button
                        type="button"
                        onClick={() => {
                          setKeysModalOpen(false);
                          onNavigate('vps');
                        }}
                        className="w-full rounded-xl border border-[#087BFF]/35 bg-[#087BFF]/10 py-2.5 text-xs font-semibold text-[#00B7FF] hover:bg-[#087BFF]/20"
                      >
                        View Step-by-Step Pairing Images (VPS)
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setKeysModalOpen(false);
                      onNavigate('broker');
                    }}
                    className="dope-btn-primary w-full rounded-xl py-3 text-sm font-semibold min-h-[46px]"
                  >
                    Connect MetaTrader Broker First
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* One-time Terminal Token Reveal Modal */}
      {provisionedSecret && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="dope-card-elevated max-w-lg w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[#00B7FF]" />
                <h3 className="font-display text-lg font-bold text-white">
                  One-Time Windows MT4/MT5 Terminal Token
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setProvisionedSecret(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#C5D0DF] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-200">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Copy this key into your Windows MT4/MT5 EA Inputs now. Only a masked hash prefix is stored — this full secret will never be shown again in the mobile app.
              </span>
            </div>

            <div className="space-y-2">
              <p className="text-xs text-[#C5D0DF]">EA Input: InpTerminalToken</p>
              <div className="flex items-center gap-2 rounded-xl bg-[#05070D] border border-[#087BFF]/35 p-3">
                <code className="font-mono text-xs text-[#00B7FF] break-all flex-1">
                  {provisionedSecret.token}
                </code>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyToClipboard(provisionedSecret.token);
                    if (ok) {
                      setCopiedToken(true);
                      setTimeout(() => setCopiedToken(false), 2000);
                    }
                  }}
                  className="rounded-lg bg-[#087BFF] px-3 py-1.5 text-xs font-semibold text-white shrink-0 inline-flex items-center gap-1"
                >
                  {copiedToken ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedToken ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-1 text-xs text-[#C5D0DF]">
              <p>EA Input: InpApiBaseUrl (add to MT4/MT5 Tools → Options → Expert Advisors → Allow WebRequest)</p>
              <code className="block rounded-lg bg-[#05070D] border border-white/10 p-2.5 font-mono text-white/90 break-all">
                {provisionedSecret.endpointUrl}
              </code>
            </div>

            <div className="space-y-1 text-xs text-[#C5D0DF]">
              <p>Direct Universal EA Download Link (open on Windows VPS or PC):</p>
              <div className="flex items-center gap-2 rounded-lg bg-[#05070D] border border-white/10 p-2.5">
                <a
                  href={eaDownloadPath}
                  download={eaFilename}
                  className="font-mono text-[#00B7FF] hover:underline truncate flex-1"
                >
                  {eaDownloadUrl}
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyToClipboard(eaDownloadUrl);
                    if (ok) {
                      setCopiedEaLink(true);
                      setTimeout(() => setCopiedEaLink(false), 2000);
                    }
                  }}
                  className="rounded-lg bg-[#087BFF]/20 px-2.5 py-1 text-xs font-semibold text-white shrink-0 inline-flex items-center gap-1"
                >
                  {copiedEaLink ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-[#00B7FF]" />}
                  <span>{copiedEaLink ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setProvisionedSecret(null)}
              className="dope-btn-primary w-full rounded-xl py-2.5 text-sm font-semibold min-h-[44px]"
            >
              I Have Saved My Terminal Token
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
