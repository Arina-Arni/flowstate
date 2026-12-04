// Built-in sample data for the "new sample record" trigger. No external services involved.

export const SAMPLE_SETS = {
  notes: {
    label: 'Notes',
    records: [
      {
        title: '  weekly team sync: launch plan  ',
        body: 'Decide launch date, assign a QA owner, update the pricing page.',
        author: 'Nadia',
        priority: 'high',
      },
      {
        title: 'q3 budget review',
        body: 'Compare cloud spend with forecast and flag anything above 10%.',
        author: 'Rafi',
        priority: 'medium',
      },
      {
        title: 'ideas for onboarding emails',
        body: 'Shorter welcome email, add a 2-minute video, follow up after 3 days.',
        author: 'Sam',
        priority: 'low',
      },
    ],
  },
  signups: {
    label: 'New signups',
    records: [
      { name: 'Ayesha Rahman', email: 'ayesha@example.com', company: 'Nimbus Labs', plan: 'pro', seats: 25 },
      { name: 'Tom Becker', email: 'tom@example.com', company: 'Becker & Co', plan: 'free', seats: 1 },
      { name: 'Lina Park', email: 'lina@example.com', company: 'Orbit Studio', plan: 'Pro', seats: 8 },
    ],
  },
  orders: {
    label: 'Online orders',
    records: [
      { orderId: 'A-1042', customer: 'Karim Hasan', amount: 249.99, currency: 'USD', status: 'paid' },
      { orderId: 'A-1043', customer: 'Mia Chen', amount: 39.5, currency: 'USD', status: 'paid' },
      { orderId: 'A-1044', customer: 'Diego Ruiz', amount: 120, currency: 'USD', status: 'pending' },
    ],
  },
};

export function getSampleRecord(setKey, index = 0) {
  const set = SAMPLE_SETS[setKey];
  if (!set) return undefined;
  const i = ((Number(index) || 0) % set.records.length + set.records.length) % set.records.length;
  return set.records[i];
}
