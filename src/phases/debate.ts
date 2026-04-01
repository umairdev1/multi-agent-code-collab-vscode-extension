import { ChatAnthropic } from "@langchain/anthropic";
import { DebateState, Message, AgentConfig } from "../types";
import {
  architectAgent,
  securityAgent,
  performanceAgent,
} from "../agents";
import { getConfig } from "../utils/config";

const debateAgents = [architectAgent, securityAgent, performanceAgent];

function createClaude() {
  const config = getConfig();
  return new ChatAnthropic({
    modelName: config.model,
    anthropicApiKey: config.apiKey,
  });
}

function checkAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new Error("Cancelled");
  }
}

async function agentSpeak(
  claude: ChatAnthropic,
  agent: AgentConfig,
  conversation: Message[],
  task: string,
  signal?: AbortSignal
): Promise<string> {
  checkAborted(signal);

  const chatLog = conversation
    .map((m) => `${m.agent}: ${m.content}`)
    .join("\n\n");

  const response = await claude.invoke([
    { role: "system", content: agent.systemPrompt },
    {
      role: "user",
      content: `TASK TO DISCUSS:
${task}

CONVERSATION SO FAR:
${chatLog || "(You speak first \u2014 propose an initial approach)"}

Your response:`,
    },
  ]);

  checkAborted(signal);
  return response.content as string;
}

async function checkConsensusConfirmation(
  claude: ChatAnthropic,
  proposedDecision: string,
  proposerName: string,
  conversation: Message[],
  onMessage?: (message: Message) => void,
  signal?: AbortSignal
): Promise<{ confirmed: boolean; confirmations: string[] }> {
  const confirmations: string[] = [];

  for (const agent of debateAgents) {
    if (agent.name === proposerName) continue;
    checkAborted(signal);

    const response = await claude.invoke([
      {
        role: "system",
        content: `${agent.systemPrompt}

A team member proposed consensus. You must reply with either:
- "CONFIRM" if you agree with the decision
- "REJECT: [your reason]" if you disagree`,
      },
      {
        role: "user",
        content: `Proposed consensus decision:\n${proposedDecision}`,
      },
    ]);

    checkAborted(signal);
    const reply = response.content as string;

    const message: Message = {
      agent: agent.name,
      content: reply,
      timestamp: Date.now(),
    };
    conversation.push(message);

    if (onMessage) {
      onMessage(message);
    }

    if (reply.toUpperCase().includes("CONFIRM")) {
      confirmations.push(agent.name);
    }
  }

  const confirmed = confirmations.length >= debateAgents.length - 1;
  return { confirmed, confirmations };
}

async function forceDecision(
  claude: ChatAnthropic,
  state: DebateState,
  signal?: AbortSignal
): Promise<string> {
  checkAborted(signal);

  const chatLog = state.conversation
    .map((m) => `${m.agent}: ${m.content}`)
    .join("\n\n");

  const response = await claude.invoke([
    {
      role: "system",
      content:
        "You are a tech lead. The team couldn't reach consensus. Summarize the discussion and make a final decision that balances all perspectives.",
    },
    {
      role: "user",
      content: `TASK: ${state.task}

DEBATE:
${chatLog}

Make the final decision:`,
    },
  ]);

  checkAborted(signal);
  return response.content as string;
}

export interface DebateCallbacks {
  onMessage?: (message: Message) => void;
  onStatus?: (status: string) => void;
  signal?: AbortSignal;
}

export async function runDebatePhase(
  task: string,
  callbacks?: DebateCallbacks
): Promise<DebateState> {
  const claude = createClaude();
  const config = getConfig();
  const { onMessage, onStatus, signal } = callbacks || {};

  const state: DebateState = {
    task,
    conversation: [],
    consensusReached: false,
    consensusDecision: "",
    round: 0,
  };

  const maxRounds = config.maxDebateRounds;

  for (let round = 1; round <= maxRounds; round++) {
    state.round = round;
    onStatus?.(`Debate round ${round}/${maxRounds}...`);

    for (const agent of debateAgents) {
      onStatus?.(`Round ${round} \u2014 ${agent.emoji} ${agent.name} is thinking...`);

      const response = await agentSpeak(claude, agent, state.conversation, task, signal);

      const message: Message = {
        agent: agent.name,
        content: response,
        timestamp: Date.now(),
      };

      state.conversation.push(message);
      onMessage?.(message);

      if (response.toUpperCase().includes("CONSENSUS:")) {
        const decision = response.split(/CONSENSUS:/i)[1].trim();
        onStatus?.(`${agent.name} proposed consensus \u2014 checking with others...`);

        const { confirmed } = await checkConsensusConfirmation(
          claude,
          decision,
          agent.name,
          state.conversation,
          onMessage,
          signal
        );

        if (confirmed) {
          state.consensusReached = true;
          state.consensusDecision = decision;
          return state;
        }
        onStatus?.("Consensus rejected \u2014 continuing debate...");
      }
    }
  }

  onStatus?.("Max rounds reached \u2014 forcing decision...");
  state.consensusDecision = await forceDecision(claude, state, signal);
  state.consensusReached = true;

  return state;
}
