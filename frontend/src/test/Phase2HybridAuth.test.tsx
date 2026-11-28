import { describe, it, expect, beforeEach, vi } from 'vitest';
import { HybridApiService } from '../services/hybridApiService.js';

describe('Phase 2: HybridApiService (Configured & Unconfigured Modes)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('1. returns configured: false cleanly when VITE_FASTAPI_BASE_URL is unset', async () => {
    vi.stubEnv('VITE_FASTAPI_BASE_URL', '');
    expect(HybridApiService.isConfigured()).toBe(false);
    const res = await HybridApiService.authorizedRequest('/api/v1/patient/overview');
    expect(res.configured).toBe(false);
    expect(res.ok).toBe(false);
    expect(res.status).toBe(0);
  });

  it('2. forwards Bearer token and retries once on 401 expired token when FastAPI is configured', async () => {
    vi.stubEnv('VITE_FASTAPI_BASE_URL', 'http://127.0.0.1:8000');
    expect(HybridApiService.isConfigured()).toBe(true);

    const tokenSpy = vi
      .spyOn(HybridApiService, 'getFirebaseIdToken')
      .mockResolvedValueOnce('expired-token-123')
      .mockResolvedValueOnce('refreshed-token-456');

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'Expired' }), { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ portal: 'patient', uid: 'u1', role: 'patient' }), { status: 200 })
      );
    vi.stubGlobal('fetch', fetchMock);

    const res = await HybridApiService.authorizedRequest<{ portal: string; role: string }>(
      '/api/v1/patient/overview'
    );

    expect(tokenSpy).toHaveBeenCalledTimes(2);
    expect(tokenSpy).toHaveBeenNthCalledWith(1, false);
    expect(tokenSpy).toHaveBeenNthCalledWith(2, true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.configured).toBe(true);
    expect(res.ok).toBe(true);
    expect(res.status).toBe(200);
    expect(res.data?.role).toBe('patient');
  });

  it('3. handles HTTP 403 unauthorized cleanly without leaking internal errors', async () => {
    vi.stubEnv('VITE_FASTAPI_BASE_URL', 'http://127.0.0.1:8000');
    vi.spyOn(HybridApiService, 'getFirebaseIdToken').mockResolvedValue('patient-token');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'Forbidden' }), { status: 403 }))
    );

    const res = await HybridApiService.authorizedRequest('/api/v1/admin/overview');
    expect(res.configured).toBe(true);
    expect(res.ok).toBe(false);
    expect(res.status).toBe(403);
    expect(res.error).toMatch(/not authorized/i);
  });
});
