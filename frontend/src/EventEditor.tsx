import { useEffect, useRef, useState, type FormEvent } from 'react'
import { request } from './api'
import { localDateTime, type Show } from './events'

type SavedTier = {
  id: string
  name: string
  capacity: number
  price: string
  sale_starts_at: string
  sale_ends_at: string
}
type Props = { draft?: Show; token: string; onBack: () => void; onSaved: (show: Show) => void }

type Draft = Show & { description: string | null; version: string; ends_at: string; ticketTypes: SavedTier[] }

export function EventEditor(props: Props) {
  const { draft, token, onBack } = props
  const [data, setData] = useState<Draft>()
  const [error, setError] = useState('')
  useEffect(() => {
    if (!draft) return
    let active = true
    request<Draft>('/events/' + draft.id + '/draft', 'GET', undefined, token)
      .then((result) => {
        if (active) setData({ ...draft, ...result })
      })
      .catch((cause) => {
        if (active) setError(cause.message)
      })
    return () => {
      active = false
    }
  }, [draft, token])

  if (draft && !data)
    return (
      <div className="editor">
        <button className="text-button back" onClick={onBack}>
          ← Sự kiện
        </button>
        <h1 tabIndex={-1}>Chỉnh sửa bản nháp</h1>
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : (
          <p role="status">Đang tải bản nháp…</p>
        )}
      </div>
    )
  return <EditorForm {...props} draft={data} />
}

function EditorForm({ draft, token, onBack, onSaved }: Omit<Props, 'draft'> & { draft?: Draft }) {
  const saved = draft?.ticketTypes ?? []
  const [tiers, setTiers] = useState(() => (saved.length ? saved.map((_, i) => i) : [0]))
  const next = useRef(tiers.length)
  const [error, setError] = useState('')
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [starts, setStarts] = useState(() =>
    localDateTime(draft ? new Date(draft.starts_at) : new Date(Date.now() + 15 * 60000)),
  )
  const [ends, setEnds] = useState(() =>
    localDateTime(draft ? new Date(draft.ends_at) : new Date(Date.parse(starts) + 7200000)),
  )
  const [duration, setDuration] = useState(Date.parse(ends) - Date.parse(starts))
  const [custom, setCustom] = useState(() =>
    saved.flatMap((tier, i) =>
      tier.sale_ends_at !== draft?.starts_at || Date.parse(tier.sale_starts_at) > Date.now() ? [i] : [],
    ),
  )

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    if (draft) document.querySelector<HTMLElement>('.editor h1')?.focus()
  }, [draft])
  function close() {
    if (!busy && (!dirty || window.confirm('Bỏ các thay đổi chưa lưu?'))) onBack()
  }
  function add() {
    const id = next.current++
    setTiers([...tiers, id])
    requestAnimationFrame(() => document.getElementById('name' + id)?.focus())
  }
  function changeStart(value: string) {
    setStarts(value)
    const finish = new Date(Date.parse(value) + duration)
    if (Number.isFinite(finish.getTime())) setEnds(localDateTime(finish))
  }
  function changeEnd(value: string) {
    setEnds(value)
    if (Date.parse(value) > Date.parse(starts)) setDuration(Date.parse(value) - Date.parse(starts))
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const form = e.currentTarget
    const publish = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'publish'
    const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement
    const value = (name: string) => field(name).value.trim()
    function fail(name: string, reason: string) {
      const input = field(name)
      input.focus()
      input.setCustomValidity(reason)
      input.reportValidity()
      input.setCustomValidity('')
      setError(reason)
    }
    setError('')
    for (const name of ['title', 'venue', 'starts', 'ends']) {
      if (!field(name).validity.valid) return fail(name, 'Nhập đầy đủ tên, địa điểm và thời gian của sự kiện.')
      if (!value(name)) return fail(name, 'Vui lòng nhập nội dung.')
    }
    if (Date.parse(starts) <= Date.now()) return fail('starts', 'Chọn thời gian bắt đầu trong tương lai.')
    if (Date.parse(ends) <= Date.parse(starts)) return fail('ends', 'Giờ kết thúc phải sau giờ bắt đầu.')
    const start = new Date(starts).toISOString()
    const ticketTypes = []
    const names = new Set<string>()
    for (const id of tiers) {
      const name = value('name' + id)
      const price = value('price' + id)
      const capacity = value('capacity' + id)
      const scheduled = custom.includes(id)
      if (
        !publish &&
        !saved.length &&
        id === 0 &&
        name === 'Tiêu chuẩn' &&
        !price &&
        !capacity &&
        !scheduled &&
        !field('price' + id).validity.badInput &&
        !field('capacity' + id).validity.badInput
      )
        continue
      for (const key of ['name', 'price', 'capacity', ...(scheduled ? ['saleStarts', 'saleEnds'] : [])]) {
        if (!field(key + id).validity.valid) {
          const message =
            key === 'price'
              ? 'Nhập giá vé bằng số nguyên từ 0 đến 1.000.000.000 đồng.'
              : key === 'capacity'
                ? 'Nhập số vé từ 1 đến 1.000.000.'
                : key === 'name'
                  ? 'Nhập tên hạng vé.'
                  : 'Chọn ngày và giờ bán vé.'
          return fail(key + id, message)
        }
      }
      if (!name) return fail('name' + id, 'Nhập tên hạng vé.')
      if (names.has(name)) return fail('name' + id, 'Tên hạng vé đã có. Hãy chọn tên khác.')
      names.add(name)
      const opens = scheduled ? new Date(value('saleStarts' + id)) : new Date()
      const closes = scheduled ? new Date(value('saleEnds' + id)) : new Date(start)
      if (opens.getTime() >= Date.parse(start))
        return fail(scheduled ? 'saleStarts' + id : 'starts', 'Cần mở bán trước khi sự kiện bắt đầu.')
      if (closes <= opens) return fail('saleEnds' + id, 'Giờ đóng bán phải sau giờ mở bán.')
      ticketTypes.push({
        id: saved[id]?.id,
        name,
        price: Number(price),
        capacity: Number(capacity),
        saleStartsAt: opens.toISOString(),
        saleEndsAt: closes.toISOString(),
      })
    }
    if (publish && !ticketTypes.length) {
      setError('Thêm ít nhất một hạng vé để công bố sự kiện.')
      document.getElementById('add-tier')?.focus()
      return
    }
    const details = {
      version: draft?.version,
      title: value('title'),
      venueName: value('venue'),
      startsAt: start,
      endsAt: new Date(ends).toISOString(),
      description: value('description'),
    }
    setBusy(true)
    try {
      onSaved(
        await request<Show>(
          draft ? '/events/' + draft.id + '/draft' : '/events',
          'POST',
          { ...details, ticketTypes, publish },
          token,
        ),
      )
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="editor">
      <button className="text-button back" onClick={close} disabled={busy}>
        ← Sự kiện
      </button>
      <h1 tabIndex={-1}>{draft ? 'Chỉnh sửa bản nháp' : 'Tạo sự kiện'}</h1>
      <form
        noValidate
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.nativeEvent.isComposing) close()
        }}
        onSubmit={submit}
        onChange={() => {
          setDirty(true)
          setError('')
        }}
      >
        <fieldset disabled={busy} className="form-grid">
          <label>
            Tên sự kiện
            <input name="title" defaultValue={draft?.title} required maxLength={200} />
          </label>
          <label>
            Địa điểm
            <input name="venue" defaultValue={draft?.venue_name} required maxLength={200} />
          </label>
          <div className="two">
            <label>
              Bắt đầu
              <input
                type="datetime-local"
                name="starts"
                required
                value={starts}
                onChange={(e) => changeStart(e.target.value)}
              />
            </label>
            <label>
              Kết thúc
              <input
                type="datetime-local"
                name="ends"
                required
                value={ends}
                onChange={(e) => changeEnd(e.target.value)}
              />
            </label>
          </div>
          <details>
            <summary>{draft?.description ? 'Xem và sửa mô tả' : 'Thêm mô tả'}</summary>
            <label>
              Mô tả sự kiện
              <textarea defaultValue={draft?.description ?? ''} name="description" rows={3} maxLength={10000} />
            </label>
          </details>
          <section className="tiers">
            <h2>Hạng vé</h2>
            {tiers.map((id, index) => (
              <fieldset className="tier" key={id}>
                <legend className="sr-only">Hạng vé thứ {index + 1}</legend>
                <div className="tier-fields">
                  <label>
                    Tên hạng vé
                    <input
                      id={'name' + id}
                      name={'name' + id}
                      defaultValue={saved[id]?.name ?? (id === 0 ? 'Tiêu chuẩn' : '')}
                      required
                      maxLength={100}
                    />
                  </label>
                  <label>
                    Giá vé (đ)
                    <input
                      name={'price' + id}
                      defaultValue={saved[id] ? Number(saved[id].price) : undefined}
                      type="number"
                      min="0"
                      max="1000000000"
                      placeholder="0 nếu miễn phí"
                      required
                      inputMode="numeric"
                    />
                  </label>
                  <label>
                    Số vé
                    <input
                      name={'capacity' + id}
                      defaultValue={saved[id]?.capacity}
                      type="number"
                      min="1"
                      max="1000000"
                      required
                      inputMode="numeric"
                    />
                  </label>
                </div>
                <div className="tier-options">
                  <label>
                    <input
                      type="checkbox"
                      checked={custom.includes(id)}
                      onChange={(e) =>
                        setCustom(e.target.checked ? [...custom, id] : custom.filter((key) => key !== id))
                      }
                    />
                    Đặt lịch bán riêng
                  </label>
                  {!saved[id] && (
                    <button
                      className="text-button remove"
                      type="button"
                      aria-label={'Bỏ hạng vé mới thứ ' + (index + 1)}
                      onClick={() => {
                        setTiers(tiers.filter((key) => key !== id))
                        document.getElementById('add-tier')?.focus()
                      }}
                    >
                      Bỏ hạng vé
                    </button>
                  )}
                </div>
                {custom.includes(id) && (
                  <div className="two">
                    <label>
                      Mở bán
                      <input
                        type="datetime-local"
                        name={'saleStarts' + id}
                        defaultValue={saved[id] ? localDateTime(new Date(saved[id].sale_starts_at)) : undefined}
                        required
                      />
                    </label>
                    <label>
                      Đóng bán
                      <input
                        type="datetime-local"
                        name={'saleEnds' + id}
                        defaultValue={saved[id] ? localDateTime(new Date(saved[id].sale_ends_at)) : starts}
                        required
                      />
                    </label>
                  </div>
                )}
              </fieldset>
            ))}
            <button type="button" className="text-button add" id="add-tier" onClick={add}>
              + Thêm hạng vé
            </button>
          </section>
          {tiers.some((id) => !custom.includes(id)) && (
            <p className="muted">Mặc định, vé mở bán khi công bố và đóng bán lúc sự kiện bắt đầu.</p>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="editor-actions">
            <button value="draft" className="secondary">
              Lưu nháp
            </button>
            <button value="publish" className="primary">
              Công bố
            </button>
          </div>
          {busy && <span role="status">Đang lưu…</span>}
        </fieldset>
      </form>
    </div>
  )
}
