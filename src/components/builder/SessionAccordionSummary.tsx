import { useState } from 'react';
import type { SessionBlockItem } from '../../types/workout';
import {
  formatDurationMMSS,
  getBlockDurationSec,
} from '../../utils/durationCalculator';

interface SessionAccordionSummaryProps {
  items: SessionBlockItem[];
  onEditBlock: (index: number) => void;
  onRemoveBlock: (index: number) => void;
  onUpdateBreakAfter: (index: number, nextBreakSec: number) => void;
}

export function SessionAccordionSummary({
  items,
  onEditBlock,
  onRemoveBlock,
  onUpdateBreakAfter,
}: SessionAccordionSummaryProps) {
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});

  const toggleItem = (itemId: string) => {
    setOpenIds((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  if (items.length === 0) {
    return (
      <div
        dir="rtl"
        style={{
          padding: '18px',
          borderRadius: '10px',
          border: '1px dashed #cbd5e1',
          color: '#64748b',
          fontSize: '0.9rem',
          textAlign: 'center',
        }}
      >
        עדיין לא נוספו בלוקים לשיעור. אפשר להוסיף בלוק בשלב הקודם.
      </div>
    );
  }

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      {items.map((item, idx) => {
        const isOpen = !!openIds[item.itemId];
        const blockSec = getBlockDurationSec(item.block);
        const totalRounds = item.block.sets.reduce(
          (sum, s) => sum + Math.max(1, Number(s.rounds) || 1),
          0
        );
        const hasNextBlock = idx < items.length - 1;

        return (
          <div
            key={item.itemId}
            style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}
          >
            <div
              style={{
                border: '1px solid #cbd5e1',
                borderRadius: '10px',
                background: '#ffffff',
                overflow: 'hidden',
              }}
            >
              <button
                type="button"
                onClick={() => toggleItem(item.itemId)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  background: isOpen ? '#f8fafc' : '#ffffff',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'right',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#0f172a' }}>
                    {idx + 1}. {item.block.title.trim() || 'בלוק ללא שם'}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '2px' }}>
                    {item.block.sets.length} סטים ({totalRounds} סבבים) • משך בלוק:{' '}
                    {formatDurationMMSS(blockSec)}
                  </div>
                </div>
                <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#334155' }}>
                  {isOpen ? 'סגור ▲' : 'פתח ▼'}
                </span>
              </button>

              {isOpen && (
                <div
                  style={{
                    padding: '12px 14px',
                    borderTop: '1px solid #e2e8f0',
                    background: '#fcfcfd',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  {item.block.sets.map((set, sIdx) => (
                    <div
                      key={set.id}
                      style={{
                        fontSize: '0.85rem',
                        color: '#334155',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        background: '#f1f5f9',
                      }}
                    >
                      <strong>סט {sIdx + 1}:</strong> {Math.max(1, Number(set.rounds) || 1)} סבבים •{' '}
                      {set.timingMode === 'fixed' ? `קבוע (${set.workSec}ש')` : 'זמנים משתנים'} •{' '}
                      {set.exercises.length} תרגילים
                    </div>
                  ))}

                  <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                    <button
                      type="button"
                      onClick={() => onEditBlock(idx)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '8px',
                        border: '1px solid #0f172a',
                        background: '#0f172a',
                        color: '#ffffff',
                        fontSize: '0.82rem',
                        cursor: 'pointer',
                      }}
                    >
                      ערוך בלוק
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveBlock(idx)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '8px',
                        border: '1px solid #dc2626',
                        background: '#ffffff',
                        color: '#dc2626',
                        fontSize: '0.82rem',
                        cursor: 'pointer',
                      }}
                    >
                      הסר מהשיעור
                    </button>
                  </div>
                </div>
              )}
            </div>

            {hasNextBlock && (
              <div
                style={{
                  alignSelf: 'center',
                  width: '100%',
                  maxWidth: '340px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '6px 10px',
                  borderRadius: '999px',
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  fontSize: '0.78rem',
                  color: '#1e3a8a',
                }}
              >
                <span>הפסקה:</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateBreakAfter(idx, Math.max(0, (item.breakAfterSec || 0) - 10))
                    }
                    style={{ padding: '1px 7px', cursor: 'pointer' }}
                  >
                    -10
                  </button>
                  <strong style={{ minWidth: '42px', textAlign: 'center' }}>
                    {item.breakAfterSec || 0}ש'
                  </strong>
                  <button
                    type="button"
                    onClick={() => onUpdateBreakAfter(idx, (item.breakAfterSec || 0) + 10)}
                    style={{ padding: '1px 7px', cursor: 'pointer' }}
                  >
                    +10
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}