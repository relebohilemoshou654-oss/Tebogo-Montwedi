import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, Check, Clock, Copy, Download, Link2, Save, Shield, ShieldCheck, Sliders, TrendingUp } from 'lucide-react';
import { auth } from '../firebase';
import { copyToClipboard } from '../platform/capabilities';
import { queueRobotCommand, upsertRobotInstance } from '../services/firestoreService';
import type {
  BrokerAccount,
  LiveTelemetrySnapshot,
  RiskProfile,
  RobotInstance,
  StrategyMode,
  UserProfile,
} from '../types/trading';

const INSTRUMENT_POOL = [
  'EURUSD',
  'GBPUSD',
  'XAUUSD',
  'USDJPY',
  'USDCHF',
  'AUDUSD',
  'USDCAD',
  'EURJPY',
  'GBPJPY',
  'XAGUSD',
];

interface RobotManagementScreenProps {
  userProfile: UserProfile;
  brokers: BrokerAccount[];
  robots: RobotInstance[];
  onGoToBroker: () => void;
}

export const RobotManagementScreen: React.FC<RobotManagementScreenProps> = ({
  userProfile,
  brokers,
  robots,
  onGoToBroker,
}) => {
  const activeRobot = robots[0] || null;
  const activeBroker =
    brokers.find((b) => b.id === activeRobot?.brokerAccountId) || brokers[0] || null;

  const [strategyMode, setStrategyMode] = useState<StrategyMode>('hybrid');
  const [riskProfile, setRiskProfile] = useState<RiskProfile>('moderate');
  const [riskPercent, setRiskPercent] = useState(1.5);
  const [fixedLotSize, setFixedLotSize] = useState(0.05);
  const [useAutoLot, setUseAutoLot] = useState(true);
  const [maxPositions, setMaxPositions] = useState(3);
  const [stopLossPips, setStopLossPips] = useState(25);
  const [takeProfitPips, setTakeProfitPips] = useState(45);
  const [dailyLossLimitPercent, setDailyLossLimitPercent] = useState(4.0);
  const [instruments, setInstruments] = useState<string[]>(['EURUSD', 'GBPUSD', 'XAUUSD', 'USDJPY']);
  const [enableBreakeven, setEnableBreakeven] = useState(true);
  const [enableTrailingStop, setEnableTrailingStop] = useState(true);
  const [maxSpreadPips, setMaxSpreadPips] = useState(3.5);
  const [useSessionFilter, setUseSessionFilter] = useState(true);
  const [sessionStartHourUtc, setSessionStartHourUtc] = useState(7);
  const [sessionEndHourUtc, setSessionEndHourUtc] = useState(20);
  const [saving, setSaving] = useState(false);
  const [closingAll, setClosingAll] = useState(false);
  const [copiedEaLink, setCopiedEaLink] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (activeRobot) {
      setStrategyMode(activeRobot.strategyMode);
      setRiskProfile(activeRobot.riskProfile);
      setRiskPercent(activeRobot.riskPercent);
      setFixedLotSize(activeRobot.fixedLotSize);
      setUseAutoLot(activeRobot.useAutoLot);
      setMaxPositions(activeRobot.maxPositions);
      setStopLossPips(activeRobot.stopLossPips);
      setTakeProfitPips(activeRobot.takeProfitPips);
      setDailyLossLimitPercent(activeRobot.dailyLossLimitPercent);
      setInstruments(activeRobot.instruments);

      const loadBridgeConfig = async () => {
        try {
          const idToken = await auth.currentUser?.getIdToken();
          if (!idToken) return;
          const res = await fetch(`/api/ea/telemetry/${encodeURIComponent(activeRobot.id)}`, {
            headers: { Authorization: `Bearer ${idToken}` },
          });
          if (!res.ok) return;
          const data = (await res.json()) as LiveTelemetrySnapshot;
          if (data.strategyConfig) {
            if (typeof data.strategyConfig.enableBreakeven === 'boolean') {
              setEnableBreakeven(data.strategyConfig.enableBreakeven);
            }
            if (typeof data.strategyConfig.enableTrailingStop === 'boolean') {
              setEnableTrailingStop(data.strategyConfig.enableTrailingStop);
            }
            if (typeof data.strategyConfig.maxSpreadPips === 'number') {
              setMaxSpreadPips(data.strategyConfig.maxSpreadPips);
            }
            if (typeof data.strategyConfig.useSessionFilter === 'boolean') {
              setUseSessionFilter(data.strategyConfig.useSessionFilter);
            }
            if (typeof data.strategyConfig.sessionStartHourUtc === 'number') {
              setSessionStartHourUtc(data.strategyConfig.sessionStartHourUtc);
            }
            if (typeof data.strategyConfig.sessionEndHourUtc === 'number') {
              setSessionEndHourUtc(data.strategyConfig.sessionEndHourUtc);
            }
          }
        } catch {
          // Non-blocking fallback to defaults
        }
      };
      void loadBridgeConfig();
    }
  }, [activeRobot]);

  const toggleInstrument = (sym: string) => {
    setInstruments((prev) => {
      if (prev.includes(sym)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== sym);
      }
      if (prev.length >= 10) return prev;
      return [...prev, sym];
    });
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBroker) {
      setErrorMsg('Please connect a broker account first.');
      return;
    }
    setErrorMsg(null);
    setStatusMsg(null);
    setSaving(true);
    try {
      const robotId = await upsertRobotInstance({
        userId: userProfile.uid,
        existingId: activeRobot?.id,
        brokerAccountId: activeBroker.id,
        platform: activeRobot?.platform || activeBroker.platform,
        desiredRunning: activeRobot?.desiredRunning ?? false,
        connectionState: activeRobot?.connectionState || 'awaiting_terminal',
        strategyMode,
        riskProfile,
        riskPercent,
        fixedLotSize,
        useAutoLot,
        maxPositions,
        stopLossPips,
        takeProfitPips,
        dailyLossLimitPercent,
        instruments,
        tokenPrefix: activeRobot?.tokenPrefix,
      });

      await queueRobotCommand({
        userId: userProfile.uid,
        robotId,
        command: 'SYNC_CONFIG',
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
            robotId,
            command: 'SYNC_CONFIG',
            strategyConfig: {
              strategyMode,
              riskProfile,
              riskPercent,
              fixedLotSize,
              useAutoLot,
              maxPositions,
              stopLossPips,
              takeProfitPips,
              dailyLossLimitPercent,
              instruments,
              enableBreakeven,
              enableTrailingStop,
              maxSpreadPips,
              useSessionFilter,
              sessionStartHourUtc,
              sessionEndHourUtc,
              symbolFormat: activeBroker.symbolFormat,
              symbolAffix: activeBroker.symbolAffix || '',
            },
          }),
        });
      }

      setStatusMsg('DOPE Strategy, risk, breakeven/trailing, spread/session guards, and symbols synced for MT4/MT5 execution.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save robot configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleCloseAllTrades = async () => {
    if (!activeRobot) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setClosingAll(true);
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
      setStatusMsg('Emergency CLOSE_ALL queued — your live MT4/MT5 EA will close all open EA trades on the next heartbeat.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to queue CLOSE_ALL command.');
    } finally {
      setClosingAll(false);
    }
  };

  const eaFilename = activeBroker?.platform === 'MT4' ? 'DopeForeverScalperEA.mq4' : 'DopeForeverScalperEA.mq5';
  const eaDownloadPath = `/download/${eaFilename}`;
  const eaDownloadUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${eaDownloadPath}` : eaDownloadPath;

  if (!activeBroker) {
    return (
      <div className="dope-card p-8 text-center space-y-4">
        <Sliders className="w-8 h-8 text-[#00B7FF] mx-auto" />
        <h2 className="font-display text-xl font-bold text-white">Connect a Broker Before Configuring Robot Rules</h2>
        <p className="text-sm text-[#C5D0DF] max-w-md mx-auto">
          Link at least one MT4 or MT5 broker account so DOPE FOREVER SCALPER EA knows which symbol format and terminal to configure.
        </p>
        <button
          type="button"
          onClick={onGoToBroker}
          className="dope-btn-primary rounded-xl px-5 py-3 text-sm font-semibold min-h-[46px]"
        >
          Go to Broker Connection
        </button>
      </div>
    );
  }

  const rrRatio = stopLossPips > 0 ? (takeProfitPips / stopLossPips).toFixed(2) : '0.00';

  return (
    <form onSubmit={handleSaveConfig} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#00B7FF]">SYMBOLS · DOPE FOREVER SCALPER EA</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
            Quotes Symbols, Strategy &amp; Risk Rules
          </h1>
          <p className="text-sm text-[#C5D0DF] mt-1">
            Select authorized Forex and Gold symbols, stop-loss/take-profit targets, and daily drawdown protection for your connected MetaTrader terminal.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="dope-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold min-h-[46px] shrink-0"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Synchronizing...' : 'Save & Sync to Terminal'}</span>
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          {statusMsg}
        </div>
      )}

      {/* Built-in Institutional Strategy Engine Overview */}
      <section className="dope-card-elevated p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-start gap-3">
            <TrendingUp className="w-5 h-5 text-[#00B7FF] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-white">
                DOPE Institutional Confluence Strategy (Unified MT4 &amp; MT5)
              </h2>
              <p className="text-xs text-[#C5D0DF] mt-0.5">
                One combined cross-platform EA file (<span className="font-mono text-white">DopeForeverScalperEA</span>) built for both MetaTrader 4 &amp; MetaTrader 5 — scans all selected symbols for both your account and every licensed customer.
              </p>
            </div>
          </div>
          <div className="flex flex-col items-start lg:items-end gap-1.5 shrink-0">
            <a
              href={eaDownloadPath}
              download={eaFilename}
              className="inline-flex items-center gap-2 rounded-xl border border-[#087BFF]/45 bg-[#05070D] hover:border-[#00B7FF] px-4 py-2 text-xs font-semibold text-white min-h-[40px]"
            >
              <Download className="w-3.5 h-3.5 text-[#00B7FF]" />
              <span>Download Universal EA (MT4 &amp; MT5)</span>
            </a>
            <span className="text-[11px] text-[#C5D0DF]">
              Auto-detects MT4/MT5 on compile (save as <span className="font-mono text-white">.mq4</span> for MT4 or <span className="font-mono text-white">.mq5</span> for MT5).
            </span>
          </div>
        </div>

        <div className="rounded-xl bg-[#05070D] border border-white/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0 flex items-center gap-2 text-xs">
            <Link2 className="w-4 h-4 text-[#00B7FF] shrink-0" />
            <span className="text-[#C5D0DF] shrink-0">Direct Link:</span>
            <a
              href={eaDownloadPath}
              download={eaFilename}
              className="font-mono text-[#00B7FF] hover:underline truncate"
            >
              {eaDownloadUrl}
            </a>
          </div>
          <button
            type="button"
            onClick={async () => {
              const ok = await copyToClipboard(eaDownloadUrl);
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl bg-[#05070D] border border-white/10 p-3.5 space-y-1">
            <p className="font-semibold text-[#00B7FF]">1. Multi-Timeframe Trend</p>
            <p className="text-[#C5D0DF]">
              H1 EMA 50/200 macro bias + M15 EMA 21/50 + MACD histogram confirmation prevents counter-trend traps.
            </p>
          </div>
          <div className="rounded-xl bg-[#05070D] border border-white/10 p-3.5 space-y-1">
            <p className="font-semibold text-[#00B7FF]">2. Precision Entry &amp; ADX</p>
            <p className="text-[#C5D0DF]">
              M5 EMA 9/21 pullback &amp; crossover gated by RSI(14) momentum, ADX(14) trend strength, and ATR volatility.
            </p>
          </div>
          <div className="rounded-xl bg-[#05070D] border border-white/10 p-3.5 space-y-1">
            <p className="font-semibold text-[#00B7FF]">3. Spread &amp; Session Guard</p>
            <p className="text-[#C5D0DF]">
              Blocks rollover spikes, skips weekend/low-liquidity gaps, and matches Exness/IC/XM symbol prefixes &amp; suffixes.
            </p>
          </div>
          <div className="rounded-xl bg-[#05070D] border border-white/10 p-3.5 space-y-1">
            <p className="font-semibold text-[#00B7FF]">4. Profit Lock &amp; Circuit Breaker</p>
            <p className="text-[#C5D0DF]">
              Auto-lot equity sizing, auto-breakeven, trailing stop-loss, and hard daily drawdown halt built in.
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Strategy & Risk Profile */}
        <div className="lg:col-span-6 dope-card p-6 space-y-5">
          <h2 className="font-display text-lg font-bold text-white">Strategy &amp; Risk Configuration</h2>

          <div>
            <p className="text-xs font-medium text-[#C5D0DF] mb-2">Automated Execution Mode</p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'scalping', label: 'Scalping', desc: 'M1–M5 precision' },
                  { id: 'trend', label: 'Trend', desc: 'M15–H1 momentum' },
                  { id: 'hybrid', label: 'Hybrid', desc: 'Scalp + Trend' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setStrategyMode(m.id)}
                  className={`rounded-xl border p-3 text-left transition-colors ${
                    strategyMode === m.id
                      ? 'border-[#00B7FF] bg-[#087BFF]/20 text-white'
                      : 'border-white/10 bg-[#05070D] text-[#C5D0DF] hover:border-white/25'
                  }`}
                >
                  <p className="text-xs font-semibold">{m.label}</p>
                  <p className="text-[11px] opacity-80 mt-0.5">{m.desc}</p>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-[#C5D0DF] mb-2">Risk Profile Preset</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setRiskProfile('moderate');
                  setRiskPercent(1.5);
                  setDailyLossLimitPercent(4.0);
                }}
                className={`rounded-xl border p-3.5 text-left transition-colors ${
                  riskProfile === 'moderate'
                    ? 'border-[#00B7FF] bg-[#087BFF]/20 text-white'
                    : 'border-white/10 bg-[#05070D] text-[#C5D0DF]'
                }`}
              >
                <p className="text-xs font-semibold">Moderate Risk (Default)</p>
                <p className="text-[11px] opacity-80 mt-0.5">1.5% risk · 4% daily loss guard</p>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRiskProfile('conservative');
                  setRiskPercent(0.75);
                  setDailyLossLimitPercent(2.5);
                }}
                className={`rounded-xl border p-3.5 text-left transition-colors ${
                  riskProfile === 'conservative'
                    ? 'border-[#00B7FF] bg-[#087BFF]/20 text-white'
                    : 'border-white/10 bg-[#05070D] text-[#C5D0DF]'
                }`}
              >
                <p className="text-xs font-semibold">Conservative Protection</p>
                <p className="text-[11px] opacity-80 mt-0.5">0.75% risk · 2.5% daily loss guard</p>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
            <div>
              <p className="text-xs font-medium text-[#C5D0DF] mb-1.5">Lot Sizing Method</p>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#05070D] border border-white/10">
                <button
                  type="button"
                  onClick={() => setUseAutoLot(true)}
                  className={`py-2 text-xs font-semibold rounded-lg ${
                    useAutoLot ? 'bg-[#087BFF] text-white' : 'text-[#C5D0DF]'
                  }`}
                >
                  Auto Risk %
                </button>
                <button
                  type="button"
                  onClick={() => setUseAutoLot(false)}
                  className={`py-2 text-xs font-semibold rounded-lg ${
                    !useAutoLot ? 'bg-[#087BFF] text-white' : 'text-[#C5D0DF]'
                  }`}
                >
                  Fixed Lot
                </button>
              </div>
            </div>

            {useAutoLot ? (
              <div>
                <label htmlFor="risk-pct" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                  Risk Per Trade (%)
                </label>
                <input
                  id="risk-pct"
                  type="number"
                  step="0.25"
                  min="0.1"
                  max="10"
                  value={riskPercent}
                  onChange={(e) => setRiskPercent(Number(e.target.value))}
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm font-mono tabular-nums text-white"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="fixed-lot" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                  Fixed Lot Size
                </label>
                <input
                  id="fixed-lot"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="50"
                  value={fixedLotSize}
                  onChange={(e) => setFixedLotSize(Number(e.target.value))}
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm font-mono tabular-nums text-white"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="max-pos" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                Maximum Concurrent Positions
              </label>
              <input
                id="max-pos"
                type="number"
                min="1"
                max="20"
                value={maxPositions}
                onChange={(e) => setMaxPositions(Number(e.target.value))}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm font-mono tabular-nums text-white"
              />
            </div>

            <div>
              <label htmlFor="daily-loss" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                Daily Loss Protection (%)
              </label>
              <input
                id="daily-loss"
                type="number"
                step="0.5"
                min="0.5"
                max="25"
                value={dailyLossLimitPercent}
                onChange={(e) => setDailyLossLimitPercent(Number(e.target.value))}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm font-mono tabular-nums text-white"
              />
            </div>
          </div>
        </div>

        {/* SL/TP & Instruments */}
        <div className="lg:col-span-6 space-y-6">
          <div className="dope-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Stop-Loss &amp; Take-Profit</h2>
              <span className="font-mono text-xs text-[#00B7FF] tabular-nums">
                R:R 1 : {rrRatio}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="sl-pips" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                  Stop-Loss (Pips)
                </label>
                <input
                  id="sl-pips"
                  type="number"
                  min="5"
                  max="500"
                  value={stopLossPips}
                  onChange={(e) => setStopLossPips(Number(e.target.value))}
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm font-mono tabular-nums text-white"
                />
              </div>
              <div>
                <label htmlFor="tp-pips" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                  Take-Profit (Pips)
                </label>
                <input
                  id="tp-pips"
                  type="number"
                  min="5"
                  max="1000"
                  value={takeProfitPips}
                  onChange={(e) => setTakeProfitPips(Number(e.target.value))}
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm font-mono tabular-nums text-white"
                />
              </div>
            </div>

            <div className="rounded-xl bg-[#05070D] border border-white/10 p-3.5 flex items-start gap-2.5 text-xs text-[#C5D0DF]">
              <Shield className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Every position opened by DOPE FOREVER SCALPER EA enforces hard broker-side SL/TP and pauses new entries if daily equity drawdown reaches {dailyLossLimitPercent}%.
              </span>
            </div>
          </div>

          <div className="dope-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Forex &amp; Gold Instruments</h2>
              <span className="font-mono text-xs text-[#C5D0DF] tabular-nums">
                {instruments.length} / 10 selected
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {INSTRUMENT_POOL.map((sym) => {
                const active = instruments.includes(sym);
                return (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => toggleInstrument(sym)}
                    className={`rounded-xl border py-2.5 px-2 text-xs font-mono font-semibold transition-colors min-h-[42px] ${
                      active
                        ? 'border-[#00B7FF] bg-[#087BFF]/25 text-white'
                        : 'border-white/10 bg-[#05070D] text-[#C5D0DF] hover:border-white/30'
                    }`}
                  >
                    {sym}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="dope-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#00B7FF]" />
                <h2 className="font-display text-lg font-bold text-white">Execution &amp; Profit Protection</h2>
              </div>
              <Activity className="w-4 h-4 text-emerald-400" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex items-start gap-2.5 rounded-xl bg-[#05070D] border border-white/10 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableBreakeven}
                  onChange={(e) => setEnableBreakeven(e.target.checked)}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-semibold text-white block">Auto-Breakeven (+2 pips lock)</span>
                  <span className="text-[#C5D0DF]/80">Moves SL into profit at 75% of SL distance.</span>
                </div>
              </label>

              <label className="flex items-start gap-2.5 rounded-xl bg-[#05070D] border border-white/10 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableTrailingStop}
                  onChange={(e) => setEnableTrailingStop(e.target.checked)}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-semibold text-white block">Dynamic Trailing Stop</span>
                  <span className="text-[#C5D0DF]/80">Trails 12 pips behind price once +18 pips up.</span>
                </div>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="max-spread" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                  Max Spread (Pips)
                </label>
                <input
                  id="max-spread"
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="25"
                  value={maxSpreadPips}
                  onChange={(e) => setMaxSpreadPips(Number(e.target.value))}
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm font-mono tabular-nums text-white"
                />
              </div>

              <div>
                <label htmlFor="sess-start" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                  Session Start (UTC)
                </label>
                <input
                  id="sess-start"
                  type="number"
                  min="0"
                  max="23"
                  disabled={!useSessionFilter}
                  value={sessionStartHourUtc}
                  onChange={(e) => setSessionStartHourUtc(Number(e.target.value))}
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm font-mono tabular-nums text-white disabled:opacity-50"
                />
              </div>

              <div>
                <label htmlFor="sess-end" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                  Session End (UTC)
                </label>
                <input
                  id="sess-end"
                  type="number"
                  min="0"
                  max="23"
                  disabled={!useSessionFilter}
                  value={sessionEndHourUtc}
                  onChange={(e) => setSessionEndHourUtc(Number(e.target.value))}
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3 py-2.5 text-sm font-mono tabular-nums text-white disabled:opacity-50"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
              <label className="inline-flex items-center gap-2 text-xs text-[#C5D0DF] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useSessionFilter}
                  onChange={(e) => setUseSessionFilter(e.target.checked)}
                />
                <Clock className="w-3.5 h-3.5 text-[#00B7FF]" />
                <span>Filter Entries to Active London / NY Session</span>
              </label>

              {activeRobot && (
                <button
                  type="button"
                  disabled={closingAll}
                  onClick={() => void handleCloseAllTrades()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/45 bg-red-500/15 hover:bg-red-500/25 px-3.5 py-2 text-xs font-semibold text-red-200 min-h-[38px]"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                  <span>{closingAll ? 'Queuing Close All...' : 'Emergency Close All Trades'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </form>
  );
};
