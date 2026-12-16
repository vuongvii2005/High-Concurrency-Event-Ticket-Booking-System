import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { filterEvents, localDateTime, scanHandler } from '../src/events.ts'

test('organizer search ignores Vietnamese marks and space around the query', () => {
  const shows = [
    { title: 'Đêm nhạc', venue_name: 'Nhà hát Lớn' },
    { title: 'Hội sách', venue_name: 'Đà Nẵng' },
  ]
  assert.deepEqual(filterEvents(shows, '  DEM nhạc '), [shows[0]])
  assert.deepEqual(filterEvents(shows, 'da nang'), [shows[1]])
  assert.deepEqual(filterEvents(shows, ' '), shows)
  assert.deepEqual(filterEvents(shows, '*'), [])
})

test('datetime-local round trips in the organizer’s time zone across midnight', () => {
  const start = new Date(2027, 0, 31, 23, 30)
  const end = new Date(start.getTime() + 7200000)
  assert.equal(localDateTime(start), '2027-01-31T23:30')
  assert.equal(localDateTime(end), '2027-02-01T01:30')
  assert.equal(new Date(localDateTime(start)).getTime(), start.getTime())
})

test('a stationary code, a pending response and the feedback delay each block a second submission', async (t) => {
  let now = 100
  t.mock.method(performance, 'now', () => now)
  const seen = []
  let release
  const scan = scanHandler(async (code) => {
    seen.push(code)
    if (seen.length === 1)
      await new Promise((resolve) => {
        release = resolve
      })
  })
  const pending = scan('first')
  now += 3000
  await scan('second')
  release()
  await pending
  now += 400
  await scan('second')
  assert.deepEqual(seen, ['first'])
  now += 1200
  await scan('second')
  for (let i = 0; i < 6; i++) {
    now += 900
    await scan('second')
  }
  assert.deepEqual(seen, ['first', 'second'])
  now += 2500
  await scan('second')
  assert.deepEqual(seen, ['first', 'second', 'second'])
})
