export const metrics = {
  httpRequestsTotal: new Map<string, number>(),
  settlementConflictTotal: 0,
  documentForbiddenTotal: 0,
  claimsSubmittedTotal: 0,
  settlementsCompletedTotal: 0,
};

export function recordHttpMetric(method: string, route: string, status: number): void {
  const key = `${method}:${route}:${status}`;
  metrics.httpRequestsTotal.set(key, (metrics.httpRequestsTotal.get(key) ?? 0) + 1);
}

export function renderPrometheusMetrics(): string {
  const lines: string[] = [
    '# HELP insurecore_settlement_conflict_total Duplicate settlement attempts blocked',
    '# TYPE insurecore_settlement_conflict_total counter',
    `insurecore_settlement_conflict_total ${metrics.settlementConflictTotal}`,
    '# HELP insurecore_document_forbidden_total Unauthorized document access attempts blocked',
    '# TYPE insurecore_document_forbidden_total counter',
    `insurecore_document_forbidden_total ${metrics.documentForbiddenTotal}`,
    '# HELP insurecore_claims_submitted_total Total claims submitted',
    '# TYPE insurecore_claims_submitted_total counter',
    `insurecore_claims_submitted_total ${metrics.claimsSubmittedTotal}`,
    '# HELP insurecore_settlements_completed_total Total settlements completed',
    '# TYPE insurecore_settlements_completed_total counter',
    `insurecore_settlements_completed_total ${metrics.settlementsCompletedTotal}`,
  ];
  for (const [k, count] of metrics.httpRequestsTotal.entries()) {
    const [method, route, status] = k.split(':');
    lines.push(
      `insurecore_http_requests_total{method="${method}",route="${route}",status="${status}"} ${count}`
    );
  }
  return lines.join('\n') + '\n';
}
