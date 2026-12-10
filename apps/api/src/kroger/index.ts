import type { Config } from '../config';
import { LiveKrogerClient } from './liveClient';
import { MockKrogerClient, type MockProduct } from './mockClient';
import type { KrogerClient } from './types';

export * from './types';
export { LiveKrogerClient, MockKrogerClient };

export function createKrogerClient(
  config: Config,
  mockProducts: readonly MockProduct[],
): KrogerClient {
  if (config.KROGER_MODE === 'live') {
    return new LiveKrogerClient({
      clientId: config.KROGER_CLIENT_ID!,
      clientSecret: config.KROGER_CLIENT_SECRET!,
      baseUrl: config.KROGER_BASE_URL,
    });
  }
  return new MockKrogerClient(mockProducts);
}
