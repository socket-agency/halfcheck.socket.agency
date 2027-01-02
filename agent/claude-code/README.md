# Halfcheck for Claude Code

Two small programs run on your computer next to Claude Code. They bring the comments that your team writes on a Halfcheck task into the Claude Code session that works on that task.

| Program | What it does | When a comment arrives |
|---|---|---|
| `hook.ts` | Tells a session its own Claude Code id, so that it can record itself on the board. Delivers waiting comments. | When the session starts or resumes, with each prompt and after each turn |
| `channel.ts` | Asks the board every 15 seconds and pushes waiting comments into the session. | Within about 15 seconds, also while the session is idle |

Install the hook first. It uses a stable feature of Claude Code.

The channel uses a research preview of Claude Code, which has these limits:

- It needs a sign-in with a claude.ai account or a Console API key. On a Team or Enterprise plan an owner has to turn channels on.
- `claude` has to be started with a development flag every time, and it asks for a confirmation.
- A Claude Code update may break it. The hook keeps working then.

Without the channel, an idle session gets a comment only with your next prompt. A session that is not running gets its comments when you resume it. This is also true for a session that is marked as ended on the board: while it is still open on your computer it gets its comments as before, and it is told to record itself as running again.

A comment is delivered at least once. It can arrive twice when the hook and the channel fetch it at the same moment, or when the board could not store that it was read. A comment that arrives while the hook already continues a turn is delivered with your next prompt, or with the next poll of the channel.

Comments of clients are never delivered. A comment reaches the session as input from the person who wrote it, and the session is told not to run a command from a comment before you confirm it.

## Before you start

Install the packages of this repository once:

```bash
bun install
```

Create an API key under "API keys" in the agency sidebar, and connect Claude Code to the Halfcheck MCP server, as the [main README](../../README.md#mcp-integration) describes. Use the key of the person who starts the sessions: only that person, an owner or a manager can mark the comments of a session as read. With the key of anyone else the programs deliver nothing, and they say so when the session starts and when it calls `listen`.

Put the key into the secrets file of your shell:

```bash
export HALFCHECK_API_KEY="<your API key>"
```

Never put the key into a project's `.env`. Anyone who can change a repository can change that file, and could then decide whose comments reach your session. Both programs refuse to use a key while a file in their working directory whose name starts with `.env` defines `HALFCHECK_API_KEY` or cannot be read.

Without a key, the hook asks the board nothing and only tells a session its id.

The programs use the board at `https://halfcheck.socket.agency`. For another board, add `"--url", "https://your-domain.com"` at the end of each `args` list below. The address has to start with `https://`, except for `localhost`.

## Install the hook

Add these entries to `~/.claude/settings.json`. If the file has a `hooks` object already, add the entries to it. Replace `<path to this repository>` with the absolute path.

```json
{
  "hooks": {
    "SessionStart": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "bun",
            "args": ["--no-env-file", "--cwd=<path to this repository>/agent/claude-code", "hook.ts"],
            "timeout": 10
          }
        ]
      }
    ],
    "UserPromptSubmit": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "bun",
            "args": ["--no-env-file", "--cwd=<path to this repository>/agent/claude-code", "hook.ts"],
            "timeout": 10
          }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "bun",
            "args": ["--no-env-file", "--cwd=<path to this repository>/agent/claude-code", "hook.ts"],
            "timeout": 10
          }
        ]
      }
    ]
  }
}
```

Keep `--no-env-file` and `--cwd`. Without them, Bun reads the env files and the `bunfig.toml` of the project that you work in, and a `bunfig.toml` can run code of that project.

The hook waits up to 3 seconds for the board. If the board does not answer, the session goes on without the comments, and they stay on the board.

## Install the channel

Register the channel for all your projects:

```bash
claude mcp add-json --scope user halfcheck-channel '{"command":"bun","args":["--no-env-file","--cwd=<path to this repository>/agent/claude-code","channel.ts"],"env":{"HALFCHECK_CHANNEL":"${HALFCHECK_CHANNEL:-off}","HALFCHECK_API_KEY":"${HALFCHECK_API_KEY}"}}'
```

This is the same entry as a block in an MCP configuration file. It holds the name of the variable, not the key:

```json
{
  "mcpServers": {
    "halfcheck-channel": {
      "command": "bun",
      "args": ["--no-env-file", "--cwd=<path to this repository>/agent/claude-code", "channel.ts"],
      "env": {
        "HALFCHECK_CHANNEL": "${HALFCHECK_CHANNEL:-off}",
        "HALFCHECK_API_KEY": "${HALFCHECK_API_KEY}"
      }
    }
  }
}
```

Start Claude Code with the channel:

```bash
HALFCHECK_CHANNEL=on claude --dangerously-load-development-channels server:halfcheck-channel
```

Or add an alias to your shell profile:

```bash
alias claude-halfcheck='HALFCHECK_CHANNEL=on claude --dangerously-load-development-channels server:halfcheck-channel'
```

Set `HALFCHECK_CHANNEL=on` only together with the flag. Without the flag, Claude Code drops pushed comments and reports no error, and the board would show them as read. The same happens when your organization blocks channels. In a session without the variable, the channel refuses to listen and the hook delivers the comments.

## Use it

1. Ask the session to take a task from Halfcheck. It calls `start_session` with its id, sets the session on the task and reads the comments that are already there. Only later comments are delivered.
2. With the channel, the session calls `listen` with the id that `start_session` returned. It has to do this again after a resume. If it does not, ask it to.
3. Write a comment on the task in Halfcheck. Under the comment you see whether the session has read it.

If nothing arrives through the channel, run `/mcp` in the session and look at the status of `halfcheck-channel`. If it is connected, check the notice below the startup banner: it has to name `server:halfcheck-channel`.
