import * as vscode from "vscode";
import * as path from "path";
import { FileAction } from "../types";

export function getWorkspaceRoot(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

export async function readWorkspaceFile(filePath: string): Promise<string | null> {
  try {
    const root = getWorkspaceRoot();
    if (!root) return null;

    const fullPath = path.isAbsolute(filePath)
      ? filePath
      : path.join(root, filePath);

    const uri = vscode.Uri.file(fullPath);
    const bytes = await vscode.workspace.fs.readFile(uri);
    return Buffer.from(bytes).toString("utf-8");
  } catch {
    return null;
  }
}

export async function getWorkspaceTree(maxDepth = 3): Promise<string> {
  const root = getWorkspaceRoot();
  if (!root) return "(no workspace open)";

  const lines: string[] = [];

  async function walk(dir: string, depth: number, prefix: string) {
    if (depth > maxDepth) return;

    const uri = vscode.Uri.file(dir);
    const entries = await vscode.workspace.fs.readDirectory(uri);

    const filtered = entries.filter(
      ([name]) =>
        !name.startsWith(".") &&
        name !== "node_modules" &&
        name !== "dist" &&
        name !== "__pycache__"
    );

    filtered.sort(([, aType], [, bType]) => {
      if (aType === bType) return 0;
      return aType === vscode.FileType.Directory ? -1 : 1;
    });

    for (let i = 0; i < filtered.length; i++) {
      const [name, type] = filtered[i];
      const isLast = i === filtered.length - 1;
      const connector = isLast ? "\u2514\u2500\u2500 " : "\u251C\u2500\u2500 ";
      const childPrefix = isLast ? "    " : "\u2502   ";

      if (type === vscode.FileType.Directory) {
        lines.push(`${prefix}${connector}${name}/`);
        await walk(path.join(dir, name), depth + 1, prefix + childPrefix);
      } else {
        lines.push(`${prefix}${connector}${name}`);
      }
    }
  }

  const rootName = path.basename(root);
  lines.push(`${rootName}/`);
  await walk(root, 1, "");

  return lines.join("\n");
}

export async function getOpenFilesContext(): Promise<string> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return "";

  const doc = editor.document;
  const content = doc.getText();
  const lang = doc.languageId;
  const name = path.basename(doc.fileName);

  if (content.length > 10000) {
    return `Active file: ${name} (${lang}, ${content.length} chars - showing first 200 lines)\n\`\`\`${lang}\n${content.split("\n").slice(0, 200).join("\n")}\n\`\`\``;
  }

  return `Active file: ${name} (${lang})\n\`\`\`${lang}\n${content}\n\`\`\``;
}

export async function applyFileActions(
  actions: FileAction[]
): Promise<{ applied: string[]; errors: string[] }> {
  const root = getWorkspaceRoot();
  if (!root) {
    return { applied: [], errors: ["No workspace folder open"] };
  }

  const applied: string[] = [];
  const errors: string[] = [];

  for (const action of actions) {
    try {
      const fullPath = path.isAbsolute(action.filePath)
        ? action.filePath
        : path.join(root, action.filePath);
      const uri = vscode.Uri.file(fullPath);

      if (action.action === "create" || action.action === "edit") {
        // Ensure parent directory exists
        const dir = path.dirname(fullPath);
        await vscode.workspace.fs.createDirectory(vscode.Uri.file(dir));

        // Write file
        const content = Buffer.from(action.content, "utf-8");
        await vscode.workspace.fs.writeFile(uri, content);
        applied.push(`${action.action}: ${action.filePath}`);

        // Open the file in editor
        const doc = await vscode.workspace.openTextDocument(uri);
        await vscode.window.showTextDocument(doc, { preview: false });
      } else if (action.action === "delete") {
        await vscode.workspace.fs.delete(uri);
        applied.push(`delete: ${action.filePath}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${action.filePath}: ${msg}`);
    }
  }

  return { applied, errors };
}

export function parseFileActions(rawOutput: string): FileAction[] {
  const actions: FileAction[] = [];

  // Match pattern: FILE: path/to/file.ts (create|edit)
  // followed by ```lang ... ```
  const fileBlockRegex =
    /FILE:\s*([^\n(]+?)\s*\((create|edit|delete)\)\s*\n```[\w]*\n([\s\S]*?)```/gi;

  let match;
  while ((match = fileBlockRegex.exec(rawOutput)) !== null) {
    actions.push({
      filePath: match[1].trim(),
      action: match[2].toLowerCase() as FileAction["action"],
      content: match[3],
    });
  }

  // Fallback: if no FILE: markers found, try to extract single code block
  if (actions.length === 0) {
    const singleBlock = /```[\w]*\n([\s\S]*?)```/.exec(rawOutput);
    if (singleBlock) {
      actions.push({
        filePath: "output.ts",
        action: "create",
        content: singleBlock[1],
      });
    }
  }

  return actions;
}
