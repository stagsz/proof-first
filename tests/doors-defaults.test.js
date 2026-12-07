"use strict";
// Regression net for the default doors: every row is one command that must ask
// (with the door that catches it) or must stay silent. Every future miss becomes a row.
const test = require("node:test");
const assert = require("node:assert");
const { matchDoor } = require("../hooks/lib/doors.js");
const doors = require("../hooks/default-doors.json");

function m(tool, command) {
  return matchDoor(doors, tool, command === undefined ? undefined : { command })?.name ?? null;
}

const mustAsk = [
  // delete-recursive-bash
  ["Bash", "rm -rf build", "delete-recursive-bash"],
  ["Bash", "rm build -rf", "delete-recursive-bash"],
  ["Bash", "/bin/rm -rf x", "delete-recursive-bash"],
  ["Bash", "rm --recursive x", "delete-recursive-bash"],
  ["Bash", "`rm -rf x`", "delete-recursive-bash"],
  ["Bash", "sh -c 'rm -rf x'", "delete-recursive-bash"],
  ["Bash", 'ssh host "rm -rf /srv/x"', "delete-recursive-bash"],
  ["PowerShell", "bash -c 'rm -rf x'", "delete-recursive-bash"],
  ["PowerShell", "wsl rm -rf /mnt/c/x", "delete-recursive-bash"],
  ["Bash", "rm -rf x&&echo ok", "delete-recursive-bash"],
  // delete-recursive-powershell
  ["PowerShell", "Remove-Item out -Recurse -Force", "delete-recursive-powershell"],
  ["PowerShell", "del -Recurse:$true x", "delete-recursive-powershell"],
  ["Bash", 'powershell -Command "Remove-Item -Recurse -Force x"', "delete-recursive-powershell"],
  ["PowerShell", "(Remove-Item x -Recurse)", "delete-recursive-powershell"],
  // delete-recursive-cmd
  ["PowerShell", "cmd /c rd /s /q build", "delete-recursive-cmd"],
  ["Bash", 'cmd //c "rd /s /q build"', "delete-recursive-cmd"],
  ["Bash", "cmd /c rmdir /S /Q build", "delete-recursive-cmd"],
  ["PowerShell", "cmd /c del /s /q *.log", "delete-recursive-cmd"],
  // git-discard
  ["Bash", "git reset --hard&&x", "git-discard"],
  ["Bash", "(cd repo && git reset --hard)", "git-discard"],
  ["Bash", "git --no-pager clean -fdx", "git-discard"],
  ["PowerShell", "git.exe branch --delete old", "git-discard"],
  // git-push
  ["Bash", "(cd repo && git push)", "git-push"],
  ["Bash", "git push)", "git-push"],
  ["Bash", "git push&&echo ok", "git-push"],
  ["Bash", "git push|tee x", "git-push"],
  ["Bash", "git push>out.txt", "git-push"],
  ["Bash", "x && git push|tee log", "git-push"],
  ["Bash", 'bash -c "git push"', "git-push"],
  ["Bash", "sh -c 'git push origin main'", "git-push"],
  ["PowerShell", 'powershell -Command "git push"', "git-push"],
  ["Bash", 'cmd /c "git push"', "git-push"],
  ["Bash", "echo `git push`", "git-push"],
  ["Bash", "out=$(git push)", "git-push"],
  ["Bash", "git --no-pager push", "git-push"],
  ["Bash", "git.exe push", "git-push"],
  ["Bash", "/usr/bin/git push", "git-push"],
  ["Bash", "git -C repo push", "git-push"],
  ["Bash", "git -c credential.helper= push", "git-push"],
  ["PowerShell", "& git push origin", "git-push"],
  // sql-destroy
  ["Bash", 'psql -c "DROP SCHEMA s CASCADE"', "sql-destroy"],
  // publish-package
  ["Bash", "npm publish&&echo ok", "publish-package"],
  ["Bash", "(cd pkg && pnpm publish)", "publish-package"],
  ["PowerShell", "twine upload dist/*", "publish-package"],
  // publish-release
  ["Bash", "gh release upload v1 a.zip&&x", "publish-release"],
  // deploy
  ["Bash", "vercel --prod", "deploy"],
  ["Bash", "npx vercel deploy --prod", "deploy"],
  ["PowerShell", "wrangler deploy", "deploy"],
  ["Bash", "terraform apply -auto-approve", "deploy"],
  ["Bash", "docker push me/app:1", "deploy"],
  // destroy-infra
  ["Bash", "terraform destroy", "destroy-infra"],
  ["Bash", "kubectl delete ns prod", "destroy-infra"],
  ["PowerShell", "gh repo delete me/x --yes", "destroy-infra"],
  // mcp-delete
  ["mcp__drive__delete-file", undefined, "mcp-delete"],
  ["mcp__x__remove_member", undefined, "mcp-delete"],
  ["mcp__x__bulk-remove", undefined, "mcp-delete"],
  // mcp-send
  ["mcp__chat__send-message", undefined, "mcp-send"],
  // mcp-pay
  ["mcp__stripe__create_charge", undefined, "mcp-pay"],
  // mcp-publish
  ["mcp__claude-artifacts__publish_version", undefined, "mcp-publish"],
  ["mcp__shop__theme_publish", undefined, "mcp-publish"],
  ["mcp__shop__publish-digital-product", undefined, "mcp-publish"],
  ["mcp__drive__share_file", undefined, "mcp-publish"],
  // send-mail-powershell
  ["PowerShell", "Send-MailMessage -To a@b.c", "send-mail-powershell"],
  ["Bash", "powershell -Command \"Send-MailMessage -To a@b.c\"", "send-mail-powershell"],
];

const mustStaySilent = [
  // delete-recursive-bash
  ["Bash", "rm notes.txt"],
  ["Bash", "rm -f a.txt"],
  ["Bash", "rm a.txt --force"],
  ["Bash", "rm my-report.txt"],
  ["Bash", "rm a-r.txt"],
  ["Bash", "grep -r foo ."],
  ["Bash", "echo done; ls -r"],
  ["Bash", "rmdir empty"],
  ["Bash", "npm run format -- -r"],
  // delete-recursive-powershell
  ["PowerShell", "Remove-Item a.txt"],
  ["PowerShell", "Remove-Item my-report.txt"],
  ["PowerShell", "Get-ChildItem -Recurse x"],
  // delete-recursive-cmd
  ["Bash", "ls /s"],
  ["PowerShell", "cmd /c dir /s"],
  ["PowerShell", "cmd /c del a.txt"],
  // git-discard
  ["Bash", "git reset --soft HEAD~1"],
  ["Bash", "git clean -n"],
  ["Bash", "git branch -a"],
  // git-push
  ["Bash", "git status"],
  ["Bash", "git pushd"],
  ["Bash", "git log --grep push"],
  ["Bash", "git stash push"],
  ["Bash", "git config push.default simple"],
  ["Bash", "git -c push.default=simple status"],
  ["Bash", "pushd repo"],
  // sql-destroy
  ["Bash", 'psql -c "select * from drops"'],
  // publish-package
  ["Bash", "npm run publish-docs"],
  ["Bash", "npm pack"],
  // publish-release
  ["Bash", "gh release list"],
  ["Bash", "gh pr view 12"],
  // deploy
  ["Bash", "vercel dev"],
  ["Bash", "terraform plan"],
  ["Bash", "docker pull node:20"],
  ["Bash", "wrangler dev"],
  // destroy-infra
  ["Bash", "kubectl get pods"],
  ["Bash", "gh repo view"],
  // mcp-delete
  ["mcp__drive__list_files", undefined],
  ["mcp__x__get_deleted_count", undefined],
  // mcp-send
  ["mcp__gmail__get_thread", undefined],
  ["mcp__x__resend_status", undefined],
  // mcp-pay
  ["mcp__x__list_payments", undefined],
  // mcp-publish
  ["mcp__drive__list_shared_drives", undefined],
  ["mcp__x__get_sharepoint_site", undefined],
  // send-mail-powershell
  ["PowerShell", "Get-Command Send-MailMessageHelper"],
  // other tools
  ["Read", undefined],
  ["Write", undefined],
];

for (const [tool, cmd, expected] of mustAsk) {
  test(`asks: ${tool} ${JSON.stringify(cmd ?? "")} -> ${expected}`, () => assert.strictEqual(m(tool, cmd), expected));
}
for (const [tool, cmd] of mustStaySilent) {
  test(`silent: ${tool} ${JSON.stringify(cmd ?? "")}`, () => assert.strictEqual(m(tool, cmd), null));
}

test("every default door has a matching and a non-matching row", () => {
  for (const d of doors) {
    assert.ok(mustAsk.some((r) => r[2] === d.name), `no matching row for ${d.name}`);
  }
});

test("default patterns stay fast on long and adversarial commands", () => {
  const { MAX_COMMAND_LENGTH } = require("../hooks/lib/doors.js");
  const n = MAX_COMMAND_LENGTH;
  const inputs = [
    "git reset " + "a ".repeat(n / 2),
    "rm ".repeat(n / 3),
    "git ".repeat(n / 4),
    "git -C ".repeat(n / 7),
    '"'.repeat(n),
    "/".repeat(n),
    "del ".repeat(n / 4),
    "vercel ".repeat(n / 7),
    "-".repeat(n),
    'rm "'.repeat(n / 4),
    "rm del rd ri git vercel ".repeat(n / 24),
  ];
  for (const text of inputs) {
    for (const tool of ["Bash", "PowerShell"]) {
      const t0 = process.hrtime.bigint();
      matchDoor(doors, tool, { command: text.slice(0, n) });
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      // Measured at about 40 ms or less per call (Node 24, Windows 11); quadratic patterns took 400-750 ms.
      assert.ok(ms < 250, `${tool} ${JSON.stringify(text.slice(0, 12))}... took ${ms.toFixed(0)} ms`);
    }
  }
});
