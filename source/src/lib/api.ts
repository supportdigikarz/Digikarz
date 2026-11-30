/**
 * API-ready service layer. Every function here is the single place a real backend
 * call goes. In this preview NO backend is connected, so each call returns an
 * explicit "not connected" result — the UI never pretends an OTP, KYC check,
 * approval or disbursement succeeded.
 *
 * Wire these to your LSP / lending-partner APIs over HTTPS. Never store PAN,
 * Aadhaar, bank details or documents in localStorage.
 */
export const API_BASE = '/api/v1'; // replace with your gateway

export type NotConnected = { ok: false; reason: 'backend_not_connected'; message: string };
const nc = (what: string): NotConnected => ({
  ok: false,
  reason: 'backend_not_connected',
  message: `${what} is not available in this preview because no backend is connected.`,
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function sendOtp(_mobile: string): Promise<NotConnected> { await wait(700); return nc('OTP delivery'); }
export async function verifyOtp(_mobile: string, _otp: string): Promise<NotConnected> { await wait(700); return nc('OTP verification'); }
export async function startKyc(): Promise<NotConnected> { await wait(800); return nc('KYC verification'); }
export async function fetchOffers(): Promise<NotConnected> { await wait(900); return nc('Lender offers'); }
export async function submitApplication(): Promise<NotConnected> { await wait(900); return nc('Application submission to a lender'); }
export async function trackApplication(_id: string): Promise<NotConnected> { await wait(800); return nc('Application tracking'); }
export async function login(_id: string): Promise<NotConnected> { await wait(700); return nc('Sign-in'); }
export async function sendContact(): Promise<NotConnected> { await wait(700); return nc('Message delivery'); }
