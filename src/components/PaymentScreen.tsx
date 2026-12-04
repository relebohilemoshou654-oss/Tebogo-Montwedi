import React, { useState } from 'react';
import {
  Check,
  Copy,
  FileUp,
  KeyRound,
  MessageCircle,
  Receipt,
  UploadCloud,
} from 'lucide-react';
import { auth } from '../firebase';
import { buildWhatsAppSupportUrl, copyToClipboard } from '../platform/capabilities';
import { submitPaymentProof } from '../services/firestoreService';
import type { PaymentRecord, Plan, SystemSettings, UserProfile } from '../types/trading';

interface PaymentScreenProps {
  userProfile: UserProfile;
  selectedPlan: Plan | null;
  settings: SystemSettings | null;
  payments: PaymentRecord[];
  onChangePlan: () => void;
  onPaymentSubmitted: () => void;
  onGoToActivation?: () => void;
}

export const PaymentScreen: React.FC<PaymentScreenProps> = ({
  userProfile,
  selectedPlan,
  settings,
  payments,
  onChangePlan,
  onPaymentSubmitted,
  onGoToActivation,
}) => {
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleCopy = async (label: string, value: string) => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 1800);
    }
  };

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read selected file'));
      reader.readAsDataURL(file);
    });

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!selectedPlan) {
      setErrorMsg('Please select the once-off lifetime software licence first.');
      return;
    }
    if (!selectedFile) {
      setErrorMsg('Please attach your bank transfer proof of payment (JPEG, PNG, WEBP, or PDF).');
      return;
    }

    setUploading(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Authentication session expired. Please sign in again.');

      const base64Data = await fileToBase64(selectedFile);
      const res = await fetch('/api/payments/proof', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          fileName: selectedFile.name,
          mimeType: selectedFile.type || 'image/jpeg',
          base64Data,
        }),
      });

      const data = (await res.json()) as {
        proofUrl?: string;
        proofFileName?: string;
        proofMimeType?: string;
        proofSizeBytes?: number;
        error?: string;
      };

      if (!res.ok || !data.proofUrl) {
        throw new Error(data.error || 'Failed to upload proof of payment.');
      }

      await submitPaymentProof({
        user: userProfile,
        plan: selectedPlan,
        proofUrl: data.proofUrl,
        proofFileName: data.proofFileName || selectedFile.name,
        proofMimeType: data.proofMimeType || selectedFile.type,
        proofSizeBytes: data.proofSizeBytes || selectedFile.size,
      });

      setSelectedFile(null);
      setSuccessMsg(
        'Proof of payment submitted. Owner verification is now pending — you will receive an activation notice or licence key once approved.'
      );
      onPaymentSubmitted();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit proof of payment.');
    } finally {
      setUploading(false);
    }
  };

  const isPlaceholderSettings =
    !settings ||
    settings.accountNumber === '0000000000' ||
    settings.whatsappNumber === '+27000000000' ||
    settings.bankName.includes('(Configure') ||
    (settings.accountNumber === '10283913019' && settings.accountType === 'Business Cheque');

  const effectiveSettings: SystemSettings = isPlaceholderSettings
    ? {
        bankName: 'Standard Bank',
        accountHolder: 'DOPE CLOUD TRADING',
        accountNumber: '10283913019',
        branchCode: '051001',
        accountType: 'Savings',
        swiftCode: 'SBZAZAJJ',
        whatsappNumber: '0837569370',
        supportEmail: settings?.supportEmail,
        maintenanceMode: Boolean(settings?.maintenanceMode),
      }
    : settings;

  const bankRows = [
    { key: 'bankName', label: 'Bank Name', value: effectiveSettings.bankName },
    { key: 'accountHolder', label: 'Account Holder', value: effectiveSettings.accountHolder },
    { key: 'accountNumber', label: 'Account Number', value: effectiveSettings.accountNumber },
    { key: 'branchCode', label: 'Branch / Routing Code', value: effectiveSettings.branchCode },
    { key: 'accountType', label: 'Account Type', value: effectiveSettings.accountType },
    ...(effectiveSettings.swiftCode
      ? [{ key: 'swiftCode', label: 'SWIFT / BIC', value: effectiveSettings.swiftCode }]
      : []),
  ];

  const whatsappUrl = buildWhatsAppSupportUrl(
    effectiveSettings.whatsappNumber,
    `Hello DOPE CLOUD TRADING Support, my email is ${userProfile.email} and my payment reference is ${userProfile.paymentReference}.`
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#0A1224] border border-[#087BFF]/25 p-2 text-xs">
        <div className="rounded-xl bg-[#05070D] px-3 py-2 text-emerald-400 font-medium truncate">
          1. Account Verified
        </div>
        <div className="rounded-xl bg-[#05070D] px-3 py-2 text-emerald-400 font-medium truncate">
          2. Plan Selected
        </div>
        <div className="rounded-xl bg-[#087BFF] px-3 py-2 text-white font-semibold truncate">
          3. Payment &amp; Proof
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#00B7FF]">Step 3 of 3 · Prepaid EFT Payment</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
            Payment Instructions &amp; Proof Upload
          </h1>
          <p className="text-sm text-[#C5D0DF] mt-1">
            Use your unique payment reference so the owner can verify your transfer and activate your EA licence.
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
              <span>Have a Key?</span>
            </button>
          )}
          <button
            type="button"
            onClick={onChangePlan}
            className="rounded-xl border border-[#087BFF]/35 bg-[#0A1224] px-4 py-2.5 text-xs font-semibold text-[#C5D0DF] hover:text-white hover:border-[#00B7FF] transition-colors whitespace-nowrap min-h-[42px]"
          >
            Change Plan
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 dope-card p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
            <div>
              <p className="text-xs text-[#C5D0DF]">Selected Software Licence</p>
              <p className="text-base font-semibold text-white mt-0.5 tabular-nums">
                {selectedPlan
                  ? `${selectedPlan.currency.toUpperCase() === 'ZAR' ? 'R' : `${selectedPlan.currency} `}${selectedPlan.price.toLocaleString()} ONCE-OFF — LIFETIME ACCESS`
                  : 'No plan selected yet'}
              </p>
              <p className="text-[11px] text-[#C5D0DF]/80 mt-0.5">
                No recurring software fees · VPS hosting is separate and not included
              </p>
            </div>
            <div className="sm:text-right shrink-0">
              <p className="text-xs text-[#C5D0DF]">Your Unique Reference</p>
              <div className="mt-1 flex items-center sm:justify-end gap-2">
                <span className="font-mono text-base font-bold text-[#00B7FF] tabular-nums">
                  {userProfile.paymentReference}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('reference', userProfile.paymentReference)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#087BFF]/40 bg-[#05070D] px-2.5 py-1.5 text-xs font-medium text-white hover:border-[#00B7FF] min-h-[34px]"
                >
                  {copiedField === 'reference' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#00B7FF]" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="divide-y divide-white/10">
            {bankRows.map((row) => (
              <div key={row.key} className="py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs text-[#C5D0DF]">{row.label}</p>
                  <p className="text-sm font-semibold text-white font-mono tabular-nums truncate mt-0.5">
                    {row.value}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(row.key, row.value)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#087BFF]/30 bg-[#05070D] px-3 py-1.5 text-xs font-medium text-[#C5D0DF] hover:text-white hover:border-[#00B7FF] transition-colors shrink-0 min-h-[38px]"
                >
                  {copiedField === row.key ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#00B7FF]" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>

          {effectiveSettings.whatsappNumber && (
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-white/10">
              <div className="text-xs text-[#C5D0DF]">
                Need assistance with EFT confirmation or instant verification?
              </div>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0 min-h-[42px]"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp Support ({effectiveSettings.whatsappNumber})</span>
              </a>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6">
          <form onSubmit={handleUploadSubmit} className="dope-card-elevated p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <UploadCloud className="w-5 h-5 text-[#00B7FF]" />
              <h2 className="font-display text-lg font-bold text-white">Upload Proof of Payment</h2>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
                {errorMsg}
              </div>
            )}
            {successMsg && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
                {successMsg}
              </div>
            )}

            <label className="block cursor-pointer rounded-xl border border-dashed border-[#087BFF]/45 bg-[#05070D]/80 p-5 text-center hover:border-[#00B7FF] transition-colors">
              <FileUp className="w-7 h-7 text-[#00B7FF] mx-auto mb-2" />
              <p className="text-sm font-medium text-white">
                {selectedFile ? selectedFile.name : 'Tap to choose bank receipt image or PDF'}
              </p>
              <p className="text-xs text-[#C5D0DF] mt-1">
                {selectedFile
                  ? `${(selectedFile.size / 1024).toFixed(1)} KB ready to upload`
                  : 'JPEG, PNG, WEBP, or PDF up to 4 MB'}
              </p>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="sr-only"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              />
            </label>

            <button
              type="submit"
              disabled={uploading || !selectedPlan}
              className="dope-btn-primary w-full rounded-xl py-3 text-sm font-semibold min-h-[48px] disabled:opacity-50"
            >
              {uploading ? 'Uploading Proof...' : 'Submit Proof for Verification'}
            </button>
          </form>

          <div className="dope-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#00B7FF]" />
              <h3 className="text-sm font-semibold text-white">Submitted Payment History</h3>
            </div>

            {payments.length === 0 ? (
              <p className="text-xs text-[#C5D0DF]">
                No payment proofs submitted yet.
              </p>
            ) : (
              <div className="divide-y divide-white/10">
                {payments.map((pay) => (
                  <div key={pay.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-white truncate">
                        {pay.planName}
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          pay.status === 'approved'
                            ? 'text-emerald-400'
                            : pay.status === 'rejected'
                            ? 'text-red-400'
                            : 'text-amber-400'
                        }`}
                      >
                        {pay.status === 'approved'
                          ? 'Approved'
                          : pay.status === 'rejected'
                          ? 'Rejected'
                          : 'Pending Review'}
                      </span>
                    </div>
                    <div className="text-xs text-[#C5D0DF] flex items-center gap-2 font-mono tabular-nums">
                      <span>{pay.currency} {pay.amount.toLocaleString()}</span>
                      <span aria-hidden="true">·</span>
                      <span>{pay.paymentReference}</span>
                    </div>
                    {pay.reviewNote && (
                      <p className="text-xs text-[#C5D0DF]/90 pt-1">Note: {pay.reviewNote}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
