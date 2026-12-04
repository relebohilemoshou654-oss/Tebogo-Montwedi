import React, { useState } from 'react';
import { BookOpen, CheckCircle2, Cloud, Maximize2, Plus, Server, ShieldCheck, Trash2, X } from 'lucide-react';
import { deleteVpsNode, saveVpsNode } from '../services/firestoreService';
import type { RobotInstance, UserProfile, VpsNode } from '../types/trading';
import { BrandImage } from './BrandImage';

const PAIRING_GUIDE_STEPS = [
  {
    step: 'Step 1 & 2',
    title: 'Connect Broker & Generate Terminal Key',
    caption:
      'Add your broker under METATRADER, then open HOME → ADD KEYS → MT4/MT5 Terminal Key to generate your one-time dope_ea_... key and download the Universal DopeForeverScalperEA (MT4 & MT5).',
    image: '/src/assets/images/guide_step_broker_token_1796308772269.jpg',
  },
  {
    step: 'Step 3',
    title: 'Allow WebRequest in Windows MT4/MT5 Options',
    caption:
      'On your Windows PC or VPS, open MT4/MT5 Tools → Options → Expert Advisors. Tick Allow algorithmic trading and Allow WebRequest for listed URL, then add your API Base URL.',
    image: '/src/assets/images/guide_step_mt5_webrequest_1796308772619.jpg',
  },
  {
    step: 'Step 4',
    title: 'Attach DopeForeverScalperEA & Paste Token',
    caption:
      'Compile the unified DopeForeverScalperEA in MQL5/Experts (or rename to .mq4 in MQL4/Experts for MT4), drag it onto a chart, paste InpTerminalToken and InpApiBaseUrl in Inputs, and enable Algo Trading.',
    image: '/src/assets/images/guide_step_attach_ea_1796308772963.jpg',
  },
  {
    step: 'Step 5',
    title: 'Control 24/7 from Android & iOS',
    caption:
      'Your Windows VPS trades 24/7 and sends 10-second live heartbeats. Once Online, use HOME on Android & iOS to tap Trade / Running and inspect live balance and positions.',
    image: '/src/assets/images/guide_step_mobile_control_1796308773459.jpg',
  },
];

const VPS_PROVIDERS = [
  'Exness / XM Free Broker VPS',
  'My Windows PC / Laptop (Home)',
  'ForexVPS.net',
  'Contabo Windows VPS',
  'Vultr High Frequency',
  'Beeks Financial Cloud',
  'AWS EC2 Windows',
  'Custom Windows VPS',
];

const VPS_REGIONS = [
  'London (LD4 · Equinix)',
  'New York (NY4 · Equinix)',
  'Frankfurt (FR2)',
  'Johannesburg (JNB1)',
  'Tokyo (TY3)',
];

interface VpsManagementScreenProps {
  userProfile: UserProfile;
  vpsNodes: VpsNode[];
  robots: RobotInstance[];
}

export const VpsManagementScreen: React.FC<VpsManagementScreenProps> = ({
  userProfile,
  vpsNodes,
  robots,
}) => {
  const [label, setLabel] = useState('Primary Scalper VPS');
  const [provider, setProvider] = useState(VPS_PROVIDERS[0]);
  const [region, setRegion] = useState(VPS_REGIONS[0]);
  const [osVersion, setOsVersion] = useState('Windows Server 2022');
  const [hostInput, setHostInput] = useState('');
  const [linkedRobotId, setLinkedRobotId] = useState(robots[0]?.id || '');
  const [autoLoginConfigured, setAutoLoginConfigured] = useState(true);
  const [webRequestAllowlisted, setWebRequestAllowlisted] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [zoomedGuide, setZoomedGuide] = useState<(typeof PAIRING_GUIDE_STEPS)[number] | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    if (!label.trim() || label.trim().length < 2) {
      setErr('Enter a short Node Label (e.g. Primary Scalper VPS or My Windows PC).');
      return;
    }
    setSaving(true);
    try {
      await saveVpsNode({
        userId: userProfile.uid,
        label,
        provider,
        region,
        osVersion,
        hostInput: hostInput.trim() || provider,
        linkedRobotId: linkedRobotId || robots[0]?.id || undefined,
        autoLoginConfigured,
        webRequestAllowlisted,
        status: 'awaiting_terminal',
      });
      setHostInput('');
      setMsg('VPS / Cloud host saved. It will switch to Online automatically once your MT4/MT5 EA sends its first heartbeat.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to save VPS node.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[#00B7FF]">24/7 Cloud Host for Android &amp; iOS Control</p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
          Cloud EA Host &amp; VPS Management
        </h1>
        <p className="text-sm text-[#C5D0DF] mt-1 max-w-2xl">
          Mobile MT4/MT5 apps on Android and iOS cannot run custom `.ex4`/`.ex5` scripts on-device. Connect a 24/7 Cloud VPS running your MT4/MT5 EA here so DOPE FOREVER SCALPER EA trades continuously while you control everything from your Android or iPhone. VPS hosting is separate from the once-off software licence.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleSave} className="lg:col-span-6 dope-card-elevated p-6 space-y-4">
          <div className="flex items-center gap-2.5 border-b border-white/10 pb-4">
            <Server className="w-5 h-5 text-[#00B7FF]" />
            <h2 className="font-display text-lg font-bold text-white">Register Trading VPS Node</h2>
          </div>

          {err && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
              {err}
            </div>
          )}
          {msg && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
              {msg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="vps-label" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                Node Label
              </label>
              <input
                id="vps-label"
                type="text"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm text-white"
              />
            </div>

            <div>
              <label htmlFor="vps-provider" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                VPS Provider
              </label>
              <select
                id="vps-provider"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm text-white"
              >
                {VPS_PROVIDERS.map((p) => (
                  <option key={p} value={p} className="bg-[#0A1224]">{p}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="vps-region" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                Datacenter Region
              </label>
              <select
                id="vps-region"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm text-white"
              >
                {VPS_REGIONS.map((r) => (
                  <option key={r} value={r} className="bg-[#0A1224]">{r}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="vps-os" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                Operating System
              </label>
              <input
                id="vps-os"
                type="text"
                required
                value={osVersion}
                onChange={(e) => setOsVersion(e.target.value)}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="vps-host" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                Server IP / Hostname (Optional · Stored Masked)
              </label>
              <input
                id="vps-host"
                type="text"
                value={hostInput}
                onChange={(e) => setHostInput(e.target.value)}
                placeholder="Optional: e.g. 185.192.44.18 or My Windows PC"
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm font-mono text-white"
              />
              <p className="text-[11px] text-[#C5D0DF]/80 mt-1 leading-relaxed">
                This is only the address of your Windows VPS (found in your VPS welcome email) so you can identify it here. Your EA connects using your <strong className="text-white">Terminal Token</strong>, not your IP — leave blank if running on your own Windows PC.
              </p>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {['My Windows PC', 'Exness Free VPS', 'Contabo VPS'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setHostInput(preset)}
                    className="rounded-lg border border-white/15 bg-[#05070D] hover:border-[#00B7FF] px-2.5 py-1 text-[11px] text-[#C5D0DF] hover:text-white"
                  >
                    Use: {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="vps-robot" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                Linked Robot Instance
              </label>
              <select
                id="vps-robot"
                value={linkedRobotId}
                onChange={(e) => setLinkedRobotId(e.target.value)}
                className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-3.5 py-2.5 text-sm text-white"
              >
                <option value="" className="bg-[#0A1224]">None linked yet</option>
                {robots.map((r) => (
                  <option key={r.id} value={r.id} className="bg-[#0A1224]">
                    {r.robotName} ({r.platform})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-white/10 text-xs text-[#C5D0DF]">
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={webRequestAllowlisted}
                onChange={(e) => setWebRequestAllowlisted(e.target.checked)}
              />
              <span>MT4/MT5 Tools → Options → Expert Advisors WebRequest URL allowlisted</span>
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={autoLoginConfigured}
                onChange={(e) => setAutoLoginConfigured(e.target.checked)}
              />
              <span>Windows Terminal Auto-Restart &amp; Auto-Login configured</span>
            </label>
          </div>

          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 flex items-start gap-2.5 text-xs text-[#C5D0DF]">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              RDP credentials stay strictly private to your workstation and are never stored in DOPE CLOUD TRADING.
            </span>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="dope-btn-primary w-full rounded-xl py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 min-h-[46px]"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? 'Saving VPS Node...' : 'Save VPS Node'}</span>
          </button>
        </form>

        <div className="lg:col-span-6 dope-card p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-[#00B7FF]" />
            <h2 className="font-display text-lg font-bold text-white">Configured VPS Hosts</h2>
          </div>

          {vpsNodes.length === 0 ? (
            <p className="text-xs text-[#C5D0DF]">
              No Windows VPS nodes added yet. Register your trading VPS to track setup readiness and linked EA terminals.
            </p>
          ) : (
            <div className="divide-y divide-white/10">
              {vpsNodes.map((node) => {
                const linkedRobot = robots.find((r) => r.id === node.linkedRobotId);
                return (
                  <div key={node.id} className="py-4 flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white truncate">{node.label}</span>
                        <span className="text-xs font-mono text-[#00B7FF]">{node.hostMasked}</span>
                      </div>
                      <p className="text-xs text-[#C5D0DF]">
                        {node.provider} · {node.region} · {node.osVersion}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-[#C5D0DF]/80">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#00B7FF]" />
                        <span>
                          {linkedRobot
                            ? `Linked: ${linkedRobot.platform} (${linkedRobot.connectionState.replace('_', ' ')})`
                            : node.status.replace('_', ' ')}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteVpsNode(node.id)}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-red-400 hover:bg-red-500/15 shrink-0"
                      aria-label={`Delete ${node.label}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Visual Step-by-Step MT4/MT5 + VPS Pairing Guide */}
      <section className="dope-card-elevated p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[#00B7FF]" />
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Visual Pairing Guide: Windows MT4/MT5 VPS → Android &amp; iOS
              </h2>
              <p className="text-xs text-[#C5D0DF]">
                Tap any diagram to enlarge. Follow these 4 visual screens to connect your 24/7 Cloud EA Host.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {PAIRING_GUIDE_STEPS.map((item) => (
            <article
              key={item.step}
              className="rounded-2xl border border-[#087BFF]/25 bg-[#05070D] overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => setZoomedGuide(item)}
                className="relative group w-full aspect-[4/3] overflow-hidden bg-[#05070D] text-left"
              >
                <BrandImage
                  src={item.image}
                  alt={`${item.step}: ${item.title}`}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                  fallbackLabel={item.title}
                />
                <span className="absolute top-3 left-3 rounded-lg bg-[#05070D]/85 border border-[#00B7FF]/45 px-2.5 py-1 text-[11px] font-bold text-[#00B7FF]">
                  {item.step}
                </span>
                <span className="absolute bottom-3 right-3 rounded-lg bg-[#05070D]/85 border border-white/20 p-1.5 text-white/90">
                  <Maximize2 className="w-3.5 h-3.5" />
                </span>
              </button>
              <div className="p-4 space-y-1.5">
                <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                <p className="text-xs text-[#C5D0DF] leading-relaxed">{item.caption}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {zoomedGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomedGuide(null)}
        >
          <div
            className="dope-card-elevated max-w-3xl w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-white/10">
              <div>
                <p className="text-[11px] font-bold text-[#00B7FF] uppercase">{zoomedGuide.step}</p>
                <h3 className="font-display text-base font-bold text-white">{zoomedGuide.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setZoomedGuide(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#C5D0DF] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-[#05070D]">
              <BrandImage
                src={zoomedGuide.image}
                alt={zoomedGuide.title}
                className="w-full max-h-[70vh] object-contain"
                fallbackLabel={zoomedGuide.title}
              />
            </div>
            <p className="px-5 py-4 text-xs sm:text-sm text-[#C5D0DF] leading-relaxed border-t border-white/10">
              {zoomedGuide.caption}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
