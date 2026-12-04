import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'customer' | 'owner';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type BillingType = 'monthly' | 'lifetime';
export type PaymentStatus = 'pending' | 'approved' | 'rejected';
export type LicenceStatus = 'issued' | 'active' | 'expired' | 'revoked' | 'suspended';
export type LicenceType = 'owner_admin' | 'customer';
export type TradingPlatform = 'MT4' | 'MT5';
export type AccountType = 'Live' | 'Demo';
export type SymbolFormat = 'standard' | 'suffix' | 'prefix';
export type VerificationStatus = 'unverified' | 'awaiting_terminal' | 'connected' | 'error';
export type VpsStatus = 'configured' | 'awaiting_terminal' | 'online' | 'offline';
export type RobotConnectionState = 'offline' | 'awaiting_terminal' | 'online' | 'paused' | 'suspended';
export type StrategyMode = 'scalping' | 'trend' | 'hybrid';
export type RiskProfile = 'moderate' | 'conservative';
export type CommandType = 'START' | 'STOP' | 'SYNC_CONFIG' | 'CLOSE_ALL';

export interface UserProfile {
  uid: string;
  email: string;
  fullName: string;
  phone?: string;
  role: UserRole;
  approvalStatus: ApprovalStatus;
  paymentReference: string;
  activePlanId?: string;
  licenceId?: string;
  activationNotified: boolean;
  activationMessage?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Plan {
  id: string;
  name: string;
  tagline?: string;
  billingType: BillingType;
  price: number;
  currency: string;
  durationDays: number;
  maxBrokerAccounts: number;
  benefits: string[];
  isActive: boolean;
  updatedAt?: Timestamp;
}

export interface SystemSettings {
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  branchCode: string;
  accountType: string;
  swiftCode?: string;
  whatsappNumber: string;
  supportEmail?: string;
  maintenanceMode: boolean;
  updatedAt?: Timestamp;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  planId: string;
  planName: string;
  billingType: BillingType;
  amount: number;
  currency: string;
  paymentReference: string;
  proofFileName: string;
  proofUrl: string;
  proofMimeType?: string;
  proofSizeBytes?: number;
  status: PaymentStatus;
  reviewNote?: string;
  reviewedBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface LicenceRecord {
  id: string;
  userId: string;
  customerEmail?: string;
  customerName?: string;
  planId: string;
  planName: string;
  billingType: BillingType;
  licenceType: LicenceType;
  adminPrivileges: boolean;
  keyHash: string;
  keySalt: string;
  keyPrefix: string;
  status: LicenceStatus;
  maxTerminals: number;
  boundDeviceId?: string;
  expiresAt?: string;
  redeemedAt?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BrokerAccount {
  id: string;
  userId: string;
  brokerName: string;
  serverName: string;
  platform: TradingPlatform;
  accountNumberMasked: string;
  accountType: AccountType;
  symbolFormat: SymbolFormat;
  symbolAffix?: string;
  verificationStatus: VerificationStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface VpsNode {
  id: string;
  userId: string;
  label: string;
  provider: string;
  region: string;
  osVersion: string;
  hostMasked: string;
  linkedRobotId?: string;
  autoLoginConfigured: boolean;
  webRequestAllowlisted: boolean;
  status: VpsStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RobotInstance {
  id: string;
  userId: string;
  brokerAccountId: string;
  robotName: string;
  platform: TradingPlatform;
  connectionState: RobotConnectionState;
  desiredRunning: boolean;
  strategyMode: StrategyMode;
  riskProfile: RiskProfile;
  riskPercent: number;
  fixedLotSize: number;
  useAutoLot: boolean;
  maxPositions: number;
  stopLossPips: number;
  takeProfitPips: number;
  dailyLossLimitPercent: number;
  instruments: string[];
  tokenPrefix?: string;
  accountBalance?: number;
  accountEquity?: number;
  dailyProfitLoss?: number;
  openPositionsCount?: number;
  lastHeartbeatAt?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RobotCommand {
  id: string;
  userId: string;
  robotId: string;
  command: CommandType;
  status: 'queued' | 'acknowledged' | 'expired';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TradeActivityRecord {
  id: string;
  userId: string;
  robotId: string;
  ticket: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  lots: number;
  openPrice: number;
  closePrice?: number;
  stopLoss?: number;
  takeProfit?: number;
  profit: number;
  state: 'open' | 'closed';
  openedAt: string;
  closedAt?: string;
}

export interface LiveTelemetrySnapshot {
  provisioned: boolean;
  connected: boolean;
  status: 'offline' | 'awaiting_terminal' | 'online' | 'paused';
  tokenPrefix?: string;
  lastHeartbeatAt: string | null;
  terminalBuild: string | null;
  brokerServer: string | null;
  accountMasked: string | null;
  accountBalance: number | null;
  accountEquity: number | null;
  dailyProfitLoss: number | null;
  openPositions: Array<{
    ticket: string;
    symbol: string;
    side: 'BUY' | 'SELL';
    lots: number;
    openPrice: number;
    currentPrice?: number;
    stopLoss?: number;
    takeProfit?: number;
    profit: number;
    openedAt: string;
  }>;
  recentTrades: Array<{
    ticket: string;
    symbol: string;
    side: 'BUY' | 'SELL';
    lots: number;
    openPrice: number;
    closePrice: number;
    profit: number;
    openedAt: string;
    closedAt: string;
  }>;
  commands: Array<{
    id: string;
    command: CommandType;
    status: 'queued' | 'acknowledged';
    createdAt: string;
    acknowledgedAt?: string;
    note?: string;
  }>;
  strategyConfig?: {
    enableBreakeven?: boolean;
    enableTrailingStop?: boolean;
    maxSpreadPips?: number;
    useSessionFilter?: boolean;
    sessionStartHourUtc?: number;
    sessionEndHourUtc?: number;
  };
}
