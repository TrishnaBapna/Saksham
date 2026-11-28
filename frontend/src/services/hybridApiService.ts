/**
 * SAKSHAM — HYBRID FASTAPI CLIENT
 *
 * Connects React + Firebase Auth to the FastAPI backend when VITE_FASTAPI_BASE_URL
 * is configured (local hybrid dev or a verified free-tier FastAPI deployment).
 *
 * In pure Firebase Hosting Spark Free mode without a configured FastAPI URL,
 * calls return `{ configured: false }` cleanly without blocking any frontend feature.
 */

import { getAuth } from 'firebase/auth';
import app, { isFirebaseConfigured } from './firebase.js';

export interface HybridSessionResult {
  configured: boolean;
  authenticated: boolean;
  uid?: string;
  role?: string;
  sessionBackend?: string;
  status?: number;
  error?: string;
}

export interface HybridApiResponse<T = unknown> {
  configured: boolean;
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

const getFastApiBaseUrl = (): string => {
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_FASTAPI_BASE_URL) {
    return String(import.meta.env.VITE_FASTAPI_BASE_URL).trim().replace(/\/+$/, '');
  }
  return '';
};

export const HybridApiService = {
  isConfigured(): boolean {
    return Boolean(getFastApiBaseUrl());
  },

  async getFirebaseIdToken(forceRefresh = false): Promise<string | null> {
    if (!isFirebaseConfigured || !app) return null;
    try {
      const auth = getAuth(app);
      const user = auth.currentUser;
      if (!user) return null;
      return await user.getIdToken(forceRefresh);
    } catch {
      return null;
    }
  },

  async authorizedRequest<T = unknown>(
    path: string,
    options: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number } = {}
  ): Promise<HybridApiResponse<T>> {
    const baseUrl = getFastApiBaseUrl();
    if (!baseUrl) {
      return { configured: false, ok: false, status: 0 };
    }

    const executeWithToken = async (token: string): Promise<Response> => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 4000);
      try {
        return await fetch(`${baseUrl}${path}`, {
          method: options.method || 'GET',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }
    };

    const token = await this.getFirebaseIdToken(false);
    if (!token) {
      return {
        configured: true,
        ok: false,
        status: 401,
        error: 'Authentication required.',
      };
    }

    try {
      let res = await executeWithToken(token);

      // Gracefully handle expired Firebase ID tokens by forcing one token refresh
      if (res.status === 401) {
        const refreshedToken = await this.getFirebaseIdToken(true);
        if (refreshedToken && refreshedToken !== token) {
          res = await executeWithToken(refreshedToken);
        }
      }

      if (!res.ok) {
        return {
          configured: true,
          ok: false,
          status: res.status,
          error:
            res.status === 403
              ? 'You are not authorized to access this resource.'
              : res.status === 401
              ? 'Your session has expired. Please sign in again.'
              : `Request failed (HTTP ${res.status}).`,
        };
      }

      const data = (await res.json()) as T;
      return { configured: true, ok: true, status: res.status, data };
    } catch (err: any) {
      return {
        configured: true,
        ok: false,
        status: 0,
        error: err?.name === 'AbortError' ? 'Request timed out' : 'Network unavailable',
      };
    }
  },

  async syncServerSession(): Promise<HybridSessionResult> {
    const res = await this.authorizedRequest<{
      authenticated?: boolean;
      uid?: string;
      role?: string;
      session_backend?: string;
    }>('/api/v1/auth/session', { method: 'POST' });

    if (!res.configured) {
      return { configured: false, authenticated: false };
    }

    if (!res.ok || !res.data) {
      return {
        configured: true,
        authenticated: false,
        status: res.status,
        error: res.error,
      };
    }

    return {
      configured: true,
      authenticated: Boolean(res.data.authenticated),
      uid: res.data.uid,
      role: res.data.role,
      sessionBackend: res.data.session_backend,
      status: res.status,
    };
  },

  async clearServerSession(): Promise<void> {
    const baseUrl = getFastApiBaseUrl();
    if (!baseUrl) return;
    try {
      await fetch(`${baseUrl}/api/v1/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Non-blocking logout cleanup
    }
  },
};
