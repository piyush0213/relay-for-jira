// Helpers for Atlassian Document Format (ADF): read text out of it and build it.

/** Flatten an ADF node into plain text. Mentions become "@Name". */
export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text || '';
  if (node.type === 'mention') return node.attrs?.text || '@someone';
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'inlineCard' || node.type === 'blockCard') return node.attrs?.url || '';
  const inner = (node.content || []).map(adfToText).join('');
  const block = ['paragraph', 'heading', 'listItem', 'blockquote', 'codeBlock', 'panel', 'tableRow'];
  return block.includes(node.type) ? `${inner}\n` : inner;
}

/** Collect account IDs of every user mentioned in an ADF node. */
export function adfMentions(node, acc = new Set()) {
  if (!node || typeof node !== 'object') return acc;
  if (node.type === 'mention' && node.attrs?.id) acc.add(node.attrs.id);
  (node.content || []).forEach((c) => adfMentions(c, acc));
  return acc;
}

// ---- builders ----
export const text = (t, marks) => (marks ? { type: 'text', text: t, marks } : { type: 'text', text: t });
export const strong = (t) => text(t, [{ type: 'strong' }]);
export const em = (t) => text(t, [{ type: 'em' }]);
export const mention = (accountId, name) => ({ type: 'mention', attrs: { id: accountId, text: `@${name}` } });
export const link = (t, href) => text(t, [{ type: 'link', attrs: { href } }]);
export const para = (...content) => ({ type: 'paragraph', content: content.filter(Boolean) });
export const heading = (level, t) => ({ type: 'heading', attrs: { level }, content: [text(t)] });
export const bullets = (items) => ({
  type: 'bulletList',
  content: items.map((inline) => ({ type: 'listItem', content: [para(...(Array.isArray(inline) ? inline : [inline]))] })),
});
export const panel = (panelType, ...content) => ({ type: 'panel', attrs: { panelType }, content });
export const rule = () => ({ type: 'rule' });
export const doc = (...content) => ({ type: 'doc', version: 1, content: content.filter(Boolean) });
