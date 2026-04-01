import * as vscode from "vscode";
import { DebatePanel } from "../webview/DebatePanel";
import { runDebatePhase } from "../phases/debate";
import { runBuildPhase } from "../phases/build";
import { applyFileActions } from "../utils/workspace";

export async function reviewCodeCommand(context: vscode.ExtensionContext) {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    vscode.window.showErrorMessage("No active editor");
    return;
  }

  const code = editor.document.getText();
  const fileName = editor.document.fileName.split("/").pop();
  const language = editor.document.languageId;

  const panel = DebatePanel.createOrShow(context.extensionUri);

  const task = `Review this ${language} code for security vulnerabilities, performance issues, and architectural improvements:

File: ${fileName}

\`\`\`${language}
${code}
\`\`\`

Provide specific, actionable feedback.`;

  panel.updateStatus("Starting debate...");

  try {
    const debateResult = await runDebatePhase(task, {
      onMessage: (msg) => panel.addMessage(msg),
      onStatus: (status) => panel.updateStatus(status),
    });

    panel.updateStatus("Debate complete. Consensus reached.");
    panel.showConsensus(debateResult.consensusDecision);

    const action = await vscode.window.showInformationMessage(
      "Agents reached consensus. Apply suggested fixes?",
      "Apply Fixes",
      "Show Diff",
      "View Only"
    );

    if (action === "Apply Fixes" || action === "Show Diff") {
      panel.updateStatus("Building fixes...");

      const buildResult = await runBuildPhase(debateResult.consensusDecision);
      panel.showFinalCode(buildResult.code, buildResult.tests);

      if (action === "Show Diff") {
        const fixedDoc = await vscode.workspace.openTextDocument({
          content: buildResult.fileActions[0]?.content || buildResult.code,
          language: language,
        });

        await vscode.commands.executeCommand(
          "vscode.diff",
          editor.document.uri,
          fixedDoc.uri,
          "Original \u2194 Multi-Agent Fixed"
        );
      } else {
        if (buildResult.fileActions.length > 0) {
          const mainAction = buildResult.fileActions.find(
            (a) => a.filePath.endsWith(fileName || "")
          ) || buildResult.fileActions[0];

          const confirm = await vscode.window.showWarningMessage(
            `Overwrite ${fileName} with agent fixes?`,
            { modal: true },
            "Yes",
            "No"
          );

          if (confirm === "Yes") {
            const edit = new vscode.WorkspaceEdit();
            const fullRange = new vscode.Range(
              editor.document.positionAt(0),
              editor.document.positionAt(editor.document.getText().length)
            );
            edit.replace(editor.document.uri, fullRange, mainAction.content);
            await vscode.workspace.applyEdit(edit);

            const remaining = buildResult.fileActions.filter(
              (a) => a !== mainAction
            );
            if (remaining.length > 0) {
              await applyFileActions(remaining);
            }

            vscode.window.showInformationMessage("Fixes applied!");
          }
        }
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    vscode.window.showErrorMessage(`Multi-Agent error: ${message}`);
    panel.updateStatus(`Error: ${message}`);
  }
}
