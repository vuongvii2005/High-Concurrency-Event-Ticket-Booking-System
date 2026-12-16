export const filters = { all: 'Tất cả', published: 'Đã công bố', draft: 'Bản nháp', cancelled: 'Đã hủy' }
export type Filter = keyof typeof filters
export type Show = {
  id: string
  title: string
  starts_at: string
  venue_name: string
  status: Exclude<Filter, 'all'>
  sales_paused: boolean
}

function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
}

export function filterEvents(events: Show[], query: string) {
  const term = normalize(query.trim())
  return term ? events.filter((event) => normalize(event.title + ' ' + event.venue_name).includes(term)) : events
}

export function localDateTime(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

// One handler per camera session. A JSON response can arrive much later than the next video frame.
export function scanHandler(submit: (code: string) => Promise<void>) {
  let reading = false
  let lastCode = ''
  let lastSeen = 0
  let resumeAt = 0
  return async (code: string) => {
    const now = performance.now()
    if (code === lastCode && now - lastSeen < 2000) {
      lastSeen = now
      return
    }
    if (reading || now < resumeAt) return
    lastCode = code
    lastSeen = now
    reading = true
    try {
      await submit(code)
    } finally {
      reading = false
      resumeAt = performance.now() + 1200
    }
  }
}
