import React, { useMemo, useState } from 'react';
import { CheckCircle2, Link2, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { deleteBrokerAccount, saveBrokerAccount, upsertRobotInstance } from '../services/firestoreService';
import type {
  AccountType,
  BrokerAccount,
  LicenceRecord,
  SymbolFormat,
  TradingPlatform,
  UserProfile,
} from '../types/trading';

const POPULAR_BROKERS = [
  'Exness',
  'IC Markets',
  'Pepperstone',
  'XM Global',
  'Deriv',
  'HFM (HotForex)',
  'Tickmill',
  'Octa',
  'FBS',
  'Custom Broker',
];

interface BrokerConnectionScreenProps {
  userProfile: UserProfile;
  licence: LicenceRecord | null;
  brokers: BrokerAccount[];
}

export const BrokerConnectionScreen: React.FC<BrokerConnectionScreenProps> = ({
  userProfile,
  licence,
  brokers,
}) => {
  const [selectedPreset, setSelectedPreset] = useState('Exness');
  const [customBroker, setCustomBroker] = useState('');
  const [serverName, setServerName] = useState('Exness-MT5Real');
  const [platform, setPlatform] = useState<TradingPlatform>('MT5');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('Live');
  const [symbolFormat, setSymbolFormat] = useState<SymbolFormat>('standard');
  const [symbolAffix, setSymbolAffix] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const maxSlots = licence?.maxTerminals ?? 2;
  const effectiveBroker = selectedPreset === 'Custom Broker' ? customBroker.trim() : selectedPreset;

  const formattedSymbols = useMemo(() => {
    const base = ['EURUSD', 'GBPUSD', 'XAUUSD', 'USDJPY'];
    const affix = symbolAffix.trim();
    if (symbolFormat === 'suffix' && affix) return base.map((s) => `${s}${affix}`);
    if (symbolFormat === 'prefix' && affix) return base.map((s) => `${affix}${s}`);
    return base;
  }, [symbolFormat, symbolAffix]);

  const handleSaveBroker = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setMessage(null);

    if (brokers.length >= maxSlots) {
      setErrorMsg(`Your current plan allows up to ${maxSlots} broker connections.`);
      return;
    }
    if (!effectiveBroker || !serverName.trim() || accountNumber.trim().length < 4) {
      setErrorMsg('Please enter broker name, server name, and at least 4 digits of your account number.');
      return;
    }

    setSaving(true);
    try {
      const accountId = await saveBrokerAccount({
        userId: userProfile.uid,
        brokerName: effectiveBroker,
        serverName,
        platform,
        accountNumberInput: accountNumber,
        accountType,
        symbolFormat,
        symbolAffix,
      });

      await upsertRobotInstance({
        userId: userProfile.uid,
        brokerAccountId: accountId,
        platform,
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
        instruments: formattedSymbols,
      });

      setAccountNumber('');
      setMessage(
        `${effectiveBroker} (${platform}) saved and masked securely. Next, provision your Terminal Token on the Dashboard and attach the EA inside your Windows MT4/MT5 terminal.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save broker connection.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[#00B7FF]">METATRADER 4 / METATRADER 5 PAIRING</p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
          MetaTrader Broker Connection &amp; Symbol Format
        </h1>
        <p className="text-sm text-[#C5D0DF] mt-1 max-w-2xl">
          Link your Exness, XM, IC Markets, or custom broker server so you can control your robot from Android &amp; iOS and view trades in MT4/MT5 Mobile. Trading passwords are never requested or stored.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleSaveBroker} className="lg:col-span-7 dope-card-elevated p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div className="flex items-center gap-2.5">
              <Link2 className="w-5 h-5 text-[#00B7FF]" />
              <h2 className="font-display text-lg font-bold text-white">Add Broker Terminal</h2>
            </div>
            <span className="font-mono text-xs text-[#C5D0DF] tabular-nums">
              {brokers.length} / {maxSlots} slots used
            </span>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
              {errorMsg}
            </div>
          )}
          {message && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
              {message}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="broker-select" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                Broker
              </label>
              <select
                id="broker-select"
                value={selectedPreset}
                onChange={(e) => setSelectedPreset(e.target.value)}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-3 text-sm text-white focus:outline-none focus:border-[#00B7FF]"
              >
                {POPULAR_BROKERS.map((b) => (
                  <option key={b} value={b} className="bg-[#0A1224] text-white">
                    {b}
                  </option>
                ))}
              </select>
            </div>

            {selectedPreset === 'Custom Broker' ? (
              <div>
                <label htmlFor="custom-broker" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                  Custom Broker Name
                </label>
                <input
                  id="custom-broker"
                  type="text"
                  required
                  value={customBroker}
                  onChange={(e) => setCustomBroker(e.target.value)}
                  placeholder="Enter broker name"
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-3 text-sm text-white focus:outline-none focus:border-[#00B7FF]"
                />
              </div>
            ) : (
              <div>
                <p className="block text-xs font-medium text-[#C5D0DF] mb-1.5">Terminal Platform</p>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#05070D] border border-[#087BFF]/25">
                  {(['MT4', 'MT5'] as const).map((plat) => (
                    <button
                      key={plat}
                      type="button"
                      onClick={() => setPlatform(plat)}
                      className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                        platform === plat ? 'bg-[#087BFF] text-white' : 'text-[#C5D0DF] hover:text-white'
                      }`}
                    >
                      {plat}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="broker-server" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                Broker Server Name
              </label>
              <input
                id="broker-server"
                type="text"
                required
                value={serverName}
                onChange={(e) => setServerName(e.target.value)}
                placeholder="e.g. ICMarketsSC-MT5-2"
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-3 text-sm text-white focus:outline-none focus:border-[#00B7FF]"
              />
            </div>

            <div>
              <p className="block text-xs font-medium text-[#C5D0DF] mb-1.5">Account Type</p>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#05070D] border border-[#087BFF]/25">
                {(['Live', 'Demo'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setAccountType(t)}
                    className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                      accountType === t ? 'bg-[#087BFF] text-white' : 'text-[#C5D0DF] hover:text-white'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="acct-number" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
              MT4/MT5 Account Login Number (Stored Masked Only)
            </label>
            <input
              id="acct-number"
              type="text"
              required
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              placeholder="e.g. 88421904 (saved as ****1904)"
              className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-3 text-sm font-mono text-white focus:outline-none focus:border-[#00B7FF]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
            <div>
              <label htmlFor="symbol-format" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                Broker Symbol Format
              </label>
              <select
                id="symbol-format"
                value={symbolFormat}
                onChange={(e) => setSymbolFormat(e.target.value as SymbolFormat)}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-3 text-sm text-white focus:outline-none focus:border-[#00B7FF]"
              >
                <option value="standard" className="bg-[#0A1224]">Standard (EURUSD, XAUUSD)</option>
                <option value="suffix" className="bg-[#0A1224]">Suffix (e.g. EURUSDm, EURUSD.raw)</option>
                <option value="prefix" className="bg-[#0A1224]">Prefix (e.g. iEURUSD)</option>
              </select>
            </div>

            <div>
              <label htmlFor="symbol-affix" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                {symbolFormat === 'standard' ? 'No Affix Needed' : symbolFormat === 'suffix' ? 'Symbol Suffix' : 'Symbol Prefix'}
              </label>
              <input
                id="symbol-affix"
                type="text"
                disabled={symbolFormat === 'standard'}
                value={symbolAffix}
                onChange={(e) => setSymbolAffix(e.target.value)}
                placeholder={symbolFormat === 'suffix' ? 'e.g. m or .raw' : symbolFormat === 'prefix' ? 'e.g. i' : 'Standard'}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-3 text-sm font-mono text-white disabled:opacity-50 focus:outline-none focus:border-[#00B7FF]"
              />
            </div>
          </div>

          <div className="rounded-xl bg-[#05070D] border border-white/10 p-3.5">
            <p className="text-xs text-[#C5D0DF]">Formatted Instrument Preview</p>
            <p className="font-mono text-xs text-[#00B7FF] mt-1">{formattedSymbols.join(' · ')}</p>
          </div>

          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 flex items-start gap-2.5 text-xs text-[#C5D0DF]">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              Zero-Password Architecture: Your MT4/MT5 broker password stays strictly inside your MetaTrader Cloud Host / VPS and is never transmitted to Android, iOS, or cloud storage.
            </span>
          </div>

          <button
            type="submit"
            disabled={saving || brokers.length >= maxSlots}
            className="dope-btn-primary w-full rounded-xl py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 min-h-[48px] disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? 'Saving Broker Profile...' : 'Save Broker Connection & Initialize EA'}</span>
          </button>
        </form>

        {/* Connected Broker List */}
        <div className="lg:col-span-5 dope-card p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-white">Configured Broker Accounts</h2>

          {brokers.length === 0 ? (
            <p className="text-xs text-[#C5D0DF]">
              No broker accounts configured yet. Add your MT4 or MT5 account on the left.
            </p>
          ) : (
            <div className="divide-y divide-white/10">
              {brokers.map((br) => (
                <div key={br.id} className="py-4 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white truncate">
                        {br.brokerName}
                      </span>
                      <span className="text-xs font-mono text-[#00B7FF]">
                        {br.platform}
                      </span>
                    </div>
                    <p className="text-xs text-[#C5D0DF] font-mono truncate">
                      {br.serverName} · {br.accountNumberMasked} · {br.accountType}
                    </p>
                    <div className="flex items-center gap-1.5 text-xs text-[#C5D0DF]">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#00B7FF]" />
                      <span>
                        Format: {br.symbolFormat}
                        {br.symbolAffix ? ` (${br.symbolAffix})` : ''} · {br.verificationStatus.replace('_', ' ')}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteBrokerAccount(br.id)}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-red-400 hover:bg-red-500/15 transition-colors shrink-0"
                    aria-label={`Remove ${br.brokerName}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
