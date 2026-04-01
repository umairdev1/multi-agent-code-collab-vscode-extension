import * as vscode from "vscode";

export function getConfig() {
  const config = vscode.workspace.getConfiguration("multiagent");

  const apiKey = config.get<string>("anthropicApiKey");
  if (!apiKey) {
    vscode.window
      .showErrorMessage(
        "Anthropic API key not configured",
        "Open Settings"
      )
      .then((action) => {
        if (action === "Open Settings") {
          vscode.commands.executeCommand(
            "workbench.action.openSettings",
            "multiagent.anthropicApiKey"
          );
        }
      });
    throw new Error("API key not configured");
  }

  return {
    apiKey,
    model: config.get<string>("model") || "claude-sonnet-4-20250514",
    maxDebateRounds: config.get<number>("maxDebateRounds") || 5,
  };
}
