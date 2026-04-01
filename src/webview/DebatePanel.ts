import * as vscode from "vscode";
import { Message } from "../types";

export class DebatePanel {
  public static currentPanel: DebatePanel | undefined;
  private readonly _panel: vscode.WebviewPanel;
  private _messages: Message[] = [];

  private constructor(panel: vscode.WebviewPanel) {
    this._panel = panel;
    this._panel.webview.html = this._getHtmlForWebview();

    this._panel.onDidDispose(() => {
      DebatePanel.currentPanel = undefined;
    });
  }

  public static createOrShow(extensionUri: vscode.Uri): DebatePanel {
    const column = vscode.ViewColumn.Beside;

    if (DebatePanel.currentPanel) {
      DebatePanel.currentPanel._panel.reveal(column);
      DebatePanel.currentPanel._messages = [];
      DebatePanel.currentPanel._updateContent();
      return DebatePanel.currentPanel;
    }

    const panel = vscode.window.createWebviewPanel(
      "multiAgentDebate",
      "Multi-Agent Debate",
      column,
      { enableScripts: true }
    );

    DebatePanel.currentPanel = new DebatePanel(panel);
    return DebatePanel.currentPanel;
  }

  public addMessage(message: Message) {
    this._messages.push(message);
    this._updateContent();
  }

  public updateStatus(status: string) {
    this._panel.webview.postMessage({ type: "status", status });
  }

  public showConsensus(decision: string) {
    this._panel.webview.postMessage({ type: "consensus", decision });
  }

  public showFinalCode(code: string, tests: string) {
    this._panel.webview.postMessage({ type: "finalCode", code, tests });
  }

  public reset() {
    this._messages = [];
    this._panel.webview.postMessage({ type: "reset" });
  }

  private _updateContent() {
    this._panel.webview.postMessage({
      type: "messages",
      messages: this._messages,
    });
  }

  private _getHtmlForWebview(): string {
    return /*html*/ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Multi-Agent Debate</title>
  <style>
    :root {
      --bg: var(--vscode-editor-background, #1e1e1e);
      --text: var(--vscode-editor-foreground, #d4d4d4);
      --border: var(--vscode-panel-border, #3c3c3c);
      --architect: #4fc3f7;
      --security: #ff8a65;
      --performance: #aed581;
      --coder: #ce93d8;
      --reviewer: #ffcc80;
      --tester: #80deea;
      --consensus-bg: #2d4a3e;
    }
    body {
      font-family: var(--vscode-font-family, 'Segoe UI', sans-serif);
      font-size: var(--vscode-font-size, 13px);
      background: var(--bg);
      color: var(--text);
      padding: 16px;
      margin: 0;
    }
    .status {
      padding: 8px 12px;
      background: var(--vscode-badge-background, #2d2d2d);
      color: var(--vscode-badge-foreground, #d4d4d4);
      border-radius: 4px;
      margin-bottom: 16px;
      font-size: 13px;
    }
    .message {
      padding: 12px;
      margin-bottom: 12px;
      border-radius: 6px;
      border-left: 3px solid;
      background: var(--vscode-editorWidget-background, #252526);
    }
    .message.architect { border-color: var(--architect); }
    .message.security { border-color: var(--security); }
    .message.performance { border-color: var(--performance); }
    .message.coder { border-color: var(--coder); }
    .message.reviewer { border-color: var(--reviewer); }
    .message.tester { border-color: var(--tester); }
    .message .agent {
      font-weight: 600;
      margin-bottom: 6px;
    }
    .message.architect .agent { color: var(--architect); }
    .message.security .agent { color: var(--security); }
    .message.performance .agent { color: var(--performance); }
    .message.coder .agent { color: var(--coder); }
    .message.reviewer .agent { color: var(--reviewer); }
    .message.tester .agent { color: var(--tester); }
    .message .content {
      font-size: 13px;
      line-height: 1.5;
      white-space: pre-wrap;
    }
    .consensus {
      background: var(--consensus-bg);
      border: 1px solid #4caf50;
      padding: 16px;
      border-radius: 6px;
      margin: 16px 0;
    }
    .consensus h3 {
      color: #81c784;
      margin: 0 0 8px 0;
    }
    .code-block {
      background: var(--vscode-textCodeBlock-background, #1a1a1a);
      padding: 12px;
      border-radius: 4px;
      overflow-x: auto;
      font-family: var(--vscode-editor-font-family, 'Fira Code', monospace);
      font-size: 12px;
      margin-top: 16px;
      white-space: pre-wrap;
    }
    h2 {
      color: var(--vscode-textLink-foreground, #9cdcfe);
      font-size: 14px;
      margin: 24px 0 12px 0;
      text-transform: uppercase;
      letter-spacing: 1px;
    }
    #messages {
      max-height: calc(100vh - 120px);
      overflow-y: auto;
    }
  </style>
</head>
<body>
  <div id="status" class="status">Initializing agents...</div>
  <div id="messages"></div>
  <div id="consensus" style="display: none;"></div>
  <div id="finalCode" style="display: none;"></div>

  <script>
    const vscode = acquireVsCodeApi();
    const messagesEl = document.getElementById('messages');
    const statusEl = document.getElementById('status');
    const consensusEl = document.getElementById('consensus');
    const finalCodeEl = document.getElementById('finalCode');

    const emojis = {
      'Architect': '\u{1F3D7}\u{FE0F}',
      'Security': '\u{1F512}',
      'Performance': '\u26A1',
      'Coder': '\u{1F4BB}',
      'Reviewer': '\u{1F440}',
      'Tester': '\u{1F9EA}'
    };

    window.addEventListener('message', event => {
      const data = event.data;

      if (data.type === 'reset') {
        messagesEl.innerHTML = '';
        consensusEl.style.display = 'none';
        finalCodeEl.style.display = 'none';
        statusEl.textContent = 'Initializing agents...';
      }

      if (data.type === 'messages') {
        messagesEl.innerHTML = data.messages.map(m => {
          const agentClass = m.agent.toLowerCase();
          const emoji = emojis[m.agent] || '\u{1F916}';
          return '<div class="message ' + agentClass + '">'
            + '<div class="agent">' + emoji + ' ' + escapeHtml(m.agent) + '</div>'
            + '<div class="content">' + escapeHtml(m.content) + '</div>'
            + '</div>';
        }).join('');
        messagesEl.scrollTop = messagesEl.scrollHeight;
      }

      if (data.type === 'status') {
        statusEl.textContent = data.status;
      }

      if (data.type === 'consensus') {
        consensusEl.style.display = 'block';
        consensusEl.innerHTML = '<div class="consensus">'
          + '<h3>\u2705 Consensus Reached</h3>'
          + '<div>' + escapeHtml(data.decision) + '</div>'
          + '</div>';
      }

      if (data.type === 'finalCode') {
        finalCodeEl.style.display = 'block';
        finalCodeEl.innerHTML = '<h2>Implementation</h2>'
          + '<div class="code-block">' + escapeHtml(data.code) + '</div>'
          + '<h2>Tests</h2>'
          + '<div class="code-block">' + escapeHtml(data.tests) + '</div>';
      }
    });

    function escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }
  </script>
</body>
</html>`;
  }
}
