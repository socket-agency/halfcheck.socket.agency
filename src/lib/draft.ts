export interface Draft {
  text: string;
  startedFrom: string;
}

export const startDraft = (value: string): Draft => ({ text: value, startedFrom: value });

export const isUntouched = (draft: Draft): boolean => draft.text === draft.startedFrom;

export function followServer(draft: Draft, serverValue: string): Draft {
  return isUntouched(draft) && draft.startedFrom !== serverValue ? startDraft(serverValue) : draft;
}
