"""Refresh a Harness checkout before a prompt or from the command line."""

import argparse
import fcntl
import json
import os
import signal
import subprocess
import sys
import time
from contextlib import suppress
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = "refs/remotes/origin/main"
TIMEOUT = 10
GIT_ENV = dict(
    os.environ,
    GIT_OPTIONAL_LOCKS="0",
    GIT_TERMINAL_PROMPT="0",
    GIT_ASKPASS="/usr/bin/false",
    SSH_ASKPASS_REQUIRE="never",
    GCM_INTERACTIVE="never",
)


class RefreshSkipped(Exception):
    pass


def git(deadline, *args, failure=None):
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise subprocess.TimeoutExpired(args, TIMEOUT)
    with subprocess.Popen(
        ["git", "-c", "credential.interactive=false", "-c", "submodule.recurse=false", *args],
        cwd=ROOT,
        env=GIT_ENV,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
        start_new_session=True,
    ) as process:
        try:
            output, _ = process.communicate(timeout=remaining)
        except subprocess.TimeoutExpired:
            # Include transports and credential helpers in the time limit.
            with suppress(ProcessLookupError):
                os.killpg(process.pid, signal.SIGTERM)
            try:
                process.communicate(timeout=0.5)
            except subprocess.TimeoutExpired:
                with suppress(ProcessLookupError):
                    os.killpg(process.pid, signal.SIGKILL)
            raise
    # merge-base --is-ancestor uses status 1 for a negative result.
    if process.returncode and (failure or process.returncode != 1):
        raise RefreshSkipped(failure or "не удалось проверить состояние Git")
    return output.strip() if process.returncode == 0 else None


def refresh():
    deadline = time.monotonic() + TIMEOUT
    root = git(deadline, "rev-parse", "--show-toplevel", failure="репозиторий недоступен")
    if Path(root).resolve() != ROOT:
        raise RefreshSkipped("скрипт запущен вне рабочего дерева Harness")
    git_dir = git(deadline, "rev-parse", "--absolute-git-dir", failure="каталог Git недоступен")

    before = git(deadline, "rev-parse", "--verify", "HEAD", failure="HEAD недоступен")
    # Use the remote-tracking ref so the hook leaves FETCH_HEAD to sync.sh.
    git(
        deadline, "fetch", "--quiet", "--no-tags", "--no-write-fetch-head",
        "--no-recurse-submodules", "--no-auto-gc", "--refmap=", "origin",
        f"+refs/heads/main:{UPSTREAM}", failure="origin/main недоступна",
    )
    incoming = git(deadline, "rev-parse", "--verify", UPSTREAM, failure="origin/main недоступна")

    # Serialize the status check and merge across both clients for this worktree.
    lock = os.open(git_dir, os.O_RDONLY)
    try:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise RefreshSkipped("уже идёт обновление этой копии") from None
        head = git(deadline, "rev-parse", "--verify", "HEAD", failure="HEAD недоступен")
        if git(deadline, "merge-base", "--is-ancestor", incoming, head) is not None:
            return before, head
        if git(deadline, "merge-base", "--is-ancestor", head, incoming) is None:
            raise RefreshSkipped("локальная ветка разошлась с origin/main")

        git(deadline, "symbolic-ref", "--quiet", "HEAD", failure="HEAD вне рабочей ветки")
        pending = ("MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-apply",
                   "rebase-merge", "sequencer", "BISECT_START")
        if any((Path(git_dir) / name).exists() for name in pending):
            raise RefreshSkipped("в рабочей копии есть незавершённая операция Git")
        if git(deadline, "status", "--porcelain", "--untracked-files=normal",
               "--ignore-submodules=none", failure="статус рабочей копии недоступен"):
            raise RefreshSkipped("в рабочей копии есть локальные изменения")

        git(deadline, "merge", "--quiet", "--ff-only", "--no-autostash",
            "--no-overwrite-ignore", incoming, failure="Git отклонил fast-forward")
        head = git(deadline, "rev-parse", "--verify", "HEAD", failure="HEAD недоступен")
        return before, head
    finally:
        os.close(lock)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--user-prompt-submit", action="store_true")
    hook = parser.parse_args().user_prompt_submit
    if hook:
        # The configured event is enough. Drain stdin without parsing or retaining it.
        while sys.stdin.buffer.read(65536):
            pass

    ok = False
    try:
        before, head = refresh()
    except RefreshSkipped as error:
        message = f"Harness: обновление пропущено ({error})."
    except subprocess.TimeoutExpired:
        message = f"Harness: Git не уложился в {TIMEOUT} с."
    except OSError:
        message = "Harness: Git или рабочая копия недоступны."
    else:
        ok = True
        if head != before:
            message = (f"Harness обновлён до {head[:12]}. Перед работой перечитай AGENTS.md "
                       "из корня Harness и указанные в нём правила и скиллы для текущей задачи.")
        else:
            message = f"Harness проверен. Текущий коммит {head[:12]}."
            if hook:
                message += (" Если правила для этого коммита ещё не читались в сессии, "
                            "открой AGENTS.md из корня Harness и относящиеся к задаче правила.")

    if hook:
        if not ok:
            message += " Продолжай текущий запрос с локальной копией."
        print(json.dumps({"hookSpecificOutput": {
            "hookEventName": "UserPromptSubmit",
            "additionalContext": message,
        }}))
        return 0
    print(message)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
