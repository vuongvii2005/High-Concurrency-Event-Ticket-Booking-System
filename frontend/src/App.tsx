import { useEffect, useRef, useState, type FormEvent } from 'react'
import { request } from './api'
import { EventEditor } from './EventEditor'
import { Operations } from './Operations'
import { filterEvents, filters, type Show, type Filter } from './events'
import './App.css'

type Auth = { user: { email: string; role: string }; accessToken: string }

function Brand() {
  return (
    <div className="brand">
      <img alt="" src="/favicon.svg" width="36" height="36" />
      EventHub
    </div>
  )
}

function SignIn({ onLogin }: { onLogin: (session: Auth, shows: Show[]) => void }) {
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const fields = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    try {
      const result = await request<Auth>('/auth/login', 'POST', Object.fromEntries(fields))
      if (!['ADMIN', 'ORGANIZER'].includes(result.user.role))
        throw new Error('Tài khoản khách hàng chỉ dùng được trên ứng dụng đặt vé.')
      onLogin(result, await request<Show[]>('/events/mine', 'GET', undefined, result.accessToken))
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="sign-in">
      <title>Đăng nhập · EventHub</title>
      <div className="ticket">
        <div className="cover">
          <Brand />
        </div>
        <section className="login">
          <h1>Đăng nhập</h1>
          <p className="muted">Dành cho ban tổ chức và quản trị viên.</p>
          <form className="form-grid" onSubmit={login}>
            <label>
              Email
              <input name="email" type="email" autoComplete="username" required />
            </label>
            <div className="password">
              <label htmlFor="password">Mật khẩu</label>
              <input
                id="password"
                name="password"
                type={visible ? 'text' : 'password'}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                className="icon"
                aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                onClick={() => setVisible(!visible)}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M2 12Q12 -4 22 12 12 28 2 12Z" />
                  <circle cx="12" cy="12" r="3" />
                  {visible && <path d="M3 3l18 18" />}
                </svg>
              </button>
            </div>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button disabled={busy} className="primary">
              {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
            </button>
          </form>
        </section>
      </div>
    </main>
  )
}

function EventRow({ event, onSelect, loading }: { event: Show; onSelect: () => void; loading: boolean }) {
  const date = new Date(event.starts_at)
  const [year] = useState(() => new Date().getFullYear())
  const state = event.status === 'published' && event.sales_paused ? 'paused' : event.status
  return (
    <li>
      <button id={event.id} className="event-row" disabled={loading} onClick={onSelect}>
        <time dateTime={event.starts_at} className="calendar">
          <span>Thg {date.getMonth() + 1}</span>
          <strong>{String(date.getDate()).padStart(2, '0')}</strong>
        </time>
        <span className="event-name">
          <strong>{event.title}</strong>
          <span className="muted">
            {date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} ·{' '}
            {date.toLocaleDateString('vi-VN', { weekday: 'long' })}
            {date.getFullYear() === year ? '' : ' · ' + date.getFullYear()} · {event.venue_name}
          </span>
        </span>
        <span className={'state ' + state}>{state === 'paused' ? 'Tạm dừng bán' : filters[state]}</span>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20">
          <path d="m7 4 6 6-6 6" stroke="currentColor" strokeWidth="1.6" fill="none" />
        </svg>
      </button>
    </li>
  )
}

function Workspace({ auth, initial, logout }: { auth: Auth; initial: Show[]; logout: () => void }) {
  const [events, setEvents] = useState(initial)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [view, setView] = useState<'list' | 'create' | Show>('list')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const backTo = useRef({ id: '', top: 0 })
  const token = auth.accessToken
  const matches = filterEvents(events, query)
  const visible = matches.filter((item) => filter === 'all' || item.status === filter)

  useEffect(() => {
    const back = backTo.current
    if (view === 'list' && back.id) {
      window.scrollTo(0, back.top)
      const target = document.getElementById(back.id)
      if (target) {
        target.focus({ preventScroll: true })
        target.scrollIntoView({ block: 'nearest' })
        return
      }
    }
    window.scrollTo(0, 0)
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
  }, [view])

  function open(next: Show | 'create') {
    backTo.current = { id: next === 'create' ? 'create' : next.id, top: window.scrollY }
    setNotice('')
    setError('')
    setView(next)
  }
  function update(show: Show) {
    setEvents((list) =>
      list.some((item) => item.id === show.id)
        ? list.map((item) => (item.id === show.id ? show : item))
        : [show, ...list],
    )
  }
  function saved(show: Show) {
    update(show)
    setFilter('all')
    setQuery('')
    backTo.current = { id: show.id, top: 0 }
    setNotice(show.status === 'draft' ? 'Đã lưu bản nháp.' : 'Đã công bố sự kiện.')
    setView(show.status === 'draft' ? 'list' : show)
  }
  async function reload() {
    setLoading(true)
    setError('')
    setNotice('')
    try {
      setEvents(await request<Show[]>('/events/mine', 'GET', undefined, token))
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setLoading(false)
    }
  }
  const editor = view === 'create' || (view !== 'list' && view.status === 'draft')
  const title = view === 'list' ? 'Sự kiện' : view === 'create' ? 'Tạo sự kiện' : view.title
  const onBack = () => {
    setNotice('')
    setView('list')
  }
  return (
    <>
      <title>{title + ' · EventHub'}</title>
      <a href="#main" className="skip">
        Đến nội dung chính
      </a>
      <header className="topbar">
        <div className="wrap">
          <Brand />
          <span className="role">{auth.user.role === 'ADMIN' ? 'Quản trị viên' : 'Ban tổ chức'}</span>
          <span className="identity" title={auth.user.email}>
            {auth.user.email}
          </span>
          {!editor && (
            <button className="text-button" onClick={logout}>
              Đăng xuất
            </button>
          )}
        </div>
      </header>
      <main id="main" className="wrap workspace">
        <div role="status" className="notice">
          {notice}
        </div>
        {view === 'list' ? (
          <>
            <header className="page-head">
              <h1 tabIndex={-1}>Sự kiện</h1>
              <button className="primary" id="create" disabled={loading} onClick={() => open('create')}>
                <span aria-hidden="true" className="plus">
                  +
                </span>
                Tạo sự kiện
              </button>
            </header>
            <div className="toolbar">
              <div role="group" aria-label="Trạng thái sự kiện" className="filters">
                {(Object.keys(filters) as Filter[]).map((key) => (
                  <button key={key} aria-pressed={key === filter} onClick={() => setFilter(key)}>
                    {filters[key]}{' '}
                    <span>
                      {key === 'all' ? matches.length : matches.filter((item) => item.status === key).length}
                    </span>
                  </button>
                ))}
              </div>
              <div className="tools">
                <label className="search">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    aria-hidden="true"
                  >
                    <circle cx="8" cy="8" r="5.5" />
                    <path d="m12 12 5 5" />
                  </svg>
                  <input
                    type="search"
                    aria-label="Tìm theo tên hoặc địa điểm"
                    placeholder="Tìm tên hoặc địa điểm"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <button
                  className="icon"
                  title="Làm mới danh sách"
                  aria-label="Làm mới danh sách"
                  onClick={() => void reload()}
                  disabled={loading}
                >
                  <svg
                    aria-hidden="true"
                    width="19"
                    height="19"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.65"
                  >
                    <path d="M17 3v5h-5M17 8a7 7 0 1 0 0 5" />
                  </svg>
                </button>
              </div>
            </div>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <div role="status" className="sr-only">
              {loading ? 'Đang tải…' : visible.length + ' sự kiện'}
            </div>
            {visible.length ? (
              <ul className="event-list" aria-label="Danh sách sự kiện">
                {visible.map((event) => (
                  <EventRow key={event.id} event={event} loading={loading} onSelect={() => open(event)} />
                ))}
              </ul>
            ) : (
              <section className="empty-list">
                <h2>
                  {!events.length
                    ? 'Chưa có sự kiện'
                    : query.trim()
                      ? 'Không tìm thấy sự kiện'
                      : 'Chưa có sự kiện ở trạng thái này'}
                </h2>
                {events.length ? (
                  <button
                    className="text-button"
                    onClick={() => {
                      setFilter('all')
                      setQuery('')
                    }}
                  >
                    Xem tất cả sự kiện
                  </button>
                ) : (
                  <p className="muted">Chọn “Tạo sự kiện” để bắt đầu.</p>
                )}
              </section>
            )}
          </>
        ) : editor ? (
          <EventEditor
            token={token}
            draft={view === 'create' ? undefined : view}
            onBack={onBack}
            onSaved={saved}
          />
        ) : (
          <Operations
            key={view.id}
            event={view}
            token={token}
            onBack={onBack}
            onCancelled={() => {
              const cancelled = { ...view, status: 'cancelled' as const, sales_paused: false }
              setView(cancelled)
              update(cancelled)
            }}
            onSales={(paused) => update({ ...view, sales_paused: paused })}
          />
        )}
      </main>
    </>
  )
}

export default function App() {
  const [session, setSession] = useState<{ auth: Auth; events: Show[] }>()
  return session ? (
    <Workspace auth={session.auth} initial={session.events} logout={() => setSession(undefined)} />
  ) : (
    <SignIn onLogin={(auth, events) => setSession({ auth, events })} />
  )
}
