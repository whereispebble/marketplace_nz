import { useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { FiFlag } from 'react-icons/fi'
import { REPORT_REASONS } from '../constants/support'
import { useSession } from '../services/session'
import { supabase } from '../services/supabase'

const REPORT_ERRORS = {
  '23505': 'You already have an open report for this item.',
  P0001: 'You have sent several reports recently. Try again in an hour.',
  P0002: 'This item is no longer available to report.',
  '22023': 'Check the report details and make sure the item belongs to another user.',
}

export default function ReportButton({ targetType, targetId }) {
  const { user, loading } = useSession()
  const dialog = useRef(null)
  const sending = useRef(false)
  const titleId = useId()
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [caseId, setCaseId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const label = targetType === 'listing' ? 'Report listing' : 'Report user'

  function reset() {
    setReason('')
    setDetails('')
    setCaseId('')
    setError('')
  }

  async function submit(event) {
    event.preventDefault()
    if (!user || !reason || sending.current) return
    sending.current = true
    setBusy(true)
    setError('')
    try {
      if (user.isDevUser) {
        setCaseId('test')
        return
      }
      const { data, error: submitError } = await supabase.rpc('submit_roadmarket_report', {
        p_target_type: targetType,
        p_target_id: targetId,
        p_reason: reason,
        p_details: details.trim() || null,
      })
      if (submitError || !data) {
        setError(REPORT_ERRORS[submitError?.code] || 'We could not confirm the report. Please try again or contact support.')
        return
      }
      setCaseId(data)
    } catch {
      setError('We could not confirm the report. Please try again or contact support.')
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  const close = () => dialog.current?.close()
  return (
    <>
      <button type="button" className="btn btn-ghost report-button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        <FiFlag aria-hidden="true" /> {label}
      </button>
      <dialog className="panel panel-pad modal-card report-dialog" ref={dialog} aria-labelledby={titleId}
        onClose={reset} onCancel={event => { if (sending.current) event.preventDefault() }}>
        <h2 className="section-title" id={titleId}>{caseId ? 'Report received' : label}</h2>
        {caseId ? (
          <>
            {caseId === 'test'
              ? <p className="section-subtitle">Test submission. This report was not sent.</p>
              : <p className="section-subtitle">Your report will go to the moderation team. Keep this reference if you need to follow up.</p>}
            {caseId !== 'test' && <p className="case-reference">{caseId}</p>}
            <div className="modal-actions"><button type="button" className="btn btn-primary" onClick={close}>Close</button></div>
          </>
        ) : loading ? (
          <p role="status">Checking your session…</p>
        ) : !user ? (
          <>
            <p className="section-subtitle">Sign in to report from this page. If you cannot access your account, send the link to support.</p>
            <div className="modal-actions">
              <Link className="btn btn-secondary" to="/help#contact" onClick={close}>Contact support</Link>
              <Link className="btn btn-primary" to="/login" onClick={close}>Sign in</Link>
            </div>
          </>
        ) : (
          <form className="support-form" onSubmit={submit}>
            <p className="section-subtitle">Only the moderation team can read the report.</p>
            <label className="field-group">
              <span>Reason</span>
              <select className="field" required value={reason} onChange={event => setReason(event.target.value)}>
                <option value="">Choose a reason</option>
                {REPORT_REASONS.map(option => <option key={option}>{option}</option>)}
              </select>
            </label>
            <label className="field-group">
              <span>Details (optional)</span>
              <textarea className="field" rows={4} maxLength={2000} value={details} onChange={event => setDetails(event.target.value)} />
            </label>
            {error && <p className="form-error" role="alert">{error} <Link to="/help#contact" onClick={close}>Contact support</Link></p>}
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={close} disabled={busy}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send report'}</button>
            </div>
          </form>
        )}
      </dialog>
    </>
  )
}
