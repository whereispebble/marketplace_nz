import { useId, useState } from 'react'

const MANUAL_MODEL = ':manual'

export default function ListingModelField({ make, models, value, invalid, onChange }) {
  const fieldId = useId()
  const [manualEntry, setManualEntry] = useState(false)
  const hasModels = models.length > 0
  const showTextField = Boolean(make) && (!hasModels || manualEntry || Boolean(value && !models.includes(value)))
  const invalidClass = invalid ? 'field field-error' : 'field'

  function chooseModel(event) {
    const choice = event.target.value
    setManualEntry(choice === MANUAL_MODEL)
    onChange(choice === MANUAL_MODEL ? '' : choice)
  }

  return (
    <div className="field-group">
      <label htmlFor={fieldId}>Model <em className="field-required" title="Required" aria-hidden="true">*</em></label>
      {(!make || hasModels) && (
        <select
          id={fieldId}
          className={showTextField ? 'field' : invalidClass}
          disabled={!make}
          value={showTextField ? MANUAL_MODEL : value}
          aria-invalid={invalid && !showTextField ? true : undefined}
          onChange={chooseModel}
        >
          <option value="">{make ? 'Select model' : 'Select make first'}</option>
          {models.map(model => <option key={model} value={model}>{model}</option>)}
          {hasModels && <option value={MANUAL_MODEL}>Other – enter manually</option>}
        </select>
      )}
      {showTextField && (
        <input
          autoFocus={manualEntry}
          id={hasModels ? undefined : fieldId}
          aria-label={hasModels ? 'Model name' : undefined}
          className={invalidClass}
          aria-invalid={invalid || undefined}
          name="model"
          type="text"
          placeholder="Enter model name"
          value={value}
          onChange={event => onChange(event.target.value)}
        />
      )}
    </div>
  )
}
