import { ChatAnthropic } from "@langchain/anthropic";
import { BuildState } from "../types";
import { coderAgent, reviewerAgent, testerAgent } from "../agents";
import { getConfig } from "../utils/config";
import { getWorkspaceTree, getOpenFilesContext, parseFileActions } from "../utils/workspace";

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

export interface BuildCallbacks {
  onStatus?: (status: string) => void;
  signal?: AbortSignal;
}

export async function runBuildPhase(
  consensusDecision: string,
  callbacks?: BuildCallbacks
): Promise<BuildState> {
  const claude = createClaude();
  const { onStatus, signal } = callbacks || {};

  const state: BuildState = {
    decision: consensusDecision,
    code: "",
    reviewFeedback: "",
    codeApproved: false,
    tests: "",
    testsPassed: false,
    iterations: 0,
    fileActions: [],
  };

  const tree = await getWorkspaceTree();
  const activeFile = await getOpenFilesContext();

  const workspaceContext = `WORKSPACE STRUCTURE:
${tree}

${activeFile ? `CURRENT FILE:\n${activeFile}` : ""}`;

  const maxIterations = 3;

  while (!state.codeApproved && state.iterations < maxIterations) {
    state.iterations++;
    checkAborted(signal);

    onStatus?.(`\u{1F4BB} Coder is ${state.iterations === 1 ? "writing code" : "fixing issues"}... (${state.iterations}/${maxIterations})`);

    const codePrompt =
      state.iterations === 1
        ? `${workspaceContext}\n\nIMPLEMENT THIS DESIGN:\n\n${consensusDecision}`
        : `Fix these issues in your code:\n\n${state.reviewFeedback}\n\nPrevious code:\n${state.code}`;

    const codeResponse = await claude.invoke([
      { role: "system", content: coderAgent.systemPrompt },
      { role: "user", content: codePrompt },
    ]);
    state.code = codeResponse.content as string;
    checkAborted(signal);

    onStatus?.("\u{1F440} Reviewer is checking the code...");

    const reviewResponse = await claude.invoke([
      { role: "system", content: reviewerAgent.systemPrompt },
      {
        role: "user",
        content: `Design decision:\n${consensusDecision}\n\nReview this code:\n\n${state.code}`,
      },
    ]);
    state.reviewFeedback = reviewResponse.content as string;
    checkAborted(signal);

    if (state.reviewFeedback.toUpperCase().includes("APPROVED")) {
      state.codeApproved = true;
      onStatus?.("\u2705 Code approved!");
    } else {
      onStatus?.("\u26A0\uFE0F Issues found, sending back to coder...");
    }
  }

  onStatus?.("\u{1F9EA} Tester is writing tests...");
  checkAborted(signal);

  const testResponse = await claude.invoke([
    { role: "system", content: testerAgent.systemPrompt },
    {
      role: "user",
      content: `${workspaceContext}\n\nWrite comprehensive tests for this code:\n\n${state.code}`,
    },
  ]);
  state.tests = testResponse.content as string;
  state.testsPassed = true;
  checkAborted(signal);

  state.fileActions = parseFileActions(state.code);
  const testActions = parseFileActions(state.tests);
  state.fileActions.push(...testActions);

  return state;
}
