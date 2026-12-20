import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { hiddenSenders, keepSender } from '../../api';

// Top of the Noise section: what it is, that nothing is deleted, and the senders hidden most
// often, each with "Always show" (never treated as marketing again; their mail is re-sorted).
export default function NoiseBanner({ notify, onChanged }) {
  const [data, setData] = useState(null);
  const [kept, setKept] = useState(new Set());
  useEffect(() => { hiddenSenders().then(setData).catch(() => setData({ senders: [], total: 0 })); }, []);
  const keep = async (s) => {
    setKept((k) => new Set(k).add(s.email));
    try {
      const results = await Promise.all((s.emails || [s.email]).map((e) => keepSender(e)));
      const r = { resorting: results.reduce((n, x) => n + (x.resorting || 0), 0) };
      notify({ message: `Will always show ${s.name}.${r.resorting ? ` Re-sorting ${r.resorting} mail${r.resorting > 1 ? 's' : ''}…` : ''}` });
      setTimeout(onChanged, 4000);
    } catch (err) {
      setKept((k) => { const n = new Set(k); n.delete(s.email); return n; });
      notify({ message: err.message, error: true });
    }
  };
  return (
    <div className="mx-4 sm:mx-5 my-3 rounded-2xl border border-line bg-raised px-4 py-3">
      <p className="flex items-start gap-2 text-sm text-ink-2">
        <ShieldCheck size={16} className="text-ink-3 shrink-0 mt-0.5" />
        <span>
          <span className="font-medium text-ink">Promotions, social updates and one-time codes, kept out of your way.</span>{' '}
          Nothing is deleted. Mail from your own organisation, people you write to, and senders you read is never hidden.
        </span>
      </p>
      {data?.senders?.length > 0 && (
        <div className="mt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3 mb-2">Hidden most often</p>
          <div className="flex flex-wrap gap-2">
            {data.senders.map((s) => (
              <span key={s.email} className="inline-flex items-center gap-2 h-8 pl-3 pr-1 rounded-full bg-surface border border-line text-xs text-ink-2">
                <span className="max-w-[160px] truncate" title={s.email}>{s.name}</span>
                <span className="text-ink-3 tabular-nums">{s.count}</span>
                {kept.has(s.email)
                  ? <span className="px-2 text-brand-ink font-semibold">Shown</span>
                  : <button onClick={() => keep(s)} className="h-6 px-2 rounded-full bg-raised hover:bg-select text-ink font-semibold">Always show</button>}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
