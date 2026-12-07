import { useState } from 'react';
import type { LogEntry } from './log';

export function LogPanel(props: {
  heading: string;
  text: string;
  entries: LogEntry[];
  labels: { copy: string; copied: string; clear: string; empty: string };
  onClear: () => void;
}) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(props.text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }
  return (
    <section className="card" aria-labelledby="log-heading">
      <h2 id="log-heading">{props.heading}</h2>
      <div className="actions">
        <button type="button" disabled={props.entries.length === 0} onClick={() => void copy()}>
          {copied ? props.labels.copied : props.labels.copy}
        </button>
        <button type="button" disabled={props.entries.length === 0} onClick={props.onClear}>
          {props.labels.clear}
        </button>
      </div>
      {props.entries.length === 0 ? (
        <p className="muted">{props.labels.empty}</p>
      ) : (
        <pre className="log" data-testid="spike-log" aria-live="polite">
          {props.text}
        </pre>
      )}
    </section>
  );
}
