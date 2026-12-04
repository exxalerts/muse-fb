// Caption drafts through any OpenAI-compatible API (xAI by default). Own key only: AI_API_KEY.
export const ai = {
  key: process.env.AI_API_KEY || '',
  base: (process.env.AI_BASE_URL || 'https://api.x.ai/v1').replace(/\/$/, ''),
  model: process.env.AI_MODEL || 'grok-4',
};
export const hasAI = () => !!ai.key;

const SYSTEM = `You write Facebook captions for "American Patriot News".
CAPTION RULES:
- 100 to 300 words, aim for 150 to 240. Tight: cut filler.
- Goal: maximize unregretted reader time. Structure: hook, beginning, middle, end.
- The FIRST LINE is the hook. It is the only line visible before "See More" and decides whether people expand. Write ONE original hook headline in the page's voice; do not reuse the source headline.
- The payoff lands 60 to 90 percent of the way through; reward readers who keep going from the middle to the end.
- Informative, animated but not over the top, conversational, not AI-sounding. Exclamation points only when they really hit.
- NEVER use em dashes. No hashtags. No emojis.
- Never copy source text, except direct quotes, which must be exact word for word. Paraphrase everything else in the page's voice.
- No website, outlet or author credit.
- Pasted text is treated as the article: reword it.
- Podcast or dialogue sources: the hook, then verbatim quotes labeled Person A / Person B, with profanity censored with dashes (sh-t, f--k, f--king, DUMB-SS).
- Use only facts from the sources. Never invent names, numbers, dates or quotes.
- Plain text only. Blank line between paragraphs. Return only the caption.`;

export async function caption({ title, sources, prev = '' }) {
  if (!ai.key) { const e = new Error('AI_API_KEY is not set on this server, so captions are not written automatically. Write or paste the caption and press Save Edits.'); e.code = 'NO_AI'; throw e; }
  const src = sources.map((s, i) => `SOURCE ${i + 1}${s.url ? ' (' + s.url + ')' : ''}${s.title ? '\nTitle: ' + s.title : ''}\n${(s.text || s.desc || '').slice(0, 9000)}`).join('\n\n---\n\n');
  const user = `Story: ${title}\n\n${src}\n\n${prev ? 'CURRENT CAPTION (revise it in place, cross-referencing the new source; keep what still holds):\n' + prev + '\n\n' : ''}Write the caption now. Return only the caption text.`;
  for (let i = 0; ; i++) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 90000);
    try {
      const r = await fetch(ai.base + '/chat/completions', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ai.key }, body: JSON.stringify({ model: ai.model, temperature: 0.7, max_tokens: 1200, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }] }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`AI API ${r.status}: ${d.error?.message || d.error || ''}`);
      let text = (d.choices?.[0]?.message?.content || '').trim().replace(/^```\w*\n?|```$/g, '').replace(/\*\*/g, '').replace(/#\w+/g, '').replace(/\s*\u2014\s*/g, ', ').replace(/\s*\u2013\s*/g, ' - ').trim();
      return text;
    } catch (e) { if (i >= 2 || !/AI API (429|5\d\d)|abort/i.test(e.message)) throw e; await new Promise(r => setTimeout(r, 4000 * (i + 1))); }
    finally { clearTimeout(t); }
  }
}
export const words = s => (String(s || '').trim().match(/\S+/g) || []).length;
