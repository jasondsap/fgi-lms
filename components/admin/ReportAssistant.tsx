'use client';

/**
 * "Ask about this report" on the monthly report page (Jennifer, Monday "free
 * text search": a reporting version of Fletch). The question goes to
 * /api/admin/report-assistant together with the page's own report query, so
 * the answer is about exactly the period, portal and counting on screen —
 * and can only use numbers that are on this page.
 */

import { useState } from 'react';

interface Turn { role: 'user' | 'assistant'; content: string; outside?: boolean }

const EXAMPLES = [
  'Which portal had the most course completions?',
  'What were the top three resources on FGI?',
  'How many SCARR members used the FGI library?',
];

export default function ReportAssistant({ query, periodLabel }: { query: string; periodLabel: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    const next: Turn[] = [...turns, { role: 'user', content: q }];
    setTurns(next); setText(''); setError(''); setBusy(true);
    try {
      const res = await fetch('/api/admin/report-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, messages: next.map(({ role, content }) => ({ role, content })) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.answer) throw new Error(data.error || 'No answer came back — please try again.');
      setTurns([...next, { role: 'assistant', content: data.answer as string, outside: data.inReport === false }]);
    } catch (e) {
      setError((e as Error).message);
      setTurns(turns); setText(q); // put the question back so it isn't lost
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="no-print" style={{
      background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)',
      borderLeft: '4px solid var(--fgi-teal)', borderRadius: 'var(--radius-md)',
      padding: '14px 16px', marginTop: '12px',
    }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap', marginBottom: '8px' }}>
        <strong style={{ fontSize: '15px', color: 'var(--fgi-navy)' }}>Ask about this report</strong>
        <span style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
          Answers come only from the numbers on this page ({periodLabel}). Check anything important against the tables below.
        </span>
      </div>

      {turns.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '10px' }}>
          {turns.map((t, i) => (
            <div
              key={i}
              style={{
                fontSize: '14px', lineHeight: 1.55, whiteSpace: 'pre-wrap', padding: '8px 12px',
                borderRadius: 'var(--radius-md)',
                ...(t.role === 'user'
                  ? { background: '#eef3f7', fontWeight: 600, alignSelf: 'flex-end', maxWidth: '85%' }
                  : { background: t.outside ? '#fdf3dd' : '#f6f8f9', border: '1px solid var(--border-color)' }),
              }}
            >
              {t.content}
            </div>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => { e.preventDefault(); void ask(text); }}
        style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}
      >
        <input
          value={text} onChange={(e) => setText(e.target.value)} maxLength={800} disabled={busy}
          placeholder="Type a question about these numbers…" aria-label="Question about this report"
          style={{
            flex: '1 1 320px', padding: '9px 12px', fontSize: '14px', fontFamily: 'inherit',
            border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', background: '#fff',
            color: 'var(--text-primary)',
          }}
        />
        <button
          type="submit" disabled={busy || !text.trim()}
          style={{
            background: 'var(--fgi-navy)', color: '#fff', border: 'none', borderRadius: 'var(--radius-md)',
            padding: '9px 20px', fontSize: '14px', fontWeight: 600, fontFamily: 'inherit',
            cursor: busy || !text.trim() ? 'default' : 'pointer', opacity: busy || !text.trim() ? 0.55 : 1,
          }}
        >
          {busy ? 'Thinking…' : 'Ask'}
        </button>
        {turns.length > 0 && !busy && (
          <button
            type="button" onClick={() => { setTurns([]); setError(''); }}
            style={{
              background: 'none', border: 'none', fontSize: '13px', fontFamily: 'inherit', padding: '0 4px',
              color: 'var(--text-secondary)', textDecoration: 'underline', cursor: 'pointer',
            }}
          >
            Start over
          </button>
        )}
      </form>

      {turns.length === 0 && (
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
          {EXAMPLES.map((ex) => (
            <button
              key={ex} type="button" disabled={busy} onClick={() => void ask(ex)}
              style={{
                background: '#fff', border: '1px solid var(--border-color)', borderRadius: '999px',
                padding: '5px 12px', fontSize: '12.5px', fontFamily: 'inherit', color: 'var(--text-secondary)',
                cursor: busy ? 'default' : 'pointer',
              }}
            >
              {ex}
            </button>
          ))}
        </div>
      )}
      {error && <div role="alert" style={{ fontSize: '13px', color: '#8a1c1c', marginTop: '8px' }}>{error}</div>}
    </div>
  );
}
