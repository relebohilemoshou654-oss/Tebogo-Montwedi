import React from 'react';
import { Check, CreditCard, KeyRound, Server, ShieldCheck } from 'lucide-react';
import type { Plan } from '../types/trading';
import { BrandImage } from './BrandImage';

const COVER_IMAGE_URL = '/assets/aistudio/file_0000000020108212859f93ba7ee59ab4_371c8eac.png';

interface PlansScreenProps {
  plans: Plan[];
  selectedPlanId?: string;
  onSelectPlan: (plan: Plan) => void;
  onGoToActivation?: () => void;
  isOwner?: boolean;
  onOpenOwnerCentre?: () => void;
}

function formatOnceOffPriceHeadline(plan: Plan): string {
  const prefix = plan.currency.toUpperCase() === 'ZAR' ? 'R' : `${plan.currency.toUpperCase()} `;
  return `${prefix}${plan.price.toLocaleString()} ONCE-OFF — LIFETIME ACCESS`;
}

export const PlansScreen: React.FC<PlansScreenProps> = ({
  plans,
  selectedPlanId,
  onSelectPlan,
  onGoToActivation,
  isOwner,
  onOpenOwnerCentre,
}) => {
  const lifetimePlans = plans.filter((p) => p.isActive && p.billingType === 'lifetime');
  const primaryPlan = lifetimePlans[0] || null;

  return (
    <div className="space-y-6">
      {/* Onboarding journey indicator */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#0A1224] border border-[#087BFF]/25 p-2 text-xs">
        <div className="rounded-xl bg-[#05070D] px-3 py-2 text-emerald-400 font-medium truncate">
          1. Account Verified
        </div>
        <div className="rounded-xl bg-[#087BFF] px-3 py-2 text-white font-semibold truncate">
          2. Lifetime Licence
        </div>
        <div className="rounded-xl bg-[#05070D]/60 px-3 py-2 text-[#C5D0DF] truncate">
          3. Payment &amp; Proof
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#00B7FF]">Step 2 of 3 · Once-Off Software Licence</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1 [text-wrap:balance]">
            DOPE FOREVER SCALPER EA — Lifetime Access
          </h1>
          <p className="text-sm text-[#C5D0DF] mt-1.5 max-w-2xl">
            Pay once for permanent software access with zero recurring subscription fees. Activation takes place after owner approval and payment verification.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onGoToActivation && (
            <button
              type="button"
              onClick={onGoToActivation}
              className="inline-flex items-center gap-2 rounded-xl border border-[#087BFF]/40 bg-[#0A1224] px-4 py-2.5 text-xs font-semibold text-white hover:border-[#00B7FF] transition-colors whitespace-nowrap min-h-[42px]"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#00B7FF]" />
              <span>Enter Activation Key</span>
            </button>
          )}
          {isOwner && onOpenOwnerCentre && (
            <button
              type="button"
              onClick={onOpenOwnerCentre}
              className="rounded-xl border border-[#087BFF]/40 bg-[#0A1224] px-4 py-2.5 text-xs font-semibold text-[#00B7FF] hover:bg-[#087BFF]/15 transition-colors whitespace-nowrap min-h-[42px]"
            >
              Edit Licence Price
            </button>
          )}
        </div>
      </div>

      {!primaryPlan ? (
        <div className="dope-card p-8 text-center space-y-3">
          <CreditCard className="w-8 h-8 text-[#00B7FF] mx-auto" />
          <h2 className="text-lg font-semibold text-white">Lifetime Licence Plan Pending Publication</h2>
          <p className="text-sm text-[#C5D0DF] max-w-md mx-auto">
            The platform owner has not published the active once-off licence tier yet. If you already received an activation key, click Enter Activation Key above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Official Cover Showcase */}
          <div className="lg:col-span-5 dope-card p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="rounded-2xl overflow-hidden bg-[#05070D] border border-[#087BFF]/30 flex items-center justify-center p-2">
              <BrandImage
                src={COVER_IMAGE_URL}
                alt="DOPE CLOUD TRADING — DOPE FOREVER SCALPER Cover"
                className="w-full max-w-[360px] aspect-square rounded-xl object-contain"
                fallbackLabel="DOPE CLOUD TRADING"
              />
            </div>

            <div className="space-y-3 pt-2 border-t border-white/10 text-xs text-[#C5D0DF]">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#00B7FF] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">No Recurring Software Subscriptions:</strong> One once-off payment unlocks permanent software access for your account.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <Server className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">VPS Hosting Is Separate:</strong> Windows VPS hosting for 24/7 MT4/MT5 execution is separate and is not included in this software licence.
                </span>
              </div>
            </div>
          </div>

          {/* Primary Once-Off Lifetime Plan Card */}
          <div
            className={`lg:col-span-7 dope-card-elevated p-6 sm:p-8 flex flex-col justify-between ${
              selectedPlanId === primaryPlan.id ? 'ring-2 ring-[#00B7FF]' : ''
            }`}
          >
            <div className="space-y-5">
              <div>
                <p className="text-xs font-medium text-[#00B7FF]">
                  Once-Off Software Licence · Single Payment Only
                </p>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-1">
                  {primaryPlan.name}
                </h2>
                {primaryPlan.tagline && (
                  <p className="text-xs sm:text-sm text-[#C5D0DF] mt-1 leading-relaxed">
                    {primaryPlan.tagline}
                  </p>
                )}
              </div>

              <div className="rounded-2xl bg-[#05070D] border border-[#087BFF]/35 p-5 space-y-1.5">
                <p className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight tabular-nums">
                  {formatOnceOffPriceHeadline(primaryPlan)}
                </p>
                <p className="text-xs text-[#C5D0DF]">
                  No monthly or recurring software subscription fees · Up to {primaryPlan.maxBrokerAccounts} MT4/MT5 broker accounts
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <p className="text-xs font-semibold text-white">Included with your lifetime licence:</p>
                <ul className="space-y-2.5">
                  {primaryPlan.benefits.map((benefit, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-sm text-[#C5D0DF]">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{benefit}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100 leading-relaxed">
                VPS hosting is separate and is not included in the R{primaryPlan.price.toLocaleString()} software licence. You may connect your own Windows VPS or MT4/MT5 terminal after activation.
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSelectPlan(primaryPlan)}
              className="dope-btn-primary mt-7 w-full rounded-xl py-3.5 text-sm font-semibold min-h-[48px] transition-all"
            >
              Continue to EFT Payment ({primaryPlan.currency === 'ZAR' ? 'R' : `${primaryPlan.currency} `}
              {primaryPlan.price.toLocaleString()} Once-Off)
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
