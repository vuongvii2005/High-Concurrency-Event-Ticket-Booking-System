const API = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api'

async function send(path: string, method: string, body?: unknown, token?: string) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) {
    const data = await response.json()
    throw new Error(data.message ?? `Request failed (${response.status})`)
  }
  return response
}

export async function request<T>(path: string, method = 'GET', body?: unknown, token?: string): Promise<T> {
  const response = await send(path, method, body, token)
  return response.json() as Promise<T>
}

export async function downloadOrders(eventId: string, status: string, token: string) {
  const filter = status ? '?status=' + encodeURIComponent(status) : ''
  const response = await send('/events/' + eventId + '/orders.csv' + filter, 'GET', undefined, token)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(await response.blob())
  link.download = 'eventhub-' + eventId + '-' + (status || 'all') + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
