import { useState, type FormEvent } from 'react'
import { request } from './api'
import { Operations } from './Operations'
import './App.css'

type User = { id: string; email: string; role: string }
type Event = { id: string; title: string; status: string; starts_at: string; venue_name: string }
type Auth = { user: User; accessToken: string }

function localDateTime(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function App() {
  const [auth, setAuth] = useState<Auth | null>(null)
  const [events, setEvents] = useState<Event[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [view, setView] = useState<'overview' | 'events' | 'operations'>('overview')
  const [form, setForm] = useState<'event' | 'ticket' | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [startMin, setStartMin] = useState('')
  const [starts, setStarts] = useState('')
  const [ends, setEnds] = useState('')

  function selectEvent(event: Event) {
    setSelected(event.id)
    setForm(null)
    setError('')
    setView(event.status === 'draft' ? 'events' : 'operations')
  }

  function beginEvent() {
    const start = new Date(Date.now() + 15 * 60_000)
    setStartMin(localDateTime(new Date()))
    setStarts(localDateTime(start))
    setEnds(localDateTime(new Date(start.getTime() + 2 * 60 * 60_000)))
    setSelected(null); setForm('event'); setView('events')
  }

  function changeStart(value: string) {
    setStarts(value)
    const start = new Date(value)
    if (!Number.isNaN(start.valueOf())) setEnds(localDateTime(new Date(start.getTime() + 2 * 60 * 60_000)))
  }

  async function refresh(token = auth?.accessToken) {
    if (!token) return
    setEvents(await request<Event[]>('/events/mine', 'GET', undefined, token))
  }

  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(''); setBusy(true)
    const fields = new FormData(e.currentTarget)
    try {
      const result = await request<Auth>('/auth/login', 'POST', { email: fields.get('email'), password: fields.get('password') })
      if (result.user.role === 'CUSTOMER') throw new Error('Trang này chỉ dành cho ban tổ chức và quản trị viên.')
      setEvents(await request<Event[]>('/events/mine', 'GET', undefined, result.accessToken))
      setAuth(result)
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }
  async function createEvent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!auth) return
    setBusy(true); setError('')
    const fields = new FormData(e.currentTarget)
    try {
      const created = await request<Event>('/events', 'POST', {
        title: fields.get('title'), venueName: fields.get('venue'),
        startsAt: new Date(String(fields.get('starts'))).toISOString(), endsAt: new Date(String(fields.get('ends'))).toISOString(),
        description: fields.get('description'),
      }, auth.accessToken)
      await refresh(); setSelected(created.id); setForm('ticket'); setView('events')
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }
  async function addTicket(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!auth || !selected) return
    setBusy(true); setError('')
    const fields = new FormData(e.currentTarget)
    try {
      await request(`/events/${selected}/ticket-types`, 'POST', {
        name: fields.get('name'), price: Number(fields.get('price')), capacity: Number(fields.get('capacity')),
        saleStartsAt: new Date(String(fields.get('saleStarts'))).toISOString(), saleEndsAt: new Date(String(fields.get('saleEnds'))).toISOString(),
      }, auth.accessToken)
      setForm(null)
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }
  async function publish(id: string) {
    if (!auth) return
    setBusy(true); setError('')
    try { await request(`/events/${id}/publish`, 'POST', undefined, auth.accessToken); await refresh(); setView('operations') }
    catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }

  if (!auth) return <main className="sign-in"><div className="brand"><span className="mark">E</span> EventHub <span className="brand-sub">Studio</span></div><section className="sign-card"><p className="eyebrow">Không gian quản lý</p><h1>Đăng nhập</h1><p className="muted">Quản lý lịch sự kiện và số lượng vé từ một nơi.</p><form onSubmit={login}><label>Email<input name="email" type="email" autoComplete="username" required /></label><label>Mật khẩu<input name="password" type="password" autoComplete="current-password" required /></label>{error && <p className="error" role="alert">{error}</p>}<button disabled={busy} className="primary">{busy ? 'Đang đăng nhập…' : 'Vào EventHub'}</button></form></section></main>

  const published = events.filter((event) => event.status === 'published').length
  const drafts = events.filter((event) => event.status === 'draft').length
  const active = events.find((event) => event.id === selected)
  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><span className="mark">E</span> EventHub <span className="brand-sub">Studio</span></div><nav aria-label="Chính"><button className={view === 'overview' ? 'nav active' : 'nav'} onClick={() => { setView('overview'); setForm(null) }}>Tổng quan</button><button className={view !== 'overview' ? 'nav active' : 'nav'} onClick={() => { setView('events'); setForm(null) }}>Sự kiện</button></nav><div className="sidebar-bottom"><p>{auth.user.email}</p><button className="text-button" onClick={() => { setAuth(null); setEvents([]); setView('overview'); setForm(null); setSelected(null); setError('') }}>Đăng xuất</button></div></aside>
    <main className="workspace">
      {view === 'operations' && active ? (
        <Operations key={active.id} event={active} token={auth.accessToken} onBack={() => setView('events')}
          onCancelled={() => setEvents(current => current.map(item => item.id === active.id ? {...item, status: 'cancelled'} : item))} />
      ) : <header className="page-head"><div><p className="eyebrow">{auth.user.role === 'ADMIN' ? 'Quản trị viên' : 'Ban tổ chức'}</p><h1>{view === 'overview' ? 'Tổng quan sự kiện' : 'Sự kiện'}</h1><p className="muted">Dữ liệu trực tiếp từ EventHub API</p></div><button className="primary" onClick={beginEvent}>Tạo sự kiện</button></header>}
      {error && <p className="error" role="alert">{error}</p>}
      {view === 'overview' && <><section className="metrics" aria-label="Tình trạng sự kiện"><div><span>Toàn bộ sự kiện</span><strong>{events.length}</strong></div><div><span>Đã công bố</span><strong>{published}</strong></div><div><span>Bản nháp</span><strong>{drafts}</strong></div></section><section className="panel"><div className="section-head"><h2>Sự kiện gần đây</h2><button className="text-button" onClick={() => setView('events')}>Xem tất cả</button></div>{events.length ? events.slice(0, 5).map((event) => <EventRow key={event.id} event={event} onSelect={() => selectEvent(event)} />) : <p className="empty">Chưa có sự kiện. Tạo sự kiện đầu tiên để bắt đầu bán vé.</p>}</section></>}
      {view === 'events' && <div className="work-grid"><section className="panel"><div className="section-head"><h2>Danh sách sự kiện</h2><span className="muted">{events.length} sự kiện</span></div>{events.length ? events.map((event) => <EventRow key={event.id} event={event} selected={selected === event.id} onSelect={() => selectEvent(event)} />) : <p className="empty">Chưa có sự kiện.</p>}</section><section className="panel detail"><div className="section-head"><h2>{form === 'event' ? 'Sự kiện mới' : form === 'ticket' ? 'Thêm hạng vé' : active?.title ?? 'Chi tiết'}</h2></div>
        {form === 'event' && <form onSubmit={createEvent} className="form-grid"><label>Tên sự kiện<input name="title" required maxLength={200} /></label><label>Địa điểm<input name="venue" required maxLength={200} /></label><label>Bắt đầu<input name="starts" type="datetime-local" value={starts} min={startMin} onChange={(event) => changeStart(event.target.value)} required /></label><label>Kết thúc<input name="ends" type="datetime-local" value={ends} min={starts} onChange={(event) => setEnds(event.target.value)} required /></label><p className="muted">Mặc định kết thúc sau 2 giờ; bạn có thể chọn ngày giờ khác.</p><label>Mô tả<textarea name="description" rows={3} /></label><button className="primary" disabled={busy}>Tạo bản nháp</button></form>}
        {form === 'ticket' && <form onSubmit={addTicket} className="form-grid"><label>Tên hạng vé<input name="name" required maxLength={100} /></label><label>Giá (VNĐ)<input name="price" type="number" min="0" max="1000000000" step="1" required /></label><label>Số vé<input name="capacity" type="number" min="1" max="1000000" required /></label><label>Mở bán<input name="saleStarts" type="datetime-local" required /></label><label>Đóng bán<input name="saleEnds" type="datetime-local" required /></label><button className="primary" disabled={busy}>Lưu hạng vé</button></form>}
        {!form && active && <div className="event-detail"><p><span>Trạng thái</span><strong>{active.status === 'published' ? 'Đã công bố' : active.status === 'cancelled' ? 'Đã hủy' : 'Bản nháp'}</strong></p><p><span>Địa điểm</span><strong>{active.venue_name}</strong></p><p><span>Thời gian</span><strong>{new Date(active.starts_at).toLocaleString('vi-VN')}</strong></p>{active.status !== 'draft' && <div className="actions"><button className="primary" onClick={() => selectEvent(active)}>{active.status === 'cancelled' ? 'Xem báo cáo' : 'Soát vé và xem đơn'}</button></div>}{active.status === 'draft' && <div className="actions"><button onClick={() => setForm('ticket')}>Thêm hạng vé</button><button className="primary" disabled={busy} onClick={() => void publish(active.id)}>Xuất bản</button></div>}</div>}
        {!form && !active && <p className="empty">Chọn một sự kiện để xem và quản lý.</p>}
      </section></div>}
    </main>
  </div>
}

function EventRow({ event, onSelect, selected = false }: { event: Event; onSelect: () => void; selected?: boolean }) {
  return <button className={selected ? 'event-row selected' : 'event-row'} onClick={onSelect}><span className="event-name">{event.title}<small>{event.venue_name} · {new Date(event.starts_at).toLocaleDateString('vi-VN')}</small></span><span className={event.status === 'published' ? 'status published' : 'status'}>{event.status === 'published' ? 'Soát vé và xem đơn' : event.status === 'cancelled' ? 'Đã hủy' : 'Bản nháp'}</span></button>
}

export default App
