import { randomBytes } from 'crypto';

export type TaskStatus = 'running' | 'done' | 'failed';

export interface AgentTask {
  id: string;
  task: string;
  requester?: string;
  status: TaskStatus;
  createdAt: string;
  finishedAt?: string;
  result?: string;
}

const MAX_TASKS = 50;

/** Jobs other windows handed to this window's agent, kept in memory until the window closes. */
export class TaskStore {
  private readonly tasks = new Map<string, AgentTask>();
  private readonly waiters = new Map<string, (() => void)[]>();

  create(task: string, requester?: string): AgentTask {
    const entry: AgentTask = { id: randomBytes(3).toString('hex'), task, ...(requester ? { requester } : {}), status: 'running', createdAt: new Date().toISOString() };
    this.tasks.set(entry.id, entry);
    for (const [id, old] of this.tasks) {
      if (this.tasks.size <= MAX_TASKS) break;
      if (old.status !== 'running') this.tasks.delete(id);
    }
    return entry;
  }

  get(id: string): AgentTask {
    const task = this.tasks.get(id);
    if (!task) throw new Error(`Unknown task "${id}". Known tasks: ${[...this.tasks.keys()].join(', ') || 'none'}.`);
    return task;
  }

  list(): AgentTask[] {
    return [...this.tasks.values()];
  }

  report(id: string, status: Exclude<TaskStatus, 'running'>, result: string): AgentTask {
    const task = this.get(id);
    task.status = status;
    task.result = result;
    task.finishedAt = new Date().toISOString();
    for (const wake of this.waiters.get(id) ?? []) wake();
    this.waiters.delete(id);
    return task;
  }

  /** Resolves when the task has been reported or after `timeoutMs`, whichever comes first. */
  wait(id: string, timeoutMs: number): Promise<AgentTask> {
    const task = this.get(id);
    if (task.status !== 'running' || timeoutMs <= 0) return Promise.resolve(task);
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        resolve(task);
      };
      const timer = setTimeout(done, timeoutMs);
      this.waiters.set(id, [...(this.waiters.get(id) ?? []), done]);
    });
  }
}

/** What one participant of a discussion reported in a round. */
export interface DiscussionTurn {
  participant: string;
  status: TaskStatus | 'timed out' | 'unreachable';
  text: string;
}

export interface DiscussionRound {
  prompt: string;
  /** The window that started the discussion; its agent takes part between the rounds. */
  host: string;
  /** The window receiving this task, and the other participants including the host (labels that also work as call_instance targets). */
  participant: string;
  others: string[];
  round: number;
  final: boolean;
  /** What has been said since this participant's last turn: the previous round and the host's latest contribution. */
  previous: DiscussionTurn[];
}

/** The task given to one participant's agent for one round of a discussion. */
export function discussionTask(d: DiscussionRound): string {
  const lines = [
    `You are taking part in a discussion between the agents of several VS Code windows, each working in its own workspace. ` +
      `You are "${d.participant}"; the other participants are ${d.others.map((o) => `"${o}"`).join(', ')}. ` +
      `"${d.host}" started the discussion and contributes between the rounds. This is round ${d.round}.`,
    '',
    'The assignment:',
    '',
    d.prompt,
    '',
  ];
  if (d.previous.length) {
    lines.push(d.round === 1 ? 'What has been said so far:' : 'What has been said since your last turn:', '');
    for (const t of d.previous) {
      lines.push(`### ${t.participant}${t.participant === d.participant ? ' (you)' : ''}${t.status === 'done' ? '' : ` (${t.status})`}`, t.text.trim() || '(no summary)', '');
    }
  }
  if (d.round === 1) {
    lines.push('Work on the assignment from the side of your workspace: investigate it, and make the changes that belong in your workspace when the assignment asks for changes.');
  } else {
    lines.push(
      'Build on these: answer questions addressed to you, point out conflicts, mistakes or mismatched interfaces, and make any further changes needed in your workspace. ' +
        'If you agree and have nothing to add, say so briefly.',
    );
  }
  if (d.final) lines.push('This is the last round: give your final result.');
  lines.push(
    'You may look into the other participants\' workspaces with mcpEndpoint_callInstance and their read-only tools (read_file, search_text, ...), ' +
      'but do not start agent tasks or discussions there: they are already working on the assignment.',
    'Your result summary is shared with the other participants, so make it self-contained: findings, decisions, changes (with file paths) and open questions.',
  );
  return lines.join('\n');
}

/** A discussion this window started, kept between its rounds. */
export interface Discussion {
  id: string;
  prompt: string;
  /** Ids of the participating windows (not the host). */
  participants: string[];
  /** Participants still taking part: the others did not answer in time or could not be reached. */
  active: string[];
  round: number;
  /** What the participants reported in the last round. */
  previous: DiscussionTurn[];
}

const MAX_DISCUSSIONS = 20;

export class DiscussionStore {
  private readonly discussions = new Map<string, Discussion>();

  create(prompt: string, participants: string[]): Discussion {
    const entry: Discussion = { id: randomBytes(3).toString('hex'), prompt, participants, active: [...participants], round: 0, previous: [] };
    this.discussions.set(entry.id, entry);
    for (const id of this.discussions.keys()) {
      if (this.discussions.size <= MAX_DISCUSSIONS) break;
      this.discussions.delete(id);
    }
    return entry;
  }

  get(id: string): Discussion {
    const entry = this.discussions.get(id);
    if (!entry) throw new Error(`Unknown or finished discussion "${id}". Start a new one with instances and prompt.`);
    return entry;
  }

  end(id: string): void {
    this.discussions.delete(id);
  }
}

export function taskPrompt(task: AgentTask, selfId: string): string {
  return (
    `[VSCode MCP Instance task ${task.id}${task.requester ? ` requested by ${task.requester}` : ''}]\n\n${task.task}\n\n` +
    `When you have finished, or cannot proceed, call the mcpEndpoint_reportTaskResult tool with taskId "${task.id}", ` +
    'a status (done or failed) and a summary of what you found and changed. The requester only sees that summary. ' +
    'Call it directly by that name: it is a built-in tool and does not need to be searched for or loaded first. ' +
    `Only if it is unavailable, call mcpEndpoint_callInstance with instance "${selfId}", tool "report_task_result" and the same arguments.`
  );
}
