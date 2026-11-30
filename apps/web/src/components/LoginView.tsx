'use client';

import React, { useState } from 'react';
import { ShieldCheck, ArrowRight, Lock, AlertCircle } from 'lucide-react';
import { apiFetch, saveSession, AuthUser } from '@/lib/api';

const COHORT_ACCOUNTS = [
  { role: 'POLICYHOLDER', name: 'Claire Bennett', email: 'claire.bennett@synthetic.insurecore.test', scope: 'Auto & Home policies, renewals, claims, appeals' },
  { role: 'POLICYHOLDER', name: 'Devon Patel', email: 'devon.patel@synthetic.insurecore.test', scope: 'Commercial Cyber policy & cross-tenant isolation' },
  { role: 'AGENT', name: 'Marcus Vance', email: 'marcus.vance@synthetic.insurecore.test', scope: 'Decimal quote rating, policy binding & renewals' },
  { role: 'UNDERWRITER', name: 'Elena Rostova', email: 'elena.rostova@synthetic.insurecore.test', scope: 'High-risk quote referrals & endorsement sign-off' },
  { role: 'CLAIMS_OFFICER', name: 'David Okonkwo', email: 'david.okonkwo@synthetic.insurecore.test', scope: 'Completeness checks, assessments & appeal review' },
  { role: 'FINANCE_OFFICER', name: 'Hannah Lin', email: 'hannah.lin@synthetic.insurecore.test', scope: 'Idempotent single-payout settlement ledger' },
  { role: 'ADMIN', name: 'Samuel Mercer', email: 'admin@synthetic.insurecore.test', scope: 'FastAPI analytics, audit ledger & DLQ recovery' },
];

export function LoginView({ onSuccess }: { onSuccess: (user: AuthUser) => void }) {
  const [email, setEmail] = useState('claire.bennett@synthetic.insurecore.test');
  const [password, setPassword] = useState('InsureCore2026!');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function doLogin(targetEmail: string, targetPassword: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ accessToken: string; user: AuthUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
      });
      saveSession(res.accessToken, res.user);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F6F5F0] flex flex-col">
      <header className="border-b border-[#DFDDD5] bg-white px-6 lg:px-10 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-[3px] bg-[#0F4C3A] flex items-center justify-center text-white">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="font-semibold tracking-tight text-[15px] text-[#161C1A]">InsureCore</span>
            <span className="hidden sm:inline text-xs text-[#5A6460] border-l border-[#DFDDD5] pl-2.5">
              Policy Administration, Underwriting &amp; Claims Control Plane
            </span>
          </div>
        </div>
        <div className="font-mono text-[11px] text-[#5A6460] bg-[#FAF9F5] border border-[#DFDDD5] px-2.5 py-1 rounded-[3px]">
          RATING v2.1.0 · SYNTHETIC COHORT
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-5 ic-sheet p-7">
          <div className="mb-6 pb-4 border-b border-[#EEECE5]">
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#0F4C3A] mb-1">
              Authorized Access
            </p>
            <h1 className="text-lg font-semibold text-[#161C1A] tracking-tight">
              Access your workbench
            </h1>
            <p className="text-xs text-[#5A6460] mt-1 leading-relaxed">
              Sign in with your cohort credentials. Access tokens expire after 15 minutes with rotating
              HttpOnly refresh sessions and server-enforced RBAC.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-[3px] border border-[#EAB8B8] bg-[#FCEFEF] text-[#9E2A2B] text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void doLogin(email, password);
            }}
            className="space-y-4"
          >
            <div>
              <label htmlFor="email" className="block text-xs font-medium text-[#161C1A] mb-1">
                Email Address
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="ic-input"
                placeholder="name@synthetic.insurecore.test"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-medium text-[#161C1A] mb-1">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="ic-input"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="ic-btn-primary w-full flex items-center justify-center gap-2 py-2.5"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{loading ? 'Verifying session...' : 'Sign In'}</span>
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-[#EEECE5] text-[11px] text-[#5A6460] leading-relaxed">
            Synthetic sandbox environment for educational evaluation. Do not submit real personal,
            medical, or payment credentials.
          </div>
        </section>

        <section className="lg:col-span-7 ic-sheet overflow-hidden">
          <div className="px-6 py-4 border-b border-[#DFDDD5] bg-[#FAF9F5] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#161C1A]">Role Directory — One-Click Evaluation</h2>
              <p className="text-xs text-[#5A6460] mt-0.5">
                Switch between all 6 business roles to verify permissions, approvals, and data isolation.
              </p>
            </div>
            <span className="font-mono text-[11px] text-[#161C1A] bg-white border border-[#DFDDD5] px-2 py-1 rounded-[3px] shrink-0">
              InsureCore2026!
            </span>
          </div>
          <div className="divide-y divide-[#EEECE5]">
            {COHORT_ACCOUNTS.map((acct) => (
              <button
                key={acct.email}
                type="button"
                disabled={loading}
                onClick={() => {
                  setEmail(acct.email);
                  setPassword('InsureCore2026!');
                  void doLogin(acct.email, 'InsureCore2026!');
                }}
                className="w-full px-6 py-3 text-left hover:bg-[#FAF9F5] transition-colors flex items-center justify-between gap-4 group"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[13.5px] font-medium text-[#161C1A]">{acct.name}</span>
                    <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded-[2px] bg-[#F1F0EA] text-[#3F4844] border border-[#DFDDD5]">
                      {acct.role.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-[#5A6460] truncate mt-0.5">{acct.scope}</p>
                </div>
                <ArrowRight className="w-4 h-4 text-[#8B938F] group-hover:text-[#0F4C3A] shrink-0 transition-colors" />
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
