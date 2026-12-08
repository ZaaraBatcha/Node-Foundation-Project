// Wording for the failures the widget can hit.
//
// Kept in one place so the same phrasing is used everywhere, and so the copy can
// be reviewed without reading component code. Kinds come from
// agents/notion/errors.js, plus 'empty' which App sets when a read succeeds but
// returns nothing.
//
const MESSAGES = {
  notion: {
    offline: { text: "Couldn't reach Notion.", withLastList: true },
    auth: { text: 'Notion token rejected.', withLastList: true },
    not_shared: { text: "Notion database isn't shared with the app." },
    unknown: { text: 'Something went wrong reading Notion.' },
  },
  gmail: {
    offline: { text: "Couldn't reach Gmail.", withLastList: true },
    signed_out: { text: 'Gmail needs signing in again.', withLastList: true },
    scope_missing: { text: "Gmail access wasn't granted to the app.", withLastList: true },
    rate_limited: { text: 'Gmail is busy right now — try again shortly.', withLastList: true },
    unknown: { text: 'Something went wrong reading Gmail.' },
  },
  // The capture page is read separately from the database, so it fails separately
  // and needs its own wording — "database isn't shared" would be misleading.
  'notion-page': {
    offline: { text: "Couldn't reach Notion.", withLastList: true },
    auth: { text: 'Notion token rejected.', withLastList: true },
    not_shared: { text: "Your capture page isn't shared with the app.", withLastList: true },
    unknown: { text: 'Something went wrong reading your capture page.' },
  },
  calendar: {
    offline: { text: "Couldn't reach your Notion calendar.", withLastList: true },
    auth: { text: 'Notion token rejected.', withLastList: true },
    not_shared: { text: "Your calendar database isn't shared with the app.", withLastList: true },
    unknown: { text: 'Something went wrong reading your calendar.' },
  },
  // Neither source is to blame, so this wording is shared by both.
  ai_busy: { text: 'Couldn\'t reach the AI service — try again shortly.' },
  // A source missed the refresh budget. Not an auth problem, not the user's fault.
  timeout: { text: 'One source took too long to answer.', withLastList: true },
  empty: { text: 'No tasks found.' },
}

/**
 * @param {'offline'|'auth'|'not_shared'|'unknown'|'empty'} kind
 * @param {boolean} hasList  whether other rows are still on screen
 * @param {'notion'|'gmail'|'notion-page'|'calendar'} source  whose failure it is
 */
export function messageFor(kind, hasList = false, source = 'notion') {
  if (kind === 'empty') return MESSAGES.empty.text
  if (kind === 'ai_busy') return MESSAGES.ai_busy.text
  if (kind === 'timeout') {
    const { text, withLastList } = MESSAGES.timeout
    return withLastList && hasList ? `${text} Showing your last list.` : text
  }

  const table = MESSAGES[source] ?? MESSAGES.notion
  const message = table[kind] ?? table.unknown

  if (message.withLastList && hasList) {
    return `${message.text} Showing your last list.`
  }
  return message.text
}
