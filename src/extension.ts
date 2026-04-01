import * as vscode from "vscode";
import { reviewCodeCommand } from "./commands/reviewCode";
import { explainCodeCommand } from "./commands/explainCode";
import { SidebarProvider } from "./webview/SidebarProvider";
import { DebatePanel } from "./webview/DebatePanel";
import { runDebatePhase } from "./phases/debate";
import { runBuildPhase } from "./phases/build";
import { applyFileActions } from "./utils/workspace";

let currentAbort: AbortController | null = null;

async function promptForApiKey(): Promise<boolean> {
  const config = vscode.workspace.getConfiguration("multiagent");
  const existingKey = config.get<string>("anthropicApiKey");

  if (existingKey) return true;

  const action = await vscode.window.showWarningMessage(
    "Multi-Agent Code requires an Anthropic API key to work.",
    "Enter API Key",
    "Later"
  );

  if (action !== "Enter API Key") return false;

  const apiKey = await vscode.window.showInputBox({
    prompt: "Enter your Anthropic API key",
    placeHolder: "sk-ant-...",
    password: true,
    ignoreFocusOut: true,
    validateInput: (value) => {
      if (!value || !value.startsWith("sk-ant-")) {
        return "API key should start with sk-ant-";
      }
      return null;
    },
  });

  if (!apiKey) return false;

  await config.update("anthropicApiKey", apiKey, vscode.ConfigurationTarget.Global);
  vscode.window.showInformationMessage("Anthropic API key saved. You're all set!");
  return true;
}

function cancelCurrentRun() {
  if (currentAbort) {
    currentAbort.abort();
    currentAbort = null;
  }
}

async function runBuildFromSidebar(
  task: string,
  sidebar: SidebarProvider
) {
  cancelCurrentRun();

  const abort = new AbortController();
  currentAbort = abort;

  sidebar.setRunning(true);

  try {
    // Phase 1: Debate
    sidebar.updateStatus("Starting debate phase...");

    const debateResult = await runDebatePhase(task, {
      onMessage: (msg) => sidebar.addMessage(msg),
      onStatus: (status) => sidebar.updateStatus(status),
      signal: abort.signal,
    });

    sidebar.showConsensus(debateResult.consensusDecision);

    // Phase 2: Build
    sidebar.updateStatus("Building implementation...");

    const buildResult = await runBuildPhase(debateResult.consensusDecision, {
      onStatus: (status) => sidebar.updateStatus(status),
      signal: abort.signal,
    });

    sidebar.showFinalCode(buildResult.code, buildResult.tests);

    // Apply files
    if (buildResult.fileActions.length > 0) {
      const fileList = buildResult.fileActions
        .map((a) => `${a.action}: ${a.filePath}`)
        .join("\n");

      const action = await vscode.window.showInformationMessage(
        `Agents want to write ${buildResult.fileActions.length} file(s). Apply changes?`,
        { detail: fileList, modal: true },
        "Apply All",
        "Review First"
      );

      if (action === "Apply All") {
        sidebar.updateStatus("Writing files...");
        const result = await applyFileActions(buildResult.fileActions);
        if (result.applied.length > 0) {
          vscode.window.showInformationMessage(
            `Applied: ${result.applied.join(", ")}`
          );
        }
        if (result.errors.length > 0) {
          vscode.window.showErrorMessage(
            `Errors: ${result.errors.join(", ")}`
          );
        }
      } else if (action === "Review First") {
        for (const fileAction of buildResult.fileActions) {
          const doc = await vscode.workspace.openTextDocument({
            content: fileAction.content,
            language: inferLanguage(fileAction.filePath),
          });
          await vscode.window.showTextDocument(doc, { preview: false });
        }
      }
    }

    sidebar.updateStatus("Done!");
  } catch (error) {
    if (abort.signal.aborted) {
      sidebar.updateStatus("Stopped.");
      return;
    }
    const message = error instanceof Error ? error.message : String(error);
    vscode.window.showErrorMessage(`Multi-Agent error: ${message}`);
    sidebar.updateStatus(`Error: ${message}`);
  } finally {
    sidebar.setRunning(false);
    currentAbort = null;
  }
}

function inferLanguage(filePath: string): string {
  const ext = filePath.split(".").pop()?.toLowerCase();
  const map: Record<string, string> = {
    ts: "typescript",
    tsx: "typescriptreact",
    js: "javascript",
    jsx: "javascriptreact",
    py: "python",
    rs: "rust",
    go: "go",
    java: "java",
    css: "css",
    html: "html",
    json: "json",
    md: "markdown",
    yaml: "yaml",
    yml: "yaml",
    sql: "sql",
  };
  return map[ext || ""] || "plaintext";
}

export function activate(context: vscode.ExtensionContext) {
  console.log("Multi-Agent Code extension activated");

  promptForApiKey();

  const sidebar = new SidebarProvider(context.extensionUri);

  // Sidebar input → run build
  sidebar.onSubmit((text) => {
    runBuildFromSidebar(text, sidebar);
  });

  // Stop button
  sidebar.onStop(() => {
    cancelCurrentRun();
    sidebar.setRunning(false);
    sidebar.updateStatus("Stopped by user.");
  });

  // Quick actions from sidebar
  sidebar.onAction((action) => {
    if (action === "review") {
      reviewCodeCommand(context);
    } else if (action === "explain") {
      explainCodeCommand(context);
    }
  });

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      SidebarProvider.viewType,
      sidebar
    )
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("multiagent.review", () =>
      reviewCodeCommand(context)
    )
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("multiagent.build", () => {
      // Focus the sidebar and let user type there
      vscode.commands.executeCommand("multiagent.sidebar.focus");
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("multiagent.explain", () =>
      explainCodeCommand(context)
    )
  );
}

export function deactivate() {
  cancelCurrentRun();
}
