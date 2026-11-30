import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatusBadge } from '../src/components/StatusBadge';
import { formatCurrency } from '../src/lib/api';

describe('Assessment 01 — InsureCore UI Components & Formatters', () => {
  it('renders readable status badges for underwriting and claims states', () => {
    render(<StatusBadge status="REFERRED_UNDERWRITING" />);
    expect(screen.getByText('REFERRED UNDERWRITING')).toBeInTheDocument();
  });

  it('formats currency deterministically to two decimal places', () => {
    expect(formatCurrency('1616.36')).toBe('$1,616.36');
    expect(formatCurrency(7350)).toBe('$7,350.00');
    expect(formatCurrency(null)).toBe('$0.00');
  });
});
