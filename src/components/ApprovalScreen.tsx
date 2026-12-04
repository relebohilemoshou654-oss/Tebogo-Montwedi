import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  KeyRound,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { customerVerifyAndActivateKey } from '../services/firestoreService';
import type { LicenceRecord, PaymentRecord, UserProfile } from '../types/trading';

interface ApprovalScreenProps {
  userProfile: UserProfile;
  payments: PaymentRecord[];
  licences: LicenceRecord[];
  onGoToPlans: () => void;
  onGoToPayment: () => void;
  onActivated: () => void;
}

export const ApprovalScreen: React.FC<ApprovalScreenProps> = ({
  userProfile,
  payments,
  licences,
  onGoToPlans,
  onGoToPayment,
  onActivated,
}) => {
  const [activationKey, setActivationKey] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keySuccess, setKeySuccess] = useState<string | null>(null);

  const latestPayment = payments[0] || null;
  const status = userProfile.approvalStatus;

  const handleActivateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyError(null);
    setKeySuccess(null);
    if (activationKey.trim().length < 12) {
      setKeyError('Enter your complete DOPE-XXXX-XXXX-XXXX-XXXX activation key.');
      return;
    }
    setVerifying(true);
    try {
      const res = await customerVerifyAndActivateKey({
        userId: userProfile.uid,
        activationKey,
        candidateLicences: licences,
      });
      setKeySuccess(`Licence verified (${res.planName}). Unlocking your cloud dashboard...`);
      setTimeout(() => onActivated(), 800);
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Activation key verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="dope-card-elevated p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-4">
          {status === 'rejected' || status === 'suspended' ? (
            <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center shrink-0">
              {status === 'suspended' ? (
                <ShieldAlert className="w-6 h-6 text-red-400" />
              ) : (
                <XCircle className="w-6 h-6 text-red-400" />
              )}
            </div>
          ) : (
            <div className="w-12 h-12 rounded-2xl bg-[#087BFF]/15 border border-[#087BFF]/35 flex items-center justify-center shrink-0">
              <Clock className="w-6 h-6 text-[#00B7FF]" />
            </div>
          )}

          <div>
            <p className="text-xs font-medium text-[#00B7FF]">Account Activation &amp; Licence Verification</p>
            <h1 className="font-display text-2xl font-bold text-white mt-1">
              {status === 'suspended'
                ? 'Account Trading Access Suspended'
                : status === 'rejected'
                ? 'Account Registration Declined'
                : 'Enter Activation Key or Await Payment Verification'}
            </h1>
            <p className="text-sm text-[#C5D0DF] mt-2 leading-relaxed">
              {userProfile.activationMessage ||
                'New DOPE CLOUD TRADING accounts require either owner verification of your prepaid EFT proof or a customer-bound activation key issued by the owner.'}
            </p>
          </div>
        </div>

        {/* Step tracker */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-white/10">
          <div className="rounded-xl bg-[#05070D]/80 border border-white/10 p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              <span>1. Account Registered</span>
            </div>
            <p className="text-xs text-[#C5D0DF] font-mono truncate">{userProfile.email}</p>
          </div>

          <div className="rounded-xl bg-[#05070D]/80 border border-white/10 p-4 space-y-1">
            <div
              className={`flex items-center gap-2 text-xs font-semibold ${
                latestPayment ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              <CreditCard className="w-4 h-4" />
              <span>2. Prepaid Proof</span>
            </div>
            <p className="text-xs text-[#C5D0DF]">
              {latestPayment
                ? `${latestPayment.planName} (${latestPayment.status})`
                : 'Upload bank transfer proof'}
            </p>
          </div>

          <div className="rounded-xl bg-[#05070D]/80 border border-white/10 p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#00B7FF]">
              <KeyRound className="w-4 h-4" />
              <span>3. Licence Activation</span>
            </div>
            <p className="text-xs text-[#C5D0DF]">
              {status === 'pending' ? 'Enter key or await owner' : status}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="button"
            onClick={onGoToPayment}
            className="rounded-xl border border-[#087BFF]/40 bg-[#05070D] px-5 py-3 text-sm font-semibold text-white hover:border-[#00B7FF] transition-colors min-h-[46px]"
          >
            {latestPayment ? 'View / Re-upload Payment Proof' : 'Go to Payment Details'}
          </button>
          <button
            type="button"
            onClick={onGoToPlans}
            className="rounded-xl border border-white/15 bg-[#05070D] px-5 py-3 text-sm font-medium text-[#C5D0DF] hover:text-white transition-colors min-h-[46px]"
          >
            View Lifetime Licence Plan
          </button>
        </div>
      </div>

      {/* Customer Activation Key Entry Card */}
      {status !== 'suspended' && (
        <form onSubmit={handleActivateKey} className="dope-card p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#087BFF] to-[#00B7FF] flex items-center justify-center text-white shrink-0 shadow-[0_0_16px_rgba(0,183,255,0.45)]">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold tracking-wide text-white">ADD KEYS</h2>
              <p className="text-xs text-[#C5D0DF]">
                Have a valid License Key? Keys are verified on the backend and bound exclusively to {userProfile.email}.
              </p>
            </div>
          </div>

          {keyError && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
              {keyError}
            </div>
          )}
          {keySuccess && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
              {keySuccess}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={activationKey}
              onChange={(e) => setActivationKey(e.target.value.toUpperCase())}
              placeholder="DOPE-XXXX-XXXX-XXXX-XXXX"
              className="flex-1 rounded-xl bg-[#05070D] border border-[#087BFF]/35 px-4 py-3 text-sm font-mono tracking-wider text-white placeholder:text-[#C5D0DF]/40 focus:outline-none focus:border-[#00B7FF]"
            />
            <button
              type="submit"
              disabled={verifying}
              className="dope-btn-primary rounded-xl px-6 py-3 text-sm font-semibold whitespace-nowrap min-h-[46px] disabled:opacity-60"
            >
              {verifying ? 'Verifying Key...' : 'Verify & Activate Key'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
