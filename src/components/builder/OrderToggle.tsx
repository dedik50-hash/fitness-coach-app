import type { BuilderOrder } from '../../types/workout';

interface OrderToggleProps {
  value: BuilderOrder;
  onChange: (nextOrder: BuilderOrder) => void;
}

export function OrderToggle({ value, onChange }: OrderToggleProps) {
  return (
    <div
      dir="rtl"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        padding: '10px 12px',
        borderRadius: '10px',
        background: '#f4f6f8',
        border: '1px solid #dde3ea',
      }}
    >
      <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#334155' }}>
        סדר בניית הבלוק:
      </span>

      <div style={{ display: 'flex', gap: '6px' }}>
        <button
          type="button"
          onClick={() => onChange('exercises-first')}
          style={{
            padding: '6px 10px',
            borderRadius: '8px',
            border: '1px solid',
            borderColor: value === 'exercises-first' ? '#0f172a' : '#cbd5e1',
            background: value === 'exercises-first' ? '#0f172a' : '#ffffff',
            color: value === 'exercises-first' ? '#ffffff' : '#1e293b',
            fontSize: '0.82rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          קודם תרגילים ← זמנים
        </button>

        <button
          type="button"
          onClick={() => onChange('timing-first')}
          style={{
            padding: '6px 10px',
            borderRadius: '8px',
            border: '1px solid',
            borderColor: value === 'timing-first' ? '#0f172a' : '#cbd5e1',
            background: value === 'timing-first' ? '#0f172a' : '#ffffff',
            color: value === 'timing-first' ? '#ffffff' : '#1e293b',
            fontSize: '0.82rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          קודם זמנים וסטים ← תרגילים
        </button>
      </div>
    </div>
  );
}