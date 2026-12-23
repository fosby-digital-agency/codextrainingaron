export const properties = new Map([
  ['store', { name: 'Web Store', variation: 0 }],
  ['outlet', { name: 'Outlet Store', variation: 31 }],
  ['market', { name: 'Marketplace', variation: 73 }],
]);

const dayMs = 86_400_000;

export function makeReport(days, now = new Date(), property = properties.get('store')) {
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - dayMs;
  const points = [];
  const activity = [];
  for (let offset = days - 1; offset >= 0; offset--) {
    const timestamp = end - offset * dayMs;
    const date = new Date(timestamp).toISOString().slice(0, 10);
    const seed = Math.floor(timestamp / dayMs) + property.variation;
    const volume = 28 + (seed * 83 % 31) + Math.round(14 * Math.sin(seed * 1.4));
    let gross = 0;
    let refunded = 0;
    let refunds = 0;
    for (let index = 0; index < volume; index++) {
      const refund = (seed + index * 13) % 29 === 0;
      const amount = 1400 + ((seed * 89 + index * 1709) % 14_000);
      const hour = Math.floor(index * 24 / volume);
      const time = new Date(timestamp + hour * 3_600_000 + (index * 11 % 60) * 60_000);
      activity.push({
        id: 'TX-' + (seed * 100 + index).toString(36).toUpperCase(),
        time: time.toISOString(),
        type: refund ? 'Refund' : 'Purchase',
        amount: refund ? -amount : amount,
      });
      if (refund) {
        refunded += amount;
        refunds++;
      } else {
        gross += amount;
      }
    }
    points.push({ date, gross, refunded, purchases: volume - refunds, refunds });
  }
  const totals = points.reduce((sum, point) => ({
    gross: sum.gross + point.gross,
    refunded: sum.refunded + point.refunded,
    purchases: sum.purchases + point.purchases,
    refunds: sum.refunds + point.refunds,
  }), { gross: 0, refunded: 0, purchases: 0, refunds: 0 });
  activity.sort((a, b) => b.time.localeCompare(a.time));
  return { points, totals, property: property.name, activity: activity.slice(0, 100), generatedAt: now.toISOString() };
}
