import axios from 'axios';
import { auth } from '../lib/firebase';

let inMemoryJwtToken: string | null = null;

export function setInMemoryAuthToken(token: string | null): void {
  inMemoryJwtToken = token;
}

export function getInMemoryAuthToken(): string | null {
  return inMemoryJwtToken;
}

const apiOrigin = (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '') || '';

export const api = axios.create({
  baseURL: apiOrigin ? `${apiOrigin}/api` : '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(async (config) => {
  if (inMemoryJwtToken) {
    config.headers.Authorization = `Bearer ${inMemoryJwtToken}`;
    return config;
  }

  try {
    await auth.authStateReady();
    const fbUser = auth.currentUser;
    if (fbUser) {
      const idToken = await fbUser.getIdToken();
      config.headers.Authorization = `Bearer ${idToken}`;
    }
  } catch {
    // Unauthenticated public request
  }
  return config;
});

export function extractErrorMessage(err: unknown, fallback = 'Something went wrong.'): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { error?: string } | undefined;
    if (data?.error) return data.error;
    if (err.message) return err.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
