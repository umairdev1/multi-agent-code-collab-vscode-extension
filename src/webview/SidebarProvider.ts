import * as vscode from "vscode";
import { Message } from "../types";

export class SidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = "multiagent.sidebar";
  private _view?: vscode.WebviewView;
  private _onSubmit?: (text: string) => void;
  private _onStop?: () => void;
  private _onAction?: (action: string) => void;

  constructor(private readonly _extensionUri: vscode.Uri) {}

  public onSubmit(handler: (text: string) => void) {
    this._onSubmit = handler;
  }

  public onStop(handler: () => void) {
    this._onStop = handler;
  }

  public onAction(handler: (action: string) => void) {
    this._onAction = handler;
  }

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ) {
    this._view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
    };

    webviewView.webview.html = this._getHtml();

    webviewView.webview.onDidReceiveMessage((data) => {
      switch (data.command) {
        case "submit":
          this._onSubmit?.(data.text);
          break;
        case "stop":
          this._onStop?.();
          break;
        case "review":
        case "explain":
          this._onAction?.(data.command);
          break;
        case "settings":
          vscode.commands.executeCommand(
            "workbench.action.openSettings",
            "multiagent"
          );
          break;
      }
    });
  }

  public addMessage(message: Message) {
    this._view?.webview.postMessage({ type: "addMessage", message });
  }

  public updateStatus(status: string) {
    this._view?.webview.postMessage({ type: "status", status });
  }

  public showConsensus(decision: string) {
    this._view?.webview.postMessage({ type: "consensus", decision });
  }

  public showFinalCode(code: string, tests: string) {
    this._view?.webview.postMessage({ type: "finalCode", code, tests });
  }

  public setRunning(running: boolean) {
    this._view?.webview.postMessage({ type: "running", running });
  }

  public reset() {
    this._view?.webview.postMessage({ type: "reset" });
  }

  private _getHtml(): string {
    return /*html*/ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
      color: var(--vscode-foreground);
      background: var(--vscode-sideBar-background);
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      height: 100vh;
    }

    /* --- Feed area --- */
    #feed {
      flex: 1;
      overflow-y: auto;
      padding: 12px;
    }

    .welcome {
      text-align: center;
      padding: 24px 12px;
      opacity: 0.7;
    }
    .welcome h3 {
      margin: 0 0 8px 0;
      font-size: 14px;
    }
    .welcome p {
      font-size: 12px;
      margin: 4px 0;
    }

    .quick-actions {
      display: flex;
      gap: 6px;
      justify-content: center;
      margin-top: 12px;
    }
    .quick-btn {
      padding: 4px 10px;
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
      border: none;
      border-radius: 3px;
      cursor: pointer;
      font-size: 11px;
      font-family: var(--vscode-font-family);
    }
    .quick-btn:hover {
      background: var(--vscode-button-secondaryHoverBackground);
    }

    /* --- Status bar --- */
    #statusBar {
      display: none;
      padding: 6px 12px;
      background: var(--vscode-editorWidget-background);
      border-top: 1px solid var(--vscode-panel-border);
      font-size: 12px;
      align-items: center;
      gap: 8px;
    }
    #statusBar.visible {
      display: flex;
    }

    .spinner {
      width: 14px;
      height: 14px;
      border: 2px solid var(--vscode-foreground);
      border-top-color: transparent;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
      flex-shrink: 0;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    #statusText {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      opacity: 0.8;
    }

    /* --- Messages --- */
    .user-msg {
      padding: 8px 12px;
      margin-bottom: 10px;
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border-radius: 12px 12px 4px 12px;
      font-size: 13px;
      align-self: flex-end;
      max-width: 90%;
      margin-left: auto;
    }

    .message {
      padding: 10px;
      margin-bottom: 8px;
      border-radius: 4px;
      border-left: 3px solid;
      background: var(--vscode-editorWidget-background);
      font-size: 12px;
    }
    .message.architect { border-color: #4fc3f7; }
    .message.security { border-color: #ff8a65; }
    .message.performance { border-color: #aed581; }
    .message.coder { border-color: #ce93d8; }
    .message.reviewer { border-color: #ffcc80; }
    .message.tester { border-color: #80deea; }

    .message .agent {
      font-weight: 600;
      margin-bottom: 4px;
      font-size: 12px;
    }
    .message.architect .agent { color: #4fc3f7; }
    .message.security .agent { color: #ff8a65; }
    .message.performance .agent { color: #aed581; }
    .message.coder .agent { color: #ce93d8; }
    .message.reviewer .agent { color: #ffcc80; }
    .message.tester .agent { color: #80deea; }

    .message .content {
      line-height: 1.4;
      white-space: pre-wrap;
      opacity: 0.9;
    }

    .consensus {
      background: #2d4a3e;
      border: 1px solid #4caf50;
      padding: 12px;
      border-radius: 4px;
      margin: 8px 0;
    }
    .consensus h4 {
      color: #81c784;
      margin: 0 0 6px 0;
      font-size: 12px;
    }
    .consensus .text {
      font-size: 12px;
      line-height: 1.4;
    }

    .code-block {
      background: var(--vscode-textCodeBlock-background);
      padding: 10px;
      border-radius: 4px;
      font-family: var(--vscode-editor-font-family);
      font-size: 11px;
      white-space: pre-wrap;
      overflow-x: auto;
      margin-top: 8px;
    }

    h4.section {
      color: var(--vscode-textLink-foreground);
      font-size: 11px;
      margin: 16px 0 6px 0;
      text-transform: uppercase;
      letter-spacing: 1px;
    }

    .system-msg {
      font-size: 11px;
      opacity: 0.5;
      text-align: center;
      padding: 4px;
      margin: 8px 0;
    }

    /* --- Input area --- */
    #inputArea {
      padding: 8px 12px 12px 12px;
      border-top: 1px solid var(--vscode-panel-border);
      background: var(--vscode-sideBar-background);
    }

    .input-row {
      display: flex;
      gap: 6px;
      align-items: flex-end;
    }

    #userInput {
      flex: 1;
      min-height: 36px;
      max-height: 120px;
      padding: 8px 10px;
      background: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border, transparent);
      border-radius: 6px;
      font-family: var(--vscode-font-family);
      font-size: 13px;
      resize: none;
      outline: none;
      overflow-y: auto;
    }
    #userInput:focus {
      border-color: var(--vscode-focusBorder);
    }
    #userInput::placeholder {
      color: var(--vscode-input-placeholderForeground);
    }

    #sendBtn, #stopBtn {
      width: 36px;
      height: 36px;
      border: none;
      border-radius: 6px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 16px;
      flex-shrink: 0;
    }

    #sendBtn {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
    }
    #sendBtn:hover {
      background: var(--vscode-button-hoverBackground);
    }
    #sendBtn:disabled {
      opacity: 0.4;
      cursor: default;
    }

    #stopBtn {
      background: var(--vscode-errorForeground, #f44336);
      color: white;
      display: none;
    }
    #stopBtn:hover {
      opacity: 0.8;
    }

    .footer {
      display: flex;
      justify-content: space-between;
      padding: 4px 0 0 0;
      font-size: 10px;
      opacity: 0.5;
    }
    .footer a {
      cursor: pointer;
      color: var(--vscode-textLink-foreground);
      text-decoration: none;
    }
    .footer a:hover { text-decoration: underline; }
  </style>
</head>
<body>

  <div id="feed">
    <div class="welcome" id="welcome">
      <h3>\u{1F916} Multi-Agent Code</h3>
      <p>AI agents debate and collaborate to write code.</p>
      <p>Type a task below or use a quick action:</p>
      <div class="quick-actions">
        <button class="quick-btn" onclick="send('review')">\u{1F50D} Review File</button>
        <button class="quick-btn" onclick="send('explain')">\u{1F4A1} Explain Selection</button>
      </div>
    </div>
  </div>

  <div id="statusBar">
    <div class="spinner"></div>
    <span id="statusText">Working...</span>
  </div>

  <div id="inputArea">
    <div class="input-row">
      <textarea
        id="userInput"
        rows="1"
        placeholder="Describe what to build..."
      ></textarea>
      <button id="sendBtn" title="Send">\u2191</button>
      <button id="stopBtn" title="Stop">\u25A0</button>
    </div>
    <div class="footer">
      <span>Enter to send, Shift+Enter for newline</span>
      <a onclick="send('settings')">\u2699\uFE0F Settings</a>
    </div>
  </div>

  <script>
    const vscode = acquireVsCodeApi();
    const feedEl = document.getElementById('feed');
    const welcomeEl = document.getElementById('welcome');
    const statusBar = document.getElementById('statusBar');
    const statusText = document.getElementById('statusText');
    const userInput = document.getElementById('userInput');
    const sendBtn = document.getElementById('sendBtn');
    const stopBtn = document.getElementById('stopBtn');

    let isRunning = false;

    const emojis = {
      'Architect': '\u{1F3D7}\u{FE0F}',
      'Security': '\u{1F512}',
      'Performance': '\u26A1',
      'Coder': '\u{1F4BB}',
      'Reviewer': '\u{1F440}',
      'Tester': '\u{1F9EA}'
    };

    function send(command, text) {
      vscode.postMessage({ command, text });
    }

    function submitInput() {
      const text = userInput.value.trim();
      if (!text || isRunning) return;

      // Hide welcome
      if (welcomeEl) welcomeEl.style.display = 'none';

      // Show user message
      feedEl.innerHTML += '<div class="user-msg">' + escapeHtml(text) + '</div>';
      feedEl.scrollTop = feedEl.scrollHeight;

      userInput.value = '';
      autoResize();

      send('submit', text);
    }

    function escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }

    function setRunning(running) {
      isRunning = running;
      sendBtn.style.display = running ? 'none' : 'flex';
      stopBtn.style.display = running ? 'flex' : 'none';
      sendBtn.disabled = running;
      userInput.disabled = running;
      userInput.placeholder = running ? 'Agents are working...' : 'Describe what to build...';
      if (!running) {
        statusBar.classList.remove('visible');
        userInput.focus();
      }
    }

    function autoResize() {
      userInput.style.height = 'auto';
      userInput.style.height = Math.min(userInput.scrollHeight, 120) + 'px';
    }

    // --- Input events ---
    userInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        submitInput();
      }
    });
    userInput.addEventListener('input', autoResize);
    sendBtn.addEventListener('click', submitInput);
    stopBtn.addEventListener('click', () => send('stop'));

    // --- Messages from extension ---
    window.addEventListener('message', event => {
      const data = event.data;

      if (data.type === 'running') {
        setRunning(data.running);
      }

      if (data.type === 'reset') {
        feedEl.innerHTML = '';
        if (welcomeEl) {
          feedEl.appendChild(welcomeEl);
          welcomeEl.style.display = 'block';
        }
        setRunning(false);
      }

      if (data.type === 'status') {
        statusBar.classList.add('visible');
        statusText.textContent = data.status;
      }

      if (data.type === 'addMessage') {
        if (welcomeEl) welcomeEl.style.display = 'none';
        const m = data.message;
        const agentClass = m.agent.toLowerCase();
        const emoji = emojis[m.agent] || '\u{1F916}';
        feedEl.innerHTML += '<div class="message ' + agentClass + '">'
          + '<div class="agent">' + emoji + ' ' + escapeHtml(m.agent) + '</div>'
          + '<div class="content">' + escapeHtml(m.content) + '</div>'
          + '</div>';
        feedEl.scrollTop = feedEl.scrollHeight;
      }

      if (data.type === 'consensus') {
        feedEl.innerHTML += '<div class="consensus">'
          + '<h4>\u2705 Consensus Reached</h4>'
          + '<div class="text">' + escapeHtml(data.decision) + '</div>'
          + '</div>';
        feedEl.scrollTop = feedEl.scrollHeight;
      }

      if (data.type === 'finalCode') {
        feedEl.innerHTML += '<h4 class="section">Implementation</h4>'
          + '<div class="code-block">' + escapeHtml(data.code) + '</div>'
          + '<h4 class="section">Tests</h4>'
          + '<div class="code-block">' + escapeHtml(data.tests) + '</div>';
        feedEl.scrollTop = feedEl.scrollHeight;
      }

      if (data.type === 'systemMessage') {
        feedEl.innerHTML += '<div class="system-msg">' + escapeHtml(data.text) + '</div>';
        feedEl.scrollTop = feedEl.scrollHeight;
      }
    });
  </script>
</body>
</html>`;
  }
}
