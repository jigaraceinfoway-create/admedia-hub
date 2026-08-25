'use client';

import { useState } from 'react';
import { Feedback, Panel, useMasterDataSave } from '@/components/master-data-form';

export interface SlaTarget {
  id: string;
  taskType: string;
  team: string;
  targetHours: number;
  amberAtRatio: string;
  isActive: boolean;
}

const TEAMS = ['BOOKING', 'DESIGN', 'MEDIA_COORDINATION', 'FINANCE'] as const;

export function OperationsEditor({ targets }: { targets: SlaTarget[] }) {
  const { busy, error, notice, save } = useMasterDataSave();
  const [edits, setEdits] = useState<Record<string, { targetHours: string; amberAtRatio: string }>>({});

  function current(t: SlaTarget) {
    return (
      edits[t.taskType] ?? { targetHours: String(t.targetHours), amberAtRatio: t.amberAtRatio }
    );
  }

  async function submit(t: SlaTarget) {
    const edit = current(t);
    await save(
      'sla-targets',
      'POST',
      {
        taskType: t.taskType,
        team: t.team,
        targetHours: Number(edit.targetHours),
        amberAtRatio: edit.amberAtRatio,
        isActive: t.isActive,
      },
      () => `${t.taskType} target is now ${edit.targetHours} hours.`,
    );
  }

  return (
    <div>
      <Feedback error={error} notice={notice} />

      <Panel
        title="Task SLA targets"
        description="How long each task type has before it breaches. Amber is the fraction of the target at which a task starts warning. Changing a target retimes future tasks; tasks already open keep the due date they were created with."
      >
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <caption className="sr-only">SLA targets by task type</caption>
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="py-2">Task type</th>
                <th scope="col" className="py-2">Team</th>
                <th scope="col" className="py-2">Target (hours)</th>
                <th scope="col" className="py-2">Amber at</th>
                <th scope="col" className="py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {targets.map((t) => {
                const edit = current(t);
                return (
                  <tr key={t.id}>
                    <th scope="row" className="py-2 font-medium">
                      {t.taskType.replace(/_/g, ' ').toLowerCase()}
                    </th>
                    <td className="py-2 text-slate-600">
                      {t.team.replace(/_/g, ' ').toLowerCase()}
                    </td>
                    <td className="py-2">
                      <label htmlFor={`hours-${t.taskType}`} className="sr-only">
                        {t.taskType} target hours
                      </label>
                      <input
                        id={`hours-${t.taskType}`}
                        type="text"
                        inputMode="numeric"
                        value={edit.targetHours}
                        onChange={(e) =>
                          setEdits({
                            ...edits,
                            [t.taskType]: { ...edit, targetHours: e.target.value },
                          })
                        }
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-sm tabular-nums"
                      />
                    </td>
                    <td className="py-2">
                      <label htmlFor={`amber-${t.taskType}`} className="sr-only">
                        {t.taskType} amber ratio
                      </label>
                      <input
                        id={`amber-${t.taskType}`}
                        type="text"
                        inputMode="decimal"
                        value={edit.amberAtRatio}
                        onChange={(e) =>
                          setEdits({
                            ...edits,
                            [t.taskType]: { ...edit, amberAtRatio: e.target.value },
                          })
                        }
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-sm tabular-nums"
                      />
                      <span className="ml-1 text-xs text-slate-500">
                        ({Math.round(Number(edit.amberAtRatio) * Number(edit.targetHours)) || 0} h)
                      </span>
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => submit(t)}
                        className="rounded border border-slate-400 px-3 py-1 text-xs hover:bg-slate-50 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                      >
                        Save
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <NewSlaTarget busy={busy} onSave={save} />
      </Panel>
    </div>
  );
}

function NewSlaTarget({
  busy,
  onSave,
}: {
  busy: boolean;
  onSave: ReturnType<typeof useMasterDataSave>['save'];
}) {
  const [taskType, setTaskType] = useState('');
  const [team, setTeam] = useState<string>(TEAMS[0]);
  const [targetHours, setTargetHours] = useState('8');

  return (
    <div className="mt-4 rounded border border-dashed border-slate-300 p-3">
      <h3 className="text-sm font-medium">Add a target for a new task type</h3>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor="new-task-type" className="block text-xs text-slate-500">
            Task type
          </label>
          <input
            id="new-task-type"
            type="text"
            placeholder="PROOF_CHECK"
            value={taskType}
            onChange={(e) => setTaskType(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'))}
            className="mt-0.5 w-48 rounded border border-slate-300 px-2 py-1 text-sm"
          />
        </div>
        <div>
          <label htmlFor="new-team" className="block text-xs text-slate-500">
            Team
          </label>
          <select
            id="new-team"
            value={team}
            onChange={(e) => setTeam(e.target.value)}
            className="mt-0.5 rounded border border-slate-300 px-2 py-1 text-sm"
          >
            {TEAMS.map((t) => (
              <option key={t} value={t}>
                {t.replace(/_/g, ' ').toLowerCase()}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="new-hours" className="block text-xs text-slate-500">
            Target hours
          </label>
          <input
            id="new-hours"
            type="text"
            inputMode="numeric"
            value={targetHours}
            onChange={(e) => setTargetHours(e.target.value)}
            className="mt-0.5 w-24 rounded border border-slate-300 px-2 py-1 text-sm tabular-nums"
          />
        </div>
        <button
          type="button"
          disabled={busy || !taskType}
          onClick={() =>
            onSave(
              'sla-targets',
              'POST',
              { taskType, team, targetHours: Number(targetHours), amberAtRatio: '0.75' },
              () => `${taskType} now has a ${targetHours} hour target.`,
            )
          }
          className="rounded border border-slate-400 px-3 py-1.5 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          Add
        </button>
      </div>
    </div>
  );
}
