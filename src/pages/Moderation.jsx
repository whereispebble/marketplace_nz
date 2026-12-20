import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { ListSkeleton } from '../components/Skeletons'
import { MODERATION_UPDATED_EVENT } from '../hooks/useModerationAlerts'
import { supabase } from '../services/supabase'
import { isUuid } from '../services/validation'

const PAGE_SIZE = 25
const timeFormat = new Intl.DateTimeFormat('en-NZ', { dateStyle: 'medium', timeStyle: 'short' })

export default function Moderation() {
  const [closed, setClosed] = useState(false)
  const [page, setPage] = useState(0)
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState(null)
  const [reference, setReference] = useState('')
  const [caseId, setCaseId] = useState(null)
  const key = `${closed}:${page}:${revision}:${caseId || ''}`
  const load = () => setRevision(value => value + 1)
  const current = result?.key === key ? result : null

  useEffect(() => {
    let stopped = false
    async function readCases() {
      try {
        const { data, error } = await supabase.rpc('list_roadmarket_reports', {
          p_closed: closed, p_offset: page * PAGE_SIZE, p_case_id: caseId,
        })
        if (!stopped) setResult({ key, rows: error ? [] : data, error })
      } catch {
        if (!stopped) setResult({ key, rows: [], error: {} })
      }
    }
    readCases()
    return () => { stopped = true }
  }, [caseId, closed, key, page])

  function showQueue(resolved) {
    setCaseId(null)
    setReference('')
    setClosed(resolved)
    setPage(0)
  }

  const denied = current?.error?.code === '42501'
  const rows = current?.rows || []
  return (
    <div className="app-shell">
      <Navbar compact />
      <main className="container page-section support-shell">
        <header className="support-intro">
          <h1 className="page-title">Moderation</h1>
          {!denied && <p className="section-subtitle">Scam reports appear first. Open the relevant listing or profile, then record the outcome.</p>}
        </header>
        {denied ? (
          <p role="alert">This queue is available to RoadMarket moderators only.</p>
        ) : (
          <>
            <div className="moderation-controls">
              <button type="button" className={closed || caseId ? 'btn btn-secondary' : 'btn btn-primary'} aria-pressed={!closed && !caseId}
                onClick={() => showQueue(false)}>Open cases</button>
              <button type="button" className={closed && !caseId ? 'btn btn-primary' : 'btn btn-secondary'} aria-pressed={closed && !caseId}
                onClick={() => showQueue(true)}>Resolved cases</button>
              <button type="button" className="btn btn-ghost" onClick={load} disabled={!current}>Refresh</button>
            </div>
            <form className="moderation-controls" onSubmit={event => {
              event.preventDefault()
              if (!isUuid(reference.trim())) return
              setCaseId(reference.trim())
              setPage(0)
            }}>
              <input type="search" className="field moderation-search" aria-label="Case reference" placeholder="Paste a case reference"
                maxLength={36} value={reference} onChange={event => setReference(event.target.value)} />
              <button className="btn btn-secondary" type="submit" disabled={!isUuid(reference.trim())}>Find case</button>
            </form>
            {!current && <ListSkeleton label="Loading cases" />}
            {current?.error && <p className="form-error" role="alert">Could not load cases. Please refresh to try again.</p>}
            {current && !current.error && rows.length === 0 && (
              <p>{caseId ? 'No case found with that reference.' : page ? 'No more cases on this page.' : closed ? 'No resolved cases.' : 'No cases to review.'}</p>
            )}
            <section className="moderation-cases" aria-label={caseId ? 'Case result' : closed ? 'Resolved cases' : 'Open cases'}>
              {rows.slice(0, PAGE_SIZE).map(report => <ModerationCase key={report.id} report={report} onReview={load} />)}
            </section>
            {(page > 0 || rows.length > PAGE_SIZE) && (
              <div className="moderation-controls">
                <button type="button" className="btn btn-secondary" disabled={page === 0 || !current} onClick={() => setPage(value => value - 1)}>Previous</button>
                <span>Page {page + 1}</span>
                <button type="button" className="btn btn-secondary" disabled={rows.length <= PAGE_SIZE} onClick={() => setPage(value => value + 1)}>Next</button>
              </div>
            )}
          </>
        )}
      </main>
      <Footer />
    </div>
  )
}

function ModerationCase({ report, onReview }) {
  const [note, setNote] = useState('')
  const [resolving, setResolving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useRef(false)

  async function review(status) {
    if (request.current) return
    request.current = true
    setBusy(true)
    setError('')
    try {
      const { data, error: updateError } = await supabase.rpc('review_roadmarket_report', {
        p_report_id: report.id,
        p_expected_status: report.status,
        p_status: status,
        p_note: status === 'resolved' ? note.trim() : null,
      })
      if (updateError) throw updateError
      if (!data) {
        setError('This case changed while you were reviewing it. Refresh the queue.')
        return
      }
      window.dispatchEvent(new Event(MODERATION_UPDATED_EVENT))
      onReview()
    } catch {
      setError('Could not update this case. Please try again.')
    } finally {
      request.current = false
      setBusy(false)
    }
  }

  const statusLabel = { open: 'New', reviewing: 'In review', resolved: 'Resolved' }[report.status]
  return (
    <article className="panel panel-pad moderation-case">
      <header>
        <h2 className="section-title">{report.reason}</h2>
        <span className="badge badge-accent">{statusLabel}</span>
      </header>
      <p className="section-subtitle">{report.listing_id ? 'Listing report' : 'Profile report'}{report.created_at && (
        <> · <time dateTime={report.created_at}>{timeFormat.format(new Date(report.created_at))}</time></>
      )}</p>
      <p className="case-reference">{report.id}</p>
      {report.details && <p className="case-details">{report.details}</p>}
      <div className="moderation-controls">
        {isUuid(report.listing_id) && <Link to={`/product/${report.listing_id}`}>Open listing</Link>}
        {isUuid(report.reported_user_id) && <Link to={`/profile/${report.reported_user_id}`}>Open profile</Link>}
      </div>
      {report.status === 'resolved' ? (
        report.resolution_note && <p className="case-details"><strong>Outcome</strong><br />{report.resolution_note}</p>
      ) : (
        <>
          {report.status === 'open' && !resolving && (
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => review('reviewing')}>Start review</button>
          )}
          {!resolving && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setResolving(true)}>Resolve case</button>}
          {resolving && (
            <form className="support-form" onSubmit={event => { event.preventDefault(); review('resolved') }}>
              <label className="field-group">
                <span>Internal outcome</span>
                <textarea className="field" rows={3} maxLength={1000} required value={note} onChange={event => setNote(event.target.value)} />
              </label>
              <div className="moderation-controls">
                <button type="button" className="btn btn-secondary" onClick={() => setResolving(false)} disabled={busy}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={busy || !note.trim()}>Save and resolve</button>
              </div>
            </form>
          )}
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </article>
  )
}
