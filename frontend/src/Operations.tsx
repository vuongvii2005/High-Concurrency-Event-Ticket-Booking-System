import { useEffect, useRef, useState } from 'react'
import QrScanner from 'qr-scanner'
import { downloadOrders, request } from './api'
import './Operations.css'

const statuses = { held: 'Đang giữ', confirmed: 'Đã xác nhận', expired: 'Hết hạn', cancelled: 'Đã hủy' }
const messages = {
  accepted: 'Vé hợp lệ · Mời vào',
  already_used: 'Vé đã sử dụng',
  wrong_event: 'Vé thuộc sự kiện khác',
  invalid: 'Mã vé không hợp lệ',
  unconfirmed: 'Đơn chưa xác nhận',
}

type Scan = { result: keyof typeof messages; used_at?: string; ticket_type_name?: string }
type Report = {
  status: string
  description: string | null
  updates: { id: string; message: string; created_at: string }[]
  sales_paused: boolean
  ticketTypes: {
    id: string
    name: string
    capacity: number
    held_count: number
    sold_count: number
    used_count: number
    available: number
  }[]
  orders: {
    id: string
    status: keyof typeof statuses
    created_at: string
    quantity: number
    checked_in: number
    total_amount: string
    currency: string
  }[]
  hasNext: boolean
}

type Props = {
  event: { id: string; status: string; title: string; starts_at: string; venue_name: string }
  token: string
  onBack: () => void
  onCancelled: () => void
}

function CheckIn({ path, token, refresh }: { path: string; token: string; refresh: () => void }) {
  const [result, setResult] = useState<Scan | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [scanning, setScanning] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const scanner = useRef<QrScanner | null>(null)
  const input = useRef<HTMLInputElement>(null)

  function stop() {
    scanner.current?.destroy()
    scanner.current = null
    setScanning(false)
  }
  useEffect(
    () => () => {
      scanner.current?.destroy()
      scanner.current = null
    },
    [],
  )

  async function submit(code: string) {
    setResult(null)
    setError('')
    if (busy) return
    if (!/^[a-f0-9-]{36}$/i.test(code)) {
      setResult({ result: 'invalid' })
      return
    }
    setBusy(true)
    try {
      const scan = await request<Scan>(path + '/check-in', 'POST', { code }, token)
      setResult(scan)
      if (input.current) input.current.value = ''
      if (scan.result === 'accepted' || scan.result === 'already_used') refresh()
    } catch {
      setError('Chưa xác minh được vé. Kiểm tra kết nối và phiên đăng nhập rồi thử lại.')
    } finally {
      setBusy(false)
    }
  }

  async function start() {
    if (!video.current || scanner.current) return
    setError('')
    setResult(null)
    setScanning(true)
    const camera = new QrScanner(
      video.current,
      ({ data }) => {
        if (scanner.current !== camera) return
        stop()
        void submit(data.trim())
      },
      { preferredCamera: 'environment', returnDetailedScanResult: true },
    )
    scanner.current = camera
    try {
      await camera.start()
    } catch {
      if (scanner.current !== camera) return
      stop()
      setError('Không mở được camera. Dùng HTTPS hoặc localhost và cấp quyền camera, hoặc nhập mã vé bên dưới.')
    }
  }

  return (
    <section className="panel gate">
      <h2>Soát vé</h2>
      <p className="muted">Vé hợp lệ sẽ được đánh dấu đã dùng ngay khi quét hoặc xác nhận mã.</p>
      <video ref={video} hidden={!scanning} playsInline muted aria-label="Camera quét mã vé" />
      <button className="primary" disabled={busy} onClick={scanning ? stop : () => void start()}>
        {scanning ? 'Tắt camera' : 'Quét mã QR'}
      </button>
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault()
          void submit(input.current!.value.trim())
        }}
      >
        <label>
          Mã vé
          <input
            ref={input}
            placeholder="Nhập hoặc dán mã vé"
            autoComplete="off"
            spellCheck={false}
            required
            maxLength={64}
            disabled={scanning || busy}
            onChange={() => {
              setResult(null)
              setError('')
            }}
          />
        </label>
        <button disabled={busy || scanning} className="secondary">
          {busy ? 'Đang kiểm tra…' : 'Xác nhận mã'}
        </button>
      </form>
      <div role="status" aria-live="polite">
        {error && <p className="error">{error}</p>}
        {result && (
          <div className={result.result === 'accepted' ? 'response admitted' : 'response denied'}>
            <strong>{messages[result.result]}</strong>
            {result.ticket_type_name && <span>{result.ticket_type_name}</span>}
            {result.used_at && <span>Đã soát lúc {new Date(result.used_at).toLocaleString('vi-VN')}</span>}
          </div>
        )}
      </div>
    </section>
  )
}

function EventChanges({
  event,
  token,
  report,
  onCancelled,
  refresh,
}: Omit<Props, 'onBack'> & {
  report: Report
  refresh: () => void
}) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  async function submit(form: HTMLFormElement, cancel: boolean) {
    if (saving) return
    setSaving(true)
    setError('')
    setSuccess(false)
    const body = Object.fromEntries(new FormData(form))
    if (body.description === (report.description ?? '')) delete body.description
    try {
      await request('/events/' + event.id + (cancel ? '/cancel' : '/updates'), 'POST', body, token)
      if (cancel) onCancelled()
      else {
        form.reset()
        setSuccess(true)
      }
      refresh()
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const cancelled = report.status === 'cancelled'
  return (
    <section className="panel changes">
      <h2>{cancelled ? 'Sự kiện đã hủy' : 'Thông báo cho khách'}</h2>
      {report.updates.map((update) => (
        <div className="update" key={update.id}>
          <time className="muted" dateTime={update.created_at}>
            {new Date(update.created_at).toLocaleString('vi-VN')}
          </time>
          <p>{update.message}</p>
        </div>
      ))}
      {!cancelled && (
        <>
          <details>
            <summary>Đăng thông báo</summary>
            <form
              className="form-grid"
              key={report.description}
              onSubmit={(e) => {
                e.preventDefault()
                void submit(e.currentTarget, false)
              }}
            >
              <label>
                Nội dung công khai
                <textarea name="message" required maxLength={1000} rows={3} />
              </label>
              <p className="muted">Hiển thị trên trang sự kiện và trong đơn của khách.</p>
              <label>
                Mô tả sự kiện
                <textarea name="description" defaultValue={report.description ?? ''} maxLength={10000} rows={3} />
              </label>
              <button className="secondary" disabled={saving}>
                Đăng cập nhật
              </button>
            </form>
          </details>
          {success && <p role="status">Đã đăng thông báo.</p>}
          <details className="danger">
            <summary>Hủy sự kiện</summary>
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault()
                void submit(e.currentTarget, true)
              }}
            >
              <p>
                Thao tác không thể hoàn tác. Hệ thống sẽ trả chỗ, vô hiệu hóa mã vé và ghi nhận hoàn tiền giả lập
                cho đơn đã thanh toán.
              </p>
              <label>
                Lý do gửi cho khách
                <textarea name="reason" rows={3} maxLength={1000} required />
              </label>
              <label>
                Nhập lại tên sự kiện
                <input name="confirmTitle" required maxLength={200} autoComplete="off" />
              </label>
              <button className="secondary" disabled={saving}>
                Xác nhận hủy sự kiện
              </button>
            </form>
          </details>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  )
}

export function Operations({ event, token, onBack, onCancelled }: Props) {
  const path = '/events/' + event.id
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [report, setReport] = useState<Report>()
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const [action, setAction] = useState<'sales' | 'csv'>()
  const [actionError, setActionError] = useState('')
  const refresh = () => setRevision((value) => value + 1)

  useEffect(() => {
    let active = true
    const query = '?page=' + page + (status ? '&status=' + status : '')
    request<Report>(path + '/operations' + query, 'GET', undefined, token)
      .then((data) => {
        if (active) {
          setReport(data)
          setError(false)
        }
      })
      .catch(() => {
        if (active) setError(true)
      })
    return () => {
      active = false
    }
  }, [path, token, status, page, revision])

  async function manage(kind: 'sales' | 'csv') {
    if (!report || action) return
    setActionError('')
    setAction(kind)
    try {
      if (kind === 'csv') await downloadOrders(event.id, status, token)
      else {
        const next = await request<{ sales_paused: boolean }>(
          path + '/sales',
          'POST',
          { paused: !report.sales_paused },
          token,
        )
        setReport((current) => current && { ...current, ...next })
        refresh()
      }
    } catch {
      setActionError(
        kind === 'csv'
          ? 'Không tải được báo cáo CSV.'
          : 'Chưa thể đổi trạng thái bán vé. Hãy cập nhật và thử lại.',
      )
    } finally {
      setAction(undefined)
    }
  }

  function changePage(next: number) {
    setPage(next)
    setReport(undefined)
  }

  const cancelled = event.status === 'cancelled' || report?.status === 'cancelled'
  const used = report?.ticketTypes.reduce((sum, t) => sum + t.used_count, 0) ?? 0
  const sold = report?.ticketTypes.reduce((sum, t) => sum + t.sold_count, 0) ?? 0

  return (
    <div className="operations">
      <header className="page-head">
        <div>
          <button className="text-button" onClick={onBack}>
            ← Danh sách sự kiện
          </button>
          <h1>{event.title}</h1>
          <p className="muted">
            {event.venue_name} · {new Date(event.starts_at).toLocaleString('vi-VN')}
          </p>
        </div>
        <button className="secondary" onClick={refresh}>
          Cập nhật
        </button>
      </header>
      {report && !error && !cancelled && (
        <section className="sales-bar" aria-label="Quản lý bán vé">
          <div role="status">
            <strong>{report.sales_paused ? 'Đang tạm dừng bán vé' : 'Bán vé theo lịch'}</strong>
            <p className="muted">
              {report.sales_paused
                ? 'Khách vẫn có thể thanh toán đơn đang giữ.'
                : 'Tạm dừng chỉ chặn lượt giữ vé mới.'}
            </p>
          </div>
          <button className="secondary" disabled={!!action} onClick={() => void manage('sales')}>
            {action === 'sales' ? 'Đang cập nhật…' : report.sales_paused ? 'Mở bán lại' : 'Tạm dừng bán'}
          </button>
        </section>
      )}
      {actionError && (
        <p role="alert" className="error">
          {actionError}
        </p>
      )}
      <div className="operation-grid">
        <div className="reports">
          {!cancelled && <CheckIn path={path} token={token} refresh={refresh} />}
          {report && !error && (
            <EventChanges
              event={event}
              token={token}
              report={report}
              refresh={refresh}
              onCancelled={() => {
                onCancelled()
                setStatus('')
                changePage(1)
              }}
            />
          )}
        </div>
        <div className="reports">
          {error ? (
            <p className="error" role="alert">
              Không tải được báo cáo. Bấm Cập nhật để thử lại.
            </p>
          ) : !report ? (
            <p role="status">Đang tải báo cáo…</p>
          ) : (
            <>
              <section className="panel">
                <div className="section-head">
                  <h2>Đã soát vé</h2>
                  <strong className="admissions">
                    {used} <small>/ {sold} vé đã bán</small>
                  </strong>
                </div>
                <progress aria-label="Số vé đã soát trên tổng vé đã bán" value={used} max={sold || 1} />
                <div className="table-wrap">
                  <table className="inventory" aria-label="Phân bổ vé theo hạng">
                    <thead>
                      <tr>
                        <th>Hạng vé</th>
                        <th>Sức chứa</th>
                        <th>Đang giữ</th>
                        <th>Đã bán</th>
                        <th>Đã soát</th>
                        <th>Còn lại</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.ticketTypes.map((t) => (
                        <tr key={t.id}>
                          <th scope="row">{t.name}</th>
                          <td data-label="Sức chứa">{t.capacity}</td>
                          <td data-label="Đang giữ">{t.held_count}</td>
                          <td data-label="Đã bán">{t.sold_count}</td>
                          <td data-label="Đã soát">{t.used_count}</td>
                          <td data-label="Còn lại">{cancelled ? '—' : t.available}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="panel">
                <div className="section-head">
                  <h2>Đơn đặt vé</h2>
                  <button
                    className="text-button export"
                    disabled={!!action || !report.orders.length}
                    onClick={() => void manage('csv')}
                    title="Tải tất cả đơn khớp bộ lọc, bao gồm các trang khác"
                  >
                    {action === 'csv' ? 'Đang xuất…' : 'Xuất CSV'}
                  </button>
                  <select
                    aria-label="Lọc theo trạng thái"
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value)
                      changePage(1)
                    }}
                  >
                    <option value="">Mọi trạng thái</option>
                    {Object.entries(statuses).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                {report.orders.length ? (
                  <div className="table-wrap">
                    <table aria-label="Đơn đặt vé">
                      <thead>
                        <tr>
                          <th>Mã đơn</th>
                          <th>Trạng thái</th>
                          <th>Đã soát / Vé</th>
                          <th>Tổng tiền</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.orders.map((order) => (
                          <tr key={order.id}>
                            <th scope="row" title={order.id}>
                              #{order.id.slice(0, 8)}
                              <small>{new Date(order.created_at).toLocaleString('vi-VN')}</small>
                            </th>
                            <td data-label="Trạng thái">{statuses[order.status]}</td>
                            <td data-label="Đã soát / Vé">{order.checked_in} / {order.quantity}</td>
                            <td data-label="Tổng tiền">
                              {Number(order.total_amount).toLocaleString('vi-VN', {
                                style: 'currency',
                                currency: order.currency,
                              })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="empty">{status ? 'Không có đơn ở trạng thái này.' : 'Chưa có đơn đặt vé.'}</p>
                )}
                {(page > 1 || report.hasNext) && (
                  <div className="pagination">
                    <button className="text-button" disabled={page === 1} onClick={() => changePage(page - 1)}>
                      Trước
                    </button>
                    Trang {page}
                    <button
                      className="text-button"
                      disabled={!report.hasNext}
                      onClick={() => changePage(page + 1)}
                    >
                      Sau
                    </button>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
