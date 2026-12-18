/*
 * The Claude mark, shown only to say which AI the chat is connected to (src/agentMarks.tsx, from Simple Icons, CC0);
 * Claude and its mark belong to Anthropic.
 */
import { createContext, useContext } from 'react';
import { MessageSquare } from 'lucide-react';
import { AgentMark } from './agentMarks.tsx';

/** Whether an AI is connected right now (Claude, through Claude Code on this computer). */
export const AiConnected = createContext(false);

export function ClaudeMark({ size = 14 }: { size?: number }) {
  return <AgentMark agent="claude" size={size} label className="claude-mark" />;
}

/** The chat's icon: the mark of the AI that is connected, or a plain chat bubble when none is. */
export function ChatIcon({ size = 14, className }: { size?: number; className?: string }) {
  return useContext(AiConnected) ? <span className={className}><ClaudeMark size={size} /></span> : <MessageSquare size={size} className={className} />;
}
