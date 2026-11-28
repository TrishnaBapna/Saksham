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

  async getFirebaseIdToken(): Promise<string | null> {
    if (!isFirebaseConfigured || !app) return null;
    try {
      const auth = getAuth(app);
      const user = auth.currentUser;
      if (!user) return null;
      return await user.getIdToken();
    } catch {
      return null;
    }
  },

  async syncServerSession(): Promise<HybridSessionResult> {
    const baseUrl = getFastApiBaseUrl();
    if (!baseUrl) {
      return { configured: false, authenticated: false };
    }

    const token = await this.getFirebaseIdToken();
    if (!token) {
      return { configured: true, authenticated: false, error: 'No Firebase ID token available' };
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(`${baseUrl}/api/v1/auth/session`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!res.ok) {
        return { configured: true, authenticated: false, error: `HTTP ${res.status}` };
      }

      const data = await res.json();
      return {
        configured: true,
        authenticated: Boolean(data.authenticated),
        uid: data.uid,
        role: data.role,
        sessionBackend: data.session_backend,
      };
    } catch (err: any) {
      return {
        configured: true,
        authenticated: false,
        error: err?.name === 'AbortError' ? 'Timeout' : 'Network unavailable',
      };
    }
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
