const API = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api'

async function send(path: string, method: string, body?: unknown, token?: string) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new Error('Không kết nối được với máy chủ. Kiểm tra mạng rồi thử lại.')
  })
  if (!response.ok) {
    if (response.status === 401)
      throw new Error(token ? 'Phiên đã hết hạn. Hãy đăng nhập lại.' : 'Email hoặc mật khẩu chưa đúng.')
    if (response.status === 403) throw new Error('Bạn không có quyền thực hiện thao tác này.')
    const data = await response.json().catch(() => null)
    if (data?.message === 'Invalid event time')
      throw new Error('Chọn giờ bắt đầu trong tương lai và giờ kết thúc muộn hơn.')
    if (data?.message === 'Event is not a draft')
      throw new Error('Sự kiện đã thay đổi. Hãy quay lại và làm mới danh sách.')
    if (typeof data?.message === 'string' && /[^\u0020-\u007e]/.test(data.message) && response.status < 500)
      throw new Error(data.message)
    throw new Error('Không thực hiện được yêu cầu. Kiểm tra thông tin và thử lại.')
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
