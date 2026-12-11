// Shapes of the export_json payload (see docs/data-model.md).

export type ProjectStatus = "active" | "planned" | "paused" | "maintained" | "live" | "archived"
export type IdeaStatus = "new" | "testing" | "in_progress" | "implemented" | "discarded"
export type TaskStatus = "open" | "in_progress" | "review" | "waiting_limit" | "error" | "done" | "discarded"
export type Assignee = "user" | "cowork" | "code"
export type TaskMode = "plan" | "build" | "build-now"

export interface Project {
  id: string
  name: string
  area?: string | null
  status: ProjectStatus
  prio?: number | null
  summary?: string | null
  next_step?: string | null
  last_activity?: string | null
  paths?: string | null
  tags?: string | null
  created?: string | null
  updated?: string | null
}

export interface Idea {
  id: string
  title: string
  pitch?: string | null
  area?: string | null
  project?: string | null
  status: IdeaStatus
  gain?: number | null
  effort?: number | null
  cost?: number | null
  fit?: number | null
  verdict?: string | null
  created?: string | null
  updated?: string | null
}

export interface Learning {
  id: string
  kind?: string | null
  text: string
  source?: string | null
  status?: string | null
  created?: string | null
  updated?: string | null
}

export interface Task {
  id: string
  title: string
  project?: string | null
  due?: string | null
  status: TaskStatus
  note?: string | null
  assignee?: Assignee | null
  location?: string | null
  mode?: TaskMode | null
  done?: string | null
  result?: string | null
  branch?: string | null
  not_before?: string | null
  attempts?: number | null
  created?: string | null
  updated?: string | null
}

export interface LogEntry {
  n: number
  ref: string
  date: string
  text: string
  source?: string | null
}

export interface Link {
  a: string
  b: string
  kind?: string | null
  note?: string | null
}

export interface AreaConfig {
  id: string
  label?: string
  color?: string
}

export interface Config {
  areas?: AreaConfig[]
  user?: { name?: string; about?: string }
  language?: string
}

export interface Memory {
  projects: Project[]
  ideas: Idea[]
  learnings: Learning[]
  tasks: Task[]
  log: LogEntry[]
  links: Link[]
  config?: Config
}

/** Fills in missing lists so the views never have to guard against undefined. */
export function normalizeMemory(raw: Partial<Memory>): Memory {
  return {
    projects: raw.projects ?? [],
    ideas: raw.ideas ?? [],
    learnings: raw.learnings ?? [],
    tasks: raw.tasks ?? [],
    log: raw.log ?? [],
    links: raw.links ?? [],
    config: raw.config,
  }
}
