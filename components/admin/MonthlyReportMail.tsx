'use client';

/**
 * Email controls on the monthly report (Jennifer, 10-13-26: "the ability to
 * email reports within the LRC system"): send what is on screen to yourself
 * now, and/or get one of the two standing reports after each month ends.
 * Everything goes to the signed-in admin's own email.
 */

import { useState, useTransition } from 'react';
import { emailMonthlyReportAction, setMonthlySubscriptionAction } from './monthly-report-actions';

export default function MonthlyReportMail({
  query, presets, subscribed,
}: {
  /** The page's current report query — what "Email me this report" sends. */
  query: string;
  presets: Array<{ key: string; label: string }>;
  subscribed: string[];
}) {
  const [subs, setSubs] = useState<string[]>(subscribed);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const send = () => start(async () => {
    setNote(null);
    const res = await emailMonthlyReportAction(query);
    setNote('error' in res ? { ok: false, text: res.error } : { ok: true, text: `Sent to ${res.to}.` });
  });

  const toggle = (key: string, on: boolean) => start(async () => {
    setNote(null);
    const res = await setMonthlySubscriptionAction(key, on);
    if ('error' in res) { setNote({ ok: false, text: res.error }); return; }
    setSubs((list) => (on ? [...list, key] : list.filter((k) => k !== key)));
    setNote({ ok: true, text: on ? 'Saved — the first one arrives after this month ends.' : 'Turned off.' });
  });

  return (
    <div className="no-print" style={{
      background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)',
      borderRadius: 'var(--radius-md)', padding: '12px 16px', marginTop: '12px',
      display: 'flex', gap: '10px 22px', alignItems: 'center', flexWrap: 'wrap',
    }}>
      <button
        type="button" onClick={send} disabled={pending}
        style={{
          background: '#fff', border: '1.5px solid var(--fgi-blue)', color: 'var(--fgi-blue)',
          borderRadius: '999px', padding: '7px 14px', fontSize: '13px', fontWeight: 700,
          fontFamily: 'inherit', cursor: pending ? 'default' : 'pointer', opacity: pending ? 0.55 : 1,
        }}
      >
        {pending ? 'Working…' : 'Email me this report'}
      </button>
      <span style={{ fontSize: '13px', color: 'var(--text-secondary)', fontWeight: 700 }}>Email me every month:</span>
      {presets.map((p) => (
        <label key={p.key} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer' }}>
          <input
            type="checkbox" checked={subs.includes(p.key)} disabled={pending}
            onChange={(e) => toggle(p.key, e.target.checked)}
            style={{ accentColor: 'var(--fgi-blue)' }}
          />
          {p.label}
        </label>
      ))}
      {note && (
        <span role={note.ok ? 'status' : 'alert'} style={{ fontSize: '13px', fontWeight: 600, color: note.ok ? '#1e7a3a' : '#8a1c1c' }}>
          {note.text}
        </span>
      )}
    </div>
  );
}
