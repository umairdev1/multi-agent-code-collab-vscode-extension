import * as vscode from "vscode";
import { DebatePanel } from "../webview/DebatePanel";
import { runDebatePhase } from "../phases/debate";

export async function explainCodeCommand(context: vscode.ExtensionContext) {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    vscode.window.showErrorMessage("No active editor");
    return;
  }

  const selection = editor.selection;
  const selectedText = editor.document.getText(selection);

  if (!selectedText) {
    vscode.window.showErrorMessage("No text selected. Select code to explain.");
    return;
  }

  const language = editor.document.languageId;
  const fileName = editor.document.fileName.split("/").pop();

  const panel = DebatePanel.createOrShow(context.extensionUri);

  const task = `Explain this ${language} code from multiple perspectives (architecture, security, performance). Be specific about what it does, potential issues, and improvements:

File: ${fileName}

\`\`\`${language}
${selectedText}
\`\`\``;

  panel.updateStatus("Agents are analyzing the code...");

  try {
    const debateResult = await runDebatePhase(task, {
      onMessage: (msg) => panel.addMessage(msg),
      onStatus: (status) => panel.updateStatus(status),
    });

    panel.showConsensus(debateResult.consensusDecision);
    panel.updateStatus("Analysis complete.");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    vscode.window.showErrorMessage(`Multi-Agent error: ${message}`);
    panel.updateStatus(`Error: ${message}`);
  }
}
