export const OTP_LENGTH = 6;

export const REQUEST_DETAILS_MAX = 2000;

export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? `${import.meta.env.BASE_URL}api`;
export const API_TIMEOUT_MS = 30000;
export const CONSENTS_TIMEOUT_MS = 10000;

export type LaunchSource = 'APP' | 'WEB';

export function getLaunchSource(): LaunchSource {
  const source = new URLSearchParams(window.location.search).get('source');
  return source?.toLowerCase() === 'app' ? 'APP' : 'WEB';
}
