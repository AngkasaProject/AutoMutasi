import { useCallback } from 'react'

export type Environment = 'sandbox' | 'production'
export type PaymentMethod = 'qris' | 'account'
export type CheckoutMode = 'embedded' | 'hosted'

export interface DashboardData {
  environment: Environment
  listener: {
    endpoint: string
    health_endpoint: string
    configured: boolean
  }
  stats: { total: number; pending: number; paid: number }
  orders: Order[]
  mutations: Mutation[]
  webhooks: Webhook[]
  deliveries: Delivery[]
  qrisProfiles: QrisProfile[]
  apiKeys: ApiKey[]
  listenerKeys: ListenerKey[]
  listenerEvents: ListenerEvent[]
  paymentAudits: PaymentAudit[]
}

export interface Order {
  invoice_id: string
  amount: number
  base_amount?: number
  unique_code?: number
  payment_method: PaymentMethod | null
  account_id: string | null
  account_name: string | null
  account_bank: string | null
  status: 'PENDING' | 'PAID' | 'EXPIRED'
  expires_at: string
  paid_at: string | null
  payment_source: string | null
  qris_id: string | null
  qris_name: string | null
  hosted_checkout?: number
  qr_data_url?: string | null
  created_at: string
}

export interface Account {
  id: string
  name: string
  bank: string | null
  account_number: string | null
  account_number_masked: string | null
  active: boolean
  created_at: string
}

export interface Mutation {
  source: string
  reference: string
  amount: number
  occurred_at: string | null
  received_at: string
  matched_order_id: string | null
  account_id: string | null
  account_name: string | null
  direction: string
  balance_after: number | null
}

export interface Webhook {
  id: string
  url: string
  active: boolean
}

export interface Delivery {
  event_id: string
  url: string
  status: string
  attempted_at: string
  invoice_id?: string | null
  error_detail?: string | null
}

export interface CheckoutReturnOrigin {
  id: string
  origin: string
  created_at?: string
}

export interface CheckoutBranding {
  merchant_name: string
  accent_color: string
  logo_url: string | null
  cleanup_warning?: string
}

export interface PublicCheckout {
  invoice_id: string
  amount: number
  base_amount?: number
  unique_code?: number
  payment_method: PaymentMethod | null
  description?: string | null
  fixed_amount?: boolean
  available_methods?: PaymentMethod[]
  account_options?: Array<{
    id: string
    name: string
    bank: string | null
    account_number_masked: string | null
  }>
  status: 'PENDING' | 'PAID' | 'EXPIRED'
  expires_at: string
  created_at: string
  paid_at?: string | null
  return_url?: string | null
  account_name?: string | null
  account_bank?: string | null
  account_number?: string | null
  qr_data_url?: string | null
  brand: CheckoutBranding
}

export interface PublicCheckoutStatus {
  invoice_id: string
  status: 'PENDING' | 'PAID' | 'EXPIRED'
  expires_at: string
  paid_at?: string | null
  return_url?: string | null
}

export interface QrisProfile {
  qris_id: string
  name: string
  active: boolean
  created_at: string
  image_url?: string | null
}

export interface ApiKey {
  id: string
  name: string
  prefix: string
  created_at: string
  last_used_at: string | null
}

export interface ListenerKey {
  id: string
  name: string
  prefix: string
  created_at: string
  last_used_at: string | null
}

export interface ListenerPairing {
  id: string
  name: string
  environment: Environment
  expires_at: string
  qr_data_url: string
}

export interface PaymentAudit {
  invoice_id: string
  admin_username: string
  previous_status: string
  new_status: string
  reason: string
  created_at: string
}

export interface CreatedOrder {
  id: string
  invoice_id: string
  amount: number
  base_amount: number
  unique_code: number
  payment_method: PaymentMethod | null
  account_id: string | null
  account_name: string | null
  account_bank: string | null
  account_number: string | null
  status: string
  expires_at: string
  created_at: string
  paid_at?: string | null
  payment_source?: string | null
  environment: Environment
  qris_id: string | null
  qris_name: string | null
  qr_data_url: string | null
  checkout_mode?: CheckoutMode
  checkout_url?: string
}

export interface PaymentLink {
  id: string
  invoice_id: string
  amount: number
  description: string | null
  status: 'PENDING' | 'PAID' | 'EXPIRED' | 'REVOKED'
  expires_at: string
  created_at: string
}

export interface OrderDetails extends Order {
  base_amount: number
  unique_code: number
  account_number: string | null
  qr_data_url: string | null
  checkout_url?: string
}

export interface Stats {
  environment: Environment
  total: number
  pending: number
  paid: number
  paid_amount: number
}

export interface DailyPoint {
  day: string
  total: number
  paid: number
  paid_amount: number
}

export interface Paged<T> {
  data: T[]
  next_offset: number | null
}

export interface ListenerInfo {
  endpoint: string
  health_endpoint: string
  configured: boolean
  keys: ListenerKey[]
}

export interface ListenerEvent {
  id: string
  device_id: string
  stage: string
  source: string | null
  reference: string | null
  amount: number | null
  detail: string | null
  created_at: string
}

async function publicRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...options,
    cache: 'no-store',
    credentials: 'omit',
    headers: { accept: 'application/json', ...(options.headers as Record<string, string> | undefined) }
  })
  const data = await response.json()
  if (!response.ok) throw Object.assign(Error(data.error || `HTTP ${response.status}`), { status: response.status })
  return data as T
}

const ENV_KEY = 'qris-dashboard-environment'

export function getEnvironment(): Environment {
  return localStorage.getItem(ENV_KEY) === 'production' ? 'production' : 'sandbox'
}

export function setEnvironment(env: Environment) {
  localStorage.setItem(ENV_KEY, env)
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'x-requested-with': 'qris-dashboard',
    'x-dashboard-environment': getEnvironment(),
    ...(options.headers as Record<string, string>)
  }
  if (options.body) headers['content-type'] = 'application/json'
  const response = await fetch(url, { ...options, credentials: 'same-origin', headers })
  if (response.status === 204) return null as T
  const data = await response.json()
  if (!response.ok) throw Object.assign(Error(data.error || `HTTP ${response.status}`), { status: response.status })
  return data as T
}

export function useApi() {
  return useCallback(<T>(url: string, options?: RequestInit) => request<T>(url, options), [])
}

export const api = {
  login: (username: string, password: string) =>
    request<{ username: string; expires_at: string; must_change_password: boolean }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    }),
  me: () => request<{ username: string; must_change_password: boolean }>('/api/auth/me'),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST', body: '{}' }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword })
    }),
  dashboard: () => request<DashboardData>('/api/dashboard'),
  stats: () => request<Stats>('/api/stats'),
  daily: (days = 14) => request<{ environment: Environment; days: number; data: DailyPoint[] }>(`/api/daily?days=${days}`),
  orders: (limit = 50) => request<Paged<Order>>(`/api/orders?limit=${limit}`),
  paymentLinks: () => request<{ data: PaymentLink[] }>('/api/payment-links'),
  createPaymentLink: (amount: number, description: string) =>
    request<PaymentLink & { checkout_url: string }>('/api/payment-links', {
      method: 'POST',
      body: JSON.stringify({ amount, description })
    }),
  rotatePaymentLink: (id: string) =>
    request<{ invoice_id: string; checkout_url: string; expires_at: string }>(
      `/api/payment-links/${encodeURIComponent(id)}/rotate`,
      { method: 'POST', body: '{}' }
    ),
  revokePaymentLink: (id: string) =>
    request<{ ok: boolean; invoice_id: string; status: string }>(
      `/api/payment-links/${encodeURIComponent(id)}/revoke`,
      { method: 'POST', body: '{}' }
    ),
  mutations: (limit = 50, accountId?: string) =>
    request<Paged<Mutation>>(`/api/mutations?limit=${limit}${accountId ? `&account_id=${encodeURIComponent(accountId)}` : ''}`),
  deliveries: (limit = 50) => request<Paged<Delivery>>(`/api/deliveries?limit=${limit}`),
  qrisProfiles: (limit = 100) => request<QrisProfile[]>(`/api/qris-profiles?limit=${limit}`),
  webhooks: () => request<Webhook[]>('/api/webhooks'),
  apiKeys: () => request<ApiKey[]>('/api/keys'),
  listenerKeys: () => request<ListenerKey[]>('/api/listener-keys'),
  listenerInfo: () => request<ListenerInfo>('/api/listener'),
  listenerEvents: (limit = 50) => request<Paged<ListenerEvent>>(`/api/listener-events?limit=${limit}`),
  accounts: () => request<Account[]>('/api/accounts'),
  checkoutReturnOrigins: () => request<CheckoutReturnOrigin[]>('/api/checkout-return-origins'),
  checkoutBranding: () => request<CheckoutBranding>('/api/checkout-branding'),
  updateCheckoutBranding: (body: Pick<CheckoutBranding, 'merchant_name' | 'accent_color'>) =>
    request<CheckoutBranding>('/api/checkout-branding', { method: 'PUT', body: JSON.stringify(body) }),
  uploadCheckoutLogo: (imageDataUrl: string) =>
    request<CheckoutBranding>('/api/checkout-branding/logo', {
      method: 'POST',
      body: JSON.stringify({ image_data_url: imageDataUrl })
    }),
  deleteCheckoutLogo: () => request<{ ok: boolean; cleanup_warning?: string }>('/api/checkout-branding/logo', { method: 'DELETE' }),
  createCheckoutReturnOrigin: (origin: string) =>
    request<CheckoutReturnOrigin>('/api/checkout-return-origins', {
      method: 'POST',
      body: JSON.stringify({ origin })
    }),
  deleteCheckoutReturnOrigin: (id: string) =>
    request<void>(`/api/checkout-return-origins/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  createAccount: (body: Record<string, unknown>) =>
    request<Account>('/api/accounts', { method: 'POST', body: JSON.stringify(body) }),
  updateAccount: (id: string, body: Record<string, unknown>) =>
    request<{ ok: boolean }>(`/api/accounts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body)
    }),
  deleteAccount: (id: string) =>
    request<void>(`/api/accounts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  createOrder: (body: Record<string, unknown>) =>
    request<CreatedOrder>('/api/orders', { method: 'POST', body: JSON.stringify(body) }),
  rotateCheckoutLink: (invoiceId: string) =>
    request<{ invoice_id: string; checkout_url: string; expires_at: string }>(
      `/api/orders/${encodeURIComponent(invoiceId)}/checkout-link`,
      { method: 'POST', body: '{}' }
    ),
  orderDetails: (invoiceId: string) =>
    request<OrderDetails>(`/api/orders/${encodeURIComponent(invoiceId)}`),
  markPaid: (invoiceId: string) =>
    request<{ ok: boolean }>(`/api/orders/${encodeURIComponent(invoiceId)}/mark-paid`, {
      method: 'POST',
      body: '{}'
    }),
  // QRIS profiles
  createQrisProfile: (name: string, payload: string, imageDataUrl?: string) =>
    request<{ qris_id: string; active: boolean; name: string }>('/api/qris-profiles', {
      method: 'POST',
      body: JSON.stringify({ name, payload, ...(imageDataUrl ? { image_data_url: imageDataUrl } : {}) })
    }),
  updateQrisProfile: (id: string, body: Record<string, unknown>) =>
    request<{ ok: boolean }>(`/api/qris-profiles/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body)
    }),
  deleteQrisProfile: (id: string) =>
    request<void>(`/api/qris-profiles/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  // Webhooks
  createWebhook: (url: string, secret: string) =>
    request<{ id: string; url: string; active: boolean }>('/api/webhooks', {
      method: 'POST',
      body: JSON.stringify({ url, secret })
    }),
  toggleWebhook: (id: string, active: boolean) =>
    request<{ id: string; active: boolean }>(`/api/webhooks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ active })
    }),
  deleteWebhook: (id: string) =>
    request<void>(`/api/webhooks/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  // API keys
  createApiKey: (name: string) =>
    request<{ id: string; name: string; prefix: string; key: string }>('/api/keys', {
      method: 'POST',
      body: JSON.stringify({ name })
    }),
  deleteApiKey: (id: string) => request<void>(`/api/keys/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  // Listener keys
  createListenerKey: (name: string) =>
    request<{ id: string; name: string; prefix: string; key: string }>('/api/listener-keys', {
      method: 'POST',
      body: JSON.stringify({ name })
    }),
  createListenerPairing: (name: string, serverUrl: string) =>
    request<ListenerPairing>('/api/listener-pairings', {
      method: 'POST',
      body: JSON.stringify({ name, server_url: serverUrl })
    }),
  deleteListenerKey: (id: string) =>
    request<void>(`/api/listener-keys/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  publicCheckout: (token: string) =>
    publicRequest<PublicCheckout>(`/api/public/checkout/${encodeURIComponent(token)}`),
  publicCheckoutStatus: (token: string) =>
    publicRequest<PublicCheckoutStatus>(`/api/public/checkout/${encodeURIComponent(token)}/status`),
  selectCheckoutMethod: (token: string, payment_method: PaymentMethod, account_id?: string) =>
    publicRequest<{ ok: boolean; invoice_id: string; payment_method: PaymentMethod }>(
      `/api/public/checkout/${encodeURIComponent(token)}/select-method`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ payment_method, ...(account_id ? { account_id } : {}) })
      }
    )
}
