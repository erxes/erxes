import { canGive, type Giver, type KeyDraft } from '../developer/keys/keyDraft';

export const missesContacts = (draft: KeyDraft) => !draft.areas.contacts;

export const withContacts = (draft: KeyDraft, giver: Giver): KeyDraft =>
  missesContacts(draft) && canGive('contacts', 'read', giver.can)
    ? { ...draft, preset: 'custom', areas: { ...draft.areas, contacts: 'read' } }
    : draft;
