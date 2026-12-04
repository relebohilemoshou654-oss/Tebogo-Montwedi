import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, sendEmailVerification, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  BarChart2,
  CandlestickChart,
  Cpu,
  CreditCard,
  Home,
  LogOut,
  MailCheck,
  RefreshCw,
  Server,
  Shield,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType, OWNER_EMAIL } from './firebase';
import { ensureUserProfile } from './services/firestoreService';
import type {
  BrokerAccount,
  LicenceRecord,
  PaymentRecord,
  Plan,
  RobotInstance,
  SystemSettings,
  TradeActivityRecord,
  UserProfile,
  VpsNode,
} from './types/trading';
import { ApprovalScreen } from './components/ApprovalScreen';
import { AuthScreen } from './components/AuthScreen';
import { BrandImage } from './components/BrandImage';
import { BrokerConnectionScreen } from './components/BrokerConnectionScreen';
import { CustomerDashboard } from './components/CustomerDashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OwnerCentre } from './components/OwnerCentre';
import { PaymentScreen } from './components/PaymentScreen';
import { PlansScreen } from './components/PlansScreen';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RobotManagementScreen } from './components/RobotManagementScreen';
import { VpsManagementScreen } from './components/VpsManagementScreen';

const LOGO_URL = '/assets/aistudio/file_0000000020108212859f93ba7ee59ab4_371c8eac.png';

type AppTab = 'dashboard' | 'broker' | 'robot' | 'vps' | 'plans' | 'payment' | 'approval' | 'owner';

function DopeCloudApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [selectedPlan, setSelectedPlan] = useState<Plan | null>(null);

  const [plans, setPlans] = useState<Plan[]>([]);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [licences, setLicences] = useState<LicenceRecord[]>([]);
  const [brokers, setBrokers] = useState<BrokerAccount[]>([]);
  const [vpsNodes, setVpsNodes] = useState<VpsNode[]>([]);
  const [robots, setRobots] = useState<RobotInstance[]>([]);
  const [trades, setTrades] = useState<TradeActivityRecord[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);

  const [verifyingRefresh, setVerifyingRefresh] = useState(false);
  const [verificationSentMsg, setVerificationSentMsg] = useState<string | null>(null);

  const isOwner = Boolean(
    firebaseUser?.emailVerified &&
      (firebaseUser.email?.toLowerCase() === OWNER_EMAIL || userProfile?.role === 'owner')
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setUserProfile(null);
        setAuthReady(true);
        return;
      }

      let regMeta: { fullName?: string; phone?: string } | undefined;
      try {
        const raw = sessionStorage.getItem('dope_pending_reg');
        if (raw) {
          regMeta = JSON.parse(raw) as { fullName?: string; phone?: string };
          sessionStorage.removeItem('dope_pending_reg');
        }
      } catch {
        // Ignore parse error
      }

      try {
        const profile = await ensureUserProfile(user, regMeta);
        setUserProfile(profile);
        const ownerCheck =
          Boolean(user.emailVerified && user.email?.toLowerCase() === OWNER_EMAIL) ||
          profile.role === 'owner';
        if (ownerCheck) {
          setActiveTab('owner');
        } else if (profile.approvalStatus !== 'approved') {
          setActiveTab('plans');
        } else {
          setActiveTab('dashboard');
        }
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!firebaseUser) return;

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'users', firebaseUser.uid),
        (snap) => {
          if (snap.exists()) {
            setUserProfile(snap.data() as UserProfile);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`)
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'plans'),
        (snap) => {
          const list = snap.docs.map((d) => ({ ...(d.data() as Plan), id: d.id }));
          list.sort((a, b) => a.price - b.price);
          setPlans(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'plans')
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'system_settings', 'bank_config'),
        (snap) => {
          setSettings(snap.exists() ? (snap.data() as SystemSettings) : null);
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'system_settings/bank_config')
      )
    );

    if (isOwner) {
      unsubs.push(
        onSnapshot(
          collection(db, 'users'),
          (snap) => setAllUsers(snap.docs.map((d) => d.data() as UserProfile)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'payments'), orderBy('createdAt', 'desc')),
          (snap) => setPayments(snap.docs.map((d) => ({ ...(d.data() as PaymentRecord), id: d.id }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'licences'),
          (snap) => setLicences(snap.docs.map((d) => ({ ...(d.data() as LicenceRecord), id: d.id }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'licences')
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'broker_accounts'),
          (snap) => setBrokers(snap.docs.map((d) => ({ ...(d.data() as BrokerAccount), id: d.id }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'broker_accounts')
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'vps_nodes'),
          (snap) => setVpsNodes(snap.docs.map((d) => ({ ...(d.data() as VpsNode), id: d.id }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'vps_nodes')
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'robot_instances'),
          (snap) => setRobots(snap.docs.map((d) => ({ ...(d.data() as RobotInstance), id: d.id }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'robot_instances')
        )
      );
    } else {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'payments'), where('userId', '==', firebaseUser.uid)),
          (snap) => {
            const list = snap.docs.map((d) => ({ ...(d.data() as PaymentRecord), id: d.id }));
            list.sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
            setPayments(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'licences'), where('userId', '==', firebaseUser.uid)),
          (snap) => setLicences(snap.docs.map((d) => ({ ...(d.data() as LicenceRecord), id: d.id }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'licences')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'broker_accounts'), where('userId', '==', firebaseUser.uid)),
          (snap) => setBrokers(snap.docs.map((d) => ({ ...(d.data() as BrokerAccount), id: d.id }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'broker_accounts')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'vps_nodes'), where('userId', '==', firebaseUser.uid)),
          (snap) => setVpsNodes(snap.docs.map((d) => ({ ...(d.data() as VpsNode), id: d.id }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'vps_nodes')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'robot_instances'), where('userId', '==', firebaseUser.uid)),
          (snap) => setRobots(snap.docs.map((d) => ({ ...(d.data() as RobotInstance), id: d.id }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'robot_instances')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'trade_activity'), where('userId', '==', firebaseUser.uid)),
          (snap) => setTrades(snap.docs.map((d) => ({ ...(d.data() as TradeActivityRecord), id: d.id }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'trade_activity')
        )
      );
    }

    return () => {
      for (const u of unsubs) u();
    };
  }, [firebaseUser, isOwner]);

  const activeLicence = useMemo(() => {
    const uid = userProfile?.uid;
    const ownLicences = uid ? licences.filter((l) => l.userId === uid) : licences;
    return ownLicences.find((l) => l.status === 'active') || ownLicences[0] || null;
  }, [licences, userProfile?.uid]);

  const effectivePlan = useMemo(() => {
    if (selectedPlan && selectedPlan.billingType === 'lifetime') return selectedPlan;
    if (userProfile?.activePlanId) {
      const found = plans.find((p) => p.id === userProfile.activePlanId && p.isActive && p.billingType === 'lifetime');
      if (found) return found;
    }
    return plans.find((p) => p.isActive && p.billingType === 'lifetime') || plans.find((p) => p.isActive) || null;
  }, [selectedPlan, userProfile, plans]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#05070D] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-[#C5D0DF]">
          <RefreshCw className="w-5 h-5 text-[#00B7FF] animate-spin" />
          <span>Initializing DOPE CLOUD TRADING...</span>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !userProfile) {
    return (
      <>
        <AuthScreen />
        <OfflineIndicator />
      </>
    );
  }

  if (!firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen bg-[#05070D] text-white flex items-center justify-center p-4">
        <div className="dope-card-elevated max-w-md w-full p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <MailCheck className="w-7 h-7 text-[#00B7FF]" />
            <div>
              <h1 className="font-display text-xl font-bold text-white">Verify Your Email</h1>
              <p className="text-xs text-[#C5D0DF]">{firebaseUser.email}</p>
            </div>
          </div>
          <p className="text-sm text-[#C5D0DF] leading-relaxed">
            For account security, please click the verification link sent to your email address before selecting a plan and submitting payment proof.
          </p>
          {verificationSentMsg && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
              {verificationSentMsg}
            </div>
          )}
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={verifyingRefresh}
              onClick={async () => {
                setVerifyingRefresh(true);
                try {
                  await firebaseUser.reload();
                  setFirebaseUser(auth.currentUser);
                } finally {
                  setVerifyingRefresh(false);
                }
              }}
              className="dope-btn-primary w-full rounded-xl py-3 text-sm font-semibold min-h-[46px]"
            >
              {verifyingRefresh ? 'Checking...' : "I've Verified My Email — Continue"}
            </button>
            <button
              type="button"
              onClick={async () => {
                await sendEmailVerification(firebaseUser);
                setVerificationSentMsg('Verification link re-sent to your inbox.');
              }}
              className="w-full rounded-xl border border-[#087BFF]/35 bg-[#05070D] py-2.5 text-xs font-semibold text-[#C5D0DF] hover:text-white min-h-[42px]"
            >
              Resend Verification Email
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="w-full py-2 text-xs text-[#C5D0DF]/75 hover:text-white"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Owner access never depends on customer subscription
  const isApproved = isOwner || userProfile.approvalStatus === 'approved';

  const navItems: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = isOwner
    ? [
        { id: 'owner', label: 'OWNER', icon: <Shield className="w-4 h-4" /> },
        { id: 'dashboard', label: 'HOME', icon: <Home className="w-4 h-4" /> },
        { id: 'robot', label: 'SYMBOLS', icon: <BarChart2 className="w-4 h-4" /> },
        { id: 'broker', label: 'METATRADER', icon: <CandlestickChart className="w-4 h-4" /> },
        { id: 'vps', label: 'VPS', icon: <Server className="w-4 h-4" /> },
      ]
    : isApproved
    ? [
        { id: 'dashboard', label: 'HOME', icon: <Home className="w-4 h-4" /> },
        { id: 'robot', label: 'SYMBOLS', icon: <BarChart2 className="w-4 h-4" /> },
        { id: 'broker', label: 'METATRADER', icon: <CandlestickChart className="w-4 h-4" /> },
        { id: 'plans', label: 'LICENCE', icon: <CreditCard className="w-4 h-4" /> },
      ]
    : [
        { id: 'plans', label: 'LICENCE', icon: <CreditCard className="w-4 h-4" /> },
        { id: 'payment', label: 'PAYMENT', icon: <Cpu className="w-4 h-4" /> },
        { id: 'approval', label: 'ADD KEYS', icon: <Shield className="w-4 h-4" /> },
      ];

  const currentValidTab = navItems.some((n) => n.id === activeTab)
    ? activeTab
    : navItems[0].id;

  return (
    <div className="min-h-screen bg-[#05070D] text-white flex flex-col pb-24 md:pb-0">
      <header className="sticky top-0 z-30 border-b border-[#087BFF]/20 bg-[#05070D]/90 backdrop-blur-md pt-safe">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-2 sm:gap-6">
          <button
            type="button"
            onClick={() => setActiveTab(isOwner ? 'owner' : isApproved ? 'dashboard' : 'plans')}
            className="flex items-center gap-2 min-w-0 text-left"
          >
            <BrandImage
              src={LOGO_URL}
              alt="DOPE CLOUD TRADING"
              className="w-8 h-8 rounded-lg object-cover border border-[#087BFF]/35 shrink-0"
              fallbackLabel="DOPE"
            />
            <span className="font-display text-xs sm:text-base font-bold tracking-tight text-white truncate">
              DOPE CLOUD TRADING
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-6">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                  currentValidTab === item.id
                    ? 'text-white border-[#00B7FF]'
                    : 'text-[#C5D0DF] border-transparent hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact variant="header" />
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0A1224] px-2.5 sm:px-3 py-2 text-xs font-medium text-[#C5D0DF] hover:text-white hover:border-red-500/40 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
              aria-label="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {currentValidTab === 'owner' && isOwner && (
          <OwnerCentre
            ownerProfile={userProfile}
            users={allUsers}
            plans={plans}
            payments={payments}
            licences={licences}
            robots={robots}
            settings={settings}
          />
        )}

        {currentValidTab === 'dashboard' && isApproved && (
          <CustomerDashboard
            userProfile={userProfile}
            licence={activeLicence}
            licences={licences}
            brokers={brokers}
            robots={robots}
            trades={trades}
            isOwner={isOwner}
            onNavigate={(dest) => setActiveTab(dest)}
            onOpenOwnerCentre={isOwner ? () => setActiveTab('owner') : undefined}
          />
        )}

        {currentValidTab === 'broker' && isApproved && (
          <BrokerConnectionScreen
            userProfile={userProfile}
            licence={activeLicence}
            brokers={brokers}
          />
        )}

        {currentValidTab === 'robot' && isApproved && (
          <RobotManagementScreen
            userProfile={userProfile}
            brokers={brokers}
            robots={robots}
            onGoToBroker={() => setActiveTab('broker')}
          />
        )}

        {currentValidTab === 'vps' && isOwner && (
          <VpsManagementScreen
            userProfile={userProfile}
            vpsNodes={vpsNodes}
            robots={robots}
          />
        )}

        {currentValidTab === 'plans' && (
          <PlansScreen
            plans={plans}
            selectedPlanId={effectivePlan?.id}
            onSelectPlan={(plan) => {
              setSelectedPlan(plan);
              setActiveTab('payment');
            }}
            onGoToActivation={!isApproved ? () => setActiveTab('approval') : undefined}
            isOwner={isOwner}
            onOpenOwnerCentre={() => setActiveTab('owner')}
          />
        )}

        {currentValidTab === 'payment' && (
          <PaymentScreen
            userProfile={userProfile}
            selectedPlan={effectivePlan}
            settings={settings}
            payments={payments.filter((p) => p.userId === userProfile.uid)}
            onChangePlan={() => setActiveTab('plans')}
            onPaymentSubmitted={() => setActiveTab(isApproved ? 'payment' : 'approval')}
            onGoToActivation={!isApproved ? () => setActiveTab('approval') : undefined}
          />
        )}

        {currentValidTab === 'approval' && !isApproved && (
          <ApprovalScreen
            userProfile={userProfile}
            payments={payments.filter((p) => p.userId === userProfile.uid)}
            licences={licences}
            onGoToPlans={() => setActiveTab('plans')}
            onGoToPayment={() => setActiveTab('payment')}
            onActivated={() => setActiveTab('dashboard')}
          />
        )}
      </main>

      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0A1224]/95 backdrop-blur-md border-t border-[#087BFF]/25 pb-safe"
      >
        <div
          className="grid h-16 items-center"
          style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
        >
          {navItems.map((item) => {
            const active = currentValidTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 h-full text-[11px] font-medium transition-colors ${
                  active ? 'text-[#00B7FF]' : 'text-[#C5D0DF]/75 hover:text-white'
                }`}
              >
                {item.icon}
                <span className="truncate max-w-[68px]">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DopeCloudApp />
    </ErrorBoundary>
  );
}
