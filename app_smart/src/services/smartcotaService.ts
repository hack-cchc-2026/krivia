import type { LatencyMode, OperationMode, RuntimeConfig } from '../types/smartcota';
import { LiveApiProvider } from './apiClient';
import { MockEmulatorProvider } from './mockEngine';
import type { SmartCotaDataProvider } from './providerTypes';

const CONFIG_KEY = 'smartcota_runtime_config_v1';
const TOKEN_KEY = 'smartcota_jwt_token_v1';
const AUTH_EMAIL_KEY = 'smartcota_auth_email_v1';
const TENANT_KEY = 'smartcota_active_tenant_v1';

const DEFAULT_API_URL =
  (import.meta.env?.VITE_API_URL as string | undefined) || 'https://agent.krivia.com';

export function loadRuntimeConfig(): RuntimeConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<RuntimeConfig>;
      return {
        mode: parsed.mode === 'LIVE' ? 'LIVE' : 'EMULATED',
        apiBaseUrl: parsed.apiBaseUrl || DEFAULT_API_URL,
        latencyMode: parsed.latencyMode === 'REALISTIC' ? 'REALISTIC' : 'FAST',
      };
    }
  } catch {
    // ignore storage failures
  }
  return {
    mode: 'EMULATED',
    apiBaseUrl: DEFAULT_API_URL,
    latencyMode: 'FAST',
  };
}

export function saveRuntimeConfig(cfg: RuntimeConfig): void {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage failures
  }
}

class SmartCotaServiceRegistry {
  private config: RuntimeConfig;
  private token: string | null;
  private authEmail: string | null;
  private tenantId: string;
  public readonly mockProvider: MockEmulatorProvider;
  public readonly liveProvider: LiveApiProvider;

  constructor() {
    this.config = loadRuntimeConfig();
    this.token = (() => {
      try {
        return localStorage.getItem(TOKEN_KEY);
      } catch {
        return null;
      }
    })();
    this.authEmail = (() => {
      try {
        return localStorage.getItem(AUTH_EMAIL_KEY);
      } catch {
        return null;
      }
    })();
    this.tenantId = (() => {
      try {
        return localStorage.getItem(TENANT_KEY) || 'TEN-CONSTRUCTORA-ANDES';
      } catch {
        return 'TEN-CONSTRUCTORA-ANDES';
      }
    })();

    this.mockProvider = new MockEmulatorProvider();
    if (this.token && this.authEmail) {
      this.mockProvider.restoreSession(this.authEmail, this.tenantId);
    }

    this.liveProvider = new LiveApiProvider({
      getBaseUrl: () => this.config.apiBaseUrl,
      getToken: () => this.token,
      getTenantId: () => this.tenantId,
    });
  }

  getConfig(): RuntimeConfig {
    return { ...this.config };
  }

  updateConfig(patch: Partial<RuntimeConfig>): RuntimeConfig {
    this.config = { ...this.config, ...patch };
    saveRuntimeConfig(this.config);
    return { ...this.config };
  }

  setMode(mode: OperationMode): RuntimeConfig {
    return this.updateConfig({ mode });
  }

  setLatencyMode(latencyMode: LatencyMode): RuntimeConfig {
    return this.updateConfig({ latencyMode });
  }

  setSession(token: string | null, email: string | null): void {
    this.token = token;
    this.authEmail = email;
    try {
      if (token && email) {
        localStorage.setItem(TOKEN_KEY, token);
        localStorage.setItem(AUTH_EMAIL_KEY, email);
      } else {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(AUTH_EMAIL_KEY);
      }
    } catch {
      // ignore
    }
    if (!token) {
      this.mockProvider.logout();
    }
  }

  setToken(token: string | null): void {
    this.setSession(token, token ? this.authEmail : null);
  }

  getToken(): string | null {
    return this.token;
  }

  setTenantId(tenantId: string): void {
    this.tenantId = tenantId;
    this.mockProvider.setActiveTenant(tenantId);
    try {
      localStorage.setItem(TENANT_KEY, tenantId);
    } catch {
      // ignore
    }
  }

  getTenantId(): string {
    return this.tenantId;
  }

  get active(): SmartCotaDataProvider {
    return this.config.mode === 'LIVE' ? this.liveProvider : this.mockProvider;
  }
}

export const smartcotaService = new SmartCotaServiceRegistry();
