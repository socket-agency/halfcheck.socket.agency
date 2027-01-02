import type { BoardMessage, BoardSession } from "../../agent/claude-code/messages";

export const BOARD_SESSION_ID = "6d1f0c52-0c1b-4f53-9a53-0e5c7c0e2f11";
export const CLAUDE_SESSION_ID = "0b8f5a8e-6a0e-4c1c-8f43-2a5f3a0c9d10";
export const TASK_ID = "b3c6c1de-54f0-4f7a-9d19-1f0f4f2f7a01";

export function boardMessage(over: Partial<BoardMessage> = {}): BoardMessage {
  return {
    seq: 1,
    taskId: TASK_ID,
    taskTitle: "Fix the login form",
    authorName: "Jane Doe",
    authorRole: "member",
    body: "The button is still grey",
    createdAt: "2027-01-02T10:00:00.000Z",
    ...over,
  };
}

export const boardMessages = (count: number, over: Partial<BoardMessage> = {}) =>
  Array.from({ length: count }, (_, index) => boardMessage({ seq: index + 1, body: `Comment number ${index + 1}.`, ...over }));

export const boardSession = (over: Partial<BoardSession> = {}): BoardSession => ({ id: BOARD_SESSION_ID, project: "website", ended: false, mayMarkRead: true, ...over });

export const waitingOnBoard = (messages: BoardMessage[], session: Partial<BoardSession> = {}) => ({ session: boardSession(session), messages });
