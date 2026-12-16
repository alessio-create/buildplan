// What Buildplan keeps: workspaces, their boards, and the cards on them (docs/plan.md, "Data shape").
// Types only for now: storage comes in phase 2, the Kanban in phase 3.

export type Id = string;

export interface Workspace {
  id: Id;
  name: string;               // the client, or "Alexissolutions"
  color: string;
  rate: number;               // € per hour, e.g. 55
  payments: number[];         // shares of the total, e.g. [30, 40, 30]
  boards: Board[];
}

export interface Board {
  id: Id;
  name: string;               // "Cliente · App prenotazioni"
  columns: Column[];          // order = position
  labels: Label[];
  cards: Card[];
  views: View[];              // at least one Kanban view
  start?: string;             // YYYY-MM-DD, for the Gantt and due dates
  holidays?: string[];
}

export interface Column { id: Id; name: string; color: string }
export interface Label { id: Id; name: string; color: string; group: 'priority' | 'type' | 'other' }

export interface Card {
  id: Id;
  columnId: Id;
  order: number;              // position inside the column
  title: string;
  description: string;        // markdown
  labelIds: Id[];
  due?: string;               // YYYY-MM-DD
  hours?: number;             // billable; undefined = not billed (client's own task)
  days?: number;              // calendar working days
  dependsOn: Id[];
  who?: string;
  checklists: Checklist[];
  comments: Comment[];
  createdAt: string;
}

export interface Checklist { id: Id; title: string; items: ChecklistItem[] }
export interface ChecklistItem { id: Id; text: string; done: boolean; due?: string; who?: string }
export interface Comment { id: Id; author: string; text: string; at: string }

export interface View {
  id: Id;
  name: string;
  type: 'kanban' | 'list' | 'dashboard' | 'gantt';
  filter: { labelIds?: Id[]; who?: string[]; columnIds?: Id[] };
  widgets?: Widget[];         // dashboard only
}

export interface Widget {
  id: Id;
  kind: 'pie' | 'bar' | 'total' | 'progress';
  by: 'column' | 'label-priority' | 'label-type' | 'who' | 'due-week';
  measure: 'cards' | 'hours' | 'euro';
}
