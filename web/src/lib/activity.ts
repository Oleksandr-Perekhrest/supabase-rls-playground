export interface ActivityEntry {
  action: string
  details: Record<string, unknown>
  succeeded: boolean
}

const DENIED_PHRASES: Record<string, string> = {
  'card.create': 'create a card',
  'card.edit': 'edit a card',
  'card.move': 'move a card',
  'card.delete': 'delete a card',
  'column.create': 'add a column',
  'column.edit': 'edit a column',
  'column.delete': 'delete a column',
  'comment.create': 'comment',
  'comment.edit': 'edit a comment',
  'comment.delete': 'delete a comment',
  'board.rename': 'rename the board',
  'board.delete': 'delete the board',
  'board.publish': 'change board visibility',
  'attachment.upload': 'upload an attachment',
  'attachment.delete': 'delete an attachment',
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

export function describeActivity(
  entry: ActivityEntry,
  actorName: string,
  columnName: (id: string) => string | undefined,
): string {
  const { action, details } = entry
  if (!entry.succeeded) {
    // Own keys only: any team member can log an arbitrary action name (e.g. 'constructor').
    const phrase = Object.hasOwn(DENIED_PHRASES, action) ? DENIED_PHRASES[action] : action
    return `${actorName} tried to ${phrase} — denied by RLS`
  }
  switch (action) {
    case 'cards.insert':
      return `${actorName} created card "${str(details.title)}"`
    case 'cards.update':
      return `${actorName} edited card "${str(details.title)}"`
    case 'cards.delete':
      return `${actorName} deleted card "${str(details.title)}"`
    case 'cards.move': {
      const from = columnName(str(details.from_column)) ?? 'a deleted column'
      const to = columnName(str(details.to_column)) ?? 'a deleted column'
      return `${actorName} moved "${str(details.title)}" from ${from} to ${to}`
    }
    case 'columns.insert':
      return `${actorName} added column "${str(details.name)}"`
    case 'columns.update':
      // One trigger action covers renames and reorders.
      return `${actorName} updated column "${str(details.name)}"`
    case 'card_comments.insert':
      return `${actorName} commented: "${str(details.body)}"`
    case 'team_members.insert':
      return `${actorName} joined the team as ${str(details.role)}`
    default:
      return `${actorName}: ${action}`
  }
}
