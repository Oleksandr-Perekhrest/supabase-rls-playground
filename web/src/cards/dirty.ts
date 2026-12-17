export type CardDraft = { title: string; description: string; assigneeId: string } // '' = unassigned

// saved === null means create mode: dirty as soon as any field holds something.
export function isCardDirty(saved: CardDraft | null, draft: CardDraft): boolean {
  if (saved === null) {
    return draft.title.trim() !== '' || draft.description.trim() !== '' || draft.assigneeId !== ''
  }
  return (
    draft.title.trim() !== saved.title.trim() ||
    draft.description !== saved.description ||
    draft.assigneeId !== saved.assigneeId
  )
}
