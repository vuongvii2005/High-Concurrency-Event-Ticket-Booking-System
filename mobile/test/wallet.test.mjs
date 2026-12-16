import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ticketIndex, walletLabel } from '../src/wallet.ts';

test('a scan never reveals another ticket until the group chooses to switch', () => {
  const tickets = [
    { id: 'a', status: 'used' },
    { id: 'b', status: 'valid' },
    { id: 'c', status: 'valid' },
  ];
  const initial = ticketIndex(tickets, null);
  assert.equal(initial, 1);
  const shown = tickets[initial].id;
  tickets[initial].status = 'used';
  assert.equal(ticketIndex(tickets, shown), 1);
  assert.equal(ticketIndex(tickets.toReversed(), 'a'), 2);
  assert.equal(ticketIndex(tickets, null), 2);
  tickets[2].status = 'used';
  assert.equal(ticketIndex(tickets, null), 0);
});

test('the wallet distinguishes cancellation, partial admission, completion, and expiry', () => {
  const order = {
    status: 'confirmed',
    quantity: 3,
    checked_in: 0,
    server_time: '2026-12-17T12:00:00Z',
    ends_at: '2026-12-17T15:00:00Z',
  };
  assert.equal(walletLabel(order), '3 vé');
  assert.equal(walletLabel({ ...order, checked_in: 1 }), 'Đã dùng 1/3 vé');
  assert.equal(walletLabel({ ...order, checked_in: 3 }), 'Đã dùng hết vé');
  assert.equal(walletLabel({ ...order, server_time: order.ends_at }), 'Đã kết thúc');
  assert.equal(walletLabel({ ...order, status: 'expired' }), 'Đã hết hạn');
  assert.equal(walletLabel({ ...order, status: 'cancelled', event_status: 'cancelled' }), 'Sự kiện đã hủy');
});
