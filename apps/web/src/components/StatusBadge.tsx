'use client';

import React from 'react';

const STYLE_MAP: Record<string, string> = {
  ACTIVE: 'bg-[#ECF5F1] text-[#0F4C3A] border-[#C6E2D6]',
  APPROVED: 'bg-[#ECF5F1] text-[#0F4C3A] border-[#C6E2D6]',
  APPEAL_APPROVED: 'bg-[#ECF5F1] text-[#0F4C3A] border-[#C6E2D6]',
  SETTLED: 'bg-[#E8F1F8] text-[#1D4E78] border-[#C1D9EC]',
  BOUND: 'bg-[#E8F1F8] text-[#1D4E78] border-[#C1D9EC]',
  APPLIED: 'bg-[#ECF5F1] text-[#0F4C3A] border-[#C6E2D6]',
  VERIFIED: 'bg-[#ECF5F1] text-[#0F4C3A] border-[#C6E2D6]',
  CLEAN: 'bg-[#ECF5F1] text-[#0F4C3A] border-[#C6E2D6]',
  QUOTED: 'bg-[#F3F2EE] text-[#3F4844] border-[#DDDAD2]',
  SUBMITTED: 'bg-[#F3F2EE] text-[#3F4844] border-[#DDDAD2]',
  UNDER_REVIEW: 'bg-[#FDF6EA] text-[#8A5A1E] border-[#EED7B2]',
  REFERRED_UNDERWRITING: 'bg-[#FDF6EA] text-[#8A5A1E] border-[#EED7B2]',
  INCOMPLETE: 'bg-[#FDF6EA] text-[#8A5A1E] border-[#EED7B2]',
  APPEALED: 'bg-[#FDF6EA] text-[#8A5A1E] border-[#EED7B2]',
  REQUESTED: 'bg-[#FDF6EA] text-[#8A5A1E] border-[#EED7B2]',
  OFFERED: 'bg-[#FDF6EA] text-[#8A5A1E] border-[#EED7B2]',
  PENDING: 'bg-[#FDF6EA] text-[#8A5A1E] border-[#EED7B2]',
  MEDIUM: 'bg-[#FDF6EA] text-[#8A5A1E] border-[#EED7B2]',
  REJECTED: 'bg-[#FCEFEF] text-[#9E2A2B] border-[#F0C6C6]',
  APPEAL_REJECTED: 'bg-[#FCEFEF] text-[#9E2A2B] border-[#F0C6C6]',
  DECLINED: 'bg-[#FCEFEF] text-[#9E2A2B] border-[#F0C6C6]',
  FAILED: 'bg-[#FCEFEF] text-[#9E2A2B] border-[#F0C6C6]',
  HIGH: 'bg-[#FCEFEF] text-[#9E2A2B] border-[#F0C6C6]',
  EXPIRED: 'bg-[#F1F0EC] text-[#6B726F] border-[#DBD8D0]',
  RENEWED: 'bg-[#F1F0EC] text-[#6B726F] border-[#DBD8D0]',
  DEAD_LETTER: 'bg-[#FCEFEF] text-[#9E2A2B] border-[#F0C6C6]',
  REPLAYED: 'bg-[#ECF5F1] text-[#0F4C3A] border-[#C6E2D6]',
};

export function StatusBadge({ status }: { status: string }) {
  const normalized = (status ?? 'UNKNOWN').toUpperCase();
  const cls = STYLE_MAP[normalized] ?? 'bg-[#F3F2EE] text-[#3F4844] border-[#DDDAD2]';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium tracking-[0.03em] border rounded ${cls}`}
    >
      {normalized.replace(/_/g, ' ')}
    </span>
  );
}
