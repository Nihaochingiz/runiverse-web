import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity, CalendarDays, Check, Clock3, Flag, Footprints, Gauge, Gift,
  LayoutDashboard, LockKeyhole, Plus, Route, Settings2, Trash2, Trophy, X,
} from 'lucide-react'
import './styles.css'

const tabs = [
  ['overview', 'Обзор', LayoutDashboard],
  ['runs', 'Пробежки', Footprints],
  ['rewards', 'Награды', Gift],
  ['settings', 'Настройки', Settings2],
]
const formatNumber = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 })
const formatDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
const km = (distance) => formatNumber.format(distance)
const duration = (minutes) => minutes >= 60
  ? `${Math.floor(minutes / 60)} ч ${minutes % 60} мин` : `${minutes} мин`
function pace(minutes, distance) {
  if (!Number(distance)) return '—'
  const seconds = Math.round(minutes * 60 / distance)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
function today() {
  const local = new Date()
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset())
  return local.toISOString().slice(0, 10)
}

async function request(path, method = 'GET', data) {
  const response = await fetch('/api' + path, {
    method,
    headers: data ? { 'Content-Type': 'application/json' } : undefined,
    body: data ? JSON.stringify(data) : undefined,
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(typeof body.detail === 'string' ? body.detail :
      response.status === 422 ? 'Проверьте значения в форме' : 'Сервер не смог выполнить запрос')
  }
  return response.json()
}

function EntryDialog({ mode, close, save, busy, error }) {
  const dialog = useRef(null)
  const isRun = mode === 'run'
  useEffect(() => {
    dialog.current.showModal()
  }, [])

  function submit(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    if (isRun) fields.duration_minutes = Number(fields.duration_minutes)
    save(isRun ? '/runs' : '/rewards', 'POST', fields, true)
  }

  return <dialog ref={dialog} onCancel={(event) => {
    event.preventDefault()
    if (!busy) close()
  }}>
    <form onSubmit={submit}>
      <div className="dialog-heading">
        <h2>{isRun ? 'Новая пробежка' : 'Новая награда'}</h2>
        <button type="button" className="icon-btn" onClick={close} disabled={busy} aria-label="Закрыть"><X size={20} /></button>
      </div>
      {isRun ? <>
        <label>Дата<input name="date" type="date" defaultValue={today()} required autoFocus /></label>
        <div className="fields">
          <label>Дистанция, км<input name="distance_km" type="number" step=".001" min=".001" max="999999.999" placeholder="5" required /></label>
          <label>Время, мин<input name="duration_minutes" type="number" min="1" max="2147483647" placeholder="30" required /></label>
        </div>
        <label>Заметка<textarea name="note" maxLength="1000" rows="3" placeholder="Как прошла пробежка?" /></label>
      </> : <>
        <label>Название<input name="title" maxLength="120" placeholder="Новые кроссовки" required autoFocus /></label>
        <label>Необходимая дистанция, км<input name="cost_km" type="number" step=".001" min=".001" max="999999.999" placeholder="25" required /></label>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={close} disabled={busy}>Отмена</button>
        <button className="primary" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
      </div>
    </form>
  </dialog>
}

function Empty({ icon: Icon, title, action, onClick }) {
  return <div className="empty">
    <span className="tile-icon"><Icon size={22} /></span>
    <strong>{title}</strong>
    {action && <button className="text-button" onClick={onClick}>{action}</button>}
  </div>
}

function RunList({ runs, onAdd, onDelete, busy }) {
  return runs.length ? <ul className="entries">{runs.map((run) => (
    <li key={run.id}>
      <span className="tile-icon"><Footprints size={20} /></span>
      <div className="entry-copy">
        <strong>{formatDate.format(new Date(run.date + 'T12:00:00'))}</strong>
        <small>{duration(run.duration_minutes)} · {pace(run.duration_minutes, run.distance_km)} мин/км</small>
        {run.note && <p>{run.note}</p>}
      </div>
      <strong className="entry-value">{km(run.distance_km)} км</strong>
      {onDelete && <button className="icon-btn delete" disabled={busy} aria-label="Удалить пробежку"
        onClick={() => onDelete(run.id)}><Trash2 size={18} /></button>}
    </li>
  ))}</ul> : <Empty icon={Footprints} title="Пробежек пока нет" action="Записать первую пробежку" onClick={onAdd} />
}

function RankCard({ stats }) {
  const { rank, next_rank: next, distance_km: distance } = stats
  const progress = next ? Math.round((distance - rank.distance_km) / (next.distance_km - rank.distance_km) * 100) : 100
  return <section className="panel rank">
    <div className="panel-heading"><h2>Беговой ранг</h2><Trophy size={20} /></div>
    <div className="rank-current"><span className="rank-icon"><Trophy size={29} /></span>
      <div><small>Текущий ранг</small><strong>{rank.name}</strong></div>
    </div>
    <progress max="100" value={progress} aria-label="Прогресс до следующего ранга" />
    <p>{next ? `${km(next.distance_km - distance)} км до ${next.name}` : 'Достигнут максимальный ранг'}</p>
  </section>
}

function Overview({ data, onAdd, navigate }) {
  const { stats, runs, settings } = data
  const metrics = [
    [Route, 'Общая дистанция', km(stats.distance_km), 'км'],
    [Clock3, 'Время в движении', duration(stats.duration_minutes), ''],
    [Gauge, 'Средний темп', pace(stats.duration_minutes, stats.distance_km), 'мин/км'],
    [Footprints, 'Пробежки', runs.length, ''],
  ]
  return <>
    <section className="hero">
      <div className="hero-inner">
        <span className="hero-label"><Activity size={17} /> Журнал пробежек</span>
        <strong>{km(stats.distance_km)} <small>км</small></strong>
        <p>Общий километраж</p>
        <button className="hero-button" onClick={onAdd}><Plus size={19} /> Записать пробежку</button>
      </div>
    </section>
    <div className="metrics">{metrics.map(([Icon, name, value, unit]) => (
      <section className="panel metric" key={name}>
        <span className="tile-icon"><Icon size={20} /></span>
        <span>{name}</span><strong>{value} {unit && <small>{unit}</small>}</strong>
      </section>
    ))}</div>
    <div className={settings.game_enabled ? 'summary' : ''}>
      <section className="panel history">
        <div className="panel-heading"><h2>Последние пробежки</h2>
          {runs.length > 0 && <button className="text-button" onClick={() => navigate('runs')}>Вся история</button>}
        </div>
        <RunList runs={runs.slice(0, 3)} onAdd={onAdd} />
      </section>
      {settings.game_enabled && <RankCard stats={stats} />}
    </div>
  </>
}

function Rewards({ data, save, open, busy }) {
  const available = data.stats.available_km
  return <>
    <section className="panel balance">
      <span className="rank-icon"><Gift size={27} /></span>
      <div><small>Доступно для наград</small><strong>{km(available)} км</strong></div>
    </section>
    <section className="panel history">
      <div className="panel-heading"><h2>Мои награды</h2></div>
      {data.rewards.length ? <ul className="entries">{data.rewards.map((reward) => {
        const ready = reward.cost_km <= available
        return <li key={reward.id}>
          <span className="tile-icon">{reward.redeemed ? <Check size={20} /> : ready ? <Gift size={20} /> : <LockKeyhole size={20} />}</span>
          <div className="entry-copy"><strong>{reward.title}</strong><small>{km(reward.cost_km)} км</small></div>
          {reward.redeemed ? <span className="tag">Получена</span> : ready
            ? <button className="primary small" disabled={busy} onClick={() => save(`/rewards/${reward.id}/claim`, 'POST')}>Получить</button>
            : <span className="tag">Ещё {km(reward.cost_km - available)} км</span>}
          <button className="icon-btn delete" disabled={busy} aria-label={`Удалить награду «${reward.title}»`}
            onClick={() => {
              if (window.confirm('Удалить эту награду?')) save(`/rewards/${reward.id}`, 'DELETE')
            }}><Trash2 size={18} /></button>
        </li>
      })}</ul> : <Empty icon={Gift} title="Наград пока нет" action="Создать первую награду" onClick={open} />}
    </section>
  </>
}

function Preferences({ settings, save, busy }) {
  return <section className="panel preferences">
    {[
      ['game_enabled', Flag, 'Игровой режим', 'Ранги и личные награды'],
      ['spend_km', Gift, 'Тратить километры', 'Полученные награды уменьшают доступный километраж'],
    ].map(([key, Icon, title, description]) => (
      <label className="setting" key={key}>
        <span className="tile-icon"><Icon size={21} /></span>
        <span><strong>{title}</strong><small>{description}</small></span>
        <input type="checkbox" role="switch" checked={settings[key]}
          disabled={busy || (key === 'spend_km' && !settings.game_enabled)}
          onChange={(event) => save('/settings', 'PATCH', { [key]: event.target.checked })} />
      </label>
    ))}
  </section>
}

function App() {
  const [data, setData] = useState(null)
  const [tab, setTab] = useState('overview')
  const [mode, setMode] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const gameEnabled = data?.settings.game_enabled
  const active = tab === 'rewards' && !gameEnabled ? 'overview' : tab
  const isRewards = active === 'rewards'
  const visibleTabs = tabs.filter(([key]) => key !== 'rewards' || gameEnabled)
  const title = tabs.find(([key]) => key === active)[1]

  async function load() {
    setError('')
    try { setData(await request('/state')) }
    catch { setError('Не удалось загрузить журнал. Проверьте подключение и повторите попытку.') }
  }

  useEffect(() => { load() }, [])

  function open(nextMode) {
    setError('')
    setMode(nextMode)
  }

  function navigate(next) {
    setError('')
    setTab(next)
  }

  async function save(path, method, value, closeAfter = false) {
    if (saving.current) return
    saving.current = true
    setBusy(true)
    setError('')
    try {
      setData(await request(path, method, value))
      if (closeAfter) setMode(null)
    } catch (failure) {
      setError(failure.message)
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  return <div className="shell">
    <aside className="sidebar">
      <button className="brand" onClick={() => navigate('overview')} aria-label="Runiverse — обзор">
        <span><Activity size={24} /></span>Runiverse
      </button>
      <nav aria-label="Разделы">{visibleTabs.map(([key, label, Icon]) => (
        <button key={key} aria-current={active === key ? 'page' : undefined} onClick={() => navigate(key)}>
          <Icon size={20} />{label}
        </button>
      ))}</nav>
    </aside>
    <main>
      <header className="page-header">
        <div><h1>{title}</h1>
          <p>{{
            overview: 'Ваши пробежки и прогресс в одном месте',
            runs: 'История ваших тренировок',
            rewards: 'Личные цели за пройденные километры',
            settings: 'Настройте журнал под себя',
          }[active]}</p>
        </div>
        {data && active !== 'settings' &&
          <button className="primary" onClick={() => open(isRewards ? 'reward' : 'run')}>
            <Plus size={20} />{isRewards ? 'Новая награда' : 'Новая пробежка'}
          </button>}
      </header>
      {!mode && error && <p className="error" role="alert">{error}</p>}
      {!data && (error ? <button className="secondary" onClick={load}>Повторить</button> : <p role="status">Загружаем журнал…</p>)}
      {data && active === 'overview' && <Overview data={data} onAdd={() => open('run')} navigate={navigate} />}
      {data && active === 'runs' && <section className="panel history">
        <div className="panel-heading"><h2>Все пробежки</h2><CalendarDays size={20} /></div>
        <RunList runs={data.runs} onAdd={() => open('run')} busy={busy} onDelete={(id) => {
          if (window.confirm('Удалить эту пробежку?')) save(`/runs/${id}`, 'DELETE')
        }} />
      </section>}
      {data && isRewards && <Rewards data={data} save={save} open={() => open('reward')} busy={busy} />}
      {data && active === 'settings' && <Preferences settings={data.settings} save={save} busy={busy} />}
    </main>
    {mode && <EntryDialog mode={mode} close={() => { setError(''); setMode(null) }} save={save} busy={busy} error={error} />}
  </div>
}

createRoot(document.getElementById('root')).render(<App />)
