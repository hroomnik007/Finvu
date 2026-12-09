/**
 * The transaction's name, right under the amount (K2): a full-width field with
 * a small label above a value in body size. It is what the list shows, so it
 * is not a small optional note at the end of the date row.
 */
export function NameField({ label, placeholder, value, onChange }: {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className="name-field" style={{ display: 'block', background: 'var(--aurora-glass)', border: '1px solid var(--aurora-gline)', borderRadius: 14, padding: '8px 14px 9px', cursor: 'text' }}>
      <span style={{ display: 'block', fontFamily: "'Manrope', sans-serif", fontSize: 11.5, color: 'var(--aurora-faint)', marginBottom: 2 }}>{label}</span>
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={e => onChange(e.target.value)}
        style={{ width: '100%', padding: 0, background: 'transparent', border: 'none', outline: 'none', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 15, fontWeight: 600 }}
      />
    </label>
  )
}
