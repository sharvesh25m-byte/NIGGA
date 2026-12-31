import { Clock, Droplets, Gauge, Trash2 } from 'lucide-react';
import type { FlowSessionRecord } from '../types/esp32';
import {
  formatClockTime,
  formatDateTime,
  formatDuration,
  formatFlowRate,
  formatLitres,
} from '../utils/flowLogic';

interface FlowHistoryViewProps {
  sessions: FlowSessionRecord[];
  onRequestClearHistory: () => void;
}

export function FlowHistoryView({ sessions, onRequestClearHistory }: FlowHistoryViewProps) {
  const totalRecordedLitres = sessions.reduce((acc, s) => acc + s.waterUsedLitres, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Flow History</h1>
          <p className="text-sm text-slate-600 mt-1">
            Recorded water flow sessions saved locally on this device
            {sessions.length > 0 && (
              <span>
                {' '}
                · {sessions.length} {sessions.length === 1 ? 'session' : 'sessions'} ·{' '}
                <span className="font-mono tabular-nums">
                  {formatLitres(totalRecordedLitres)} L
                </span>{' '}
                total
              </span>
            )}
          </p>
        </div>

        {sessions.length > 0 && (
          <button
            type="button"
            onClick={onRequestClearHistory}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>Clear History</span>
          </button>
        )}
      </div>

      {sessions.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Droplets className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-slate-900 mt-4">No flow sessions recorded yet</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto mt-1.5 leading-relaxed">
            Real flow sessions are automatically logged here whenever the ESP32 detects water flow
            starting and stopping.
          </p>
        </section>
      ) : (
        <div className="space-y-3" data-testid="flow-history-list">
          {sessions.map((session) => (
            <article
              key={session.id}
              className="bg-white border border-slate-200 rounded-2xl p-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
                <h2 className="text-sm font-bold text-slate-900">Flow Session</h2>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {formatDateTime(session.startTime)}
                </span>
              </div>

              <dl className="grid grid-cols-2 sm:grid-cols-5 gap-4 pt-3">
                <div>
                  <dt className="text-xs text-slate-500">Start</dt>
                  <dd className="text-sm font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                    {formatClockTime(session.startTime)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">End</dt>
                  <dd className="text-sm font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                    {formatClockTime(session.endTime)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Duration</span>
                  </dt>
                  <dd className="text-sm font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                    {formatDuration(session.durationMs)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 flex items-center gap-1">
                    <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Water Used</span>
                  </dt>
                  <dd className="text-sm font-mono font-bold tabular-nums text-sky-700 mt-0.5">
                    {formatLitres(session.waterUsedLitres)} L
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 flex items-center gap-1">
                    <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Average Flow</span>
                  </dt>
                  <dd className="text-sm font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                    {formatFlowRate(session.averageFlowRate)} L/min
                  </dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
