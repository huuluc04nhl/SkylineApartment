import type React from 'react';
import type { LucideIcon } from 'lucide-react';
import type { BillDetail, User } from '@/lib/dataStore';
import type { ExtendedBill, SKYLINE_BANK_INFO, generateVietQrUrl } from '@/lib/billingStore';
import type { InvoiceExplanationData } from './InvoiceExplanationModal';

export interface FinanceQuarterMonth {
  name: string;
  bill?: ExtendedBill | null;
  status: string;
  paymentStatus?: string | null;
  amount: number;
  paidDate?: string;
  method?: string | null;
  dueDate?: string;
  note?: string;
}

export interface FinanceQuarterSummary {
  id: string;
  name: string;
  periodText: string;
  status: string;
  months: FinanceQuarterMonth[];
  totalEstimate: number;
  paidAmount: number;
  remainingAmount: number;
  discountPrepay: number;
  prepayTotal: number;
}

export interface FinanceCategoryStat {
  id: string;
  name: string;
  subtext: string;
  amount: number;
  percent: number;
  icon: LucideIcon;
  color: string;
  textColor: string;
  bgColor: string;
  bgMuted: string;
  unitName: string;
  rate: string;
  trend: string;
  trendDirection: 'up' | 'down' | 'stable';
  note: string;
}

export interface FinanceRedirectBanner {
  type: 'success' | 'pending' | 'failed' | 'invalid_checksum';
  message: string;
}

export interface FinancePaymentSuccessToast {
  show: boolean;
  transId: string;
  amount: number;
  gateway: string;
  paidAt: string;
  message?: string;
}

export interface FinanceBillingResource {
  data: ExtendedBill[] | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
}

export interface FinanceContext {
  t: (keyOrText: string, fallback?: string) => string;
  isEn: boolean;
  currentUser: User | undefined;
  aptCode: string;
  SKYLINE_BANK_INFO: typeof SKYLINE_BANK_INFO;
  generateVietQrUrl: typeof generateVietQrUrl;
  bills: ExtendedBill[];
  setBills: React.Dispatch<React.SetStateAction<ExtendedBill[]>>;
  billScopeView: 'RECENT' | 'ARCHIVE';
  archiveCount: number;
  archivedBills: ExtendedBill[];
  isLoadingArchive: boolean;
  recentMonthLabels: string[];
  handleSwitchBillScope: (scope: 'RECENT' | 'ARCHIVE') => Promise<void>;
  selectedBillId: string;
  setSelectedBillId: React.Dispatch<React.SetStateAction<string>>;
  cycleMode: 'MONTH' | 'QUARTER';
  setCycleMode: React.Dispatch<React.SetStateAction<'MONTH' | 'QUARTER'>>;
  selectedQuarterId: string;
  setSelectedQuarterId: React.Dispatch<React.SetStateAction<string>>;
  currentTime: Date;
  showVietQrModal: boolean;
  setShowVietQrModal: React.Dispatch<React.SetStateAction<boolean>>;
  showAiAssistant: boolean;
  setShowAiAssistant: React.Dispatch<React.SetStateAction<boolean>>;
  showExplainModal: boolean;
  setShowExplainModal: React.Dispatch<React.SetStateAction<boolean>>;
  explainData: InvoiceExplanationData | null;
  setExplainData: React.Dispatch<React.SetStateAction<InvoiceExplanationData | null>>;
  isExplaining: boolean;
  setIsExplaining: React.Dispatch<React.SetStateAction<boolean>>;
  isRedirectingVnpay: boolean;
  setIsRedirectingVnpay: React.Dispatch<React.SetStateAction<boolean>>;
  copiedField: string | null;
  setCopiedField: React.Dispatch<React.SetStateAction<string | null>>;
  redirectBanner: FinanceRedirectBanner | null;
  setRedirectBanner: React.Dispatch<React.SetStateAction<FinanceRedirectBanner | null>>;
  paymentSuccessToast: FinancePaymentSuccessToast | null;
  setPaymentSuccessToast: React.Dispatch<React.SetStateAction<FinancePaymentSuccessToast | null>>;
  isExportingInvoicePdf: boolean;
  setIsExportingInvoicePdf: React.Dispatch<React.SetStateAction<boolean>>;
  activeTab: 'BILLING' | 'ANALYTICS';
  setActiveTab: (tab: 'BILLING' | 'ANALYTICS') => void;
  analyticsCategory: string;
  setAnalyticsCategory: React.Dispatch<React.SetStateAction<string>>;
  residentName: string;
  residentPhone: string;
  triggerPaymentSuccessToast: (transId: string, amount: number, gateway?: string, message?: string) => void;
  handleExportInvoicePdf: (billToExport?: ExtendedBill) => Promise<void>;
  handleExplainBill: (billId?: string) => Promise<void>;
  copyToClipboard: (text: string, label: string) => void;
  refreshBills: () => void;
  currentBill: ExtendedBill | undefined;
  billAmountFormatted: string;
  handleConfirmVietQrPaid: () => void;
  handleOpenVnpaySandbox: (bankCode?: string, overrideBillId?: string) => Promise<void>;
  getItemIcon: (type: string) => React.ReactNode;
  getItemName: (item: BillDetail) => string;
  sortedBills: ExtendedBill[];
  newestBillsFirst: ExtendedBill[];
  quarters: FinanceQuarterSummary[];
  currentQuarter: FinanceQuarterSummary;
  totalSpendAll: number;
  avgMonthlySpend: number;
  paidCount: number;
  onTimeRate: number;
  allDetails: BillDetail[];
  electricityDetails: BillDetail[];
  waterDetails: BillDetail[];
  mgmtDetails: BillDetail[];
  parkingDetails: BillDetail[];
  internetDetails: BillDetail[];
  serviceDetails: BillDetail[];
  facilityDetails: BillDetail[];
  sumCategory: (items: BillDetail[]) => number;
  totalElec: number;
  totalWater: number;
  totalMgmt: number;
  totalParking: number;
  totalInternet: number;
  totalLivingServices: number;
  totalFacility: number;
  totalKwh: number;
  totalM3: number;
  categoryStats: FinanceCategoryStat[];
  highestCategory: FinanceCategoryStat;
  maxBillAmount: number;
  handleExportExpenseCsv: () => void;
  billingResource: FinanceBillingResource;
}
