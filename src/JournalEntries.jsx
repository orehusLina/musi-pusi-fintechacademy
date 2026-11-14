import React from 'react';
import { journalTime } from './journal.js';

export function JournalEntries({ entries }) {
  return <div className="history">{entries.map(entry => (
    <div key={entry.id}>
      <span className="history-dot" aria-hidden="true" />
      <div>
        <strong>{entry.text}</strong>
        <small>{[entry.actorName, journalTime(entry)].filter(Boolean).join(' · ')}</small>
      </div>
    </div>
  ))}</div>;
}
