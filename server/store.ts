// Where Buildplan keeps its files on this computer: ~/.buildplan (BUILDPLAN_HOME to use another folder).
// Phase 2 puts the workspaces here, one JSON file each (docs/plan.md, "Data shape").
import { homedir } from 'node:os';
import { join } from 'node:path';

export const DIR = process.env.BUILDPLAN_HOME ?? join(homedir(), '.buildplan');
