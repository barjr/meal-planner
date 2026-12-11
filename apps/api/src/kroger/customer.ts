import { KrogerApiError } from './types';

/**
 * Acting for a signed-in Kroger shopper: the OAuth authorization-code flow and the
 * Cart API. This needs the shopper's consent and a user token, unlike product and
 * store lookups, which use the app's own client-credentials token.
 *
 * Tokens only ever live on our server. The phone app holds an opaque session id.
 */

/** cart.basic:write adds items to the cart; profile.compact identifies the shopper. */
export const CUSTOMER_SCOPES = 'cart.basic:write profile.compact';

export interface CustomerTokens {
  accessToken: string;
  refreshToken: string | null;
  /** Unix time in milliseconds. */
  expiresAt: number;
}

export interface CartItem {
  /** Kroger's 13-digit product id (the UPC). */
  upc: string;
  quantity: number;
}

export type Modality = 'PICKUP' | 'DELIVERY';

export interface KrogerCustomerClient {
  authorizeUrl(p: { state: string; codeChallenge: string; redirectUri: string }): string;
  exchangeCode(code: string, codeVerifier: string, redirectUri: string): Promise<CustomerTokens>;
  refresh(refreshToken: string): Promise<CustomerTokens>;
  addToCart(accessToken: string, items: readonly CartItem[], modality: Modality): Promise<void>;
}

/** The shopper's token was rejected and couldn't be refreshed: they must sign in again. */
export class KrogerSignInRequiredError extends Error {
  constructor() {
    super('Sign in to Kroger again.');
    this.name = 'KrogerSignInRequiredError';
  }
}

type FetchFn = typeof fetch;

export class LiveKrogerCustomerClient implements KrogerCustomerClient {
  private readonly baseUrl: string;
  private readonly fetchFn: FetchFn;
  private readonly now: () => number;

  constructor(
    private readonly opts: {
      clientId: string;
      clientSecret: string;
      baseUrl?: string;
      fetchFn?: FetchFn;
      now?: () => number;
    },
  ) {
    this.baseUrl = (opts.baseUrl ?? 'https://api.kroger.com/v1').replace(/\/$/, '');
    this.fetchFn = opts.fetchFn ?? fetch;
    this.now = opts.now ?? Date.now;
  }

  authorizeUrl(p: { state: string; codeChallenge: string; redirectUri: string }): string {
    const params = new URLSearchParams({
      scope: CUSTOMER_SCOPES,
      response_type: 'code',
      client_id: this.opts.clientId,
      redirect_uri: p.redirectUri,
      state: p.state,
      code_challenge: p.codeChallenge,
      code_challenge_method: 'S256',
    });
    return `${this.baseUrl}/connect/oauth2/authorize?${params.toString()}`;
  }

  exchangeCode(code: string, codeVerifier: string, redirectUri: string): Promise<CustomerTokens> {
    return this.token({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    });
  }

  async refresh(refreshToken: string): Promise<CustomerTokens> {
    const tokens = await this.token({ grant_type: 'refresh_token', refresh_token: refreshToken });
    // Without a new refresh token, the old one stays valid (RFC 6749 section 6).
    return { ...tokens, refreshToken: tokens.refreshToken ?? refreshToken };
  }

  async addToCart(accessToken: string, items: readonly CartItem[], modality: Modality) {
    const res = await this.fetchFn(`${this.baseUrl}/cart/add`, {
      method: 'PUT',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ items: items.map((i) => ({ ...i, modality })) }),
    });
    if (res.status === 401) throw new KrogerSignInRequiredError();
    if (!res.ok) {
      throw new KrogerApiError(`Kroger /cart/add failed with HTTP ${res.status}`, res.status);
    }
  }

  private async token(body: Record<string, string>): Promise<CustomerTokens> {
    const basic = Buffer.from(`${this.opts.clientId}:${this.opts.clientSecret}`).toString('base64');
    const res = await this.fetchFn(`${this.baseUrl}/connect/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(body),
    });
    if (res.status === 400 || res.status === 401) throw new KrogerSignInRequiredError();
    if (!res.ok) {
      throw new KrogerApiError(`Kroger token request failed with HTTP ${res.status}`, res.status);
    }
    const json = (await res.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in: number;
    };
    return {
      accessToken: json.access_token,
      refreshToken: json.refresh_token ?? null,
      expiresAt: this.now() + json.expires_in * 1000,
    };
  }
}

/**
 * Stand-in used in mock mode and tests. "Signing in" goes straight back to our
 * callback, and the cart is a list in memory, so the whole flow can be tried
 * without Kroger credentials.
 */
export class MockKrogerCustomerClient implements KrogerCustomerClient {
  readonly carts = new Map<string, Array<CartItem & { modality: Modality }>>();
  private issued = 0;

  authorizeUrl(p: { state: string; codeChallenge: string; redirectUri: string }): string {
    const url = new URL(p.redirectUri);
    url.searchParams.set('code', 'mock-code');
    url.searchParams.set('state', p.state);
    return url.toString();
  }

  async exchangeCode(code: string): Promise<CustomerTokens> {
    if (code !== 'mock-code') throw new KrogerSignInRequiredError();
    return this.tokens();
  }

  async refresh(): Promise<CustomerTokens> {
    return this.tokens();
  }

  async addToCart(accessToken: string, items: readonly CartItem[], modality: Modality) {
    const cart = this.carts.get(accessToken) ?? [];
    cart.push(...items.map((i) => ({ ...i, modality })));
    this.carts.set(accessToken, cart);
  }

  private tokens(): CustomerTokens {
    this.issued += 1;
    return {
      accessToken: `mock-access-${this.issued}`,
      refreshToken: `mock-refresh-${this.issued}`,
      expiresAt: Date.now() + 30 * 60_000,
    };
  }
}
