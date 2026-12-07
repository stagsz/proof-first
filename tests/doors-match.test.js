"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { matchDoor, commandText } = require("../hooks/lib/doors.js");
const doors = require("../hooks/default-doors.json");

function m(tool, command) {
  return matchDoor(doors, tool, { command })?.name ?? null;
}

const rows = [
  ["bash rm -rf asks", "Bash", "rm -rf build", "delete-recursive-bash"],
  ["rm with split flags", "Bash", "rm -r -f build", "delete-recursive-bash"],
  ["plain rm of one file is not a door", "Bash", "rm notes.txt", null],
  ["chained rm", "Bash", "cd build && rm -rf out", "delete-recursive-bash"],
  ["PowerShell Remove-Item recurse", "PowerShell", "Remove-Item out -Recurse -Force", "delete-recursive-powershell"],
  ["PowerShell lower case, flag first", "PowerShell", "remove-item -recurse out", "delete-recursive-powershell"],
  ["PowerShell alias", "PowerShell", "ri -r out", "delete-recursive-powershell"],
  ["Remove-Item without recurse is not a door", "PowerShell", "Remove-Item a.txt", null],
  ["git reset hard", "Bash", "git reset --hard HEAD~1", "git-discard"],
  ["git clean", "Bash", "git clean -fd", "git-discard"],
  ["git branch -D", "PowerShell", "git branch -D old", "git-discard"],
  ["git push", "Bash", "git add . ; git push", "git-push"],
  ["git push force is one door", "Bash", "git push --force-with-lease", "git-push"],
  ["git status is not a door", "Bash", "git status", null],
  ["SQL drop", "Bash", 'psql -c "DROP TABLE users"', "sql-destroy"],
  ["SQL truncate lower case", "Bash", "sqlite3 a.db 'truncate table t'", "sql-destroy"],
  ["npm publish", "Bash", "npm publish", "publish-package"],
  ["gh release", "PowerShell", "gh release create v1", "publish-release"],
  ["gh pr merge", "Bash", "gh pr merge 12", "publish-release"],
  ["MCP delete tool", "mcp__x__delete_file", undefined, "mcp-delete"],
  ["MCP trash tool", "mcp__gmail__trash_thread", undefined, "mcp-delete"],
  ["MCP send tool", "mcp__gmail__send_message", undefined, "mcp-send"],
  ["MCP reply tool", "mcp__gmail__reply", undefined, "mcp-send"],
  ["MCP forward tool", "mcp__gmail__forward", undefined, "mcp-send"],
  ["MCP read tool is not a door", "mcp__gmail__get_thread", undefined, null],
  ["PowerShell mail", "PowerShell", "Send-MailMessage -To a@b.c", "send-mail-powershell"],
  ["payment MCP", "mcp__stripe__create_payout", undefined, "mcp-pay"],
  ["Read tool is never a door", "Read", undefined, null],
];

for (const [name, tool, cmd, expected] of rows) {
  test(name, () => assert.strictEqual(m(tool, cmd), expected));
}

test("deny wins over ask when both match", () => {
  const custom = [
    { name: "a", group: "deleting", tool: "^Bash$", pattern: "rm", action: "ask" },
    { name: "b", group: "deleting", tool: "^Bash$", pattern: "rm", action: "deny" },
  ];
  assert.strictEqual(matchDoor(custom, "Bash", { command: "rm x" }).name, "b");
  assert.strictEqual(matchDoor(custom.slice().reverse(), "Bash", { command: "rm x" }).name, "b");
});

test("every default door asks and has an allowed group", () => {
  const groups = ["deleting", "sending", "publishing", "paying"];
  for (const d of doors) {
    assert.strictEqual(d.action, "ask", d.name);
    assert.ok(groups.includes(d.group), d.name);
  }
});

test("commandText returns only string commands", () => {
  assert.strictEqual(commandText({ command: "ls" }), "ls");
  assert.strictEqual(commandText({ command: 5 }), "");
  assert.strictEqual(commandText(undefined), "");
});
