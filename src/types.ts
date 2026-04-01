export interface Message {
  agent: string;
  content: string;
  timestamp: number;
}

export interface AgentConfig {
  name: string;
  emoji: string;
  systemPrompt: string;
}

export interface DebateState {
  task: string;
  conversation: Message[];
  consensusReached: boolean;
  consensusDecision: string;
  round: number;
}

export interface FileAction {
  action: "create" | "edit" | "delete";
  filePath: string;
  content: string;
}

export interface BuildState {
  decision: string;
  code: string;
  reviewFeedback: string;
  codeApproved: boolean;
  tests: string;
  testsPassed: boolean;
  iterations: number;
  fileActions: FileAction[];
}

export interface FinalOutput {
  debate: Message[];
  consensusDecision: string;
  finalCode: string;
  tests: string;
}
