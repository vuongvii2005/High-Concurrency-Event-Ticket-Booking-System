import { BadRequestException, StreamableFile } from '@nestjs/common';
import { Readable } from 'node:stream';
import type { DataSource } from 'typeorm';

export const orderQuery = `
  SELECT b.id, b.status, b.total_amount, b.currency, b.created_at,
         (SELECT sum(i.quantity)::int FROM booking_items i WHERE i.booking_id=b.id) AS quantity,
         (SELECT count(*)::int FROM booking_items i JOIN tickets t ON t.booking_item_id=i.id
          WHERE i.booking_id=b.id AND t.status='used') AS checked_in
  FROM bookings b WHERE b.event_id=$1 AND ($2::text IS NULL OR b.status=$2)
  ORDER BY b.created_at DESC, b.id DESC`;

export function orderFilter(id: string, status?: string) {
  if (status !== undefined && !['held', 'confirmed', 'expired', 'cancelled'].includes(status)) {
    throw new BadRequestException('Invalid booking status');
  }
  return [id, status ?? null];
}

type Order = {
  id: string;
  created_at: Date;
  status: string;
  quantity: number;
  checked_in: number;
  total_amount: string;
  currency: string;
};

async function* csvBatches(db: DataSource, params: (string | null)[]) {
  const runner = db.createQueryRunner();
  try {
    await runner.startTransaction('REPEATABLE READ');
    await runner.query('DECLARE order_export NO SCROLL CURSOR FOR ' + orderQuery, params);
    yield 'order_id,created_at_utc,status,quantity,checked_in,total_amount,currency\r\n';
    for (;;) {
      const rows: Order[] = await runner.query('FETCH FORWARD 500 FROM order_export');
      if (!rows.length) break;
      yield rows.map((row) => [
        row.id, row.created_at.toISOString(), row.status, row.quantity, row.checked_in,
        row.total_amount, /^[A-Z]{3}$/.test(row.currency) ? row.currency : '',
      ].join(',')).join('\r\n') + '\r\n';
    }
    await runner.commitTransaction();
  } finally {
    // Nest destroys the stream on disconnect, including halfway through a report.
    try {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
    } finally {
      await runner.release();
    }
  }
}

export function orderCsv(db: DataSource, id: string, status?: string) {
  const stream = Readable.from(csvBatches(db, orderFilter(id, status)), { objectMode: false });
  return new StreamableFile(stream, {
    type: 'text/csv; charset=utf-8',
    disposition: 'attachment; filename="orders.csv"',
  });
}
