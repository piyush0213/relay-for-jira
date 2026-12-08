import React from 'react';
import { Lozenge, Badge, Text, Inline, Box, xcss } from '@forge/react';

export const healthAppearance = (h) => (h >= 80 ? 'success' : h >= 55 ? 'moved' : 'removed');
export const sevAppearance = (s) => (s === 'high' ? 'removed' : s === 'medium' ? 'moved' : 'default');

export const HealthLozenge = ({ health, label }) => (
  <Lozenge appearance={healthAppearance(health)} isBold>
    {`${health} · ${label}`}
  </Lozenge>
);

export const RISK_LABEL = {
  BLOCKED: 'Blocked',
  SOFT_BLOCK: 'Maybe blocked',
  UNANSWERED: 'Unanswered Qs',
  PING_PONG: 'Ping-pong',
  STALE: 'Stale',
  BUS_FACTOR: 'Solo context',
  ORPHANED: 'Orphaned',
  THIN_SPEC: 'Thin spec',
  OVERDUE: 'Overdue',
};

export const Stat = ({ label, value, appearance = 'default' }) => (
  <Box xcss={xcss({ padding: 'space.150', borderRadius: 'border.radius.200', backgroundColor: 'color.background.neutral', minWidth: '120px' })}>
    <Inline space="space.100" alignBlock="center">
      <Badge appearance={appearance}>{value}</Badge>
      <Text size="small" weight="medium">{label}</Text>
    </Inline>
  </Box>
);

export const ago = (iso) => {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  return `${d}d ago`;
};
