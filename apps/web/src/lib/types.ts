export type Role =
  | "admin"
  | "operator"
  | "reviewer"
  | "analyst"
  | "broker_reader"
  | "viewer";

export type Language = "en" | "ar";

export interface UserView {
  id: string;
  email: string;
  role: Role;
  enabled: boolean;
  totp_enabled?: boolean;
}

export interface MeResponse {
  user: UserView;
  csrf: string;
}

export type LoginResponse =
  | MeResponse
  | { requires_totp: true; challenge: string; expires_in: number }
  | { requires_totp_setup: true; challenge: string; expires_in: number };

export interface TotpStatus {
  enabled: boolean;
  required: boolean;
  configured: boolean;
  enrolled_at: string | null;
  recovery_codes_remaining: number;
}

export interface TotpSetupResponse {
  secret: string;
  otpauth_uri: string;
  issuer: string;
}

export interface TotpConfirmResponse {
  ok: true;
  user: UserView;
  csrf?: string;
  recovery_codes: string[];
}

export interface OverviewResponse {
  as_of: string;
  mode: string;
  authorized: boolean;
  live_execution: boolean;
  telegram_delivery: string;
  counts: {
    signals: number;
    decisions: number;
    audit: number;
  };
  milestones: {
    current: number;
    dashboard: string;
    paper_trading: string;
    research_performance_accepted: boolean;
    qualified_operational_signoff: boolean;
  };
}

export interface SignalItem {
  event_id: string;
  symbol: string;
  strategy: string;
  timeframe: string;
  action: string;
  bar_time: string;
  received_at?: string;
}

export interface DecisionItem {
  evaluation_id: string;
  signal_id?: string;
  status?: string;
  decision?: string;
  reason?: string;
  reasons?: string[];
  explanation?: string;
  created_at?: string;
  snapshot?: {
    signal?: {
      symbol?: string;
      action?: string;
    };
  };
}

export interface PortfolioPosition {
  symbol: string;
  quantity: number | string;
  sellable_quantity: number | string;
  market_value: number | string | null;
}

export interface PortfolioResponse {
  status: "UNAVAILABLE" | "CURRENT_OBSERVATION" | "STALE_OBSERVATION";
  authorized: boolean;
  observed_at?: string;
  provider?: string;
  reported_cash?: string | number | null;
  equity?: string | number | null;
  settled_cash?: string | number | null;
  proofs?: Record<string, boolean>;
  positions: PortfolioPosition[];
  open_order_count?: number;
  reason?: string;
  freshness_policy?: string;
}

export interface ResearchItem {
  label: string;
  filename: string;
  available: boolean;
  status?: string;
  tests_passed?: number | null;
  performance_accepted?: boolean;
  source_sha256?: string | null;
  gates?: {
    checks?: Record<string, boolean>;
    passed?: boolean;
  } | null;
  authorized: boolean;
}

export interface ResearchResponse {
  items: ResearchItem[];
  performance_accepted: boolean;
  authorized: boolean;
}

export interface NotificationPreviewItem {
  text?: string;
  texts?: Record<string, string>;
  symbol?: string;
}

export interface NotificationPreviewResponse {
  delivery_enabled: boolean;
  items: NotificationPreviewItem[];
}

export interface AuditItem {
  action: string;
  subject: string;
  created_at: string;
}

export interface PaperAccountSummary {
  account_id: string;
  created_at: string;
}

export interface PaperAccountsResponse {
  enabled: boolean;
  mode: string;
  forward_enabled: boolean;
  authorized: boolean;
  forward_acceptance: string;
  items: PaperAccountSummary[];
}

export interface PaperOrder {
  id: string;
  request: {
    symbol: string;
    side: "BUY" | "SELL";
    quantity: number;
    stop_price?: string | null;
    order_type?: string;
  };
  state: {
    status: string;
    filled: number;
    average_price?: string;
    fees?: string;
    realized?: string;
    reasons?: string[];
  };
}

export interface PaperQuote {
  quote_id: string;
  symbol: string;
  bid: string;
  ask: string;
  observed_at: string;
}

export interface PaperAccountDetail {
  account_id: string;
  mode: "synthetic" | "forward";
  available_cash: string;
  reserved_cash: string;
  equity: string;
  state: {
    cash: string;
    realized: string;
    fees: string;
    halted: boolean;
    positions: Record<string, { quantity: number; cost: string; stop?: string }>;
  };
  orders: PaperOrder[];
  quotes?: PaperQuote[];
  reconciliation: {
    status: string;
    last_sequence?: number;
  };
}

export interface PaperRun {
  run_id: string;
  account_id: string;
  account_config: Record<string, unknown> | null;
  protocol: Record<string, unknown>;
  state: {
    status: string;
    review_expires_at?: string;
    last_seen?: string;
  };
  protocol_sha256: string;
}

export interface SessionItem {
  id: string;
  expires: number;
  current: boolean;
}

export interface TelegramDestination {
  id: string;
  chat_id: string;
  enabled: boolean;
  language: Language;
  kinds: Array<"signal" | "decision" | "risk_stop">;
}

export interface WorkerStatus {
  state: string;
  mode?: string | null;
  successful_starts: number;
  restart_observed?: boolean;
}

export interface DeliveryItem {
  id: string;
  kind: string;
  event_key: string;
  destination_id: string;
  status: string;
  error?: string | null;
  attempts: number;
  message_id?: string | null;
  next_attempt: number;
}
