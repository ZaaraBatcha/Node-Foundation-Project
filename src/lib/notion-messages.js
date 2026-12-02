// Wording for the failures the widget can hit.
//
// Kept in one place so the same phrasing is used everywhere, and so the copy can
// be reviewed without reading component code. Kinds come from
// agents/notion/errors.js, plus 'empty' which App sets when a read succeeds but
// returns nothing.
//
const MESSAGES = {
  offline: { text: "Couldn't reach Notion.", withLastList: true },
  auth: { text: 'Notion token rejected.', withLastList: true },
  not_shared: { text: "Notion database isn't shared with the app." },
  unknown: { text: 'Something went wrong reading Notion.' },
  empty: { text: 'No tasks found.' },
}

/**
 * @param {'offline'|'auth'|'not_shared'|'unknown'|'empty'} kind
 * @param {boolean} hasList  whether a previous list is still on screen
 */
export function messageFor(kind, hasList = false) {
  const message = MESSAGES[kind] ?? MESSAGES.unknown
  if (message.withLastList && hasList) {
    return `${message.text} Showing your last list.`
  }
  return message.text
}
