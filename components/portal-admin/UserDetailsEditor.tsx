'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { USER_ROLE_LABELS, US_STATES, type UserRole } from '@/types';
import { updateUserDetailsAction, type UserDetailsInput } from './user-actions';

/**
 * "Edit details" on a person's Portal Admin page (11-29-26): the fields
 * registration captured. Collapsed to a button until opened; on save the
 * page re-reads from the server so the facts above show the new values.
 * Email is shown but not editable — it is the sign-in name.
 */

const ROLE_KEYS = Object.keys(USER_ROLE_LABELS) as UserRole[];

const LABEL: React.CSSProperties = {
  display: 'block', fontSize: '12.5px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px',
};
const FIELD: React.CSSProperties = {
  width: '100%', padding: '9px 11px', fontSize: '14px', fontFamily: 'inherit',
  border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', background: '#ffffff',
  color: 'var(--text-primary)',
};

export default function UserDetailsEditor({
  portal, userId, email, accent, initial, canEdit, lockedReason,
}: {
  portal: string;
  userId: string;
  email: string;
  accent: string;
  initial: UserDetailsInput;
  canEdit: boolean;
  /** Why the button is missing, when it is. */
  lockedReason?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<UserDetailsInput>(initial);
  const [note, setNote] = useState<{ kind: 'ok' | 'error' | 'warn'; text: string } | null>(null);
  const [pending, start] = useTransition();

  if (!canEdit) {
    return lockedReason
      ? <p className="no-print" style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '12px 0 0' }}>{lockedReason}</p>
      : null;
  }

  const set = (key: keyof UserDetailsInput) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value });
  const toggleRole = (role: string) =>
    setForm({ ...form, roles: form.roles.includes(role) ? form.roles.filter((r) => r !== role) : [...form.roles, role] });

  const save = () => start(async () => {
    setNote(null);
    const res = await updateUserDetailsAction(portal, userId, form);
    if (!res.ok) { setNote({ kind: 'error', text: res.error }); return; }
    setNote(res.warning ? { kind: 'warn', text: res.warning } : { kind: 'ok', text: 'Saved.' });
    if (!res.warning) setOpen(false);
    router.refresh();
  });

  const cancel = () => { setForm(initial); setNote(null); setOpen(false); };

  const noteBox = note && (
    <div
      role={note.kind === 'error' ? 'alert' : 'status'}
      style={{
        marginTop: '12px', fontSize: '13.5px', borderRadius: 'var(--radius-sm)', padding: '8px 12px',
        background: note.kind === 'error' ? '#fdecec' : note.kind === 'warn' ? '#fdf3dd' : '#eef6ee',
        border: `1px solid ${note.kind === 'error' ? '#f2c4c0' : note.kind === 'warn' ? '#ecd9a6' : '#cfe6cf'}`,
        color: note.kind === 'error' ? '#8f1d16' : note.kind === 'warn' ? '#6b4d08' : '#1e5a2a',
      }}
    >
      {note.text}
    </div>
  );

  if (!open) {
    return (
      <div className="no-print" style={{ marginTop: '12px' }}>
        <button
          type="button" onClick={() => { setNote(null); setOpen(true); }}
          style={{
            background: '#ffffff', border: `1.5px solid ${accent}`, color: accent, borderRadius: '999px',
            padding: '7px 18px', fontSize: '13.5px', fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer',
          }}
        >
          Edit details
        </button>
        {noteBox}
      </div>
    );
  }

  return (
    <form
      className="no-print"
      onSubmit={(e) => { e.preventDefault(); save(); }}
      style={{
        marginTop: '14px', background: 'var(--card-bg)', border: '1px solid var(--border-color)',
        borderLeft: `4px solid ${accent}`, borderRadius: 'var(--radius-md)', padding: '18px 20px',
      }}
    >
      <h2 style={{ fontSize: '17px', fontWeight: 700, margin: '0 0 4px' }}>Edit details</h2>
      <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: '0 0 14px', lineHeight: 1.5 }}>
        Sign-in email <strong>{email}</strong> can’t be changed here. A name change also updates the person’s
        sign-in account and course records.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px 16px' }}>
        <div>
          <label style={LABEL} htmlFor="ud-first">First name</label>
          <input id="ud-first" required style={FIELD} value={form.givenName} onChange={set('givenName')} maxLength={80} />
        </div>
        <div>
          <label style={LABEL} htmlFor="ud-last">Last name</label>
          <input id="ud-last" required style={FIELD} value={form.familyName} onChange={set('familyName')} maxLength={80} />
        </div>
        <div style={{ gridColumn: '1 / -1' }}>
          <label style={LABEL} htmlFor="ud-org">Organization</label>
          <input id="ud-org" style={FIELD} value={form.organization} onChange={set('organization')} maxLength={200} />
        </div>
        <div>
          <label style={LABEL} htmlFor="ud-state">State</label>
          <select id="ud-state" style={FIELD} value={form.state} onChange={set('state')}>
            <option value="">—</option>
            {US_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
          </select>
        </div>
        <div>
          <label style={LABEL} htmlFor="ud-county">County</label>
          <input id="ud-county" style={FIELD} value={form.county} onChange={set('county')} maxLength={100} />
        </div>
        <div>
          <label style={LABEL} htmlFor="ud-zip">Zip</label>
          <input id="ud-zip" style={FIELD} value={form.zip} onChange={set('zip')} maxLength={10} inputMode="numeric" />
        </div>
      </div>

      <fieldset style={{ border: 'none', padding: 0, margin: '16px 0 0' }}>
        <legend style={{ ...LABEL, padding: 0 }}>I am a… <span style={{ fontWeight: 400 }}>(all that apply)</span></legend>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '6px 16px' }}>
          {ROLE_KEYS.map((role) => (
            <label key={role} style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', fontSize: '13.5px', cursor: 'pointer' }}>
              <input
                type="checkbox" checked={form.roles.includes(role)} onChange={() => toggleRole(role)}
                style={{ marginTop: '3px', accentColor: accent }}
              />
              {USER_ROLE_LABELS[role]}
            </label>
          ))}
        </div>
        {form.roles.includes('other') && (
          <div style={{ marginTop: '10px', maxWidth: '420px' }}>
            <label style={LABEL} htmlFor="ud-other">Other — please describe</label>
            <input id="ud-other" style={FIELD} value={form.roleOther} onChange={set('roleOther')} maxLength={200} />
          </div>
        )}
      </fieldset>

      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', marginTop: '18px' }}>
        <button
          type="submit" disabled={pending}
          style={{
            background: accent, color: '#ffffff', border: 'none', borderRadius: '999px',
            padding: '9px 24px', fontSize: '14px', fontWeight: 700, fontFamily: 'inherit',
            cursor: pending ? 'default' : 'pointer', opacity: pending ? 0.55 : 1,
          }}
        >
          {pending ? 'Saving…' : 'Save changes'}
        </button>
        <button
          type="button" onClick={cancel} disabled={pending}
          style={{
            background: 'none', border: 'none', padding: '8px 6px', fontSize: '14px', fontWeight: 600,
            fontFamily: 'inherit', color: 'var(--text-secondary)', cursor: 'pointer',
          }}
        >
          Cancel
        </button>
      </div>
      {noteBox}
    </form>
  );
}
